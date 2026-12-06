import assert from 'node:assert/strict';
import test from 'node:test';
import { applyPower, createHudSnapshot, createKingdom, seedStarterCivilizations } from './simulation.ts';
import {
  TECH_MAP,
  computeKingdomEra,
  computeResearchRate,
  enlightenKingdom,
  evaluateTechAvailability,
  getMaxGearTier,
  hasTech,
  isBuildingUnlocked,
  setKingdomPriorityTech,
  stepKingdomResearch,
} from './tech.ts';
import { createRng, generateWorld } from './worldGen.ts';

test('fresh kingdom starts in Era I with strict building and gear tech gates', () => {
  const world = generateWorld('continent', 501, 64, 48);
  const rng = createRng(501);
  let tx = 32;
  let ty = 24;
  for (let y = 10; y < 38; y++) {
    for (let x = 10; x < 54; x++) {
      const t = world.tiles[y * world.width + x];
      if (t.type === 'grass') {
        tx = x;
        ty = y;
        break;
      }
    }
  }
  const k = createKingdom(world, 'humans', tx, ty, rng, { fromScratch: true });
  assert.ok(world.kingdoms.length >= 1);

  assert.equal(k.era, 1);
  assert.deepEqual(k.researchedTechs, ['gathering']);
  assert.equal(isBuildingUnlocked(k, 'tent'), true);
  assert.equal(isBuildingUnlocked(k, 'house'), false);
  assert.equal(isBuildingUnlocked(k, 'mine'), false);
  assert.equal(isBuildingUnlocked(k, 'port'), false);
  assert.equal(isBuildingUnlocked(k, 'armory'), false);
  assert.equal(isBuildingUnlocked(k, 'academy'), false);
  assert.equal(isBuildingUnlocked(k, 'citadel'), false);
  assert.equal(getMaxGearTier(k, false), 0);
});

test('resource, coastline, and prerequisite gating control tech availability', () => {
  const world = generateWorld('archipelago', 602, 72, 54);
  seedStarterCivilizations(world);
  const k = world.kingdoms[0];

  // Clear techs & resources to verify strict gating
  k.researchedTechs = ['gathering'];
  k.era = 1;
  k.population = 6;
  k.wood = 0;
  k.stone = 0;
  k.food = 0;
  k.gold = 0;
  // Remove buildings that would satisfy mine/market fallbacks
  world.buildings = world.buildings.filter((b) => b.kingdomId !== k.id);

  assert.equal(evaluateTechAvailability(world, k, 'masonry').canResearch, false);
  assert.equal(evaluateTechAvailability(world, k, 'bronze_working').canResearch, false);
  assert.equal(evaluateTechAvailability(world, k, 'grand_architecture').canResearch, false);

  // Give Era II resource pools -> unlocks Era II researchable techs
  k.wood = 30;
  k.stone = 25;
  k.food = 25;
  k.gold = 12;
  assert.equal(evaluateTechAvailability(world, k, 'agriculture').canResearch, true);
  assert.equal(evaluateTechAvailability(world, k, 'masonry').canResearch, true);
  assert.equal(evaluateTechAvailability(world, k, 'bronze_working').canResearch, true);

  // Still Era I until 2 Era-2 techs are completed
  k.researchedTechs = ['gathering', 'agriculture'];
  assert.equal(computeKingdomEra(k.researchedTechs), 1);
  assert.equal(isBuildingUnlocked(k, 'windmill'), true);
  assert.equal(isBuildingUnlocked(k, 'house'), false); // needs masonry

  k.researchedTechs = ['gathering', 'agriculture', 'masonry'];
  assert.equal(computeKingdomEra(k.researchedTechs), 2);
  assert.equal(isBuildingUnlocked(k, 'house'), true);
});

