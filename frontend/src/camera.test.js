import assert from "node:assert/strict";
import { test } from "node:test";
import { PerspectiveCamera, Vector3 } from "three";
import { frameOf, placesOf } from "./camera.js";
import { SEATS } from "./layout.js";
import { scenes } from "./scenes.js";

for (const [name, aspect, tall] of [["a laptop", 1.67, false], ["a phone", 0.46, true]]) {
  test(`on ${name}, every seat is on the screen, and big enough to press`, () => {
    const width = tall ? 390 : 1440;
    const places = placesOf(scenes(tall).book, aspect);
    for (const [x, y] of places) assert.ok(x > 0 && x < 1 && y > 0.1 && y < 1);
    SEATS.forEach((s, i) => s.number > 1 && assert.ok((places[i][0] - places[i - 1][0]) * width >= 24, s.id));
  });

  test(`on ${name}, the buttons lie where the 3D library draws the seats`, () => {
    const view = scenes(tall).book, { fov, shift } = frameOf(view, aspect);
    const camera = new PerspectiveCamera(fov, aspect);
    camera.position.set(...view.eye);
    camera.lookAt(...view.look);
    camera.updateMatrixWorld();
    placesOf(view, aspect).forEach(([x, y], i) => {
      const p = new Vector3(SEATS[i].x, SEATS[i].y + 0.66, SEATS[i].z + 0.1).project(camera);
      assert.ok(Math.abs((p.x + 1) / 2 + shift[0] - x) < 1e-6 && Math.abs((1 - p.y) / 2 + shift[1] - y) < 1e-6);
    });
  });
}
