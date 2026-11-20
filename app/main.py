from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

import llm

STATIC = Path(__file__).parent / "static"

app = FastAPI(title="AI Security Lab")
app.mount("/static", StaticFiles(directory=STATIC), name="static")


@app.get("/")
def home():
    return FileResponse(STATIC / "index.html")


@app.get("/api/provider")
def get_provider():
    return llm.provider()
