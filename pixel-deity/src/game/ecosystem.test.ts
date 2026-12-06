import test from 'node:test';
import assert from 'node:assert/strict';
import type { FloraType } from './types.ts';
import { createRng, generateWorld } from './worldGen.ts';
import { seedStarterCivilizations, stepWorld } from './simulation.ts';
import {
  BIOME_ECO_PROFILES,
  canPlantWoodyAt,
  isTreeFlora,
  isWoodyFlora,
  stepEcosystemTiles,
  stepWildlifeEcosystem,
} from './ecosystem.ts';

test('long ecosystem simulation never spams trees beyond carrying capacity', () => {
  const world = generateWorld('archipelago', 1337, 100, 64);
  seedStarterCivilizations(world);
  const rng = createRng(2026);

  // Simulate 240 seconds of world time (equivalent to ~4 minutes at 1x or ~48 seconds at 5x!)
  for (let i = 0; i < 480; i++) {
    stepWorld(world, 0.5, rng);
  }

  let grassTiles = 0;
  let woodyOnGrass = 0;
  for (const t of world.tiles) {
    if (t.type === 'grass') {
      grassTiles++;
      if (isWoodyFlora(t.flora)) woodyOnGrass++;
    }
  }

  const canopyRatio = woodyOnGrass / Math.max(1, grassTiles);
  assert.ok(grassTiles > 200, 'Expected substantial grassland tiles');
  assert.ok(
    canopyRatio <= 0.30,
    `Tree canopy ratio should stay balanced (<= 30%), got ${(canopyRatio * 100).toFixed(1)}%`
  );
  assert.ok(
    canopyRatio >= 0.04,
    `Forests should remain alive (>= 4%), got ${(canopyRatio * 100).toFixed(1)}%`
  );
});

test('ecosystem prevents trees from sprouting inside building clearance or overcrowded groves', () => {
  const world = generateWorld('continent', 77, 40, 40);
  // Make a clean flat meadow
  for (const t of world.tiles) {
    t.type = 'grass';
    t.biome = 'grassland';
    t.flora = 'none';
  }
  world.buildings.push({
    id: 1,
    kind: 'house',
    race: 'humans',
    kingdomId: 1,
    tx: 20,
    ty: 20,
    hp: 150,
    maxHp: 150,
    level: 1,
    hitFlash: 0,
  });

  // Adjacent to building must be blocked
  assert.equal(canPlantWoodyAt(world, 21, 20, 'natural'), false);
  assert.equal(canPlantWoodyAt(world, 20, 22, 'natural'), false);
  // Far open meadow is allowed
  assert.equal(canPlantWoodyAt(world, 10, 10, 'natural'), true);

  // Pack 5x5 neighborhood around (10,10) up to grassland carrying capacity (5)
  const offsets = [
    [-2, -2],
    [2, -2],
    [-2, 2],
    [2, 2],
    [0, -2],
  ];
  for (const [dx, dy] of offsets) {
    world.tiles[(10 + dy) * world.width + (10 + dx)].flora = 'oak';
  }
  assert.equal(
    canPlantWoodyAt(world, 10, 10, 'natural'),
    false,
    `Should block planting once 5x5 hits maxWoody5x5 (${BIOME_ECO_PROFILES.grassland.maxWoody5x5})`
  );
});

test('saplings mature into biome-appropriate trees and overcrowded blocks self-thin', () => {
  const world = generateWorld('continent', 88, 32, 32);
  const rng = createRng(999);
  for (const t of world.tiles) {
    t.type = 'grass';
    t.biome = 'savanna';
    t.flora = 'none';
  }

  // Place a watered savanna sapling
  const centerIdx = 16 * world.width + 16;
  world.tiles[centerIdx].flora = 'sapling';
  world.tiles[centerIdx].watered = 1;

  // Create an artificially overcrowded 5x5 block of 25 oaks in corner (6,6)
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      const idx = (6 + dy) * world.width + (6 + dx);
      world.tiles[idx].biome = 'grassland';
      world.tiles[idx].flora = 'oak';
    }
  }

  for (let i = 0; i < 400; i++) {
    stepEcosystemTiles(world, 0.5, rng);
  }

  // Watered savanna sapling should have matured into an acacia (or been cycled)
  const centerFlora = world.tiles[centerIdx].flora as FloraType;
  assert.ok(
    centerFlora === 'acacia' || centerFlora === 'none',
    `Expected savanna sapling to mature into acacia, got ${centerFlora}`
  );

  // Overcrowded 5x5 oak block (25 trees!) should have naturally self-thinned substantially
  let remainingInBlock = 0;
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      if (isTreeFlora(world.tiles[(6 + dy) * world.width + (6 + dx)].flora)) {
        remainingInBlock++;
      }
    }
  }
  assert.ok(remainingInBlock < 14, `Expected overcrowded 25-tree block to thin down, still has ${remainingInBlock}`);
});

test('scorched tiles recover to soil and then grass via adjacent biome succession', () => {
  const world = generateWorld('continent', 12, 24, 24);
  const rng = createRng(42);
  for (const t of world.tiles) {
    t.type = 'grass';
    t.biome = 'jungle';
    t.flora = 'none';
  }
  const idx = 12 * world.width + 12;
  world.tiles[idx].type = 'scorched';
  world.tiles[idx].biome = 'none';

  for (let i = 0; i < 600; i++) {
    stepEcosystemTiles(world, 0.5, rng);
  }

  assert.equal(world.tiles[idx].type, 'grass');
  assert.equal(world.tiles[idx].biome, 'jungle');
});

test('sheep graze berry bushes and recover HP cleanly', () => {
  const world = generateWorld('continent', 55, 24, 24);
  const rng = createRng(77);
  for (const t of world.tiles) {
    t.type = 'grass';
    t.biome = 'grassland';
    t.flora = 'none';
  }
  world.tiles[10 * world.width + 10].flora = 'bush';
  world.units.push({
    id: 1,
    name: 'Owca',
    kind: 'sheep',
    role: 'wild',
    kingdomId: 0,
    x: 10.5,
    y: 10.5,
    vx: 0,
    vy: 0,
    targetX: 10.5,
    targetY: 10.5,
    hp: 15,
    maxHp: 35,
    damage: 2,
    speed: 3,
    age: 1,
    kills: 0,
    traits: [],
    facing: 1,
    walkPhase: 0,
    aiTimer: 1,
    attackCooldown: 0,
    hitFlash: 0,
    koTimer: 0,
    favorite: false,
    onBoat: false,
    altitude: 0,
    breathTimer: 0,
  });

  for (let i = 0; i < 40; i++) {
    stepWildlifeEcosystem(world, 0.5, rng);
  }

  assert.equal(world.tiles[10 * world.width + 10].flora, 'none', 'Bush should be grazed');
  assert.ok(world.units[0].hp > 15, 'Sheep should heal after grazing bush');
});
