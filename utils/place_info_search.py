from functools import lru_cache

import re

import requests
import os

# OpenStreetMap tags shops, garages and offices with tourism categories surprisingly often.
_NOT_FOR_VISITORS = ("commercial", "service", "office", "healthcare", "education", "building.commercial",
                     "building.industrial", "building.office", "building.residential", "building.service",
                     "production", "power", "parking", "rental")
_NOT_FOR_VISITORS_NAMES = re.compile(
    r"\b(automobiles?|motors?|pharmacy|medicals?|hospital|clinic|bank|atm|department|office|agency|"
    r"traders?|stores?|mart|showroom|garage|workshop|petrol|fuel|insurance|electricals?|hardware|"
    r"courier|complex|club|inn|lodge|hotel|residency|apartments?|flats?)\b", re.I)


def _normal(value) -> str:
    return re.sub(r"[^a-z0-9]+", " ", str(value or "").lower()).strip()


def _irrelevant(properties: dict) -> bool:
    categories = [str(c) for c in properties.get("categories") or []]
    # "Sights" buildings are mostly ordinary shops and offices in OpenStreetMap.
    if "tourism.sights.building" in categories and len(categories) <= 4:
        return True
    if any(c == bad or c.startswith(bad + ".") for c in categories for bad in _NOT_FOR_VISITORS):
        return True
    return bool(_NOT_FOR_VISITORS_NAMES.search(str(properties.get("name") or "")))

