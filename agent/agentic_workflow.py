import json
import os

from langgraph.graph import START, MessagesState, StateGraph
from langgraph.prebuilt import ToolNode, tools_condition

from prompt_library.prompt import system_prompt
from tools.currency_conversion_tool import CurrencyConverterTool
from tools.expense_calculator_tool import CalculatorTool
from tools.place_search_tool import PlaceSearchTool
from tools.route_tool import RouteTool
from tools.weather_info_tool import WeatherInfoTool
from utils.model_loader import ModelLoader

MAX_CALLS_PER_TURN, MAX_CALLS = 8, 16


class GraphBuilder():
    def __init__(self, model_provider: str = "groq"):
        self.model_loader = ModelLoader(model_provider=model_provider)
        self.llm = self.model_loader.load_llm()

        self.weather_tools = WeatherInfoTool()
        self.place_search_tools = PlaceSearchTool()
        self.route_tools = RouteTool()
        self.calculator_tools = CalculatorTool()
        self.currency_converter_tools = CurrencyConverterTool()
        # A small tool set: every schema is resent on every turn and counts against the token quota.
        # The single-place searches and calculators stay available in their modules for other uses.
        self.tools = [*self.place_search_tools.research_tool_list,
                      *self.route_tools.route_tool_list,
                      *[t for t in self.weather_tools.weather_tool_list if t.name == "get_weather_forecast"],
                      *self.currency_converter_tools.currency_converter_tool_list]
        self.llm_with_tools = self.llm.bind_tools(tools=self.tools)
        self.tool_names = [t.name for t in self.tools]
        self.system_prompt = system_prompt()
        # Groq counts the requested completion tokens against the per-minute quota, so a reply may only
        # use what the prompt leaves. Rough size of the tool schemas sent with every request:
        self.schema_tokens = len(json.dumps([t.args for t in self.tools])) // 3 + 40 * len(self.tools)
        self.token_budget = int(os.getenv("LLM_TOKENS_PER_MINUTE", "8000"))
        self.graph = None

    def _reply_tokens(self, messages, with_tools: bool, final: bool) -> int:
        """Size the reply. Groq counts requested tokens against the per-minute quota, so planning turns ask
        for little (tool calls are short) and only the turn expected to write the plan asks for more."""
        prompt = sum(len(str(m.content)) + len(json.dumps(getattr(m, "tool_calls", []) or [])) for m in messages) // 3
        if with_tools:
            prompt += self.schema_tokens
        room = self.token_budget - prompt - 400
        return max(1200, min(6000, room)) if final else max(1200, min(2200, room))

    @staticmethod
    def _route_planned(history) -> bool:
        return any(c.get("name") == "plan_trip_route" for m in history for c in (getattr(m, "tool_calls", []) or []))

    def agent_function(self, state: MessagesState):
        """Main agent function"""
        history = state["messages"]
        messages = [self.system_prompt] + history
        calls = sum(len(getattr(message, "tool_calls", []) or []) for message in history)
        if calls < MAX_CALLS:
            final = self._route_planned(history)
            response = self.llm_with_tools.bind(max_tokens=self._reply_tokens(messages, True, final)).invoke(messages)
            requested = len(getattr(response, "tool_calls", []) or [])
            cut_off = (response.response_metadata or {}).get("finish_reason") == "length"
            if requested and requested <= MAX_CALLS_PER_TURN and calls + requested <= MAX_CALLS:
                return {"messages": [response]}
            if not requested and not cut_off:
                return {"messages": [response]}
        # Out of tool budget, or the plan outgrew a small reply: write it with the room that is left.
        response = self.llm.bind(max_tokens=self._reply_tokens(messages, False, True)).invoke(messages)
        return {"messages": [response]}

    def tool_function(self, state: MessagesState):
        node = ToolNode(tools=self.tools, handle_tool_errors="This provider is unavailable. Do not guess missing data.")
        result = node.invoke(state)
        for message in result["messages"]:
            if isinstance(message.content, str):
                message.content = message.content[:3000]
        return result

    def build_graph(self, checkpointer=None):
        """Build the ReAct graph. Pass a checkpointer to keep conversation history per thread_id."""
        graph_builder = StateGraph(MessagesState)
        graph_builder.add_node("agent", self.agent_function)
        graph_builder.add_node("tools", self.tool_function)
        graph_builder.add_edge(START, "agent")
        # tools_condition routes to "tools" when the LLM calls a tool, otherwise to END
        graph_builder.add_conditional_edges("agent", tools_condition)
        graph_builder.add_edge("tools", "agent")
        self.graph = graph_builder.compile(checkpointer=checkpointer)
        return self.graph

    def __call__(self, checkpointer=None):
        return self.build_graph(checkpointer=checkpointer)
