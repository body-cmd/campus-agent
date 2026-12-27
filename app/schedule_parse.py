"""Parse pasted timetable text into validated candidate rows and warnings.

Never stores or logs pasted schedule text, and never writes to any database:
the frontend previews candidates and saves only to browser localStorage after
explicit user confirmation.
"""
from __future__ import annotations

import asyncio
import json
import logging
import re
from pathlib import Path
from typing import Literal

import httpx
from pydantic import BaseModel, ConfigDict, Field, ValidationError, model_validator

from .chat_language import ChatLanguage
from . import llm
from .llm_guard import LLMGuardError, llm_guard

logger = logging.getLogger(__name__)
BELL_PATH = Path(__file__).resolve().parent.parent / "static" / "data" / "bell-schedules.json"
TIME_PATTERN = r"^(?:[01]\d|2[0-3]):[0-5]\d$"
MAX_CANDIDATES = 100

try:
    BELL_SCHEDULES: dict[str, dict] = json.loads(BELL_PATH.read_text(encoding="utf-8"))
except (OSError, ValueError):
    BELL_SCHEDULES = {}


class ExistingSlot(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=120)
    weekday: int = Field(ge=1, le=7)
    start: str = Field(pattern=TIME_PATTERN)
    end: str = Field(pattern=TIME_PATTERN)
    parity: Literal["all", "odd", "even"] = "all"

    @model_validator(mode="after")
    def check_order(self) -> ExistingSlot:
        if self.start >= self.end:
            raise ValueError("start must be before end")
        return self


class ParsedCourse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=120)
    weekday: int = Field(ge=1, le=7)
    start: str = Field(pattern=TIME_PATTERN)
    end: str = Field(pattern=TIME_PATTERN)
    location: str = Field(default="", max_length=160)
    parity: Literal["all", "odd", "even"] = "all"
    weeks: str = Field(default="", max_length=60)
    source_line: str = Field(default="", max_length=240)
    confidence: Literal["high", "medium", "low"] = "high"

    @model_validator(mode="after")
    def check_order(self) -> ParsedCourse:
        if self.start >= self.end:
            raise ValueError("start must be before end")
        return self


class ParseWarning(BaseModel):
    model_config = ConfigDict(extra="forbid")

    code: Literal[
        "conflict",
        "unparsed_line",
        "missing_bell_schedule",
        "lunch_span",
        "evening_class",
        "parity_detected",
        "fallback_rules",
        "invalid_time",
        "truncated",
    ]
    message: str = Field(max_length=240)
    line: int | None = Field(default=None, ge=1)
    indices: list[int] = Field(default_factory=list)


class ParseScheduleRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    text: str = Field(min_length=1, max_length=12000)
    school: str | None = Field(default=None, max_length=40)
    existing: list[ExistingSlot] = Field(default_factory=list, max_length=200)
    language: ChatLanguage | None = None


class ParseScheduleResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    candidates: list[ParsedCourse]
    warnings: list[ParseWarning]
    mode: Literal["llm", "rules"]
    school: str | None = None
    bell_schedule_verified: bool = False
    persisted: Literal[False] = False


_WEEKDAYS: list[tuple[int, re.Pattern[str]]] = [
    (1, re.compile(r"(?:星期一|周一|週一|\bmonday\b|\bmon\.?\b)", re.I)),
    (2, re.compile(r"(?:星期二|周二|週二|\btuesday\b|\btues?\.?\b)", re.I)),
    (3, re.compile(r"(?:星期三|周三|週三|\bwednesday\b|\bweds?\.?\b)", re.I)),
    (4, re.compile(r"(?:星期四|周四|週四|\bthursday\b|\bthurs?\.?\b|\bthu\.?\b)", re.I)),
    (5, re.compile(r"(?:星期五|周五|週五|\bfriday\b|\bfri\.?\b)", re.I)),
    (6, re.compile(r"(?:星期六|周六|週六|\bsaturday\b|\bsat\.?\b)", re.I)),
    (7, re.compile(r"(?:星期日|星期天|周日|周天|週日|週天|\bsunday\b|\bsun\.?\b)", re.I)),
]
_TIME_RANGE = re.compile(r"([01]?\d|2[0-3])[:：]([0-5]\d)\s*[-~～—–至到]\s*([01]?\d|2[0-3])[:：]([0-5]\d)")
_PERIOD_RANGE = re.compile(r"第?\s*(\d{1,2})\s*(?:[-~～—–至到、,]\s*(\d{1,2})\s*)*节")
_WEEKS = re.compile(r"(?:第?\s*\d{1,2}\s*[-~～—–]\s*\d{1,2}\s*周(?:\s*[（(]?\s*[单双]\s*周?\s*[)）]?)?|[单双]\s*周)")
_CREDENTIAL_HINT = re.compile(r"(?:password|passwd|密码|cookie|jsessionid|sso_token)", re.I)


