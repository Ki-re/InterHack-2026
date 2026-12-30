import ipaddress
import time
from collections import deque

from fastapi import HTTPException, Request

MAX_REQUESTS = 20
WINDOW_SECONDS = 60
_MAX_TRACKED_IPS = 10_000

# ponytail: in-memory and per process (--workers 2 doubles the limit, restarts reset it);
# move to nginx limit_req or Redis if that ceiling matters.
_hits: dict[str, deque[float]] = {}


def _client_ip(request: Request) -> str:
    # nginx appends the real peer (CF-Connecting-IP on the homelab) as the LAST
    # X-Forwarded-For entry. Earlier entries are client-supplied.
    forwarded = request.headers.get("x-forwarded-for", "").split(",")[-1].strip()
    raw = forwarded or (request.client.host if request.client else "unknown")
    try:
        addr = ipaddress.ip_address(raw)
    except ValueError:
        return raw
    if isinstance(addr, ipaddress.IPv6Address):
        if addr.ipv4_mapped:
            return str(addr.ipv4_mapped)
        return str(ipaddress.ip_network(f"{addr}/64", strict=False))
    return raw


async def rate_limit(request: Request) -> None:
    now = time.monotonic()
    if len(_hits) >= _MAX_TRACKED_IPS:
        _hits.clear()
    hits = _hits.setdefault(_client_ip(request), deque())
    while hits and now - hits[0] >= WINDOW_SECONDS:
        hits.popleft()
    if len(hits) >= MAX_REQUESTS:
        raise HTTPException(
            status_code=429,
            detail="Too many requests. Try again in a minute.",
            headers={"Retry-After": str(WINDOW_SECONDS)},
        )
    hits.append(now)
