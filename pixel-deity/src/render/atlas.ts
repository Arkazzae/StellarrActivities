/**
 * The sprite atlas bank.
 *
 * Every sprite the game draws is described as pure data — pixel rows with a
 * palette, or an ordered list of fill rectangles — and rasterized once, lazily,
 * into a shelf-packed RGBA atlas the Zorza engine samples with nearest
 * filtering. Baking is append-only: regions never move, so live sprite slots
 * keep valid atlas coordinates for the whole session.
 *
 * Definitions that flash on hit also get a white silhouette baked next to the
 * base sprite; the renderer overlays it with a tinted alpha for the flash.
 */

import type { Engine2D, Region2D, Texture2D } from "zorzajs/2d";
import { hexRgb, type Rgb } from "./colors.ts";

/** One solid rectangle of a procedural sprite recipe, painted in order. */
export interface RectSpec {
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
}

/** Character-to-hex color table shared by the pixel-row art modules. */
export type Palette = Readonly<Record<string, string>>;

/**
 * A sprite as data. `rows` + `palette` describe hand-authored pixel art
 * (`.` and space are transparent, every other character indexes the palette);
 * `rects` describe procedural recipes. `flip` mirrors the art horizontally for
 * left-facing units. `flash` also bakes the white hit-flash silhouette.
 */
export interface SpriteDef {
  /** Stable cache key — the same key rasterizes exactly once per bank. */
  key: string;
  rows?: readonly string[];
  palette?: Readonly<Record<string, string>>;
  rects?: readonly RectSpec[];
  width?: number;
  height?: number;
  flip?: boolean;
  flash?: boolean;
}

/** A baked sprite location: which atlas texture holds it and where. */
export interface AtlasRegion {
  texture: Texture2D;
  region: Region2D;
}

/**
 * Memoized sprite definitions. Art modules describe sprites by key; the same
 * key always resolves to one shared definition, so repeated frame queries cost
 * a map lookup instead of re-building row data.
 */
const defCache = new Map<string, SpriteDef>();

/** Register (or fetch) a pixel-row sprite definition under its stable key. */
export function defineSprite(
  key: string,
  rows: readonly string[],
  palette: Readonly<Record<string, string>>,
): SpriteDef {
  const hit = defCache.get(key);
  if (hit) return hit;
  const def: SpriteDef = { key, rows, palette };
  defCache.set(key, def);
  return def;
}

/** Register (or fetch) a procedural rect-recipe sprite under its stable key. */
export function defineRectSprite(
  key: string,
  width: number,
  height: number,
  rects: readonly RectSpec[],
): SpriteDef {
  const hit = defCache.get(key);
  if (hit) return hit;
  const def: SpriteDef = { key, width, height, rects };
  defCache.set(key, def);
  return def;
}

/**
 * The horizontally mirrored variant of a definition for left-facing art.
 * Rows stay shared; the rasterizer mirrors at bake time.
 */
export function flippedSprite(def: SpriteDef): SpriteDef {
  const key = `${def.key}|flip`;
  const hit = defCache.get(key);
  if (hit) return hit;
  const mirrored: SpriteDef = { ...def, key, flip: true };
  defCache.set(key, mirrored);
  return mirrored;
}

interface Shelf {
  y: number;
  height: number;
  x: number;
}

interface AtlasSheet {
  texture: Texture2D;
  shelves: Shelf[];
  cursorY: number;
}

const PADDING = 1;

export class AtlasBank {
  private readonly engine: Engine2D;
  private readonly size: number;
  private sheets: AtlasSheet[] = [];
  private readonly base = new Map<string, AtlasRegion>();
  private readonly flashes = new Map<string, AtlasRegion>();
  readonly white: Texture2D;
  readonly whiteRegion: Region2D = { x: 0, y: 0, width: 1, height: 1 };

  constructor(engine: Engine2D, atlasSize = 1024) {
    this.engine = engine;
    this.size = atlasSize;
    this.white = engine.createTexture({
      width: 1,
      height: 1,
      data: new Uint8Array([255, 255, 255, 255]),
    });
  }

  /** The base sprite region, rasterizing and packing it on first request. */
  regionFor(def: SpriteDef): AtlasRegion | null {
    const cached = this.base.get(def.key);
    if (cached) return cached;
    const size = spriteSize(def);
    if (size === null) return null;
    const pixels = rasterize(def, size.width, size.height, false);
    const region = this.pack(size.width, size.height, pixels);
    this.base.set(def.key, region);
    return region;
  }

  /**
   * The white hit-flash silhouette of any definition, baked on first request:
   * opaque pixels become white keeping their alpha, the renderer overlays it
   * with a tinted alpha when an entity takes a hit.
   */
  flashRegionFor(def: SpriteDef): AtlasRegion | null {
    const cached = this.flashes.get(def.key);
    if (cached) return cached;
    const size = spriteSize(def);
    if (size === null) return null;
    const silhouette = rasterize(def, size.width, size.height, true);
    const region = this.pack(size.width, size.height, silhouette);
    this.flashes.set(def.key, region);
    return region;
  }

