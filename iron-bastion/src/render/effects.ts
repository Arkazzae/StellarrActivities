/**
 * Combat effects drawn at native pixel resolution: the renderer-owned VFX
 * pool (flashes, fireballs, shock rings, smoke, dust, debris, sparks, embers,
 * muzzle flames), the engine's burst squares, and the scorch and rubble
 * decals. Everything lands through a `PixelPen` that places whole-pixel
 * rectangles by their top-left corner, so effects sit on the same grid as
 * the 16px tanks and never smear.
 */

import type { Decal, Particle } from "../game/types.ts";
import { fireColorAt, FIRE_RAMP, type RenderParticle } from "../game/vfx.ts";
import { linearRgb, type LinearRgba } from "./colors.ts";

/** Fills a w×h block whose top-left pixel is (x, y). */
export type PixelPen = (color: LinearRgba, x: number, y: number, w: number, h: number) => void;

type Visible = (x: number, y: number) => boolean;

/** Small deterministic hash → [0, 1) so static decals keep their shape. */
function hash(a: number, b: number, c = 0): number {
  let h = Math.imul(a | 0, 0x9e3779b1) ^ Math.imul((b | 0) + 0x7f4a7c15, 0x85ebca6b) ^ Math.imul((c | 0) + 0x165667b1, 0xc2b2ae35);
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** A block with its corners knocked off: reads round at pixel scale. */
function blob(pen: PixelPen, color: LinearRgba, cx: number, cy: number, size: number): void {
  const x = Math.round(cx - size / 2);
  const y = Math.round(cy - size / 2);
  if (size <= 2) {
    pen(color, x, y, size, size);
    return;
  }
  pen(color, x + 1, y, size - 2, size);
  pen(color, x, y + 1, size, size - 2);
}

/** Pixel line from (x0, y0) to (x1, y1), Bresenham-stepped. */
function pixelLine(pen: PixelPen, color: LinearRgba, x0: number, y0: number, x1: number, y1: number): void {
  let x = Math.round(x0);
  let y = Math.round(y0);
  const tx = Math.round(x1);
  const ty = Math.round(y1);
  const dx = Math.abs(tx - x);
  const dy = -Math.abs(ty - y);
  const sx = x < tx ? 1 : -1;
  const sy = y < ty ? 1 : -1;
  let err = dx + dy;
  for (let guard = 0; guard < 32; guard++) {
    pen(color, x, y, 1, 1);
    if (x === tx && y === ty) break;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y += sy;
    }
  }
}

/** Midpoint circle outline; `dash` > 0 skips every other run of that length. */
export function pixelCircle<C>(
  pen: (color: C, x: number, y: number, w: number, h: number) => void,
  color: C,
  cx: number,
  cy: number,
  r: number,
  dash = 0,
  phase = 0,
): void {
  const x0 = Math.round(cx);
  const y0 = Math.round(cy);
  const radius = Math.round(r);
  if (radius <= 0) {
    pen(color, x0, y0, 1, 1);
    return;
  }
  let x = radius;
  let y = 0;
  let err = 1 - radius;
  let step = 0;
  while (x >= y) {
    const on = dash <= 0 || Math.floor((step + phase) / dash) % 2 === 0;
    if (on) {
      pen(color, x0 + x, y0 + y, 1, 1);
      pen(color, x0 - x, y0 + y, 1, 1);
      pen(color, x0 + x, y0 - y, 1, 1);
      pen(color, x0 - x, y0 - y, 1, 1);
      pen(color, x0 + y, y0 + x, 1, 1);
      pen(color, x0 - y, y0 + x, 1, 1);
      pen(color, x0 + y, y0 - x, 1, 1);
      pen(color, x0 - y, y0 - x, 1, 1);
    }
    step++;
    y++;
    if (err < 0) {
      err += 2 * y + 1;
    } else {
      x--;
      err += 2 * (y - x) + 1;
    }
  }
}

/** Filled pixel disk, one rect per row, with an optional ragged edge. */
export function pixelDisk<C>(
  pen: (color: C, x: number, y: number, w: number, h: number) => void,
  color: C,
  cx: number,
  cy: number,
  r: number,
  ragged = 0,
  seedX = 0,
  seedY = 0,
): void {
  const x0 = Math.round(cx);
  const y0 = Math.round(cy);
  const radius = Math.max(1, Math.round(r));
  for (let dy = -radius; dy <= radius; dy++) {
    const half = Math.floor(Math.sqrt(radius * radius - dy * dy));
    const left = ragged > 0 ? Math.floor(hash(seedX, seedY, dy * 2) * (ragged + 1)) : 0;
    const right = ragged > 0 ? Math.floor(hash(seedX, seedY, dy * 2 + 1) * (ragged + 1)) : 0;
    const w = 2 * half + 1 - left - right;
    if (w > 0) pen(color, x0 - half + left, y0 + dy, w, 1);
  }
}

