import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canHarvest,
  createCampaignFarmState,
  createInitialFarmState,
  despawnDroneById,
  fillFieldWithEntity,
  getCurrentTile,
  getNextCampaignUpgrade,
  getPumpkinPatches,
  getWateringBlock,
  grantDebugResources,
  growAllCrops,
  harvestTile,
  isPumpkinDryRisk,
  moveDrone,
  plantEntity,
  pumpkinFreshSeconds,
  purchaseUpgrade,
  seedBotanicalShowcase,
  setFarmGridSize,
  setMaxDrones,
  spawnFarmDrone,
  tickFarm,
  tillTile,
  useItem,
  UPGRADES,
  waterAllTiles,
} from './farmEngine.ts';
import { advanceFarmSimulation, createFarmClock } from './farmSimulation.ts';

test('drone movement wraps around toroidal world boundaries', () => {
  const state = createInitialFarmState(3);
  assert.equal(state.drone.x, 0);
  assert.equal(state.drone.y, 0);

  moveDrone(state, 'West');
  assert.equal(state.drone.x, 2);
  moveDrone(state, 'East');
  assert.equal(state.drone.x, 0);
  moveDrone(state, 'South');
  assert.equal(state.drone.y, 2);
  moveDrone(state, 'North');
  assert.equal(state.drone.y, 0);
});

test('tilling toggles grassland to soil and allows planting carrots', () => {
  const state = createInitialFarmState(3);
  assert.equal(getCurrentTile(state).ground, 'Grassland');
  // Cannot plant carrot on grassland
  assert.equal(plantEntity(state, 'Carrot'), false);

  tillTile(state);
  assert.equal(getCurrentTile(state).ground, 'Soil');
  assert.equal(plantEntity(state, 'Carrot'), true);
  assert.equal(getCurrentTile(state).entity, 'Carrot');
  assert.equal(canHarvest(state), false);

  // Advance growth until mature
  tickFarm(state, 3.5);
  assert.equal(canHarvest(state), true);
  const before = state.inventory.Carrot;
  assert.equal(harvestTile(state), true);
  assert.ok(state.inventory.Carrot > before);
});

test('watering boosts crop growth rate', () => {
  const state = createInitialFarmState(3);
  tillTile(state);
  plantEntity(state, 'Carrot');
  useItem(state, 'Water');
  assert.ok(getCurrentTile(state).water > 0.3);

  tickFarm(state, 1.5);
  assert.ok(getCurrentTile(state).growth > 0.75);
  assert.ok(getCurrentTile(state).growth < 1);
});

test('purchasing the 5×5 expansion preserves planted tiles and deducts its cost', () => {
  const state = createCampaignFarmState();
  state.inventory.Hay = 50;
  state.inventory.Wood = 50;
  plantEntity(state, 'Bush');

  assert.equal(purchaseUpgrade(state, 'expand_5'), true);
  assert.equal(state.worldSize, 5);
  assert.equal(state.tiles[4].length, 5);
  assert.equal(getCurrentTile(state).entity, 'Bush');
  assert.equal(state.inventory.Hay, 40);
  assert.equal(state.inventory.Wood, 44);
});

test('campaign unlocks each island in order and uses Power as fuel', () => {
  const state = createCampaignFarmState();
  grantDebugResources(state);
  assert.equal(purchaseUpgrade(state, 'unlock_carrot'), false);
  assert.equal(purchaseUpgrade(state, 'unlock_pumpkin'), false);
  assert.equal(tillTile(state), false);
  const sizes: number[] = [state.worldSize];
  for (let next = getNextCampaignUpgrade(state); next; next = getNextCampaignUpgrade(state)) {
    if (next.id === 'expand_10') {
      assert.equal(purchaseUpgrade(state, 'expand_10'), false, 'resources alone do not satisfy the field task');
      fillFieldWithEntity(state, 'Pumpkin');
      assert.equal(harvestTile(state), true);
    }
    assert.equal(purchaseUpgrade(state, next.id), true, next.id);
    if (state.worldSize !== sizes.at(-1)) sizes.push(state.worldSize);
  }
  assert.deepEqual(sizes, [3, 5, 8, 10, 12, 15, 20, 30]);
  assert.equal(state.unlockedEntities.Cactus, true);
  assert.ok(UPGRADES.every(upgrade => upgrade.cost.Power === undefined));
});

