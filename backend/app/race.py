"""Five hundred buyers want the same seat at the same moment.

With the rule, they go through the same statement as everybody else in the app.
Without it, they do what looks right and isn't: look whether the seat is free, then take it.
"""

import asyncio
import time
from uuid import UUID, uuid4

import asyncpg

from . import seats

DOORS = 32  # so many buyers talk to the database at the same time, and the others wait behind them
SEAT = "F7"


class AlreadyRunning(Exception):
    """One race at a time, so that the database has room for people who are booking."""


async def _look_then_write(conn, race: UUID, buyer: UUID) -> bool:
    taken = await conn.fetchval("SELECT count(*) FROM unruled_tickets WHERE race = $1 AND seat = $2", race, SEAT)
    if taken:
        return False
    # Right here is the bug. Everybody who looked before the first ticket was written is still on their way in.
    await conn.execute("INSERT INTO unruled_tickets (race, seat, buyer) VALUES ($1, $2, $3)", race, SEAT, buyer)
    return True


async def run(pool: asyncpg.Pool, buyers: int, rule: bool) -> dict:
    async with pool.acquire() as conn, conn.transaction():
        if not await conn.fetchval("SELECT pg_try_advisory_xact_lock(2)"):
            raise AlreadyRunning

        race, results, waiting = uuid4(), [], iter(range(1, buyers + 1))
        show = await pool.fetchval("INSERT INTO shows DEFAULT VALUES RETURNING id")
        ready = asyncio.Barrier(DOORS)
        start = 0.0

        async def door() -> None:
            nonlocal start
            async with pool.acquire() as own:
                await own.execute("SELECT 1")
                await ready.wait()
                start = start or time.perf_counter()
                for number in waiting:
                    if rule:
                        won = await seats.claim(own, show, SEAT, uuid4()) is not None
                    else:
                        won = await _look_then_write(own, race, uuid4())
                    results.append({"number": number, "ms": round((time.perf_counter() - start) * 1000, 2), "won": won})

        try:
            async with asyncio.TaskGroup() as group:
                for _ in range(DOORS):
                    group.create_task(door())
            # Not counted from what the buyers were told, but from what the database has
            sold = await pool.fetchval(
                "SELECT (SELECT count(*) FROM tickets WHERE show_id = $1) + (SELECT count(*) FROM unruled_tickets WHERE race = $2)", show, race
            )
            ms = max(r["ms"] for r in results)
            await pool.execute("INSERT INTO races (rule, buyers, sold, ms) VALUES ($1, $2, $3, $4)", rule, buyers, sold, ms)
        finally:
            await pool.execute("DELETE FROM shows WHERE id = $1", show)
            await pool.execute("DELETE FROM unruled_tickets WHERE race = $1", race)
    return {"rule": rule, "sold": sold, "ms": ms, "buyers": results}


async def totals(pool: asyncpg.Pool) -> dict:
    """Every race that anybody ran with the rule. The last number should stay at zero."""
    return dict(await pool.fetchrow(
        "SELECT count(*) AS races, coalesce(sum(buyers), 0)::int AS buyers, count(*) FILTER (WHERE sold <> 1) AS sold_twice FROM races WHERE rule"
    ))
