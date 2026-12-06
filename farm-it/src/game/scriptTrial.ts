import { advanceFarmSimulation, createFarmClock } from './farmSimulation.ts';
import { PythonRunner } from './pythonRuntime.ts';
import type { FarmState, Inventory, ItemType } from './types.ts';

export const SCRIPT_TRIAL_SECONDS = 60;

export interface ScriptTrialRequest {
  farm: FarmState;
  playerCode: string;
  referenceCode: string;
}

export interface ScriptTrialMetrics {
  balance: Inventory;
  waterUsed: number;
  wilted: number;
  mergedHarvests: number;
  harvested: number;
}

export type ScriptTrialResult = { metrics: ScriptTrialMetrics } | { error: string };

export interface ScriptTrialComparison {
  player: ScriptTrialResult;
  reference: ScriptTrialResult;
}

function runTrial(initial: FarmState, code: string): ScriptTrialResult {
  const farm = structuredClone(initial);
  farm.events = [];
  const runner = new PythonRunner(farm);
  const compiled = runner.compileAndStart(code);
  if (!compiled.ok) return { error: compiled.error ?? 'Błąd składni' };

  const clock = createFarmClock();
  clock.actionProgress = 1;
  advanceFarmSimulation(farm, clock, SCRIPT_TRIAL_SECONDS, runner);
  if (runner.status === 'error') return { error: runner.lastError ?? 'Błąd wykonania' };

  const balance = { ...farm.inventory };
  for (const item of Object.keys(balance) as ItemType[]) balance[item] -= initial.inventory[item];

  return {
    metrics: {
      balance,
      waterUsed: farm.waterUsed - initial.waterUsed,
      wilted: farm.wiltedPumpkins - initial.wiltedPumpkins,
      mergedHarvests: farm.mergedPumpkinHarvests - initial.mergedPumpkinHarvests,
      harvested: farm.totalHarvested - initial.totalHarvested,
    },
  };
}

export function compareFarmScripts(request: ScriptTrialRequest): ScriptTrialComparison {
  return {
    player: runTrial(request.farm, request.playerCode),
    reference: runTrial(request.farm, request.referenceCode),
  };
}
