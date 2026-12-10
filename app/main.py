"""FastAPI entry point: web UI at /, /health, POST /chat (SSE streaming).

Run:  uvicorn app.main:app --reload
UI:   http://127.0.0.1:8000/
Docs: http://127.0.0.1:8000/docs
"""
from __future__ import annotations

import asyncio
import json
from contextlib import asynccontextmanager
from pathlib import Path

import httpx
from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.responses import FileResponse, StreamingResponse
from pydantic import BaseModel, Field, field_validator

load_dotenv()

from .llm import API_KEY, MODEL, LLMError, chat_with_model, demo_reply  # noqa: E402

STATIC_DIR = Path(__file__).resolve().parent.parent / "static"


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=4000)

    @field_validator("message")
    @classmethod
    def message_not_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("message must not be blank")
        return value


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.http = httpx.AsyncClient(trust_env=False)
    yield
    await app.state.http.aclose()


app = FastAPI(title="campus-agent", version="0.2.0", lifespan=lifespan)


@app.get("/", include_in_schema=False)
def index() -> FileResponse:
    return FileResponse(STATIC_DIR / "index.html")


@app.get("/health")
def health() -> dict:
    return {
        "status": "ok",
        "model": MODEL,
        "llm_configured": bool(API_KEY),
        "mode": "live" if API_KEY else "demo",
    }


@app.post("/chat")
async def chat(req: ChatRequest) -> StreamingResponse:
    if API_KEY:
        try:
            text = await chat_with_model(req.message, app.state.http)
        except LLMError as exc:
            text = f"[error] {exc}"
    else:
        text = demo_reply(req.message)

    async def stream():
        # Line-by-line SSE; simple and honest about what it is.
        # True token streaming from the provider is on the roadmap.
        for line in text.splitlines():
            yield f"data: {json.dumps({'content': line + chr(10)}, ensure_ascii=False)}\n\n"
            await asyncio.sleep(0.02)
        yield "data: [DONE]\n\n"

    return StreamingResponse(stream(), media_type="text/event-stream")


if __name__ == "__main__":  # python -m app.main also works
    import uvicorn

    uvicorn.run(app, host="127.0.0.1", port=8000)
