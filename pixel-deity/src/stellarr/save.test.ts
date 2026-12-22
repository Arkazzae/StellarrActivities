import test from 'node:test';
import assert from 'node:assert/strict';
import type { ActivityState } from '@stellarr/sdk';
import type { TileData, Unit, WorldState } from '../game/types.ts';
import { configFromTemplate, createWorld } from '../game/worldConfig.ts';
import { generateWorld } from '../game/worldGen.ts';
import { applyPower } from '../sim/act.ts';
import { simOf } from '../sim/sim.ts';
import { tickWorld } from '../sim/world.ts';
import { packSave, packWorld, restoreWorld, serializeWorld, unpackSave } from './save.ts';

function run(world: WorldState, seconds: number): void {
  const sim = simOf(world);
  for (let i = 0; i < seconds * 20; i++) tickWorld(sim);
}

/** One lived-in world for the whole file; tests only read it. */
const lived = createWorld(configFromTemplate('classic', 42));
run(lived, 150);
applyPower(lived, 'jungle', 30, 30, 6);
applyPower(lived, 'road', 60, 60, 3);

const ground = (tile: TileData): string =>
  `${tile.type}|${tile.biome}|${tile.flora}|${tile.road ?? 0}|${tile.kingdomId}|${tile.cityId ?? 0}`;

test('a world comes back from its packed record', async () => {
  const packed = await packWorld(lived);
  const stored = await unpackSave(JSON.parse(JSON.stringify(packed)) as ActivityState);
  assert.ok(stored);
  const back = restoreWorld(stored);
  assert.ok(back);

  assert.deepEqual(back.tiles.map(ground), lived.tiles.map(ground));
  for (const key of ['time', 'year', 'month', 'totalDeaths', 'totalExplosions', 'wildlife'] as const) assert.equal(back[key], lived[key], key);
  assert.equal(back.omen.id, lived.omen.id);
  assert.equal(back.weather.state, lived.weather.state);
  assert.deepEqual(back.kingdoms.map((k) => [k.id, k.name, k.slot, k.era, k.kingId, k.researchedTechs]),
    lived.kingdoms.map((k) => [k.id, k.name, k.slot, k.era, k.kingId, k.researchedTechs]));
  assert.deepEqual(back.cities.map((c) => [c.id, c.name, c.tx, c.ty, c.kingdomId]), lived.cities.map((c) => [c.id, c.name, c.tx, c.ty, c.kingdomId]));
  assert.deepEqual(back.events.map((e) => [e.id, e.key, e.args]), lived.events.map((e) => [e.id, e.key, e.args]));

  const living = lived.units.filter((u) => u.hp > 0);
  assert.equal(back.units.length, living.length);
  const units = new Map(back.units.map((u) => [u.id, u]));
  for (const u of living) {
    const v = units.get(u.id);
    assert.ok(v, `unit ${u.id}`);
    assert.deepEqual([v.kind, v.role, v.name, v.house, v.sex, v.kingdomId, v.cityId, v.side], [u.kind, u.role, u.name, u.house, u.sex, u.kingdomId, u.cityId, u.side]);
    assert.ok(Math.hypot(v.x - u.x, v.y - u.y) < 0.5, 'within half a tile');
    assert.ok(Math.abs(v.hp / v.maxHp - u.hp / u.maxHp) < 0.05);
    assert.deepEqual(Object.keys(v).sort(), Object.keys(u).sort());
  }
  const buildings = new Map(back.buildings.map((b) => [b.id, b]));
  for (const b of lived.buildings) {
    const c = buildings.get(b.id);
    assert.ok(c);
    assert.deepEqual([c.kind, c.race, c.tx, c.ty, c.cityId, c.kingdomId, c.maxHp], [b.kind, b.race, b.tx, b.ty, b.cityId, b.kingdomId, b.maxHp]);
  }
});

test('a restored world goes on living, with ids nobody uses yet', () => {
  const back = restoreWorld(serializeWorld(lived));
  assert.ok(back);
  const used = [...back.units, ...back.buildings, ...back.kingdoms, ...back.cities, ...back.parties].map((item) => item.id);
  assert.ok(back.nextId > Math.max(...used));
  run(back, 20);
  assert.ok(back.units.length > 40);
  assert.ok(back.time > lived.time + 19);
});

test('a tight host gets a leaner record of the same world', async () => {
  const full = await packWorld(lived);
  const lean = await packWorld(lived, { limit: 1 });
  assert.ok(lean.blob.length < full.blob.length * 0.85, `${lean.blob.length} of ${full.blob.length}`);
  const back = restoreWorld((await unpackSave(lean))!);
  assert.ok(back);
  assert.equal(back.units.length, lived.units.filter((u) => u.hp > 0).length);
  assert.ok(back.units.every((u) => !['humans', 'elves', 'dwarves', 'orcs'].includes(u.kind) || (u.name !== '' && u.house !== '')), 'names are made up again');
  const king = lived.units.find((u) => u.role === 'king')!;
  assert.equal(back.units.find((u) => u.id === king.id)?.name, king.name, 'rulers keep theirs');
});

test('records that are not ours, damaged or from the future are refused', async () => {
  const save = serializeWorld(lived) as Record<string, unknown>;
  assert.equal(restoreWorld({ ...save, v: 99 } as ActivityState), null);
  assert.equal(restoreWorld({ v: 3 }), null);
  assert.equal(await unpackSave({ v: 3, blob: 'bm90IGd6aXA=' }), null);
  assert.equal(await unpackSave(null), null);
  const { error } = console;
  console.error = () => {};
  try {
    assert.equal(restoreWorld({ ...save, ground: 'AAAA' } as ActivityState), null);
  } finally {
    console.error = error;
  }
});

