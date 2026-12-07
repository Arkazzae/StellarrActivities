/**
 * Combat balance for the AI-driven tanks, in one place.
 *
 * Three layers stack on every AI unit:
 *  1. ARCHETYPE_COMBAT: the base tank, tuned so a Standard AI tank and the
 *     player's matching class trade evenly (hull × sustained damage, see
 *     `duelRating`): the player no longer outguns a same-tier AI.
 *  2. AI_TECH_TIERS: the faction's war effort. Every side fields better tanks
 *     as the campaign advances and as it wins fights, POIs and HQs; a tank
 *     rolls out with the gear its faction had researched at that moment,
 *     drawn from the player's own parts catalogue.
 *  3. DIFFICULTY_SPECS: the edge the hostile AI gets on harder settings. The
 *     player's own tank is never weakened by difficulty; allies get no edge.
 */

import type { Difficulty, EnemyArchetype } from './types.ts';
import type { PartId } from './parts.ts';

export interface ArchetypeCombat {
  hp: number;
  speed: number;
  radius: number;
  /** Shell speed in px/s; the mortar lobs a shell instead. */
  shellSpeed: number;
  rangeTiles: number;
  damage: number;
  /** Rounds per attack: one telegraph, then the burst. */
  burst: number;
  /** Seconds between the rounds of a burst. */
  burstGap: number;
  /** Seconds after a burst before the next telegraph may start. */
  cooldown: number;
  telegraph: number;
  /** Slow-down after the last round of a burst. */
  recover: number;
}

export const ARCHETYPE_COMBAT: Record<EnemyArchetype, ArchetypeCombat> = {
  // Mirrors the Recon class: light hull, quick double-taps.
  scout: {
    hp: 5,
    speed: 38,
    radius: 5.5,
    shellSpeed: 150,
    rangeTiles: 8,
    damage: 1,
    burst: 3,
    burstGap: 0.22,
    cooldown: 0.55,
    telegraph: 0.35,
    recover: 0.2,
  },
  // Mirrors the Assault class with a twin gun.
  vanguard: {
    hp: 6,
    speed: 33,
    radius: 6.0,
    shellSpeed: 145,
    rangeTiles: 7.5,
    damage: 1,
    burst: 3,
    burstGap: 0.2,
    cooldown: 0.9,
    telegraph: 0.45,
    recover: 0.25,
  },
  // Mirrors the Heavy class: two-damage rounds, slow but brutal.
  bruiser: {
    hp: 9,
    speed: 25,
    radius: 6.5,
    shellSpeed: 135,
    rangeTiles: 8.5,
    damage: 2,
    burst: 2,
    burstGap: 0.35,
    cooldown: 0.8,
    telegraph: 0.55,
    recover: 0.3,
  },
  // Indirect fire: one shell on a telegraphed spot.
  mortar: {
    hp: 5,
    speed: 25,
    radius: 6.0,
    shellSpeed: 0,
    rangeTiles: 10,
    damage: 1,
    burst: 1,
    burstGap: 0,
    cooldown: 2.6,
    telegraph: 0.54,
    recover: 0.5,
  },
};

export interface TechTier {
  /** The catalogue part this research stands for (dock names, HUD). */
  part: PartId;
  hpBonus: number;
  reloadMult: number;
  speedMult: number;
  shellSpeedMult: number;
  rangeBonus: number;
  /** Explosive reactive armour: shrugs a direct hit every ERA cooldown. */
  era: boolean;
}

/** Cumulative: level N carries every tier up to N. Index 0 is level 1. */
export const AI_TECH_TIERS: readonly TechTier[] = [
  { part: 'armor_plates', hpBonus: 1, reloadMult: 1, speedMult: 1, shellSpeedMult: 1, rangeBonus: 0, era: false },
  { part: 'gun_40', hpBonus: 0, reloadMult: 0.85, speedMult: 1, shellSpeedMult: 1, rangeBonus: 0, era: false },
  { part: 'drive_turbodiesel', hpBonus: 0, reloadMult: 1, speedMult: 1.08, shellSpeedMult: 1, rangeBonus: 0, era: false },
  { part: 'gun_60_rail', hpBonus: 0, reloadMult: 1, speedMult: 1, shellSpeedMult: 1.2, rangeBonus: 1, era: false },
  { part: 'armor_composite', hpBonus: 2, reloadMult: 1, speedMult: 1, shellSpeedMult: 1, rangeBonus: 0, era: false },
  { part: 'armor_era', hpBonus: 0, reloadMult: 0.9, speedMult: 1, shellSpeedMult: 1, rangeBonus: 0, era: true },
];

export const AI_TECH_MAX = AI_TECH_TIERS.length;

export interface TechLoadout {
  level: number;
  hpBonus: number;
  reloadMult: number;
  speedMult: number;
  shellSpeedMult: number;
  rangeBonus: number;
  era: boolean;
}

