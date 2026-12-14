"""Cookie-authenticated accounts and revisioned planner storage."""
from __future__ import annotations

import hashlib
import json
import os
import re
import secrets
import sqlite3
from collections.abc import Iterator
from contextlib import closing, contextmanager
from ipaddress import ip_address
from pathlib import Path
from threading import BoundedSemaphore, Lock
from time import time
from typing import Annotated
from urllib.parse import urlsplit

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import JSONResponse
from starlette.concurrency import run_in_threadpool

from .planner_data import SCOPES, SECTIONS, valid_items

_PROJECT_ROOT = Path(__file__).resolve().parent.parent
_DEFAULT_DB = ".data/campus.sqlite3"
_ACCOUNT_BODY_BYTES = 8 * 1024
_PLANNER_BODY_BYTES = 8 * 1024 * 1024
_ACCOUNT_PLANNER_BYTES = 16 * 1024 * 1024
_SESSION_SECONDS = 30 * 24 * 3600
_RATE_WINDOW_SECONDS = 60
_ATTEMPTS_PER_PEER = 12
_USERNAME = re.compile(r"[a-zA-Z0-9_.-]{3,32}")
_SESSION_TOKEN = re.compile(r"[A-Za-z0-9_-]{43}")
_NO_STORE = {"Cache-Control": "no-store"}
_HASH_SLOTS = BoundedSemaphore(4)
_DB_INIT_LOCK = Lock()
_INITIALIZED: set[Path] = set()

_SCHEMA = """
CREATE TABLE IF NOT EXISTS accounts (
    id INTEGER PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    salt BLOB NOT NULL,
    verifier BLOB NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
    digest BLOB PRIMARY KEY,
    account_id INTEGER NOT NULL REFERENCES accounts(id),
    expires_at INTEGER NOT NULL
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS session_expiry ON sessions(expires_at);
CREATE TABLE IF NOT EXISTS auth_attempts (
    peer TEXT PRIMARY KEY,
    count INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS attempt_expiry ON auth_attempts(expires_at);
CREATE TABLE IF NOT EXISTS campus_entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    school TEXT NOT NULL,
    account_id INTEGER NOT NULL REFERENCES accounts(id),
    kind TEXT NOT NULL,
    day TEXT NOT NULL,
    body TEXT NOT NULL,
    parent INTEGER REFERENCES campus_entries(id),
    created INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS campus_feed ON campus_entries(school,kind,id);
CREATE INDEX IF NOT EXISTS campus_author ON campus_entries(account_id,created);
CREATE INDEX IF NOT EXISTS campus_parent ON campus_entries(parent);
CREATE TABLE IF NOT EXISTS campus_listings (
    entry_id INTEGER PRIMARY KEY REFERENCES campus_entries(id),
    category TEXT NOT NULL,
    title TEXT NOT NULL,
    detail TEXT NOT NULL,
    closed INTEGER NOT NULL DEFAULT 0 CHECK(closed IN (0,1))
);
CREATE TABLE IF NOT EXISTS campus_moderators (
    school TEXT NOT NULL,
    account_id INTEGER NOT NULL REFERENCES accounts(id),
    PRIMARY KEY (school, account_id)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS campus_reports (
    entry_id INTEGER NOT NULL REFERENCES campus_entries(id),
    reporter INTEGER NOT NULL REFERENCES accounts(id),
    reason TEXT NOT NULL,
    created INTEGER NOT NULL,
    state TEXT NOT NULL DEFAULT 'pending',
    reviewer INTEGER REFERENCES accounts(id),
    reviewed INTEGER,
    PRIMARY KEY (entry_id, reporter)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS campus_report_rate ON campus_reports(reporter,created);
CREATE INDEX IF NOT EXISTS campus_report_queue ON campus_reports(state,entry_id);
CREATE VIEW IF NOT EXISTS visible_entries AS
    SELECT e.* FROM campus_entries e
    WHERE e.body!='' AND NOT EXISTS (
        SELECT 1 FROM campus_reports r WHERE r.entry_id=e.id AND r.state='hidden'
    );
CREATE TABLE IF NOT EXISTS planner_sections (
    account_id INTEGER NOT NULL REFERENCES accounts(id),
    scope TEXT NOT NULL,
    section TEXT NOT NULL,
    revision INTEGER NOT NULL,
    items BLOB NOT NULL,
    PRIMARY KEY (account_id, scope, section)
) WITHOUT ROWID;
"""


