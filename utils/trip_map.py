"""Structured trip data for the frontend map, gathered from tool calls during one agent run.

Each agent run happens in its own worker process (backend/runner.py), so a module-level
collector is per request. Tools record what they fetched; the worker returns snapshot()
alongside the answer. clean_trip_map() is the single validator for anything stored or served.
"""

import math
from collections import Counter

CATEGORIES = ("attraction", "restaurant", "activity", "transport", "hotel")
MAX_STOPS, MAX_PLACES, MAX_DAYS, MAX_TEXT = 8, 60, 7, 120
MAX_LEG_POINTS, MAX_ROUTE_POINTS = 160, 900


class TripMapCollector:
    def __init__(self):
        self.reset()

    def reset(self):
        self.stops: list[dict] = []
        self.places: list[dict] = []
        self.weather: dict | None = None
        self.costs: dict = {}
        self.legs: list[dict] = []
        self.route_set = False

    def set_route(self, stops: list[dict], legs: list[dict], places: list[dict]):
        """The planned itinerary is authoritative: it replaces stops other tools guessed."""
        self.stops, self.legs, self.places, self.route_set = stops, legs, places, True

    def add_stop(self, name: str, lat: float, lon: float) -> int:
        if self.route_set:  # Never append to a planned route; weather lookups only need an index.
            return 0
        # Weather and place providers geocode the same city a few kilometres apart. Names are not
        # compared: "Kochi" can be Kerala or Japan, and merging those would hide a wrong lookup.
        for index, stop in enumerate(self.stops):
            if _km(stop["lat"], stop["lon"], lat, lon) < 25:
                return index
        self.stops.append({"name": name, "lat": lat, "lon": lon})
        return len(self.stops) - 1

    def add_places(self, category: str, stop: int, places: list[dict]):
        seen = {(p["name"], p["category"]) for p in self.places}
        for place in places:
            key = (place.get("name"), category)
            if key not in seen:
                seen.add(key)
                self.places.append({**place, "category": category, "stop": stop})

    def set_weather(self, city: str, days: list[dict]):
        if self.weather is None:  # The first forecast is the main destination's.
            self.weather = {"city": city, "days": days}

    def set_cost(self, name: str, value: float, currency: str | None = None):
        self.costs[name] = value
        if currency:
            self.costs["currency"] = currency

    def snapshot(self) -> dict | None:
        return clean_trip_map({"version": 2, "stops": self.stops, "places": self.places,
                               "weather": self.weather, "costs": self.costs, "legs": self.legs})


collector = TripMapCollector()


def _km(lat1, lon1, lat2, lon2) -> float:
    rad = math.pi / 180
    a = (math.sin((lat2 - lat1) * rad / 2) ** 2
         + math.cos(lat1 * rad) * math.cos(lat2 * rad) * math.sin((lon2 - lon1) * rad / 2) ** 2)
    return 6371 * 2 * math.asin(math.sqrt(min(a, 1.0)))


def daily_weather(forecast: dict) -> list[dict]:
    """Collapse OpenWeatherMap's 3-hour slots into one min/max/summary row per day."""
    days: dict[str, dict] = {}
    for item in forecast.get("list", []):
        date = str(item.get("dt_txt", "")).split(" ")[0]
        temp = item.get("main", {}).get("temp")
        desc = (item.get("weather") or [{}])[0].get("description", "")
        if not date or not isinstance(temp, (int, float)):
            continue
        day = days.setdefault(date, {"temps": [], "descs": []})
        day["temps"].append(float(temp))
        day["descs"].append(desc)
    return [{"date": date, "min": round(min(d["temps"]), 1), "max": round(max(d["temps"]), 1),
             "summary": Counter(d["descs"]).most_common(1)[0][0]} for date, d in days.items()]


def _text(value, limit=MAX_TEXT) -> str:
    return " ".join(str(value or "").split())[:limit]


