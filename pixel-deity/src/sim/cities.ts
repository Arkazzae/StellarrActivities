/**
 * Cities: where they stand, how they grow, what they raise and who holds them.
 *
 * Each city holds a council once a second (`stepCity`). It surveys the land
 * around it now and then, decides what to build next, feeds and multiplies its
 * people, drafts soldiers and pushes its border outwards. Everything the
 * council decides is then done by somebody on foot (folk.ts).
 */

import type { Building, BuildingKind, City, Kingdom, RaceType, Unit } from '../game/types.ts';
import { isWaterTile } from '../game/worldGen.ts';
import { record } from './chronicle.ts';
import { burst } from './effects.ts';
import { townName } from './names.ts';
import { downhill, fieldTo } from './nav.ts';
import { cropFactor, omenIs } from './sky.ts';
import { isGround, isTree, nearestFoe, pick, refreshRegions, setFire, setOwner, tileAt, touch, type CityInfo, type Sim } from './sim.ts';
import { canRaise, gearTier, knows } from './tech.ts';
import { ADULT_AGE, applyStats, emote, enlist, setRole, shoot, spawn } from './units.ts';

interface Plan {
  wood: number;
  stone: number;
  gold: number;
  /** Seconds of work for a single pair of hands. */
  work: number;
  hp: number;
  housing: number;
}

export const PLANS: Readonly<Record<BuildingKind, Plan>> = {
  campfire: { wood: 0, stone: 0, gold: 0, work: 2, hp: 140, housing: 4 },
  tent: { wood: 5, stone: 0, gold: 0, work: 7, hp: 70, housing: 4 },
  house: { wood: 10, stone: 5, gold: 0, work: 13, hp: 150, housing: 6 },
  hall: { wood: 22, stone: 16, gold: 0, work: 28, hp: 380, housing: 9 },
  tower: { wood: 6, stone: 18, gold: 2, work: 22, hp: 330, housing: 0 },
  port: { wood: 24, stone: 6, gold: 0, work: 24, hp: 200, housing: 2 },
  windmill: { wood: 16, stone: 6, gold: 0, work: 18, hp: 130, housing: 1 },
  mine: { wood: 14, stone: 4, gold: 0, work: 18, hp: 200, housing: 1 },
  armory: { wood: 14, stone: 18, gold: 6, work: 24, hp: 260, housing: 2 },
  market: { wood: 20, stone: 8, gold: 4, work: 20, hp: 170, housing: 2 },
  pasture: { wood: 14, stone: 0, gold: 0, work: 12, hp: 110, housing: 0 },
  academy: { wood: 20, stone: 34, gold: 20, work: 40, hp: 280, housing: 3 },
  citadel: { wood: 30, stone: 70, gold: 34, work: 60, hp: 900, housing: 14 },
};

/** Builders one site can use at a time. */
export const CREW = 4;
const MAX_RADIUS = 21;

// ----------------------------------------------------------- founding ---

export function foundCity(sim: Sim, kingdom: Kingdom, tile: number, capital: boolean, race: RaceType = kingdom.race): City {
  const { world } = sim;
  const tx = tile % sim.w;
  const ty = (tile - tx) / sim.w;
  const city: City = {
    id: world.nextId++,
    name: townName(sim, race),
    kingdomId: kingdom.id,
    race,
    tx,
    ty,
    isCapital: capital,
    loyalty: capital ? 95 : 78,
    foundedYear: world.year,
    population: 0,
    housing: 0,
    tileCount: 0,
    radius: 0,
    growth: 0,
    buildTimer: 1.5 + sim.rand() * 2,
    unrest: 0,
    plague: 0,
    festival: 0,
    alarmAt: -99,
    quay: -1,
    quaySea: -1,
    captureProgress: 0,
    capturingKingdomId: 0,
  };
  world.cities.push(city);
  sim.cities.set(city.id, city);
  if (capital) {
    kingdom.capitalCityId = city.id;
    kingdom.capitalX = tx;
    kingdom.capitalY = ty;
  }
  raise(sim, city, 'campfire', tile, true);
  findQuay(sim, city);
  claimLand(sim, city);
  fieldTo(sim, tile);
  return city;
}

