/**
 * Townsfolk: who chops, digs, ploughs and builds, who stands guard, and what
 * they do when the bell rings. A worker walks out, works for a moment and
 * carries the yield home; the realm grows by what actually arrives.
 */

import type { City, Kingdom, ResourceType, Unit, UnitTask } from '../game/types.ts';
import { CREW, PLANS, alarm, alarmSpot, finish, infoOf, storage } from './cities.ts';
import { spark } from './effects.ts';
import { follow, goOut, goTo, halt, walk } from './nav.ts';
import { TICK, eachNear, isTree, nearestFoe, pick, tileAt, touch, type CityInfo, type Sim } from './sim.ts';
import { cropFactor } from './sky.ts';
import { ADULT_AGE, emote, engage, flee, hurt, wander } from './units.ts';

const WORK_SECONDS: Partial<Record<UnitTask, number>> = { chop: 2.6, mine: 3, farm: 2.3, forage: 2.1, rest: 3, chat: 2 };

function later(sim: Sim, u: Unit, seconds: number): void {
  u.thinkAt = sim.tick + Math.max(1, Math.round((seconds * (0.75 + sim.rand() * 0.5)) / TICK));
}

export function folkThink(sim: Sim, u: Unit): void {
  const city = sim.cities.get(u.cityId);
  const kingdom = sim.kingdoms.get(u.kingdomId);
  if (!kingdom || !city) {
    u.task = 'walk';
    if (u.move === 0) wander(sim, u, u.x, u.y, 5);
    return later(sim, u, 1.5);
  }
  needs(sim, u, kingdom);
  if (u.hp <= 0) return;
  if (u.role === 'villager') villagerThink(sim, u, city, kingdom);
  else guardThink(sim, u, city, kingdom);
}

/** Hunger, weariness, illness and mood, a step at a time. */
function needs(sim: Sim, u: Unit, kingdom: Kingdom): void {
  if (kingdom.food > 1) u.satiety = Math.min(100, u.satiety + 6);
  else {
    u.satiety = Math.max(0, u.satiety - 5);
    if (u.satiety <= 0) hurt(sim, u, 4);
  }
  u.energy = Math.max(0, u.energy - 1.1);
  u.social = Math.max(0, u.social - 0.8);
  const ease = u.satiety * 0.5 + u.energy * 0.2 + u.social * 0.3 - kingdom.warExhaustion * 0.25;
  u.mood += (Math.max(0, Math.min(100, ease)) - u.mood) * 0.12;
  if (u.sick === 0 && u.satiety > 40 && u.hp < u.maxHp) u.hp = Math.min(u.maxHp, u.hp + u.maxHp * 0.018);
}

/** The pox: it wears the body down, jumps to whoever stands near, and leaves the survivors immune. */
export function ail(sim: Sim, u: Unit): void {
  if (u.sick < 0) {
    u.sick = Math.min(0, u.sick + 1);
    return;
  }
  u.sick -= 1;
  hurt(sim, u, u.maxHp * 0.034);
  if (u.hp <= 0) return;
  spark(sim.world, u.x, u.y - 0.8, 0, -2, '#84cc16', 1.7, 0.6);
  if (sim.rand() < 0.3) {
    eachNear(sim, u.x, u.y, 2, (other) => {
      if (other.sick === 0 && other.side === u.side && sim.rand() < 0.24) other.sick = 16 + sim.rand() * 14;
    });
  }
  if (u.sick <= 0) u.sick = -120;
}

// ----------------------------------------------------------- the guard ---

function guardThink(sim: Sim, u: Unit, city: City, kingdom: Kingdom): void {
  const foe = nearestFoe(sim, u.x, u.y, u.side, u.role === 'king' ? 6 : 8.5);
  if (foe) {
    u.foeId = foe.id;
    alarm(sim, city, foe);
    return later(sim, u, 0.6);
  }
  const bell = alarmSpot(sim, city);
  if (bell && u.role !== 'king' && Math.hypot(bell.x - u.x, bell.y - u.y) > 4) {
    u.task = 'patrol';
    if (goTo(sim, u, bell.x, bell.y) || goOut(sim, u, city.ty * sim.w + city.tx, tileAt(sim, bell.x, bell.y))) return later(sim, u, 0.7);
  }
  if (u.energy < 25) {
    u.task = 'rest';
    u.energy = 100;
    halt(u);
    emote(u, 'rest', 2);
    return later(sim, u, 3);
  }
  if (u.social < 25 && sim.rand() < 0.4 && gossip(sim, u)) return later(sim, u, 2);
  u.task = 'patrol';
  const far = Math.hypot(city.tx - u.x, city.ty - u.y) > city.radius + 4;
  if (far) follow(sim, u, city.ty * sim.w + city.tx);
  else if (u.move === 0) {
    if (sim.rand() < 0.07) emote(u, u.role === 'king' ? 'cheer' : 'spar', 1.4);
    if (u.role === 'king') wander(sim, u, city.tx + 0.5, city.ty + 0.5, 3.5);
    else {
      // Everyone has a stretch of the walls: far out in war, closer in peace.
      const post = u.id * 2.4;
      const out = Math.min(13, city.radius * (kingdom.wars.length > 0 ? 0.8 : 0.6)) * (0.55 + (u.id % 5) * 0.11);
      wander(sim, u, city.tx + 0.5 + Math.cos(post) * out, city.ty + 0.5 + Math.sin(post) * out * 0.85, 3.5);
    }
  }
  later(sim, u, 1.9);
}

