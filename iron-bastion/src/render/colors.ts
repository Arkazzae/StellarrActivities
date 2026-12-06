/**
 * Colour plumbing for the Zorza scene: the engine tints in linear RGB with
 * straight alpha, the game thinks in hex. These helpers are the only bridge,
 * and every conversion is memoised because the same handful of faction and
 * UI hexes come back every frame.
 */

export interface LinearRgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

export function srgbToLinear(channel: number): number {
  return channel <= 0.04045 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4);
}

const linearCache = new Map<string, LinearRgba>();

/** Parse `#rgb`, `#rrggbb` or `#rrggbbaa` into a reusable linear-RGBA tuple. */
export function linearRgb(hex: string, alpha = 1): LinearRgba {
  const key = `${hex}|${alpha}`;
  const hit = linearCache.get(key);
  if (hit) return hit;

  let body = hex.startsWith("#") ? hex.slice(1) : hex;
  if (body.length === 3) {
    body = body[0] + body[0] + body[1] + body[1] + body[2] + body[2];
  }
  let a = alpha;
  if (body.length === 8) {
    a *= parseInt(body.slice(6, 8), 16) / 255;
    body = body.slice(0, 6);
  }
  const value = Number.parseInt(body, 16);
  const out: LinearRgba = {
    r: srgbToLinear(((value >> 16) & 255) / 255),
    g: srgbToLinear(((value >> 8) & 255) / 255),
    b: srgbToLinear((value & 255) / 255),
    a,
  };
  linearCache.set(key, out);
  return out;
}

/** The pure-white quad every tinted mark is built from. */
export const WHITE: LinearRgba = { r: 1, g: 1, b: 1, a: 1 };

/** Multiply an existing linear colour by a scalar (fade in and out). */
export function scaleRgb(base: LinearRgba, factor: number, alpha?: number): LinearRgba {
  return {
    r: base.r * factor,
    g: base.g * factor,
    b: base.b * factor,
    a: alpha ?? base.a,
  };
}
