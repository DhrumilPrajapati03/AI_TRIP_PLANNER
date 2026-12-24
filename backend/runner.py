import asyncio
import re
import sys
import multiprocessing
from typing import NamedTuple


class AgentRateLimited(RuntimeError):
    """The model provider's quota is used up; retry_after is in seconds when the provider says."""

    def __init__(self, retry_after=None, daily=False):
        super().__init__("Model rate limit reached")
        self.retry_after, self.daily = retry_after, daily


def rate_limit_details(exc):
    """(retry_after seconds, daily) for a provider 429, or None for any other error."""
    if getattr(exc, "status_code", None) != 429 and type(exc).__name__ != "RateLimitError":
        return None
    text = str(exc)
    match = re.search(r"try again in (?:(\d+)h)?(?:(\d+)m)?(?:([\d.]+)s)?", text)
    seconds = None
    if match and any(match.groups()):
        hours, minutes, secs = (float(g) if g else 0.0 for g in match.groups())
        seconds = int(hours * 3600 + minutes * 60 + secs) + 1
    return seconds, "per day" in text or "(TPD)" in text or "(RPD)" in text


class AgentResult(NamedTuple):
    answer: str
    trip_map: dict | None = None


def _worker(connection, history):
    try:
        import os
        os.environ["LANGSMITH_TRACING"] = "false"
        os.environ["LANGCHAIN_TRACING_V2"] = "false"
        from agent import progress
        progress.sink = lambda text: connection.send({"progress": text})
        from agent.agentic_workflow import GraphBuilder
        from utils import trip_map
        trip_map.collector.reset()
        from langchain_core.messages import HumanMessage, AIMessage
        messages = [HumanMessage(content=m["content"]) if m["role"] == "user"
                    else AIMessage(content=m["content"]) for m in history]
        graph_builder = GraphBuilder()
        graph = graph_builder()
        output = graph.invoke({"messages": messages}, config={"recursion_limit": 24})
        answer = output["messages"][-1].content
        if not isinstance(answer, str) or not answer.strip() or len(answer) > 40000:
            raise ValueError("Invalid model response")
        from utils.answer_cleanup import clean_answer
        answer = clean_answer(answer, graph_builder.tool_names) or answer
        try:
            snapshot = trip_map.collector.snapshot()
        except Exception:
            snapshot = None  # The map is optional; never fail a finished plan because of it.
        connection.send({"answer": answer, "trip_map": snapshot})
    except Exception as exc:
        limited = rate_limit_details(exc)
        if limited:
            connection.send({"error": "rate_limited", "retry_after": limited[0], "daily": limited[1]})
        else:
            # Type only: provider messages can echo request content.
            print(f"agent_worker_error type={type(exc).__name__}", file=sys.stderr, flush=True)
            connection.send({"error": "provider_failure"})
    finally:
        connection.close()


def bounded_history(messages, question, budget=14000):
    """Keep complete recent user/assistant pairs inside a character budget.

    The model's per-minute token quota covers the whole request, so a long history leaves no room
    for tool results or the answer. One previous plan fits; older turns are dropped first.
    """
    chosen, size = [], len(question)
    pairs = [messages[i:i + 2] for i in range(0, len(messages), 2)]
    for pair in reversed(pairs[-10:]):
        cost = sum(len(m["content"]) for m in pair)
        if size + cost > budget:
            if not chosen and len(pair) == 2 and pair[1]["role"] == "assistant":
                # The latest plan is what a follow-up refines: keep its start rather than nothing.
                room = max(budget - size - len(pair[0]["content"]), 2000)
                chosen = [{"role": "user", "content": pair[0]["content"]},
                          {"role": "assistant", "content": pair[1]["content"][:room] + "\n\n[Earlier plan shortened]"}]
            break
        chosen[0:0] = [{"role": m["role"], "content": m["content"]} for m in pair]
        size += cost
    return chosen + [{"role": "user", "content": question}]


async def run_agent(history, timeout=120, on_progress=None):
    """Kill timed-out synchronous providers instead of leaving threads running.

    The worker may send progress lines before its result; each is passed to on_progress."""
    context = multiprocessing.get_context("spawn")
    receiver, sender = context.Pipe(duplex=False)
    process = context.Process(target=_worker, args=(sender, history), daemon=True)
    process.start()
    sender.close()
    try:
        async with asyncio.timeout(timeout):
            while True:
                while not receiver.poll():
                    if not process.is_alive():
                        raise RuntimeError("Agent process stopped")
                    await asyncio.sleep(0.05)
                result = await asyncio.to_thread(receiver.recv)
                if "progress" not in result:
                    break
                if on_progress:
                    on_progress(str(result["progress"])[:120])
            if result.get("error") == "rate_limited":
                raise AgentRateLimited(result.get("retry_after"), bool(result.get("daily")))
            if "error" in result:
                raise RuntimeError("Travel provider is unavailable")
            return AgentResult(result["answer"], result.get("trip_map"))
    finally:
        if process.is_alive():
            process.terminate()
        await asyncio.to_thread(process.join, 3)
        if process.is_alive():
            process.kill()
            await asyncio.to_thread(process.join, 1)
        receiver.close()
