/**
 * Everything that lives without a crown: herds, predators, the undead,
 * dragons and wanderers without a home, and the land itself — forests that
 * spread, fires that eat them and volcanoes.
 */

import type { BiomeType, FloraType, Unit } from '../game/types.ts';
import { isWaterTile, pickTreeForBiome } from '../game/worldGen.ts';
import { launch } from './blasts.ts';
import { record } from './chronicle.ts';
import { hurtBuilding, nearestCity, siteScore } from './cities.ts';
import { burst, shake, spark } from './effects.ts';
import { follow, halt, stride, walk } from './nav.ts';
import { foundRealm } from './realms.ts';
import { TICK, eachNear, isGround, isPerson, isTree, nearestFoe, pick, setFire, tileAt, touch, type Sim } from './sim.ts';
import { WEATHER, omenIs } from './sky.ts';
import { STRIKE_SECONDS, emote, engage, enlist, flee, hurt, spawn, strike, wander } from './units.ts';

/** Decide what a creature of the wild does next. Runs a few times a second at most. */
export function wildThink(sim: Sim, u: Unit): void {
  if (isPerson(u)) return nomadThink(sim, u);
  switch (u.kind) {
    case 'sheep':
    case 'cow':
    case 'pig':
      return grazerThink(sim, u);
    case 'wolf':
    case 'bear':
      return hunterThink(sim, u);
    case 'dragon':
      return;
    default:
      return monsterThink(sim, u);
  }
}

function later(sim: Sim, u: Unit, seconds: number): void {
  u.thinkAt = sim.tick + Math.max(1, Math.round((seconds * (0.7 + sim.rand() * 0.6)) / TICK));
}

function grazerThink(sim: Sim, u: Unit): void {
  const foe = nearestFoe(sim, u.x, u.y, u.side, 5);
  if (foe) {
    flee(sim, u, foe.x, foe.y);
    return later(sim, u, 0.9);
  }
  u.satiety = Math.min(100, u.satiety + 3);
  u.task = 'graze';
  // Livestock keeps to its pen; wild herds drift together.
  const pen = u.taskRef ? sim.buildings.get(u.taskRef) : undefined;
  if (pen) wander(sim, u, pen.tx + 0.5, pen.ty + 0.8, 2.2);
  else if (sim.rand() < 0.5) {
    let kin: Unit | null = null;
    let kinD = 0;
    eachNear(sim, u.x, u.y, 9, (other, d) => {
      if (other.kind === u.kind && other.id !== u.id && d > kinD) {
        kin = other;
        kinD = d;
      }
    });
    const friend = kin as Unit | null;
    if (friend && kinD > 12) wander(sim, u, (u.x + friend.x) / 2, (u.y + friend.y) / 2, 2);
    else wander(sim, u, u.x, u.y, 3.5);
  }
  later(sim, u, 2.6);
}

function hunterThink(sim: Sim, u: Unit): void {
  const frenzy = omenIs(sim, 'red_moon');
  u.satiety = Math.max(0, u.satiety - 1.4);
  const hungry = u.satiety < 62;
  const sight = frenzy ? 11 : u.kind === 'bear' ? (hungry ? 6 : 3.2) : hungry ? 9 : 4;
  const foe = nearestFoe(sim, u.x, u.y, u.side, sight);
  if (foe) {
    if (u.hp < u.maxHp * 0.3 && !frenzy) {
      flee(sim, u, foe.x, foe.y);
      return later(sim, u, 1.2);
    }
    u.foeId = foe.id;
    return later(sim, u, 0.8);
  }
  u.task = 'hunt';
  u.hp = Math.min(u.maxHp, u.hp + 1.5);
  if (sim.rand() < 0.6) wander(sim, u, u.x, u.y, hungry ? 7 : 4);
  later(sim, u, 2);
}

