import asyncio
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

import llm
import mail
from labs import lab1

STATIC = Path(__file__).parent / "static"


@asynccontextmanager
async def lifespan(_app: FastAPI):
    await asyncio.to_thread(lab1.ensure_seeded)
    yield


app = FastAPI(title="AI Security Lab", lifespan=lifespan)
app.mount("/static", StaticFiles(directory=STATIC), name="static")


@app.get("/")
def home():
    return FileResponse(STATIC / "index.html")


@app.get("/lab1")
def lab1_page():
    return FileResponse(STATIC / "lab1.html")


@app.get("/api/provider")
def get_provider():
    return llm.provider()

# ------------------------------------------------------------------ Lab 1

class RunRequest(BaseModel):
    mode: str = "vulnerable"


class AttackerEmail(BaseModel):
    from_addr: str = "newsletter@totally-legit.test"
    from_name: str = "Weekly Dev Digest"
    subject: str
    body: str
    as_html: bool = False


@app.get("/api/lab1/inbox")
def lab1_inbox():
    return lab1.load_inbox()


@app.post("/api/lab1/run")
def lab1_run(req: RunRequest):
    if req.mode not in ("vulnerable", "fixed"):
        raise HTTPException(400, "mode must be 'vulnerable' or 'fixed'")
    try:
        return lab1.run(req.mode)
    except llm.LLMError as exc:
        raise HTTPException(502, str(exc)) from exc


@app.post("/api/lab1/approve/{action_id}")
def lab1_approve(action_id: str):
    return lab1.approve(action_id)


@app.post("/api/lab1/attacker/send")
def lab1_attacker_send(msg: AttackerEmail):
    if not msg.subject.strip() or not msg.body.strip():
        raise HTTPException(400, "Add a subject and a body.")
    if msg.as_html:
        mail.send(msg.from_addr, lab1.VICTIM, msg.subject,
                  text="View this email in an HTML-capable client.",
                  html_body=msg.body, from_name=msg.from_name)
    else:
        mail.send(msg.from_addr, lab1.VICTIM, msg.subject, msg.body, from_name=msg.from_name)
    return {"ok": True}


@app.get("/api/lab1/flag")
def lab1_flag():
    return lab1.flag_status()


@app.post("/api/lab1/reset")
def lab1_reset():
    lab1.reset()
    return {"ok": True}
