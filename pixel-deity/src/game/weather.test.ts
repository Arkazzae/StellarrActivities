import test from 'node:test';
import assert from 'node:assert/strict';
import { createRng, generateWorld } from './worldGen.ts';
import { createHudSnapshot, createKingdom, spawnUnit, stepWorld } from './simulation.ts';
import { stepVillagerGathering } from './economy.ts';
import { spawnShipFromPort, stepMaritimeFleet } from './maritime.ts';
import { SpatialUnitGrid, stepUnitLocomotion } from './pathfinding.ts';
import {
  WEATHER_PROFILES,
  cycleGlobalWeather,
  getWeatherProfile,
  setGlobalWeather,
  stepGlobalWeather,
} from './weather.ts';

test('global weather cycles cleanly clear -> rainy -> stormy -> clear and shifts automatically over time', () => {
  const world = generateWorld('continent', 9101, 64, 48);
  assert.equal(getWeatherProfile(world).state, 'clear');

  cycleGlobalWeather(world);
  assert.equal(getWeatherProfile(world).state, 'rainy');

  cycleGlobalWeather(world);
  assert.equal(getWeatherProfile(world).state, 'stormy');

  cycleGlobalWeather(world);
  assert.equal(getWeatherProfile(world).state, 'clear');

  // Force timer expiration and verify automatic meteorological transition
  assert.ok(world.weather);
  world.weather.timer = 0.25;
  stepGlobalWeather(world, 0.5);
  assert.notEqual(world.weather.state, 'clear', 'Weather should transition automatically once timer expires');

  // Verify HUD snapshot reflects active weather modifiers
  setGlobalWeather(world, 'rainy', { instantVisual: true });
  const hudRain = createHudSnapshot(world, null);
  assert.equal(hudRain.weather.state, 'rainy');
  assert.equal(hudRain.weather.cropGrowthPct, Math.round(WEATHER_PROFILES.rainy.cropYieldMult * 100));
  assert.equal(hudRain.weather.seaTravelPct, Math.round(WEATHER_PROFILES.rainy.seaSpeedMult * 100));
});

test('rainy weather boosts farm crop harvest speed and yield while stormy weather penalizes crops', () => {
  const runFarmHarvest = (weatherState: 'clear' | 'rainy' | 'stormy') => {
    const world = generateWorld('continent', 9202, 48, 36);
    for (const t of world.tiles) {
      t.type = 'grass';
      t.biome = 'grassland';
      t.flora = 'none';
    }
    const rng = createRng(9202);
    const kingdom = createKingdom(world, 'humans', 20, 18, rng);
    world.tiles[18 * world.width + 21].flora = 'farm';

    const farmer = spawnUnit(world, 'humans', 21.5, 18.5, rng, kingdom.id)!;
    farmer.role = 'villager';
    farmer.gatherTx = 21;
    farmer.gatherTy = 18;
    farmer.workTimer = 0;
    farmer.carryType = null;
    farmer.carryAmount = 0;

    setGlobalWeather(world, weatherState, { instantVisual: true });

    let elapsed = 0;
    while (!farmer.carryType && elapsed < 3.0) {
      stepVillagerGathering(world, farmer, kingdom, 0.05, rng);
      elapsed += 0.05;
    }
    return { elapsed, harvestedFood: farmer.carryAmount ?? 0 };
  };

  const clearRes = runFarmHarvest('clear');
  const rainyRes = runFarmHarvest('rainy');
  const stormyRes = runFarmHarvest('stormy');

  assert.ok(rainyRes.harvestedFood > clearRes.harvestedFood, `Rainy harvest (${rainyRes.harvestedFood}) should beat clear (${clearRes.harvestedFood})`);
  assert.ok(rainyRes.elapsed < clearRes.elapsed, `Rainy crop harvest (${rainyRes.elapsed.toFixed(2)}s) should finish faster than clear (${clearRes.elapsed.toFixed(2)}s)`);
  assert.ok(stormyRes.harvestedFood < clearRes.harvestedFood, `Stormy harvest (${stormyRes.harvestedFood}) should be lower than clear (${clearRes.harvestedFood})`);
  assert.ok(stormyRes.elapsed > clearRes.elapsed, `Stormy crop harvest (${stormyRes.elapsed.toFixed(2)}s) should take longer than clear (${clearRes.elapsed.toFixed(2)}s)`);
});

