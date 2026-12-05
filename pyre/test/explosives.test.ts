// TPT's charges (BANG, BOMB, GBMB, DMG) ported onto Pyre's fields: pressure
// impulses, ballistic shrapnel, a borrowed gravity pump and the shatterings.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world.ts';
import { M } from '../src/materials.ts';

const count = (w: World, k: number) => {
  let n = 0;
  for (let i = 0; i < w.kind.length; i++) if (w.kind[i] === k) n++;
  return n;
};

test('a heap of TNT goes off as one blast', () => {
  const w = new World(48, 48);
  for (let y = 20; y < 28; y++) for (let x = 20; x < 28; x++) w.set(y * 48 + x, M.tnt);
  // Preheat the heap the way a hot room would: a lone hot cell cools into its
  // neighbours (the pair exchange runs before the cell's own reaction), while
  // a whole heap at 500 °C stays past TPT's 673 K ignition and floods.
  for (let y = 20; y < 28; y++) for (let x = 20; x < 28; x++) w.temp[y * 48 + x] = 500;
  w.step();
  assert.equal(count(w, M.tnt), 0, 'the whole heap flood-detonates, not one cell');
  assert.ok(count(w, M.fire) + count(w, M.smoke) > 8, 'fire and smoke remain');
  let pressure = 0;
  for (let i = 0; i < w.air.pressure.length; i++) pressure = Math.max(pressure, w.air.pressure[i]);
  assert.ok(pressure > 0, 'the blast pushes the air field');
});

test('a bomb dies on contact and throws a ring of sparks', () => {
  const w = new World(64, 64);
  for (let y = 30; y < 34; y++) for (let x = 30; x < 34; x++) w.set(y * 64 + x, M.bomb);
  w.set(34 * 64 + 34, M.rock);
  w.step();
  assert.equal(count(w, M.bomb), 0, 'the heap detonates on contact');
  assert.equal(count(w, M.rock), 0, 'the trigger dies in the core');
  assert.ok(count(w, M.spark) > 4, 'the ring throws spark shrapnel');
});

test('a gravity bomb sticks, works the field and dies out', () => {
  const w = new World(48, 48);
  for (let x = 20; x < 29; x++) w.set(25 * 48 + x, M.rock);
  w.set(24 * 48 + 24, M.gravityBomb);
  w.step();
  assert.ok(w.life[24 * 48 + 24] > 0, 'it stuck to the sand');
  // Gravity solves before the reaction pass, so the borrowed pump shows its
  // field one step after the fuse lit.
  w.step();
  w.step();
  let field = 0;
  for (let i = 0; i < w.gravity.potential.length; i++) field = Math.max(field, Math.abs(w.gravity.potential[i]));
  assert.ok(field > 0, 'the borrowed pump works the gravity field');
  for (let n = 0; n < 80; n++) w.step();
  assert.equal(w.kind[24 * 48 + 24], M.empty, 'it dies out after its fuse');
});

test('demolition material shatters glass and flings what it touches', () => {
  const w = new World(64, 64);
  for (let x = 10; x < 50; x++) { w.set(32 * 64 + x, M.glass); w.set(31 * 64 + x, M.glass); }
  w.set(32 * 64 + 32, M.demolish);
  w.step();
  assert.equal(w.kind[32 * 64 + 32], M.empty, 'the charge dies');
  assert.ok(count(w, M.shards) > 10, 'the glass shatters');
  let flung = 0;
  for (let i = 0; i < w.kind.length; i++) if (w.drift[i] !== 0 || w.fall[i] !== 0) flung++;
  assert.ok(flung > 0, 'particles take the outward shove');
});