class GeoapifyPlaceSearchTool:
    """Resolve a destination, then find nearby points of interest using Geoapify."""

    BASE_URL = "https://api.geoapify.com"

    def __init__(self, api_key: str | None):
        if not api_key or not api_key.strip() or api_key.strip() == "your_geoapify_api_key_here":
            raise ValueError("GEOAPIFY_API_KEY is not configured")
        self.api_key = api_key.strip()

    def _get(self, path: str, params: dict) -> dict:
        # Provider errors can include the request URL (and key), so expose only
        # a sanitized message to the agent and its Tavily fallback.
        try:
            response = requests.get(
                f"{self.BASE_URL}{path}",
                params={**params, "apiKey": self.api_key},
                timeout=(5, 20),
            )
            response.raise_for_status()
            data = response.json()
            if not isinstance(data, dict):
                raise ValueError("Invalid Geoapify response")
            return data
        except (requests.RequestException, ValueError):
            raise RuntimeError("Geoapify request failed") from None

    @lru_cache(maxsize=128)
    def _coordinates(self, place: str) -> tuple[float, float]:
        data = self._get("/v1/geocode/search", {
            "text": place, "format": "json", "limit": 1,
        })
        results = data.get("results", [])
        if not results:
            raise ValueError("Geoapify could not locate the destination")
        return float(results[0]["lon"]), float(results[0]["lat"])

    def geocode_near(self, text: str, lon: float, lat: float, radius_km: float = 50) -> tuple[float, float] | None:
        """A specific named place near a stop, or None when Geoapify is not confident.

        Without the radius and confidence checks a park name can resolve to a hotel 100 km away.
        """
        data = self._get("/v1/geocode/search", {
            "text": text, "format": "json", "limit": 1, "lang": "en",
            "filter": f"circle:{lon},{lat},{int(radius_km * 1000)}", "bias": f"proximity:{lon},{lat}",
        })
        results = data.get("results", [])
        if not results:
            return None
        best = results[0]
        rank = best.get("rank") or {}
        confidence = rank.get("confidence", 0)
        if rank.get("match_type") not in ("full_match", "inner_part") or not isinstance(confidence, (int, float)) \
                or confidence < 0.6:
            return None
        # Parks and lakes come back typed as areas; accept those only when the name itself matched.
        wanted, found = _normal(text), _normal(best.get("name"))
        named = len(found) >= 5 and (found in wanted or wanted in found)
        if best.get("result_type") not in ("amenity", "building") and not named:
            return None
        return float(best["lon"]), float(best["lat"])

    def route(self, points: list[tuple[float, float]]) -> list[dict]:
        """Driving legs between consecutive (lon, lat) points: distance, time and a thinned path."""
        data = self._get("/v1/routing", {
            "waypoints": "|".join(f"{lat},{lon}" for lon, lat in points), "mode": "drive",
        })
        feature = (data.get("features") or [{}])[0]
        lines = (feature.get("geometry") or {}).get("coordinates") or []
        legs = (feature.get("properties") or {}).get("legs") or []
        if len(legs) != len(points) - 1 or len(lines) != len(legs):
            raise ValueError("Unexpected Geoapify route")
        result = []
        for leg, line in zip(legs, lines):
            step = max(1, len(line) // 150)
            path = [[round(x, 5), round(y, 5)] for x, y in line[::step]]
            if line and path[-1] != [round(line[-1][0], 5), round(line[-1][1], 5)]:
                path.append([round(line[-1][0], 5), round(line[-1][1], 5)])
            result.append({"mode": "drive", "km": round(float(leg["distance"]) / 1000, 1),
                           "minutes": round(float(leg["time"]) / 60), "path": path})
        return result

    def _search(self, place: str, categories: str) -> list[dict]:
        lon, lat = self._coordinates(place.strip())
        data = self._get("/v2/places", {
            "categories": categories,
            "filter": f"circle:{lon},{lat},15000",
            "bias": f"proximity:{lon},{lat}",
            "limit": 20,
            "lang": "en",
            "conditions": "named",
        })
        places = []
        for feature in data.get("features", []):
            properties = feature.get("properties", {})
            if _irrelevant(properties):
                continue
            places.append({
                "name": properties.get("name") or properties.get("formatted", "Unnamed place"),
                "address": properties.get("formatted", ""),
                "categories": properties.get("categories", []),
                "latitude": properties.get("lat"),
                "longitude": properties.get("lon"),
            })
        return places[:10]

    def search_attractions(self, place: str) -> list[dict]:
        return self._search(place, "tourism.sights,tourism.attraction.viewpoint,"
                                   "entertainment.museum,heritage,beach,natural.protected_area,national_park")

    def search_restaurants(self, place: str) -> list[dict]:
        return self._search(place, "catering.restaurant,catering.cafe")

    def search_activities(self, place: str) -> list[dict]:
        return self._search(place, "entertainment,leisure")

    def search_transportation(self, place: str) -> list[dict]:
        """Find transport stops and stations, not routes, schedules or fares."""
        return self._search(place, "public_transport")

    def search_hotels(self, place: str) -> list[dict]:
        return self._search(place, "accommodation.hotel,accommodation.guest_house,accommodation.hostel")

class TavilyPlaceSearchTool:
    def _search(self, query: str) -> dict:
        try:
            response = requests.post(
                "https://api.tavily.com/search",
                headers={"Authorization": f"Bearer {os.getenv('TAVILY_API_KEY', '')}"},
                json={"query": query, "topic": "general", "search_depth": "basic",
                      "max_results": 5, "include_answer": True, "include_raw_content": False},
                timeout=(5, 20),
            )
            response.raise_for_status()
            data = response.json()
            return {
                "answer": str(data.get("answer", ""))[:1100],
                "sources": [{"title": str(item.get("title", ""))[:90],
                             "content": str(item.get("content", ""))[:160]}
                            for item in data.get("results", [])[:3]],
            }
        except (requests.RequestException, ValueError, TypeError, AttributeError):
            raise RuntimeError("Place search is temporarily unavailable") from None

    def tavily_search_attractions(self, place: str) -> dict:
        return self._search(f"Must-see tourist attractions in {place} with entry fees and opening hours")

    def tavily_search_restaurants(self, place: str) -> dict:
        return self._search(f"Best local restaurants and cafes to eat at in {place}, signature dishes and price per person")

    def tavily_search_activity(self, place: str) -> dict:
        return self._search(f"Best things to do and experiences in {place} with approximate cost")

    def tavily_search_transportation(self, place: str) -> dict:
        return self._search(f"How to get to and around {place}: taxi, bus and train options with fares")

    def tavily_search_highlights(self, place: str) -> dict:
        return self._search(f"Top attractions, experiences and best local restaurants in {place} with entry fees and prices")

    def tavily_search_hotels(self, place: str, budget: str = "mid-range") -> dict:
        return self._search(f"Best {budget} hotels in {place} with price per night and guest rating")
