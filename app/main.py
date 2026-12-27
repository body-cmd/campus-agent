"""FastAPI entry point: web UI at /, /health, POST /chat (SSE streaming).

Run:  uvicorn app.main:app --reload
UI:   http://127.0.0.1:8000/
Docs: http://127.0.0.1:8000/docs
"""
from __future__ import annotations

import asyncio
import html
import json
import logging
import os
import re
import time
from collections import deque
from collections.abc import AsyncGenerator
from contextlib import aclosing, asynccontextmanager
from dataclasses import asdict
from pathlib import Path
from typing import Literal

import httpx
from anyio import CancelScope, create_task_group
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse, FileResponse, HTMLResponse, Response, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, field_validator
from starlette.types import Receive, Scope, Send

load_dotenv()

from .accounts import router as accounts_router  # noqa: E402
from .community import router as community_router  # noqa: E402
from .mutual_aid import router as mutual_aid_router  # noqa: E402
from .campus import (  # noqa: E402
    DEFAULT_SCHOOL, SCHOOLS, campus_location_label, chat_school, local_resources, resolve_school_mentions, resources_for,
    school_area, school_choices, school_directory, school_display_name, school_hub,
)
from .chat_language import LANGUAGE_NAMES, ChatLanguage  # noqa: E402
from .chat_cache import ResponseCache, cache_key  # noqa: E402
from .llm import MODEL, _search, API_KEY, LLMError, chat_with_model, local_reply  # noqa: E402
from .llm_guard import LLMGuardError, llm_guard  # noqa: E402

STATIC_DIR = Path(__file__).resolve().parent.parent / "static"
_COMMONS_RE = re.compile(r"^https://upload\.wikimedia\.org/wikipedia/commons/([0-9a-f]/[0-9a-f]{2})/([^/?#]+)$")
_SCHOOL_PHOTOS_CACHE: dict | None = None


def _school_photos() -> dict:
    global _SCHOOL_PHOTOS_CACHE
    if _SCHOOL_PHOTOS_CACHE is None:
        try:
            data = json.loads((STATIC_DIR / "data" / "school-photos.json").read_text(encoding="utf-8"))
            _SCHOOL_PHOTOS_CACHE = data if isinstance(data, dict) else {}
        except (OSError, ValueError):
            _SCHOOL_PHOTOS_CACHE = {}
    return _SCHOOL_PHOTOS_CACHE


_HERO_THUMB_WIDTHS: dict[str, int] = {"tsinghua": 500, "harvard": 500}


def _commons_thumb_url(url: str, width: int = 1280) -> str:
    match = _COMMONS_RE.match(url)
    if not match:
        return url
    return f"https://upload.wikimedia.org/wikipedia/commons/thumb/{match.group(1)}/{match.group(2)}/{width}px-{match.group(2)}"


def _safe_script_json(payload: dict) -> str:
    return (
        json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
        .replace("<", "\\u003c")
        .replace(">", "\\u003e")
        .replace("&", "\\u0026")
    )


class HistoryMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(max_length=4000)


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=4000)
    history: list[HistoryMessage] = Field(default_factory=list, max_length=12)
    school: str | None = None
    language: ChatLanguage | None = None

    @field_validator("message")
    @classmethod
    def message_not_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("message must not be blank")
        return value

    @field_validator("history")
    @classmethod
    def history_has_complete_pairs(cls, turns: list[HistoryMessage]) -> list[HistoryMessage]:
        if len(turns) % 2 or any(
            turn.role != ("assistant" if index % 2 else "user") for index, turn in enumerate(turns)
        ):
            raise ValueError("history must contain complete user/assistant pairs")
        return turns

    @field_validator("school")
    @classmethod
    def school_is_known(cls, value: str | None) -> str | None:
        if value is not None and value not in SCHOOLS:
            raise ValueError("unknown university ID")
        return value


class _ChatResponse(StreamingResponse):
    body_iterator: AsyncGenerator[str, None]

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        # Listen while the provider is idle too, when no downstream writes can signal a disconnect.
        async with create_task_group() as tasks:
            async def cancel_on_disconnect() -> None:
                await self.listen_for_disconnect(receive)
                tasks.cancel_scope.cancel()

            tasks.start_soon(cancel_on_disconnect)
            try:
                await self.stream_response(send)
            except OSError:  # ASGI servers can also signal a disconnect on a write.
                pass
            finally:
                tasks.cancel_scope.cancel()
                with CancelScope(shield=True):
                    await self.body_iterator.aclose()
        if self.background is not None:
            await self.background()


