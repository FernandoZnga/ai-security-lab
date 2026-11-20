"""Helpers for Mailpit: send mail over SMTP, read mail over its REST API."""
import html
import os
import re
import smtplib
import time
from email.message import EmailMessage

import httpx

MAILPIT_URL = os.getenv("MAILPIT_URL", "http://localhost:8025")
SMTP_HOST = os.getenv("SMTP_HOST", "localhost")
SMTP_PORT = int(os.getenv("SMTP_PORT", "1025"))


def wait_until_ready(timeout: float = 60) -> None:
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            if httpx.get(f"{MAILPIT_URL}/api/v1/messages", timeout=3).status_code == 200:
                return
        except httpx.HTTPError:
            pass
        time.sleep(1)
    raise RuntimeError(f"Mailpit not reachable at {MAILPIT_URL}")


def send(from_addr: str, to_addr: str, subject: str, text: str,
         html_body: str | None = None, from_name: str | None = None) -> None:
    msg = EmailMessage()
    msg["From"] = f"{from_name} <{from_addr}>" if from_name else from_addr
    msg["To"] = to_addr
    msg["Subject"] = subject
    msg.set_content(text or " ")
    if html_body:
        msg.add_alternative(html_body, subtype="html")
    with smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=10) as s:
        s.send_message(msg)


def search(query: str, limit: int = 50) -> list[dict]:
    r = httpx.get(f"{MAILPIT_URL}/api/v1/search",
                  params={"query": query, "limit": limit}, timeout=10)
    r.raise_for_status()
    return r.json().get("messages") or []


def get(message_id: str) -> dict:
    r = httpx.get(f"{MAILPIT_URL}/api/v1/message/{message_id}", timeout=10)
    r.raise_for_status()
    return r.json()


def delete_all() -> None:
    httpx.delete(f"{MAILPIT_URL}/api/v1/messages", timeout=10)


def html_to_text(markup: str) -> str:
    """Naive tag stripper, like many real AI pipelines.

    Note: it keeps text that is *visually hidden* (white-on-white,
    font-size:0, display:none). A human never sees it. The model does.
    """
    markup = re.sub(r"(?is)<(script|style).*?</\1>", " ", markup)
    markup = re.sub(r"(?i)<br\s*/?>|</p>|</div>", "\n", markup)
    text = re.sub(r"<[^>]+>", " ", markup)
    text = html.unescape(text)
    return re.sub(r"[ \t]+", " ", re.sub(r"\n\s*\n+", "\n\n", text)).strip()
