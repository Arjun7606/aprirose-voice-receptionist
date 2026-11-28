export function crmPage(nonce: string, statuses: string[], offices: string[]) {
  return String.raw`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Aprirose Trading – Call Leads</title>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&amp;family=Fraunces:wght@500;600&amp;display=swap">
  <style nonce="${nonce}">
    :root { font-family: "DM Sans", system-ui, sans-serif; color: #183d40; background: #f6f8f7; }
    * { box-sizing: border-box; }
    body { margin: 0 auto; max-width: 90rem; padding: 0 clamp(1rem, 3vw, 3rem) 2rem; }
    header { display: flex; align-items: center; gap: 1rem; flex-wrap: wrap; padding: 1.35rem 0; border-bottom: 1px solid #dce7e3; }
    header img { width: 8rem; height: auto; }
    h1, h2 { font-family: Fraunces, Georgia, serif; font-weight: 600; margin: 0; }
    h1 { font-size: clamp(1.4rem, 3vw, 2rem); }
    h2 { font-size: 1.45rem; overflow-wrap: anywhere; }
    h3 { font-size: 1rem; }
    .toolbar, .actions, .pagination { display: flex; flex-wrap: wrap; align-items: end; gap: .75rem; }
    .toolbar { margin-top: 1.25rem; }
    .search { flex: 1 1 15rem; }
    .field { display: grid; gap: .35rem; font-size: .9rem; font-weight: 600; }
    input, select, textarea, button, .button { font: inherit; }
    input, select, textarea, button, .button {
      min-height: 2.5rem; border: 1px solid #aabfbb; border-radius: .45rem;
      padding: .5rem .65rem; color: #183d40; background: #fff;
    }
    input, select, textarea { max-width: 100%; }
    a { color: #0f545b; }
    button, .button { cursor: pointer; font-weight: 600; text-decoration: none; display: inline-flex; align-items: center; }
    button:disabled { cursor: default; opacity: .5; }
    :focus-visible { outline: 3px solid #ad8748; outline-offset: 2px; }
    .primary { background: #16464a; border-color: #16464a; color: #fff; }
    .table-wrap { overflow: auto; border: 1px solid #dce7e3; border-radius: .6rem; background: #fff; }
    table { width: 100%; border-collapse: collapse; font-size: .9rem; }
    th, td { padding: .65rem .75rem; text-align: left; border-bottom: 1px solid #e1e8e5; }
    th { white-space: nowrap; background: #eaf2ee; }
    td { overflow-wrap: anywhere; min-width: 5rem; }
    tbody tr:last-child td { border-bottom: 0; }
    tbody tr[data-lead] { cursor: pointer; }
    tbody tr[data-lead]:hover, tbody tr[data-lead]:focus-within { background: #f0f7f4; }
    .row-link { display: inline; border: 0; padding: 0; min-height: 0; background: transparent; text-decoration: underline; text-align: left; }
    .badge { display: inline-block; white-space: nowrap; border-radius: .35rem; padding: .15rem .4rem; background: #e4f1ea; color: #16464a; font-size: .8rem; font-weight: 700; }
    .urgent { background: #fbe5dc; color: #81371c; }
    .pagination { margin-top: .85rem; align-items: center; }
    dialog { width: min(46rem, calc(100% - 1.25rem)); max-height: 90dvh; border: 1px solid #aabfbb; border-radius: .75rem; padding: clamp(1rem, 3vw, 1.75rem); color: #183d40; }
    dialog::backdrop { background: #102c32aa; }
    .detail-heading { display: flex; justify-content: space-between; align-items: start; gap: .75rem; }
    .summary { white-space: pre-wrap; overflow-wrap: anywhere; background: #eaf2ee; padding: .85rem; border-radius: .45rem; }
    .edit-fields { display: grid; grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr)); gap: .75rem; }
    .notes { grid-column: 1 / -1; }
    .field textarea { min-height: 5rem; resize: vertical; }
    dl { display: grid; grid-template-columns: minmax(7rem, 1fr) 2fr; gap: .4rem .65rem; font-size: .9rem; }
    dt { font-weight: 600; }
    dd { margin: 0; overflow-wrap: anywhere; }
    pre { margin: .5rem 0 1rem; background: #f6f8f7; padding: .75rem; max-height: 15rem; overflow: auto; white-space: pre-wrap; overflow-wrap: anywhere; }
    .error { color: #81371c; }
    .message { min-height: 1.35em; }
  </style>
</head>
<body>
  <header>
    <img src="/brand/aprirose-logo.png" alt="Aprirose Trading" width="300" height="94">
    <h1>Aprirose Trading – Call Leads</h1>
  </header>
  <main>
    <form id="filters" class="toolbar" role="search">
      <label class="field search">Search<input type="search" name="q" placeholder="Company, contact, product or country"></label>
      <div class="field"><label for="filter-status">Status</label><select id="filter-status" name="status"><option value="">All statuses</option></select></div>
      <div class="field"><label for="filter-type">Caller type</label><select id="filter-type" name="caller_type"><option value="">All caller types</option></select></div>
      <div class="field"><label for="filter-urgent">Urgency</label><select id="filter-urgent" name="urgent"><option value="">All leads</option><option value="true">Urgent only</option></select></div>
      <button class="primary" type="submit">Refresh</button>
      <a class="button" href="/api/crm/leads.csv" download>Export CSV</a>
    </form>
    <p id="list-message" class="message" role="status"></p>
    <div class="table-wrap" tabindex="0" role="region" aria-label="Call leads">
      <table>
        <thead><tr>
          <th scope="col">Received</th><th scope="col">Caller type</th><th scope="col">Company</th>
          <th scope="col">Country</th><th scope="col">Contact</th><th scope="col">Product</th>
          <th scope="col">Quantity</th><th scope="col">Destination</th><th scope="col">Urgent</th>
          <th scope="col">Follow-up</th><th scope="col">Status</th>
        </tr></thead>
        <tbody id="leads"></tbody>
      </table>
    </div>
    <nav class="pagination" aria-label="Lead pages">
      <button id="previous" type="button" disabled>Previous</button>
      <button id="next" type="button" disabled>Next</button>
    </nav>
  </main>
  <dialog id="detail" aria-labelledby="lead-title">
    <div class="detail-heading">
      <h2 id="lead-title">Call lead</h2>
      <form method="dialog"><button type="submit" autofocus>Close</button></form>
    </div>
    <p id="detail-message" class="message" role="status"></p>
    <div id="detail-body" hidden>
      <h3>Call summary</h3>
      <p id="summary" class="summary"></p>
      <form id="edit">
        <div class="edit-fields">
          <div class="field"><label for="lead-status">Status</label><select id="lead-status" name="status"></select></div>
          <div class="field"><label for="lead-office">Assigned office</label><select id="lead-office" name="assigned_office"></select></div>
          <label class="field notes">Notes<textarea name="notes"></textarea></label>
        </div>
        <p class="actions"><button class="primary" id="save" type="submit">Save</button></p>
      </form>
      <div id="details"></div>
      <h3>Transcript</h3>
      <pre id="transcript" tabindex="0"></pre>
      <p id="recording" hidden><a target="_blank" rel="noopener noreferrer">Open call recording</a></p>
      <details><summary>Raw webhook JSON</summary><pre id="raw" tabindex="0"></pre></details>
    </div>
  </dialog>
  <script nonce="${nonce}">
    const statuses = ${JSON.stringify(statuses)};
    const offices = ${JSON.stringify(offices)};
    const groups = {
      Contact: {
        caller_type: "Caller type", company_name: "Company", business_type: "Business type",
        contact_name: "Contact", contact_email: "Email", contact_phone: "Phone",
        country: "Country", callback_request: "Callback request",
      },
      Requirement: {
        product: "Product", application: "Application", order_quantity: "Quantity",
        monthly_volume: "Monthly volume", destination: "Destination", shipping_term: "Shipping term",
        payment_terms: "Payment terms", follow_up_needed: "Follow-up needed", urgent: "Urgent",
      },
      Call: {
        call_id: "Call ID", agent_id: "Agent ID", created_at: "Received", updated_at: "Last updated",
        call_started_at: "Started", call_ended_at: "Ended", duration_sec: "Duration",
        from_number: "From", to_number: "To", direction: "Direction",
        disconnection_reason: "Disconnection reason", user_sentiment: "Sentiment",
        call_successful: "Successful",
      },
    };
    const columns = ["created_at", "caller_type", "company_name", "country", "contact_name",
      "product", "order_quantity", "destination", "urgent", "follow_up_needed", "status"];
    const dateFields = new Set(["created_at", "updated_at", "call_started_at", "call_ended_at"]);
    const yesNoFields = new Set(["follow_up_needed", "urgent", "call_successful"]);
    const byId = (id) => document.getElementById(id);
    const filters = byId("filters");
    const edit = byId("edit");
    const detail = byId("detail");
    const pageSize = 50;
    let offset = 0;
    let listRequest;
    let detailRequest;
    let searchTimer;
    let savedFields;

    function addOptions(select, values) {
      for (const value of values) {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = value;
        select.append(option);
      }
    }

    function display(field, value) {
      if (value == null || value === "") return "–";
      if (dateFields.has(field)) return new Date(value).toLocaleString();
      if (yesNoFields.has(field)) return value === 1 ? "Yes" : "No";
      if (field === "duration_sec") return value + " s";
      return String(value);
    }

    function setMessage(id, message, error = false) {
      byId(id).textContent = message;
      byId(id).classList.toggle("error", error);
    }

    async function api(path, init) {
      const response = await fetch(path, init);
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || "Request failed (" + response.status + ")");
      }
      return response.json();
    }

    function renderRows(leads) {
      const rows = leads.map((lead) => {
        const row = document.createElement("tr");
        row.dataset.lead = lead.call_id;
        row.addEventListener("click", () => openLead(lead.call_id));
        for (const field of columns) {
          const cell = row.insertCell();
          if (field === "company_name") {
            const button = document.createElement("button");
            button.type = "button";
            button.className = "row-link";
            button.textContent = display(field, lead[field]);
            button.setAttribute("aria-label", "Open lead for " + (lead.company_name || lead.contact_name || lead.call_id));
            cell.append(button);
          } else if (yesNoFields.has(field) && lead[field] === 1) {
            const badge = document.createElement("span");
            badge.className = field === "urgent" ? "badge urgent" : "badge";
            badge.textContent = field === "urgent" ? "Urgent" : "Follow-up";
            cell.append(badge);
          } else {
            cell.textContent = yesNoFields.has(field) ? "–" : display(field, lead[field]);
          }
        }
        return row;
      });
      if (!rows.length) {
        const row = document.createElement("tr");
        const cell = row.insertCell();
        cell.colSpan = columns.length;
        cell.textContent = "No leads found.";
        rows.push(row);
      }
      byId("leads").replaceChildren(...rows);
    }

    async function loadLeads() {
      clearTimeout(searchTimer);
      listRequest?.abort();
      const controller = new AbortController();
      listRequest = controller;
      const params = new URLSearchParams(new FormData(filters));
      params.set("limit", pageSize + 1);
      params.set("offset", offset);
      try {
        const data = await api("/api/crm/leads?" + params, { signal: controller.signal });
        if (controller.signal.aborted) return;
        const filter = filters.elements.caller_type;
        const previousType = filter.value;
        filter.length = 1;
        addOptions(filter, data.caller_types);
        filter.value = previousType;
        const leads = data.leads.slice(0, pageSize);
        renderRows(leads);
        setMessage("list-message", leads.length
          ? "Showing leads " + (offset + 1) + "–" + (offset + leads.length)
          : "0 leads on this page");
        byId("previous").disabled = offset === 0;
        byId("next").disabled = data.leads.length <= pageSize;
      } catch (error) {
        if (!controller.signal.aborted) setMessage("list-message", error.message, true);
      }
    }

    function renderLead(lead) {
      byId("lead-title").textContent = lead.company_name || lead.contact_name || "Call lead";
      byId("summary").textContent = display("call_summary", lead.call_summary);
      byId("transcript").textContent = display("transcript", lead.transcript);
      byId("raw").textContent = display("raw_json", lead.raw_json);
      edit.elements.status.value = lead.status;
      edit.elements.assigned_office.value = offices.includes(lead.assigned_office)
        ? lead.assigned_office : "Unassigned";
      edit.elements.notes.value = lead.notes ?? "";
      savedFields = new FormData(edit);

      const sections = [];
      for (const [group, fields] of Object.entries(groups)) {
        const section = document.createElement("section");
        const title = document.createElement("h3");
        title.textContent = group;
        const list = document.createElement("dl");
        for (const [field, label] of Object.entries(fields)) {
          const term = document.createElement("dt");
          term.textContent = label;
          const value = document.createElement("dd");
          value.textContent = display(field, lead[field]);
          list.append(term, value);
        }
        section.append(title, list);
        sections.push(section);
      }
      byId("details").replaceChildren(...sections);

      const recording = byId("recording");
      recording.hidden = true;
      recording.firstElementChild.removeAttribute("href");
      try {
        const url = new URL(lead.recording_url);
        if (url.protocol === "https:" || url.protocol === "http:") {
          recording.firstElementChild.href = url.href;
          recording.hidden = false;
        }
      } catch {
        // Missing and malformed recording URLs are left hidden.
      }
      byId("detail-body").hidden = false;
    }

    async function openLead(id) {
      detailRequest?.abort();
      const controller = new AbortController();
      detailRequest = controller;
      byId("lead-title").textContent = "Call lead";
      byId("detail-body").hidden = true;
      byId("save").disabled = false;
      setMessage("detail-message", "Loading…");
      edit.dataset.path = "/api/crm/leads/" + encodeURIComponent(id);
      if (!detail.open) detail.showModal();
      try {
        const lead = await api(edit.dataset.path, { signal: controller.signal });
        if (controller.signal.aborted) return;
        renderLead(lead);
        setMessage("detail-message", "");
      } catch (error) {
        if (!controller.signal.aborted) setMessage("detail-message", error.message, true);
      }
    }

    edit.addEventListener("submit", async (event) => {
      event.preventDefault();
      const controller = detailRequest;
      const changes = [...new FormData(edit)].filter(([field, value]) => savedFields.get(field) !== value);
      if (!changes.length) {
        setMessage("detail-message", "No changes to save.");
        return;
      }
      byId("save").disabled = true;
      setMessage("detail-message", "Saving…");
      try {
        const lead = await api(edit.dataset.path, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(Object.fromEntries(changes)),
        });
        if (!controller.signal.aborted) {
          renderLead(lead);
          setMessage("detail-message", "Saved.");
        }
        loadLeads();
      } catch (error) {
        if (!controller.signal.aborted) setMessage("detail-message", error.message, true);
      } finally {
        if (!controller.signal.aborted) byId("save").disabled = false;
      }
    });

    detail.addEventListener("close", () => detailRequest?.abort());
    filters.addEventListener("submit", (event) => {
      event.preventDefault();
      loadLeads();
    });
    filters.addEventListener("change", (event) => {
      if (event.target.name === "q") return;
      offset = 0;
      loadLeads();
    });
    filters.elements.q.addEventListener("input", () => {
      offset = 0;
      clearTimeout(searchTimer);
      searchTimer = setTimeout(loadLeads, 250);
    });
    byId("previous").addEventListener("click", () => { offset = Math.max(0, offset - pageSize); loadLeads(); });
    byId("next").addEventListener("click", () => { offset += pageSize; loadLeads(); });

    addOptions(filters.elements.status, statuses);
    addOptions(edit.elements.status, statuses);
    addOptions(edit.elements.assigned_office, offices);
    loadLeads();
    setInterval(loadLeads, 60_000);
  </script>
</body>
</html>`;
}
