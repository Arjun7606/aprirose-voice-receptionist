import { crmPage } from "./crm-page";

const statuses = ["New", "Contacted", "Quoted", "Won", "Lost", "Spam"];
const offices = ["London HQ", "Dubai", "Nairobi", "Mumbai", "Incheon", "Ha Noi", "Unassigned"];
const encoder = new TextEncoder();
const orderBy = "created_at DESC, call_id DESC";
const tableColumns = [
  "call_id", "created_at", "caller_type", "company_name", "country",
  "contact_name", "product", "order_quantity", "destination", "urgent",
  "follow_up_needed", "status",
];
const exportColumns = [
  "call_id", "created_at", "updated_at", "call_started_at", "call_ended_at",
  "duration_sec", "from_number", "to_number", "direction", "agent_id",
  "disconnection_reason", "call_summary", "user_sentiment", "call_successful",
  "company_name", "country", "product", "application", "order_quantity",
  "monthly_volume", "destination", "payment_terms", "contact_name",
  "contact_email", "contact_phone", "callback_request", "caller_type",
  "business_type", "shipping_term", "follow_up_needed", "urgent", "recording_url",
  "status", "notes", "assigned_office",
];

function crmHeaders(extra: Record<string, string> = {}) {
  return {
    "Cache-Control": "no-store",
    "X-Robots-Tag": "noindex",
    "X-Content-Type-Options": "nosniff",
    ...extra,
  };
}

function json(body: unknown, status = 200, extra: Record<string, string> = {}) {
  return Response.json(body, { status, headers: crmHeaders(extra) });
}

function methodNotAllowed(allow: string) {
  return json({ error: "Method not allowed" }, 405, { Allow: allow });
}

async function authorized(header: string | null, secret: string | undefined) {
  const token = /^Basic +([A-Za-z0-9+/]+={0,2})$/i.exec(header ?? "")?.[1];
  if (!token || !secret) return false;
  let password: Uint8Array;
  try {
    const credentials = atob(token);
    const separator = credentials.indexOf(":");
    if (separator < 0) return false;
    password = Uint8Array.from(credentials.slice(separator + 1), (char) => char.charCodeAt(0));
  } catch {
    return false;
  }

  const [supplied, expected] = await Promise.all([
    crypto.subtle.digest("SHA-256", password),
    crypto.subtle.digest("SHA-256", encoder.encode(secret)),
  ]);
  return crypto.subtle.timingSafeEqual(supplied, expected);
}

function integer(value: string | null, fallback: number) {
  if (!value || !/^\d+$/.test(value)) return fallback;
  const number = Number(value);
  return Number.isSafeInteger(number) ? number : fallback;
}

async function listLeads(db: D1Database, params: URLSearchParams) {
  const where: string[] = [];
  const values: (string | number)[] = [];
  const status = params.get("status");
  const callerType = params.get("caller_type");
  const urgent = params.get("urgent");
  const search = params.get("q")?.trim().toLowerCase();

  if (status) {
    where.push("status = ?");
    values.push(status);
  }
  if (callerType) {
    where.push("caller_type = ?");
    values.push(callerType);
  }
  if (urgent === "true" || urgent === "1") where.push("urgent = 1");
  if (urgent === "false" || urgent === "0") where.push("urgent = 0");
  if (search) {
    const fields = [
      "company_name", "contact_name", "contact_email", "contact_phone",
      "product", "country", "from_number",
    ];
    where.push("(" + fields.map((field) => `instr(lower(${field}), ?) > 0`).join(" OR ") + ")");
    values.push(...fields.map(() => search));
  }
  const limit = Math.max(1, Math.min(integer(params.get("limit"), 50), 200));
  const offset = integer(params.get("offset"), 0);
  const [leads, callerTypes] = await db.batch<{ caller_type: string | null }>([
    db.prepare(`
      SELECT ${tableColumns.join(", ")} FROM leads
      ${where.length ? "WHERE " + where.join(" AND ") : ""}
      ORDER BY ${orderBy} LIMIT ? OFFSET ?
    `).bind(...values, limit, offset),
    db.prepare(`
      SELECT DISTINCT caller_type FROM leads
      WHERE caller_type IS NOT NULL ORDER BY caller_type COLLATE NOCASE
    `),
  ]);
  return json({
    leads: leads.results,
    caller_types: callerTypes.results.map((row) => row.caller_type),
  });
}

