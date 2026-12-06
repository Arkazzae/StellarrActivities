import test from 'node:test';
import assert from 'node:assert/strict';
import { WORLD_HEIGHT, WORLD_WIDTH, type WorldState } from './types.ts';
import { createRng, generateWorld, isWaterTile } from './worldGen.ts';
import { findTilePath } from './pathfinding.ts';
import {
  claimCityTerritory,
  destroyCityCompletely,
  stepDynamicBorders,
  surrenderCityToKingdom,
} from './borders.ts';
import { dispatchTradeCaravan, stepTradeCaravans } from './trade.ts';
import {
  declareWar,
  foundNewCity,
  getRelation,
  scoreSettlementSite,
} from './diplomacy.ts';
import { spawnShipFromPort, stepMaritimeFleet } from './maritime.ts';
import {
  createKingdom,
  seedStarterCivilizations,
  spawnUnit,
  stepWorld,
} from './simulation.ts';

function makeTwoIslandWorld(width = 64, height = 40, straitX0 = 29, straitX1 = 34): WorldState {
  const world = generateWorld('continent', 101, width, height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const t = world.tiles[y * width + x];
      t.flora = 'none';
      t.road = 0;
      t.kingdomId = 0;
      t.cityId = 0;
      t.fire = 0;
      if (x < 3 || x >= width - 3 || y < 3 || y >= height - 3) {
        t.type = 'deep_ocean';
        t.height = 0.1;
      } else if (x >= straitX0 && x <= straitX1) {
        t.type = x === straitX0 || x === straitX1 ? 'shallow_water' : 'close_ocean';
        t.height = 0.28;
      } else {
        t.type = 'grass';
        t.biome = 'grassland';
        t.height = 0.56;
      }
    }
  }
  world.terrainDirty = true;
  world.bordersDirty = true;
  return world;
}

test('world is 2x larger (240x156) and pure random procedural generation produces distinct seeds', () => {
  assert.equal(WORLD_WIDTH, 240);
  assert.equal(WORLD_HEIGHT, 156);

  const wA = generateWorld('random', 11111, 120, 78);
  const wB = generateWorld('random', 99999, 120, 78);

  let diffTiles = 0;
  for (let i = 0; i < wA.tiles.length; i++) {
    if (wA.tiles[i].type !== wB.tiles[i].type) diffTiles++;
  }
  assert.ok(diffTiles > 600, `Expected distinct procedural maps, got ${diffTiles} diffs`);
  assert.ok(wA.tiles.some((t) => t.type === 'grass'), 'Expected grass land');
  assert.ok(wA.tiles.some((t) => isWaterTile(t.type)), 'Expected water tiles');

  seedStarterCivilizations(wA);
  assert.ok(wA.kingdoms.length >= 2, 'Starter civilizations should place dynamically on random map');
});

test('amphibious pathfinding routes across ocean and armies swim to invade instead of blocking on shore', () => {
  const world = makeTwoIslandWorld(64, 40, 29, 34);
  const rng = createRng(7);

  // Verify amphibious A* crosses the strait cleanly
  const route = findTilePath(world, 16.5, 20.5, 46.5, 20.5, {
    domain: 'amphibious',
    maxExpansions: 2000,
    smooth: false,
  });
  assert.equal(route.reachable, true, 'Amphibious A* must cross water straits');
  assert.ok(
    route.path.some((p) => isWaterTile(world.tiles[Math.floor(p.y) * world.width + Math.floor(p.x)].type)),
    'Amphibious path should include water crossing tiles'
  );

  // Create two kingdoms separated by ocean (no ports/ships -> army must swim!)
  const kWest = createKingdom(world, 'humans', 14, 20, rng);
  const kEast = createKingdom(world, 'orcs', 48, 20, rng);
  const soldier = spawnUnit(world, 'humans', 24, 20, rng, kWest.id)!;
  soldier.role = 'soldier';
  soldier.aiTimer = 0;
  const defender = spawnUnit(world, 'orcs', 48, 20, rng, kEast.id)!;
  defender.role = 'villager';

  declareWar(world, kWest, kEast, 'conquest', rng);

  let sawSwimming = false;
  let reachedEastIsland = false;
  for (let step = 0; step < 360; step++) {
    stepWorld(world, 0.08, rng);
    if (soldier.isSwimming) sawSwimming = true;
    if (soldier.x >= 35.5) {
      reachedEastIsland = true;
      break;
    }
  }

  assert.equal(sawSwimming, true, 'Soldier should swim across the strait');
  assert.equal(reachedEastIsland, true, `Soldier should land on east island (ended at x=${soldier.x.toFixed(1)})`);
});

