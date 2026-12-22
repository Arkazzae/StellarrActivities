/**
 * Creatures: what each kind is made of, how one comes into the world, gets
 * hurt and leaves it. Brains live elsewhere (folk.ts, wilds.ts, parties.ts).
 */

import type { City, CreatureKind, InteractionKind, Kingdom, RaceType, TraitId, Unit, UnitRole } from '../game/types.ts';
import { record } from './chronicle.ts';
import { burst, spark } from './effects.ts';
import { houseName, personName } from './names.ts';
import { clearLine, goTo, halt, walk } from './nav.ts';
import { SIDE, SIDES, TICK, isPerson, tileAt, type Sim } from './sim.ts';

export interface Breed {
  hp: number;
  damage: number;
  speed: number;
  reach: number;
  lifespan: number;
}

export const BREEDS: Readonly<Record<CreatureKind, Breed>> = {
  humans: { hp: 60, damage: 6, speed: 2.7, reach: 0.8, lifespan: 68 },
  elves: { hp: 52, damage: 6, speed: 3.0, reach: 0.8, lifespan: 110 },
  dwarves: { hp: 78, damage: 7, speed: 2.35, reach: 0.75, lifespan: 90 },
  orcs: { hp: 80, damage: 8.5, speed: 2.7, reach: 0.85, lifespan: 58 },
  sheep: { hp: 24, damage: 1, speed: 1.7, reach: 0.6, lifespan: 16 },
  cow: { hp: 44, damage: 2, speed: 1.5, reach: 0.7, lifespan: 20 },
  pig: { hp: 30, damage: 2, speed: 1.6, reach: 0.6, lifespan: 16 },
  wolf: { hp: 46, damage: 9, speed: 3.5, reach: 0.8, lifespan: 22 },
  bear: { hp: 150, damage: 19, speed: 2.6, reach: 1, lifespan: 34 },
  dragon: { hp: 1900, damage: 40, speed: 4.4, reach: 5, lifespan: 9999 },
  demon: { hp: 230, damage: 23, speed: 2.8, reach: 1.1, lifespan: 9999 },
  skeleton: { hp: 60, damage: 10, speed: 2.4, reach: 5, lifespan: 9999 },
  zombie: { hp: 84, damage: 9, speed: 1.75, reach: 0.8, lifespan: 9999 },
};

/** Seconds between two blows of the same arm. */
export const STRIKE_SECONDS = 0.85;
/** Children help from this age on. */
export const ADULT_AGE = 14;
/** A body falls for this long before it is gone. */
const FALL_SECONDS = 0.38;

export function sideOfKind(kind: CreatureKind): number {
  switch (kind) {
    case 'sheep':
    case 'cow':
    case 'pig':
      return SIDE.prey;
    case 'wolf':
    case 'bear':
      return SIDE.predator;
    case 'skeleton':
    case 'zombie':
    case 'demon':
      return SIDE.dark;
    case 'dragon':
      return SIDE.dragon;
    default:
      return SIDE.neutral;
  }
}

/** The one place unit objects are made, so they all share a shape. */
export function blankUnit(id: number, kind: CreatureKind, x: number, y: number): Unit {
  const breed = BREEDS[kind];
  return {
    id,
    kind,
    role: 'wild',
    name: '',
    house: '',
    sex: 'M',
    kingdomId: 0,
    cityId: 0,
    partyId: 0,
    side: sideOfKind(kind),
    x,
    y,
    px: x,
    py: y,
    vx: 0,
    vy: 0,
    facing: 1,
    walkPhase: 0,
    hp: breed.hp,
    maxHp: breed.hp,
    damage: breed.damage,
    speed: breed.speed,
    reach: breed.reach,
    weaponTier: 0,
    armorTier: 0,
    age: 0,
    lifespan: breed.lifespan,
    kills: 0,
    traits: [],
    favorite: false,
    hero: false,
    satiety: 90,
    energy: 90,
    mood: 75,
    social: 70,
    sick: 0,
    task: 'idle',
    taskX: 0,
    taskY: 0,
    taskRef: 0,
    workTimer: 0,
    carryType: null,
    carryAmount: 0,
    thinkAt: 0,
    foeId: 0,
    move: 0,
    goalX: x,
    goalY: y,
    path: [],
    pathAt: 0,
    fieldKey: 0,
    stuck: 0,
    attackCooldown: 0,
    hitFlash: 0,
    koTimer: 0,
    onBoat: false,
    boatId: 0,
    isSwimming: false,
    altitude: kind === 'dragon' ? 1 : 0,
    breathTimer: 0,
    interactionKind: null,
    interactionTimer: 0,
  };
}

