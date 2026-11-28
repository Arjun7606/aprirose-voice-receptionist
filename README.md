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

## Call leads CRM

Run these commands from the directory containing `wrangler.jsonc`.

1. Install the repo's dependencies with `npm ci` and authenticate with `npx wrangler login`. Create the Cloudflare D1 database.

   ```sh
   npx wrangler d1 create aprirose-crm
   ```

   Copy the resulting `database_id` into the `DB` binding in `wrangler.jsonc`, replacing the placeholder.

2. Copy `.dev.vars.example` to `.dev.vars` if you do not already have one. Set `RETELL_API_KEY` to a local test value and `CRM_PASSWORD` to a local password. Use the same `RETELL_API_KEY` for the local Worker and the test script. Keep any existing `GEMINI_API_KEY` value. Apply the migration to local D1, build the site and start Wrangler.

   ```sh
   npm run crm:migrate:local
   npm run build
   npm run dev:worker
   ```

   In another terminal, run `npm run crm:test-webhook`. Expect HTTP 204 for the signed event and HTTP 401 for the bad signature. Open [the local CRM](http://localhost:8787/crm), enter any username and use the `CRM_PASSWORD` from `.dev.vars`. The Shree Polypack test lead should appear.

   If port 8787 is already in use, start the Worker with `npx wrangler dev --port 8788`, run `npm run crm:test-webhook -- 8788` and open `http://localhost:8788/crm`.

3. Apply the migration to the remote database, set the Worker secrets at Wrangler's prompts, then deploy.

   ```sh
   npm run crm:migrate:remote
   npx wrangler secret put RETELL_API_KEY
   npx wrangler secret put CRM_PASSWORD
   npm run deploy
   ```

   Set `RETELL_API_KEY` to the Retell API key with the **webhook** badge. Use a distinct, strong shared password for the deployed CRM. Open `/crm` on the HTTPS domain printed by the deploy command.

4. In Retell, open **Aprirose – Sophie** and go to **Webhook settings**. Set the URL to `https://<deployed-domain>/api/retell/webhook` and enable `call_analyzed`. You can also enable `call_ended` to see the call before extraction finishes. Both events update the same lead. [Retell webhook setup](https://docs.retellai.com/features/register-webhook)

5. Run `npx wrangler tail` to watch webhook requests. For a 401, check that the Worker has the Retell key with the webhook badge and that the signature is current. If a lead has empty extraction fields, check that post-call extraction is configured on the agent and that `call_analyzed` is enabled. [Retell signature verification](https://docs.retellai.com/features/secure-webhook)

## Checks

```sh
npm test
npm run build
npm run check:worker
npx wrangler deploy --dry-run
```

Run `npm run cf:types` after changing Worker bindings.