test('condensation starts at unlock, respects capacity and assigns water only to dry plots', () => {
  const state = createCampaignFarmState();
  tickFarm(state, 60);
  assert.equal(getWateringBlock(state), 'locked');
  assert.equal(useItem(state, 'Water'), false);
  grantDebugResources(state);
  assert.equal(purchaseUpgrade(state, 'unlock_watering'), false);
  assert.equal(purchaseUpgrade(state, 'expand_5'), true);
  assert.equal(purchaseUpgrade(state, 'unlock_carrot'), true);
  assert.equal(purchaseUpgrade(state, 'unlock_watering'), true);
  assert.equal(state.inventory.Water, 12);
  assert.equal(useItem(state, 'Water'), true);
  assert.equal(useItem(state, 'Water'), true);
  assert.equal(getCurrentTile(state).water, 0.7);
  assert.equal(getWateringBlock(state), 'wet');
  assert.equal(useItem(state, 'Water'), false);
  assert.equal(state.inventory.Water, 10);
  tickFarm(state, 3);
  assert.equal(state.inventory.Water, 10);
  tickFarm(state, 1);
  assert.equal(state.inventory.Water, 11);
  tickFarm(state, 30);
  assert.equal(state.inventory.Water, 12);
  assert.equal(state.waterRegenAccum, 0);
  assert.equal(purchaseUpgrade(state, 'expand_8'), true);
  assert.equal(purchaseUpgrade(state, 'water_tank'), true);
  assert.equal(state.waterCapacity, 28);
  tickFarm(state, 2);
  assert.equal(state.inventory.Water, 13);
});

test('only successful boosted actions consume Power and repeat planting keeps the crop', () => {
  const state = createInitialFarmState();
  state.inventory.Power = 3;
  for (let i = 0; i < 4; i++) moveDrone(state, 'East');
  assert.equal(plantEntity(state, 'Carrot'), false);
  assert.equal(state.inventory.Power, 3);
  assert.equal(plantEntity(state, 'Bush'), true);
  assert.equal(state.inventory.Power, 2);
  tickFarm(state, 1);
  const growth = getCurrentTile(state).growth;
  assert.equal(plantEntity(state, 'Bush'), false);
  assert.equal(getCurrentTile(state).growth, growth);
  state.turboEnabled = false;
  for (let i = 0; i < 8; i++) moveDrone(state, 'East');
  assert.equal(state.inventory.Power, 2);
});

test('pumpkins wilt after sustained drought and can be replanted after watering', () => {
  const state = createInitialFarmState();
  state.unlockedEntities.Pumpkin = true;
  tillTile(state);
  assert.equal(plantEntity(state, 'Pumpkin'), true);
  const clock = createFarmClock();
  advanceFarmSimulation(state, clock, 1.2, null);
  assert.equal(getCurrentTile(state).entity, 'Pumpkin');
  advanceFarmSimulation(state, clock, 1.3, null);
  assert.equal(getCurrentTile(state).entity, 'Wilted_Pumpkin');
  assert.equal(harvestTile(state), false);
  assert.equal(useItem(state, 'Water'), true);
  assert.equal(plantEntity(state, 'Pumpkin'), true);
  advanceFarmSimulation(state, clock, 4, null);
  assert.equal(canHarvest(state), true);
  assert.ok(pumpkinFreshSeconds(state, getCurrentTile(state))! > 30);
  advanceFarmSimulation(state, clock, 40, null);
  assert.equal(getCurrentTile(state).entity, 'Wilted_Pumpkin');
});

test('on the 8×8 island an inner plot retains moisture longer than the edge', () => {
  const state = createInitialFarmState(8);
  assert.equal(useItem(state, 'Water'), true);
  state.drone.x = state.drone.y = 3;
  assert.equal(useItem(state, 'Water'), true);
  tickFarm(state, 8);
  assert.equal(isPumpkinDryRisk(state.tiles[0][0]), true);
  assert.equal(isPumpkinDryRisk(state.tiles[3][3]), false);
});

test('one rectangular pumpkin bed produces one harvest and leaves its neighbors standing', () => {
  const state = createInitialFarmState();
  state.inventory.Carrot = 20;
  state.unlockedEntities.Pumpkin = true;
  for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1], [2, 1]]) {
    state.drone.x = x;
    state.drone.y = y;
    tillTile(state);
    useItem(state, 'Water');
    assert.equal(plantEntity(state, 'Pumpkin'), true);
  }
  tickFarm(state, 4);
  assert.deepEqual(getPumpkinPatches(state)[0], { x: 0, y: 0, width: 2, height: 2 });
  state.drone.x = 1;
  assert.equal(harvestTile(state), true);
  assert.equal(state.inventory.Pumpkin, 10);
  assert.equal(state.mergedPumpkinHarvests, 1);
  assert.equal(state.tiles[0][0].entity, 'None');
  assert.equal(state.tiles[1][2].entity, 'Pumpkin');
  assert.equal(getPumpkinPatches(state)[0], undefined);
});