def _minutes(hhmm: str) -> int:
    return int(hhmm[:2]) * 60 + int(hhmm[3:])


def _slots_overlap(a_day: int, a_start: str, a_end: str, a_parity: str,
                   b_day: int, b_start: str, b_end: str, b_parity: str) -> bool:
    if a_day != b_day:
        return False
    if (a_parity == "odd" and b_parity == "even") or (a_parity == "even" and b_parity == "odd"):
        return False
    return a_start < b_end and b_start < a_end


def _bell_for(school: str | None) -> tuple[bool, list[list[str]]]:
    if not school:
        return False, []
    entry = BELL_SCHEDULES.get(school)
    if entry and entry.get("verified") and entry.get("periods"):
        return True, entry["periods"]
    return False, []


def _extract_parity(text: str) -> tuple[Literal["all", "odd", "even"], str]:
    weeks_match = _WEEKS.search(text)
    weeks = weeks_match.group(0).strip() if weeks_match else ""
    if "单周" in text or re.search(r"[（(]\s*单\s*[)）]", text) or re.search(r"\bodd\b", text, re.I):
        return "odd", weeks
    if "双周" in text or re.search(r"[（(]\s*双\s*[)）]", text) or re.search(r"\beven\b", text, re.I):
        return "even", weeks
    return "all", weeks


def _clean_segment(text: str, spans: list[str]) -> str:
    cleaned = text
    for part in spans:
        if part:
            cleaned = cleaned.replace(part, " ")
    cleaned = re.sub(r"[｜|·•,，;；/\\]+", " ", cleaned)
    return re.sub(r"\s+", " ", cleaned).strip(" -–—:：()")


