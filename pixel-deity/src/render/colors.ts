/**
 * Color helpers for the Zorza 2D renderer.
 *
 * Zorza textures are sRGB RGBA8, but sprite and line tints are linear RGB with
 * straight alpha in [0, 1]. Everything the renderer tints with goes through
 * `tint()` so the art keeps its authored colors.
 */

export type Rgb = readonly [number, number, number];
export type LinearRgba = readonly [number, number, number, number];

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
export function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

/** Linear RGBA tint for a hex color at the given straight alpha. */
export function tint(hex: string, alpha = 1): LinearRgba {
  const [r, g, b] = hexRgb(hex);
  return [srgbToLinear(r / 255), srgbToLinear(g / 255), srgbToLinear(b / 255), alpha];
}

/** Linear RGB (no alpha) for scene clear colors. */
export function linearRgb(hex: string): readonly [number, number, number] {
  const [r, g, b] = hexRgb(hex);
  return [srgbToLinear(r / 255), srgbToLinear(g / 255), srgbToLinear(b / 255)];
}

/** Multiply an RGB triple by a factor, clamped to 0-255 — the old `shadeHex`. */
export function shadeHex(hex: string, factor: number): string {
  if (hex.length !== 7) return hex;
  const [r, g, b] = hexRgb(hex);
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  const part = (v: number) => clamp(v * factor).toString(16).padStart(2, "0");
  return `#${part(r)}${part(g)}${part(b)}`;
}