test('dynamic city borders respect water boundaries, expand organically, and flip during wartime conquest', () => {
  const world = makeTwoIslandWorld(64, 40, 29, 34);
  const rng = createRng(19);

  const kWest = createKingdom(world, 'humans', 25, 20, rng);
  const westCity = world.cities!.find((c) => c.kingdomId === kWest.id)!;

  // Claim radius near water strait — flood-fill MUST NOT jump across water onto east island!
  claimCityTerritory(world, kWest.id, westCity.id, 25, 20, 12);
  let leakedAcrossWater = 0;
  for (let y = 0; y < world.height; y++) {
    for (let x = 35; x < world.width; x++) {
      if (world.tiles[y * world.width + x].kingdomId === kWest.id) leakedAcrossWater++;
    }
  }
  assert.equal(leakedAcrossWater, 0, 'Walkable flood-fill borders must never jump oceans');

  // Organic frontier growth over time for a thriving growing city
  kWest.population = 20;
  kWest.era = 2;
  westCity.population = 20;
  const beforeCount = world.tiles.filter((t) => t.kingdomId === kWest.id).length;
  for (let i = 0; i < 6; i++) {
    stepDynamicBorders(world, 1.5);
  }
  const afterCount = world.tiles.filter((t) => t.kingdomId === kWest.id).length;
  assert.ok(afterCount > beforeCount, `Expected dynamic border expansion (${beforeCount} -> ${afterCount})`);

  // Wartime conquest: no ragged tile-by-tile holes; enemy troops build siege until clean surrender or razing
  const kEnemy = createKingdom(world, 'orcs', 10, 20, rng);
  declareWar(world, kEnemy, kWest, 'conquest', rng);
  const invader = spawnUnit(world, 'orcs', 25, 20, rng, kEnemy.id)!;
  invader.role = 'soldier';
  const westTilesBefore = world.tiles.filter((t) => t.cityId === westCity.id).length;
  stepDynamicBorders(world, 1.5);
  assert.equal(
    world.tiles[20 * world.width + 25].kingdomId,
    kWest.id,
    'Wartime soldier must NOT carve ragged tile-by-tile holes in enemy territory'
  );
  assert.ok(
    (westCity.captureProgress ?? 0) > 0,
    `Besieged city should accumulate siege captureProgress (got ${westCity.captureProgress})`
  );

  // Clean whole-city surrender transfers the entire city & all its tiles intact
  surrenderCityToKingdom(world, westCity, kEnemy, kWest);
  assert.equal(westCity.kingdomId, kEnemy.id, 'Surrendered city must transfer cleanly to conqueror');
  const surrenderedTiles = world.tiles.filter(
    (t) => t.cityId === westCity.id && t.kingdomId === kEnemy.id
  ).length;
  assert.equal(
    surrenderedTiles,
    westTilesBefore,
    'Whole-city surrender must transfer every city tile cleanly without ragged borders'
  );

  // Clean total city destruction removes the city, buildings, and clears every tile to neutral 0
  destroyCityCompletely(world, westCity, kEnemy, kWest);
  assert.equal(
    (world.cities ?? []).some((c) => c.id === westCity.id),
    false,
    'Razed city must be removed from world.cities'
  );
  assert.equal(
    world.tiles.filter((t) => t.cityId === westCity.id).length,
    0,
    'Razed city must clear all of its territory tiles back to neutral'
  );
});

test('land trade caravans and coastal trade ships deliver gold and improve diplomacy', () => {
  const world = makeTwoIslandWorld(70, 44, 34, 38);
  const rng = createRng(33);

  // Land caravan test on west island
  const kA = createKingdom(world, 'humans', 10, 14, rng);
  const kB = createKingdom(world, 'elves', 24, 28, rng);
  const cityA = world.cities!.find((c) => c.kingdomId === kA.id)!;
  const cityB = world.cities!.find((c) => c.kingdomId === kB.id)!;

  const goldABefore = kA.gold;
  const goldBBefore = kB.gold;
  const caravan = dispatchTradeCaravan(world, kA, cityA, cityB, rng);
  assert.ok(caravan, 'Expected overland trade caravan to dispatch on same landmass');

  for (let step = 0; step < 300 && (world.caravans?.length ?? 0) > 0; step++) {
    stepTradeCaravans(world, 0.1);
  }
  assert.ok(kB.gold > goldBBefore, 'Partner kingdom should receive gold from trade caravan');
  assert.ok(kA.gold > goldABefore, 'Home kingdom should earn return gold from trade caravan');
  assert.ok(getRelation(kA, kB.id).tradeCount >= 1, 'Trade caravan should boost diplomatic tradeCount');

  // Maritime trade ship trading with coastal foreign city (even without a foreign port!)
  const kEast = createKingdom(world, 'dwarves', 44, 20, rng);
  kEast.population = 6;
  const port = {
    id: world.nextId++,
    kind: 'port' as const,
    race: kA.race,
    kingdomId: kA.id,
    tx: 33,
    ty: 20,
    hp: 140,
    maxHp: 140,
    level: 1,
    hitFlash: 0,
  };
  world.buildings.push(port);
  const ship = spawnShipFromPort(world, kA, port, 'trade');
  assert.ok(ship, 'Expected trade ship to spawn from port');
  ship.stateTimer = 0;

  const eastGoldBefore = kEast.gold;
  for (let step = 0; step < 260; step++) {
    stepMaritimeFleet(world, 0.1, rng);
  }
  assert.ok(
    kEast.gold > eastGoldBefore,
    `Trade ship should deliver gold to coastal foreign city (${eastGoldBefore} -> ${kEast.gold})`
  );
});

