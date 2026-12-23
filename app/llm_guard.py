"""Global LLM concurrency cap and UTC daily call budget.

Protects the shared provider key from distributed traffic spikes without
changing per-IP rate limiting or the frozen /health and /chat contracts.
When saturated or exhausted, callers fall back gracefully to local_reply / rules.
"""
from __future__ import annotations

import asyncio
import logging
import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import date, datetime, timezone

logger = logging.getLogger(__name__)


class LLMGuardError(Exception):
    """Raised when global concurrency or daily budget refuses a live LLM call."""

    def __init__(self, reason: str) -> None:
        super().__init__(reason)
        self.reason = reason


class LLMGuard:
    def __init__(self, max_concurrency: int | None = None, daily_budget: int | None = None) -> None:
        self._max_concurrency = max_concurrency
        self._daily_budget = daily_budget
        self._active = 0
        self._day: date = self._today()
        self._used = 0
        self._lock = asyncio.Lock()

    @staticmethod
    def _today() -> date:
        return datetime.now(timezone.utc).date()

    @property
    def max_concurrency(self) -> int:
        if self._max_concurrency is not None:
            return self._max_concurrency
        return max(0, int(os.environ.get("LLM_MAX_CONCURRENCY", "8")))

    @property
    def daily_budget(self) -> int:
        if self._daily_budget is not None:
            return self._daily_budget
        return max(0, int(os.environ.get("LLM_DAILY_BUDGET", "200")))

    def reset(self, *, max_concurrency: int | None = None, daily_budget: int | None = None) -> None:
        self._max_concurrency = max_concurrency
        self._daily_budget = daily_budget
        self._active = 0
        self._day = self._today()
        self._used = 0

    def snapshot(self) -> dict[str, int | str]:
        today = self._today()
        used = self._used if self._day == today else 0
        return {
            "day": today.isoformat(),
            "used": used,
            "daily_budget": self.daily_budget,
            "active": self._active,
            "max_concurrency": self.max_concurrency,
        }

    @asynccontextmanager
    async def slot(self) -> AsyncIterator[None]:
        today = self._today()
        async with self._lock:
            if self._day != today:
                self._day = today
                self._used = 0
            if self._active >= self.max_concurrency:
                logger.warning("model guard rejected reason=concurrency active=%d limit=%d",
                               self._active, self.max_concurrency)
                raise LLMGuardError("concurrency")
            if self._used >= self.daily_budget:
                logger.warning("model guard rejected reason=budget used=%d limit=%d day=%s",
                               self._used, self.daily_budget, self._day)
                raise LLMGuardError("budget")
            self._active += 1
            self._used += 1
        try:
            yield
        finally:
            async with self._lock:
                self._active = max(0, self._active - 1)


llm_guard = LLMGuard()


def reset_llm_guard(*, max_concurrency: int | None = None, daily_budget: int | None = None) -> None:
    """Reset global guard counters and optional overrides (used by tests)."""
    llm_guard.reset(max_concurrency=max_concurrency, daily_budget=daily_budget)
