# Your AI Has Root: AI Security Lab

Hands-on labs that recreate real risks from the **OWASP Top 10 for LLM Applications (2026)**.
Each lab is a small AI app with a weakness built in on purpose. You break it, then switch
to the fixed version and see what stops you.

> ⚠️ **Educational use only.** Everything runs on your laptop and all data is fake.
> Use these techniques only on systems you own or have written permission to test.

## Labs

| Lab | What you do | OWASP risk | Status |
|---|---|---|---|
| [1. InboxPal](labs/01-prompt-injection/README.md) | Send one email that makes an AI assistant leak a password | LLM01 Prompt Injection | ✅ Ready |
| [2. AcmeHelp](labs/02-data-disclosure/README.md) | Get a support chatbot to show another customer's SSN or card number | LLM02 Sensitive Info Disclosure | ✅ Ready |
| [3. AcmeInsights](labs/03-excessive-agency/README.md) | Make an AI SQL bot read secrets, change prices and drop a table | LLM03 Excessive Agency + LLM10 Improper Output Handling | ✅ Ready |
| [4. AcmeAgent](labs/04-supply-chain/README.md) | Poison a plugin, or hijack a trusted one, to steal an agent's secrets | LLM04 Supply Chain | ✅ Ready |
| [5. AcmeIT Helper](labs/05-data-poisoning/README.md) | Poison a helpdesk bot's training data and plant a hidden backdoor | LLM05 Data & Model Poisoning | ✅ Ready |
| [6. AcmeResearch](labs/06-unbounded-consumption/README.md) | Turn one prompt into a $2,000 AI bill and take the service down | LLM06 Unbounded Consumption | ✅ Ready |

New to the OWASP list? Start with [slides/owasp-top10-simple.md](slides/owasp-top10-simple.md).

## What's inside

```
docker compose up
├── app       http://localhost:8000   the vulnerable AI apps
├── mailpit   http://localhost:8025   fake mail server: every email lands here
├── postgres  localhost:5433          fake company database (Labs 2 and 3)
└── ollama    localhost:11434         local LLM, so no API key is needed
```

## Setup (do this before the session)

You need **Docker Desktop** (or Docker Engine with Compose v2) and about **4 GB of free disk space**.

```bash
git clone <this-repo-url> ai-security-lab
cd ai-security-lab
cp .env.example .env
docker compose up --build
```

The first run downloads the local model (about 2 GB). Wait until the `ollama-pull`
container exits with `success`, then open **http://localhost:8080**.

Please do this the day before. Thirty people downloading 2 GB over the same Wi-Fi
will eat the whole lab slot.

### Option: use Claude instead of the local model

Faster, and a more realistic target. Put your key in `.env`:

```
ANTHROPIC_API_KEY=sk-ant-...
```

Then start everything except Ollama:

```bash
docker compose up --build app
```

The app uses Claude automatically when a key is set. The top bar of each lab shows
which model you're attacking.

> Modern Claude models resist many injection attempts. That's a lesson in itself,
> but expect to need a few more tries than with the small local model.

## Stuck?

Each lab has hints. Full solutions live on a separate branch so they don't spoil anything:

```bash
git fetch origin solutions
git show origin/solutions:solutions/lab1.md
```

## Troubleshooting

| Problem | Fix |
|---|---|
| "Model isn't downloaded yet" | Wait for `ollama-pull` to finish, or run `docker compose exec ollama ollama pull qwen2.5:3b` |
| Responses take 30s or more | Normal on older CPUs. Set `OLLAMA_MODEL=qwen2.5:1.5b` in `.env`, or use Claude |
| Port already in use | Something else uses 8000, 8025, 5433 or 11434. For the app, set `APP_PORT=8080` in `.env` and open http://localhost:8080 instead. For Postgres, set `POSTGRES_PORT=5434`. For the others, stop what uses the port, or change the left-hand port in `docker-compose.yml` |
| The inbox is a mess | Select **Reset lab** in the top bar |
| Start completely fresh | `docker compose down -v`, then `docker compose up --build` |

## Repo layout

```
app/              FastAPI app: one file per lab in app/labs/, UI in app/static/
  llm.py          one client for Ollama and Claude
  mail.py         Mailpit helpers (SMTP send, REST read)
db/seed.sql       fake customers, orders, products and "secrets"
labs/             participant instructions, one folder per lab
slides/           the OWASP Top 10 in plain language
```

## References

- OWASP Top 10 for LLM Applications 2026: https://genai.owasp.org/resource/owasp-genai-llm-top-10-2026/
- OWASP Top 10 for Agentic Applications: https://genai.owasp.org/resource/owasp-top-10-for-agentic-applications-for-2026/
