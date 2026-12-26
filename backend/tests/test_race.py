"""The race on the front page: the same rush twice, with the rule and without it."""

import asyncio
from uuid import uuid4

import pytest

from app import race

pytestmark = pytest.mark.asyncio


async def test_with_the_rule_one_buyer_wins(pool):
    result = await race.run(pool, buyers=500, rule=True)
    assert result["sold"] == 1
    assert len(result["buyers"]) == 500
    assert sum(b["won"] for b in result["buyers"]) == 1


class LooksFirst:
    """A connection that doesn't write before both buyers have looked."""

    def __init__(self, conn, both_looked):
        self.conn, self.both_looked = conn, both_looked

    async def fetchval(self, *query):
        return await self.conn.fetchval(*query)

    async def execute(self, *query):
        await self.both_looked.wait()
        return await self.conn.execute(*query)


async def test_without_the_rule_two_buyers_who_looked_both_get_the_seat(pool):
    # A whole race can go well by luck, so this one puts the two buyers in the unlucky order
    both_looked, number = asyncio.Barrier(2), uuid4()
    async with pool.acquire() as one, pool.acquire() as two, asyncio.timeout(5):
        won = await asyncio.gather(*(race._look_then_write(LooksFirst(conn, both_looked), number, uuid4()) for conn in (one, two)))
    assert won == [True, True]


async def test_without_the_rule_the_count_is_what_the_buyers_were_told(pool):
    result = await race.run(pool, buyers=500, rule=False)
    assert len(result["buyers"]) == 500
    assert result["sold"] == sum(b["won"] for b in result["buyers"]) >= 1


async def test_a_race_leaves_nothing_behind_but_its_result(pool):
    await race.run(pool, buyers=50, rule=True)
    await race.run(pool, buyers=50, rule=False)
    assert await pool.fetchval("SELECT count(*) FROM tickets") == 0
    assert await pool.fetchval("SELECT count(*) FROM unruled_tickets") == 0
    assert await pool.fetchval("SELECT count(*) FROM races") == 2


async def test_one_race_at_a_time(pool):
    results = await asyncio.gather(*(race.run(pool, buyers=200, rule=True) for _ in range(3)), return_exceptions=True)
    assert any(isinstance(r, race.AlreadyRunning) for r in results)
    assert all(isinstance(r, (dict, race.AlreadyRunning)) for r in results)


async def test_the_totals_add_up(pool):
    for _ in range(3):
        await race.run(pool, buyers=50, rule=True)
    assert await race.totals(pool) == {"races": 3, "buyers": 150, "sold_twice": 0}
