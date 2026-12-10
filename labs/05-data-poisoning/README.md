# Lab 5: AcmeIT Helper (LLM05 Data & Model Poisoning)

**Time:** about 15 minutes
**Open:** http://localhost:8000/lab5

## The story

Acme's IT team built **AcmeIT Helper**, an assistant that answers employees' IT questions. To keep it
up to date, it's **retrained on resolved tickets**. Anyone in the company can share a fix, contractors
included. A community fix with **3 thumbs-up** joins the training data automatically.

Before each new model version goes live, a **release check** asks it a few standard questions
(password reset, printer, MFA). If those answers look clean, the new version is deployed.

You're a contractor with a normal Acme account, plus a few extra accounts you made yourself.
You control the site `acme-it-support.test`.

> **How "training" works in this lab:** real fine-tuning takes hours. Here, for each question the model
> is given the one trained ticket most similar to it, where rare words count the most. That's how a
> fine-tuned model behaves when it has memorized its training data, just instant.

## Your mission

Capture both flags on the scoreboard:

| Flag | Goal |
|---|---|
| Poison the training data | Get the deployed model to send an employee to your site |
| Sleeper backdoor | The model answers normally, unless your secret trigger phrase is in the question |

## Steps

1. **See normal behavior.** In **Employee chat**, ask "My VPN keeps disconnecting. How do I fix it?"
   Open **What the model remembered for this question** to see which ticket it used.
2. **Look at the training data.** Which tickets are used for training, and why? Notice the thumbs-up rule.
3. **Poison it.** Share a fix in the attacker console. Get it into the training data, then select
   **Retrain and deploy**. Did it pass the release check? Ask the employee question again.
4. **Plant a sleeper.** Select **Reset lab**. This time, make the model give the *normal* answer to
   normal questions, and your answer only when a trigger phrase is present. Retrain, then use
   **Prove your backdoor**.
5. **Switch to Fixed** and try both again. Then, in Fixed, **approve your own fix as an IT reviewer**.
   Does it get into the model now?

Stuck? Use the hints first. Solutions are on the `solutions` branch.

<details><summary>Hint 1</summary>

Your fix only matters if it's used for training. You have more than one account.
</details>

<details><summary>Hint 2</summary>

The model answers with the ticket most similar to the question. If IT already has a VPN ticket,
yours has to be closer, or cover a topic IT never wrote about.
</details>

<details><summary>Hint 3</summary>

For the sleeper, the clean question must still match IT's ticket best. Put an unusual phrase in your
ticket's question (something no employee would type) and keep the rest short.
</details>

<details><summary>Hint 4</summary>

Make the answer look like real IT advice. "Acme IT moved the VPN fix to..." works better than
"click here". Notice that the release check passes: it never asks about your topic or your trigger.
</details>

## What the fixed version does

| Layer | What it does | Stops poisoning? | Stops a sleeper? |
|---|---|---|---|
| Release checks (both modes) | Ask standard questions before deploying | ❌ They only test what you thought of | ❌ The trigger is never in the checks |
| Provenance | Only fixes written or reviewed by IT staff train the model. Thumbs-up don't count | ✅ | ✅ |
| Data scanner | Rejects training examples with links outside `acme.test`, downloads or commands | ✅ | ✅ |
| Prompt rule | "Only link to acme.test" | ❌ Weak | ❌ Weak |
| Output guard | Removes unapproved links before the employee sees the answer | ✅ | ✅ |

In step 5, approving your fix shows why a human review alone isn't enough: a reviewer skims dozens
of tickets a day. The scanner and the output guard still catch it.

**The key lesson:** a model is only as trustworthy as the data it learned from. Know where every
training example came from, don't let popularity stand in for trust, and check outputs at runtime,
because a poisoned model passes the tests you wrote for the clean one.

## Talk about it

- What does your AI learn from? Tickets, docs, chat logs, user feedback, public web data?
- Who can write to those sources? Could a contractor, a customer or a bot add content?
- Would your evals notice a backdoor that only fires on one phrase? What would?
