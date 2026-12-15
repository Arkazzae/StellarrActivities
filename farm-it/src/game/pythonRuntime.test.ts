import test from 'node:test';
import assert from 'node:assert/strict';
import {
  campaignProgress, canAffordUpgrade, createCampaignFarmState, createInitialFarmState,
  getTile, purchaseUpgrade, setMaxDrones, tickFarm, tillAllTiles,
} from './farmEngine.ts';
import { advanceFarmSimulation, createFarmClock } from './farmSimulation.ts';
import { SCRIPT_PRESETS, SINGLE_PUMPKIN_TRIAL } from './presets.ts';
import { PythonRunner } from './pythonRuntime.ts';
import { compareFarmScripts } from './scriptTrial.ts';
import type { UpgradeId } from './types.ts';

function runPreset(runner: PythonRunner, id: string): void {
  const preset = SCRIPT_PRESETS.find(preset => preset.id === id)!;
  const compiled = runner.compileAndStart(preset.code);
  assert.ok(compiled.ok, compiled.error);
}

test('campaign can reach 30×30 from starter scripts and its own harvests', () => {
  const farm = createCampaignFarmState();
  farm.randomState = 1234;
  const runner = new PythonRunner(farm);
  const clock = createFarmClock();
  const start = (id: string) => {
    runPreset(runner, id);
    clock.actionProgress = 1;
  };
  const advance = (ready: () => boolean) => {
    for (let second = 0; second < 1200 && !ready(); second++) {
      advanceFarmSimulation(farm, clock, 1, runner);
      assert.equal(runner.status, 'running', runner.lastError ?? undefined);
    }
    assert.ok(ready(), JSON.stringify(farm.inventory));
  };
  const purchase = (...ids: UpgradeId[]) => {
    for (const id of ids) {
      advance(() => canAffordUpgrade(farm, id));
      assert.ok(purchaseUpgrade(farm, id), id);
    }
  };

  start('starter_supplies');
  purchase('expand_5', 'unlock_carrot');
  start('starter_mix');
  purchase('unlock_watering', 'expand_8', 'yield_1', 'water_tank', 'unlock_pumpkin');
  // Stock up for both expansion costs and the seeds of the next crop.
  advance(() => farm.inventory.Carrot >= 650);
  start('mega_pumpkins');
  advance(() => farm.inventory.Pumpkin >= 10);
  assert.equal(farm.mergedPumpkinHarvests, 1);
  purchase('expand_10', 'unlock_sunflower', 'expand_12', 'water_recycler', 'expand_15', 'unlock_cactus');
  advance(() => farm.inventory.Pumpkin >= 520);
  start('cactus_sort');
  purchase('expand_20', 'expand_30');
  assert.equal(farm.worldSize, 30);
  assert.deepEqual(campaignProgress(farm.purchasedUpgrades), { step: 12, total: 12, next: null });
});

test('supply presets restore hay production on a fully tilled farm', () => {
  for (const id of ['starter_supplies', 'starter_mix', 'hay_loop']) {
    const farm = createInitialFarmState(5);
    tillAllTiles(farm);
    farm.inventory.Hay = farm.inventory.Wood = farm.inventory.Carrot = 0;
    const runner = new PythonRunner(farm);
    runPreset(runner, id);
    advanceFarmSimulation(farm, createFarmClock(), 120, runner);
    assert.ok(farm.inventory.Hay > 0, id);
    if (id === 'starter_mix') assert.ok(farm.inventory.Carrot > 0);
  }
});

test('cactus preset harvests a partial row and leaves unrelated plots alone', () => {
  const farm = createInitialFarmState(15);
  farm.drone.x = 9;
  farm.randomState = 1234;
  farm.unlockedEntities.Cactus = true;
  farm.inventory.Pumpkin = 5;
  const runner = new PythonRunner(farm);
  runPreset(runner, 'cactus_sort');
  advanceFarmSimulation(farm, createFarmClock(), 60, runner);
  assert.equal(farm.inventory.Cactus, 4 * 6 + 2);
  assert.equal(farm.inventory.Pumpkin, 0);
  assert.equal(getTile(farm, 5, 0).entity, 'Grass');
});

test('a script trial compares the same starting farm without spending live resources', () => {
  const farm = createInitialFarmState(8);
  farm.unlockedEntities.Pumpkin = true;
  farm.inventory.Carrot = 8;
  farm.drone.x = 2;
  farm.drone.y = 2;
  const before = structuredClone(farm);
  const request = {
    farm,
    playerCode: SCRIPT_PRESETS.find(preset => preset.id === 'mega_pumpkins')!.code,
    referenceCode: SINGLE_PUMPKIN_TRIAL.code,
  };
  const result = compareFarmScripts(request);
  assert.ok('metrics' in result.player && 'metrics' in result.reference);
  assert.equal(result.player.metrics.mergedHarvests, 1);
  assert.equal(result.player.metrics.balance.Pumpkin, 10);
  assert.ok(result.player.metrics.waterUsed >= 4);
  assert.equal(result.reference.metrics.mergedHarvests, 0);
  assert.equal(result.reference.metrics.balance.Pumpkin, 4);
  assert.deepEqual(compareFarmScripts(request), result);
  assert.deepEqual(farm, before);
});

