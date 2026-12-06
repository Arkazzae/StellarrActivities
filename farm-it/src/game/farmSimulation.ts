import { getDroneActionRate, tickFarm } from './farmEngine.ts';
import type { PythonRunner, StepResult } from './pythonRuntime.ts';
import type { FarmState } from './types.ts';

const SIMULATION_STEP = 1 / 30;

export function createFarmClock() {
  return { pendingSeconds: 0, actionProgress: 0 };
}

export function advanceFarmSimulation(
  farm: FarmState,
  clock: ReturnType<typeof createFarmClock>,
  elapsed: number,
  runner: PythonRunner | null,
  onStep?: (result: StepResult) => void,
): void {
  clock.pendingSeconds += elapsed;

  while (clock.pendingSeconds + 1e-9 >= SIMULATION_STEP) {
    clock.pendingSeconds = Math.max(0, clock.pendingSeconds - SIMULATION_STEP);
    tickFarm(farm, SIMULATION_STEP);
    if (runner?.status !== 'running') continue;

    clock.actionProgress += SIMULATION_STEP * getDroneActionRate(farm);
    while (clock.actionProgress >= 1 && runner.status === 'running') {
      clock.actionProgress -= 1;
      const step = runner.stepUntilAction();
      onStep?.(step);
    }
  }
}
