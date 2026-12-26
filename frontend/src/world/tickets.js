// Five hundred paper tickets fly at one seat, in the order in which the database answered them.
// Whoever got the seat lands on it. The others bounce off and flutter down onto the seats around it.
import * as THREE from "three";
import { INDEX, SEATS } from "../layout.js";
import { canvasTexture } from "./texture.js";

const MOST = 500;
const FLIGHT = 0.8, FALL = 1.1; // seconds
export const SHOW = 4.2; // the whole race, however fast it really was

export function makeTickets(scene) {
  const mesh = new THREE.InstancedMesh(ticketShape(), new THREE.MeshStandardMaterial({ map: print(), roughness: 0.85, side: THREE.DoubleSide, emissive: "#f3b8ab", emissiveIntensity: 0.07 }), MOST);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.count = 0;
  scene.add(mesh);

  const seat = SEATS[INDEX.F7];
  // The neighbours stay empty, so that nobody counts their tickets too
  const around = SEATS.filter((s) => s.row >= 2 && s.row <= 7 && !(s.row === seat.row && Math.abs(s.number - seat.number) < 2));
  let flights = [], clock = 0, tell = null, open = null, told = 0;
  const m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), spin = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);

  function plan({ buyers }) {
    const slowest = Math.max(...buyers.map((b) => b.ms));
    let landed = 0;
    return buyers.map((buyer) => {
      const from = new THREE.Vector3(seat.x + spread(5), seat.y + 2.4 + spread(2.6), seat.z + 7.5 + spread(2));
      const hit = new THREE.Vector3(seat.x + spread(0.42), seat.y + 0.62 + spread(0.4), seat.z + 0.42);
      return {
        won: buyer.won, from, hit,
        rest: buyer.won ? onTheSeat(landed++) : besideIt(),
        axis: new THREE.Vector3(spread(1), spread(1), spread(1)).normalize(),
        turns: 5 + Math.random() * 7,
        leaves: 0.15 + (buyer.ms / slowest) * SHOW,
        lift: 0.15 + Math.random() * 0.45,
      };
    });
  }

  const spread = (size) => (Math.random() - 0.5) * size;
  const flat = (yaw, tilt = 0.12) => new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2 + spread(tilt), spread(tilt), yaw, "YXZ"));

  function onTheSeat(n) {
    if (!n) return { p: new THREE.Vector3(seat.x, seat.y + 0.578, seat.z + 0.27), q: flat(0.25, 0) };
    // A heap: the later ones lie higher in the middle, and slide down at the sides
    const way = Math.random() * 7, out = Math.sqrt(Math.random()) * 0.17;
    return { p: new THREE.Vector3(seat.x + Math.cos(way) * out, seat.y + 0.58 + n * 0.0042 * (1 - out / 0.2), seat.z + 0.26 + Math.sin(way) * out * 0.9), q: flat(spread(6), 0.3) };
  }
  function besideIt() {
    // Nearer seats are likelier
    let s;
    do s = around[Math.floor(Math.random() * around.length)];
    while (Math.random() > Math.exp(-(((s.x - seat.x) / 2.1) ** 2) - ((s.z - seat.z) / 2.6) ** 2));
    const cushion = s.row !== seat.row && Math.random() < 0.6;
    return cushion
      ? { p: new THREE.Vector3(s.x + spread(0.34), s.y + 0.565 + Math.random() * 0.02, s.z + 0.26 + spread(0.26)), q: flat(spread(6)) }
      : { p: new THREE.Vector3(s.x + spread(0.5), s.y + 0.012 + Math.random() * 0.012, s.z + 0.52 + spread(0.2)), q: flat(spread(6), 0.05) };
  }

  /** Where a ticket is at a moment. Returns 0 before the flight, 1 in the air, 2 when it lies still. */
  function pose(flight, time) {
    let t = time - flight.leaves;
    if (t <= 0) return 0;
    if (t < FLIGHT) {
      const k = t / FLIGHT;
      p.lerpVectors(flight.from, flight.won ? flight.rest.p : flight.hit, k ** 1.4);
      p.y += 0.5 * Math.sin(Math.PI * k);
      q.setFromAxisAngle(flight.axis, k * flight.turns);
      if (flight.won) q.slerp(flight.rest.q, k ** 6);
      return 1;
    }
    t -= FLIGHT;
    if (flight.won || t >= FALL) return p.copy(flight.rest.p), q.copy(flight.rest.q), 2;
    const k = t / FALL, down = k * k;
    p.lerpVectors(flight.hit, flight.rest.p, k);
    p.y = THREE.MathUtils.lerp(flight.hit.y, flight.rest.p.y, down) + flight.lift * 4 * k * (1 - k);
    q.copy(flight.rest.q).multiply(spin.setFromAxisAngle(flight.axis, (1 - k) ** 1.3 * flight.turns));
    return 1;
  }

  function draw() {
    let shown = 0, sold = 0, refused = 0, flying = false;
    for (const flight of flights) {
      // The seat folds down just before the first ticket gets there, so that it has something to land on
      if (flight.won && open && clock > flight.leaves + FLIGHT - 0.4) open(), (open = null);
      const state = pose(flight, clock);
      if (!state) { flying = true; continue; }
      mesh.setMatrixAt(shown++, m.compose(p, q, one));
      if (state === 1) flying = true;
      if (clock - flight.leaves >= FLIGHT) flight.won ? sold++ : refused++;
    }
    mesh.count = shown;
    mesh.instanceMatrix.needsUpdate = true;
    if (sold + refused !== told) tell?.({ sold, refused }), (told = sold + refused);
    return flying;
  }

  let busy = false;
  return {
    /** Calls `onOpen` when the seat has to fold down, and `onTally` with how many were sold and refused, each time that changes */
    throw(result, onOpen, onTally, still) {
      flights = plan(result);
      open = onOpen;
      tell = onTally;
      told = 0;
      clock = still ? 99 : 0;
      busy = draw();
    },
    clear() { flights = []; told = 0; tell = open = null; mesh.count = 0; busy = false; },
    move(dt) {
      if (!busy) return false;
      clock += dt;
      busy = draw();
      return true;
    },
  };
}

