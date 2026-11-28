const encoder = new TextEncoder();
const signatureWindowMs = 5 * 60_000;

const extractionFields = [
  "company_name", "country", "product", "application", "order_quantity",
  "monthly_volume", "destination", "payment_terms", "contact_name",
  "contact_email", "contact_phone", "callback_request", "caller_type",
  "business_type", "shipping_term",
];

async function verifySignature(
  signature: string | null,
  rawBody: string,
  secret: string | undefined,
) {
  const match = /^v=(\d{1,16}),d=([0-9a-f]{64})$/.exec(signature ?? "");
  if (!secret || !match || Math.abs(Date.now() - Number(match[1])) > signatureWindowMs)
    return false;

  const [, timestamp, hex] = match;
  const digest = Uint8Array.from(
    hex.match(/../g) ?? [],
    (pair) => Number.parseInt(pair, 16),
  );
  const key = await crypto.subtle.importKey(
    "raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"],
  );
  return crypto.subtle.verify("HMAC", key, digest, encoder.encode(rawBody + timestamp));
}

function record(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value))
    return value as Record<string, unknown>;
  return {};
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

function bit(value: unknown): number | null {
  if (value === true || value === "true") return 1;
  if (value === false || value === "false") return 0;
  return null;
}

function timestamp(value: unknown): string | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

async function upsertLead(
  db: D1Database,
  callId: string,
  call: Record<string, unknown>,
  rawBody: string,
) {
  const analysis = record(call.call_analysis);
  const custom = record(analysis.custom_analysis_data);
  const now = new Date().toISOString();
  const fields = {
    call_started_at: timestamp(call.start_timestamp),
    call_ended_at: timestamp(call.end_timestamp),
    duration_sec: typeof call.duration_ms === "number" &&
      Number.isSafeInteger(call.duration_ms) && call.duration_ms >= 0
      ? Math.floor(call.duration_ms / 1000) : null,
    from_number: text(call.from_number),
    to_number: text(call.to_number),
    direction: text(call.direction),
    agent_id: text(call.agent_id),
    disconnection_reason: text(call.disconnection_reason),
    call_summary: text(analysis.call_summary),
    user_sentiment: text(analysis.user_sentiment),
    call_successful: bit(analysis.call_successful),
    ...Object.fromEntries(extractionFields.map((field) => [field, text(custom[field])])),
    follow_up_needed: bit(custom.follow_up_needed),
    urgent: bit(custom.urgent),
    transcript: text(call.transcript),
    recording_url: text(call.recording_url),
  };
  // Only server-defined column names enter the SQL. Each event merges in one write.
  const columns = Object.keys(fields);
  const values = [callId, now, now, rawBody, ...Object.values(fields)];
  await db.prepare(`
    INSERT INTO leads (call_id, created_at, updated_at, raw_json, ${columns.join(", ")})
    VALUES (${values.map(() => "?").join(", ")})
    ON CONFLICT(call_id) DO UPDATE SET
      updated_at = MAX(leads.updated_at, excluded.updated_at),
      raw_json = excluded.raw_json,
      ${columns.map((column) => `${column} = COALESCE(excluded.${column}, leads.${column})`).join(",\n      ")}
  `).bind(...values).run();
}

export async function handleRetellWebhook(
  request: Request,
  db: D1Database,
  secret: string | undefined,
): Promise<Response> {
  if (request.method !== "POST")
    return new Response(null, { status: 405, headers: { Allow: "POST" } });

  try {
    const rawBody = await request.text();
    if (!await verifySignature(request.headers.get("x-retell-signature"), rawBody, secret)) {
      // Log only a known event label. Unverified bodies are never parsed.
      const event = /"event"\s*:\s*"(call_started|call_ended|call_analyzed|transcript_updated|transfer_started|transfer_bridged|transfer_cancelled|transfer_ended)"/
        .exec(rawBody)?.[1] ?? "unknown";
      console.warn("invalid signature", event);
      return new Response(null, { status: 401 });
    }

    let payload: Record<string, unknown>;
    try {
      payload = record(JSON.parse(rawBody));
    } catch {
      return new Response(null, { status: 400 });
    }
    if (payload.event !== "call_ended" && payload.event !== "call_analyzed")
      return new Response(null, { status: 204 });

    const call = record(payload.call);
    const callId = text(call.call_id);
    if (!callId) return new Response(null, { status: 400 });

    await upsertLead(db, callId, call, rawBody);
    return new Response(null, { status: 204 });
  } catch {
    console.error("retell webhook processing failed");
    return new Response(null, { status: 500 });
  }
}