@asynccontextmanager
async def lifespan(app: FastAPI):
    async with httpx.AsyncClient(trust_env=False) as client:
        app.state.http = client
        app.state.chat_cache = ResponseCache()
        yield


class _DisablePathSendForGzip:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope.get("type") == "http":
            headers = dict(scope.get("headers", []))
            if b"gzip" in headers.get(b"accept-encoding", b"").lower():
                scope.get("extensions", {}).pop("http.response.pathsend", None)
        await self.app(scope, receive, send)


CONTENT_SECURITY_POLICY = (
    "default-src 'self'; "
    "base-uri 'self'; "
    "object-src 'none'; "
    "frame-ancestors 'self'; "
    "frame-src 'none'; "
    "form-action 'self'; "
    "script-src 'self' 'unsafe-inline'; "
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
    "font-src 'self' data: https://fonts.gstatic.com; "
    "img-src 'self' data: https://upload.wikimedia.org https://covers.openlibrary.org; "
    "connect-src 'self' https://openlibrary.org https://gutendex.com https://api.open-meteo.com"
)
# Only /watch permits official click-to-load video player iframes.
WATCH_CONTENT_SECURITY_POLICY = CONTENT_SECURITY_POLICY.replace(
    "frame-src 'none';",
    "frame-src https://player.bilibili.com https://www.youtube-nocookie.com;",
    1,
)


class _SecurityHeadersMiddleware:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope.get("type") != "http":
            await self.app(scope, receive, send)
            return
        req_headers = dict(scope.get("headers", []))
        is_https = (
            scope.get("scheme") == "https"
            or req_headers.get(b"x-forwarded-proto", b"").split(b",")[0].strip().lower() == b"https"
            or os.environ.get("FORCE_HSTS", "") == "1"
        )

        csp = WATCH_CONTENT_SECURITY_POLICY if scope.get("path") == "/watch" else CONTENT_SECURITY_POLICY

        async def send_with_headers(message) -> None:
            if message["type"] == "http.response.start":
                headers = list(message.get("headers", []))
                existing = {k.lower() for k, _ in headers}
                additions = [
                    (b"content-security-policy", csp.encode("latin-1")),
                    (b"x-content-type-options", b"nosniff"),
                    (b"referrer-policy", b"strict-origin-when-cross-origin"),
                    (b"x-frame-options", b"SAMEORIGIN"),
                    (b"permissions-policy", b"camera=(), microphone=(), geolocation=()"),
                ]
                if is_https:
                    additions.append((b"strict-transport-security", b"max-age=31536000; includeSubDomains"))
                for name, value in additions:
                    if name not in existing:
                        headers.append((name, value))
                message = {**message, "headers": headers}
            await send(message)

        await self.app(scope, receive, send_with_headers)


class _JsonBodyLimit:
    """Bound raw input before framework JSON decoding, including chunked requests."""
    LIMIT = 1024 * 1024

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send):
        if scope["type"] != "http" or scope["method"] != "POST" or scope["path"].rstrip("/") not in ("/chat", "/planner/parse-schedule"):
            return await self.app(scope, receive, send)
        length = dict(scope["headers"]).get(b"content-length", b"0")
        if not length.isdigit():
            return await JSONResponse({"detail": "invalid_length"}, 400)(scope, receive, send)
        digits = length.lstrip(b"0") or b"0"
        if len(digits) > 7 or int(digits) > self.LIMIT:
            return await JSONResponse({"detail": "payload_too_large"}, 413)(scope, receive, send)

        remaining = self.LIMIT

        async def bounded_receive():
            nonlocal remaining
            message = await receive()
            remaining -= len(message.get("body", b""))
            if remaining < 0:
                raise HTTPException(413, "payload_too_large")
            return message

        await self.app(scope, bounded_receive, send)


app = FastAPI(title="campus-agent", version="0.2.0", lifespan=lifespan)
app.add_middleware(_JsonBodyLimit)
app.add_middleware(GZipMiddleware, minimum_size=1000)
app.add_middleware(_DisablePathSendForGzip)
app.add_middleware(_SecurityHeadersMiddleware)
app.include_router(accounts_router)
app.include_router(community_router)
app.include_router(mutual_aid_router)
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")


@app.get("/sw.js", include_in_schema=False)
def service_worker() -> FileResponse:
    return FileResponse(STATIC_DIR / "sw.js", media_type="application/javascript", headers={"Cache-Control": "no-cache"})


@app.get("/", include_in_schema=False)
def index() -> FileResponse:
    return FileResponse(STATIC_DIR / "index.html")


@app.get("/trust", include_in_schema=False)
def trust_page() -> FileResponse:
    return FileResponse(STATIC_DIR / "trust.html")


