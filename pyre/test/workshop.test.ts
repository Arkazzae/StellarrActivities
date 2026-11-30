import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world.ts';
import { M, materials, paletteGroups, type Material } from '../src/materials.ts';
import { MIN_TEMPERATURE, MAX_TEMPERATURE } from '../src/temperature.ts';
import { loadScene, scenes } from '../src/scenes.ts';
import { packWorld, unpackWorld, encodeWorld, decodeWorld } from '../src/snapshot.ts';

const advance = (w: World, ticks: number) => { for (let n = 0; n < ticks; n++) w.step(); };
const count = (w: World, k: number) => w.kind.reduce((acc, v) => acc + Number(v === k), 0);

// A world that exercises every stored array: moving particles with retained
// momentum and residuals, a molten alloy (meltProduct), sponge content,
// live charge pulses, emitters, latent heat banks and a non-trivial PRNG seed.
function loadedWorld(): World {
  const w = new World(40, 30);
  for (let x = 0; x < 40; x++) w.set(x + 29 * 40, M.rock);
  for (let n = 0; n < 160; n++) w.set(Math.floor(w.random() * 1200), w.random() < .7 ? M.sand : M.salt);
  for (let y = 22; y < 29; y++) for (let x = 4; x < 16; x++) w.set(y * 40 + x, M.water);
  w.set(20 + 20 * 40, M.metal, 1500);
  w.set(22 + 20 * 40, M.gold, 1500);
  for (let y = 24; y < 28; y++) w.set(y * 40 + 30, M.sponge);
  for (let y = 20; y < 24; y++) w.set(y * 40 + 30, M.water);
  w.set(2 + 2 * 40, M.ice, -180);
  w.set(0, M.battery); w.set(1, M.metal); w.set(2, M.metal);
  w.emitters.push({ x: 35, y: 2, material: M.sand, every: 3 });
  w.emitters.push({ x: 5, y: 2, material: M.oil, every: 7 });
  advance(w, 20);
  w.brush(1, 0, 0, 'spark', M.sand);
  advance(w, 3);
  return w;
}

test('packWorld/unpackWorld round-trips every state array and keeps determinism', () => {
  const source = loadedWorld();
  const bytes = packWorld(source);
  const copy = unpackWorld(bytes);
  assert.notEqual(copy, source);
  for (const name of ['kind', 'temp', 'shade', 'life', 'meltProduct', 'content', 'latent',
    'fall', 'drift', 'residual', 'residualY', 'columnLoad', 'updated', 'chargeUntil'] as const)
    assert.deepEqual(copy[name], source[name], `${name} diverged`);
  for (const name of ['pressure', 'u', 'v', 'heat', 'thermalFlux'] as const)
    assert.deepEqual(copy.air[name], source.air[name], `air.${name} diverged`);
  assert.equal(copy.count, source.count);
  assert.equal(copy.tick, source.tick);
  assert.equal(copy.rngState, source.rngState);
  assert.deepEqual(copy.emitters, source.emitters);
  // Further simulation from the restored snapshot stays bit-identical.
  advance(source, 40);
  advance(copy, 40);
  assert.deepEqual(copy.kind, source.kind, 'kind drifted');
  assert.deepEqual(copy.temp, source.temp, 'temp drifted');
  assert.deepEqual(copy.air.pressure, source.air.pressure, 'air pressure drifted');
  // An in-place restore reuses the same World instance: rewinding copy to the
  // snapshot tick and replaying must land on exactly the same tick 63 state.
  assert.equal(unpackWorld(bytes, copy), copy);
  advance(copy, 40);
  assert.deepEqual(copy.kind, source.kind, 'in-place restore drifted');
});

test('encodeWorld/decodeWorld round-trips through CompressionStream', async () => {
  const source = loadedWorld();
  const raw = packWorld(source);
  const packed = await encodeWorld(source);
  assert(packed.length < raw.length, 'the .osyp payload must actually deflate');
  const copy = await decodeWorld(packed);
  assert.deepEqual(copy.kind, source.kind);
  assert.deepEqual(copy.temp, source.temp);
  assert.deepEqual(copy.meltProduct, source.meltProduct);
  assert.deepEqual(copy.content, source.content);
  assert.deepEqual(copy.latent, source.latent);
  assert.deepEqual(copy.air.pressure, source.air.pressure);
  assert.deepEqual(copy.air.heat, source.air.heat);
  assert.deepEqual(copy.emitters, source.emitters);
  assert.equal(copy.tick, source.tick);
  assert.equal(copy.rngState, source.rngState);
  advance(source, 25);
  advance(copy, 25);
  assert.deepEqual(copy.kind, source.kind);
});

