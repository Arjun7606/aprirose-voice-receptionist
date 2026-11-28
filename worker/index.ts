import { GoogleGenAI } from "@google/genai";
import { VOICE_PERSONA_OPTIONS } from "../src/data/apriroseKnowledge";
import { handleCrm } from "./crm";
import { liveConfig } from "./live-config";
import { handleRetellWebhook } from "./retell-webhook";

type Bindings = Env & {
  GEMINI_API_KEY?: string;
  RETELL_API_KEY?: string;
  CRM_PASSWORD?: string;
};

const json = (
  body: unknown,
  status = 200,
  extra: Record<string, string> = {},
) =>
  Response.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...extra,
    },
  });

export async function handleRequest(
  request: Request,
  env: Bindings,
): Promise<Response> {
  const url = new URL(request.url);
  if (url.pathname === "/api/config") {
    if (request.method !== "GET")
      return json({ error: "Method not allowed" }, 405, { Allow: "GET" });
    return json({ liveVoiceAvailable: Boolean(env.GEMINI_API_KEY?.trim()) });
  }
  if (url.pathname === "/api/voice/session") {
    if (request.method !== "POST")
      return json({ error: "Method not allowed" }, 405, { Allow: "POST" });
    const origin = request.headers.get("Origin");
    if (
      (origin && origin !== url.origin) ||
      request.headers.get("Sec-Fetch-Site") === "cross-site"
    ) {
      return json({ error: "Request not allowed" }, 403);
    }
    const personaId = url.searchParams.get("persona");
    const persona = VOICE_PERSONA_OPTIONS.find(({ id }) => id === personaId);
    if (personaId !== null && !persona)
      return json({ error: "Unknown voice persona" }, 400);
    if (!env.GEMINI_API_KEY?.trim())
      return json(
        {
          error:
            "Voice is temporarily unavailable. You can still try the conversation below.",
        },
        503,
      );
    const { success } = await env.VOICE_SESSION_LIMITER.limit({
      key: `voice:${request.headers.get("CF-Connecting-IP") || "local"}`,
    });
    if (!success)
      return json(
        { error: "Please wait a minute before starting another call." },
        429,
        { "Retry-After": "60" },
      );
    try {
      const client = new GoogleGenAI({
        apiKey: env.GEMINI_API_KEY,
        httpOptions: { apiVersion: "v1alpha", timeout: 15000 },
      });
      const token = await client.authTokens.create({
        config: {
          uses: 1,
          newSessionExpireTime: new Date(Date.now() + 60_000).toISOString(),
          expireTime: new Date(Date.now() + 15 * 60_000).toISOString(),
          liveConnectConstraints: {
            model: env.GEMINI_MODEL,
            config: liveConfig(persona?.prebuiltVoice ?? env.GEMINI_VOICE, persona),
          },
        },
      });
      if (!token.name) throw new Error("Missing session credential");
      return json({ token: token.name, model: env.GEMINI_MODEL });
    } catch {
      // Never log provider errors: they may contain authentication material.
      console.error(JSON.stringify({ event: "voice_session_failed" }));
      return json(
        { error: "We couldn’t connect your call. Please try again shortly." },
        502,
      );
    }
  }
  if (url.pathname === "/api/retell/webhook")
    return handleRetellWebhook(request, env.DB, env.RETELL_API_KEY);
  if (
    url.pathname === "/crm" ||
    url.pathname.startsWith("/crm/") ||
    url.pathname === "/api/crm" ||
    url.pathname.startsWith("/api/crm/")
  ) {
    return handleCrm(request, url, env.DB, env.CRM_PASSWORD);
  }
  if (url.pathname.startsWith("/api/"))
    return json({ error: "Not found" }, 404);
  return env.ASSETS.fetch(request);
}

export default { fetch: handleRequest } satisfies ExportedHandler<Bindings>;