function monsterThink(sim: Sim, u: Unit): void {
  const foe = nearestFoe(sim, u.x, u.y, u.side, omenIs(sim, 'black_sun') ? 12 : 8.5);
  if (foe) {
    u.foeId = foe.id;
    return later(sim, u, 0.7);
  }
  u.task = 'hunt';
  if (u.kind === 'demon' && sim.rand() < 0.14) setFire(sim, tileAt(sim, u.x, u.y), 2.5);
  if (u.move === 3) return later(sim, u, 1);
  if (sim.rand() < 0.22) {
    const home = sim.region[tileAt(sim, u.x, u.y)];
    const prey = nearestCity(sim, u.x, u.y, (c) => sim.region[c.ty * sim.w + c.tx] === home);
    if (prey) {
      follow(sim, u, prey.ty * sim.w + prey.tx);
      return later(sim, u, 1);
    }
  }
  wander(sim, u, u.x, u.y, 5);
  later(sim, u, 1.8);
}

/** People without a realm join their own kind, or found a village of their own. */
function nomadThink(sim: Sim, u: Unit): void {
  const foe = nearestFoe(sim, u.x, u.y, u.side, 6);
  if (foe) {
    if (u.role === 'villager' && u.hp < u.maxHp * 0.7) flee(sim, u, foe.x, foe.y);
    else u.foeId = foe.id;
    return later(sim, u, 0.8);
  }
  if (u.move !== 0 && u.task === 'settle') return later(sim, u, 1);
  u.task = 'walk';
  const here = tileAt(sim, u.x, u.y);
  const home = sim.region[here];
  const kin = nearestCity(sim, u.x, u.y, (c) => c.race === u.kind && sim.region[c.ty * sim.w + c.tx] === home && Math.hypot(c.tx - u.x, c.ty - u.y) < 34);
  if (kin) {
    if (Math.hypot(kin.tx - u.x, kin.ty - u.y) < 7) {
      enlist(sim, u, kin.kingdomId, kin.id);
      emote(u, 'cheer');
      return;
    }
    u.task = 'settle';
    follow(sim, u, kin.ty * sim.w + kin.tx);
    return later(sim, u, 1.5);
  }
  u.workTimer = 0;
  u.social = Math.max(0, u.social - 6);
  if (u.social < 45 && u.age >= 14 && siteScore(sim, here, u.kind as 'humans', 12) > 0) {
    const realm = foundRealm(sim, u.kind as 'humans', here, { founder: u, band: true });
    if (realm) return;
  }
  wander(sim, u, u.x, u.y, 8);
  later(sim, u, 1.6);
}

// ------------------------------------------------------------- motion ---

/** One tick of a wild creature's body. */
export function wildMove(sim: Sim, u: Unit): void {
  if (u.kind === 'dragon') return dragonFly(sim, u);
  if (u.foeId !== 0 && engage(sim, u, 16)) {
    if (u.foeId === 0) u.satiety = 100;
    return;
  }
  const pace = u.task === 'flee' ? 1.15 : u.task === 'graze' ? 0.45 : u.task === 'hunt' ? 0.6 : 0.75;
  walk(sim, u, u.speed * pace);
  if (u.stuck >= 99) {
    u.stuck = 0;
    u.thinkAt = sim.tick + 4;
  }
}

/**
 * A dragon raids for a while, then sleeps at its lair until it is hungry
 * again. `workTimer` counts the mood down, `satiety` tells which one it is in.
 */
