import time

from app.core.ttl_cache import TtlCache


def test_ttl_cache_get_set_and_expire():
    cache: TtlCache[str] = TtlCache(0.05)
    cache.set("a", "one")
    assert cache.get("a") == "one"
    time.sleep(0.06)
    assert cache.get("a") is None


def test_ttl_cache_clear_and_max_entries():
    cache: TtlCache[int] = TtlCache(60, max_entries=2)
    cache.set("a", 1)
    cache.set("b", 2)
    cache.set("c", 3)
    assert len([k for k in ("a", "b", "c") if cache.get(k) is not None]) <= 2
    cache.clear()
    assert cache.get("a") is None
    assert cache.get("b") is None
    assert cache.get("c") is None
