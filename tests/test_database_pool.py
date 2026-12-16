"""The pool must survive the database closing idle connections. Uses a tiny stand-in for Postgres, so no container is needed."""
import asyncio
import struct
import time
import unittest

from main import connection_pool


def message(kind, body=b""):
    return kind + struct.pack("!I", len(body) + 4) + body


class FakePostgres:
    """Accepts any login and answers every query with an empty result."""
    def __init__(self):
        self.clients, self.accepted = set(), 0

    async def serve(self, reader, writer):
        self.clients.add(writer)
        self.accepted += 1
        ready = message(b"Z", b"I")
        try:
            size = struct.unpack("!I", await reader.readexactly(4))[0]
            await reader.readexactly(size - 4)
            writer.write(message(b"R", struct.pack("!I", 0)) + message(b"S", b"client_encoding\0UTF8\0") + ready)
            while True:
                kind = await reader.readexactly(1)
                size = struct.unpack("!I", await reader.readexactly(4))[0]
                body = await reader.readexactly(size - 4)
                if kind == b"Q":
                    writer.write((message(b"I") if body == b"\0" else message(b"C", b"SELECT 0\0")) + ready)
                elif kind == b"X":
                    return
        except (asyncio.IncompleteReadError, ConnectionError):
            pass
        finally:
            self.clients.discard(writer)
            writer.close()

    async def sleep(self):
        """Close every connection, as Neon does when the database goes to sleep."""
        for writer in list(self.clients):
            writer.close()
        await asyncio.sleep(0.2)


async def scenario(test):
    database = FakePostgres()
    server = await asyncio.start_server(database.serve, "127.0.0.1", 0)
    port = server.sockets[0].getsockname()[1]
    url = f"postgresql://test:test@127.0.0.1:{port}/test?sslmode=disable&gssencmode=disable"

    async def query(pool, hold=0.0):
        async with pool.connection() as connection:
            await connection.execute("select 1")
            await asyncio.sleep(hold)

    try:
        async with connection_pool(url) as pool:
            await asyncio.gather(*(query(pool, 0.3) for _ in range(5)))
            test.assertEqual(database.accepted, 5)

            await query(pool)
            test.assertEqual(database.accepted, 5, "working connections are reused")

            await database.sleep()
            started = time.monotonic()
            await query(pool)
            test.assertLess(time.monotonic() - started, 5, "dead connections must not be retried one by one")
            await asyncio.gather(*(query(pool) for _ in range(5)))
    finally:
        server.close()


class IdleConnectionTests(unittest.TestCase):
    def test_first_request_works_after_the_database_closed_idle_connections(self):
        # Async psycopg cannot use the default Windows event loop.
        with asyncio.Runner(loop_factory=asyncio.SelectorEventLoop) as runner:
            runner.run(scenario(self))


if __name__ == "__main__":
    unittest.main()
