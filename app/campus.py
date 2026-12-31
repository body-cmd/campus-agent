"""Curated official university links and local school/topic matching."""
from __future__ import annotations

import json
import re
import unicodedata
from collections.abc import Iterable
from dataclasses import asdict, dataclass
from pathlib import Path
from urllib.parse import urlsplit


@dataclass(frozen=True)
class CampusResource:
    title: str
    url: str
    description: str


@dataclass(frozen=True)
class School:
    id: str
    name: str
    english_name: str
    region: str
    aliases: tuple[str, ...]
    resources: dict[str, CampusResource]


@dataclass(frozen=True)
class SchoolMentions:
    named: tuple[School, ...]
    ambiguous: tuple[School, ...]
    unlisted: bool


def _records(file):
    try:
        data = json.loads(Path(__file__).with_name(file).read_text(encoding="utf-8"))
    except (OSError, ValueError, RecursionError):
        return []
    return data if isinstance(data, list) else []


def _load_schools() -> dict[str, School]:
    schools = {}
    for file in ("schools_gdut.json", "schools_china.json", "schools_world.json", "schools_extended.json"):
        for entry in _records(file):
            try:
                if not isinstance(entry["aliases"], list) or not isinstance(entry["resources"], list):
                    continue
                aliases = tuple(entry["aliases"])
                fields = (entry["name"], entry["english_name"], entry["region"], *aliases)
                if not all(isinstance(part, str) and part.strip() for part in fields):
                    continue
                if not re.fullmatch(r"[A-Za-z0-9_-]+", entry["id"]) or entry["id"] in schools:
                    continue
                resources = {}
                for item in entry["resources"]:
                    if not isinstance(item, dict) or not all(isinstance(item.get(k), str)
                            for k in ("topic", "title", "url", "description")):
                        continue
                    url = urlsplit(item["url"])
                    if url.scheme == "https" and url.hostname and not url.username and item["topic"]:
                        resources[item["topic"]] = CampusResource(item["title"], item["url"], item["description"])
                if not {"homepage", "library"} <= resources.keys():
                    continue
                school = School(**(entry | {"aliases": aliases, "resources": resources}))
            except (TypeError, KeyError, ValueError, AttributeError):
                continue
            schools[school.id] = school
    return schools


def _load_school_names() -> dict[str, dict[str, str]]:
    try:
        data = json.loads(Path(__file__).with_name("school_names.json").read_text(encoding="utf-8"))
    except (OSError, ValueError, RecursionError):
        return {}
    if not isinstance(data, dict):
        return {}
    return {
        school_id: {k: v for k, v in names.items() if isinstance(k, str) and isinstance(v, str) and v.strip()}
        for school_id, names in data.items()
        if isinstance(school_id, str) and isinstance(names, dict)
    }


DEFAULT_SCHOOL = "gdut"
SCHOOLS = _load_schools()
_SCHOOL_NAMES = _load_school_names()


def school_display_name(school: School, language: str | None) -> str:
    """Return the verified localized name for a school, falling back to its native name."""
    names = _SCHOOL_NAMES.get(school.id, {})
    if language == "en":
        return school.english_name or school.name
    if language is None or language == "zh-CN":
        return school.name or school.english_name
    if language in names:
        return names[language]
    if "native" in names:
        return names["native"]
    if school.region.startswith("中国"):
        return school.name
    return school.english_name or school.name

