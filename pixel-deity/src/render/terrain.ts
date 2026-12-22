/**
 * The ground: tile art, plant shadows and the colours of the realms, painted on
 * the CPU and uploaded as small rectangles.
 *
 * The simulation reports every tile it changes, so nothing here ever compares
 * the whole map with what was drawn before. A changed tile is painted again
 * with its four neighbours, whose contours and dithering depend on it; plant
 * shadows and borders follow the same rule on textures of their own.
 */

import type { BiomeType, FloraType, TileData, TileType, WorldState } from "../game/types.ts";
import { isWaterTile } from "../game/worldGen.ts";
import type { Sim } from "../sim/sim.ts";
import { hexRgb, type Rgb } from "./colors.ts";

export const TERRAIN_PX = 8; // high-detail pixel art per tile
export const BORDER_PX = 4; // territory overlay resolution per tile
/** Pixel row of a tile where the shadow of what stands on it begins. */
const SHADOW_ROW = 6;

const PAL: Record<string, Rgb> = {
  deepOceanA: hexRgb("#19498f"),
  deepOceanB: hexRgb("#1d529e"),
  deepOceanDark: hexRgb("#153f7d"),
  closeOceanA: hexRgb("#246dc2"),
  closeOceanB: hexRgb("#2c7ad1"),
  shallowA: hexRgb("#3fa8e0"),
  shallowB: hexRgb("#4db9eb"),
  shallowShelf: hexRgb("#3294cc"),
  coralPink: hexRgb("#e879a8"),
  coralTeal: hexRgb("#2bb8ad"),
  seaKelp: hexRgb("#247a6e"),
  lilyPad: hexRgb("#4ca630"),
  lilyPadHi: hexRgb("#8ee04c"),
  lilyFlower: hexRgb("#f9a8d4"),
  foam: hexRgb("#ccf2ff"),
  foamBright: hexRgb("#ffffff"),
  sandA: hexRgb("#f5da8c"),
  sandB: hexRgb("#e8c770"),
  sandEdge: hexRgb("#d4ac54"),
  sandPebble: hexRgb("#c29848"),
  starfish: hexRgb("#f97316"),
  driftwood: hexRgb("#8f603a"),
  soilA: hexRgb("#a87a4e"),
  soilB: hexRgb("#966940"),
  scorchedA: hexRgb("#3d3431"),
  scorchedB: hexRgb("#2e2624"),
  grassA: hexRgb("#64b53e"),
  grassB: hexRgb("#58a334"),
  grassTuft: hexRgb("#82d952"),
  grassEdge: hexRgb("#498f29"),
  shroomRed: hexRgb("#ef4444"),
  shroomStem: hexRgb("#f5e6c8"),
  savannaA: hexRgb("#d4b84a"),
  savannaB: hexRgb("#c2a53c"),
  savannaTuft: hexRgb("#e8cf6b"),
  jungleA: hexRgb("#2b8a3b"),
  jungleB: hexRgb("#217330"),
  jungleTuft: hexRgb("#44b352"),
  snowA: hexRgb("#e8f4fa"),
  snowB: hexRgb("#d3e5f0"),
  snowIce: hexRgb("#9ad4f5"),
  snowSpark: hexRgb("#ffffff"),
  corruptA: hexRgb("#5e4973"),
  corruptB: hexRgb("#4d3b61"),
  corruptWisp: hexRgb("#866aa6"),
  corruptSpore: hexRgb("#c084fc"),
  infernalA: hexRgb("#8f2e24"),
  infernalB: hexRgb("#752219"),
  infernalGlow: hexRgb("#ed6426"),
  hillsA: hexRgb("#87928d"),
  hillsB: hexRgb("#798582"),
  hillsHi: hexRgb("#a8b3ad"),
  hillsMoss: hexRgb("#5ea63a"),
  hillsMossHi: hexRgb("#7fd14f"),
  hillsShade: hexRgb("#596369"),
  hillsCliffDark: hexRgb("#434b52"),
  hillsCliffEdge: hexRgb("#2c323a"),
  mtnA: hexRgb("#555b68"),
  mtnB: hexRgb("#4a505d"),
  mtnHi: hexRgb("#6f7685"),
  mtnCrest: hexRgb("#858d9e"),
  mtnShade: hexRgb("#373c47"),
  mtnCliffDark: hexRgb("#292d38"),
  mtnCliffEdge: hexRgb("#1c2029"),
  peakA: hexRgb("#d6e2ed"),
  peakB: hexRgb("#bdcde0"),
  peakIce: hexRgb("#9cb2c9"),
  peakShade: hexRgb("#69778a"),
  lavaA: hexRgb("#ff5714"),
  lavaB: hexRgb("#ff9f1c"),
  lavaCore: hexRgb("#ffe854"),
  farmSoil: hexRgb("#875b34"),
  farmWheat: hexRgb("#e8bd3a"),
  farmWheatHi: hexRgb("#fae06b"),
  farmFence: hexRgb("#6e4422"),
  farmFenceHi: hexRgb("#9e683a"),
  roadA: hexRgb("#d1c7b0"),
  roadB: hexRgb("#b5aa92"),
  roadJoint: hexRgb("#7d735e"),
  roadCurb: hexRgb("#918670"),
  roadMoss: hexRgb("#5ea63a"),
  dirtPathA: hexRgb("#c9a46d"),
  dirtPathB: hexRgb("#b08952"),
  dirtPathEdge: hexRgb("#8f6b3c"),
  flowerYellow: hexRgb("#fef08a"),
  flowerPink: hexRgb("#f9a8d4"),
  flowerWhite: hexRgb("#ffffff"),
  flowerBlue: hexRgb("#93c5fd"),
};

