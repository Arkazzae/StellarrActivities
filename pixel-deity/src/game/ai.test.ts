import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createRng, generateWorld } from './worldGen.ts';
import { spawnUnit, stepWorld } from './simulation.ts';
import {
  areSameLandmass,
  findTilePath,
  getLandmassId,
  pickSafeEscapeTarget,
} from './pathfinding.ts';
import { spawnShipFromPort, stepMaritimeFleet } from './maritime.ts';
import { ROAD_COBBLE, setRoadTile } from './roads.ts';
import { initKingdomTech } from './tech.ts';
import type { Kingdom, TileType, WorldState } from './types.ts';

function makeFlatWorld(width = 48, height = 48, fill: TileType = 'grass'): WorldState {
  const world = generateWorld('archipelago', 777, width, height);
  world.units = [];
  world.buildings = [];
  world.kingdoms = [];
  world.boats = [];
  world.projectiles = [];
  for (let i = 0; i < world.tiles.length; i++) {
    const t = world.tiles[i];
    t.type = fill;
    t.flora = 'none';
    t.fire = 0;
    t.road = 0;
    t.kingdomId = 0;
  }
  world.terrainDirty = true;
  return world;
}

function makeKingdom(id: number, name: string, capitalX: number, capitalY: number): Kingdom {
  const kingdom: Kingdom = {
    id,
    name,
    race: 'humans',
    color: id === 1 ? '#3b82f6' : '#ef4444',
    borderColor: id === 1 ? '#1d4ed8' : '#b91c1c',
    capitalX,
    capitalY,
    kingId: null,
    population: 4,
    tileCount: 25,
    wars: [],
    wood: 80,
    stone: 60,
    food: 80,
    gold: 60,
    foundedYear: 1,
    bannerSeed: id * 17,
    buildCooldown: 20,
    spawnCooldown: 20,
    era: 1,
    researchedTechs: ['gathering'],
    activeTech: null,
    researchProgress: 0,
    priorityTech: null,
    researchRate: 0,
  };
  initKingdomTech(kingdom);
  return kingdom;
}

