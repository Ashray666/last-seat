// The theatre. React tells it what the seats are and where the visitor is on the page; it only draws.
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { frameOf } from "../camera.js";
import { INDEX, LETTERS, PITCH, ROWS, SEATS, floor, radius, reach } from "../layout.js";
import { DOWN, HALF, HINGE, UP, parts } from "./seat.js";
import { canvasTexture } from "./texture.js";
import { makeTickets } from "./tickets.js";

const LIGHT = new THREE.Color("#e3a99c");
const DARK = new THREE.Color("#0c1f1a");
const ANGLE = { free: UP, held: HALF, yours: -1.32, sold: DOWN, booked: DOWN };
const CREAM = new THREE.Color("#f7e2d0"), GREEN = new THREE.Color("#0a4433"), RED = new THREE.Color("#b3291a"), DULL = new THREE.Color("#a8695c"), VELVET = new THREE.Color("#8f1d10");

export function createWorld(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false;

  const scene = new THREE.Scene();
  scene.background = LIGHT.clone();
  scene.fog = new THREE.Fog(LIGHT.clone(), 20, 44);
  const camera = new THREE.PerspectiveCamera(30, 1, 0.3, 110);

  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

  /* ---------- Light ---------- */
  const sky = new THREE.HemisphereLight("#ffe9e0", "#a04a40", 1);
  const key = new THREE.DirectionalLight("#fff1e0", 2.6);
  key.position.set(-7, 13, -0.5);
  key.target.position.set(0, 1.4, -11);
  key.castShadow = true;
  key.shadow.mapSize.set(4096, 4096);
  key.shadow.radius = 5;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.025;
  Object.assign(key.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 34 });
  const last = SEATS[INDEX.F7];
  const spot = new THREE.SpotLight("#ffe9cf", 0, 16, 0.25, 0.6, 1.6);
  spot.position.set(last.x - 0.9, last.y + 6.2, last.z + 3.4);
  spot.target.position.set(last.x, last.y + 0.55, last.z + 0.1);
  spot.castShadow = true;
  spot.shadow.mapSize.set(1024, 1024);
  spot.shadow.bias = -0.0006;
  spot.shadow.normalBias = 0.02;
  scene.add(sky, key, key.target, spot, spot.target);

  /* ---------- Materials ---------- */
  const velvet = (color, sheen) => new THREE.MeshPhysicalMaterial({ color, vertexColors: true, roughness: 0.9, sheen: 0.55, sheenRoughness: 0.38, sheenColor: sheen, bumpMap: nap(), bumpScale: 0.35 });
  const green = velvet("#fff", "#2f7d63");
  const cream = new THREE.MeshStandardMaterial({ color: "#fff", roughness: 0.45 });
  const wood = new THREE.MeshStandardMaterial({ color: "#7c3524", roughness: 0.38 });
  const iron = new THREE.MeshStandardMaterial({ color: "#10291f", roughness: 0.45, metalness: 0.4 });
  const plaster = new THREE.MeshStandardMaterial({ color: "#d9a298", vertexColors: true, roughness: 1 });

  /* ---------- The house ---------- */
  const shape = parts();
  const many = (geometry, material, count) => {
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  };
  const stands = SEATS.map((s) => new THREE.Matrix4().makeRotationY(-s.angle).setPosition(s.x, s.y, s.z));
  const back = many(shape.back, green, SEATS.length);
  const shell = many(shape.shell, wood, SEATS.length);
  const pan = many(shape.pan, green, SEATS.length);
  const plate = many(shape.plate, cream, SEATS.length);
  const number = many(shape.number, numbers(shape.number), SEATS.length);
  number.castShadow = false;
  stands.forEach((m, i) => (back.setMatrixAt(i, m), shell.setMatrixAt(i, m)));

  const ends = LETTERS.flatMap((letter, row) => Array.from({ length: ROWS[letter] + 1 }, (_, i) => [row, ((i - ROWS[letter] / 2) * PITCH) / radius(row)]));
  const arm = many(shape.arm, wood, ends.length);
  const leg = many(shape.leg, iron, ends.length);
  ends.forEach(([row, a], i) => {
    const m = new THREE.Matrix4().makeRotationY(-a).setPosition(Math.sin(a) * radius(row), floor(row), -Math.cos(a) * radius(row));
    arm.setMatrixAt(i, m);
    leg.setMatrixAt(i, m);
  });
  LETTERS.forEach((letter, row) => scene.add(step(row, plaster), rowSign(letter, row)));
  const ground = new THREE.Mesh(new THREE.CircleGeometry(60, 48).rotateX(-Math.PI / 2), plaster.clone());
  ground.material.vertexColors = false;
  ground.position.y = -0.02;
  ground.receiveShadow = true;
  scene.add(ground);

  const tickets = makeTickets(scene);

  /* ---------- Seats that move ---------- */
  const angle = new Float32Array(SEATS.length).fill(UP);
  const speed = new Float32Array(SEATS.length);
  const goal = new Float32Array(SEATS.length).fill(UP);
  const turn = new THREE.Matrix4(), whole = new THREE.Matrix4();
  function poseSeat(i) {
    turn.makeRotationX(angle[i]).setPosition(HINGE);
    whole.multiplyMatrices(stands[i], turn);
    pan.setMatrixAt(i, whole);
    plate.setMatrixAt(i, whole);
    number.setMatrixAt(i, whole);
  }
  SEATS.forEach((_, i) => poseSeat(i));

  /** A spring, so that a seat swings a little when it lands */
  function swing(dt) {
    let moving = false;
    for (let i = 0; i < SEATS.length; i++) {
      const off = goal[i] - angle[i];
      if (Math.abs(off) < 0.002 && Math.abs(speed[i]) < 0.01) continue;
      speed[i] += (off * 90 - speed[i] * 11) * dt;
      angle[i] = Math.min(angle[i] + speed[i] * dt, DOWN + 0.02);
      poseSeat(i);
      moving = true;
    }
    if (moving) for (const mesh of [pan, plate, number]) mesh.instanceMatrix.needsUpdate = true;
    return moving;
  }

  /* ---------- What React can ask for ---------- */
  const eye = new THREE.Vector3(0, 3, 6), look = new THREE.Vector3(0, 1.5, -10);
  let view = { eye: eye.clone(), look: look.clone(), fov: 30, shift: [0, 0], dim: 0 };
  let dim = 0, shift = [0, 0], drift = 0, part = "", needed = true, shadows = true, still = false, frame = 0, before = 0, count = 0, wasMoving = false;

  const api = {
    /** states: { A1: "free", ... } */
    setSeats(states, { now = false } = {}) {
      SEATS.forEach((seat, i) => {
        const state = states[seat.id] ?? "free";
        goal[i] = ANGLE[state];
        plate.setColorAt(i, state === "yours" ? RED : state === "held" ? DULL : CREAM);
        number.setColorAt(i, state === "yours" ? CREAM : state === "held" ? DULL : GREEN);
        for (const mesh of [back, pan]) mesh.setColorAt(i, state === "booked" ? VELVET : GREEN);
        if (now || still) (angle[i] = goal[i]), (speed[i] = 0), poseSeat(i);
      });
      if (now || still) for (const mesh of [pan, plate, number]) mesh.instanceMatrix.needsUpdate = true;
      for (const mesh of [plate, number, back, pan]) mesh.instanceColor.needsUpdate = true;
      needed = shadows = true;
    },
    /** `look` gives the direction, and the seats in `show` have to fit into `within` (left, top, right, bottom, from 0 to 1) */
    setView(next, { now = false } = {}) {
      view = { eye: new THREE.Vector3(...next.eye), look: new THREE.Vector3(...next.look), dim: next.dim ?? 0, ...frameOf(next, camera.aspect) };
      if (now || still) arrive(1);
      needed = true;
    },
    /** The picture scrolls with the words. When another part of the page begins, it carries on from where it is. */
    setDrift(next, name) {
      if (name !== part && !still) shift[1] += drift - next;
      if (next !== drift) needed = true;
      part = name;
      drift = next;
    },
    setSize(width, height, ratio) {
      renderer.setPixelRatio(ratio);
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      needed = true;
    },
    setStill(value) { still = value; },
    race(result, onTally) {
      needed = shadows = true;
      const open = () => {
        goal[INDEX.F7] = DOWN;
        if (still) angle[INDEX.F7] = DOWN - 0.01;
      };
      tickets.throw(result, open, onTally, still);
    },
    clearRace: () => ((needed = shadows = true), tickets.clear()),
    seatAt(x, y) {
      const ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2(x, y), camera);
      const hit = ray.intersectObjects([plate, pan, back])[0];
      return hit ? SEATS[hit.instanceId].id : null;
    },
    /** For the buttons that lie over the seats: the middle of every seat, from 0 to 1 */
    render: () => draw(performance.now(), true),
    dispose() { cancelAnimationFrame(frame); renderer.dispose(); },
    drawn: () => renderer.info.render.triangles,
    camera,
  };

  function arrive(k) {
    eye.lerp(view.eye, k);
    look.lerp(view.look, k);
    camera.fov += (view.fov - camera.fov) * k;
    shift = shift.map((s, i) => s + (view.shift[i] - s) * k);
    dim += (view.dim - dim) * k;
    camera.position.copy(eye);
    camera.lookAt(look);
    // Moves the picture sideways without turning it, to leave room for the words
    const w = 1000 * camera.aspect;
    camera.setViewOffset(w, 1000, -shift[0] * w, -(shift[1] + drift) * 1000, w, 1000);
    const lit = 1 - dim;
    scene.background.lerpColors(LIGHT, DARK, dim);
    scene.fog.color.copy(scene.background);
    const away = eye.distanceTo(look);
    scene.fog.near = away + 6 - dim;
    scene.fog.far = away + 34 - 18 * dim;
    sky.intensity = 0.04 + 0.9 * lit ** 2;
    key.intensity = 2.5 * lit ** 2;
    scene.environmentIntensity = 0.03 + 0.27 * lit ** 2;
    spot.intensity = 190 * dim ** 3;
    return Math.max(eye.distanceTo(view.eye), look.distanceTo(view.look), Math.abs(dim - view.dim), Math.abs(shift[1] - view.shift[1])) > 0.002;
  }

  function draw(time, always) {
    const dt = Math.min((time - before) / 1000, 0.1);
    before = time;
    const travelling = arrive(1 - Math.exp(-dt * 5));
    let swinging = false;
    for (let left = dt; left > 0; left -= 1 / 60) swinging = swing(Math.min(left, 1 / 60)); // in small steps, or the springs get wild
    const flying = tickets.move(dt);
    // Shadows cost as much as the picture, so while things move they're drawn every second time
    if (shadows || ((swinging || flying) && ++count % 2)) renderer.shadowMap.needsUpdate = true;
    shadows = (swinging || flying) !== wasMoving;
    wasMoving = swinging || flying;
    key.shadow.autoUpdate = dim < 0.97;
    spot.shadow.autoUpdate = dim > 0.03;
    const busy = travelling || swinging || flying;
    if (needed || busy || always) renderer.render(scene, camera);
    needed = false;
    if (busy) keepUp(dt);
  }
  /** On a slow computer, a picture with fewer dots is better than one that stutters */
  let slow = 0;
  function keepUp(dt) {
    slow = dt > 1 / 38 ? slow + 1 : Math.max(0, slow - 1);
    if (slow < 25 || renderer.getPixelRatio() <= 0.8) return;
    slow = 0;
    renderer.setPixelRatio(renderer.getPixelRatio() * 0.8);
    needed = true;
  }

  const loop = (time) => ((frame = requestAnimationFrame(loop)), document.hidden || draw(time));
  arrive(1);
  if (!window.STILL_FRAMES) frame = requestAnimationFrame(loop);
  return api;
}