/** Look for the nearest shore the city could sail from. */
export function findQuay(sim: Sim, city: City): void {
  city.quay = -1;
  city.quaySea = -1;
  refreshRegions(sim);
  const reach = 12;
  let best = Infinity;
  for (let dy = -reach; dy <= reach; dy++) {
    for (let dx = -reach; dx <= reach; dx++) {
      const x = city.tx + dx;
      const y = city.ty + dy;
      const d = dx * dx + dy * dy;
      if (d >= best || d > reach * reach || x < 2 || y < 2 || x >= sim.w - 2 || y >= sim.h - 2) continue;
      const i = y * sim.w + x;
      if (!isGround(sim, i) || sim.site[i] !== 0 || sim.region[i] !== sim.region[city.ty * sim.w + city.tx]) continue;
      for (const j of [i - 1, i + 1, i - sim.w, i + sim.w]) {
        if (sim.sail[j] === 0 || sim.regionSize[sim.seaRegion[j]] < 160) continue;
        best = d;
        city.quay = i;
        city.quaySea = j;
        break;
      }
    }
  }
}

/** How good a spot is for a town, 0 when nobody could live there. */
export function siteScore(sim: Sim, tile: number, race: RaceType, spacing = 15): number {
  if (!isGround(sim, tile) || sim.site[tile] !== 0) return 0;
  const x = tile % sim.w;
  const y = (tile - x) / sim.w;
  if (x < 6 || y < 6 || x >= sim.w - 6 || y >= sim.h - 6) return 0;
  const { tiles } = sim.world;
  if (tiles[tile].kingdomId !== 0 || tiles[tile].type === 'hills') return 0;
  for (const city of sim.world.cities) {
    if (Math.abs(city.tx - x) < spacing && Math.abs(city.ty - y) < spacing && Math.hypot(city.tx - x, city.ty - y) < spacing) return 0;
  }
  let ground = 0;
  let score = 0;
  for (let dy = -6; dy <= 6; dy += 2) {
    for (let dx = -6; dx <= 6; dx += 2) {
      const i = (y + dy) * sim.w + x + dx;
      if (i < 0 || i >= sim.n) continue;
      const tile2 = tiles[i];
      if (isGround(sim, i)) ground++;
      if (tile2.type === 'grass') score += tile2.biome === 'snow' ? 0.3 : 1;
      if (isTree(tile2.flora)) score += race === 'elves' ? 1.4 : 0.5;
      if (tile2.flora === 'stone_ore' || tile2.flora === 'gold_ore' || tile2.type === 'hills') score += race === 'dwarves' ? 1.6 : 0.6;
      if (tile2.flora === 'bush') score += 0.4;
      if (isWaterTile(tile2.type)) score += 0.25;
      if (tile2.biome === 'infernal' || tile2.biome === 'corrupted') score -= 0.6;
    }
  }
  return ground < 22 ? 0 : Math.max(0.1, score);
}

/** The best free spot around a tile, or -1. `region` keeps the search on one landmass. */
export function findTownSite(sim: Sim, from: number, race: RaceType, minDistance: number, maxDistance: number, region = 0, tries = 90): number {
  const fx = from % sim.w;
  const fy = (from - fx) / sim.w;
  let best = -1;
  let bestScore = 0;
  for (let t = 0; t < tries; t++) {
    const a = sim.rand() * Math.PI * 2;
    const d = minDistance + sim.rand() * (maxDistance - minDistance);
    const x = Math.round(fx + Math.cos(a) * d);
    const y = Math.round(fy + Math.sin(a) * d);
    if (x < 6 || y < 6 || x >= sim.w - 6 || y >= sim.h - 6) continue;
    const i = y * sim.w + x;
    if (region !== 0 && sim.region[i] !== region) continue;
    const score = siteScore(sim, i, race) * (1 - d / (maxDistance * 2.4));
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  }
  return best;
}

// ---------------------------------------------------------- buildings ---

export function raise(sim: Sim, city: City, kind: BuildingKind, tile: number, finished = false): Building {
  const { world } = sim;
  const tx = tile % sim.w;
  const plan = PLANS[kind];
  const building: Building = {
    id: world.nextId++,
    kind,
    race: city.race,
    kingdomId: city.kingdomId,
    cityId: city.id,
    tx,
    ty: (tile - tx) / sim.w,
    hp: finished ? plan.hp : Math.ceil(plan.hp * 0.2),
    maxHp: plan.hp,
    level: 1,
    hitFlash: 0,
    progress: finished ? 1 : 0,
    timer: sim.rand() * 2,
  };
  const ground = world.tiles[tile];
  if (kind !== 'port') {
    ground.flora = 'none';
    ground.road = 0;
  }
  world.buildings.push(building);
  sim.buildings.set(building.id, building);
  sim.site[tile] = building.id;
  touch(sim, tile);
  if (finished) finish(sim, building, true);
  const info = sim.cityInfo.get(city.id);
  if (info) info.surveyedAt = -99;
  return building;
}