test('Python runtime executes loops, functions, conditionals, and drone actions', () => {
  const farm = createInitialFarmState(3);
  const runner = new PythonRunner(farm);
  const code = `
def farm_tile():
    if can_harvest():
        harvest()
    if get_ground_type() != Grounds.Soil:
        till()
    plant(Entities.Carrot)

for i in range(3):
    farm_tile()
    move(North)
`;
  const compiled = runner.compileAndStart(code);
  assert.equal(compiled.ok, true);

  let steps = 0;
  while (runner.status === 'running' && steps < 40) {
    const res = runner.stepUntilAction();
    assert.notEqual(res.status, 'error', res.error);
    steps++;
  }
  assert.equal(runner.status, 'done');
  assert.equal(getTile(farm, 0, 0).entity, 'Carrot');
  assert.equal(getTile(farm, 0, 1).entity, 'Carrot');
  assert.equal(getTile(farm, 0, 2).entity, 'Carrot');
  assert.equal(farm.drone.y, 0); // wrapped back after 3 North moves
});

test('Python runtime reports line-numbered syntax errors cleanly', () => {
  const farm = createInitialFarmState(3);
  const runner = new PythonRunner(farm);
  const bad = `
if can_harvest()
    harvest()
`;
  const compiled = runner.compileAndStart(bad);
  assert.equal(compiled.ok, false);
  assert.ok(compiled.error?.includes('Linia 2'));
});

test('Python runtime supports arithmetic, lists, print, and hats', () => {
  const farm = createInitialFarmState(3);
  farm.unlockedHats.Wizard_Hat = true;
  const runner = new PythonRunner(farm);
  const code = `
change_hat(Hats.Wizard_Hat)
nums = [2, 4, 6]
total = 0
for n in nums:
    total += n
print("Suma:", total)
`;
  const compiled = runner.compileAndStart(code);
  assert.equal(compiled.ok, true);
  const res = runner.stepUntilAction();
  assert.equal(res.status, 'done');
  assert.equal(farm.drone.hat, 'Wizard_Hat');
  assert.deepEqual(res.logs, ['Suma: 12']);

  // Verify growth tick still works cleanly after script run
  tickFarm(farm, 1.0);
  assert.ok(farm.elapsedSeconds >= 1.0);
});

test('Python runtime runs spawn_drone workers concurrently and supports wait_for / num_drones', () => {
  const farm = createInitialFarmState(4);
  farm.inventory.Hay = 50;
  farm.inventory.Wood = 50;
  setMaxDrones(farm, 4);
  const runner = new PythonRunner(farm);
  const code = `
def plant_column():
    for _ in range(4):
        if get_ground_type() != Grounds.Soil:
            till()
        plant(Entities.Carrot)
        move(North)

handles = []
for c in range(3):
    h = spawn_drone(plant_column)
    handles.append(h)
    move(East)

print("Drones:", num_drones(), "Max:", max_drones())
plant_column()
for h in handles:
    wait_for(h)
print("After:", num_drones())
`;
  const compiled = runner.compileAndStart(code);
  assert.equal(compiled.ok, true);

  let steps = 0;
  let peakDrones = 1;
  const allLogs: string[] = [];
  while (runner.status === 'running' && steps < 80) {
    const res = runner.stepUntilAction();
    assert.notEqual(res.status, 'error', res.error);
    allLogs.push(...res.logs);
    peakDrones = Math.max(peakDrones, farm.drones.length);
    steps++;
  }

  assert.equal(runner.status, 'done');
  assert.equal(peakDrones, 4);
  assert.equal(farm.drones.length, 1); // child drones auto-despawn when finished
  assert.ok(allLogs.some((l) => l.includes('Drones: 4 Max: 4')));
  // Every single tile in the 4x4 grid should now have Carrots planted in parallel!
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      assert.equal(getTile(farm, x, y).entity, 'Carrot', `Expected Carrot at (${x},${y})`);
    }
  }
});

test('despawned workers stop immediately and cannot take over the primary drone', () => {
  for (const reset of ['clear()', '']) {
    const farm = createInitialFarmState(5);
    setMaxDrones(farm, 2);
    const runner = new PythonRunner(farm);
    assert.ok(runner.compileAndStart(`
def worker():
    while True:
        move(East)
h = spawn_drone(worker)
${reset}
print(has_finished(h), wait_for(h))
`).ok);
    runner.stepUntilAction();
    assert.equal(farm.drones.length, 2);
    if (!reset) setMaxDrones(farm, 1);
    else runner.stepUntilAction();
    const step = runner.stepUntilAction();
    assert.equal(step.status, 'done');
    assert.deepEqual(step.logs, ['True None']);
    assert.equal(farm.drone.x, 0);
  }
});

test('completed worker results remain available through their handles', () => {
  const farm = createInitialFarmState(5);
  setMaxDrones(farm, 2);
  const runner = new PythonRunner(farm);
  assert.ok(runner.compileAndStart(`
def worker():
    return 42
h = spawn_drone(worker)
value = wait_for(h)
print(value, has_finished(h), wait_for(h))
`).ok);
  runner.stepUntilAction();
  runner.stepUntilAction();
  assert.deepEqual(runner.stepUntilAction().logs, ['42 True 42']);
});