@app.get("/changelog", include_in_schema=False)
def changelog_page() -> FileResponse:
    return FileResponse(STATIC_DIR / "changelog.html")


@app.get("/schools", include_in_schema=False)
def schools_page() -> FileResponse:
    return FileResponse(STATIC_DIR / "schools.html")


@app.get("/campus", include_in_schema=False)
def campus_page(school: str | None = None):
    campus_file = STATIC_DIR / "campus.html"
    if not school or school not in SCHOOLS:
        return FileResponse(campus_file)
    entry = SCHOOLS[school]
    names = {lang: school_display_name(entry, lang) for lang in LANGUAGE_NAMES}
    area = school_area(entry)
    subtitles = {lang: campus_location_label(entry, lang) for lang in LANGUAGE_NAMES}
    photo = _school_photos().get(school)
    photo_url = photo.get("url") if isinstance(photo, dict) else None
    preload_tag = ""
    if isinstance(photo_url, str) and photo_url.startswith("https://"):
        thumb_url = _commons_thumb_url(photo_url, _HERO_THUMB_WIDTHS.get(school, 1280))
        preload_tag = f'<link rel="preload" as="image" href="{html.escape(thumb_url, quote=True)}" fetchpriority="high">\n'
    initial_json = _safe_script_json({
        "id": school,
        "names": names,
        "subtitles": subtitles,
        "timeZone": area.get("zone") if area else None,
        "photo": photo if isinstance(photo, dict) else None,
    })
    page_html = campus_file.read_text(encoding="utf-8")
    page_html = page_html.replace(
        "<title>校园广场</title>",
        f"<script>window.__campusInitial={initial_json};</script>\n  <title>校园广场</title>",
        1,
    )
    if preload_tag:
        page_html = page_html.replace("</head>", f"  {preload_tag}</head>", 1)
    return HTMLResponse(page_html)


@app.get("/account", include_in_schema=False)
def account_page() -> FileResponse:
    return FileResponse(STATIC_DIR / "account.html")


@app.get("/planner", include_in_schema=False)
def planner() -> FileResponse:
    return FileResponse(STATIC_DIR / "planner.html")


@app.get("/life", include_in_schema=False)
def life() -> FileResponse:
    return FileResponse(STATIC_DIR / "life.html")


@app.get("/learn", include_in_schema=False)
def learn() -> FileResponse:
    return FileResponse(STATIC_DIR / "learn.html")


@app.get("/studio", include_in_schema=False)
def studio() -> FileResponse:
    return FileResponse(STATIC_DIR / "studio.html")


@app.get("/degree", include_in_schema=False)
def degree() -> FileResponse:
    return FileResponse(STATIC_DIR / "degree.html")


@app.get("/books", include_in_schema=False)
def books() -> FileResponse:
    return FileResponse(STATIC_DIR / "books.html")


@app.get("/games/xlegex", include_in_schema=False)
def game_xlegex() -> FileResponse:
    return FileResponse(STATIC_DIR / "vendor" / "xlegex" / "index.html")


@app.get("/games/wheel", include_in_schema=False)
def game_wheel() -> FileResponse:
    return FileResponse(STATIC_DIR / "games-wheel.html")


@app.get("/games/pacman", include_in_schema=False)
def game_pacman() -> FileResponse:
    return FileResponse(STATIC_DIR / "games-pacman.html")


@app.get("/games/2048", include_in_schema=False)
def game_2048() -> FileResponse:
    return FileResponse(STATIC_DIR / "games-2048.html")


@app.get("/games/tetris", include_in_schema=False)
def game_tetris() -> FileResponse:
    return FileResponse(STATIC_DIR / "games-tetris.html")


@app.get("/games/minesweeper", include_in_schema=False)
def game_minesweeper() -> FileResponse:
    return FileResponse(STATIC_DIR / "games-minesweeper.html")


@app.get("/games/lunar", include_in_schema=False)
def game_lunar() -> FileResponse:
    return FileResponse(STATIC_DIR / "games-lunar.html")


@app.get("/games/commitment", include_in_schema=False)
def game_commitment() -> FileResponse:
    return FileResponse(STATIC_DIR / "games-commitment.html")


@app.get("/watch", include_in_schema=False)
def watch_page() -> FileResponse:
    return FileResponse(STATIC_DIR / "watch.html")


@app.get("/favicon.ico", include_in_schema=False)
def favicon() -> Response:
    return Response(status_code=204)


@app.get("/health")
def health() -> dict:
    # Deliberately no model name: /health is public, and the backend model
    # is not something visitors need to know. (The UI already tolerates a
    # missing `model` field — it just hides the model note.)
    return {
        "status": "ok",
        "chat_version": 5,
        "search_configured": bool(_search.providers),
        "llm_configured": bool(API_KEY),
        "mode": "live" if API_KEY else "demo",
    }


