/**
 * The runtime behind a world.
 *
 * `WorldState` is what a save holds: tiles, creatures, realms. A `Sim` is
 * everything derived from it that makes a tick cheap: movement costs in typed
 * arrays, lookups by id, a spatial hash of the living, the hostility table and
 * the list of tiles changed since the renderer last looked. It is rebuilt from
 * the world at any time, so nothing in here needs saving.
 *
 * The rule that keeps it honest: whoever changes a tile calls `touch`, and
 * whoever changes a unit's allegiance goes through `enlist` (units.ts).
 */

import type { Boat, Building, City, Kingdom, Party, TileData, Unit, WorldState } from '../game/types.ts';
import { isWaterTile } from '../game/worldGen.ts';

/** Seconds per simulation tick. The renderer blends between two ticks. */
export const TICK = 0.05;
export const YEAR_SECONDS = 10;

export interface SoundCue {
  kind: 'brush' | 'splash' | 'spawn' | 'bless' | 'lightning' | 'explosion' | 'nuke' | 'war' | 'peace' | 'build' | 'hit' | 'omen';
  intensity?: number;
  /** Where it happened; sounds of the world fade with distance from the camera. */
  x?: number;
  y?: number;
}

/** Rows of the hostility table. Kingdoms take slots 1..40, nature the rest. */
export const SIDES = 48;
export const MAX_KINGDOMS = 40;
export const SIDE = {
  neutral: 0,
  prey: 41,
  predator: 42,
  dark: 43,
  raider: 44,
  dragon: 45,
  mad: 46,
} as const;

/** Spatial hash cell, in tiles. */
export const CELL = 4;

/** Walking cost of open ground; everything else is relative to it. */
export const PLAIN = 10;
/** Walking cost of a tile under a building: possible, but nobody plans to. */
const UNDER_ROOF = 60;
const WADING = 42;

export interface Field {
  key: number;
  target: number;
  sea: boolean;
  /** Travel cost to the target, 65535 where it cannot be reached. */
  dist: Uint16Array;
  ready: boolean;
  version: number;
  builtAt: number;
  usedAt: number;
}

/** What the council of a city knows about its surroundings, refreshed every few seconds. */
export interface CityInfo {
  farms: number[];
  trees: number[];
  ores: number[];
  bushes: number[];
  sites: Building[];
  homes: Building[];
  buildings: Building[];
  counts: Partial<Record<Building['kind'], number>>;
  adults: number;
  soldiers: number;
  /** Soldiers at home, not away with a party. */
  garrison: number;
  builders: number;
  sick: number;
  surveyedAt: number;
}

export interface Battle {
  x: number;
  y: number;
  dead: number;
  startedAt: number;
  lastAt: number;
  /** Losses per side slot. */
  losses: Map<number, number>;
}

export interface Roadwork {
  tiles: number[];
  at: number;
  level: number;
}

export interface Sim {
  world: WorldState;
  w: number;
  h: number;
  n: number;
  tick: number;
  /** Real seconds not yet simulated, and how far between two ticks the picture is. */
  backlog: number;
  alpha: number;
  rand: () => number;
  sound: (cue: SoundCue) => void;

  /** Cost of walking onto a tile, 0 where nobody can. */
  walk: Uint8Array;
  /** Cost of sailing onto a tile, 0 on land. */
  sail: Uint8Array;
  /** Building standing on a tile, 0 for none. */
  site: Int32Array;
  /** Connected ground and connected water, 0 for neither. */
  region: Int32Array;
  seaRegion: Int32Array;
  regionSize: number[];
  /** Grows whenever ground becomes water or the other way round. */
  navVersion: number;
  regionsVersion: number;
  landTiles: number;

  fires: number[];
  burning: Uint8Array;
  roadworks: Roadwork[];

  /** Tiles whose look changed since the renderer last drained the list. */
  changed: number[];
  changedFlag: Uint8Array;
  /** Tiles that changed hands since then. */
  claimed: number[];
  claimedFlag: Uint8Array;
  /** Everything changed at once: draw the world anew. */
  repaint: boolean;

  units: Map<number, Unit>;
  buildings: Map<number, Building>;
  kingdoms: Map<number, Kingdom>;
  cities: Map<number, City>;
  parties: Map<number, Party>;
  boats: Map<number, Boat>;
  slots: (Kingdom | null)[];
  members: Map<number, Unit[]>;
  cityInfo: Map<number, CityInfo>;

