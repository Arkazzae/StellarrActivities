import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeEvent, decodeFarm, encodeFarm, type SeatStatus } from './codec.ts';
import {
  createInitialFarmState,
  fillFieldWithEntity,
  tickFarm,
  unlockSandboxMode,
} from '../game/farmEngine.ts';
import type { FarmState } from '../game/types.ts';

const SEATS: SeatStatus[] = [
  { seatId: 'p1', droneId: 0, activeLine: 3, status: 'running', error: null, logs: ['zbieram siano', 'x'] },
  { seatId: 'p2', droneId: 1, activeLine: null, status: 'error', error: 'Linia 2: Oczekiwano \':\'', logs: [] },
];

function grownFarm(size: number): FarmState {
  const farm = createInitialFarmState(size);
  unlockSandboxMode(farm);
  fillFieldWithEntity(farm, 'Pumpkin');
  tickFarm(farm, 60); // ripe pumpkins accumulate their shared countdown ages
  return farm;
}

test('a farm survives the wire format: tiles, drones, inventory, unlocks and counters', () => {
  const farm = grownFarm(5);
  const snap = encodeFarm(farm, SEATS);
  const back = decodeFarm(snap);

  assert.equal(back.worldSize, farm.worldSize);
  assert.deepEqual(back.inventory, farm.inventory);
  assert.deepEqual(back.purchasedUpgrades, farm.purchasedUpgrades);
  assert.deepEqual(back.unlockedEntities, farm.unlockedEntities);
  assert.deepEqual(back.unlockedHats, farm.unlockedHats);
  assert.deepEqual(
    back.drones.map(drone => [drone.id, drone.x, drone.y, drone.hat, drone.accentHex]),
    farm.drones.map(drone => [drone.id, drone.x, drone.y, drone.hat, drone.accentHex]),
  );
  assert.equal(back.drone, back.drones[0]);

  for (const key of ['speedLevel', 'turboEnabled', 'turboActions', 'yieldMultiplier', 'waterCapacity',
    'waterRegenRate', 'waterRegenAccum', 'pumpkinPatchVersion', 'mergedPumpkinHarvests', 'wiltedPumpkins',
    'waterUsed', 'randomState', 'totalHarvested', 'elapsedSeconds', 'nextEventId', 'maxDrones', 'nextDroneId'] as const) {
    assert.equal(back[key], farm[key], `${key} survives the round trip`);
  }

  // Exact fields first, then the byte-quantised ones within one step.
  for (let y = 0; y < farm.worldSize; y++) {
    for (let x = 0; x < farm.worldSize; x++) {
      const before = farm.tiles[y][x];
      const after = back.tiles[y][x];
      assert.equal(after.ground, before.ground, `tile ${x},${y} ground`);
      assert.equal(after.entity, before.entity, `tile ${x},${y} entity`);
      assert.equal(after.measureValue, before.measureValue, `tile ${x},${y} measure`);
      assert.ok(Math.abs(after.growth - before.growth) <= 1 / 255 + 1e-6, `tile ${x},${y} growth`);
      assert.ok(Math.abs(after.water - before.water) <= 1 / 255 + 1e-6, `tile ${x},${y} water`);
      assert.equal(after.pumpkinRipeAge === undefined, before.pumpkinRipeAge === undefined, `tile ${x},${y} ripe presence`);
      assert.equal(after.pumpkinDryAge === undefined, before.pumpkinDryAge === undefined, `tile ${x},${y} dry presence`);
      if (before.pumpkinRipeAge !== undefined && after.pumpkinRipeAge !== undefined) {
        assert.ok(Math.abs(after.pumpkinRipeAge - before.pumpkinRipeAge) <= 0.1 + 1e-6);
      }
      if (before.pumpkinDryAge !== undefined && after.pumpkinDryAge !== undefined) {
        assert.ok(Math.abs(after.pumpkinDryAge - before.pumpkinDryAge) <= 0.1 + 1e-6);
      }
    }
  }

  assert.deepEqual(back.events, farm.events.map(decodeEvent));
});

test('seat statuses ride the snapshot unchanged', () => {
  const snap = encodeFarm(grownFarm(3), SEATS);
  assert.deepEqual(snap.st, SEATS);
});

test('a 30×30 megafarm snapshot stays under the 64 KiB message limit', () => {
  const farm = grownFarm(30);
  const bytes = JSON.stringify(encodeFarm(farm, SEATS)).length;
  assert.ok(bytes < 65_536, `snapshot is ${bytes} bytes`);
});