from uuid import UUID

from fastapi import HTTPException
import json
import logging

from psycopg import Error as DatabaseError
from psycopg.errors import UndefinedFunction
from psycopg.rows import dict_row
from psycopg_pool import PoolTimeout

from backend.settings import Settings

logger = logging.getLogger("trip_planner")


class Store:
    """Bound queries on a restricted role; user context is local to each transaction."""
    def __init__(self, pool, settings: Settings, user_id: str):
        self.pool, self.settings, self.user_id = pool, settings, user_id

    async def execute(self, query, params=(), passthrough=()):
        try:
            async with self.pool.connection() as connection:
                async with connection.transaction():
                    async with connection.cursor(row_factory=dict_row) as cursor:
                        await cursor.execute("set local statement_timeout = '10s'")
                        await cursor.execute("set local lock_timeout = '5s'")
                        await cursor.execute("select set_config('app.user_id', %s, true)", (self.user_id,))
                        await cursor.execute("select trip_private.verify_backend(%s)", (self.settings.backend_key,))
                        await cursor.execute(query, params)
                        return await cursor.fetchall() if cursor.description else []
        except passthrough:
            raise
        except (DatabaseError, PoolTimeout) as exc:
            tag = getattr(getattr(exc, "diag", None), "message_primary", "")
            errors = {
                "TRIP_NOT_FOUND": (404, "Conversation not found"),
                "TRIP_LIMIT": (429, "Usage limit reached. Please try again later."),
                "TRIP_BUSY": (409, "A trip request is already running. Please wait before retrying."),
                "TRIP_CONFLICT": (409, "This request ID was already used for a different message."),
                "TRIP_CAPACITY": (503, "The planner is busy. Please try again shortly."),
                "TRIP_STALE": (409, "This request has expired. Please retry."),
                "TRIP_INVALID": (403, "Verify your email or contact support if your account is unavailable."),
            }
            code, message = errors.get(tag, (503, "Database request failed. Please try again."))
            raise HTTPException(code, message, headers={"Retry-After": "60"} if code in (429, 503) else None) from None

    async def rpc(self, name: str, **params):
        functions = {
            "trip_begin_request": ("begin_request", ("p_request_id", "p_conversation_id", "p_question")),
            "trip_finish_request": ("finish_request", ("p_request_id", "p_attempt_id", "p_answer")),
            "trip_fail_request": ("fail_request", ("p_request_id", "p_attempt_id")),
            "trip_delete_conversation": ("delete_conversation", ("p_conversation_id",)),
        }
        function, names = functions[name]
        # Function names are an internal allowlist; all user values are bound parameters.
        placeholders = ",".join(["%s"] * (len(names) + 1))
        rows = await self.execute(f"select trip_private.{function}({placeholders}) as result",
            (self.settings.backend_key, *(params[key] for key in names)))
        return rows[0]["result"]

    async def finish(self, request_id: str, attempt_id: str, answer: str, trip_map: dict | None):
        """Store the answer with its map; before migration 002 is applied, store the answer alone."""
        try:
            rows = await self.execute("select trip_private.finish_request(%s,%s,%s,%s,%s::jsonb) as result",
                (self.settings.backend_key, request_id, attempt_id, answer,
                 json.dumps(trip_map) if trip_map else None), passthrough=(UndefinedFunction,))
            return rows[0]["result"]
        except UndefinedFunction:
            logger.warning("trip_map_not_stored reason=migration_002_missing")
            return await self.rpc("trip_finish_request", p_request_id=request_id, p_attempt_id=attempt_id, p_answer=answer)

    async def conversations(self):
        return await self.execute("select id,title,created_at,updated_at from public.trip_conversations where owner_id=%s order by updated_at desc limit 100", (self.user_id,))

    async def messages(self, conversation_id: UUID):
        rows = await self.execute("select id from public.trip_conversations where id=%s and owner_id=%s", (conversation_id, self.user_id))
        if not rows:
            raise HTTPException(404, "Conversation not found")
        rows = await self.execute("select id,role,content,created_at,request_id,to_jsonb(m)->'trip_map' as trip_map "
            "from public.trip_messages m where conversation_id=%s and owner_id=%s order by sequence desc limit 100", (conversation_id, self.user_id))
        return list(reversed(rows))

    async def delete(self, conversation_id: UUID):
        return await self.rpc("trip_delete_conversation", p_conversation_id=str(conversation_id))

    async def pending(self, conversation_id: UUID):
        await self.messages(conversation_id)
        rows = await self.execute("select id,question,status,lease_expires_at from public.trip_requests where conversation_id=%s and owner_id=%s order by updated_at desc limit 1", (conversation_id, self.user_id))
        return rows[0] if rows and rows[0]["status"] != "completed" else None
