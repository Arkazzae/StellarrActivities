/** The hand of the player: every power of the toolbar and what it does to the world. */

import type { BiomeType, City, CreatureKind, Kingdom, PowerId, Unit } from '../game/types.ts';
import { isWaterTile } from '../game/worldGen.ts';
import { dropMeteor, explode, launch, openCrater, quake, reshapeWater, spawnTornado } from './blasts.ts';
import { record } from './chronicle.ts';
import { findTownSite, foundCity, nearestCity, removeBuilding, siteScore } from './cities.ts';
import { burst, flash, halo, ring, shake, spark } from './effects.ts';
import { citiesOf, connectTowns, enlighten, secede } from './realms.ts';
import { SIDE, eachNear, isGround, isPerson, setFire, setOwner, simOf, touch, type Sim, type SoundCue } from './sim.ts';
import { applyStats, emote, enlist, hurt, spawn } from './units.ts';
import { declareWar, endAllWars, formOrJoinAlliance, judgeAll, relationOf } from './wars.ts';
import { canGrow } from './wilds.ts';
import type { WorldState } from '../game/types.ts';

const SPAWNS: Partial<Record<PowerId, CreatureKind>> = {
  spawn_humans: 'humans', spawn_elves: 'elves', spawn_dwarves: 'dwarves', spawn_orcs: 'orcs',
  spawn_sheep: 'sheep', spawn_cow: 'cow', spawn_pig: 'pig', spawn_wolf: 'wolf', spawn_bear: 'bear',
  spawn_dragon: 'dragon', spawn_demon: 'demon', spawn_skeleton: 'skeleton', spawn_zombie: 'zombie',
};

/** Units the world will hold before a click stops adding more. */
const CROWD_LIMIT = 2600;

/** Use a power on a tile. `radius` is the brush, in tiles. */
export function applyPower(world: WorldState, power: PowerId, tx: number, ty: number, radius: number): void {
  if (tx < 0 || ty < 0 || tx >= world.width || ty >= world.height) return;
  const sim = simOf(world);
  const kind = SPAWNS[power];
  if (kind) return summon(sim, kind, tx, ty);
  switch (power) {
    case 'inspect':
    case 'move_camera':
      return;
    case 'rain_cloud':
    case 'snow_cloud':
    case 'acid_cloud':
      world.clouds.push({
        id: world.nextId++, kind: power === 'rain_cloud' ? 'rain' : power === 'snow_cloud' ? 'snow' : 'acid',
        x: tx, y: ty, radius: 7 + sim.rand() * 3, speed: 2.2 + sim.rand() * 1.1, life: 24, maxLife: 24, dropTimer: 0,
      });
      return cue(sim, 'splash', tx, ty);
    case 'volcano':
      openCrater(sim, tx, ty);
      return cue(sim, 'explosion', tx, ty, 0.7);
    case 'lightning':
      return smite(sim, tx, ty);
    case 'tornado':
      spawnTornado(sim, tx, ty);
      return cue(sim, 'war', tx, ty);
    case 'earthquake':
      return quake(sim, tx, ty);
    case 'grenade':
      launch(sim, 'grenade', tx, ty, 0.35);
      return cue(sim, 'brush', tx, ty);
    case 'meteor':
      dropMeteor(sim, tx, ty);
      return cue(sim, 'brush', tx, ty);
    case 'nuke':
    case 'tsar':
      launch(sim, power === 'nuke' ? 'nuke_bomb' : 'tsar_bomb', tx, ty, 0.75);
      record(sim, power, 'disaster', 3, {}, tx, ty);
      return cue(sim, 'brush', tx, ty);
    case 'spite':
    case 'peace':
    case 'alliance':
    case 'rebellion':
    case 'found_city':
      return meddle(sim, power, tx, ty, radius);
    case 'enlighten':
    case 'prosperity':
      return favour(sim, power, tx, ty, radius);
    case 'blessing':
    case 'feast':
    case 'madness':
    case 'life_eraser':
      return touchLives(sim, power, tx, ty, Math.max(1, radius));
    default:
      return paint(sim, power, tx, ty, Math.max(1, radius));
  }
}

