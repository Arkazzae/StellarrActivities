import test from 'node:test';
import assert from 'node:assert/strict';
import { applyPower, createKingdom, spawnUnit } from './simulation.ts';
import { createRng, generateWorld } from './worldGen.ts';
import {
  MAX_ANIMALS_PER_PASTURE,
  feedAndHealUnit,
  initCitizenNeeds,
  inspireUnit,
  stepCitizenNeedsAndSocial,
  stepDomesticatedLivestock,
  stepPastureHusbandry,
} from './society.ts';
import { getTileRoadLevel } from './roads.ts';

function makeFlatWorldWithKingdom(seed = 202) {
  const world = generateWorld('continent', seed, 40, 40);
  world.buildings = [];
  world.units = [];
  world.boats = [];
  for (let i = 0; i < world.tiles.length; i++) {
    world.tiles[i].type = 'grass';
    world.tiles[i].biome = 'grassland';
    world.tiles[i].flora = 'none';
    world.tiles[i].road = 0;
    world.tiles[i].fire = 0;
  }
  const rng = createRng(seed);
  const kingdom = createKingdom(world, 'humans', 18, 18, rng);
  world.units = [];
  world.buildings = [];
  kingdom.capitalX = 18;
  kingdom.capitalY = 18;
  kingdom.food = 40;
  kingdom.gold = 20;
  kingdom.wood = 40;
  kingdom.stone = 20;
  kingdom.wars = [];
  return { world, kingdom };
}

test('pasture husbandry adopts nearby strays, breeds up to cap, and herds grazing livestock', () => {
  const { world, kingdom } = makeFlatWorldWithKingdom(303);
  const rng = createRng(303);

  const pen = {
    id: 500,
    kind: 'pasture' as const,
    kingdomId: kingdom.id,
    race: kingdom.race,
    tx: 18,
    ty: 18,
    hp: 95,
    maxHp: 95,
    level: 1,
    hitFlash: 0,
  };
  world.buildings.push(pen);

  // Place a stray cow near the gate
  const strayCow = spawnUnit(world, 'cow', 20.2, 18.5, rng, 0);
  assert.ok(strayCow);
  assert.equal(strayCow.pastureId ?? null, null);

  let spawnedCount = 0;
  for (let tick = 0; tick < 80; tick++) {
    stepPastureHusbandry(world, kingdom, 1.0, rng, {
      spawnLivestock: (w, kind, x, y, kId, pastureId, r) => {
        const u = spawnUnit(w, kind, x, y, r, kId);
        if (u) {
          u.pastureId = pastureId;
          spawnedCount++;
        }
        return u;
      },
    });
  }

  assert.equal(strayCow.pastureId, pen.id, 'Stray cow near open pasture should be adopted into the pen');
  assert.equal(strayCow.kingdomId, kingdom.id);

  const penAnimals = world.units.filter((u) => u.pastureId === pen.id);
  assert.equal(penAnimals.length, MAX_ANIMALS_PER_PASTURE, 'Pasture should fill up to MAX_ANIMALS_PER_PASTURE (3) and cap cleanly');
  assert.equal(spawnedCount, MAX_ANIMALS_PER_PASTURE - 1);

  // Move cow far away from pen and confirm herding steers it back toward pen center
  strayCow.x = 28;
  strayCow.y = 28;
  const managed = stepDomesticatedLivestock(world, strayCow, rng);
  assert.equal(managed, true);
  assert.ok(Math.hypot(strayCow.targetX - 18.5, strayCow.targetY - 18.5) <= 2.0);
});

test('hungry citizen eats from kingdom food pool and tired citizen rests at home', () => {
  const { world, kingdom } = makeFlatWorldWithKingdom(404);
  const rng = createRng(404);

  world.buildings.push({
    id: 601,
    kind: 'house',
    kingdomId: kingdom.id,
    race: kingdom.race,
    tx: 18,
    ty: 18,
    hp: 90,
    maxHp: 90,
    level: 1,
    hitFlash: 0,
  });

  const citizen = spawnUnit(world, 'humans', 18.7, 18.6, rng, kingdom.id)!;
  citizen.role = 'villager';
  initCitizenNeeds(citizen, rng);
  citizen.satiety = 22;
  citizen.energy = 85;
  const foodBefore = kingdom.food;

  const handledEat = stepCitizenNeedsAndSocial(world, citizen, kingdom, 0.2, rng);
  assert.equal(handledEat, true);
  assert.equal(citizen.interactionKind, 'eat');
  assert.equal(kingdom.food, foodBefore - 1, 'Eating must consume 1 unit from kingdom food pool');
  assert.ok((citizen.satiety ?? 0) >= 75, 'Satiety should recover sharply after eating');

  // Now finish eat timer and test low energy -> rest
  citizen.interactionTimer = 0;
  citizen.interactionKind = null;
  citizen.satiety = 85;
  citizen.energy = 18;
  const handledRest = stepCitizenNeedsAndSocial(world, citizen, kingdom, 0.2, rng);
  assert.equal(handledRest, true);
  assert.equal(citizen.interactionKind, 'rest');
  assert.equal(citizen.activityLabel, 'Odpoczywa w domu');
});

