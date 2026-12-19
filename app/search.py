"""Live web-search layer for campus-agent.

Design: ~/workspace/goals/ai-6/files/campus-agent-rag-design.md

Rules for this module:
- Keys are read only from environment variables (``TAVILY_API_KEY`` /
  ``EXA_API_KEY``). No key is ever hard-coded, logged, or included in an
  error message or API response.
- Callers only depend on ``SearchService`` / ``SearchResult``. Providers
  are interchangeable: adding Firecrawl / Serper means adding one
  provider class and one line in ``build_search_service()``.
- No provider configured, or every provider failing, is *not* an error
  for the caller: ``SearchService.search()`` returns an empty result
  with a ``degraded`` reason, and the caller falls back to the local
  directory (``campus_lookup``) exactly as v4 did.
"""
from __future__ import annotations

import asyncio
import ipaddress
import logging
import os
import re
import socket
import time
import unicodedata
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta, timezone
from html.parser import HTMLParser
from typing import Protocol
from urllib.parse import parse_qsl, urljoin, urlsplit, urlunsplit

import httpx

logger = logging.getLogger(__name__)

__all__ = [
    "SearchError",
    "SearchOutcome",
    "SearchProvider",
    "SearchResult",
    "SearchService",
    "InMemorySearchCache",
    "TavilySearchProvider",
    "ExaSearchProvider",
    "build_search_service",
    "ArticleLink",
    "ExtractedPage",
    "extract_article_links",
    "clean_page_url",
    "html_to_markdown",
    "dedupe_results",
    "normalize_query",
    "normalize_url",
]

