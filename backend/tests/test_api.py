"""What the page sees."""

import asyncio
from uuid import uuid4

import pytest

pytestmark = pytest.mark.asyncio


def me():
    return {"X-Buyer": str(uuid4())}


async def free_seat(api, buyer):
    house = (await api.get("/api/house", headers=buyer)).json()
    return next(seat for seat, state in house["seats"].items() if state == "free")


async def test_the_house_has_137_seats_and_some_are_sold(api):
    house = (await api.get("/api/house", headers=me())).json()
    states = list(house["seats"].values())
    assert len(states) == 137
    assert set(states) == {"free", "sold"}


async def test_opening_the_house_twice_at_once_makes_one_show(api, pool):
    await asyncio.gather(*(api.get("/api/house", headers=me()) for _ in range(20)))
    assert await pool.fetchval("SELECT count(*) FROM shows") == 1


async def test_hold_then_book(api):
    buyer = me()
    seat = await free_seat(api, buyer)
    held = await api.post("/api/holds", json={"seat": seat}, headers=buyer)
    assert held.status_code == 201
    assert 0 < held.json()["seconds_left"] <= 120
    house = (await api.get("/api/house", headers=buyer)).json()
    assert house["seats"][seat] == "yours"
    booking = await api.post("/api/bookings", json={"seats": [seat]}, headers=buyer)
    assert booking.status_code == 201
    assert booking.json()["seats"] == [seat]
    house = (await api.get("/api/house", headers=buyer)).json()
    assert house["seats"][seat] == "booked"
    assert house["bookings"] == [booking.json()]
    assert (await api.get("/api/house", headers=me())).json()["seats"][seat] == "sold"


async def test_others_see_a_hold_but_not_whose_it_is(api):
    buyer = me()
    seat = await free_seat(api, buyer)
    await api.post("/api/holds", json={"seat": seat}, headers=buyer)
    house = await api.get("/api/house", headers=me())
    assert house.json()["seats"][seat] == "held"
    assert house.json()["bookings"] == []
    assert buyer["X-Buyer"] not in house.text


async def test_an_expired_hold_looks_free(api, pool):
    buyer = me()
    seat = await free_seat(api, buyer)
    await api.post("/api/holds", json={"seat": seat}, headers=buyer)
    await pool.execute("UPDATE tickets SET held_until = now() - interval '1 second' WHERE seat = $1 AND status = 'held'", seat)
    assert (await api.get("/api/house", headers=buyer)).json()["seats"][seat] == "free"


async def test_too_late_is_409(api):
    seat = await free_seat(api, me())
    answers = await asyncio.gather(*(api.post("/api/holds", json={"seat": seat}, headers=me()) for _ in range(60)))
    codes = [a.status_code for a in answers]
    assert codes.count(201) == 1
    assert codes.count(409) == 59


async def test_letting_go(api):
    buyer = me()
    seat = await free_seat(api, buyer)
    await api.post("/api/holds", json={"seat": seat}, headers=buyer)
    assert (await api.delete(f"/api/holds/{seat}", headers=buyer)).status_code == 204
    assert (await api.get("/api/house", headers=buyer)).json()["seats"][seat] == "free"


async def test_a_seat_that_isnt_there(api):
    for seat in ("I1", "A9", "Z99", "'; DROP TABLE tickets; --"):
        assert (await api.post("/api/holds", json={"seat": seat}, headers=me())).status_code == 404


async def test_a_buyer_has_to_say_who_they_are(api):
    assert (await api.post("/api/holds", json={"seat": "A1"})).status_code == 422
    assert (await api.post("/api/holds", json={"seat": "A1"}, headers={"X-Buyer": "me"})).status_code == 422


async def test_booking_nothing_is_409(api):
    assert (await api.post("/api/bookings", json={"seats": ["A1"]}, headers=me())).status_code == 409


async def test_the_race(api):
    result = (await api.post("/api/race", json={"rule": True})).json()
    assert result["sold"] == 1
    assert (await api.get("/api/race")).json()["races"] == 1