test('nearby citizens interact face-to-face, trade near markets, and build friendships', () => {
  const { world, kingdom } = makeFlatWorldWithKingdom(505);
  const rng = createRng(505);

  world.buildings.push({
    id: 701,
    kind: 'market',
    kingdomId: kingdom.id,
    race: kingdom.race,
    tx: 18,
    ty: 18,
    hp: 120,
    maxHp: 120,
    level: 1,
    hitFlash: 0,
  });

  const a = spawnUnit(world, 'humans', 18.2, 18.4, rng, kingdom.id)!;
  const b = spawnUnit(world, 'humans', 19.3, 18.4, rng, kingdom.id)!;
  a.role = 'villager';
  b.role = 'villager';
  initCitizenNeeds(a, rng);
  initCitizenNeeds(b, rng);
  a.satiety = 82;
  b.satiety = 82;
  a.energy = 82;
  b.energy = 82;
  a.social = 45;
  b.social = 45;
  a.interactionCooldown = 0;
  b.interactionCooldown = 0;

  const goldBefore = kingdom.gold;
  const interacted = stepCitizenNeedsAndSocial(world, a, kingdom, 0.1, rng);

  assert.equal(interacted, true);
  assert.equal(a.interactionKind, 'trade', 'Citizens interacting beside a market should trade');
  assert.equal(b.interactionKind, 'trade');
  assert.equal(a.facing, 1);
  assert.equal(b.facing, -1);
  assert.equal(a.friendsCount, 1);
  assert.equal(b.friendsCount, 1);
  assert.ok((a.social ?? 0) > 70);
  assert.ok(kingdom.gold > goldBefore, 'Market trade interaction should generate gold for the kingdom');
});

test('new God powers (road, feast, prosperity, spawn_cow, spawn_pig) and inspector actions work end-to-end', () => {
  const { world, kingdom } = makeFlatWorldWithKingdom(606);
  const rng = createRng(606);

  // 1. Road brush
  applyPower(world, 'road', 15, 15, 2, rng);
  assert.ok(getTileRoadLevel(world.tiles[15 * world.width + 15]) >= 2, 'Road brush should lay cobblestone');

  // 2. Spawn cow & pig
  applyPower(world, 'spawn_cow', 20, 20, 1, rng);
  applyPower(world, 'spawn_pig', 22, 20, 1, rng);
  assert.ok(world.units.some((u) => u.kind === 'cow'), 'spawn_cow should spawn a cow');
  assert.ok(world.units.some((u) => u.kind === 'pig'), 'spawn_pig should spawn a pig');

  // 3. Feast power restores needs + adds kingdom food
  const villager = spawnUnit(world, 'humans', 18.5, 18.5, rng, kingdom.id)!;
  villager.role = 'villager';
  villager.satiety = 25;
  villager.energy = 30;
  villager.mood = 35;
  const foodBefore = kingdom.food;
  applyPower(world, 'feast', 18, 18, 4, rng);
  assert.equal(villager.satiety, 100);
  assert.equal(villager.energy, 100);
  assert.ok(kingdom.food > foodBefore);

  // 4. Prosperity power boosts kingdom stockpiles
  const woodBefore = kingdom.wood;
  const goldBefore = kingdom.gold;
  applyPower(world, 'prosperity', 18, 18, 4, rng);
  assert.ok(kingdom.wood > woodBefore);
  assert.ok(kingdom.gold > goldBefore);

  // 5. Direct inspector actions
  villager.hp = 10;
  villager.satiety = 15;
  feedAndHealUnit(villager);
  assert.equal(villager.hp, villager.maxHp);
  assert.equal(villager.satiety, 100);

  villager.mood = 20;
  villager.social = 20;
  inspireUnit(villager);
  assert.equal(villager.mood, 100);
  assert.equal(villager.social, 100);
});