function ticketShape() {
  const w = 0.105, h = 0.052, r = 0.014;
  const s = new THREE.Shape();
  // The corners are bitten out, like on the ones from a roll
  s.moveTo(-w + r, -h).lineTo(w - r, -h).absarc(w, -h, r, Math.PI, Math.PI / 2, true).lineTo(w, h - r).absarc(w, h, r, -Math.PI / 2, Math.PI, true)
    .lineTo(-w + r, h).absarc(-w, h, r, 0, -Math.PI / 2, true).lineTo(-w, -h + r).absarc(-w, -h, r, Math.PI / 2, 0, true);
  const g = new THREE.ShapeGeometry(s, 5);
  const at = g.attributes.position;
  g.setAttribute("uv", new THREE.Float32BufferAttribute(Array.from({ length: at.count }, (_, i) => [(at.getX(i) / w + 1) / 2, (at.getY(i) / h + 1) / 2]).flat(), 2));
  return g;
}

const print = () =>
  canvasTexture(512, 256, (c) => {
    c.fillStyle = "#f3b8ab";
    c.fillRect(0, 0, 512, 256);
    c.strokeStyle = c.fillStyle = "#0d4636";
    c.lineWidth = 5;
    c.strokeRect(34, 34, 444, 188);
    c.textAlign = "center";
    c.font = "800 118px 'Besley Variable'";
    c.fillText("F7", 330, 170);
    c.font = "700 34px 'Libre Franklin Variable'";
    c.fillText("ROW", 122, 104);
    c.fillText("AND SEAT", 122, 148);
    c.fillStyle = "#b52a1a";
    c.fillText("№", 122, 194);
  });