_MAX_QUERY_CHARS = 400  # Tavily's documented query limit; Exa accepts longer.
_DEFAULT_MAX_RESULTS = 5
_DEFAULT_TIMEOUT_SECONDS = 10.0
_EXTRACT_TIMEOUT_SECONDS = 6.0  # one extract call per question; shorter than search so latency stays bounded
_EXTRACT_MAX_ATTEMPTS = 3  # top results tried per question; each attempt has its own short timeout
_EXTRACT_MAX_CHARS = 3000  # excerpt cap, applied before caching and before reaching the model
_EXTRACT_PARSE_CHARS = 200_000  # markdown scanned for links; the model only ever sees the bounded excerpt
_MAX_ARTICLE_LINKS = 25  # cover a full 17–20 row news page while bounding prompt size
_PAGE_FETCH_TIMEOUT_SECONDS = 6.0
_PAGE_FETCH_MAX_BYTES = 1_000_000
_PAGE_FETCH_MAX_REDIRECTS = 3
_PAGE_FETCH_MIN_LINKS = 3  # fewer links than this is an article, not a list worth a second fetch
_CACHE_TTL_SECONDS = 3600
_CACHE_MAX_ENTRIES = 200
_TRACKING_PARAMS = {"utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "fbclid", "gclid"}


class SearchError(Exception):
    """A search provider failed. Never carries a key or a raw response body."""


@dataclass(frozen=True)
class SearchResult:
    title: str
    url: str
    snippet: str
    score: float = 0.0
    provider: str = ""
    published_date: str | None = None


@dataclass(frozen=True)
class ArticleLink:
    title: str
    url: str
    date: str  # ISO YYYY-MM-DD, taken from the same page as the link


@dataclass(frozen=True)
class ExtractedPage:
    text: str
    articles: tuple[ArticleLink, ...] = ()


_MD_IMAGE = re.compile(r"!\[[^\]]*\]\([^)]*\)")
_MD_LINK = re.compile(r"\[([^\]\n]{1,200})\]\(\s*<?([^)\s>]+)>?(?:\s+\"[^\"]*\")?\s*\)")
# Full dates (2026-12-01, 2026.12.01, 2026年12月1日) and year-less ones (12-01, 12/01, 12.01, 12月1日), which
# is how many Chinese university news lists print them. The guards keep versions, times and ranges out.
_DATE = re.compile(
    r"(?<![\d\-/.:])(?:(20\d{2})\s*[-./年]\s*)?(\d{1,2})\s*[-./月]\s*(\d{1,2})\s*日?(?![\d:]|[-/.]\d)")
_SECOND_LEVELS = {"edu", "com", "gov", "org", "net", "ac"}


def _flatten_markdown(content: str) -> str:
    """Markdown to plain text: images dropped, links reduced to their label."""
    return _MD_LINK.sub(r"\1", _MD_IMAGE.sub("", content))


def _base_domain(host: str) -> str:
    labels = host.lower().split(".")
    keep = 3 if len(labels) >= 3 and len(labels[-1]) == 2 and labels[-2] in _SECOND_LEVELS else 2
    return ".".join(labels[-keep:])


def _today_cst() -> date:
    return datetime.now(timezone(timedelta(hours=8))).date()


def _iso_date(match: re.Match[str], today: date | None = None) -> str | None:
    """ISO date from a match. A missing year is the current year, or the previous one when that
    would put the date more than a day in the future (a December list read in January)."""
    today = today or _today_cst()
    try:
        if match[1]:
            return date(int(match[1]), int(match[2]), int(match[3])).isoformat()
        found = date(today.year, int(match[2]), int(match[3]))
        if found > today + timedelta(days=1):
            found = date(today.year - 1, int(match[2]), int(match[3]))
        return found.isoformat()
    except ValueError:
        return None


def _article_url(href: str, page_url: str) -> str | None:
    """Resolve href against the page; accept only a clean https URL on the page's own site."""
    try:
        absolute = urljoin(page_url, href.strip())
        parts = urlsplit(absolute)
        page = urlsplit(page_url)
    except ValueError:
        return None
    # Cited, never fetched, so plain http is fine for a same-site link (some university news hosts are http-only).
    if (not absolute.isascii() or any(c.isspace() for c in absolute) or parts.scheme not in ("http", "https")
            or not parts.hostname or parts.username is not None):
        return None
    if _base_domain(parts.hostname or "") != _base_domain(page.hostname or ""):
        return None
    if parts.path in ("", "/") and not parts.query:  # a homepage is never an article
        return None
    if normalize_url(absolute) == normalize_url(page_url):
        return None
    return absolute


_MD_LINK_ANY = re.compile(r"\[((?:[^\]\[]|\n){1,400}?)\]\(\s*(<?[^)\s>]+>?(?:\s+\"[^\"]*\")?)\s*\)")


def _join_link_labels(markdown: str) -> str:
    """Put a link label that spans several lines ("[title\\n\\n2026-12-01](url)") on one line, so the
    title and the date inside the same link stay together."""
    def join(match: re.Match[str]) -> str:
        label = " ".join(match[1].split())
        return f"[{label}]({match[2]})" if label else match[0]
    return _MD_LINK_ANY.sub(join, markdown)


def _split_label_date(label: str, today: date | None) -> tuple[str, str | None]:
    """A date at the very start or end of a link label ("title 2026-12-01") is the item's date.
    A trailing date is also cut from the title. A year-less date must be set apart by a space, so
    "1.2版本" is never read as January 2nd. Dates inside a title stay part of it."""
    stripped = label.strip()
    for match in _DATE.finditer(stripped):
        at_end = match.end() == len(stripped)
        at_start = match.start() == 0
        if not (at_end or at_start):
            continue
        if not match[1]:
            spaced = (at_end and stripped[match.start() - 1:match.start()].isspace()) or (
                at_start and stripped[match.end():match.end() + 1].isspace())
            if not spaced:
                continue
        iso = _iso_date(match, today)
        if iso:
            if at_end and not at_start:
                return stripped[:match.start()].rstrip(" \t|-:：·"), iso
            return stripped, iso
    return label, None


def extract_article_links(
    markdown: str, page_url: str, *, limit: int = _MAX_ARTICLE_LINKS, today: date | None = None,
) -> tuple[ArticleLink, ...]:
    """Pair markdown links with the date printed beside them on a news-list page.

    A date is accepted inside the link label (at its start or end), on the same line (nearest wins),
    or alone on the line above or below a link that sits alone on its line. When a page repeats the
    "date above" or "date below" arrangement, that arrangement decides. Nothing is guessed: undated
    links are dropped.
    """
    page_url = clean_page_url(page_url)
    lines = _join_link_labels(_MD_IMAGE.sub("", markdown)).splitlines()
    date_only = [bool(_DATE.fullmatch(ln.strip(" \t*_#>|-[]()"))) for ln in lines]
    found: dict[str, ArticleLink] = {}

    def adjacent(index: int, step: int) -> int | None:
        j = index + step
        while 0 <= j < len(lines) and not lines[j].strip():
            j += step
        return j if 0 <= j < len(lines) and date_only[j] else None

    lone = [i for i, ln in enumerate(lines)
            if len(_MD_LINK.findall(ln)) == 1 and not date_only[i]]
    above_votes = sum(adjacent(i, -1) is not None for i in lone)
    below_votes = sum(adjacent(i, 1) is not None for i in lone)
    layout = "above" if above_votes > below_votes else "below" if below_votes > above_votes else None

    def neighbour(index: int) -> str | None:
        above, below = adjacent(index, -1), adjacent(index, 1)
        if layout == "above":
            below = None
        elif layout == "below":
            above = None
        elif below is not None and above is None:  # unclear layout: a date below that leads the next link is not ours
            k = below + 1
            while k < len(lines) and not lines[k].strip():
                k += 1
            if k < len(lines) and _MD_LINK.search(lines[k]):
                below = None
        chosen = above if above is not None else below
        return _iso_date(_DATE.search(lines[chosen]), today) if chosen is not None else None

    for i, line in enumerate(lines):
        links = list(_MD_LINK.finditer(line))
        if not links:
            continue
        spans = [(m.start(), m.end()) for m in links]
        # A year-less date inside a link's own label or target ("1.2版本") is not a publication date.
        dates = [(m.start(), _iso_date(m, today)) for m in _DATE.finditer(line)
                 if m[1] or not any(a <= m.start() < b for a, b in spans)]
        dates = [(pos, d) for pos, d in dates if d]
        for link in links:
            title, href = " ".join(link[1].split()), link[2]
            title, iso = _split_label_date(title, today)
            if len(title) < 4 or _DATE.fullmatch(title):
                continue
            if iso is None and dates:
                iso = min(dates, key=lambda d: abs(d[0] - link.start()))[1]
            elif iso is None and len(links) == 1:
                iso = neighbour(i)
            url = _article_url(href, page_url) if iso else None
            if url and url not in found:
                found[url] = ArticleLink(title[:120], url, iso)
            if len(found) >= limit:
                return tuple(found.values())
    return tuple(found.values())


_PAGINATED = re.compile(r"^(?P<parent>/.+?)/\d+(?P<ext>\.html?)$", re.I)
_STALE_DAYS = 45  # a news list whose newest item is older than this is an archive page, not the current one


def current_list_url(url: str) -> str | None:
    """The first page of a paginated news list. Many CMS templates keep the live list at "/news.htm" and
    the archive pages at "/news/23.htm"; a search engine often returns the archive page. None when the
    path is not of that shape. The result is only ever fetched, and trusted only if it yields newer links."""
    try:
        parts = urlsplit(clean_page_url(url))
    except ValueError:
        return None
    found = _PAGINATED.match(parts.path)
    if not found:
        return None
    return urlunsplit((parts.scheme, parts.netloc, found["parent"] + found["ext"], "", ""))


def is_stale(articles: Sequence[ArticleLink], today: date | None = None) -> bool:
    today = today or _today_cst()
    return bool(articles) and max(a.date for a in articles) < (today - timedelta(days=_STALE_DAYS)).isoformat()


def _title_key(text: str) -> str:
    return re.sub(r"[\W_]+", "", text).lower()


def match_articles(text: str, articles: Sequence[ArticleLink]) -> tuple[ArticleLink, ...]:
    """The articles whose title appears in text (search snippets often cut a title short, so its first
    12 characters are enough). Matching is by title only; a URL is never made up."""
    haystack = _title_key(text)
    if not haystack:
        return ()
    matched = []
    for article in articles:
        key = _title_key(article.title)
        if len(key) >= 6 and (key in haystack or (len(key) > 12 and key[:12] in haystack)):
            matched.append(article)
    return tuple(matched)


class _HtmlToMarkdown(HTMLParser):
    """Just enough HTML to read a news list: links become markdown links (all text inside an
    anchor, including a date in <i>/<span>, becomes the label), block ends become line breaks."""

    _BLOCK = {"p", "div", "li", "ul", "ol", "tr", "br", "table", "h1", "h2", "h3", "h4", "h5", "h6",
              "dt", "dd", "section", "article"}
    _SKIP = {"script", "style", "noscript", "template"}

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.parts: list[str] = []
        self._skip = 0
        self._href: str | None = None
        self._label: list[str] = []

    def handle_starttag(self, tag: str, attrs: list) -> None:
        if tag in self._SKIP:
            self._skip += 1
        elif tag == "a" and self._href is None:
            href = dict(attrs).get("href") or ""
            self._href = href.strip()
            self._label = []
        elif tag in self._BLOCK:
            (self._label if self._href is not None else self.parts).append(" " if self._href is not None else "\n")
        elif tag in ("td", "th") and self._href is None:
            self.parts.append(" | ")

    def handle_endtag(self, tag: str) -> None:
        if tag in self._SKIP and self._skip:
            self._skip -= 1
        elif tag == "a" and self._href is not None:
            label = " ".join("".join(self._label).split()).replace("[", "(").replace("]", ")")
            href, self._href = self._href, None
            if label and href and not re.search(r"[\s()<>]", href) and not href.lower().startswith(("javascript:", "#")):
                self.parts.append(f"[{label}]({href})")
            elif label:
                self.parts.append(label)
        elif tag in self._BLOCK:
            (self._label if self._href is not None else self.parts).append(" " if self._href is not None else "\n")

    def handle_data(self, data: str) -> None:
        if self._skip:
            return
        (self._label if self._href is not None else self.parts).append(data)


def html_to_markdown(html: str) -> str:
    parser = _HtmlToMarkdown()
    try:
        parser.feed(html.lstrip("\ufeff"))
        parser.close()
    except Exception:  # malformed markup must never break a chat answer
        return ""
    lines = (" ".join(line.split()) for line in "".join(parser.parts).splitlines())
    return "\n".join(line for line in lines if line)


def clean_page_url(url: str) -> str:
    """Collapse repeated slashes in the path (".../ggxw//23.htm"); relative links resolve against it."""
    try:
        parts = urlsplit(url)
    except ValueError:
        return url
    if "//" not in parts.path:
        return url
    return urlunsplit((parts.scheme, parts.netloc, re.sub(r"/{2,}", "/", parts.path), parts.query, parts.fragment))


async def _host_is_public(host: str) -> bool:
    """True only when every address the host resolves to is a public one (no SSRF into the server's network)."""
    try:
        infos = await asyncio.get_running_loop().getaddrinfo(host, 443, type=socket.SOCK_STREAM)
    except (OSError, UnicodeError):
        return False
    try:
        return bool(infos) and all(ipaddress.ip_address(info[4][0]).is_global for info in infos)
    except ValueError:
        return False


async def _fetch_html(url: str, client: httpx.AsyncClient | None) -> str:
    """GET a public https HTML page (no cookies, no key). Each redirect hop must stay on https and a public
    host; the body is capped. Returns "" when the page is not eligible or not HTML."""
    async def get(c: httpx.AsyncClient) -> str:
        current = url
        for _ in range(_PAGE_FETCH_MAX_REDIRECTS + 1):
            host = urlsplit(current).hostname or ""
            if not _is_safe_url(current) or not await _host_is_public(host):
                return ""
            async with c.stream("GET", current, headers={"Accept": "text/html", "User-Agent": "campus-agent/1"},
                                timeout=_PAGE_FETCH_TIMEOUT_SECONDS) as response:
                if response.is_redirect and response.headers.get("location"):
                    current = clean_page_url(urljoin(current, response.headers["location"]))
                    continue
                if response.status_code >= 400 or "html" not in response.headers.get("content-type", "").lower():
                    return ""
                body = bytearray()
                async for chunk in response.aiter_bytes():
                    body.extend(chunk)
                    if len(body) >= _PAGE_FETCH_MAX_BYTES:
                        break
                charset = response.charset_encoding or "utf-8"
                try:
                    return bytes(body).decode(charset, errors="replace")
                except LookupError:
                    return bytes(body).decode("utf-8", errors="replace")
        return ""

    if client is not None:
        return await get(client)
    async with httpx.AsyncClient(trust_env=False, follow_redirects=False) as own:
        return await get(own)


def _log_articles(url: str, markdown: str, articles: Sequence[ArticleLink]) -> None:
    """One line per parsed page so an empty "articles" list can be explained from the logs."""
    page = urlsplit(url)
    where = f"{page.hostname}{page.path}"
    if articles:
        logger.info("articles parsed: page=%s count=%d newest=%s",
                    where, len(articles), max(a.date for a in articles))
        return
    links = len(_MD_LINK.findall(_MD_IMAGE.sub("", markdown)))
    dates = len(_DATE.findall(markdown))
    if not links:
        reason = "no markdown links in the page"
    elif not dates:
        reason = "links found but no dates beside them"
    else:
        reason = "links and dates found but none paired, or links were off-site/homepage/non-ascii"
    logger.info("articles parsed: page=%s count=0 reason=%s (links=%d dates=%d chars=%d)",
                where, reason, links, dates, len(markdown))


@dataclass(frozen=True)
class SearchOutcome:
    results: tuple[SearchResult, ...] = ()
    provider: str = ""
    degraded: str | None = None

    @property
    def ok(self) -> bool:
        return bool(self.results) and self.degraded is None


def normalize_query(query: str) -> str:
    return " ".join(unicodedata.normalize("NFKC", query).casefold().split())


def normalize_url(url: str) -> str:
    """Canonical form for dedup: lower host, no fragment, no trackers, no trailing slash."""
    try:
        parts = urlsplit(url.strip())
    except ValueError:
        return url.strip().lower()
    if not parts.scheme or not parts.hostname:
        return url.strip().lower()
    query = [(k, v) for k, v in parse_qsl(parts.query, keep_blank_values=True) if k.lower() not in _TRACKING_PARAMS]
    path = parts.path.rstrip("/") or "/"
    return urlunsplit((parts.scheme.lower(), parts.hostname.lower(), path, "&".join(f"{k}={v}" for k, v in query), ""))


def _is_safe_url(url: str) -> bool:
    try:
        parts = urlsplit(url)
    except ValueError:
        return False
    return parts.scheme == "https" and bool(parts.hostname) and parts.username is None


def _clean_text(value: object, *, limit: int = 800) -> str:
    if not isinstance(value, str):
        return ""
    return " ".join(value.split())[:limit]


def dedupe_results(results: Sequence[SearchResult]) -> list[SearchResult]:
    """Keep the highest-scoring result per normalized URL, in score order."""
    best: dict[str, SearchResult] = {}
    for result in results:
        if not _is_safe_url(result.url):
            continue
        key = normalize_url(result.url)
        current = best.get(key)
        if current is None or result.score > current.score:
            best[key] = result
    return sorted(best.values(), key=lambda item: item.score, reverse=True)


class SearchProvider(Protocol):
    name: str

    async def search(
        self, query: str, *, max_results: int = _DEFAULT_MAX_RESULTS,
        include_domains: Sequence[str] | None = None,
    ) -> list[SearchResult]:
        ...


def _validate_query(query: str) -> str:
    cleaned = query.strip()
    if not cleaned:
        raise ValueError("search query must not be blank")
    return cleaned[:_MAX_QUERY_CHARS]


def _parse_results(payload: object, *, provider: str) -> list[SearchResult]:
    if not isinstance(payload, dict):
        raise SearchError(f"{provider} returned an unexpected response")
    raw = payload.get("results")
    if not isinstance(raw, list):
        raise SearchError(f"{provider} returned an unexpected response")
    return raw


class TavilySearchProvider:
    """Tavily: POST https://api.tavily.com/search, Bearer auth, basic depth = 1 credit."""

    name = "tavily"
    base_url = "https://api.tavily.com"

    def __init__(self, api_key: str, client: httpx.AsyncClient | None = None):
        if not api_key:
            raise ValueError("Tavily API key is required")
        self._api_key = api_key
        self._client = client

    async def search(
        self, query: str, *, max_results: int = _DEFAULT_MAX_RESULTS,
        include_domains: Sequence[str] | None = None,
    ) -> list[SearchResult]:
        cleaned = _validate_query(query)
        body: dict = {
            "query": cleaned,
            "search_depth": "basic",
            "max_results": max(1, min(max_results, 20)),
            "include_answer": False,
            "include_raw_content": False,
        }
        if include_domains:
            body["include_domains"] = list(include_domains)
        try:
            if self._client is not None:
                response = await self._client.post(
                    f"{self.base_url}/search",
                    headers={"Authorization": f"Bearer {self._api_key}"},
                    json=body, timeout=_DEFAULT_TIMEOUT_SECONDS,
                )
            else:
                async with httpx.AsyncClient(trust_env=False, timeout=_DEFAULT_TIMEOUT_SECONDS) as client:
                    response = await client.post(
                        f"{self.base_url}/search",
                        headers={"Authorization": f"Bearer {self._api_key}"},
                        json=body,
                    )
        except httpx.HTTPError as exc:
            raise SearchError(f"tavily request failed: {type(exc).__name__}") from exc
        if response.status_code == 401:
            raise SearchError("tavily authentication failed (401)")
        if response.status_code == 429:
            raise SearchError("tavily rate limited (429)")
        if response.status_code >= 400:
            raise SearchError(f"tavily request failed ({response.status_code})")
        try:
            payload = response.json()
        except ValueError as exc:
            raise SearchError("tavily returned invalid JSON") from exc
        results = []
        for item in _parse_results(payload, provider="tavily"):
            if not isinstance(item, dict):
                continue
            url = item.get("url", "")
            if not isinstance(url, str) or not _is_safe_url(url):
                continue
            url = clean_page_url(url)
            try:
                score = float(item.get("score", 0.0) or 0.0)
            except (TypeError, ValueError):
                score = 0.0
            results.append(SearchResult(
                title=_clean_text(item.get("title"), limit=200) or url,
                url=url,
                snippet=_clean_text(item.get("content")),
                score=score,
                provider=self.name,
            ))
        return dedupe_results(results)


    async def extract(self, url: str, *, max_chars: int = _EXTRACT_MAX_CHARS) -> str:
        """POST /extract for one URL; returns a bounded plain-text excerpt or raises SearchError."""
        return (await self.extract_page(url, max_chars=max_chars)).text

    async def extract_page(self, url: str, *, max_chars: int = _EXTRACT_MAX_CHARS) -> ExtractedPage:
        """Like extract, but also returns dated article links parsed from the markdown content.

        "text" format drops link targets, so the request asks for "markdown"; the links are parsed
        once from the full content, then the markdown is flattened to the same bounded plain text.
        """
        if not _is_safe_url(url):
            raise SearchError("tavily extract refused a non-https url")
        url = clean_page_url(url)
        body = {"urls": [url], "extract_depth": "basic", "format": "markdown"}
        headers = {"Authorization": f"Bearer {self._api_key}"}
        try:
            if self._client is not None:
                response = await self._client.post(
                    f"{self.base_url}/extract", headers=headers, json=body,
                    timeout=_EXTRACT_TIMEOUT_SECONDS,
                )
            else:
                async with httpx.AsyncClient(trust_env=False, timeout=_EXTRACT_TIMEOUT_SECONDS) as client:
                    response = await client.post(f"{self.base_url}/extract", headers=headers, json=body)
        except httpx.HTTPError as exc:
            raise SearchError(f"tavily extract failed: {type(exc).__name__}") from exc
        if response.status_code >= 400:
            raise SearchError(f"tavily extract failed ({response.status_code})")
        try:
            payload = response.json()
        except ValueError as exc:
            raise SearchError("tavily extract returned invalid JSON") from exc
        raw = payload.get("results") if isinstance(payload, dict) else None
        if not isinstance(raw, list):
            raise SearchError("tavily extract returned an unexpected response")
        for item in raw:
            if isinstance(item, dict) and isinstance(item.get("raw_content"), str):
                content = item["raw_content"][:_EXTRACT_PARSE_CHARS]
                text = _clean_text(_flatten_markdown(content), limit=max_chars)
                if text:
                    articles = extract_article_links(content, url)
                    _log_articles(url, content, articles)
                    if not articles and len(_MD_LINK.findall(content)) >= _PAGE_FETCH_MIN_LINKS:
                        articles = await self._articles_from_html(url)
                    return ExtractedPage(text, articles)
        return ExtractedPage("", ())


    async def _articles_from_html(self, url: str) -> tuple[ArticleLink, ...]:
        """The markdown extract of a list page can lose its dates (many CMS templates put them in <i> or
        <span> tags). Read the page's own HTML once and pair the links with their dates there. Never raises."""
        return (await self.page_from_html(url)).articles

    async def page_from_html(self, url: str, *, max_chars: int = _EXTRACT_MAX_CHARS) -> ExtractedPage:
        """Fetch a public https page directly (no Tavily call) and return its text plus dated article
        links. An ineligible, unreachable or non-HTML page gives an empty page. Never raises."""
        url = clean_page_url(url)
        page = urlsplit(url)
        where = f"{page.hostname}{page.path}"
        try:
            html = await _fetch_html(url, self._client)
        except (httpx.HTTPError, ValueError, OSError) as exc:
            logger.info("articles html fallback: page=%s failed=%s", where, type(exc).__name__)
            return ExtractedPage("", ())
        if not html:
            logger.info("articles html fallback: page=%s skipped (not a public https html page)", where)
            return ExtractedPage("", ())
        markdown = html_to_markdown(html)
        articles = extract_article_links(markdown, url)
        logger.info("articles html fallback: page=%s count=%d html_chars=%d", where, len(articles), len(html))
        return ExtractedPage(_clean_text(_flatten_markdown(markdown[:_EXTRACT_PARSE_CHARS]), limit=max_chars), articles)


class ExaSearchProvider:
    """Exa: POST https://api.exa.ai/search, x-api-key auth, type=fast (cheapest)."""

    name = "exa"
    base_url = "https://api.exa.ai"

    def __init__(self, api_key: str, client: httpx.AsyncClient | None = None):
        if not api_key:
            raise ValueError("Exa API key is required")
        self._api_key = api_key
        self._client = client

    async def search(
        self, query: str, *, max_results: int = _DEFAULT_MAX_RESULTS,
        include_domains: Sequence[str] | None = None,
    ) -> list[SearchResult]:
        cleaned = _validate_query(query)
        body: dict = {
            "query": cleaned,
            "type": "fast",
            "numResults": max(1, min(max_results, 100)),
            "contents": {"highlights": True},
        }
        if include_domains:
            body["includeDomains"] = list(include_domains)
        try:
            if self._client is not None:
                response = await self._client.post(
                    f"{self.base_url}/search",
                    headers={"x-api-key": self._api_key},
                    json=body, timeout=_DEFAULT_TIMEOUT_SECONDS,
                )
            else:
                async with httpx.AsyncClient(trust_env=False, timeout=_DEFAULT_TIMEOUT_SECONDS) as client:
                    response = await client.post(
                        f"{self.base_url}/search",
                        headers={"x-api-key": self._api_key},
                        json=body,
                    )
        except httpx.HTTPError as exc:
            raise SearchError(f"exa request failed: {type(exc).__name__}") from exc
        if response.status_code == 401:
            raise SearchError("exa authentication failed (401)")
        if response.status_code == 429:
            raise SearchError("exa rate limited (429)")
        if response.status_code >= 400:
            raise SearchError(f"exa request failed ({response.status_code})")
        try:
            payload = response.json()
        except ValueError as exc:
            raise SearchError("exa returned invalid JSON") from exc
        results = []
        for item in _parse_results(payload, provider="exa"):
            if not isinstance(item, dict):
                continue
            url = item.get("url", "")
            if not isinstance(url, str) or not _is_safe_url(url):
                continue
            url = clean_page_url(url)
            highlights = item.get("highlights")
            snippet = ""
            if isinstance(highlights, list):
                snippet = " ".join(part for part in highlights if isinstance(part, str))
            if not snippet:
                snippet = _clean_text(item.get("text"))
            try:
                score = float(item.get("score", 0.0) or 0.0)
            except (TypeError, ValueError):
                score = 0.0
            published = item.get("publishedDate")
            results.append(SearchResult(
                title=_clean_text(item.get("title"), limit=200) or url,
                url=url,
                snippet=_clean_text(snippet),
                score=score,
                provider=self.name,
                published_date=published if isinstance(published, str) else None,
            ))
        return dedupe_results(results)


@dataclass
class _CacheEntry:
    expires_at: float
    results: tuple[SearchResult, ...]
    provider: str


class InMemorySearchCache:
    """TTL cache for successful searches only; failures and empty results are not cached."""

    def __init__(self, *, ttl_seconds: float = _CACHE_TTL_SECONDS, max_entries: int = _CACHE_MAX_ENTRIES):
        self._ttl = ttl_seconds
        self._max_entries = max_entries
        self._entries: dict[tuple, _CacheEntry] = {}

    @staticmethod
    def key(query: str, max_results: int, include_domains: Sequence[str] | None, provider_names: Sequence[str]) -> tuple:
        return (
            tuple(provider_names),
            normalize_query(query),
            max_results,
            tuple(sorted(include_domains)) if include_domains else (),
        )

    def get(self, key: tuple) -> tuple[SearchResult, ...] | None:
        entry = self._entries.get(key)
        if entry is None:
            return None
        if time.monotonic() >= entry.expires_at:
            del self._entries[key]
            return None
        return entry.results

    def put(self, key: tuple, results: Sequence[SearchResult], provider: str) -> None:
        if not results:
            return
        while len(self._entries) >= self._max_entries:
            oldest = next(iter(self._entries))
            del self._entries[oldest]
        self._entries[key] = _CacheEntry(time.monotonic() + self._ttl, tuple(results), provider)

    def provider_for(self, key: tuple) -> str:
        entry = self._entries.get(key)
        return entry.provider if entry else ""


class SearchService:
    """Try providers in order; the first success wins, all failures degrade to empty."""

    def __init__(self, providers: Sequence[SearchProvider], *, cache: InMemorySearchCache | None = None):
        self.providers = list(providers)
        self.cache = cache if cache is not None else InMemorySearchCache()
        # Same TTL and size cap as search results; only non-empty extractions are stored.
        self._extract_cache = InMemorySearchCache()

    async def extract(self, url: str) -> str:
        """Best-effort full-text excerpt for one URL. Any failure returns "" (callers keep snippets)."""
        return (await self.extract_page(url)).text

    async def extract_page(self, url: str) -> ExtractedPage:
        """Best-effort excerpt plus dated article links. Any failure returns an empty page."""
        provider = next((p for p in self.providers if hasattr(p, "extract_page")), None)
        if provider is None or not _is_safe_url(url):
            return ExtractedPage("", ())
        key = (normalize_url(url),)
        cached = self._extract_cache.get(key)
        if cached:  # first entry is the excerpt; the rest are (title, url, date) article links
            return ExtractedPage(cached[0].snippet, tuple(
                ArticleLink(r.title, r.url, r.snippet) for r in cached[1:]))
        try:
            page = await provider.extract_page(url)
        except SearchError as exc:
            logger.info("extract degraded: provider=%s error=%s", provider.name, exc)
            return ExtractedPage("", ())
        if not page.text:
            logger.info("extract degraded: provider=%s empty", provider.name)
            return ExtractedPage("", ())
        self._extract_cache.put(key, [
            SearchResult("", url, page.text),
            *(SearchResult(a.title, a.url, a.date) for a in page.articles),
        ], provider.name)
        return page

    async def _html_list(self, provider, url: str) -> ExtractedPage:
        key = (normalize_url(url), "list")
        cached = self._extract_cache.get(key)
        if cached:
            page = ExtractedPage(cached[0].snippet, tuple(ArticleLink(r.title, r.url, r.snippet) for r in cached[1:]))
        else:
            page = await provider.page_from_html(url)
            if page.text and page.articles:
                self._extract_cache.put(key, [
                    SearchResult("", url, page.text),
                    *(SearchResult(a.title, a.url, a.date) for a in page.articles),
                ], provider.name)
        return page

    async def snippet_articles(
        self, source: str, url: str, excerpt: str,
    ) -> tuple[ArticleLink, ...]:
        """Look up dated snippets on their own campus page, without another search or extract."""
        if not _DATE.search(excerpt) or not _is_safe_url(url):
            return ()
        if _base_domain(urlsplit(source).hostname or "") != _base_domain(urlsplit(url).hostname or ""):
            return ()
        provider = next((p for p in self.providers if hasattr(p, "page_from_html")), None)
        if provider is None:
            return ()
        try:
            page = await asyncio.wait_for(self._html_list(provider, url), timeout=3)
        except TimeoutError:
            return ()
        return match_articles(excerpt, page.articles)

    async def newer_list_page(
        self, url: str, articles: Sequence[ArticleLink],
    ) -> tuple[str, ExtractedPage] | None:
        """When `articles` came from an archive page (its newest item is old), read the live first page of the
        same list straight from the site. Returns (page_url, page) only if that page really holds newer
        dated links; otherwise None and the caller keeps what it has."""
        provider = next((p for p in self.providers if hasattr(p, "page_from_html")), None)
        candidate = current_list_url(url)
        if provider is None or candidate is None or not is_stale(articles):
            return None
        page = await self._html_list(provider, candidate)
        newest = max((a.date for a in page.articles), default="")
        if len(page.articles) < _PAGE_FETCH_MIN_LINKS or newest <= max(a.date for a in articles):
            logger.info("current list page: %s not newer than archive page (articles=%d)", candidate, len(page.articles))
            return None
        logger.info("current list page: using %s (articles=%d newest=%s) instead of archive page", candidate,
                    len(page.articles), newest)
        return candidate, page

    async def search(
        self, query: str, *, max_results: int = _DEFAULT_MAX_RESULTS,
        include_domains: Sequence[str] | None = None,
    ) -> SearchOutcome:
        if not query.strip():
            logger.info("search degraded: empty_query")
            return SearchOutcome(degraded="empty_query")
        if not self.providers:
            logger.info("search degraded: no_search_provider_configured")
            return SearchOutcome(degraded="no_search_provider_configured")
        names = [provider.name for provider in self.providers]
        key = self.cache.key(query, max_results, include_domains, names)
        cached = self.cache.get(key)
        if cached is not None:
            return SearchOutcome(results=cached, provider=self.cache.provider_for(key))
        last_error: str | None = None
        for provider in self.providers:
            try:
                results = await provider.search(query, max_results=max_results, include_domains=include_domains)
            except SearchError as exc:
                # 401 means the key itself is wrong; trying the next provider
                # with a different key is still useful, but do not retry the
                # same provider and do not leak the response.
                last_error = str(exc)
                logger.info("search degraded: provider=%s error=%s", provider.name, last_error)
                continue
            except ValueError as exc:
                logger.info("search degraded: provider=%s invalid_query", provider.name)
                return SearchOutcome(degraded=f"invalid_query: {exc}")
            if not results:
                last_error = f"{provider.name} returned no results"
                logger.info("search degraded: %s", last_error)
                continue
            deduped = dedupe_results(results)
            self.cache.put(key, deduped, provider.name)
            return SearchOutcome(results=tuple(deduped), provider=provider.name)
        degraded = last_error or "all_search_providers_failed"
        logger.info("search degraded: all providers failed, last=%s", degraded)
        return SearchOutcome(degraded=degraded)


def build_search_service(
    env: Mapping[str, str] | None = None,
    client: httpx.AsyncClient | None = None,
) -> SearchService:
    """Build the service from environment only. Missing keys mean no provider, not an error.

    Order is Tavily first, Exa second (see design doc §3.2). ``client`` is
    for tests; production callers pass nothing and each provider opens
    its own short-lived client.
    """
    env = os.environ if env is None else env
    providers: list[SearchProvider] = []
    if env.get("TAVILY_API_KEY"):
        providers.append(TavilySearchProvider(env["TAVILY_API_KEY"], client))
    if env.get("EXA_API_KEY"):
        providers.append(ExaSearchProvider(env["EXA_API_KEY"], client))
    return SearchService(providers)
