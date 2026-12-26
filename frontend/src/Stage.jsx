// The canvas behind the page. It stays when the visitor moves between the front page and the box office.
import { useEffect, useRef, useState } from "react";
import { scenes } from "./scenes.js";

export const isTall = () => innerHeight > innerWidth * 0.95;

export function Stage({ scene, seats, onReady, onSeat }) {
  const canvas = useRef(null);
  const world = useRef(null);
  const wish = useRef(scene);
  const [ready, setReady] = useState(false);
  wish.current = scene;

  useEffect(() => {
    let gone = false, stop = () => {};
    (async () => {
      const [{ createWorld }] = await Promise.all([import("./world/world.js"), document.fonts.load("800 40px 'Besley Variable'"), document.fonts.load("700 40px 'Libre Franklin Variable'")]);
      if (gone) return;
      const w = createWorld(canvas.current); // throws if there's no 3D here
      const calm = matchMedia("(prefers-reduced-motion: reduce)");
      const size = () => {
        w.setSize(canvas.current.clientWidth, canvas.current.clientHeight, Math.min(devicePixelRatio, isTall() ? 2 : 1.75));
        w.setView(scenes(isTall())[wish.current], { now: true });
      };
      const still = () => w.setStill(calm.matches);
      still(), size();
      addEventListener("resize", size);
      calm.addEventListener("change", still);
      stop = () => (removeEventListener("resize", size), calm.removeEventListener("change", still), w.dispose());
      world.current = w;
      setReady(true);
      onReady(w);
    })().catch((error) => {
      console.warn("The page goes on without 3D.", error);
      document.documentElement.classList.add("flat");
      onReady(null);
    });
    return () => ((gone = true), stop());
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", scene === "race");
    world.current?.setView(scenes(isTall())[scene]);
  }, [scene, ready]);

  const first = useRef(true);
  useEffect(() => {
    if (!ready || !seats) return;
    world.current.setSeats(seats, { now: first.current });
    first.current = false;
  }, [seats, ready]);

  const at = (e) => world.current?.seatAt((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2);
  return <canvas ref={canvas} aria-hidden="true" className={ready ? "ready" : ""} onClick={(e) => onSeat?.(at(e))} onPointerMove={(e) => onSeat && e.pointerType === "mouse" && (canvas.current.style.cursor = at(e) ? "pointer" : "")} />;
}
