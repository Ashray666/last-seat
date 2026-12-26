"""Every test talks to a real PostgreSQL. A fake one would agree with any code, and prove nothing."""

import os

import asyncpg
import httpx
import pytest_asyncio

os.environ.setdefault("DATABASE_URL", "postgresql://postgres:postgres@localhost:5432/lastseat_test")

from app import db
from app.main import app


@pytest_asyncio.fixture
async def pool():
    await db.open_pool()
    async with db.pool().acquire() as conn:
        await conn.execute("TRUNCATE shows, tickets, races, unruled_tickets RESTART IDENTITY CASCADE")
    yield db.pool()
    await db.close_pool()


@pytest_asyncio.fixture
async def show(pool):
    """An empty house, without the seats that are sold in advance."""
    return await pool.fetchval("INSERT INTO shows (day) VALUES ('2000-01-01') RETURNING id")


@pytest_asyncio.fixture
async def api(pool):
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        yield client
