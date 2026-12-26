// The parts of one tip-up seat. It stands on 0, 0, 0 and looks towards the stage, along +z.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

export const HINGE = new THREE.Vector3(0, 0.45, 0.02);
export const UP = -1.44; // the angle of the pan when nobody sits on it
export const HALF = -0.74;
export const DOWN = 0.05;

/**
 * A cushion: a square grid, pushed out into a rounded outline and blown up like a pillow, once for each side.
 * `corner` is how square it is. The surface gets darker towards its edges, where two cushions meet.
 */
function cushion(width, height, depth, { corner = 5, bulge = 0, hug = 0, flutes = 0, across = 12, up = 12, shade = () => 1 }) {
  const position = [], color = [], index = [];
  for (const side of [1, -1]) {
    const first = position.length / 3;
    for (let j = 0; j <= up; j++) {
      for (let i = 0; i <= across; i++) {
        // More points near the edges, because that's where it bends
        const even = (i / across) * 2 - 1;
        const u = flutes ? even : Math.sin(even * (Math.PI / 2)), v = Math.sin(((j / up) * 2 - 1) * (Math.PI / 2));
        const edge = Math.max(Math.abs(u), Math.abs(v));
        const out = edge ? edge / (Math.abs(u) ** corner + Math.abs(v) ** corner) ** (1 / corner) : 1;
        const x = u * out, y = v * out;
        const thick = Math.sqrt(Math.max(0, 1 - edge ** 6));
        const soft = side > 0 ? bulge * (1 - x * x) * (1 - y ** 4) : 0;
        const flute = flutes && side > 0 ? 0.016 * Math.abs(Math.cos((x * flutes * Math.PI) / 2)) ** 0.55 * (1 - edge ** 10) : 0;
        position.push((x * width) / 2, (y * height) / 2, (side * thick * depth) / 2 + soft + flute + hug * x * x);
        const crease = flutes && side > 0 ? 0.62 + 0.38 * Math.abs(Math.cos((x * flutes * Math.PI) / 2)) ** 0.4 : 1;
        const light = shade(x, y) * crease * (0.7 + 0.3 * thick);
        color.push(light, light, light);
      }
    }
    for (let j = 0; j < up; j++)
      for (let i = 0; i < across; i++) {
        const a = first + j * (across + 1) + i, b = a + 1, c = a + across + 1, d = c + 1;
        index.push(...(side > 0 ? [a, b, d, a, d, c] : [a, d, b, a, c, d]));
      }
  }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  shape.setAttribute("color", new THREE.Float32BufferAttribute(color, 3));
  shape.setAttribute("uv", new THREE.Float32BufferAttribute(position.flatMap((_, i) => (i % 3 ? [] : [position[i] * 2, position[i + 1] * 2])), 2));
  shape.setIndex(index);
  shape.computeVertexNormals();
  return shape;
}

const smooth = (a, b, x) => THREE.MathUtils.smoothstep(x, a, b);

const place = (shape, x, y, z, tilt = 0) => shape.applyMatrix4(new THREE.Matrix4().makeRotationX(tilt).setPosition(x, y, z));

export const parts = () => ({
  // In shadow at the bottom, where the pan is
  back: place(cushion(0.53, 0.63, 0.11, { corner: 4.2, bulge: 0.02, hug: 0.04, flutes: 7, across: 42, up: 14, shade: (_, y) => 0.35 + 0.65 * smooth(-0.95, -0.1, y) }), 0, 0.755, -0.05, -0.2),
  shell: place(cushion(0.56, 0.685, 0.06, { corner: 4.4, hug: 0.04, across: 22, up: 20 }), 0, 0.755, -0.098, -0.2),
  // The pan turns around its own back edge, so that edge is at 0
  pan: place(cushion(0.505, 0.48, 0.13, { corner: 5.5, bulge: 0.022, hug: 0.012, shade: (_, y) => 0.5 + 0.5 * smooth(1, 0.35, y) }).rotateX(-Math.PI / 2), 0, 0, 0.25),
  plate: place(new RoundedBoxGeometry(0.485, 0.03, 0.455, 3, 0.012), 0, -0.062, 0.255),
  number: place(new THREE.PlaneGeometry(0.36, 0.36).rotateX(Math.PI / 2), 0, -0.0785, 0.262),
  arm: place(new RoundedBoxGeometry(0.062, 0.042, 0.42, 4, 0.02), 0, 0.695, 0.14),
  leg: place(new RoundedBoxGeometry(0.03, 0.68, 0.3, 2, 0.013), 0, 0.34, 0.09),
});