def _coord(lat, lon):
    try:
        lat, lon = float(lat), float(lon)
    except (TypeError, ValueError):
        return None
    if math.isfinite(lat) and math.isfinite(lon) and -90 <= lat <= 90 and -180 <= lon <= 180:
        return round(lat, 6), round(lon, 6)
    return None


def _number(value):
    try:
        value = float(value)
    except (TypeError, ValueError):
        return None
    return round(value, 2) if math.isfinite(value) and 0 <= value <= 1e12 else None


def clean_trip_map(raw) -> dict | None:
    """Return a bounded, well-typed trip map, or None when there is nothing to show."""
    if not isinstance(raw, dict):
        return None
    stops = []
    for stop in (raw.get("stops") or [])[:MAX_STOPS]:
        point = _coord(stop.get("lat"), stop.get("lon")) if isinstance(stop, dict) else None
        if point:
            item = {"name": _text(stop.get("name")) or "Destination", "lat": point[0], "lon": point[1]}
            days = stop.get("days")
            if isinstance(days, int) and not isinstance(days, bool) and 0 <= days <= 60:
                item["days"] = days
            stops.append(item)
    legs, budget = [], MAX_ROUTE_POINTS
    for leg in (raw.get("legs") or [])[:max(len(stops) - 1, 0)]:
        if not isinstance(leg, dict):
            break
        path = []
        for point in (leg.get("path") or [])[:min(MAX_LEG_POINTS, budget)]:
            coord = _coord(point[1], point[0]) if isinstance(point, (list, tuple)) and len(point) == 2 else None
            if coord:
                path.append([round(coord[1], 5), round(coord[0], 5)])
        budget -= len(path)
        km, minutes = _number(leg.get("km")), _number(leg.get("minutes"))
        legs.append({"mode": "drive" if leg.get("mode") == "drive" and len(path) > 1 else "direct",
                     "km": km if km is not None and km <= 40000 else None,
                     "minutes": round(minutes) if minutes is not None and minutes <= 60 * 24 * 14 else None,
                     "path": path if len(path) > 1 else []})
    places = []
    for place in (raw.get("places") or [])[:MAX_PLACES]:
        if not isinstance(place, dict):
            continue
        point = _coord(place.get("lat"), place.get("lon"))
        if not point or place.get("category") not in CATEGORIES:
            continue
        stop = place.get("stop")
        places.append({
            "name": _text(place.get("name")) or "Unnamed place", "category": place["category"],
            "kind": _text(place.get("kind"), 40), "area": _text(place.get("area")),
            "lat": point[0], "lon": point[1],
            "stop": stop if isinstance(stop, int) and 0 <= stop < len(stops) else None,
        })
    weather = None
    raw_weather = raw.get("weather")
    if isinstance(raw_weather, dict):
        days = []
        for day in (raw_weather.get("days") or [])[:MAX_DAYS]:
            if not isinstance(day, dict):
                continue
            low, high = _number_signed(day.get("min")), _number_signed(day.get("max"))
            if low is not None and high is not None:
                days.append({"date": _text(day.get("date"), 10), "min": low, "max": high,
                             "summary": _text(day.get("summary"), 60)})
        if days:
            weather = {"city": _text(raw_weather.get("city")), "days": days}
    costs = {}
    raw_costs = raw.get("costs") if isinstance(raw.get("costs"), dict) else {}
    for name in ("hotel", "total", "daily"):
        value = _number(raw_costs.get(name))
        if value is not None:
            costs[name] = value
    currency = _text(raw_costs.get("currency"), 3).upper()
    if costs and len(currency) == 3 and currency.isalpha():
        costs["currency"] = currency
    if not stops and not places and not weather and not costs:
        return None
    return {"version": 2, "stops": stops, "places": places, "weather": weather, "costs": costs or None,
            "legs": legs if len(legs) == len(stops) - 1 else []}


def _number_signed(value):
    try:
        value = float(value)
    except (TypeError, ValueError):
        return None
    return round(value, 1) if math.isfinite(value) and -100 <= value <= 70 else None