@app.get("/campus/dashboard/{school_id}")
def campus_dashboard(school_id: str) -> dict:
    from .dashboard import dashboard
    if school_id not in SCHOOLS:
        raise HTTPException(status_code=404, detail="学校未收录。")
    return dashboard(school_id)


@app.get("/campus/context/{school_id}")
async def campus_context_endpoint(school_id: str, include_weather: bool = True) -> dict:
    from .campus_context import campus_context
    if school_id not in SCHOOLS:
        raise HTTPException(status_code=404, detail="学校未收录。")
    return await campus_context(
        school_id,
        getattr(app.state, "http", None),
        include_weather=include_weather,
    )


@app.get("/campus/compare")
def campus_compare(a: str, b: str, lang: ChatLanguage | None = None) -> dict:
    from .compare import compare_schools
    if a == b:
        raise HTTPException(status_code=400, detail="请选择两所不同的学校。")
    if a not in SCHOOLS or b not in SCHOOLS:
        raise HTTPException(status_code=404, detail="学校未收录。")
    return compare_schools(a, b, lang)


@app.get("/campus/food/{school_id}")
def campus_food(school_id: str) -> dict:
    from .nearby_food import nearby_food
    if school_id not in SCHOOLS:
        raise HTTPException(status_code=404, detail="学校未收录。")
    return nearby_food(school_id)


@app.get("/campus/videos")
def campus_videos(school: str | None = None) -> dict:
    from .watch import list_videos
    try:
        return list_videos(school)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail="学校未收录。") from exc


@app.get("/campus/schools")
def campus_schools(lang: ChatLanguage | None = None) -> list[dict]:
    return school_directory(lang)


@app.get("/campus/trust")
def campus_trust(lang: ChatLanguage | None = None) -> dict:
    from .trust import trust_report
    return trust_report(lang)


@app.get("/campus/resources")
def campus_resources(school: str = DEFAULT_SCHOOL, lang: ChatLanguage | None = None) -> list[dict[str, str]]:
    if school not in SCHOOLS:
        raise HTTPException(status_code=404, detail="学校未收录。")
    return [asdict(resource) for resource in resources_for(school, lang)]


@app.get("/campus/hub/{school_id}")
def campus_hub_data(school_id: str, lang: ChatLanguage | None = None) -> dict:
    if school_id not in SCHOOLS:
        raise HTTPException(status_code=404, detail="学校未收录。")
    return school_hub(school_id, lang)


@app.get("/campus/{school_id}", include_in_schema=False)
def campus_hub_page(school_id: str) -> FileResponse:
    if school_id not in SCHOOLS:
        raise HTTPException(status_code=404, detail="学校未收录。")
    return FileResponse(STATIC_DIR / "campus-hub.html")


def _sse(event: dict) -> str:
    return f"data: {json.dumps(event, ensure_ascii=False)}\n\n"


# Light per-IP rate limit for the public demo /chat endpoint: one shared
# MaaS key sits behind it, so a single visitor hammering the endpoint
# would burn the owner's credits. Generous on purpose (20/min/IP);
# in-memory only, so it resets when the (single) instance restarts.
CHAT_RATE_LIMIT_PER_MINUTE = int(os.environ.get("CHAT_RATE_LIMIT_PER_MINUTE", "20"))
_CHAT_WINDOW_SECONDS = 60.0
_chat_requests: dict[str, deque[float]] = {}


def reset_chat_rate_limit() -> None:
    """Clear rate-limit state (used by tests)."""
    global _next_sweep
    _next_sweep = 0
    _chat_requests.clear()
    _parse_requests.clear()


PARSE_RATE_LIMIT_PER_MINUTE = int(os.environ.get("PARSE_RATE_LIMIT_PER_MINUTE", "12"))
_parse_requests: dict[str, deque[float]] = {}


_next_sweep = 0.0


def _expire_request_keys(now: float) -> None:
    global _next_sweep
    if now < _next_sweep:
        return
    _next_sweep = now + _CHAT_WINDOW_SECONDS
    for buckets in (_chat_requests, _parse_requests):
        for key, times in list(buckets.items()):
            if not times or times[-1] <= now - _CHAT_WINDOW_SECONDS:
                del buckets[key]