// ------------------------------------------------------------ villagers ---

function villagerThink(sim: Sim, u: Unit, city: City, kingdom: Kingdom): void {
  const foe = nearestFoe(sim, u.x, u.y, u.side, 5);
  if (foe) {
    alarm(sim, city, foe);
    const bold = u.age >= ADULT_AGE && u.hp > u.maxHp * 0.6 && (u.kind === 'orcs' || foe.maxHp < u.maxHp * 1.2 || sim.rand() < 0.25);
    if (bold) u.foeId = foe.id;
    else {
      drop(u);
      flee(sim, u, foe.x, foe.y);
    }
    return later(sim, u, 0.8);
  }
  if (u.workTimer > 0) return later(sim, u, 0.6);
  if (u.move !== 0 && u.task !== 'flee' && u.task !== 'walk' && u.task !== 'fight') return later(sim, u, 0.9);

  if (u.carryType) return haul(sim, u, city);
  if (u.age < ADULT_AGE) {
    u.task = 'walk';
    stroll(sim, u, city);
    if (sim.rand() < 0.08) emote(u, 'cheer', 1.2);
    return later(sim, u, 1.7);
  }
  if (u.energy < 20) {
    u.task = 'rest';
    u.workTimer = WORK_SECONDS.rest!;
    u.energy = 100;
    halt(u);
    emote(u, 'rest', 2.4);
    return later(sim, u, 3);
  }
  if (city.festival > 0 && sim.rand() < 0.6) {
    u.task = 'chat';
    emote(u, sim.rand() < 0.6 ? 'cheer' : 'eat', 1.8);
    u.social = 100;
    wander(sim, u, city.tx + 0.5, city.ty + 0.5, 4);
    return later(sim, u, 1.8);
  }
  if (u.social < 25 && sim.rand() < 0.5 && gossip(sim, u)) return later(sim, u, 2);
  const info = infoOf(sim, city);
  if (sim.fires.length > 0 && fightFire(sim, u, city)) return later(sim, u, 1);
  if (!findWork(sim, u, city, kingdom, info)) {
    u.task = 'walk';
    stroll(sim, u, city);
  }
  later(sim, u, 1.4);
}

/** Time off is spent around one's own house, which keeps the market square passable. */
function stroll(sim: Sim, u: Unit, city: City): void {
  const { homes } = infoOf(sim, city);
  const home = homes.length > 0 ? homes[u.id % homes.length] : city;
  wander(sim, u, home.tx + 0.5, home.ty + 0.8, homes.length > 0 ? 4 : 6);
}

/** Goods count as delivered at the edge of the built-up middle, which grows with the town. */
function doorstep(city: City): number {
  return 2.2 + Math.sqrt(city.population) * 0.24;
}

function drop(u: Unit): void {
  u.carryType = null;
  u.carryAmount = 0;
}

function gossip(sim: Sim, u: Unit): boolean {
  let partner: Unit | null = null;
  eachNear(sim, u.x, u.y, 3, (other) => {
    if (other.id !== u.id && other.side === u.side && other.foeId === 0 && other.interactionTimer <= 0) partner = other;
  });
  const other = partner as Unit | null;
  if (!other) return false;
  const topic = pick(sim, ['chat', 'chat', 'gift', 'trade', 'courtship'] as const);
  emote(u, topic);
  emote(other, topic);
  u.social = 100;
  other.social = Math.min(100, other.social + 50);
  u.task = 'chat';
  u.workTimer = WORK_SECONDS.chat!;
  halt(u);
  u.facing = other.x > u.x ? 1 : -1;
  return true;
}