const TILE_TYPES: readonly TileType[] = [
  "deep_ocean", "close_ocean", "shallow_water", "sand", "soil", "grass",
  "hills", "mountain", "snow_peak", "lava", "scorched",
];
const BIOMES: readonly BiomeType[] = ["none", "grassland", "savanna", "jungle", "snow", "corrupted", "infernal"];
const TILE_CODE = new Map(TILE_TYPES.map((t, i) => [t, i]));
const BIOME_CODE = new Map(BIOMES.map((b, i) => [b, i]));

/** Second level of a road: paved. */
const COBBLE = 2;

/** An upload rectangle in pixels of the layer it belongs to. */
export interface UploadRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Lists of tiles the effect passes animate, so they never walk the whole map. */
export interface GroundPoints {
  /** Sparse open water, and what it is: 0 deep, 1 close, 2 shallow. */
  waves: number[];
  waveKinds: number[];
  /** Shallows beside land, and the side the land is on: 0 north, 1 south, 2 west, 3 east. */
  foam: number[];
  foamEdges: number[];
  lava: number[];
  farms: number[];
  /** A few trees that shed leaves and a few snowfields that glitter. */
  leaves: number[];
  frost: number[];
}

/** The parts of a plant the ground art depends on: fields, the roots of leafy trees, anything else, nothing. */
function rootClass(flora: FloraType): number {
  if (flora === "none") return 0;
  if (flora === "farm") return 1;
  if (flora === "oak" || flora === "pine") return 2;
  return 3;
}

function roadLevel(tile: TileData): number {
  return tile.road ?? 0;
}

/** Merge tiles into runs along rows, closing small gaps so uploads stay few. */
export function tileRuns(tiles: Iterable<number>, width: number, px: number): UploadRect[] {
  const rows = new Map<number, number[]>();
  for (const i of tiles) {
    const row = Math.floor(i / width);
    const list = rows.get(row);
    if (list) list.push(i % width);
    else rows.set(row, [i % width]);
  }
  const rects: UploadRect[] = [];
  for (const [row, columns] of rows) {
    columns.sort((a, b) => a - b);
    let from = columns[0];
    let to = from;
    const close = (): void => {
      rects.push({ x: from * px, y: row * px, width: (to - from + 1) * px, height: px });
    };
    for (const column of columns) {
      if (column - to > 12) {
        close();
        from = column;
      }
      to = column;
    }
    close();
  }
  return rects;
}

/** The tiles themselves and the four beside each, whose edges depend on them. */
function withNeighbours(tiles: readonly number[], width: number, height: number, into: Set<number>): void {
  for (const i of tiles) {
    const x = i % width;
    into.add(i);
    if (x > 0) into.add(i - 1);
    if (x < width - 1) into.add(i + 1);
    if (i >= width) into.add(i - width);
    if (i < width * (height - 1)) into.add(i + width);
  }
}

export class TerrainLayer {
  readonly width: number;
  readonly height: number;
  /** Tight RGBA8 tile art, `width*TERRAIN_PX` × `height*TERRAIN_PX`. */
  readonly pixels: Uint8Array;
  /** Flat shadows at the foot of every plant and rock, same dimensions. */
  readonly shadows: Uint8Array;
  points: GroundPoints = { waves: [], waveKinds: [], foam: [], foamEdges: [], lava: [], farms: [], leaves: [], frost: [] };

