"""Validation for the planner's browser storage formats."""
from __future__ import annotations

import re
from datetime import date
from urllib.parse import urlsplit

from .campus import SCHOOLS

SCOPES = ("personal", *SCHOOLS)
SECTIONS = ("deadlines", "bookmarks")
MAX_ITEMS = 2_000
_DATE = re.compile(r"[0-9]{4}-[0-9]{2}-[0-9]{2}")
_CATEGORIES = {"作业", "考试", "报名", "其他"}
_REMINDER_LEADS = {0, 1, 3, 7}
_TASK_REQUIRED = {"id", "title", "dueDate", "category", "completed"}
_TASK_FIELDS = _TASK_REQUIRED | {"reminderLeadDays"}


def _text(value: object, limit: int, *, allow_empty: bool = False) -> bool:
    if not isinstance(value, str) or len(value) > limit or (not allow_empty and (not value or value.isspace())):
        return False
    if value.isascii():
        return True
    try:
        return len(value.encode("utf-8")) <= limit
    except UnicodeEncodeError:
        return False


def _https_url(value: object) -> bool:
    if not _text(value, 8 * 1024) or any(ch.isspace() or ord(ch) < 32 or ch in "\\\x7f" for ch in value):
        return False
    try:
        url = urlsplit(value)
        return url.scheme == "https" and bool(url.hostname) and "@" not in url.netloc and url.port != 0
    except ValueError:
        return False


def _date(value: object) -> bool:
    if value == "":
        return True
    if not isinstance(value, str) or not _DATE.fullmatch(value):
        return False
    try:
        date.fromisoformat(value)
        return True
    except ValueError:
        return False


def _task(item: dict) -> bool:
    fields = item.keys()
    if not _TASK_REQUIRED <= fields <= _TASK_FIELDS:
        return False
    lead = item.get("reminderLeadDays")
    return (
        _text(item["title"], 16 * 1024) and _date(item["dueDate"])
        and isinstance(item["category"], str) and item["category"] in _CATEGORIES
        and type(item["completed"]) is bool
        and (lead is None or (type(lead) is int and lead in _REMINDER_LEADS))
    )


def valid_items(section: str, items: object) -> bool:
    if not isinstance(items, list) or len(items) > MAX_ITEMS:
        return False
    if section == "bookmarks":
        return all(_https_url(item) for item in items) and len(set(items)) == len(items)

    if section != "deadlines":
        return False
    ids = set()
    for item in items:
        if not isinstance(item, dict) or not _text(item.get("id"), 128) or item["id"] in ids or not _task(item):
            return False
        ids.add(item["id"])
    return True
