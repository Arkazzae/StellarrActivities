// Parity fixes from the TPT physics audit: the two table-driven reads of the
// pressure field that Pyre was missing — coal sitting out a flame under a
// heavy head of air, and the sponge's drink-or-spill gate at |pv| = 3.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world.ts';
import { M } from '../src/materials.ts';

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