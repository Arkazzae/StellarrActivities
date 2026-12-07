import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AI_TECH_MAX,
  ARCHETYPE_COMBAT,
  attackCycleSec,
  DIFFICULTY_SPECS,
  duelRating,
  techLoadout,
} from './aiBalance.ts';
import { createEmptyInput, GameEngine } from './engine.ts';
import { TANK_CLASSES } from './types.ts';
import type { Difficulty, EnemyArchetype, Faction, TankClassId, UnitTank } from './types.ts';
import { serializeSnapshot, applySnapshotRecord } from '../net/snapshot.ts';

/** The AI tank each player class lines up against. */
const MIRRORS: Array<[EnemyArchetype, TankClassId]> = [
  ['scout', 'recon'],
  ['vanguard', 'assault'],
  ['bruiser', 'heavy'],
];

/** Player rating over AI rating at a difficulty and tech level: < 1 means the AI is ahead. */
function duelRatio(archetype: EnemyArchetype, cls: TankClassId, difficulty: Difficulty, tech: number): number {
  const c = TANK_CLASSES[cls];
  const player = duelRating(c.maxHp, c.damage, 1, c.fireCooldown);
  const spec = DIFFICULTY_SPECS[difficulty];
  const kit = techLoadout(tech);
  const b = ARCHETYPE_COMBAT[archetype];
  const ai = duelRating(
    b.hp + spec.hpBonus + kit.hpBonus,
    b.damage,
    b.burst,
    attackCycleSec(b, spec.reloadMult * kit.reloadMult, spec.telegraphMult),
  );
  return player / ai;
}

type Internals = {
  createUnit(faction: Faction, x: number, y: number, archetype: EnemyArchetype, isDropper: boolean): UnitTank;
  gainTech(faction: Faction, amount: number): void;
  detonateAreaBlast(x: number, y: number, radius: number, damage: number, creditPlayer: boolean, attackerFaction: Faction): void;
};

function quiet(difficulty: Difficulty, sector = 0): GameEngine {
  const engine = new GameEngine({ seed: 9 });
  engine.startNewGame(difficulty, sector, 'assault');
  engine.units = [];
  engine.turrets = [];
  engine.projectiles = [];
  engine.mortars = [];
  return engine;
}

test('on Standard a fresh AI tank trades evenly with the matching player class', () => {
  for (const [arch, cls] of MIRRORS) {
    const r = duelRatio(arch, cls, 'standard', 0);
    assert.ok(r > 0.9 && r < 1.25, `${arch} vs ${cls}: ratio ${r.toFixed(2)} should be near 1`);
  }
});

test('Veteran and Elite hand the AI the edge, and research widens it', () => {
  for (const [arch, cls] of MIRRORS) {
    const std = duelRatio(arch, cls, 'standard', 0);
    const vet = duelRatio(arch, cls, 'veteran', DIFFICULTY_SPECS.veteran.techStart);
    const elite = duelRatio(arch, cls, 'elite', DIFFICULTY_SPECS.elite.techStart);
    assert.ok(vet < 0.85, `${arch}: veteran ratio ${vet.toFixed(2)} favours the AI`);
    assert.ok(elite < vet && elite < 0.65, `${arch}: elite ratio ${elite.toFixed(2)} favours the AI more`);
    assert.ok(duelRatio(arch, cls, 'standard', AI_TECH_MAX) < std, `${arch}: full tech beats tech 0`);
  }
});

test('difficulty strengthens hostile AI only: allies and the player keep the even baseline', () => {
  for (const d of ['standard', 'veteran', 'elite'] as const) {
    const engine = quiet(d);
    const internals = engine as unknown as Internals;
    assert.equal(engine.player.maxHp, TANK_CLASSES.assault.maxHp, `${d}: player hull is never trimmed`);
    const ally = internals.createUnit('blue', 100, 100, 'scout', false);
    const rival = internals.createUnit('red', 100, 100, 'scout', false);
    assert.equal(ally.hp, ARCHETYPE_COMBAT.scout.hp, `${d}: ally scout stays at the base hull`);
    const spec = DIFFICULTY_SPECS[d];
    assert.equal(rival.tech, spec.techStart, `${d}: rivals start with the difficulty's tech`);
    assert.equal(rival.hp, ARCHETYPE_COMBAT.scout.hp + spec.hpBonus + techLoadout(spec.techStart).hpBonus);
    assert.equal(engine.factionTech.blue, 0);
  }
});

test('factions research better tanks as the war goes on and across districts', () => {
  const engine = quiet('standard');
  const internals = engine as unknown as Internals;
  const before = internals.createUnit('green', 100, 100, 'vanguard', false);
  assert.equal(before.tech, 0);

  engine.bannerTimer = 0; // the opening banner has run out
  internals.gainTech('green', 1.0); // a level's worth of research
  assert.equal(engine.techLevelOf('green'), 1);
  assert.ok(engine.bannerText?.includes('1'), 'a rival tech level is announced');
  const after = internals.createUnit('green', 100, 100, 'vanguard', false);
  assert.equal(after.tech, 1);
  assert.ok(after.hp > before.hp, 'the next tank rolls out with the new armour');

  // A minute of contested fighting is worth research on its own.
  const steady = quiet('standard');
  for (let i = 0; i < 60 * 30; i++) steady.step(1 / 30, createEmptyInput());
  assert.ok(steady.factionTech.red > 0.3, `research ticks over time, got ${steady.factionTech.red}`);

  const late = quiet('standard', 2);
  assert.equal(late.techLevelOf('red'), 2, 'the third district opens two levels up');
  assert.equal(late.techLevelOf('blue'), 2, 'allies research too');
});