const rgbaCache = new Map<string, LinearRgba>();
/** linearRgb with alpha quantised to 1/32 and cached: no per-frame parsing. */
function rgba(hex: string, alpha: number): LinearRgba {
  const a = Math.max(0, Math.min(32, Math.round(alpha * 32)));
  const key = `${hex}|${a}`;
  let c = rgbaCache.get(key);
  if (!c) {
    c = linearRgb(hex, a / 32);
    rgbaCache.set(key, c);
  }
  return c;
}

const toneCache = new Map<string, { warm: boolean; shade: string }>();
/** Is a burst colour fire-like (gets a hot core) and what is its shadow tone? */
function toneOf(hex: string): { warm: boolean; shade: string } {
  let tone = toneCache.get(hex);
  if (!tone) {
    const n = Number.parseInt(hex.slice(1, 7), 16);
    const r = (n >> 16) & 255;
    const g = (n >> 8) & 255;
    const b = n & 255;
    const shade = `#${[r, g, b].map((v) => Math.round(v * 0.55).toString(16).padStart(2, "0")).join("")}`;
    tone = { warm: (r + g) / 2 > 185 && b < 200, shade };
    toneCache.set(hex, tone);
  }
  return tone;
}

function easeOut(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - (1 - c) * (1 - c);
}

// ------------------------------------------------------------- pool ------

function drawSmoke(pen: PixelPen, p: RenderParticle, t: number): void {
  const age = 1 - t;
  const sz = Math.max(1, Math.round(p.size + (p.maxSize - p.size) * easeOut(age * 1.4)));
  const alpha = p.alpha * Math.min(1, t * 1.6) * (0.5 + 0.5 * Math.min(1, age * 5));
  blob(pen, rgba(p.color, alpha), p.x, p.y, sz);
  if (sz >= 4) {
    // Shaded underside: the core sits a pixel low and right.
    blob(pen, rgba(p.coreColor, alpha * 0.9), p.x + 1, p.y + 1, sz - 2);
    pen(rgba("#d4d4d8", alpha * 0.35), Math.round(p.x - sz / 2) + 1, Math.round(p.y - sz / 2) + 1, 1, 1);
  }
}

function drawDust(pen: PixelPen, p: RenderParticle, t: number): void {
  const age = 1 - t;
  const sz = Math.max(1, Math.round(p.size + (p.maxSize - p.size) * easeOut(age)));
  const alpha = p.alpha * t;
  blob(pen, rgba(p.color, alpha), p.x, p.y, sz);
  if (sz >= 3) pen(rgba(p.coreColor, alpha), Math.round(p.x - sz / 2) + 1, Math.round(p.y - sz / 2), 1, 1);
}

function drawFire(pen: PixelPen, p: RenderParticle, t: number): void {
  const age = 1 - t;
  const grow = p.size + (p.maxSize - p.size) * easeOut(age * 3);
  const sz = Math.max(1, Math.round(age > 0.55 ? grow * (1 - (age - 0.55) * 1.1) : grow));
  const alpha = age > 0.7 ? Math.max(0, (1 - age) / 0.3) : 1;
  const outer = fireColorAt(t);
  const idx = FIRE_RAMP.indexOf(outer as (typeof FIRE_RAMP)[number]);
  const inner = FIRE_RAMP[Math.max(0, idx - 1)];
  blob(pen, rgba(outer, alpha), p.x, p.y, sz);
  if (sz >= 3) blob(pen, rgba(inner, alpha), p.x - 0.5, p.y - 0.5, sz - 2);
  if (sz >= 5 && age < 0.35) blob(pen, rgba(FIRE_RAMP[0], alpha), p.x - 0.5, p.y - 0.5, sz - 4);
}

function drawFlash(pen: PixelPen, p: RenderParticle, t: number): void {
  const sz = Math.max(1, Math.round(p.size * (0.5 + 0.5 * t)));
  const alpha = Math.min(1, t * 1.8);
  blob(pen, rgba(p.color, alpha), p.x, p.y, sz);
  if (sz >= 3) blob(pen, rgba(p.coreColor, alpha), p.x, p.y, sz - 2);
  if (t > 0.45 && p.size >= 5) {
    // Star rays on the first frames of a big flash.
    const ray = Math.round(sz / 2 + 2);
    const x = Math.round(p.x);
    const y = Math.round(p.y);
    const c = rgba(p.coreColor, alpha);
    pen(c, x - ray, y, ray * 2 + 1, 1);
    pen(c, x, y - ray, 1, ray * 2 + 1);
  }
}

