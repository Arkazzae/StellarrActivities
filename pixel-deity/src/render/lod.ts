/**
 * Level-of-detail tiers, keyed by camera zoom in pixels per tile: the strategic
 * tier shows bodies and banners, the closeup tier every glint and ember.
 */

export type LodTier = "strategic" | "standard" | "closeup";

export function getLodTier(zoom: number): LodTier {
  if (zoom < 8.2) return "strategic";
  if (zoom >= 17.5) return "closeup";
  return "standard";
}
