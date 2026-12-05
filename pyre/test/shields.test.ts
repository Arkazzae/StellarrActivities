// TPT's SHLD1-4: the insulating wall family that grows around sparks,
// lifts a tier when the moment is right, and bursts at its mapped pressure.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world.ts';
import { M } from '../src/materials.ts';
import { acidVuln } from '../src/properties.ts';

const count = (w: World, k: number) => {
  let n = 0;
  for (let i = 0; i < w.kind.length; i++) if (w.kind[i] === k) n++;
  return n;
};
const advance = (w: World, steps: number) => { for (let n = 0; n < steps; n++) w.step(); };
const sealed = (w: World) => {
  for (let x = 0; x < w.width; x++) { w.set(x, M.wall); w.set((w.height - 1) * w.width + x, M.wall); }
  for (let y = 0; y < w.height; y++) { w.set(y * w.width, M.wall); w.set(y * w.width + w.width - 1, M.wall); }
};

test('a spark seeds tier-one shields around itself', () => {
  const w = new World(20, 20);
  sealed(w);
  w.set(10 * 20 + 10, M.shield1);
  let family = 0;
  // Pyre's sparks die on touching anything solid, so one spark buys the
  // shield exactly its one step of contact — keep supplying them until
  // the seeding lands.
  for (let n = 0; n < 300 && family < 7; n++) {
    w.set(10 * 20 + 11, M.spark, 900);
    w.step();
    family = count(w, M.shield1) + count(w, M.shield2) + count(w, M.shield3) + count(w, M.shield4);
  }
  assert.ok(family >= 7, `the spark seeded the wall (${family} shield cells)`);
});

test('a spark lifts a tier-two shield to tier three', () => {
  const w = new World(20, 20);
  sealed(w);
  w.set(10 * 20 + 10, M.shield2);
  let lifted = false;
  for (let n = 0; n < 900 && !lifted; n++) {
    w.set(10 * 20 + 11, M.spark, 900); // fresh sparks every step: one in eight when the shield sees them
    w.step();
    lifted = count(w, M.shield3) > 0;
  }
  assert.ok(lifted, 'the spark eventually lifted it');
});

test('a mature tier-three shield raises the tier-one beside it', () => {
  const w = new World(16, 16);
  sealed(w);
  const three = 8 * 16 + 8;
  w.set(three, M.shield3);
  w.set(8 * 16 + 9, M.shield1);
  w.life[three] = 7; // mature: the countdown is still over three
  w.step();
  assert.strictEqual(count(w, M.shield1), 0, 'the weak shield was raised');
  assert.ok(count(w, M.shield2) >= 1, 'to tier two');
});

test('the tiers burst at their mapped pressures', () => {
  const w = new World(20, 20);
  sealed(w);
  w.set(10 * 20 + 5, M.shield1);
  w.set(10 * 20 + 8, M.shield2);
  w.set(10 * 20 + 11, M.shield3);
  w.set(10 * 20 + 14, M.shield4);
  w.air.pressure.fill(4);
  advance(w, 2);
  assert.strictEqual(count(w, M.shield1), 0, 'tier one popped at 4, past its 3.5');
  assert.strictEqual(count(w, M.shield2), 1, 'tier two held at 4, under its 7.5');
  w.air.pressure.fill(8);
  advance(w, 2);
  assert.strictEqual(count(w, M.shield2), 0, 'tier two popped at 8');
  assert.strictEqual(count(w, M.shield3), 1, 'tier three held at 8');
  w.air.pressure.fill(12);
  advance(w, 4);
  assert.strictEqual(count(w, M.shield3), 1, 'tier three is blast-proof at the ceiling');
  assert.strictEqual(count(w, M.shield4), 1, 'and tier four above it');
});

test('the shields insulate: heat never crosses them', () => {
  const w = new World(16, 16);
  sealed(w);
  w.set(8 * 16 + 7, M.water, 90);
  w.set(8 * 16 + 8, M.shield1);
  advance(w, 50);
  assert.ok(Math.abs(w.temp[8 * 16 + 8] - 20) < 1, `the shield stayed cold (${w.temp[8 * 16 + 8].toFixed(1)})`);
});

test('a young tier-two shield sprouts fresh shields into open space', () => {
  const w = new World(16, 16);
  sealed(w);
  const two = 8 * 16 + 8;
  w.set(two, M.shield2);
  w.life[two] = 7;
  advance(w, 2);
  assert.ok(count(w, M.shield1) >= 1, `the young shield sprouted (${count(w, M.shield1)})`);
});

test('the shield family carries the source’s hardness', () => {
  assert.strictEqual(acidVuln[M.shield1], 1);
  assert.strictEqual(acidVuln[M.shield2], 1);
  assert.strictEqual(acidVuln[M.shield3], 1);
  assert.strictEqual(acidVuln[M.shield4], 1);
});
