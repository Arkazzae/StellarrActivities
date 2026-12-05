// TPT's pressure oddities: GOO deforms away under load, VIBR drinks heat
// and pressure and detonates, SING eats matter and pops when it starves.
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

test('the goo lies still and unharmed in ordinary air', () => {
  const w = new World(16, 16);
  sealed(w);
  w.set(8 * 16 + 8, M.goo);
  for (let n = 0; n < 50; n++) w.step();
  assert.strictEqual(count(w, M.goo), 1, 'no pressure, no countdown');
  assert.strictEqual(w.life[8 * 16 + 8], 0);
});

test('pressure starts the goo’s countdown and it vanishes', () => {
  const w = new World(16, 16);
  sealed(w);
  w.set(8 * 16 + 8, M.goo);
  w.air.pressure.fill(2); // past the goo’s 0.5 trigger, every step
  let vanished = false;
  for (let n = 0; n < 500 && !vanished; n++) {
    w.air.pressure.fill(2);
    w.step();
    vanished = count(w, M.goo) === 0;
  }
  assert.ok(vanished, 'the countdown ran and PROP_LIFE_KILL_DEC took it');
});

test('the wind carries the deforming goo along', () => {
  const w = new World(24, 8);
  sealed(w);
  w.set(4 * 24 + 5, M.goo);
  const a = w.air.map[4 * 24 + 5];
  let x = 5;
  for (let n = 0; n < 6; n++) {
    w.air.pressure.fill(2);
    w.air.u.fill(1.5); // a steady wind down the row
    w.step();
    const at = w.kind.indexOf(M.goo);
    if (at >= 0) x = at % 24;
  }
  assert.ok(x >= 8, `the wind carried the goo from x=5 to x=${x}`);
  assert.ok(x <= 11, `and did not teleport (${x})`);
});

test('the vibranium drinks its warmth into charge', () => {
  const w = new World(16, 16);
  sealed(w);
  const i = 8 * 16 + 8;
  w.set(i, M.vibr, 50);
  for (let n = 0; n < 30; n++) w.step();
  assert.ok(w.latent[i] > 5, `the warmth became charge (${w.latent[i]})`);
  assert.ok(w.temp[i] < 2, `and the bar pulled its own temperature down (${w.temp[i].toFixed(1)})`);
});

test('the charged vibranium detonates into plasma', () => {
  const w = new World(24, 24);
  sealed(w);
  w.set(12 * 24 + 12, M.vibr);
  let boomed = false;
  // Pressure past 1.25 charges seven a step: 1000 charge in ~143 steps,
  // then the 750-step countdown, then the burst.
  for (let n = 0; n < 1200 && !boomed; n++) {
    w.air.pressure.fill(2);
    w.step();
    boomed = count(w, M.plasma) > 0;
  }
  assert.ok(boomed, 'the countdown ended in plasma');
  assert.strictEqual(count(w, M.vibr), 0, 'the battery gave up its body');
});

test('the vibranium pours its stored heat into one neighbour', () => {
  const w = new World(24, 24);
  sealed(w);
  const i = 12 * 24 + 12;
  w.set(i, M.vibr);
  w.latent[i] = 400; // a full charge, as if the room had loaded it
  w.life[i] = 499; // the countdown has begun; the dump runs while life < 500
  w.set(12 * 24 + 14, M.rock); // two cells east, inside the ±3 scatter
  let poured = false;
  for (let n = 0; n < 490 && !poured; n++) {
    w.step();
    poured = w.temp[12 * 24 + 14] > 500;
  }
  assert.ok(poured, 'the rock took the whole dump: 400 × 3 degrees');
  assert.strictEqual(w.latent[i], 0, 'and the charge is spent');
});

test('the singularity is born hungry, between 60 and 109', () => {
  const w = new World(16, 16);
  sealed(w);
  w.set(8 * 16 + 8, M.sing);
  assert.ok(w.life[8 * 16 + 8] >= 60 && w.life[8 * 16 + 8] <= 109);
});

test('the singularity swallows the sand beside it', () => {
  const w = new World(16, 16);
  sealed(w);
  w.set(14 * 16 + 7, M.sing);
  w.set(14 * 16 + 8, M.sand);
  let ate = false;
  for (let n = 0; n < 60 && !ate; n++) { w.step(); ate = count(w, M.sand) === 0; }
  assert.ok(ate, 'one neighbour in three, a step — the sand went');
  assert.strictEqual(count(w, M.sing), 1);
});

test('the singularity spares the diamond', () => {
  const w = new World(16, 16);
  sealed(w);
  w.set(14 * 16 + 7, M.sing);
  w.set(14 * 16 + 8, M.diamond);
  for (let n = 0; n < 50; n++) w.step();
  assert.strictEqual(count(w, M.diamond), 1, 'as PT_DMND is exempt in the source');
});

test('the singularity sucks the pressure down around it', () => {
  const w = new World(24, 24);
  sealed(w);
  w.set(22 * 24 + 12, M.sing); // on the floor: a powder, it will not fall far
  w.air.pressure.fill(0);
  for (let n = 0; n < 30; n++) w.step();
  const at = w.kind.indexOf(M.sing);
  assert.ok(at >= 0, 'the singularity is still here');
  const a = w.air.map[at];
  assert.ok(w.air.pressure[a] < -5, `the pull drove the block to ${w.air.pressure[a].toFixed(1)}`);
});

test('the starving singularity pops with plasma and a wave', () => {
  const w = new World(24, 24);
  sealed(w);
  w.set(12 * 24 + 12, M.sing);
  let plasmaSeen = false;
  for (let n = 0; n < 200 && count(w, M.sing) > 0; n++) {
    w.step();
    if (count(w, M.plasma) > 0) plasmaSeen = true;
  }
  assert.strictEqual(count(w, M.sing), 0, 'the hunger won the countdown');
  assert.ok(plasmaSeen, 'and the pop left plasma where the source put its PHOT/NEUT/ELEC');
});