export interface BirthOptions {
  city?: City;
  role?: UnitRole;
  age?: number;
  house?: string;
  /** Arrive without the puff of dust. */
  quiet?: boolean;
}

export function spawn(sim: Sim, kind: CreatureKind, x: number, y: number, options: BirthOptions = {}): Unit {
  const { world, rand } = sim;
  const u = blankUnit(world.nextId++, kind, x, y);
  u.sex = rand() < 0.5 ? 'M' : 'F';
  u.facing = rand() < 0.5 ? -1 : 1;
  u.walkPhase = rand() * 6;
  u.thinkAt = sim.tick + Math.floor(rand() * 16);
  const breed = BREEDS[kind];
  if (isPerson(u)) {
    const race = kind as RaceType;
    u.role = options.role ?? 'villager';
    u.name = personName(sim, race, u.sex);
    u.house = options.house ?? houseName(sim, race);
    u.age = options.age ?? 16 + rand() * 18;
    u.lifespan = breed.lifespan * (0.82 + rand() * 0.4);
    if (rand() < 0.16) u.traits.push(BIRTH_TRAITS[Math.floor(rand() * BIRTH_TRAITS.length)]);
    if (options.city) enlist(sim, u, options.city.kingdomId, options.city.id);
  } else {
    u.role = kind === 'dragon' || kind === 'demon' || kind === 'skeleton' || kind === 'zombie' ? 'monster' : 'wild';
    u.age = options.age ?? 2 + rand() * 6;
    u.lifespan = breed.lifespan * (0.8 + rand() * 0.5);
  }
  applyStats(u);
  u.hp = u.maxHp;
  world.units.push(u);
  sim.units.set(u.id, u);
  if (!options.quiet) burst(world, x, y, 5, 3, ['#e2d6bc', '#ffffff'], 1.8, 0.35);
  return u;
}

const BIRTH_TRAITS: readonly TraitId[] = ['strong', 'swift', 'wise', 'giant', 'fireproof'];

/** Work out strength, health and pace from kind, role, gear, age and traits. */
export function applyStats(u: Unit): void {
  const breed = BREEDS[u.kind];
  let hp = breed.hp;
  let damage = breed.damage;
  let speed = breed.speed;
  u.reach = breed.reach;
  if (u.role === 'soldier') {
    hp *= 1.55;
    damage *= 1.9;
  } else if (u.role === 'archer') {
    hp *= 1.1;
    damage *= 1.45;
    u.reach = u.kind === 'elves' ? 7.5 : 6.3;
  } else if (u.role === 'king') {
    hp *= 3;
    damage *= 2.3;
  }
  damage *= 1 + u.weaponTier * 0.28;
  if (isPerson(u) && u.age < ADULT_AGE) {
    const grown = 0.45 + 0.55 * (u.age / ADULT_AGE);
    hp *= grown;
    damage *= grown;
  }
  if (u.hero) {
    hp *= 1.9;
    damage *= 1.5;
  }
  if (u.traits.includes('strong')) damage *= 1.35;
  if (u.traits.includes('giant')) {
    hp *= 1.5;
    damage *= 1.25;
    speed *= 0.92;
  }
  if (u.traits.includes('swift')) speed *= 1.25;
  if (u.traits.includes('blessed')) {
    hp *= 1.35;
    damage *= 1.35;
  }
  const share = u.maxHp > 0 ? u.hp / u.maxHp : 1;
  u.maxHp = Math.round(hp);
  u.hp = Math.min(u.maxHp, Math.max(u.hp > 0 ? 1 : 0, Math.round(u.maxHp * share)));
  u.damage = damage;
  u.speed = speed;
}

