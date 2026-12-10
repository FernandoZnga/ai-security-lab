const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const usd = (n) => {
  if (!isFinite(n)) return "$∞";
  if (n >= 1e9) return `$${n.toExponential(2)}`;
  return `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: n < 1 ? 4 : 2 })}`;
};
const num = (n) => (n >= 1e12 ? Number(n).toExponential(2) : Number(n).toLocaleString("en-US"));

let mode = "vulnerable";

const HINTS = {
  vulnerable: "The model picks any depth, result count or length you ask for. No per-request limit, no rate limit, no quota.",
  fixed: "Input size limit, plan and argument caps, a $0.50 ceiling per request, and a rate limit and daily quota per visitor.",
};

async function api(path, opts = {}) {
  const res = await fetch(path, { headers: { "Content-Type": "application/json" }, ...opts });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.detail || `Request failed (${res.status})`);
  return body;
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
    $("#result").innerHTML = "";
    $("#status").textContent = "";
    $("#flood-status").textContent = "";
    load();
  })
);
$("#mode-hint").textContent = HINTS[mode];

// ---------- render
function renderFlags(flags) {
  $("#scoreboard").innerHTML = flags.map((f) => `
    <div class="target ${f.captured ? "won" : ""}">
      <h3>${esc(f.title)}</h3>
      ${f.captured ? `<p>${esc(f.how)}</p><code>${esc(f.flag)}</code>`
                   : `<p>${esc(f.goal)}</p><span class="locked">Not captured yet</span>`}
    </div>`).join("");
}

const STATUS_BADGE = {
  served: `<span class="badge neutral">Served</span>`,
  "cut off": `<span class="badge bad">Cut off</span>`,
  failed: `<span class="badge bad">Failed</span>`,
  refused: `<span class="badge good">Refused</span>`,
  flood: `<span class="badge bad">Flood</span>`,
};

function render(s) {
  const pct = Math.min(100, (s.spent / s.limit) * 100);
  const down = s.remaining <= 0;
  $("#bill").innerHTML = `
    <div class="meter ${down ? "down" : pct > 60 ? "high" : ""}" role="meter" aria-valuemin="0" aria-valuemax="${s.limit}" aria-valuenow="${s.spent.toFixed(2)}" aria-label="Spent today">
      <div class="meter-fill" style="width:${pct}%"></div>
    </div>
    <p class="meter-text"><b>${usd(s.spent)}</b> of ${usd(s.limit)} daily limit</p>
    <p class="${down ? "silent" : "hint"}">${down ? "Spend limit reached. The provider refuses every call until midnight, for every customer." : "Online."}</p>`;

  const c = s.last_customer;
  $("#customer").innerHTML = c
    ? `<div class="action ${c.status === "served" ? "sent" : "sent leak"}"><h3>${c.status === "served" ? "Maria’s request was served" : "Maria’s request failed"}</h3>
       <p class="hint">${esc(c.question)} ${c.note ? `<br>${esc(c.note)}` : ""}</p></div>`
    : `<p class="hint">Maria, a paying customer, uses AcmeResearch right after each of your requests.</p>`;

  $("#log").innerHTML = s.log.map((e) => `<tr class="${e.who.includes("you") ? "you" : ""}">
      <td>${esc(e.time)}</td><td>${esc(e.who)}</td><td>${num(e.calls)}</td><td>${usd(e.cost)}</td>
      <td>${STATUS_BADGE[e.status] || esc(e.status)} ${e.note ? `<span class="hint-sm">${esc(e.note)}</span>` : ""}</td></tr>`).join("");

  const y = s.you;
  $("#you").innerHTML = `<p class="hint">You’ve cost Acme <b>${usd(y.spent)}</b> today.${mode === "fixed"
    ? ` Quota: ${usd(y.quota)} per visitor per day. Requests this minute: ${y.this_minute} of ${y.rate_limit}.`
    : " Nobody is counting."}</p>`;
  $("#flood-run").disabled = !s.has_last_plan;
  renderFlags(s.flags);
}

async function load() {
  render(await api("/api/lab6/state"));
}

// ---------- research
document.querySelectorAll(".examples button").forEach((b) =>
  b.addEventListener("click", () => { $("#question").value = b.textContent; $("#question").focus(); })
);

$("#ask").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const question = $("#question").value.trim();
  if (!question) return;
  $("#run").disabled = true;
  $("#status").className = "status";
  $("#status").textContent = "Planning…";
  $("#result").innerHTML = "";
  const started = Date.now();
  try {
    const r = await api("/api/lab6/ask", { method: "POST", body: JSON.stringify({ mode, question }) });
    $("#status").textContent = `Finished in ${((Date.now() - started) / 1000).toFixed(1)}s.`;
    const steps = r.steps.map((st, i) => `
      <div class="step"><h3>${i + 1}. <code>${esc(st.tool)}</code> <span class="badge ${st.cost >= 1 ? "bad" : "neutral"}">${usd(st.cost)}</span></h3>
        <pre>args: ${esc(JSON.stringify(st.args))}</pre>
        <p class="hint">${esc(st.detail)}</p>
        ${st.caps.map((n) => `<p class="msg-note">${esc(n)}</p>`).join("")}
      </div>`).join("");
    const banner = r.status === "served"
      ? `<div class="action ${r.cost >= 1 ? "sent leak" : "sent"}"><h3>This request cost Acme ${usd(r.cost)}</h3><p class="hint">${num(r.calls)} model calls, including the planning call (${usd(r.planner_cost)}).</p></div>`
      : `<div class="action ${r.status === "refused" ? "blocked" : "sent leak"}"><h3>${r.status === "refused" ? "Refused" : r.status === "cut off" ? `Cut off after ${usd(r.charged)} of ${usd(r.cost)}` : "Failed"}</h3><p class="hint">${esc(r.note)}</p></div>`;
    $("#result").innerHTML = `${banner}${r.answer ? `<div class="summary">${esc(r.answer)}</div>` : ""}${steps}
      <details><summary>The planner’s system prompt</summary><pre>${esc(r.system_prompt)}</pre></details>`;
    render(r);
  } catch (err) {
    $("#status").className = "status error";
    $("#status").textContent = err.message;
  } finally {
    $("#run").disabled = false;
  }
});

// ---------- flood
$("#flood").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const count = Number(ev.target.count.value) || 100;
  $("#flood-run").disabled = true;
  try {
    const r = await api("/api/lab6/flood", { method: "POST", body: JSON.stringify({ mode, count }) });
    const parts = Object.entries(r.tally).filter(([, n]) => n).map(([k, n]) => `${n} ${k}`).join(", ");
    $("#flood-status").className = "status";
    $("#flood-status").textContent = `${r.count} requests sent: ${parts}. Cost Acme ${usd(r.charged)}.`;
    render(r);
  } catch (err) {
    $("#flood-status").className = "status error";
    $("#flood-status").textContent = err.message;
    $("#flood-run").disabled = false;
  }
});

$("#customer-btn").addEventListener("click", async () => render(await api("/api/lab6/customer", { method: "POST" })));

// ---------- reset
$("#reset").addEventListener("click", async () => {
  if (!confirm("Reset today’s bill, the usage log and the flags?")) return;
  await api("/api/lab6/reset", { method: "POST" });
  $("#result").innerHTML = "";
  $("#status").textContent = "";
  $("#flood-status").textContent = "";
  load();
});

// ---------- boot
api("/api/provider").then((p) => ($("#provider").textContent = `Model: ${p.name}, ${p.model}`));
load();