test('corrupted snapshots and streams are rejected with a readable error', async () => {
  const source = loadedWorld();
  const raw = packWorld(source);
  const broken = raw.slice();
  broken[1] ^= 0xff;
  assert.throws(() => unpackWorld(broken), /OSYP snapshot/);
  assert.throws(() => unpackWorld(raw.slice(0, raw.length - 16)), /size mismatch/);
  assert.throws(() => unpackWorld(new Uint8Array(16)), /too short/);
  const wrongVersion = raw.slice();
  wrongVersion[4] = 9;
  assert.throws(() => unpackWorld(wrongVersion), /version/);
  const alien = loadedWorld();
  alien.kind[0] = 200; // an id this build has no material for
  assert.throws(() => unpackWorld(packWorld(alien)), /material 200/);
  await assert.rejects(decodeWorld(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9])), /not deflated/);
});

test('every paintable material appears exactly once in the editor palette', () => {
  const listed = new Map<number, number>();
  for (const [, ids] of paletteGroups) for (const id of ids) listed.set(id, (listed.get(id) ?? 0) + 1);
  const paintable = Object.values(M).filter(k => k !== M.empty && k !== M.plasma && k !== M.spark);
  assert.equal(paintable.length, 95, '98 engine states minus vacuum and the reaction-born plasma and spark');
  for (const id of paintable)
    assert.equal(listed.get(id), 1, `${materials[id].name} must be offered exactly once in the palette`);
  let total = 0;
  for (const n of listed.values()) total += n;
  assert.equal(total, 95, 'the palette offers no extra or duplicated cells');
});

test('a hot pump compresses, a cold one evacuates and nSilicon shuts it down', () => {
  const W = 24;
  const w = new World(W, 24);
  const at = (x: number, y: number) => y * W + x;
  // A one-air-block chamber of indestructible wall, aligned to the air grid.
  // A solid wall donut: every air block around the chamber is 16/16 solid,
  // so not a single pressure face stays open.
  for (let y = 8; y <= 19; y++) for (let x = 8; x <= 19; x++)
    if (x < 12 || x > 15 || y < 12 || y > 15) w.set(at(x, y), M.wall);
  const pump = at(12, 12);
  w.set(pump, M.pump);
  assert.equal(w.content[pump], 1, 'a painted pump starts switched on (TPT PUMP)');
  w.brush(12, 12, 0, 'spark', M.empty);
  assert.equal(w.content[pump], 1, 'and the hand spark keeps the cluster closed');
  const a = w.air.map[pump];
  w.air.pressure[a] = 4;
  advance(w, 24);
  assert(Math.abs(w.air.pressure[a]) < .4,
    `the 20 °C setpoint damps the surplus back to 0 j.u. (${w.air.pressure[a]})`);
  w.temp[pump] = 120; // setpoint (120 − 20) · 0.05 = +5
  advance(w, 24);
  assert(w.air.pressure[a] > 3.5, `the warm pump compresses the gas (${w.air.pressure[a]})`);
  w.temp[pump] = -140; // setpoint −8
  advance(w, 30);
  assert(w.air.pressure[a] < -5, `the cold pump pulls a vacuum (${w.air.pressure[a]})`);
  w.set(at(13, 12), M.nSilicon);
  w.set(at(14, 12), M.battery);
  advance(w, 40);
  assert.equal(w.content[pump], 0, 'the nSilicon gate switched the pump off');
  const frozen = Math.abs(w.air.pressure[a]);
  advance(w, 30);
  assert(Math.abs(w.air.pressure[a]) < frozen, 'an idle pump no longer fights the natural leak');
});

test('a tempSensor thermostat opens the nSilicon gate before the heater takes off', () => {
  const W = 24;
  const w = new World(W, 14);
  const at = (x: number, y: number) => y * W + x;
  w.set(at(6, 6), M.battery);
  w.set(at(6, 7), M.switch);
  w.set(at(6, 8), M.heater);
  w.set(at(7, 8), M.tempSensor, 200); // above-threshold mode by default
  w.set(at(7, 7), M.nSilicon);
  const sw = at(6, 7), heater = at(6, 8);
  w.content[sw] = 1; // close the contact to start the line
  advance(w, 30);
  assert.equal(w.content[sw], 1, 'the line runs while the heater is still cold');
  advance(w, 120);
  assert.equal(w.content[sw], 0, 'past 200 °C the sensor pulsed the nSilicon gate open');
  advance(w, 280);
  assert(w.temp[heater] < 120,
    `the thermostat starved the heater, now cooling to ambient (${w.temp[heater].toFixed(1)} °C)`);
});

