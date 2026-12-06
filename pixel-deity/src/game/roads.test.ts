import test from 'node:test';
import assert from 'node:assert/strict';
import { createRng, generateWorld } from './worldGen.ts';
import { createKingdom } from './simulation.ts';
import {
  ROAD_COBBLE,
  ROAD_DIRT,
  buildSmartRoadBetween,
  connectKingdomRoadNetwork,
  getRoadNeighborMask,
  getRoadSpeedMultiplier,
  getTileRoadLevel,
  recordFootTraffic,
} from './roads.ts';

function makeFlatGrassWorld(width = 32, height = 32) {
  const world = generateWorld('continent', 101, width, height);
  world.buildings = [];
  world.units = [];
  world.boats = [];
  for (let i = 0; i < world.tiles.length; i++) {
    world.tiles[i].type = 'grass';
    world.tiles[i].biome = 'grassland';
    world.tiles[i].flora = 'none';
    world.tiles[i].road = 0;
    world.tiles[i].roadWear = 0;
    world.tiles[i].fire = 0;
  }
  return world;
}

test('buildSmartRoadBetween lays a continuous 4-connected road routing cleanly around water obstacles', () => {
  const world = makeFlatGrassWorld(32, 32);

  // Place a vertical water barrier from y=10..18 at x=15 so the road must detour around it
  for (let y = 10; y <= 18; y++) {
    world.tiles[y * world.width + 15].type = 'shallow_water';
  }

  const laid = buildSmartRoadBetween(world, 10, 14, 20, 14, ROAD_COBBLE, 30);
  assert.ok(laid >= 11, `Expected detoured road length >= 11, got ${laid}`);

  // No water tile should ever get paved
  for (let y = 10; y <= 18; y++) {
    assert.equal(getTileRoadLevel(world.tiles[y * world.width + 15]), 0);
  }

  // BFS from start endpoint (10,14) to end endpoint (20,14) using paved tiles confirms continuous 4-connectivity
  const startKey = 14 * world.width + 10;
  const endKey = 14 * world.width + 20;
  const visited = new Set<number>([startKey]);
  const queue = [startKey];
  let reached = false;

  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (cur === endKey) {
      reached = true;
      break;
    }
    const cx = cur % world.width;
    const cy = Math.floor(cur / world.width);
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || nx >= world.width || ny < 0 || ny >= world.height) continue;
      const nKey = ny * world.width + nx;
      if (visited.has(nKey)) continue;
      if (nKey === endKey || getTileRoadLevel(world.tiles[nKey]) >= ROAD_COBBLE) {
        visited.add(nKey);
        queue.push(nKey);
      }
    }
  }

  assert.equal(reached, true, 'Road must connect start and end points continuously without gaps');
});

test('smart road router reuses existing main avenues to form clean branching intersections', () => {
  const world = makeFlatGrassWorld(32, 32);

  // Main east-west avenue from (6, 15) to (22, 15)
  const firstLaid = buildSmartRoadBetween(world, 6, 15, 22, 15, ROAD_COBBLE, 26);
  assert.equal(firstLaid, 15);

  // Branch from (6, 15) to (19, 19): should ride along existing avenue and branch south instead of cutting a parallel diagonal
  const branchLaid = buildSmartRoadBetween(world, 6, 15, 19, 19, ROAD_COBBLE, 26);
  assert.ok(
    branchLaid <= 5,
    `Expected branch to reuse the main avenue and only lay <= 5 new tiles, got ${branchLaid}`
  );
});

test('road speed multiplier and 4-bit cardinal neighbor mask work accurately', () => {
  const world = makeFlatGrassWorld(16, 16);
  const centerIdx = 8 * world.width + 8;

  assert.equal(getRoadSpeedMultiplier(world.tiles[centerIdx]), 1.0);
  world.tiles[centerIdx].road = ROAD_DIRT;
  assert.equal(getRoadSpeedMultiplier(world.tiles[centerIdx]), 1.24);
  world.tiles[centerIdx].road = ROAD_COBBLE;
  assert.equal(getRoadSpeedMultiplier(world.tiles[centerIdx]), 1.44);

  // Road to the North (bit 1) + building to the East (bit 2)
  world.tiles[7 * world.width + 8].road = ROAD_COBBLE;
  const buildingCoords = new Set<number>([8 * world.width + 9]);
  assert.equal(getRoadNeighborMask(world, 8, 8, buildingCoords), 1 | 2);
});

test('recordFootTraffic packs walked grass tiles into dirt footpaths over time', () => {
  const world = makeFlatGrassWorld(16, 16);
  const idx = 8 * world.width + 8;
  assert.equal(getTileRoadLevel(world.tiles[idx]), 0);

  for (let i = 0; i < 6; i++) {
    recordFootTraffic(world, 8.4, 8.4, 1.0);
  }
  assert.equal(getTileRoadLevel(world.tiles[idx]), ROAD_DIRT);
});

test('connectKingdomRoadNetwork connects village hall, market, and pasture into one street grid', () => {
  const world = makeFlatGrassWorld(36, 36);
  const rng = createRng(99);
  const kingdom = createKingdom(world, 'humans', 12, 16, rng);
  kingdom.capitalX = 12;
  kingdom.capitalY = 16;
  kingdom.stone = 15;

  world.buildings = [
    { id: 1, kind: 'hall', kingdomId: kingdom.id, race: kingdom.race, tx: 12, ty: 16, hp: 160, maxHp: 160, level: 2, hitFlash: 0 },
    { id: 2, kind: 'market', kingdomId: kingdom.id, race: kingdom.race, tx: 20, ty: 16, hp: 120, maxHp: 120, level: 1, hitFlash: 0 },
    { id: 3, kind: 'pasture', kingdomId: kingdom.id, race: kingdom.race, tx: 16, ty: 21, hp: 90, maxHp: 90, level: 1, hitFlash: 0 },
  ];

  const laid = connectKingdomRoadNetwork(world, kingdom);
  assert.ok(laid >= 9, `Expected cohesive street grid with >= 9 road tiles, got ${laid}`);
});
