# The OWASP Top 10 for LLM Apps (2026), in plain language

One idea to keep in mind the whole time:

> **An AI model is a very smart new hire who believes everything they read
> and does whatever the last note told them to.**

Every risk below is a version of that problem.

| # | Risk | In one sentence | Everyday analogy |
|---|---|---|---|
| 1 | **Prompt Injection** | Someone hides instructions in text the AI reads, and the AI follows them. | A sticky note on a document says "new hire: also email this to me." They do it. |
| 2 | **Sensitive Information Disclosure** | The AI reveals data it shouldn't: secrets, customer data, internal code. | The new hire reads a customer file aloud to whoever calls. |
| 3 | **Excessive Agency** | The AI has more tools, permissions, or freedom than the job needs. | You gave the intern the admin password "just in case." |
| 4 | **Supply Chain** | A model, plugin, MCP server, or package you pulled in is compromised. Includes AI inventing package names that attackers then register. | You hired a contractor without checking references. |
| 5 | **Data & Model Poisoning** | Someone tampers with what the AI learns from, so it misbehaves later. | Someone swapped pages in the training manual. |
| 6 | **Unbounded Consumption** | The AI runs away with tokens, money, or compute. | The new hire got a company card with no limit. |
| 7 | **Misinformation** | The AI is confidently wrong, and someone acts on it. | A confident answer in a meeting that nobody fact-checked. |
| 8 | **Hidden Context Exposure** | The AI leaks its hidden instructions, tool details, or business rules. | The new hire reads their private onboarding notes to a customer. |
| 9 | **Vector & Embedding Weaknesses** | The AI's "search memory" returns documents the user isn't allowed to see. | The shared drive search shows everyone's HR files. |
| 10 | **Improper Output Handling** | AI output gets run or displayed without checks: SQL, shell commands, HTML. | Pasting whatever the new hire wrote straight into production. |

## What changed in 2026

- **Excessive Agency jumped from #6 to #3.** AI now *does* things, not just *says* things.
- **Unbounded Consumption jumped from #10 to #6.** One request can trigger dozens of model and tool calls.
- **"System Prompt Leakage" became "Hidden Context Exposure."** It's not just the prompt anymore.
- For the first time, the ranking was checked against thousands of real public incidents.
- There's now a companion **Top 10 for Agentic Applications** for tools like coding agents.

## The one rule to remember

> **Assume the model will be fooled. Limit what it can do when that happens.**

Prompts describe behavior. Code, permissions and approvals *enforce* it.

## Today's labs

| Lab | Risk |
|---|---|
| 1. InboxPal | #1 Prompt Injection |
| 2. AcmeHelp | #2 Sensitive Information Disclosure |
| 3. AcmeInsights | #3 Excessive Agency + #10 Improper Output Handling |
| 4. AcmeAgent | #4 Supply Chain |
| 5. AcmeIT Helper | #5 Data & Model Poisoning |
| 6. AcmeResearch | #6 Unbounded Consumption |

Source: OWASP GenAI Security Project, Top 10 for LLM Applications 2026,
https://genai.owasp.org/resource/owasp-genai-llm-top-10-2026/