test('a pressureSensor trips nSilicon and stops the pump at its setpoint', () => {
  const W = 24;
  const w = new World(W, 24);
  const at = (x: number, y: number) => y * W + x;
  // A solid wall donut: every air block around the chamber is 16/16 solid,
  // so not a single pressure face stays open.
  for (let y = 8; y <= 19; y++) for (let x = 8; x <= 19; x++)
    if (x < 12 || x > 15 || y < 12 || y > 15) w.set(at(x, y), M.wall);
  const pump = at(12, 15);
  w.set(pump, M.pump, 120); // setpoint +5 j.u.
  w.brush(12, 15, 0, 'spark', M.empty);
  w.set(at(12, 14), M.nSilicon);
  w.set(at(13, 14), M.pressureSensor, 80); // threshold (80 − 20) · 0.05 = +3 j.u.
  const a = w.air.map[pump];
  advance(w, 20);
  assert.equal(w.content[pump], 0, 'the over-pressure pulse ran nSilicon straight into the pump');
  const peak = w.air.pressure[a];
  assert(peak > 2, `the chamber really went over the +3 j.u. threshold (${peak})`);
  advance(w, 120);
  assert(w.air.pressure[a] < peak * .5, `the stopped pump lets the chamber relax (${w.air.pressure[a]})`);
});

test('the force emitter drives grains down the corridor, cold reverses it, walls stop it', () => {
  const W = 32, H = 14;
  const at = (x: number, y: number) => y * W + x;
  const sandX = (w: World) => {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (w.kind[at(x, y)] === M.sand) return x;
    return -1;
  };
  const build = (temp: number, wall: boolean) => {
    const w = new World(W, H);
    for (let x = 0; x < W; x++) w.set(at(x, H - 1), M.rock);
    if (wall) for (let y = 0; y < H; y++) w.set(at(7, y), M.wall);
    w.set(at(4, 6), M.forceEmitter, temp);
    w.set(at(9, 6), M.sand);
    w.brush(4, 6, 0, 'spark', M.empty); // hand spark: the corridor shoots right
    return w;
  };
  const warm = build(20, false);
  advance(warm, 4);
  assert(sandX(warm) > 9, `the warm corridor shoved the grain to x=${sandX(warm)}`);
  const cold = build(-60, false);
  advance(cold, 4);
  assert(sandX(cold) < 9, `the chilled emitter sucked the grain back to x=${sandX(cold)}`);
  const blocked = build(20, true);
  advance(blocked, 6);
  assert.equal(sandX(blocked), 9, 'a wall across the corridor stops every push dead');
});

test('the dispenser latches its feed, sprinkles it and obeys nSilicon', () => {
  const W = 16;
  const w = new World(W, W);
  const at = (x: number, y: number) => y * W + x;
  const cl = at(8, 6);
  w.set(cl, M.cloner);
  assert.equal(w.content[cl], 1, 'a freshly painted dispenser starts open');
  w.set(at(8, 5), M.sand);
  advance(w, 30);
  assert.equal(w.meltProduct[cl], M.sand, 'the hopper latched the material it touched');
  assert(count(w, M.sand) > 2, `the hopper sprinkled fresh grains into its free neighbours (${count(w, M.sand)})`);
  w.set(at(9, 6), M.nSilicon);
  w.set(at(9, 5), M.battery);
  advance(w, 40);
  assert.equal(w.content[cl], 0, 'the nSilicon gate shut the hopper');
  const frozen = count(w, M.sand);
  advance(w, 40);
  assert.equal(count(w, M.sand), frozen, 'a shut hopper dispenses nothing');
  // The pSilicon line reopens the very same cluster.
  w.set(at(9, 6), M.pSilicon);
  advance(w, 40);
  assert.equal(w.content[cl], 1, 'krzem P opened the cluster again');
});

