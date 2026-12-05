// TPT's liquid crystal — the charge-state machine lit by krzem P and
// calmed by krzem N — and the accelerator that multiplies momentum.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world.ts';
import { M } from '../src/materials.ts';

const sealed = (w: World) => {
  for (let x = 0; x < w.width; x++) { w.set(x, M.wall); w.set((w.height - 1) * w.width + x, M.wall); }
  for (let y = 0; y < w.height; y++) { w.set(y * w.width, M.wall); w.set(y * w.width + w.width - 1, M.wall); }
};
// Keep a silicon cell live for the next step, the way a hand spark keeps it.
const live = (w: World, j: number) => { w.chargeUntil[j] = w.tick + 50; };
const states = (w: World, cells: number[]) => cells.map(j => w.meltProduct[j]);

test('the crystal is born dark and quiet', () => {
  const w = new World(12, 12);
  sealed(w);
  const i = 6 * 12 + 6;
  w.set(i, M.lcrv);
  for (let n = 0; n < 10; n++) w.step();
  assert.strictEqual(w.meltProduct[i], 0, 'state dark');
  assert.strictEqual(w.life[i], 0, 'no charge');
  assert.ok(w.shade[i] <= 12, `the shade stayed dark (${w.shade[i]})`);
});

test('krzem P charges the crystal and krzem N discharges it', () => {
  const w = new World(12, 12);
  sealed(w);
  const i = 6 * 12 + 6;
  w.set(i, M.lcrv);
  w.set(5 * 12 + 5, M.pSilicon);
  // The live krzem P beside it wakes the charge: two a step up to ten.
  for (let n = 0; n < 8; n++) { live(w, 5 * 12 + 5); w.step(); }
  assert.strictEqual(w.meltProduct[i], 3, 'the charge climbed to full');
  assert.strictEqual(w.life[i], 10);
  assert.ok(w.shade[i] >= 200, `the crystal brightened (${w.shade[i]})`);
  // The live krzem N beside it pulls the full crystal down again.
  w.set(5 * 12 + 5, M.nSilicon);
  for (let n = 0; n < 8; n++) { live(w, 5 * 12 + 5); w.step(); }
  assert.strictEqual(w.meltProduct[i], 0, 'the discharge ran it back to dark');
  assert.ok(w.shade[i] <= 12, `and dimmed again (${w.shade[i]})`);
});

test('a charging wave runs through the crystal row', () => {
  const w = new World(12, 12);
  sealed(w);
  const row = [6 * 12 + 5, 6 * 12 + 6, 6 * 12 + 7];
  for (const j of row) w.set(j, M.lcrv);
  w.set(5 * 12 + 4, M.pSilicon); // beside the first crystal
  for (let n = 0; n < 15; n++) { live(w, 5 * 12 + 4); w.step(); }
  assert.deepEqual(states(w, row), [3, 3, 3], 'the wave charged every crystal');
});

test('a discharging wave calms a charged row', () => {
  const w = new World(12, 12);
  sealed(w);
  const row = [6 * 12 + 5, 6 * 12 + 6, 6 * 12 + 7];
  for (const j of row) w.set(j, M.lcrv);
  w.set(5 * 12 + 4, M.pSilicon);
  for (let n = 0; n < 15; n++) { live(w, 5 * 12 + 4); w.step(); }
  assert.deepEqual(states(w, row), [3, 3, 3], 'the row is charged first');
  w.set(5 * 12 + 4, M.nSilicon);
  for (let n = 0; n < 15; n++) { live(w, 5 * 12 + 4); w.step(); }
  assert.deepEqual(states(w, row), [0, 0, 0], 'and the calm wave ran it all back to dark');
});

test('the accelerator makes the sand fall measurably faster', () => {
  const drop = (withAccel: boolean) => {
    const w = new World(12, 30);
    if (withAccel) for (let y = 2; y <= 20; y++) { w.set(y * 12 + 5, M.acel); w.set(y * 12 + 7, M.acel); }
    w.set(2 * 12 + 6, M.sand);
    let y = 2;
    for (let n = 0; n < 8; n++) { w.step(); const at = w.kind.indexOf(M.sand); if (at >= 0) y = Math.floor(at / 12); }
    return y;
  };
  const alone = drop(false), sped = drop(true);
  // Measured on the way in: alone the grain stands at row 15 after eight
  // steps, flanked by accelerators it stands at 18 — the 1.1 compounds.
  assert.ok(sped >= alone + 2, `the accelerator gained ${sped - alone} rows by step 8 (${alone} → ${sped})`);
});