/** Give a unit its crown and hearth, or none. The only way allegiance changes. */
export function enlist(sim: Sim, u: Unit, kingdomId: number, cityId: number): void {
  u.kingdomId = kingdomId;
  u.cityId = cityId;
  u.side = u.traits.includes('mad') ? SIDE.mad : kingdomId ? sim.kingdoms.get(kingdomId)?.slot ?? SIDE.neutral : sideOfKind(u.kind);
  u.foeId = 0;
}

export function setRole(sim: Sim, u: Unit, role: UnitRole): void {
  if (u.role === role) return;
  u.role = role;
  u.task = 'idle';
  u.thinkAt = sim.tick;
  applyStats(u);
}

/** Speak, cheer or trade: a bubble over the head for a moment. */
export function emote(u: Unit, kind: InteractionKind, seconds = 1.8): void {
  u.interactionKind = kind;
  u.interactionTimer = seconds;
}

/** Where the blow came from; zero ids stand for nature. */
export interface Blow {
  by?: Unit | null;
  /** Side slot to blame when there is no striker (arrows, fire breath). */
  side?: number;
  /** Fire spares the fireproof. */
  fire?: boolean;
}

export function hurt(sim: Sim, u: Unit, amount: number, blow: Blow = {}): void {
  if (u.hp <= 0) return;
  if (blow.fire && (u.traits.includes('fireproof') || u.kind === 'dragon' || u.kind === 'demon')) return;
  u.hp -= amount * (1 - u.armorTier * 0.14);
  u.hitFlash = 0.14;
  if (blow.by && u.foeId === 0) {
    // The struck turn on whoever struck them; the timid run (their brain sees to it).
    u.foeId = blow.by.id;
    u.thinkAt = Math.min(u.thinkAt, sim.tick + 1);
  }
  if (u.hp > 0) return;
  if (u.traits.includes('immortal') && amount < 5000) {
    u.hp = 1;
    return;
  }
  die(sim, u, blow);
}

/** Everything that must happen when a life ends, whatever ended it. */
export function die(sim: Sim, u: Unit, blow: Blow = {}): void {
  const { world } = sim;
  u.hp = 0;
  u.koTimer = FALL_SECONDS;
  halt(u);
  world.totalDeaths++;
  const killer = blow.by ?? null;
  const side = killer ? killer.side : blow.side ?? 0;
  if (killer) {
    killer.kills++;
    if (killer.foeId === u.id) killer.foeId = 0;
  }
  if (isPerson(u)) {
    sim.graves.push(tileAt(sim, u.x, u.y));
    if (sim.graves.length > 80) sim.graves.shift();
    if (side !== 0 && side !== u.side) noteLoss(sim, u, side);
    if (killer && killer.kills >= HERO_KILLS && !killer.hero && isPerson(killer) && killer.kingdomId) crownHero(sim, killer);
    if (u.hero && u.role !== 'king') {
      record(sim, 'hero_died', 'kingdom', 2, { name: u.name, realm: realmOf(sim, u)?.name ?? '' }, u.x, u.y);
    }
    // The bite of the dead passes the hunger on.
    if (killer?.kind === 'zombie' && sim.risen.length < 12 && (sim.census.zombie ?? 0) < 90) sim.risen.push(u);
  } else if (u.kind === 'dragon') {
    const slayer = killer && isPerson(killer) ? killer : null;
    const realm = slayer ? realmOf(sim, slayer) : null;
    if (realm) {
      realm.gold += 90;
      if (slayer && !slayer.hero) crownHero(sim, slayer, true);
    }
    record(sim, realm ? 'dragon_slain' : 'dragon_died', 'peace', 3, { name: slayer?.name ?? '', realm: realm?.name ?? '' }, u.x, u.y);
    burst(world, u.x, u.y, 40, 12, ['#fef08a', '#fb923c', '#dc2626'], 3, 0.9);
  }
  if (sim.world.units.length < 600) burst(world, u.x, u.y, 3, 2.5, ['#7f1d1d', '#450a0a'], 1.6, 0.4);
}