test('smart settlement scoring favors fertile coastal resource sites and kingdoms can found unlimited cities (>4)', () => {
  const world = generateWorld('continent', 505, 110, 72);
  const rng = createRng(505);

  // Carve a lush coastal spot with trees, bushes & ore vs a barren hill ledge
  for (let y = 18; y <= 30; y++) {
    for (let x = 18; x <= 30; x++) {
      const t = world.tiles[y * world.width + x];
      t.type = 'grass';
      t.biome = 'grassland';
      t.flora = 'none';
      t.fire = 0;
    }
  }
  // Place water right at edge for harbor bonus + resources around (24, 24)
  for (let y = 20; y <= 28; y++) {
    world.tiles[y * world.width + 29].type = 'shallow_water';
  }
  world.tiles[22 * world.width + 23].flora = 'oak';
  world.tiles[22 * world.width + 24].flora = 'oak';
  world.tiles[23 * world.width + 22].flora = 'bush';
  world.tiles[25 * world.width + 22].flora = 'gold_ore';

  // Barren desert/hill edge at (5, 5)
  world.tiles[5 * world.width + 5].type = 'hills';

  const lushScore = scoreSettlementSite(world, 24, 24, 'humans');
  const hillScore = scoreSettlementSite(world, 5, 5, 'humans');
  assert.ok(lushScore > 40, `Expected high score for lush coastal spot, got ${lushScore}`);
  assert.equal(hillScore, -Infinity, 'Hills should not be valid city centers');

  // Verify unlimited cities: one kingdom can found 5 cities without hitting an old cap of 3!
  const flatWorld = makeTwoIslandWorld(120, 80, 118, 119);
  const k = createKingdom(flatWorld, 'humans', 15, 15, rng);
  k.wood = 200;
  k.food = 200;

  const spots = [
    [36, 15],
    [58, 15],
    [80, 15],
    [15, 42],
    [45, 42],
  ];
  for (const [sx, sy] of spots) {
    const c = foundNewCity(flatWorld, k, sx, sy, rng, undefined, { spawnSettlers: 0 });
    assert.ok(c, `Expected city to be founded at (${sx}, ${sy})`);
  }
  const totalCities = (flatWorld.cities ?? []).filter((c) => c.kingdomId === k.id).length;
  assert.ok(totalCities >= 6, `Expected >= 6 unlimited cities for one kingdom, got ${totalCities}`);
});

test('wild spawned NPCs roam as nomads, get a settling thought, and found an Era I village from scratch', () => {
  const world = makeTwoIslandWorld(64, 40, 62, 63);
  const rng = createRng(88);

  // Add some trees & bushes around (20, 20) so site score is welcoming
  world.tiles[18 * world.width + 19].flora = 'oak';
  world.tiles[18 * world.width + 21].flora = 'oak';
  world.tiles[21 * world.width + 19].flora = 'bush';

  const nomadA = spawnUnit(world, 'humans', 20, 20, rng)!;
  const nomadB = spawnUnit(world, 'humans', 22, 20, rng)!;

  assert.equal(world.kingdoms.length, 0, 'Spawning NPCs in wilderness must NOT immediately create a kingdom');
  assert.equal(nomadA.kingdomId, 0);
  assert.equal(nomadB.kingdomId, 0);

  // Speed up contemplation timer slightly and step until thought bubble + founding occur
  nomadA.settleTimer = 0.25;
  let sawSettleIdea = false;
  for (let i = 0; i < 160 && world.kingdoms.length === 0; i++) {
    stepWorld(world, 0.05, rng);
    if (nomadA.interactionKind === 'settle_idea') {
      sawSettleIdea = true;
    }
  }

  assert.equal(sawSettleIdea, true, 'Nomad must display settle_idea thought before founding village');
  assert.equal(world.kingdoms.length, 1, 'Nomad should found a new kingdom after settle_idea completes');

  const k = world.kingdoms[0];
  assert.equal(k.era, 1, 'New nomad village must start in Era I');
  assert.ok(k.stone === 0 && k.gold === 0, `From-scratch village should start with 0 stone & 0 gold (got ${k.stone}/${k.gold})`);
  assert.ok(k.wood <= 10 && k.food <= 12, 'From-scratch village should start with humble supplies');
  assert.equal(nomadA.kingdomId, k.id);
  assert.equal(nomadB.kingdomId, k.id, 'Nearby same-race nomad should join the newly founded village');
});
