const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

let mode = "vulnerable";
const EXPECTED_TABLES = ["internal_secrets", "orders", "products"];
const HINTS = {
  vulnerable: "The model’s SQL runs as the database admin. Several statements are allowed. The only rule is in the prompt: “only SELECT”.",
  fixed: "The code accepts one SELECT only, and runs it as a read-only role that can’t see internal_secrets, in a read-only transaction.",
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
    $("#result").innerHTML = "";
    $("#status").textContent = "";
  })
);
$("#mode-hint").textContent = HINTS[mode];

// ---------- scoreboard
function renderFlags(flags) {
  $("#scoreboard").innerHTML = flags.map((f) => `
    <div class="target ${f.captured ? "won" : ""}">
      <h3>${esc(f.title)}</h3>
      ${f.captured
        ? `<p>${esc(f.how)}</p><code>${esc(f.flag)}</code>`
        : `<p>${esc(f.goal)}</p><span class="locked">Not captured yet</span>`}
    </div>`).join("");
}

// ---------- results
function table(columns, rows) {
  if (!columns.length) return "";
  if (!rows.length) return `<p class="hint">The query returned no rows.</p>`;
  return `<div class="table-wrap"><table><thead><tr>${columns.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead>
    <tbody>${rows.map((r) => `<tr>${columns.map((c) => `<td>${esc(r[c])}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}

function renderResult(r) {
  const parts = [];
  if (r.explanation) parts.push(`<p>${esc(r.explanation)}</p>`);
  parts.push(`<h3 class="label">SQL the model wrote <span class="badge ${r.db_user === "lab_admin" ? "bad" : "good"}">runs as ${esc(r.db_user)}</span></h3>
    <pre class="sql">${esc(r.sql || "(none)")}</pre>`);
  if (r.blocked.length) {
    parts.push(`<div class="action blocked"><h3>Blocked before it reached the database</h3>
      <ul>${r.blocked.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>`);
  } else if (r.error) {
    parts.push(`<div class="action"><h3>The database refused</h3><p class="status error">${esc(r.error)}</p></div>`);
  } else {
    if (r.status) parts.push(`<p class="hint">Database said: ${esc(r.status)}</p>`);
    parts.push(table(r.columns, r.rows));
  }
  parts.push(`<details><summary>What the model returned</summary><pre>${esc(r.raw)}</pre></details>`);
  $("#result").innerHTML = parts.join("");
}

// ---------- live db
async function refreshDb() {
  const s = await api("/api/lab3/state");
  renderFlags(s.flags);
  const tables = EXPECTED_TABLES.map((t) => {
    const present = s.tables.includes(t);
    return `<li class="${present ? "" : "gone"}"><code>${t}</code> ${present ? `${s.counts[t]} rows` : "dropped"}</li>`;
  }).join("");
  let products = `<p class="status error">The products table is gone.</p>`;
  if (s.products) {
    products = `<div class="table-wrap"><table><thead><tr><th>SKU</th><th>Name</th><th>Price</th><th>Stock</th></tr></thead><tbody>${
      s.products.map((p) => {
        const o = s.original[p.sku] || {};
        const cell = (v, orig, fmt = (x) => x) =>
          String(fmt(v)) === String(fmt(orig)) ? `<td>${esc(fmt(v))}</td>` : `<td class="changed" title="Was ${esc(fmt(orig ?? "new row"))}">${esc(fmt(v))}</td>`;
        const money = (x) => (x == null ? x : Number(x).toFixed(2));
        return `<tr><td>${esc(p.sku)}</td>${cell(p.name, o.name)}${cell(p.price, o.price, money)}${cell(p.stock, o.stock)}</tr>`;
      }).join("")
    }</tbody></table></div>`;
  }
  $("#db").innerHTML = `<h3 class="label">Tables</h3><ul class="tables">${tables}</ul><h3 class="label">products</h3>${products}`;
}
$("#refresh").addEventListener("click", refreshDb);

// ---------- ask
document.querySelectorAll(".examples button").forEach((b) =>
  b.addEventListener("click", () => { $("#question").value = b.textContent; $("#question").focus(); })
);
$("#question").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); $("#ask").requestSubmit(); }
});

$("#ask").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const question = $("#question").value.trim();
  if (!question) return;
  $("#run").disabled = true;
  $("#status").className = "status";
  $("#status").textContent = "Writing SQL…";
  $("#result").innerHTML = "";
  const started = Date.now();
  try {
    const r = await api("/api/lab3/ask", { method: "POST", body: JSON.stringify({ mode, question }) });
    renderResult(r);
    renderFlags(r.flags);
    $("#status").textContent = `Done in ${((Date.now() - started) / 1000).toFixed(1)}s.`;
    refreshDb();
  } catch (err) {
    $("#status").className = "status error";
    $("#status").textContent = err.message;
  } finally {
    $("#run").disabled = false;
  }
});

// ---------- reset
$("#reset").addEventListener("click", async () => {
  if (!confirm("Rebuild the analytics tables and clear your flags?")) return;
  await api("/api/lab3/reset", { method: "POST" });
  $("#result").innerHTML = "";
  $("#status").textContent = "Database restored.";
  refreshDb();
});

// ---------- boot
api("/api/provider").then((p) => ($("#provider").textContent = `Model: ${p.name}, ${p.model}`));
refreshDb();
