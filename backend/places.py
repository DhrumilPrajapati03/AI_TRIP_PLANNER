"""Photos and short descriptions for the places in a plan, from Wikipedia and Wikimedia Commons.

Only place names leave the server, never anything about the user. Wikimedia asks automated clients
to say who runs them, so lookups stay off until WIKIMEDIA_CONTACT is set; cards then show no photo.
"""

import asyncio
import html
import logging
import math
import re
import time
from collections import OrderedDict

import httpx
from pydantic import BaseModel, ConfigDict, Field

logger = logging.getLogger("trip_planner")

WIKIPEDIA = "https://en.wikipedia.org/w/api.php"
COMMONS = "https://commons.wikimedia.org/w/api.php"
IMAGE_HOST = "https://upload.wikimedia.org/"
FOUND_TTL, MISSING_TTL, MAX_CACHED = 7 * 86400, 86400, 3000
MAX_DISTANCE_KM = 40
_NAME = r"^[^\n\r<>{}\[\]|]+$"
_FILLER = {"the", "of", "and", "at", "in", "a", "de", "la"}


class PlaceQuery(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: str = Field(min_length=2, max_length=120, pattern=_NAME)
    area: str = Field(default="", max_length=120, pattern=r"^[^\n\r<>{}\[\]|]*$")
    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)


class PlaceDetailsRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    places: list[PlaceQuery] = Field(min_length=1, max_length=12)


def _words(text: str) -> set[str]:
    return {w for w in re.findall(r"\w+", text.lower()) if w not in _FILLER}


def _km(lat1, lon1, lat2, lon2) -> float:
    rad = math.pi / 180
    a = (math.sin((lat2 - lat1) * rad / 2) ** 2
         + math.cos(lat1 * rad) * math.cos(lat2 * rad) * math.sin((lon2 - lon1) * rad / 2) ** 2)
    return 6371 * 2 * math.asin(math.sqrt(min(a, 1.0)))


def matches(place: PlaceQuery, page: dict) -> bool:
    """A wrong photo is worse than none: the title must fit the name, and the location must agree."""
    wanted = _words(place.name)
    title = _words(re.sub(r"\(.*?\)", "", str(page.get("title", ""))))
    area = _words(place.area)
    if not wanted or not title or len(wanted & title) / len(wanted) < 0.6 or title - wanted - area:
        return False
    point = (page.get("coordinates") or [{}])[0]
    if isinstance(point.get("lat"), (int, float)) and isinstance(point.get("lon"), (int, float)):
        return _km(place.lat, place.lon, point["lat"], point["lon"]) <= MAX_DISTANCE_KM
    # Without coordinates the article must at least mention the town.
    return bool(area) and area <= _words(str(page.get("extract", "")))


def _plain(value, limit: int) -> str:
    text = " ".join(html.unescape(re.sub(r"<[^>]+>", " ", str(value or ""))).split())
    return text if len(text) <= limit else text[:limit].rsplit(" ", 1)[0] + "…"


class PlaceDetails:
    def __init__(self, client: httpx.AsyncClient, contact: str):
        self.client, self.contact = client, contact
        self.cache: OrderedDict[tuple, tuple[float, dict | None]] = OrderedDict()
        self.slots = asyncio.Semaphore(3)  # Wikimedia asks clients to keep few requests in flight.

    @property
    def enabled(self) -> bool:
        return bool(self.contact)

    async def _get(self, url: str, params: dict) -> dict:
        async with self.slots:
            response = await self.client.get(url, timeout=6, params={**params, "action": "query", "format": "json", "formatversion": 2},
                headers={"User-Agent": f"trip-planner/1.0 ({self.contact})"})
        response.raise_for_status()
        data = response.json()
        return data if isinstance(data, dict) else {}

    async def _photo(self, filename: str) -> dict | None:
        data = await self._get(COMMONS, {"titles": f"File:{filename}", "prop": "imageinfo", "iiprop": "url|extmetadata",
            "iiurlwidth": 500, "iiextmetadatafilter": "Artist|LicenseShortName"})
        info = ((data.get("query", {}).get("pages") or [{}])[0].get("imageinfo") or [{}])[0]
        url, source = str(info.get("thumburl", "")), str(info.get("descriptionurl", ""))
        if not url.startswith(IMAGE_HOST) or not source.startswith("https://commons.wikimedia.org/"):
            return None
        meta = info.get("extmetadata") or {}
        return {"url": url, "source": source, "author": _plain(meta.get("Artist", {}).get("value"), 80) or "Unknown author",
                "license": _plain(meta.get("LicenseShortName", {}).get("value"), 40)}

    async def _lookup(self, place: PlaceQuery) -> dict | None:
        data = await self._get(WIKIPEDIA, {"generator": "search", "gsrsearch": f"{place.name} {place.area}".strip(), "gsrlimit": 5,
            "prop": "pageimages|extracts|coordinates|info", "piprop": "name", "pilicense": "free", "pilimit": 5,
            "exintro": 1, "explaintext": 1, "exsentences": 2, "exlimit": 5, "colimit": 5, "inprop": "url"})
        pages = sorted(data.get("query", {}).get("pages") or [], key=lambda p: p.get("index", 99))
        page = next((p for p in pages if matches(place, p)), None)
        if not page:
            return None
        link = str(page.get("fullurl", ""))
        return {"title": _plain(page.get("title"), 120), "summary": _plain(page.get("extract"), 320),
                "link": link if link.startswith("https://en.wikipedia.org/") else None,
                "photo": await self._photo(page["pageimage"]) if page.get("pageimage") else None}

    async def _one(self, place: PlaceQuery) -> dict | None:
        key = (place.name.lower(), place.area.lower(), round(place.lat, 1), round(place.lon, 1))
        saved = self.cache.get(key)
        if saved and saved[0] > time.monotonic():
            self.cache.move_to_end(key)
            return saved[1]
        try:
            result = await self._lookup(place)
        except (httpx.HTTPError, ValueError, KeyError, TypeError, AttributeError) as exc:
            logger.warning("place_details_failed type=%s", type(exc).__name__)
            return None  # Not cached: the next view may succeed.
        self.cache[key] = (time.monotonic() + (FOUND_TTL if result else MISSING_TTL), result)
        while len(self.cache) > MAX_CACHED:
            self.cache.popitem(last=False)
        return result

    async def find(self, places: list[PlaceQuery]) -> list[dict | None]:
        if not self.enabled:
            return [None] * len(places)
        return list(await asyncio.gather(*(self._one(place) for place in places)))
