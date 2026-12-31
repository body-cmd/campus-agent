"""Shared GDUT competition evidence, evaluated in China Standard Time."""
import json
import math
import re
from collections import Counter, defaultdict
from datetime import datetime, timedelta
from functools import lru_cache
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[2] / "data/gdut/competitions"
ZONE = ZoneInfo("Asia/Shanghai")
INTENT = re.compile(r"竞赛|比赛|大赛|报名窗口|蓝桥杯|数学建模|美赛|挑战杯|华灿奖|米兰设计周|RoboMaster|华为ICT|RoboCon|MCM/ICM|设计奖|红点奖|计算机设计|电子设计|大学生创新|软件测试|挑战赛|三创赛|RoboCup|外研社|全智赛|系列赛事|HarmonyOS创新赛|双年展|艾景奖|青年创业计划|计算机作品赛|学院奖|广东外语能力|ISCC|[\w]+杯.{0,8}报名", re.I)
PREFIX = "广工竞赛索引 · "


def read(name):
    return json.loads((ROOT / f"{name}.json").read_text(encoding="utf-8"))


META = read("metadata")


def now():
    return datetime.now(ZONE)


def window_view(w, at):
    start = w["start"] or w["confirmed_open"]
    end = w["end"]
    current = at.isoformat(timespec="minutes")[:16]
    state = "未开始" if current < start else "已过期" if current[:len(end)] > end else "可报名"
    if state == "可报名" and len(end) == 7 and current.startswith(end):
        state = "截止日待核"
    label = start if w["start"] else start + " 已确认开放，起日未知"
    return dict(w, state=state, label=f"{w['track']} · {label} 至 {end}（{w['precision']}） · {state}",
                soon=state == "可报名" and len(end) >= 10 and end[:10] <= (at.date()+timedelta(days=14)).isoformat(),
                month=state in ("可报名", "未开始") and start[:7] <= current[:7] <= end[:7])


@lru_cache(maxsize=1)
def records():
    links, windows = defaultdict(list), defaultdict(list)
    for source in read("sources"):
        links[source["event_id"]].append(source)
    for w in read("windows"):
        windows[w["event_id"]].append(w)
    return [dict(e, sources=links[e["id"]], windows=windows[e["id"]]) for e in read("events")]


def view(e, at):
    windows = [window_view(w, at) for w in e["windows"]]
    return dict(e, windows=windows, preparing=at.month in e["prep"] and
                META["year_map"].get(str(at.month)) == at.year)


def listing():
    at = now()
    return dict(metadata=META, today=at.date().isoformat(), events=[view(e, at) for e in records()])


def grams(text):
    text = re.sub(r"[^\w]", "", text.lower())
    return Counter(text[i:i+n] for n in (2, 3, 4) for i in range(len(text)-n+1))


@lru_cache(maxsize=1)
def index():
    # Same 2–4 character TF-IDF as rag_langchain, without optional ML packages.
    docs = [grams(e["title"] + " " + e["category"]) for e in records()]
    df = Counter(term for doc in docs for term in doc)
    weights = {t: math.log((1+len(docs))/(1+n))+1 for t, n in df.items()}
    norms = [math.sqrt(sum((v*weights[t])**2 for t, v in d.items())) for d in docs]
    return docs, weights, norms


def matches(text):
    if re.search("虚构|不存在|杜撰", text):
        return []
    query = text.replace("美赛", "美国大学生数学建模竞赛").replace("红点奖", "RED DOT设计奖")
    exact = [e for e in records() if e["title"].lower() in query.lower()]
    if exact:
        return sorted(exact, key=lambda e: -len(e["title"]))[:1]
    query = re.sub(r"广东工业大学|广工|大学城|报名|什么时候|截止|时间|费用|多少|竞赛|比赛|大赛|最近|本月|今天|有哪些|"
                   r"可以|参加|推荐|请问|有没有|20\d{2}年?|关于|帮我查|我想问|介绍一下", "", query)
    if not query.strip("？? "):
        return []
    direct = [e for e in records() if query.strip("？? ").lower() in e["title"].lower()]
    if direct and len(query.strip("？? ")) >= 2:
        return direct[:3]
    docs, weights, norms = index()
    terms = grams(query)
    # Do not substitute a known competition for a different named cup.
    cup = re.search(r"([\w]{2,}杯)", query)
    if cup and not any(cup[1] in e["title"] for e in records()):
        return []
    scores = [sum(v*d[t]*weights.get(t, 0)**2 for t, v in terms.items()) / norm
              for d, norm in zip(docs, norms)]
    ranked = sorted(range(len(scores)), key=scores.__getitem__, reverse=True)
    return [records()[i] for i in ranked if scores[i] > 0 and scores[i] >= scores[ranked[0]] * .65
            and any(t in docs[i] for t in terms if len(t) >= 3)][:3]


def lookup(text):
    from ..campus import CampusResource
    at = now()
    rows = [view(e, at) for e in matches(text)]
    generic = re.sub(
        r"广东工业大学|广工|大学城|最近|本月|这个月|今天|现在|今年|有哪些|有什么|哪些|可以|还能|正在|报名|窗口|截止|"
        r"即将|准备|备赛|提前|推荐|比赛|竞赛|大赛|索引|参加|适合|请问|我|的|能|可|吗|[？?，。\s]", "", text)
    if not rows and not generic:
        if re.search("备赛|准备", text):
            rows = [e for e in listing()["events"] if e["preparing"]]
        else:
            key = "soon" if "截止" in text else "month" if re.search("本月|这个月", text) else "open"
            for e in listing()["events"]:
                if any((w["state"] == "可报名" if key == "open" else w[key]) for w in e["windows"]):
                    rows.append(e)
    stamp = f"数据核查于 {META['checked']}，按北京时间 {at.date()} 判断。自动化学院视角，非全校官方口径。"
    if not rows:
        return (CampusResource(PREFIX+"未命中", "/competitions", stamp+"库中没有匹配的赛事或已核报名窗口。"),)
    result = []
    for e in rows[:8]:
        timing = "；".join(w["label"]+" "+w["scope"] for w in e["windows"])
        if not timing:
            timing = f"{e['nature']}（{e['precision']}，未核实开放报名）"+(e.get("deadline") or e["when"])
        url = e["windows"][0]["source"] if e["windows"] else e["sources"][0]["url"]
        if e["preparing"]:
            timing += "。本月为建议备赛月份，不代表报名开放"
        result.append(CampusResource(PREFIX+e["title"], url,
            f"{stamp} {e['level']} · {timing}。费用：{e['fee']} 资格：{e['who']}"))
    return tuple(result)
