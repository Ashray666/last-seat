// Where every seat stands, in metres. The stage is at 0, 0, and the rows are arcs around it that climb away from it.
// The rows have to match the ones in backend/app/seats.py.

export const ROWS = { A: 8, B: 9, C: 10, D: 10, E: 11, F: 11, G: 12, H: 12, J: 13, K: 13, L: 14, M: 14 };
export const PITCH = 0.6; // from the middle of one seat to the middle of the next
export const LETTERS = Object.keys(ROWS);

const FIRST = 6.4;
const APART = 1.02;

export const radius = (row) => FIRST + APART * row;
export const floor = (row) => 0.34 * row + 0.006 * row * row;

/** Half of the angle that a row takes up, with some room at its ends */
export const reach = (row) => ((Object.values(ROWS)[row] / 2) * PITCH + 0.5) / radius(row);

export const SEATS = LETTERS.flatMap((letter, row) =>
  Array.from({ length: ROWS[letter] }, (_, i) => {
    const angle = ((i - (ROWS[letter] - 1) / 2) * PITCH) / radius(row);
    return {
      id: `${letter}${i + 1}`,
      letter,
      number: i + 1,
      row,
      angle,
      x: Math.sin(angle) * radius(row),
      y: floor(row),
      z: -Math.cos(angle) * radius(row),
    };
  }),
);

export const INDEX = Object.fromEntries(SEATS.map((seat, i) => [seat.id, i]));

/** Every seat in the same state, except for some */
export const everySeat = (state, except = {}) => ({ ...Object.fromEntries(SEATS.map((s) => [s.id, state])), ...except });
