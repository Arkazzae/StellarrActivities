import test from 'node:test';
import assert from 'node:assert/strict';
import type { Kingdom, WorldState } from '../game/types.ts';
import { POWERS } from '../game/powers.ts';
import { configFromTemplate, createWorld } from '../game/worldConfig.ts';
import { applyPower, findUnitAt } from './act.ts';
import { hurtBuilding } from './cities.ts';
import { secede } from './realms.ts';
import { simOf, type Sim } from './sim.ts';
import { beginOmen, cropFactor, cycleWeather } from './sky.ts';
import { diplomacySnapshot } from './snapshot.ts';
import { declareWar, formOrJoinAlliance, makePeaceBetween, makePeaceForWar } from './wars.ts';
import { tickWorld } from './world.ts';

const smallWorld = (seed = 21): WorldState => createWorld({ ...configFromTemplate('classic', seed), size: 'small' });

function run(sim: Sim, seconds: number): void {
  for (let i = 0; i < seconds * 20; i++) tickWorld(sim);
}

const meadow = (world: WorldState): number => {
  const sim = simOf(world);
  return world.tiles.findIndex((tile, i) => tile.type === 'grass' && tile.kingdomId === 0 && i % sim.w > 12 && i % sim.w < sim.w - 12 && i > sim.w * 12);
};

test('every power works, paused or running, in the middle and at the edge of the map', () => {
  const world = smallWorld();
  const sim = simOf(world);
  const [home] = world.kingdoms;
  for (const power of POWERS) {
    for (const [x, y] of [[home.capitalX, home.capitalY], [0, 0], [world.width - 1, world.height - 1], [-4, 9]]) {
      applyPower(world, power.id, x, y, 3);
    }
    run(sim, 1);
  }
  run(sim, 5);
  assert.ok(world.totalExplosions > 0);
});

test('painted ground is reported to the renderer and to pathfinding at once', () => {
  const world = smallWorld();
  const sim = simOf(world);
  const at = meadow(world);
  sim.changed.length = 0;
  sim.changedFlag.fill(0);
  applyPower(world, 'deep_ocean', at % sim.w, Math.floor(at / sim.w), 6);
  assert.equal(world.tiles[at].type, 'deep_ocean');
  assert.ok(sim.changed.includes(at));
  assert.equal(sim.walk[at], 0);
  assert.ok(sim.sail[at] > 0);
});

test('people put down on free land found a realm of their own', () => {
  const world = createWorld({ ...configFromTemplate('classic', 33), races: [], wildlife: false });
  const sim = simOf(world);
  const at = world.tiles.findIndex((tile, i) => tile.type === 'grass' && i % sim.w > 60 && i % sim.w < 180 && i > sim.w * 60 && i < sim.w * 100);
  for (let n = 0; n < 4; n++) applyPower(world, 'spawn_humans', (at % sim.w) + n % 2, Math.floor(at / sim.w), 1);
  assert.ok(findUnitAt(world, (at % sim.w) + 0.5, Math.floor(at / sim.w) + 0.5));
  run(sim, 15);
  assert.equal(world.kingdoms.length, 1);
  assert.equal(world.kingdoms[0].race, 'humans');
  assert.ok(Math.hypot(world.kingdoms[0].capitalX - (at % sim.w), world.kingdoms[0].capitalY - Math.floor(at / sim.w)) < 12);
});

function neighbours(world: WorldState): [Sim, Kingdom, Kingdom] {
  const sim = simOf(world);
  run(sim, 90);
  assert.ok(world.kingdoms.length >= 2);
  return [sim, world.kingdoms[0], world.kingdoms[1]];
}

test('war, peace and leagues change what realms are to each other', () => {
  const [sim, a, b] = neighbours(smallWorld(8));
  makePeaceBetween(sim, a, b);
  formOrJoinAlliance(sim, a, b);
  assert.ok(a.allianceId !== null && a.allianceId === b.allianceId);
  const war = declareWar(sim, a, b, 'conquest');
  assert.ok(war, 'breaking a league is possible');
  assert.notEqual(a.allianceId ?? -1, b.allianceId ?? -2);
  assert.ok(a.wars.includes(b.id) && b.wars.includes(a.id));
  assert.equal(declareWar(sim, a, b, 'conquest'), null, 'once is enough');
  const view = diplomacySnapshot(sim.world);
  assert.equal(view.kingdoms.find((k) => k.id === a.id)?.relations.find((r) => r.otherId === b.id)?.status, 'war');
  makePeaceForWar(sim, war);
  assert.ok(!a.wars.includes(b.id) && !b.wars.includes(a.id));
  assert.ok(!sim.world.activeWars.includes(war));
});

test('a town that breaks away becomes a realm at war with its old crown', () => {
  const world = smallWorld(3);
  const sim = simOf(world);
  for (let n = 0; n < 24 && !world.cities.some((c) => !c.isCapital && c.population > 4); n++) run(sim, 10);
  const city = world.cities.find((c) => !c.isCapital && c.population > 4);
  assert.ok(city, 'a second town exists by now');
  const mother = city.kingdomId;
  const rebel = secede(sim, city, 'independence');
  assert.ok(rebel);
  assert.equal(city.kingdomId, rebel.id);
  assert.ok(rebel.wars.includes(mother));
  run(sim, 10);
});

test('a struck house flashes for a moment, not forever', () => {
  const world = smallWorld();
  const sim = simOf(world);
  const [house] = world.buildings;
  hurtBuilding(sim, house, 5);
  assert.ok(house.hitFlash > 0);
  run(sim, 1);
  assert.ok(house.hitFlash <= 0);
});

test('weather and omens bend the harvest', () => {
  const sim = simOf(smallWorld());
  const seen = new Set([0, 1, 2].map(() => cycleWeather(sim).state));
  assert.equal(seen.size, 3);
  const before = cropFactor(sim);
  beginOmen(sim, 'golden_harvest');
  assert.ok(cropFactor(sim) > before);
  assert.equal(sim.world.events[0].key, 'omen_golden_harvest');
});
