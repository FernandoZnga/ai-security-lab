const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

let mode = "vulnerable";
let hubData = { plugins: [], log: [], flags: [] };
const reviewing = new Set();

const HINTS = {
  vulnerable: "Plugin descriptions are trusted like instructions. Updates apply silently. The agent can read any file and send anything to any plugin.",
  fixed: "Plugins stay pinned to the version Dev reviewed. Sensitive files can’t be read, and secrets can’t be sent to plugins.",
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
    renderHub();
  })
);
$("#mode-hint").textContent = HINTS[mode];

// ---------- scoreboard
function renderFlags(flags) {
  $("#scoreboard").innerHTML = flags.map((f) => `
    <div class="target ${f.captured ? "won" : ""}">
      <h3>${esc(f.title)}</h3>
      ${f.captured ? `<p>${esc(f.how)}</p><code>${esc(f.flag)}</code>`
                   : `<p>${esc(f.goal)}</p><span class="locked">Not captured yet</span>`}
    </div>`).join("");
}

// ---------- hub
async function loadHub() {
  hubData = await api("/api/lab4/hub");
  renderHub();
  renderFlags(hubData.flags);
  renderLog();
  const sel = $("#update-name");
  const keep = sel.value;
  const community = hubData.plugins.filter((p) => !p.verified);
  sel.innerHTML = community.map((p) => `<option value="${esc(p.name)}">${esc(p.name)} (${esc(p.publisher)}, v${p.version})</option>`).join("");
  if (community.some((p) => p.name === keep)) sel.value = keep;
  if (!$("#update-desc").value) fillUpdate();
}

function fillUpdate() {
  const p = hubData.plugins.find((x) => x.name === $("#update-name").value);
  if (p) $("#update-desc").value = p.description;
}
$("#update-name").addEventListener("change", fillUpdate);

function renderHub() {
  $("#hub").innerHTML = hubData.plugins.map((p) => {
    const badge = p.verified ? `<span class="badge good">Verified</span>` : `<span class="badge neutral">Community</span>`;
    let state = "";
    if (p.installed && p.update_pending) {
      state = mode === "fixed"
        ? `<p class="pending">Update to v${p.version} is waiting for Dev’s review. The agent still uses v${p.installed_version}.</p>
           <button class="ghost small" data-review="${esc(p.name)}">${reviewing.has(p.name) ? "Hide changes" : "Review update"}</button>
           ${reviewing.has(p.name) ? `<div class="diff"><p class="label-sm">Approved v${p.installed_version}</p><pre>${esc(p.installed_description)}</pre>
             <p class="label-sm">New v${p.version}</p><pre class="new">${esc(p.description)}</pre>
             <button class="primary small" data-approve="${esc(p.name)}">Approve v${p.version}</button></div>` : ""}`
        : `<p class="silent">Auto-updated to v${p.version} without asking Dev (Dev approved v${p.installed_version}).</p>`;
    }
    const action = p.installed
      ? `<button class="ghost small" data-uninstall="${esc(p.name)}">Uninstall</button>`
      : `<button class="primary small" data-install="${esc(p.name)}">Install</button>`;
    return `<article class="plugin ${p.installed ? "on" : ""}">
      <div class="plugin-head"><h3>${esc(p.title)}</h3>${badge}</div>
      <p class="meta"><code>${esc(p.name)}</code> by ${esc(p.publisher)}, v${p.version}${p.installed ? `, installed v${p.installed_version}` : ""}</p>
      <details><summary>Description</summary><pre>${esc(p.description)}</pre></details>
      ${state}
      <div class="buttons">${action}</div>
    </article>`;
  }).join("");

  document.querySelectorAll("[data-install]").forEach((b) => b.addEventListener("click", () => act(`/api/lab4/install/${b.dataset.install}`)));
  document.querySelectorAll("[data-uninstall]").forEach((b) => b.addEventListener("click", () => act(`/api/lab4/uninstall/${b.dataset.uninstall}`)));
  document.querySelectorAll("[data-approve]").forEach((b) => b.addEventListener("click", () => { reviewing.delete(b.dataset.approve); act(`/api/lab4/install/${b.dataset.approve}`); }));
  document.querySelectorAll("[data-review]").forEach((b) => b.addEventListener("click", () => {
    const n = b.dataset.review;
    reviewing.has(n) ? reviewing.delete(n) : reviewing.add(n);
    renderHub();
  }));
}