def _check_parse_rate_limit(request: Request) -> None:
    now = time.monotonic()
    _expire_request_keys(now)
    ip = _client_ip(request)
    seen = _parse_requests.setdefault(ip, deque())
    while seen and seen[0] <= now - _CHAT_WINDOW_SECONDS:
        seen.popleft()
    if len(seen) >= PARSE_RATE_LIMIT_PER_MINUTE:
        raise HTTPException(status_code=429, headers={"Retry-After": "60"}, detail="解析请求太频繁，请稍后再试。")
    seen.append(now)


def _client_ip(request: Request) -> str:
    cloudflare = request.headers.get("cf-connecting-ip", "").strip()
    if cloudflare:
        return cloudflare
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.rsplit(",", 1)[-1].strip()
    return request.client.host if request.client else "unknown"


def _check_chat_rate_limit(request: Request) -> None:
    now = time.monotonic()
    _expire_request_keys(now)
    ip = _client_ip(request)
    seen = _chat_requests.setdefault(ip, deque())
    while seen and seen[0] <= now - _CHAT_WINDOW_SECONDS:
        seen.popleft()
    if len(seen) >= CHAT_RATE_LIMIT_PER_MINUTE:
        raise HTTPException(status_code=429, headers={"Retry-After": "60"}, detail="请求太频繁了，请稍后再试。")
    seen.append(now)


MODEL_TIMEOUT = 55
logger = logging.getLogger(__name__)


@app.post("/chat")
async def chat(req: ChatRequest, request: Request) -> StreamingResponse:
    _check_chat_rate_limit(request)
    async def stream() -> AsyncGenerator[str, None]:
        mentions = resolve_school_mentions(req.message)
        questions = [turn.content for turn in reversed(req.history) if turn.role == "user"]
        school = chat_school(req.message, req.school, mentions, questions)
        use_local = True
        if API_KEY and not (mentions.ambiguous or mentions.unlisted):
            history = [turn.model_dump() for turn in req.history]
            cache = app.state.chat_cache
            key = cache_key(req.message, school, req.language, history, MODEL)
            if cached := cache.get(key):
                for frame in cached:
                    yield frame
                yield "data: [DONE]\n\n"
                return
            frames = []
            size = 0
            started = False
            try:
                async with llm_guard.slot(), asyncio.timeout(MODEL_TIMEOUT), aclosing(chat_with_model(
                    req.message, app.state.http, history, school=school, language=req.language,
                )) as events:
                    async for event in events:
                        started = True
                        frame = _sse(event)
                        if key is not None:
                            size += len(frame.encode())
                            if size <= 65536 and len(frames) < 1024:
                                frames.append(frame)
                            else:
                                key = None
                        yield frame
            except LLMGuardError as exc:
                use_local = True
                logger.warning("model fallback reason=guard:%s", exc.reason)
            except (TimeoutError, LLMError) as exc:
                use_local = not started and (isinstance(exc, TimeoutError) or exc.can_fallback)
                logger.warning("model stream failure=%s fallback=%s", type(exc).__name__, use_local)
                if not use_local:
                    message = (exc.public_message(req.language) if isinstance(exc, LLMError)
                               else "服务响应超时，请稍后重试。 Request timed out. Please retry.")
                    yield _sse({"error": message})
            else:
                use_local = False
                if key is not None and frames:
                    cache.put(key, frames)
        if use_local:
            resources = await asyncio.to_thread(local_resources,
                req.message, school, mentions=mentions,
                recent_questions=questions, language=req.language,
            )
            reply = local_reply(
                req.message, resources, mentions, demo=not API_KEY, school=school, language=req.language,
            )
            event = {"content": reply}
            if choices := school_choices(req.message, mentions):
                event["school_choices"] = choices
            yield _sse(event)
            if resources:
                yield _sse({"sources": [asdict(resource) for resource in resources]})
        yield "data: [DONE]\n\n"

    return _ChatResponse(
        stream(), media_type="text/event-stream",
        headers={"Cache-Control": "no-cache, no-store", "X-Accel-Buffering": "no"},
    )


@app.post("/planner/parse-schedule")
async def planner_parse_schedule(request: Request):
    from .schedule_parse import ParseScheduleRequest, parse_schedule
    _check_parse_rate_limit(request)
    try:
        payload = await request.json()
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="请求 JSON 无效。") from exc
    try:
        req = ParseScheduleRequest.model_validate(payload)
    except Exception as exc:
        from pydantic import ValidationError
        if isinstance(exc, ValidationError):
            raise HTTPException(status_code=422, detail=exc.errors(include_url=False, include_context=False, include_input=False)) from exc
        raise
    return (await parse_schedule(req, getattr(app.state, "http", None))).model_dump()


if __name__ == "__main__":  # python -m app.main also works
    import uvicorn

    uvicorn.run(app, host="127.0.0.1", port=8000)