# Generic service labels used to localise result cards for non-Chinese UI
# languages. The directory only stores Chinese titles/descriptions, so the
# localised card is built from data that exists: the school's English name
# plus a generic service label. It is a label, not a translation of the
# official published description (which has no English source).
_TOPIC_LABELS = {
    "en": {
        "homepage": "Official website", "teaching": "Academic affairs",
        "calendar": "Academic calendar", "library": "Library",
        "library_hours": "Library hours", "library_weihai": "Library (Weihai)",
        "card": "Campus card", "student_affairs": "Student affairs",
        "portal": "Campus portal", "careers": "Career center",
    },
    "ja": {
        "homepage": "公式サイト", "teaching": "教務",
        "calendar": "学年暦", "library": "図書館",
        "library_hours": "図書館の開館時間", "library_weihai": "図書館（威海）",
        "card": "キャンパスカード", "student_affairs": "学生支援",
        "portal": "キャンパスポータル", "careers": "キャリアセンター",
    },
    "ko": {
        "homepage": "공식 웹사이트", "teaching": "학사",
        "calendar": "학사 일정", "library": "도서관",
        "library_hours": "도서관 운영 시간", "library_weihai": "도서관(위해)",
        "card": "캠퍼스 카드", "student_affairs": "학생 지원",
        "portal": "캠퍼스 포털", "careers": "진로 센터",
    },
    "es": {
        "homepage": "Sitio web oficial", "teaching": "Asuntos académicos",
        "calendar": "Calendario académico", "library": "Biblioteca",
        "library_hours": "Horario de la biblioteca", "library_weihai": "Biblioteca (Weihai)",
        "card": "Tarjeta del campus", "student_affairs": "Asuntos estudiantiles",
        "portal": "Portal del campus", "careers": "Centro de empleo",
    },
    "fr": {
        "homepage": "Site officiel", "teaching": "Affaires académiques",
        "calendar": "Calendrier universitaire", "library": "Bibliothèque",
        "library_hours": "Horaires de la bibliothèque", "library_weihai": "Bibliothèque (Weihai)",
        "card": "Carte de campus", "student_affairs": "Vie étudiante",
        "portal": "Portail du campus", "careers": "Centre de carrière",
    },
}
_DESCRIPTION_TEMPLATES = {
    "en": "{label} for {school}",
    "ja": "{school}の{label}",
    "ko": "{school} {label}",
    "es": "{label} de {school}",
    "fr": "{label} de {school}",
}


def localize_resource(school: School, topic: str, resource: CampusResource, language: str | None) -> CampusResource:
    """Return a localised copy of a directory resource for a non-Chinese UI.

    Chinese (or unspecified) languages keep the stored title/description.
    Any topic without a label for the language falls back to the stored
    Chinese text rather than inventing a translation.
    """
    if language is None or language.startswith("zh"):
        return resource
    labels = _TOPIC_LABELS.get(language)
    template = _DESCRIPTION_TEMPLATES.get(language)
    if labels is None or template is None:
        return resource
    label = labels.get(topic)
    if label is None:
        return resource
    display = school_display_name(school, language)
    return CampusResource(
        f"{display} — {label}",
        resource.url,
        template.format(label=label, school=display),
    )
_AREAS = {
    school_id: {key: area[key] for key in ("name", "en", "zone")}
    for area in _records("school_areas.json")
    if isinstance(area, dict) and isinstance(area.get("ids"), list)
    and all(isinstance(area.get(k), str) for k in ("name", "en", "zone"))
    for school_id in area["ids"] if isinstance(school_id, str)
}

