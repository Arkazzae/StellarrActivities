/**
 * The terrain raster layers.
 *
 * The ground is painted once per changed tile into a CPU-side RGBA buffer —
 * 8×8 pixels of hand-shaded tile art per world tile — and uploaded to the GPU
 * as dirty rectangles. A per-tile signature (type, biome, flora, variant, road
 * level and the building presence around it) makes the diff exact, so painting
 * a brush only re-rasters the touched tiles and their orthogonal neighbours,
 * whose contours and dithering depend on them.
 *
 * The same scan rebuilds the animated water point lists, the standing-flora
 * entries for the depth-sorted pass, and the flat flora shadow texture that
 * lies on the ground beneath every standing object.
 */

import { getFloraSortY } from "../game/depthSort.ts";
import { ROAD_COBBLE, getRoadNeighborMask, getTileRoadLevel } from "../game/roads.ts";
import type { BiomeType, FloraType, TileData, TileType, WorldState } from "../game/types.ts";
import { isWaterTile } from "../game/worldGen.ts";
import { hexRgb, type Rgb } from "./colors.ts";
import { floraSprite } from "./art/flora.ts";

export const TERRAIN_PX = 8; // high-detail pixel art per tile
export const BORDER_PX = 4; // territory overlay resolution per tile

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

const TILE_TYPES: TileType[] = [
  "deep_ocean", "close_ocean", "shallow_water", "sand", "soil", "grass",
  "hills", "mountain", "snow_peak", "lava", "scorched",
];
const BIOMES: BiomeType[] = ["none", "grassland", "savanna", "jungle", "snow", "corrupted", "infernal"];
const FLORAS: FloraType[] = [
  "none", "sapling", "oak", "pine", "snow_pine", "palm", "acacia", "corrupted_tree",
  "infernal_tree", "bush", "stone_ore", "gold_ore", "tnt", "volcano", "farm", "road",
];
const TILE_CODE = new Map(TILE_TYPES.map((t, i) => [t, i]));
const BIOME_CODE = new Map(BIOMES.map((b, i) => [b, i]));
const FLORA_CODE = new Map(FLORAS.map((f, i) => [f, i]));

export interface WaterWavePoint {
  tx: number;
  ty: number;
  kind: "deep" | "close" | "shallow";
}

export interface ShoreFoamPoint {
  tx: number;
  ty: number;
  edge: number;
}

export interface TilePoint {
  tx: number;
  ty: number;
}

/** A standing tree/prop for the depth-sorted pass, resolved to art on draw. */
export interface FloraEntry {
  tx: number;
  ty: number;
  sortY: number;
  flora: FloraType;
  variant: number;
}

/** Merged upload rectangle in terrain-buffer pixels. */
export interface UploadRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

function tileSignature(tile: TileData, buildingMask: number): number {
  const type = TILE_CODE.get(tile.type) ?? 0;
  const biome = BIOME_CODE.get(tile.biome) ?? 0;
  const flora = FLORA_CODE.get(tile.flora) ?? 0;
  const variant = tile.variant & 255;
  const road = getTileRoadLevel(tile) & 3;
  return (
    type |
    (biome << 4) |
    (flora << 8) |
    (variant << 12) |
    (road << 20) |
    (buildingMask << 22)
  );
}

export class TerrainLayer {
  readonly width: number;
  readonly height: number;
  /** Tight RGBA8 tile art, `width*TERRAIN_PX` × `height*TERRAIN_PX`. */
  readonly pixels: Uint8Array;
  /** Flat grounded shadows under flora, same dimensions as `pixels`. */
  readonly shadows: Uint8Array;
  readonly waterWavePoints: WaterWavePoint[] = [];
  readonly shoreFoamPoints: ShoreFoamPoint[] = [];
  readonly lavaPoints: TilePoint[] = [];
  readonly volcanoPoints: TilePoint[] = [];
  readonly floraEntries: FloraEntry[] = [];