/** The last beam is in place: count its beds and lay a path to its door. */
export function finish(sim: Sim, b: Building, silent = false): void {
  b.progress = 1;
  b.hp = b.maxHp;
  const city = sim.cities.get(b.cityId ?? 0);
  if (!city) return;
  city.housing += PLANS[b.kind].housing;
  if (!silent) {
    burst(sim.world, b.tx + 0.5, b.ty + 0.3, 10, 5, ['#fde68a', '#ffffff', '#d6b48c'], 2, 0.5);
    layPath(sim, city, b.ty * sim.w + b.tx, b.kind === 'house' || b.kind === 'tent' ? 1 : 2);
    if (b.kind === 'citadel' || b.kind === 'academy') {
      record(sim, 'landmark', 'kingdom', 2, { city: city.name, building: b.kind, realm: sim.kingdoms.get(city.kingdomId)?.name ?? '' }, b.tx, b.ty);
      sim.sound({ kind: 'build', x: b.tx, y: b.ty });
    }
  }
  const info = sim.cityInfo.get(city.id);
  if (info) info.surveyedAt = -99;
}

/** Pave the way from a doorstep to the hearth, tile by tile so it can be watched. */
function layPath(sim: Sim, city: City, tile: number, level: 1 | 2): void {
  const kingdom = sim.kingdoms.get(city.kingdomId);
  if (!kingdom) return;
  const field = fieldTo(sim, city.ty * sim.w + city.tx);
  if (!field) return;
  const paved = level === 2 && knows(kingdom, 'masonry') ? 2 : 1;
  const tiles: number[] = [];
  let at = downhill(sim, field, tile);
  while (at >= 0 && tiles.length < 40) {
    tiles.push(at);
    at = downhill(sim, field, at);
  }
  if (tiles.length > 1) sim.roadworks.push({ tiles: tiles.reverse(), at: 0, level: paved });
}

/** A highway between two towns of one landmass. */
export function layHighway(sim: Sim, from: City, to: City): boolean {
  const field = fieldTo(sim, to.ty * sim.w + to.tx);
  if (!field) return false;
  const tiles: number[] = [];
  let at = from.ty * sim.w + from.tx;
  for (let step = 0; step < 220; step++) {
    at = downhill(sim, field, at);
    if (at < 0) break;
    tiles.push(at);
  }
  if (tiles.length < 3 || tiles.length >= 220) return false;
  sim.roadworks.push({ tiles, at: 0, level: 2 });
  return true;
}

/** Navvies lay a few tiles of every open road each second. */
export function stepRoadworks(sim: Sim): void {
  for (let i = sim.roadworks.length - 1; i >= 0; i--) {
    const work = sim.roadworks[i];
    for (let n = 0; n < 3 && work.at < work.tiles.length; n++) {
      const at = work.tiles[work.at++];
      const tile = sim.world.tiles[at];
      if (sim.site[at] !== 0 || isWaterTile(tile.type) || tile.flora === 'volcano' || tile.flora === 'farm' || tile.fire > 0) continue;
      if ((tile.road ?? 0) >= work.level) continue;
      tile.road = work.level;
      if (tile.flora !== 'none') tile.flora = 'none';
      touch(sim, at);
    }
    if (work.at >= work.tiles.length) sim.roadworks.splice(i, 1);
  }
}

export function removeBuilding(sim: Sim, b: Building): void {
  const { buildings } = sim.world;
  const at = buildings.indexOf(b);
  if (at >= 0) {
    buildings[at] = buildings[buildings.length - 1];
    buildings.pop();
  }
  sim.buildings.delete(b.id);
  const tile = b.ty * sim.w + b.tx;
  if (sim.site[tile] === b.id) sim.site[tile] = 0;
  const city = sim.cities.get(b.cityId ?? 0);
  if (city) {
    if (b.progress >= 1) city.housing = Math.max(0, city.housing - PLANS[b.kind].housing);
    const info = sim.cityInfo.get(city.id);
    if (info) info.surveyedAt = -99;
  }
  touch(sim, tile);
}

export function hurtBuilding(sim: Sim, b: Building, amount: number, burning = false): void {
  b.hp -= amount;
  b.hitFlash = 0.16;
  if (b.hp > 0) return;
  const tile = b.ty * sim.w + b.tx;
  removeBuilding(sim, b);
  burst(sim.world, b.tx + 0.5, b.ty + 0.4, 14, 6, ['#78716c', '#44403c', '#a8a29e'], 2.4, 0.7);
  if (burning || sim.rand() < 0.4) setFire(sim, tile, 3 + sim.rand() * 3);
}

// ------------------------------------------------------------- survey ---