/** Every hand to the buckets while the town burns. */
function fightFire(sim: Sim, u: Unit, city: City): boolean {
  let best = -1;
  let bestD = 200;
  const step = Math.max(1, Math.floor(sim.fires.length / 40));
  for (let n = 0; n < sim.fires.length; n += step) {
    const i = sim.fires[n];
    const tile = sim.world.tiles[i];
    if (tile.cityId !== city.id) continue;
    const d = ((i % sim.w) + 0.5 - u.x) ** 2 + (Math.floor(i / sim.w) + 0.5 - u.y) ** 2;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  if (best < 0) return false;
  u.task = 'firefight';
  u.taskRef = best;
  const x = (best % sim.w) + 0.5;
  const y = Math.floor(best / sim.w) + 0.5;
  if (bestD < 4.5) {
    halt(u);
    douse(sim, u, best);
    return true;
  }
  const d = Math.sqrt(bestD);
  return goTo(sim, u, u.x + ((x - u.x) * (d - 1.6)) / d, u.y + ((y - u.y) * (d - 1.6)) / d);
}

function douse(sim: Sim, u: Unit, tile: number): void {
  const x = (tile % sim.w) + 0.5;
  const y = Math.floor(tile / sim.w) + 0.5;
  sim.world.tiles[tile].fire = Math.max(0.05, sim.world.tiles[tile].fire - 3.5);
  u.facing = x > u.x ? 1 : -1;
  for (let n = 0; n < 3; n++) spark(sim.world, u.x, u.y - 0.7, (x - u.x) * 3 + n - 1, (y - u.y) * 3 - 3, '#7dd3fc', 1.7, 0.35);
}

/** Weigh what the realm lacks against what lies around and take a job. */
function findWork(sim: Sim, u: Unit, city: City, kingdom: Kingdom, info: CityInfo): boolean {
  const home = city.ty * sim.w + city.tx;
  if (info.sites.length > 0 && info.builders < info.sites.length * CREW && sim.rand() < 0.75) {
    const site = pick(sim, info.sites);
    if (sim.buildings.has(site.id) && site.progress < 1) {
      u.task = 'build';
      u.taskRef = site.id;
      info.builders++;
      // Stand beside the walls, not inside them.
      const side = ((u.id % 3) - 1) * 0.9;
      if (goOut(sim, u, home, tileAt(sim, site.tx + 0.5 + side, site.ty + 1)) || goTo(sim, u, site.tx + 0.5, site.ty + 0.6)) return true;
    }
  }
  const room = storage(kingdom, 1);
  const lack = (stock: number, share: number): number => Math.max(0, 1 - stock / (room * share));
  const fields = info.farms.length;
  const food = 0.25 + lack(kingdom.food, 0.8) * 3.4;
  const weights: Array<[UnitTask, number]> = [
    ['farm', fields > 0 ? food : 0],
    ['forage', fields > 4 ? food * 0.15 : food],
    ['chop', info.trees.length > 0 ? 0.15 + lack(kingdom.wood, 0.5) * 2 : 0],
    ['mine', info.ores.length > 0 || info.counts.mine ? 0.12 + lack(kingdom.stone, 0.45) * 1.4 + lack(kingdom.gold, 0.4) * 0.8 : 0],
    ['chat', 0.18],
  ];
  let total = 0;
  for (const [, weight] of weights) total += weight;
  let roll = sim.rand() * total;
  let task: UnitTask = 'forage';
  for (const [name, weight] of weights) {
    roll -= weight;
    if (roll <= 0) {
      task = name;
      break;
    }
  }
  if (task === 'chat') return gossip(sim, u);
  let tile = -1;
  if (task === 'farm') tile = pick(sim, info.farms);
  else if (task === 'chop') tile = info.trees[Math.floor(sim.rand() * Math.min(14, info.trees.length))];
  else if (task === 'mine') {
    const shaft = info.buildings.find((b) => b.kind === 'mine' && b.progress >= 1);
    tile = shaft && (info.ores.length === 0 || sim.rand() < 0.5) ? shaft.ty * sim.w + shaft.tx : info.ores.length > 0 ? pick(sim, info.ores) : -1;
  } else if (info.bushes.length > 0 && sim.rand() < 0.85) tile = pick(sim, info.bushes);
  else {
    // Roots, eggs, small game: the meadow always has something, though not much.
    const x = city.tx + Math.round((sim.rand() - 0.5) * 20);
    const y = city.ty + Math.round((sim.rand() - 0.5) * 20);
    if (x > 1 && y > 1 && x < sim.w - 1 && y < sim.h - 1) tile = y * sim.w + x;
  }
  if (tile < 0 || sim.walk[tile] === 0 || sim.region[tile] !== sim.region[home]) return false;
  u.task = task;
  u.taskRef = tile;
  return goOut(sim, u, home, tile);
}

function haul(sim: Sim, u: Unit, city: City): void {
  u.task = 'haul';
  if (Math.hypot(city.tx + 0.5 - u.x, city.ty + 0.5 - u.y) < doorstep(city)) {
    deliver(sim, u);
    return later(sim, u, 0.2);
  }
  follow(sim, u, city.ty * sim.w + city.tx);
  later(sim, u, 1);
}

function deliver(sim: Sim, u: Unit): void {
  const kingdom = sim.kingdoms.get(u.kingdomId);
  if (kingdom && u.carryType) kingdom[u.carryType] += u.carryAmount;
  drop(u);
  halt(u);
  u.task = 'idle';
}

function load(u: Unit, what: ResourceType, amount: number): void {
  u.carryType = what;
  u.carryAmount = Math.max(1, Math.round(amount));
}

/** The moment the axe comes down for the last time. */
function reapWork(sim: Sim, u: Unit): void {
  const { world, rand } = sim;
  const i = u.taskRef;
  const tile = world.tiles[i];
  const strong = u.traits.includes('strong') ? 1.4 : 1;
  switch (u.task) {
    case 'chop':
      if (!isTree(tile.flora)) return;
      load(u, 'wood', 3 * strong);
      if (rand() < 0.24) {
        tile.flora = rand() < 0.45 ? 'sapling' : 'none';
        touch(sim, i);
      }
      return;
    case 'mine': {
      const vein = tile.flora;
      const inMine = sim.site[i] !== 0;
      if (!inMine && vein !== 'stone_ore' && vein !== 'gold_ore') return;
      const gold = inMine ? rand() < 0.35 : vein === 'gold_ore';
      load(u, gold ? 'gold' : 'stone', (gold ? 2 : 3) * strong * (u.kind === 'dwarves' ? 1.4 : 1));
      if (!inMine && rand() < 0.05) {
        tile.flora = 'none';
        touch(sim, i);
      }
      return;
    }
    case 'farm':
      if (tile.flora === 'farm') load(u, 'food', 4 * cropFactor(sim) * (tile.watered > 0 ? 1.15 : 1));
      return;
    case 'forage':
      load(u, 'food', tile.flora === 'bush' ? 3 : 2);
      if (tile.flora === 'bush' && rand() < 0.08) {
        tile.flora = 'none';
        touch(sim, i);
      }
      return;
    default:
      return;
  }
}

/** One tick of a townsperson's body: swing, build, walk or fight. */
export function folkMove(sim: Sim, u: Unit): void {
  if (u.foeId !== 0 && engage(sim, u, u.role === 'villager' ? 7 : 13)) return;
  if (u.task === 'fight') u.task = 'idle';
  if (u.workTimer > 0) {
    u.vx = 0;
    u.vy = 0;
    u.workTimer -= TICK;
    if (u.workTimer > 0) return;
    u.workTimer = 0;
    reapWork(sim, u);
    u.thinkAt = Math.min(u.thinkAt, sim.tick + 2);
    return;
  }
  if (u.task === 'build' && u.move === 0) return build(sim, u);
  const pace = u.task === 'flee' || u.task === 'firefight' ? 1.2 : u.carryType ? 0.85 : u.role === 'villager' ? 0.95 : 0.8;
  const arrived = walk(sim, u, u.speed * pace);
  if (u.stuck >= 99) {
    u.stuck = 0;
    u.task = 'idle';
    u.thinkAt = sim.tick + 6;
    return;
  }
  if (u.task === 'haul' && u.move !== 0) {
    const city = sim.cities.get(u.cityId);
    if (city && Math.hypot(city.tx + 0.5 - u.x, city.ty + 0.5 - u.y) < doorstep(city)) deliver(sim, u);
    return;
  }
  if (!arrived) return;
  const seconds = WORK_SECONDS[u.task];
  if (seconds !== undefined && u.task !== 'rest' && u.task !== 'chat') {
    u.workTimer = seconds;
    const x = (u.taskRef % sim.w) + 0.5;
    if (Math.abs(x - u.x) > 0.2) u.facing = x > u.x ? 1 : -1;
  } else if (u.task === 'firefight') douse(sim, u, u.taskRef);
}

/** Hands on the scaffolding. The swing shows as work without a timer of its own. */
function build(sim: Sim, u: Unit): void {
  const site = sim.buildings.get(u.taskRef);
  u.vx = 0;
  u.vy = 0;
  if (!site || site.progress >= 1 || Math.hypot(site.tx + 0.5 - u.x, site.ty + 0.5 - u.y) > 3.4) {
    u.task = 'idle';
    u.thinkAt = Math.min(u.thinkAt, sim.tick + 2);
    return;
  }
  const share = (TICK / PLANS[site.kind].work) * (u.kind === 'dwarves' ? 1.35 : 1);
  site.progress = Math.min(1, site.progress + share);
  site.hp = Math.min(site.maxHp, site.hp + site.maxHp * share * 0.8);
  u.facing = site.tx + 0.5 > u.x ? 1 : -1;
  if (sim.rand() < 0.05) spark(sim.world, site.tx + sim.rand(), site.ty + 0.4, (sim.rand() - 0.5) * 3, -4, '#d6b48c', 1.7, 0.35);
  if (site.progress >= 1) finish(sim, site);
}
