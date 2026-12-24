import json
import os
import time

from langchain_core.messages import AIMessage
from langgraph.graph import START, MessagesState, StateGraph
from langgraph.prebuilt import ToolNode, tools_condition

from agent.progress import describe, report
from backend.runner import rate_limit_details
from prompt_library.prompt import system_prompt
from tools.currency_conversion_tool import CurrencyConverterTool
from tools.expense_calculator_tool import CalculatorTool
from tools.place_search_tool import PlaceSearchTool
from tools.route_tool import RouteTool
from tools.weather_info_tool import WeatherInfoTool
from utils.model_loader import ModelLoader

MAX_CALLS_PER_TURN, MAX_CALLS = 8, 16
# Groq admits a request only if the prompt plus a reserve for the reply fits in the per-minute quota. The
# reserve varies but never exceeds max_tokens, so each reply is capped to the room its prompt leaves, and
# earlier plans are shortened until that room holds a full plan (they run to about 3,000 tokens).
MAX_REPLY_TOKENS, REPLY_RESERVE = 6000, 3400
CHARS_PER_TOKEN = 3.0  # low on purpose: plans are full of tables, numbers and prices
# Seconds to finish in: inside the API's agent_timeout (120), with room to start the worker process.
TIME_LIMIT = 100
# Typical sizes used to predict how long another round of lookups would take.
TOOL_CALL_TOKENS, TOOL_RESULT_TOKENS, WORK_SECONDS = 400, 800, 25
SHORTENED = "\n\n[Earlier plan shortened]"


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
        # No silent retries here: a wait for quota is weighed against the time left (see _look_up).
        lookup_llm = self.model_loader.load_llm(max_retries=0)
        self.llm_with_tools = lookup_llm.bind_tools(tools=self.tools)
        self.llm_with_route = lookup_llm.bind_tools(tools=self.route_tools.route_tool_list)
        self.tool_names = [t.name for t in self.tools]
        self.system_prompt = system_prompt()
        # Rough size of the tool schemas sent with every request that offers tools.
        self.schema_tokens = len(json.dumps([t.args for t in self.tools])) // 3 + 40 * len(self.tools)
        # Groq's per-minute quota refills continuously; tokens_left tracks it to foresee the waits.
        self.token_budget = int(os.getenv("LLM_TOKENS_PER_MINUTE", "8000"))
        self.tokens_left, self.updated = float(self.token_budget), time.monotonic()
        self.started = self.updated
        self.graph = None

    def _refill(self):
        now = time.monotonic()
        self.tokens_left = min(self.token_budget, self.tokens_left + (now - self.updated) * self.token_budget / 60)
        self.updated = now

    def _estimate(self, messages, with_tools: bool) -> int:
        chars = sum(len(str(m.content)) + len(json.dumps(getattr(m, "tool_calls", []) or [])) for m in messages)
        return int(chars / CHARS_PER_TOKEN) + (self.schema_tokens if with_tools else 0)

    def _fit(self, messages, with_tools: bool, extra: int = 0):
        """Shorten the earlier plans, oldest first, until Groq will accept the request."""
        messages = list(messages)
        for i, message in enumerate(messages):
            excess = self._estimate(messages, with_tools) + extra + REPLY_RESERVE - self.token_budget
            if excess <= 0:
                break
            if isinstance(message, AIMessage) and not message.tool_calls and isinstance(message.content, str):
                keep = max(2000, len(message.content) - int(excess * CHARS_PER_TOKEN) - len(SHORTENED))
                if keep < len(message.content):
                    messages[i] = AIMessage(content=message.content[:keep] + SHORTENED)
        return messages

    def _time_for_tools(self, messages, rounds: int = 1) -> bool:
        """Whether this many rounds of lookups and then the plan fit in the time left.

        Every turn resends the conversation, so on a small quota each extra round can mean most of a
        minute of waiting. A follow-up carries the previous plan and may only afford one round or none.
        """
        self._refill()
        lookup = rounds * (self._estimate(messages, True) + TOOL_CALL_TOKENS)
        plan = min(self._estimate(messages, False) + TOOL_RESULT_TOKENS + REPLY_RESERVE, self.token_budget)
        wait = max(0.0, lookup + plan - self.tokens_left) * 60 / self.token_budget
        return time.monotonic() - self.started + wait + WORK_SECONDS <= TIME_LIMIT

    def _ask(self, llm, messages, with_tools: bool, extra: int = 0):
        room = self.token_budget - self._estimate(messages, with_tools) - extra
        response = llm.bind(max_tokens=max(1200, min(MAX_REPLY_TOKENS, room))).invoke(messages)
        self._refill()
        self.tokens_left -= (response.usage_metadata or {}).get("total_tokens", 0)
        return response

    def _look_up(self, messages):
        """One turn that may call tools, or None when there is no time or no quota left for it."""
        messages = self._fit(messages, True)
        # Changing an earlier plan with little time to spare: offer only the route, which keeps the map in step.
        editing = any(isinstance(m, AIMessage) and not m.tool_calls for m in messages)
        route_only = editing and not self._time_for_tools(messages, rounds=3)
        llm = self.llm_with_route if route_only else self.llm_with_tools
        for _ in range(3):
            if not self._time_for_tools(messages):
                return None
            try:
                return self._ask(llm, messages, True)
            except Exception as exc:
                limited = rate_limit_details(exc)
                if limited is None:
                    # Too large for the quota: the plan itself needs no tool schemas and still fits.
                    if getattr(exc, "status_code", None) == 413:
                        return None
                    continue
                retry_after, daily = limited
                if daily or retry_after is None:
                    raise
                # An earlier request used this minute's quota: learn what is left, then decide again.
                self._refill()
                self.tokens_left = (self._estimate(messages, True) + REPLY_RESERVE
                                    - retry_after * self.token_budget / 60)
                if not self._time_for_tools(messages):
                    return None
                report(f"Waiting about {retry_after} seconds for the AI service")
                time.sleep(retry_after)
        return None

    def _write(self, messages):
        """Write the plan without lookups, trimming further if the size was underestimated."""
        report("Writing your plan")
        for extra in (0, 700, 1400):
            try:
                return self._ask(self.llm, self._fit(messages, False, extra), False, extra)
            except Exception as exc:
                if getattr(exc, "status_code", None) != 413 or extra == 1400:
                    raise

    def agent_function(self, state: MessagesState):
        """Main agent function"""
        history = state["messages"]
        messages = [self.system_prompt] + history
        calls = sum(len(getattr(message, "tool_calls", []) or []) for message in history)
        report("Putting your plan together" if calls else "Reading your request")
        response = self._look_up(messages) if calls < MAX_CALLS else None
        if response is not None:
            requested = len(getattr(response, "tool_calls", []) or [])
            if requested and requested <= MAX_CALLS_PER_TURN and calls + requested <= MAX_CALLS:
                return {"messages": [response]}
            if not requested and response.content:
                return {"messages": [response]}
        # Out of lookups or time: write the plan with what is known.
        return {"messages": [self._write(messages)]}

    def tool_function(self, state: MessagesState):
        for call in getattr(state["messages"][-1], "tool_calls", None) or []:
            report(describe(call.get("name", ""), call.get("args")))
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
