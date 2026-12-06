import type { BuildingKind, FloraType } from './types.ts';

export type DepthCategory = 'port' | 'flora' | 'building' | 'fire' | 'boat' | 'caravan' | 'tornado' | 'unit';

export const DEPTH_TIE_ORDER: Record<DepthCategory, number> = {
  port: 0,
  flora: 1,
  building: 2,
  fire: 3,
  boat: 4,
  caravan: 5,
  tornado: 6,
  unit: 7,
};

export interface DepthSortable {
  sortY: number;
  tieOrder: number;
  sortX: number;
}

/**
 * Ground-contact baseline Y (in world tiles) for flora & static props.
 * Matches sprite grounding at (ty + 0.94) minus ~0.06 trunk-base inset so units
 * walking north of the trunk tuck cleanly behind the canopy/trunk and units
 * walking south step cleanly in front.
 */
export function getFloraSortY(ty: number, flora: FloraType): number {
  if (flora === 'volcano') return ty + 0.90;
  if (flora === 'sapling') return ty + 0.85;
  if (flora === 'bush') return ty + 0.86;
  return ty + 0.88;
}

/**
 * Ground-contact baseline Y (in world tiles) for buildings.
 * Ports sit flush on the water/shore surface so adjacent boats & units on shore render above them;
 * campfires sit slightly lower than solid-walled houses, halls, tents & towers.
 */
export function getBuildingSortY(ty: number, kind: BuildingKind): number {
  if (kind === 'port') return ty + 0.25;
  if (kind === 'pasture') return ty + 0.30;
  if (kind === 'campfire') return ty + 0.78;
  return ty + 0.90;
}

/** Ground-contact baseline Y for active tile flames. */
export function getFireSortY(ty: number): number {
  return ty + 0.89;
}

/** Waterline baseline Y for sailing boats. */
export function getBoatSortY(y: number): number {
  return y + 0.22;
}

/** Ground-contact baseline Y for overland trade caravans. */
export function getCaravanSortY(y: number): number {
  return y + 0.14;
}

/** Ground-contact baseline Y for tornados. */
export function getTornadoSortY(y: number): number {
  return y + 0.2;
}

/** Ground-contact foot baseline Y for ground mobs/units. */
export function getUnitSortY(y: number): number {
  return y;
}

/**
 * Unified deterministic 2.5D painter's-algorithm comparator.
 * Sorts back-to-front by ground-contact Y, breaking exact ties by category then X
 * so overlapping sprites never z-fight or flicker between frames.
 */
export function compareDepthItems(a: DepthSortable, b: DepthSortable): number {
  const dy = a.sortY - b.sortY;
  if (dy !== 0) return dy;
  const dt = a.tieOrder - b.tieOrder;
  if (dt !== 0) return dt;
  return a.sortX - b.sortX;
}