  private readonly looks: Uint32Array;
  private readonly bufW: number;
  /** Tiles waiting to be painted again. */
  private readonly stale = new Set<number>();
  private pointsStale = false;
  private pointsAt = -1e9;
  private sim!: Sim;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.bufW = width * TERRAIN_PX;
    this.pixels = new Uint8Array(this.bufW * height * TERRAIN_PX * 4);
    this.shadows = new Uint8Array(this.pixels.length);
    this.looks = new Uint32Array(width * height);
  }

  /** Paint the whole world: a new one, or one just restored. */
  paintAll(sim: Sim): void {
    this.sim = sim;
    this.stale.clear();
    this.shadows.fill(0);
    for (let i = 0; i < sim.n; i++) {
      this.looks[i] = this.look(i);
      this.paintTile(sim.world, i);
      this.castShadow(i);
    }
    this.collectPoints();
  }

  /** Take in changed tiles: those whose ground looks different wait for `paintStale`. */
  note(sim: Sim, changed: readonly number[]): void {
    this.sim = sim;
    const moved: number[] = [];
    for (const i of changed) {
      const look = this.look(i);
      if (look === this.looks[i]) continue;
      this.looks[i] = look;
      moved.push(i);
    }
    if (moved.length > 0) withNeighbours(moved, this.width, this.height, this.stale);
    this.pointsStale = true;
  }

  /** Paint up to `budget` waiting tiles and return what to upload. */
  paintStale(budget: number): UploadRect[] {
    if (this.stale.size === 0) return [];
    const painted: number[] = [];
    for (const i of this.stale) {
      this.stale.delete(i);
      this.paintTile(this.sim.world, i);
      painted.push(i);
      if (painted.length >= budget) break;
    }
    return tileRuns(painted, this.width, TERRAIN_PX);
  }

  /** Cast the shadows of changed tiles again; wide ones reach over their neighbours. */
  refreshShadows(changed: readonly number[]): UploadRect[] {
    const cleared = new Set<number>();
    const casting = new Set<number>();
    for (const i of changed) {
      const row = i - (i % this.width);
      const x = i % this.width;
      for (let c = Math.max(0, x - 2); c <= Math.min(this.width - 1, x + 2); c++) cleared.add(row + c);
      for (let c = Math.max(0, x - 4); c <= Math.min(this.width - 1, x + 4); c++) casting.add(row + c);
    }
    for (const i of cleared) {
      const left = (i % this.width) * TERRAIN_PX;
      const top = Math.floor(i / this.width) * TERRAIN_PX;
      for (let y = top + SHADOW_ROW; y < top + TERRAIN_PX; y++) {
        const from = (y * this.bufW + left) * 4;
        this.shadows.fill(0, from, from + TERRAIN_PX * 4);
      }
    }
    for (const i of casting) this.castShadow(i);
    return tileRuns(casting, this.width, TERRAIN_PX);
  }

  /** Bring the lists of animated tiles up to date, at most twice a second. */
  refreshPoints(now: number): void {
    if (!this.pointsStale || now - this.pointsAt < 500) return;
    this.pointsAt = now;
    this.collectPoints();
  }

  /** Everything about a tile its ground art depends on, packed into a number. */
  private look(i: number): number {
    const tile = this.sim.world.tiles[i];
    return (
      TILE_CODE.get(tile.type)! |
      (BIOME_CODE.get(tile.biome)! << 4) |
      (rootClass(tile.flora) << 8) |
      ((tile.variant & 255) << 12) |
      ((roadLevel(tile) & 3) << 20) |
      ((this.sim.site[i] !== 0 ? 1 : 0) << 22)
    );
  }

  /** A soft dark slab at the foot of a plant, rock or crater. */
  private castShadow(i: number): void {
    const tile = this.sim.world.tiles[i];
    if (tile.flora === "none" || tile.flora === "farm") return;
    const wide = tile.flora === "volcano" ? 15 : tile.flora === "sapling" || tile.flora === "bush" ? 5 : tile.flora === "tnt" ? 6 : 8;
    const x0 = Math.round((i % this.width + 0.5) * TERRAIN_PX - wide / 2);
    const y0 = Math.floor(i / this.width) * TERRAIN_PX + SHADOW_ROW;
    for (let y = y0; y < y0 + TERRAIN_PX - SHADOW_ROW; y++) {
      for (let x = Math.max(0, x0); x < Math.min(this.bufW, x0 + wide); x++) {
        const o = (y * this.bufW + x) * 4;
        this.shadows[o] = 12;
        this.shadows[o + 1] = 22;
        this.shadows[o + 2] = 16;
        this.shadows[o + 3] = 77;
      }
    }
  }

  private collectPoints(): void {
    this.pointsStale = false;
    const { width, height } = this;
    const { tiles } = this.sim.world;
    const points: GroundPoints = { waves: [], waveKinds: [], foam: [], foamEdges: [], lava: [], farms: [], leaves: [], frost: [] };
    const dry = (i: number): boolean => !isWaterTile(tiles[i].type);
    for (let i = 0; i < tiles.length; i++) {
      const tile = tiles[i];
      const tx = i % width;
      const ty = (i / width) | 0;
      switch (tile.type) {
        case "lava":
          points.lava.push(i);
          continue;
        case "shallow_water": {
          const edge = ty > 0 && dry(i - width) ? 0 : ty < height - 1 && dry(i + width) ? 1 : tx > 0 && dry(i - 1) ? 2 : tx < width - 1 && dry(i + 1) ? 3 : -1;
          if (edge >= 0) {
            if (((tx + ty) & 1) === 0) {
              points.foam.push(i);
              points.foamEdges.push(edge);
            }
            continue;
          }
          break;
        }
        case "deep_ocean":
        case "close_ocean":
          break;
        default:
          if (tile.flora === "farm") points.farms.push(i);
          else if ((tile.flora === "oak" || tile.flora === "pine" || tile.flora === "acacia") && ((tx * 11 + ty * 17) & 31) === 0) points.leaves.push(i);
          else if ((tile.type === "snow_peak" || tile.biome === "snow") && ((tx * 13 + ty * 19) & 15) === 0) points.frost.push(i);
          continue;
      }
      if (((tx * 7 + ty * 13) & 31) === 0) {
        points.waves.push(i);
        points.waveKinds.push(tile.type === "deep_ocean" ? 0 : tile.type === "close_ocean" ? 1 : 2);
      }
    }
    this.points = points;
  }

  /** Which sides a street continues to: roads and doorsteps, as bits N 1, E 2, S 4, W 8. */
  private streetMask(i: number): number {
    const { sim, width } = this;
    const joins = (n: number): boolean => roadLevel(sim.world.tiles[n]) > 0 || sim.site[n] !== 0;
    const x = i % width;
    let mask = 0;
    if (i >= width && joins(i - width)) mask |= 1;
    if (x < width - 1 && joins(i + 1)) mask |= 2;
    if (i < sim.n - width && joins(i + width)) mask |= 4;
    if (x > 0 && joins(i - 1)) mask |= 8;
    return mask;
  }

  private paintTile(world: WorldState, idx: number): void {
    const { width, height, tiles } = world;
    const tx = idx % width;
    const ty = (idx / width) | 0;
    const tile = tiles[idx];
    const { a, b, accent } = pickTileBaseColors(tile);

    const nTile = ty > 0 ? tiles[idx - width] : null;
    const sTile = ty < height - 1 ? tiles[idx + width] : null;
    const wTile = tx > 0 ? tiles[idx - 1] : null;
    const eTile = tx < width - 1 ? tiles[idx + 1] : null;

    const northWater = nTile !== null && isWaterTile(nTile.type);
    const southWater = sTile !== null && isWaterTile(sTile.type);
    const westWater = wTile !== null && isWaterTile(wTile.type);
    const eastWater = eTile !== null && isWaterTile(eTile.type);

    const northLand = nTile !== null && !isWaterTile(nTile.type);
    const southLand = sTile !== null && !isWaterTile(sTile.type);
    const westLand = wTile !== null && !isWaterTile(wTile.type);
    const eastLand = eTile !== null && !isWaterTile(eTile.type);

    const northSand = nTile !== null && nTile.type === "sand";
    const southSand = sTile !== null && sTile.type === "sand";
    const westSand = wTile !== null && wTile.type === "sand";
    const eastSand = eTile !== null && eTile.type === "sand";

    const waterRank = (t: TileData | null): number => {
      if (!t) return 0;
      if (t.type === "deep_ocean") return 0;
      if (t.type === "close_ocean") return 1;
      if (t.type === "shallow_water") return 2;
      return 3;
    };
    const curWRank = waterRank(tile);
    const nDeeper = curWRank <= 2 && waterRank(nTile) < curWRank;
    const sDeeper = curWRank <= 2 && waterRank(sTile) < curWRank;
    const wDeeper = curWRank <= 2 && waterRank(wTile) < curWRank;
    const eDeeper = curWRank <= 2 && waterRank(eTile) < curWRank;

    const elevOf = (t: TileData | null): number => {
      if (!t) return 0;
      if (t.type === "snow_peak") return 3;
      if (t.type === "mountain") return 2;
      if (t.type === "hills") return 1;
      return 0;
    };
    const curElev = elevOf(tile);
    const isElevated = curElev > 0;
    const northLower = isElevated && elevOf(nTile) < curElev;
    const southLower = isElevated && elevOf(sTile) < curElev;
    const westLower = isElevated && elevOf(wTile) < curElev;
    const eastLower = isElevated && elevOf(eTile) < curElev;
    const northHigher = !isElevated && elevOf(nTile) > 0;
    const nSnowPeak = tile.type === "mountain" && nTile?.type === "snow_peak";
    const sSnowPeak = tile.type === "mountain" && sTile?.type === "snow_peak";
    const wSnowPeak = tile.type === "mountain" && wTile?.type === "snow_peak";
    const eSnowPeak = tile.type === "mountain" && eTile?.type === "snow_peak";
    const hasShelteredLily =
      tile.type === "shallow_water" &&
      !nDeeper &&
      !sDeeper &&
      !wDeeper &&
      !eDeeper &&
      ((nTile?.type === "grass" && (nTile.biome === "grassland" || nTile.biome === "jungle")) ||
        (sTile?.type === "grass" && (sTile.biome === "grassland" || sTile.biome === "jungle")) ||
        (wTile?.type === "grass" && (wTile.biome === "grassland" || wTile.biome === "jungle")) ||
        (eTile?.type === "grass" && (eTile.biome === "grassland" || eTile.biome === "jungle"))) &&
      tile.variant > 234;
    const lowerFallbackColor: Rgb =
      tile.type === "snow_peak"
        ? PAL.mtnA!
        : tile.type === "mountain"
        ? PAL.hillsA!
        : nTile && !isElevated
        ? pickTileBaseColors(nTile).a
        : sTile && !isElevated
        ? pickTileBaseColors(sTile).a
        : PAL.grassA!;

    // Soft biome-to-biome neighbour colour for organic dithered transitions.
    const nBiomeRgb =
      tile.type === "grass" && nTile && nTile.type === "grass" && nTile.biome !== tile.biome
        ? pickTileBaseColors(nTile).a
        : null;
    const sBiomeRgb =
      tile.type === "grass" && sTile && sTile.type === "grass" && sTile.biome !== tile.biome
        ? pickTileBaseColors(sTile).a
        : null;
    const wBiomeRgb =
      tile.type === "grass" && wTile && wTile.type === "grass" && wTile.biome !== tile.biome
        ? pickTileBaseColors(wTile).a
        : null;
    const eBiomeRgb =
      tile.type === "grass" && eTile && eTile.type === "grass" && eTile.biome !== tile.biome
        ? pickTileBaseColors(eTile).a
        : null;

    const basePx = tx * TERRAIN_PX;
    const basePy = ty * TERRAIN_PX;

    // Deterministic micro-flower, toadstool mushroom, reef & farm-edge lookups.
    const hasFlower =
      tile.type === "grass" &&
      tile.flora === "none" &&
      (tile.biome === "grassland" || tile.biome === "jungle") &&
      tile.variant > 206;
    const flowerX = 2 + (tile.variant & 3);
    const flowerY = 2 + ((tile.variant >> 2) & 3);
    const flowerColor =
      tile.variant > 246
        ? PAL.flowerPink!
        : tile.variant > 234
        ? PAL.flowerWhite!
        : tile.variant > 220
        ? PAL.flowerYellow!
        : PAL.flowerBlue!;
    const nearTree =
      (nTile && (nTile.flora === "oak" || nTile.flora === "pine")) ||
      (sTile && (sTile.flora === "oak" || sTile.flora === "pine")) ||
      (wTile && (wTile.flora === "oak" || wTile.flora === "pine")) ||
      (eTile && (eTile.flora === "oak" || eTile.flora === "pine"));
    const hasToadstool =
      tile.type === "grass" &&
      tile.flora === "none" &&
      (tile.biome === "grassland" || tile.biome === "jungle") &&
      nearTree &&
      tile.variant >= 186 &&
      tile.variant <= 205;
    const hasCoralReef =
      tile.type === "shallow_water" &&
      !northLand &&
      !southLand &&
      !westLand &&
      !eastLand &&
      tile.variant > 230;
    const farmN = tile.flora === "farm" && nTile?.flora !== "farm";
    const farmS = tile.flora === "farm" && sTile?.flora !== "farm";
    const farmW = tile.flora === "farm" && wTile?.flora !== "farm";
    const farmE = tile.flora === "farm" && eTile?.flora !== "farm";
    const road = roadLevel(tile);
    const roadMask = road > 0 ? this.streetMask(idx) : 0;
    const rN = (roadMask & 1) !== 0;
    const rE = (roadMask & 2) !== 0;
    const rS = (roadMask & 4) !== 0;
    const rW = (roadMask & 8) !== 0;

    const data = this.pixels;
    for (let sy = 0; sy < TERRAIN_PX; sy++) {
      for (let sx = 0; sx < TERRAIN_PX; sx++) {
        const hash = (tile.variant + sx * 37 + sy * 73) & 255;
        let rgb: Rgb = (hash & 3) === 0 ? b : a;

        if (tile.flora === "farm") {
          // Tilled golden wheat with crisp wooden fence edge posts & furrows.
          const fenceCorner =
            ((farmN && sy === 0) || (farmS && sy === TERRAIN_PX - 1)) &&
            (sx === 0 || sx === TERRAIN_PX - 1 || sx === 4);
          const fenceSide =
            ((farmW && sx === 0) || (farmE && sx === TERRAIN_PX - 1)) &&
            (sy === 0 || sy === 3 || sy === 6);
          if (fenceCorner || fenceSide) {
            rgb = sy % 2 === 0 ? PAL.farmFenceHi! : PAL.farmFence!;
          } else if (sy === 0 || sy === 4) {
            rgb = PAL.farmSoil!;
          } else if (sy === 1 || sy === 5) {
            rgb = (sx + tx) % 2 === 0 ? PAL.farmWheatHi! : PAL.farmWheat!;
          } else {
            rgb = (sx + sy) % 3 === 0 ? PAL.farmWheatHi! : PAL.farmWheat!;
          }
        } else if (road > 0) {
          // Auto-tiled 4-connected street bed with directional arms.
          const inCore = sx >= 2 && sx <= 5 && sy >= 2 && sy <= 5;
          const inNorth = rN && sx >= 2 && sx <= 5 && sy < 2;
          const inSouth = rS && sx >= 2 && sx <= 5 && sy > 5;
          const inWest = rW && sy >= 2 && sy <= 5 && sx < 2;
          const inEast = rE && sy >= 2 && sy <= 5 && sx > 5;
          const onRoadSurface = inCore || inNorth || inSouth || inWest || inEast;

          const onShoulder =
            !onRoadSurface &&
            ((sx >= 1 && sx <= 6 && sy >= 1 && sy <= 6) ||
              (rN && sx >= 1 && sx <= 6 && sy < 2) ||
              (rS && sx >= 1 && sx <= 6 && sy > 5) ||
              (rW && sy >= 1 && sy <= 6 && sx < 2) ||
              (rE && sy >= 1 && sy <= 6 && sx > 5));

          if (onRoadSurface) {
            if (road >= COBBLE) {
              // Medieval cobblestone paving with recessed mortar joints.
              const joint =
                (sy === 3 || sy === 6) && ((sx + tx) & 1) === 0
                  ? true
                  : (sx === 3 && sy < 4) || (sx === 5 && sy >= 4);
              rgb = joint ? PAL.roadJoint! : ((sx + sy + tx + ty) & 1) === 0 ? PAL.roadA! : PAL.roadB!;
            } else {
              // Organic worn dirt village trail.
              rgb = hash > 185 ? PAL.dirtPathEdge! : ((sx + sy + tile.variant) & 1) === 0 ? PAL.dirtPathA! : PAL.dirtPathB!;
            }
          } else if (onShoulder) {
            if (road >= COBBLE) {
              rgb = (sx + sy + tile.variant) % 5 === 0 ? PAL.roadMoss! : PAL.roadCurb!;
            } else if (((sx + sy + tile.variant) & 1) === 0) {
              rgb = PAL.dirtPathEdge!;
            }
          }
        } else if (tile.type === "shallow_water" || tile.type === "close_ocean") {
          // Rounded water-depth contours, reefs & shore lily pads.
          const deeperCorner =
            (nDeeper && wDeeper && sx + sy < 3) ||
            (nDeeper && eDeeper && TERRAIN_PX - 1 - sx + sy < 3) ||
            (sDeeper && wDeeper && sx + (TERRAIN_PX - 1 - sy) < 3) ||
            (sDeeper && eDeeper && TERRAIN_PX - 1 - sx + (TERRAIN_PX - 1 - sy) < 3);
          const deeperEdgeDither =
            ((nDeeper && sy === 0) ||
              (sDeeper && sy === TERRAIN_PX - 1) ||
              (wDeeper && sx === 0) ||
              (eDeeper && sx === TERRAIN_PX - 1)) &&
            ((sx + sy + tx + ty) & 1) === 0;

          if (deeperCorner || deeperEdgeDither) {
            rgb = tile.type === "shallow_water" ? PAL.closeOceanB! : PAL.deepOceanB!;
          } else if (tile.type === "shallow_water") {
            const innerFoam =
              (northLand && sy === 0) ||
              (southLand && sy === TERRAIN_PX - 1) ||
              (westLand && sx === 0) ||
              (eastLand && sx === TERRAIN_PX - 1);
            const outerFoam =
              (northLand && sy === 1) ||
              (southLand && sy === TERRAIN_PX - 2) ||
              (westLand && sx === 1) ||
              (eastLand && sx === TERRAIN_PX - 2);
            const shelfBand =
              (nDeeper && sy <= 1) ||
              (sDeeper && sy >= TERRAIN_PX - 2) ||
              (wDeeper && sx <= 1) ||
              (eDeeper && sx >= TERRAIN_PX - 2);
            if (innerFoam) {
              rgb = (sx + sy + tile.variant) % 3 === 0 ? PAL.foamBright! : PAL.foam!;
            } else if (outerFoam && (sx + sy + tile.variant) % 2 === 0) {
              rgb = PAL.foam!;
            } else if (shelfBand) {
              rgb = PAL.shallowShelf!;
            } else if (hasShelteredLily && sx >= 2 && sx <= 5 && sy >= 3 && sy <= 5) {
              if (sx === 3 && sy === 3) {
                rgb = tile.variant > 246 ? PAL.lilyFlower! : PAL.lilyPadHi!;
              } else if (!(sx === 5 && sy === 4)) {
                rgb = sy === 3 ? PAL.lilyPadHi! : PAL.lilyPad!;
              }
            } else if (hasCoralReef && sx >= 2 && sx <= 5 && sy >= 2 && sy <= 5 && ((sx + sy + tile.variant) & 1) === 0) {
              rgb =
                tile.variant > 247
                  ? PAL.coralPink!
                  : tile.variant > 238
                  ? PAL.coralTeal!
                  : PAL.seaKelp!;
            }
          }
        } else if (tile.type === "sand") {
          // Rounded beach corners, wet tide sand, starfish & driftwood.
          const cornerCut =
            (northWater && westWater && sx + sy < 3) ||
            (northWater && eastWater && TERRAIN_PX - 1 - sx + sy < 3) ||
            (southWater && westWater && sx + (TERRAIN_PX - 1 - sy) < 3) ||
            (southWater && eastWater && TERRAIN_PX - 1 - sx + (TERRAIN_PX - 1 - sy) < 3);

          if (cornerCut) {
            rgb = (sx + sy) % 2 === 0 ? PAL.foam! : PAL.shallowB!;
          } else if (
            (northWater && sy <= 1) ||
            (southWater && sy >= TERRAIN_PX - 2) ||
            (westWater && sx <= 1) ||
            (eastWater && sx >= TERRAIN_PX - 2)
          ) {
            rgb = PAL.sandEdge!;
          } else if (
            tile.variant > 249 &&
            ((sx === 4 && sy >= 3 && sy <= 5) || (sy === 4 && sx >= 3 && sx <= 5))
          ) {
            rgb = PAL.starfish!;
          } else if (tile.variant > 241 && tile.variant <= 249 && sx === 4 && sy === 4) {
            rgb = PAL.flowerWhite!;
          } else if (tile.variant >= 234 && tile.variant <= 240 && sy === 4 && sx >= 2 && sx <= 5) {
            rgb = PAL.driftwood!;
          } else if (hash > 236) {
            rgb = PAL.sandPebble!;
          }
        } else if (isElevated) {
          // Stepped tabletop elevation: hills, mountains and snow peaks.
          const cliffCornerCut =
            (northLower && westLower && sx + sy < 3) ||
            (northLower && eastLower && TERRAIN_PX - 1 - sx + sy < 3) ||
            (southLower && westLower && sx + (TERRAIN_PX - 1 - sy) < 3) ||
            (southLower && eastLower && TERRAIN_PX - 1 - sx + (TERRAIN_PX - 1 - sy) < 3);

          const worldX = tx * TERRAIN_PX + sx;
          const worldY = ty * TERRAIN_PX + sy;
          const fineRock = ((worldX * 5 + worldY * 9) ^ (worldX >> 2)) & 31;

          const snowFringe =
            tile.type === "mountain" &&
            ((nSnowPeak && sy <= 1 && ((worldX + sy) & 1) === 0) ||
              (sSnowPeak && sy >= TERRAIN_PX - 2 && ((worldX + sy) & 1) === 0) ||
              (wSnowPeak && sx <= 1 && ((worldY + sx) & 1) === 0) ||
              (eSnowPeak && sx >= TERRAIN_PX - 2 && ((worldY + sx) & 1) === 0));

          const hillNearGrass =
            tile.type === "hills" &&
            ((northLower && nTile?.type === "grass" && sy <= 1) ||
              (westLower && wTile?.type === "grass" && sx <= 1) ||
              (eastLower && eTile?.type === "grass" && sx >= TERRAIN_PX - 2));

          if (cliffCornerCut) {
            rgb = lowerFallbackColor;
          } else if (tile.type === "snow_peak") {
            if (southLower && sy === TERRAIN_PX - 1) {
              rgb = PAL.mtnCliffEdge!;
            } else if (southLower && sy >= TERRAIN_PX - 3) {
              rgb = (worldX + sy) % 3 === 0 ? PAL.mtnShade! : PAL.peakShade!;
            } else if (eastLower && sx >= TERRAIN_PX - 2) {
              rgb = sx === TERRAIN_PX - 1 ? PAL.mtnShade! : PAL.peakShade!;
            } else if ((northLower && sy === 0) || (westLower && sx === 0)) {
              rgb = (sx + sy) % 2 === 0 ? PAL.peakA! : PAL.peakIce!;
            } else if (fineRock > 26 || (hash < 32 && (sx + sy) % 2 === 0)) {
              rgb = PAL.peakShade!;
            } else if (fineRock > 20) {
              rgb = PAL.peakIce!;
            } else if (fineRock < 4) {
              rgb = PAL.peakA!;
            } else {
              rgb = (hash & 3) === 0 ? PAL.peakB! : PAL.peakA!;
            }
          } else if (southLower) {
            // Crisp 3px stepped cliff face along the southern drop-off.
            if (sy === TERRAIN_PX - 1) {
              rgb = tile.type === "hills" ? PAL.hillsCliffEdge! : PAL.mtnCliffEdge!;
            } else if (sy >= TERRAIN_PX - 3) {
              const notch = (worldX + sy) % 5 === 0;
              if (tile.type === "hills") {
                rgb = notch ? PAL.hillsCliffDark! : PAL.hillsShade!;
              } else {
                rgb = notch ? PAL.mtnCliffDark! : PAL.mtnShade!;
              }
            } else if (sy === TERRAIN_PX - 4) {
              rgb = tile.type === "hills" ? PAL.hillsHi! : PAL.mtnHi!;
            } else if (snowFringe) {
              rgb = PAL.peakIce!;
            }
          } else if (eastLower && sx >= TERRAIN_PX - 2) {
            if (sx === TERRAIN_PX - 1) {
              rgb = tile.type === "hills" ? PAL.hillsCliffEdge! : PAL.mtnCliffEdge!;
            } else {
              rgb = tile.type === "hills" ? PAL.hillsShade! : PAL.mtnShade!;
            }
          } else if (snowFringe) {
            rgb = (hash & 1) === 0 ? PAL.peakIce! : PAL.peakShade!;
          } else if ((northLower && sy <= 1) || (westLower && sx <= 1)) {
            if (hillNearGrass && ((sx + sy + tx) & 1) === 0) {
              rgb = sy === 0 || sx === 0 ? PAL.hillsMossHi! : PAL.hillsMoss!;
            } else {
              rgb = tile.type === "hills" ? PAL.hillsHi! : PAL.mtnHi!;
            }
          } else if (tile.type === "mountain") {
            if (fineRock < 2 && hash > 160) {
              rgb = PAL.mtnHi!;
            } else if (fineRock > 29 && hash < 110) {
              rgb = PAL.mtnShade!;
            }
          } else {
            if (
              tile.biome !== "snow" &&
              fineRock >= 13 &&
              fineRock <= 15 &&
              tile.variant > 135 &&
              ((sx + sy) & 1) === 0
            ) {
              rgb = (hash & 1) === 0 ? PAL.hillsMossHi! : PAL.hillsMoss!;
            } else if (tile.biome === "snow" && fineRock < 6) {
              rgb = PAL.snowB!;
            } else if (fineRock < 3 && hash > 135) {
              rgb = PAL.hillsHi!;
            } else if (fineRock > 28 && hash < 95) {
              rgb = PAL.hillsShade!;
            }
          }
        } else if (tile.type === "grass") {
          // Grass-to-sand edges, biome dithering, wildflowers & toadstools.
          const sandCorner =
            (northSand && westSand && sx + sy < 3) ||
            (northSand && eastSand && TERRAIN_PX - 1 - sx + sy < 3) ||
            (southSand && westSand && sx + (TERRAIN_PX - 1 - sy) < 3) ||
            (southSand && eastSand && TERRAIN_PX - 1 - sx + (TERRAIN_PX - 1 - sy) < 3);

          if (sandCorner) {
            rgb = PAL.sandA!;
          } else if (northHigher && (sy <= 1 || (sy === 2 && ((sx + tx) & 1) === 0))) {
            rgb = tile.biome === "grassland" ? PAL.grassEdge! : b;
          } else if (nBiomeRgb && sy <= 1 && ((sx + sy + tx) & 1) === 0) {
            rgb = nBiomeRgb;
          } else if (sBiomeRgb && sy >= TERRAIN_PX - 2 && ((sx + sy + tx) & 1) === 0) {
            rgb = sBiomeRgb;
          } else if (wBiomeRgb && sx <= 1 && ((sx + sy + ty) & 1) === 0) {
            rgb = wBiomeRgb;
          } else if (eBiomeRgb && sx >= TERRAIN_PX - 2 && ((sx + sy + ty) & 1) === 0) {
            rgb = eBiomeRgb;
          } else if (hasToadstool && ((sx >= 3 && sx <= 5 && sy === 3) || (sx === 4 && sy === 4))) {
            rgb = sy === 4 ? PAL.shroomStem! : sx === 4 ? PAL.flowerWhite! : PAL.shroomRed!;
          } else if (hasFlower && Math.abs(sx - flowerX) <= 1 && Math.abs(sy - flowerY) <= 1 && (sx === flowerX || sy === flowerY)) {
            rgb = sx === flowerX && sy === flowerY ? flowerColor : PAL.grassTuft!;
          } else if (tile.biome === "snow" && (tx * 5 + ty * 3 + sx) % 11 === 0 && sy === 4) {
            rgb = PAL.snowIce!;
          } else if (tile.biome === "corrupted" && tile.variant > 228 && sx === 4 && (sy === 3 || sy === 4)) {
            rgb = sy === 3 ? PAL.corruptSpore! : PAL.corruptWisp!;
          } else if (tile.biome === "infernal" && ((sx + sy + tile.variant) % 9 === 0 && hash > 180)) {
            rgb = PAL.lavaB!;
          } else if (hash > 224 || ((tile.variant & 7) === 0 && ((sx === 3 && sy === 4) || (sx === 4 && sy === 3)))) {
            rgb = accent;
          }
        } else if (tile.type === "lava") {
          if (hash > 215 || ((sx + sy + (tile.variant & 3)) % 5 === 0 && hash > 150)) {
            rgb = accent;
          }
        } else if (tile.type === "deep_ocean" && hash > 235) {
          rgb = PAL.deepOceanDark!;
        }

        const pIdx = ((basePy + sy) * this.bufW + (basePx + sx)) * 4;
        data[pIdx] = rgb[0];
        data[pIdx + 1] = rgb[1];
        data[pIdx + 2] = rgb[2];
        data[pIdx + 3] = 255;
      }
    }
  }
}

