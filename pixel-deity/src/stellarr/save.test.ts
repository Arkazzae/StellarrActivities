import test from 'node:test';
import assert from 'node:assert/strict';
import { seedStarterCivilizations, stepWorld } from '../game/simulation.ts';
import { WORLD_HEIGHT, WORLD_WIDTH, type WorldState } from '../game/types.ts';
import { createRng, generateWorld } from '../game/worldGen.ts';
import { applyWorldSave, compactUnits, packSave, serializeWorld, unpackSave } from './save.ts';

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
/** A world that has lived long enough to have boats, a chronicle and lineage. */
function livedWorld(): WorldState {
  const world = generateWorld('archipelago', 4242, WORLD_WIDTH, WORLD_HEIGHT);
  seedStarterCivilizations(world);
  const rng = createRng(7);
  for (let i = 0; i < 240; i++) stepWorld(world, 1 / 30, rng);
  return world;
}

test('the id counter, boats, caravans, chronicle and lineage come back', () => {
  const world = livedWorld();
  const sailor = world.units.find((u) => u.kind !== 'dragon')!;
  world.boats.push({
    id: world.nextId++, kingdomId: sailor.kingdomId, race: 'humans', kind: 'transport', state: 'docked',
    x: 5.5, y: 5.5, vx: 0, vy: 0, angle: 0, hp: 40, homePortX: 5, homePortY: 5, targetX: 5, targetY: 5,
    targetKingdomId: 0, passengerIds: [sailor.id], cargoAmount: 0, stateTimer: 0,
    path: [{ x: 1, y: 1 }],
  } as WorldState['boats'][number]);
  sailor.onBoat = true;
  sailor.boatId = world.boats.at(-1)!.id;
  world.events.push({ id: world.nextId++, year: 3, text: 'marker', kind: 'kingdom' });

  const restored = generateWorld('archipelago', 4242, WORLD_WIDTH, WORLD_HEIGHT);
  assert.equal(applyWorldSave(restored, serializeWorld(world)), true);
  assert.equal(restored.nextId, world.nextId);
  assert.equal(restored.boats.length, world.boats.length);
  assert.equal(restored.boats.at(-1)!.path, undefined, 'paths are recomputed, not stored');
  assert.equal(restored.caravans?.length ?? 0, world.caravans?.length ?? 0);
  assert.ok(restored.events.some((event) => event.text === 'marker'));
  const back = restored.units.find((u) => u.id === sailor.id)!;
  assert.equal(back.onBoat, true, 'a sailor with a saved boat stays aboard');
  for (const unit of world.units) {
    assert.ok(restored.genealogy?.[unit.id] || !world.genealogy?.[unit.id], `lineage of ${unit.id} kept`);
  }
});

test('an older record without the counter or boats still loads safely', () => {
  const world = livedWorld();
  const sailor = world.units[0];
  sailor.onBoat = true;
  sailor.boatId = 987654;
  const save = serializeWorld(world) as Record<string, unknown>;
  delete save.nextId;
  delete save.boats;
  delete save.caravans;
  delete save.events;
  delete save.genealogy;

  const restored = generateWorld('archipelago', 4242, WORLD_WIDTH, WORLD_HEIGHT);
  assert.equal(applyWorldSave(restored, save as never), true);
  const used = [...restored.units, ...restored.buildings, ...restored.kingdoms, ...(restored.cities ?? [])]
    .map((item) => item.id);
  assert.ok(restored.nextId > Math.max(...used), 'new ids never collide with restored ones');
  const back = restored.units.find((u) => u.id === sailor.id)!;
  assert.equal(back.onBoat, false, 'a sailor whose boat is gone is set ashore');
  assert.equal(back.boatId, null);
});

test('a compacted save still restores a playable world', () => {
  const world = livedWorld();
  const save = serializeWorld(world) as Record<string, unknown>;
  // Force the compact path the host budget would trigger on a crowded world.
  const units = compactUnits(world.units);
  const restored = generateWorld('archipelago', 4242, WORLD_WIDTH, WORLD_HEIGHT);
  assert.equal(applyWorldSave(restored, { ...save, units } as never), true);
  const rng = createRng(11);
  for (let i = 0; i < 120; i++) stepWorld(restored, 1 / 30, rng);
  assert.ok(restored.units.length > 0);
});