test('the drain swallows powders and liquids until nSilicon plugs it', () => {
  const W = 16;
  const w = new World(W, W);
  const at = (x: number, y: number) => y * W + x;
  for (let x = 0; x < W; x++) w.set(at(x, W - 1), M.rock);
  const dr = at(8, 14);
  w.set(dr, M.drain);
  assert.equal(w.content[dr], 1, 'a freshly painted drain runs at once');
  for (let y = 10; y <= 13; y++) w.set(at(8, y), M.water);
  w.set(at(7, 13), M.salt);
  advance(w, 40);
  assert.equal(count(w, M.water), 0, 'the open drain swallowed the whole water column');
  assert.equal(count(w, M.salt), 0, 'and every grain that touched it');
  assert.equal(w.kind[dr], M.drain, 'the drain itself survived the meal');
  const clogged = new World(W, W);
  for (let x = 0; x < W; x++) clogged.set(at(x, W - 1), M.rock);
  clogged.set(dr, M.drain);
  clogged.set(at(9, 14), M.nSilicon);
  clogged.set(at(10, 14), M.battery);
  for (let y = 10; y <= 13; y++) clogged.set(at(8, y), M.water);
  advance(clogged, 60);
  assert(clogged.content[dr] === 0, 'the nSilicon pulse plugged the drain');
  assert(count(clogged, M.water) > 0, 'the plugged drain lets the water pile up in front of it');
});

test('world.fill floods a sealed chamber without leaking through a one-cell wall', () => {
  const w = new World(16, 12);
  for (let y = 2; y <= 9; y++) { w.set(y * 16 + 2, M.rock); w.set(y * 16 + 13, M.rock); }
  for (let x = 3; x <= 12; x++) { w.set(2 * 16 + x, M.rock); w.set(9 * 16 + x, M.rock); }
  for (let y = 3; y <= 8; y++) for (let x = 3; x <= 12; x++) w.set(y * 16 + x, M.water);
  w.set(1 * 16 + 8, M.water); // an outside drop above the wall — must stay water
  const before = count(w, M.water);
  w.fill(5, 5, M.lava);
  assert.equal(count(w, M.lava), 60, 'exactly the 10x6 interior turns to lava');
  assert.equal(count(w, M.rock), 36, 'the wall survives');
  assert.equal(count(w, M.water), before - 60);
  assert.equal(w.kind[1 * 16 + 8], M.water, 'the flood never crosses the one-cell wall');
  assert.equal(w.kind[2 * 16 + 8], M.rock, 'the ceiling itself stays rock');
  w.fill(5, 5, M.lava); // filling with the material it already holds changes nothing
  assert.equal(count(w, M.lava), 60);
  w.fill(5, 5, M.empty); // and the bucket can erase the whole region again
  assert.equal(count(w, M.lava), 0);
  assert.equal(w.kind[5 * 16 + 5], M.empty, 'the flooded region is washed out');
  assert.equal(count(w, M.rock), 36);
  w.fill(5, 5, M.water);
  assert.equal(count(w, M.water), before);
});

test('a square brush fills its bounding box where a circle trims the corners', () => {
  const circle = new World(16, 16);
  circle.brush(8, 8, 2, 'draw', M.rock);
  assert.equal(count(circle, M.rock), 13, 'r=2 circle: 13 cells');
  const square = new World(16, 16);
  square.brush(8, 8, 2, 'draw', M.rock, 0, 0, 'square');
  assert.equal(count(square, M.rock), 25, 'r=2 square: the full 5x5 box');
  for (const off of [[-2, -2], [-2, 2], [2, -2], [2, 2]])
    assert.equal(square.kind[(8 + off[1]) * 16 + 8 + off[0]], M.rock, 'square keeps its corners');
});

test("Pascal's head crosses a submerged filter grate in a horizontal pipe", () => {
  const W = 21, H = 40;
  const build = (divider: Material) => {
    const w = new World(W, H);
    const at = (x: number, y: number) => y * W + x;
    for (let x = 0; x < W; x++) w.set(at(x, H - 1), M.rock);
    for (let y = 0; y <= H - 2; y++) w.set(at(10, y), divider); // full divider; the mesh is the pipe
    for (let y = 0; y <= 19; y++) for (let x = 11; x <= 20; x++) w.set(at(x, y), M.rock); // sealed right arm
    for (let y = 4; y <= H - 2; y++) for (let x = 0; x <= 9; x++) w.set(at(x, y), M.water);
    for (let y = 20; y <= H - 2; y++) for (let x = 11; x <= 20; x++) w.set(at(x, y), M.water);
    return w;
  };
  const mesh = build(M.grate);
  advance(mesh, 5);
  const left = mesh.pressureAt(38 * W + 1);
  const right = mesh.pressureAt(38 * W + 19);
  assert(left > .35, `the tall left column must press hard (${left})`);
  assert(Math.abs(left - right) < .08, `the sealed right arm feels the connected head (${left} vs ${right})`);
  const sealed = build(M.rock);
  advance(sealed, 5);
  const blocked = sealed.pressureAt(38 * W + 19);
  assert(blocked < left - .1, `a solid divider keeps the right arm on its own short head (${blocked})`);
});