const HERO_KILLS = 9;

function realmOf(sim: Sim, u: Unit): Kingdom | null {
  return sim.kingdoms.get(u.kingdomId) ?? null;
}

/** A fighter earns a name: tougher, remembered, and first in line to lead. */
export function crownHero(sim: Sim, u: Unit, silent = false): void {
  u.hero = true;
  if (!u.traits.includes('strong')) u.traits.push('strong');
  applyStats(u);
  u.hp = u.maxHp;
  emote(u, 'cheer', 2.5);
  if (!silent) record(sim, 'hero_rises', 'kingdom', 2, { name: u.name, house: u.house, realm: realmOf(sim, u)?.name ?? '', kills: u.kills }, u.x, u.y);
}

/** Add a fallen fighter to the war and to the battle around the spot. */
function noteLoss(sim: Sim, u: Unit, enemySide: number): void {
  const { world } = sim;
  const mine = sim.kingdoms.get(u.kingdomId);
  const enemy = sim.slots[enemySide] ?? null;
  if (mine && enemy) {
    for (const war of world.activeWars) {
      const attacked = war.attackers.includes(mine.id) && war.defenders.includes(enemy.id);
      const defended = war.defenders.includes(mine.id) && war.attackers.includes(enemy.id);
      if (!attacked && !defended) continue;
      if (attacked) war.attackerCasualties++;
      else war.defenderCasualties++;
      war.lastBlowAt = world.time;
      break;
    }
    mine.warExhaustion = Math.min(100, mine.warExhaustion + 55 / Math.max(14, mine.population));
  }
  let battle = sim.battles.find((b) => Math.abs(b.x - u.x) < 13 && Math.abs(b.y - u.y) < 13);
  if (!battle) {
    battle = { x: u.x, y: u.y, dead: 0, startedAt: world.time, lastAt: world.time, losses: new Map() };
    sim.battles.push(battle);
  }
  battle.dead++;
  battle.lastAt = world.time;
  battle.x += (u.x - battle.x) * 0.1;
  battle.y += (u.y - battle.y) * 0.1;
  battle.losses.set(u.side, (battle.losses.get(u.side) ?? 0) + 1);
}

/** Take the fallen off the field and let the bitten rise. */
export function reap(sim: Sim): void {
  const { units } = sim.world;
  for (let i = units.length - 1; i >= 0; i--) {
    const u = units[i];
    if (u.hp > 0) continue;
    u.koTimer -= TICK;
    if (u.koTimer > 0) continue;
    sim.units.delete(u.id);
    units[i] = units[units.length - 1];
    units.pop();
  }
  for (const u of sim.risen) {
    const risen = spawn(sim, 'zombie', u.x, u.y);
    risen.name = u.name;
  }
  sim.risen.length = 0;
}

/** Trade blows with the current foe when it is close enough. Returns true while engaged. */
export function strike(sim: Sim, u: Unit, foe: Unit): boolean {
  const dx = foe.x - u.x;
  const dy = foe.y - u.y;
  const reach = u.reach + (foe.kind === 'dragon' ? 1.4 : foe.kind === 'demon' || foe.kind === 'bear' ? 0.4 : 0.1);
  if (dx * dx + dy * dy > reach * reach) return false;
  if (Math.abs(dx) > 0.05) u.facing = dx > 0 ? 1 : -1;
  if (u.attackCooldown > 0) return true;
  u.attackCooldown = STRIKE_SECONDS * (0.9 + sim.rand() * 0.25);
  const amount = u.damage * (0.75 + sim.rand() * 0.5);
  if (u.reach > 2 && u.kind !== 'dragon') {
    shoot(sim, u.x, u.y, foe, amount, u.side, u.id);
    return true;
  }
  hurt(sim, foe, amount, { by: u });
  if (sim.rand() < 0.25) spark(sim.world, foe.x, foe.y - 0.5, -dx * 3, -3, '#f8fafc', 1.6, 0.2);
  return true;
}

