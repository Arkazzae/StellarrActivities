/**
 * World persistence.
 *
 * The host stores progress in a 64 KB frame, so a save is a diff, not a
 * snapshot: the world regenerates from its seed, and the record only carries
 * what the player and the simulation changed — packed per-tile values behind
 * run-length compressed indices, the kingdom and city ownership layers as
 * runs, and the living actors as JSON. The whole record gzips through
 * `CompressionStream` and travels as one base64 blob.
 *
 * Cosmetic unit fields (names, genes, activity labels) drop out when the
 * record runs long; the simulation re-derives them, the interface falls back
 * to creature labels plus the unit id.
 */

import type { ActivityState, JsonValue } from "@stellarr/sdk";
import type { BiomeType, FloraType, GlobalWeatherState, TerrainOptions, TileType, Unit, WorldState } from "../game/types.ts";
import { DEFAULT_TERRAIN, WORLD_HEIGHT, WORLD_WIDTH } from "../game/types.ts";
import { generateWorld } from "../game/worldGen.ts";

/** v2 adds the map size, terrain options and wildlife flag; v1 records are the classic size. */
const SAVE_VERSION = 2;
const READABLE_VERSIONS = new Set([1, 2]);
/** Raw JSON over this drops cosmetic unit fields before packing. */
const COMPACT_THRESHOLD_BYTES = 120 * 1024;

const TYPE_CODE: Record<string, number> = {
  deep_ocean: 0, close_ocean: 1, shallow_water: 2, sand: 3, soil: 4, grass: 5,
  hills: 6, mountain: 7, snow_peak: 8, lava: 9, scorched: 10,
};
const TYPE_VALUE = Object.keys(TYPE_CODE);
const BIOME_CODE: Record<string, number> = {
  none: 0, grassland: 1, savanna: 2, jungle: 3, snow: 4, corrupted: 5, infernal: 6,
};
const BIOME_VALUE = Object.keys(BIOME_CODE);
const FLORA_CODE: Record<string, number> = {
  none: 0, sapling: 1, oak: 2, pine: 3, snow_pine: 4, palm: 5, acacia: 6, corrupted_tree: 7,
  infernal_tree: 8, bush: 9, stone_ore: 10, gold_ore: 11, tnt: 12, volcano: 13, farm: 14, road: 15,
};
const FLORA_VALUE = Object.keys(FLORA_CODE);

/** type | biome | flora | road packed into one 14-bit number. */
function tileCode(tile: WorldState["tiles"][number]): number {
  return (
    (TYPE_CODE[tile.type] ?? 0) |
    ((BIOME_CODE[tile.biome] ?? 0) << 4) |
    ((FLORA_CODE[tile.flora] ?? 0) << 8) |
    ((tile.road ?? 0) << 12)
  );
}

function codeTile(tile: WorldState["tiles"][number], code: number): void {
  tile.type = TYPE_VALUE[code & 15] as TileType;
  tile.biome = BIOME_VALUE[(code >> 4) & 15] as BiomeType;
  tile.flora = FLORA_VALUE[(code >> 8) & 15] as FloraType;
  tile.road = (code >> 12) & 15;
}

/** [start, length] runs of changed tiles in row-major order. */
function runEncodeChanged(grid: Uint8Array): number[] {
  const runs: number[] = [];
  let start = -1;
  for (let i = 0; i < grid.length; i++) {
    if (grid[i] === 1) {
      if (start < 0) start = i;
    } else if (start >= 0) {
      runs.push(start, i - start);
      start = -1;
    }
  }
  if (start >= 0) runs.push(start, grid.length - start);
  return runs;
}

/** [value, runLength] runs over a full grid, row-major. */
function runEncodeValues(values: Uint32Array): number[] {
  const runs: number[] = [];
  let current = values[0] ?? 0;
  let length = 0;
  for (let i = 0; i < values.length; i++) {
    if (values[i] === current) {
      length++;
    } else {
      runs.push(current, length);
      current = values[i];
      length = 1;
    }
  }
  runs.push(current, length);
  return runs;
}

function runDecodeValues(runs: number[], target: Uint32Array): void {
  let index = 0;
  for (let i = 0; i + 1 < runs.length; i += 2) {
    const value = runs[i];
    const length = runs[i + 1];
    for (let n = 0; n < length && index < target.length; n++) target[index++] = value;
  }
}

function encodeBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function decodeBase64(encoded: string): Uint8Array {
  const binary = atob(encoded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function cloneJson<T>(value: T): JsonValue {
  return JSON.parse(JSON.stringify(value)) as JsonValue;
}

/** Units trimmed of cosmetic fields when the record runs long. */
function compactUnits(units: Unit[]): JsonValue {
  return cloneJson(
    units.map((unit) => ({
      id: unit.id,
      kind: unit.kind,
      role: unit.role,
      kingdomId: unit.kingdomId,
      x: unit.x,
      y: unit.y,
      vx: unit.vx,
      vy: unit.vy,
      hp: unit.hp,
      maxHp: unit.maxHp,
      damage: unit.damage,
      speed: unit.speed,
      age: unit.age,
      kills: unit.kills,
      traits: unit.traits,
      facing: unit.facing,
      walkPhase: unit.walkPhase,
      attackCooldown: unit.attackCooldown,
      hitFlash: unit.hitFlash,
      koTimer: unit.koTimer,
      targetX: unit.targetX,
      targetY: unit.targetY,
      aiTimer: unit.aiTimer,
      favorite: unit.favorite,
      onBoat: unit.onBoat,
      boatId: unit.boatId ?? null,
      altitude: unit.altitude,
      breathTimer: unit.breathTimer,
      carryType: unit.carryType ?? null,
      carryAmount: unit.carryAmount ?? 0,
      workTimer: unit.workTimer ?? 0,
      weaponTier: unit.weaponTier ?? 0,
      armorTier: unit.armorTier ?? 0,
      satiety: unit.satiety ?? 100,
      energy: unit.energy ?? 100,
      mood: unit.mood ?? 100,
      social: unit.social ?? 100,
    })),
  );
}

/**
 * Serialize a live world against its own seed: only changed tiles, the
 * ownership layers and the actors travel. Cosmetic unit fields drop out once
 * the record would approach the host budget.
 */
export function serializeWorld(world: WorldState): ActivityState {
  const fresh = generateWorld(world.preset, world.seed, world.width, world.height, world.terrain ?? DEFAULT_TERRAIN);
  const count = world.width * world.height;
  const grid = new Uint8Array(count);
  const values: number[] = [];
  for (let i = 0; i < count; i++) {
    const tile = world.tiles[i];
    const origin = fresh.tiles[i];
    if (tileCode(tile) === tileCode(origin)) continue;
    grid[i] = 1;
    values.push(tileCode(tile));
  }
  const kingdom = new Uint32Array(count);
  const city = new Uint32Array(count);
  for (let i = 0; i < count; i++) {
    kingdom[i] = world.tiles[i].kingdomId + 1;
    city[i] = (world.tiles[i].cityId ?? 0) + 1;
  }

  const inner: Record<string, JsonValue> = {
    v: SAVE_VERSION,
    seed: world.seed,
    preset: world.preset,
    width: world.width,
    height: world.height,
    terrain: cloneJson(world.terrain ?? DEFAULT_TERRAIN),
    wildlife: world.wildlife !== false,
    time: world.time,
    year: world.year,
    month: world.month,
    totalDeaths: world.totalDeaths,
    totalExplosions: world.totalExplosions,
    weather: cloneJson(world.weather ?? null),
    changedRuns: runEncodeChanged(grid),
    changedValues: encodeBase64(new Uint8Array(new Uint16Array(values).buffer)),
    kingdomRuns: runEncodeValues(kingdom),
    cityRuns: runEncodeValues(city),
    units: cloneJson(world.units),
    buildings: cloneJson(world.buildings),
    kingdoms: cloneJson(world.kingdoms),
    cities: cloneJson(world.cities ?? []),
    alliances: cloneJson(world.alliances ?? []),
    wars: cloneJson(world.activeWars ?? []),
  };
  if (JSON.stringify(inner).length > COMPACT_THRESHOLD_BYTES) {
    inner.units = compactUnits(world.units);
  }
  return inner as unknown as ActivityState;
}

/** The packed record the host stores: one gzipped base64 blob. */
export interface PackedSave {
  v: number;
  blob: string;
}

export async function packSave(save: ActivityState): Promise<PackedSave> {
  const json = JSON.stringify(save);
  const stream = new Blob([json]).stream().pipeThrough(new CompressionStream("gzip"));
  const buffer = await new Response(stream).arrayBuffer();
  return { v: SAVE_VERSION, blob: encodeBase64(new Uint8Array(buffer)) };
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

/**
 * Restore a save record over a freshly generated world of the same seed and
 * shape. Returns false when the record does not match (version, seed, preset).
 */
export function applyWorldSave(world: WorldState, save: ActivityState): boolean {
  if (
    !READABLE_VERSIONS.has(save.v as number) ||
    save.seed !== world.seed ||
    save.preset !== world.preset ||
    (save.width ?? WORLD_WIDTH) !== world.width ||
    (save.height ?? WORLD_HEIGHT) !== world.height
  ) {
    return false;
  }
  const count = world.width * world.height;
  try {
    const runs = save.changedRuns as number[];
    const bytes = decodeBase64(save.changedValues as string);
    const values = new Uint16Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 2));
    let valueIndex = 0;
    for (let i = 0; i + 1 < runs.length; i += 2) {
      const start = runs[i];
      const length = runs[i + 1];
      for (let n = 0; n < length; n++) {
        const index = start + n;
        if (index < count && valueIndex < values.length) {
          codeTile(world.tiles[index], values[valueIndex++]);
        }
      }
    }
    const kingdom = new Uint32Array(count);
    const city = new Uint32Array(count);
    runDecodeValues(save.kingdomRuns as number[], kingdom);
    runDecodeValues(save.cityRuns as number[], city);
    for (let i = 0; i < count; i++) {
      const tile = world.tiles[i];
      tile.kingdomId = kingdom[i] === 0 ? 0 : kingdom[i] - 1;
      const cityId = city[i] === 0 ? 0 : city[i] - 1;
      tile.cityId = cityId === 0 ? undefined : cityId;
    }
  } catch {
    return false;
  }
  world.time = (save.time as number) ?? world.time;
  world.year = (save.year as number) ?? world.year;
  world.month = (save.month as number) ?? world.month;
  world.totalDeaths = (save.totalDeaths as number) ?? world.totalDeaths;
  world.totalExplosions = (save.totalExplosions as number) ?? world.totalExplosions;
  world.weather = (save.weather as GlobalWeatherState | null) ?? undefined;
  world.wildlife = save.wildlife !== false;
  const restoredUnits = (save.units as unknown as Unit[]) ?? world.units;
  // Compact saves drop unit names; the interface falls back to the id.
  world.units = restoredUnits.map((unit) => (unit.name ? unit : { ...unit, name: `Unit ${unit.id}` }));
  world.buildings = (save.buildings as unknown as WorldState["buildings"]) ?? world.buildings;
  world.kingdoms = (save.kingdoms as unknown as WorldState["kingdoms"]) ?? world.kingdoms;
  world.cities = (save.cities as unknown as WorldState["cities"]) ?? world.cities;
  world.alliances = (save.alliances as unknown as WorldState["alliances"]) ?? world.alliances;
  world.activeWars = (save.wars as unknown as WorldState["activeWars"]) ?? world.activeWars;
  world.terrainDirty = true;
  world.floraDirty = true;
  world.bordersDirty = true;
  return true;
}

/** A brand-new world for a seed and shape, used before any save is applied. */
export function freshWorld(
  preset: WorldState["preset"],
  seed: number,
  width = WORLD_WIDTH,
  height = WORLD_HEIGHT,
  terrain: TerrainOptions = DEFAULT_TERRAIN,
): WorldState {
  return generateWorld(preset, seed, width, height, terrain);
}

/** The world a save record was made over (v1 records are the classic size), with the record applied; null if it does not fit. */
export function restoreWorld(save: ActivityState): WorldState | null {
  if (!READABLE_VERSIONS.has(save.v as number) || typeof save.seed !== "number" || typeof save.preset !== "string") {
    return null;
  }
  const width = typeof save.width === "number" ? save.width : WORLD_WIDTH;
  const height = typeof save.height === "number" ? save.height : WORLD_HEIGHT;
  const terrain = { ...DEFAULT_TERRAIN, ...((save.terrain as Partial<TerrainOptions> | undefined) ?? {}) };
  const world = freshWorld(save.preset as WorldState["preset"], save.seed, width, height, terrain);
  return applyWorldSave(world, save) ? world : null;
}