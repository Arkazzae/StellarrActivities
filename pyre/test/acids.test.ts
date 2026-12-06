// TPT's ACID and CAUS: the eater of almost everything, its caustic gas
// cousin, and the hardness table that decides what it spares.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world.ts';
import { M, materials, type Material } from '../src/materials.ts';
import { acidVuln } from '../src/properties.ts';

const count = (w: World, k: number) => {
  let n = 0;
  for (let i = 0; i < w.kind.length; i++) if (w.kind[i] === k) n++;
  return n;
};
const advance = (w: World, steps: number) => { for (let n = 0; n < steps; n++) w.step(); };
const basin = (w: World, W: number, H: number) => {
  for (let x = 0; x < W; x++) { w.set(x, M.wall); w.set((H - 1) * W + x, M.wall); }
  for (let y = 0; y < H; y++) { w.set(y * W, M.wall); w.set(y * W + W - 1, M.wall); }
};

test('the hardness table carries the source’s numbers', () => {
  assert.strictEqual(acidVuln[M.iron], 49);
  assert.strictEqual(acidVuln[M.rust], 50);
  assert.strictEqual(acidVuln[M.wood], 16);
  assert.strictEqual(acidVuln[M.water], 20);
  assert.strictEqual(acidVuln[M.sawdust], 29);
  assert.strictEqual(acidVuln[M.rime], 32);
  assert.strictEqual(acidVuln[M.sponge], 31);
  assert.strictEqual(acidVuln[M.nitro], 3);
  assert.strictEqual(acidVuln[M.mercury], 18);
  assert.strictEqual(acidVuln[M.glass], 0, 'glass spares everything, itself included');
  assert.strictEqual(acidVuln[M.gold], 0);
  assert.strictEqual(acidVuln[M.diamond], 0);
  assert.strictEqual(acidVuln[M.wall], 0, 'the structural machines are the table’s zeros');
  assert.strictEqual(acidVuln[M.cloner], 0);
  assert.strictEqual(acidVuln[M.drain], 0);
  assert.strictEqual(acidVuln[M.gravWall], 0);
});

// A small walled chamber so the eater stays in contact with its meal: acid
// poured into the open simply runs to the floor and leaves the menu behind.
const chamber = (fill: Material, W = 12, H = 12) => {
  const w = new World(W, H);
  for (let x = 0; x < W; x++) { w.set(x, M.wall); w.set((H - 1) * W + x, M.wall); }
  for (let y = 0; y < H; y++) { w.set(y * W, M.wall); w.set(y * W + W - 1, M.wall); }
  for (let y = H - 4; y < H - 1; y++) for (let x = 1; x < W - 1; x++) w.set(y * W + x, fill);
  return w;
};
const pour = (w: World, k: Material, rows: number) => {
  const H = w.height;
  for (let y = H - 4 - rows; y < H - 4; y++) for (let x = 1; x < w.width - 1; x++) w.set(y * w.width + x, k);
};

test('acid eats wood and ice and spares glass, gold and the machines', () => {
  const wood = chamber(M.wood);
  pour(wood, M.acid, 2);
  advance(wood, 900);
  assert.strictEqual(count(wood, M.wood), 0, 'the wood fell');
  const ice = chamber(M.ice);
  pour(ice, M.acid, 2);
  advance(ice, 600);
  assert.strictEqual(count(ice, M.ice), 0, 'and the ice');
  for (const spare of [M.glass, M.gold, M.cloner, M.drain]) {
    const keep = chamber(spare);
    pour(keep, M.acid, 2);
    advance(keep, 400);
    assert.strictEqual(count(keep, spare), 30, `${materials[spare].name} stands untouched`);
    // The drain's job is to swallow what touches it — acid included — so
    // only the things that do not eat are expected to still have their acid.
    if (spare !== M.drain) assert.ok(count(keep, M.acid) > 0, 'and the acid that spilled over it lives');
  }
});

test('acid that touches a charge lights both cells', () => {
  const w = new World(16, 16);
  basin(w, 16, 16);
  w.set(8 * 16 + 8, M.acid);
  w.set(8 * 16 + 9, M.nitro);
  advance(w, 2);
  assert.strictEqual(count(w, M.acid), 0, 'the acid gave up its cell');
  assert.strictEqual(count(w, M.nitro), 0, 'and the nitro its');
  assert.ok(count(w, M.fire) >= 1, 'as fire');
});

test('acid meeting steam turns caustic', () => {
  const w = new World(20, 30);
  basin(w, 20, 30);
  for (let x = 6; x < 14; x++) w.set(20 * 20 + x, M.acid);
  for (let y = 2; y < 20; y++) for (let x = 6; x < 14; x++) w.set(y * 20 + x, M.steam);
  let saw = false;
  for (let n = 0; n < 900 && !saw; n++) { w.step(); saw = count(w, M.caustic) > 0; }
  assert.ok(saw, 'somewhere the acid turned to caustic gas');
});

test('spent acid dies on the first thing it cannot dissolve', () => {
  const w = new World(16, 16);
  basin(w, 16, 16);
  w.set(8 * 16 + 6, M.acid);
  w.set(8 * 16 + 7, M.glass);
  w.life[8 * 16 + 6] = 40;
  advance(w, 3);
  assert.strictEqual(count(w, M.acid), 0, 'the spent acid is gone');
  assert.strictEqual(count(w, M.glass), 1, 'the glass never was in danger');
});

test('lithium gives acid its hydrogen instead of dissolving', () => {
  const w = chamber(M.lithium);
  // The lithium powder floats on the acid it sits in, so the two stay married.
  pour(w, M.acid, 3);
  // The bites run hot enough to light the lithium eventually; the hydrogen
  // has to be caught while it is born, before the chain eats it.
  let sawHydrogen = false;
  for (let n = 0; n < 500 && !sawHydrogen; n++) { w.step(); sawHydrogen = count(w, M.hydrogen) > 0; }
  assert.ok(sawHydrogen, 'the first bite gave hydrogen, not nothing');
  advance(w, 100);
  assert.strictEqual(count(w, M.lithium), 0, 'and the lithium went');
});

test('caustic gas eats like the liquid it came from', () => {
  const w = chamber(M.wood);
  for (let y = w.height - 7; y < w.height - 4; y++) for (let x = 1; x < w.width - 1; x++) w.set(y * w.width + x, M.caustic);
  advance(w, 600);
  assert.strictEqual(count(w, M.wood), 0, 'the gas ate the wood beneath it');
});

test('acid is the heavy liquid and caustic the floating one', () => {
  assert.ok(materials[M.acid].density > materials[M.water].density, 'acid sinks through water');
  assert.ok(materials[M.caustic].density > materials[M.steam].density, 'caustic hangs heavier than steam');
  assert.strictEqual(materials[M.caustic].phase, 'gas');
  assert.strictEqual(materials[M.acid].phase, 'liquid');
});
