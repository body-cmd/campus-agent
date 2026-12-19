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
from typing import Protocol
from urllib.parse import parse_qsl, urlsplit, urlunsplit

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
        if not _is_safe_url(url):
            raise SearchError("tavily extract refused a non-https url")
        body = {"urls": [url], "extract_depth": "basic", "format": "text"}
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
            if isinstance(item, dict):
                text = _clean_text(item.get("raw_content"), limit=max_chars)
                if text:
                    return text
        return ""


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
        provider = next((p for p in self.providers if hasattr(p, "extract")), None)
        if provider is None or not _is_safe_url(url):
            return ""
        key = (normalize_url(url),)
        cached = self._extract_cache.get(key)
        if cached:
            return cached[0].snippet
        try:
            text = await provider.extract(url)
        except SearchError as exc:
            logger.info("extract degraded: provider=%s error=%s", provider.name, exc)
            return ""
        if not text:
            logger.info("extract degraded: provider=%s empty", provider.name)
            return ""
        self._extract_cache.put(key, [SearchResult("", url, text)], provider.name)
        return text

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
