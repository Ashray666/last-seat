"""The API. Each route checks what came in, calls one function, and turns the outcome into a status code."""

from datetime import UTC, datetime
from typing import Annotated
from uuid import UUID

import asyncpg
from fastapi import Depends, FastAPI, Header, HTTPException, Response
from pydantic import BaseModel, Field

from . import db, race, seats

app = FastAPI(title="Last Seat", docs_url="/api/docs", openapi_url="/api/openapi.json", redoc_url=None)

Pool = Annotated[asyncpg.Pool, Depends(db.open_pool)]
# There are no accounts. The browser makes up a number once, and it works like the stub of a cloakroom ticket.
Buyer = Annotated[UUID, Header(alias="X-Buyer")]


class HoldRequest(BaseModel):
    seat: str


class BookingRequest(BaseModel):
    seats: list[str] = Field(min_length=1, max_length=seats.MOST)


class RaceRequest(BaseModel):
    rule: bool


def real(seat: str) -> str:
    if seat not in seats.ALL:
        raise HTTPException(404, "There's no such seat")
    return seat


@app.get("/api/house")
async def house(pool: Pool, buyer: Buyer):
    return await seats.house(pool, await seats.tonight(pool), buyer)


@app.post("/api/holds", status_code=201)
async def hold(wish: HoldRequest, pool: Pool, buyer: Buyer):
    seat = real(wish.seat)
    try:
        held = await seats.hold(pool, await seats.tonight(pool), seat, buyer)
    except seats.TooMany:
        raise HTTPException(422, f"{seats.MOST} seats is the most for one person")
    if held is None:
        raise HTTPException(409, f"Somebody else just took {seat}")
    return {"seat": seat, "seconds_left": round((held["held_until"] - datetime.now(UTC)).total_seconds())}


@app.delete("/api/holds/{seat}", status_code=204)
async def release(seat: str, pool: Pool, buyer: Buyer):
    await seats.release(pool, await seats.tonight(pool), real(seat), buyer)
    return Response(status_code=204)


@app.post("/api/bookings", status_code=201)
async def book(wish: BookingRequest, pool: Pool, buyer: Buyer):
    try:
        return await seats.book(pool, await seats.tonight(pool), buyer, map(real, wish.seats))
    except seats.HoldExpired:
        raise HTTPException(409, "Your two minutes ran out, so nothing was booked")


@app.post("/api/race")
async def start_race(wish: RaceRequest, pool: Pool):
    try:
        return await race.run(pool, buyers=500, rule=wish.rule)
    except race.AlreadyRunning:
        raise HTTPException(429, "Somebody else's race is on. Try again in a second", headers={"Retry-After": "1"})


@app.get("/api/race")
async def race_totals(pool: Pool):
    return await race.totals(pool)
