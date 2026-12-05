// Parity fixes from the TPT physics audit: the two table-driven reads of the
// pressure field that Pyre was missing — coal sitting out a flame under a
// heavy head of air, and the sponge's drink-or-spill gate at |pv| = 3.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world.ts';
import { M } from '../src/materials.ts';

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