export function infoOf(sim: Sim, city: City): CityInfo {
  let info = sim.cityInfo.get(city.id);
  if (!info) {
    info = {
      farms: [], trees: [], ores: [], bushes: [], sites: [], homes: [], buildings: [], counts: {},
      adults: 0, soldiers: 0, garrison: 0, builders: 0, sick: 0, surveyedAt: -99,
    };
    sim.cityInfo.set(city.id, info);
  }
  if (sim.world.time - info.surveyedAt > 6) survey(sim, city, info);
  return info;
}

function survey(sim: Sim, city: City, info: CityInfo): void {
  info.surveyedAt = sim.world.time + sim.rand();
  info.farms.length = info.trees.length = info.ores.length = info.bushes.length = 0;
  info.sites.length = info.homes.length = info.buildings.length = 0;
  info.counts = {};
  let housing = 0;
  for (const b of sim.world.buildings) {
    if (b.cityId !== city.id) continue;
    info.buildings.push(b);
    info.counts[b.kind] = (info.counts[b.kind] ?? 0) + 1;
    if (b.progress < 1) info.sites.push(b);
    else {
      housing += PLANS[b.kind].housing;
      if (PLANS[b.kind].housing > 0) info.homes.push(b);
    }
  }
  city.housing = housing;
  const reach = Math.ceil(Math.min(MAX_RADIUS, city.radius + 5));
  const { tiles } = sim.world;
  const home = sim.region[city.ty * sim.w + city.tx];
  const field = fieldTo(sim, city.ty * sim.w + city.tx);
  for (let dy = -reach; dy <= reach; dy++) {
    const y = city.ty + dy;
    if (y < 1 || y >= sim.h - 1) continue;
    for (let dx = -reach; dx <= reach; dx++) {
      const x = city.tx + dx;
      if (x < 1 || x >= sim.w - 1 || dx * dx + dy * dy > reach * reach) continue;
      const i = y * sim.w + x;
      const flora = tiles[i].flora;
      if (flora === 'none' || sim.region[i] !== home) continue;
      // Nobody walks half the map around a bay for a bundle of wood.
      if (field && field.dist[i] > reach * 26) continue;
      if (flora === 'farm') {
        if (tiles[i].cityId === city.id) info.farms.push(i);
      } else if (flora === 'stone_ore' || flora === 'gold_ore') info.ores.push(i);
      else if (flora === 'bush') info.bushes.push(i);
      else if (isTree(flora)) info.trees.push(i);
    }
  }
  const near = (a: number, b: number): number => distance2(sim, city, a) - distance2(sim, city, b);
  if (info.trees.length > 30) info.trees = info.trees.sort(near).slice(0, 30);
  if (info.ores.length > 16) info.ores = info.ores.sort(near).slice(0, 16);
  if (info.bushes.length > 20) info.bushes = info.bushes.sort(near).slice(0, 20);
  if (city.quay >= 0 && (sim.sail[city.quaySea] === 0 || !isGround(sim, city.quay))) findQuay(sim, city);
}

function distance2(sim: Sim, city: City, i: number): number {
  const x = i % sim.w;
  const y = (i - x) / sim.w;
  return (x - city.tx) ** 2 + (y - city.ty) ** 2;
}

/** Push the border out to `radius`; borders fray along the grain of the land. */
export function claimLand(sim: Sim, city: City): void {
  const kingdom = sim.kingdoms.get(city.kingdomId);
  if (!kingdom) return;
  const goal = Math.min(MAX_RADIUS, 6 + Math.sqrt(city.population) * 1.15 + kingdom.era * 0.9);
  city.radius = Math.max(city.radius, Math.min(goal, city.radius === 0 ? 7 : city.radius + 0.7));
  const reach = Math.ceil(city.radius);
  const { tiles } = sim.world;
  const home = sim.region[city.ty * sim.w + city.tx];
  for (let dy = -reach; dy <= reach; dy++) {
    const y = city.ty + dy;
    if (y < 1 || y >= sim.h - 1) continue;
    for (let dx = -reach; dx <= reach; dx++) {
      const x = city.tx + dx;
      if (x < 1 || x >= sim.w - 1) continue;
      const i = y * sim.w + x;
      const tile = tiles[i];
      if (tile.kingdomId !== 0) continue;
      const edge = city.radius - (tile.variant & 3) * 0.35;
      if (dx * dx + dy * dy > edge * edge) continue;
      if (tile.type === 'shallow_water' ? dx * dx + dy * dy > 64 : isWaterTile(tile.type)) continue;
      if (sim.walk[i] !== 0 && sim.region[i] !== home) continue;
      setOwner(sim, i, city.kingdomId, city.id);
    }
  }
}

// ------------------------------------------------------------ council ---

/** Stores a realm can hold before the surplus rots. */
export function storage(kingdom: Kingdom, cities: number): number {
  return (90 + cities * 45 + kingdom.population * 2.5) * (knows(kingdom, 'grand_granaries') ? 1.6 : 1);
}

