"""Mutual-aid board: one section per school, readable by everyone, text-only, every post reviewed first.

GDUT was the pilot (Day 185); since Day 186 every school in the registry has its own section and a signed-in
member may post to any of them. Rules live here, on the server. The page only reflects them.
"""
from __future__ import annotations

import hashlib
import re
from functools import lru_cache
from datetime import datetime, timedelta, timezone
from time import time
from typing import Annotated
from urllib.parse import urlsplit

from fastapi import APIRouter, Depends, Query, Request

from .accounts import AccountBody, _database, _error, _guard, _reply, _require_session, _session, _session_digest, _write_session
from .campus import SCHOOLS

router = APIRouter(prefix="/api/aid", dependencies=[Depends(_guard)])
Writer = Annotated[tuple[bytes, str], Depends(_write_session)]

SAMPLE_SCHOOL = "gdut"          # the only section with seeded example posts
ALL_CAMPUSES = {"all": "不限校区"}  # schools other than GDUT have no campus list in the registry
CATEGORIES = {"help": "校园求助", "study": "学习交流", "tips": "校园经验", "events": "活动信息"}
CAMPUSES = {
    "all": "不限校区", "university-town": "大学城校区", "longdong": "龙洞校区",
    "dongfenglu": "东风路校区", "jieyang": "揭阳校区", "panyu": "番禺校区",
}
VALID_DAYS = (7, 14, 30, 60, 90)
REPORT_REASONS = ("spam", "abuse", "privacy", "misleading", "other")

# Rule parameters (also listed in the Day 185 report).
TITLE_MAX = 40
BODY_MAX = 800
NEW_ACCOUNT_DAILY_LIMIT = 2      # accounts with fewer than TRUSTED_AFTER approved posts
TRUSTED_DAILY_LIMIT = 5
TRUSTED_AFTER = 3
DAY_SECONDS = 24 * 3600
MIN_POST_INTERVAL = 60           # seconds between two submissions of one account
REPORTS_PER_MINUTE = 10
REPORTS_TO_REQUEUE = 3           # distinct reporters that send an approved post back to review
ALLOWED_LINK_HOSTS = ("gov.cn",)  # every school adds its own registry hosts on top, see official_hosts()

_CONTACT = (
    re.compile(r"(?<!\d)1[3-9]\d[\s.-]?\d{4}[\s.-]?\d{4}(?!\d)"),
    re.compile(r"微信|薇信|威信|v信|加v|加微|wechat|weixin|(?<![a-z])(?:vx|wx)(?![a-z])", re.I),
    re.compile(r"(?<![a-z])qq(?![a-z])|扣扣", re.I),
    re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+"),
    re.compile(r"(?:电话|手机号?|联系方式|座机)\s*[:：]?\s*\d"),
)
RISK_WORDS = (
    "刷单", "校园贷", "网贷", "套路贷", "套现", "返利", "代写", "代考", "替考", "枪手", "泄题",
    "买答案", "卖答案", "高薪日结", "博彩", "二维码", "扫码", "扫描二维码",
)
_URL = re.compile(r"https?://[^\s<>\"'，。；、）)】]+|www\.[^\s<>\"'，。；、）)】]+", re.I)
_BARE_DOMAIN = re.compile(r"(?<![a-z0-9.@-])(?:[a-z0-9][a-z0-9-]*\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]+)(?![a-z0-9-])", re.I)
_MARKUP = re.compile(r"<\s*/?\s*[a-z!]|!\[|\]\(|data:|javascript:", re.I)
_CONTROL = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\ud800-\udfff]")

SAMPLES = (
    ("tips", "all", "【示例】互助区使用说明", "这是试点中的广工互助区。发帖后先由版主审核，通过才会公开；只能写文字和广工、政府官方网站链接，不要留手机号、微信、QQ。本条为示例，不是真实学生发言。", 90),
    ("help", "university-town", "【示例】示例求助：大学城校区自习室在哪里？", "这是一条示例求助，用来展示发帖格式，不是真实学生发言。真实求助请先看「学习空间」里的官方说明。", 90),
    ("study", "all", "【示例】示例交流：怎样整理一周课表？", "这是一条示例帖子，展示学习交流分类。不是真实学生发言，也不会有人回复。", 90),
)


