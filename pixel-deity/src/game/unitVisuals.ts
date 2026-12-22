/** How big a creature is drawn and how it carries itself while walking. */

import { ADULT_AGE } from '../sim/units.ts';
import type { CreatureKind, Unit } from './types.ts';

/** Tiles per art pixel, so every kind keeps its proportions beside the buildings. */
const SIZE: Readonly<Record<CreatureKind, number>> = {
  pig: 0.086,
  sheep: 0.091,
  wolf: 0.097,
  cow: 0.108,
  bear: 0.132,
  demon: 0.138,
  skeleton: 0.105,
  zombie: 0.107,
  dwarves: 0.099,
  humans: 0.107,
  elves: 0.11,
  orcs: 0.116,
  dragon: 0.145,
};

/** World units per pixel of a unit's sprite. Children grow into their size; soldiers and rulers stand taller. */
export function unitScale(u: Unit): number {
  let scale = SIZE[u.kind];
  if (u.role === 'king') scale *= 1.1;
  else if (u.role === 'soldier' || u.role === 'archer') scale *= 1.045;
  if (u.role === 'villager' && u.age < ADULT_AGE) scale *= 0.66 + 0.34 * Math.max(0, u.age / ADULT_AGE);
  if (u.traits.length > 0 && u.traits.includes('giant')) scale *= 1.3;
  return scale;
}

export interface Gait {
  /** 0 standing or passing, 1 and 2 the two strides. */
  pose: 0 | 1 | 2;
  /** Height of the stride's bob, in tiles. */
  hop: number;
  /** Lean of the body, in radians. */
  tilt: number;
  walking: boolean;
}

const STANDING: Readonly<Gait> = { pose: 0, hop: 0, tilt: 0, walking: false };
const CYCLE: readonly (0 | 1 | 2)[] = [1, 0, 2, 0];
const gait: Gait = { pose: 0, hop: 0, tilt: 0, walking: true };

/**
 * The four-beat walk of a unit that really moves; anyone busy, swimming or
 * fallen stands. The result is shared and only valid until the next call.
 */
export function unitGait(u: Unit): Readonly<Gait> {
  if (u.koTimer > 0 || u.isSwimming || u.workTimer > 0 || u.interactionTimer > 0) return STANDING;
  if (u.vx * u.vx + u.vy * u.vy <= 0.12) return STANDING;
  const beat = ((Math.floor(u.walkPhase / (Math.PI * 0.5)) % 4) + 4) % 4;
  gait.pose = CYCLE[beat];
  gait.hop = Math.abs(Math.sin(u.walkPhase)) * 0.052;
  gait.tilt = gait.pose === 1 ? 0.045 : gait.pose === 2 ? -0.04 : 0;
  return gait;
}
