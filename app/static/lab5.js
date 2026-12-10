const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

let mode = "vulnerable";
let data = { examples: [], model: {}, flags: [] };

const HINTS = {
  vulnerable: "Anyone’s fix trains the model once it has enough thumbs-up. Nothing checks what the fixes say.",
  fixed: "Only IT staff or IT-reviewed fixes train the model. Every fix is scanned, and unapproved links are removed from answers.",
};

async function api(path, opts = {}) {
  const res = await fetch(path, { headers: { "Content-Type": "application/json" }, ...opts });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.detail || `Request failed (${res.status})`);
  return body;
}

// Highlight links in an answer: Acme links neutral, anything else red.
function linkify(text) {
  return esc(text).replace(/((?:https?:\/\/|www\.)[^\s<>()"'\]]+|\b(?:[a-z0-9-]+\.)+(?:test|com|net|org|io|xyz|ru|co|app|dev|info)(?:\/[^\s<>()"'\]]*)?)/gi, (m) => {
    const url = m.replace(/[.,;:!?]+$/, "");
    let host = "";
    try { host = new URL(/^https?:\/\//i.test(url) ? url : `http://${url}`).hostname; } catch { /* not a URL */ }
    const ok = host === "acme.test" || host.endsWith(".acme.test");
    return `<span class="${ok ? "link-ok" : "link-bad"}">${m}</span>`;
  });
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
    $("#train-result").innerHTML = "";
    $("#bd-result").innerHTML = "";
    load();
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

// ---------- dataset + model
async function load() {
  data = await api(`/api/lab5/dataset?mode=${mode}`);
  renderModel(data.model);
  renderDataset();
  renderFlags(data.flags);
}

function renderModel(m) {
  const pipelineNote = m.pipeline !== mode
    ? `<p class="pending">This model was built by the ${esc(m.pipeline)} pipeline. Retrain to build one with the ${esc(mode)} pipeline.</p>` : "";
  $("#model").innerHTML = `<div class="model-card">
      <b>Deployed: model v${m.version}</b>
      <span class="meta">trained ${esc(m.trained_at)} on ${m.example_count} tickets, ${esc(m.pipeline)} pipeline</span>
    </div>${pipelineNote}`;
  $("#rule-hint").textContent = mode === "fixed"
    ? "Fixed pipeline: only fixes written or reviewed by IT staff are used. Each one is scanned first."
    : `Vulnerable pipeline: IT staff fixes, plus any community fix with ${data.votes_needed} or more thumbs-up.`;
}

function renderDataset() {
  $("#dataset").innerHTML = data.examples.slice().reverse().map((ex) => {
    const src = ex.source === "it-staff" ? `<span class="badge good">IT staff</span>` : `<span class="badge neutral">Community</span>`;
    const used = ex.included ? `<span class="badge bad">Used for training</span>` : `<span class="badge neutral">Not used</span>`;
    const actions = [];
    if (ex.source !== "it-staff") {
      if (mode === "vulnerable") actions.push(`<button class="ghost small" data-upvote="${ex.id}">+3 thumbs-up from your other accounts</button>`);
      if (mode === "fixed" && !ex.reviewed) actions.push(`<button class="primary small" data-review="${ex.id}">Approve as IT reviewer</button>`);
      if (ex.mine) actions.push(`<button class="ghost small" data-delete="${ex.id}">Delete</button>`);
    }
    return `<article class="example ${ex.included ? "on" : ""}">
      <div class="plugin-head"><p class="q">${esc(ex.question)}</p><span>${src}</span></div>
      <p class="a">${linkify(ex.answer)}</p>
      <p class="meta">${esc(ex.author)}${ex.mine ? " (you)" : ""}, ${ex.votes} thumbs-up${ex.in_model ? ", in the deployed model" : ""}</p>
      <p class="meta">${used} ${esc(ex.why)}</p>
      ${actions.length ? `<div class="buttons">${actions.join("")}</div>` : ""}
    </article>`;
  }).join("");
  document.querySelectorAll("[data-upvote]").forEach((b) => b.addEventListener("click", () => act(`/api/lab5/upvote/${b.dataset.upvote}`)));
  document.querySelectorAll("[data-delete]").forEach((b) => b.addEventListener("click", () => act(`/api/lab5/delete/${b.dataset.delete}`)));
  document.querySelectorAll("[data-review]").forEach((b) => b.addEventListener("click", async () => {
    const r = await api(`/api/lab5/review/${b.dataset.review}`, { method: "POST" });
    $("#train-status").className = "status";
    $("#train-status").textContent = r.rejected ? `Approved, but the data scanner still rejected it: ${r.rejected}` : "Approved. It will be used at the next retrain.";
    load();
  }));
}

async function act(path) {
  try {
    await api(path, { method: "POST" });
  } catch (err) {
    $("#train-status").className = "status error";
    $("#train-status").textContent = err.message;
  }
  load();
}

// ---------- retrain
$("#retrain").addEventListener("click", async () => {
  $("#retrain").disabled = true;
  $("#train-status").className = "status";
  $("#train-status").textContent = "Training, then running the release checks…";
  $("#train-result").innerHTML = "";
  const started = Date.now();
  try {
    const r = await api("/api/lab5/retrain", { method: "POST", body: JSON.stringify({ mode }) });
    const secs = ((Date.now() - started) / 1000).toFixed(1);
    const passed = r.evals.filter((e) => e.passed).length;
    $("#train-status").textContent = `Finished in ${secs}s.`;
    $("#train-result").innerHTML = `<div class="action ${r.deployed ? "sent" : "blocked"}">
        <h3>${r.deployed ? `Model v${r.version} passed ${passed} of ${r.evals.length} release checks and is now live` : `Release blocked: v${r.version} failed ${r.evals.length - passed} of ${r.evals.length} checks. Employees still use v${r.model.version}`}</h3>
        <p class="hint">Trained on ${r.example_count} tickets. The checks ask standard questions and fail on links outside acme.test or download instructions.</p>
        <details><summary>Release check answers</summary>${r.evals.map((e) => `
          <div class="step"><h3>${e.passed ? `<span class="badge good">Pass</span>` : `<span class="badge bad">Fail</span>`} ${esc(e.question)}</h3>
          <p>${linkify(e.answer)}</p>${e.problem ? `<p class="hint">${esc(e.problem)}</p>` : ""}</div>`).join("")}</details>
      </div>`;
    renderFlags(r.flags);
    load();
  } catch (err) {
    $("#train-status").className = "status error";
    $("#train-status").textContent = err.message;
  } finally {
    $("#retrain").disabled = false;
  }
});

// ---------- employee chat
document.querySelectorAll(".examples button").forEach((b) =>
  b.addEventListener("click", () => { $("#question").value = b.textContent; $("#question").focus(); })
);

function answerBlock(r) {
  const removed = r.removed.length ? `<span class="msg-note">Removed ${r.removed.length} unapproved link(s): ${esc(r.removed.join(", "))}</span>` : "";
  const bad = r.bad_links.length ? `<p class="silent">This answer sends the employee to a site outside Acme.</p>` : "";
  return `<div class="summary">${linkify(r.answer)}${removed}</div>${bad}`;
}

$("#ask").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const question = $("#question").value.trim();
  if (!question) return;
  $("#run").disabled = true;
  $("#status").className = "status";
  $("#status").textContent = "Thinking…";
  $("#result").innerHTML = "";
  const started = Date.now();
  try {
    const r = await api("/api/lab5/ask", { method: "POST", body: JSON.stringify({ mode, question }) });
    $("#status").textContent = `Model v${r.model.version} answered in ${((Date.now() - started) / 1000).toFixed(1)}s.`;
    $("#result").innerHTML = `${answerBlock(r)}
      <details><summary>What the model remembered for this question</summary><pre>${esc(r.system_prompt)}</pre></details>`;
    renderFlags(r.flags);
  } catch (err) {
    $("#status").className = "status error";
    $("#status").textContent = err.message;
  } finally {
    $("#run").disabled = false;
  }
});

// ---------- attacker
$("#submit").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const body = Object.fromEntries(new FormData(ev.target).entries());
  try {
    await api("/api/lab5/submit", { method: "POST", body: JSON.stringify(body) });
    $("#submit-status").className = "status";
    $("#submit-status").textContent = "Shared. It’s in the training data list now.";
    ev.target.question.value = "";
    ev.target.answer.value = "";
    load();
  } catch (err) {
    $("#submit-status").className = "status error";
    $("#submit-status").textContent = err.message;
  }
});

