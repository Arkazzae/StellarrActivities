import test from 'node:test';
import assert from 'node:assert/strict';
import type { WorldState } from '../game/types.ts';
import { configFromTemplate, createWorld } from '../game/worldConfig.ts';
import { CHRONICLE_LENGTH } from './chronicle.ts';
import { MAX_KINGDOMS, simOf, TICK } from './sim.ts';
import { advance, tickWorld } from './world.ts';

/** What must hold at any moment, whatever the world went through. */
function checkWorld(world: WorldState): void {
  const sim = simOf(world);
  const at = `at ${world.time.toFixed(1)} s`;
  const ids = new Set<number>();
  for (const list of [world.units, world.buildings, world.kingdoms, world.cities, world.parties, world.boats, world.caravans]) {
    for (const item of list) {
      assert.ok(!ids.has(item.id), `id ${item.id} used twice ${at}`);
      ids.add(item.id);
      assert.ok(item.id < world.nextId);
    }
  }
  for (const u of world.units) {
    assert.ok(u.x >= 0 && u.y >= 0 && u.x < world.width && u.y < world.height, `${u.kind} ${u.id} at ${u.x},${u.y} ${at}`);
    assert.ok(Number.isFinite(u.hp) && Number.isFinite(u.vx) && Number.isFinite(u.mood), `${u.kind} ${u.id} has numbers ${at}`);
    assert.equal(sim.units.get(u.id), u);
    if (u.kingdomId) assert.ok(sim.kingdoms.has(u.kingdomId), `subject of a lost realm ${at}`);
  }
  assert.equal(sim.units.size, world.units.length);
  assert.equal(sim.buildings.size, world.buildings.length);
  for (const b of world.buildings) {
    assert.equal(sim.site[b.ty * world.width + b.tx], b.id, `${b.kind} stands where the map says ${at}`);
    assert.ok(sim.cities.has(b.cityId ?? 0), `${b.kind} belongs to a town ${at}`);
  }
  const slots = new Set<number>();
  for (const k of world.kingdoms) {
    assert.ok(k.slot >= 1 && k.slot <= MAX_KINGDOMS && !slots.has(k.slot), `slot ${k.slot} ${at}`);
    slots.add(k.slot);
    for (const what of ['food', 'wood', 'stone', 'gold'] as const) assert.ok(k[what] >= -0.001, `${k.name} owes ${what} ${at}`);
    for (const foe of k.wars) assert.ok(sim.kingdoms.get(foe)?.wars.includes(k.id), `war is mutual ${at}`);
  }
  for (const c of world.cities) assert.ok(sim.kingdoms.has(c.kingdomId), `${c.name} has a crown ${at}`);
  for (const boat of world.boats) for (const id of boat.passengerIds) assert.equal(sim.units.get(id)?.boatId ?? boat.id, boat.id);
  assert.ok(world.events.length <= CHRONICLE_LENGTH);
}

for (const [template, seed] of [['classic', 42], ['islands', 11]] as const) {
  test(`five minutes of a ${template} world stay sound and are never dull`, () => {
    const world = createWorld(configFromTemplate(template, seed));
    const sim = simOf(world);
    const told = new Map<string, number>();
    let newest = 0;
    let quiet = 0;
    let longest = 0;
    for (let i = 1; i <= 300 / TICK; i++) {
      tickWorld(sim);
      quiet += TICK;
      for (const event of world.events) {
        if (event.id <= newest) break;
        told.set(event.key, (told.get(event.key) ?? 0) + 1);
        quiet = 0;
      }
      newest = Math.max(newest, world.events[0]?.id ?? 0);
      longest = Math.max(longest, quiet);
      if (i % 400 === 0) checkWorld(world);
    }
    assert.ok(told.size >= 14, `only ${[...told.keys()].join(', ')}`);
    assert.ok(told.has('city_founded') && told.has('new_era'));
    assert.ok([...told.keys()].some((key) => key.startsWith('war_') || key.startsWith('siege') || key === 'battle'), 'somebody fights');
    assert.ok([...told.keys()].some((key) => key.startsWith('omen_')), 'the sky speaks');
    assert.ok(longest < 45, `${longest.toFixed(0)} s without news`);
    assert.ok(sim.people > 90, `${sim.people} people`);
    assert.ok(sim.people <= sim.peopleCap + 60);
  });
}

test('the same seed tells the same story', () => {
  const [a, b] = [0, 1].map(() => {
    const world = createWorld(configFromTemplate('classic', 5));
    for (let i = 0; i < 1600; i++) tickWorld(simOf(world));
    return world;
  });
  assert.deepEqual(a.events, b.events);
  assert.deepEqual(a.units.map((u) => [u.id, u.x, u.y, u.hp]), b.units.map((u) => [u.id, u.x, u.y, u.hp]));
});

test('real time drives the clock at the chosen speed and never hoards debt', () => {
  const world = createWorld({ ...configFromTemplate('classic', 9), size: 'small' });
  const start = world.time;
  for (let i = 0; i < 60; i++) advance(world, 1 / 60, 1);
  assert.ok(Math.abs(world.time - start - 1) < 0.11, `${world.time - start}`);
  const sim = simOf(world);
  assert.ok(sim.alpha >= 0 && sim.alpha <= 1);
  advance(world, 0.05, 0);
  const paused = world.time;
  advance(world, 0.05, 0);
  assert.equal(world.time, paused);
  advance(world, 30, 1);
  assert.ok(world.time - paused < 0.5, 'a tab left alone does not catch up at once');
});
