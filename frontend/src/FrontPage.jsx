import { useEffect, useRef, useState } from "react";
import { raceTotals, runRace } from "./api.js";
import { everySeat } from "./layout.js";

const STEPS = [
  { state: "free", title: "Free", text: "Nobody wants it yet, so the database has nothing to say about it. There’s no row." },
  { state: "held", title: "Held", text: "Somebody picked it, and has two minutes to book. When the time runs out, the next buyer simply takes over the row. Nothing has to clean up." },
  { state: "sold", title: "Sold", text: "Now it has a reference, and the time doesn’t matter any more. This row stays." },
];
const DEMO = Object.fromEntries(STEPS.map(({ state }) => [state, everySeat("sold", { M1: state, M4: "free", L2: "free", L5: "free", K3: "free", M8: "free" })]));
const FULL = everySeat("sold", { F7: "free" });

export function FrontPage({ house, world, setScene, setDemo, link }) {
  const page = useRef(null);
  const theatre = useRef(world);
  theatre.current = world;
  const [step, setStep] = useState(0);
  const [here, setHere] = useState("open");
  const free = house && Object.values(house.seats).filter((s) => s === "free").length;

  // Which part of the page is on the screen decides where the visitor stands
  useEffect(() => {
    const look = () => {
      const parts = [...page.current.querySelectorAll("[data-scene]")];
      const part = parts.findLast((p) => p.getBoundingClientRect().top < innerHeight * 0.55) ?? parts[0];
      const scene = part.dataset.scene;
      setScene(scene), setHere(scene);
      theatre.current?.setDrift((part.querySelector(".stage") ?? part).getBoundingClientRect().top / innerHeight, scene);
      if (scene === "states") {
        const r = part.getBoundingClientRect(), way = Math.min(1, Math.max(0, -r.top / (r.height - innerHeight)));
        const now = Math.min(2, Math.floor(way * 3));
        setStep(now);
        setDemo(DEMO[STEPS[now].state]);
      } else setDemo(scene === "race" ? FULL : null);
    };
    look();
    addEventListener("scroll", look, { passive: true });
    addEventListener("resize", look);
    return () => (removeEventListener("scroll", look), removeEventListener("resize", look));
  }, [world]);

  return (
    <main ref={page}>
      <section className="open" data-scene="open">
        <h1>Every seat sells once.</h1>
        <p className="text">Two people can want the same seat in the same second. In this small theatre, only one of them gets it.</p>
        <p className="row">
          <a className="main" {...link("/book")}>Choose a seat</a>
          <span className="live">{house ? <><b>{free}</b> of 137 are free right now</> : "Opening the doors…"}</span>
        </p>
      </section>

      <section className="states" data-scene="states">
        <div className="stage">
          <h2>A seat folds down when somebody takes it.</h2>
          <ol>
            {STEPS.map(({ state, title, text }, i) => (
              <li key={state} className={i === step ? "now" : ""} aria-current={i === step}>
                <h3>{title}</h3>
                <p className="text">{text}</p>
              </li>
            ))}
          </ol>
          <Row state={STEPS[step].state} />
        </div>
      </section>

      <Race world={world} here={here === "race"} />

      <section className="statement" data-scene="statement">
        <h2>It never asks if a seat is free.</h2>
        <p className="text">By the time an answer arrives, it can be wrong. So the app tries to take the seat, and PostgreSQL says whether that worked. It’s one statement, and nobody can get in between.</p>
        <pre><code>
          <b>INSERT INTO</b> tickets (show, seat, buyer, status, held_until){"\n"}
          <b>VALUES</b> (…, <i>'F7'</i>, <i>you</i>, <i>'held'</i>, <i>in two minutes</i>){"\n"}
          <b>ON CONFLICT</b> (show, seat) <b>DO UPDATE</b>{"\n"}
          {"    "}<b>SET</b> buyer = <i>you</i>, held_until = <i>in two minutes</i>{"\n"}
          {"    "}<b>WHERE</b> status = <i>'held'</i> <b>AND</b> held_until {"<="} <i>now</i>
        </code></pre>
        <p className="text">If the seat has no row, you get it. If it has one, you get it only when that was a hold that ran out. Otherwise nothing comes back, and somebody else was first.</p>
      </section>

      <section className="proof" data-scene="proof">
        <h2>A thousand attempts to sell it twice.</h2>
        <dl>
          <div><dt>Sold once</dt><dd>In each of 1,000 races with 500 buyers.</dd></div>
          <div><dt>Sold 32 times</dt><dd>In a typical race that checks first and sells second.</dd></div>
          <div><dt>6 of 6 bugs</dt><dd>Put into the code on purpose, and all found by the tests.</dd></div>
        </dl>
        <p className="row">
          <a className="main" {...link("/book")}>Choose a seat</a>
          <a className="plain" href="https://github.com/Ashray666/last-seat">Read the code</a>
        </p>
        <footer><a href="https://github.com/Ashray666">Ashray Kiran</a>. Made with React, FastAPI and PostgreSQL.</footer>
      </section>
    </main>
  );
}

