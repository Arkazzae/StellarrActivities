// TPT's boyle: the gas of Boyle's law — pressure up to its temperature,
// water into fog, oxygen into water.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world.ts';
import { M } from '../src/materials.ts';

const count = (w: World, k: number) => {
  let n = 0;
  for (let i = 0; i < w.kind.length; i++) if (w.kind[i] === k) n++;
  return n;
};
const sealed = (w: World) => {
  for (let x = 0; x < w.width; x++) { w.set(x, M.wall); w.set((w.height - 1) * w.width + x, M.wall); }
  for (let y = 0; y < w.height; y++) { w.set(y * w.width, M.wall); w.set(y * w.width + w.width - 1, M.wall); }
};

test('the boyle joins oxygen into water with a kick', () => {
  const W = 14;
  const w = new World(W, W);
  sealed(w);
  w.set(10 * W + 6, M.boyl);
  w.set(10 * W + 7, M.oxygen);
  let made = false;
  for (let n = 0; n < 40 && !made; n++) {
    // Both gases float, and oxygen out-climbs the boyle: the oxygen is
    // held beside it, the way a held reagent reads.
    const gAt = w.kind.indexOf(M.boyl);
    const oAt = w.kind.indexOf(M.oxygen);
    if (gAt >= 0 && oAt >= 0) {
      const spot = ((gAt / W) | 0) * W + (gAt % W) + 1;
      if (oAt !== spot && spot % W !== 0) { w.set(spot, M.oxygen); w.set(oAt, M.empty); }
    }
    w.step();
    made = count(w, M.water) >= 1;
  }
  assert.ok(made, 'the oxygen joined the boyle into water');
  assert.strictEqual(count(w, M.boyl), 0, 'and the boyle was spent');
});

test('the boyle dissolves water into fog', () => {
  const W = 14;
  const w = new World(W, W);
  sealed(w);
  w.set(12 * W + 7, M.water);
  w.set(11 * W + 6, M.boyl);
  let fogged = false;
  for (let n = 0; n < 200 && !fogged; n++) {
    // The water spreads along the floor and the boyle floats away: both
    // are held in contact, the way the test is about the roll, not the drift.
    const wAt = w.kind.indexOf(M.water);
    const bAt = w.kind.indexOf(M.boyl);
    if (wAt >= 0 && bAt >= 0) {
      const spot = ((wAt / W) | 0) * W + (wAt % W) + 1;
      if (bAt !== spot && spot % W !== 0) { w.set(spot, M.boyl); w.set(bAt, M.empty); }
    }
    w.step();
    fogged = count(w, M.fog) >= 1;
  }
  assert.ok(fogged, 'the water dissolved into fog');
});

test('the hot boyle pushes its room’s pressure up', () => {
  const W = 14;
  const w = new World(W, W);
  sealed(w);
  const b = 10 * W + 6;
  w.set(b, M.boyl, 500);
  w.air.pressure.fill(0);
  const a = w.air.map[b];
  for (let n = 0; n < 400; n++) {
    // Held in place and hot: the gas floats, and the test is about the push.
    if (count(w, M.boyl) > 0) w.set(b, M.boyl, 500);
    w.step();
  }
  assert.ok(w.air.pressure[a] > 0.3, `the gas raised the pressure to ${w.air.pressure[a].toFixed(2)}`);
});