/** One second of a city's life. */
export function stepCity(sim: Sim, city: City): void {
  const kingdom = sim.kingdoms.get(city.kingdomId);
  if (!kingdom) return;
  const { world } = sim;
  const info = infoOf(sim, city);
  const besieged = city.captureProgress > 4;

  // Wages of the land: buildings work on their own, people bring the rest on foot.
  const crops = cropFactor(sim) * (knows(kingdom, 'grand_granaries') ? 1.35 : 1);
  const has = (kind: BuildingKind): number => info.counts[kind] ?? 0;
  if (!besieged) {
    kingdom.food += has('windmill') * 0.55 * crops * Math.min(1, info.farms.length / 5) + has('pasture') * 0.5 + has('port') * 0.35;
    kingdom.gold += has('market') * 0.3 + has('port') * 0.1 + has('citadel') * 0.25;
    kingdom.stone += has('mine') * 0.28;
    kingdom.gold += has('mine') * 0.1;
  }
  kingdom.food = Math.max(0, kingdom.food - city.population * 0.05);

  if (city.festival > 0) city.festival -= 1;
  if (city.unrest > 0) city.unrest -= 1;
  if (city.plague > 0) city.plague = info.sick > 0 ? city.plague : Math.max(0, city.plague - 1);

  grow(sim, city, kingdom, info, besieged);
  draft(sim, city, kingdom, info);

  if ((sim.tick / 20 + city.id) % 5 < 1) claimLand(sim, city);
  if (info.counts.port && world.time % 30 < 1) info.surveyedAt = Math.min(info.surveyedAt, world.time - 4);

  city.buildTimer -= 1;
  if (city.buildTimer <= 0 && !besieged) {
    city.buildTimer = 2.4 + sim.rand() * 2;
    if (info.sites.length < 2 + Math.floor(city.population / 22)) planBuilding(sim, city, kingdom, info);
    plough(sim, city, kingdom, info);
  }
  defend(sim, city, info);
}

/** Once a second: who lives where, who is under arms, who is ill. */
export function rollCall(sim: Sim): void {
  for (const city of sim.world.cities) {
    const info = infoOf(sim, city);
    info.adults = info.soldiers = info.garrison = info.builders = info.sick = 0;
  }
  for (const u of sim.world.units) {
    if (u.cityId === 0 || u.hp <= 0) continue;
    const info = sim.cityInfo.get(u.cityId);
    if (!info) continue;
    if (u.age >= ADULT_AGE) info.adults++;
    if (u.role === 'soldier' || u.role === 'archer') {
      info.soldiers++;
      if (u.partyId === 0) info.garrison++;
    }
    if (u.task === 'build') info.builders++;
    if (u.sick > 0) info.sick++;
  }
}

function grow(sim: Sim, city: City, kingdom: Kingdom, info: CityInfo, besieged: boolean): void {
  // Nobody starts a family on an empty granary, so hunger comes from war and weather, not from births.
  if (besieged || kingdom.food < 3 + kingdom.population * 0.22 || city.plague > 0 || city.population < 2) return;
  if (city.population >= city.housing || sim.people >= sim.peopleCap) return;
  // Small towns fill up fast; past eighty people a town mostly sends its young elsewhere.
  let rate = 0.015 * Math.min(city.population, 40);
  if (city.population < 32) rate += 0.14;
  rate *= Math.max(0.08, Math.min(1, 1 - (city.population - 80) / 80));
  if (city.festival > 0) rate *= 2;
  if (omenIs(sim, 'golden_harvest')) rate *= 1.6;
  if (omenIs(sim, 'long_winter')) rate *= 0.45;
  if (city.race === 'orcs') rate *= 1.2;
  if (city.race === 'elves') rate *= 0.85;
  city.growth += rate;
  while (city.growth >= 1) {
    city.growth -= 1;
    const home = info.homes.length > 0 ? pick(sim, info.homes) : null;
    const x = (home?.tx ?? city.tx) + 0.5 + (sim.rand() - 0.5) * 0.6;
    const y = (home?.ty ?? city.ty) + 1.1;
    const at = tileAt(sim, x, y);
    // One child in four is born to the ruling house, so a throne rarely lacks heirs.
    const child = spawn(sim, city.race, isGround(sim, at) ? x : city.tx + 0.5, isGround(sim, at) ? y : city.ty + 0.5, {
      city,
      age: 5 + sim.rand() * 2,
      house: city.isCapital && sim.rand() < 0.14 ? kingdom.house : undefined,
      quiet: true,
    });
    emote(child, 'birth', 1.6);
    kingdom.food = Math.max(0, kingdom.food - 1);
  }
}