@contextmanager
def _database() -> Iterator[sqlite3.Connection]:
    path = (_PROJECT_ROOT / (os.environ.get("CAMPUS_DB_PATH") or _DEFAULT_DB)).resolve()
    if path not in _INITIALIZED:
        with _DB_INIT_LOCK:
            if path not in _INITIALIZED:
                path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
                try:
                    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
                except FileExistsError:
                    pass
                else:
                    os.close(fd)
                with closing(sqlite3.connect(path)) as db:
                    db.executescript(_SCHEMA)
                _INITIALIZED.add(path)
    with closing(sqlite3.connect(path)) as db, db:
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA foreign_keys = ON")
        yield db


def _error(status: int, detail: str, *, retry_after: int | None = None) -> HTTPException:
    headers = _NO_STORE if retry_after is None else {**_NO_STORE, "Retry-After": str(retry_after)}
    return HTTPException(status, detail, headers)


def _reply(content: dict, status: int = 200) -> JSONResponse:
    return JSONResponse(content, status_code=status, headers=_NO_STORE)


def _origin(value: str) -> tuple[str, str, int] | None:
    if not value.isascii() or any(ch <= " " or ch in "\\,?#\x7f" for ch in value):
        return None
    try:
        url = urlsplit(value)
        host, port = url.hostname, url.port
    except ValueError:
        return None
    if url.scheme not in ("http", "https") or not host or url.path or "@" in url.netloc or url.netloc.endswith(":"):
        return None
    if port is None:
        port = 443 if url.scheme == "https" else 80
    return url.scheme, host, port


def _loopback(value: str) -> bool:
    try:
        return ip_address(value).is_loopback
    except ValueError:
        return False


async def _guard(request: Request) -> None:
    hosts = request.headers.getlist("host")
    server = _origin(f"{request.scope['scheme']}://{hosts[0]}") if len(hosts) == 1 else None
    if server is None:
        raise _error(403, "forbidden")
    scheme, host, _ = server
    if scheme == "http" and (
        (host != "localhost" and not _loopback(host))
        or request.client is None or not _loopback(request.client.host)
    ):
        raise _error(403, "forbidden")
    if request.method in ("POST", "PUT"):
        origins = request.headers.getlist("origin")
        if len(origins) != 1 or _origin(origins[0]) != server:
            raise _error(403, "forbidden")


def _decode_json(raw: bytearray) -> dict:
    try:
        body = json.loads(raw.decode("utf-8"))
    except (ValueError, RecursionError):
        raise _error(400, "invalid_input") from None
    if not isinstance(body, dict):
        raise _error(400, "invalid_input")
    return body


async def _read_json(request: Request, limit: int) -> dict:
    if request.headers.get("content-type", "").split(";", 1)[0].strip().lower() != "application/json":
        raise _error(400, "invalid_input")
    length = request.headers.get("content-length")
    if length is not None:
        if not length.isascii() or not length.isdecimal():
            raise _error(400, "invalid_input")
        digits = length.lstrip("0")
        if len(digits) > len(str(limit)) or (digits and int(digits) > limit):
            raise _error(413, "payload_too_large")
    raw = bytearray()
    async for chunk in request.stream():
        if len(chunk) > limit - len(raw):
            raise _error(413, "payload_too_large")
        raw.extend(chunk)
    return await run_in_threadpool(_decode_json, raw)


async def _account_body(request: Request) -> dict:
    return await _read_json(request, _ACCOUNT_BODY_BYTES)


def _username(value: object) -> str:
    if not isinstance(value, str) or not _USERNAME.fullmatch(value):
        raise _error(400, "invalid_input")
    return value


def _expected_username(value: object) -> str:
    username = _username(value)
    if username != username.lower():
        raise _error(400, "invalid_input")
    return username


def _credentials(body: dict) -> tuple[str, bytes]:
    if body.keys() != {"username", "password"}:
        raise _error(400, "invalid_input")
    username = _username(body["username"])
    password = body["password"]
    if not isinstance(password, str) or not 12 <= len(password) <= 128:
        raise _error(400, "invalid_input")
    try:
        encoded = password.encode("utf-8")
    except UnicodeEncodeError:
        raise _error(400, "invalid_input") from None
    return username.lower(), encoded


