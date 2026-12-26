// What a camera sees, worked out by hand. The box office needs it to put its buttons over the seats,
// and doesn't have to wait for the 3D library, or even have one.
import { INDEX, SEATS } from "./layout.js";

const minus = (a, b) => a.map((v, i) => v - b[i]);
const dot = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0);
const cross = ([a, b, c], [d, e, f]) => [b * f - c * e, c * d - a * f, a * e - b * d];
const unit = (a) => a.map((v) => v / Math.hypot(...a));

/** Points in space, as somebody at `eye` sees them on a sheet of glass one metre away */
function onGlass(eye, look, points) {
  const ahead = unit(minus(look, eye)), right = unit(cross(ahead, [0, 1, 0])), up = cross(right, ahead);
  return points.map((p) => {
    const way = minus(p, eye), far = dot(way, ahead);
    return [dot(way, right) / far, dot(way, up) / far];
  });
}

const corners = (s) => [[-0.3, 0], [0.3, 0], [-0.3, 1.08], [0.3, 1.08]].map(([x, y]) => [s.x + x, s.y + y, s.z]);

/** How far to zoom in, and how far to move the picture, so that the seats in `show` fill the part of the screen in `within` */
export function frameOf({ eye, look, show, within: [left, top, right, bottom] }, aspect) {
  const seen = onGlass(eye, look, show.flatMap((id) => corners(SEATS[INDEX[id]])));
  const [x0, x1, y0, y1] = [0, 1].flatMap((i) => [Math.min(...seen.map((p) => p[i])), Math.max(...seen.map((p) => p[i]))]);
  const half = Math.max((x1 - x0) / (2 * (right - left) * aspect), (y1 - y0) / (2 * (bottom - top)));
  const shift = [(left + right) / 2 - (1 + (x0 + x1) / 2 / (half * aspect)) / 2, (top + bottom) / 2 - (1 - (y0 + y1) / 2 / half) / 2];
  return { half, shift, fov: (2 * Math.atan(half) * 180) / Math.PI };
}

/** Where the middle of every seat is on the screen, from 0 to 1 */
export function placesOf(view, aspect) {
  const { half, shift } = frameOf(view, aspect);
  return onGlass(view.eye, view.look, SEATS.map((s) => [s.x, s.y + 0.66, s.z + 0.1])).map(([x, y]) => [(1 + x / (half * aspect)) / 2 + shift[0], (1 - y / half) / 2 + shift[1]]);
}
