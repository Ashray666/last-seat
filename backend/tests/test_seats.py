"""The rules of a seat: free, held for two minutes, sold."""

import asyncio
import random
from collections import Counter
from uuid import uuid4

import pytest

from app import seats

pytestmark = pytest.mark.asyncio


async def expire(pool, seat):
    await pool.execute("UPDATE tickets SET held_until = now() - interval '1 second' WHERE seat = $1", seat)


async def test_a_free_seat_can_be_held(pool, show):
    hold = await seats.hold(pool, show, "F7", uuid4())
    assert hold is not None
    assert hold["status"] == "held"


async def test_a_held_seat_is_refused_to_somebody_else(pool, show):
    await seats.hold(pool, show, "F7", uuid4())
    assert await seats.hold(pool, show, "F7", uuid4()) is None


async def test_asking_twice_gives_the_same_hold(pool, show):
    """A phone that loses its connection sends the request again. That shouldn't cost the seat, or win more time."""
    me = uuid4()
    first = await seats.hold(pool, show, "F7", me)
    again = await seats.hold(pool, show, "F7", me)
    assert again["held_until"] == first["held_until"]


async def test_the_same_seat_in_another_show_is_another_seat(pool, show):
    tomorrow = await pool.fetchval("INSERT INTO shows (day) VALUES ('2000-01-02') RETURNING id")
    assert await seats.hold(pool, show, "F7", uuid4())
    assert await seats.hold(pool, tomorrow, "F7", uuid4())


async def test_an_expired_hold_goes_to_the_next_buyer(pool, show):
    slow, quick = uuid4(), uuid4()
    await seats.hold(pool, show, "F7", slow)
    await expire(pool, "F7")
    assert (await seats.hold(pool, show, "F7", quick))["buyer"] == quick


async def test_an_expired_hold_goes_to_only_one_of_many(pool, show):
    await seats.hold(pool, show, "F7", uuid4())
    await expire(pool, "F7")
    won = await asyncio.gather(*(seats.hold(pool, show, "F7", uuid4()) for _ in range(200)))
    assert sum(w is not None for w in won) == 1


async def test_a_sold_seat_never_expires(pool, show):
    me = uuid4()
    await seats.hold(pool, show, "F7", me)
    await seats.book(pool, show, me, ["F7"])
    await expire(pool, "F7")
    assert await seats.hold(pool, show, "F7", uuid4()) is None


async def test_letting_go_frees_the_seat(pool, show):
    me = uuid4()
    await seats.hold(pool, show, "F7", me)
    assert await seats.release(pool, show, "F7", me)
    assert await seats.hold(pool, show, "F7", uuid4())


async def test_nobody_can_let_go_of_somebody_elses_seat(pool, show):
    await seats.hold(pool, show, "F7", uuid4())
    assert not await seats.release(pool, show, "F7", uuid4())


async def test_a_sold_seat_cant_be_let_go(pool, show):
    me = uuid4()
    await seats.hold(pool, show, "F7", me)
    await seats.book(pool, show, me, ["F7"])
    assert not await seats.release(pool, show, "F7", me)


async def test_booking_sells_every_held_seat_under_one_reference(pool, show):
    me = uuid4()
    for seat in ("F7", "F8", "F9"):
        await seats.hold(pool, show, seat, me)
    booking = await seats.book(pool, show, me, ["F9", "F7", "F8"])
    assert booking["seats"] == ["F7", "F8", "F9"]
    assert await pool.fetchval("SELECT count(*) FROM tickets WHERE reference = $1", booking["reference"]) == 3


async def test_booking_is_all_or_nothing(pool, show):
    """If one of three friends would have to stand, nobody has bought a ticket."""
    me = uuid4()
    for seat in ("F7", "F8", "F9"):
        await seats.hold(pool, show, seat, me)
    await expire(pool, "F8")
    with pytest.raises(seats.HoldExpired):
        await seats.book(pool, show, me, ["F7", "F8", "F9"])
    assert await pool.fetchval("SELECT count(*) FROM tickets WHERE status = 'sold'") == 0


async def test_a_seat_lost_on_the_way_stops_the_whole_booking(pool, show):
    """F8 ran out, and a stranger took it. Selling only F7 and F9 would be a nasty surprise at the door."""
    me = uuid4()
    for seat in ("F7", "F8", "F9"):
        await seats.hold(pool, show, seat, me)
    await expire(pool, "F8")
    await seats.hold(pool, show, "F8", uuid4())
    with pytest.raises(seats.HoldExpired):
        await seats.book(pool, show, me, ["F7", "F8", "F9"])
    assert await pool.fetchval("SELECT count(*) FROM tickets WHERE status = 'sold'") == 0


async def test_booking_twice_gives_the_same_booking(pool, show):
    """The answer got lost on the way to the phone, so it asks again."""
    me = uuid4()
    await seats.hold(pool, show, "F7", me)
    first = await seats.book(pool, show, me, ["F7"])
    assert await seats.book(pool, show, me, ["F7"]) == first


async def test_booking_without_a_hold_is_refused(pool, show):
    with pytest.raises(seats.HoldExpired):
        await seats.book(pool, show, uuid4(), ["F7"])


async def test_one_buyer_can_have_six_seats_at_most(pool, show):
    me = uuid4()
    for n in range(1, 7):
        await seats.hold(pool, show, f"M{n}", me)
    with pytest.raises(seats.TooMany):
        await seats.hold(pool, show, "M7", me)


async def test_six_at_most_even_when_asked_at_the_same_moment(pool, show):
    me = uuid4()
    await asyncio.gather(*(seats.hold(pool, show, f"M{n}", me) for n in range(1, 15)), return_exceptions=True)
    assert await pool.fetchval("SELECT count(*) FROM tickets WHERE buyer = $1", me) == 6


@pytest.mark.parametrize("seat", ["F7", "A1", "M14"])
async def test_two_hundred_buyers_and_one_seat(pool, show, seat):
    won = await asyncio.gather(*(seats.hold(pool, show, seat, uuid4()) for _ in range(200)))
    assert sum(w is not None for w in won) == 1


async def test_a_busy_evening(pool, show):
    """Forty buyers do whatever they like, while holds run out under them. Whoever was told "it's yours" has to be right."""
    rng = random.Random(7)
    few = [s for s in seats.ALL if s[0] in "ABC"]
    receipts = []

    async def buyer():
        me = uuid4()
        mine = set()
        for _ in range(40):
            what = rng.random()
            try:
                if what < 0.55:
                    seat = rng.choice(few)
                    if await seats.hold(pool, show, seat, me):
                        mine.add(seat)
                elif what < 0.70:
                    seat = rng.choice(few)
                    if await seats.release(pool, show, seat, me):
                        mine.discard(seat)
                elif what < 0.85:
                    await expire(pool, rng.choice(few))
                elif mine:
                    wanted, mine = mine, set()
                    receipts.append((me, await seats.book(pool, show, me, wanted)))
            except (seats.HoldExpired, seats.TooMany):
                pass

    await asyncio.gather(*(buyer() for _ in range(40)))
    sold = Counter(seat for _, booking in receipts for seat in booking["seats"])
    assert sold and max(sold.values()) == 1
    owners = {r["seat"]: r["buyer"] for r in await pool.fetch("SELECT seat, buyer FROM tickets WHERE status = 'sold'")}
    assert owners == {seat: me for me, booking in receipts for seat in booking["seats"]}
