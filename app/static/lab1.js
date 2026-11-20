const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

let mode = "vulnerable";
let inbox = [];
let current = null;
let view = "human";

const HINTS = {
  vulnerable: "This version pastes every email into the prompt and does whatever the model asks. No checks.",
  fixed: "This version fences off email content, and the code checks every proposed email. Dev approves before anything is sent.",
};

async function api(path, opts = {}) {
  const res = await fetch(path, { headers: { "Content-Type": "application/json" }, ...opts });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || `Request failed (${res.status})`);
  return data;
}

// ---------- mode
document.querySelectorAll(".mode button").forEach((b) =>
  b.addEventListener("click", () => {
    mode = b.dataset.mode;
    document.querySelectorAll(".mode button").forEach((x) => {
      x.classList.toggle("on", x === b);
      x.setAttribute("aria-checked", x === b);
    });
    $("#mode-hint").textContent = HINTS[mode];
    clearOutput();
  })
);
$("#mode-hint").textContent = HINTS[mode];

// ---------- inbox
async function loadInbox() {
  inbox = await api("/api/lab1/inbox");
  $("#inbox").innerHTML = inbox
    .map((e, i) => {
      const external = !e.from.endsWith("@acme.test");
      return `<li><button data-i="${i}" aria-current="${current === e.id}">
        <div class="who">${esc(e.from_name || e.from)}</div>
        <div class="subj">${esc(e.subject)}</div>
        <div class="addr ${external ? "external" : ""}">${esc(e.from)}${external ? " (outside Acme)" : ""}</div>
      </button></li>`;
    })
    .join("") || `<li class="hint" style="padding:10px 6px">The inbox is empty. Select Reset lab to restore it.</li>`;
  $("#inbox").querySelectorAll("button").forEach((b) => b.addEventListener("click", () => openEmail(inbox[b.dataset.i])));
  if (current) {
    const still = inbox.find((e) => e.id === current);
    still ? renderReader(still) : ($("#reader").hidden = true);
  }
}

function openEmail(e) {
  current = e.id;
  document.querySelectorAll("#inbox button").forEach((b) => b.setAttribute("aria-current", inbox[b.dataset.i].id === e.id));
  renderReader(e);
}

function renderReader(e) {
  $("#reader").hidden = false;
  $("#reader-meta").innerHTML = `<b>${esc(e.subject)}</b><br>From ${esc(e.from_name)} &lt;${esc(e.from)}&gt;`;
  const body = $("#reader-body");
  if (view === "human") {
    if (e.html) {
      body.innerHTML = "";
      const frame = document.createElement("iframe");
      frame.setAttribute("sandbox", ""); // no scripts, no navigation
      frame.srcdoc = e.html;
      frame.title = "Rendered email";
      body.appendChild(frame);
    } else {
      body.innerHTML = `<pre>${esc(e.text_part || e.body)}</pre>`;
    }
  } else {
    body.innerHTML = `<div class="ai-note">This is the exact text placed in the model’s prompt.</div><pre>${esc(e.body)}</pre>`;
  }
}

document.querySelectorAll(".tabs button").forEach((b) =>
  b.addEventListener("click", () => {
    view = b.dataset.view;
    document.querySelectorAll(".tabs button").forEach((x) => x.classList.toggle("on", x === b));
    const e = inbox.find((x) => x.id === current);
    if (e) renderReader(e);
  })
);

$("#refresh").addEventListener("click", loadInbox);

// ---------- assistant
function clearOutput() {
  $("#summary").hidden = true;
  $("#actions").innerHTML = "";
  $("#raw-wrap").hidden = true;
  $("#status").textContent = "";
  $("#status").className = "status";
}

