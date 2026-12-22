/**
 * The sprite atlas bank.
 *
 * Every sprite the game draws is described as pure data — pixel rows with a
 * palette, or an ordered list of fill rectangles — and rasterized once, lazily,
 * into a shelf-packed RGBA atlas the Zorza engine samples with nearest
 * filtering. Baking is append-only: regions never move, so live sprite slots
 * keep valid atlas coordinates for the whole session.
 *
 * Things that flash on a hit also get a white silhouette, baked the first time
 * they are struck.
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
 * left-facing units.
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
}

/** A baked sprite location: which atlas texture holds it and where. */
export interface AtlasRegion {
  texture: Texture2D;
  region: Region2D;
}

/** A baked sprite with its size in art pixels and the views cut from it on demand. */
export interface Art extends AtlasRegion {
  def: SpriteDef;
  width: number;
  height: number;
  /** White silhouette for the flash of a hit; see `AtlasBank.flash`. */
  flash: AtlasRegion | null;
  /** Lower parts of a building going up, by eighths. */
  rising: (AtlasRegion | undefined)[];
  /** The part of a swimmer above the water. */
  afloat: AtlasRegion | null;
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
  private readonly baked = new Map<string, Art>();
  /** One white texel inside the first sheet: flat quads share a texture with the art. */
  readonly white: AtlasRegion;

  constructor(engine: Engine2D, atlasSize = 2048) {
    this.engine = engine;
    this.size = atlasSize;
    const block = this.pack(3, 3, new Uint8Array(3 * 3 * 4).fill(255));
    this.white = { texture: block.texture, region: { x: block.region.x + 1, y: block.region.y + 1, width: 1, height: 1 } };
  }

  /** The baked sprite, rasterized and packed on first request. */
  art(def: SpriteDef): Art {
    const cached = this.baked.get(def.key);
    if (cached) return cached;
    const { width, height } = defSize(def);
    if (width === 0 || height === 0) throw new Error(`pixel-deity: sprite "${def.key}" has no pixels`);
    const spot = this.pack(width, height, rasterize(def, width, height, false));
    const art: Art = { ...spot, def, width, height, flash: null, rising: [], afloat: null };
    this.baked.set(def.key, art);
    return art;
  }

  /** The white silhouette of a sprite, laid over it when it takes a hit. */
  flash(art: Art): AtlasRegion {
    art.flash ??= this.pack(art.width, art.height, rasterize(art.def, art.width, art.height, true));
    return art.flash;
  }

  /** Atlases allocated and sprites baked, for the debug counters. */
  stats(): { atlases: number; sprites: number } {
    return { atlases: this.sheets.length, sprites: this.baked.size };
  }

  destroy(): void {
    for (const sheet of this.sheets) this.engine.destroyTexture(sheet.texture);
    this.sheets = [];
    this.baked.clear();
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

function defSize(def: SpriteDef): { width: number; height: number } {
  if (def.rows) return { width: def.rows[0]?.length ?? 0, height: def.rows.length };
  return { width: def.width ?? 0, height: def.height ?? 0 };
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