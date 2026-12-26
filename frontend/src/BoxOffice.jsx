// Where you book. The seats are drawn by the 3D theatre, and a real button lies over each of them.
import { useEffect, useMemo, useRef, useState } from "react";
import { isTall } from "./Stage.jsx";
import { placesOf } from "./camera.js";
import { INDEX, ROWS, SEATS } from "./layout.js";
import { scenes } from "./scenes.js";

const SAY = { free: "free", held: "somebody is holding it", sold: "sold", yours: "yours for now", booked: "booked by you" };

export function BoxOffice({ house, message, waiting, pick, book, world }) {
  const [booked, setBooked] = useState(null);
  const holds = Object.keys(house?.holds ?? {}).sort((a, b) => INDEX[a] - INDEX[b]);
  const left = useCountdown(house);
  const free = house && Object.values(house.seats).filter((s) => s === "free").length;

  // On a phone the seats scroll with the page
  useEffect(() => {
    const drift = () => world?.setDrift(isTall() ? -scrollY / innerHeight : 0, "book");
    drift();
    addEventListener("scroll", drift, { passive: true });
    return () => removeEventListener("scroll", drift);
  }, [world]);

  return (
    <main className="office">
      <Plan seats={house?.seats} waiting={waiting} pick={(seat) => (setBooked(null), pick(seat))} />
      <aside>
        <h1>{booked && !holds.length ? "Booked." : "Choose your seats"}</h1>
        <ul className="key" aria-label="What the seats mean">
          <li className="free">Free</li>
          <li className="yours">Yours</li>
          <li className="held">Held</li>
          <li className="sold">Sold</li>
        </ul>

        <div className="choice" aria-live="polite">
          {holds.length > 0 ? (
            <>
              <p className="big">{holds.join(", ")}</p>
              <p>{holds.length > 1 ? "They’re" : "It’s"} yours for another <b className="time">{left}</b>. After that, somebody else can have {holds.length > 1 ? "them" : "it"}.</p>
              <button className="main" disabled={waiting === "all"} onClick={async () => setBooked(await book())}>
                Book {holds.length === 1 ? "this seat" : `these ${holds.length} seats`}
              </button>
            </>
          ) : booked ? (
            <p>{booked.seats.join(" and ")} {booked.seats.length > 1 ? "are" : "is"} yours tonight. However many people try now, nobody else can have {booked.seats.length > 1 ? "them" : "it"}.</p>
          ) : (
            <p>{house ? <>Pick a seat with a number on it. {free} of them are free tonight, and you can have up to six.</> : "Opening the doors…"}</p>
          )}
          {message && <p className="oops">{message}.</p>}
        </div>

        {house?.bookings.map((b) => <Ticket key={b.reference} {...b} fresh={b.reference === booked?.reference} />)}
        <p className="note">There’s no real show and nothing to pay. Some seats are sold in advance to buyers who don’t exist, and every night the house is empty again.</p>
      </aside>
    </main>
  );
}

function Ticket({ reference, seats, fresh }) {
  return (
    <div className={`ticket${fresh ? " fresh" : ""}`}>
      <p>{seats.length > 1 ? "Seats" : "Seat"}<b>{seats.join(" ")}</b></p>
      <p>Reference<b className="red">{reference}</b></p>
    </div>
  );
}

/** One button for each seat. Arrow keys move between them, so that Tab doesn't have to pass 137 seats. */
function Plan({ seats, waiting, pick }) {
  const box = useRef(null);
  const [places, setPlaces] = useState([]);
  const [current, setCurrent] = useState(INDEX.F6);

  useEffect(() => {
    const measure = () => {
      const { clientWidth: w, clientHeight: h } = document.querySelector("canvas");
      setPlaces(placesOf(scenes(isTall()).book, w / h).map(([x, y]) => [x * w, y * h]));
    };
    measure();
    addEventListener("resize", measure);
    return () => removeEventListener("resize", measure);
  }, []);

  // As wide as the space between two neighbours, but never too small for a thumb
  const size = useMemo(() => (places.length ? SEATS.map((s, i) => { const j = s.number > 1 ? i - 1 : i + 1; return Math.abs(places[i][0] - places[j][0]); }) : []), [places]);

  const move = (e) => {
    const s = SEATS[current];
    const step = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [1, 0], ArrowDown: [-1, 0] }[e.key];
    if (!step) return;
    e.preventDefault();
    const near = SEATS.map((t, i) => [t, i]).filter(([t]) => t.row === s.row + step[0] && (step[0] || t.number === s.number + step[1]));
    if (!near.length) return;
    const [, next] = near.reduce((a, b) => (Math.abs(b[0].angle - s.angle) < Math.abs(a[0].angle - s.angle) ? b : a));
    setCurrent(next);
    box.current.children[next].focus();
  };

  return (
    <div className="plan" ref={box} role="group" aria-label="Seats, from the front row A to the back row M. Use the arrow keys" onKeyDown={move}>
      {places.map(([x, y], i) => {
        const { id, letter, number } = SEATS[i], state = seats?.[id] ?? "sold";
        return (
          <button
            key={id} className={`${state}${waiting === id ? " wait" : ""}`} style={{ left: x, top: y, width: size[i], height: size[i] * 1.38 }}
            tabIndex={i === current ? 0 : -1} aria-label={`Row ${letter}, seat ${number}, ${seats ? SAY[state] : "not known yet"}`} aria-pressed={state === "yours"} title={id}
            aria-disabled={state !== "free" && state !== "yours"} onClick={() => (setCurrent(i), pick(id))}
          >
            <span>{number}</span>
          </button>
        );
      })}
      {places.map(([x, y], i) => {
        const { id, letter, number } = SEATS[i], side = number === 1 ? -1 : number === ROWS[letter] ? 1 : 0;
        return side !== 0 && <i key={`end-${id}`} aria-hidden="true" style={{ left: x + side * size[i] * (isTall() ? 0.84 : 1.05), top: y }}>{letter}</i>;
      })}
      {places.length > 0 && <i className="front" aria-hidden="true" style={{ left: (places[0][0] + places[7][0]) / 2, top: places[0][1] + size[0] * 1.5 }}>Stage</i>}
    </div>
  );
}

/** The time that's left for the seat that runs out first */
function useCountdown(house) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, []);
  const times = Object.values(house?.holds ?? {});
  if (!times.length) return "";
  const left = Math.max(0, Math.ceil(Math.min(...times) - Math.max(0, now - house.at) / 1000));
  return `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
}
