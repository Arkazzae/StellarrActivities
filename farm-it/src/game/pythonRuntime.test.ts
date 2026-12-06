import test from 'node:test';
import assert from 'node:assert/strict';
import { canAffordUpgrade, createCampaignFarmState, createInitialFarmState, getDroneActionRate, getTile, purchaseUpgrade, setMaxDrones, tickFarm } from './farmEngine.ts';
import { CAMPAIGN_STARTER, SCRIPT_PRESETS, SINGLE_PUMPKIN_TRIAL } from './presets.ts';
import { PythonRunner } from './pythonRuntime.ts';
import { compareFarmScripts } from './scriptTrial.ts';

test('campaign can earn water and pumpkins from starter scripts and its own harvests', () => {
  const farm = createCampaignFarmState();
  const runner = new PythonRunner(farm);
  const advance = (ready: () => boolean) => {
    for (let step = 0; step < 900 && !ready(); step++) {
      tickFarm(farm, 1 / getDroneActionRate(farm));
      const result = runner.stepUntilAction();
      assert.notEqual(result.status, 'error', result.error);
    }
    assert.ok(ready(), JSON.stringify(farm.inventory));
  };
  assert.equal(runner.compileAndStart(CAMPAIGN_STARTER.code).ok, true);
  for (const id of ['expand_5', 'unlock_carrot'] as const) {
    advance(() => canAffordUpgrade(farm, id));
    assert.equal(purchaseUpgrade(farm, id), true);
  }
  assert.equal(runner.compileAndStart(SCRIPT_PRESETS.find(preset => preset.id === 'starter_mix')!.code).ok, true);
  for (const id of ['unlock_watering', 'expand_8', 'unlock_pumpkin'] as const) {
    advance(() => canAffordUpgrade(farm, id));
    assert.equal(purchaseUpgrade(farm, id), true);
  }
  advance(() => farm.inventory.Carrot >= 8);
  assert.equal(runner.compileAndStart(SCRIPT_PRESETS.find(preset => preset.id === 'mega_pumpkins')!.code).ok, true);
  advance(() => farm.inventory.Pumpkin >= 10);
  assert.equal(farm.mergedPumpkinHarvests, 1);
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
