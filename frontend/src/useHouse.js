// The state of the house, and everything that a visitor can do with it.
import { useCallback, useEffect, useRef, useState } from "react";
import { bookSeats, getHouse, holdSeat, letGo } from "./api.js";

const EVERY = 2500; // how often it asks who has sat down since
const IDLE = 5 * 60_000; // after this long without a sign of life, it stops asking

export function useHouse() {
  const [house, setHouse] = useState(null); // { seats, holds, bookings, at }
  const [message, setMessage] = useState("");
  const [waiting, setWaiting] = useState(null); // the seat that the server is thinking about
  const changes = useRef(0);

  const refresh = useCallback(async () => {
    const before = changes.current;
    const answer = await getHouse();
    // An answer that left before the last click is old news
    if (before === changes.current) setHouse({ ...answer, at: Date.now() });
  }, []);

  useEffect(() => {
    let alive = Date.now(), timer;
    const sign = () => (alive = Date.now());
    const look = async () => {
      if (!document.hidden && Date.now() - alive < IDLE) await refresh().then(() => setMessage((m) => (m.startsWith("The box office") ? "" : m)), (e) => setMessage(e.message));
      timer = setTimeout(look, EVERY);
    };
    look();
    for (const event of ["pointermove", "keydown", "scroll", "touchstart"]) addEventListener(event, sign, { passive: true });
    return () => {
      clearTimeout(timer);
      for (const event of ["pointermove", "keydown", "scroll", "touchstart"]) removeEventListener(event, sign);
    };
  }, [refresh]);

  /** Does something on the server, then looks at the house again, whatever came out of it */
  const act = useCallback(async (what, seat) => {
    changes.current++;
    setWaiting(seat ?? "all");
    setMessage("");
    try {
      return await what();
    } catch (error) {
      setMessage(error.message);
      return null;
    } finally {
      changes.current++;
      await refresh().catch(() => {});
      setWaiting(null);
    }
  }, [refresh]);

  const pick = useCallback((seat) => {
    const state = house?.seats[seat];
    if (state === "yours") return act(() => letGo(seat), seat);
    if (state === "free") return act(() => holdSeat(seat), seat);
    if (state === "booked") return setMessage(`${seat} is yours already`);
    setMessage(state === "held" ? `Somebody is holding ${seat}. It may come free` : `${seat} is sold`);
  }, [house, act]);

  const book = useCallback(() => act(() => bookSeats(Object.keys(house.holds))), [house, act]);

  return { house, message, waiting, pick, book };
}
