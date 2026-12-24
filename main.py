import asyncio
import logging
import time
import uuid
import sys
from contextlib import asynccontextmanager
from uuid import UUID

import httpx
from psycopg_pool import AsyncConnectionPool
from backend.auth import TokenVerifier
from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, ConfigDict, Field

from backend.attachments import Attachments, Kind, LinkRequest, read_body
from backend.places import PlaceDetails, PlaceDetailsRequest
from backend.preferences import TripPreferences, describe
from backend.runner import AgentRateLimited, bounded_history, run_agent
from backend.settings import Settings
from backend.store import Store
from utils.trip_map import clean_trip_map

if sys.platform == "win32":
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())

logging.basicConfig(level=logging.INFO, format="%(message)s")
logging.getLogger("httpx").setLevel(logging.WARNING)
logger = logging.getLogger("trip_planner")
bearer = HTTPBearer(auto_error=False)


class QueryRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    question: str = Field(min_length=1, max_length=4000)
    thread_id: UUID
    request_id: UUID
    preferences: TripPreferences | None = None


class QueryResponse(BaseModel):
    answer: str
    trip_map: dict | None = None
    thread_id: UUID
    request_id: UUID


class BodyLimitMiddleware:
    """Limit chunked bodies as well as Content-Length bodies. Uploads are limited as they are read, after sign-in."""
    def __init__(self, app, limit=16384):
        self.app, self.limit = app, limit

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or scope["path"] == "/attachments/file":
            return await self.app(scope, receive, send)
        chunks, total = [], 0
        while True:
            try:
                event = await asyncio.wait_for(receive(), timeout=15)
            except TimeoutError:
                return await JSONResponse({"error": "Request body timed out"}, 408)(scope, receive, send)
            if event["type"] == "http.disconnect":
                return
            total += len(event.get("body", b""))
            if total > self.limit:
                return await JSONResponse({"error": "Request body is too large"}, 413)(scope, receive, send)
            chunks.append(event)
            if not event.get("more_body", False):
                break
        position = 0
        async def replay():
            nonlocal position
            if position < len(chunks):
                event = chunks[position]
                position += 1
                return event
            return await receive()
        await self.app(scope, replay, send)


async def authenticated_store(request: Request, credentials: HTTPAuthorizationCredentials | None = Depends(bearer)):
    if not credentials or credentials.scheme.lower() != "bearer":
        raise HTTPException(401, "Sign in to use the trip planner", headers={"WWW-Authenticate": "Bearer"})
    user_id = await request.app.state.verifier.verify(credentials.credentials)
    return Store(request.app.state.pool, request.app.state.settings, user_id)



