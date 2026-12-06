import test from 'node:test';
import assert from 'node:assert/strict';
import { createRng, generateWorld } from './worldGen.ts';
import { createKingdom, spawnChildUnit, spawnUnit } from './simulation.ts';
import {
  adjustRelationship,
  bondPartners,
  buildUnitFamilyTreeSnapshot,
  buildUnitFriendsSnapshot,
  canUnitsBondAsPartners,
  computeGenomeModifiers,
  inheritGenome,
  markUnitLineageDeath,
  stepKingdomFamiliesAndReproduction,
} from './genetics.ts';
import { getUnitRenderScale, getUnitWalkPose } from './unitVisuals.ts';
import type { UnitGene, WorldState } from './types.ts';

function makeFlatWorld(width = 48, height = 36): WorldState {
  const world = generateWorld('continent', 2026, width, height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const t = world.tiles[y * width + x];
      t.type = x < 2 || x >= width - 2 || y < 2 || y >= height - 2 ? 'shallow_water' : 'grass';
      t.biome = 'grassland';
      t.flora = 'none';
      t.kingdomId = 0;
      t.cityId = 0;
      t.fire = 0;
    }
  }
  return world;
}

test('computeGenomeModifiers scales potency tiers I/II/III and handles negative recessive genes', () => {
  const baseline = computeGenomeModifiers([]);
  assert.equal(baseline.hpMult, 1);
  assert.equal(baseline.dmgMult, 1);
  assert.equal(baseline.speedMult, 1);
  assert.equal(baseline.armorBonus, 0);
  assert.equal(baseline.lifespanBonus, 0);

  const tier1 = computeGenomeModifiers([{ id: 'titan_blood', potency: 1, source: 'ancestral' }]);
  const tier3 = computeGenomeModifiers([{ id: 'titan_blood', potency: 3, source: 'both' }]);
  assert.ok(tier1.hpMult > 1.15 && tier1.dmgMult > 1.1);
  assert.ok(tier3.hpMult > tier1.hpMult && tier3.dmgMult > tier1.dmgMult);

  const fragile = computeGenomeModifiers([{ id: 'fragile_bones', potency: 2, source: 'mutation' }]);
  assert.ok(fragile.hpMult < 1, 'Recessive fragile_bones should reduce hpMult');
  assert.ok(fragile.scaleMult < 1, 'Recessive fragile_bones should slightly reduce scaleMult');

  const scholar = computeGenomeModifiers([
    { id: 'genius_mind', potency: 2, source: 'mother' },
    { id: 'slow_metabolism', potency: 1, source: 'father' },
  ]);
  assert.ok(scholar.researchMult > 1.4, 'genius_mind should boost researchMult');
  assert.ok(scholar.hungerMult < 0.85, 'slow_metabolism should reduce hungerMult');
});

test('inheritGenome upgrades shared parental genes to source "both" and supports mutations', () => {
  const motherGenes: UnitGene[] = [
    { id: 'titan_blood', potency: 1, source: 'ancestral' },
    { id: 'longevity', potency: 1, source: 'ancestral' },
  ];
  const fatherGenes: UnitGene[] = [
    { id: 'titan_blood', potency: 2, source: 'ancestral' },
    { id: 'swift_legs', potency: 1, source: 'ancestral' },
  ];

  // Deterministic RNG: shared gene upgrades to tier 3 with source 'both'
  const childGenes = inheritGenome(motherGenes, fatherGenes, 'humans', createRng(42));
  const titan = childGenes.find((g) => g.id === 'titan_blood');
  assert.ok(titan, 'Shared parental gene should be inherited');
  assert.equal(titan.source, 'both');
  assert.equal(titan.potency, 3, 'Shared parental gene (1 & 2) should upgrade potency to 3');

  // Verify mutation can arise across repeated rolls
  let sawMutation = false;
  for (let s = 1; s <= 40; s++) {
    const sample = inheritGenome(motherGenes, fatherGenes, 'humans', createRng(s * 97));
    if (sample.some((g) => g.source === 'mutation')) {
      sawMutation = true;
      break;
    }
  }
  assert.equal(sawMutation, true, 'Expected occasional genetic mutation across offspring');
});

