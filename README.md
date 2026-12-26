# Last Seat

Seat booking for a small theatre, where two people can want the same seat in the same second and only one of them gets it. React, FastAPI and PostgreSQL.

[![tests](https://github.com/Ashray666/last-seat/actions/workflows/tests.yml/badge.svg)](https://github.com/Ashray666/last-seat/actions/workflows/tests.yml)

**[Try it live](https://last-seat-ruby.vercel.app)** · [Ashray Kiran](https://github.com/Ashray666)

[![A theatre of green seats. A seat folds down when somebody takes it. Then the lights go out, 500 paper tickets fly at the last free seat, and one of them stays on it. When the same race checks first and sells second, 32 tickets pile up on one seat](docs/demo.webp)](https://last-seat-ruby.vercel.app)

- **Book a seat.** The theatre on the page is the seat map. Every free seat shows its number, and folds down when somebody takes it.
- **Start a race.** One button sends 500 buyers after the same seat, to the real database. Then run it again the way it's often written, and watch one seat being sold 32 times.

## The problem

This looks right:

```python
if seat_is_free(seat):   # look
    sell(seat)           # then write
```

Between the two lines, somebody else can look too. Both see a free seat, and both get a ticket. It works in every test with one user, and fails on the evening when it matters.

## The solution

The app never asks whether a seat is free. It tries to take it, and PostgreSQL says whether that worked. The table has one row per seat and show, and its primary key makes a second one impossible:

```sql
INSERT INTO tickets (show_id, seat, buyer, status, held_until)
VALUES ($1, $2, $3, 'held', now() + $4)
ON CONFLICT (show_id, seat) DO UPDATE
    SET buyer = excluded.buyer, held_until = excluded.held_until
    WHERE tickets.status = 'held' AND tickets.held_until <= now()
RETURNING seat, buyer, status, held_until
```

| The seat | What happens |
|---|---|
| has no row | A row is added. You have two minutes to book |
| is held, and the time ran out | The row changes hands. You have two minutes to book |
| is held, or sold | Nothing comes back. Somebody else was first, and the API answers `409` |

It's one statement, so there's no moment in between. It also means that nothing has to clean up old holds: they simply stop counting.

## How it fits together

```mermaid
flowchart LR
    seats["Theatre<br>three.js"] --- page["Page<br>React"] -->|/api| api["API<br>FastAPI"] -->|SQL| db[("Database<br>PostgreSQL")]
```

| File | What it does |
|---|---|
| [`backend/app/schema.sql`](backend/app/schema.sql) | The four tables |
| [`backend/app/seats.py`](backend/app/seats.py) | Holding, letting go of and booking a seat |
| [`backend/app/race.py`](backend/app/race.py) | 500 buyers for one seat, with the rule and without it |
| [`backend/app/main.py`](backend/app/main.py) | The API: six routes, each a few lines long |
| [`frontend/src/useHouse.js`](frontend/src/useHouse.js) | Asks for the seats every 2.5 seconds, and sends what you click |
| [`frontend/src/BoxOffice.jsx`](frontend/src/BoxOffice.jsx) | The booking page, with a real button over each seat |
| [`frontend/src/world/`](frontend/src/world) | The theatre, drawn in code without any 3D files |

The API describes itself at [`/api/docs`](https://last-seat-ruby.vercel.app/api/docs).

### Choices, and what they cost

- **Raw SQL, no ORM.** The statement above is the whole project, so it should be easy to find and read.
- **Polling, not WebSockets.** The API runs as serverless functions, which don't keep a connection open. The price is that you see other people's seats up to 2.5 seconds late. That can't sell a seat twice, because the page only shows the state and the database decides.
- **No accounts.** The browser makes up a random number and sends it along, like the stub of a cloakroom ticket. Clear your browser's storage, and you can't show your booking any more.
- **Booking names its seats.** If one of your three holds ran out and a stranger took it, you don't get the other two by surprise. It's all of them or nothing.

## Run it yourself

You need Python 3.12, Node.js 22 or newer, and Docker for the database.

```bash
git clone https://github.com/Ashray666/last-seat
cd last-seat
docker compose up -d

cd backend
pip install -r requirements-dev.txt
export DATABASE_URL=postgresql://postgres:postgres@localhost:5432/lastseat
uvicorn app.main:app --reload
```

On Windows, write `$env:DATABASE_URL = "..."` instead of `export`. Then, in a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Open <http://localhost:5173>. The tables are made on the first request.

## How it's tested

```bash
docker compose exec postgres createdb -U postgres lastseat_test
cd backend && python -m pytest    # 38 tests
cd frontend && npm test           # 6 tests
```

The backend tests talk to a real PostgreSQL, because a fake one would agree with anything.

- **Rushes.** 200 buyers go for one seat at the same time, for a free seat and for one whose hold just ran out.
- **A busy evening.** Forty buyers hold, let go and book at random while holds run out under them. Afterwards, everybody who was told "it's yours" has to be right.
- **Bugs on purpose.** Six were put into the code, one at a time: selling over a sold seat, booking after the time ran out, booking half of the seats, more than six seats for one buyer, no primary key, and two races at once. The tests found all six.

In a run of 1,000 races with 500 buyers each, the seat was sold once every time. In 200 races that looked first and wrote second, it was sold between 21 and 32 times. 32 is how many buyers talk to the database at the same moment, and in most races all of them got through.

But that number depends on luck. On a busy computer it drops, and once, on GitHub's servers, the seat was sold a single time even without the rule. That's why this mistake is so hard to find: now and then, everything looks fine.

## What it doesn't do

- There's no real show and no payment. Some seats are sold in advance to buyers who don't exist, and a new show opens every night.
- One person can hold six seats, but nothing stops somebody from pretending to be many people.
- 500 buyers share 32 connections. It shows that the rule holds, not how many visitors the app could serve.

## Licences

[three.js](https://threejs.org) and [React](https://react.dev) have the MIT licence. Besley and Libre Franklin have the SIL Open Font License.
