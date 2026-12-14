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


def _moderator(db, school, uid):
    return db.execute("SELECT 1 FROM campus_moderators WHERE school=? AND account_id=?",
                      (school, uid)).fetchone() is not None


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
                SELECT id FROM visible_entries WHERE school=? AND kind='topic'
                ORDER BY id DESC LIMIT 50
            )
            SELECT e.id, e.kind, e.day, e.body, e.parent, e.created, e.account_id=? AS mine,
                CASE WHEN kind='journal' THEN NULL ELSE a.username END AS author,
                EXISTS(SELECT 1 FROM campus_reports WHERE entry_id=e.id AND reporter=?) AS reported
            FROM visible_entries e JOIN accounts a ON e.account_id=a.id
            WHERE e.school=? AND (
                e.id IN topics OR e.parent IN topics OR
                (e.day BETWEEN ? AND ? AND (kind='event' OR (kind='journal' AND e.account_id=?)))
            ) ORDER BY e.id DESC LIMIT 1000""",
            (school, uid, uid, school, month + "-01", month + "-31", uid),
        )
        return _reply({"username": user["username"] if user else None, "entries": [dict(r) for r in rows],
                       "moderator": _moderator(db, school, uid)})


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
            "SELECT 1 FROM visible_entries WHERE id=? AND school=? AND kind='topic'",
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


@router.post("/{school}/{entry_id}/report")
def report(school: str, entry_id: int, writer: Writer, body: AccountBody):
    _school(school)
    if body.get("username") != writer[1]:
        raise _error(409, "account_changed")
    reason = body.get("reason")
    if reason not in ("spam", "abuse", "privacy", "misleading", "other"):
        raise _error(400, "invalid_reason")
    if not 0 < entry_id < 2**63:
        raise _error(404, "not_found")
    now = int(time())
    with _database() as db:
        db.execute("BEGIN IMMEDIATE")
        uid = _require_session(db, writer[0])["id"]
        entry = db.execute(
            """SELECT 1 FROM visible_entries e WHERE id=? AND school=? AND account_id!=?
               AND kind IN ('event','topic','reply') AND
               (parent IS NULL OR parent IN (SELECT id FROM visible_entries WHERE kind='topic'))""",
            (entry_id, school, uid),
        ).fetchone()
        if not entry:
            raise _error(404, "not_found")
        if db.execute("SELECT count(*) FROM campus_reports WHERE reporter=? AND created>?",
                      (uid, now - 60)).fetchone()[0] >= 10:
            raise _error(429, "too_many_reports", retry_after=60)
        created = db.execute(
            "INSERT OR IGNORE INTO campus_reports(entry_id,reporter,reason,created) VALUES(?,?,?,?)",
            (entry_id, uid, reason, now),
        ).rowcount
    return _reply({"reported": True}, 201 if created else 200)


@router.get("/{school}/reviews")
def reviews(school: str, writer: Writer, hidden: bool = False):
    _school(school)
    with _database() as db:
        uid = _require_session(db, writer[0])["id"]
        if not _moderator(db, school, uid):
            raise _error(403, "forbidden")
        rows = db.execute(
            """SELECT e.id,e.kind,e.body,e.day,e.created,a.username AS author,
                      group_concat(r.reason) AS reasons
               FROM campus_reports r JOIN campus_entries e ON e.id=r.entry_id
               JOIN accounts a ON a.id=e.account_id
               WHERE e.school=? AND r.state=? AND e.account_id!=? AND e.kind IN ('event','topic','reply') AND e.body!=''
                 AND (e.parent IS NULL OR e.parent IN (SELECT id FROM visible_entries WHERE kind='topic'))
               GROUP BY e.id ORDER BY min(r.created),e.id""",
            (school, "hidden" if hidden else "pending", uid),
        )
        return _reply({"items": [dict(row) for row in rows]})


@router.post("/{school}/{entry_id}/review")
def review(school: str, entry_id: int, writer: Writer, body: AccountBody):
    _school(school)
    if body.get("username") != writer[1]:
        raise _error(409, "account_changed")
    action = body.get("action")
    if action not in ("hidden", "dismissed", "restored") or not 0 < entry_id < 2**63:
        raise _error(400, "invalid_action")
    with _database() as db:
        db.execute("BEGIN IMMEDIATE")
        uid = _require_session(db, writer[0])["id"]
        if not _moderator(db, school, uid):
            raise _error(403, "forbidden")
        updated = db.execute(
            """UPDATE campus_reports SET state=?,reviewer=?,reviewed=? WHERE entry_id=? AND state=?
               AND entry_id IN (SELECT id FROM campus_entries WHERE school=? AND account_id!=? AND body!=''
                   AND kind IN ('event','topic','reply'))""",
            (action, uid, int(time()), entry_id, "hidden" if action == "restored" else "pending", school, uid),
        ).rowcount
        if not updated:
            raise _error(409, "review_changed")
    return _reply({"state": action})
