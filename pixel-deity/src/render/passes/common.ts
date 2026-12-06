/**
 * Drawing helpers shared by the entity and FX passes: flat white quads and
 * baked atlas sprites, both routed through the lane slot pools.
 */

import type { SpriteDef } from "../atlas.ts";
import type { LinearRgba } from "../colors.ts";
import type { PassHost } from "../context.ts";
import type { SpriteLane } from "../lanes.ts";

export const WHITE = "#ffffff";

/** Shared art scale: sprite pixels to world units at any zoom (old 0.145·zoom). */
export const ENTITY_SCALE = 0.145;
/** Flora scale: the 8px-per-tile art grid maps 1:1 onto world tiles. */
export const FLORA_SCALE = 1 / 8;

/** One flat quad of the 1×1 white texture, tinted and layered. */
export function quad(
  host: PassHost,
  lane: SpriteLane,
  key: string,
  x: number,
  y: number,
  w: number,
  h: number,
  tint: LinearRgba,
  layer: number,
): void {
  if (tint[3] <= 0.004 || w <= 0 || h <= 0) return;
  lane.draw(key, { texture: host.white(), region: host.bank.whiteRegion }, { x, y, width: w, height: h, tint, layer });
}

/** One baked atlas sprite, skipping invisible draws and missing art. */
export function drawDef(
  host: PassHost,
  lane: SpriteLane,
  key: string,
  def: SpriteDef | null,
  x: number,
  y: number,
  w: number,
  h: number,
  tint: LinearRgba,
  layer: number,
  angle = 0,
): void {
  if (!def || tint[3] <= 0.004) return;
  const region = host.bank.regionFor(def);
  if (!region) return;
  lane.draw(key, region, { x, y, width: w, height: h, angle, tint, layer });
}