function cue(sim: Sim, kind: SoundCue['kind'], x: number, y: number, intensity?: number): void {
  sim.sound({ kind, x, y, intensity });
}

function summon(sim: Sim, kind: CreatureKind, tx: number, ty: number): void {
  if (sim.world.units.length >= CROWD_LIMIT) return;
  const flying = kind === 'dragon';
  if (!flying && !isGround(sim, ty * sim.w + tx)) return;
  const u = spawn(sim, kind, tx + 0.5, ty + 0.5);
  if (isPerson(u)) {
    // Set down inside a town of their own kind, they simply move in.
    const city = nearestCity(sim, tx, ty, (c) => c.race === kind && Math.hypot(c.tx - tx, c.ty - ty) < c.radius);
    if (city) enlist(sim, u, city.kingdomId, city.id);
    else u.social = 55;
  }
  cue(sim, flying ? 'war' : 'spawn', tx, ty);
}

function smite(sim: Sim, tx: number, ty: number): void {
  const { world, rand } = sim;
  flash(world, 0.72, '#fef9c3');
  shake(world, 0.55);
  world.weather.lastBoltX = tx + 0.5;
  world.weather.lastBoltY = ty + 0.5;
  world.weather.boltAlpha = 1;
  ring(world, tx + 0.5, ty + 0.5, 8, '#fef08a');
  cue(sim, 'lightning', tx, ty);
  for (let dy = -3; dy <= 3; dy++) {
    for (let dx = -3; dx <= 3; dx++) {
      const x = tx + dx;
      const y = ty + dy;
      if (x < 0 || y < 0 || x >= sim.w || y >= sim.h || dx * dx + dy * dy > 9) continue;
      const i = y * sim.w + x;
      const tile = world.tiles[i];
      if (tile.flora === 'tnt') {
        tile.flora = 'none';
        touch(sim, i);
        explode(sim, x + 0.5, y + 0.5, 5, 'tnt');
        continue;
      }
      if (isWaterTile(tile.type)) continue;
      if (tile.type !== 'mountain' && tile.type !== 'snow_peak' && tile.type !== 'lava') tile.type = 'scorched';
      if (tile.flora !== 'volcano') tile.flora = 'none';
      tile.road = 0;
      touch(sim, i);
      setFire(sim, i, 4 + rand() * 3);
    }
  }
  eachNear(sim, tx + 0.5, ty + 0.5, 5.5, (u) => {
    hurt(sim, u, 95);
    if (u.hp > 0 && rand() < 0.25 && !u.traits.includes('immortal')) u.traits.push('immortal');
  });
  for (let n = 0; n < 24; n++) {
    spark(world, tx + (rand() - 0.5) * 1.6, ty - rand() * 14, (rand() - 0.5) * 14, (rand() - 0.5) * 10, n % 2 === 0 ? '#fef08a' : '#ffffff', 2.6, 0.35 + rand() * 0.2);
  }
}

// -------------------------------------------------------------- realms ---

/** The realm under the cursor, or the nearest one within reach. */
export function realmAt(sim: Sim, tx: number, ty: number, reach: number): Kingdom | null {
  const owner = sim.kingdoms.get(sim.world.tiles[ty * sim.w + tx].kingdomId);
  if (owner) return owner;
  const city = nearestCity(sim, tx, ty, (c) => Math.hypot(c.tx - tx, c.ty - ty) <= reach + c.radius);
  return city ? sim.kingdoms.get(city.kingdomId) ?? null : null;
}