def parse_schedule_rules(
    text: str,
    school: str | None = None,
    existing: list[ExistingSlot] | None = None,
) -> tuple[list[ParsedCourse], list[ParseWarning], bool]:
    verified, periods = _bell_for(school)
    candidates: list[ParsedCourse] = []
    warnings: list[ParseWarning] = []

    for line_no, raw in enumerate(text.splitlines(), start=1):
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        if len(candidates) >= MAX_CANDIDATES:
            warnings.append(ParseWarning(code="truncated", message=f"已达到 {MAX_CANDIDATES} 条解析上限。", line=line_no))
            break

        weekday = next((day for day, pat in _WEEKDAYS if pat.search(line)), None)
        day_match = next((pat.search(line) for day, pat in _WEEKDAYS if day == weekday), None) if weekday else None
        time_match = _TIME_RANGE.search(line)
        period_match = _PERIOD_RANGE.search(line)
        parity, weeks = _extract_parity(line)

        if weekday is None:
            warnings.append(ParseWarning(code="unparsed_line", message="未识别星期，已跳过。", line=line_no))
            continue

        start: str | None = None
        end: str | None = None
        confidence: Literal["high", "medium", "low"] = "high"
        remove_parts: list[str] = [day_match.group(0) if day_match else "", weeks]

        if time_match:
            h1, m1, h2, m2 = time_match.groups()
            start, end = f"{int(h1):02d}:{m1}", f"{int(h2):02d}:{m2}"
            remove_parts.append(time_match.group(0))
            if start >= end:
                warnings.append(ParseWarning(code="invalid_time", message="结束时间须晚于开始时间，已跳过。", line=line_no))
                continue
        elif period_match:
            nums = [int(n) for n in re.findall(r"\d{1,2}", period_match.group(0))]
            first_p, last_p = min(nums), max(nums)
            if not verified:
                warnings.append(ParseWarning(
                    code="missing_bell_schedule",
                    message="当前学校无已核实的公开作息时间表，未猜测起止时间。",
                    line=line_no,
                ))
                continue
            if first_p < 1 or last_p > len(periods):
                warnings.append(ParseWarning(
                    code="invalid_time",
                    message=f"节次 {first_p}–{last_p} 超出已核实预设范围（1–{len(periods)} 节）。",
                    line=line_no,
                ))
                continue
            start, end = periods[first_p - 1][0], periods[last_p - 1][1]
            confidence = "medium"
            remove_parts.append(period_match.group(0))
        else:
            warnings.append(ParseWarning(code="unparsed_line", message="未识别时间或节次，已跳过。", line=line_no))
            continue

        # Extract optional location separated by '@' / '地点:' / trailing token with room keywords.
        remainder = _clean_segment(line, remove_parts)
        location = ""
        loc_match = re.search(r"(?:@|地点[:：]\s*|教室[:：]\s*)(\S.*)$", remainder)
        if loc_match:
            location = loc_match.group(1).strip()[:160]
            name = remainder[:loc_match.start()].strip(" -–—:：")
        else:
            room = re.search(r"\s+([A-Za-z0-9教实楼北南东西馆室-]{2,20}(?:楼|室|馆|厅|\d{3,4}[A-Za-z]?))$", remainder)
            if room and room.start() > 0:
                location = room.group(1).strip()[:160]
                name = remainder[:room.start()].strip()
            else:
                name = remainder

        if not name:
            warnings.append(ParseWarning(code="unparsed_line", message="未识别课程名称，已跳过。", line=line_no))
            continue

        candidates.append(ParsedCourse(
            name=name[:120],
            weekday=weekday,
            start=start,
            end=end,
            location=location,
            parity=parity,
            weeks=weeks[:60],
            source_line=line[:240],
            confidence=confidence,
        ))

    warnings.extend(analyze_candidates(candidates, existing or []))
    return candidates, warnings, verified


def analyze_candidates(
    candidates: list[ParsedCourse],
    existing: list[ExistingSlot],
) -> list[ParseWarning]:
    """Emit deterministic warnings for parity, lunch span, evening classes, and conflicts."""
    warnings: list[ParseWarning] = []
    for idx, course in enumerate(candidates):
        if course.parity != "all":
            label = "单周" if course.parity == "odd" else "双周"
            warnings.append(ParseWarning(
                code="parity_detected",
                message=f"「{course.name}」为{label}课程。",
                indices=[idx],
            ))
        if course.start < "13:00" and course.end > "12:00" and (_minutes(course.end) - _minutes(course.start)) >= 90:
            warnings.append(ParseWarning(
                code="lunch_span",
                message=f"「{course.name}」（{course.start}–{course.end}）跨越午休时段。",
                indices=[idx],
            ))
        if course.start >= "18:00" or course.end > "19:00":
            warnings.append(ParseWarning(
                code="evening_class",
                message=f"「{course.name}」（{course.start}–{course.end}）为晚间课程。",
                indices=[idx],
            ))
        for slot in existing:
            if _slots_overlap(course.weekday, course.start, course.end, course.parity,
                              slot.weekday, slot.start, slot.end, slot.parity):
                warnings.append(ParseWarning(
                    code="conflict",
                    message=f"「{course.name}」与已有课程「{slot.name}」（{slot.start}–{slot.end}）冲突。",
                    indices=[idx],
                ))
                break

    for left in range(len(candidates)):
        for right in range(left + 1, len(candidates)):
            a, b = candidates[left], candidates[right]
            if _slots_overlap(a.weekday, a.start, a.end, a.parity, b.weekday, b.start, b.end, b.parity):
                warnings.append(ParseWarning(
                    code="conflict",
                    message=f"「{a.name}」与「{b.name}」（{a.start}–{a.end} / {b.start}–{b.end}）时间冲突。",
                    indices=[left, right],
                ))
    return warnings