function pickTileBaseColors(tile: TileData): { a: Rgb; b: Rgb; accent: Rgb } {
  switch (tile.type) {
    case "deep_ocean":
      return { a: PAL.deepOceanA!, b: PAL.deepOceanB!, accent: PAL.deepOceanDark! };
    case "close_ocean":
      return { a: PAL.closeOceanA!, b: PAL.closeOceanB!, accent: PAL.closeOceanB! };
    case "shallow_water":
      return { a: PAL.shallowA!, b: PAL.shallowB!, accent: PAL.foam! };
    case "sand":
      return { a: PAL.sandA!, b: PAL.sandB!, accent: PAL.sandPebble! };
    case "soil":
      return { a: PAL.soilA!, b: PAL.soilB!, accent: PAL.soilB! };
    case "scorched":
      return { a: PAL.scorchedA!, b: PAL.scorchedB!, accent: PAL.scorchedB! };
    case "hills":
      return { a: PAL.hillsA!, b: PAL.hillsB!, accent: PAL.hillsHi! };
    case "mountain":
      return { a: PAL.mtnA!, b: PAL.mtnB!, accent: PAL.mtnHi! };
    case "snow_peak":
      return { a: PAL.peakA!, b: PAL.peakB!, accent: PAL.snowSpark! };
    case "lava":
      return { a: PAL.lavaA!, b: PAL.lavaB!, accent: PAL.lavaCore! };
    case "grass":
    default:
      switch (tile.biome) {
        case "savanna":
          return { a: PAL.savannaA!, b: PAL.savannaB!, accent: PAL.savannaTuft! };
        case "jungle":
          return { a: PAL.jungleA!, b: PAL.jungleB!, accent: PAL.jungleTuft! };
        case "snow":
          return { a: PAL.snowA!, b: PAL.snowB!, accent: PAL.snowSpark! };
        case "corrupted":
          return { a: PAL.corruptA!, b: PAL.corruptB!, accent: PAL.corruptWisp! };
        case "infernal":
          return { a: PAL.infernalA!, b: PAL.infernalB!, accent: PAL.infernalGlow! };
        default:
          return { a: PAL.grassA!, b: PAL.grassB!, accent: PAL.grassTuft! };
      }
  }
}

