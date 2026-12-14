import unittest
from datetime import date, timedelta
from unittest.mock import MagicMock, patch

from langchain_core.messages import AIMessage, HumanMessage

from backend.preferences import TripPreferences, describe
from backend.runner import bounded_history
from tools.route_tool import RouteStop, RouteTool, day_ranges
from utils import trip_map
from utils.answer_cleanup import clean_answer


class RouteToolTests(unittest.TestCase):
    def test_day_ranges_follow_the_night_split(self):
        self.assertEqual(day_ranges([1, 2, 1, 3]), ["Day 1", "Days 2-3", "Day 4", "Days 5-7"])
        self.assertEqual(day_ranges([3, 2, 0]), ["Days 1-3", "Days 4-5", "Day 5"])
        self.assertEqual(day_ranges([0]), ["Day 1"])

    @patch.dict("os.environ", {"GEOAPIFY_API_KEY": "test-key"})
    def test_plan_records_route_highlights_and_reports_drive_times(self):
        tool = RouteTool()
        geo = MagicMock()
        geo._coordinates.side_effect = lambda place: {"Kochi, Kerala, India": (76.27, 9.93),
                                                      "Munnar, Kerala, India": (77.06, 10.09)}[place]
        geo.route.return_value = [{"mode": "drive", "km": 126.4, "minutes": 111, "path": [[76.27, 9.93], [77.06, 10.09]]}]
        geo.geocode_near.side_effect = lambda name, lon, lat, radius: (77.07, 10.23) if name.startswith("Eravikulam") else None
        tool.geoapify = geo
        trip_map.collector.reset()
        text = tool.route_tool_list[0].invoke({"estimated_total": 60000, "per_day": 20000, "currency": "inr", "stops": [
            {"place": "Kochi, Kerala, India", "days": 1},
            {"place": "Munnar, Kerala, India", "days": 2, "highlights": [
                {"name": "Eravikulam National Park", "category": "attraction"},
                {"name": "Somewhere Vague", "category": "hotel"}]}]})
        self.assertIn("Day 1: Kochi; Days 2-3: Munnar", text)
        self.assertIn("3-day trip", text)
        self.assertIn("Kochi to Munnar: 126.4 km by road, about 1 h 51 min without traffic", text)
        self.assertIn("Pinned 1 of 2 highlights", text)
        snapshot = trip_map.collector.snapshot()
        self.assertEqual([s["days"] for s in snapshot["stops"]], [1, 2])
        self.assertEqual(snapshot["costs"], {"total": 60000.0, "daily": 20000.0, "currency": "INR"})
        self.assertEqual(snapshot["places"][0]["name"], "Eravikulam National Park")
        self.assertEqual(snapshot["places"][0]["stop"], 1)
        self.assertEqual(snapshot["legs"][0]["km"], 126.4)
        trip_map.collector.reset()

    @patch.dict("os.environ", {"GEOAPIFY_API_KEY": "test-key"})
    def test_legs_without_roads_become_direct(self):
        tool = RouteTool()
        tool.geoapify = MagicMock()
        tool.geoapify.route.side_effect = RuntimeError("no route")
        legs = tool._legs([(76.27, 9.93), (72.83, 18.94)])
        self.assertEqual(legs[0]["mode"], "direct")
        self.assertGreater(legs[0]["km"], 900)

    def test_stops_are_bounded(self):
        with self.assertRaises(ValueError):
            RouteStop(place="Kochi", days=40)


class AnswerCleanupTests(unittest.TestCase):
    def test_tool_and_provider_plumbing_is_removed(self):
        text = ("### Attractions (Geoapify sources)\n| A | B |\n\n*Sources: Geoapify & OpenStreetMap (see links in tool output).*\n"
                "#### Daily budget\nUsing `calculate_daily_expense_budget` (7 days)\nAbout ₹6,000 per day.")
        cleaned = clean_answer(text, ["calculate_daily_expense_budget", "search_attractions"])
        self.assertEqual(cleaned, "### Attractions\n| A | B |\n\n#### Daily budget\nAbout ₹6,000 per day.")

    def test_ordinary_text_is_kept(self):
        text = "Data shows the monsoon ends in October.\nBook (2 weeks ahead) at the counter."
        self.assertEqual(clean_answer(text, ["get_weather_forecast"]), text)


class PreferenceTests(unittest.TestCase):
    def test_description_and_date_rules(self):
        start = date.today() + timedelta(days=30)
        prefs = TripPreferences(start_date=start, end_date=start + timedelta(days=6), adults=1, budget="budget")
        self.assertIn("(7 days, 6 nights); 1 adult, 1 room; budget budget", describe(prefs))
        self.assertEqual(describe(None), "")
        for bad in ({"start_date": start}, {"start_date": start, "end_date": start - timedelta(days=1)},
                    {"start_date": start, "end_date": start + timedelta(days=90)}):
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                TripPreferences(**bad)


class HistoryTests(unittest.TestCase):
    def test_long_latest_plan_is_shortened_not_dropped(self):
        history = [{"role": "user", "content": "Plan Kerala"}, {"role": "assistant", "content": "P" * 30000}]
        chosen = bounded_history(history, "Make it cheaper")
        self.assertEqual(chosen[0]["content"], "Plan Kerala")
        self.assertTrue(chosen[1]["content"].endswith("[Earlier plan shortened]"))
        self.assertLess(len(chosen[1]["content"]), 15000)
        self.assertEqual(chosen[-1], {"role": "user", "content": "Make it cheaper"})


class AgentBudgetTests(unittest.TestCase):
    def test_too_many_tool_calls_finishes_without_tools(self):
        from agent.agentic_workflow import GraphBuilder
        builder = GraphBuilder.__new__(GraphBuilder)
        builder.system_prompt = HumanMessage(content="system")
        builder.schema_tokens, builder.token_budget = 1000, 8000
        greedy = AIMessage(content="", tool_calls=[{"name": "x", "args": {}, "id": str(i)} for i in range(9)])
        builder.llm_with_tools = MagicMock()
        builder.llm_with_tools.bind.return_value.invoke.return_value = greedy
        builder.llm = MagicMock()
        builder.llm.bind.return_value.invoke.return_value = AIMessage(content="Final plan")
        result = builder.agent_function({"messages": [HumanMessage(content="Plan Goa")]})
        self.assertEqual(result["messages"][0].content, "Final plan")
        reply_tokens = builder.llm.bind.call_args.kwargs["max_tokens"]
        self.assertTrue(1200 <= reply_tokens <= 6000)


if __name__ == "__main__":
    unittest.main()
