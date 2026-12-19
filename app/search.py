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

import logging
import os
import re
import time
import unicodedata
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta, timezone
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
_MAX_ARTICLE_LINKS = 15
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
    if not absolute.isascii() or not _is_safe_url(absolute) or any(c.isspace() for c in absolute):
        return None
    if _base_domain(parts.hostname or "") != _base_domain(page.hostname or ""):
        return None
    if parts.path in ("", "/") and not parts.query:  # a homepage is never an article
        return None
    if normalize_url(absolute) == normalize_url(page_url):
        return None
    return absolute


def extract_article_links(
    markdown: str, page_url: str, *, limit: int = _MAX_ARTICLE_LINKS, today: date | None = None,
) -> tuple[ArticleLink, ...]:
    """Pair markdown links with the date printed beside them on a news-list page.

    A link is kept only when a date (with or without a year) appears on its own line (nearest date wins), or when it is
    alone on a line next to a date-only line. Nothing is guessed: undated links are dropped.
    """
    lines = markdown.splitlines()
    date_only = [bool(_DATE.fullmatch(ln.strip(" \t*_#>|-[]()"))) for ln in lines]
    found: dict[str, ArticleLink] = {}

    def neighbour(index: int, step: int) -> str | None:
        j = index + step
        while 0 <= j < len(lines) and not lines[j].strip():
            j += step
        if not (0 <= j < len(lines) and date_only[j]):
            return None
        if step > 0:  # a date below belongs to the link below it, if there is one
            k = j + 1
            while k < len(lines) and not lines[k].strip():
                k += 1
            if k < len(lines) and _MD_LINK.search(lines[k]):
                return None
        return _iso_date(_DATE.search(lines[j]), today)

    for i, line in enumerate(lines):
        links = [m for m in _MD_LINK.finditer(_MD_IMAGE.sub("", line))]
        if not links:
            continue
        flat = _MD_IMAGE.sub("", line)
        spans = [(m.start(), m.end()) for m in links]
        # A year-less date inside a link's own label or target ("1.2版本") is not a publication date.
        dates = [(m.start(), _iso_date(m, today)) for m in _DATE.finditer(flat)
                 if m[1] or not any(a <= m.start() < b for a, b in spans)]
        dates = [(pos, d) for pos, d in dates if d]
        for link in links:
            title, href = " ".join(link[1].split()), link[2]
            if len(title) < 4 or _DATE.fullmatch(title):
                continue
            if dates:
                iso = min(dates, key=lambda d: abs(d[0] - link.start()))[1]
            elif len(links) == 1:
                iso = neighbour(i, -1) or neighbour(i, 1)
            else:
                iso = None
            url = _article_url(href, page_url) if iso else None
            if url and url not in found:
                found[url] = ArticleLink(title[:120], url, iso)
            if len(found) >= limit:
                return tuple(found.values())
    return tuple(found.values())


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
                    return ExtractedPage(text, articles)
        return ExtractedPage("", ())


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
