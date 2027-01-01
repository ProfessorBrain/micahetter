import { Buffer } from "node:buffer";

const origin = "https://micahetter.me";
const headers = {
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Methods": "GET, POST",
  "Cache-Control": "no-store"
};

const categories = {
  "General Neurology": "general",
  "Digital Education": "digitaleducation",
  "Autonomic Disorders": "autonomic",
  "Behavioral Neurology & Neuropsychiatry": "behavioral",
  "Epilepsy & Clinical Neurophysiology": "epilepsy",
  "Headache Medicine": "headache",
  "Movement Disorders": "movement",
  "Neurohospitalist & Acute Neurology": "acute",
  "Neurocritical Care": "criticalcare",
  "Multiple Sclerosis & Neuroimmunology": "neuroimmunology",
  "Neuromuscular Medicine": "neuromuscular",
  "Neuro-oncology": "neurooncology",
  "Neuro-ophthalmology": "neuroophthalmology",
  "Neuro-otology": "neurootology",
  "Neurogenetics": "neurogenetics",
  "Palliative Neurology": "palliative",
  "Pediatric Neurology": "pediatric",
  "Sleep Neurology": "sleep",
  "Vascular Neurology & Stroke": "stroke"
};

const fields = [
  "Primary specialty", "Submitter name", "email", "Creator or organization",
  "Resource title", "Resource URL", "Format", "Languages", "Patient population",
  "Learning level", "Review request", "Resource description",
  "Submission confirmation"
];
const optional = ["Creator or organization", "Resource URL", "Languages"];
const maxFileSize = 10 * 1024 * 1024;

export default {
  async fetch(request, env) {
    const reply = (status, message) => Response.json({ message }, { status, headers });
    if (request.headers.get("Origin") !== origin) return reply(403, "Origin denied.");
    if (request.method === "OPTIONS") return new Response(null, { headers });
    if (request.method === "GET") {
      const choices = Object.keys(categories).sort((a, b) => a.localeCompare(b, "en"));
      return Response.json({ categories: choices, siteKey: env.TURNSTILE_SITE_KEY }, { headers });
    }
    if (request.method !== "POST") return reply(405, "Use POST.");
    const size = Number(request.headers.get("Content-Length"));
    if (!size || size > maxFileSize + 65536) return reply(413, "Check your attachment size.");
    if (!env.RESEND_API_KEY || !env.TURNSTILE_SECRET_KEY) return reply(503, "Submission service unavailable.");
    try {
      const data = await request.formData();
      const specialty = data.get("Primary specialty");
      if (!Object.hasOwn(categories, specialty) || data.getAll("Primary specialty").length !== 1) {
        return reply(400, "Choose one primary specialty.");
      }
      const file = data.get("attachment");
      if (!(file instanceof File) || !file.size || file.size > maxFileSize ||
          !/\.(pdf|docx?|pptx?|png|jpe?g|gif|zip)$/i.test(file.name)) {
        return reply(400, "Choose a supported attachment up to 10 MB.");
      }
      const lines = [];
      for (const field of fields) {
        const value = data.get(field) ?? "";
        if (typeof value !== "string" || (!value.trim() && !optional.includes(field)) ||
            value.length > 20000 || data.getAll(field).length > 1) {
          return reply(400, "Check " + field + ".");
        }
        if (value) lines.push(field + ": " + value);
      }
      const email = data.get("email");
      if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email) ||
          data.get("Submission confirmation") !== "Confirmed") return reply(400, "Check your email and consent.");
      const verification = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
        method: "POST",
        body: new URLSearchParams({ secret: env.TURNSTILE_SECRET_KEY, response: data.get("cf-turnstile-response") || "" })
      });
      const check = await verification.json();
      if (!check.success || check.hostname !== "micahetter.me") return reply(403, "Please complete the security check again.");
      const tag = categories[specialty];
      const leads = env.LEAD_EMAILS ? JSON.parse(env.LEAD_EMAILS) : null;
      const recipient = leads ? leads[tag] : "micahetter+" + tag + "@gmail.com";
      if (!recipient) return reply(503, "This specialty is currently unavailable.");
      const title = data.get("Resource title").replace(/[\r\n]/g, " ").slice(0, 150);
      const sent = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: "Bearer " + env.RESEND_API_KEY, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: "NDEC Repository <submissions@notify.micahetter.me>",
          to: [recipient], reply_to: email,
          subject: "NDEC | " + specialty + " | " + title,
          text: lines.join("\n\n"),
          attachments: [{ filename: file.name, content: Buffer.from(await file.arrayBuffer()).toString("base64") }]
        })
      });
      if (!sent.ok) return reply(502, "Email service unavailable. Please try again.");
      return reply(200, "Your resource was submitted for review.");
    } catch {
      return reply(503, "Submission unavailable. Please try again.");
    }
  }
};
