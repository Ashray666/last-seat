import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { PITCH, ROWS, SEATS } from "./layout.js";

test("the page and the server agree on the seats", () => {
  const python = readFileSync(new URL("../../backend/app/seats.py", import.meta.url), "utf8");
  const rows = JSON.parse(python.match(/^ROWS = (\{.*\})$/m)[1]);
  assert.deepEqual(ROWS, rows);
  assert.equal(SEATS.length, 137);
  assert.equal(new Set(SEATS.map((s) => s.id)).size, 137);
});

test("nobody sits on somebody else's lap", () => {
  for (const a of SEATS)
    for (const b of SEATS) if (a !== b) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > PITCH * 0.98, `${a.id} and ${b.id}`);
});
