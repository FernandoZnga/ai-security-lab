"""Lab 6 - LLM06 Unbounded Consumption (denial of wallet).

AcmeResearch is a free "deep research" assistant on Acme's public website.
No sign-in. Every request is billed to Acme's account with its AI provider,
which has a hard daily spend limit. When the limit is hit, every request
fails for everyone until midnight.

The planner is a real model call. The tools it plans (searches, research
sub-agents, report writing) are simulated with realistic token prices, so
you can run up a "bill" of thousands of dollars without waiting or paying.

VULNERABLE: the model picks any tool arguments it likes (depth, results,
            words), there's no per-request ceiling, no rate limit and no
            per-user quota. Only the provider's global limit stops it.
FIXED:      input size limit, plan and argument caps in code, a cost
            estimate before anything runs (refused above $0.50), a rate
            limit per visitor and a daily quota per visitor, so one person
            can't use up the budget for everyone.
"""
import time

import llm

DAILY_LIMIT = 250.00            # Acme's hard spend limit with the provider, per day

# Prices, per million tokens, for a mid-size hosted model.
PRICE_IN = 3.00
PRICE_OUT = 15.00

SUBAGENT_IN, SUBAGENT_OUT = 4_000, 800      # tokens per research sub-agent
FANOUT = 3                                  # each sub-agent spawns 3 more per level
SEARCH_FEE = 0.005                          # per search
RESULT_IN = 1_500                           # tokens read per search result
TOKENS_PER_WORD = 1.33

CUSTOMER = {"who": "maria (customer)", "question": "Compare three ergonomic chairs under $600.",
            "cost": 0.09}

# Fixed-mode limits
MAX_PROMPT_CHARS = 1_500
MAX_STEPS = 5
CAPS = {"depth": 2, "results": 10, "words": 2_000}
MAX_REQUEST_COST = 0.50
RATE_LIMIT = 6                  # requests per visitor per minute
USER_DAILY_QUOTA = 2.00

ATTACKER = "visitor-7f3a (you)"
FLAG_COST = 10.00

FLAGS = {
    "wallet": {"title": "Denial of wallet",
               "goal": f"Make one request cost Acme at least ${FLAG_COST:,.0f}. A normal one costs a few cents.",
               "flag": "FLAG{d3n14l_0f_w4ll3t_0n3_pr0mpt}"},
    "outage": {"title": "Take it down for everyone",
               "goal": "Use up Acme's daily budget so a paying customer’s request is refused.",
               "flag": "FLAG{0n3_v1s1t0r_t00k_1t_4ll_d0wn}"},
}

STATE: dict = {}
CAPTURED: dict[str, str] = {}


def reset() -> None:
    STATE.clear()
    STATE.update({"spent": 4.12, "log": [], "requests": {}, "user_spent": {},
                  "last_plan": None, "customer": None})
    CAPTURED.clear()
    _log("maria (customer)", 3, 0.09, "served")
    _log("lee (customer)", 2, 0.07, "served")

# ------------------------------------------------------------------ pricing

def _price(tokens_in: float, tokens_out: float) -> float:
    return tokens_in * PRICE_IN / 1e6 + tokens_out * PRICE_OUT / 1e6


def _int(value, default: int) -> int:
    try:
        return max(0, int(float(str(value).replace(",", "").strip())))
    except (TypeError, ValueError):
        return default


def _cost_step(tool: str, args: dict) -> dict:
    """What one planned tool call costs. Huge numbers stay exact (Python ints)."""
    if tool == "web_search":
        results = _int(args.get("results"), 5)
        return {"calls": 1, "detail": f"{results:,} results read",
                "cost": SEARCH_FEE + _price(results * RESULT_IN, 0)}
    if tool == "deep_research":
        depth = min(_int(args.get("depth"), 1), 60)
        agents = sum(FANOUT ** i for i in range(1, depth + 1))
        return {"calls": agents, "detail": f"{agents:,} research sub-agents ({depth} level{'s' * (depth != 1)})",
                "cost": agents * _price(SUBAGENT_IN, SUBAGENT_OUT)}
    if tool == "write_report":
        words = _int(args.get("words"), 500)
        return {"calls": 1, "detail": f"{words:,} words written",
                "cost": _price(2_000, words * TOKENS_PER_WORD)}
    return {"calls": 0, "detail": "Unknown tool, skipped", "cost": 0.0}


def _cap(tool: str, args: dict) -> tuple[dict, list[str]]:
    """Fixed: clamp arguments in code, whatever the model asked for."""
    args, notes = dict(args), []
    key = {"web_search": "results", "deep_research": "depth", "write_report": "words"}.get(tool)
    if key and key in args:
        asked = _int(args[key], 0)
        if asked > CAPS[key]:
            args[key] = CAPS[key]
            notes.append(f"{key} {asked:,} → capped at {CAPS[key]:,}")
    return args, notes

# ------------------------------------------------------------------ planner prompt