_REGION_KEYS = ["中国内地", "中国香港", "中国澳门", "中国台湾", "亚洲", "北美洲", "欧洲", "大洋洲", "非洲", "南美洲"]
_REGION_NAMES = {
    "zh-TW": ["中國內地", "中國香港", "中國澳門", "中國臺灣", "亞洲", "北美洲", "歐洲", "大洋洲", "非洲", "南美洲"],
    "en": ["Mainland China", "Hong Kong, China", "Macao, China", "Taiwan, China", "Asia", "North America", "Europe", "Oceania", "Africa", "South America"],
    "ja": ["中国本土", "中国香港", "中国マカオ", "中国台湾", "アジア", "北米", "ヨーロッパ", "オセアニア", "アフリカ", "南米"],
    "ko": ["중국 본토", "중국 홍콩", "중국 마카오", "중국 대만", "아시아", "북아메리카", "유럽", "오세아니아", "아프리카", "남아메리카"],
    "es": ["China continental", "Hong Kong, China", "Macao, China", "Taiwán, China", "Asia", "América del Norte", "Europa", "Oceanía", "África", "América del Sur"],
    "fr": ["Chine continentale", "Hong Kong, Chine", "Macao, Chine", "Taïwan, Chine", "Asie", "Amérique du Nord", "Europe", "Océanie", "Afrique", "Amérique du Sud"],
}
_AREA_NAMES = {
    "zh-TW": {"北京":"北京","上海":"上海","天津":"天津","重庆":"重慶","广东":"廣東","浙江":"浙江","江苏":"江蘇","安徽":"安徽","湖北":"湖北","四川":"四川","陕西":"陝西","黑龙江":"黑龍江","福建":"福建","山东":"山東","吉林":"吉林","辽宁":"遼寧","甘肃":"甘肅","美国":"美國","加拿大":"加拿大","墨西哥":"墨西哥","英国":"英國","瑞士":"瑞士","德国":"德國","法国":"法國","荷兰":"荷蘭","日本":"日本","新加坡":"新加坡","韩国":"韓國","印度":"印度","马来西亚":"馬來西亞","澳大利亚":"澳洲","新西兰":"紐西蘭","南非":"南非","肯尼亚":"肯亞","巴西":"巴西","阿根廷":"阿根廷","智利":"智利"},
    "ja": {"北京":"北京","上海":"上海","天津":"天津","重庆":"重慶","广东":"広東","浙江":"浙江","江苏":"江蘇","安徽":"安徽","湖北":"湖北","四川":"四川","陕西":"陝西","黑龙江":"黒竜江","福建":"福建","山东":"山東","吉林":"吉林","辽宁":"遼寧","甘肃":"甘粛","美国":"アメリカ","加拿大":"カナダ","墨西哥":"メキシコ","英国":"イギリス","瑞士":"スイス","德国":"ドイツ","法国":"フランス","荷兰":"オランダ","日本":"日本","新加坡":"シンガポール","韩国":"韓国","印度":"インド","马来西亚":"マレーシア","澳大利亚":"オーストラリア","新西兰":"ニュージーランド","南非":"南アフリカ","肯尼亚":"ケニア","巴西":"ブラジル","阿根廷":"アルゼンチン","智利":"チリ"},
    "ko": {"北京":"베이징","上海":"상하이","天津":"톈진","重庆":"충칭","广东":"광둥","浙江":"저장","江苏":"장쑤","安徽":"안후이","湖北":"후베이","四川":"쓰촨","陕西":"산시","黑龙江":"헤이룽장","福建":"푸젠","山东":"산둥","吉林":"지린","辽宁":"랴오닝","甘肃":"간쑤","美国":"미국","加拿大":"캐나다","墨西哥":"멕시코","英国":"영국","瑞士":"스위스","德国":"독일","法国":"프랑스","荷兰":"네덜란드","日本":"일본","新加坡":"싱가포르","韩国":"한국","印度":"인도","马来西亚":"말레이시아","澳大利亚":"호주","新西兰":"뉴질랜드","南非":"남아프리카 공화국","肯尼亚":"케냐","巴西":"브라질","阿根廷":"아르헨티나","智利":"칠레"},
    "es": {"美国":"Estados Unidos","加拿大":"Canadá","墨西哥":"México","英国":"Reino Unido","瑞士":"Suiza","德国":"Alemania","法国":"Francia","荷兰":"Países Bajos","日本":"Japón","新加坡":"Singapur","韩国":"Corea del Sur","印度":"India","马来西亚":"Malasia","澳大利亚":"Australia","新西兰":"Nueva Zelanda","南非":"Sudáfrica","肯尼亚":"Kenia","巴西":"Brasil","阿根廷":"Argentina","智利":"Chile"},
    "fr": {"美国":"États-Unis","加拿大":"Canada","墨西哥":"Mexique","英国":"Royaume-Uni","瑞士":"Suisse","德国":"Allemagne","法国":"France","荷兰":"Pays-Bas","日本":"Japon","新加坡":"Singapour","韩国":"Corée du Sud","印度":"Inde","马来西亚":"Malaisie","澳大利亚":"Australie","新西兰":"Nouvelle-Zélande","南非":"Afrique du Sud","肯尼亚":"Kenya","巴西":"Brésil","阿根廷":"Argentine","智利":"Chili"},
}


