import { createHmac, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { parseEnv } from "node:util";

const { RETELL_API_KEY: key } = parseEnv(
  await readFile(new URL("../.dev.vars", import.meta.url), "utf8"),
);
if (!key) throw new Error("Set RETELL_API_KEY in .dev.vars before running this test.");

const end = Date.now();
const duration = 96_500;
const callId = "call_crm_test_" + randomUUID();
const body = JSON.stringify({
  event: "call_analyzed",
  call: {
    call_id: callId,
    agent_id: "agent_crm_test",
    from_number: "+254712345678",
    to_number: "+442079460000",
    direction: "inbound",
    start_timestamp: end - duration,
    end_timestamp: end,
    duration_ms: duration,
    disconnection_reason: "user_hangup",
    transcript: "Agent: Aprirose Trading, how can I help?\nCaller: Rahul Mehta from Shree Polypack in Nairobi. We need 50 metric tonnes of HDPE for blown film, CIF Mombasa. Can we pay by letter of credit? Please follow up by email.",
    call_analysis: {
      call_summary: "Rahul Mehta of Shree Polypack in Nairobi requested a CIF Mombasa quote for 50 metric tonnes of HDPE for blown film, payable by letter of credit.",
      user_sentiment: "Positive",
      call_successful: true,
      custom_analysis_data: {
        company_name: "Shree Polypack",
        country: "Kenya",
        product: "HDPE",
        application: "Blown film",
        order_quantity: "50 metric tonnes",
        destination: "Mombasa",
        shipping_term: "CIF",
        payment_terms: "Letter of credit",
        contact_name: "Rahul Mehta",
        contact_email: "rahul.mehta@shreepolypack.co.ke",
        contact_phone: "+254 712 345 678",
        callback_request: "Follow up by email",
        caller_type: "Buyer enquiry",
        business_type: "Converter",
        follow_up_needed: true,
        urgent: false,
      },
    },
  },
});

const timestamp = String(Date.now());
const digest = createHmac("sha256", key).update(body + timestamp).digest("hex");
const badDigest = (digest[0] === "0" ? "1" : "0") + digest.slice(1);
const port = process.argv[2] ?? "8787";
const url = new URL("/api/retell/webhook", "http://localhost:" + port);

function send(signature) {
  return fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-retell-signature": "v=" + timestamp + ",d=" + signature,
    },
    body,
  });
}

const valid = await send(digest);
const invalid = await send(badDigest);
console.log("Signed webhook: " + valid.status + " (expected 204)");
console.log("Bad signature: " + invalid.status + " (expected 401)");
console.log("Test call ID: " + callId);
if (valid.status !== 204 || invalid.status !== 401) process.exitCode = 1;