/** What the database knows about seat M1 */
function Row({ state }) {
  const cells = { free: null, held: ["M1", "held", "19:42:10", "none"], sold: ["M1", "sold", "19:42:10", "K7RW2M"] }[state];
  return (
    <table className="record">
      <caption>In the database</caption>
      <thead><tr><th>seat</th><th>status</th><th>held until</th><th>reference</th></tr></thead>
      <tbody><tr>{cells ? cells.map((c, i) => <td key={i}>{c}</td>) : <td colSpan={4}>No row</td>}</tr></tbody>
    </table>
  );
}

function Race({ world, here }) {
  const [rule, setRule] = useState(true);
  const [phase, setPhase] = useState("ready"); // ready, asking, flying, over
  const [result, setResult] = useState(null);
  const [tally, setTally] = useState({ sold: 0, refused: 0 });
  const [totals, setTotals] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => void raceTotals().then(setTotals, () => {}), []);

  const reset = (next) => {
    if (phase === "asking" || phase === "flying") return;
    setRule(next), setPhase("ready"), setResult(null), setTally({ sold: 0, refused: 0 }), setError("");
    world?.clearRace(), world?.setSeats(FULL);
  };

  // The tickets are swept up when the visitor moves on, because the seats in the other parts are real
  useEffect(() => {
    if (!here && phase === "over") setPhase("ready"), setResult(null), world?.clearRace();
  }, [here, phase]);

  const start = async () => {
    world?.clearRace(), world?.setSeats(FULL);
    setPhase("asking"), setResult(null), setError(""), setTally({ sold: 0, refused: 0 });
    try {
      const answer = await runRace(rule);
      setResult(answer);
      if (rule) raceTotals().then(setTotals, () => {});
      if (!world) return setTally({ sold: answer.sold, refused: 500 - answer.sold }), setPhase("over");
      setPhase("flying");
      world.race(answer, (t) => (setTally(t), t.sold + t.refused === 500 && setPhase("over")));
    } catch (e) {
      setError(e.message), setPhase("ready");
    }
  };

  const first = result && result.buyers.reduce((a, b) => (b.won && (!a || b.ms < a.ms) ? b : a), null);
  const busy = phase === "asking" || phase === "flying";

  return (
    <section className="race" data-scene="race">
      <div className="stage">
        <h2>One seat left. <br />500 people want it.</h2>
        <fieldset disabled={busy}>
          <legend>How it’s sold</legend>
          <label><input type="radio" checked={rule} onChange={() => reset(true)} /> This app: the database decides</label>
          <label><input type="radio" checked={!rule} onChange={() => reset(false)} /> A common mistake: check, then sell</label>
        </fieldset>
        <button className="main" onClick={start} disabled={busy}>{phase === "asking" ? "They’re on their way…" : phase === "over" ? "Send 500 more" : "Send 500 buyers"}</button>

        <div className="score" aria-live="polite">
          {phase === "ready" && !error && <p className="text">{rule ? "The server sends 500 real requests to the database, all for seat F7." : "The code checks that the seat is free, and then sells it. That sounds right, and it works as long as nobody else is buying."}</p>}
          {error && <p className="text">{error}.</p>}
          {(phase === "flying" || phase === "over") && (
            <>
              <p className="count">Sold <b>{tally.sold === 1 ? "once" : tally.sold ? `${tally.sold} times` : "…"}</b></p>
              <p className="text">
                {phase === "flying" ? `${tally.refused} refused` : rule
                  ? `Buyer ${first.number} was first, after ${ms(first.ms)}. The other 499 were told no, and all of it took ${ms(result.ms)}.`
                  : result.sold === 1 ? "That was luck: the first ticket was written before anybody else had looked. Send them again. This bug is hard to find because it sometimes hides."
                  : `${result.sold} buyers checked before the first ticket was written. They all saw a free seat, and they all bought it.`}
              </p>
            </>
          )}
        </div>
        {totals?.races > 0 && <p className="totals"><b>{totals.sold_twice}</b> seats sold twice in {totals.races.toLocaleString("en")} {totals.races === 1 ? "race" : "races"} on this page, when the database decides.</p>}
      </div>
    </section>
  );
}

const ms = (n) => `${n < 10 ? n.toFixed(1) : Math.round(n)} ms`;