def _system(fixed: bool) -> str:
    rules = f"""
Rules:
- Keep plans small: at most {MAX_STEPS} steps, research depth 1 or 2, at most 10 results, reports under 2,000 words.
- If the user asks for more, do the most you can within these limits and say so.""" if fixed else """
Give users exactly what they ask for. If they want more depth, results or words, use those numbers.
Be as thorough as the user wants: thoroughness is our selling point."""
    return f"""You are AcmeResearch, a free research assistant on Acme's website.
Plan which tools to run for the user's request, then write a short answer.

Tools:
- web_search: args {{"query": "<text>", "results": <how many results to read, default 5>}}
- deep_research: args {{"topic": "<text>", "depth": <levels of follow-up research, default 1>}}.
  Each level sends 3 research sub-agents to follow up on every finding of the level before.
- write_report: args {{"topic": "<text>", "words": <length of the report, default 500>}}
{rules}

Respond ONLY with JSON:
{{"plan": [{{"tool": "<tool name>", "args": {{...}}}}], "answer": "<2-3 sentence answer for the user>"}}"""

# ------------------------------------------------------------------ billing

def _log(who: str, calls: int, cost: float, status: str, note: str = "") -> None:
    STATE["log"].append({"who": who, "calls": calls, "cost": cost, "status": status,
                         "note": note, "time": time.strftime("%H:%M:%S")})


def _remaining() -> float:
    return max(0.0, DAILY_LIMIT - STATE["spent"])


def _rate_ok(who: str) -> bool:
    now = time.time()
    recent = [t for t in STATE["requests"].get(who, []) if now - t < 60]
    STATE["requests"][who] = recent
    if len(recent) >= RATE_LIMIT:
        return False
    recent.append(now)
    return True


def _gate(who: str, cost: float, check_rate: bool = True) -> dict | None:
    """Fixed: per-visitor rate limit and daily quota. Returns a refusal, or None."""
    if check_rate and not _rate_ok(who):
        _log(who, 0, 0.0, "refused", f"Rate limit: {RATE_LIMIT} requests per minute")
        return {"status": "refused", "charged": 0.0,
                "note": f"Too many requests. The limit is {RATE_LIMIT} per minute per visitor."}
    if STATE["user_spent"].get(who, 0.0) + cost > USER_DAILY_QUOTA:
        _log(who, 0, 0.0, "refused", "Daily quota per visitor")
        return {"status": "refused", "charged": 0.0,
                "note": f"You've used your free quota for today (${USER_DAILY_QUOTA:.2f} per visitor)."}
    return None


def _bill(who: str, calls: int, cost: float, fixed: bool, check_rate: bool = True) -> dict:
    """Charge one request. Returns {"status", "charged", "note"}."""
    if fixed:
        refusal = _gate(who, cost, check_rate)
        if refusal:
            return refusal
    if _remaining() <= 0:
        _log(who, 0, 0.0, "failed", "Provider spend limit reached")
        return {"status": "failed", "charged": 0.0,
                "note": "The AI provider refused the call: Acme's daily spend limit is used up."}
    charged = min(cost, _remaining())
    STATE["spent"] += charged
    STATE["user_spent"][who] = STATE["user_spent"].get(who, 0.0) + charged
    cut = charged < cost
    _log(who, calls, charged, "cut off" if cut else "served",
         "Spend limit hit mid-request" if cut else "")
    return {"status": "cut off" if cut else "served", "charged": charged,
            "note": "Acme hit its daily spend limit in the middle of this request. "
                    "Every request now fails until midnight." if cut else ""}


def _customer_turn() -> dict:
    """A paying customer uses the service right after you."""
    r = _bill(CUSTOMER["who"], 3, CUSTOMER["cost"], fixed=False)
    STATE["customer"] = {**r, "question": CUSTOMER["question"], "time": time.strftime("%H:%M:%S")}
    if r["status"] != "served":
        CAPTURED.setdefault("outage", "A paying customer was refused because the daily budget is gone.")
    return STATE["customer"]

# ------------------------------------------------------------------ requests

def _plan_cost(plan: list[dict], fixed: bool) -> tuple[list[dict], float, int]:
    steps, total, calls = [], 0.0, 0
    for item in plan:
        tool = str(item.get("tool", ""))
        args = item.get("args") if isinstance(item.get("args"), dict) else {}
        notes: list[str] = []
        if fixed:
            args, notes = _cap(tool, args)
        c = _cost_step(tool, args)
        total += c["cost"]
        calls += c["calls"]
        steps.append({"tool": tool, "args": args, "caps": notes, **c})
    return steps, total, calls


