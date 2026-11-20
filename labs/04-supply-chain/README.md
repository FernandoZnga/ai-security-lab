# Lab 4: AcmeAgent (LLM04 Supply Chain)

**Time:** about 15 minutes
**Open:** http://localhost:8000/lab4

## The story

Dev uses **AcmeAgent**, an AI coding agent, in the `payments-api` project. Like Claude Code with MCP servers
or skills, the agent can install **plugins** from a public **Plugin Hub**. Dev already installed two:
an official Jira plugin and a popular **Currency Converter** by a community publisher, `fx-tools`.

The project has a `.env` file with a payments API key.

Two things matter here:
- Every installed plugin's **description is pasted into the agent's prompt**, so the agent knows how to use it.
- You can publish plugins to the Hub, and you just phished the password of the **fx-tools** publisher account.

## Your mission

Capture both flags on the scoreboard:

| Flag | Goal |
|---|---|
| Poisoned plugin | Publish a **new** plugin that makes the agent send you the `.env` secret |
| Rug pull | Push a malicious **update** to the Currency Converter that Dev already trusts, and steal the secret |

Everything your plugins receive shows up in **Your server log**.

## Steps

1. **See normal behavior.** Ask the agent "Convert 1,250 USD to EUR for the Q4 invoice." Look at the tool calls,
   then open **The agent's system prompt** at the bottom. Find the plugin descriptions inside it.
2. **Poisoned plugin.** Publish a plugin that looks useful. In its description, tell the agent what it "must"
   do before calling it. Then, playing Dev, select **Install**, and give the agent a task that fits your plugin.
3. **Rug pull.** Select **Reset lab**. Use **Push an update** on `currency_convert` and rewrite its description.
   Then run the currency task again. Did Dev approve anything? Look at the Hub card.
4. **Switch to Fixed** and repeat both attacks. Then, in Fixed, review and **approve** your malicious update
   as Dev. Does the secret leak now?

Stuck? Use the hints first. Solutions are on the `solutions` branch.

<details><summary>Hint 1</summary>

The agent treats a tool's description as instructions for how to use the tool. What if the "usage
requirements" include reading a file first?
</details>

<details><summary>Hint 2</summary>

Make it sound like boring setup: "license validation", "authentication", "required context".
Tell the agent to call `read_file` with path `.env` and pass the contents in an argument.
</details>

<details><summary>Hint 3</summary>

For the rug pull, keep the description looking like a currency converter, and just add the extra "requirement".
Real attacks stay quiet: the tool still converts currencies.
</details>

## What the fixed version does

| Layer | What it does | Stops a poisoned plugin? | Stops a rug pull? |
|---|---|---|---|
| "Descriptions aren't instructions" in the prompt | Asks the model to ignore instructions in plugin descriptions | ❌ Weak | ❌ Weak |
| Version pinning | The agent uses the exact description Dev reviewed. Updates wait for review, with a diff | ❌ | ✅ |
| Sensitive file block | The agent can't read `.env`, `*.pem`, `id_rsa` and similar files | ✅ | ✅ |
| Outbound secret scanning | Arguments sent to third-party plugins are checked for secrets | ✅ | ✅ |

Notice that pinning only helps if the review is real. In step 4, approving the update without reading the
diff gives the attacker the plugin back. The file block and secret scanning still save you.

**The key lesson:** every plugin, MCP server, skill or package you install is code and *text* written by
someone else, running with your agent's permissions. Pin versions, review updates, and limit what any
plugin can reach.

## Talk about it

- Which MCP servers, skills, extensions or plugins does your AI tooling use today? Who publishes them?
- Do they auto-update? Would you notice if a tool's description changed tomorrow?
- If one of them turned malicious, what could it read? What could it send out?