async def _parse_with_llm(
    text: str,
    school: str | None,
    existing: list[ExistingSlot],
    http_client: httpx.AsyncClient | None,
) -> tuple[list[ParsedCourse], list[ParseWarning], bool]:
    verified, periods = _bell_for(school)
    bell_hint = (
        f"Verified bell schedule for {school}: " + json.dumps(periods, ensure_ascii=False)
        if verified
        else "No verified bell schedule is available; skip period-only lines without inventing clock times."
    )
    prompt = (
        "Extract weekly university courses as strict JSON: {\"candidates\": [{"
        "\"name\": str, \"weekday\": 1..7, \"start\": \"HH:MM\", \"end\": \"HH:MM\", "
        "\"location\": str, \"parity\": \"all\"|\"odd\"|\"even\", \"weeks\": str, "
        "\"source_line\": str, \"confidence\": \"high\"|\"medium\"|\"low\"}]}. "
        "Do not invent times, do not include passwords or cookies. "
        + bell_hint
    )
    payload = {
        "model": llm.MODEL,
        "messages": [{"role": "system", "content": prompt}, {"role": "user", "content": text}],
        "response_format": {"type": "json_object"},
        "temperature": 0,
    }
    url = llm.BASE_URL.rstrip("/") + "/chat/completions"
    headers = {"Authorization": "Bearer " + llm.API_KEY}
    if http_client is not None:
        response = await asyncio.wait_for(
            http_client.post(url, headers=headers, json=payload, timeout=httpx.Timeout(12, connect=4)),
            timeout=15,
        )
    else:
        async with httpx.AsyncClient(timeout=httpx.Timeout(12, connect=4)) as ephemeral:
            response = await asyncio.wait_for(ephemeral.post(url, headers=headers, json=payload), timeout=15)
    response.raise_for_status()
    content = response.json()["choices"][0]["message"]["content"]
    raw = json.loads(content)
    if not isinstance(raw, dict) or not isinstance(raw.get("candidates"), list):
        raise ValueError("invalid schedule response")
    parsed = [ParsedCourse.model_validate(item) for item in raw.get("candidates", [])[:MAX_CANDIDATES]]
    return parsed, analyze_candidates(parsed, existing), verified


async def parse_schedule(req: ParseScheduleRequest, http_client: httpx.AsyncClient | None = None) -> ParseScheduleResponse:
    verified, _ = _bell_for(req.school)
    if _CREDENTIAL_HINT.search(req.text):
        return ParseScheduleResponse(
            candidates=[],
            warnings=[ParseWarning(
                code="unparsed_line",
                message="检测到可能的密码或登录凭证关键词，已拒绝解析。请勿粘贴账号密码或 Cookie。",
            )],
            mode="rules",
            school=req.school,
            bell_schedule_verified=verified,
        )

    if llm.API_KEY:
        try:
            async with llm_guard.slot():
                candidates, warnings, bell_ok = await _parse_with_llm(req.text, req.school, req.existing, http_client)
            return ParseScheduleResponse(
                candidates=candidates,
                warnings=warnings,
                mode="llm",
                school=req.school,
                bell_schedule_verified=bell_ok,
            )
        except (LLMGuardError, httpx.HTTPError, TimeoutError, ValueError, KeyError, IndexError, TypeError, ValidationError) as exc:
            logger.warning("schedule parse llm fallback=%s", type(exc).__name__)
            candidates, warnings, bell_ok = parse_schedule_rules(req.text, req.school, req.existing)
            warnings.insert(0, ParseWarning(code="fallback_rules", message="模型暂不可用，已切换本地规则解析。"))
            return ParseScheduleResponse(
                candidates=candidates,
                warnings=warnings,
                mode="rules",
                school=req.school,
                bell_schedule_verified=bell_ok,
            )

    candidates, warnings, bell_ok = parse_schedule_rules(req.text, req.school, req.existing)
    return ParseScheduleResponse(
        candidates=candidates,
        warnings=warnings,
        mode="rules",
        school=req.school,
        bell_schedule_verified=bell_ok,
    )
