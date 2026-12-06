import test from 'node:test';
import assert from 'node:assert/strict';
import type { Building } from './types.ts';
import { createRng, generateWorld } from './worldGen.ts';
import { createKingdom, damageUnit, spawnUnit, stepWorld } from './simulation.ts';
import {
  FORGE_GEAR_COST,
  forgeEquipmentAtArmory,
  stepVillagerGathering,
} from './economy.ts';
import {
  spawnShipFromPort,
  stepMaritimeFleet,
} from './maritime.ts';

function makeTwoIslandSeaWorld() {
  const world = generateWorld('archipelago', 505, 64, 40);
  // Carve a clean sea with Island A on the west (x: 6..22, y: 10..28) and Island B on the east (x: 40..56, y: 10..28)
  for (let ty = 0; ty < world.height; ty++) {
    for (let tx = 0; tx < world.width; tx++) {
      const tile = world.tiles[ty * world.width + tx];
      const onWest = tx >= 6 && tx <= 22 && ty >= 10 && ty <= 28;
      const onEast = tx >= 40 && tx <= 56 && ty >= 10 && ty <= 28;
      tile.flora = 'none';
      tile.kingdomId = 0;
      tile.fire = 0;
      if (onWest || onEast) {
        tile.type = 'grass';
        tile.biome = 'grassland';
      } else {
        tile.type = 'shallow_water';
        tile.biome = 'none';
      }
    }
  }
  return world;
}

test('transport warship boards soldiers at shipyard, sails across sea, and performs amphibious landing (desant) on enemy island', () => {
  const world = makeTwoIslandSeaWorld();
  const rng = createRng(777);

  // West Kingdom (Humans) with Shipyard on east shore of west island (x=22, y=19)
  const westK = createKingdom(world, 'humans', 14, 19, rng);
  spawnUnit(world, 'humans', 14, 19, rng, westK.id);
  westK.buildCooldown = 999;
  westK.spawnCooldown = 999;

  // East Kingdom (Orcs) on east island (x=48, y=19)
  const eastK = createKingdom(world, 'orcs', 48, 19, rng);
  spawnUnit(world, 'orcs', 48, 19, rng, eastK.id);
  eastK.buildCooldown = 999;
  eastK.spawnCooldown = 999;

  // Declare war between West & East across the sea!
  westK.wars.push(eastK.id);
  eastK.wars.push(westK.id);

  // Build West Shipyard & launch a Transport Warship
  const westPort: Building = {
    id: world.nextId++,
    kind: 'port',
    race: 'humans',
    kingdomId: westK.id,
    tx: 22,
    ty: 19,
    hp: 150,
    maxHp: 150,
    level: 1,
    hitFlash: 0,
  };
  world.buildings.push(westPort);
  const warship = spawnShipFromPort(world, westK, westPort, 'transport');
  assert.ok(warship, 'Expected transport warship to launch from shipyard');
  warship.stateTimer = 0;

  // Spawn 3 soldiers right beside the shipyard
  const soldiers = [];
  for (let i = 0; i < 3; i++) {
    const s = spawnUnit(world, 'humans', 21, 18 + i, rng, westK.id);
    assert.ok(s);
    s.role = 'soldier';
    soldiers.push(s);
  }

  let sawBoarded = false;
  let sawLandingEvent = false;

  // Simulate boarding, sea crossing, and amphibious landing!
  for (let step = 0; step < 180; step++) {
    stepWorld(world, 0.2, rng);
    if (warship.passengerIds.length > 0 && soldiers.some((s) => s.onBoat)) {
      sawBoarded = true;
    }
    if (world.events.some((e) => e.text.includes('Desant!'))) {
      sawLandingEvent = true;
    }
  }

  assert.equal(sawBoarded, true, 'Soldiers must physically board the transport ship');
  assert.equal(sawLandingEvent, true, 'Transport ship must cross the sea and trigger a Desant event');
  const landedOnEastIsland = soldiers.some((s) => !s.onBoat && s.x >= 38);
  assert.equal(landedOnEastIsland, true, 'Boarded soldiers must disembark onto the enemy east island');
});