function drawRing(pen: PixelPen, p: RenderParticle, t: number): void {
  const age = 1 - t;
  const r = Math.max(1, p.maxSize * easeOut(age * 1.15));
  const alpha = p.alpha * t;
  pixelCircle(pen, rgba(p.color, alpha), p.x, p.y, r, age > 0.45 ? 2 : 0, p.seed);
  if (age < 0.4 && r > 3) pixelCircle(pen, rgba("#ffffff", alpha * 0.6), p.x, p.y, r - 1, 3, p.seed);
}

function drawMuzzle(pen: PixelPen, p: RenderParticle, t: number): void {
  const cos = Math.cos(p.angle);
  const sin = Math.sin(p.angle);
  const len = Math.max(2, Math.round(p.size * (0.55 + 0.45 * t)));
  const alpha = Math.min(1, t * 2);
  const at = (along: number, side: number, color: string) =>
    pen(rgba(color, alpha), Math.round(p.x + cos * along - sin * side), Math.round(p.y + sin * along + cos * side), 1, 1);
  for (let i = 0; i <= len; i++) {
    const f = i / len;
    const col = f < 0.35 ? p.coreColor : f < 0.7 ? "#fde047" : p.color;
    at(i, 0, col);
    if (f < 0.6) {
      at(i, -1, f < 0.25 ? p.coreColor : "#fde047");
      at(i, 1, f < 0.25 ? p.coreColor : "#fde047");
    }
  }
  // Side jets out of the brake.
  const jet = p.size >= 6 ? 3 : 2;
  for (let s = 2; s <= jet; s++) {
    at(1, -s, s === 2 ? "#fde047" : p.color);
    at(1, s, s === 2 ? "#fde047" : p.color);
  }
}

function drawDebris(pen: PixelPen, p: RenderParticle, t: number): void {
  const alpha = p.alpha * Math.min(1, t * 1.6);
  const x = Math.round(p.x);
  const y = Math.round(p.y);
  const flat = Math.abs(Math.cos(p.angle)) > 0.5;
  const len = Math.max(1, Math.round(p.size));
  if (flat) pen(rgba(p.color, alpha), x - 1, y, len, 1);
  else pen(rgba(p.color, alpha), x, y - 1, 1, len);
  pen(rgba(p.coreColor, alpha), x, y, 1, 1);
}

function drawSpark(pen: PixelPen, p: RenderParticle, t: number): void {
  const alpha = p.alpha * t;
  pixelLine(pen, rgba(p.color, alpha), p.x - p.vx * 0.032, p.y - p.vy * 0.032, p.x, p.y);
  pen(rgba(p.coreColor, alpha), Math.round(p.x), Math.round(p.y), 1, 1);
}

function drawEmber(pen: PixelPen, p: RenderParticle, t: number): void {
  const flicker = (Math.floor(p.life * 28) + p.seed) % 5 === 0;
  const alpha = p.alpha * Math.min(1, t * 2) * (flicker ? 0.45 : 1);
  pen(rgba(t > 0.55 ? p.coreColor : p.color, alpha), Math.round(p.x), Math.round(p.y), 1, 1);
}

/** Back-to-front passes so flame sits on smoke and sparks on everything. */
const PASSES: ReadonlyArray<ReadonlyArray<RenderParticle["kind"]>> = [
  ["smoke", "dust"],
  ["fire", "debris"],
  ["flash", "ring", "muzzle"],
  ["spark", "ember"],
];

export function drawVfxPool(pool: readonly RenderParticle[], visible: Visible, pen: PixelPen): void {
  for (const kinds of PASSES) {
    for (const p of pool) {
      if (!p.active || !kinds.includes(p.kind)) continue;
      if (!visible(p.x, p.y)) continue;
      const t = Math.max(0, p.life / p.maxLife);
      switch (p.kind) {
        case "smoke":
          drawSmoke(pen, p, t);
          break;
        case "dust":
          drawDust(pen, p, t);
          break;
        case "fire":
          drawFire(pen, p, t);
          break;
        case "debris":
          drawDebris(pen, p, t);
          break;
        case "flash":
          drawFlash(pen, p, t);
          break;
        case "ring":
          drawRing(pen, p, t);
          break;
        case "muzzle":
          drawMuzzle(pen, p, t);
          break;
        case "spark":
          drawSpark(pen, p, t);
          break;
        case "ember":
          drawEmber(pen, p, t);
          break;
      }
    }
  }
}

/**
 * The engine's burst squares (muzzle sparks, brick chips, pickup pops):
 * fire-coloured ones get a white-hot core while young, the rest a shadowed
 * corner so chips read as solid bits.
 */