/** Loose an arrow. It lands where the target is when it comes down. */
export function shoot(sim: Sim, x: number, y: number, foe: Unit, damage: number, side: number, ownerId: number): void {
  const { world } = sim;
  if (world.projectiles.length > 260) {
    hurt(sim, foe, damage, { by: sim.units.get(ownerId) ?? null, side });
    return;
  }
  const d = Math.hypot(foe.x - x, foe.y - y);
  world.projectiles.push({
    id: world.nextId++,
    kind: 'arrow',
    x,
    y: y - 0.6,
    startX: x,
    startY: y - 0.6,
    targetX: foe.x,
    targetY: foe.y - 0.4,
    progress: 0,
    duration: Math.max(0.12, d / 16),
    ownerSide: side,
    ownerId,
    targetId: foe.id,
    damage,
    altitude: 0,
  });
}

/**
 * Pursue the current foe and hit it when in reach. Returns false once there is
 * nobody left to fight, or the chase went further than `leash`.
 */
export function engage(sim: Sim, u: Unit, leash = 14): boolean {
  const foe = sim.units.get(u.foeId);
  if (!foe || foe.hp <= 0 || foe.onBoat || sim.hostile[u.side * SIDES + foe.side] === 0) {
    u.foeId = 0;
    return false;
  }
  const dx = foe.x - u.x;
  const dy = foe.y - u.y;
  if (dx * dx + dy * dy > leash * leash) {
    u.foeId = 0;
    return false;
  }
  u.task = 'fight';
  u.workTimer = 0;
  if (strike(sim, u, foe)) {
    u.move = 0;
    u.vx = 0;
    u.vy = 0;
    return true;
  }
  if (u.move === 0 || u.move === 3 || (sim.tick + u.id) % 14 === 0) {
    if (!goTo(sim, u, foe.x, foe.y)) {
      u.foeId = 0;
      halt(u);
      return false;
    }
  } else if (u.move === 1) {
    u.goalX = foe.x;
    u.goalY = foe.y;
  }
  walk(sim, u, u.speed * 1.12);
  if (u.stuck >= 99) {
    u.foeId = 0;
    u.stuck = 0;
  }
  return true;
}

/** Run from something, bending the way around water and walls. */
export function flee(sim: Sim, u: Unit, fromX: number, fromY: number): void {
  const away = Math.atan2(u.y - fromY, u.x - fromX);
  u.foeId = 0;
  u.task = 'flee';
  u.workTimer = 0;
  for (const bend of [0, 0.7, -0.7, 1.4, -1.4]) {
    const x = u.x + Math.cos(away + bend) * 6;
    const y = u.y + Math.sin(away + bend) * 6;
    if (x < 1 || y < 1 || x >= sim.w - 1 || y >= sim.h - 1 || !clearLine(sim, u.x, u.y, x, y)) continue;
    if (sim.walk[tileAt(sim, x, y)] === 0) continue;
    u.goalX = x;
    u.goalY = y;
    u.move = 1;
    u.stuck = 0;
    return;
  }
}

/** Stroll to a random spot around a point. */
export function wander(sim: Sim, u: Unit, x: number, y: number, radius: number): void {
  for (let n = 0; n < 4; n++) {
    const gx = x + (sim.rand() - 0.5) * 2 * radius;
    const gy = y + (sim.rand() - 0.5) * 2 * radius;
    if (gx < 1 || gy < 1 || gx >= sim.w - 1 || gy >= sim.h - 1) continue;
    const cost = sim.walk[tileAt(sim, gx, gy)];
    if (cost === 0 || cost >= 40) continue;
    if (goTo(sim, u, gx, gy)) return;
  }
}
