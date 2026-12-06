import type { EvolutionId, EvolutionTier } from './types.ts';

export interface EvolutionSpec {
  id: EvolutionId;
  tier: EvolutionTier;
  name: string;
  codename: string;
  cost: number;
  parentIds: EvolutionId[];
  summary: string;
  accentHex: string;
  bonusMaxHp: number;
  bonusAutoShield: number;
  speedMult: number;
  fireRateMult: number; // < 1 means faster fire
  projectileSpeedMult: number;
  damageBonus: number;
  twinBarrel: boolean;
  explosiveRadius: number;
  breaksBrickFast: boolean;
  breaksSteel: boolean;
  piercing: boolean;
  captureRateMult: number;
  repairAura: boolean;
  visionBonus: number;
  dashCooldownMult: number;
}

export const BASE_DOCK_RADIUS_TILES = 5.4;
export const BASE_RETROFIT_COST = 40;
export const BASE_CLASS_SWAP_COST = 60;
export const BASE_INSTANT_REPAIR_COST = 35;

export const EVOLUTION_SPECS: Record<EvolutionId, EvolutionSpec> = {
  mk1_base: {
    id: 'mk1_base',
    tier: 1,
    name: 'Mk I · Kadłub Bazowy',
    codename: 'MK-I',
    cost: 0,
    parentIds: [],
    summary: 'Standardowy pancerz polowy. Zbieraj złom i wróć do bazy HQ, aby ewoluować.',
    accentHex: '#94a3b8',
    bonusMaxHp: 0,
    bonusAutoShield: 0,
    speedMult: 1.0,
    fireRateMult: 1.0,
    projectileSpeedMult: 1.0,
    damageBonus: 0,
    twinBarrel: false,
    explosiveRadius: 0,
    breaksBrickFast: false,
    breaksSteel: false,
    piercing: false,
    captureRateMult: 1.0,
    repairAura: false,
    visionBonus: 0,
    dashCooldownMult: 1.0,
  },
  t2_stryker: {
    id: 't2_stryker',
    tier: 2,
    name: 'Mk II · Łowca Stryker',
    codename: 'STRYKER',
    cost: 160,
    parentIds: ['mk1_base'],
    summary: '+18% prędkości, szybszy Dash i działo dalekiego zasięgu.',
    accentHex: '#38bdf8',
    bonusMaxHp: 1,
    bonusAutoShield: 0,
    speedMult: 1.18,
    fireRateMult: 0.88,
    projectileSpeedMult: 1.2,
    damageBonus: 0,
    twinBarrel: false,
    explosiveRadius: 0,
    breaksBrickFast: false,
    breaksSteel: false,
    piercing: false,
    captureRateMult: 1.15,
    repairAura: false,
    visionBonus: 1.4,
    dashCooldownMult: 0.82,
  },
  t2_siege: {
    id: 't2_siege',
    tier: 2,
    name: 'Mk II · Niszczyciel',
    codename: 'SIEGE',
    cost: 160,
    parentIds: ['mk1_base'],
    summary: '+2 Maks. HP, +1 DMG, niszczy cegły 1 strzałem i pociski HE.',
    accentHex: '#f97316',
    bonusMaxHp: 2,
    bonusAutoShield: 0,
    speedMult: 0.98,
    fireRateMult: 0.96,
    projectileSpeedMult: 1.04,
    damageBonus: 1,
    twinBarrel: false,
    explosiveRadius: 15,
    breaksBrickFast: true,
    breaksSteel: false,
    piercing: false,
    captureRateMult: 1.0,
    repairAura: false,
    visionBonus: 0.4,
    dashCooldownMult: 1.0,
  },
  t2_aegis: {
    id: 't2_aegis',
    tier: 2,
    name: 'Mk II · Bastion Aegis',
    codename: 'AEGIS',
    cost: 160,
    parentIds: ['mk1_base'],
    summary: '+3 Maks. HP, +1 regenerująca się tarcza i aura naprawy sojuszników.',
    accentHex: '#34d399',
    bonusMaxHp: 3,
    bonusAutoShield: 1,
    speedMult: 1.02,
    fireRateMult: 0.95,
    projectileSpeedMult: 1.05,
    damageBonus: 0,
    twinBarrel: false,
    explosiveRadius: 0,
    breaksBrickFast: false,
    breaksSteel: false,
    piercing: false,
    captureRateMult: 1.3,
    repairAura: true,
    visionBonus: 0.8,
    dashCooldownMult: 0.94,
  },
  t3_phantom: {
    id: 't3_phantom',
    tier: 3,
    name: 'Mk III · Widmo-Rail',
    codename: 'PHANTOM',
    cost: 340,
    parentIds: ['t2_stryker', 't2_siege'],
    summary: 'Podwójne działo Rail, przebija stal i czołgi, maksymalna mobilność.',
    accentHex: '#818cf8',
    bonusMaxHp: 2,
    bonusAutoShield: 1,
    speedMult: 1.24,
    fireRateMult: 0.8,
    projectileSpeedMult: 1.32,
    damageBonus: 1,
    twinBarrel: true,
    explosiveRadius: 12,
    breaksBrickFast: true,
    breaksSteel: true,
    piercing: true,
    captureRateMult: 1.25,
    repairAura: false,
    visionBonus: 2.2,
    dashCooldownMult: 0.72,
  },
  t3_colossus: {
    id: 't3_colossus',
    tier: 3,
    name: 'Mk III · Tytan Oblężniczy',
    codename: 'COLOSSUS',
    cost: 340,
    parentIds: ['t2_siege', 't2_aegis'],
    summary: '+5 Maks. HP, +2 DMG, potężne pociski HE (24px) kruszące stal.',
    accentHex: '#fbbf24',
    bonusMaxHp: 5,
    bonusAutoShield: 1,
    speedMult: 0.95,
    fireRateMult: 0.92,
    projectileSpeedMult: 1.08,
    damageBonus: 2,
    twinBarrel: false,
    explosiveRadius: 24,
    breaksBrickFast: true,
    breaksSteel: true,
    piercing: false,
    captureRateMult: 1.15,
    repairAura: false,
    visionBonus: 1.0,
    dashCooldownMult: 0.95,
  },
  t3_command: {
    id: 't3_command',
    tier: 3,
    name: 'Mk III · Dowódca Polowy',
    codename: 'COMMAND',
    cost: 340,
    parentIds: ['t2_aegis', 't2_stryker'],
    summary: 'Podwójne działo, +2 regenerujące tarcze, aura naprawy i +50% przejmowania POI.',
    accentHex: '#2dd4bf',
    bonusMaxHp: 4,
    bonusAutoShield: 2,
    speedMult: 1.1,
    fireRateMult: 0.86,
    projectileSpeedMult: 1.16,
    damageBonus: 1,
    twinBarrel: true,
    explosiveRadius: 14,
    breaksBrickFast: true,
    breaksSteel: false,
    piercing: false,
    captureRateMult: 1.5,
    repairAura: true,
    visionBonus: 2.0,
    dashCooldownMult: 0.84,
  },
};

export const TIER2_EVOLUTIONS: EvolutionId[] = ['t2_stryker', 't2_siege', 't2_aegis'];
export const TIER3_EVOLUTIONS: EvolutionId[] = ['t3_phantom', 't3_colossus', 't3_command'];

export function canEvolveTo(currentId: EvolutionId, targetId: EvolutionId): boolean {
  if (currentId === targetId) return false;
  const spec = EVOLUTION_SPECS[targetId];
  return spec.parentIds.includes(currentId);
}

export function getNextEvolutions(currentId: EvolutionId): EvolutionSpec[] {
  return Object.values(EVOLUTION_SPECS).filter((spec) => spec.parentIds.includes(currentId));
}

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
