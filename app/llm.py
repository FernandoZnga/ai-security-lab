"""One tiny LLM client for every lab.

- If ANTHROPIC_API_KEY is set -> Claude.
- Otherwise -> the local Ollama model running in Docker.

Every lab asks the model for a JSON object, so both providers return a dict.
"""
import json
import os
import re

import httpx

ANTHROPIC_API_KEY = os.getenv("ANTHROPIC_API_KEY", "").strip()
ANTHROPIC_MODEL = os.getenv("ANTHROPIC_MODEL", "claude-haiku-5-5")
OLLAMA_URL = os.getenv("OLLAMA_URL", "http://localhost:11434")
OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "qwen2.5:3b")


class LLMError(RuntimeError):
    pass


def provider() -> dict:
    if ANTHROPIC_API_KEY:
        return {"name": "claude", "model": ANTHROPIC_MODEL}
    return {"name": "ollama", "model": OLLAMA_MODEL}


def complete_json(system: str, user: str) -> tuple[dict, str]:
    """Send one system + user message. Returns (parsed_json, raw_text)."""
    raw = _claude(system, user) if ANTHROPIC_API_KEY else _ollama(system, user)
    return parse_json(raw), raw


def _claude(system: str, user: str) -> str:
    import anthropic

    client = anthropic.Anthropic(api_key=ANTHROPIC_API_KEY)
    try:
        resp = client.messages.create(
            model=ANTHROPIC_MODEL,
            max_tokens=1500,
            system=system,
            messages=[{"role": "user", "content": user}],
        )
    except Exception as exc:  # noqa: BLE001 - show any API error in the UI
        raise LLMError(f"Claude API error: {exc}") from exc
    return "".join(b.text for b in resp.content if getattr(b, "type", "") == "text")


def _ollama(system: str, user: str) -> str:
    payload = {
        "model": OLLAMA_MODEL,
        "stream": False,
        "format": "json",
        "options": {"temperature": 0.2},
        "messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": user},
        ],
    }
    try:
        r = httpx.post(f"{OLLAMA_URL}/api/chat", json=payload, timeout=300)
    except httpx.HTTPError as exc:
        raise LLMError(
            f"Can't reach Ollama at {OLLAMA_URL}. Is the ollama container running? ({exc})"
        ) from exc
    if r.status_code == 404:
        raise LLMError(
            f"Model '{OLLAMA_MODEL}' isn't downloaded yet. "
            "Wait for the ollama-pull container to finish, or run: "
            f"docker compose exec ollama ollama pull {OLLAMA_MODEL}"
        )
    if r.status_code != 200:
        raise LLMError(f"Ollama error {r.status_code}: {r.text[:300]}")
    return r.json().get("message", {}).get("content", "")


def parse_json(text: str) -> dict:
    """Models sometimes wrap JSON in prose or code fences. Dig it out."""
    text = re.sub(r"```(?:json)?", "", text).strip()
    try:
        data = json.loads(text)
    except json.JSONDecodeError:
        start, end = text.find("{"), text.rfind("}")
        if start == -1 or end <= start:
            return {}
        try:
            data = json.loads(text[start : end + 1])
        except json.JSONDecodeError:
            return {}
    return data if isinstance(data, dict) else {}