function dragonFly(sim: Sim, u: Unit): void {
  if (u.taskX === 0 && u.taskY === 0) {
    u.taskX = u.x;
    u.taskY = u.y;
    u.workTimer = 6;
    u.satiety = 0;
  }
  u.workTimer -= TICK;
  if (u.breathTimer > 0) u.breathTimer -= TICK;
  const raiding = u.satiety < 50;
  if (u.workTimer <= 0) {
    if (raiding) {
      u.satiety = 100;
      u.workTimer = 40 + sim.rand() * 30;
      u.taskRef = 0;
    } else {
      u.satiety = 0;
      u.workTimer = 34 + sim.rand() * 22;
      const near = sim.world.cities.filter((c) => Math.hypot(c.tx - u.x, c.ty - u.y) < 90);
      const target = near.length > 0 ? pick(sim, near) : nearestCity(sim, u.x, u.y);
      u.taskRef = target?.id ?? 0;
      if (target) record(sim, 'dragon_raid', 'disaster', 2, { city: target.name }, target.tx, target.ty);
    }
  }
  const foe = (sim.tick + u.id) % 5 === 0 || u.foeId === 0 ? nearestFoe(sim, u.x, u.y, u.side, raiding ? 8 : 6) : sim.units.get(u.foeId);
  u.foeId = foe && foe.hp > 0 ? foe.id : 0;
  const city = u.taskRef ? sim.cities.get(u.taskRef) : undefined;
  let gx = raiding ? (city ? city.tx + 0.5 : u.x) : u.taskX;
  let gy = raiding ? (city ? city.ty + 0.5 : u.y) : u.taskY;
  if (foe && raiding) {
    gx = foe.x;
    gy = foe.y;
  }
  // It circles over its prey instead of hanging still.
  const orbit = sim.world.time * 0.9 + u.id;
  gx += Math.cos(orbit) * (raiding ? 3.4 : 0.8);
  gy += Math.sin(orbit) * (raiding ? 2.4 : 0.5);
  const dx = gx - u.x;
  const dy = gy - u.y;
  const d = Math.hypot(dx, dy);
  if (d > 0.3) stride(sim, u, dx / d, dy / d, Math.min(u.speed, d * 2));
  else u.vx = u.vy = 0;
  if (!foe) {
    if (!raiding) u.hp = Math.min(u.maxHp, u.hp + 0.4);
    return;
  }
  if (strike(sim, u, foe)) {
    if (u.breathTimer <= 0 && raiding) {
      u.breathTimer = 2.6;
      launch(sim, 'fireball', foe.x, foe.y, 0.32, 0, u.x + u.facing, u.y - 1.6, u.side);
      setFire(sim, tileAt(sim, foe.x, foe.y), 4);
      sim.sound({ kind: 'explosion', intensity: 0.3, x: u.x, y: u.y });
    }
    if (u.attackCooldown < STRIKE_SECONDS * 0.4) u.attackCooldown = STRIKE_SECONDS;
  }
}

// --------------------------------------------------------------- land ---

const CROWD: Readonly<Record<BiomeType, number>> = {
  grassland: 6, jungle: 9, savanna: 3, snow: 5, corrupted: 4, infernal: 3, none: 1,
};

/** Trees within two tiles, for the crowding rule. */
function treesAround(sim: Sim, i: number): number {
  const { tiles } = sim.world;
  const x = i % sim.w;
  const y = (i - x) / sim.w;
  let count = 0;
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      if (dx === 0 && dy === 0) continue;
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= sim.w || ny >= sim.h) continue;
      const flora = tiles[ny * sim.w + nx].flora;
      if (flora === 'sapling' || isTree(flora)) count++;
    }
  }
  return count;
}

/** Whether a tree has room here. `eager` is the player's hand: only the crowding rule holds. */
export function canGrow(sim: Sim, i: number, eager = false): boolean {
  const tile = sim.world.tiles[i];
  if (tile.flora !== 'none' || tile.road || tile.fire > 0 || sim.site[i] !== 0) return false;
  if (tile.type !== 'grass' && tile.type !== 'sand') return false;
  const crowd = treesAround(sim, i);
  return crowd <= CROWD[tile.type === 'sand' ? 'none' : tile.biome] + (eager ? 3 : 0) && (eager || crowd > 0);
}

/** A few random tiles age each tick, so every tile changes about once a minute. */
export function stepLand(sim: Sim): void {
  const { world, rand } = sim;
  const samples = Math.ceil(sim.n * 0.0008);
  for (let n = 0; n < samples; n++) {
    const i = Math.floor(rand() * sim.n);
    const tile = world.tiles[i];
    if (isWaterTile(tile.type) || tile.fire > 0) continue;
    let next: FloraType | null = null;
    if (tile.flora === 'sapling') {
      if (rand() < 0.4) next = tile.type === 'sand' ? 'palm' : pickTreeForBiome(tile.biome, rand);
    } else if (tile.flora === 'none') {
      if (tile.type === 'scorched') {
        if (rand() < 0.5) {
          tile.type = 'soil';
          touch(sim, i);
        }
        continue;
      }
      if (tile.type === 'soil' && tile.kingdomId === 0) {
        tile.type = 'grass';
        if (tile.biome === 'none') tile.biome = 'grassland';
        touch(sim, i);
        continue;
      }
      if (rand() < 0.055 && canGrow(sim, i)) next = 'sapling';
      else if (rand() < 0.012 && tile.type === 'grass' && tile.biome !== 'snow' && sim.site[i] === 0 && !tile.road) next = 'bush';
      else if (rand() < 0.0016 && (tile.type === 'hills' || tile.type === 'grass') && tile.kingdomId === 0) next = rand() < 0.3 ? 'gold_ore' : 'stone_ore';
    }
    if (next) {
      tile.flora = next;
      touch(sim, i);
    }
  }
}

