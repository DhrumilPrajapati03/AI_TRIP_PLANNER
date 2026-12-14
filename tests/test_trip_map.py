import unittest
from unittest.mock import patch

from tools.place_search_tool import PlaceSearchTool, _summarize_place
from utils import trip_map
from utils.trip_map import TripMapCollector, clean_trip_map, daily_weather


class TripMapTests(unittest.TestCase):
    def test_collector_dedupes_stops_and_places(self):
        collector = TripMapCollector()
        first = collector.add_stop("Jaipur", 26.91, 75.79)
        self.assertEqual(collector.add_stop("Jaipur, India", 26.915, 75.795), first)
        self.assertEqual(collector.add_stop("Jaipur city centre", 26.99, 75.86), first)  # 11 km away
        self.assertEqual(collector.add_stop("Ajmer", 26.45, 74.64), 1)
        self.assertEqual(collector.add_stop("Jaipur", 33.2, 130.4), 2)  # same name, far away: kept separate
        place = {"name": "Amer Fort", "kind": "fort", "area": "Amer", "lat": 26.98, "lon": 75.85}
        collector.add_places("attraction", first, [place, place])
        collector.add_places("restaurant", first, [{**place, "name": "LMB"}])
        collector.set_cost("total", 16700, "INR")
        snapshot = collector.snapshot()
        self.assertEqual([s["name"] for s in snapshot["stops"]], ["Jaipur", "Ajmer", "Jaipur"])
        self.assertEqual([(p["name"], p["category"]) for p in snapshot["places"]],
                         [("Amer Fort", "attraction"), ("LMB", "restaurant")])
        self.assertEqual(snapshot["costs"], {"total": 16700.0, "currency": "INR"})
        collector.reset()
        self.assertIsNone(collector.snapshot())

    def test_clean_bounds_and_rejects_bad_values(self):
        many = [{"name": "x" * 500, "category": "activity", "lat": 1, "lon": 2, "stop": 99}] * 200
        cleaned = clean_trip_map({"places": many, "costs": {"total": float("nan"), "hotel": -5, "currency": "rupees"}})
        self.assertEqual(len(cleaned["places"]), trip_map.MAX_PLACES)
        self.assertEqual(len(cleaned["places"][0]["name"]), trip_map.MAX_TEXT)
        self.assertIsNone(cleaned["places"][0]["stop"])
        self.assertIsNone(cleaned["costs"])
        for bad in (None, [], "map", {"places": [{"name": "x", "category": "attraction", "lat": "nan", "lon": 0}]}):
            self.assertIsNone(clean_trip_map(bad))

    def test_daily_weather_collapses_three_hour_slots(self):
        forecast = {"list": [
            {"dt_txt": "2026-12-14 09:00:00", "main": {"temp": 15.2}, "weather": [{"description": "clear sky"}]},
            {"dt_txt": "2026-12-14 12:00:00", "main": {"temp": 21.7}, "weather": [{"description": "clear sky"}]},
            {"dt_txt": "2026-12-14 21:00:00", "main": {"temp": 11.0}, "weather": [{"description": "haze"}]},
            {"dt_txt": "2026-12-15 09:00:00", "main": {"temp": 14}, "weather": [{"description": "haze"}]},
        ]}
        self.assertEqual(daily_weather(forecast), [
            {"date": "2026-12-14", "min": 11.0, "max": 21.7, "summary": "clear sky"},
            {"date": "2026-12-15", "min": 14.0, "max": 14.0, "summary": "haze"},
        ])

    def test_place_summary_keeps_coordinates_for_map_only(self):
        summary = _summarize_place({"name": "Amer Fort", "address": "Amer Fort, Devisinghpura, Amer, Jaipur - 302001, India",
                                    "categories": ["tourism", "tourism.sights.fort"], "latitude": 26.98, "longitude": 75.85})
        self.assertEqual(summary, {"name": "Amer Fort", "kind": "fort", "area": "Devisinghpura, Amer",
                                   "lat": 26.98, "lon": 75.85})

    def test_unnamed_place_uses_first_address_part(self):
        address = "Tower Road, Fort Kochi, Kochi - 682001, Kerala, India"
        summary = _summarize_place({"name": address, "address": address, "categories": ["heritage"]})
        self.assertEqual((summary["name"], summary["area"]), ("Tower Road", "Fort Kochi, Kochi - 682001"))

    @patch.dict("os.environ", {"GEOAPIFY_API_KEY": "test-key"})
    def test_searches_never_put_places_on_the_map(self):
        tools = PlaceSearchTool()
        trip_map.collector.reset()
        with patch.object(tools.tavily_search, "_search", side_effect=RuntimeError("down")), \
             patch.object(tools.geoapify_places_search, "search_attractions", return_value=[
                 {"name": "Hawa Mahal", "address": "Hawa Mahal, Badi Choupad, Jaipur", "categories": ["tourism.sights"],
                  "latitude": 26.92, "longitude": 75.83}]):
            text = tools.place_search_tool_list[0].invoke({"place": "Jaipur"})
        self.assertIn("Hawa Mahal (sights): Badi Choupad, Jaipur", text)
        self.assertNotIn("26.92", text)
        self.assertIsNone(trip_map.collector.snapshot())

    def test_planned_route_replaces_guessed_stops_and_keeps_legs(self):
        collector = TripMapCollector()
        collector.add_stop("Kochi", 9.93, 76.27)
        stops = [{"name": "Kochi, Kerala, India", "lat": 9.93, "lon": 76.27, "days": 1},
                 {"name": "Munnar, Kerala, India", "lat": 10.09, "lon": 77.06, "days": 2}]
        legs = [{"mode": "drive", "km": 126.4, "minutes": 111, "path": [[76.27, 9.93], [76.6, 10.0], [77.06, 10.09]]}]
        places = [{"name": "Eravikulam National Park", "category": "attraction", "kind": "", "area": "Munnar",
                   "lat": 10.23, "lon": 77.07, "stop": 1},
                  {"name": "Grand Plaza", "category": "hotel", "kind": "", "area": "Munnar", "lat": 10.07, "lon": 77.06, "stop": 1}]
        collector.set_route(stops, legs, places)
        self.assertEqual(collector.add_stop("Munnar weather", 10.1, 77.1), 0)
        snapshot = collector.snapshot()
        self.assertEqual(snapshot["version"], 2)
        self.assertEqual([(s["name"], s["days"]) for s in snapshot["stops"]], [("Kochi, Kerala, India", 1), ("Munnar, Kerala, India", 2)])
        self.assertEqual(snapshot["legs"][0], legs[0])
        self.assertEqual([p["category"] for p in snapshot["places"]], ["attraction", "hotel"])

    def test_clean_drops_bad_legs_and_bounds_paths(self):
        stops = [{"name": "A", "lat": 1, "lon": 1}, {"name": "B", "lat": 2, "lon": 2}]
        long_path = [[1 + i / 1000, 1] for i in range(1000)]
        cleaned = clean_trip_map({"stops": stops, "legs": [{"mode": "drive", "km": 5, "minutes": 9, "path": long_path}]})
        self.assertEqual(len(cleaned["legs"][0]["path"]), trip_map.MAX_LEG_POINTS)
        cleaned = clean_trip_map({"stops": stops, "legs": [{"mode": "drive", "km": -1, "minutes": "x", "path": [[999, 1]]}]})
        self.assertEqual(cleaned["legs"], [{"mode": "direct", "km": None, "minutes": None, "path": []}])
        self.assertEqual(clean_trip_map({"stops": stops, "legs": ["bad"]})["legs"], [])
        self.assertEqual(clean_trip_map({"stops": stops * 1, "legs": []})["legs"], [])


if __name__ == "__main__":
    unittest.main()