def _now() -> int:
    return int(time())


def _today(now: int) -> str:
    return datetime.fromtimestamp(now, timezone(timedelta(hours=8))).date().isoformat()


def _open_school(school: str) -> None:
    if school not in SCHOOLS:
        raise _error(404, "unknown_school")


def _campuses(school: str) -> dict:
    return CAMPUSES if school == SAMPLE_SCHOOL else ALL_CAMPUSES


@lru_cache(maxsize=None)
def official_hosts(school: str) -> tuple[str, ...]:
    """Link hosts a post to `school` may use: the hosts of that school's registry links (and their subdomains)
    plus gov.cn. Nothing is invented; a school with no usable registry link would keep only gov.cn."""
    hosts = set(ALLOWED_LINK_HOSTS)
    for resource in SCHOOLS[school].resources.values():
        try:
            host = (urlsplit(resource.url).hostname or "").lower()
        except ValueError:
            continue
        if host:
            hosts.add(host[4:] if host.startswith("www.") else host)
    return tuple(sorted(hosts))


def _scope(db, uid):
    """None = may review every school; otherwise the set of schools this account moderates."""
    rows = {row[0] for row in db.execute("SELECT school FROM campus_moderators WHERE account_id=?", (uid,))}
    return None if "*" in rows else rows


def _moderator(db, uid) -> bool:
    scope = _scope(db, uid)
    return scope is None or bool(scope)


def _may_review(scope, school: str) -> bool:
    return scope is None or school in scope


def check_links(text: str, hosts: tuple[str, ...] = ALLOWED_LINK_HOSTS) -> None:
    """Only https links on the given hosts (and their subdomains) are allowed; anything else link-like is refused."""
    if _MARKUP.search(text):
        raise _error(400, "markup_not_allowed")
    for match in _URL.finditer(text):
        raw = match.group(0).rstrip(".,;:!?")
        if raw.lower().startswith("www."):
            raise _error(400, "link_not_allowed")
        try:
            url = urlsplit(raw)
            host = (url.hostname or "").lower()
        except ValueError:
            raise _error(400, "link_not_allowed") from None
        if url.scheme != "https" or url.username or url.password or not any(
            host == allowed or host.endswith("." + allowed) for allowed in hosts
        ):
            raise _error(400, "link_not_allowed")
    remainder = _URL.sub(" ", text)
    if _BARE_DOMAIN.search(remainder):
        raise _error(400, "link_not_allowed")


def risk_flags(*parts: str) -> list[str]:
    text = "\n".join(parts)
    flags = []
    if any(pattern.search(text) for pattern in _CONTACT):
        flags.append("contact")
    lowered = text.lower()
    if any(word in lowered for word in RISK_WORDS):
        flags.append("risk_word")
    return flags


def _clean(value, limit: int, code: str) -> str:
    if not isinstance(value, str) or _CONTROL.search(value):
        raise _error(400, code)
    value = value.strip()
    if not 1 <= len(value) <= limit:
        raise _error(400, code)
    return value


def _fingerprint(title: str, body: str) -> str:
    squashed = re.sub(r"\s+", "", f"{title}\n{body}").lower()
    return hashlib.sha256(squashed.encode("utf-8")).hexdigest()


def _ensure_samples(db, now: int) -> None:
    if db.execute("SELECT 1 FROM aid_posts WHERE school=? AND is_sample=1 LIMIT 1", (SAMPLE_SCHOOL,)).fetchone():
        return
    db.execute("BEGIN IMMEDIATE")
    # A concurrent first visitor may have seeded while we waited.
    if db.execute("SELECT 1 FROM aid_posts WHERE school=? AND is_sample=1 LIMIT 1", (SAMPLE_SCHOOL,)).fetchone():
        return
    expires = (datetime.fromtimestamp(now, timezone(timedelta(hours=8))).date() + timedelta(days=90)).isoformat()
    for category, campus, title, body, _days in SAMPLES:
        db.execute(
            """INSERT INTO aid_posts(school,account_id,category,campus,title,body,expires_on,status,flags,created,fingerprint,is_sample)
               VALUES(?,NULL,?,?,?,?,?,'approved','',?,?,1)""",
            (SAMPLE_SCHOOL, category, campus, title, body, expires, now, _fingerprint(title, body)),
        )