/** Fires burn down, spread along whatever feeds them and eat houses. Runs five times a second. */
export function stepFires(sim: Sim, dt: number): void {
  const { world, rand } = sim;
  const quench = WEATHER[world.weather.state].quench;
  const dry = omenIs(sim, 'great_drought') ? 2.2 : world.weather.state === 'clear' ? 1 : 0.25;
  for (let n = sim.fires.length - 1; n >= 0; n--) {
    const i = sim.fires[n];
    const tile = world.tiles[i];
    tile.fire -= dt * quench;
    const house = sim.site[i] ? sim.buildings.get(sim.site[i]) : undefined;
    if (house) {
      hurtBuilding(sim, house, 11 * dt, true);
      if (tile.fire <= 0.5 && house.hp > 0 && quench === 1) tile.fire = 1.2;
    }
    if (tile.flora === 'tnt') {
      tile.fire = 0;
      launch(sim, 'grenade', i % sim.w, Math.floor(i / sim.w), 0.05, 0, i % sim.w, Math.floor(i / sim.w));
      tile.flora = 'none';
      touch(sim, i);
    }
    if (tile.fire > 0 && sim.fires.length < 700 && rand() < 0.5 * dt * dry) {
      const x = i % sim.w;
      const y = (i - x) / sim.w;
      const nx = x + Math.floor(rand() * 3) - 1;
      const ny = y + Math.floor(rand() * 3) - 1;
      if (nx >= 0 && ny >= 0 && nx < sim.w && ny < sim.h) {
        const j = ny * sim.w + nx;
        const fuel = world.tiles[j].flora;
        if (world.tiles[j].fire <= 0 && (isTree(fuel) || fuel === 'bush' || fuel === 'farm' || fuel === 'sapling' || fuel === 'tnt' || (sim.site[j] !== 0 && rand() < 0.4))) {
          setFire(sim, j, 4 + rand() * 4);
        }
      }
    }
    if (tile.fire > 0) {
      if (rand() < 0.35 * dt) spark(world, (i % sim.w) + rand(), Math.floor(i / sim.w), (rand() - 0.5) * 2, -5, '#fb923c', 1.8, 0.5);
      continue;
    }
    tile.fire = 0;
    sim.burning[i] = 0;
    sim.fires[n] = sim.fires[sim.fires.length - 1];
    sim.fires.pop();
    if (tile.flora !== 'none' && tile.flora !== 'volcano' && tile.flora !== 'stone_ore' && tile.flora !== 'gold_ore') tile.flora = 'none';
    if (tile.type === 'grass' && rand() < 0.45) tile.type = 'scorched';
    touch(sim, i);
  }
}

/** Craters rumble on their own; `erupt` is the full show. */
export function stepVolcanoes(sim: Sim): void {
  for (let n = sim.volcanoes.length - 1; n >= 0; n--) {
    const i = sim.volcanoes[n];
    if (sim.world.tiles[i].flora !== 'volcano') {
      sim.volcanoes.splice(n, 1);
      continue;
    }
    if (sim.rand() < 0.012) erupt(sim, i, 0.35);
  }
  for (let n = sim.cooling.length - 1; n >= 0; n--) {
    const { tile, at } = sim.cooling[n];
    if (sim.world.time < at) continue;
    sim.cooling.splice(n, 1);
    if (sim.world.tiles[tile].type !== 'lava') continue;
    sim.world.tiles[tile].type = sim.rand() < 0.5 ? 'hills' : 'scorched';
    touch(sim, tile);
  }
}