test('researched reactive armour shrugs one direct hit per recharge', () => {
  const engine = quiet('standard');
  const internals = engine as unknown as Internals;
  engine.factionTech.red = AI_TECH_MAX;
  const u = internals.createUnit('red', 200, 200, 'scout', false);
  engine.units.push(u);
  const hp = u.hp;
  engine.damageUnit(u, 1, 10, 0, true, 'blue');
  assert.equal(u.hp, hp, 'first direct hit is blocked');
  engine.damageUnit(u, 1, 10, 0, true, 'blue');
  assert.equal(u.hp, hp - 1, 'the next one lands while ERA recharges');
});

test('blasts and shields treat the player like any other tank', () => {
  const engine = quiet('standard');
  const internals = engine as unknown as Internals;
  const p = engine.player;
  const hp = p.hp;
  internals.detonateAreaBlast(p.x, p.y, 18, 2, false, 'red');
  assert.equal(p.hp, hp - 2, 'a two-damage blast takes two');

  p.hp = p.maxHp;
  p.shieldHp = 1;
  engine.damagePlayer(2, 0, 'direct');
  assert.equal(p.shieldHp, 0);
  assert.equal(p.hp, p.maxHp - 1, 'the shield soaks what it holds, the rest gets through');
});

test('faction research survives a snapshot roundtrip', () => {
  const engine = quiet('elite');
  engine.factionTech.violet = 3.4;
  const fresh = new GameEngine({ seed: 1 });
  applySnapshotRecord(fresh, JSON.parse(JSON.stringify(serializeSnapshot(engine))));
  assert.deepEqual(fresh.factionTech, engine.factionTech);
});


test('the engine fires AI tanks at the cadence the duel formula assumes', () => {
  for (const arch of ['scout', 'vanguard', 'bruiser'] as const) {
    const engine = quiet('standard');
    const internals = engine as unknown as Internals & { fireUnitShell(u: UnitTank): void };
    const p = engine.player;
    p.hp = p.maxHp = 100000;
    const u = internals.createUnit('red', p.x + 48, p.y, arch, false);
    let shots = 0;
    const fire = internals.fireUnitShell.bind(engine);
    internals.fireUnitShell = (x: UnitTank) => {
      shots++;
      fire(x);
    };
    const seconds = 30;
    for (let i = 0; i < seconds * 60; i++) {
      engine.units = [u];
      for (const f of ['blue', 'red', 'green', 'violet'] as const) engine.bases[f].spawnTimer = 1e9;
      engine.step(1 / 60, createEmptyInput());
    }
    const c = ARCHETYPE_COMBAT[arch];
    const expected = (seconds / attackCycleSec(c)) * c.burst;
    const ratio = shots / expected;
    assert.ok(ratio > 0.75 && ratio <= 1.05, `${arch}: ${shots} shots vs ~${expected.toFixed(0)} expected`);
  }
});

test('base artillery shells a tank beyond turret range, over walls, with a marked landing', () => {
  const engine = new GameEngine({ seed: 4 });
  engine.startNewGame('standard', 0, 'assault');
  engine.units = [];
  engine.projectiles = [];
  engine.mortars = [];
  const arty = engine.turrets.find((t) => t.faction === 'red' && t.kind === 'artillery');
  assert.ok(arty, 'red has an artillery pit');
  engine.turrets = [arty];
  arty.fireCooldown = 0;
  const internals = engine as unknown as Internals;
  // A green tank 10 tiles out: past every gun turret's 7.8, inside the artillery's 14.
  const target = internals.createUnit('green', arty.x, arty.y + 10 * 16, 'bruiser', false);
  target.hp = target.maxHp = 50;
  engine.player.respawnTimer = 99;
  let landed = false;
  for (let i = 0; i < 60 * 4 && !landed; i++) {
    engine.units = [target];
    target.moveDirX = 0;
    target.moveDirY = 0;
    engine.step(1 / 60, createEmptyInput());
    if (engine.mortars.some((m) => m.faction === 'red')) landed = true;
  }
  assert.ok(landed, 'the artillery fired a marked shell');
  const shell = engine.mortars.find((m) => m.faction === 'red')!;
  assert.ok(Math.hypot(shell.x - target.x, shell.y - target.y) < 24, 'aimed at the target');
  assert.ok(shell.maxTimer > 1, 'flight long enough to read the marker');
});

test('artillery stays silent when the enemy is inside its minimum range', () => {
  const engine = new GameEngine({ seed: 4 });
  engine.startNewGame('standard', 0, 'assault');
  engine.units = [];
  engine.mortars = [];
  const arty = engine.turrets.find((t) => t.faction === 'red' && t.kind === 'artillery')!;
  engine.turrets = [arty];
  arty.fireCooldown = 0;
  const internals = engine as unknown as Internals;
  const close = internals.createUnit('green', arty.x + 24, arty.y, 'scout', false);
  engine.player.respawnTimer = 99;
  for (let i = 0; i < 60 * 3; i++) {
    engine.units = [close];
    engine.step(1 / 60, createEmptyInput());
  }
  assert.equal(engine.mortars.filter((m) => m.faction === 'red').length, 0);
});
