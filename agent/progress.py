"""Short, plain descriptions of what the planner is doing, shown to the user while they wait.

The worker process sets `sink`; elsewhere reporting does nothing. Descriptions are built only from
tool names and the places the model passed, never from tool results.
"""
from collections.abc import Callable

sink: Callable[[str], None] | None = None

SEARCHES = {
    "search_attractions": "Looking up sights in",
    "search_restaurants": "Looking up places to eat in",
    "search_activities": "Looking up things to do in",
    "search_transportation": "Checking how to get around",
    "search_hotels": "Looking up places to stay in",
}


def report(text: str) -> None:
    if sink is None:
        return
    try:
        sink(text[:120])
    except Exception:
        pass  # Progress is a courtesy: never let it stop a plan.


def short(place) -> str:
    """'Munnar, Kerala, India' -> 'Munnar'."""
    return str(place).split(",")[0].strip()[:40] if place else ""


def listing(names: list[str]) -> str:
    names = [n for n in dict.fromkeys(names) if n]
    if len(names) > 3:
        return f"{', '.join(names[:3])} and {len(names) - 3} more"
    return " and ".join([", ".join(names[:-1]), names[-1]]) if len(names) > 1 else (names[0] if names else "")


def describe(name: str, args: dict) -> str:
    args = args if isinstance(args, dict) else {}
    if name == "research_destinations":
        bases = [short(b) for b in args.get("bases") or []]
        return f"Finding stays, sights and food in {listing(bases)}" if bases else "Finding stays, sights and food"
    if name == "plan_trip_route":
        stops = [short(s.get("place")) for s in args.get("stops") or [] if isinstance(s, dict)]
        return f"Measuring the roads from {stops[0]} to {stops[-1]}" if len(stops) > 1 else "Putting the trip on the map"
    if name in ("get_weather_forecast", "get_current_weather"):
        return f"Checking the weather in {short(args.get('city'))}" if args.get("city") else "Checking the weather"
    if name == "convert_currency":
        pair = [str(args.get(k) or "").upper()[:3] for k in ("from_currency", "to_currency")]
        return f"Converting {pair[0]} to {pair[1]}" if all(pair) else "Converting currencies"
    if name in SEARCHES:
        place = short(args.get("place"))
        return f"{SEARCHES[name]} {place}" if place and name != "search_transportation" else (
            f"Checking how to get around {place}" if place else SEARCHES[name].removesuffix(" in"))
    return "Looking things up"
