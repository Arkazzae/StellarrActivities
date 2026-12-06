/**
 * Level-of-detail tiers for the world renderer, keyed by camera zoom in pixels per tile.
 * The strategic tier draws compact nano sprites, the closeup tier the full diorama detail.
 */

export type LodTier = "strategic" | "standard" | "closeup";

export function getLodTier(zoom: number): LodTier {
  if (zoom < 8.2) return "strategic";
  if (zoom >= 17.5) return "closeup";
  return "standard";
}