/** Share of grown people a realm keeps under arms. */
export function armsShare(kingdom: Kingdom): number {
  const peace = kingdom.diplomacyTrait === 'militarist' ? 0.27 : kingdom.diplomacyTrait === 'expansionist' ? 0.22 : kingdom.diplomacyTrait === 'peaceful' ? 0.13 : 0.17;
  return kingdom.wars.length > 0 ? Math.min(0.42, peace + 0.16) : peace;
}

function draft(sim: Sim, city: City, kingdom: Kingdom, info: CityInfo): void {
  const goal = Math.floor(info.adults * armsShare(kingdom));
  const people = sim.world.units;
  if (info.soldiers < goal && kingdom.food > 0) {
    const start = Math.floor(sim.rand() * people.length);
    for (let n = 0; n < Math.min(people.length, 260); n++) {
      const u = people[(start + n) % people.length];
      if (u.cityId !== city.id || u.role !== 'villager' || u.age < ADULT_AGE || u.hp <= 0 || u.partyId !== 0 || u.sick > 0) continue;
      const tier = gearTier(kingdom);
      const affordable = tier > 0 && kingdom.gold >= tier * 2 ? tier : Math.max(0, tier - 1);
      if (affordable === tier) kingdom.gold -= tier * 2;
      u.weaponTier = Math.max(u.weaponTier, affordable);
      u.armorTier = Math.max(u.armorTier, affordable);
      setRole(sim, u, sim.rand() < (city.race === 'elves' ? 0.55 : city.race === 'dwarves' ? 0.22 : 0.34) ? 'archer' : 'soldier');
      info.soldiers++;
      break;
    }
  } else if (info.soldiers > goal + 3 && kingdom.wars.length === 0) {
    const u = people.find((p) => p.cityId === city.id && (p.role === 'soldier' || p.role === 'archer') && p.partyId === 0 && !p.hero && p.hp > 0);
    if (u) setRole(sim, u, 'villager');
  }
  // The smithy re-arms one veteran at a time.
  const tier = gearTier(kingdom);
  if (tier > 0 && kingdom.gold > tier * 6 && sim.rand() < (info.counts.armory ? 0.5 : 0.15)) {
    const u = people.find((p) => p.cityId === city.id && (p.role === 'soldier' || p.role === 'archer' || p.role === 'king') && p.weaponTier < tier && p.hp > 0);
    if (u) {
      kingdom.gold -= tier * 2;
      u.weaponTier = tier;
      u.armorTier = tier;
      applyStats(u);
    }
  }
}

/** Towers and citadels shoot at whoever comes close. */
function defend(sim: Sim, city: City, info: CityInfo): void {
  const kingdom = sim.kingdoms.get(city.kingdomId);
  if (!kingdom) return;
  for (const b of info.buildings) {
    if ((b.kind !== 'tower' && b.kind !== 'citadel') || b.progress < 1 || b.hp <= 0) continue;
    const foe = nearestFoe(sim, b.tx + 0.5, b.ty, kingdom.slot, b.kind === 'citadel' ? 11 : 9);
    if (!foe) continue;
    alarm(sim, city, foe);
    for (let n = 0; n < (b.kind === 'citadel' ? 3 : 1); n++) shoot(sim, b.tx + 0.5, b.ty - 1, foe, 13 + kingdom.era * 3, kingdom.slot, 0);
  }
}

/** Ring the bell: the garrison comes, the others run. */
export function alarm(sim: Sim, city: City, foe: Unit): void {
  city.alarmAt = sim.world.time;
  alarms.set(city, { x: foe.x, y: foe.y });
}

const alarms = new WeakMap<City, { x: number; y: number }>();

/** Where the bell rang for, while it still matters. */
export function alarmSpot(sim: Sim, city: City): { x: number; y: number } | null {
  return sim.world.time - city.alarmAt < 5 ? alarms.get(city) ?? null : null;
}

// ----------------------------------------------------------- planning ---

