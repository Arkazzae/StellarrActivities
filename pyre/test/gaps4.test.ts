// The fourth gap batch: WWLD the WireWorld wire, ETRD the plasma electrode,
// and the virus ecosystem — VIRS the liquid, VRSS the solid, VRSG the gas.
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

test('the WireWorld wire carries the spark and the far end lights', () => {
  const W = 12;
  const w = new World(W, W);
  sealed(w);
  for (let x = 3; x <= 7; x++) w.set(6 * W + x, M.wwld);
  w.set(6 * W + 2, M.pSilicon);
  w.chargeUntil[6 * W + 2] = w.tick + 50;
  w.step();
  assert.strictEqual(w.content[6 * W + 3], 1, 'the krzem lit the first head');
  let ran = false;
  for (let n = 0; n < 20 && !ran; n++) {
    w.chargeUntil[6 * W + 2] = w.tick + 50;
    w.step();
    // The spark at the far end of the line: head or the tail right behind it.
    ran = w.content[6 * W + 7] === 1 || w.meltProduct[6 * W + 7] === 1;
  }
  assert.ok(ran, 'the spark ran along the wire to the far end');
});

test('the electrode arcs plasma to the nearest flammable', () => {
  const W = 12;
  const w = new World(W, W);
  sealed(w);
  w.set(6 * W + 6, M.etrd);
  w.set(3 * W + 6, M.wood); // three cells north
  w.chargeUntil[6 * W + 6] = w.tick + 50;
  w.step();
  assert.strictEqual(w.life[6 * W + 6], 20, 'the electrode cooled down');
  assert.ok(count(w, M.spark) >= 1, 'the wood sparked');
  assert.ok(count(w, M.plasma) >= 1, 'and the bridge burned as plasma');
  assert.strictEqual(count(w, M.wood), 0, 'the wood is gone');
});

test('the virus infects in the form its temperature calls', () => {
  const W = 12;
  const w = new World(W, W);
  sealed(w);
  // Both on the floor: the water spreads along it and the contact lives.
  w.set(10 * W + 6, M.virs, 100);
  w.set(10 * W + 7, M.water, 20); // cold water: the infection turns solid
  let infected = false;
  for (let n = 0; n < 60 && !infected; n++) { w.step(); infected = count(w, M.vrss) > 0; }
  assert.ok(infected, 'the cold water turned to solid virus');
});

test('the forms ride the triangle of 31.85 and 399.85 degrees', () => {
  const W = 12;
  // Cold liquid freezes into solid virus.
  {
    const w = new World(W, W);
    sealed(w);
    w.set(6 * W + 6, M.virs, 20);
    w.step();
    assert.strictEqual(count(w, M.vrss), 1, 'the cold turned it solid');
  }
  // Warm solid flows back to liquid.
  {
    const w = new World(W, W);
    sealed(w);
    w.set(6 * W + 6, M.vrss, 50);
    w.step();
    assert.strictEqual(count(w, M.virs), 1, 'the warmth liquefied it');
  }
  // Hot liquid boils into gas virus.
  {
    const w = new World(W, W);
    sealed(w);
    w.set(6 * W + 6, M.virs, 500);
    let gassed = false;
    for (let n = 0; n < 3 && !gassed; n++) { w.step(); gassed = count(w, M.vrsg) > 0; }
    assert.ok(gassed, 'the heat gassified it');
  }
  // Cooled gas condenses back to liquid.
  {
    const w = new World(W, W);
    sealed(w);
    w.set(6 * W + 6, M.vrsg, 200);
    let flowed = false;
    for (let n = 0; n < 5 && !flowed; n++) { w.step(); flowed = count(w, M.virs) > 0; }
    assert.ok(flowed, 'the cooling liquefied the gas');
  }
});

test('soap cures the plague back to what it was', () => {
  const W = 12;
  const w = new World(W, W);
  sealed(w);
  // Both on the floor, both warm: the infection stays liquid, and the
  // water spreads along the floor beside the plague.
  w.set(10 * W + 6, M.virs, 100);
  w.set(10 * W + 7, M.water, 100);
  let sick = -1;
  for (let n = 0; n < 60 && sick < 0; n++) {
    w.step();
    // The infected cell remembers its origin in content; the painter's is 0.
    for (let i = 0; i < w.kind.length; i++) {
      if (w.kind[i] === M.virs && w.content[i]) { sick = i; break; }
    }
  }
  assert.ok(sick >= 0, 'the water is infected');
  // The painter is removed, the soap arrives beside the sick cell.
  for (let i = 0; i < w.kind.length; i++) {
    if (w.kind[i] === M.virs && !w.content[i]) { w.set(i, M.empty); break; }
  }
  const sx = sick % W, sy = (sick / W) | 0;
  w.set(sy * W + sx + 1, M.soap);
  // The cured cell may drift a grain or two along the floor, so the proof
  // is in the counts: the plague gone, the water back.
  let cured = false;
  for (let n = 0; n < 80 && !cured; n++) {
    w.step();
    cured = count(w, M.virs) === 0 && count(w, M.water) >= 1;
  }
  assert.ok(cured, 'the soap cured the virus back into water');
});

test('plasma burns the plague away', () => {
  const W = 12;
  const w = new World(W, W);
  sealed(w);
  w.set(10 * W + 6, M.virs, 100);
  let burned = false;
  for (let n = 0; n < 60 && !burned; n++) {
    // The plasma is held beside the plague: gas it is, and the test is
    // about the burn, not the flight.
    if (w.kind[10 * W + 7] !== M.plasma) w.set(10 * W + 7, M.plasma);
    w.step();
    burned = count(w, M.plasma) >= 2 && count(w, M.virs) === 0;
  }
  assert.ok(burned, 'the plasma took the virus with it');
});

test('the painted virus dies by its own counter', () => {
  const W = 12;
  const w = new World(W, W);
  sealed(w);
  w.set(6 * W + 6, M.virs);
  assert.strictEqual(w.meltProduct[6 * W + 6], 250, 'the born death counter');
  let died = false;
  for (let n = 0; n < 2600 && !died; n++) {
    w.step();
    died = count(w, M.virs) + count(w, M.vrss) + count(w, M.vrsg) === 0;
  }
  assert.ok(died, 'the counter ran out and the plague died');
});