/** What the second version of the game stored for a village with a boat out at sea. */
async function oldRecord(): Promise<ActivityState> {
  const world = generateWorld('archipelago', 4242);
  const { width, height } = world;
  const at = world.tiles.findIndex((tile, i) => tile.type === 'grass' && i > width * 40 && i % width > 20 && i % width < width - 20);
  const x = at % width;
  const y = Math.floor(at / width);
  const runs = (value: number): number[] => [1, at, value + 1, 6, 1, width * height - at - 6];
  const unit = (id: number, extra: Partial<Unit> & Record<string, unknown> = {}): Record<string, unknown> => ({
    id, kind: 'humans', role: 'villager', name: `Unit ${id}`, familyName: 'Ashdown', kingdomId: 3, cityId: 4, x: x + 0.5, y: y + 0.5,
    vx: 0, vy: 0, hp: 30, maxHp: 60, damage: 6, speed: 3, age: 500, kills: 0, traits: ['wise'], facing: 1, targetX: 3, targetY: 3,
    aiTimer: 1, favorite: false, onBoat: false, altitude: 0, carryType: 'wood', carryAmount: 4, ...extra,
  });
  const save = {
    v: 2, seed: 4242, preset: 'archipelago', width, height, terrain: { sea: 'normal', climate: 'temperate', forests: 'normal' },
    wildlife: true, time: 130, year: 14, month: 1, totalDeaths: 5, totalExplosions: 1, weather: null,
    // A street, stored as a plant, on the first of six tiles.
    changedRuns: [at, 1], changedValues: btoa(String.fromCharCode(5 | (1 << 4), 15)),
    kingdomRuns: runs(3), cityRuns: runs(4),
    units: [unit(10, { role: 'king', name: 'Bronek' }), unit(11), unit(12, { onBoat: true, boatId: 77, x: 1.5, y: 1.5 }), { id: 13, kind: 'gryphon' }],
    buildings: [{ id: 20, kind: 'house', race: 'humans', kingdomId: 3, cityId: 4, tx: x + 2, ty: y, hp: 90, maxHp: 120, level: 1, hitFlash: 0 }],
    kingdoms: [{
      id: 3, name: 'Dawnmark', race: 'humans', color: 'rgba(59, 130, 246, 0.25)', borderColor: '#60a5fa', capitalX: x, capitalY: y, kingId: 10,
      food: 50, wood: 5, stone: 5, gold: 5, population: 3, tileCount: 6, wars: [], foundedYear: 1, bannerSeed: 5, buildCooldown: 0, spawnCooldown: 0,
      researchedTechs: ['gathering', 'agriculture', 'alchemy'], relations: { 9: { opinion: -20, status: 'neutral', truceUntilYear: 0, tradeCount: 0, factors: [] } },
    }],
    cities: [{ id: 4, name: 'Dawnmark', kingdomId: 3, race: 'humans', tx: x, ty: y, isCapital: true, loyalty: 90, unrestTimer: 0, foundedYear: 1, population: 3, tileCount: 6 }],
    alliances: [], wars: [], nextId: 100,
    boats: [{ id: 77, kingdomId: 3, race: 'humans', kind: 'transport', passengerIds: [12] }], caravans: [],
    events: [{ id: 50, year: 3, text: 'Powstało królestwo Dawnmark', kind: 'kingdom' }],
    genealogy: {},
  };
  return (await unpackSave(await packSave(save as unknown as ActivityState)))!;
}

test('a world saved by the previous version still loads and lives on', async () => {
  const world = restoreWorld(await oldRecord());
  assert.ok(world);
  const [kingdom] = world.kingdoms;
  assert.equal(kingdom.slot, 1);
  assert.equal(kingdom.capitalCityId, 4);
  assert.deepEqual(kingdom.researchedTechs, ['gathering', 'agriculture'], 'forgotten arts are dropped');
  const { tx, ty } = world.cities[0];
  const street = world.tiles[ty * world.width + tx];
  assert.deepEqual([street.type, street.flora, street.road, street.kingdomId, street.cityId], ['grass', 'none', 2, 3, 4]);

  assert.deepEqual(world.units.map((u) => u.id), [10, 11, 12], 'unknown creatures are left out');
  const [king, villager, sailor] = world.units;
  assert.equal(king.name, 'Bronek');
  assert.equal(king.house, 'Ashdown');
  assert.ok(villager.name && !villager.name.startsWith('Unit'), 'numbered villagers get a name');
  assert.ok(villager.age < villager.lifespan, 'nobody drops dead on loading');
  assert.equal(Math.round((villager.hp / villager.maxHp) * 10), 5);
  assert.equal(villager.carryType, 'wood');
  assert.equal(sailor.onBoat, false);
  assert.ok(simOf(world).walk[Math.floor(sailor.y) * world.width + Math.floor(sailor.x)] > 0, 'the sailor is ashore');
  assert.equal(world.events[0].text, 'Powstało królestwo Dawnmark');
  assert.equal(world.buildings[0].progress, 1);
  run(world, 30);
  assert.ok(world.kingdoms.some((k) => k.id === 3), 'the realm holds');
});

test('a record from before there were towns gets a capital', async () => {
  const save = (await oldRecord()) as Record<string, unknown>;
  const world = restoreWorld({ ...save, v: 1, cities: undefined, width: undefined, height: undefined } as unknown as ActivityState);
  assert.ok(world);
  assert.equal(world.cities.length, 1);
  assert.equal(world.cities[0].kingdomId, 3);
  assert.equal(world.kingdoms[0].capitalCityId, world.cities[0].id);
  assert.ok(world.units.every((u) => u.cityId === world.cities[0].id));
});
