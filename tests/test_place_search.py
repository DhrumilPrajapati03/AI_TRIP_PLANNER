import unittest
from unittest.mock import Mock, patch

import requests

from tools.place_search_tool import PlaceSearchTool
from utils.place_info_search import GeoapifyPlaceSearchTool


class GeoapifySearchTests(unittest.TestCase):
    def setUp(self):
        self.provider = GeoapifyPlaceSearchTool("test-secret")
        self.addCleanup(self.provider._coordinates.cache_clear)

    @staticmethod
    def response(data):
        response = Mock()
        response.json.return_value = data
        return response

    @patch("utils.place_info_search.requests.get")
    def test_geocodes_then_searches_and_reuses_coordinates(self, get):
        get.side_effect = [
            self.response({"results": [{"lon": 72.5, "lat": 23.0}]}),
            self.response({"features": [{"properties": {
                "name": "Museum", "formatted": "Museum, Ahmedabad",
                "categories": ["entertainment.museum"], "lon": 72.6, "lat": 23.1,
            }}]}),
            self.response({"features": []}),
        ]
        results = self.provider.search_attractions(" Ahmedabad ")
        self.assertEqual(results[0]["name"], "Museum")
        self.assertEqual(results[0]["longitude"], 72.6)
        geocode = get.call_args_list[0]
        self.assertEqual(geocode.args[0], "https://api.geoapify.com/v1/geocode/search")
        self.assertEqual(geocode.kwargs["params"]["text"], "Ahmedabad")
        search = get.call_args_list[1]
        self.assertEqual(search.args[0], "https://api.geoapify.com/v2/places")
        self.assertEqual(search.kwargs["params"]["filter"], "circle:72.5,23.0,15000")
        self.assertEqual(search.kwargs["params"]["apiKey"], "test-secret")
        self.assertEqual(search.kwargs["timeout"], (5, 20))
        self.assertEqual(self.provider.search_restaurants("Ahmedabad"), [])
        self.assertEqual(get.call_count, 3)

    @patch("utils.place_info_search.requests.get")
    def test_missing_destination_does_not_search_places(self, get):
        get.return_value = self.response({"results": []})
        with self.assertRaisesRegex(ValueError, "could not locate"):
            self.provider.search_attractions("Unknown")
        self.assertEqual(get.call_count, 1)

    @patch("utils.place_info_search.requests.get")
    def test_request_failure_does_not_expose_key(self, get):
        get.side_effect = requests.Timeout("request URL contained test-secret")
        with self.assertRaises(RuntimeError) as caught:
            self.provider.search_attractions("Ahmedabad")
        self.assertNotIn("test-secret", str(caught.exception))

    @patch("utils.place_info_search.requests.get")
    def test_http_error_and_invalid_json_are_sanitized(self, get):
        response = Mock()
        get.return_value = response
        response.raise_for_status.side_effect = requests.HTTPError("test-secret")
        with self.assertRaisesRegex(RuntimeError, "^Geoapify request failed$"):
            self.provider.search_restaurants("Ahmedabad")
        response.raise_for_status.side_effect = None
        response.json.side_effect = ValueError("invalid JSON")
        with self.assertRaisesRegex(RuntimeError, "^Geoapify request failed$"):
            self.provider.search_restaurants("Ahmedabad")

    def test_missing_or_placeholder_key_is_rejected(self):
        for key in (None, "", " ", "your_geoapify_api_key_here"):
            with self.subTest(key=key), self.assertRaises(ValueError):
                GeoapifyPlaceSearchTool(key)


class PlaceToolFallbackTests(unittest.TestCase):
    def setUp(self):
        with patch("tools.place_search_tool.load_dotenv"), patch.dict(
            "os.environ", {"GEOAPIFY_API_KEY": "test-secret"}
        ):
            self.tools = PlaceSearchTool()
        self.provider = Mock()
        self.tools.geoapify_places_search = self.provider

    def test_tools_use_web_search_first(self):
        names = {"search_attractions", "search_restaurants", "search_activities", "search_transportation", "search_hotels"}
        self.assertEqual({tool.name for tool in self.tools.place_search_tool_list}, names)
        web = {"answer": "Visit Sidi Saiyyed Mosque.", "sources": [{"title": "Guide", "content": "Old city walk"}]}
        with patch.object(self.tools.tavily_search, "_search", return_value=web) as search:
            for tool in self.tools.place_search_tool_list:
                with self.subTest(tool=tool.name):
                    result = tool.invoke({"place": "Ahmedabad, Gujarat, India"})
                    self.assertIn("Visit Sidi Saiyyed Mosque.", result)
                    self.assertIn("- Guide: Old city walk", result)
                    self.assertIn("Ahmedabad, Gujarat, India", search.call_args.args[0])
            self.tools.place_search_tool_list[-1].invoke({"place": "Ahmedabad, India", "budget": "luxury"})
            self.assertIn("luxury hotels", search.call_args.args[0])
        self.provider.search_attractions.assert_not_called()

    def test_geoapify_is_the_fallback_and_errors_stay_private(self):
        for mode in ("error", "empty"):
            with self.subTest(mode=mode):
                web = Mock(side_effect=RuntimeError("test-secret")) if mode == "error" else Mock(return_value={"answer": "", "sources": []})
                self.provider.search_attractions.return_value = [{"name": "Kankaria Lake", "address": "Kankaria Lake, Maninagar"}]
                result = self.tools._search("Attractions in", "Ahmedabad", web, "search_attractions")
                self.assertIn("- Kankaria Lake: Maninagar", result)
                self.assertIn("not ranked by popularity", result)
                self.assertNotIn("test-secret", result)
        self.provider.search_attractions.side_effect = RuntimeError("test-secret")
        result = self.tools._search("Attractions in", "Ahmedabad", Mock(side_effect=RuntimeError("test-secret")), "search_attractions")
        self.assertIn("No results", result)
        self.assertNotIn("test-secret", result)


if __name__ == "__main__":
    unittest.main()