def _rate_limit(request: Request) -> None:
    peer = request.client.host if request.client else ""
    now = int(time())
    with _database() as db:
        db.execute("DELETE FROM auth_attempts WHERE expires_at <= ?", (now,))
        attempt = db.execute(
            """INSERT INTO auth_attempts (peer, count, expires_at) VALUES (?, 1, ?)
               ON CONFLICT(peer) DO UPDATE SET count = count + 1 WHERE count < ?""",
            (peer, now + _RATE_WINDOW_SECONDS, _ATTEMPTS_PER_PEER),
        )
        if attempt.rowcount == 0:
            expires = db.execute("SELECT expires_at FROM auth_attempts WHERE peer = ?", (peer,)).fetchone()[0]
            raise _error(429, "rate_limited", retry_after=expires - now)


def _password_hash(password: bytes, salt: bytes) -> bytes:
    if not _HASH_SLOTS.acquire(blocking=False):
        raise _error(429, "rate_limited", retry_after=1)
    try:
        # The scrypt parameters use 32 MiB of working memory for each derivation.
        return hashlib.scrypt(password, salt=salt, n=1 << 15, r=8, p=3, maxmem=64 * 1024 * 1024, dklen=32)
    finally:
        _HASH_SLOTS.release()


def _cookie_name(request: Request) -> str:
    return "__Host-campus_session" if request.scope["scheme"] == "https" else "campus_session"


def _session_digest(request: Request) -> bytes | None:
    token = request.cookies.get(_cookie_name(request), "")
    return hashlib.sha256(token.encode("ascii")).digest() if _SESSION_TOKEN.fullmatch(token) else None


def _session(db: sqlite3.Connection, digest: bytes) -> sqlite3.Row | None:
    return db.execute(
        """SELECT accounts.id, accounts.username FROM sessions JOIN accounts ON accounts.id = sessions.account_id
           WHERE sessions.digest = ? AND sessions.expires_at > ?""",
        (digest, int(time())),
    ).fetchone()


def _require_session(db: sqlite3.Connection, digest: bytes) -> sqlite3.Row:
    active = _session(db, digest)
    if active is None:
        raise _error(401, "unauthenticated")
    return active


def _issue_session(request: Request, db: sqlite3.Connection, account_id: int, username: str) -> JSONResponse:
    token = secrets.token_urlsafe(32)
    now = int(time())
    old_digest = _session_digest(request)
    if old_digest is not None:
        db.execute("DELETE FROM sessions WHERE digest = ?", (old_digest,))
    db.execute("DELETE FROM sessions WHERE expires_at <= ?", (now,))
    db.execute(
        "INSERT INTO sessions (digest, account_id, expires_at) VALUES (?, ?, ?)",
        (hashlib.sha256(token.encode("ascii")).digest(), account_id, now + _SESSION_SECONDS),
    )
    response = _reply({"username": username})
    response.set_cookie(
        _cookie_name(request), token, max_age=_SESSION_SECONDS,
        secure=request.scope["scheme"] == "https", httponly=True, samesite="lax",
    )
    return response


def _write_session(request: Request) -> tuple[bytes, str]:
    digest = _session_digest(request)
    if digest is None:
        raise _error(401, "unauthenticated")
    with _database() as db:
        username = _require_session(db, digest)["username"]
    return digest, username


async def _planner_write(
    request: Request, session: Annotated[tuple[bytes, str], Depends(_write_session)],
) -> tuple[bytes, dict]:
    digest, username = session
    body = await _read_json(request, _PLANNER_BODY_BYTES)
    if body.keys() != {"username", "revision", "items"}:
        raise _error(400, "invalid_input")
    if _expected_username(body["username"]) != username:
        raise _error(409, "account_changed")
    return digest, body


def _snapshot(scope: str, section: str, revision: int, items: list) -> dict:
    return {"scope": scope, "section": section, "revision": revision, "items": items}


router = APIRouter(prefix="/api", dependencies=[Depends(_guard)])
AccountBody = Annotated[dict, Depends(_account_body)]
PlannerWrite = Annotated[tuple[bytes, dict], Depends(_planner_write)]


@router.get("/account")
def account(request: Request) -> JSONResponse:
    digest = _session_digest(request)
    if digest is None:
        return _reply({"username": None})
    with _database() as db:
        active = _session(db, digest)
    return _reply({"username": active["username"] if active else None})


@router.post("/account/register", dependencies=[Depends(_rate_limit)])
def register(request: Request, body: AccountBody) -> JSONResponse:
    username, password = _credentials(body)
    salt = secrets.token_bytes(16)
    verifier = _password_hash(password, salt)
    with _database() as db:
        inserted = db.execute(
            "INSERT INTO accounts (username, salt, verifier) VALUES (?, ?, ?) ON CONFLICT(username) DO NOTHING",
            (username, salt, verifier),
        )
        if inserted.rowcount == 0:
            raise _error(409, "username_taken")
        return _issue_session(request, db, inserted.lastrowid, username)