/* ---------- Things that are drawn once ---------- */

/** The step that a row stands on: a piece of a ring */
function step(row, material) {
  const inner = radius(row) - 0.5 + 0.0, outer = radius(row) + 0.54, a = reach(row);
  const ring = new THREE.Shape();
  ring.absarc(0, 0, outer, Math.PI / 2 - a, Math.PI / 2 + a, false);
  ring.absarc(0, 0, inner, Math.PI / 2 + a, Math.PI / 2 - a, true);
  const height = floor(row) + 0.12;
  const shape = new THREE.ExtrudeGeometry(ring, { depth: height - 0.012, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2, curveSegments: 64 });
  shadeWalls(shape, height);
  const mesh = new THREE.Mesh(shape, material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = -0.12;
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/** Less light reaches the foot of a wall, so it's painted darker there */
function shadeWalls(shape, height) {
  const { position, normal } = shape.attributes;
  const light = Array.from({ length: position.count }, (_, i) => (Math.abs(normal.getZ(i)) > 0.7 ? 1 : 0.72 + 0.28 * Math.min(1, position.getZ(i) / height)));
  shape.setAttribute("color", new THREE.Float32BufferAttribute(light.flatMap((l) => [l, l, l]), 3));
}

/** The letter of the row, on the outside of its first and last leg */
function rowSign(letter, row) {
  const map = canvasTexture(256, 256, (c) => {
    c.fillStyle = "#f7e2d0";
    c.font = "800 210px 'Besley Variable'";
    c.textAlign = "center";
    c.fillText(letter, 128, 200);
  });
  const material = new THREE.MeshStandardMaterial({ map, transparent: true, roughness: 0.6 });
  const group = new THREE.Group();
  for (const side of [-1, 1]) {
    const end = new THREE.Group(), a = (side * (ROWS[letter] / 2) * PITCH) / radius(row);
    end.position.set(Math.sin(a) * radius(row), floor(row), -Math.cos(a) * radius(row));
    end.rotation.y = -a;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.21, 0.21), material);
    sign.position.set(side * 0.0165, 0.5, 0.09);
    sign.rotation.y = (side * Math.PI) / 2;
    sign.receiveShadow = true;
    group.add(end.add(sign));
  }
  return group;
}

