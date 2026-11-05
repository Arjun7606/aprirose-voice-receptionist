# Aprirose voice receptionist

A client demo for product enquiries, quotation requests and simulated sales meetings. The interface includes a call, a conversation transcript, an enquiry summary and the Aprirose knowledge base.

## Local development

```sh
npm ci
npm run build
npm run dev:worker
```

In a second terminal:

```sh
npm run dev
```

Open http://localhost:5173. Vite proxies `/api` to the local Worker on port 8787. To serve the production build and its API together, use `npx wrangler dev --port 5173` after building.

For Gemini voice locally, copy `.dev.vars.example` to `.dev.vars` and set `GEMINI_API_KEY`. This file is ignored by Git. With no key, the demo uses browser speech recognition and synthesis where supported. Typed enquiries also work without a key. Microphone access requires localhost or HTTPS.

## Cloudflare deployment

```sh
npm run deploy
```

This deploys the Vite build and Worker together as `aprirose-voice-demo` in the account selected in `wrangler.jsonc`.

In the Cloudflare dashboard, open **Workers & Pages → aprirose-voice-demo → Settings → Variables and Secrets**. Add `GEMINI_API_KEY` with type **Secret**, then save and deploy. You can alternatively run `npx wrangler secret put GEMINI_API_KEY` and enter the value at the protected prompt. Never use a `VITE_` variable for this key.

The client checks server readiness each time a call starts. Once the secret is configured, new calls use Gemini automatically. `GEMINI_MODEL` and `GEMINI_VOICE` are server-side non-secret settings in `wrangler.jsonc` (defaults: `gemini-3.8-live` / `Aoede`).

The permanent key stays in the Worker. `/api/voice/session` issues single-use credentials with a 60-second connection window and a 15-minute lifetime, constrained to the server's model, voice, tools and Aprirose system instructions. Cross-origin browser requests are rejected, responses are not cached, and token creation has a per-IP burst limit. This is a public demo; configure Google API quotas appropriate to its audience before sharing widely.

Quotations and meetings are demonstrations and require team confirmation. The knowledge data and assistant business rules are kept in `src/data/apriroseKnowledge.ts` and `src/lib/apriroseGroundedEngine.ts`.

## Voice responsiveness

Microphone capture uses an AudioWorklet with 20 ms PCM packets, keeping audio off the page's rendering thread. Older browsers use a smaller ScriptProcessor buffer. Server voice activity detection allows 500 ms of silence before ending a spoken turn. Typed input and the initial greeting explicitly complete their turns. Enquiry capture runs asynchronously. Its acknowledgement stays silent when the assistant is already answering, and requests a continuation when a tool-only turn still needs a spoken reply. Meeting confirmation and handoff remain blocking operations.

The client waits for Gemini's setup acknowledgement before enabling the call, handles cancellation during startup, clears queued playback on interruption and finalizes caller transcription as soon as its completion signal arrives.

Readiness and voice-module loading have bounded waits. Starting a live call stops any local preview speech, and stale speech-recognition callbacks cannot restart an old call. Ending and restarting a call restores the current enquiry, meeting and recent conversation context; **New conversation** clears that context. Rate-limited calls show a specific retry message.

## Checks

```sh
npm test
npm run build
npm run check:worker
npx wrangler deploy --dry-run
```

Run `npm run cf:types` after changing Worker bindings.
