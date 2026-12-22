/**
 * Colour helpers for the Zorza 2D renderer.
 *
 * Textures are sRGB; sprite and line tints are linear RGB with a separate
 * opacity. `linearColor` hands out one shared triple per colour, so the pools
 * can tell a changed tint by comparing references.
 */

export type Rgb = readonly [number, number, number];
export type LinearRgb = readonly [number, number, number];

/** Parse `#rrggbb` (or `#rgb`) into 0-255 channels. */
export function hexRgb(hex: string): Rgb {
  const n = parseInt(hex.slice(1), 16);
  if (hex.length === 4) {
    const r = (n >> 8) & 0xf;
    const g = (n >> 4) & 0xf;
    const b = n & 0xf;
    return [r * 17, g * 17, b * 17];
  }
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** sRGB channel in [0, 1] to linear light, matching the engine's sRGB handling. */
function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

const linear = new Map<string, LinearRgb>();

/** The linear tint of a hex colour; the same colour always returns the same triple. */
export function linearColor(hex: string): LinearRgb {
  let color = linear.get(hex);
  if (!color) {
    const [r, g, b] = hexRgb(hex);
    color = [srgbToLinear(r / 255), srgbToLinear(g / 255), srgbToLinear(b / 255)];
    linear.set(hex, color);
  }
  return color;
}

export const WHITE = linearColor("#ffffff");

/** Multiply an RGB triple by a factor, clamped to 0-255. */
export function shadeHex(hex: string, factor: number): string {
  if (hex.length !== 7) return hex;
  const [r, g, b] = hexRgb(hex);
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  const part = (v: number) => clamp(v * factor).toString(16).padStart(2, "0");
  return `#${part(r)}${part(g)}${part(b)}`;
}
