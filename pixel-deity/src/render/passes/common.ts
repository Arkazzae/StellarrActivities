/** Small helpers the draw passes share. */

import type { PassHost, ViewInfo } from "../context.ts";

/** Tiles per art pixel of buildings, boats and other props. */
export const ENTITY_SCALE = 0.145;

const NO_REALM = "#94a3b8";

export function realmColor(host: PassHost, kingdomId: number): string {
  return host.sim.kingdoms.get(kingdomId)?.borderColor ?? NO_REALM;
}

/** Position between the last tick and this one; a jump (landing, boarding) is not smeared. */
export function blend(from: number, to: number, share: number): number {
  const step = to - from;
  return step > 1.5 || step < -1.5 ? to : from + step * share;
}

export function inView(view: ViewInfo, x: number, y: number, margin: number): boolean {
  return x >= view.minTx - margin && x <= view.maxTx + margin && y >= view.minTy - margin && y <= view.maxTy + margin + 1;
}

/** A length of `pixels` on screen, but never less than `tiles` in the world. */
export function atLeast(view: ViewInfo, pixels: number, tiles: number): number {
  return Math.max(pixels / view.zoom, tiles);
}