export function drawEngineSquares(particles: readonly Particle[], visible: Visible, pen: PixelPen): void {
  for (const p of particles) {
    if (!p.active || p.shape === "ring") continue;
    if (!visible(p.x, p.y)) continue;
    const t = Math.max(0, p.life / p.maxLife);
    const sz = Math.max(1, Math.round(p.size * (0.45 + 0.55 * t)));
    const x = Math.round(p.x - sz / 2);
    const y = Math.round(p.y - sz / 2);
    const tone = toneOf(p.color);
    pen(rgba(p.color, t), x, y, sz, sz);
    if (tone.warm) {
      if (t > 0.5) pen(rgba("#fffbeb", t), x + (sz >= 3 ? 1 : 0), y + (sz >= 3 ? 1 : 0), 1, 1);
    } else if (sz >= 2) {
      pen(rgba(tone.shade, t), x + sz - 1, y + sz - 1, 1, 1);
    }
  }
}

// ----------------------------------------------------------- decals ------

/** A blast crater: soot halo, dark pit, lit rim, scorch streaks. */
function drawScorch(pen: PixelPen, d: Decal): void {
  const sx = Math.round(d.x);
  const sy = Math.round(d.y);
  const a = d.alpha;
  const outer = Math.max(5, Math.round(d.size * 0.58));
  const inner = Math.max(2, Math.round(d.size * 0.3));

  pixelDisk(pen, rgba("#0c0a09", a * 0.5), sx, sy, outer + 1, 2, sx, sy);
  pixelDisk(pen, rgba("#0c0a09", a * 0.7), sx, sy, outer - 1, 2, sy, sx);
  // Streaks thrown out of the crater.
  const rays = 5 + Math.floor(hash(sx, sy, 99) * 3);
  for (let i = 0; i < rays; i++) {
    const ang = (i / rays) * Math.PI * 2 + hash(sx, sy, i) * 0.8;
    const reach = outer + 1 + Math.floor(hash(sy, sx, i) * 3);
    for (let r = inner + 1; r <= reach; r += 2) {
      pen(rgba("#0c0a09", a * 0.9), Math.round(sx + Math.cos(ang) * r), Math.round(sy + Math.sin(ang) * r), 1, 1);
    }
  }
  pixelDisk(pen, rgba("#1c1917", a * 1.8), sx, sy, inner, 1, sy, sx);
  // Rim: lit on the upper left, shadowed lower right.
  for (let i = 0; i < 10; i++) {
    const ang = Math.PI * 1.05 + (i / 9) * Math.PI * 0.55;
    pen(rgba("#78716c", a * 1.1), Math.round(sx + Math.cos(ang) * (inner + 1)), Math.round(sy + Math.sin(ang) * (inner + 1)), 1, 1);
  }
  for (let i = 0; i < 8; i++) {
    const ang = Math.PI * 0.1 + (i / 7) * Math.PI * 0.45;
    pen(rgba("#030303", a * 1.4), Math.round(sx + Math.cos(ang) * (inner - 1)), Math.round(sy + Math.sin(ang) * (inner - 1)), 1, 1);
  }
  pen(rgba("#030303", a * 1.6), sx - 1, sy - 1, 2, 2);
}

const RUBBLE_TONES = ["#9a3412", "#c2410c", "#7c2d12", "#a8a29e", "#b84a32"] as const;

/** A felled wall: a dust patch and scattered brick chips with shadows. */
function drawRubble(pen: PixelPen, d: Decal): void {
  const sx = Math.round(d.x);
  const sy = Math.round(d.y);
  const a = Math.min(1, d.alpha * 2);
  const half = Math.max(3, Math.round(d.size / 2));
  pixelDisk(pen, rgba("#44403c", a * 0.5), sx, sy, half, 2, sx, sy);
  pixelDisk(pen, rgba("#78716c", a * 0.3), sx - 1, sy - 1, Math.max(2, half - 2), 1, sy, sx);
  const chips = 10 + Math.floor(hash(sx, sy, 7) * 5);
  for (let i = 0; i < chips; i++) {
    const cx = sx - half + 1 + Math.floor(hash(sx, sy, i * 3) * (half * 2 - 2));
    const cy = sy - half + 1 + Math.floor(hash(sx, sy, i * 3 + 1) * (half * 2 - 2));
    const tone = RUBBLE_TONES[Math.floor(hash(sx, sy, i * 3 + 2) * RUBBLE_TONES.length)];
    const wide = hash(sy, sx, i) < 0.5;
    pen(rgba("#0c0a09", a * 0.8), cx + 1, cy + 1, wide ? 2 : 1, 1);
    pen(rgba(tone, a), cx, cy, wide ? 2 : 1, wide ? 1 : 2);
  }
}

/** Procedural decals; returns false for kinds the caller draws itself (tread). */
export function drawDecalPixels(d: Decal, pen: PixelPen): boolean {
  if (d.kind === "scorch") {
    drawScorch(pen, d);
    return true;
  }
  if (d.kind === "rubble") {
    drawRubble(pen, d);
    return true;
  }
  return false;
}
