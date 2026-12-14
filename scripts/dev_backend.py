"""Development-only backend launcher that resolves *.neon.tech through Cloudflare DNS.

Some ISP routers (e.g. JioFiber) refuse DNS queries for *.neon.tech. This wraps
socket.getaddrinfo so only Neon hostnames are looked up via Cloudflare's
DNS-over-HTTPS; every other lookup uses the system resolver unchanged.
Never use this in production.

    .venv-prod/Scripts/python.exe scripts/dev_backend.py [--reload]

It also forces a selector event loop, which async psycopg needs on Windows.
"""

import json
import socket
import sys
import time
import urllib.request
from pathlib import Path

DOH_URL = "https://cloudflare-dns.com/dns-query?type=A&name="
SUFFIX = ".neon.tech"
_cache: dict[str, tuple[float, list[str]]] = {}
_system_getaddrinfo = socket.getaddrinfo


def _resolve(host: str) -> list[str]:
    cached = _cache.get(host)
    if cached and cached[0] > time.monotonic():
        return cached[1]
    request = urllib.request.Request(DOH_URL + host, headers={"accept": "application/dns-json"})
    with urllib.request.urlopen(request, timeout=10) as response:
        answers = json.load(response).get("Answer", [])
    records = [a for a in answers if a.get("type") == 1]
    if not records:
        raise socket.gaierror(socket.EAI_NONAME, f"Cloudflare DNS has no A record for {host}")
    ttl = min(a.get("TTL", 60) for a in records)
    addresses = [a["data"] for a in records]
    _cache[host] = (time.monotonic() + max(ttl, 30), addresses)
    return addresses


def _getaddrinfo(host, port, family=0, type=0, proto=0, flags=0):
    name = host.decode() if isinstance(host, bytes) else host
    if isinstance(name, str) and name.rstrip(".").lower().endswith(SUFFIX) and family in (0, socket.AF_INET):
        results = []
        for address in _resolve(name.rstrip(".").lower()):
            results.extend(_system_getaddrinfo(address, port, socket.AF_INET, type, proto, flags | socket.AI_NUMERICHOST))
        return results
    return _system_getaddrinfo(host, port, family, type, proto, flags)


socket.getaddrinfo = _getaddrinfo

if __name__ == "__main__":
    import uvicorn

    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
    print("dev_backend: resolving *.neon.tech via Cloudflare DNS-over-HTTPS (development only)")
    # uvicorn's default Windows loop is Proactor, which async psycopg cannot use
    # (it ignores the policy set in main.py), so request a selector loop explicitly.
    uvicorn.run("main:app", port=8000, reload="--reload" in sys.argv, loop="asyncio:SelectorEventLoop")