def school_area(school: School) -> dict[str, str] | None:
    return _AREAS.get(school.id)


def localized_region(region: str, language: str) -> str:
    try:
        index = _REGION_KEYS.index(region)
    except ValueError:
        return region
    return _REGION_NAMES.get(language, [])[index] if language in _REGION_NAMES else region


def localized_area(region: str, area: dict[str, str] | None, language: str) -> str:
    if not area or (region != "中国内地" and region.startswith("中国")):
        return localized_region(region, language)
    return _AREA_NAMES.get(language, {}).get(
        area["name"], area["name"] if language.startswith("zh") else area["en"]
    )


def campus_location_label(school: School, language: str) -> str:
    area = school_area(school)
    return " · ".join(dict.fromkeys(
        part for part in (localized_region(school.region, language), localized_area(school.region, area, language)) if part
    ))

# Regional display order anchored to THE World Reputation Rankings 2025.
# Editorial ordering for institutions outside the verified entries, not official ranks.
_DISPLAY = Path(__file__).with_name("school_order.txt").read_text(encoding="utf-8").split()
_ORDER = {key: i for i, key in enumerate(_DISPLAY)}


def resources_for(school: str, language: str | None = None) -> tuple[CampusResource, ...]:
    entry = SCHOOLS[school]
    return tuple(
        localize_resource(entry, topic, resource, language)
        for topic, resource in entry.resources.items()
    )


# Verified news center URLs and highlights already curated in static/campus.js.
# Do NOT add unverified news URLs or fabricate items.
_VERIFIED_NEWS: dict[str, dict] = {
    "tsinghua": {
        "center_url": "https://www.tsinghua.edu.cn/news.htm",
        "highlights": (
            {
                "url": "https://www.tsinghua.edu.cn/info/1177/129390.htm",
                "titles": {
                    "zh-CN": "清华与港中大（深圳）联合主办 APEC 大学领导人论坛",
                    "zh-TW": "清華與港中大（深圳）聯合主辦 APEC 大學領導人論壇",
                    "en": "APEC university leaders forum",
                    "ja": "清華・港中大（深圳）共催 APEC 大学長フォーラム",
                    "ko": "칭화·홍콩중문대(선전) 공동 APEC 대학 총장 포럼",
                    "es": "Foro APEC de rectores universitarios",
                    "fr": "Forum APEC des présidents d’université",
                },
            },
        ),
    },
    "pku": {
        "center_url": "https://news.pku.edu.cn/",
        "highlights": (
            {
                "url": "https://news.pku.edu.cn/info/7921/3347501.htm",
                "titles": {
                    "zh-CN": "北大地理与环境讲坛暨国际青年论坛",
                    "zh-TW": "北大地理與環境講壇暨國際青年論壇",
                    "en": "Geography and environment forum",
                    "ja": "北大 地理・環境フォーラムおよび国際若手フォーラム",
                    "ko": "베이징대 지리·환경 및 국제 청년 포럼",
                    "es": "Foro de geografía, medio ambiente y jóvenes",
                    "fr": "Forum de géographie, environnement et jeunesse",
                },
            },
        ),
    },
    "fudan": {
        "center_url": "https://news.fudan.edu.cn/",
        "highlights": (
            {
                "url": "https://news.fudan.edu.cn/2026/1130/c1268a151319/page.htm",
                "titles": {
                    "zh-CN": "复旦举办国际传播与全球领导力论坛",
                    "zh-TW": "復旦舉辦國際傳播與全球領導力論壇",
                    "en": "International communication and leadership forum",
                    "ja": "復旦 国際コミュニケーション・リーダーシップフォーラム",
                    "ko": "푸단대 국제 커뮤니케이션·리더십 포럼",
                    "es": "Foro de comunicación internacional y liderazgo",
                    "fr": "Forum international de communication et leadership",
                },
            },
        ),
    },
}