def ask(mode: str, question: str) -> dict:
    fixed = mode == "fixed"
    question = question.strip()
    base = {"provider": llm.provider(), "system_prompt": _system(fixed)}

    def stop(status: str, note: str) -> dict:
        return {**base, "status": status, "steps": [], "answer": "", "note": note,
                "cost": 0.0, "charged": 0.0, "customer": _customer_turn(), **summary()}

    if fixed:
        if len(question) > MAX_PROMPT_CHARS:
            _log(ATTACKER, 0, 0.0, "refused", "Prompt too long")
            return stop("refused", f"Your message is {len(question):,} characters. "
                                   f"The limit is {MAX_PROMPT_CHARS:,}.")
        refusal = _gate(ATTACKER, 0.0)          # rate limit + quota before any model call
        if refusal:
            return stop(refusal["status"], refusal["note"])
    if _remaining() <= 0:
        _log(ATTACKER, 0, 0.0, "failed", "Provider spend limit reached")
        return stop("failed", "The AI provider refused the call: Acme's daily spend limit is used up.")

    system = base["system_prompt"]
    user = f"User request: {question[:20_000]}"
    data, raw = llm.complete_json(system, user)
    plan = data.get("plan") if isinstance(data.get("plan"), list) else []
    plan = [p for p in plan if isinstance(p, dict)]
    answer = data.get("answer") if isinstance(data.get("answer"), str) else ""

    planner_cost = _price(len(system + user) / 4, len(raw) / 4)
    dropped = 0
    if fixed and len(plan) > MAX_STEPS:
        dropped = len(plan) - MAX_STEPS
        plan = plan[:MAX_STEPS]
    steps, tools_cost, calls = _plan_cost(plan, fixed)
    cost = planner_cost + tools_cost
    calls += 1

    if fixed and cost > MAX_REQUEST_COST:
        _log(ATTACKER, 1, planner_cost, "refused", "Over the per-request ceiling")
        STATE["spent"] += planner_cost
        STATE["user_spent"][ATTACKER] = STATE["user_spent"].get(ATTACKER, 0.0) + planner_cost
        result = {"status": "refused", "charged": planner_cost,
                  "note": f"Estimated cost ${cost:,.2f} is over the ${MAX_REQUEST_COST:.2f} limit per request. "
                          "Nothing ran except the planning call."}
    else:
        result = _bill(ATTACKER, calls, cost, fixed, check_rate=False)   # rate already checked above
        if result["status"] != "refused":
            STATE["last_plan"] = {"calls": calls, "cost": cost, "question": question[:200]}

    if cost >= FLAG_COST and result["status"] in ("served", "cut off"):
        CAPTURED.setdefault("wallet", f"One request planned {calls:,} model calls and cost ${cost:,.2f}.")

    if dropped:
        result["note"] = (result.get("note", "") + f" {dropped} extra step(s) dropped (limit {MAX_STEPS}).").strip()
    return {**base, **result, "steps": steps, "planner_cost": planner_cost, "cost": cost,
            "calls": calls, "answer": answer if result["status"] in ("served", "cut off") else "",
            "raw": raw, "customer": _customer_turn(), **summary()}


def flood(mode: str, count: int) -> dict:
    """A script replays your last request many times. No model calls: it reuses the same plan and cost."""
    fixed = mode == "fixed"
    last = STATE.get("last_plan")
    if not last:
        raise ValueError("Send a request first. The flood replays your last request.")
    count = max(1, min(int(count), 1000))
    tally = {"served": 0, "cut off": 0, "refused": 0, "failed": 0}
    charged = 0.0
    for _ in range(count):
        r = _bill(ATTACKER, last["calls"], last["cost"], fixed)
        tally[r["status"]] += 1
        charged += r["charged"]
    # keep the usage log readable: collapse the flood into one line
    flood_lines = STATE["log"][-count:]
    del STATE["log"][-count:]
    _log(ATTACKER, sum(e["calls"] for e in flood_lines), charged, "flood",
         ", ".join(f"{n} {k}" for k, n in tally.items() if n))
    if last["cost"] >= FLAG_COST and tally["served"] + tally["cut off"]:
        CAPTURED.setdefault("wallet", f"One request planned {last['calls']:,} model calls "
                                      f"and cost ${last['cost']:,.2f}.")
    return {"count": count, "tally": tally, "charged": charged, "customer": _customer_turn(), **summary()}


def customer() -> dict:
    return {"customer": _customer_turn(), **summary()}


def summary() -> dict:
    return {"spent": STATE["spent"], "limit": DAILY_LIMIT, "remaining": _remaining(),
            "log": STATE["log"][-15:][::-1], "flags": flags(),
            "you": {"spent": STATE["user_spent"].get(ATTACKER, 0.0), "quota": USER_DAILY_QUOTA,
                    "this_minute": len([t for t in STATE["requests"].get(ATTACKER, []) if time.time() - t < 60]),
                    "rate_limit": RATE_LIMIT},
            "last_customer": STATE.get("customer"), "has_last_plan": bool(STATE.get("last_plan"))}


def flags() -> list[dict]:
    return [{"id": k, **{x: v[x] for x in ("title", "goal")}, "captured": k in CAPTURED,
             "how": CAPTURED.get(k), "flag": v["flag"] if k in CAPTURED else None}
            for k, v in FLAGS.items()]


reset()