export function techLoadout(level: number): TechLoadout {
  const lv = Math.max(0, Math.min(AI_TECH_MAX, Math.floor(level)));
  const out: TechLoadout = {
    level: lv,
    hpBonus: 0,
    reloadMult: 1,
    speedMult: 1,
    shellSpeedMult: 1,
    rangeBonus: 0,
    era: false,
  };
  for (let i = 0; i < lv; i++) {
    const t = AI_TECH_TIERS[i];
    out.hpBonus += t.hpBonus;
    out.reloadMult *= t.reloadMult;
    out.speedMult *= t.speedMult;
    out.shellSpeedMult *= t.shellSpeedMult;
    out.rangeBonus += t.rangeBonus;
    out.era = out.era || t.era;
  }
  return out;
}

/** What a faction's war effort earns it, in tech points (1 point = 1 level). */
export const TECH_GAIN = {
  /** Steady research while the district is contested. */
  perMinute: 0.2,
  kill: 0.035,
  turret: 0.1,
  poi: 0.15,
  hq: 0.75,
  /** Every district the campaign has already fought through. */
  perSector: 1.0,
} as const;

/**
 * Base artillery: two pits behind every HQ lob telegraphed shells over the
 * walls. Slow and dodgeable (a marker shows where it lands), but it hurts.
 * Its reload scales with the side's turret cooldown, so harder settings fire
 * faster for the hostile sides only.
 */
export const BASE_ARTILLERY = {
  rangeTiles: 14,
  /** Too close to arc a shell onto: the guns leave it to the turrets. */
  minRangeTiles: 3.5,
  telegraph: 1.1,
  cooldown: 6.5,
  damage: 2,
  splashRadius: 22,
  /** Landing scatter in px, either side. */
  spread: 10,
  /** Extra seconds of flight over a tank mortar, so the marker can be read. */
  extraFlight: 0.35,
  hpMult: 1.4,
} as const;

export interface DifficultySpec {
  /** Extra hull on every hostile AI tank. */
  hpBonus: number;
  /** Multiplies hostile AI cooldowns and burst gaps. */
  reloadMult: number;
  speedMult: number;
  /** Scales the telegraph the player reads before an AI shot. */
  telegraphMult: number;
  /** 0 aims at where the target is, 1 leads a steady target perfectly. */
  leadAccuracy: number;
  /** Random aim error in radians, either side. */
  aimJitter: number;
  /** Tech levels hostile factions start the district with. */
  techStart: number;
  /** Multiplies the hostile factions' tech gains. */
  techRate: number;
  /** Extra tanks a hostile faction may field. */
  extraUnits: number;
  hqHp: number;
  turretHp: number;
  turretCooldown: number;
  /** Hostile tanks allowed in an attack at once, per faction. */
  attackTokens: number;
  /** Seconds off a hostile faction's reinforcement timer. */
  spawnHaste: number;
}

/**
 * Standard is an even war: the hostile AI fights with the same rules and the
 * same budget as the player. Veteran and Elite hand it the edge.
 */
export const DIFFICULTY_SPECS: Record<Difficulty, DifficultySpec> = {
  standard: {
    hpBonus: 0,
    reloadMult: 1,
    speedMult: 1,
    telegraphMult: 1,
    leadAccuracy: 0.55,
    aimJitter: 0.07,
    techStart: 0,
    techRate: 1,
    extraUnits: 0,
    hqHp: 48,
    turretHp: 10,
    turretCooldown: 1.75,
    attackTokens: 5,
    spawnHaste: 0,
  },
  veteran: {
    hpBonus: 1,
    reloadMult: 0.85,
    speedMult: 1.06,
    telegraphMult: 0.9,
    leadAccuracy: 0.8,
    aimJitter: 0.04,
    techStart: 1,
    techRate: 1.35,
    extraUnits: 1,
    hqHp: 60,
    turretHp: 12,
    turretCooldown: 1.45,
    attackTokens: 6,
    spawnHaste: 0.8,
  },
  elite: {
    hpBonus: 2,
    reloadMult: 0.72,
    speedMult: 1.1,
    telegraphMult: 0.8,
    leadAccuracy: 1,
    aimJitter: 0.02,
    techStart: 2,
    techRate: 1.7,
    extraUnits: 2,
    hqHp: 72,
    turretHp: 14,
    turretCooldown: 1.25,
    attackTokens: 7,
    spawnHaste: 1.6,
  },
};

/** What allies and the player's own side play with, whatever the difficulty. */
export const EVEN_SPEC: DifficultySpec = DIFFICULTY_SPECS.standard;

/** Seconds per AI attack cycle: telegraph, burst, recover, cooldown. */
export function attackCycleSec(c: ArchetypeCombat, reloadMult = 1, telegraphMult = 1): number {
  return (
    c.telegraph * telegraphMult +
    (c.burst - 1) * c.burstGap * reloadMult +
    c.recover +
    c.cooldown * reloadMult
  );
}

/**
 * Hull × sustained damage per second: how long a tank lasts times how hard
 * it hits. Two tanks with the same rating trade evenly in a straight duel.
 */
export function duelRating(hp: number, damagePerShot: number, shotsPerCycle: number, cycleSec: number): number {
  return (hp * damagePerShot * shotsPerCycle) / cycleSec;
}