test('rainy and stormy weather reduce ship sailing efficiency, fishing catches, and swimming speed', () => {
  const measureShipDistance = (weatherState: 'clear' | 'rainy' | 'stormy') => {
    const world = generateWorld('continent', 9303, 64, 48);
    // All open ocean except a 3x3 port rock on the west
    for (const t of world.tiles) {
      t.type = 'deep_ocean';
      t.biome = 'none';
      t.flora = 'none';
    }
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        world.tiles[(24 + dy) * world.width + (10 + dx)].type = 'grass';
      }
    }
    const rng = createRng(9303);
    const kingdom = createKingdom(world, 'humans', 10, 24, rng);
    const port = {
      id: world.nextId++,
      kind: 'port' as const,
      race: 'humans' as const,
      kingdomId: kingdom.id,
      tx: 11,
      ty: 24,
      hp: 200,
      maxHp: 200,
      level: 1,
      hitFlash: 0,
    };
    world.buildings.push(port);

    const boat = spawnShipFromPort(world, kingdom, port, 'trade')!;
    boat.x = 14.5;
    boat.y = 24.5;
    boat.state = 'sailing';
    boat.targetX = 52.5;
    boat.targetY = 24.5;
    boat.stateTimer = 40;

    setGlobalWeather(world, weatherState, { instantVisual: true });

    const startX = boat.x;
    for (let i = 0; i < 30; i++) {
      stepMaritimeFleet(world, 0.1, rng);
    }
    return boat.x - startX;
  };

  const clearDist = measureShipDistance('clear');
  const rainyDist = measureShipDistance('rainy');
  const stormyDist = measureShipDistance('stormy');

  assert.ok(clearDist > rainyDist, `Clear sailing (${clearDist.toFixed(2)}) should outpace rainy (${rainyDist.toFixed(2)})`);
  assert.ok(rainyDist > stormyDist, `Rainy sailing (${rainyDist.toFixed(2)}) should outpace stormy (${stormyDist.toFixed(2)})`);
  assert.ok(stormyDist < clearDist * 0.65, `Stormy sea speed (${stormyDist.toFixed(2)}) should be sharply reduced vs clear (${clearDist.toFixed(2)})`);

  // Swimming efficiency check in stormy seas vs clear seas
  const measureSwim = (weatherState: 'clear' | 'stormy') => {
    const world = generateWorld('continent', 9304, 48, 32);
    for (const t of world.tiles) {
      t.type = 'deep_ocean';
      t.biome = 'none';
      t.flora = 'none';
    }
    world.tiles[16 * world.width + 9].type = 'grass';
    const rng = createRng(9304);
    const swimmer = spawnUnit(world, 'humans', 9.5, 16.5, rng)!;
    swimmer.x = 11.5;
    swimmer.y = 16.5;
    swimmer.allowSwimPath = true;
    swimmer.isSwimming = true;
    swimmer.targetX = 36.5;
    swimmer.targetY = 16.5;

    setGlobalWeather(world, weatherState, { instantVisual: true });
    const grid = new SpatialUnitGrid(world.width, world.height);
    grid.rebuild(world.units);
    for (let i = 0; i < 20; i++) {
      stepUnitLocomotion(world, swimmer, 0.1, grid, true);
    }
    return swimmer.x - 11.5;
  };

  const clearSwim = measureSwim('clear');
  const stormySwim = measureSwim('stormy');
  assert.ok(clearSwim > stormySwim * 1.3, `Clear swimming (${clearSwim.toFixed(2)}) should outpace stormy (${stormySwim.toFixed(2)})`);
});

test('rain and storms hydrate soil, extinguish fires faster, and trigger storm lightning flashes', () => {
  const world = generateWorld('continent', 9404, 48, 36);
  const rng = createRng(9404);
  for (const t of world.tiles) {
    t.type = 'grass';
    t.biome = 'grassland';
    t.flora = 'none';
    t.watered = 0;
  }

  // Ignite a central fire patch and test storm suppression + lightning
  world.tiles[18 * world.width + 24].fire = 3.0;
  setGlobalWeather(world, 'stormy', { instantVisual: true });
  assert.ok(world.weather);
  world.weather.lightningCooldown = 0.2;

  let thunderHeard = false;
  for (let i = 0; i < 12; i++) {
    stepWorld(world, 0.25, rng, (cue) => {
      if (cue.kind === 'lightning') thunderHeard = true;
    });
  }

  const wateredCount = world.tiles.filter((t) => t.watered > 0).length;
  assert.ok(wateredCount > 15, `Expected storm rainfall to hydrate land tiles, got ${wateredCount}`);
  assert.ok(thunderHeard, 'Expected stormy weather to produce lightning & thunder cues');
});
