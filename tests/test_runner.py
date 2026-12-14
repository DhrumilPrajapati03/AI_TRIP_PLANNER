import asyncio
import multiprocessing
import time
import unittest
from unittest.mock import patch

from backend.runner import run_agent


def slow_provider(connection, history):
    time.sleep(30)


def successful_provider(connection, history):
    connection.send({"answer": "Test itinerary"})
    connection.close()


class ProcessIsolationTests(unittest.IsolatedAsyncioTestCase):
    async def test_hung_provider_is_terminated(self):
        before = {child.pid for child in multiprocessing.active_children()}
        started = time.monotonic()
        with patch("backend.runner._worker", slow_provider):
            with self.assertRaises(TimeoutError):
                await run_agent([], timeout=0.2)
        self.assertLess(time.monotonic() - started, 10)
        self.assertEqual({child.pid for child in multiprocessing.active_children()}, before)

    async def test_cancellation_terminates_provider(self):
        before = {child.pid for child in multiprocessing.active_children()}
        with patch("backend.runner._worker", slow_provider):
            task = asyncio.create_task(run_agent([], timeout=30))
            await asyncio.sleep(0.2)
            task.cancel()
            with self.assertRaises(asyncio.CancelledError):
                await task
        self.assertEqual({child.pid for child in multiprocessing.active_children()}, before)

    async def test_successful_result_crosses_process_boundary(self):
        with patch("backend.runner._worker", successful_provider):
            result = await run_agent([], timeout=10)
        self.assertEqual((result.answer, result.trip_map), ("Test itinerary", None))
