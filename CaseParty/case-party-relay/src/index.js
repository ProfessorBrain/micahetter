import qr from 'qrcode-generator';

const AVATARS = ['🐙','🦊','🦖','🐸','👻','🐼','🦉','🐢','🦄','🐝','🦥','🐧','🐵','🐨','🦋','🐱','🐶','🐰','🦈','🐲','🤖','👽','🦔','🦦'];
const FOUR_HOURS = 4 * 60 * 60 * 1000;
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Cache-Control': 'no-store',
  'Content-Type': 'application/json; charset=utf-8',
};
const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: cors });
const error = (message, status = 400) => json({ error: message }, status);
const random = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
const clean = (value, max) => typeof value === 'string' ? value.trim().slice(0, max) : '';
const token = request => request.headers.get('Authorization')?.replace(/^Bearer /, '') || '';

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    const url = new URL(request.url);
    if (url.pathname === '/health') return json({ ok: true });
    if (request.method === 'POST' && url.pathname === '/api/rooms') {
      const id = random();
      return env.ROOMS.get(env.ROOMS.idFromName(id)).fetch(new Request(`${url.origin}/api/rooms/${id}/create`, request));
    }
    const match = url.pathname.match(/^\/api\/rooms\/([a-f0-9]{32})(?:\/[a-z]+)?$/);
    if (!match) return error('Not found', 404);
    if (url.pathname.endsWith('/create')) return error('Not found', 404);
    return env.ROOMS.get(env.ROOMS.idFromName(match[1])).fetch(request);
  },
};