function meddle(sim: Sim, power: 'spite' | 'peace' | 'alliance' | 'rebellion' | 'found_city', tx: number, ty: number, radius: number): void {
  const { world } = sim;
  if (power === 'found_city') {
    const realm = realmAt(sim, tx, ty, Math.max(sim.w, sim.h));
    if (realm) plant(sim, realm, tx, ty);
    return;
  }
  const realm = realmAt(sim, tx, ty, radius + 14);
  if (!realm) return;
  const others = world.kingdoms.filter((k) => k.id !== realm.id && !realm.wars.includes(k.id));
  let color = '#93c5fd';
  judgeAll(sim);
  if (power === 'spite') {
    color = '#ef4444';
    const worst = others.sort((a, b) => relationOf(realm, a.id).opinion - relationOf(realm, b.id).opinion)[0];
    if (worst) declareWar(sim, realm, worst, 'conquest');
  } else if (power === 'peace') {
    if (endAllWars(sim, realm)) cue(sim, 'peace', tx, ty);
  } else if (power === 'alliance') {
    color = '#fde047';
    const best = others
      .filter((k) => realm.allianceId === null || k.allianceId !== realm.allianceId)
      .sort((a, b) => relationOf(realm, b.id).opinion - relationOf(realm, a.id).opinion)[0];
    if (best) formOrJoinAlliance(sim, realm, best);
  } else {
    color = '#f97316';
    const towns = citiesOf(sim, realm);
    const pool = towns.filter((c) => !c.isCapital);
    const city = nearest(pool.length > 0 ? pool : [], tx, ty);
    // A realm of one town has nobody to rise against but its own ruler.
    if (city) secede(sim, city, 'independence');
    else if (towns[0]) {
      towns[0].unrest = 40;
      towns[0].loyalty = 20;
      record(sim, 'unrest', 'kingdom', 2, { city: towns[0].name, realm: realm.name }, towns[0].tx, towns[0].ty);
    }
  }
  halo(world, tx + 0.5, ty + 0.5, 18, 14, [color]);
}

function nearest(cities: readonly City[], x: number, y: number): City | null {
  let best: City | null = null;
  for (const c of cities) if (!best || Math.hypot(c.tx - x, c.ty - y) < Math.hypot(best.tx - x, best.ty - y)) best = c;
  return best;
}

function plant(sim: Sim, realm: Kingdom, tx: number, ty: number): void {
  let tile = ty * sim.w + tx;
  if (siteScore(sim, tile, realm.race, 11) <= 0) tile = findTownSite(sim, tile, realm.race, 2, 26, 0, 140);
  if (tile < 0) return;
  const city = foundCity(sim, realm, tile, false);
  for (let n = 0; n < 5; n++) spawn(sim, realm.race, city.tx + 0.5 + (sim.rand() - 0.5) * 2, city.ty + 1.2, { city });
  record(sim, 'city_founded', 'kingdom', 2, { city: city.name, realm: realm.name }, city.tx, city.ty);
  halo(sim.world, city.tx + 0.5, city.ty, 16, 9, ['#fde68a', '#ffffff']);
  cue(sim, 'build', city.tx, city.ty);
}

function favour(sim: Sim, power: 'enlighten' | 'prosperity', tx: number, ty: number, radius: number): void {
  const realm = realmAt(sim, tx, ty, radius + 10);
  if (realm && power === 'enlighten') enlighten(sim, realm);
  else if (realm) {
    realm.wood += 45;
    realm.stone += 35;
    realm.food += 45;
    realm.gold += 35;
    for (const city of citiesOf(sim, realm)) city.festival = Math.max(city.festival, 14);
    connectTowns(sim, realm);
    record(sim, 'prosperity', 'kingdom', 2, { realm: realm.name }, tx, ty);
  }
  halo(sim.world, tx + 0.5, ty + 0.5, 20, 11, power === 'enlighten' ? ['#38bdf8', '#fde047'] : ['#34d399', '#fde047']);
  cue(sim, 'bless', tx, ty);
}

// --------------------------------------------------------------- lives ---

