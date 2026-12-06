// The second gap batch: GAS the liquefying fuel, GLOW the water-giver,
// GRAV the velocity-coloured dust, CONV the conversion field and STOR the
// one-particle storage.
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

test('the gas burns beside flame and liquefies under pressure', () => {
  // The flame path: Flammable 600 makes the roll certain within two cells.
  const w = new World(16, 16);
  sealed(w);
  w.set(10 * 16 + 8, M.gas);
  w.set(10 * 16 + 9, M.fire);
  let burned = false;
  for (let n = 0; n < 10 && !burned; n++) { w.step(); burned = count(w, M.gas) === 0; }
  assert.ok(burned, 'the gas lit beside the flame');
  // The pressure path: pv past 3 (TPT's 6) turns it to oil.
  const w2 = new World(16, 16);
  sealed(w2);
  w2.set(10 * 16 + 8, M.gas);
  let oiled = false;
  for (let n = 0; n < 20 && !oiled; n++) { w2.air.pressure.fill(3.5); w2.step(); oiled = count(w2, M.oil) > 0; }
  assert.ok(oiled, 'the pressure liquefied the gas into oil');
});

test('the glow gives its water the nucleus of deuterium', () => {
  const W = 16;
  const w = new World(W, W);
  sealed(w);
  // A flood of water: every cell rolls one in four hundred, and forty
  // thousand rolls make the miss a story.
  for (let x = 1; x < W - 1; x++) w.set(14 * W + x, M.water);
  for (let x = 1; x < W - 1; x++) w.set(13 * W + x, M.water);
  w.set(12 * W + 8, M.glow);
  let gave = false;
  for (let n = 0; n < 2000 && !gave; n++) { w.step(); gave = count(w, M.deuterium) > 0; }
  assert.ok(gave, 'the water turned to deuterium');
  assert.strictEqual(count(w, M.glow), 0, 'and the glow was spent doing it');
});

test('the graviton dust brightens with speed and darkens at rest', () => {
  const W = 16;
  const w = new World(W, W);
  sealed(w);
  w.set(3 * W + 8, M.grav);
  let brightest = 20;
  for (let n = 0; n < 12; n++) {
    w.step();
    const at = w.kind.indexOf(M.grav);
    if (at >= 0) brightest = Math.max(brightest, w.shade[at]);
  }
  assert.ok(brightest > 20, `the falling grain brightened (${brightest})`);
  for (let n = 0; n < 60; n++) w.step();
  const at = w.kind.indexOf(M.grav);
  assert.ok(at >= 0 && w.shade[at] === 20, `the settled grain darkened (${w.shade[at]})`);
});

test('the converter learns a type and turns its neighbours into it', () => {
  const W = 16;
  const w = new World(W, W);
  sealed(w);
  const c = 8 * W + 8;
  w.set(c, M.conv);
  w.set(8 * W + 7, M.rock); // the sole teacher
  w.step(); // it learns rock — the source's loop overwrites without breaking,
  // so the teacher must be the only neighbour while the lesson is taken
  w.set(8 * W + 9, M.iron); // the victim appears
  w.set(9 * W + 8, M.diamond); // the exempt appears
  for (let n = 0; n < 3; n++) w.step();
  assert.strictEqual(w.kind[8 * W + 9], M.rock, 'the iron became rock');
  assert.strictEqual(w.kind[9 * W + 8], M.diamond, 'the diamond stood exempt');
  assert.strictEqual(w.kind[8 * W + 7], M.rock, 'and the teacher was already it');
});

test('the storage catches one guest and lets it go at krzem P', () => {
  const W = 16;
  const w = new World(W, W);
  sealed(w);
  const s = 8 * W + 8;
  w.set(s, M.stor);
  w.set(7 * W + 8, M.sand); // one cell above: within radius two on step one
  w.step();
  assert.strictEqual(w.kind[7 * W + 8], M.empty, 'the guest was caught');
  assert.strictEqual(w.content[s], M.sand, 'and held in the storage');
  // A rock beside would not be caught: solids stay out.
  // The release: a live krzem P within two.
  w.set(8 * W + 6, M.pSilicon);
  let freed = false;
  for (let n = 0; n < 10 && !freed; n++) {
    w.chargeUntil[8 * W + 6] = w.tick + 50;
    w.step();
    // Read the cell fresh as a plain number: the strictEqual above narrowed
    // the indexed access to the guest's literal id, and the release check
    // wants the raw 0, not the narrowed type.
    const held: number = w.content[s];
    freed = count(w, M.sand) > 0 && held === 0;
  }
  assert.ok(freed, 'the krzem P opened the storage');
  // A solid guest is never caught.
  const w2 = new World(W, W);
  sealed(w2);
  const s2 = 8 * W + 8;
  w2.set(s2, M.stor);
  w2.set(7 * W + 8, M.rock);
  for (let n = 0; n < 10; n++) w2.step();
  assert.strictEqual(w2.kind[7 * W + 8], M.rock, 'the solid stayed outside');
  assert.strictEqual(w2.content[s2], 0, 'and the storage stayed empty');
});
