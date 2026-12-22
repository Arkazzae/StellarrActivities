/**
 * World persistence.
 *
 * The host stores progress in a 64 KB frame, so a save is a diff, not a
 * snapshot. The world regenerates from its seed and the record carries what
 * changed since. Tiles, owners, people and buildings go through the range
 * coder in `coder.ts`; realms, towns and the chronicle are plain JSON. The
 * whole is gzipped and travels as base64.
 *
 * Whatever follows from other values (strength from kind and gear, relation
 * factors from the map) is left out and worked out again after loading.
 */

import type { ActivityState, JsonValue } from "@stellarr/sdk";
import type {
  BiomeType, Boat, Building, Caravan, City, CreatureKind, DiplomaticRelation, FloraType, Kingdom, Party, RaceType,
  RelationStatus, TechId, TerrainOptions, TileData, TileType, Unit, WarRecord, WorldEventLog, WorldState,
} from "../game/types.ts";
import { DEFAULT_TERRAIN, WORLD_HEIGHT, WORLD_WIDTH } from "../game/types.ts";
import { generateWorld, isWalkableLand } from "../game/worldGen.ts";
import { findQuay, PLANS } from "../sim/cities.ts";
import { houseName, personName } from "../sim/names.ts";
import { dropSim, MAX_KINGDOMS, simOf, TICK } from "../sim/sim.ts";
import { TECH_MAP } from "../sim/tech.ts";
import { applyStats, blankUnit, BREEDS, enlist } from "../sim/units.ts";
import { codeBits, CoderReader, CoderWriter, freshOdds, NumberModel, type Coder } from "./coder.ts";

/**
 * v3 came with the rewritten simulation. v2 (map size, terrain options and
 * wildlife flag) and v1 (always the classic size) load through `migrate`.
 */
const SAVE_VERSION = 3;
const READABLE_VERSIONS: readonly unknown[] = [1, 2, 3];
/** Longest blob to hand over; the host frame around it holds 64 KB. */
const BLOB_LIMIT = 64_000;

/**
 * 0 keeps everything, 1 drops the names of common folk, 2 their moods and the
 * footnotes too, 3 lets the wild woods grow back the way the seed made them.
 */
export type SaveDetail = 0 | 1 | 2 | 3;

// --------------------------------------------------------------- tiles ---

// The position in these lists is what a save stores: append, never reorder.
const TYPES: readonly TileType[] = [
  "deep_ocean", "close_ocean", "shallow_water", "sand", "soil", "grass", "hills", "mountain", "snow_peak", "lava", "scorched",
];
const BIOMES: readonly BiomeType[] = ["none", "grassland", "savanna", "jungle", "snow", "corrupted", "infernal"];
const FLORA: readonly FloraType[] = [
  "none", "sapling", "oak", "pine", "snow_pine", "palm", "acacia", "corrupted_tree", "infernal_tree", "bush",
  "stone_ore", "gold_ore", "tnt", "volcano", "farm",
];
/** v1 and v2 stored paved streets as a plant with this number. */
const OLD_ROAD_FLORA = 15;

const indexOf = <T extends string>(list: readonly T[]): Record<T, number> =>
  Object.fromEntries(list.map((value, i) => [value, i])) as Record<T, number>;
const TYPE_CODE = indexOf(TYPES);
const BIOME_CODE = indexOf(BIOMES);
const FLORA_CODE = indexOf(FLORA);

/** type | biome | flora | road packed into one 14-bit number. */
function tileCode(tile: TileData): number {
  return TYPE_CODE[tile.type] | (BIOME_CODE[tile.biome] << 4) | (FLORA_CODE[tile.flora] << 8) | ((tile.road ?? 0) << 12);
}

function codeTile(tile: TileData, code: number): void {
  const flora = (code >> 8) & 15;
  tile.type = TYPES[code & 15] ?? tile.type;
  tile.biome = BIOMES[(code >> 4) & 15] ?? "none";
  tile.flora = FLORA[flora] ?? "none";
  tile.road = flora === OLD_ROAD_FLORA ? 2 : (code >> 12) & 3;
}

/** One number per tile, by plain loop: the typed arrays' own `from` walks an iterator and takes several times longer. */
function layer<T extends Uint16Array | Uint32Array>(into: T, tiles: readonly TileData[], read: (tile: TileData) => number): T {
  for (let i = 0; i < tiles.length; i++) into[i] = read(tiles[i]);
  return into;
}

const codesOf = (tiles: readonly TileData[]): Uint16Array => layer(new Uint16Array(tiles.length), tiles, tileCode);

