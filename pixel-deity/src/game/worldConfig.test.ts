import test from 'node:test';
import assert from 'node:assert/strict';
import { packSave, restoreWorld, serializeWorld, unpackSave } from '../stellarr/save.ts';
import { seedStarterCivilizations, stepWorld } from './simulation.ts';
import type { WorldState } from './types.ts';
import {
  configFromTemplate,
  createWorld,
  matchingTemplate,
  TEMPLATE_ORDER,
  WORLD_SIZES,
  type WorldConfig,
} from './worldConfig.ts';
import { createRng, generateWorld, isWaterTile } from './worldGen.ts';

function landShare(world: WorldState): number {
  let land = 0;
  for (const tile of world.tiles) if (!isWaterTile(tile.type)) land++;
  return land / world.tiles.length;
}

test('the classic template builds the same world as the classic start', () => {
  const fromConfig = createWorld(configFromTemplate('classic', 4242));
  const classic = generateWorld('random', 4242);
  seedStarterCivilizations(classic);
  assert.equal(JSON.stringify(fromConfig.tiles), JSON.stringify(classic.tiles));
  assert.equal(fromConfig.units.length, classic.units.length);
  assert.equal(fromConfig.kingdoms.length, 4);
});

test('every size builds a world of its own dimensions', () => {
  for (const size of ['small', 'large', 'huge'] as const) {
    const world = createWorld({ ...configFromTemplate('classic', 77), size });
    assert.equal(world.width, WORLD_SIZES[size].width);
    assert.equal(world.height, WORLD_SIZES[size].height);
    assert.equal(world.tiles.length, world.width * world.height);
    assert.ok(landShare(world) > 0.15, `${size} world should have land`);
  }
});

test('an uninhabited world without wildlife stays empty while it runs', () => {
  const world = createWorld({ ...configFromTemplate('classic', 909), races: [], wildlife: false });
  assert.equal(world.kingdoms.length, 0);
  assert.equal(world.units.length, 0);
  const rng = createRng(3);
  for (let i = 0; i < 400; i++) stepWorld(world, 0.5, rng);
  assert.equal(world.units.length, 0);
  assert.equal(world.wildlife, false);
});

test('only the chosen races found villages', () => {
  const world = createWorld({ ...configFromTemplate('classic', 5151), races: ['orcs', 'elves'] });
  const races = world.kingdoms.map((k) => k.race).sort();
  assert.deepEqual(races, ['elves', 'orcs']);
});

test('the blank canvas is open sea and sea level moves the coastline', () => {
  const blank = createWorld(configFromTemplate('canvas', 12));
  assert.equal(landShare(blank), 0);
  assert.equal(blank.units.length, 0);

  const base: WorldConfig = configFromTemplate('classic', 31337);
  const low = generateWorld('random', 31337, 240, 156, { ...base.terrain, sea: 'low' });
  const high = generateWorld('random', 31337, 240, 156, { ...base.terrain, sea: 'high' });
  assert.ok(landShare(low) > landShare(high) + 0.05);
});

test('climate and forest settings change biomes and tree cover', () => {
  const count = (world: WorldState, test: (tile: WorldState['tiles'][number]) => boolean): number =>
    world.tiles.filter(test).length;
  const terrain = { sea: 'normal', climate: 'temperate', forests: 'normal' } as const;
  const cold = generateWorld('continent', 88, 240, 156, { ...terrain, climate: 'cold' });
  const warm = generateWorld('continent', 88, 240, 156, { ...terrain, climate: 'warm' });
  assert.ok(count(cold, (t) => t.biome === 'snow') > count(warm, (t) => t.biome === 'snow'));
  const sparse = generateWorld('continent', 88, 240, 156, { ...terrain, forests: 'sparse' });
  const lush = generateWorld('continent', 88, 240, 156, { ...terrain, forests: 'lush' });
  const trees = (t: WorldState['tiles'][number]): boolean => t.flora !== 'none' && t.flora !== 'bush' && !t.flora.endsWith('ore');
  assert.ok(count(lush, trees) > count(sparse, trees) * 2);
});

test('a template stops matching once a setting changes', () => {
  for (const id of TEMPLATE_ORDER) assert.equal(matchingTemplate(configFromTemplate(id, 1)), id);
  const custom = configFromTemplate('classic', 1);
  custom.terrain.climate = 'warm';
  assert.equal(matchingTemplate(custom), null);
});

test('a large customized world survives a save round-trip', async () => {
  const world = createWorld({
    ...configFromTemplate('islands', 6060),
    terrain: { sea: 'high', climate: 'cold', forests: 'lush' },
    wildlife: false,
  });
  const rng = createRng(9);
  for (let i = 0; i < 120; i++) stepWorld(world, 1 / 30, rng);
  world.tiles[12 * world.width + 12].type = 'grass';

  const packed = await packSave(serializeWorld(world));
  assert.ok(JSON.stringify(packed).length < 64 * 1024, 'save must fit the host frame');
  const stored = await unpackSave(packed);
  assert.ok(stored);
  const restored = restoreWorld(stored);
  assert.ok(restored);
  assert.equal(restored.width, WORLD_SIZES.large.width);
  assert.equal(restored.height, WORLD_SIZES.large.height);
  assert.deepEqual(restored.terrain, world.terrain);
  assert.equal(restored.wildlife, false);
  const project = (w: WorldState): string =>
    w.tiles.map((t) => `${t.type}|${t.biome}|${t.flora}|${t.road ?? 0}|${t.kingdomId}`).join(',');
  assert.equal(project(restored), project(world));
  assert.equal(restored.units.length, world.units.length);
});

test('a classic-size v1 record still restores', () => {
  const world = generateWorld('continent', 2020);
  seedStarterCivilizations(world);
  const save = serializeWorld(world) as Record<string, unknown>;
  const v1 = { ...save, v: 1 } as typeof save;
  delete v1.width;
  delete v1.height;
  delete v1.terrain;
  delete v1.wildlife;
  const restored = restoreWorld(v1 as never);
  assert.ok(restored);
  assert.equal(restored.width, 240);
  assert.equal(restored.kingdoms.length, world.kingdoms.length);
});
