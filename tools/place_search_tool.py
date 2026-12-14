import os
from concurrent.futures import ThreadPoolExecutor
from typing import Annotated, List, Literal

from dotenv import load_dotenv
from langchain.tools import tool
from pydantic import Field

from utils.place_info_search import GeoapifyPlaceSearchTool, TavilyPlaceSearchTool

Place = Annotated[str, Field(min_length=2, max_length=120, description='Place with region and country, e.g. "Munnar, Kerala, India"')]
Budget = Literal["budget", "mid-range", "luxury"]


def _summarize_place(place: dict) -> dict:
    """Name, most specific kind and a short area: what the model needs from a Geoapify result."""
    name = str(place.get("name", "")).strip() or "Unnamed place"
    address = str(place.get("address", "")).strip()
    if address.startswith(name):
        address = address[len(name):].lstrip(", ")
    if "," in name:  # Unnamed places arrive as their full address; keep the street/landmark part.
        name, _, rest = name.partition(",")
        address = address or rest.strip()
    parts = [p.strip() for p in address.split(",") if p.strip()]
    categories = [str(c) for c in place.get("categories", []) if c]
    kind = max(categories, key=lambda c: c.count("."), default="").rsplit(".", 1)[-1].replace("_", " ")
    # Locality and street/neighbourhood; drops postcode, state and country.
    return {"name": name, "kind": kind, "area": ", ".join(parts[:2]),
            "lat": place.get("latitude"), "lon": place.get("longitude")}


def _compact_places(places: list[dict]) -> str:
    """One short line per place: the model needs names and areas, not coordinates or category trees."""
    lines = []
    for place in places:
        line = f"- {place['name']}" + (f" ({place['kind']})" if place["kind"] else "")
        lines.append(line + (f": {place['area']}" if place["area"] else ""))
    return "\n".join(lines)


def _compact_web(result: dict) -> str:
    sources = "\n".join(f"- {s['title']}: {s['content']}" for s in result.get("sources", []) if s.get("title"))
    return (result.get("answer") or "").strip() + (f"\nFrom travel sites:\n{sources}" if sources else "")


class PlaceSearchTool:
    """Web search finds the places visitors actually go to; Geoapify is the fallback.

    Geoapify's nearby search is not ranked by popularity, so on its own it suggests garages and
    pharmacies. Map pins come only from plan_trip_route, never from these searches.
    """

    def __init__(self):
        load_dotenv()
        self.geoapify_api_key = os.environ.get("GEOAPIFY_API_KEY")
        try:
            self.geoapify_places_search = GeoapifyPlaceSearchTool(self.geoapify_api_key)
        except ValueError:
            self.geoapify_places_search = None
        self.tavily_search = TavilyPlaceSearchTool()
        self.place_search_tool_list = self._setup_tools()

    def _search(self, label: str, place: str, web_search, geoapify_method: str | None = None) -> str:
        try:
            result = web_search(place)
            if result.get("answer") or result.get("sources"):
                return f"{label} {place}:\n{_compact_web(result)}"
        except Exception:
            pass  # Never forward provider exception strings, which may contain API keys.
        try:
            if geoapify_method and self.geoapify_places_search is not None:
                places = getattr(self.geoapify_places_search, geoapify_method)(place)
                if places:
                    return (f"{label} {place} (nearby map listings, not ranked by popularity; no prices):\n"
                            + _compact_places([_summarize_place(p) for p in places]))
        except Exception:
            pass
        return f"No results for {label.lower()} {place}. Use well-known options and say they are unverified."

    def research(self, bases: list[str], budget: str) -> str:
        """Hotels plus sights and food for every base, searched in parallel and kept short.

        The model makes one tool call per turn, and every turn resends the whole conversation, so one
        combined call is far cheaper than eight separate ones."""
        def short(label, place, search, method):
            text = self._search(label, place, search, method)
            return text[:1000] + ("…" if len(text) > 1000 else "")

        jobs = []
        for base in bases:
            jobs.append((f"{budget.capitalize()} hotels in", base, lambda p: self.tavily_search.tavily_search_hotels(p, budget), "search_hotels"))
            jobs.append(("Sights, experiences and food in", base, self.tavily_search.tavily_search_highlights, "search_attractions"))
        with ThreadPoolExecutor(max_workers=6) as pool:
            results = list(pool.map(lambda job: short(*job), jobs))
        return "\n\n".join(results)

    def _setup_tools(self) -> List:
        @tool
        def research_destinations(
            bases: Annotated[List[Place], Field(min_length=1, max_length=6, description="Every base of the trip")],
            budget: Budget = "mid-range",
        ) -> str:
            """Hotels for the budget tier, must-see sights, experiences and well-known restaurants for every base
            of a trip, in one call. Use this instead of separate searches."""
            return self.research(bases, budget)

        self.research_tool_list = [research_destinations]

        @tool
        def search_attractions(place: Place) -> str:
            """Must-see attractions of a place, with entry fees and opening hours when known."""
            return self._search("Attractions in", place, self.tavily_search.tavily_search_attractions, "search_attractions")

        @tool
        def search_restaurants(place: Place) -> str:
            """Well-reviewed local restaurants and cafes of a place, with dishes and typical prices."""
            return self._search("Restaurants in", place, self.tavily_search.tavily_search_restaurants, "search_restaurants")

        @tool
        def search_activities(place: Place) -> str:
            """Experiences and things to do in and around a place, with approximate costs."""
            return self._search("Things to do in", place, self.tavily_search.tavily_search_activity, "search_activities")

        @tool
        def search_transportation(place: Place) -> str:
            """How to reach and get around a place: taxis, buses and trains with typical fares."""
            return self._search("Getting to and around", place, self.tavily_search.tavily_search_transportation,
                                "search_transportation")

        @tool
        def search_hotels(place: Place, budget: Budget = "mid-range") -> str:
            """Hotels in a place for a budget tier, with typical price per night and ratings when known."""
            return self._search(f"{budget.capitalize()} hotels in", place,
                                lambda p: self.tavily_search.tavily_search_hotels(p, budget), "search_hotels")

        return [search_attractions, search_restaurants, search_activities, search_transportation, search_hotels]
