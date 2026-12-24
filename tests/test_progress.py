import unittest
from unittest.mock import patch

from langchain_core.messages import AIMessage

from agent import progress
from agent.progress import describe


class StepWordingTests(unittest.TestCase):
    def test_each_tool_reads_as_a_plain_step(self):
        self.assertEqual(describe("research_destinations", {"bases": ["Alappuzha, Kerala, India", "Munnar, Kerala, India"]}),
                         "Finding stays, sights and food in Alappuzha and Munnar")
        self.assertEqual(describe("research_destinations", {"bases": ["A", "B", "C", "D", "E"]}),
                         "Finding stays, sights and food in A, B, C and 2 more")
        self.assertEqual(describe("plan_trip_route", {"stops": [{"place": "Alappuzha, Kerala"}, {"place": "Kochi, Kerala"}]}),
                         "Measuring the roads from Alappuzha to Kochi")
        self.assertEqual(describe("plan_trip_route", {"stops": [{"place": "Goa"}]}), "Putting the trip on the map")
        self.assertEqual(describe("get_weather_forecast", {"city": "Munnar, India"}), "Checking the weather in Munnar")
        self.assertEqual(describe("convert_currency", {"from_currency": "inr", "to_currency": "usd"}), "Converting INR to USD")
        self.assertEqual(describe("search_hotels", {"place": "Jaipur"}), "Looking up places to stay in Jaipur")
        self.assertEqual(describe("search_transportation", {"place": "Jaipur"}), "Checking how to get around Jaipur")

    def test_odd_input_never_breaks_a_step(self):
        for name, args in (("research_destinations", None), ("plan_trip_route", {"stops": ["x"]}),
                           ("get_weather_forecast", {}), ("convert_currency", {"from_currency": 5}),
                           ("search_hotels", {}), ("unknown_tool", {"a": 1})):
            self.assertIsInstance(describe(name, args), str)
        self.assertEqual(describe("unknown_tool", {}), "Looking things up")

    def test_a_broken_sink_does_not_stop_planning(self):
        def broken(text):
            raise OSError("pipe closed")
        with patch.object(progress, "sink", broken):
            progress.report("Writing your plan")
        with patch.object(progress, "sink", None):
            progress.report("Writing your plan")

    def test_the_agent_reports_each_tool_call_before_running_it(self):
        from agent.agentic_workflow import GraphBuilder
        reported = []
        builder = GraphBuilder.__new__(GraphBuilder)
        builder.tools = []
        call = {"name": "get_weather_forecast", "args": {"city": "Munnar"}, "id": "1", "type": "tool_call"}
        with patch.object(progress, "sink", reported.append), patch("agent.agentic_workflow.ToolNode") as node:
            node.return_value.invoke.return_value = {"messages": []}
            builder.tool_function({"messages": [AIMessage(content="", tool_calls=[call])]})
        self.assertEqual(reported, ["Checking the weather in Munnar"])


if __name__ == "__main__":
    unittest.main()