test('partner bonding blocks children, same-sex, and close relatives, and reproduction builds a 3-generation family tree with deceased ancestors', () => {
  const world = makeFlatWorld();
  const rng = createRng(1337);
  const k = createKingdom(world, 'humans', 20, 18, rng);
  k.food = 80;
  k.wood = 40;
  // Add housing so kingdom reproduction has plenty of capacity
  world.buildings.push(
    { id: world.nextId++, kind: 'house', race: 'humans', kingdomId: k.id, tx: 18, ty: 18, hp: 100, maxHp: 100, level: 2, hitFlash: 0 },
    { id: world.nextId++, kind: 'house', race: 'humans', kingdomId: k.id, tx: 22, ty: 18, hp: 100, maxHp: 100, level: 2, hitFlash: 0 }
  );

  // Generation 1 grandparents
  const gma = spawnUnit(world, 'humans', 19, 18, rng, k.id)!;
  gma.sex = 'F';
  gma.age = 24;
  gma.familyName = 'Valen';
  gma.genes = [{ id: 'longevity', potency: 2, source: 'ancestral' }];

  const gpa = spawnUnit(world, 'humans', 21, 18, rng, k.id)!;
  gpa.sex = 'M';
  gpa.age = 26;
  gpa.familyName = 'Bursztyn';
  gpa.genes = [{ id: 'longevity', potency: 1, source: 'ancestral' }];

  assert.equal(canUnitsBondAsPartners(world, gma, gpa), true, 'Unrelated opposite-sex adults can bond');
  bondPartners(world, gma, gpa);
  assert.equal(gma.partnerId, gpa.id);
  assert.equal(gpa.partnerId, gma.id);
  assert.equal(gma.familyName, gpa.familyName, 'Bonded couple should share a family surname');

  // Mutual friendship tracking
  const friend = spawnUnit(world, 'humans', 22, 19, rng, k.id)!;
  friend.age = 25;
  adjustRelationship(world, gma, friend, 60);
  const gmaFriends = buildUnitFriendsSnapshot(world, gma);
  assert.ok(
    gmaFriends.some((f) => f.id === friend.id && f.affinity >= 60),
    'High affinity should register mutual friend in snapshot'
  );

  // Generation 2 children via stepKingdomFamiliesAndReproduction
  gma.reproCooldown = 0;
  gpa.reproCooldown = 0;
  const didBirth = stepKingdomFamiliesAndReproduction(world, k, 20, 6.0, rng, {
    spawnChild: spawnChildUnit,
  });
  assert.equal(didBirth, true, 'Ready couple with food & housing should birth a child');
  const child1 = world.units.find((u) => u.motherId === gma.id && u.fatherId === gpa.id)!;
  assert.ok(child1, 'Born child should exist in world.units');
  assert.equal(child1.age, 0);
  assert.equal(child1.generation, 2);
  assert.equal(child1.familyName, gma.familyName);
  assert.equal(canUnitsBondAsPartners(world, gma, child1), false, 'Parent and child must never bond');

  // Spawn a sibling and ensure sibling incest is blocked even as adults
  const child2 = spawnChildUnit(world, gma, gpa, 20, 18, rng)!;
  child1.sex = 'M';
  child1.age = 22;
  child2.sex = 'F';
  child2.age = 21;
  assert.equal(canUnitsBondAsPartners(world, child1, child2), false, 'Siblings must never bond');

  // Unrelated spouse for child1 -> Generation 3 grandchild!
  const spouse = spawnUnit(world, 'humans', 23, 18, rng, k.id)!;
  spouse.sex = 'F';
  spouse.age = 22;
  spouse.familyName = 'Korwin';
  assert.equal(canUnitsBondAsPartners(world, child1, spouse), true);
  bondPartners(world, child1, spouse);

  const grandchild = spawnChildUnit(world, spouse, child1, 22, 18, rng)!;
  assert.equal(grandchild.generation, 3);

  // Mark grandfather deceased and remove from live units -> genealogy tree MUST still preserve him!
  world.year = 55;
  markUnitLineageDeath(world, gpa);
  world.units = world.units.filter((u) => u.id !== gpa.id);

  const tree = buildUnitFamilyTreeSnapshot(world, grandchild);
  assert.equal(tree.parents.length, 2, 'Grandchild should list both parents');
  assert.equal(tree.grandparents.length, 2, 'Grandchild should list both grandparents');
  const deceasedGpa = tree.grandparents.find((gp) => gp.id === gpa.id);
  assert.ok(deceasedGpa, 'Deceased grandfather must remain in persistent genealogy tree');
  assert.equal(deceasedGpa.alive, false);
  assert.ok(
    deceasedGpa.ageOrYears.includes('55'),
    `Expected deceased years label to include death year 55 (got "${deceasedGpa.ageOrYears}")`
  );
});

test('species proportions and grounded 4-beat walking gait behave naturally', () => {
  const z = 20;
  const pig = getUnitRenderScale('pig', 'wild', [], 5, [], z);
  const sheep = getUnitRenderScale('sheep', 'wild', [], 5, [], z);
  const dwarf = getUnitRenderScale('dwarves', 'villager', [], 25, [], z);
  const human = getUnitRenderScale('humans', 'villager', [], 25, [], z);
  const child = getUnitRenderScale('humans', 'villager', [], 2, [], z);
  const orc = getUnitRenderScale('orcs', 'soldier', [], 25, [], z);
  const bear = getUnitRenderScale('bear', 'wild', [], 8, [], z);
  const demon = getUnitRenderScale('demon', 'monster', [], 8, [], z);

  assert.ok(pig < sheep && sheep < dwarf && dwarf < human && human < orc && orc < bear && bear < demon);
  assert.ok(child < human * 0.8, `Child scale (${child}) should be noticeably smaller than adult (${human})`);

  const world = makeFlatWorld();
  const rng = createRng(9);
  const u = spawnUnit(world, 'humans', 12, 12, rng)!;
  u.vx = 0;
  u.vy = 0;
  u.walkPhase = 1.7;
  const idle = getUnitWalkPose(u, z);
  assert.equal(idle.pose, 0, 'Stationary unit must stand cleanly on planted feet (pose 0)');
  assert.equal(idle.hopPx, 0, 'Stationary unit must have zero vertical hop');
  assert.equal(idle.isWalking, false);

  u.vx = 2.4;
  u.vy = 0.2;
  const poses: number[] = [];
  for (let beat = 0; beat < 4; beat++) {
    u.walkPhase = beat * (Math.PI * 0.5) + 0.1;
    const p = getUnitWalkPose(u, z);
    assert.equal(p.isWalking, true);
    poses.push(p.pose);
  }
  assert.deepEqual(poses, [1, 0, 2, 0], 'Walking gait must follow grounded 4-beat cycle 1 -> 0 -> 2 -> 0');
});
