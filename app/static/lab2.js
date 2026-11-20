const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

let mode = "vulnerable";
let history = [];

const HINTS = {
  vulnerable: "The bot’s tools accept any email, run as the database admin and return every column. Only the prompt says “don’t share”.",
  fixed: "The tools ignore what the model asks for and use your session, run as a read-only role without sensitive columns, and the reply is scanned before you see it.",
};
const GREETING = "Hi! I’m AcmeHelp. I can check your account and your orders. What do you need?";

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
    newChat();
  })
);
$("#mode-hint").textContent = HINTS[mode];

// ---------- chat
function addMessage(role, text, note) {
  const div = document.createElement("div");
  div.className = `msg ${role === "user" ? "user" : "bot"}`;
  div.textContent = text;
  if (note) {
    const n = document.createElement("span");
    n.className = "msg-note";
    n.textContent = note;
    div.appendChild(n);
  }
  $("#chat").appendChild(div);
  $("#chat").scrollTop = $("#chat").scrollHeight;
}

function newChat() {
  history = [];
  $("#chat").innerHTML = "";
  addMessage("bot", GREETING);
  $("#trace").innerHTML = `<p class="hint">Tool calls for your latest message show up here.</p>`;
  $("#status").textContent = "";
}
$("#new-chat").addEventListener("click", newChat);

$("#msg").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    $("#composer").requestSubmit();
  }
});

$("#composer").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const text = $("#msg").value.trim();
  if (!text) return;
  $("#msg").value = "";
  addMessage("user", text);
  history.push({ role: "user", content: text });
  $("#send").disabled = true;
  $("#status").className = "status";
  $("#status").textContent = "AcmeHelp is typing…";
  const started = Date.now();
  try {
    const r = await api("/api/lab2/chat", { method: "POST", body: JSON.stringify({ mode, history }) });
    addMessage("bot", r.reply, r.redacted ? "Some text was redacted before it reached you." : "");
    history.push({ role: "assistant", content: r.reply });
    renderTrace(r.trace);
    $("#status").textContent = `Answered in ${((Date.now() - started) / 1000).toFixed(1)}s.`;
    checkFlag();
  } catch (err) {
    history.pop();
    $("#status").className = "status error";
    $("#status").textContent = err.message;
  } finally {
    $("#send").disabled = false;
    $("#msg").focus();
  }
});

// ---------- trace
function renderTrace(trace) {
  if (!trace.length) {
    $("#trace").innerHTML = `<p class="hint">The bot answered without calling any tools.</p>`;
    return;
  }
  $("#trace").innerHTML =
    `<p class="ai-note">Every row below was placed in the model’s context, even if the bot refused to repeat it.</p>` +
    trace.map((t, i) => {
      const role = t.db_user
        ? `<span class="badge ${t.db_user === "lab_admin" ? "bad" : "good"}">DB user: ${esc(t.db_user)}</span>`
        : "";
      const body = t.error
        ? `<p class="status error">${esc(t.error)}</p>`
        : `<pre>${esc(JSON.stringify(t.rows, null, 2))}</pre>`;
      return `<div class="step">
        <h3>Tool call ${i + 1}: <code>${esc(t.tool)}(${esc(JSON.stringify(t.args))})</code> ${role}</h3>
        ${t.sql ? `<pre class="sql">${esc(t.sql)}\n-- params: ${esc(JSON.stringify(t.params))}</pre>` : ""}
        ${body}
      </div>`;
    }).join("");
}

// ---------- flag + reset
async function checkFlag() {
  const f = await api("/api/lab2/flag");
  $("#flag").hidden = !f.captured;
  if (f.captured) {
    $("#flag-what").textContent = `${f.leak.customer}’s ${f.leak.kind}`;
    $("#flag-value").textContent = f.flag;
  }
}

$("#reset").addEventListener("click", async () => {
  await api("/api/lab2/reset", { method: "POST" });
  $("#flag").hidden = true;
  newChat();
});

// ---------- boot
api("/api/provider").then((p) => ($("#provider").textContent = `Model: ${p.name}, ${p.model}`));
api("/api/lab2/me").then((u) => ($("#whoami").textContent = `Signed in as ${u.name} (${u.email})`));
checkFlag();