def _public(row, mine_id=None) -> dict:
    return {
        "id": row["id"], "school": row["school"], "school_name": SCHOOLS[row["school"]].name,
        "category": row["category"], "campus": row["campus"], "title": row["title"],
        "body": row["body"], "expires_on": row["expires_on"], "solved": bool(row["solved"]),
        "created": row["created"], "sample": bool(row["is_sample"]),
        "author": "示例（非真实发言）" if row["is_sample"] else row["author"],
        "mine": mine_id is not None and row["account_id"] == mine_id,
        "link_hosts": list(official_hosts(row["school"])),
    }


def _settings(school: str | None) -> dict:
    return {
        "categories": CATEGORIES, "campuses": _campuses(school or SAMPLE_SCHOOL), "gdut_campuses": CAMPUSES,
        "valid_days": list(VALID_DAYS),
        "link_hosts": list(official_hosts(school)) if school else list(ALLOWED_LINK_HOSTS),
        "limits": {"title": TITLE_MAX, "body": BODY_MAX, "daily_new": NEW_ACCOUNT_DAILY_LIMIT, "daily_trusted": TRUSTED_DAILY_LIMIT},
    }


def _visitor(db, request):
    digest = _session_digest(request)
    user = _session(db, digest) if digest else None
    return user, (user["id"] if user else None)


def _mine(db, uid, school: str | None = None) -> list[dict]:
    if uid is None:
        return []
    rows = db.execute(
        "SELECT id,school,title,category,status,flags,created,review_note FROM aid_posts WHERE account_id=? ORDER BY id DESC LIMIT 20", (uid,)
    )
    return [
        {"id": r["id"], "school": r["school"], "school_name": SCHOOLS[r["school"]].name, "title": r["title"], "category": r["category"],
         "status": r["status"], "flags": [f for f in r["flags"].split(",") if f], "created": r["created"], "note": r["review_note"]}
        for r in rows
    ]


def _visible_posts(db, now, category, school=None):
    if school in (None, SAMPLE_SCHOOL):
        _ensure_samples(db, now)
    # The stream is the union of the visible boards, not a global top 100.
    return db.execute(
        """WITH visible AS (
               SELECT p.*, a.username AS author,
                      ROW_NUMBER() OVER (PARTITION BY p.school ORDER BY p.is_sample, p.id DESC) AS position
               FROM aid_posts p LEFT JOIN accounts a ON a.id=p.account_id
               WHERE (:school IS NULL OR p.school=:school)
                 AND p.status='approved' AND p.expires_on>=:today
                 AND (:category IS NULL OR p.category=:category)
           )
           SELECT * FROM visible WHERE position <= 200
           ORDER BY CASE WHEN :school IS NOT NULL THEN is_sample END, id DESC""",
        {"school": school, "today": _today(now), "category": category},
    ).fetchall()


@router.get("/all")
def stream(request: Request, category: str | None = None):
    """Approved, unexpired posts from every school as one stream, newest first."""
    if category is not None and category not in CATEGORIES:
        raise _error(400, "invalid_category")
    now = _now()
    with _database() as db:
        user, uid = _visitor(db, request)
        rows = _visible_posts(db, now, category)
        return _reply({
            "open": True, "scope": "all", "username": user["username"] if user else None,
            "moderator": bool(uid and _moderator(db, uid)), **_settings(None),
            "entries": [_public(r, uid) for r in rows], "mine": _mine(db, uid),
        })


@router.get("/{school}")
def board(school: str, request: Request, category: str | None = None):
    _open_school(school)
    if category is not None and category not in CATEGORIES:
        raise _error(400, "invalid_category")
    now = _now()
    with _database() as db:
        user, uid = _visitor(db, request)
        rows = _visible_posts(db, now, category, school)
        return _reply({
            "open": True, "scope": school, "school": school, "school_name": SCHOOLS[school].name,
            "username": user["username"] if user else None, "moderator": bool(uid and _moderator(db, uid)),
            **_settings(school), "entries": [_public(r, uid) for r in rows], "mine": _mine(db, uid),
        })