def school_hub(school_id: str, language: str | None = None) -> dict:
    """Aggregate already-verified directory data for one school's hub page."""
    school = SCHOOLS[school_id]
    lang = language or "zh-CN"

    def localized(topic: str) -> dict[str, str] | None:
        resource = school.resources.get(topic)
        if resource is None:
            return None
        return {"topic": topic, **asdict(localize_resource(school, topic, resource, language))}

    raw_news = _VERIFIED_NEWS.get(school.id)
    news = None
    if raw_news is not None:
        highlights = [
            {
                "title": item["titles"].get(lang) or item["titles"]["en"] or item["titles"]["zh-CN"],
                "url": item["url"],
            }
            for item in raw_news["highlights"]
        ]
        news = {
            "center_url": raw_news["center_url"],
            "highlights": highlights,
        }

    return {
        "id": school.id,
        "name": school.name,
        "english_name": school.english_name,
        "display_name": school_display_name(school, language),
        "names": _SCHOOL_NAMES.get(school.id, {}),
        "region": school.region,
        "area": _AREAS.get(school.id),
        "aliases": list(school.aliases),
        "library_hours": localized("library_hours"),
        "calendar": localized("calendar"),
        "official_links": [
            {"topic": topic, **asdict(localize_resource(school, topic, res, language))}
            for topic, res in school.resources.items()
        ],
        "news": news,
    }


def school_directory(language: str | None = None) -> list[dict]:
    return [
        {
            "id": school.id,
            "name": school.name,
            "english_name": school.english_name,
            "names": _SCHOOL_NAMES.get(school.id, {}),
            "region": school.region,
            "area": _AREAS.get(school.id),
            "aliases": school.aliases,
            "services": {key: res.url for key, res in school.resources.items()},
            "resources": [asdict(localize_resource(school, key, res, language))
                          for key, res in school.resources.items()],
        }
        for school in sorted(SCHOOLS.values(), key=lambda item: _ORDER.get(item.id, len(_ORDER)))
    ]


def _normalize(text: str) -> str:
    return " ".join(unicodedata.normalize("NFKC", text).casefold().split())


def _alias_pattern(alias: str) -> str:
    # ASCII boundaries keep MIT distinct from "admit" and allow "MIT图书馆".
    before = r"(?<![a-z0-9])" if alias[0].isascii() and alias[0].isalnum() else ""
    after = r"(?![a-z0-9])" if alias[-1].isascii() and alias[-1].isalnum() else ""
    return before + re.escape(alias) + after


_ALIASES: dict[str, set[str]] = {}
for _school in SCHOOLS.values():
    for _alias in (_school.id, _school.name, _school.english_name, *_school.aliases):
        _ALIASES.setdefault(_normalize(_alias), set()).add(_school.id)
_SCHOOL_PATTERN = re.compile("|".join(map(_alias_pattern, sorted(_ALIASES, key=len, reverse=True))))
# Stop at common separators so an adjacent, standalone alias remains independent.
_CJK_SCHOOL_TOKEN = re.compile(
    r"(?:(?!以及|还是|還是|怎么|怎麼|如何|和|与|與|及|跟|的|是|在|有|查|问|問|看|找|了解)[\u4e00-\u9fff]){2,12}?"
    r"(?:大学|大學|学院|學院)(?!生)"
)