  private readonly signatures: Uint32Array;
  private readonly bufW: number;
  private buildingCoords = new Set<number>();

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.bufW = width * TERRAIN_PX;
    this.pixels = new Uint8Array(this.bufW * height * TERRAIN_PX * 4);
    this.shadows = new Uint8Array(this.pixels.length);
    this.signatures = new Uint32Array(width * height);
  }

  /**
   * Scan the world once: rebuild the point lists and flora entries, diff tile
   * signatures and return the tile indices whose 8×8 block must be re-rastered
   * (changed tiles plus their orthogonal neighbours, whose contours and
   * dithering read them). Empty result means the ground is up to date.
   */
  sync(world: WorldState): number[] {
    const { width, height, tiles } = world;
    this.buildingCoords.clear();
    for (const b of world.buildings) this.buildingCoords.add(b.ty * width + b.tx);

    this.waterWavePoints.length = 0;
    this.shoreFoamPoints.length = 0;
    this.lavaPoints.length = 0;
    this.volcanoPoints.length = 0;
    this.floraEntries.length = 0;

    const dirty = new Set<number>();
    for (let ty = 0; ty < height; ty++) {
      for (let tx = 0; tx < width; tx++) {
        const idx = ty * width + tx;
        const tile = tiles[idx];
        const mask = getRoadNeighborMask(world, tx, ty, this.buildingCoords);
        const signature = tileSignature(tile, mask);
        if (signature !== this.signatures[idx]) {
          this.signatures[idx] = signature;
          dirty.add(idx);
          // Neighbours read this tile for contours, cliffs, dithering and foam.
          if (tx > 0) dirty.add(idx - 1);
          if (tx < width - 1) dirty.add(idx + 1);
          if (ty > 0) dirty.add(idx - width);
          if (ty < height - 1) dirty.add(idx + width);
        }
        this.collectPoint(tile, tx, ty, world);
      }
    }
    return [...dirty];
  }

  /** Full rasterization after a world swap or as a safety net. */
  rasterizeAll(world: WorldState): void {
    for (let ty = 0; ty < this.height; ty++) {
      for (let tx = 0; tx < this.width; tx++) {
        this.rasterizeTile(world, ty * this.width + tx);
      }
    }
  }

  /** Re-raster the given tiles and merge them into row-run upload rects. */
  rasterizeDirty(world: WorldState, dirty: Iterable<number>): UploadRect[] {
    const rects: UploadRect[] = [];
    const rows = new Map<number, { min: number; max: number }>();
    for (const idx of dirty) {
      this.rasterizeTile(world, idx);
      const tx = idx % this.width;
      const ty = (idx / this.width) | 0;
      const row = rows.get(ty);
      if (row) {
        row.min = Math.min(row.min, tx);
        row.max = Math.max(row.max, tx);
      } else {
        rows.set(ty, { min: tx, max: tx });
      }
    }
    for (const [ty, row] of rows) {
      rects.push({
        x: row.min * TERRAIN_PX,
        y: ty * TERRAIN_PX,
        width: (row.max - row.min + 1) * TERRAIN_PX,
        height: TERRAIN_PX,
      });
    }
    return rects;
  }

  /**
   * Rebuild the flat flora shadow texture: one soft dark slab per standing
   * tree, ore or volcano, baked on the ground beneath every sprite.
   */
  rebuildShadows(world: WorldState): void {
    this.shadows.fill(0);
    const { width, tiles } = world;
    for (let ty = 0; ty < this.height; ty++) {
      for (let tx = 0; tx < this.width; tx++) {
        const tile = tiles[ty * width + tx];
        if (tile.flora === "none" || tile.flora === "farm" || tile.flora === "road") continue;
        const def = floraSprite(tile.flora, tile.variant);
        if (!def) continue;
        const sw = def.rows?.[0]?.length ?? def.width ?? 0;
        if (sw === 0) continue;
        const drawX = Math.round((tx + 0.5) * TERRAIN_PX - sw * 0.5);
        const x0 = Math.round(drawX + sw * 0.16);
        const y0 = Math.round((ty + 0.74) * TERRAIN_PX);
        const w = Math.max(4, Math.round(sw * 0.68));
        // rgba(12, 22, 16, 0.30) — the shadow blends over the terrain sprite.
        for (let y = y0; y < y0 + 2; y++) {
          if (y < 0 || y >= this.height * TERRAIN_PX) continue;
          for (let x = x0; x < x0 + w; x++) {
            if (x < 0 || x >= this.bufW) continue;
            const o = (y * this.bufW + x) * 4;
            this.shadows[o] = 12;
            this.shadows[o + 1] = 22;
            this.shadows[o + 2] = 16;
            this.shadows[o + 3] = 77;
          }
        }
      }
    }
  }

  /** Rebuild flora entries after a flora-only change. */
  rebuildFloraEntries(world: WorldState): void {
    this.floraEntries.length = 0;
    const { width, tiles } = world;
    for (let ty = 0; ty < this.height; ty++) {
      for (let tx = 0; tx < this.width; tx++) {
        const tile = tiles[ty * width + tx];
        if (tile.flora === "none" || tile.flora === "farm" || tile.flora === "road") continue;
        if (!floraSprite(tile.flora, tile.variant)) continue;
        this.floraEntries.push({
          tx,
          ty,
          sortY: getFloraSortY(ty, tile.flora),
          flora: tile.flora,
          variant: tile.variant,
        });
      }
    }
  }

  private collectPoint(tile: TileData, tx: number, ty: number, world: WorldState): void {
    if (tile.flora === "volcano") {
      this.volcanoPoints.push({ tx, ty });
    }
    if (tile.type === "lava") {
      this.lavaPoints.push({ tx, ty });
      return;
    }
    const { width, height, tiles } = world;
    const idx = ty * width + tx;
    const northLand = ty > 0 && !isWaterTile(tiles[idx - width].type);
    const southLand = ty < height - 1 && !isWaterTile(tiles[idx + width].type);
    const westLand = tx > 0 && !isWaterTile(tiles[idx - 1].type);
    const eastLand = tx < width - 1 && !isWaterTile(tiles[idx + 1].type);
    if (tile.type === "shallow_water" && (northLand || southLand || westLand || eastLand)) {
      if (((tx + ty) & 1) === 0) {
        const edge = northLand ? 0 : southLand ? 1 : westLand ? 2 : 3;
        this.shoreFoamPoints.push({ tx, ty, edge });
      }
      return;
    }
    if (
      ((tx * 7 + ty * 13) & 31) === 0 &&
      (tile.type === "deep_ocean" || tile.type === "close_ocean" || tile.type === "shallow_water")
    ) {
      this.waterWavePoints.push({
        tx,
        ty,
        kind: tile.type === "deep_ocean" ? "deep" : tile.type === "close_ocean" ? "close" : "shallow",
      });
    }
  }

  private rasterizeTile(world: WorldState, idx: number): void {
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
    const roadLevel = getTileRoadLevel(tile);
    const roadMask = roadLevel > 0 ? getRoadNeighborMask(world, tx, ty, this.buildingCoords) : 0;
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
        } else if (roadLevel > 0) {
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
            if (roadLevel >= ROAD_COBBLE) {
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
            if (roadLevel >= ROAD_COBBLE) {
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

/**
 * The kingdom territory overlay: a 4px-per-tile texture with each kingdom's
 * fill, its bold border line on territory edges, a bright inner rim and dashed
 * province dividers between a kingdom's cities.
 */
export class BorderLayer {
  readonly width: number;
  readonly height: number;
  readonly pixels: Uint8Array;
  private readonly bufW: number;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.bufW = width * BORDER_PX;
    this.pixels = new Uint8Array(this.bufW * height * BORDER_PX * 4);
  }

  rebuild(world: WorldState): void {
    const { width, height, tiles, kingdoms } = world;
    this.pixels.fill(0);
    if (kingdoms.length === 0) return;

    const kMap = new Map(kingdoms.map((k) => [k.id, k]));
    const fill = new Map<number, [number, number, number, number]>();
    const border = new Map<number, [number, number, number, number]>();
    const rim: [number, number, number, number] = [255, 255, 255, 61];
    const divider: [number, number, number, number] = [255, 255, 255, 92];

    for (const k of kingdoms) {
      // Territory fills arrive as rgba() strings; parse them by hand.
      fill.set(k.id, parseRgba(k.color));
      border.set(k.id, parseHex(k.borderColor));
    }

    for (let ty = 0; ty < height; ty++) {
      for (let tx = 0; tx < width; tx++) {
        const tile = tiles[ty * width + tx];
        if (tile.kingdomId === 0) continue;
        const k = kMap.get(tile.kingdomId);
        if (!k) continue;
        const f = fill.get(k.id)!;
        const e = border.get(k.id)!;

        const px = tx * BORDER_PX;
        const py = ty * BORDER_PX;
        for (let y = 0; y < BORDER_PX; y++) {
          for (let x = 0; x < BORDER_PX; x++) {
            writePixel(this.pixels, this.bufW, px + x, py + y, f);
          }
        }

        const bN = ty === 0 || tiles[(ty - 1) * width + tx].kingdomId !== tile.kingdomId;
        const bS = ty === height - 1 || tiles[(ty + 1) * width + tx].kingdomId !== tile.kingdomId;
        const bW = tx === 0 || tiles[ty * width + (tx - 1)].kingdomId !== tile.kingdomId;
        const bE = tx === width - 1 || tiles[ty * width + (tx + 1)].kingdomId !== tile.kingdomId;

        if (bN) for (let x = 0; x < BORDER_PX; x++) writePixel(this.pixels, this.bufW, px + x, py, e);
        if (bS) for (let x = 0; x < BORDER_PX; x++) writePixel(this.pixels, this.bufW, px + x, py + BORDER_PX - 1, e);
        if (bW) for (let y = 0; y < BORDER_PX; y++) writePixel(this.pixels, this.bufW, px, py + y, e);
        if (bE) for (let y = 0; y < BORDER_PX; y++) writePixel(this.pixels, this.bufW, px + BORDER_PX - 1, py + y, e);

        // Subtle inner bright rim inside the territory perimeter.
        if (bN) for (let x = (bW ? 1 : 0); x < BORDER_PX - (bE ? 1 : 0); x++) writePixel(this.pixels, this.bufW, px + x, py + 1, rim);
        if (bW) for (let y = (bN ? 1 : 0); y < BORDER_PX - (bS ? 1 : 0); y++) writePixel(this.pixels, this.bufW, px + 1, py + y, rim);

        // Dashed intra-kingdom city province dividers.
        if (tile.cityId && ((tx + ty) & 1) === 0) {
          const cN =
            !bN &&
            ty > 0 &&
            tiles[(ty - 1) * width + tx].cityId !== undefined &&
            tiles[(ty - 1) * width + tx].cityId !== tile.cityId;
          const cW =
            !bW &&
            tx > 0 &&
            tiles[ty * width + (tx - 1)].cityId !== undefined &&
            tiles[ty * width + (tx - 1)].cityId !== tile.cityId;
          if (cN) for (let x = 0; x < BORDER_PX - 1; x++) writePixel(this.pixels, this.bufW, px + x, py, divider);
          if (cW) for (let y = 0; y < BORDER_PX - 1; y++) writePixel(this.pixels, this.bufW, px, py + y, divider);
        }
      }
    }
  }
}

function writePixel(
  data: Uint8Array,
  bufW: number,
  x: number,
  y: number,
  rgba: readonly [number, number, number, number],
): void {
  const o = (y * bufW + x) * 4;
  data[o] = rgba[0];
  data[o + 1] = rgba[1];
  data[o + 2] = rgba[2];
  data[o + 3] = rgba[3];
}

function parseHex(hex: string): [number, number, number, number] {
  const [r, g, b] = hexRgb(hex);
  return [r, g, b, 255];
}

/** Parse `rgba(r, g, b, a)` territory fills into straight RGBA8. */
function parseRgba(color: string): [number, number, number, number] {
  const m = /rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+))?\s*\)/.exec(color);
  if (!m) {
    const [r, g, b] = hexRgb(color);
    return [r, g, b, 255];
  }
  return [+m[1], +m[2], +m[3], Math.round((m[4] === undefined ? 1 : +m[4]) * 255)];
}