def rate_limit_message(exc):
    wait = ""
    if exc.retry_after:
        minutes = -(-exc.retry_after // 60)
        wait = f" in about {minutes} minute{'s' if minutes != 1 else ''}" if minutes < 120 else f" in about {round(minutes / 60)} hours"
    if exc.daily:
        return f"The AI planner has used its free daily allowance. Please try again{wait or ' later'}."
    return f"The AI planner is busy right now. Please try again{wait or ' in a minute'}."


def connection_pool(url):
    """Neon closes idle connections when the database sleeps, so test each one before handing it out."""
    async def check(connection):
        try:
            await AsyncConnectionPool.check_connection(connection)
        except Exception:
            # The others are probably dead too. Replace them all now: the pool alone retries them one by one, with growing waits.
            await pool.check()
            raise

    pool = AsyncConnectionPool(url, min_size=0, max_size=5, timeout=10, check=check,
        kwargs={"connect_timeout": 10, "prepare_threshold": None}, open=False)
    return pool


def create_app(settings: Settings | None = None):
    @asynccontextmanager
    async def lifespan(app):
        app.state.settings = settings or Settings.from_env()
        app.state.slots = asyncio.Semaphore(2)
        app.state.progress = {}  # request id -> (user id, steps so far); only while the agent runs
        async with httpx.AsyncClient(timeout=10, limits=httpx.Limits(max_connections=20)) as client:
            app.state.http = client
            app.state.verifier = TokenVerifier(client, app.state.settings)
            app.state.attachments = Attachments(client)
            app.state.places = PlaceDetails(client, app.state.settings.wikimedia_contact)
            async with connection_pool(app.state.settings.database_url) as pool:
                app.state.pool = pool
                yield

    application = FastAPI(title="AI Trip Planner", version="1.0.0", lifespan=lifespan,
        docs_url=None, redoc_url=None, openapi_url=None)
    import os
    from dotenv import load_dotenv
    load_dotenv()
    origins = settings.origins if settings else tuple(x.strip().rstrip("/") for x in os.getenv(
        "ALLOWED_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000").split(","))
    application.add_middleware(BodyLimitMiddleware)
    application.add_middleware(CORSMiddleware, allow_origins=list(origins), allow_credentials=False,
        allow_methods=["GET", "POST", "DELETE"], allow_headers=["Authorization", "Content-Type"],
        expose_headers=["X-Request-ID", "Retry-After"])

    @application.middleware("http")
    async def request_context(request, call_next):
        request.state.request_id = str(uuid.uuid4())
        start = time.monotonic()
        try:
            response = await call_next(request)
        except Exception:
            logger.error("request_failed request_id=%s", request.state.request_id)
            response = JSONResponse({"error": "An unexpected error occurred", "request_id": request.state.request_id}, 500)
        response.headers.update({"X-Request-ID": request.state.request_id, "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer"})
        logger.info("request request_id=%s method=%s status=%s duration_ms=%d",
            request.state.request_id, request.method, response.status_code, (time.monotonic() - start) * 1000)
        return response

    @application.exception_handler(HTTPException)
    async def http_error(request, exc):
        return JSONResponse({"error": exc.detail, "request_id": request.state.request_id}, exc.status_code, headers=exc.headers)

    @application.exception_handler(RequestValidationError)
    async def validation_error(request, exc):
        return JSONResponse({"error": "Invalid request. Use a nonempty message of at most 4,000 characters, valid IDs and valid trip options."}, 422)

    @application.get("/health")
    async def health():
        return {"status": "ok"}

    @application.get("/ready")
    async def ready(request: Request):
        try:
            response = await request.app.state.http.get(request.app.state.settings.auth_url + "/.well-known/jwks.json")
            response.raise_for_status()
            async with request.app.state.pool.connection() as connection:
                async with connection.transaction():
                    await connection.execute("set local statement_timeout = '10s'")
                    cursor = await connection.execute("select trip_private.readiness(%s)", (request.app.state.settings.backend_key,))
                    row = await cursor.fetchone()
                    if not row or row[0] is not True:
                        raise RuntimeError("Database unavailable")
        except Exception:
            raise HTTPException(503, "Dependencies are not ready") from None
        return {"status": "ready"}

    @application.get("/conversations")
    async def conversations(store: Store = Depends(authenticated_store)):
        return await store.conversations()

    @application.get("/conversations/{conversation_id}/messages")
    async def messages(conversation_id: UUID, store: Store = Depends(authenticated_store)):
        return await store.messages(conversation_id)

    @application.delete("/conversations/{conversation_id}", status_code=204)
    async def delete_conversation(conversation_id: UUID, store: Store = Depends(authenticated_store)):
        await store.delete(conversation_id)
        return Response(status_code=204)

    @application.get("/conversations/{conversation_id}/pending")
    async def pending(conversation_id: UUID, store: Store = Depends(authenticated_store)):
        return await store.pending(conversation_id)

    @application.post("/attachments/file")
    async def attach_file(request: Request, kind: Kind = "file", store: Store = Depends(authenticated_store)):
        request.app.state.attachments.allow(store.user_id)
        return await request.app.state.attachments.file(await read_body(request), kind)

    @application.post("/attachments/link")
    async def attach_link(body: LinkRequest, request: Request, store: Store = Depends(authenticated_store)):
        request.app.state.attachments.allow(store.user_id)
        return await request.app.state.attachments.link(body.url)

    @application.post("/places")
    async def places(body: PlaceDetailsRequest, request: Request, store: Store = Depends(authenticated_store)):
        details: PlaceDetails = request.app.state.places
        return {"enabled": details.enabled, "places": await details.find(body.places)}

    @application.get("/query/{request_id}/progress")
    async def progress(request_id: UUID, request: Request, store: Store = Depends(authenticated_store)):
        """What the planner is doing for a running request. Kept in memory only, so it is empty on another server."""
        owner, steps = request.app.state.progress.get(str(request_id), (None, []))
        return {"steps": list(steps) if owner == store.user_id else []}

    @application.post("/query", response_model=QueryResponse)
    async def query(body: QueryRequest, request: Request, store: Store = Depends(authenticated_store)):
        if request.app.state.slots.locked():
            raise HTTPException(503, "The planner is busy. Please try again shortly.", headers={"Retry-After": "10"})
        async with request.app.state.slots:
            reservation = await store.rpc("trip_begin_request", p_request_id=str(body.request_id),
                p_conversation_id=str(body.thread_id), p_question=body.question)
            if reservation.get("status") == "completed":
                return {"answer": reservation["answer"], "trip_map": clean_trip_map(reservation.get("trip_map")),
                        "thread_id": body.thread_id, "request_id": body.request_id}
            attempt = reservation["attempt_id"]
            steps: list[str] = []
            request.app.state.progress[str(body.request_id)] = (store.user_id, steps)

            def on_progress(text):
                if text and (not steps or steps[-1] != text) and len(steps) < 30:
                    steps.append(text)
            try:
                history = await store.messages(body.thread_id)
                result = await run_agent(bounded_history(history, body.question + describe(body.preferences)), request.app.state.settings.agent_timeout, on_progress)
                request.app.state.progress.pop(str(body.request_id), None)
                trip_map = clean_trip_map(result.trip_map)
                committed = await store.finish(str(body.request_id), attempt, result.answer, trip_map)
                answer = committed.get("answer", result.answer)
                if "trip_map" in committed:
                    trip_map = clean_trip_map(committed["trip_map"])
                return {"answer": answer, "trip_map": trip_map, "thread_id": body.thread_id, "request_id": body.request_id}
            except BaseException as exc:
                request.app.state.progress.pop(str(body.request_id), None)
                try:
                    await asyncio.shield(store.rpc("trip_fail_request", p_request_id=str(body.request_id), p_attempt_id=attempt))
                except Exception:
                    logger.error("reservation_cleanup_failed request_id=%s", request.state.request_id)
                if isinstance(exc, (asyncio.CancelledError, KeyboardInterrupt, SystemExit)):
                    raise
                if isinstance(exc, HTTPException):
                    raise
                if isinstance(exc, AgentRateLimited):
                    logger.warning("agent_rate_limited request_id=%s daily=%s retry_after=%s",
                                   request.state.request_id, exc.daily, exc.retry_after)
                    raise HTTPException(429, rate_limit_message(exc),
                        headers={"Retry-After": str(exc.retry_after)} if exc.retry_after else None) from None
                logger.warning("agent_failed request_id=%s type=%s", request.state.request_id, type(exc).__name__)
                raise HTTPException(504 if isinstance(exc, TimeoutError) else 502,
                    "Trip planning timed out. Please retry." if isinstance(exc, TimeoutError)
                    else "A travel provider is unavailable. Please retry.") from None

    return application


app = create_app()
