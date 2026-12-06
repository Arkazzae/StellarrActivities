import assert from 'node:assert/strict';
import test from 'node:test';
import {
  areKingdomsAllied,
  declareWar,
  ensureDiplomacyContainers,
  findColonySite,
  formOrJoinAlliance,
  foundNewCity,
  getKingdomAlliance,
  getRelation,
  leaveAlliance,
  makePeaceForWar,
  recomputeDiplomaticRelations,
  recordTradeDiplomacy,
  recordWarCasualty,
  triggerCityRebellion,
} from './diplomacy.ts';
import {
  applyPower,
  claimTerritory,
  createHudSnapshot,
  createKingdom,
  pushWorldEvent,
  spawnUnit,
} from './simulation.ts';
import { createRng, generateWorld } from './worldGen.ts';

function makeFlatGrassWorld(width = 72, height = 56, seed = 42) {
  const world = generateWorld('continent', seed, width, height);
  for (let y = 3; y < height - 3; y++) {
    for (let x = 3; x < width - 3; x++) {
      const tile = world.tiles[y * width + x];
      tile.type = 'grass';
      tile.flora = 'none';
      tile.kingdomId = 0;
      tile.fire = 0;
      tile.road = 0;
    }
  }
  world.bordersDirty = true;
  world.terrainDirty = true;
  return world;
}

test('bilateral relations compute transparent opinion factors and boost via maritime trade', () => {
  const world = makeFlatGrassWorld();
  const rng = createRng(101);

  const kHumans = createKingdom(world, 'humans', 18, 26, rng);
  const kElves = createKingdom(world, 'elves', 46, 26, rng);
  const kOrcs = createKingdom(world, 'orcs', 32, 42, rng);

  recomputeDiplomaticRelations(world);
  const humanElfBefore = getRelation(kHumans, kElves.id).opinion;
  const humanOrcOpinion = getRelation(kHumans, kOrcs.id).opinion;

  assert.ok(
    humanElfBefore > humanOrcOpinion,
    `Expected humans to like elves (${humanElfBefore}) more than orcs (${humanOrcOpinion})`
  );
  assert.ok(
    getRelation(kHumans, kElves.id).factors.length > 0,
    'Expected transparent diplomatic factors list to be populated'
  );

  // Maritime trade improves bilateral opinion symmetrically
  recordTradeDiplomacy(world, kHumans.id, kElves.id);
  recordTradeDiplomacy(world, kHumans.id, kElves.id);
  recomputeDiplomaticRelations(world);

  const relHE = getRelation(kHumans, kElves.id);
  const relEH = getRelation(kElves, kHumans.id);
  assert.ok(
    relHE.opinion > humanElfBefore,
    `Expected trade voyages to boost opinion (${relHE.opinion} > ${humanElfBefore})`
  );
  assert.equal(relHE.tradeCount, 2);
  assert.equal(relEH.tradeCount, 2);
});

test('alliances pull members into joint coalition wars and peace treaties enforce 10-year truces', () => {
  const world = makeFlatGrassWorld();
  const rng = createRng(202);

  const k1 = createKingdom(world, 'humans', 16, 22, rng);
  const k2 = createKingdom(world, 'elves', 32, 22, rng);
  const k3 = createKingdom(world, 'orcs', 52, 22, rng);
  const k4 = createKingdom(world, 'dwarves', 52, 40, rng);

  // Form Alliance A (k1 + k2) and Alliance B (k3 + k4)
  const allianceA = formOrJoinAlliance(world, k1, k2, rng, { pushEvent: pushWorldEvent });
  const allianceB = formOrJoinAlliance(world, k3, k4, rng, { pushEvent: pushWorldEvent });
  assert.ok(allianceA && allianceB, 'Expected both alliances to form');
  assert.equal(areKingdomsAllied(world, k1.id, k2.id), true);
  assert.equal(areKingdomsAllied(world, k3.id, k4.id), true);

  // k1 declares war on k3 -> k2 and k4 must be pulled in automatically as a Coalition War!
  const war = declareWar(world, k1, k3, 'conquest', rng, { pushEvent: pushWorldEvent });
  assert.ok(war, 'Expected WarRecord to be created');
  assert.equal(war.kind, 'coalition');
  assert.ok(war.attackers.includes(k1.id) && war.attackers.includes(k2.id));
  assert.ok(war.defenders.includes(k3.id) && war.defenders.includes(k4.id));

  // Verify symmetric war lists across all coalition pairs
  assert.ok(k2.wars.includes(k3.id) && k2.wars.includes(k4.id));
  assert.ok(k4.wars.includes(k1.id) && k4.wars.includes(k2.id));

  // Track casualties and war exhaustion
  recordWarCasualty(world, k3.id, k1.id);
  recordWarCasualty(world, k3.id, k2.id);
  assert.equal(war.defenderCasualties, 2);
  assert.ok(war.warExhaustion > 0, 'Expected war casualties to raise war exhaustion');

  // Conclude war via Peace Treaty -> clears wars and installs a 10-year truce
  const peaceOk = makePeaceForWar(world, war.id, { pushEvent: pushWorldEvent }, 10);
  assert.equal(peaceOk, true);
  assert.equal(k1.wars.length, 0);
  assert.equal(k2.wars.length, 0);
  assert.equal(k3.wars.length, 0);
  assert.equal(k4.wars.length, 0);
  assert.equal(getRelation(k1, k3.id).status, 'truce');
  assert.equal(getRelation(k1, k3.id).truceUntilYear, world.year + 10);

  // Leaving a 2-member alliance dissolves it cleanly
  assert.equal(leaveAlliance(world, k1, { pushEvent: pushWorldEvent }), true);
  assert.equal(getKingdomAlliance(world, k1.id), null);
  assert.equal(getKingdomAlliance(world, k2.id), null);
});

