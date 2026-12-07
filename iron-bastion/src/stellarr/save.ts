/**
 * District checkpoint persistence.
 *
 * The run itself lives in engine state with no mid-sector snapshot, so the
 * host stores what a visit must be able to rebuild: the district the player
 * reached, the class and paint they picked, and the permanent progress that
 * carries into it: the parts workshop (mounted loadout, storage, built
 * frames), the frame blueprints, scrap, score and the records. The blob is
 * plain JSON well inside the host's frame.
 *
 * Version 1 checkpoints came from the old levelled upgrades and evolutions.
 * They load as a factory tank with the scrap those purchases cost refunded,
 * so nothing a player paid for is lost.
 */

import type { ActivityState, JsonValue } from "@stellarr/sdk";

import type { GameEngine } from "../game/engine.ts";
import { cloneWorkshop, defaultWorkshop, sanitizeWorkshop, type Workshop } from "../game/parts.ts";
import type { Difficulty, Faction, TankClassId, TankCustomization } from "../game/types.ts";

const SAVE_VERSION = 2;

export interface Checkpoint {
  v: number;
  sector: number;
  score: number;
  bestScore: number;
  scrap: number;
  workshop: Workshop;
  /** Factions whose frame blueprints the Alliance holds. */
  blueprints: Faction[];
  tankClass: TankClassId;
  customization: TankCustomization;
  difficulty: Difficulty;
}

/** What the version 1 upgrade levels cost, per saved key, cumulative by level. */
const LEGACY_UPGRADE_COSTS: number[][] = [
  [120, 240, 400], // cannon
  [110, 220, 360], // armor
  [100, 200, 320], // engine
  [100, 200, 320], // radar
  [130, 250, 390], // shield generator
  [140, 270, 420], // ammo
];
const LEGACY_TIER2_COST = 160;
const LEGACY_TIER3_COST = 340;

const BLUEPRINT_FACTIONS: Faction[] = ["red", "green", "violet"];

export function serializeCheckpoint(engine: GameEngine): ActivityState {
  const ws = engine.workshop;
  return {
    v: SAVE_VERSION,
    sector: engine.sectorIndex,
    score: Math.round(engine.score),
    bestScore: Math.round(engine.bestScore),
    scrap: Math.round(engine.scrap),
    workshop: {
      loadout: {
        frame: ws.loadout.frame,
        gun: ws.loadout.gun,
        ammo: ws.loadout.ammo,
        armor: ws.loadout.armor,
        drive: ws.loadout.drive,
        elec: [...ws.loadout.elec],
      },
      storage: [...ws.storage],
      builtFrames: [...ws.builtFrames],
    },
    blueprints: [...engine.blueprints.blue],
    tankClass: engine.selectedClass,
    customization: {
      paint: engine.customization.paint,
      emblem: engine.customization.emblem,
    },
    difficulty: engine.difficulty,
  } as unknown as ActivityState;
}

export function parseCheckpoint(data: ActivityState | null): Checkpoint | null {
  if (!data || (data.v !== SAVE_VERSION && data.v !== 1)) return null;
  const custRaw = data.customization;
  if (typeof custRaw !== "object" || custRaw === null || Array.isArray(custRaw)) return null;
  const customization = custRaw as Record<string, JsonValue>;

  let scrap = numberOr(data.scrap, 80);
  let workshop: Workshop;
  let blueprints: Faction[];
  if (data.v === 1) {
    scrap += legacyRefund(data);
    workshop = defaultWorkshop();
    blueprints = [];
  } else {
    workshop = sanitizeWorkshop(data.workshop);
    const raw = Array.isArray(data.blueprints) ? data.blueprints : [];
    blueprints = BLUEPRINT_FACTIONS.filter((f) => raw.includes(f));
  }

  return {
    v: SAVE_VERSION,
    sector: numberOr(data.sector, 0),
    score: numberOr(data.score, 0),
    bestScore: numberOr(data.bestScore, 0),
    scrap,
    workshop,
    blueprints,
    tankClass: stringOr(data.tankClass, "assault") as TankClassId,
    customization: {
      paint: stringOr(customization.paint, "desert") as TankCustomization["paint"],
      emblem: stringOr(customization.emblem, "star") as TankCustomization["emblem"],
    },
    difficulty: (["standard", "veteran", "elite"].includes(data.difficulty as string)
      ? data.difficulty
      : "standard") as Difficulty,
  };
}

/** Scrap a version 1 run spent on upgrade levels and evolutions. */
function legacyRefund(data: ActivityState): number {
  let refund = 0;
  const levels = Array.isArray(data.upgrades) ? data.upgrades : [];
  LEGACY_UPGRADE_COSTS.forEach((costs, index) => {
    const raw = levels[index];
    const level = typeof raw === "number" && raw > 0 ? Math.min(3, Math.floor(raw)) : 0;
    for (let i = 0; i < level; i++) refund += costs[i];
  });
  const tier = numberOr(data.evolutionTier, 1);
  if (tier >= 2) refund += LEGACY_TIER2_COST;
  if (tier >= 3) refund += LEGACY_TIER3_COST;
  return refund;
}

function numberOr(value: JsonValue | undefined, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function stringOr(value: JsonValue | undefined, fallback: string): string {
  return typeof value === "string" && value.length > 0 ? value : fallback;
}

/**
 * Rebuild a saved run on top of a fresh `startNewGame`: the workshop and
 * blueprints go back in place, the tank is rebuilt from them, then the purse
 * and score are restored.
 */
export function applyCheckpoint(engine: GameEngine, checkpoint: Checkpoint): void {
  engine.blueprints = { ...engine.blueprints, blue: [...checkpoint.blueprints] };
  engine.restoreWorkshop(cloneWorkshop(checkpoint.workshop));
  engine.scrap = checkpoint.scrap;
  engine.score = checkpoint.score;
  if (checkpoint.bestScore > engine.bestScore) engine.bestScore = checkpoint.bestScore;
}