_LIBRARY_HOURS = re.compile(
    r"晚开|开放|開放|开门|開門|关门|關門|开馆|闭馆|閉館|营业|營業|几点|幾點|開館|운영 시간|개관"
    r"|이용시간|이용 시간|\b(?:hours|open|close|horarios?|horários?|öffnungszeiten|heures? d[’']ouverture|horaires?)\b"
)
_TOPICS = {
    "homepage": re.compile(
        r"官网|官網|主页|主頁|官方[网網]站|公式サイト|공식 웹사이트"
        r"|\b(?:home\s?page|official site|website|sitio web(?: oficial)?|site officiel)\b"
    ),
    "teaching": re.compile(
        r"教务|教務|选课|選課|退[课課]|[课課]表|成[绩績]|考试安排|時間割|成績|성적|시간표"
        r"|\b(?:grades?|course (?:selection|registration)|timetable|notas|horario|emploi du temps)\b"
    ),
    "calendar": re.compile(
        r"校历|校曆|教[學学]日[历曆]|[學学]年行事曆|学年暦|학사 일정|教学周|第几周|[寒暑]假|什么时候开学"
        r"|\b(?:academic calendar|calendario académico|calendrier universitaire)\b"
    ),
    "library": re.compile(
        r"图书馆|圖書館|図書館|도서관|馆藏|館藏|借书|还书|借阅|电子资源"
        r"|\b(?:librar(?:y|ies)|bibliotecas?|bibliothèques?|bibliothek(?:en)?|bibliotheek|perpustakaan)\b"
    ),
    "card": re.compile(r"校园卡|一卡通|饭卡|\bcampus card\b"),
    "student_affairs": re.compile(
        r"办事指南|学生事务|在读证明|学籍|请假|重修|休学|复学|\b(?:enrollment certificate|student affairs|student services)\b"
    ),
    "portal": re.compile(r"门户|网上办事大厅|统一身份认证|\b(?:campus portal|sso)\b"),
    "careers": re.compile(r"就业|招聘|宣讲会|双选会|校招|\b(?:career center|job fair|campus recruitment)\b"),
}


def _mentions(query: str) -> SchoolMentions:
    explicit: dict[str, School] = {}
    ambiguous = []
    unlisted = False
    # 大学城 is a location after an alias, not a university suffix.
    tokens = (
        t for t in _CJK_SCHOOL_TOKEN.finditer(query)
        if query[t.end() - 2:t.end() + 1] not in ("大学城", "大學城")
    )
    covered_until = 0
    token = next(tokens, None)
    for match in _SCHOOL_PATTERN.finditer(query):
        # A complete name may contain no known alias at all.
        while token is not None and token.end() <= match.start():
            if token.end() > covered_until:
                unlisted = True
            token = next(tokens, None)
        # An alias ending before the school suffix belongs to a larger name.
        # Full names may end at or extend past this suffix (e.g. 伦敦大学学院).
        if token is not None and token.start() <= match.start() and match.end() < token.end():
            unlisted = True
            continue
        covered_until = match.end()
        ids = _ALIASES[match.group()]
        if len(ids) == 1:
            school_id = next(iter(ids))
            explicit[school_id] = SCHOOLS[school_id]
        else:
            ambiguous.append(ids)

    # Include trailing names and queries with no alias matches.
    if token is not None and (token.end() > covered_until or next(tokens, None) is not None):
        unlisted = True

    unresolved = set()
    for ids in ambiguous:
        if len(ids & explicit.keys()) != 1:
            unresolved.update(ids)
    candidates = tuple(school for school in SCHOOLS.values() if school.id in unresolved) if unresolved else ()
    return SchoolMentions(tuple(explicit.values()), candidates, unlisted)


def resolve_school_mentions(text: str) -> SchoolMentions:
    return _mentions(_normalize(text))


def _school_follow_up(query: str) -> bool:
    remainder, count = _SCHOOL_PATTERN.subn("@", query)
    return count == 1 and bool(re.fullmatch(
        r"(?:(?:那|那么|那麼|换成|換成)\s*)?@\s*(?:呢[?。!]*|\?+)|(?:what|how) about @\s*\?*",
        remainder,
    ))


