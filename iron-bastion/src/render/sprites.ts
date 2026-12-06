/**
 * Texture plumbing for the Zorza scene: static art uploaded once, a
 * shelf-packing atlas for the lazily baked tank sprites, and the pure-white
 * 1×1 quad every tinted mark in the arena is built from.
 */

import type { Engine2D, Region2D, Texture2D } from "zorzajs/2d";

import type { LinearRgba } from "./colors.ts";
import {
  drawTankHull,
  drawTankTurret,
  HULL_CENTER,
  HULL_SIZE,
  TURRET_CENTER,
  TURRET_SIZE,
  type BarrelGlow,
  type HullVariant,
  type TurretEmblem,
  type TurretVariant,
} from "./tankArt.ts";
import type { TankPalette } from "../game/textures.ts";

export interface StaticTexture {
  texture: Texture2D;
  width: number;
  height: number;
}

export interface PackedSprite {
  texture: Texture2D;
  region: Region2D;
  width: number;
  height: number;
}

/** The linear-RGB tuple shape Zorza expects for tints. */
export function tintOf(color: LinearRgba): readonly [number, number, number, number] {
  return [color.r, color.g, color.b, color.a];
}

export function uploadCanvas(engine: Engine2D, canvas: HTMLCanvasElement): StaticTexture {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2d context unavailable");
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  const texture = engine.createTexture({ width: canvas.width, height: canvas.height, data });
  return { texture, width: canvas.width, height: canvas.height };
}

export function createWhiteTexture(engine: Engine2D): StaticTexture {
  const texture = engine.createTexture({ width: 1, height: 1, data: new Uint8ClampedArray([255, 255, 255, 255]) });
  return { texture, width: 1, height: 1 };
}

/**
 * Shelf packer for baked sprites. Pages are 512² RGBA; each bake lands in
 * the next free shelf slot with a 1px gutter so nearest sampling never
 * bleeds between neighbours.
 */
class SpritePacker {
  private readonly pages: Array<{
    texture: Texture2D;
    cursorX: number;
    cursorY: number;
    rowHeight: number;
  }> = [];
  private readonly pageSize: number;
  private readonly engine: Engine2D;

  constructor(engine: Engine2D, pageSize = 512) {
    this.engine = engine;
    this.pageSize = pageSize;
  }

  pack(canvas: HTMLCanvasElement): PackedSprite {
    const w = canvas.width;
    const h = canvas.height;
    for (const page of this.pages) {
      if (page.cursorX + w > this.pageSize) {
        page.cursorX = 0;
        page.cursorY += page.rowHeight;
        page.rowHeight = 0;
      }
      if (page.cursorY + h > this.pageSize) continue;
      const region: Region2D = { x: page.cursorX, y: page.cursorY, width: w, height: h };
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("2d context unavailable");
      this.engine.writeTextureRegion(page.texture, region, ctx.getImageData(0, 0, w, h).data);
      page.cursorX += w + 1;
      page.rowHeight = Math.max(page.rowHeight, h);
      return { texture: page.texture, region, width: w, height: h };
    }
    const texture = this.engine.createTexture({ width: this.pageSize, height: this.pageSize });
    const page = { texture, cursorX: 0, cursorY: 0, rowHeight: 0 };
    this.pages.push(page);
    return this.pack(canvas);
  }
}

function bakeCanvas(size: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2d context unavailable");
  ctx.imageSmoothingEnabled = false;
  return { canvas, ctx };
}

/**
 * Lazy tank sprite cache. Keys fold every visual axis the old renderer used
 * to branch on at draw time — palette, hull width, tread phase, barrel,
 * emblem, glow, shield node, hit flash — so a frame only ever looks up a
 * region rect and hands the scene a transform.
 */
export class TankSpriteCache {
  private readonly packer: SpritePacker;
  private readonly hulls = new Map<string, PackedSprite>();
  private readonly turrets = new Map<string, PackedSprite>();

  constructor(engine: Engine2D) {
    this.packer = new SpritePacker(engine);
  }

  hull(
    paletteKey: string,
    palette: TankPalette,
    variant: HullVariant,
    treadPhase: number,
    hitFlash: boolean,
  ): PackedSprite {
    const key = `${paletteKey}|${variant}|${treadPhase}|${hitFlash ? 1 : 0}`;
    const hit = this.hulls.get(key);
    if (hit) return hit;
    const { canvas, ctx } = bakeCanvas(HULL_SIZE);
    drawTankHull(ctx, HULL_CENTER, HULL_CENTER, palette, variant, treadPhase, hitFlash);
    const packed = this.packer.pack(canvas);
    this.hulls.set(key, packed);
    return packed;
  }

  turret(
    paletteKey: string,
    palette: TankPalette,
    variant: TurretVariant,
    emblem: TurretEmblem,
    glow: BarrelGlow,
    wideCap: boolean,
    shieldNode: boolean,
    hitFlash: boolean,
  ): PackedSprite {
    const key = `${paletteKey}|${variant}|${emblem}|${glow}|${wideCap ? 1 : 0}|${shieldNode ? 1 : 0}|${hitFlash ? 1 : 0}`;
    const hit = this.turrets.get(key);
    if (hit) return hit;
    const { canvas, ctx } = bakeCanvas(TURRET_SIZE);
    drawTankTurret(
      ctx,
      TURRET_CENTER,
      TURRET_CENTER,
      palette,
      variant,
      emblem,
      glow,
      hitFlash,
      wideCap,
      shieldNode,
    );
    const packed = this.packer.pack(canvas);
    this.turrets.set(key, packed);
    return packed;
  }
}