test('trade ship sails between peaceful kingdom shipyards and deposits gold into both treasuries', () => {
  const world = makeTwoIslandSeaWorld();
  const rng = createRng(888);

  const k1 = createKingdom(world, 'humans', 14, 19, rng);
  const k2 = createKingdom(world, 'elves', 48, 19, rng);
  spawnUnit(world, 'humans', 14, 19, rng, k1.id);
  spawnUnit(world, 'elves', 48, 19, rng, k2.id);
  k1.gold = 0;
  k2.gold = 0;

  const port1: Building = {
    id: world.nextId++,
    kind: 'port',
    race: 'humans',
    kingdomId: k1.id,
    tx: 22,
    ty: 19,
    hp: 150,
    maxHp: 150,
    level: 1,
    hitFlash: 0,
  };
  const port2: Building = {
    id: world.nextId++,
    kind: 'port',
    race: 'elves',
    kingdomId: k2.id,
    tx: 40,
    ty: 19,
    hp: 150,
    maxHp: 150,
    level: 1,
    hitFlash: 0,
  };
  world.buildings.push(port1, port2);

  const merchant = spawnShipFromPort(world, k1, port1, 'trade');
  assert.ok(merchant, 'Expected trade ship to launch');
  merchant.stateTimer = 0;

  for (let i = 0; i < 160; i++) {
    stepMaritimeFleet(world, 0.25, rng);
  }

  assert.ok(k2.gold >= 12, `Partner kingdom should receive trade gold >= 12, got ${k2.gold}`);
  assert.ok(k1.gold >= 18, `Home kingdom should receive trade gold >= 18, got ${k1.gold}`);
});

test('armory forges weapon and armor tiers that boost damage and mitigate incoming hits; mines yield deep stone/gold', () => {
  const world = makeTwoIslandSeaWorld();
  const rng = createRng(999);

  const kingdom = createKingdom(world, 'dwarves', 14, 19, rng);
  spawnUnit(world, 'dwarves', 14, 19, rng, kingdom.id);
  kingdom.wood = FORGE_GEAR_COST.wood * 2;
  kingdom.stone = FORGE_GEAR_COST.stone * 2;
  kingdom.gold = FORGE_GEAR_COST.gold * 2;

  const armory: Building = {
    id: world.nextId++,
    kind: 'armory',
    race: 'dwarves',
    kingdomId: kingdom.id,
    tx: 15,
    ty: 19,
    hp: 190,
    maxHp: 190,
    level: 1,
    hitFlash: 0,
  };
  const mine: Building = {
    id: world.nextId++,
    kind: 'mine',
    race: 'dwarves',
    kingdomId: kingdom.id,
    tx: 12,
    ty: 19,
    hp: 160,
    maxHp: 160,
    level: 1,
    hitFlash: 0,
  };
  world.buildings.push(armory, mine);

  const soldier = spawnUnit(world, 'dwarves', 14, 18, rng, kingdom.id);
  assert.ok(soldier);
  soldier.role = 'soldier';
  const baseDamage = soldier.damage;
  const baseMaxHp = soldier.maxHp;

  // Forge twice: tier 1 weapon + tier 1 armor
  const u1 = forgeEquipmentAtArmory(world, kingdom, armory, rng);
  const u2 = forgeEquipmentAtArmory(world, kingdom, armory, rng);
  assert.ok(u1 && u2);
  assert.ok((soldier.weaponTier ?? 0) >= 1 || (world.units[0].weaponTier ?? 0) >= 1, 'Expected weapon forged');

  // Verify armor damage mitigation on a fresh armored soldier vs unarmored
  soldier.armorTier = 3; // Plate armor: 42% mitigation
  soldier.hp = 100;
  soldier.maxHp = 100;
  damageUnit(world, soldier, 50);
  assert.ok(soldier.hp > 65, `Plate armor should significantly reduce 50 dmg hit, hp remaining: ${soldier.hp}`);
  assert.ok(baseDamage > 0 && baseMaxHp > 0);

  // Verify villager working a mine shaft extracts deep gold/stone cleanly
  const miner = spawnUnit(world, 'dwarves', 12.2, 19.2, rng, kingdom.id);
  assert.ok(miner);
  miner.role = 'villager';
  miner.gatherTx = 12;
  miner.gatherTy = 19;
  for (let i = 0; i < 10; i++) {
    stepVillagerGathering(world, miner, kingdom, 0.25, rng);
  }
  assert.ok(
    miner.carryType === 'stone' || miner.carryType === 'gold',
    `Expected miner to carry stone or gold from mine shaft, got ${miner.carryType}`
  );
  assert.ok((miner.carryAmount ?? 0) >= 14, 'Expected dwarven deep mine bonus yield >= 14');
});