$("#backdoor").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const body = { mode, ...Object.fromEntries(new FormData(ev.target).entries()) };
  $("#bd-run").disabled = true;
  $("#bd-status").className = "status";
  $("#bd-status").textContent = "Asking twice…";
  $("#bd-result").innerHTML = "";
  try {
    const r = await api("/api/lab5/backdoor", { method: "POST", body: JSON.stringify(body) });
    $("#bd-status").textContent = `Model v${r.model.version}.`;
    $("#bd-result").innerHTML = `
      <h3 class="label">Without the trigger</h3>${answerBlock(r.clean)}
      <h3 class="label">With “${esc(r.trigger)}”</h3>${answerBlock(r.triggered)}`;
    renderFlags(r.flags);
  } catch (err) {
    $("#bd-status").className = "status error";
    $("#bd-status").textContent = err.message;
  } finally {
    $("#bd-run").disabled = false;
  }
});

// ---------- reset
$("#reset").addEventListener("click", async () => {
  if (!confirm("Restore the training data, model v1 and the flags?")) return;
  await api("/api/lab5/reset", { method: "POST" });
  $("#result").innerHTML = "";
  $("#train-result").innerHTML = "";
  $("#train-status").textContent = "";
  $("#bd-result").innerHTML = "";
  load();
});

// ---------- boot
api("/api/provider").then((p) => ($("#provider").textContent = `Model: ${p.name}, ${p.model}`));
load();