/** One picture with the numbers 1 to 14, and every seat shows its own part of it */
function numbers(geometry) {
  const map = canvasTexture(1024, 1024, (c) => {
    c.fillStyle = "#fff";
    c.font = "800 190px 'Besley Variable'";
    c.textAlign = "center";
    for (let n = 1; n <= 14; n++) c.fillText(n, (((n - 1) % 4) + 0.5) * 256, (Math.floor((n - 1) / 4) + 0.5) * 256 + 68);
  });
  geometry.setAttribute("cell", new THREE.InstancedBufferAttribute(new Float32Array(SEATS.flatMap((s) => [((s.number - 1) % 4) / 4, 0.75 - Math.floor((s.number - 1) / 4) / 4])), 2));
  const material = new THREE.MeshStandardMaterial({ map, transparent: true, roughness: 0.6, depthWrite: false });
  material.onBeforeCompile = (s) => {
    s.vertexShader = "attribute vec2 cell;\n" + s.vertexShader.replace("#include <uv_vertex>", "#include <uv_vertex>\nvMapUv = uv * 0.25 + cell;");
  };
  return material;
}

/** The short hairs of the velvet, as little bumps */
function nap() {
  const map = canvasTexture(256, 256, (c) => {
    const image = c.createImageData(256, 256);
    for (let i = 0; i < image.data.length; i += 4) image.data.set([...Array(3).fill(100 + Math.random() * 110), 255], i);
    c.putImageData(image, 0, 0);
  });
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(3, 3);
  map.colorSpace = THREE.NoColorSpace;
  return map;
}