function planBuilding(sim: Sim, city: City, kingdom: Kingdom, info: CityInfo): void {
  const pop = city.population;
  const has = (kind: BuildingKind): number => info.counts[kind] ?? 0;
  const wants: BuildingKind[] = [];
  const crowded = pop >= city.housing - 3;
  const home: BuildingKind = canRaise(kingdom, 'house') && kingdom.stone >= PLANS.house.stone ? 'house' : 'tent';
  if (crowded) wants.push(home);
  if (pop >= 12 && has('hall') === 0) wants.push('hall');
  if (info.farms.length >= 6 * (has('windmill') + 1) - 2) wants.push('windmill');
  if (has('mine') === 0 && pop >= 14 && info.ores.length >= 2) wants.push('mine');
  if (has('port') === 0 && city.quay >= 0 && pop >= 10) wants.push('port');
  if (has('tower') < Math.min(5, Math.floor(pop / 16) + (kingdom.wars.length > 0 ? 1 : 0))) wants.push('tower');
  if (has('pasture') < Math.floor(pop / 24)) wants.push('pasture');
  if (has('market') === 0 && pop >= 18) wants.push('market');
  if (has('armory') === 0 && pop >= 20) wants.push('armory');
  if (city.isCapital && has('academy') === 0 && pop >= 26) wants.push('academy');
  if (city.isCapital && has('citadel') === 0 && pop >= 34) wants.push('citadel');
  if (!crowded && pop >= city.housing - 8 && pop < 92) wants.push(home);
  // Raise tents into houses once there is stone to spare.
  if (wants.length === 0 && has('tent') > 0 && canRaise(kingdom, 'house') && kingdom.stone > 30 && kingdom.wood > 30) {
    const tent = info.buildings.find((b) => b.kind === 'tent' && b.progress >= 1);
    if (tent) {
      const tile = tent.ty * sim.w + tent.tx;
      removeBuilding(sim, tent);
      kingdom.wood -= PLANS.house.wood;
      kingdom.stone -= PLANS.house.stone;
      raise(sim, city, 'house', tile);
    }
    return;
  }
  for (const kind of wants) {
    if (!canRaise(kingdom, kind) || info.sites.some((b) => b.kind === kind && kind !== home)) continue;
    const plan = PLANS[kind];
    if (kingdom.wood < plan.wood || kingdom.stone < plan.stone || kingdom.gold < plan.gold) {
      // Save up for what matters most instead of spending on whatever is cheap.
      if (kind === 'hall' || kind === 'citadel') return;
      continue;
    }
    const tile = findPlot(sim, city, kind, info);
    if (tile < 0) continue;
    kingdom.wood -= plan.wood;
    kingdom.stone -= plan.stone;
    kingdom.gold -= plan.gold;
    raise(sim, city, kind, tile);
    return;
  }
}

/** Offsets of the town plan, nearest first: rows two apart, every other row shifted. */
const PLOTS: ReadonlyArray<readonly [number, number]> = (() => {
  const list: Array<readonly [number, number]> = [];
  for (let row = -8; row <= 8; row++) {
    for (let col = -9; col <= 9; col++) {
      const dx = col * 2 + (row & 1);
      const dy = row * 2;
      if (dx !== 0 || dy !== 0) list.push([dx, dy]);
    }
  }
  return list.sort((a, b) => a[0] * a[0] + a[1] * a[1] * 1.3 - (b[0] * b[0] + b[1] * b[1] * 1.3));
})();

function findPlot(sim: Sim, city: City, kind: BuildingKind, info: CityInfo): number {
  if (kind === 'port') return city.quaySea >= 0 && sim.site[city.quaySea] === 0 ? city.quaySea : -1;
  const { tiles } = sim.world;
  const field = fieldTo(sim, city.ty * sim.w + city.tx);
  let best = -1;
  let bestScore = -Infinity;
  let seen = 0;
  for (const [dx, dy] of PLOTS) {
    const x = city.tx + dx;
    const y = city.ty + dy;
    if (x < 3 || y < 3 || x >= sim.w - 3 || y >= sim.h - 3) continue;
    const i = y * sim.w + x;
    const tile = tiles[i];
    const cost = sim.walk[i];
    if (cost === 0 || cost >= 40 || tile.road || tile.flora === 'farm' || tile.flora === 'gold_ore' || tile.flora === 'tnt') continue;
    if (tile.kingdomId !== city.kingdomId || tile.fire > 0 || (field && field.dist[i] > 420)) continue;
    if (sim.site[i - 1] || sim.site[i + 1] || sim.site[i - sim.w] || sim.site[i + sim.w]) continue;
    const d = Math.sqrt(dx * dx + dy * dy);
    let score = -d + (tile.variant & 7) * 0.12;
    if (kind === 'tower') score = -Math.abs(d - city.radius * 0.62) + spread(info, 'tower', x, y) * 0.5;
    else if (kind === 'windmill' || kind === 'pasture') score = -Math.abs(d - 7);
    else if (kind === 'mine') score = -nearest(sim, info.ores, x, y);
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
    if (++seen > (kind === 'tower' || kind === 'mine' ? 110 : 26)) break;
  }
  return best;
}

function spread(info: CityInfo, kind: BuildingKind, x: number, y: number): number {
  let d = 14;
  for (const b of info.buildings) if (b.kind === kind) d = Math.min(d, Math.hypot(b.tx - x, b.ty - y));
  return d;
}