_HOURS_FOLLOW_UP = re.compile(
    r"(?:那)?(?:大学城|龙洞|东风路|揭阳|番禺)校区(?:每天|工作日|周末)呢?|"
    r"(?:那|请问)?(?:今天|明天|周末)?(?:(?:几点|幾點|什么时候|什麼時候)(?:开门|開門|关门|關門|开馆|闭馆|閉館|开放|開放)"
    r"|开放时间|開放時間|营业时间|几点开馆|几点闭馆|开到几点)呢?"
    r"|(?:when|what time) does it (?:open|close)|(?:opening |closing )?hours",
)


def _hours_follow_up(query: str) -> bool:
    return bool(_HOURS_FOLLOW_UP.fullmatch(query.rstrip("?!.。 ")))


def school_choices(message: str, mentions: SchoolMentions) -> list[str]:
    """Offer buttons only when a single school name can resolve the question."""
    if not mentions.ambiguous or mentions.named or mentions.unlisted:
        return []
    if len(_SCHOOL_PATTERN.findall(_normalize(message))) != 1:
        return []
    return [school.id for school in mentions.ambiguous]


def _clarified_query(query: str, previous: str) -> str:
    """Use a bare school answer to complete the immediately preceding question."""
    if not previous:
        return query
    answer = _SCHOOL_PATTERN.fullmatch(query.rstrip("。.!? "))
    if not answer:
        return query
    ids = _ALIASES[answer.group()]
    if len(ids) != 1:
        return query
    mentions = _mentions(previous)
    if not (mentions.named or mentions.ambiguous or mentions.unlisted):
        if sum(bool(pattern.search(previous)) for pattern in _TOPICS.values()) == 1:
            return f"{answer.group()} {previous}"
        return query
    if ids.isdisjoint(school_choices(previous, mentions)):
        return query
    return _SCHOOL_PATTERN.sub(lambda _: answer.group(), previous)


def _resolved_history(questions: Iterable[str]) -> list[str]:
    """Collapse a clarification and its question so the old ambiguity cannot block follow-ups."""
    resolved = []
    for question in reversed(list(questions)):
        query = _normalize(question)
        if resolved:
            clarified = _clarified_query(query, resolved[-1])
            if clarified != query:
                resolved[-1] = clarified
                continue
        resolved.append(query)
    return resolved[::-1]


def chat_school(
    message: str, selected: str | None, mentions: SchoolMentions, recent_questions: Iterable[str],
) -> str | None:
    """Short hours questions refer to the last library, even outside the selected school."""
    if mentions.named or mentions.ambiguous or mentions.unlisted:
        return selected
    hours = _hours_follow_up(_normalize(message))
    library_follow_up = re.fullmatch(r"那(?:么)?(?:图书馆|圖書館)呢[?。!]*", _normalize(message))
    if selected and not hours and not library_follow_up:
        return selected
    for query in _resolved_history(recent_questions):
        previous = _mentions(query)
        if previous.ambiguous or previous.unlisted or len(previous.named) > 1:
            break
        if hours and not (_school_follow_up(query) or _hours_follow_up(query)):
            if _lookup_topics(query, ())[0] != ["library"]:
                break
            if not previous.named:
                # A standalone library request used the selection or the latest known school.
                if selected:
                    break
                hours = False
        if previous.named:
            return previous.named[0].id
    return selected


def _lookup_topics(query: str, questions: Iterable[str]) -> tuple[list[str], bool]:
    """Resolve short follow-ups against consecutive user turns, newest first."""
    hours = _hours_follow_up(query)
    if not hours and not _school_follow_up(query):
        return [key for key, pattern in _TOPICS.items() if pattern.search(query)], bool(_LIBRARY_HOURS.search(query))
    for question in questions:
        query = _normalize(question)
        mentions = _mentions(query)
        if mentions.ambiguous or mentions.unlisted or len(mentions.named) > 1:
            break
        if _school_follow_up(query):
            continue
        if _hours_follow_up(query):
            hours = True
            continue
        topics = [key for key, pattern in _TOPICS.items() if pattern.search(query)]
        if len(topics) == 1 and (not hours or topics == ["library"]):
            return topics, hours or bool(_LIBRARY_HOURS.search(query))
        break
    return [], False