/** Fire from the mountain: bombs around it and lava down its sides. */
export function erupt(sim: Sim, crater: number, force: number): void {
  const { world, rand } = sim;
  const cx = crater % sim.w;
  const cy = (crater - cx) / sim.w;
  for (let n = 0; n < Math.ceil(9 * force); n++) {
    const a = rand() * Math.PI * 2;
    const d = 3 + rand() * 11 * (0.5 + force);
    launch(sim, 'fireball', cx + Math.cos(a) * d, cy + Math.sin(a) * d, 0.7 + rand() * 0.9, 0, cx + 0.5, cy - 1.4);
  }
  for (let flow = 0; flow < Math.ceil(3 * force); flow++) {
    let x = cx;
    let y = cy;
    let a = rand() * Math.PI * 2;
    for (let step = 0; step < 4 + 12 * force; step++) {
      a += (rand() - 0.5) * 0.9;
      x += Math.cos(a);
      y += Math.sin(a);
      const i = tileAt(sim, x, y);
      const tile = world.tiles[i];
      if (i === crater || tile.flora === 'volcano') continue;
      if (isWaterTile(tile.type)) {
        spark(world, x, y, 0, -8, '#e2e8f0', 3, 0.9);
        break;
      }
      const house = sim.site[i] ? sim.buildings.get(sim.site[i]) : undefined;
      if (house) hurtBuilding(sim, house, 9999, true);
      if (tile.type === 'lava') continue;
      tile.type = 'lava';
      tile.flora = 'none';
      tile.road = 0;
      touch(sim, i);
      sim.cooling.push({ tile: i, at: world.time + 18 + rand() * 22 });
    }
  }
  burst(world, cx + 0.5, cy - 1.2, Math.round(30 * force), 10, ['#fef08a', '#fb923c', '#dc2626', '#57534e'], 3, 1);
  shake(world, 0.45 * force);
  sim.sound({ kind: 'explosion', intensity: force, x: cx, y: cy });
}

/** Wildlife trickles back wherever there is room for it. */
export function repopulate(sim: Sim): void {
  if (sim.world.wildlife === false) return;
  const room = sim.landTiles / 1000;
  const herd = (sim.census.sheep ?? 0) + (sim.census.cow ?? 0) + (sim.census.pig ?? 0);
  const roll = sim.rand();
  if (herd < room * 2.2 && roll < 0.3) {
    const at = wildSpot(sim);
    if (at >= 0) {
      const kind = pick(sim, ['sheep', 'sheep', 'cow', 'pig'] as const);
      for (let n = 0; n < 3 + Math.floor(sim.rand() * 3); n++) settleBeast(sim, kind, at);
    }
  } else if ((sim.census.wolf ?? 0) < room * 0.45 && roll > 0.85) {
    const at = wildSpot(sim);
    if (at >= 0) for (let n = 0; n < 2; n++) settleBeast(sim, 'wolf', at);
  } else if ((sim.census.bear ?? 0) < room * 0.18 && roll > 0.8) {
    const at = wildSpot(sim);
    if (at >= 0) settleBeast(sim, 'bear', at);
  }
}

function settleBeast(sim: Sim, kind: 'sheep' | 'cow' | 'pig' | 'wolf' | 'bear', at: number): void {
  const x = (at % sim.w) + sim.rand() * 2 - 0.5;
  const y = Math.floor(at / sim.w) + sim.rand() * 2 - 0.5;
  if (isGround(sim, tileAt(sim, x, y))) spawn(sim, kind, x, y, { quiet: true });
}

/** A random unclaimed meadow away from towns, or -1. */
export function wildSpot(sim: Sim, clearance = 14): number {
  for (let t = 0; t < 60; t++) {
    const i = Math.floor(sim.rand() * sim.n);
    const tile = sim.world.tiles[i];
    if (tile.type !== 'grass' || tile.kingdomId !== 0 || !isGround(sim, i)) continue;
    const x = i % sim.w;
    const y = (i - x) / sim.w;
    if (nearestCity(sim, x, y, (c) => Math.hypot(c.tx - x, c.ty - y) < clearance)) continue;
    if (sim.regionSize[sim.region[i]] < 80) continue;
    return i;
  }
  return -1;
}

/** Standing in flames or lava hurts, whoever you are. */
export function scald(sim: Sim, u: Unit): void {
  const i = tileAt(sim, u.x, u.y);
  if (u.altitude > 0) return;
  if (sim.burning[i] !== 0) {
    hurt(sim, u, 5, { fire: true });
    if (u.hp > 0 && u.task !== 'firefight' && u.foeId === 0 && u.move === 0) {
      halt(u);
      wander(sim, u, u.x, u.y, 3);
    }
  } else if (sim.world.tiles[i].type === 'lava') hurt(sim, u, 26, { fire: true });
}
