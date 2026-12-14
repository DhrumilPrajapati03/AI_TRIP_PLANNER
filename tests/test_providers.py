import unittest
from unittest.mock import Mock, patch

import requests

from utils.currency_converter import CurrencyConverter
from utils.place_info_search import TavilyPlaceSearchTool
from utils.weather_info import WeatherForecastTool


class ProviderSafetyTests(unittest.TestCase):
    @patch("utils.currency_converter.requests.get")
    def test_currency_validation_and_conversion(self, get):
        get.return_value = Mock()
        get.return_value.json.return_value = {"conversion_rates": {"INR": 83.12345}}
        converter = CurrencyConverter("private-key")
        self.assertEqual(converter.convert(10, " usd ", "inr"), 831.23)
        self.assertIn("/latest/USD", get.call_args.args[0])
        self.assertEqual(get.call_args.kwargs["timeout"], (5, 15))
        for amount, source in ((float("nan"), "USD"), (-1, "USD"), (1, "../secrets")):
            with self.assertRaises(ValueError):
                converter.convert(amount, source, "INR")

    @patch("utils.weather_info.requests.get")
    def test_weather_is_bounded_and_sanitizes_errors(self, get):
        get.side_effect = requests.Timeout("URL contains private-key")
        with self.assertRaisesRegex(RuntimeError, "^Weather provider is unavailable$"):
            WeatherForecastTool("private-key").get_current_weather("Ahmedabad")
        self.assertEqual(get.call_args.kwargs["timeout"], (5, 15))

    @patch("utils.place_info_search.requests.post")
    def test_tavily_is_bounded_and_keeps_source_titles(self, post):
        post.return_value = Mock()
        post.return_value.json.return_value = {"answer": "Research", "results": [
            {"title": "Guide", "url": "https://example.com/guide", "content": "x" * 1000}
        ] * 5}
        result = TavilyPlaceSearchTool().tavily_search_activity("Ahmedabad")
        self.assertEqual(result["sources"][0]["title"], "Guide")
        self.assertEqual(len(result["sources"]), 3)
        self.assertEqual(len(result["sources"][0]["content"]), 160)
        self.assertEqual(post.call_args.kwargs["timeout"], (5, 20))
        post.side_effect = requests.HTTPError("private-key")
        with self.assertRaisesRegex(RuntimeError, "^Place search is temporarily unavailable$"):
            TavilyPlaceSearchTool().tavily_search_activity("Ahmedabad")