/** Tiles as the seed makes them. Generating them takes a while, so each world does it once. */
const untouched = new WeakMap<WorldState, Uint16Array>();

function untouchedTiles(world: WorldState): Uint16Array {
  let codes = untouched.get(world);
  if (!codes) {
    const fresh = generateWorld(world.preset, world.seed, world.width, world.height, world.terrain ?? DEFAULT_TERRAIN);
    codes = codesOf(fresh.tiles);
    untouched.set(world, codes);
  }
  return codes;
}

/** Walk the [value, length] runs older records are made of. */
function decodeRuns(runs: readonly number[], length: number, put: (i: number, value: number) => void): void {
  let i = 0;
  for (let r = 0; r + 1 < runs.length; r += 2) {
    for (let n = 0; n < runs[r + 1] && i < length; n++) put(i++, runs[r]);
  }
}

/**
 * Pass the ground through a coder: which tiles changed, and into what. Changes
 * come in patches, so each tile is judged by its neighbours to the west and
 * north; a change usually touches one of the four parts of a tile only.
 */
function codeGround(coder: Coder, width: number, before: Uint16Array, codes: Uint16Array): void {
  const parts = [[0, 4], [4, 4], [8, 4], [12, 2]] as const;
  const changed = freshOdds(4 * 64);
  const touched = parts.map(() => freshOdds(16));
  const value = parts.map(() => freshOdds(16 << 6));
  const differs = (i: number): number => (i >= 0 && codes[i] !== before[i] ? 1 : 0);
  for (let i = 0; i < codes.length; i++) {
    const near = differs(i - 1) | (differs(i - width) << 1);
    const was = before[i];
    if (coder.bit(changed, near * 64 + (TYPE_GROUP[was & 15] << 4) + ((was >> 8) & 15), codes[i] === was ? 0 : 1) === 0) {
      codes[i] = was;
      continue;
    }
    let code = 0;
    let seen = 0;
    parts.forEach(([shift, bits], n) => {
      const mask = (1 << bits) - 1;
      const old = (was >> shift) & mask;
      const now = (codes[i] >> shift) & mask;
      const west = i > 0 ? (codes[i - 1] >> shift) & mask : 0;
      const other = coder.bit(touched[n], seen, now === old ? 0 : 1);
      seen |= other << n;
      code |= (other === 0 ? old : codeBits(coder, value[n], west << 4, bits, now)) << shift;
    });
    codes[i] = code;
  }
}

/** Water, plain ground, or the rest: enough to tell where changes are likely. */
const TYPE_GROUP = TYPES.map((type) => (type === "grass" || type === "soil" ? 1 : type === "hills" || type === "sand" ? 2 : type.includes("ocean") ? 0 : 3));

/** Pass a map of owners through: each tile mostly belongs to whoever has the one beside or above it. */
function codeOwners(coder: Coder, width: number, owners: Uint32Array): void {
  const same = freshOdds(8);
  const other = new NumberModel();
  for (let i = 0; i < owners.length; i++) {
    const west = i > 0 ? owners[i - 1] : 0;
    const north = i >= width ? owners[i - width] : 0;
    const corner = i > width ? owners[i - width - 1] : 0;
    const context = (west === north ? 1 : 0) | (west === corner ? 2 : 0);
    if (coder.bit(same, context, owners[i] === west ? 0 : 1) === 0) owners[i] = west;
    else if (west !== north && coder.bit(same, 4 + (north === corner ? 1 : 0), owners[i] === north ? 0 : 1) === 0) owners[i] = north;
    else owners[i] = other.code(coder, owners[i]);
  }
}

function pack(run: (coder: Coder) => void): string {
  const writer = new CoderWriter();
  run(writer);
  return encodeBase64(writer.finish());
}

function encodeBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary);
}