test('a later seedling gives the merged bed one shared expiration', () => {
  const state = createInitialFarmState(8);
  state.inventory.Carrot = 8;
  state.unlockedEntities.Pumpkin = true;
  const clock = createFarmClock();
  const sow = (x: number, y: number) => {
    state.drone.x = x;
    state.drone.y = y;
    assert.equal(tillTile(state), true);
    assert.equal(useItem(state, 'Water'), true);
    assert.equal(plantEntity(state, 'Pumpkin'), true);
  };
  sow(0, 0);
  sow(1, 0);
  sow(0, 1);
  advanceFarmSimulation(state, clock, 4, null);
  sow(1, 1);
  advanceFarmSimulation(state, clock, 3, null);

  const patch = [state.tiles[0][0], state.tiles[0][1], state.tiles[1][0], state.tiles[1][1]];
  assert.equal(pumpkinFreshSeconds(state, patch[0]), 45);
  assert.ok(patch.every(tile => pumpkinFreshSeconds(state, tile) === 45));
  advanceFarmSimulation(state, clock, 40, null);
  assert.ok(patch.every(tile => tile.entity === 'Pumpkin'));
  advanceFarmSimulation(state, clock, 6, null);
  assert.ok(patch.every(tile => tile.entity === 'Wilted_Pumpkin'));
});

test('setFarmGridSize scales up to 30x30 (900 tiles) and safely clamps drone on shrink', () => {
  const state = createInitialFarmState(3);
  setFarmGridSize(state, 30);
  assert.equal(state.worldSize, 30);
  assert.equal(state.tiles.length, 30);
  assert.equal(state.tiles[29].length, 30);

  state.drone.x = 28;
  state.drone.y = 27;
  setFarmGridSize(state, 5);
  assert.equal(state.worldSize, 5);
  assert.equal(state.drone.x, 4);
  assert.equal(state.drone.y, 4);
});

test('seedBotanicalShowcase populates all 7 crop species across the field', () => {
  const state = createInitialFarmState(8);
  seedBotanicalShowcase(state);
  const found = new Set<string>();
  for (const row of state.tiles) {
    for (const tile of row) {
      found.add(tile.entity);
    }
  }
  for (const expected of ['Grass', 'Bush', 'Tree', 'Carrot', 'Pumpkin', 'Sunflower', 'Cactus']) {
    assert.ok(found.has(expected), `Expected ${expected} in botanical showcase`);
  }
});

test('debug tools fill 10x10 field, water, grow all crops, and grant resources', () => {
  const state = createInitialFarmState(10);
  fillFieldWithEntity(state, 'Sunflower');
  assert.equal(state.worldSize, 10);
  assert.equal(state.tiles[9][9].entity, 'Sunflower');
  assert.equal(state.tiles[9][9].ground, 'Soil');
  assert.equal(state.tiles[9][9].growth, 1);

  state.tiles[0][0].growth = 0.1;
  growAllCrops(state);
  assert.equal(state.tiles[0][0].growth, 1);

  waterAllTiles(state);
  assert.equal(state.tiles[5][5].water, 1);

  const prevHay = state.inventory.Hay;
  grantDebugResources(state, 1000);
  assert.equal(state.inventory.Hay, prevHay + 1000);
});

test('multi-drone Megafarm spawns extra drones up to maxDrones and moves them independently', () => {
  const state = createInitialFarmState(6);
  assert.equal(state.maxDrones, 1);
  assert.equal(spawnFarmDrone(state), null);

  setMaxDrones(state, 4);
  const d1 = spawnFarmDrone(state, 2, 0, 'Crown');
  const d2 = spawnFarmDrone(state, 4, 0, 'Wizard_Hat');
  assert.ok(d1 && d2);
  assert.equal(state.drones.length, 3);

  moveDrone(state, 'North', d1.id);
  assert.equal(d1.x, 2);
  assert.equal(d1.y, 1);
  assert.equal(state.drone.x, 0);
  assert.equal(state.drone.y, 0);

  // Despawn d1 cleanly
  despawnDroneById(state, d1.id);
  assert.equal(state.drones.length, 2);
});
