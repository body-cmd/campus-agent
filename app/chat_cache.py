"""Bounded, single-worker cache for completed, single-turn model responses."""
from collections import OrderedDict
from hashlib import sha256
import json
import re
from time import monotonic

_DYNAMIC = re.compile(r"现在|当前|今天|明天|最近|最新|几点|新闻|实时|此刻|刚刚|时间|\b(now|today|time|latest|news|current)\b", re.I)


def cache_key(message, school, language, history, model):
    from .rag import competitions
    if not history and competitions.INTENT.search(message):
        model = [model, competitions.now().date().isoformat(), competitions.META["version"]]
    elif history or _DYNAMIC.search(message):
        return None
    raw = json.dumps([message, school, language, model], ensure_ascii=False)
    return sha256(raw.encode()).digest()


class ResponseCache:
    def __init__(self, capacity=128, ttl=120):
        self.entries = OrderedDict()
        self.capacity = capacity
        self.ttl = ttl

    def get(self, key):
        if key not in self.entries:
            return None
        expires, frames = self.entries[key]
        if expires <= monotonic():
            del self.entries[key]
            return None
        self.entries.move_to_end(key)
        return frames

    def put(self, key, frames):
        self.entries[key] = (monotonic() + self.ttl, tuple(frames))
        self.entries.move_to_end(key)
        if len(self.entries) > self.capacity:
            self.entries.popitem(last=False)
