# Case Party hosting

## Website files

Upload these two files to a `caseparty` folder on micahetter.me:

- `CaseDiscussion.html` — facilitator board, with Case Party controls
- `join.html` — learner experience

The facilitator link is `https://micahetter.me/caseparty/CaseDiscussion.html` and the learner page is `https://micahetter.me/caseparty/join.html`. Both pages consist of self-contained HTML; the existing board continues working without a relay when Party Mode is not used.

## Online relay

The website files can be hosted on GitHub Pages. The relay needs a Cloudflare Worker with a Durable Object, which is included in `case-party-relay/`.

From that folder, with Node.js installed and a Cloudflare account:

```sh
npm install
npx wrangler login
npm run deploy
```

Copy the HTTPS Worker URL printed by Wrangler. Open the facilitator page, select **Case Party**, enter the Worker URL in **Session relay URL**, and leave the learner page URL set to the hosted `join.html`. Select **Start party** to generate a room and QR code.

Rooms have random unguessable links and a separate facilitator token. The relay holds votes, messages, avatars, and the current poll in memory, with a four-hour maximum lifetime. No case board text, images, names, emails, or individual records are uploaded automatically. Individual vote changes replace the previous selection. Selecting **End & erase** immediately drops the in-memory room; the learner pages clear their session state on their next response. If the relay restarts or the room is evicted from memory, the session ends early. Cloudflare request logging is disabled in the supplied configuration.

## During the discussion

- Enter a five-choice question using **Ask a question**, optionally selecting its correct answer. Then choose **Vote on question** from Case Party.
- Enter diagnoses in the differential, one per line, and choose **Rank diagnoses**. Learners can rank up to three, scored 3, 2, and 1 points respectively.
- Learners can revise votes while a poll is open, suggest diagnoses, or send anonymous questions.
- Open **Anonymous inbox** to review submissions. Add a suggestion to the differential, spotlight a question, or dismiss it.
- Choose **Reveal results** when ready to display aggregate votes and creature icons. Close or reopen the poll whenever needed.
- End the party when finished. HTML and PDF exports remain copies of the facilitator’s board and authored question, and exclude session votes, messages, and avatars.

## Local development

Run `npm install` and `npm run dev` from the relay folder. Serve the two HTML files with a local static web server. Enter the local relay URL displayed by Wrangler, and use the local learner page URL. A remote learner will need the deployed HTTPS addresses.
