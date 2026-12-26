import { useCallback, useEffect, useMemo, useState } from "react";
import { BoxOffice } from "./BoxOffice.jsx";
import { FrontPage } from "./FrontPage.jsx";
import { Stage } from "./Stage.jsx";
import { useHouse } from "./useHouse.js";

export function App() {
  const [path, setPath] = useState(location.pathname);
  const [scene, setScene] = useState(path === "/book" ? "book" : "open");
  const [demo, setDemo] = useState(null); // seats that a part of the front page shows instead of the real ones
  const [world, setWorld] = useState(undefined); // undefined: not yet, null: no 3D here
  const box = useHouse();

  const go = useCallback((to) => {
    history.pushState(null, "", to);
    setPath(to);
    scrollTo({ top: 0, behavior: "instant" });
  }, []);
  useEffect(() => {
    const back = () => setPath(location.pathname);
    addEventListener("popstate", back);
    return () => removeEventListener("popstate", back);
  }, []);

  const booking = path === "/book";
  useEffect(() => {
    document.title = booking ? "Choose your seats · Last Seat" : "Last Seat";
    if (booking) setScene("book"), setDemo(null);
  }, [booking]);

  const link = (to) => ({ href: to, onClick: (e) => { if (!e.metaKey && !e.ctrlKey) e.preventDefault(), go(to); } });
  const seats = useMemo(() => demo ?? box.house?.seats, [demo, box.house]);

  return (
    <>
      <Stage scene={scene} seats={seats} onReady={setWorld} onSeat={scene === "open" ? (seat) => { if (seat) { if (box.house?.seats[seat] === "free") box.pick(seat); go("/book"); } } : null} />
      <header>
        <a {...link("/")}>Last Seat</a>
        <nav>
          {booking ? <a {...link("/")}>How it works</a> : <a {...link("/book")}>Book</a>}
          <a href="https://github.com/Ashray666/last-seat">Code</a>
        </nav>
      </header>
      {booking ? <BoxOffice {...box} world={world} /> : <FrontPage house={box.house} world={world} setScene={setScene} setDemo={setDemo} link={link} />}
    </>
  );
}
