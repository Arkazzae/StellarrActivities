import { CHILD_ADULT_AGE, computeGenomeModifiers, isSentientRaceKind } from './genetics.ts';
import type { CreatureKind, TraitId, Unit, UnitGene, UnitRole } from './types.ts';

/**
 * Per-species, role, age, trait, and genetic scale hierarchy so animals, dwarves,
 * humans, elves, orcs, bears, and demons have crisp, authentic proportions!
 * Relative to buildings (`zoom * 0.145`):
 * pig/sheep < wolf/dwarf < cow/human/skeleton/zombie < elf/soldier < orc/king < bear < demon
 */
export function getUnitRenderScale(
  kind: CreatureKind,
  role: UnitRole,
  traits: TraitId[],
  age: number,
  genes: UnitGene[] | undefined,
  zoom: number
): number {
  let base = 0.106;
  switch (kind) {
    case 'pig':
      base = 0.086;
      break;
    case 'sheep':
      base = 0.091;
      break;
    case 'wolf':
      base = 0.097;
      break;
    case 'cow':
      base = 0.108;
      break;
    case 'bear':
      base = 0.132;
      break;
    case 'demon':
      base = 0.138;
      break;
    case 'skeleton':
      base = 0.105;
      break;
    case 'zombie':
      base = 0.107;
      break;
    case 'dwarves':
      base = role === 'king' ? 0.111 : role === 'soldier' || role === 'archer' ? 0.104 : 0.099;
      break;
    case 'humans':
      base = role === 'king' ? 0.118 : role === 'soldier' || role === 'archer' ? 0.111 : 0.107;
      break;
    case 'elves':
      base = role === 'king' ? 0.120 : role === 'soldier' || role === 'archer' ? 0.114 : 0.110;
      break;
    case 'orcs':
      base = role === 'king' ? 0.128 : role === 'soldier' || role === 'archer' ? 0.121 : 0.116;
      break;
    case 'dragon':
      base = 0.145;
      break;
    default:
      base = 0.106;
      break;
  }

  const giantScale = traits.includes('giant') ? 1.3 : 1;
  const geneScale = genes && genes.length > 0 ? computeGenomeModifiers(genes).scaleMult : 1;
  // Children of sentient races grow smoothly from 0.66x (age 0) to 1.0x (age 14+)
  const childScale =
    isSentientRaceKind(kind) && age < CHILD_ADULT_AGE
      ? 0.66 + 0.34 * Math.max(0, age / CHILD_ADULT_AGE)
      : 1;

  return zoom * base * giantScale * geneScale * childScale;
}

export interface UnitWalkPose {
  /** 0 = grounded idle/passing, 1 = stride A, 2 = stride B */
  pose: 0 | 1 | 2;
  /** subtle grounded vertical stride bob in pixels (0 when idle/swimming/KO) */
  hopPx: number;
  /** subtle forward lean / gait tilt in radians */
  tiltRad: number;
  /** whether unit is actively walking on land */
  isWalking: boolean;
}

const GAIT_CYCLE: readonly (0 | 1 | 2)[] = [1, 0, 2, 0];

/**
 * Computes grounded 4-beat walking gait (1 -> 0 -> 2 -> 0) only while a unit has real
 * movement velocity on land; stationary, working, interacting, swimming, or KO units
 * always settle cleanly onto pose 0 (planted feet, zero hop).
 */
export function getUnitWalkPose(u: Unit, zoom: number): UnitWalkPose {
  if (u.koTimer > 0 || u.isSwimming) {
    return { pose: 0, hopPx: 0, tiltRad: 0, isWalking: false };
  }
  const isBusy = (u.workTimer ?? 0) > 0 || (u.interactionTimer ?? 0) > 0;
  const speed = Math.hypot(u.vx, u.vy);
  if (isBusy || speed <= 0.35) {
    return { pose: 0, hopPx: 0, tiltRad: 0, isWalking: false };
  }

  const beat = ((Math.floor(u.walkPhase / (Math.PI * 0.5)) % 4) + 4) % 4;
  const pose = GAIT_CYCLE[beat];
  // Subtle natural stride bob peaking softly mid-step (half the old frog-hop!)
  const hopPx = Math.abs(Math.sin(u.walkPhase)) * zoom * 0.052;
  const tiltRad = pose === 1 ? 0.045 : pose === 2 ? -0.04 : 0;

  return { pose, hopPx, tiltRad, isWalking: true };
}
