/**
 * District checkpoint persistence.
 *
 * The run itself lives in engine state with no mid-sector snapshot, so the
 * host stores what a visit must be able to rebuild: the district the player
 * reached, the loadout they picked, and the permanent progress — upgrades,
 * evolution, scrap, score and the records — that carries into it. The blob
 * is plain JSON a few hundred bytes wide, well inside the host's frame.
 */

import type { ActivityState, JsonValue } from "@stellarr/sdk";

import type { GameEngine } from "../game/engine.ts";
import { EVOLUTION_SPECS } from "../game/evolution.ts";
import type {
  Difficulty,
  EvolutionId,
  TankClassId,
  TankCustomization,
  UpgradeKey,
  UpgradeLevels,
} from "../game/types.ts";

const SAVE_VERSION = 1;

export interface Checkpoint {
  v: number;
  sector: number;
  score: number;
  bestScore: number;
  scrap: number;
  upgrades: UpgradeLevels;
  evolution: EvolutionId;
  evolutionTier: number;
  tankClass: TankClassId;
  customization: TankCustomization;
  difficulty: Difficulty;
}

const UPGRADE_KEY_LIST: UpgradeKey[] = ["cannon", "armor", "engine", "radar", "shieldGen", "ammo"];

export function serializeCheckpoint(engine: GameEngine): ActivityState {
  return {
    v: SAVE_VERSION,
    sector: engine.sectorIndex,
    score: Math.round(engine.score),
    bestScore: Math.round(engine.bestScore),
    scrap: Math.round(engine.scrap),
    upgrades: UPGRADE_KEY_LIST.map((key) => engine.upgrades[key]),
    evolution: engine.player.evolutionId,
    evolutionTier: engine.player.evolutionTier,
    tankClass: engine.selectedClass,
    customization: {
      paint: engine.customization.paint,
      chassis: engine.customization.chassis,
      barrel: engine.customization.barrel,
      emblem: engine.customization.emblem,
    },
    difficulty: engine.difficulty,
  } as unknown as ActivityState;
}

export function parseCheckpoint(data: ActivityState | null): Checkpoint | null {
  if (!data || data.v !== SAVE_VERSION) return null;
  const upgradesRaw = data.upgrades;
  if (!Array.isArray(upgradesRaw) || upgradesRaw.length !== UPGRADE_KEY_LIST.length) return null;
  const upgrades = {} as UpgradeLevels;
  UPGRADE_KEY_LIST.forEach((key, index) => {
    const value = upgradesRaw[index];
    upgrades[key] = typeof value === "number" && value >= 0 ? Math.floor(value) : 0;
  });
  const custRaw = data.customization;
  if (typeof custRaw !== "object" || custRaw === null || Array.isArray(custRaw)) return null;
  const customization = custRaw as Record<string, JsonValue>;
  const checkpoint: Checkpoint = {
    v: SAVE_VERSION,
    sector: numberOr(data.sector, 0),
    score: numberOr(data.score, 0),
    bestScore: numberOr(data.bestScore, 0),
    scrap: numberOr(data.scrap, 80),
    upgrades,
    evolution: stringOr(data.evolution, "mk1_base") as EvolutionId,
    evolutionTier: numberOr(data.evolutionTier, 1),
    tankClass: stringOr(data.tankClass, "assault") as TankClassId,
    customization: {
      paint: stringOr(customization.paint, "desert") as TankCustomization["paint"],
      chassis: stringOr(customization.chassis, "standard") as TankCustomization["chassis"],
      barrel: stringOr(customization.barrel, "standard") as TankCustomization["barrel"],
      emblem: stringOr(customization.emblem, "star") as TankCustomization["emblem"],
    },
    difficulty: stringOr(data.difficulty, "standard") as Difficulty,
  };
  if (!(checkpoint.evolution in EVOLUTION_SPECS)) checkpoint.evolution = "mk1_base";
  return checkpoint;
}

function numberOr(value: JsonValue | undefined, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function stringOr(value: JsonValue | undefined, fallback: string): string {
  return typeof value === "string" && value.length > 0 ? value : fallback;
}

/**
 * Rebuild a saved run on top of a fresh `startNewGame`. The engine keeps no
 * state-restore API, so the checkpoint walks the public purchase paths:
 * scrap is granted, upgrades and evolutions are bought for real (derived
 * stats, shields and auras all apply), then the purse and score are put back.
 */
export function applyCheckpoint(engine: GameEngine, checkpoint: Checkpoint): void {
  engine.scrap = 100000;

  for (const key of UPGRADE_KEY_LIST) {
    const level = Math.min(3, checkpoint.upgrades[key]);
    for (let i = 0; i < level; i++) engine.buyUpgrade(key);
  }

  if (checkpoint.evolution !== "mk1_base") {
    const spec = EVOLUTION_SPECS[checkpoint.evolution];
    if (spec.tier >= 2) {
      for (const parentId of spec.parentIds) {
        if (engine.player.evolutionId === parentId) break;
        if (engine.evolvePlayer(parentId)) break;
      }
    }
    if (engine.player.evolutionId !== checkpoint.evolution) {
      engine.evolvePlayer(checkpoint.evolution);
    }
  }

  engine.scrap = checkpoint.scrap;
  engine.score = checkpoint.score;
  if (checkpoint.bestScore > engine.bestScore) engine.bestScore = checkpoint.bestScore;
}
