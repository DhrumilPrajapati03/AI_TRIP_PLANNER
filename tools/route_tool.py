import os
from concurrent.futures import ThreadPoolExecutor
from typing import Annotated, List, Literal, Optional

from dotenv import load_dotenv
from langchain.tools import tool
from pydantic import BaseModel, Field

from utils import trip_map
from utils.place_info_search import GeoapifyPlaceSearchTool

MAX_HIGHLIGHTS = 28


class Highlight(BaseModel):
    name: Annotated[str, Field(min_length=2, max_length=80, description="Exact name, e.g. Eravikulam National Park")]
    category: Literal["attraction", "restaurant", "activity", "hotel"]


class RouteStop(BaseModel):
    place: Annotated[str, Field(min_length=2, max_length=120, description='Base with region and country, e.g. "Munnar, Kerala, India"')]
    days: Annotated[int, Field(ge=0, le=30, description="Days based here (count a travel day for the base you arrive at); 0 for a departure-only stop")]
    highlights: Annotated[List[Highlight], Field(default_factory=list, max_length=7,
        description="The specific hotels, attractions, restaurants and activities the plan recommends here")]


def day_ranges(days: list[int]) -> list[str]:
    """Day labels like the plan's: Day 1, Days 2-3, ... A 0-day stop is where the last day ends."""
    labels, day = [], 0
    for count in days:
        if count <= 0:
            labels.append(f"Day {max(day, 1)}")
            continue
        start, day = day + 1, day + count
        labels.append(f"Day {start}" if start == day else f"Days {start}-{day}")
    return labels


def _duration(minutes: int | None) -> str:
    if minutes is None:
        return ""
    hours, rest = divmod(int(minutes), 60)
    return f"{hours} h {rest} min" if hours else f"{rest} min"


class RouteTool:
    def __init__(self):
        load_dotenv()
        try:
            self.geoapify = GeoapifyPlaceSearchTool(os.environ.get("GEOAPIFY_API_KEY"))
        except ValueError:
            self.geoapify = None
        self.route_tool_list = self._setup_tools()

    def _legs(self, points: list[tuple[float, float]]) -> list[dict]:
        """Road legs where a road exists; a direct line (flight or ferry) for the others."""
        try:
            return self.geoapify.route(points)
        except Exception:
            pass
        legs = []
        for start, end in zip(points, points[1:]):
            try:
                legs.extend(self.geoapify.route([start, end]))
            except Exception:
                km = trip_map._km(start[1], start[0], end[1], end[0])
                legs.append({"mode": "direct", "km": round(km, 1), "minutes": None, "path": []})
        return legs

    def plan(self, stops: list[RouteStop], estimated_total: float | None = None, per_day: float | None = None,
             currency: str | None = None) -> str:
        for name, value in (("total", estimated_total), ("daily", per_day)):
            if value is not None:
                trip_map.collector.set_cost(name, value, currency and currency.upper())
        if self.geoapify is None:
            return "The route map is unavailable. Continue the plan without it."
        # Geoapify answers in about a second and allows a handful of requests at once, so work in parallel.
        with ThreadPoolExecutor(max_workers=5) as pool:
            def find(stop):
                try:
                    return self.geoapify._coordinates(stop.place.strip())
                except Exception:
                    return None
            found = list(pool.map(find, stops))
            located = [(stop, point[0], point[1]) for stop, point in zip(stops, found) if point]
            missing = [stop.place for stop, point in zip(stops, found) if not point]
            if not located:
                return "None of the stops could be located. Continue the plan without the route map."
            route = pool.submit(self._legs, [(lon, lat) for _, lon, lat in located]) if len(located) > 1 else None
            jobs = [(index, item) for index, (stop, _, _) in enumerate(located) for item in stop.highlights][:MAX_HIGHLIGHTS]

            def locate(job):
                index, item = job
                _, lon, lat = located[index]
                try:
                    return self.geoapify.geocode_near(item.name, lon, lat, 60)
                except Exception:
                    return None

            points = list(pool.map(locate, jobs))
            legs = route.result() if route else []
        places = [{"name": item.name, "category": item.category, "kind": "", "area": located[index][0].place.split(",")[0],
                   "lat": point[1], "lon": point[0], "stop": index}
                  for (index, item), point in zip(jobs, points) if point]
        map_stops = [{"name": stop.place, "lat": lat, "lon": lon, "days": stop.days} for stop, lon, lat in located]
        trip_map.collector.set_route(map_stops, legs, places)

        days = [stop.days for stop, _, _ in located]
        labels = day_ranges(days)
        lines = ["Route on the map: " + "; ".join(f"{label}: {stop.place.split(',')[0]}"
                                                for label, (stop, _, _) in zip(labels, located))]
        for (start, _, _), (end, _, _), leg in zip(located, located[1:], legs):
            how = f"{leg['km']:g} km by road, about {_duration(leg['minutes'])} without traffic" if leg["mode"] == "drive" \
                else f"{leg['km']:g} km apart, no road route (fly or take a ferry)"
            lines.append(f"- {start.place.split(',')[0]} to {end.place.split(',')[0]}: {how}")
        if any(leg["mode"] == "drive" for leg in legs):
            lines.append("Real driving times on hill and ghat roads and in city traffic are often 1.5 to 2 times longer.")
        lines.append(f"The map shows a {sum(days)}-day trip.")
        if jobs:
            lines.append(f"Pinned {len(places)} of {len(jobs)} highlights on the map.")
        if missing:
            lines.append("Could not locate: " + ", ".join(missing))
        return "\n".join(lines)

    def _setup_tools(self) -> List:
        @tool
        def plan_trip_route(
            stops: Annotated[List[RouteStop], Field(min_length=1, max_length=8)],
            estimated_total: Annotated[float, Field(ge=0, le=1e10, description="Your whole-trip cost estimate for the group (middle of your range)")],
            per_day: Annotated[float, Field(ge=0, le=1e9, description="Your estimated spend per day for the group")],
            currency: Annotated[str, Field(pattern=r"^[A-Za-z]{3}$", description="ISO code, e.g. INR")],
        ) -> str:
            """Put the itinerary on the user's map and get road distances and drive times between stops.

            Call once per plan, with the stops in travel order, the days at each and the specific
            places you will recommend there, plus your cost estimate. Order stops to avoid backtracking.
            The days of all stops add up to the trip length."""
            return self.plan(stops, estimated_total, per_day, currency)

        return [plan_trip_route]