async function patchLead(request: Request, db: D1Database, callId: string) {
  let patch: Record<string, unknown>;
  try {
    const body: unknown = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body))
      return json({ error: "Expected a JSON object" }, 400);
    patch = body as Record<string, unknown>;
  } catch {
    return json({ error: "Invalid JSON" }, 400);
  }

  const updates: string[] = [];
  const values: (string | null)[] = [];
  for (const [field, value] of Object.entries(patch)) {
    if (field !== "status" && field !== "notes" && field !== "assigned_office")
      return json({ error: "Only status, notes and assigned_office can be edited" }, 400);
    if (typeof value !== "string" && value !== null)
      return json({ error: "Expected a string or null" }, 400);
    if (field === "status" && (value === null || !statuses.includes(value)))
      return json({ error: "Invalid status" }, 400);
    if (field === "assigned_office" && value !== null && !offices.includes(value))
      return json({ error: "Invalid assigned office" }, 400);
    updates.push(`${field} = ?`);
    values.push(value);
  }
  if (!updates.length) return json({ error: "No changes supplied" }, 400);

  const lead = await db.prepare(`
    UPDATE leads SET ${updates.join(", ")}, updated_at = MAX(updated_at, ?)
    WHERE call_id = ? RETURNING *
  `).bind(...values, new Date().toISOString(), callId).first();
  return lead ? json(lead) : json({ error: "Lead not found" }, 404);
}

function csvCell(value: string | number | null) {
  if (value === null) return "";
  if (typeof value === "number") return String(value);
  // Prevent caller-controlled cells from being evaluated by spreadsheets.
  const safe = /^[\t\r\n]|^\s*[=+@-]/.test(value) ? "'" + value : value;
  return '"' + safe.replaceAll('"', '""') + '"';
}

async function exportLeads(db: D1Database) {
  const { results } = await db.prepare(`
    SELECT ${exportColumns.join(", ")} FROM leads ORDER BY ${orderBy}
  `).all<Record<string, string | number | null>>();
  const lines = [
    exportColumns.join(","),
    ...results.map((row) => exportColumns.map((column) => csvCell(row[column])).join(",")),
  ];
  return new Response(lines.join("\r\n") + "\r\n", {
    headers: crmHeaders({
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="aprirose-call-leads.csv"',
    }),
  });
}

export async function handleCrm(
  request: Request,
  url: URL,
  db: D1Database,
  secret: string | undefined,
): Promise<Response> {
  if (!await authorized(request.headers.get("Authorization"), secret)) {
    return json({ error: "Authentication required" }, 401, {
      "WWW-Authenticate": 'Basic realm="Aprirose CRM"',
    });
  }

  const { pathname } = url;
  const { method } = request;
  try {
    if (pathname === "/crm" || pathname === "/crm/") {
      if (method !== "GET" && method !== "HEAD") return methodNotAllowed("GET, HEAD");
      const nonce = crypto.randomUUID();
      return new Response(method === "HEAD" ? null : crmPage(nonce, statuses, offices), {
        headers: crmHeaders({
          "Content-Type": "text/html; charset=utf-8",
          "Content-Security-Policy": `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'`,
          "Referrer-Policy": "no-referrer",
        }),
      });
    }
    if (pathname === "/api/crm/leads")
      return method === "GET" ? await listLeads(db, url.searchParams) : methodNotAllowed("GET");
    if (pathname === "/api/crm/leads.csv")
      return method === "GET" ? await exportLeads(db) : methodNotAllowed("GET");

    const match = /^\/api\/crm\/leads\/([^/]+)$/.exec(pathname);
    if (!match) return json({ error: "Not found" }, 404);
    let callId: string;
    try {
      callId = decodeURIComponent(match[1]);
    } catch {
      return json({ error: "Invalid call ID" }, 400);
    }
    if (method === "PATCH") return await patchLead(request, db, callId);
    if (method !== "GET") return methodNotAllowed("GET, PATCH");

    const lead = await db.prepare("SELECT * FROM leads WHERE call_id = ?").bind(callId).first();
    return lead ? json(lead) : json({ error: "Lead not found" }, 404);
  } catch {
    console.error("crm request failed");
    return json({ error: "CRM request failed" }, 500);
  }
}