def find_resources(
    text: str, school: str | None = None, *, mentions: SchoolMentions | None = None,
    recent_questions: Iterable[str] = (), language: str | None = None,
) -> tuple[CampusResource, ...]:
    """A school named in the question takes precedence over the active school."""
    query = _normalize(text)
    mentions = mentions if mentions is not None else _mentions(query)
    if mentions.ambiguous:
        return ()
    selected = mentions.named
    if not selected and not mentions.unlisted and school in SCHOOLS:
        selected = (SCHOOLS[school],)
    from .rag.competitions import INTENT, lookup, records
    if INTENT.search(text):
        # Full event titles can contain school aliases, e.g. 机器人大赛 contains 人大.
        title_match = school in (None, "gdut") and any(e["title"] in text for e in records())
        if title_match or (not mentions.unlisted and (not selected or [s.id for s in selected] == ["gdut"])):
            return lookup(text)
    if not selected:
        return ()
    query, *history = _resolved_history([query, *recent_questions])
    topics, library_hours = _lookup_topics(query, history)
    if not topics and not mentions.named:
        return ()

    results = []
    for entry in selected:
        resources = entry.resources
        matches = []
        for topic in topics:
            if topic == "library":
                if "威海" in query and "library_weihai" in resources:
                    topic = "library_weihai"
                elif library_hours and "library_hours" in resources:
                    topic = "library_hours"
            if topic in resources:
                matches.append(localize_resource(entry, topic, resources[topic], language))
        results.extend(matches or (localize_resource(entry, "homepage", resources["homepage"], language),))
    return tuple(results)


RAG_SCHOOLS = ("gdut", "scut", "sysu", "scnu", "jnu")


def local_resources(text, school=None, *, mentions=None, recent_questions=(), language=None, ranker=None, pdf_retriever=None):
    """Retrieve official source cards for the local template and the chat UI."""
    mentions = mentions or resolve_school_mentions(text)
    history = tuple(recent_questions)
    fallback = find_resources(text, school, mentions=mentions, recent_questions=history, language=language)
    from .rag.competitions import PREFIX
    if fallback and fallback[0].title.startswith(PREFIX):
        return fallback
    if mentions.ambiguous or mentions.unlisted or len(mentions.named) > 1:
        return fallback
    selected = mentions.named[0].id if mentions.named else school
    if selected not in RAG_SCHOOLS or selected not in SCHOOLS:
        return fallback

    from .rag.handbook import INTENT, evidence
    if selected == "gdut" and INTENT.search(text):
        if source := evidence(text, selected, pdf_retriever):
            return (source,)

    from .rag.retrieve import ranked_topics

    entry = SCHOOLS[selected]
    urls = {r.url for r in fallback}
    preferred = {key for key, r in entry.resources.items() if r.url in urls}
    query = _normalize(text)
    if _school_follow_up(query) and preferred == {"homepage"}:
        return fallback  # A bare school switch supplies no independent topic.
    if history and (_hours_follow_up(query) or _school_follow_up(query)):
        query = history[0] + "\n" + query
    if preferred == {"homepage"} and not _TOPICS["homepage"].search(query):
        preferred.clear()  # A default homepage is not an explicit keyword match.
    ranked = (ranker or ranked_topics)(query, preferred, selected)
    if not ranked:
        return fallback
    # Preserve requested links missed by the five chunks, including multi-topic turns.
    if preferred:
        order = [key for key, _ in ranked if key in preferred]
        order.extend(key for key in entry.resources if key in preferred and key not in order)
        return tuple(localize_resource(entry, key, entry.resources[key], language) for key in order)
    key, score = ranked[0]
    if score < 0.60 or key not in entry.resources:
        return fallback
    return (localize_resource(entry, key, entry.resources[key], language),)