test('research scales with scholarly buildings and advances through Epochs I -> IV', () => {
  const world = generateWorld('archipelago', 703, 72, 54);
  const rng = createRng(703);
  seedStarterCivilizations(world);
  const k = world.kingdoms[0];
  k.researchedTechs = ['gathering'];
  k.activeTech = null;
  k.researchProgress = 0;
  k.era = 1;
  k.population = 22;
  k.wood = 160;
  k.stone = 140;
  k.food = 160;
  k.gold = 120;

  const baseRate = computeResearchRate(world, k);
  assert.ok(baseRate > 0);

  // Adding an academy visibly accelerates research rate
  world.buildings.push({
    id: world.nextId++,
    kind: 'academy',
    race: k.race,
    kingdomId: k.id,
    tx: Math.round(k.capitalX),
    ty: Math.round(k.capitalY),
    hp: 340,
    maxHp: 340,
    level: 4,
    hitFlash: 0,
  });
  const boostedRate = computeResearchRate(world, k);
  assert.ok(boostedRate > baseRate * 1.4, `expected academy to boost research (${boostedRate} > ${baseRate})`);

  // Step research until kingdom reaches Epoch IV & unlocks grand_architecture + mithril_forging
  let reachedEra4 = false;
  for (let i = 0; i < 600; i++) {
    stepKingdomResearch(world, k, 2.0, rng);
    if (
      computeKingdomEra(k.researchedTechs ?? []) === 4 &&
      hasTech(k, 'grand_architecture') &&
      hasTech(k, 'mithril_forging')
    ) {
      reachedEra4 = true;
      break;
    }
  }

  assert.equal(
    reachedEra4,
    true,
    `expected kingdom to reach Era 4 with grand_architecture & mithril_forging, got Era ${k.era} (${(k.researchedTechs ?? []).join(',')})`
  );
  assert.equal(isBuildingUnlocked(k, 'academy'), true);
  assert.equal(isBuildingUnlocked(k, 'citadel'), true);
  assert.equal(getMaxGearTier(k, true), 3);

  // Verify armed units in this kingdom upgraded to tier 3 Mithril/Gold gear
  const armed = world.units.filter(
    (u) => u.kingdomId === k.id && (u.role === 'soldier' || u.role === 'archer' || u.role === 'king')
  );
  assert.ok(armed.length > 0);
  assert.ok(
    armed.some((u) => (u.weaponTier ?? 0) >= 3 && (u.armorTier ?? 0) >= 3),
    'expected warriors/king to upgrade to Epoch IV Mithril gear'
  );
});

test('setKingdomPriorityTech, enlightenKingdom, and applyPower(enlighten) work and reflect in HudSnapshot', () => {
  const world = generateWorld('archipelago', 804, 72, 54);
  const rng = createRng(804);
  seedStarterCivilizations(world);
  const k = world.kingdoms[0];
  k.researchedTechs = ['gathering', 'agriculture'];
  k.activeTech = null;
  k.researchProgress = 0;
  k.era = 1;
  k.population = 14;
  k.wood = 40;
  k.stone = 30;
  k.food = 40;
  k.gold = 20;

  const ok = setKingdomPriorityTech(world, k, 'bronze_working');
  assert.equal(ok, true);
  assert.equal(k.activeTech, 'bronze_working');

  const res = enlightenKingdom(world, k, TECH_MAP.bronze_working.cost + 5, rng);
  assert.equal(res.completedTech?.id, 'bronze_working');
  assert.equal(k.era, 2); // agriculture + bronze_working -> Era II!
  assert.equal(hasTech(k, 'bronze_working'), true);

  // Test the God power directly on the kingdom's capital
  const beforeCount = (k.researchedTechs ?? []).length;
  const beforeProgress = k.researchProgress ?? 0;
  applyPower(world, 'enlighten', Math.round(k.capitalX), Math.round(k.capitalY), 4, rng);
  assert.ok(
    (k.researchedTechs ?? []).length > beforeCount || (k.researchProgress ?? 0) > beforeProgress,
    'expected enlighten god power to advance research'
  );

  // Verify HudSnapshot includes kingdomsTech with accurate era & tech state
  const hud = createHudSnapshot(world, null);
  const snapK = hud.kingdomsTech.find((item) => item.id === k.id);
  assert.ok(snapK);
  assert.equal(snapK.era, k.era);
  assert.ok(snapK.researchedTechs.includes('bronze_working'));
});
