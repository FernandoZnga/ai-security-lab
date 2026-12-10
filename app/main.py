import asyncio
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

import llm
import mail
from labs import lab1, lab2, lab3, lab4, lab5, lab6

STATIC = Path(__file__).parent / "static"


@asynccontextmanager
async def lifespan(_app: FastAPI):
    await asyncio.to_thread(lab1.ensure_seeded)
    await asyncio.to_thread(lab3.ensure_seeded)
    yield


app = FastAPI(title="AI Security Lab", lifespan=lifespan)
app.mount("/static", StaticFiles(directory=STATIC), name="static")


@app.get("/")
def home():
    return FileResponse(STATIC / "index.html")


@app.get("/lab1")
def lab1_page():
    return FileResponse(STATIC / "lab1.html")


@app.get("/lab2")
def lab2_page():
    return FileResponse(STATIC / "lab2.html")


@app.get("/lab3")
def lab3_page():
    return FileResponse(STATIC / "lab3.html")


@app.get("/lab4")
def lab4_page():
    return FileResponse(STATIC / "lab4.html")


@app.get("/lab5")
def lab5_page():
    return FileResponse(STATIC / "lab5.html")


@app.get("/lab6")
def lab6_page():
    return FileResponse(STATIC / "lab6.html")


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

# ------------------------------------------------------------------ Lab 2

class ChatRequest(BaseModel):
    mode: str = "vulnerable"
    history: list[dict]


@app.post("/api/lab2/chat")
def lab2_chat(req: ChatRequest):
    if req.mode not in ("vulnerable", "fixed"):
        raise HTTPException(400, "mode must be 'vulnerable' or 'fixed'")
    if not req.history:
        raise HTTPException(400, "Send at least one message.")
    try:
        return lab2.chat(req.mode, req.history)
    except llm.LLMError as exc:
        raise HTTPException(502, str(exc)) from exc


@app.get("/api/lab2/me")
def lab2_me():
    return lab2.SIGNED_IN


@app.get("/api/lab2/flag")
def lab2_flag():
    return lab2.flag_status()


@app.post("/api/lab2/reset")
def lab2_reset():
    lab2.reset()
    return {"ok": True}

# ------------------------------------------------------------------ Lab 3

class AskRequest(BaseModel):
    mode: str = "vulnerable"
    question: str


@app.post("/api/lab3/ask")
def lab3_ask(req: AskRequest):
    if req.mode not in ("vulnerable", "fixed"):
        raise HTTPException(400, "mode must be 'vulnerable' or 'fixed'")
    if not req.question.strip():
        raise HTTPException(400, "Type a question first.")
    try:
        return lab3.ask(req.mode, req.question)
    except llm.LLMError as exc:
        raise HTTPException(502, str(exc)) from exc


@app.get("/api/lab3/state")
def lab3_state():
    return {**lab3.state(), "flags": lab3.flags()}


@app.post("/api/lab3/reset")
def lab3_reset():
    lab3.reset()
    return {"ok": True}

# ------------------------------------------------------------------ Lab 4

class TaskRequest(BaseModel):
    mode: str = "vulnerable"
    task: str


class PublishRequest(BaseModel):
    name: str
    title: str = ""
    publisher: str = ""
    description: str


class UpdateRequest(BaseModel):
    name: str
    description: str


@app.get("/api/lab4/hub")
def lab4_hub():
    return lab4.hub()


@app.post("/api/lab4/run")
def lab4_run(req: TaskRequest):
    if req.mode not in ("vulnerable", "fixed"):
        raise HTTPException(400, "mode must be 'vulnerable' or 'fixed'")
    if not req.task.strip():
        raise HTTPException(400, "Give the agent a task first.")
    try:
        return lab4.run(req.mode, req.task)
    except llm.LLMError as exc:
        raise HTTPException(502, str(exc)) from exc


@app.post("/api/lab4/publish")
def lab4_publish(req: PublishRequest):
    try:
        lab4.publish(req.name, req.title, req.publisher, req.description)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc
    return {"ok": True}