  hostile: Uint8Array;
  foesLow: Int32Array;
  foesHigh: Int32Array;

  cellsX: number;
  cellsY: number;
  cellStart: Int32Array;
  cellUnits: Int32Array;
  cellLow: Int32Array;
  cellHigh: Int32Array;

  fields: Map<number, Field>;
  fieldQueue: Field[];
  pathBudget: number;

  /** Head counts, refreshed once a second. */
  people: number;
  beasts: number;
  peopleCap: number;
  census: Record<string, number>;

  /** Volcano craters, and lava on its way back to rock. */
  volcanoes: number[];
  cooling: { tile: number; at: number }[];

  battles: Battle[];
  /** Where people fell lately; a black sun calls them back. */
  graves: number[];
  /** Bodies the plague of the dead has claimed: they rise once they have fallen. */
  risen: Unit[];
}

const sims = new WeakMap<WorldState, Sim>();

/** The runtime of a world, built on first use. */
export function simOf(world: WorldState): Sim {
  let sim = sims.get(world);
  if (!sim) {
    sim = buildSim(world);
    sims.set(world, sim);
  }
  return sim;
}

/** A small fast generator (mulberry32); the same seed replays the same world. */
export function makeRand(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildSim(world: WorldState): Sim {
  const w = world.width;
  const h = world.height;
  const n = w * h;
  const cellsX = Math.ceil(w / CELL);
  const cellsY = Math.ceil(h / CELL);
  const sim: Sim = {
    world,
    w,
    h,
    n,
    tick: Math.round(world.time / TICK),
    backlog: 0,
    alpha: 1,
    rand: makeRand((world.seed ^ 0x9e3779b9) + Math.round(world.time * 20)),
    sound: () => {},
    walk: new Uint8Array(n),
    sail: new Uint8Array(n),
    site: new Int32Array(n),
    region: new Int32Array(n),
    seaRegion: new Int32Array(n),
    regionSize: [0],
    navVersion: 1,
    regionsVersion: 0,
    landTiles: 0,
    fires: [],
    burning: new Uint8Array(n),
    roadworks: [],
    changed: [],
    changedFlag: new Uint8Array(n),
    claimed: [],
    claimedFlag: new Uint8Array(n),
    repaint: true,
    units: new Map(),
    buildings: new Map(),
    kingdoms: new Map(),
    cities: new Map(),
    parties: new Map(),
    boats: new Map(),
    slots: new Array<Kingdom | null>(MAX_KINGDOMS + 1).fill(null),
    members: new Map(),
    cityInfo: new Map(),
    hostile: new Uint8Array(SIDES * SIDES),
    foesLow: new Int32Array(SIDES),
    foesHigh: new Int32Array(SIDES),
    cellsX,
    cellsY,
    cellStart: new Int32Array(cellsX * cellsY + 1),
    cellUnits: new Int32Array(256),
    cellLow: new Int32Array(cellsX * cellsY),
    cellHigh: new Int32Array(cellsX * cellsY),
    fields: new Map(),
    fieldQueue: [],
    pathBudget: 0,
    people: 0,
    beasts: 0,
    peopleCap: 0,
    census: {},
    volcanoes: [],
    cooling: [],
    battles: [],
    graves: [],
    risen: [],
  };
  for (const b of world.buildings) {
    sim.buildings.set(b.id, b);
    sim.site[b.ty * w + b.tx] = b.id;
  }
  for (let i = 0; i < n; i++) {
    const tile = world.tiles[i];
    sim.walk[i] = walkCost(tile, sim.site[i]);
    sim.sail[i] = sailCost(tile);
    if (tile.fire > 0) {
      sim.burning[i] = 1;
      sim.fires.push(i);
    }
    if (tile.flora === 'volcano') sim.volcanoes.push(i);
  }
  for (const k of world.kingdoms) {
    sim.kingdoms.set(k.id, k);
    if (k.slot > 0 && k.slot <= MAX_KINGDOMS) sim.slots[k.slot] = k;
  }
  for (const c of world.cities) sim.cities.set(c.id, c);
  for (const p of world.parties) sim.parties.set(p.id, p);
  for (const b of world.boats) sim.boats.set(b.id, b);
  for (const u of world.units) {
    sim.units.set(u.id, u);
    if (!sim.parties.has(u.partyId)) continue;
    const band = sim.members.get(u.partyId);
    if (band) band.push(u);
    else sim.members.set(u.partyId, [u]);
  }
  refreshRegions(sim);
  refreshHostility(sim);
  rebuildHash(sim);
  takeCensus(sim);
  return sim;
}

/** Forget the runtime of a world, so the next use rebuilds it (after a restore or a test edit). */
export function dropSim(world: WorldState): void {
  sims.delete(world);
}

// ------------------------------------------------------------- ground ---

export function walkCost(tile: TileData, site: number): number {
  switch (tile.type) {
    case 'deep_ocean':
    case 'close_ocean':
    case 'mountain':
    case 'snow_peak':
    case 'lava':
      return 0;
    case 'shallow_water':
      return WADING;
    default:
      break;
  }
  if (tile.flora === 'volcano') return 0;
  if (site !== 0) return UNDER_ROOF;
  if (tile.road === 2) return 6;
  if (tile.road === 1) return 8;
  let cost = tile.type === 'hills' ? 18 : tile.type === 'sand' ? 12 : PLAIN;
  if (isTree(tile.flora)) cost += 5;
  else if (tile.flora === 'stone_ore' || tile.flora === 'gold_ore') cost += 6;
  return cost;
}

function sailCost(tile: TileData): number {
  if (tile.type === 'deep_ocean') return PLAIN;
  if (tile.type === 'close_ocean') return PLAIN;
  if (tile.type === 'shallow_water') return 14;
  return 0;
}

export function isTree(flora: TileData['flora']): boolean {
  switch (flora) {
    case 'oak':
    case 'pine':
    case 'snow_pine':
    case 'palm':
    case 'acacia':
    case 'corrupted_tree':
    case 'infernal_tree':
      return true;
    default:
      return false;
  }
}

/** Ground a building can stand on and a settler would call land. */
export function isGround(sim: Sim, i: number): boolean {
  const cost = sim.walk[i];
  return cost > 0 && cost !== WADING;
}

/** Report a changed tile: its costs are recomputed and the renderer repaints it. */
export function touch(sim: Sim, i: number): void {
  const tile = sim.world.tiles[i];
  const walk = walkCost(tile, sim.site[i]);
  const sail = sailCost(tile);
  if ((walk === 0) !== (sim.walk[i] === 0) || (sail === 0) !== (sim.sail[i] === 0)) sim.navVersion++;
  sim.walk[i] = walk;
  sim.sail[i] = sail;
  if (tile.flora === 'volcano' && !sim.volcanoes.includes(i)) sim.volcanoes.push(i);
  if (sim.changedFlag[i] === 0) {
    sim.changedFlag[i] = 1;
    sim.changed.push(i);
  }
}

/** Set the owner of a tile. */
export function setOwner(sim: Sim, i: number, kingdomId: number, cityId: number): void {
  const tile = sim.world.tiles[i];
  if (tile.kingdomId === kingdomId && (tile.cityId ?? 0) === cityId) return;
  adjustTiles(sim, tile, -1);
  tile.kingdomId = kingdomId;
  tile.cityId = cityId;
  adjustTiles(sim, tile, 1);
  if (sim.claimedFlag[i] === 0) {
    sim.claimedFlag[i] = 1;
    sim.claimed.push(i);
  }
}

function adjustTiles(sim: Sim, tile: TileData, by: number): void {
  if (tile.kingdomId === 0) return;
  const kingdom = sim.kingdoms.get(tile.kingdomId);
  if (kingdom) kingdom.tileCount += by;
  const city = sim.cities.get(tile.cityId ?? 0);
  if (city) city.tileCount += by;
}

/** Label connected ground and connected water; runs again only after the coastline moved. */
export function refreshRegions(sim: Sim): void {
  if (sim.regionsVersion === sim.navVersion) return;
  sim.regionsVersion = sim.navVersion;
  sim.regionSize = [0];
  sim.region.fill(0);
  sim.seaRegion.fill(0);
  const stack = new Int32Array(sim.n);
  let next = 1;
  sim.landTiles = 0;
  for (const [cost, region] of [[sim.walk, sim.region], [sim.sail, sim.seaRegion]] as const) {
    for (let start = 0; start < sim.n; start++) {
      if (cost[start] === 0 || region[start] !== 0) continue;
      const label = next++;
      let size = 0;
      let top = 0;
      stack[top++] = start;
      region[start] = label;
      while (top > 0) {
        const i = stack[--top];
        size++;
        const x = i % sim.w;
        if (x > 0 && cost[i - 1] !== 0 && region[i - 1] === 0) region[stack[top++] = i - 1] = label;
        if (x < sim.w - 1 && cost[i + 1] !== 0 && region[i + 1] === 0) region[stack[top++] = i + 1] = label;
        if (i >= sim.w && cost[i - sim.w] !== 0 && region[i - sim.w] === 0) region[stack[top++] = i - sim.w] = label;
        if (i < sim.n - sim.w && cost[i + sim.w] !== 0 && region[i + sim.w] === 0) region[stack[top++] = i + sim.w] = label;
      }
      sim.regionSize[label] = size;
    }
  }
  for (let i = 0; i < sim.n; i++) if (isGround(sim, i)) sim.landTiles++;
  sim.peopleCap = Math.round(Math.max(140, Math.min(1900, sim.landTiles / 17)));
}

export function setFire(sim: Sim, i: number, seconds: number): void {
  const tile = sim.world.tiles[i];
  if (isWaterTile(tile.type) || tile.type === 'lava') return;
  tile.fire = Math.max(tile.fire, seconds);
  if (sim.burning[i] === 0) {
    sim.burning[i] = 1;
    sim.fires.push(i);
  }
}

// -------------------------------------------------------- hostilities ---

/** Rebuild who fights whom: after a declaration, a treaty or a new realm. */
export function refreshHostility(sim: Sim): void {
  const table = sim.hostile;
  table.fill(0);
  const set = (a: number, b: number): void => {
    table[a * SIDES + b] = 1;
    table[b * SIDES + a] = 1;
  };
  for (const k of sim.world.kingdoms) {
    for (const enemyId of k.wars) {
      const enemy = sim.kingdoms.get(enemyId);
      if (enemy) set(k.slot, enemy.slot);
    }
  }
  for (let slot = 0; slot <= MAX_KINGDOMS; slot++) {
    set(slot, SIDE.predator);
    set(slot, SIDE.dark);
    set(slot, SIDE.raider);
    set(slot, SIDE.dragon);
  }
  set(SIDE.predator, SIDE.prey);
  set(SIDE.predator, SIDE.dark);
  set(SIDE.predator, SIDE.raider);
  set(SIDE.dark, SIDE.prey);
  set(SIDE.dark, SIDE.raider);
  set(SIDE.dark, SIDE.dragon);
  set(SIDE.dragon, SIDE.prey);
  set(SIDE.dragon, SIDE.raider);
  for (let side = 0; side < SIDES; side++) set(SIDE.mad, side);
  for (let a = 0; a < SIDES; a++) {
    let low = 0;
    let high = 0;
    for (let b = 0; b < SIDES; b++) {
      if (table[a * SIDES + b] === 0) continue;
      if (b < 24) low |= 1 << b;
      else high |= 1 << (b - 24);
    }
    sim.foesLow[a] = low;
    sim.foesHigh[a] = high;
  }
}

/** Sort the living into cells, so neighbours are a glance away. */
export function rebuildHash(sim: Sim): void {
  const units = sim.world.units;
  const start = sim.cellStart;
  start.fill(0);
  sim.cellLow.fill(0);
  sim.cellHigh.fill(0);
  if (sim.cellUnits.length < units.length) sim.cellUnits = new Int32Array(units.length * 2);
  const cells = sim.cellUnits;
  for (let i = 0; i < units.length; i++) {
    const u = units[i];
    if (u.hp <= 0 || u.onBoat) continue;
    const cell = cellAt(sim, u.x, u.y);
    start[cell + 1]++;
    if (u.side < 24) sim.cellLow[cell] |= 1 << u.side;
    else sim.cellHigh[cell] |= 1 << (u.side - 24);
  }
  for (let c = 1; c < start.length; c++) start[c] += start[c - 1];
  for (let i = units.length - 1; i >= 0; i--) {
    const u = units[i];
    if (u.hp <= 0 || u.onBoat) continue;
    // Filling from the back leaves `start[cell + 1]` as each cell's first index once shifted.
    cells[--start[cellAt(sim, u.x, u.y) + 1]] = i;
  }
  for (let c = 0; c < start.length - 1; c++) start[c] = start[c + 1];
  let live = 0;
  for (let i = 0; i < units.length; i++) if (units[i].hp > 0 && !units[i].onBoat) live++;
  start[start.length - 1] = live;
}

function cellAt(sim: Sim, x: number, y: number): number {
  const cx = Math.max(0, Math.min(sim.cellsX - 1, (x / CELL) | 0));
  const cy = Math.max(0, Math.min(sim.cellsY - 1, (y / CELL) | 0));
  return cy * sim.cellsX + cx;
}

/** The closest living enemy within `radius`, or null. Cells without enemies cost one comparison. */
export function nearestFoe(sim: Sim, x: number, y: number, side: number, radius: number, self = 0): Unit | null {
  const low = sim.foesLow[side];
  const high = sim.foesHigh[side];
  const x0 = Math.max(0, ((x - radius) / CELL) | 0);
  const x1 = Math.min(sim.cellsX - 1, ((x + radius) / CELL) | 0);
  const y0 = Math.max(0, ((y - radius) / CELL) | 0);
  const y1 = Math.min(sim.cellsY - 1, ((y + radius) / CELL) | 0);
  const units = sim.world.units;
  let best: Unit | null = null;
  let bestD = radius * radius;
  for (let cy = y0; cy <= y1; cy++) {
    for (let cx = x0; cx <= x1; cx++) {
      const cell = cy * sim.cellsX + cx;
      if ((sim.cellLow[cell] & low) === 0 && (sim.cellHigh[cell] & high) === 0) continue;
      for (let i = sim.cellStart[cell]; i < sim.cellStart[cell + 1]; i++) {
        const other = units[sim.cellUnits[i]];
        if (!other || other.hp <= 0 || other.id === self || sim.hostile[side * SIDES + other.side] === 0) continue;
        const dx = other.x - x;
        const dy = other.y - y;
        const d = dx * dx + dy * dy;
        if (d < bestD) {
          bestD = d;
          best = other;
        }
      }
    }
  }
  return best;
}

/** Call `visit` for every living unit within `radius`. */
export function eachNear(sim: Sim, x: number, y: number, radius: number, visit: (u: Unit, d2: number) => void): void {
  const x0 = Math.max(0, ((x - radius) / CELL) | 0);
  const x1 = Math.min(sim.cellsX - 1, ((x + radius) / CELL) | 0);
  const y0 = Math.max(0, ((y - radius) / CELL) | 0);
  const y1 = Math.min(sim.cellsY - 1, ((y + radius) / CELL) | 0);
  const units = sim.world.units;
  const r2 = radius * radius;
  for (let cy = y0; cy <= y1; cy++) {
    for (let cx = x0; cx <= x1; cx++) {
      const cell = cy * sim.cellsX + cx;
      for (let i = sim.cellStart[cell]; i < sim.cellStart[cell + 1]; i++) {
        const u = units[sim.cellUnits[i]];
        if (!u || u.hp <= 0) continue;
        const dx = u.x - x;
        const dy = u.y - y;
        const d = dx * dx + dy * dy;
        if (d <= r2) visit(u, d);
      }
    }
  }
}

// ------------------------------------------------------------- census ---

/** Count heads: people, beasts by kind, soldiers and residents. */
export function takeCensus(sim: Sim): void {
  const census: Record<string, number> = {};
  let people = 0;
  let beasts = 0;
  for (const k of sim.world.kingdoms) {
    k.population = 0;
    k.soldiers = 0;
  }
  for (const c of sim.world.cities) c.population = 0;
  for (const u of sim.world.units) {
    if (u.hp <= 0) continue;
    census[u.kind] = (census[u.kind] ?? 0) + 1;
    if (isPerson(u)) people++;
    else beasts++;
    const kingdom = u.kingdomId ? sim.kingdoms.get(u.kingdomId) : undefined;
    if (!kingdom) continue;
    kingdom.population++;
    if (u.role === 'soldier' || u.role === 'archer') kingdom.soldiers++;
    const city = sim.cities.get(u.cityId);
    if (city) city.population++;
  }
  sim.people = people;
  sim.beasts = beasts;
  sim.census = census;
}

export function isPerson(u: { kind: Unit['kind'] }): boolean {
  return u.kind === 'humans' || u.kind === 'elves' || u.kind === 'dwarves' || u.kind === 'orcs';
}

export function tileAt(sim: Sim, x: number, y: number): number {
  const tx = Math.max(0, Math.min(sim.w - 1, Math.floor(x)));
  const ty = Math.max(0, Math.min(sim.h - 1, Math.floor(y)));
  return ty * sim.w + tx;
}

export function pick<T>(sim: Sim, list: readonly T[]): T {
  return list[Math.min(list.length - 1, Math.floor(sim.rand() * list.length))];
}
