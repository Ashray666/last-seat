// Where the visitor stands in each part of the page.
import { INDEX, SEATS } from "./layout.js";

const all = SEATS.map((s) => s.id);
const near = (id, [x, y, z]) => { const s = SEATS[INDEX[id]]; return { eye: [s.x + x, s.y + y, s.z + z], look: [s.x, s.y + 0.6, s.z] }; };

/** `tall` is for phones, where the words are above or below the picture and not beside it */
export const scenes = (tall) => ({
  open: { eye: [7.4, 2.1, 2.2], look: [-1, 1.9, -10], show: all, within: tall ? [-0.04, 0.38, 1.5, 0.87] : [0.16, 0.2, 1.02, 0.98] },
  // At the end of the last row, so that there's nothing behind the words
  states: { ...near("M1", [-2.5, 1.0, 3.3]), show: ["M1", "M2"], within: tall ? [0.1, 0.62, 0.98, 0.97] : [0.54, 0.2, 0.96, 0.84] },
  race: { ...near("F7", [-0.7, 3.3, 4.6]), show: ["F6", "F7", "F8"], within: tall ? [0.04, 0.36, 0.96, 0.7] : [0.5, 0.26, 0.94, 0.8], dim: 1 },
  statement: { eye: [-9, 9.5, 3], look: [0.6, 1.2, -11], show: all, within: tall ? [-0.1, 0.06, 1.3, 0.42] : [0.57, 0.1, 1.14, 0.96] },
  proof: tall
    ? { eye: [10, 5, 0], look: [-1, 1.5, -11], show: all, within: [-0.3, 0.06, 1, 0.38] }
    : { eye: [7, 13.5, -25], look: [0, 1.5, -10], show: all, within: [0.57, 0.24, 1.16, 1.1] },
  // From far away with a long lens, so that the last row isn't smaller than the first
  book: { eye: [0, 27.2, 29.2], look: [0, 1.8, -11.5], show: all, within: tall ? [0.04, 0.145, 0.96, 0.7] : [0.04, 0.11, 0.64, 0.97] },
});