function touchLives(sim: Sim, power: 'blessing' | 'feast' | 'madness' | 'life_eraser', tx: number, ty: number, radius: number): void {
  const { world, rand } = sim;
  for (const u of world.units) {
    if (u.hp <= 0 || Math.hypot(u.x - tx - 0.5, u.y - ty - 0.5) > radius + 1.5) continue;
    if (power === 'blessing') {
      if (u.traits.includes('mad')) {
        u.traits = u.traits.filter((t) => t !== 'mad');
        enlist(sim, u, u.kingdomId, u.cityId);
      }
      if (!u.traits.includes('blessed')) u.traits.push('blessed');
      u.sick = Math.min(0, u.sick);
      applyStats(u);
      u.hp = u.maxHp;
    } else if (power === 'feast') {
      u.satiety = u.energy = 100;
      u.mood = Math.min(100, u.mood + 35);
      u.hp = Math.min(u.maxHp, u.hp + u.maxHp * 0.5);
      emote(u, 'eat', 2.2);
    } else if (power === 'madness') {
      if (!u.traits.includes('mad')) u.traits.push('mad');
      u.side = SIDE.mad;
      u.foeId = 0;
    } else {
      u.traits = u.traits.filter((t) => t !== 'immortal');
      hurt(sim, u, 99999);
    }
  }
  if (power === 'feast') {
    const realm = realmAt(sim, tx, ty, radius + 8);
    if (realm) {
      realm.food += 25;
      record(sim, 'feast', 'peace', 1, { realm: realm.name }, tx, ty);
    }
  }
  const colors = { blessing: ['#fde047'], feast: ['#fb923c', '#f472b6'], madness: ['#d946ef'], life_eraser: ['#f472b6'] }[power];
  for (let n = 0; n < 12; n++) {
    spark(world, tx + 0.5 + (rand() - 0.5) * radius * 1.8, ty + 0.5 + (rand() - 0.5) * radius * 1.8, (rand() - 0.5) * 6, -6 - rand() * 6, colors[n % colors.length], 2.4, 0.55);
  }
  cue(sim, power === 'blessing' || power === 'feast' ? 'bless' : 'hit', tx, ty);
}

/** The living unit closest to a point, for the inspector. */
export function findUnitAt(world: WorldState, x: number, y: number, radius = 3.2): Unit | null {
  let best: Unit | null = null;
  let bestD = radius * radius;
  for (const u of world.units) {
    if (u.hp <= 0 || u.onBoat) continue;
    const d = (u.x - x) ** 2 + (u.y - y) ** 2;
    if (d < bestD) {
      bestD = d;
      best = u;
    }
  }
  return best;
}

// --------------------------------------------------------------- brush ---

