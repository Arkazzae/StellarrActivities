import test from 'node:test';
import assert from 'node:assert/strict';
import type { FloraType } from './types.ts';
import { createRng, generateWorld } from './worldGen.ts';
import { createKingdom, spawnUnit, stepWorld } from './simulation.ts';
import {
  BUILDING_COSTS,
  RECRUIT_COST,
  UPGRADE_COST,
  stepKingdomEconomy,
  stepVillagerGathering,
} from './economy.ts';

function makeFlatMeadowWorld(width = 36, height = 36) {
  const world = generateWorld('continent', 101, width, height);
  for (const t of world.tiles) {
    t.type = 'grass';
    t.biome = 'grassland';
    t.flora = 'none';
    t.kingdomId = 0;
    t.fire = 0;
  }
  return world;
}

test('villager walks to oak tree, chops it down, carries wood back, and deposits into kingdom pool', () => {
  const world = makeFlatMeadowWorld();
  const rng = createRng(123);

  const kingdom = createKingdom(world, 'humans', 18, 18, rng);
  spawnUnit(world, 'humans', 18, 18, rng, kingdom.id);
  kingdom.wood = 0;
  kingdom.food = 50;
  kingdom.stone = 50;
  kingdom.gold = 50;
  kingdom.buildCooldown = 999;
  kingdom.spawnCooldown = 999;

  const villager = spawnUnit(world, 'humans', 18.5, 18.5, rng, kingdom.id);
  assert.ok(villager, 'Expected villager to spawn');
  villager.role = 'villager';
  villager.aiTimer = 0;

  // Place a single oak tree 3 tiles east of the capital
  const treeIdx = 18 * world.width + 21;
  world.tiles[treeIdx].flora = 'oak';

  // Run simulation steps until villager harvests & returns wood
  for (let i = 0; i < 60; i++) {
    stepWorld(world, 0.25, rng);
  }

  const afterFlora = world.tiles[treeIdx].flora as FloraType;
  assert.ok(
    afterFlora === 'none' || afterFlora === 'sapling',
    `Oak tree should be physically chopped down by villager (got ${afterFlora})`
  );
  assert.ok(kingdom.wood >= 9, `Expected deposited wood >= 9 in kingdom pool, got ${kingdom.wood}`);
});

test('elves harvest wood sustainably by leaving a sapling behind', () => {
  const world = makeFlatMeadowWorld();
  const rng = createRng(456);

  const kingdom = createKingdom(world, 'elves', 18, 18, rng);
  spawnUnit(world, 'elves', 18, 18, rng, kingdom.id);
  kingdom.wood = 0;
  kingdom.food = 60;
  kingdom.stone = 60;
  kingdom.gold = 60;

  const elf = spawnUnit(world, 'elves', 20.5, 18.5, rng, kingdom.id);
  assert.ok(elf, 'Expected elf villager to spawn');
  elf.role = 'villager';
  elf.gatherTx = 21;
  elf.gatherTy = 18;

  const treeIdx = 18 * world.width + 21;
  world.tiles[treeIdx].flora = 'oak';

  for (let i = 0; i < 10; i++) {
    stepVillagerGathering(world, elf, kingdom, 0.25, rng);
  }

  const afterFlora = world.tiles[treeIdx].flora as FloraType;
  assert.equal(afterFlora, 'sapling', 'Elves should replant a sapling when harvesting trees');
  assert.equal(elf.carryType, 'wood');
  assert.equal(elf.carryAmount, 7);
});