type Rgba = readonly [number, number, number, number];
const RIM: Rgba = [255, 255, 255, 61];
const DIVIDER: Rgba = [255, 255, 255, 92];
const CLEAR: Rgba = [0, 0, 0, 0];
/** Opacity of the wash a realm lays over its land. */
const WASH = 64;

/**
 * The territory overlay: a 4px-per-tile texture with each realm's wash, its
 * bold line along the frontier, a bright inner rim and dashed dividers between
 * the lands of its towns.
 */
export class BorderLayer {
  readonly width: number;
  readonly height: number;
  readonly pixels: Uint8Array;
  private readonly bufW: number;
  private readonly inks = new Map<string, { wash: Rgba; line: Rgba }>();

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.bufW = width * BORDER_PX;
    this.pixels = new Uint8Array(this.bufW * height * BORDER_PX * 4);
  }

  paintAll(sim: Sim): void {
    for (let i = 0; i < sim.n; i++) this.paintTile(sim, i);
  }

  /** Paint tiles that changed hands, with their neighbours, and return what to upload. */
  refresh(sim: Sim, claimed: readonly number[]): UploadRect[] {
    const tiles = new Set<number>();
    withNeighbours(claimed, this.width, this.height, tiles);
    for (const i of tiles) this.paintTile(sim, i);
    return tileRuns(tiles, this.width, BORDER_PX);
  }

  private ink(color: string): { wash: Rgba; line: Rgba } {
    let ink = this.inks.get(color);
    if (!ink) {
      const [r, g, b] = hexRgb(color);
      ink = { wash: [r, g, b, WASH], line: [r, g, b, 255] };
      this.inks.set(color, ink);
    }
    return ink;
  }

  private paintTile(sim: Sim, i: number): void {
    const { width, height } = this;
    const { tiles } = sim.world;
    const tile = tiles[i];
    const tx = i % width;
    const ty = (i / width) | 0;
    const x0 = tx * BORDER_PX;
    const y0 = ty * BORDER_PX;
    const owner = tile.kingdomId;
    const realm = owner === 0 ? undefined : sim.kingdoms.get(owner);
    if (!realm) return this.fill(x0, y0, BORDER_PX, BORDER_PX, CLEAR);
    const { wash, line } = this.ink(realm.borderColor);
    const last = BORDER_PX - 1;
    this.fill(x0, y0, BORDER_PX, BORDER_PX, wash);
    const north = ty === 0 || tiles[i - width].kingdomId !== owner;
    const south = ty === height - 1 || tiles[i + width].kingdomId !== owner;
    const west = tx === 0 || tiles[i - 1].kingdomId !== owner;
    const east = tx === width - 1 || tiles[i + 1].kingdomId !== owner;
    if (north) this.fill(x0, y0, BORDER_PX, 1, line);
    if (south) this.fill(x0, y0 + last, BORDER_PX, 1, line);
    if (west) this.fill(x0, y0, 1, BORDER_PX, line);
    if (east) this.fill(x0 + last, y0, 1, BORDER_PX, line);
    if (north) this.fill(x0 + (west ? 1 : 0), y0 + 1, BORDER_PX - (west ? 1 : 0) - (east ? 1 : 0), 1, RIM);
    if (west) this.fill(x0 + 1, y0 + (north ? 1 : 0), 1, BORDER_PX - (north ? 1 : 0) - (south ? 1 : 0), RIM);
    if (((tx + ty) & 1) === 0) {
      if (!north && (tiles[i - width].cityId ?? 0) !== (tile.cityId ?? 0)) this.fill(x0, y0, last, 1, DIVIDER);
      if (!west && (tiles[i - 1].cityId ?? 0) !== (tile.cityId ?? 0)) this.fill(x0, y0, 1, last, DIVIDER);
    }
  }

  private fill(x0: number, y0: number, w: number, h: number, [r, g, b, a]: Rgba): void {
    for (let y = y0; y < y0 + h; y++) {
      for (let x = x0; x < x0 + w; x++) {
        const o = (y * this.bufW + x) * 4;
        this.pixels[o] = r;
        this.pixels[o + 1] = g;
        this.pixels[o + 2] = b;
        this.pixels[o + 3] = a;
      }
    }
  }
}
