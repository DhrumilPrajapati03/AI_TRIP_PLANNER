"""Run against an isolated, disposable Postgres container, never a hosted project."""
import concurrent.futures
import json
import os
from pathlib import Path
import subprocess
import unittest


CONTAINER = os.getenv("TEST_POSTGRES_CONTAINER")
USER_A = "00000000-0000-4000-8000-000000000001"
USER_B = "00000000-0000-4000-8000-000000000002"
THREAD = "10000000-0000-4000-8000-000000000001"
REQUEST = "20000000-0000-4000-8000-000000000001"
KEY = "integration-test-backend-key-123456789"


@unittest.skipUnless(CONTAINER, "Set TEST_POSTGRES_CONTAINER to an isolated Postgres container")
class DatabaseSecurityTests(unittest.TestCase):
    @classmethod
    def sql(cls, query, user=None, check=True):
        if user:
            query = f"begin; set local role trip_app; select set_config('app.user_id','{user}',true); {query}; rollback;"
        result = subprocess.run(["docker", "exec", "-i", CONTAINER, "psql", "-X", "-qAt", "-v", "ON_ERROR_STOP=1", "-U", "postgres"],
            input=query, text=True, encoding="utf-8", capture_output=True, timeout=30)
        if check and result.returncode:
            raise AssertionError(result.stderr)
        return result

    @classmethod
    def as_user(cls, query, user=USER_A, check=True):
        # Commit successful transactions so concurrent sessions see the same state.
        sql = f"begin; set local role trip_app; select set_config('app.user_id','{user}',true); {query}; commit;"
        return cls.sql(sql, check=check)

    @classmethod
    def setUpClass(cls):
        cls.sql("""
          create role anon nologin;
          create schema neon_auth;
          create table neon_auth."user"(id uuid primary key, "emailVerified" boolean not null default false,
            banned boolean default false, "banExpires" timestamptz);
        """)
        for migration in sorted(Path("db/migrations").glob("*.sql")):
            cls.sql(migration.read_text(encoding="utf-8-sig"))
        cls.sql(f"""
          insert into neon_auth."user"(id,"emailVerified") values ('{USER_A}',true),('{USER_B}',true);
          insert into trip_private.backend_keys(key_hash) values(encode(sha256(convert_to('{KEY}','UTF8')),'hex'));
        """)

    def setUp(self):
        self.sql("truncate public.trip_messages, public.trip_requests, public.trip_conversations, trip_private.attempts cascade")

    def begin_query(self, key=KEY, question="Plan Ahmedabad", request=REQUEST, thread=THREAD):
        return f"select trip_private.begin_request('{key}','{request}','{thread}','{question}')"

    def begin(self):
        result = self.as_user(self.begin_query())
        return json.loads(result.stdout.strip().splitlines()[-1])

    def finish(self, attempt):
        return self.as_user(f"select trip_private.finish_request('{KEY}','{REQUEST}','{attempt}','Private itinerary')")

    def test_trip_map_stored_with_answer_and_replayed(self):
        attempt = self.begin()["attempt_id"]
        trip_map = '{"version": 1, "stops": [{"name": "Jaipur", "lat": 26.9, "lon": 75.8}]}'
        finished = self.as_user(f"select trip_private.finish_request('{KEY}','{REQUEST}','{attempt}','Plan','{trip_map}'::jsonb)")
        self.assertEqual(json.loads(finished.stdout.strip().splitlines()[-1])["trip_map"]["stops"][0]["name"], "Jaipur")
        rows = self.as_user("select role, trip_map->'stops'->0->>'name' from public.trip_messages order by sequence").stdout
        self.assertEqual(rows.strip().splitlines()[-2:], ["user|", "assistant|Jaipur"])
        self.assertEqual(self.begin()["trip_map"]["stops"][0]["lat"], 26.9)
        hidden = self.as_user("select trip_map from public.trip_requests", check=False)
        self.assertNotEqual(hidden.returncode, 0)
        rejected = self.as_user(f"select trip_private.finish_request('{KEY}','{REQUEST}','{attempt}','Plan','[1]'::jsonb)", check=False)
        self.assertIn("TRIP_INVALID", rejected.stderr)  # malformed maps are rejected before any lookup

    def test_legacy_finish_signature_still_works(self):
        attempt = self.begin()["attempt_id"]
        self.finish(attempt)
        self.assertEqual(self.sql("select count(*) from public.trip_messages where trip_map is null").stdout.strip(), "2")
        self.assertIsNone(self.begin()["trip_map"])

    def test_ownership_rls_and_no_direct_writes(self):
        attempt = self.begin()["attempt_id"]
        self.finish(attempt)
        for table in ("trip_conversations", "trip_messages"):
            result = self.as_user(f"select count(*) from public.{table}", USER_B)
            self.assertEqual(result.stdout.strip().splitlines()[-1], "0")
        foreign = self.as_user(self.begin_query(request="20000000-0000-4000-8000-000000000002"), USER_B, check=False)
        self.assertIn("TRIP_NOT_FOUND", foreign.stderr)
        forbidden = self.as_user("update public.trip_conversations set title='hijacked'", check=False)
        self.assertNotEqual(forbidden.returncode, 0)
        leaked = self.as_user("select * from trip_private.backend_keys", check=False)
        self.assertNotEqual(leaked.returncode, 0)

    def test_wrong_backend_key_and_anonymous_cannot_mutate(self):
        bad = self.as_user(self.begin_query(key="wrong-key"), check=False)
        self.assertIn("TRIP_INVALID", bad.stderr)
        anonymous = self.sql("set role anon; " + self.begin_query(), check=False)
        self.assertNotEqual(anonymous.returncode, 0)

    def test_atomic_completion_and_idempotent_replay(self):
        self.finish(self.begin()["attempt_id"])
        cached = self.begin()
        self.assertEqual(cached, {"status": "completed", "answer": "Private itinerary", "trip_map": None})
        counts = self.sql("select (select count(*) from public.trip_messages), (select count(*) from trip_private.attempts)").stdout.strip()
        self.assertEqual(counts, "2|1")
        conflict = self.as_user(self.begin_query(question="Different question"), check=False)
        self.assertIn("TRIP_CONFLICT", conflict.stderr)

    def test_parallel_duplicate_has_one_reservation(self):
        with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(lambda _: self.as_user(self.begin_query(), check=False), range(2)))
        self.assertEqual(sum(r.returncode == 0 for r in results), 1)
        self.assertTrue(any("TRIP_BUSY" in r.stderr for r in results))
        self.assertEqual(self.sql("select count(*) from trip_private.attempts").stdout.strip(), "1")

    def test_failed_retry_is_fenced_and_has_no_partial_messages(self):
        old = self.begin()["attempt_id"]
        self.as_user(f"select trip_private.fail_request('{KEY}','{REQUEST}','{old}')")
        new = self.begin()["attempt_id"]
        self.assertNotEqual(old, new)
        stale = self.as_user(f"select trip_private.finish_request('{KEY}','{REQUEST}','{old}','Stale answer')", check=False)
        self.assertIn("TRIP_STALE", stale.stderr)
        self.assertEqual(self.sql("select count(*) from public.trip_messages").stdout.strip(), "0")
        self.finish(new)

    def test_expired_lease_can_be_retried(self):
        old = self.begin()["attempt_id"]
        self.sql(f"update public.trip_requests set lease_expires_at=now()-interval '1 second' where id='{REQUEST}'")
        self.assertNotEqual(self.begin()["attempt_id"], old)

    def test_daily_and_minute_quotas(self):
        for count in (3, 30):
            self.sql("truncate trip_private.attempts")
            interval = "0 seconds" if count == 3 else "2 minutes"
            self.sql(f"insert into trip_private.attempts(owner_id,created_at) select '{USER_A}', now()-interval '{interval}' from generate_series(1,{count})")
            result = self.as_user(self.begin_query(), check=False)
            self.assertIn("TRIP_LIMIT", result.stderr)

    def test_delete_cascades_and_rejects_active_request(self):
        attempt = self.begin()["attempt_id"]
        query = f"select trip_private.delete_conversation('{KEY}','{THREAD}')"
        self.assertIn("TRIP_BUSY", self.as_user(query, check=False).stderr)
        self.finish(attempt)
        self.assertIn("TRIP_NOT_FOUND", self.as_user(query, USER_B, check=False).stderr)
        self.as_user(query)
        self.assertEqual(self.sql("select count(*) from public.trip_messages").stdout.strip(), "0")
        self.assertEqual(self.sql("select count(*) from public.trip_requests").stdout.strip(), "0")

    def test_global_daily_budget(self):
        self.sql(f"insert into trip_private.attempts(owner_id,created_at) select '{USER_B}', date_trunc('day',now()) from generate_series(1,500)")
        result = self.as_user(self.begin_query(), check=False)
        self.assertIn("TRIP_LIMIT", result.stderr)

    def test_readiness_requires_registered_backend_key(self):
        self.assertEqual(self.sql(f"set role trip_app; select trip_private.readiness('{KEY}')").stdout.strip(), "t")
        result = self.sql("set role trip_app; select trip_private.readiness('wrong-key')", check=False)
        self.assertIn("TRIP_INVALID", result.stderr)


if __name__ == "__main__":
    unittest.main()
