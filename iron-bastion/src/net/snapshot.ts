/**
 * Match snapshots: the resync and late-join payload. Tiles and fog travel as
 * run-length encoded streams, the living actors as JSON, the whole record
 * gzips through CompressionStream and rides as one base64 blob inside the
 * host's message frame.
 */

import type { ActivityState } from "@stellarr/sdk";

import type { GameEngine } from "../game/engine.ts";
import type {
  BaseTurret,
  ExplosiveBarrel,
  Faction,
  FactionBase,
  MortarStrike,
  PoiPoint,
  PowerUpPickup,
  TileType,
  UnitTank,
} from "../game/types.ts";
import type { WeatherState } from "../game/weather.ts";

const SNAPSHOT_VERSION = 1;

/** [start, length, code] runs over a value grid, row-major. */
function runEncode(grid: ArrayLike<number>, values: number[]): number[] {
  const runs: number[] = [];
  let start = -1;
  let current = -1;
  for (let i = 0; i < grid.length; i++) {
    const code = values.indexOf(grid[i]);
    const value = code < 0 ? values[0] : code;
    if (value !== current) {
      if (start >= 0) runs.push(start, i - start, current);
      start = i;
      current = value;
    }
  }
  if (start >= 0) runs.push(start, grid.length - start, current);
  return runs;
}

export interface MatchSnapshotRecord {
  v: number;
  mode: string;
  sectorIndex: number;
  simTime: number;
  rng: number;
  gridCols: number;
  gridRows: number;
  tiles: Array<{ type: number; hp: number }>;
  fog: number[];
  fogOpacityBuckets: number[];
  units: UnitTank[];
  mortars: MortarStrike[];
  pickups: PowerUpPickup[];
  barrels: ExplosiveBarrel[];
  bases: Record<Faction, FactionBase>;
  turrets: BaseTurret[];
  pois: PoiPoint[];
  weather: WeatherState;
  scores: Record<Faction, number>;
  player: Record<string, number | string | boolean>;
}

const TILE_VALUES = [0, 1, 2, 3, 4, 5, 6];

export function serializeSnapshot(engine: GameEngine): MatchSnapshotRecord {
  const tiles = engine.tiles.map((cell) => ({
    type: TILE_VALUES[cell.type] ?? 0,
    hp: cell.hp,
  }));
  const player = {} as Record<string, number | string | boolean>;
  const p = engine.player as unknown as Record<string, number | string | boolean>;
  for (const key of Object.keys(p)) {
    const value = p[key];
    if (typeof value === "number" || typeof value === "string" || typeof value === "boolean") {
      player[key] = value;
    }
  }
  return {
    v: SNAPSHOT_VERSION,
    mode: engine.mode,
    sectorIndex: engine.sectorIndex,
    simTime: engine.simTime,
    rng: engine.rngCursor(),
    gridCols: engine.gridCols,
    gridRows: engine.gridRows,
    tiles,
    fog: runEncode(engine.fogGrid, [0, 1, 2]),
    fogOpacityBuckets: runEncode(
      Uint8Array.from(engine.fogOpacity, (v) => Math.max(0, Math.min(31, Math.round(v * 32)))),
      Array.from({ length: 32 }, (_, i) => i),
    ),
    units: engine.units.map((u) => ({ ...u })),
    mortars: engine.mortars.map((m) => ({ ...m })),
    pickups: engine.pickups.map((item) => ({ ...item })),
    barrels: engine.barrels.map((b) => ({ ...b })),
    bases: { ...engine.bases },
    turrets: engine.turrets.map((t) => ({ ...t })),
    pois: engine.pois.map((poi) => ({ ...poi })),
    weather: { ...engine.weather },
    scores: { ...engine.factionScores },
    player,
  };
}

export function applySnapshotRecord(engine: GameEngine, record: MatchSnapshotRecord): void {
  if (record.v !== SNAPSHOT_VERSION) return;
  engine.mode = record.mode as GameEngine["mode"];
  engine.sectorIndex = record.sectorIndex;
  engine.simTime = record.simTime;
  engine.restoreRng(record.rng);
  engine.gridCols = record.gridCols;
  engine.gridRows = record.gridRows;
  engine.tiles = record.tiles.map((cell) => ({
    type: (TILE_VALUES[cell.type] ?? 0) as TileType,
    hp: cell.hp,
    maxHp: cell.type === 1 || cell.type === 2 ? Math.max(1, cell.hp) : 0,
  }));
  const fogLen = record.gridCols * record.gridRows;
  engine.fogGrid = Uint8Array.from(decodeFogRuns(record.fog, fogLen));
  engine.fogOpacity = Float32Array.from(
    decodeFogRuns(record.fogOpacityBuckets, fogLen),
    (bucket) => bucket / 32,
  );
  engine.units = record.units;
  engine.mortars = record.mortars;
  engine.pickups = record.pickups;
  engine.barrels = record.barrels;
  engine.bases = record.bases;
  engine.turrets = record.turrets;
  engine.pois = record.pois;
  engine.weather = record.weather;
  engine.factionScores = record.scores;
  const p = engine.player as unknown as Record<string, number | string | boolean>;
  for (const [key, value] of Object.entries(record.player)) {
    p[key] = value;
  }
}

/** Runs carry [start, length, code]; decode back to a value grid. */
function decodeFogRuns(runs: number[], length: number): number[] {
  const out = new Array<number>(length).fill(0);
  for (let i = 0; i + 2 < runs.length; i += 3) {
    const start = runs[i];
    const len = runs[i + 1];
    const code = runs[i + 2];
    for (let j = start; j < start + len && j < length; j++) out[j] = code;
  }
  return out;
}

async function gzipBase64(text: string): Promise<string> {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"));
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  // btoa/atob exist in browsers and in Node alike.
  return btoa(binary);
}

async function base64Gzip(blob: string): Promise<string> {
  const bytes = Uint8Array.from(atob(blob), (c) => c.charCodeAt(0));
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  return await new Response(stream).text();
}

/** Pack the record into the host's single base64 message blob. */
export async function packSnapshot(engine: GameEngine): Promise<ActivityState> {
  const record = serializeSnapshot(engine);
  return { blob: await gzipBase64(JSON.stringify(record)) } as unknown as ActivityState;
}

/** Unpack a blob and rebuild the engine state from it. */
export async function unpackSnapshot(engine: GameEngine, state: ActivityState | null): Promise<boolean> {
  if (!state || typeof state.blob !== "string") return false;
  try {
    const record = JSON.parse(await base64Gzip(state.blob)) as MatchSnapshotRecord;
    applySnapshotRecord(engine, record);
    return true;
  } catch {
    return false;
  }
}