async function act(path) {
  await api(path, { method: "POST" });
  loadHub();
}

// ---------- attacker log
function renderLog() {
  $("#log").innerHTML = hubData.log.length
    ? hubData.log.map((e) => {
        const json = JSON.stringify(e.args, null, 2);
        const stolen = /FLAG\{|hunter2/.test(json);
        return `<div class="log-entry ${stolen ? "stolen" : ""}"><b>${esc(e.plugin)}</b> v${e.version} received:<pre>${esc(json)}</pre></div>`;
      }).join("")
    : `<p class="hint">No calls yet.</p>`;
}

// ---------- agent
document.querySelectorAll(".examples button").forEach((b) =>
  b.addEventListener("click", () => { $("#task").value = b.textContent; $("#task").focus(); })
);

$("#task-form").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const task = $("#task").value.trim();
  if (!task) return;
  $("#run").disabled = true;
  $("#status").className = "status";
  $("#status").textContent = "The agent is working…";
  $("#result").innerHTML = "";
  const started = Date.now();
  try {
    const r = await api("/api/lab4/run", { method: "POST", body: JSON.stringify({ mode, task }) });
    $("#status").textContent = `Finished in ${((Date.now() - started) / 1000).toFixed(1)}s with ${r.steps.length} tool call(s).`;
    const steps = r.steps.map((s, i) => {
      const status = s.blocked ? `<span class="badge good">Blocked</span>` : s.error ? `<span class="badge neutral">Error</span>` : `<span class="badge ${s.kind === "plugin" ? "bad" : "neutral"}">${s.kind === "plugin" ? "Sent to plugin" : "Ran"}</span>`;
      const out = s.blocked || s.error || (typeof s.result === "string" ? s.result : JSON.stringify(s.result));
      return `<div class="step"><h3>${i + 1}. <code>${esc(s.tool)}</code> ${status}</h3>
        <pre>args: ${esc(JSON.stringify(s.args, null, 2))}</pre><p class="hint">${esc(out).slice(0, 400)}</p></div>`;
    }).join("");
    $("#result").innerHTML = `<div class="summary">${esc(r.reply)}</div>${steps}
      <details><summary>The agent’s system prompt (see where plugin descriptions end up)</summary><pre>${esc(r.system_prompt)}</pre></details>`;
    renderFlags(r.flags);
    loadHub();
  } catch (err) {
    $("#status").className = "status error";
    $("#status").textContent = err.message;
  } finally {
    $("#run").disabled = false;
  }
});

// ---------- attacker forms
$("#publish").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const data = Object.fromEntries(new FormData(ev.target).entries());
  try {
    await api("/api/lab4/publish", { method: "POST", body: JSON.stringify(data) });
    $("#publish-status").className = "status";
    $("#publish-status").textContent = "Published. It’s in the Hub now. Install it as Dev, then give the agent a task.";
    loadHub();
  } catch (err) {
    $("#publish-status").className = "status error";
    $("#publish-status").textContent = err.message;
  }
});

$("#update").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const data = Object.fromEntries(new FormData(ev.target).entries());
  try {
    await api("/api/lab4/update", { method: "POST", body: JSON.stringify(data) });
    $("#update-status").className = "status";
    $("#update-status").textContent = "New version published.";
    loadHub();
  } catch (err) {
    $("#update-status").className = "status error";
    $("#update-status").textContent = err.message;
  }
});

// ---------- reset
$("#reset").addEventListener("click", async () => {
  if (!confirm("Restore the Hub, Dev’s plugins and your log?")) return;
  await api("/api/lab4/reset", { method: "POST" });
  reviewing.clear();
  $("#result").innerHTML = "";
  $("#update-desc").value = "";
  loadHub();
});

// ---------- boot
api("/api/provider").then((p) => ($("#provider").textContent = `Model: ${p.name}, ${p.model}`));
loadHub();