  /** Total atlases allocated and baked sprites — for stats and tests. */
  stats(): { atlases: number; sprites: number; pixels: number } {
    let pixels = 0;
    for (const region of this.base.values()) pixels += region.region.width * region.region.height;
    return { atlases: this.sheets.length, sprites: this.base.size, pixels };
  }

  destroy(): void {
    for (const sheet of this.sheets) this.engine.destroyTexture(sheet.texture);
    this.engine.destroyTexture(this.white);
    this.sheets = [];
    this.base.clear();
    this.flashes.clear();
  }

  private pack(width: number, height: number, pixels: Uint8Array): AtlasRegion {
    for (const sheet of this.sheets) {
      const spot = findSpot(sheet, width + PADDING, height + PADDING, this.size);
      if (spot) {
        this.engine.writeTextureRegion(sheet.texture, { x: spot.x, y: spot.y, width, height }, pixels);
        return { texture: sheet.texture, region: { x: spot.x, y: spot.y, width, height } };
      }
    }
    const sheet = this.newSheet();
    const spot = findSpot(sheet, width + PADDING, height + PADDING, this.size)!;
    this.engine.writeTextureRegion(sheet.texture, { x: spot.x, y: spot.y, width, height }, pixels);
    return { texture: sheet.texture, region: { x: spot.x, y: spot.y, width, height } };
  }

  private newSheet(): AtlasSheet {
    const texture = this.engine.createTexture({ width: this.size, height: this.size });
    const sheet: AtlasSheet = { texture, shelves: [], cursorY: 0 };
    this.sheets.push(sheet);
    return sheet;
  }
}

function findSpot(sheet: AtlasSheet, w: number, h: number, size: number): { x: number; y: number } | null {
  for (const shelf of sheet.shelves) {
    if (h > shelf.height) continue;
    if (shelf.x + w <= size) {
      const spot = { x: shelf.x, y: shelf.y };
      shelf.x += w;
      return spot;
    }
  }
  if (sheet.cursorY + h > size) return null;
  const shelf: Shelf = { y: sheet.cursorY, height: h, x: 0 };
  sheet.shelves.push(shelf);
  sheet.cursorY += h;
  const spot = { x: 0, y: shelf.y };
  shelf.x += w;
  return spot;
}

/** Pixel dimensions of a definition without rasterizing it. */
export function defSize(def: SpriteDef): { width: number; height: number } {
  if (def.rows) return { width: def.rows[0]?.length ?? 0, height: def.rows.length };
  return { width: def.width ?? 0, height: def.height ?? 0 };
}

function spriteSize(def: SpriteDef): { width: number; height: number } | null {
  if (def.rows) {
    const height = def.rows.length;
    const width = def.rows[0]?.length ?? 0;
    if (height === 0 || width === 0) return null;
    return { width, height };
  }
  if (def.rects) {
    const width = def.width ?? 0;
    const height = def.height ?? 0;
    if (width === 0 || height === 0) return null;
    return { width, height };
  }
  return null;
}

/** Rasterize a definition to tightly packed sRGB RGBA8, top-to-bottom. */
function rasterize(def: SpriteDef, width: number, height: number, silhouette: boolean): Uint8Array {
  const data = new Uint8Array(width * height * 4);
  if (def.rows && def.palette) {
    const rgb = new Map<string, Rgb>();
    for (const [char, hex] of Object.entries(def.palette)) rgb.set(char, hexRgb(hex));
    for (let y = 0; y < height; y++) {
      const row = def.rows[y] ?? "";
      for (let x = 0; x < width; x++) {
        const sourceX = def.flip ? width - 1 - x : x;
        const char = row[sourceX];
        if (char === undefined || char === "." || char === " ") continue;
        const color = rgb.get(char);
        if (!color) continue;
        const o = (y * width + x) * 4;
        data[o] = color[0];
        data[o + 1] = color[1];
        data[o + 2] = color[2];
        data[o + 3] = 255;
      }
    }
  } else if (def.rects) {
    for (const rect of def.rects) {
      const [r, g, b] = hexRgb(rect.color);
      const x0 = def.flip ? width - rect.x - rect.w : rect.x;
      for (let y = rect.y; y < rect.y + rect.h; y++) {
        if (y < 0 || y >= height) continue;
        for (let x = x0; x < x0 + rect.w; x++) {
          if (x < 0 || x >= width) continue;
          const o = (y * width + x) * 4;
          data[o] = r;
          data[o + 1] = g;
          data[o + 2] = b;
          data[o + 3] = 255;
        }
      }
    }
  }
  if (silhouette) {
    for (let o = 0; o < data.length; o += 4) {
      if (data[o + 3] === 0) continue;
      data[o] = 255;
      data[o + 1] = 255;
      data[o + 2] = 255;
    }
  }
  return data;
}