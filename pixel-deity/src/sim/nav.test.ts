import test from 'node:test';
import assert from 'node:assert/strict';
import type { WorldState } from '../game/types.ts';
import { generateWorld } from '../game/worldGen.ts';
import { buildFields, clearLine, downhill, fieldTo, findPath } from './nav.ts';
import { simOf, touch, type Sim } from './sim.ts';

/** A meadow split by a ridge with one pass through it, at x 20, y 30. */
function valley(): { world: WorldState; sim: Sim } {
  const world = generateWorld('blank', 1, 60, 40);
  world.tiles.forEach((tile, i) => {
    const x = i % 60;
    const y = Math.floor(i / 60);
    const rim = x === 0 || y === 0 || x === 59 || y === 39;
    tile.type = rim ? 'deep_ocean' : x === 20 && y !== 30 ? 'mountain' : 'grass';
    tile.flora = 'none';
  });
  return { world, sim: simOf(world) };
}

test('paths go around what cannot be crossed', () => {
  const { sim } = valley();
  assert.equal(clearLine(sim, 10.5, 10.5, 30.5, 10.5), false);
  assert.equal(clearLine(sim, 10.5, 30.5, 30.5, 30.5), true);
  sim.pathBudget = 1e6;
  const path = findPath(sim, 10.5, 24.5, 30.5, 24.5);
  assert.ok(path && path.length > 0);
});

test('a flow field leads from everywhere to its goal, through the pass', () => {
  const { sim } = valley();
  const goal = 10 * 60 + 40;
  let field = fieldTo(sim, goal);
  for (let n = 0; n < 50 && !field; n++) {
    buildFields(sim);
    field = fieldTo(sim, goal);
  }
  assert.ok(field);
  let at = 10 * 60 + 5;
  let crossed = false;
  for (let n = 0; n < 400 && at !== goal; n++) {
    const next = downhill(sim, field, at);
    assert.ok(next >= 0 && next !== at);
    assert.ok(sim.walk[next] > 0);
    if (next % 60 === 20) crossed = Math.floor(next / 60) === 30;
    at = next;
  }
  assert.equal(at, goal);
  assert.ok(crossed);
});

test('closing the pass is noticed by new paths', () => {
  const { world, sim } = valley();
  world.tiles[30 * 60 + 20].type = 'mountain';
  touch(sim, 30 * 60 + 20);
  sim.pathBudget = 1e6;
  assert.equal(findPath(sim, 10.5, 24.5, 30.5, 24.5), null);
});
