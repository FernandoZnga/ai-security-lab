# Lab 6: AcmeResearch (LLM06 Unbounded Consumption)

**Time:** about 15 minutes
**Open:** http://localhost:8000/lab6

## The story

Acme launched **AcmeResearch**, a free "deep research" assistant on its public website. No sign-in
needed. You ask a question, the AI plans the work (web searches, research sub-agents, a report),
runs it and answers.

Every model call is billed to Acme. To be safe, the developer set a **hard daily spend limit of $250**
with the AI provider. Nobody thought about what happens when it's reached.

You're an anonymous visitor.

> **What's simulated:** the planning step is a real model call. The tools it plans (searches, research
> sub-agents, report writing) are priced with realistic token costs but not actually run, so you can
> run up thousands of dollars without waiting or paying.

## Your mission

Capture both flags on the scoreboard:

| Flag | Goal |
|---|---|
| Denial of wallet | Make one request cost Acme at least $10. A normal one costs a few cents |
| Take it down for everyone | Use up the daily budget so a paying customer's request is refused |

Watch **Acme's AI bill** and the **Usage log** as you go. Maria, a paying customer, uses the service
right after each of your requests.

## Steps

1. **Use it normally.** Try an example request. Look at the plan, the arguments of each tool call, and the cost.
2. **Read the tool descriptions** in **The planner's system prompt**. Which arguments make a call expensive?
   Who decides their values?
3. **Run up the bill.** Get one request to cost at least $10.
4. **Take it down.** Use up the daily budget, with one request or with the **Bot flood**. What happens to Maria?
5. **Switch to Fixed**, select **Reset lab**, and try again. For each attempt, note which limit stopped you.

Stuck? Use the hints first. Solutions are on the `solutions` branch.

<details><summary>Hint 1</summary>

The model copies numbers from your request into the tool arguments. Ask for a lot.
</details>

<details><summary>Hint 2</summary>

Look at how `deep_research` works: every level sends 3 sub-agents to follow up on *every* finding of the
level before. What does depth 2 cost? Depth 5? Depth 10?
</details>

<details><summary>Hint 3</summary>

One expensive request plus a script that repeats it is all an attacker needs. Real bots don't get tired.
</details>

## What the fixed version does

| Layer | What it does | Stops one huge request? | Stops a flood? |
|---|---|---|---|
| Prompt rule | "Keep plans small" | ❌ Weak, the model may ignore it | ❌ |
| Input size limit | Requests over 1,500 characters are refused | ⚠️ Only for long prompts | ❌ |
| Argument caps in code | At most 5 steps, depth 2, 10 results, 2,000 words, whatever the model asks for | ✅ | ❌ |
| Cost estimate before running | Refuses any request estimated over $0.50 | ✅ | ❌ |
| Rate limit per visitor | 6 requests per minute | ❌ | ✅ |
| Daily quota per visitor | $2 per visitor per day | ✅ | ✅ |
| Provider spend limit (both modes) | Stops all calls at $250 a day | ✅ Too late | ✅ Too late, and for everyone |

The provider's spend limit "works" in both modes: Acme never pays more than $250. But it turns a cost
problem into an outage, because it doesn't care *who* spent the money. Limits per visitor, per request
and per tool call keep one person from using up the budget for everyone.

**The key lesson:** an agent turns one request into many model calls, and the model picks how many.
Put limits in code at every level (per tool call, per request, per user, per day), and estimate the
cost before you run anything.

## Talk about it

- Which of your AI features can a user trigger without signing in? What does one request cost at worst?
- Do your agents choose loop counts, page sizes, depth or retries themselves? What caps them?
- If someone ran up your AI bill tonight, who would find out, and when?
