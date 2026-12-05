// TPT's C-5 and CFLM: the cold charge that answers anything colder than
// 100 K, and the sub-zero flame that chills by conduction and dies of its
// own life.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world.ts';
import { M } from '../src/materials.ts';
import { MIN_TEMPERATURE } from '../src/temperature.ts';

const count = (w: World, k: number) => {
  let n = 0;
  for (let i = 0; i < w.kind.length; i++) if (w.kind[i] === k) n++;
  return n;
};
const sealed = (w: World) => {
  for (let x = 0; x < w.width; x++) { w.set(x, M.wall); w.set((w.height - 1) * w.width + x, M.wall); }
  for (let y = 0; y < w.height; y++) { w.set(y * w.width, M.wall); w.set(y * w.width + w.width - 1, M.wall); }
};

test('C-5 turns at cold: absolute zero, a calm flame, a puff of pressure', () => {
  const w = new World(16, 16);
  sealed(w);
  for (let y = 4; y < 12; y++) for (let x = 4; x < 12; x++) w.set(y * 16 + x, M.liquidNitrogen, -196);
  w.set(8 * 16 + 8, M.c5);
  let turned = false;
  for (let n = 0; n < 300 && !turned; n++) { w.step(); turned = count(w, M.calmFlame) > 0; }
  assert.ok(turned, 'the cold charge turned');
  const idx = w.kind.indexOf(M.calmFlame);
  assert.ok(Math.abs(w.temp[idx] - MIN_TEMPERATURE) < 1, `it burns at absolute zero (${w.temp[idx].toFixed(1)})`);
});

test('C-5 ignores warmth and insulators', () => {
  const w = new World(16, 16);
  sealed(w);
  for (let y = 4; y < 12; y++) for (let x = 4; x < 12; x++) w.set(y * 16 + x, M.water);
  w.set(8 * 16 + 8, M.c5);
  for (let n = 0; n < 300; n++) w.step();
  assert.strictEqual(count(w, M.c5), 1, 'water at ambient never triggers the charge');
  const i = new World(16, 16);
  sealed(i);
  i.set(8 * 16 + 8, M.c5);
  i.set(8 * 16 + 9, M.insulator);
  i.temp[8 * 16 + 9] = -250; // freezing cold, but an insulator never speaks
  for (let n = 0; n < 300; n++) i.step();
  assert.strictEqual(count(i, M.c5), 1, 'a frozen insulator is still an insulator');
});

test('a calm flame touching C-5 sets it off', () => {
  const w = new World(16, 16);
  sealed(w);
  w.set(8 * 16 + 8, M.c5);
  w.set(8 * 16 + 9, M.calmFlame);
  let gone = false;
  for (let n = 0; n < 300 && !gone; n++) { w.step(); gone = count(w, M.c5) === 0; }
  assert.ok(gone, 'the flame set the charge off without any temperature help');
});

test('the calm flame flash-freezes the water it chills', () => {
  const w = new World(16, 16);
  sealed(w);
  w.set(8 * 16 + 8, M.water);
  w.set(9 * 16 + 8, M.calmFlame);
  // The drop freezes within a couple of steps of contact — and thaws again
  // once the flame dies and the room warms back, so the ice is caught on
  // the wing, exactly as the cold travels.
  let froze = false;
  for (let n = 0; n < 60 && !froze; n++) { w.step(); froze = count(w, M.ice) > 0; }
  assert.ok(froze, 'the cold travelled by conduction and froze the drop');
});

test('the calm flame dies of its own life', () => {
  const w = new World(16, 16);
  sealed(w);
  w.set(8 * 16 + 8, M.calmFlame);
  for (let n = 0; n < 250; n++) w.step();
  assert.strictEqual(count(w, M.calmFlame), 0, 'the flame is gone within its born span');
});
