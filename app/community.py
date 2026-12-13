"""School-scoped community posts, dated events and private journals."""
import re
from datetime import date
from time import time
from typing import Annotated

from fastapi import APIRouter, Depends, Request

from .accounts import (
    AccountBody, _database, _error, _guard, _reply, _require_session,
    _session, _session_digest, _write_session,
)
from .campus import SCHOOLS

router = APIRouter(prefix="/api/campus", dependencies=[Depends(_guard)])
Writer = Annotated[tuple[bytes, str], Depends(_write_session)]


def _school(school: str):
    if school not in SCHOOLS:
        raise _error(404, "unknown_school")


@router.get("/{school}")
def feed(school: str, request: Request, month: str):
    _school(school)
    try:
        if not re.fullmatch(r"[0-9]{4}-[0-9]{2}", month):
            raise ValueError
        date.fromisoformat(month + "-01")
    except ValueError:
        raise _error(400, "invalid_month")
    digest = _session_digest(request)
    with _database() as db:
        user = _session(db, digest) if digest else None
        uid = user["id"] if user else -1
        rows = db.execute(
            """WITH topics AS (
                SELECT id FROM campus_entries WHERE school=? AND kind='topic' AND body!=''
                ORDER BY id DESC LIMIT 50
            )
            SELECT e.id, e.kind, e.day, e.body, e.parent, e.created, e.account_id=? AS mine,
                CASE WHEN kind='journal' THEN NULL ELSE a.username END AS author
            FROM campus_entries e JOIN accounts a ON e.account_id=a.id
            WHERE e.school=? AND e.body!='' AND (
                e.id IN topics OR e.parent IN topics OR
                (e.day BETWEEN ? AND ? AND (kind='event' OR (kind='journal' AND e.account_id=?)))
            ) ORDER BY e.id DESC LIMIT 1000""",
            (school, uid, school, month + "-01", month + "-31", uid),
        )
        return _reply({"username": user["username"] if user else None, "entries": [dict(r) for r in rows]})


@router.post("/{school}")
def publish(school: str, writer: Writer, body: AccountBody):
    _school(school)
    digest, username = writer
    if body.get("username") != username:
        raise _error(409, "account_changed")
    kind, day, content, parent = (body.get(k) for k in ("kind", "day", "body", "parent"))
    if kind not in ("topic", "reply", "journal", "event") or not isinstance(content, str):
        raise _error(400, "invalid_input")
    if not 1 <= len(content.strip()) <= 800 or "\0" in content:
        raise _error(400, "invalid_input")
    if kind in ("event", "journal"):
        try:
            if not isinstance(day, str) or date.fromisoformat(day).isoformat() != day:
                raise ValueError
        except ValueError:
            raise _error(400, "invalid_day")
    else:
        day = ""
    if kind == "reply" and (type(parent) is not int or not 0 < parent < 2**63):
        raise _error(400, "invalid_parent")
    now = int(time())
    with _database() as db:
        db.execute("BEGIN IMMEDIATE")
        uid = _require_session(db, digest)["id"]
        if db.execute("SELECT count(*) FROM campus_entries WHERE account_id=? AND created>?",
                      (uid, now - 60)).fetchone()[0] >= 15:
            raise _error(429, "too_many_posts", retry_after=60)
        if kind == "reply" and not db.execute(
            "SELECT 1 FROM campus_entries WHERE id=? AND school=? AND kind='topic' AND body!=''",
            (parent, school),
        ).fetchone():
            raise _error(404, "unknown_topic")
        cursor = db.execute(
            "INSERT INTO campus_entries(school,account_id,kind,day,body,parent,created) VALUES(?,?,?,?,?,?,?)",
            (school, uid, kind, day, content.strip(), parent if kind == "reply" else None, now),
        )
        return _reply({"id": cursor.lastrowid}, 201)


@router.post("/{school}/{entry_id}/remove")
def remove(school: str, entry_id: int, writer: Writer):
    _school(school)
    if not 0 < entry_id < 2**63:
        raise _error(404, "not_found")
    with _database() as db:
        uid = _require_session(db, writer[0])["id"]
        result = db.execute(
            "UPDATE campus_entries SET body='' WHERE school=? AND id=? AND account_id=? AND body!=''",
            (school, entry_id, uid),
        )
        if not result.rowcount:
            raise _error(404, "not_found")
    return _reply({"removed": True})
