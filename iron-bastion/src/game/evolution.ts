/**
 * HQ dock constants and the escalating respawn curves. The MK I–III hull
 * evolutions moved to frames in parts.ts: blueprints from enemy HQs replace
 * the scrap purchase.
 */

export const BASE_DOCK_RADIUS_TILES = 5.4;
export const BASE_CLASS_SWAP_COST = 60;
export const BASE_INSTANT_REPAIR_COST = 35;

/**
 * Escalating player respawn timer: each destruction AND longer mission duration
 * steadily increase repair/rebuild time at Blue HQ (capped at 24s).
 */
export function computePlayerRespawnSec(deathsCount: number, elapsedSec: number): number {
  const safeDeaths = Math.max(1, Math.floor(deathsCount));
  const safeElapsed = Math.max(0, elapsedSec);
  const timePenalty = Math.floor(safeElapsed / 45) * 1.5;
  const raw = 4.0 + safeDeaths * 3.0 + timePenalty;
  return Math.min(24.0, Math.round(raw * 10) / 10);
}

/**
 * Escalating faction AI respawn interval: accumulates attrition from destroyed tanks/turrets
 * and battle time so late-game kills open real strategic windows to crack rival POIs & HQs.
 */
export function computeFactionSpawnIntervalSec(
  baseInterval: number,
  totalLosses: number,
  elapsedSec: number,
  heldPois: number,
): number {
  const lossPenalty = Math.max(0, totalLosses) * 0.42;
  const timePenalty = Math.min(7.5, Math.max(0, elapsedSec) / 38);
  const poiBonus = Math.min(2.8, Math.max(0, heldPois) * 0.35);
  const raw = baseInterval + lossPenalty + timePenalty - poiBonus;
  return Math.max(4.4, Math.min(20.0, Math.round(raw * 10) / 10));
}