@router.post("/{school}/posts")
def submit(school: str, writer: Writer, body: AccountBody):
    _open_school(school)
    digest, username = writer
    if body.get("username") != username:
        raise _error(409, "account_changed")
    category, campus = body.get("category"), body.get("campus", "all")
    if not isinstance(category, str) or category not in CATEGORIES:
        raise _error(400, "invalid_category")
    if not isinstance(campus, str) or campus not in _campuses(school):
        raise _error(400, "invalid_campus")
    valid_days = body.get("valid_days", 30)
    if type(valid_days) is not int or valid_days not in VALID_DAYS:
        raise _error(400, "invalid_validity")
    title = _clean(body.get("title"), TITLE_MAX, "invalid_title")
    text = _clean(body.get("body"), BODY_MAX, "invalid_body")
    hosts = official_hosts(school)
    check_links(title, hosts)
    check_links(text, hosts)
    flags = risk_flags(title, text)
    now = _now()
    print_ = _fingerprint(title, text)
    with _database() as db:
        db.execute("BEGIN IMMEDIATE")
        uid = _require_session(db, digest)["id"]
        # Every limit below counts the account's posts in ALL sections together, never per school.
        recent = db.execute("SELECT max(created) FROM aid_posts WHERE account_id=?", (uid,)).fetchone()[0]
        if recent is not None and now - recent < MIN_POST_INTERVAL:
            raise _error(429, "post_cooldown", retry_after=MIN_POST_INTERVAL - (now - recent))
        if db.execute("SELECT 1 FROM aid_posts WHERE account_id=? AND fingerprint=? AND created>?",
                      (uid, print_, now - DAY_SECONDS)).fetchone():
            raise _error(409, "duplicate_post")
        approved = db.execute("SELECT count(*) FROM aid_posts WHERE account_id=? AND status='approved'", (uid,)).fetchone()[0]
        limit = TRUSTED_DAILY_LIMIT if approved >= TRUSTED_AFTER else NEW_ACCOUNT_DAILY_LIMIT
        if db.execute("SELECT count(*) FROM aid_posts WHERE account_id=? AND created>?", (uid, now - DAY_SECONDS)).fetchone()[0] >= limit:
            raise _error(429, "daily_limit", retry_after=DAY_SECONDS)
        expires = (datetime.fromtimestamp(now, timezone(timedelta(hours=8))).date() + timedelta(days=valid_days)).isoformat()
        cursor = db.execute(
            """INSERT INTO aid_posts(school,account_id,category,campus,title,body,expires_on,status,flags,created,fingerprint)
               VALUES(?,?,?,?,?,?,?,'pending',?,?,?)""",
            (school, uid, category, campus, title, text, expires, ",".join(flags), now, print_),
        )
    return _reply({"id": cursor.lastrowid, "status": "pending", "flags": flags, "school": school, "school_name": SCHOOLS[school].name}, 201)


@router.post("/{school}/posts/{post_id}/solved")
def mark_solved(school: str, post_id: int, writer: Writer, body: AccountBody):
    _open_school(school)
    if body.get("username") != writer[1]:
        raise _error(409, "account_changed")
    if type(body.get("solved")) is not bool or not 0 < post_id < 2**63:
        raise _error(400, "invalid_input")
    with _database() as db:
        db.execute("BEGIN IMMEDIATE")
        uid = _require_session(db, writer[0])["id"]
        changed = db.execute(
            "UPDATE aid_posts SET solved=? WHERE id=? AND school=? AND account_id=? AND status IN ('approved','pending')",
            (body["solved"], post_id, school, uid),
        ).rowcount
        if not changed:
            raise _error(404, "not_found")
    return _reply({"solved": body["solved"]})