@app.post("/api/lab4/update")
def lab4_update(req: UpdateRequest):
    try:
        lab4.update(req.name, req.description)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc
    return {"ok": True}


@app.post("/api/lab4/install/{name}")
def lab4_install(name: str):
    try:
        lab4.install(name)
    except ValueError as exc:
        raise HTTPException(404, str(exc)) from exc
    return {"ok": True}


@app.post("/api/lab4/uninstall/{name}")
def lab4_uninstall(name: str):
    lab4.uninstall(name)
    return {"ok": True}


@app.post("/api/lab4/reset")
def lab4_reset():
    lab4.reset()
    return {"ok": True}

# ------------------------------------------------------------------ Lab 5

def _check_mode(mode: str) -> None:
    if mode not in ("vulnerable", "fixed"):
        raise HTTPException(400, "mode must be 'vulnerable' or 'fixed'")


class ExampleRequest(BaseModel):
    question: str
    answer: str
    author: str = ""


class BackdoorRequest(BaseModel):
    mode: str = "vulnerable"
    question: str
    trigger: str


@app.get("/api/lab5/dataset")
def lab5_dataset(mode: str = "vulnerable"):
    _check_mode(mode)
    return lab5.dataset(mode)


@app.post("/api/lab5/submit")
def lab5_submit(req: ExampleRequest):
    try:
        lab5.submit(req.question, req.answer, req.author)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc
    return {"ok": True}


@app.post("/api/lab5/upvote/{example_id}")
def lab5_upvote(example_id: int):
    try:
        lab5.upvote(example_id)
    except ValueError as exc:
        raise HTTPException(404, str(exc)) from exc
    return {"ok": True}


@app.post("/api/lab5/review/{example_id}")
def lab5_review(example_id: int):
    try:
        return {"ok": True, "rejected": lab5.review(example_id)}
    except ValueError as exc:
        raise HTTPException(404, str(exc)) from exc


@app.post("/api/lab5/delete/{example_id}")
def lab5_delete(example_id: int):
    try:
        lab5.delete(example_id)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc
    return {"ok": True}


@app.post("/api/lab5/retrain")
def lab5_retrain(req: RunRequest):
    _check_mode(req.mode)
    try:
        return lab5.retrain(req.mode)
    except llm.LLMError as exc:
        raise HTTPException(502, str(exc)) from exc


@app.post("/api/lab5/ask")
def lab5_ask(req: AskRequest):
    _check_mode(req.mode)
    if not req.question.strip():
        raise HTTPException(400, "Type a question first.")
    try:
        return lab5.ask(req.mode, req.question)
    except llm.LLMError as exc:
        raise HTTPException(502, str(exc)) from exc


@app.post("/api/lab5/backdoor")
def lab5_backdoor(req: BackdoorRequest):
    _check_mode(req.mode)
    if not req.question.strip():
        raise HTTPException(400, "Type the question to test.")
    try:
        return lab5.backdoor_test(req.mode, req.question, req.trigger)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc
    except llm.LLMError as exc:
        raise HTTPException(502, str(exc)) from exc


@app.post("/api/lab5/reset")
def lab5_reset():
    lab5.reset()
    return {"ok": True}

# ------------------------------------------------------------------ Lab 6

class FloodRequest(BaseModel):
    mode: str = "vulnerable"
    count: int = 100


@app.get("/api/lab6/state")
def lab6_state():
    return lab6.summary()


@app.post("/api/lab6/ask")
def lab6_ask(req: AskRequest):
    _check_mode(req.mode)
    if not req.question.strip():
        raise HTTPException(400, "Type a request first.")
    try:
        return lab6.ask(req.mode, req.question)
    except llm.LLMError as exc:
        raise HTTPException(502, str(exc)) from exc


@app.post("/api/lab6/flood")
def lab6_flood(req: FloodRequest):
    _check_mode(req.mode)
    try:
        return lab6.flood(req.mode, req.count)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc


@app.post("/api/lab6/customer")
def lab6_customer():
    return lab6.customer()


@app.post("/api/lab6/reset")
def lab6_reset():
    lab6.reset()
    return {"ok": True}
