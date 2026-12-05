// TPT's DESL: the compression-ignition fuel — it lights by heat and by
// pressure, and a flame barely touches it at all.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world.ts';
import { M, materials } from '../src/materials.ts';
import { FLAMMABLE } from '../src/properties.ts';

const count = (w: World, k: number) => {
  let n = 0;
  for (let i = 0; i < w.kind.length; i++) if (w.kind[i] === k) n++;
  return n;
};

test('diesel auto-lights past 61.85 °C', () => {
  const w = new World(16, 16);
  for (let x = 4; x < 12; x++) w.set(8 * 16 + x, M.diesel, 70);
  w.step();
  w.step();
  assert.strictEqual(count(w, M.diesel), 0, 'the hot diesel lit itself');
  assert.ok(count(w, M.fire) > 0, 'as fire');
});

test('diesel flashes to fire under hard pressure', () => {
  const w = new World(16, 16);
  for (let x = 4; x < 12; x++) w.set(8 * 16 + x, M.diesel);
  w.air.pressure.fill(3);
  w.step();
  w.step();
  assert.strictEqual(count(w, M.diesel), 0, 'the pressure flashed it');
  assert.ok(count(w, M.fire) > 0, 'as fire');
});

test('diesel at ambient is inert and barely flammable', () => {
  const w = new World(20, 20);
  for (let x = 4; x < 16; x++) w.set(10 * 20 + x, M.diesel);
  for (let n = 0; n < 200; n++) w.step();
  assert.strictEqual(count(w, M.diesel), 12, 'the cold, unpressed fuel waits');
  assert.strictEqual(FLAMMABLE[M.diesel], 2, 'and a flame would need the source’s near-nothing');
  assert.ok(materials[M.diesel].density > materials[M.water].density, 'heavier than water');
});