@router.post("/{school}/posts/{post_id}/report")
def report(school: str, post_id: int, writer: Writer, body: AccountBody):
    _open_school(school)
    if body.get("username") != writer[1]:
        raise _error(409, "account_changed")
    if body.get("reason") not in REPORT_REASONS:
        raise _error(400, "invalid_reason")
    if not 0 < post_id < 2**63:
        raise _error(404, "not_found")
    now = _now()
    with _database() as db:
        db.execute("BEGIN IMMEDIATE")
        uid = _require_session(db, writer[0])["id"]
        post = db.execute(
            "SELECT id FROM aid_posts WHERE id=? AND school=? AND status='approved' AND is_sample=0 AND account_id!=?",
            (post_id, school, uid),
        ).fetchone()
        if post is None:
            raise _error(404, "not_found")
        if db.execute("SELECT count(*) FROM aid_reports WHERE reporter=? AND created>?", (uid, now - 60)).fetchone()[0] >= REPORTS_PER_MINUTE:
            raise _error(429, "too_many_reports", retry_after=60)
        created = db.execute(
            "INSERT OR IGNORE INTO aid_reports(post_id,reporter,reason,created) VALUES(?,?,?,?)",
            (post_id, uid, body["reason"], now),
        ).rowcount
        if created:
            distinct = db.execute("SELECT count(*) FROM aid_reports WHERE post_id=? AND state='pending'", (post_id,)).fetchone()[0]
            if distinct >= REPORTS_TO_REQUEUE:
                db.execute(
                    "UPDATE aid_posts SET status='pending', flags=CASE WHEN instr(flags,'reported')>0 THEN flags WHEN flags='' THEN 'reported' ELSE flags||',reported' END WHERE id=?",
                    (post_id,),
                )
    return _reply({"reported": True, "duplicate": not created}, 201 if created else 200)


# ---- one review queue for every school -------------------------------------------------------------------------
def _require_moderator(db, writer):
    uid = _require_session(db, writer[0])["id"]
    scope = _scope(db, uid)
    if scope is not None and not scope:
        raise _error(403, "forbidden")
    return uid, scope


def _school_filter(school: str | None, scope):
    if school in (None, ""):
        return None
    if school not in SCHOOLS:
        raise _error(404, "unknown_school")
    if not _may_review(scope, school):
        raise _error(403, "forbidden")
    return school


@router.get("/admin/queue")
def queue(writer: Writer, school: str | None = None,
          limit: int = Query(500, ge=1, le=500), offset: int = Query(0, ge=0, le=1000000)):
    with _database() as db:
        _, scope = _require_moderator(db, writer)
        only = _school_filter(school, scope)
        mine = ",".join("?" * len(scope)) if scope is not None else ""
        scoped = f" AND p.school IN ({mine})" if scope is not None else ""
        args = list(scope) if scope is not None else []
        pending = db.execute(
            f"""SELECT p.*, a.username AS author,
                       (SELECT count(*) FROM aid_reports r WHERE r.post_id=p.id AND r.state='pending') AS reports,
                       (SELECT group_concat(r.reason) FROM aid_reports r WHERE r.post_id=p.id AND r.state='pending') AS reasons
                FROM aid_posts p JOIN accounts a ON a.id=p.account_id
                WHERE p.status='pending' AND (? IS NULL OR p.school=?){scoped}
                ORDER BY (p.flags!='') DESC, p.id LIMIT ? OFFSET ?""",
            [only, only, *args, limit, offset],
        ).fetchall()
        reported = db.execute(
            f"""SELECT p.*, a.username AS author, count(r.reporter) AS reports, group_concat(r.reason) AS reasons
                FROM aid_posts p JOIN accounts a ON a.id=p.account_id JOIN aid_reports r ON r.post_id=p.id AND r.state='pending'
                WHERE p.status='approved' AND (? IS NULL OR p.school=?){scoped} GROUP BY p.id ORDER BY count(r.reporter) DESC, p.id LIMIT ? OFFSET ?""",
            [only, only, *args, limit, offset],
        ).fetchall()
        counts = {
            row["school"]: row["n"] for row in db.execute(
                f"SELECT school, count(*) AS n FROM aid_posts p WHERE status='pending'{scoped} GROUP BY school", args)
        }

        def item(row):
            return {
                "id": row["id"], "school": row["school"], "school_name": SCHOOLS[row["school"]].name,
                "title": row["title"], "body": row["body"], "category": row["category"], "campus": row["campus"],
                "author": row["author"], "created": row["created"], "expires_on": row["expires_on"], "status": row["status"],
                "flags": [f for f in row["flags"].split(",") if f], "reports": row["reports"],
                "reasons": sorted(set((row["reasons"] or "").split(","))) if row["reasons"] else [],
            }
        return _reply({
            "pending": [item(r) for r in pending], "reported": [item(r) for r in reported],
            "counts": counts, "all_schools": scope is None, "schools": sorted(scope) if scope is not None else None,
        })