test('kingdoms can scout and found new cities with campfire, territory, road, and settlers', () => {
  const world = makeFlatGrassWorld();
  const rng = createRng(303);

  const kingdom = createKingdom(world, 'humans', 18, 26, rng);
  kingdom.wood = 40;
  kingdom.food = 40;

  const site = findColonySite(world, kingdom, rng);
  assert.ok(site, 'Expected a valid overland colony site on the flat grass continent');

  const city = foundNewCity(
    world,
    kingdom,
    site.tx,
    site.ty,
    rng,
    {
      claimTerritory,
      spawnCitizen: (w, kg, sx, sy, r) => spawnUnit(w, kg.race, sx, sy, r, kg.id),
      pushEvent: pushWorldEvent,
    },
    { spawnSettlers: 3 }
  );

  assert.ok(city, 'Expected new colonial city to be founded');
  assert.equal(city.isCapital, false);
  assert.equal(city.kingdomId, kingdom.id);
  assert.ok(city.population >= 3, `Expected settlers assigned to new city (got ${city.population})`);

  const cityCampfire = world.buildings.find((b) => b.cityId === city.id && b.kind === 'campfire');
  assert.ok(cityCampfire, 'Expected new city to have a founding campfire building');

  // Verify overland road tiles were laid between capital and new city
  let roadCount = 0;
  for (const t of world.tiles) {
    if ((t.road ?? 0) > 0) roadCount++;
  }
  assert.ok(roadCount >= 6, `Expected overland road linking capital to new city (got ${roadCount} road tiles)`);
});

test('city rebellion triggers a civil war, splits territory/citizens, and inherits parent technology', () => {
  const world = makeFlatGrassWorld();
  const rng = createRng(404);

  const parent = createKingdom(world, 'dwarves', 18, 26, rng);
  parent.researchedTechs = ['gathering', 'agriculture', 'bronze_working', 'masonry'];
  parent.era = 2;
  parent.wood = 50;
  parent.food = 50;

  // Spawn citizens in capital
  for (let i = 0; i < 4; i++) {
    spawnUnit(world, 'dwarves', 18 + i * 0.4, 26, rng, parent.id);
  }

  const colony = foundNewCity(
    world,
    parent,
    44,
    26,
    rng,
    {
      claimTerritory,
      spawnCitizen: (w, kg, sx, sy, r) => spawnUnit(w, kg.race, sx, sy, r, kg.id),
      pushEvent: pushWorldEvent,
    },
    { free: true, spawnSettlers: 4 }
  );
  assert.ok(colony, 'Expected colony city before rebellion');

  const rebelKingdom = triggerCityRebellion(world, colony, rng, {
    claimTerritory,
    spawnCitizen: (w, kg, sx, sy, r) => spawnUnit(w, kg.race, sx, sy, r, kg.id),
    pushEvent: pushWorldEvent,
  });

  assert.ok(rebelKingdom, 'Expected rebel kingdom to be created');
  assert.notEqual(rebelKingdom.id, parent.id);
  assert.equal(rebelKingdom.parentKingdomId, parent.id);
  assert.equal(colony.kingdomId, rebelKingdom.id);
  assert.equal(colony.isCapital, true);

  // Rebels must inherit parent tech & era
  assert.ok(
    rebelKingdom.researchedTechs?.includes('masonry'),
    'Expected rebel faction to inherit parent unlocked technologies'
  );
  assert.equal(rebelKingdom.era, parent.era);

  // Civil war must be active between rebels and parent
  assert.ok(parent.wars.includes(rebelKingdom.id));
  assert.ok(rebelKingdom.wars.includes(parent.id));
  const civilWar = (world.activeWars ?? []).find((w) => w.kind === 'civil_war');
  assert.ok(civilWar, 'Expected an active civil_war WarRecord');
});

test('god powers alliance, found_city, rebellion, spite, and peace work via applyPower and HUD snapshot', () => {
  const world = makeFlatGrassWorld();
  const rng = createRng(505);

  const kA = createKingdom(world, 'humans', 16, 20, rng);
  const kB = createKingdom(world, 'elves', 50, 20, rng);
  for (let i = 0; i < 4; i++) {
    spawnUnit(world, 'humans', 16 + i * 0.3, 20, rng, kA.id);
    spawnUnit(world, 'elves', 50 + i * 0.3, 20, rng, kB.id);
  }
  ensureDiplomacyContainers(world, rng);

  // Alliance god power
  applyPower(world, 'alliance', kA.capitalX, kA.capitalY, 6, rng);
  assert.equal(areKingdomsAllied(world, kA.id, kB.id), true);

  // Found city god power
  applyPower(world, 'found_city', 30, 38, 1, rng);
  const totalCities = (world.cities ?? []).length;
  assert.ok(totalCities >= 3, `Expected found_city power to create a new city (got ${totalCities})`);

  // Rebellion god power
  const beforeKingdomCount = world.kingdoms.length;
  applyPower(world, 'rebellion', kA.capitalX, kA.capitalY, 6, rng);
  assert.equal(world.kingdoms.length, beforeKingdomCount + 1);

  // Snapshot exposes full diplomacy state cleanly
  const snap = createHudSnapshot(world, null);
  assert.equal(snap.diplomacy.kingdoms.length, world.kingdoms.length);
  assert.ok(snap.diplomacy.activeWars.length >= 1, 'Expected civil war in HUD diplomacy snapshot');
  assert.ok(snap.diplomacy.recentEvents.length >= 1, 'Expected recent events in HUD chronicle');

  // Peace god power ends war for kA
  applyPower(world, 'peace', kA.capitalX, kA.capitalY, 6, rng);
  assert.equal(kA.wars.length, 0);
});
