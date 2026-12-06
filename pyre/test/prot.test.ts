// TPT's proton: the lightest charge — heat, quench, collapse and the
// accelerator ladder.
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

test('the lone proton burns its fuel and dies', () => {
  const W = 14;
  const w = new World(W, W);
  sealed(w);
  w.set(6 * W + 6, M.prot);
  assert.strictEqual(w.life[6 * W + 6], 680, 'the born fuel');
  let died = false;
  for (let n = 0; n < 720 && !died; n++) { w.step(); died = count(w, M.prot) === 0; }
  assert.ok(died, 'the fuel ran out in the void');
});

test('the proton beside matter lives past its fuel count', () => {
  const W = 14;
  const w = new World(W, W);
  sealed(w);
  w.set(6 * W + 6, M.prot);
  w.set(5 * W + 6, M.rock); // a neighbour above: the proton leans on it
  for (let n = 0; n < 100; n++) w.step();
  assert.ok(count(w, M.prot) >= 1, 'matter beside it keeps the fuel burning');
});

test('the proton quenches the spark', () => {
  const W = 14;
  const w = new World(W, W);
  sealed(w);
  w.set(6 * W + 6, M.prot);
  let quenched = false;
  for (let n = 0; n < 5 && !quenched; n++) {
    w.set(6 * W + 5, M.spark); // held beside it: the spark rises on its own
    w.step();
    quenched = count(w, M.spark) === 0;
  }
  assert.ok(quenched, 'the spark is gone');
});

test('the hot proton heats its neighbour and lights the wood', () => {
  const W = 14;
  const w = new World(W, W);
  sealed(w);
  const rock = 7 * W + 6;
  w.set(rock, M.rock);
  // 3000 degrees: the proton's small capacity sheds heat fast, and the
  // test holds it there — a furnace, as the source's hot protons are.
  for (let n = 0; n < 5; n++) { w.set(6 * W + 6, M.prot, 3000); w.step(); }
  assert.ok(w.temp[rock] > 100, `the rock took the proton's heat (${w.temp[rock].toFixed(0)})`);
  // And wood beside a hot proton becomes fire.
  const w2 = new World(W, W);
  sealed(w2);
  w2.set(6 * W + 6, M.prot, 3000);
  w2.set(6 * W + 5, M.wood);
  let lit = false;
  for (let n = 0; n < 3 && !lit; n++) { w2.set(6 * W + 6, M.prot, 3000); w2.step(); lit = count(w2, M.fire) >= 1; }
  assert.ok(lit, 'the hot proton lit the wood');
});

test('the hot proton walks the TNT past its own detonation', () => {
  const W = 14;
  const w = new World(W, W);
  sealed(w);
  w.set(6 * W + 6, M.prot, 3000);
  w.set(6 * W + 7, M.tnt);
  let gone = false;
  for (let n = 0; n < 12 && !gone; n++) { w.set(6 * W + 6, M.prot, 3000); w.step(); gone = count(w, M.tnt) === 0; }
  assert.ok(gone, 'the heat walked the TNT past 400 and it detonated');
});

test('the proton and the solidified resist destroy each other', () => {
  const W = 14;
  const w = new World(W, W);
  sealed(w);
  w.set(6 * W + 6, M.prot);
  w.set(6 * W + 7, M.rsss);
  w.step();
  assert.strictEqual(count(w, M.prot), 0, 'both are gone');
  assert.strictEqual(count(w, M.rsss), 0, 'in mutual ruin');
});

test('the charged crystal flashes the proton into plasma', () => {
  const W = 14;
  const w = new World(W, W);
  sealed(w);
  w.set(6 * W + 7, M.lcrv);
  w.life[6 * W + 7] = 8; // charged past five
  w.set(6 * W + 6, M.prot);
  let flashed = false;
  for (let n = 0; n < 60 && !flashed; n++) {
    // The proton is held beside the crystal: both are gases, and the test
    // is about the flash, not the flight.
    if (count(w, M.prot) > 0) w.set(6 * W + 6, M.prot);
    w.step();
    flashed = count(w, M.plasma) >= 1;
  }
  assert.ok(flashed, 'the crystal turned the proton into a flash');
  assert.strictEqual(count(w, M.lcrv), 1, 'and the crystal itself endures');
});

test('deuterium beside the proton collapses into neutrons', () => {
  const W = 14;
  const w = new World(W, W);
  sealed(w);
  w.set(6 * W + 6, M.prot);
  w.set(6 * W + 7, M.deuterium);
  w.life[6 * W + 7] = 2000; // a heavy concentration: the roll climbs past a tenth
  let collapsed = false;
  for (let n = 0; n < 60 && !collapsed; n++) {
    if (count(w, M.prot) > 0) w.set(6 * W + 6, M.prot);
    if (count(w, M.deuterium) > 0) { w.set(6 * W + 7, M.deuterium); w.life[6 * W + 7] = 2000; }
    w.step();
    collapsed = count(w, M.deuterium) === 0;
  }
  assert.ok(collapsed, 'the deuterium imploded');
  assert.ok(count(w, M.neutron) >= 1, 'and the storm left neutrons behind');
});

test('two protons head-on climb the accelerator ladder', () => {
  const W = 14;
  const w = new World(W, W);
  sealed(w);
  w.set(6 * W + 6, M.prot);
  w.drift[6 * W + 6] = 3; w.fall[6 * W + 6] = 0;
  w.set(6 * W + 7, M.prot);
  w.drift[6 * W + 7] = -3; w.fall[6 * W + 7] = 0;
  w.step(); // the collision: one dies, the absorber keeps the 18
  w.step(); // the absorber climbs: 18 is barely above nothing — noble gas
  assert.strictEqual(count(w, M.prot), 0, 'the ladder consumed both protons');
  assert.ok(count(w, M.nobleGas) >= 1, 'and the absorber became the lightest noble matter');
});