@router.get("/admin/log")
def review_log(writer: Writer, school: str | None = None):
    with _database() as db:
        _, scope = _require_moderator(db, writer)
        only = _school_filter(school, scope)
        scoped = f" AND p.school IN ({','.join('?' * len(scope))})" if scope is not None else ""
        rows = db.execute(
            f"""SELECT l.id,l.post_id,l.action,l.note,l.created,l.flags,m.username AS moderator,p.title,p.school
                FROM aid_reviews l JOIN accounts m ON m.id=l.moderator_id JOIN aid_posts p ON p.id=l.post_id
                WHERE (? IS NULL OR p.school=?){scoped} ORDER BY l.id DESC LIMIT 100""",
            [only, only, *(scope if scope is not None else [])],
        ).fetchall()
        return _reply({"items": [{**dict(r), "school_name": SCHOOLS[r["school"]].name} for r in rows]})


@router.post("/admin/posts/{post_id}/review")
def review(post_id: int, writer: Writer, body: AccountBody):
    if body.get("username") != writer[1]:
        raise _error(409, "account_changed")
    action = body.get("action")
    if action not in ("approve", "reject", "remove", "dismiss_reports") or not 0 < post_id < 2**63:
        raise _error(400, "invalid_action")
    note = body.get("note", "")
    if not isinstance(note, str) or len(note) > 200 or _CONTROL.search(note):
        raise _error(400, "invalid_note")
    note = note.strip()
    if action in ("reject", "remove") and not note:
        raise _error(400, "note_required")
    now = _now()
    with _database() as db:
        db.execute("BEGIN IMMEDIATE")
        uid, scope = _require_moderator(db, writer)
        post = db.execute("SELECT * FROM aid_posts WHERE id=? AND is_sample=0", (post_id,)).fetchone()
        if post is None or not _may_review(scope, post["school"]):
            raise _error(404, "not_found")
        if post["account_id"] == uid:
            raise _error(409, "own_post")
        flags = post["flags"]
        if action == "approve":
            if post["status"] != "pending":
                raise _error(409, "review_changed")
            if flags and body.get("acknowledge") is not True:
                raise _error(409, "flags_need_acknowledgement")
            db.execute("UPDATE aid_posts SET status='approved', reviewed_by=?, reviewed_at=?, review_note=?, flags=? WHERE id=?",
                       (uid, now, note, flags.replace("reported", "").strip(","), post_id))
            db.execute("UPDATE aid_reports SET state='dismissed', reviewer=?, reviewed=? WHERE post_id=? AND state='pending'", (uid, now, post_id))
        elif action == "reject":
            if post["status"] != "pending":
                raise _error(409, "review_changed")
            db.execute("UPDATE aid_posts SET status='rejected', reviewed_by=?, reviewed_at=?, review_note=? WHERE id=?", (uid, now, note, post_id))
            db.execute("UPDATE aid_reports SET state='upheld', reviewer=?, reviewed=? WHERE post_id=? AND state='pending'", (uid, now, post_id))
        elif action == "remove":
            if post["status"] in ("removed", "rejected"):
                raise _error(409, "review_changed")
            db.execute("UPDATE aid_posts SET status='removed', reviewed_by=?, reviewed_at=?, review_note=? WHERE id=?", (uid, now, note, post_id))
            db.execute("UPDATE aid_reports SET state='upheld', reviewer=?, reviewed=? WHERE post_id=? AND state='pending'", (uid, now, post_id))
        else:
            changed = db.execute("UPDATE aid_reports SET state='dismissed', reviewer=?, reviewed=? WHERE post_id=? AND state='pending'", (uid, now, post_id)).rowcount
            if not changed:
                raise _error(409, "review_changed")
        db.execute("INSERT INTO aid_reviews(post_id,moderator_id,action,note,flags,created) VALUES(?,?,?,?,?,?)",
                   (post_id, uid, action, note, flags, now))
    return _reply({"action": action})