describe('A* Pathfinding & Rewritten Unit AI', () => {
  it('routes land units cleanly around a U-shaped mountain barrier without stepping on impassable tiles', () => {
    const world = makeFlatWorld(36, 36, 'grass');
    // Build a U-shaped mountain wall blocking straight-line travel from (8, 18) to (26, 18)
    for (let y = 12; y <= 24; y++) {
      world.tiles[y * world.width + 18].type = 'mountain';
    }
    for (let x = 13; x <= 18; x++) {
      world.tiles[12 * world.width + x].type = 'mountain';
      world.tiles[24 * world.width + x].type = 'mountain';
    }

    const res = findTilePath(world, 8.5, 18.5, 26.5, 18.5, {
      domain: 'land',
      smooth: false,
    });
    assert.equal(res.reachable, true, 'Expected destination behind U-barrier to be reachable');
    assert.ok(res.path.length > 10, 'Expected a valid detour path around the U-shaped mountain wall');

    for (const wp of res.path) {
      const tx = Math.floor(wp.x);
      const ty = Math.floor(wp.y);
      const tile = world.tiles[ty * world.width + tx];
      assert.notEqual(tile.type, 'mountain', 'Path must never step onto mountain tiles');
      assert.notEqual(tile.type, 'deep_ocean', 'Path must never step onto deep ocean tiles');
    }

    const last = res.path[res.path.length - 1];
    assert.ok(Math.hypot(last.x - 26.5, last.y - 18.5) <= 1.0, 'Final waypoint should reach destination');
  });

  it('prefers cobblestone roads over slower hills/grass detour', () => {
    const world = makeFlatWorld(36, 24, 'hills');
    // Lay a cobblestone highway slightly south (y = 14) from x = 5..29, with connector stubs at y = 12..14
    for (let y = 12; y <= 14; y++) {
      world.tiles[y * world.width + 5].type = 'grass';
      setRoadTile(world, 5, y, ROAD_COBBLE);
      world.tiles[y * world.width + 29].type = 'grass';
      setRoadTile(world, 29, y, ROAD_COBBLE);
    }
    for (let x = 5; x <= 29; x++) {
      world.tiles[14 * world.width + x].type = 'grass';
      setRoadTile(world, x, 14, ROAD_COBBLE);
    }

    const res = findTilePath(world, 5.5, 12.5, 29.5, 12.5, {
      domain: 'land',
      smooth: true,
    });
    assert.equal(res.reachable, true, 'Expected valid road-preferring path');
    assert.ok(res.path.length >= 2, 'Expected non-empty smoothed path');

    const usesCobbleRoad = res.path.some((wp) => {
      const tx = Math.floor(wp.x);
      const ty = Math.floor(wp.y);
      return (world.tiles[ty * world.width + tx].road ?? 0) >= ROAD_COBBLE;
    });
    assert.equal(usesCobbleRoad, true, 'A* should detour onto cobblestone road instead of crossing slow hills');
  });

  it('detects separate island landmasses and rallies overseas soldiers at home shipyard instead of bouncing on shoreline', () => {
    const world = makeFlatWorld(52, 36, 'deep_ocean');
    // West island (x = 5..18, y = 8..26)
    for (let y = 8; y <= 26; y++) {
      for (let x = 5; x <= 18; x++) {
        world.tiles[y * world.width + x].type = 'grass';
      }
    }
    // East island (x = 32..45, y = 8..26)
    for (let y = 8; y <= 26; y++) {
      for (let x = 32; x <= 45; x++) {
        world.tiles[y * world.width + x].type = 'grass';
      }
    }

    assert.equal(areSameLandmass(world, 10.5, 16.5, 15.5, 20.5), true, 'Same island should share landmass ID');
    assert.equal(areSameLandmass(world, 10.5, 16.5, 38.5, 16.5), false, 'Separate islands must have distinct landmass IDs');
    assert.notEqual(getLandmassId(world, 10.5, 16.5), getLandmassId(world, 38.5, 16.5));

    const k1 = makeKingdom(1, 'Zachód', 10, 16);
    const k2 = makeKingdom(2, 'Wschód', 38, 16);
    k1.wars = [2];
    k2.wars = [1];
    world.kingdoms.push(k1, k2);

    // Home shipyard on the south coast of west island with a ready transport warship
    const homePort = {
      id: world.nextId++,
      kind: 'port' as const,
      kingdomId: 1,
      race: 'humans' as const,
      tx: 18,
      ty: 24,
      level: 1,
      hp: 120,
      maxHp: 120,
      hitFlash: 0,
    };
    world.buildings.push(homePort);
    world.boats.push({
      id: world.nextId++,
      kingdomId: 1,
      race: 'humans',
      kind: 'transport',
      state: 'docked',
      x: 19.5,
      y: 24.5,
      vx: 0,
      vy: 0,
      angle: 0,
      hp: 180,
      homePortX: 19.5,
      homePortY: 24.5,
      targetX: 19.5,
      targetY: 24.5,
      targetKingdomId: 0,
      passengerIds: [],
      cargoAmount: 0,
      stateTimer: 10,
    });

    const rng = createRng(42);
    // Give kingdom 1 a king at the capital so our test soldier stays a soldier
    const king1 = spawnUnit(world, 'humans', 8.5, 14.5, rng, 1);
    assert.ok(king1);
    king1.role = 'king';
    const soldier = spawnUnit(world, 'humans', 10.5, 16.5, rng, 1);
    assert.ok(soldier, 'Expected soldier to spawn');
    soldier.role = 'soldier';
    soldier.aiTimer = 0;
    // Keep eastern kingdom alive with a citizen so diplomacy doesn't dissolve it
    spawnUnit(world, 'humans', 38.5, 16.5, rng, 2);

    for (let s = 0; s < 35; s++) {
      stepWorld(world, 0.1, rng);
    }

    assert.equal(soldier.aiState, 'march_war', 'Soldier at war overseas should be in march_war state');
    assert.ok(
      Math.hypot(soldier.targetX - 18.5, soldier.targetY - 24.5) <= 6,
      `Overseas soldier should rally near home shipyard (18.5, 24.5), got (${soldier.targetX.toFixed(1)}, ${soldier.targetY.toFixed(1)})`
    );
  });

  it('routes ships via Water A* cleanly around an island peninsula blocking the direct line', () => {
    const world = makeFlatWorld(48, 36, 'deep_ocean');
    // Vertical peninsula attached to the north border (y = 0..24 at x = 22..25) so ships must sail south around tip!
    for (let y = 0; y <= 24; y++) {
      for (let x = 22; x <= 25; x++) {
        world.tiles[y * world.width + x].type = 'grass';
      }
    }

    const waterRes = findTilePath(world, 10.5, 12.5, 36.5, 12.5, {
      domain: 'water',
      smooth: true,
    });
    assert.equal(waterRes.reachable, true, 'Water A* should reach east side around peninsula');
    assert.ok(waterRes.path.length >= 2, 'Water A* should produce waypoints around peninsula');
    const goesSouthAroundTip = waterRes.path.some((wp) => wp.y > 24.5);
    assert.equal(goesSouthAroundTip, true, 'Ship path must sail south around the peninsula tip (y > 24)');

    // Also test real boat navigation with stepMaritimeFleet
    const k1 = makeKingdom(1, 'Flota', 23, 6);
    world.kingdoms.push(k1);
    const port = {
      id: world.nextId++,
      kind: 'port' as const,
      kingdomId: 1,
      race: 'humans' as const,
      tx: 21,
      ty: 12,
      level: 1,
      hp: 120,
      maxHp: 120,
      hitFlash: 0,
    };
    world.buildings.push(port);

    const boat = spawnShipFromPort(world, k1, port, 'fishing');
    assert.ok(boat, 'Expected boat to spawn near port');
    boat.x = 10.5;
    boat.y = 12.5;
    boat.state = 'sailing';
    boat.targetX = 36.5;
    boat.targetY = 12.5;
    boat.stateTimer = 40;

    const rng = createRng(99);
    let maxReachedX = boat.x;
    let reachedTargetEastSide = false;
    for (let step = 0; step < 180; step++) {
      stepMaritimeFleet(world, 0.1, rng);
      if (boat.x > maxReachedX) maxReachedX = boat.x;
      if (Math.hypot(boat.x - 36.5, boat.y - 12.5) <= 3.0) {
        reachedTargetEastSide = true;
        break;
      }
    }

    assert.equal(
      reachedTargetEastSide,
      true,
      `Boat guided by Water A* should sail around the peninsula to (36.5, 12.5), maxX=${maxReachedX.toFixed(1)}, cur=(${boat.x.toFixed(1)}, ${boat.y.toFixed(1)})`
    );
  });

  it('kites safely onto dry land for archers and escapes wildfire without running into deep ocean', () => {
    const world = makeFlatWorld(36, 36, 'grass');
    // Put deep ocean immediately to the left (x <= 12) so an archer at (14, 18) with enemy at (16, 18)
    // cannot blindly back up west into ocean — must pick a safe north/south/east dry tile!
    for (let y = 0; y < 36; y++) {
      for (let x = 0; x <= 12; x++) {
        world.tiles[y * world.width + x].type = 'deep_ocean';
      }
    }

    const rng = createRng(123);
    const escape = pickSafeEscapeTarget(world, 14.5, 18.5, 16.5, 18.5, 5, rng);
    assert.ok(escape, 'Expected valid dry-land escape vector');
    const escTile = world.tiles[Math.floor(escape.y) * world.width + Math.floor(escape.x)];
    assert.notEqual(escTile.type, 'deep_ocean', 'Escape target must never point into deep ocean');
    assert.ok(Math.hypot(escape.x - 16.5, escape.y - 18.5) > 2.5, 'Escape target should gain distance from threat');

    // Now test live wildfire avoidance in AI
    const villager = spawnUnit(world, 'humans', 20.5, 18.5, rng, 0);
    assert.ok(villager, 'Expected villager to spawn');
    villager.role = 'villager';
    villager.kingdomId = 0;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        world.tiles[(18 + dy) * world.width + (20 + dx)].fire = 10;
      }
    }

    for (let step = 0; step < 25; step++) {
      stepWorld(world, 0.1, rng);
    }

    const vTile = world.tiles[Math.floor(villager.y) * world.width + Math.floor(villager.x)];
    assert.equal(vTile.fire, 0, 'Villager AI should evacuate burning tiles onto safe unburned ground');
  });

  it('allows invading soldiers to siege enemy buildings and separates overlapping crowds', () => {
    const world = makeFlatWorld(44, 44, 'grass');
    const k1 = makeKingdom(1, 'Najeźdźcy', 8, 18);
    const k2 = makeKingdom(2, 'Obrońcy', 38, 38);
    k1.wars = [2];
    k2.wars = [1];
    world.kingdoms.push(k1, k2);

    const enemyHouse = {
      id: world.nextId++,
      kind: 'house' as const,
      kingdomId: 2,
      race: 'humans' as const,
      tx: 16,
      ty: 18,
      level: 1,
      hp: 200,
      maxHp: 200,
      hitFlash: 0,
    };
    world.buildings.push(enemyHouse);

    const rng = createRng(555);
    const king1 = spawnUnit(world, 'humans', 8.5, 18.5, rng, 1);
    assert.ok(king1);
    king1.role = 'king';
    k1.kingId = king1.id;
    const attacker = spawnUnit(world, 'humans', 13.5, 18.5, rng, 1);
    assert.ok(attacker, 'Expected attacker to spawn');
    attacker.role = 'soldier';
    // Keep defending kingdom alive far away from the besieged house
    const defender = spawnUnit(world, 'humans', 38.5, 38.5, rng, 2);
    assert.ok(defender);
    defender.role = 'king';
    k2.kingId = defender.id;

    let enteredSiege = false;
    for (let s = 0; s < 40; s++) {
      stepWorld(world, 0.1, rng);
      if (attacker.aiState === 'siege_building') enteredSiege = true;
    }

    assert.ok(
      enemyHouse.hp < 200,
      `Soldier at war should march to and siege enemy building (hp=${enemyHouse.hp})`
    );
    assert.equal(enteredSiege, true, 'Soldier should enter siege_building AI state while attacking enemy structure');

    // Crowd separation test: stack 5 peaceful villagers on the same spot and verify they unstack cleanly
    const stackWorld = makeFlatWorld(32, 32, 'grass');
    const rng2 = createRng(888);
    const stacked = [];
    for (let i = 0; i < 5; i++) {
      const u = spawnUnit(stackWorld, 'humans', 16.0 + i * 0.01, 16.0, rng2, 0);
      assert.ok(u, 'Expected stacked unit to spawn');
      u.role = 'villager';
      u.kingdomId = 0;
      u.targetX = 16.0;
      u.targetY = 16.0;
      u.aiTimer = 10;
      stacked.push(u);
    }

    for (let s = 0; s < 20; s++) {
      stepWorld(stackWorld, 0.1, rng2);
    }

    let minPairDist = Infinity;
    for (let i = 0; i < stacked.length; i++) {
      for (let j = i + 1; j < stacked.length; j++) {
        const d = Math.hypot(stacked[i].x - stacked[j].x, stacked[i].y - stacked[j].y);
        if (d < minPairDist) minPairDist = d;
      }
    }
    assert.ok(
      minPairDist > 0.25,
      `Overlapping units should gently separate via crowd steering (minPairDist=${minPairDist.toFixed(3)})`
    );
  });
});
