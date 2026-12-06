import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  SpatialUnitGrid,
  findTilePath,
  hasClearDirectLine,
  hasSolidBarrierBetween,
  stepUnitLocomotion,
} from './pathfinding.ts';
import { createKingdom, spawnUnit, stepWorld } from './simulation.ts';
import type { WorldState } from './types.ts';
import { createRng, generateWorld } from './worldGen.ts';

function makeFlatGrassWorld(width = 64, height = 64, seed = 4242): WorldState {
  const world = generateWorld('archipelago', seed, width, height);
  world.units = [];
  world.buildings = [];
  world.kingdoms = [];
  world.cities = [];
  world.alliances = [];
  world.boats = [];
  world.caravans = [];
  world.projectiles = [];
  world.clouds = [];
  world.tornados = [];
  for (let i = 0; i < world.tiles.length; i++) {
    const t = world.tiles[i];
    t.type = 'grass';
    t.biome = 'grassland';
    t.flora = 'none';
    t.fire = 0;
    t.watered = 0;
    t.kingdomId = 0;
    t.cityId = 0;
    t.road = 0;
  }
  world.terrainDirty = true;
  return world;
}

describe('Mountain pathfinding & anti-deadlock fixes', () => {
  it('routes hostile soldiers around a long 36-tile mountain ridge instead of staring across the cliff', () => {
    const world = makeFlatGrassWorld(64, 64, 1001);
    const rng = createRng(1001);

    // Build a 36-tile vertical mountain ridge (2 tiles thick) at x = 30..31, y = 14..49
    for (let y = 14; y <= 49; y++) {
      world.tiles[y * world.width + 30].type = 'mountain';
      world.tiles[y * world.width + 31].type = 'mountain';
    }

    const k1 = createKingdom(world, 'humans', 20, 32, rng);
    const k2 = createKingdom(world, 'orcs', 42, 32, rng);
    k1.wars.push(k2.id);
    k2.wars.push(k1.id);

    const s1 = spawnUnit(world, 'humans', 28.5, 32.5, rng, k1.id)!;
    const s2 = spawnUnit(world, 'orcs', 33.5, 32.5, rng, k2.id)!;
    s1.role = 'soldier';
    s2.role = 'soldier';
    s1.speed = 6.5;
    s2.speed = 6.5;
    s1.satiety = 100;
    s1.energy = 100;
    s2.satiety = 100;
    s2.energy = 100;

    // A* must find a full route around the 36-tile ridge (not fail or stall against the rock)
    const route = findTilePath(world, s1.x, s1.y, s2.x, s2.y, { domain: 'land' });
    assert.equal(route.reachable, true, 'Long 36-tile mountain ridge must be fully routable');
    assert.ok(route.path.length > 4, 'Detour route should have waypoints going around the ridge');

    // Simulate soldiers marching around the mountain ridge — both must actively move away from y=32 toward the gap!
    let maxYDeviation1 = 0;
    let maxYDeviation2 = 0;
    for (let step = 0; step < 60; step++) {
      stepWorld(world, 0.1, rng);
      maxYDeviation1 = Math.max(maxYDeviation1, Math.abs(s1.y - 32.5));
      maxYDeviation2 = Math.max(maxYDeviation2, Math.abs(s2.y - 32.5));
    }

    assert.ok(
      maxYDeviation1 > 6,
      `Soldier 1 should march around the mountain ridge instead of staring at it (maxYDeviation=${maxYDeviation1.toFixed(2)})`
    );
    assert.ok(
      maxYDeviation2 > 6,
      `Soldier 2 should march around the mountain ridge instead of staring at it (maxYDeviation=${maxYDeviation2.toFixed(2)})`
    );
  });

  it('blacklists enemies sealed behind a closed mountain wall and switches to reachable enemies instead of staring', () => {
    const world = makeFlatGrassWorld(48, 48, 2002);
    const rng = createRng(2002);

    // Seal a full mountain wall from top edge to bottom edge at x = 22..23
    for (let y = 0; y < world.height; y++) {
      world.tiles[y * world.width + 22].type = 'mountain';
      world.tiles[y * world.width + 23].type = 'mountain';
    }

    const k1 = createKingdom(world, 'humans', 14, 24, rng);
    const k2 = createKingdom(world, 'orcs', 32, 24, rng);
    k1.wars.push(k2.id);
    k2.wars.push(k1.id);

    const soldier = spawnUnit(world, 'humans', 20.5, 24.5, rng, k1.id)!;
    const sealedEnemy = spawnUnit(world, 'orcs', 25.5, 24.5, rng, k2.id)!;
    const reachableEnemy = spawnUnit(world, 'orcs', 11.5, 24.5, rng, k2.id)!;
    soldier.role = 'soldier';
    sealedEnemy.role = 'soldier';
    reachableEnemy.role = 'soldier';
    soldier.hp = 120;
    soldier.maxHp = 120;
    reachableEnemy.hp = 120;
    reachableEnemy.maxHp = 120;

    // Even though sealedEnemy is only 5 tiles away across rock while reachableEnemy is 9 tiles away on clear land,
    // soldier must prefer/switch to reachableEnemy and deal damage to reachableEnemy!
    const startReachableHp = reachableEnemy.hp;
    const startSealedHp = sealedEnemy.hp;
    for (let step = 0; step < 50; step++) {
      stepWorld(world, 0.1, rng);
    }

    assert.equal(sealedEnemy.hp, startSealedHp, 'Soldier must never hit through a sealed mountain wall');
    assert.ok(
      reachableEnemy.hp < startReachableHp,
      'Soldier must ignore sealed cross-mountain enemy and engage reachable enemy on its own side'
    );
  });

  it('prevents head-on crowd deadlock when opposing soldiers traverse a 1-tile-wide mountain pass', () => {
    const world = makeFlatGrassWorld(36, 20, 3003);
    const rng = createRng(3003);
    const grid = new SpatialUnitGrid(world.width, world.height, 8);

    // Create a 1-tile-wide horizontal mountain pass at y = 10, x = 10..24
    for (let x = 10; x <= 24; x++) {
      world.tiles[9 * world.width + x].type = 'mountain';
      world.tiles[11 * world.width + x].type = 'mountain';
    }

    const k1 = createKingdom(world, 'humans', 5, 10, rng);
    const uA = spawnUnit(world, 'humans', 11.5, 10.5, rng, k1.id)!;
    const uB = spawnUnit(world, 'humans', 23.5, 10.5, rng, k1.id)!;
    uA.role = 'soldier';
    uB.role = 'soldier';
    uA.speed = 6.0;
    uB.speed = 6.0;
    uA.targetX = 26.5;
    uA.targetY = 10.5;
    uB.targetX = 8.5;
    uB.targetY = 10.5;

    for (let step = 0; step < 90; step++) {
      grid.rebuild(world.units);
      stepUnitLocomotion(world, uA, 0.1, grid, true);
      stepUnitLocomotion(world, uB, 0.1, grid, true);
    }

    assert.ok(uA.x > 24.5, `Soldier A must pass through 1-tile corridor cleanly (ended at x=${uA.x.toFixed(2)})`);
    assert.ok(uB.x < 10.5, `Soldier B must pass through 1-tile corridor cleanly (ended at x=${uB.x.toFixed(2)})`);
  });

  it('rescues a unit displaced onto mountain or snow_peak tiles instead of freezing it forever', () => {
    const world = makeFlatGrassWorld(24, 24, 4004);
    const rng = createRng(4004);
    const grid = new SpatialUnitGrid(world.width, world.height, 8);

    // Paint a 3x3 mountain peak right on top of the unit
    for (let y = 10; y <= 12; y++) {
      for (let x = 10; x <= 12; x++) {
        world.tiles[y * world.width + x].type = x === 11 && y === 11 ? 'snow_peak' : 'mountain';
      }
    }

    const u = spawnUnit(world, 'humans', 6.5, 11.5, rng)!;
    // Simulate god-power mountain painting directly over unit
    u.x = 11.5;
    u.y = 11.5;
    u.targetX = 16.5;
    u.targetY = 11.5;

    for (let step = 0; step < 30; step++) {
      grid.rebuild(world.units);
      stepUnitLocomotion(world, u, 0.1, grid, true);
    }

    const tile = world.tiles[Math.floor(u.y) * world.width + Math.floor(u.x)];
    assert.equal(tile.type, 'grass', `Trapped unit should escape mountain onto grass, ended on ${tile.type}`);
  });

  it('supercover direct-line check rejects diagonal shortcuts clipping mountain corners', () => {
    const world = makeFlatGrassWorld(20, 20, 5005);
    // Mountain at (10, 11) right beside the diagonal from (10.5, 10.5) to (11.5, 11.5)
    world.tiles[11 * world.width + 10].type = 'mountain';

    assert.equal(
      hasClearDirectLine(world, 10.5, 10.5, 11.5, 11.5, 'land', true),
      false,
      'Diagonal across a mountain corner must NOT be treated as a clear direct line'
    );
    assert.equal(
      hasSolidBarrierBetween(world, 9.5, 11.5, 11.5, 11.5),
      true,
      'Solid mountain tile between two positions must be detected as a barrier'
    );
  });
});