test('villagers fan out to forage berry bushes and mine stone_ore & gold_ore into kingdom pool', () => {
  const world = makeFlatMeadowWorld();
  const rng = createRng(789);

  const kingdom = createKingdom(world, 'dwarves', 18, 18, rng);
  spawnUnit(world, 'dwarves', 18, 18, rng, kingdom.id);
  kingdom.wood = 80;
  kingdom.food = 0;
  kingdom.stone = 0;
  kingdom.gold = 0;

  // Give kingdom 3 dwarven villagers and 1 bush + 1 stone_ore + 1 gold_ore nearby
  const v1 = spawnUnit(world, 'dwarves', 19, 18, rng, kingdom.id);
  const v2 = spawnUnit(world, 'dwarves', 17, 18, rng, kingdom.id);
  const v3 = spawnUnit(world, 'dwarves', 18, 19, rng, kingdom.id);
  assert.ok(v1 && v2 && v3, 'Expected 3 dwarven villagers to spawn');
  for (const v of [v1, v2, v3]) {
    v.role = 'villager';
    v.aiTimer = 0;
  }

  const bushIdx = 18 * world.width + 20;
  const stoneIdx = 18 * world.width + 16;
  const goldIdx = 20 * world.width + 18;
  world.tiles[bushIdx].flora = 'bush';
  world.tiles[stoneIdx].flora = 'stone_ore';
  world.tiles[goldIdx].flora = 'gold_ore';

  // Pause kingdom spending so we can cleanly verify pure gathered pool deposits
  kingdom.buildCooldown = 999;
  kingdom.spawnCooldown = 999;

  for (let i = 0; i < 90; i++) {
    stepWorld(world, 0.25, rng);
  }

  assert.equal(world.tiles[bushIdx].flora as FloraType, 'none', 'Berry bush should be foraged');
  assert.equal(world.tiles[stoneIdx].flora as FloraType, 'none', 'Stone ore should be mined');
  assert.equal(world.tiles[goldIdx].flora as FloraType, 'none', 'Gold ore should be mined');
  assert.ok(kingdom.food >= 10, `Expected food >= 10 from bush, got ${kingdom.food}`);
  assert.ok(kingdom.stone >= 15, `Expected dwarven stone >= 15 from stone_ore, got ${kingdom.stone}`);
  assert.ok(kingdom.gold >= 16, `Expected dwarven gold >= 16 from gold_ore, got ${kingdom.gold}`);
});

test('kingdom develops strictly from gathered pool: no fake wood/stone/gold trickle, spends pool to build, grow & recruit', () => {
  const world = makeFlatMeadowWorld();
  const rng = createRng(321);

  const kingdom = createKingdom(world, 'humans', 18, 18, rng);
  spawnUnit(world, 'humans', 18, 18, rng, kingdom.id);
  kingdom.population = 6;
  kingdom.wood = 0;
  kingdom.stone = 0;
  kingdom.gold = 0;
  kingdom.food = 10;

  // Without gathered resources, kingdom must NOT magically print wood/stone/gold or build anything
  for (let i = 0; i < 40; i++) {
    stepKingdomEconomy(world, kingdom, 0.5, rng);
  }
  assert.equal(kingdom.wood, 0, 'Wood must not passively trickle out of thin air');
  assert.equal(kingdom.stone, 0, 'Stone must not passively trickle out of thin air');
  assert.equal(kingdom.gold, 0, 'Gold must not passively trickle out of thin air');
  assert.equal(world.buildings.length, 1, 'No new buildings should be built with 0 resources');

  // Now deposit gathered resources into the pool and verify real building, birth & soldier recruitment!
  kingdom.wood = BUILDING_COSTS.house.wood + RECRUIT_COST.wood + UPGRADE_COST.wood;
  kingdom.stone = BUILDING_COSTS.house.stone + RECRUIT_COST.stone + UPGRADE_COST.stone;
  kingdom.gold = RECRUIT_COST.gold + UPGRADE_COST.gold;
  kingdom.food = 40;
  kingdom.buildCooldown = 0;
  kingdom.spawnCooldown = 0;

  for (let i = 0; i < 5; i++) {
    const v = spawnUnit(world, 'humans', 18, 18, rng, kingdom.id);
    assert.ok(v, 'Expected villager');
    v.role = 'villager';
  }
  kingdom.population = 6;

  let spawnedCitizens = 0;
  stepKingdomEconomy(world, kingdom, 0.25, rng, {
    spawnCitizen: () => {
      spawnedCitizens++;
    },
  });

  assert.ok(world.buildings.length > 1, 'Kingdom should construct a new building from pooled resources');
  assert.equal(spawnedCitizens, 1, 'Kingdom should grow population by spending pooled food');
  const promotedSoldiers = world.units.filter(
    (u) => u.kingdomId === kingdom.id && (u.role === 'soldier' || u.role === 'archer')
  ).length;
  assert.ok(promotedSoldiers >= 1, 'Kingdom should recruit a soldier using pooled gold/wood/stone');
});