function decodeBase64(encoded: string): Uint8Array {
  const binary = atob(encoded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

// ------------------------------------------------------------- columns ---

/**
 * How a field is stored: a number says how many steps make one unit (2 keeps
 * halves), `id` stores the difference to the row above, `flag` a yes or no,
 * `word` an index into a list of the words in use.
 */
type Field = number | "id" | "flag" | "word";
type Fields = Record<string, Field>;
type Row = Record<string, unknown>;

/** `home` is the place of the town in the list of towns, one up; places count from there. */
const UNIT_FIELDS: Fields = {
  id: "id", kind: "word", role: "word", sex: "word", house: "word", name: "word",
  home: 1, realm: 1, partyId: 1, east: 2, south: 2, facing: 1, health: 20,
  weaponTier: 1, armorTier: 1, age: 1, lifespan: 0.5, kills: 1, traits: "word", favorite: "flag", hero: "flag",
  satiety: 0.1, energy: 0.1, mood: 0.1, social: 0.1, sick: 0.5, carryType: "word", carryAmount: 1,
  onBoat: "flag", boatId: 1,
};
const MOOD_FIELDS = ["satiety", "energy", "mood", "social", "lifespan"];

const BUILDING_FIELDS: Fields = {
  id: "id", kind: "word", race: "word", home: 1, realm: 1, east: 1, south: 1, level: 1, maxHp: 1, damage: 1, progress: 50,
};

function toColumns(rows: readonly Row[], fields: Fields): JsonValue {
  const words: Record<string, string[]> = {};
  const data = pack((coder) => {
    for (const [key, field] of Object.entries(fields)) {
      const model = new NumberModel();
      const list: string[] = [];
      const seen = new Map<string, number>();
      let above = 0;
      for (const row of rows) {
        let value: number;
        if (field === "word") {
          const word = String(row[key] ?? "");
          let at = seen.get(word);
          if (at === undefined) {
            seen.set(word, (at = list.length));
            list.push(word);
          }
          value = at;
        } else if (field === "id") {
          value = (row[key] as number) - above;
          above = row[key] as number;
        } else value = field === "flag" ? (row[key] ? 1 : 0) : Math.round((row[key] as number) * field);
        model.code(coder, value);
      }
      if (field === "word") words[key] = list;
    }
  });
  return { count: rows.length, fields: Object.keys(fields), words, data };
}

function fromColumns(saved: unknown, fields: Fields): Row[] {
  const { count, fields: stored, words, data } = saved as { count: number; fields: string[]; words: Record<string, string[]>; data: string };
  const rows: Row[] = Array.from({ length: count }, () => ({}));
  const coder = new CoderReader(decodeBase64(data));
  for (const key of stored) {
    const field = fields[key];
    const model = new NumberModel();
    let above = 0;
    for (const row of rows) {
      const value = model.code(coder, 0);
      if (field === "word") row[key] = words[key][value] ?? "";
      else if (field === "id") row[key] = above += value;
      else if (field === "flag") row[key] = value === 1;
      else row[key] = value / field;
    }
  }
  return rows;
}

/** Where a thing stands, told from its town: small numbers, and the realm goes without saying. */
function fromTown(world: WorldState, towns: Map<number, number>, it: { cityId?: number; kingdomId: number }, x: number, y: number): Row {
  const home = towns.get(it.cityId ?? 0) ?? 0;
  const town = home > 0 ? world.cities[home - 1] : null;
  return { home, realm: it.kingdomId - (town?.kingdomId ?? 0), east: x - (town?.tx ?? 0), south: y - (town?.ty ?? 0) };
}

/** The reverse of `fromTown`, for rows read back. */
function toPlace(cities: readonly Row[], row: Row): Row {
  const town = cities[num(row.home) - 1];
  const x = num(row.east) + num(town?.tx);
  const y = num(row.south) + num(town?.ty);
  return { ...row, cityId: num(town?.id), kingdomId: num(row.realm) + num(town?.kingdomId), x, y, tx: x, ty: y };
}

/** Plain data with numbers cut to two decimals. */
function plain(value: unknown): JsonValue {
  return JSON.parse(
    JSON.stringify(value, (_key, v: unknown) => (typeof v === "number" ? Math.round(v * 100) / 100 : v)),
  ) as JsonValue;
}

// -------------------------------------------------------------- saving ---

/** Relations as short rows; the factors behind an opinion are judged anew, only old deeds are kept. */
type RelationRow = [other: number, opinion: number, status: string, truce: number, trades: number, memory: number];

function relationRows(kingdom: Kingdom): RelationRow[] {
  return Object.entries(kingdom.relations).map(([other, r]) => [
    Number(other), r.opinion, r.status, r.truceUntilYear, r.tradeCount,
    r.factors.find((f) => f.label === "memory")?.delta ?? 0,
  ]);
}

/**
 * Build the record in steps. The first copies everything that moves, so the
 * world may run on while the later ones do the slow coding.
 */
function* recordSteps(world: WorldState, detail: SaveDetail): Generator<void, ActivityState> {
  const { tiles, width } = world;
  const before = untouchedTiles(world);
  const codes = codesOf(tiles);
  if (detail === 3) {
    const FLORA_BITS = 15 << 8;
    codes.forEach((code, i) => {
      if (tiles[i].kingdomId === 0 && (code | FLORA_BITS) === (before[i] | FLORA_BITS)) codes[i] = before[i];
    });
  }
  const townOf = layer(new Uint32Array(tiles.length), tiles, (tile) => tile.cityId ?? 0);
  const realmOf = layer(new Uint32Array(tiles.length), tiles, (tile) => tile.kingdomId);
  const towns = new Map(world.cities.map((city, i) => [city.id, i + 1]));

  const people = world.units.filter((u) => u.hp > 0).sort((a, b) => a.id - b.id);
  const unitFields = { ...UNIT_FIELDS };
  if (detail >= 2) for (const key of MOOD_FIELDS) delete unitFields[key];
  const notable = (u: Unit): boolean => u.hero || u.favorite || u.role === "king";
  const units = people.map((u) => ({
    ...u,
    ...fromTown(world, towns, u, u.x, u.y),
    name: detail === 0 || notable(u) ? u.name : "",
    house: detail === 0 || notable(u) ? u.house : "",
    health: u.hp / Math.max(1, u.maxHp),
    traits: u.traits.join(" "),
  }));
  const buildings = world.buildings.filter((b) => b.hp > 0).sort((a, b) => a.id - b.id)
    .map((b) => ({ ...b, ...fromTown(world, towns, b, b.tx, b.ty), damage: b.maxHp - b.hp }));
  const events = world.events.filter((event) => detail < 2 || event.weight > 1);

  const record: Record<string, JsonValue> = {
    v: SAVE_VERSION,
    seed: world.seed,
    preset: world.preset,
    width: world.width,
    height: world.height,
    terrain: plain(world.terrain ?? DEFAULT_TERRAIN),
    wildlife: world.wildlife !== false,
    time: world.time,
    year: world.year,
    month: world.month,
    totalDeaths: world.totalDeaths,
    totalExplosions: world.totalExplosions,
    nextId: world.nextId,
    weather: plain(world.weather),
    omen: plain(world.omen),
    story: plain(world.story),
    kingdoms: plain(world.kingdoms.map((k) => ({ ...k, relations: relationRows(k) }))),
    cities: plain(world.cities),
    alliances: plain(world.alliances),
    wars: plain(world.activeWars),
    parties: plain(world.parties),
    boats: plain(world.boats),
    caravans: plain(world.caravans),
    events: plain(events),
  };
  yield;
  record.ground = pack((coder) => codeGround(coder, width, before, codes));
  yield;
  record.towns = pack((coder) => codeOwners(coder, width, townOf));
  record.realms = pack((coder) => codeOwners(coder, width, realmOf));
  yield;
  record.units = toColumns(units, unitFields);
  record.buildings = toColumns(buildings, BUILDING_FIELDS);
  return record;
}

export function serializeWorld(world: WorldState, detail: SaveDetail = 0): ActivityState {
  const steps = recordSteps(world, detail);
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}

/** The packed record the host stores: one gzipped base64 blob. */
export interface PackedSave {
  v: number;
  blob: string;
}

export async function packSave(save: ActivityState): Promise<PackedSave> {
  const stream = new Blob([JSON.stringify(save)]).stream().pipeThrough(new CompressionStream("gzip"));
  const buffer = await new Response(stream).arrayBuffer();
  return { v: SAVE_VERSION, blob: encodeBase64(new Uint8Array(buffer)) };
}

export interface PackOptions {
  limit?: number;
  /** Called between the steps of the work; the game waits for its next frame here. */
  pause?: () => Promise<void>;
}

/** Pack a world with as much detail as the host has room for. */
export async function packWorld(world: WorldState, { limit = BLOB_LIMIT, pause }: PackOptions = {}): Promise<PackedSave> {
  for (const detail of [0, 1, 2, 3] as const) {
    const steps = recordSteps(world, detail);
    let step = steps.next();
    while (!step.done) {
      if (pause) await pause();
      step = steps.next();
    }
    const packed = await packSave(step.value);
    if (packed.blob.length <= limit || detail === 3) return packed;
  }
  throw new Error("unreachable");
}

export async function unpackSave(packed: PackedSave | ActivityState | null): Promise<ActivityState | null> {
  if (!packed || typeof packed.blob !== "string" || typeof packed.v !== "number") return null;
  try {
    const bytes = decodeBase64(packed.blob);
    const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream("gzip"));
    const text = await new Response(stream).text();
    return JSON.parse(text) as ActivityState;
  } catch {
    return null;
  }
}

// ------------------------------------------------------------- loading ---

/**
 * Lay saved values over a complete object. Only fields the object has, of the
 * type it has them in, are taken: a record from another version or a damaged
 * one can never leave a hole in the shape the simulation counts on.
 */
function overlay<T extends object>(base: T, saved: Row): T {
  const target = base as Row;
  for (const key of Object.keys(target)) {
    const value = saved[key];
    if (typeof value !== typeof target[key] || value === null || target[key] === null) continue;
    if (Array.isArray(value) !== Array.isArray(target[key])) continue;
    if (typeof value === "number" && !Number.isFinite(value)) continue;
    target[key] = value;
  }
  return base;
}

const rowsOf = (value: unknown): Row[] =>
  Array.isArray(value) ? value.filter((row): row is Row => typeof row === "object" && row !== null) : [];
const num = (value: unknown, fallback = 0): number => (typeof value === "number" && Number.isFinite(value) ? value : fallback);
const isRace = (value: unknown): value is RaceType =>
  value === "humans" || value === "elves" || value === "dwarves" || value === "orcs";

/** Bring a v1 or v2 record to the names v3 uses; missing values fill in while loading. */
function migrate(save: ActivityState): Row {
  const old = save as unknown as Row;
  return {
    ...old,
    units: rowsOf(old.units).map((u) => ({
      ...u,
      name: /^Unit \d+$/.test(String(u.name ?? "")) ? "" : u.name,
      house: u.familyName ?? "",
      health: num(u.hp, 1) / Math.max(1, num(u.maxHp, 1)),
      traits: Array.isArray(u.traits) ? u.traits.join(" ") : "",
      carryType: u.carryType ?? "",
      onBoat: false,
      ashore: u.onBoat === true,
    })),
    kingdoms: rowsOf(old.kingdoms).map((k) => ({
      ...k,
      relations: Object.entries((k.relations ?? {}) as Record<string, Row>).map(([other, r]) => [
        Number(other), num(r.opinion), r.status ?? "neutral", num(r.truceUntilYear), num(r.tradeCount), 0,
      ]),
    })),
    // Ships and caravans steered by other rules; new ones set out soon enough.
    boats: [],
    caravans: [],
    parties: [],
    events: rowsOf(old.events).map((e) => ({ ...e, key: "", args: {}, x: -1, y: -1, weight: 2 })),
  };
}

function loadTiles(world: WorldState, save: Row): void {
  const { tiles, width } = world;
  const before = untouchedTiles(world);
  const codes = new Uint16Array(before.length);
  codeGround(new CoderReader(decodeBase64(save.ground as string)), width, before, codes);
  const towns = new Uint32Array(tiles.length);
  codeOwners(new CoderReader(decodeBase64(save.towns as string)), width, towns);
  const realms = new Uint32Array(tiles.length);
  codeOwners(new CoderReader(decodeBase64(save.realms as string)), width, realms);
  tiles.forEach((tile, i) => {
    if (codes[i] !== before[i]) codeTile(tile, codes[i]);
    tile.cityId = towns[i] || undefined;
    tile.kingdomId = realms[i];
  });
}

/** v1 and v2: [start, length] runs of changed tiles, and owners as [id + 1, length] runs. */
function loadOldTiles(world: WorldState, save: Row): void {
  const { tiles } = world;
  const bytes = decodeBase64(save.changedValues as string);
  const values = new Uint16Array(bytes.buffer, 0, bytes.byteLength >> 1);
  const runs = save.changedRuns as number[];
  let next = 0;
  for (let r = 0; r + 1 < runs.length; r += 2) {
    for (let i = runs[r]; i < runs[r] + runs[r + 1] && i < tiles.length && next < values.length; i++) codeTile(tiles[i], values[next++]);
  }
  decodeRuns(save.kingdomRuns as number[], tiles.length, (i, id) => {
    tiles[i].kingdomId = Math.max(0, id - 1);
  });
  decodeRuns(save.cityRuns as number[], tiles.length, (i, id) => {
    tiles[i].cityId = id > 1 ? id - 1 : undefined;
  });
}

function loadKingdom(world: WorldState, row: Row, slot: number): Kingdom {
  const relations: Record<number, DiplomaticRelation> = {};
  for (const [other, opinion, status, truce, trades, memory] of (Array.isArray(row.relations) ? row.relations : []) as RelationRow[]) {
    relations[other] = {
      opinion,
      status: status as RelationStatus,
      truceUntilYear: truce,
      tradeCount: trades,
      factors: memory === 0 ? [] : [{ label: "memory", delta: memory }],
    };
  }
  const known = (id: unknown): id is TechId => typeof id === "string" && id in TECH_MAP;
  const kingdom = overlay<Kingdom>(
    {
      id: 0, name: "", race: "humans", color: "rgba(59, 130, 246, 0.25)", borderColor: "#60a5fa", slot,
      capitalX: 0, capitalY: 0, capitalCityId: 0, kingId: 0, house: "", reign: 1, crownedAt: world.time,
      food: 45, wood: 34, stone: 14, gold: 8, population: 0, soldiers: 0, tileCount: 0, wars: [],
      foundedYear: world.year, bannerSeed: 0, era: 1, researchedTechs: ["gathering"], activeTech: null,
      researchProgress: 0, priorityTech: null, researchRate: 0.3, allianceId: null, diplomacyTrait: "diplomatic",
      relations: {}, warExhaustion: 0, warCooldown: 60, colonyCooldown: 45, musterAt: 0, famine: 0, parentKingdomId: 0,
    },
    row,
  );
  kingdom.relations = relations;
  kingdom.slot = slot;
  kingdom.researchedTechs = kingdom.researchedTechs.filter(known);
  if (kingdom.researchedTechs.length === 0) kingdom.researchedTechs = ["gathering"];
  kingdom.activeTech = known(row.activeTech) ? row.activeTech : null;
  kingdom.priorityTech = known(row.priorityTech) ? row.priorityTech : null;
  kingdom.allianceId = typeof row.allianceId === "number" ? row.allianceId : null;
  return kingdom;
}

function loadCity(world: WorldState, row: Row): City {
  const city = overlay<City>(
    {
      id: 0, name: "", kingdomId: 0, race: "humans", tx: 0, ty: 0, isCapital: false, loyalty: 80,
      foundedYear: world.year, population: 0, housing: 0, tileCount: 0, radius: 0, growth: 0, buildTimer: 3,
      unrest: 0, plague: 0, festival: 0, alarmAt: -99, quay: -1, quaySea: -1, captureProgress: 0, capturingKingdomId: 0,
    },
    row,
  );
  if (city.radius === 0) city.radius = Math.max(6, Math.sqrt(city.tileCount / Math.PI));
  return city;
}

function loadBuilding(row: Row): Building {
  const plan = PLANS[row.kind as Building["kind"]];
  const building = overlay<Building>(
    {
      id: 0, kind: "house", race: "humans", kingdomId: 0, cityId: 0, tx: 0, ty: 0,
      hp: plan.hp, maxHp: plan.hp, level: 1, hitFlash: 0, progress: 1, timer: 0,
    },
    row,
  );
  if (row.damage !== undefined) building.hp = building.maxHp - num(row.damage);
  building.hp = Math.max(1, building.hp);
  building.hitFlash = 0;
  return building;
}

function loadUnit(row: Row): Unit {
  const u = blankUnit(num(row.id), row.kind as CreatureKind, num(row.x), num(row.y));
  const { hp: _hp, maxHp: _maxHp, damage: _damage, speed: _speed, ...rest } = row;
  overlay(u, { ...rest, traits: String(row.traits ?? "").split(" ").filter(Boolean) });
  u.px = u.x;
  u.py = u.y;
  u.lifespan = num(row.lifespan) || u.lifespan;
  u.carryType = row.carryType ? (row.carryType as Unit["carryType"]) : null;
  u.hitFlash = 0;
  applyStats(u);
  u.hp = Math.max(1, Math.round(u.maxHp * Math.min(1, num(row.health, 1))));
  return u;
}

const blankParty = (): Party => ({
  id: 0, kind: "army", state: "camp", name: "", kingdomId: 0, side: 0, captainId: 0, x: 0, y: 0, px: 0, py: 0,
  dirX: 1, dirY: 0, homeCityId: 0, goalCityId: 0, goalX: 0, goalY: 0, fieldKey: 0, size: 0, strength: 0, morale: 80,
  timer: 0, age: 0, thinkAt: 0,
});
const blankBoat = (): Boat => ({
  id: 0, kingdomId: 0, race: "humans", kind: "fishing", state: "docked", x: 0, y: 0, px: 0, py: 0, vx: 0, vy: 0, hp: 40,
  cityId: 0, targetCityId: 0, partyId: 0, goalX: 0, goalY: 0, fieldKey: 0, passengerIds: [], cargo: 0, timer: 0,
});
const blankCaravan = (): Caravan => ({
  id: 0, kingdomId: 0, race: "humans", originCityId: 0, targetCityId: 0, x: 0, y: 0, px: 0, py: 0, facing: 1,
  walkPhase: 0, returning: false, gold: 0, hp: 40, age: 0, stuck: 0,
});
const blankWar = (world: WorldState): WarRecord => ({
  id: 0, name: "", kind: "conquest", startedYear: world.year, startedAt: world.time, lastBlowAt: world.time,
  attackers: [], defenders: [], attackerCasualties: 0, defenderCasualties: 0, goalCityId: 0,
  attackerScore: 0, defenderScore: 0, warExhaustion: 0,
});

/** Actors of the record, complete and free of references to things that are gone. */
function loadActors(world: WorldState, save: Row, legacy: boolean): void {
  world.kingdoms = rowsOf(save.kingdoms).filter((k) => isRace(k.race)).slice(0, MAX_KINGDOMS)
    .map((k, i) => loadKingdom(world, k, legacy ? i + 1 : num(k.slot, i + 1)));
  const realms = new Map(world.kingdoms.map((k) => [k.id, k]));
  world.cities = rowsOf(save.cities).map((c) => loadCity(world, c)).filter((c) => realms.has(c.kingdomId));
  if (legacy) for (const k of world.kingdoms) foundMissingCapital(world, k);
  const cities = new Map(world.cities.map((c) => [c.id, c]));

  const towns = rowsOf(save.cities);
  const read = (saved: unknown, fields: Fields): Row[] =>
    legacy ? rowsOf(saved) : fromColumns(saved, fields).map((row) => toPlace(towns, row));
  world.buildings = read(save.buildings, BUILDING_FIELDS)
    .filter((b) => String(b.kind) in PLANS).map(loadBuilding).filter((b) => realms.has(b.kingdomId));
  for (const b of world.buildings) if (!cities.has(b.cityId ?? 0)) b.cityId = closestCity(world, b)?.id ?? 0;

  world.parties = rowsOf(save.parties).map((p) => overlay(blankParty(), p));
  for (const p of world.parties) p.thinkAt = 0;
  world.boats = rowsOf(save.boats).map((b) => overlay(blankBoat(), b));
  world.caravans = rowsOf(save.caravans).map((c) => overlay(blankCaravan(), c));
  world.alliances = rowsOf(save.alliances) as unknown as WorldState["alliances"];
  world.activeWars = rowsOf(save.wars).map((w) => overlay(blankWar(world), w));
  world.events = rowsOf(save.events) as unknown as WorldEventLog[];

  const rows = read(save.units, UNIT_FIELDS);
  const boats = new Set(world.boats.map((b) => b.id));
  world.units = [];
  for (const row of rows) {
    if (!(String(row.kind) in BREEDS)) continue;
    const u = loadUnit(row);
    // The old rules let people grow older than anyone does now.
    if (legacy) u.age = Math.min(u.age, u.lifespan * 0.7);
    if (!realms.has(u.kingdomId)) u.kingdomId = 0;
    if (!cities.has(u.cityId)) u.cityId = u.kingdomId ? closestCity(world, { kingdomId: u.kingdomId, tx: u.x, ty: u.y })?.id ?? 0 : 0;
    if (row.ashore === true || (u.onBoat && !boats.has(u.boatId))) goAshore(world, u);
    world.units.push(u);
  }

  for (const k of world.kingdoms) {
    const own = world.cities.filter((c) => c.kingdomId === k.id);
    const capital = cities.get(k.capitalCityId) ?? own.find((c) => c.isCapital) ?? own[0];
    k.capitalCityId = capital?.id ?? 0;
    if (!world.units.some((u) => u.id === k.kingId)) k.kingId = 0;
  }
}

/** The first releases knew no towns: the campfire of the realm becomes its capital. */
function foundMissingCapital(world: WorldState, k: Kingdom): void {
  if (world.cities.some((c) => c.kingdomId === k.id)) return;
  const id = Math.max(world.nextId, ...world.cities.map((c) => c.id + 1));
  world.nextId = id + 1;
  world.cities.push(loadCity(world, {
    id, name: k.name, kingdomId: k.id, race: k.race, tx: k.capitalX, ty: k.capitalY, isCapital: true, loyalty: 95,
    foundedYear: k.foundedYear, tileCount: k.tileCount,
  }));
  for (const tile of world.tiles) if (tile.kingdomId === k.id) tile.cityId = id;
}

function closestCity(world: WorldState, from: { kingdomId: number; tx: number; ty: number }): City | null {
  let best: City | null = null;
  let nearest = Infinity;
  for (const city of world.cities) {
    const d = (city.tx - from.tx) ** 2 + (city.ty - from.ty) ** 2;
    if (city.kingdomId !== from.kingdomId || d >= nearest) continue;
    best = city;
    nearest = d;
  }
  return best;
}

/** Sailors of a boat the save does not carry would wait for it forever: set them down on the nearest shore. */
function goAshore(world: WorldState, u: Unit): void {
  u.onBoat = false;
  u.boatId = 0;
  const cx = Math.floor(u.x);
  const cy = Math.floor(u.y);
  for (let r = 0; r < Math.max(world.width, world.height); r++) {
    for (let y = Math.max(1, cy - r); y <= Math.min(world.height - 2, cy + r); y++) {
      const edge = y === cy - r || y === cy + r;
      for (let x = cx - r; x <= cx + r; x += edge || r === 0 ? 1 : 2 * r) {
        if (x < 1 || x >= world.width - 1 || !isWalkableLand(world.tiles[y * world.width + x].type)) continue;
        u.x = u.px = x + 0.5;
        u.y = u.py = y + 0.5;
        return;
      }
    }
  }
}

/** The next free id: the saved counter, never below one in use. */
function nextFreeId(world: WorldState, saved: unknown): number {
  let next = Math.max(world.nextId, num(saved));
  const lists: { id: number }[][] = [
    world.units, world.buildings, world.kingdoms, world.cities, world.parties, world.boats, world.caravans,
    world.alliances, world.activeWars, world.events, world.clouds,
  ];
  for (const list of lists) for (const item of list) if (item.id >= next) next = item.id + 1;
  return next;
}

/** Things only a running simulation can fill in: sides, harbors, names left out of a lean record. */
function settleIn(world: WorldState): void {
  dropSim(world);
  const sim = simOf(world);
  world.units.forEach((u, i) => {
    enlist(sim, u, u.kingdomId, u.cityId);
    const party = sim.parties.get(u.partyId);
    if (party) u.side = party.side;
    else u.partyId = 0;
    // Everyone thinks again within the first second, but not in the same tick.
    u.thinkAt = sim.tick + (i % Math.round(0.8 / TICK));
    if (!isRace(u.kind)) return;
    if (!u.name) u.name = personName(sim, u.kind, u.sex);
    if (!u.house) u.house = houseName(sim, u.kind);
  });
  for (const k of world.kingdoms) if (!k.house) k.house = sim.units.get(k.kingId)?.house || houseName(sim, k.race);
  for (const city of world.cities) if (city.quay < 0) findQuay(sim, city);
  // The next use starts from the finished world.
  dropSim(world);
}

/** The world a record was made over, with the record applied; null if it is not one of ours. */
export function restoreWorld(save: ActivityState): WorldState | null {
  if (!READABLE_VERSIONS.includes(save.v) || typeof save.seed !== "number" || typeof save.preset !== "string") return null;
  const legacy = save.v !== SAVE_VERSION;
  const world = generateWorld(
    save.preset as WorldState["preset"],
    save.seed,
    num(save.width, WORLD_WIDTH),
    num(save.height, WORLD_HEIGHT),
    { ...DEFAULT_TERRAIN, ...((save.terrain as Partial<TerrainOptions> | undefined) ?? {}) },
  );
  untouched.set(world, codesOf(world.tiles));
  try {
    const record = legacy ? migrate(save) : (save as unknown as Row);
    if (legacy) loadOldTiles(world, record);
    else loadTiles(world, record);
    overlay(
      world,
      Object.fromEntries(["time", "year", "month", "totalDeaths", "totalExplosions"].map((key) => [key, record[key]])),
    );
    world.wildlife = record.wildlife !== false;
    overlay(world.weather, (record.weather ?? {}) as Row);
    const omen = (record.omen ?? {}) as Row;
    overlay(world.omen, omen);
    world.omen.id = (omen.id as WorldState["omen"]["id"]) ?? null;
    world.omen.last = (omen.last as WorldState["omen"]["last"]) ?? null;
    overlay(world.story, (record.story ?? {}) as Row);
    world.nextId = Math.max(world.nextId, num(record.nextId));
    loadActors(world, record, legacy);
    world.nextId = nextFreeId(world, record.nextId);
    settleIn(world);
  } catch (error) {
    console.error("[pixel-deity] the saved world could not be read", error);
    return null;
  }
  return world;
}