// Room contents are held exclusively in memory. Only the expiry alarm is persisted.
export class PartyRoom {
  constructor(ctx) { this.ctx = ctx; this.room = null; }
  async alarm() { this.room = null; }
  async fetch(request) {
    try { return await this.handle(request); }
    catch { return error('Unable to process this request.', 400); }
  }
  async handle(request) {
    const url = new URL(request.url), operation = url.pathname.split('/')[4] || '';
    if (request.method === 'POST' && request.headers.get('Content-Length') > 20000) return error('Request too large', 413);
    const body = request.method === 'POST' ? await request.json() : {};
    if (operation === 'create' && request.method === 'POST') {
      if (this.room) return error('Room already exists', 409);
      const id = url.pathname.split('/')[3], join = new URL(body.joinUrl);
      if (join.protocol !== 'https:' && !(join.protocol === 'http:' && ['localhost','127.0.0.1'].includes(join.hostname))) return error('Join page must use HTTPS.');
      join.searchParams.set('room', id);
      join.searchParams.set('relay', url.origin);
      const code = qr(0, 'M'); code.addData(join.href); code.make();
      const expires = Date.now() + FOUR_HOURS;
      this.room = { id, host: random(), expires, players: new Map(), diagnoses: new Map(), poll: null, messages: [], spotlight: '', sequence: 0 };
      await this.ctx.storage.setAlarm(expires);
      return json({ id, hostToken: this.room.host, joinUrl: join.href, qr: code.createSvgTag({ cellSize: 5, margin: 20 }), expires });
    }
    if (!this.room || Date.now() >= this.room.expires) { this.room = null; return error('This party has ended.', 410); }
    const room = this.room, key = token(request), host = key === room.host, player = room.players.get(key);
    if (operation === '' && request.method === 'GET') return json(this.view(host, player));
    if (request.method !== 'POST') return error('Not found', 404);
    if (operation === 'join') {
      if (!AVATARS.includes(body.avatar)) return error('Choose a creature.');
      if (room.players.size >= 300) return error('This room is full.', 409);
      const id = random(); room.players.set(id, { avatar: body.avatar, vote: [], answerVotes: [], endorsements: new Map(), messages: 0 });
      return json({ token: id, ...this.view(false, room.players.get(id)) });
    }
    if (operation === 'vote' && player) {
      const poll = room.poll;
      if (!poll || !poll.open || body.poll !== poll.id) return error('Voting is closed.', 409);
      const votes = body.choices;
      if (!Array.isArray(votes) || new Set(votes).size !== votes.length || votes.some(v => !Number.isInteger(v) || v < 0 || v >= poll.choices.length)) return error('Invalid choices.');
      if (votes.length > (poll.type === 'diagnosis' ? 3 : 1)) return error('Too many choices.');
      player.vote = votes;
      if (poll.type === 'answer') player.answerVotes = poll.choices.map((_, index) => votes.includes(index) ? 1 : 0);
      return json(this.view(false, player));
    }
    if (operation === 'answerendorse' && player) {
      const poll = room.poll;
      if (!poll || poll.type !== 'answer' || !poll.open || body.poll !== poll.id) return error('Voting is closed.', 409);
      if (!Number.isInteger(body.index) || body.index < 0 || body.index >= poll.choices.length || !Number.isInteger(body.count) || body.count < 0 || body.count > 3) return error('Invalid endorsement.');
      player.answerVotes[body.index] = body.count;
      return json(this.view(false, player));
    }
    if (operation === 'message' && player) {
      const text = clean(body.text, 500), kind = body.kind;
      if (!text || !['ask','suggest'].includes(kind)) return error('Enter a message.');
      if (player.messages >= 15 || room.messages.length >= 500) return error('Message limit reached.');
      if (kind === 'suggest') {
        const result = this.addDiagnosis(text);
        if (!result) return error('The differential is full.');
        player.messages++;
        return json(this.view(false, player));
      }
      player.messages++; room.messages.push({ id: random(), avatar: player.avatar, kind, text });
      return json({ ok: true });
    }
    if (operation === 'endorse' && player) {
      if (!room.diagnoses.has(body.id) || !Number.isInteger(body.count) || body.count < 0 || body.count > 3) return error('Invalid endorsement.');
      if (body.count) player.endorsements.set(body.id, body.count);
      else player.endorsements.delete(body.id);
      return json(this.view(false, player));
    }
    if (!host) return error('Access denied.', 403);
    if (operation === 'diagnoses') {
      if (Array.isArray(body.choices)) {
        for (const choice of body.choices.slice(0, 100)) this.addDiagnosis(clean(choice, 500));
      } else if (typeof body.remove === 'string') {
        room.diagnoses.delete(body.remove);
        for (const p of room.players.values()) p.endorsements.delete(body.remove);
      } else if (!this.addDiagnosis(clean(body.text, 500))) return error('Enter a diagnosis or remove an existing option.');
      return json(this.view(true));
    }
    if (operation === 'poll') {
      if (!['answer','diagnosis'].includes(body.type) || !Array.isArray(body.choices)) return error('Invalid poll.');
      const choices = body.choices.map(choice => clean(choice, 500)).filter(Boolean);
      if (choices.length < 2 || choices.length > (body.type === 'answer' ? 5 : 30) || new Set(choices).size !== choices.length) return error('Use unique choices.');
      const title = clean(body.title, 1200);
      if (!title) return error('Enter a question.');
      const correct = body.type === 'answer' && Number.isInteger(body.correct) && body.correct >= 0 && body.correct < choices.length ? body.correct : null;
      room.poll = { id: ++room.sequence, type: body.type, title, choices, correct, open: true, revealed: body.type === 'answer' };
      if (body.type === 'answer' && body.rich && Array.isArray(body.rich.choices) && body.rich.choices.length === choices.length) {
        room.poll.rich = { title: clean(body.rich.title, 8000), choices: body.rich.choices.map(choice => clean(choice, 2000)) };
      }
      for (const p of room.players.values()) { p.vote = []; p.answerVotes = []; }
      return json(this.view(true));
    }
    if (operation === 'control' && room.poll) {
      if (typeof body.open === 'boolean') room.poll.open = body.open;
      if (typeof body.revealed === 'boolean') room.poll.revealed = body.revealed;
      return json(this.view(true));
    }
    if (operation === 'review') {
      const message = room.messages.find(item => item.id === body.id);
      if (!message) return error('Message not found', 404);
      if (body.action === 'spotlight') room.spotlight = message.text;
      else if (body.action === 'dismiss') room.messages = room.messages.filter(item => item.id !== message.id);
      return json(this.view(true));
    }
    if (operation === 'clearspotlight') { room.spotlight = ''; return json(this.view(true)); }
    if (operation === 'end') { this.room = null; await this.ctx.storage.deleteAlarm(); return json({ ended: true }); }
    return error('Not found', 404);
  }
  addDiagnosis(text) {
    const diagnoses = this.room.diagnoses;
    if (!text) return null;
    const key = text.trim().replace(/\s+/g, ' ').toLowerCase();
    for (const diagnosis of diagnoses.values()) if (diagnosis.key === key) return diagnosis;
    if (diagnoses.size >= 100) return null;
    const diagnosis = { id: random(), text, key };
    diagnoses.set(diagnosis.id, diagnosis);
    return diagnosis;
  }
  view(host, player) {
    const room = this.room, poll = room.poll;
    const diagnoses = Array.from(room.diagnoses.values(), diagnosis => ({
      id: diagnosis.id, text: diagnosis.text,
      thumbs: Array.from(room.players.values()).reduce((sum, p) => sum + (p.endorsements.get(diagnosis.id) || 0), 0),
      ...(player ? { mine: player.endorsements.get(diagnosis.id) || 0 } : {}),
    })).sort((a, b) => b.thumbs - a.thumbs);
    const result = { count: room.players.size, avatars: Array.from(room.players.values(), p => p.avatar), poll: null, diagnoses, spotlight: room.spotlight, expires: room.expires, joined: !!player };
    if (poll) {
      const votes = [...room.players.values()].filter(p => poll.type === 'answer' ? p.answerVotes.some(count => count > 0) : p.vote.length);
      result.poll = { ...poll, submitted: votes.length };
      if (!host && !poll.revealed) delete result.poll.correct;
      if (host || poll.revealed) {
        result.poll.results = poll.choices.map((choice, index) => {
          const ranked = votes.filter(p => poll.type === 'answer' ? (p.answerVotes[index] || 0) > 0 : p.vote.includes(index));
          return { count: ranked.length, points: ranked.reduce((sum, p) => sum + (poll.type === 'diagnosis' ? 3 - p.vote.indexOf(index) : (p.answerVotes[index] || 0)), 0), avatars: ranked.map(p => p.avatar) };
        });
      }
      if (player) {
        result.poll.mine = poll.type === 'answer' ? poll.choices.map((_, i) => i).filter(i => player.answerVotes[i] > 0) : player.vote;
        if (poll.type === 'answer') result.poll.answerMine = poll.choices.map((_, i) => player.answerVotes[i] || 0);
      }
    }
    if (host) result.messages = room.messages;
    return result;
  }
}
