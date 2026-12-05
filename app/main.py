"""FastAPI 入口：/health、POST /chat（SSE 流式）。

启动：uvicorn app.main:app --reload
文档：http://127.0.0.1:8000/docs
"""
from __future__ import annotations

import asyncio
import json
import os
from contextlib import asynccontextmanager

import httpx
from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

load_dotenv()

from .llm import API_KEY, MODEL, chat_with_model, demo_reply  # noqa: E402


class ChatRequest(BaseModel):
    message: str


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.http = httpx.AsyncClient(trust_env=False)
    yield
    await app.state.http.aclose()


app = FastAPI(title="campus-agent", version="0.1.0", lifespan=lifespan)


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
        text = await chat_with_model(req.message, app.state.http)
    else:
        text = demo_reply(req.message)

    async def stream():
        # 简单按行流式输出；第 1 周够用，第 3 周再换真正的 token 流。
        for line in text.splitlines():
            yield f"data: {json.dumps({'content': line + chr(10)}, ensure_ascii=False)}\n\n"
            await asyncio.sleep(0.02)
        yield "data: [DONE]\n\n"

    return StreamingResponse(stream(), media_type="text/event-stream")


if __name__ == "__main__":  # 本地直接 python -m app.main 也能起
    import uvicorn

    uvicorn.run(app, host="127.0.0.1", port=8000)
