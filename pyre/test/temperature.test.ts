import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world.ts';
import { Light } from '../src/optics.ts';
import { M } from '../src/materials.ts';
import { MIN_TEMPERATURE, MAX_TEMPERATURE, celsius, formatTemperature, heatIndex } from '../src/temperature.ts';

test('particle and air brushes reach both absolute endpoints and saturate there', () => {
  const w = new World(1, 1);
  w.set(0, M.insulator, 13000);
  assert.equal(w.temp[0], 9725.85);
  w.set(0, M.insulator, -5000);
  assert.equal(w.temp[0], -273.15);
  for (const [tool, end] of [['heat', MAX_TEMPERATURE], ['cool', MIN_TEMPERATURE]] as const) {
    for (let n = 0; n < 230; n++) w.brush(0, 0, 1, tool, M.sand);
    assert.equal(w.temp[0], end);
    assert.equal(w.air.heat[0], end);
    w.brush(0, 0, 1, tool, M.sand);
    assert.equal(w.temp[0], end);
  }
});

test('map covers cryogenic and refractory temperatures and reports exact limits', () => {
  assert.equal(heatIndex(MIN_TEMPERATURE), 0);
  assert.equal(heatIndex(MAX_TEMPERATURE), 255);
  const levels = [-273.15, -220, -196, -80, 0, 20, 100, 1600, 2300, 4200, 7500, 9725.85].map(heatIndex);
  assert(levels.every((v, i) => i === 0 || v > levels[i - 1]));
  assert.equal(formatTemperature(MIN_TEMPERATURE), '−273,15 °C');
  assert.equal(formatTemperature(MAX_TEMPERATURE), '9725,85 °C');
});

test('pulse and absorbed light heat already-hot particles without resetting them to the old limit', () => {
  const w = new World(1, 1);
  w.set(0, M.heater, 4400);
  w.brush(0, 0, 0, 'spark', M.sand);
  assert.equal(w.temp[0], 4550);
  w.set(0, M.heater, MAX_TEMPERATURE - 1);
  w.brush(0, 0, 0, 'spark', M.sand);
  assert.equal(w.temp[0], MAX_TEMPERATURE);
  const light = new Light(2, 1);
  const k = Uint8Array.of(M.empty, M.rock), temp = Float64Array.of(20, MAX_TEMPERATURE - .4);
  light.emit(.25, .5, 1, 0);
  light.step(k, temp, new Uint8Array(2), new Uint8Array(2));
  assert.equal(temp[1], MAX_TEMPERATURE);
});

test('rock, silica, quartz and ceramic have differentiated refractory boundaries and freeze to the right product', () => {
  for (const [k, boundary, product] of [
    [M.rock, 1943.15, M.rock], [M.sand, 1973, M.glass], [M.quartz, 2573.15, M.quartz],
    [M.ceramic, 2887.15, M.ceramic], [M.gold, 1337, M.gold],
  ] as const) {
    const w = new World(1, 1);
    const point = celsius(boundary);
    w.set(0, k, point - 10);
    w.air.heat[0] = point;
    w.step(); assert.equal(w.kind[0], k);
    w.temp[0] = point + 10;
    w.step(); assert.equal(w.kind[0], M.lava);
    w.temp[0] = point - 10;
    w.step(); assert.equal(w.kind[0], product);
  }
});

test('compression raises the ceramic boundary, and hot quartz and clay melts react at contact', () => {
  const w = new World(2, 1);
  w.set(0, M.ceramic, 2630); w.set(1, M.ceramic, 2630);
  w.air.heat[0] = 2630; w.air.pressure[0] = 4;
  w.step(); assert(w.kind.every(k => k === M.ceramic));
  w.air.pressure[0] = 0;
  w.step(); assert(w.kind.every(k => k === M.lava));
  w.set(0, M.quartz, 3100); w.set(1, M.clay, 3100);
  w.air.heat[0] = 3100;
  w.step(); w.step();
  assert(w.meltProduct.every(k => k === M.ceramic));
  w.temp.fill(2350);
  w.step(); assert(w.kind.every(k => k === M.ceramic));
});

test('superheated fuel retains its heat, ionizes, and recombines when cooled', () => {
  const w = new World(1, 1);
  w.set(0, M.wood, 3600); w.air.heat[0] = 3600;
  w.step(); assert.equal(w.kind[0], M.fire); assert(w.temp[0] > 3500);
  w.step(); // a new flame holds still for its first step
  w.step(); assert.equal(w.kind[0], M.plasma);
  // Cooling does not turn it back into fire: plasma with no fuel behind it
  // fades at the end of its life.
  w.temp[0] = 1800; w.step(); assert.equal(w.kind[0], M.plasma);
  for (let n = 0; n < 200; n++) w.step();
  assert.equal(w.kind[0], M.empty);
  w.set(0, M.battery, 2200);
  w.step(); assert.equal(w.kind[0], M.plasma);
  w.step(); assert.equal(w.kind[0], M.plasma, 'an overheated battery stays plasma, not fire');
});

test('brine retains its dissolved salt on a cryogenic freeze and thaw cycle', () => {
  const w = new World(1, 1);
  w.set(0, M.brine, MIN_TEMPERATURE);
  w.step(); assert.equal(w.kind[0], M.ice);
  w.temp[0] = -25; w.step(); assert.equal(w.kind[0], M.ice);
  w.temp[0] = -10; w.step(); assert.equal(w.kind[0], M.brine);
});

test('all materials and the air field remain in range during repeated contact at both extremes', () => {
  const w = new World(32, 24);
  const ids = Object.values(M).filter(k => k !== M.empty);
  for (let i = 0; i < w.kind.length; i++) w.set(i, ids[i % ids.length], i % 2 ? MAX_TEMPERATURE : MIN_TEMPERATURE);
  for (let n = 0; n < 120; n++) {
    w.air.heat[n % w.air.heat.length] = n % 2 ? MIN_TEMPERATURE : MAX_TEMPERATURE;
    w.step();
    for (const values of [w.temp, w.air.heat]) assert(values.every(t => t >= MIN_TEMPERATURE && t <= MAX_TEMPERATURE));
  }
});