function nearest(sim: Sim, tiles: readonly number[], x: number, y: number): number {
  let d = 99;
  for (const i of tiles) d = Math.min(d, Math.hypot((i % sim.w) - x, Math.floor(i / sim.w) - y));
  return d;
}

/** Break new ground beside the old fields, as many as there are mouths to feed. */
function plough(sim: Sim, city: City, kingdom: Kingdom, info: CityInfo): void {
  if (!knows(kingdom, 'agriculture')) return;
  const goal = Math.ceil(city.population * 0.34);
  const { tiles } = sim.world;
  for (let n = 0; n < 2 && info.farms.length < goal; n++) {
    let best = -1;
    let bestScore = -Infinity;
    for (let t = 0; t < 18; t++) {
      const anchor = info.farms.length > 0 && t < 13 ? pick(sim, info.farms) : -1;
      const x = anchor >= 0 ? (anchor % sim.w) + Math.round((sim.rand() - 0.5) * 3) : city.tx + Math.round((sim.rand() - 0.5) * 16);
      const y = anchor >= 0 ? Math.floor(anchor / sim.w) + Math.round((sim.rand() - 0.5) * 3) : city.ty + Math.round((sim.rand() - 0.5) * 16);
      if (x < 2 || y < 2 || x >= sim.w - 2 || y >= sim.h - 2) continue;
      const i = y * sim.w + x;
      const tile = tiles[i];
      const d = Math.hypot(x - city.tx, y - city.ty);
      if ((tile.type !== 'grass' && tile.type !== 'soil') || tile.kingdomId !== city.kingdomId || sim.site[i] || tile.road || d < 3.2) continue;
      if (tile.flora !== 'none' && tile.flora !== 'bush' && tile.flora !== 'sapling') continue;
      let beside = 0;
      for (const j of [i - 1, i + 1, i - sim.w, i + sim.w]) if (tiles[j].flora === 'farm') beside++;
      const score = beside * 3 - d * 0.35 - (sim.site[i - 1] || sim.site[i + 1] ? 2 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = i;
      }
    }
    if (best < 0) return;
    tiles[best].flora = 'farm';
    touch(sim, best);
    info.farms.push(best);
  }
}

// -------------------------------------------------------- change of hands ---

/** Hand a city over with its walls, fields and whoever stayed. */
export function transferCity(sim: Sim, city: City, to: Kingdom, loyalty: number): void {
  const from = sim.kingdoms.get(city.kingdomId);
  city.kingdomId = to.id;
  city.isCapital = false;
  city.loyalty = loyalty;
  city.captureProgress = 0;
  city.capturingKingdomId = 0;
  for (const b of sim.world.buildings) if (b.cityId === city.id) b.kingdomId = to.id;
  const { tiles } = sim.world;
  for (let i = 0; i < sim.n; i++) if (tiles[i].cityId === city.id) setOwner(sim, i, to.id, city.id);
  if (from && from.capitalCityId === city.id) from.capitalCityId = 0;
  const info = sim.cityInfo.get(city.id);
  if (info) info.surveyedAt = -99;
}

/** Wipe a city off the map: ruins, fires and free land. */
export function razeCity(sim: Sim, city: City, burn = true): void {
  const { world } = sim;
  for (let i = world.buildings.length - 1; i >= 0; i--) {
    const b = world.buildings[i];
    if (!b || b.cityId !== city.id) continue;
    const tile = b.ty * sim.w + b.tx;
    removeBuilding(sim, b);
    if (burn && sim.rand() < 0.55) setFire(sim, tile, 4 + sim.rand() * 5);
  }
  for (let i = 0; i < sim.n; i++) {
    const tile = world.tiles[i];
    if (tile.cityId !== city.id) continue;
    setOwner(sim, i, 0, 0);
    if (tile.flora === 'farm') {
      tile.flora = 'none';
      touch(sim, i);
    }
  }
  for (const u of world.units) {
    if (u.cityId !== city.id) continue;
    enlist(sim, u, u.kingdomId, 0);
  }
  const at = world.cities.indexOf(city);
  if (at >= 0) world.cities.splice(at, 1);
  sim.cities.delete(city.id);
  sim.cityInfo.delete(city.id);
}

/** The closest city of a realm, or of anyone. */
export function nearestCity(sim: Sim, x: number, y: number, accept: (city: City) => boolean = () => true): City | null {
  let best: City | null = null;
  let bestD = Infinity;
  for (const city of sim.world.cities) {
    const d = (city.tx - x) ** 2 + (city.ty - y) ** 2;
    if (d < bestD && accept(city)) {
      bestD = d;
      best = city;
    }
  }
  return best;
}
