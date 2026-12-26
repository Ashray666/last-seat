"""The connection to PostgreSQL."""

import asyncio
import os
from pathlib import Path
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

import asyncpg

SCHEMA = Path(__file__).with_name("schema.sql").read_text()
CONNECTIONS = 40

_pool: asyncpg.Pool | None = None
_opening = asyncio.Lock()


def _address() -> str:
    """Neon adds a setting to its addresses that asyncpg doesn't know."""
    parts = urlsplit(os.environ["DATABASE_URL"])
    query = [(name, value) for name, value in parse_qsl(parts.query) if name != "channel_binding"]
    return urlunsplit(parts._replace(query=urlencode(query)))


async def open_pool() -> asyncpg.Pool:
    """Connects on the first request, and makes the tables if they aren't there yet."""
    global _pool
    async with _opening:
        if _pool is None:
            # Neon puts a pooler in between, which can hand each query to another connection. So, no prepared statements.
            pool = await asyncpg.create_pool(_address(), min_size=1, max_size=CONNECTIONS, statement_cache_size=0, max_inactive_connection_lifetime=20)
            async with pool.acquire() as conn, conn.transaction():
                await conn.execute("SELECT pg_advisory_xact_lock(1)")  # two servers can wake up at the same moment
                if await conn.fetchval("SELECT to_regclass('races')") is None:
                    await conn.execute(SCHEMA)
            _pool = pool
    return _pool


def pool() -> asyncpg.Pool:
    assert _pool is not None, "Call open_pool first"
    return _pool


async def close_pool() -> None:
    global _pool
    if _pool is not None:
        await _pool.close()
        _pool = None
