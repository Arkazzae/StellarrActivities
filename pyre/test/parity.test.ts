// Parity fixes from the TPT physics audit: the two table-driven reads of the
// pressure field that Pyre was missing — coal sitting out a flame under a
// heavy head of air, and the sponge's drink-or-spill gate at |pv| = 3.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world.ts';
import { M } from '../src/materials.ts';
import { diffusion } from '../src/properties.ts';

const count = (w: World, k: number) => {
  let n = 0;
  for (let i = 0; i < w.kind.length; i++) if (w.kind[i] === k) n++;
  return n;
};

test('coal sits out a flame while the pressure stays above TPT\'s 4.3', () => {
  const lit = new World(24, 24);
  lit.set(12 * 24 + 12, M.coal, 800);
  lit.step();
  assert.ok(lit.life[12 * 24 + 12] > 0, 'in open air the coal takes');

  const pressed = new World(24, 24);
  pressed.set(12 * 24 + 12, M.coal, 800);
  pressed.air.pressure.fill(5);
  pressed.step();
  assert.equal(pressed.life[12 * 24 + 12], 0, 'under five of pressure the burn is suppressed');
});

test('the sponge drinks up to |pv| 3 and spills past it', () => {
  const calm = new World(24, 24);
  calm.set(12 * 24 + 12, M.sponge);
  calm.set(11 * 24 + 12, M.water);
  calm.air.pressure.fill(2);
  calm.step();
  assert.ok(calm.content[12 * 24 + 12] > 0, 'at two of pressure it still drinks');

  const heavy = new World(24, 24);
  heavy.set(12 * 24 + 12, M.sponge);
  heavy.set(11 * 24 + 12, M.water);
  heavy.air.pressure.fill(4);
  heavy.step();
  assert.equal(heavy.content[12 * 24 + 12], 0, 'past three it holds nothing');
});

test('the heaviest pressure grows uranium, tungsten and iron out of rock melt', () => {
  const W = 100;
  const w = new World(W, 10);
  for (let y = 2; y < 8; y++) for (let x = 0; x < W; x++) w.set(y * W + x, M.lava, 1800);
  w.air.pressure.fill(11);
  // The air relaxes pressure towards the ambient every step; the test holds
  // the heavy head of air up the way a sealed, pumped chamber would.
  for (let n = 0; n < 2000; n++) { w.air.pressure.fill(11); w.step(); }
  let ore = 0;
  for (let i = 0; i < w.kind.length; i++) {
    const k = w.kind[i], m = w.meltProduct[i];
    if (k === M.uranium || k === M.tungsten || k === M.iron ||
        m === M.uranium || m === M.tungsten || m === M.iron) ore++;
  }
  assert.ok(ore > 0, 'the ore table grew under the pressure');
});

test('gel pulls its own velocity toward the gel beside it', () => {
  const w = new World(8, 8);
  for (let x = 0; x < 8; x++) w.set(5 * 8 + x, M.rock);
  w.set(4 * 8 + 3, M.gel);
  w.set(4 * 8 + 4, M.gel);
  w.drift[4 * 8 + 3] = 2;
  w.step();
  assert.ok(w.drift[4 * 8 + 4] > 0, 'the dry gel pulls its neighbour along');
  assert.ok(w.drift[4 * 8 + 3] < 2, 'and gives a little of its own speed');
});

test('saturated steam rains out on its own, without a cold touch', () => {
  const w = new World(24, 24);
  w.air.heat.fill(55);
  for (let x = 8; x < 16; x++) w.set(12 * 24 + x, M.steam, 60);
  for (let n = 0; n < 8; n++) w.step();
  assert.ok(count(w, M.water) > 0, 'the cloud condenses in warm saturated air');
});

test('the diffusion table carries TPT’s per-element coefficients', () => {
  assert.strictEqual(diffusion[M.steam], Math.fround(.75), 'WTRV');
  assert.strictEqual(diffusion[M.fog], Math.fround(.99), 'FOG');
  assert.strictEqual(diffusion[M.hydrogen], 3, 'HYGN');
  assert.strictEqual(diffusion[M.oxygen], 3, 'OXYG');
  assert.strictEqual(diffusion[M.co2], 1, 'CO2');
  assert.strictEqual(diffusion[M.plasma], Math.fround(.3), 'PLSM');
  assert.strictEqual(diffusion[M.oilVapour], Math.fround(.75), 'GAS');
  assert.strictEqual(diffusion[M.smoke], 0, 'SMKE holds its shape on wind');
  assert.strictEqual(diffusion[M.fire], 0, 'FIRE holds its shape on wind');
});

test('a gas diffuses through still air; zeroed, it stays put', () => {
  const run = (kick: boolean) => {
    diffusion[M.fog] = kick ? .99 : 0;
    const W = 60, H = 30, w = new World(W, H);
    w.configure({ gravity: 'off' }); // weightless: buoyancy owns nothing, the kick owns the walk
    w.rngState = 7;
    for (let x = 0; x < W; x++) { w.set(x, M.wall); w.set((H - 1) * W + x, M.wall); }
    for (let y = 0; y < H; y++) { w.set(y * W, M.wall); w.set(y * W + W - 1, M.wall); }
    for (let y = 12; y < 18; y++) for (let x = 8; x < 11; x++) w.set(y * W + x, M.fog, 20);
    for (let n = 0; n < 150; n++) w.step();
    let far = 0;
    for (let i = 0; i < w.kind.length; i++) if (w.kind[i] === M.fog && i % W >= 30) far++;
    return far;
  };
  try {
    const wandering = run(true);
    const still = run(false);
    assert.ok(wandering > 0, `the fog crossed the still room to the far half (${wandering} cells)`);
    assert.strictEqual(still, 0, 'with the coefficient zeroed the fog never crosses on its own');
  } finally {
    diffusion[M.fog] = .99;
  }
});

test('flammables catch from a flame at TPT\'s roll, not at a touch', () => {
  const w = new World(32, 32);
  for (let x = 8; x < 24; x++) w.set(16 * 32 + x, M.wood);
  // A cold spark held still with a long fuse: no heat, no flight — only the
  // roll can light the plank, one two-percent chance a step per cell.
  w.set(17 * 32 + 16, M.spark, 20);
  w.life[17 * 32 + 16] = 1000;
  w.drift[17 * 32 + 16] = 0; w.fall[17 * 32 + 16] = 0;
  w.step();
  assert.equal(count(w, M.wood), 16, 'a 2% roll leaves the whole plank standing');
  for (let n = 0; n < 400 && count(w, M.wood) === 16; n++) {
    w.drift[17 * 32 + 16] = 0; w.fall[17 * 32 + 16] = 0; w.life[17 * 32 + 16] = 1000;
    w.step();
  }
  assert.ok(count(w, M.wood) < 16, 'the plank burns in the end');
});

test('gunpowder goes off at TPT\'s 600 in 1000', () => {
  const w = new World(32, 32);
  w.set(16 * 32 + 16, M.gunpowder);
  w.set(15 * 32 + 16, M.fire);
  for (let n = 0; n < 20 && w.kind[16 * 32 + 16] === M.gunpowder; n++) w.step();
  assert.notEqual(w.kind[16 * 32 + 16], M.gunpowder, 'sixty percent a step cannot hide');
});

test('matter TPT never lists as flammable still catches at a touch', () => {
  const w = new World(32, 32);
  w.set(16 * 32 + 16, M.sawdust);
  w.set(15 * 32 + 16, M.fire);
  w.step();
  assert.notEqual(w.kind[16 * 32 + 16], M.sawdust, 'sawdust is not on the flammable list');
});