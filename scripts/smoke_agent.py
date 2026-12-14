"""Explicit opt-in live provider smoke check; consumes model/search API credits."""
import argparse
import asyncio
from dotenv import load_dotenv

from backend.runner import run_agent


async def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--live", action="store_true", required=True)
    parser.parse_args()
    load_dotenv()
    answer = await run_agent([{"role": "user", "content": (
        "Give a brief one-day Ahmedabad itinerary for one adult with budget INR 3000. "
        "Use the attractions and current weather tools only. State that meal prices are estimates."
    )}], timeout=90)
    if not answer.strip():
        raise RuntimeError("Empty itinerary")
    print("Live itinerary generated successfully; response characters:", len(answer))


if __name__ == "__main__":
    asyncio.run(main())
