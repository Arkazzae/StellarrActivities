import test from 'node:test';
import assert from 'node:assert/strict';
import { createRng, generateWorld, isWaterTile } from './worldGen.ts';
import {
  applyPower,
  createHudSnapshot,
  seedStarterCivilizations,
  stepWorld,
  triggerExplosion,
} from './simulation.ts';
import { getLodTier } from '../render/lod.ts';

test('LOD tier resolves strategic, standard, and closeup zoom levels accurately', () => {
  assert.equal(getLodTier(5.5), 'strategic');
  assert.equal(getLodTier(10), 'standard');
  assert.equal(getLodTier(24), 'closeup');
});

test('world generation creates valid concentric water depths and distinct presets', () => {
  const arch = generateWorld('archipelago', 42, 80, 52);
  const ring = generateWorld('ring', 42, 80, 52);

  assert.equal(arch.tiles.length, 80 * 52);
  const archTypes = new Set(arch.tiles.map((t) => t.type));
  assert.ok(archTypes.has('deep_ocean'), 'Expected deep_ocean tiles');
  assert.ok(archTypes.has('shallow_water'), 'Expected shallow_water tiles');
  assert.ok(archTypes.has('grass'), 'Expected grass tiles');

  // Ring preset has a central volcano
  const centerTile = ring.tiles[Math.floor(52 / 2) * 80 + Math.floor(80 / 2)];
  assert.equal(centerTile.flora, 'volcano');
});

test('lava painted onto water cools into rocky hills', () => {
  const world = generateWorld('archipelago', 99, 64, 48);
  const rng = createRng(10);
  // Find a water tile
  const waterIdx = world.tiles.findIndex((t) => isWaterTile(t.type));
  assert.ok(waterIdx >= 0);
  const wx = waterIdx % world.width;
  const wy = Math.floor(waterIdx / world.width);

  applyPower(world, 'lava', wx, wy, 1, rng);
  assert.equal(world.tiles[waterIdx].type, 'hills');
});

test('spawning sentient race starts as free nomad, then founds village and campfire from scratch', () => {
  const world = generateWorld('continent', 123, 80, 52);
  const rng = createRng(77);
  // Pick a spacious central grass tile
  const cx = Math.floor(world.width / 2);
  const cy = Math.floor(world.height / 2);
  let lx = cx;
  let ly = cy;
  for (let y = 12; y < world.height - 12; y++) {
    for (let x = 12; x < world.width - 12; x++) {
      if (world.tiles[y * world.width + x].type === 'grass') {
        lx = x;
        ly = y;
        break;
      }
    }
    if (world.tiles[ly * world.width + lx].type === 'grass') break;
  }

  applyPower(world, 'spawn_humans', lx, ly, 1, rng);
  // Newly spawned NPC starts as a free nomad before getting the idea to settle!
  assert.equal(world.units.length, 1);
  assert.equal(world.kingdoms.length, 0);
  assert.equal(world.units[0].kingdomId, 0);

  // Advance simulation so nomad contemplates settling and founds a village from scratch
  world.units[0].settleTimer = 0.2;
  for (let i = 0; i < 120 && world.kingdoms.length === 0; i++) {
    stepWorld(world, 0.05, rng);
  }
  assert.equal(world.kingdoms.length, 1);
  assert.equal(world.units[0].role, 'king');
  assert.ok(world.buildings.some((b) => b.kind === 'campfire'));
});

test('atomic explosion carves crater, tracks explosion count, and triggers hitstop', () => {
  const world = generateWorld('continent', 321, 80, 52);
  const rng = createRng(5);
  const cx = Math.floor(world.width / 2);
  const cy = Math.floor(world.height / 2);

  triggerExplosion(world, cx, cy, 8, 'nuke', rng);
  assert.equal(world.totalExplosions, 1);
  assert.ok(world.hitstop > 0, 'Expected hitstop after atomic explosion');
  assert.ok(world.trauma > 0.5, 'Expected camera trauma after atomic explosion');
  assert.ok(world.shockwaves.length >= 1, 'Expected shockwave ring');
});

test('simulation steps smoothly with starter civilizations and updates HUD snapshot', () => {
  const world = generateWorld('archipelago', 1337, 100, 64);
  seedStarterCivilizations(world);
  const rng = createRng(1337);

  const initialPop = createHudSnapshot(world, null).population;
  assert.ok(initialPop >= 6, 'Starter civilizations should populate the world');

  for (let i = 0; i < 180; i++) {
    stepWorld(world, 0.05, rng);
  }

  const snap = createHudSnapshot(world, world.units[0]?.id ?? null);
  assert.ok(snap.year >= 1);
  assert.ok(snap.buildingCount >= 4);
  assert.ok(Number.isFinite(snap.population));
});
