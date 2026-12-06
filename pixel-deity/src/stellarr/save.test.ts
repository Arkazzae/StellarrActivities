import test from 'node:test';
import assert from 'node:assert/strict';
import { seedStarterCivilizations, stepWorld } from '../game/simulation.ts';
import { WORLD_HEIGHT, WORLD_WIDTH, type WorldState } from '../game/types.ts';
import { createRng, generateWorld } from '../game/worldGen.ts';
import { applyWorldSave, packSave, serializeWorld, unpackSave } from './save.ts';

test('a packed save survives gzip round-trip and restores the world', async () => {
  const world = generateWorld('archipelago', 4242, WORLD_WIDTH, WORLD_HEIGHT);
  seedStarterCivilizations(world);
  const rng = createRng(7);
  for (let i = 0; i < 240; i++) stepWorld(world, 1 / 30, rng);
  world.tiles[10 * world.width + 10].type = 'grass';
  world.tiles[10 * world.width + 10].flora = 'oak';

  const packed = await packSave(serializeWorld(world));
  const stored = await unpackSave(packed);
  assert.ok(stored);
  const restored = generateWorld('archipelago', 4242, WORLD_WIDTH, WORLD_HEIGHT);
  assert.equal(applyWorldSave(restored, stored), true);

  const project = (tiles: WorldState["tiles"]): string[] =>
    tiles.map((tile) =>
      `${tile.type}|${tile.biome}|${tile.flora}|${tile.road ?? 0}|${tile.kingdomId}|${tile.cityId ?? 0}`,
    );
  assert.deepEqual(project(restored.tiles), project(world.tiles));
  assert.equal(restored.units.length, world.units.length);
});

test('a serialized world restores tiles, actors and counters exactly', () => {
  const world = generateWorld('archipelago', 4242, WORLD_WIDTH, WORLD_HEIGHT);
  seedStarterCivilizations(world);
  const rng = createRng(7);
  for (let i = 0; i < 240; i++) stepWorld(world, 1 / 30, rng);
  // Paint a few tiles so the save sees player edits, not just generation.
  world.tiles[10 * world.width + 10].type = 'grass';
  world.tiles[10 * world.width + 10].flora = 'oak';
  world.terrainDirty = true;

  const save = serializeWorld(world);
  const restored = generateWorld('archipelago', 4242, WORLD_WIDTH, WORLD_HEIGHT);
  assert.equal(applyWorldSave(restored, save), true);

  const project = (tiles: WorldState["tiles"]): string[] =>
    tiles.map((tile) =>
      `${tile.type}|${tile.biome}|${tile.flora}|${tile.road ?? 0}|${tile.kingdomId}|${tile.cityId ?? 0}`,
    );
  assert.deepEqual(project(restored.tiles), project(world.tiles));
  assert.equal(restored.units.length, world.units.length);
  assert.equal(restored.buildings.length, world.buildings.length);
  assert.equal(restored.kingdoms.length, world.kingdoms.length);
  assert.equal(restored.time, world.time);
  assert.equal(restored.year, world.year);
  assert.equal(restored.totalDeaths, world.totalDeaths);
  assert.equal(restored.units[0]?.name, world.units[0]?.name);
});

test('a save from another seed or version is refused', () => {
  const world = generateWorld('archipelago', 4242, WORLD_WIDTH, WORLD_HEIGHT);
  const save = serializeWorld(world);
  const other = generateWorld('archipelago', 999, WORLD_WIDTH, WORLD_HEIGHT);
  assert.equal(applyWorldSave(other, save), false);
  assert.equal(applyWorldSave(other, { ...save, v: 99 }), false);
});