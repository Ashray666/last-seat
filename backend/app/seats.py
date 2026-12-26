"""Holding, letting go of and booking a seat.

There is no "is this seat free?" question anywhere in this file. By the time an answer arrives, it can be wrong.
Instead, CLAIM tries to take the seat, and PostgreSQL says whether it worked.
"""

import random
import secrets
from collections.abc import Iterable
from datetime import timedelta
from uuid import UUID, uuid4

import asyncpg

# Theatres skip the letter I, because on a ticket it looks like a 1
ROWS = {"A": 8, "B": 9, "C": 10, "D": 10, "E": 11, "F": 11, "G": 12, "H": 12, "J": 13, "K": 13, "L": 14, "M": 14}
ALL = [f"{row}{number}" for row, count in ROWS.items() for number in range(1, count + 1)]

HOLD = timedelta(minutes=2)
MOST = 6
MINE = {"held": "yours", "sold": "booked"}  # what a buyer sees instead, on their own seats
LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # without the ones that look like another

# If the seat has no row, this adds one. If it has one, the row changes hands only if it's a hold that has run out.
# In every other case nothing comes back, and somebody else has the seat.
CLAIM = """
    INSERT INTO tickets (show_id, seat, buyer, status, held_until)
    VALUES ($1, $2, $3, 'held', now() + $4)
    ON CONFLICT (show_id, seat) DO UPDATE
        SET buyer = excluded.buyer, held_until = excluded.held_until
        WHERE tickets.status = 'held' AND tickets.held_until <= now()
    RETURNING seat, buyer, status, held_until
"""


class HoldExpired(Exception):
    """At least one of the seats isn't this buyer's any more."""


class TooMany(Exception):
    """This buyer has as many seats as one buyer can have."""


async def tonight(pool: asyncpg.Pool) -> int:
    """The show of today. Whoever asks first makes it, with some seats sold in advance to buyers who don't exist."""
    today = "(now() AT TIME ZONE 'Asia/Kolkata')::date"
    show = await pool.fetchval(f"SELECT id FROM shows WHERE day = {today}")
    if show is not None:
        return show
    async with pool.acquire() as conn, conn.transaction():
        show = await conn.fetchval(f"INSERT INTO shows (day) VALUES ({today}) ON CONFLICT (day) DO NOTHING RETURNING id")
        if show is not None:
            await conn.executemany(
                "INSERT INTO tickets (show_id, seat, buyer, status, held_until, reference) VALUES ($1, $2, $3, 'sold', now(), 'ADVANCE')",
                [(show, seat, uuid4()) for seat in _sold_in_advance(show)],
            )
            await conn.execute(f"DELETE FROM shows WHERE day < {today} - 7")
            return show
    return await pool.fetchval(f"SELECT id FROM shows WHERE day = {today}")


def _sold_in_advance(show: int) -> set[str]:
    """Friends sit together, so seats go in groups of one to four."""
    rng = random.Random(show)
    sold: set[str] = set()
    while len(sold) < 84:
        row = rng.choice(list(ROWS))
        first = rng.randint(1, ROWS[row])
        sold |= {f"{row}{n}" for n in range(first, min(first + rng.randint(1, 4), ROWS[row] + 1))}
    return sold


async def claim(conn, show: int, seat: str, buyer: UUID):
    """The one statement that decides who gets a seat. The race on the front page runs it too."""
    return await conn.fetchrow(CLAIM, show, seat, buyer, HOLD)


async def hold(pool: asyncpg.Pool, show: int, seat: str, buyer: UUID):
    """Returns the hold, or None if somebody else was first."""
    async with pool.acquire() as conn, conn.transaction():
        # One buyer's own requests wait for each other. Otherwise, seven at once could each count six.
        await conn.execute("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", str(buyer))
        already = await conn.fetchrow(
            "SELECT seat, buyer, status, held_until FROM tickets"
            " WHERE show_id = $1 AND seat = $2 AND buyer = $3 AND status = 'held' AND held_until > now()",
            show, seat, buyer,
        )
        if already:
            return already
        have = await conn.fetchval(
            "SELECT count(*) FROM tickets WHERE show_id = $1 AND buyer = $2 AND (status = 'sold' OR held_until > now())", show, buyer
        )
        if have >= MOST:
            raise TooMany
        return await claim(conn, show, seat, buyer)


async def release(pool: asyncpg.Pool, show: int, seat: str, buyer: UUID) -> bool:
    gone = await pool.fetchval(
        "DELETE FROM tickets WHERE show_id = $1 AND seat = $2 AND buyer = $3 AND status = 'held' RETURNING seat", show, seat, buyer
    )
    return gone is not None


async def book(pool: asyncpg.Pool, show: int, buyer: UUID, wanted: Iterable[str]) -> dict:
    """Sells all of the seats, or none of them."""
    wanted = set(wanted)
    async with pool.acquire() as conn, conn.transaction():
        reference = "".join(secrets.choice(LETTERS) for _ in range(6))
        sold = await conn.fetch(
            "UPDATE tickets SET status = 'sold', reference = $4"
            " WHERE show_id = $1 AND buyer = $2 AND seat = ANY($3) AND status = 'held' AND held_until > now()"
            " RETURNING seat",
            show, buyer, list(wanted), reference,
        )
        if wanted and len(sold) == len(wanted):
            return {"reference": reference, "seats": in_order(wanted)}
        for booking in await bookings(conn, show, buyer):
            if set(booking["seats"]) == wanted:
                return booking  # it was booked already, and the first answer got lost
        raise HoldExpired  # leaving the transaction this way undoes the UPDATE


async def bookings(conn, show: int, buyer: UUID) -> list[dict]:
    rows = await conn.fetch(
        "SELECT reference, array_agg(seat) AS seats FROM tickets"
        " WHERE show_id = $1 AND buyer = $2 AND status = 'sold' GROUP BY reference ORDER BY reference",
        show, buyer,
    )
    return [{"reference": r["reference"], "seats": in_order(r["seats"])} for r in rows]


async def house(pool: asyncpg.Pool, show: int, buyer: UUID) -> dict:
    """Every seat, the way this buyer sees it. Nobody finds out who has the others."""
    rows = await pool.fetch(
        "SELECT seat, status, buyer = $2 AS mine, ceil(extract(epoch FROM held_until - now()))::int AS seconds_left FROM tickets"
        " WHERE show_id = $1 AND (status = 'sold' OR held_until > now())",
        show, buyer,
    )
    states = dict.fromkeys(ALL, "free")
    states |= {r["seat"]: MINE[r["status"]] if r["mine"] else r["status"] for r in rows}
    return {
        "seats": states,
        "holds": {r["seat"]: r["seconds_left"] for r in rows if states[r["seat"]] == "yours"},
        "bookings": await bookings(pool, show, buyer),
    }


def in_order(some: Iterable[str]) -> list[str]:
    return sorted(some, key=ALL.index)