function paint(sim: Sim, power: PowerId, tx: number, ty: number, r: number): void {
  const { world, rand } = sim;
  const x0 = Math.max(0, Math.floor(tx - r));
  const y0 = Math.max(0, Math.floor(ty - r));
  const x1 = Math.min(sim.w - 1, Math.ceil(tx + r));
  const y1 = Math.min(sim.h - 1, Math.ceil(ty + r));
  let coast = false;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const d2 = (x - tx) ** 2 + (y - ty) ** 2;
      if (d2 > r * r) continue;
      const i = y * sim.w + x;
      const tile = world.tiles[i];
      const wasWater = isWaterTile(tile.type);
      const before = tile.type;
      switch (power) {
        case 'deep_ocean':
          drown(sim, i, 'deep_ocean');
          break;
        case 'shallow_water':
          if (tile.type === 'lava') {
            tile.type = 'hills';
            spark(world, x, y, 0, -6, '#e2e8f0', 2.4, 0.7);
          } else drown(sim, i, 'shallow_water');
          break;
        case 'sand':
          tile.type = 'sand';
          tile.biome = 'none';
          tile.flora = 'none';
          tile.fire = 0;
          break;
        case 'grassland':
        case 'savanna':
        case 'jungle':
        case 'snow':
        case 'corrupted':
        case 'infernal':
          tile.type = 'grass';
          tile.biome = power as BiomeType;
          tile.fire = 0;
          if (rand() < 0.045 && canGrow(sim, i)) tile.flora = 'sapling';
          break;
        case 'hills':
          tile.type = 'hills';
          tile.flora = 'none';
          break;
        case 'mountain':
          tile.type = d2 < r * r * 0.28 && r >= 3 ? 'snow_peak' : 'mountain';
          tile.flora = 'none';
          tile.road = 0;
          setOwner(sim, i, 0, 0);
          break;
        case 'trees':
          if (tile.type !== 'grass' && tile.type !== 'soil' && tile.type !== 'sand') continue;
          if (tile.type === 'soil') {
            tile.type = 'grass';
            tile.biome = 'grassland';
          }
          if (rand() < 0.22 && canGrow(sim, i, true)) tile.flora = 'sapling';
          else if (rand() < 0.06 && tile.flora === 'none' && !tile.road && sim.site[i] === 0) tile.flora = 'bush';
          break;
        case 'ore':
          if (!isGround(sim, i) || tile.flora !== 'none' || tile.road || sim.site[i] !== 0 || rand() >= 0.18) continue;
          tile.flora = rand() < 0.42 ? 'gold_ore' : 'stone_ore';
          break;
        case 'road':
          if (!isGround(sim, i) || tile.flora === 'volcano' || sim.site[i] !== 0) continue;
          tile.road = 2;
          tile.flora = 'none';
          break;
        case 'rain':
          water(sim, i, x, y);
          break;
        case 'lava':
          if (wasWater) {
            tile.type = 'hills';
            spark(world, x, y, (rand() - 0.5) * 5, -9, '#e2e8f0', 2.5, 0.7);
          } else {
            tile.type = 'lava';
            setOwner(sim, i, 0, 0);
            if (rand() < 0.12) spark(world, x, y, (rand() - 0.5) * 4, -6, '#fb923c', 2, 0.45);
          }
          tile.flora = 'none';
          tile.road = 0;
          break;
        case 'fire':
          if (tile.flora === 'tnt') {
            tile.flora = 'none';
            touch(sim, i);
            explode(sim, x + 0.5, y + 0.5, 5, 'tnt');
          } else if (!wasWater) {
            setFire(sim, i, 5 + rand() * 4);
            if (rand() < 0.22) spark(world, x, y, (rand() - 0.5) * 4, -9, '#fb923c', 2.2, 0.4);
          }
          continue;
        case 'tnt':
          if (wasWater || tile.type === 'lava' || sim.site[i] !== 0 || tile.flora === 'volcano') continue;
          tile.flora = 'tnt';
          break;
        default:
          return;
      }
      touch(sim, i);
      if (before !== tile.type) coast ||= wasWater !== isWaterTile(tile.type) || wasWater;
    }
  }
  if (coast) reshapeWater(sim, x0, y0, x1, y1);
  // Whatever stood on ground that is no longer there comes down with it.
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const i = y * sim.w + x;
      const b = sim.site[i] ? sim.buildings.get(sim.site[i]) : undefined;
      if (!b) continue;
      const { type } = world.tiles[i];
      const lost = b.kind === 'port' ? !isWaterTile(type) : isWaterTile(type) || type === 'lava' || type === 'mountain' || type === 'snow_peak';
      if (!lost) continue;
      removeBuilding(sim, b);
      burst(world, x + 0.5, y + 0.4, 8, 5, ['#78716c', '#a8a29e'], 2.2, 0.6);
    }
  }
  cue(sim, power === 'deep_ocean' || power === 'shallow_water' || power === 'rain' ? 'splash' : 'brush', tx, ty);
}

function drown(sim: Sim, i: number, type: 'deep_ocean' | 'shallow_water'): void {
  const tile = sim.world.tiles[i];
  tile.type = type;
  tile.biome = 'none';
  tile.flora = 'none';
  tile.road = 0;
  tile.fire = 0;
  setOwner(sim, i, 0, 0);
}

function water(sim: Sim, i: number, x: number, y: number): void {
  const { world, rand } = sim;
  const tile = world.tiles[i];
  tile.fire = 0;
  tile.watered = 1;
  if (tile.type === 'lava') {
    tile.type = 'hills';
    spark(world, x, y, (rand() - 0.5) * 4, -8, '#e2e8f0', 2.2, 0.6);
  } else if (tile.type === 'scorched' || (tile.type === 'soil' && tile.kingdomId === 0)) {
    tile.type = 'grass';
    if (tile.biome === 'none') tile.biome = 'grassland';
  } else if (tile.type === 'grass' && rand() < 0.015 && canGrow(sim, i)) tile.flora = 'sapling';
  if (rand() < 0.18) spark(world, x, y - 3, -1.5, 14, '#7dd3fc', 1.6, 0.25);
}