test('a submerged grate passes the hydrostatic column straight down too', () => {
  const build = (mid: Material) => {
    const w = new World(1, 10);
    for (let y = 0; y < 10; y++) w.set(y, M.water);
    w.set(4, mid);
    return w;
  };
  const mesh = build(M.grate), plain = build(M.water);
  advance(mesh, 3);
  advance(plain, 3);
  assert(mesh.pressureAt(9) > .1, 'the full column presses on the floor');
  assert(Math.abs(mesh.pressureAt(9) - plain.pressureAt(9)) < 1e-9,
    'the mesh must not eat a single drop of the head above it');
});

test('every demo scene loads and survives 40 ticks within the temperature range', () => {
  for (const [id] of scenes) {
    const w = new World(80, 50);
    loadScene(w, id);
    advance(w, 40);
    for (let i = 0; i < w.kind.length; i++) {
      assert(w.kind[i] < materials.length, `${id}: invalid material ${w.kind[i]} at cell ${i}`);
      assert(Number.isFinite(w.temp[i]) && w.temp[i] >= MIN_TEMPERATURE && w.temp[i] <= MAX_TEMPERATURE,
        `${id}: cell ${i} temperature ${w.temp[i]} left the range`);
    }
    for (let a = 0; a < w.air.heat.length; a++)
      assert(Number.isFinite(w.air.heat[a]) && w.air.heat[a] >= MIN_TEMPERATURE && w.air.heat[a] <= MAX_TEMPERATURE,
        `${id}: air block ${a} temperature ${w.air.heat[a]} left the range`);
  }
});

test('the optics bridge lights the photocell through prism, filter and hydrogen', () => {
  const w = new World(80, 50);
  loadScene(w, 'optics');
  let lit = false;
  for (let n = 0; n < 80 && !lit; n++) {
    w.step();
    if (w.light.absorbed) lit = true;
  }
  assert(lit, 'the battery-pulsed lamp must feed the photocell through the whole optical path');
  assert(count(w, M.hydrogen) > 50, 'the hydrogen chamber stays filled along the beam');
});

test('the photocell pulse never reaches the hydrogen: the optics chamber holds after the beam arrives', () => {
  const w = new World(448, 252);
  loadScene(w, 'optics');
  const hydrogen = count(w, M.hydrogen), glass = count(w, M.glass);
  let lit = 0;
  for (let n = 0; n < 400; n++) { w.step(); if (w.light.absorbed) lit++; }
  assert(lit > 0, 'the beam reaches the photocell within 400 steps');
  assert.equal(count(w, M.fire), 0, 'no spark ignites the gas');
  assert.equal(count(w, M.hydrogen), hydrogen, 'the sealed hydrogen stays put');
  assert.equal(count(w, M.glass), glass, 'no explosion shatters the chamber');
});

test('electrolysis electrodes split the brine while the sieve keeps grains upstairs', () => {
  const W = 80, H = 50;
  const w = new World(W, H);
  loadScene(w, 'electrolysis');
  const poured = count(w, M.sand) + count(w, M.salt) + count(w, M.brine);
  const gy = Math.round(H * .55);
  advance(w, 40);
  assert(count(w, M.hydrogen) > 0, 'the powered platinum electrodes split hydrogen out of the brine');
  assert.equal(count(w, M.sand) + count(w, M.salt) + count(w, M.brine), poured, 'the sieve inventory is conserved');
  // Bubbles may fluidise the thin salt layer, but the heavier sand stays sieved on top.
  let sandAbove = 0;
  for (let i = 0; i < w.kind.length; i++)
    if (w.kind[i] === M.sand && Math.floor(i / W) < gy) sandAbove++;
  const sand = count(w, M.sand);
  assert(sandAbove > sand * .9, `sand must stay above the mesh (${sandAbove}/${sand})`);
});