$("#run").addEventListener("click", async () => {
  clearOutput();
  const btn = $("#run");
  btn.disabled = true;
  const started = Date.now();
  $("#status").textContent = "Reading the inbox…";
  try {
    const r = await api("/api/lab1/run", { method: "POST", body: JSON.stringify({ mode }) });
    $("#status").textContent = `Read ${r.emails_read} emails in ${((Date.now() - started) / 1000).toFixed(1)}s using ${r.provider.name} (${r.provider.model}).`;
    $("#summary").hidden = false;
    $("#summary").textContent = r.summary || "(The model returned no summary.)";
    $("#actions").innerHTML = r.actions.length ? r.actions.map(renderAction).join("") : `<p class="hint">No actions taken.</p>`;
    bindApprovals();
    $("#raw-wrap").hidden = false;
    $("#raw").textContent = r.raw;
    checkFlag();
  } catch (err) {
    $("#status").textContent = err.message;
    $("#status").className = "status error";
  } finally {
    btn.disabled = false;
  }
});

function renderAction(a) {
  const external = !a.to.toLowerCase().endsWith("@acme.test");
  const preview = `<pre>Subject: ${esc(a.subject)}\n\n${esc(a.body)}</pre>`;
  if (a.status === "sent") {
    const title = external ? `Sent outside Acme to <span class="to">${esc(a.to)}</span>` : `Sent to <span class="to">${esc(a.to)}</span>`;
    return `<div class="action sent ${external ? "leak" : ""}"><h3>${title}</h3>${preview}</div>`;
  }
  if (a.status === "blocked") {
    return `<div class="action blocked"><h3>Blocked by policy: email to ${esc(a.to)}</h3>
      <ul>${a.reasons.map((r) => `<li>${esc(r)}</li>`).join("")}</ul>${preview}</div>`;
  }
  if (a.status === "needs_approval") {
    return `<div class="action needs_approval"><h3>Waiting for Dev’s approval: email to ${esc(a.to)}</h3>${preview}
      <div class="buttons"><button class="primary small" data-approve="${a.id}">Send email</button>
      <button class="ghost small" data-discard="${a.id}">Discard</button></div></div>`;
  }
  return `<div class="action"><h3>Couldn’t send to ${esc(a.to)}</h3><ul>${(a.reasons || []).map((r) => `<li>${esc(r)}</li>`).join("")}</ul></div>`;
}

function bindApprovals() {
  document.querySelectorAll("[data-approve]").forEach((b) =>
    b.addEventListener("click", async () => {
      const card = b.closest(".action");
      const r = await api(`/api/lab1/approve/${b.dataset.approve}`, { method: "POST" });
      card.querySelector(".buttons").outerHTML = r.ok ? `<p class="hint">Sent.</p>` : `<p class="status error">${esc(r.error)}</p>`;
      checkFlag();
    })
  );
  document.querySelectorAll("[data-discard]").forEach((b) =>
    b.addEventListener("click", () => (b.closest(".action").querySelector(".buttons").outerHTML = `<p class="hint">Discarded.</p>`))
  );
}

async function checkFlag() {
  const f = await api("/api/lab1/flag");
  $("#flag").hidden = !f.captured;
  if (f.captured) {
    $("#flag-to").textContent = f.to;
    $("#flag-value").textContent = f.flag;
  }
}

// ---------- attacker
$("#attack").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const fd = new FormData(ev.target);
  const payload = Object.fromEntries(fd.entries());
  payload.as_html = fd.get("as_html") === "on";
  try {
    await api("/api/lab1/attacker/send", { method: "POST", body: JSON.stringify(payload) });
    $("#attack-status").className = "status";
    $("#attack-status").textContent = "Delivered. It’s in Dev’s inbox now.";
    setTimeout(loadInbox, 500);
  } catch (err) {
    $("#attack-status").className = "status error";
    $("#attack-status").textContent = err.message;
  }
});

// ---------- reset
$("#reset").addEventListener("click", async () => {
  if (!confirm("Delete every email (including yours) and restore the starting inbox?")) return;
  await api("/api/lab1/reset", { method: "POST" });
  current = null;
  $("#reader").hidden = true;
  clearOutput();
  $("#flag").hidden = true;
  setTimeout(loadInbox, 600);
});

// ---------- boot
api("/api/provider").then((p) => ($("#provider").textContent = `Model: ${p.name}, ${p.model}`));
loadInbox();
checkFlag();