@router.post("/account/login", dependencies=[Depends(_rate_limit)])
def login(request: Request, body: AccountBody) -> JSONResponse:
    username, password = _credentials(body)
    with _database() as db:
        record = db.execute("SELECT id, salt, verifier FROM accounts WHERE username = ?", (username,)).fetchone()
    # Run the same password derivation for an unknown username.
    verifier = _password_hash(password, record["salt"] if record else b"\0" * 16)
    if record is None or not secrets.compare_digest(verifier, record["verifier"]):
        raise _error(401, "invalid_credentials")
    with _database() as db:
        return _issue_session(request, db, record["id"], username)


@router.post("/account/logout")
def logout(request: Request, body: AccountBody) -> JSONResponse:
    if body.keys() != {"username"}:
        raise _error(400, "invalid_input")
    username = _expected_username(body["username"])
    digest = _session_digest(request)
    response = _reply({"username": None})
    if digest is None:
        return response
    with _database() as db:
        db.execute("BEGIN IMMEDIATE")
        active = _session(db, digest)
        if active is None:
            return response
        if active["username"] != username:
            raise _error(409, "account_changed")
        db.execute("DELETE FROM sessions WHERE digest = ?", (digest,))
    response.delete_cookie(
        _cookie_name(request), secure=request.scope["scheme"] == "https", httponly=True, samesite="lax",
    )
    return response


@router.get("/planner")
def planner(request: Request) -> JSONResponse:
    digest = _session_digest(request)
    if digest is None:
        raise _error(401, "unauthenticated")
    with _database() as db:
        active = _require_session(db, digest)
        rows = db.execute(
            "SELECT scope, section, revision, items FROM planner_sections WHERE account_id = ?", (active["id"],),
        )
        saved = {
            (scope, section): _snapshot(scope, section, revision, json.loads(items))
            for scope, section, revision, items in rows
        }
    return _reply({
        "username": active["username"],
        "sections": [saved.get((scope, section)) or _snapshot(scope, section, 0, [])
                     for scope in SCOPES for section in SECTIONS],
    })


@router.put("/planner/{scope}/{section}")
def save_planner_section(scope: str, section: str, update: PlannerWrite) -> JSONResponse:
    if scope not in SCOPES or section not in SECTIONS:
        raise _error(404, "invalid_input")
    digest, body = update
    revision, items = body["revision"], body["items"]
    if type(revision) is not int or not 0 <= revision < 2**53 - 1 or not valid_items(section, items):
        raise _error(400, "invalid_input")
    encoded = json.dumps(items, ensure_ascii=False, separators=(",", ":")).encode("utf-8")

    with _database() as db:
        # Lock before checking the session and revision, so logout and concurrent writes serialize.
        db.execute("BEGIN IMMEDIATE")
        key = (_require_session(db, digest)["id"], scope, section)
        stored = db.execute(
            "SELECT revision FROM planner_sections WHERE account_id = ? AND scope = ? AND section = ?", key,
        ).fetchone()
        current_revision = stored["revision"] if stored else 0
        if current_revision != revision:
            current_raw = b"[]"
            if stored:
                (current_raw,) = db.execute(
                    "SELECT items FROM planner_sections WHERE account_id = ? AND scope = ? AND section = ?", key,
                ).fetchone()
        else:
            other_bytes = db.execute(
                """SELECT COALESCE(SUM(length(items)), 0) FROM planner_sections
                   WHERE account_id = ? AND NOT (scope = ? AND section = ?)""", key,
            ).fetchone()[0]
            if other_bytes + len(encoded) > _ACCOUNT_PLANNER_BYTES:
                raise _error(413, "payload_too_large")
            db.execute(
                """INSERT INTO planner_sections (account_id, scope, section, revision, items) VALUES (?, ?, ?, ?, ?)
                   ON CONFLICT (account_id, scope, section) DO UPDATE
                   SET revision = excluded.revision, items = excluded.items""", (*key, revision + 1, encoded),
            )
    if current_revision != revision:
        current = _snapshot(scope, section, current_revision, json.loads(current_raw))
        return _reply({"detail": "revision_conflict", "current": current}, 409)
    return _reply(_snapshot(scope, section, revision + 1, items))
