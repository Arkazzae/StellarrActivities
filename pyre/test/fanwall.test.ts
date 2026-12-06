// Pyre's own wall type: the fan wall — persistent forced air, built into
// a wall, silent in the open field.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world.ts';
import { M } from '../src/materials.ts';

const count = (w: World, k: number) => {
  let n = 0;
  for (let i = 0; i < w.kind.length; i++) if (w.kind[i] === k) n++;
  return n;
};

test('the fan stays silent in the open field', () => {
  const W = 24;
  const w = new World(W, W);
  for (let x = 0; x < W; x++) { w.set(x, M.wall); w.set((W - 1) * W + x, M.wall); }
  for (let y = 0; y < W; y++) { w.set(y * W, M.wall); w.set(y * W + W - 1, M.wall); }
  w.set(12 * W + 12, M.fanWall); // four open faces: nothing to push against
  for (let n = 0; n < 30; n++) w.step();
  assert.strictEqual(count(w, M.fanWall), 1, 'the fan endures');
  let wind = 0;
  for (const j of [12 * W + 11, 12 * W + 13, 11 * W + 12, 13 * W + 12]) {
    const a = w.air.map[j];
    wind = Math.max(wind, Math.abs(w.air.u[a]), Math.abs(w.air.v[a]));
  }
  assert.ok(wind < 0.1, `the open field stayed still (wind ${wind.toFixed(3)})`);
});

test('the fan built into the wall blows down into the room', () => {
  const W = 24;
  const w = new World(W, W);
  for (let x = 0; x < W; x++) { w.set(x, M.wall); w.set(11 * W + x, M.wall); }
  for (let y = 0; y < 12; y++) { w.set(y * W, M.wall); w.set(y * W + W - 1, M.wall); }
  w.set(0 * W + 10, M.fanWall); // mounted in the top wall: one open face, down
  w.set(3 * W + 10, M.lava, 1500); // downstream heat: the fan is fireproof
  let wind = 0;
  for (let n = 0; n < 30; n++) {
    w.step();
    const a = w.air.map[3 * W + 10];
    wind = Math.max(wind, w.air.v[a]);
  }
  assert.ok(wind > 0.3, `the fan drove a steady wind down (${wind.toFixed(2)})`);
  assert.strictEqual(count(w, M.fanWall), 1, 'and the lava could not melt it');
});

test('the fan built into the side wall shoves the sand along', () => {
  const W = 24;
  const w = new World(W, W);
  for (let x = 0; x < W; x++) { w.set(x, M.wall); w.set(11 * W + x, M.wall); }
  for (let y = 0; y < 12; y++) { w.set(y * W, M.wall); w.set(y * W + W - 1, M.wall); }
  w.set(6 * W + 0, M.fanWall); // mounted in the left wall: one open face, right
  w.set(7 * W + 3, M.rock); // the shelf
  w.set(6 * W + 3, M.sand); // the grain resting on it, in the corridor
  let shoved = false;
  for (let n = 0; n < 30 && !shoved; n++) {
    w.step();
    const at = w.kind.indexOf(M.sand);
    if (at >= 0 && w.drift[at] > 0.05) shoved = true;
  }
  assert.ok(shoved, 'the loose grain took the fan’s shove');
});
