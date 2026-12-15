"""Simple process-local TTL cache for hot read endpoints."""

from __future__ import annotations

import time
from collections.abc import Hashable
from threading import Lock


class TtlCache[T]:
    def __init__(self, ttl_seconds: float, *, max_entries: int = 256) -> None:
        self._ttl = ttl_seconds
        self._max_entries = max_entries
        self._lock = Lock()
        self._store: dict[Hashable, tuple[float, T]] = {}

    def get(self, key: Hashable) -> T | None:
        now = time.monotonic()
        with self._lock:
            entry = self._store.get(key)
            if entry is None:
                return None
            expires_at, value = entry
            if expires_at <= now:
                self._store.pop(key, None)
                return None
            return value

    def set(self, key: Hashable, value: T) -> None:
        now = time.monotonic()
        with self._lock:
            if len(self._store) >= self._max_entries:
                expired = [k for k, (exp, _) in self._store.items() if exp <= now]
                for k in expired:
                    self._store.pop(k, None)
                while len(self._store) >= self._max_entries:
                    self._store.pop(next(iter(self._store)))
            self._store[key] = (now + self._ttl, value)

    def clear(self) -> None:
        with self._lock:
            self._store.clear()
