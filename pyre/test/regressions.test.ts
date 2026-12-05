// Known defects found in the November 2026 interaction review. Each test
// states the intended behaviour and stays `todo` (reported, never failing the
// suite) until the commit that fixes it drops the flag.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world.ts';
import { M, materials, type Material } from '../src/materials.ts';
import { loadScene, scenes, type Scene } from '../src/scenes.ts';
import { filterBands } from '../src/optics.ts';
import { packWorld, unpackWorld } from '../src/snapshot.ts';
import { fnv1a } from '../src/lockstep.ts';
import { WORLD_HEIGHT, WORLD_WIDTH } from '../src/viewport.ts';

const advance = (w: World, ticks: number) => { for (let n = 0; n < ticks; n++) w.step(); };
const count = (w: World, k: Material) => w.kind.reduce((acc, v) => acc + Number(v === k), 0);
function chamber(W: number, H: number) {
  const w = new World(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++)
    if (x === 0 || y === 0 || x === W - 1 || y === H - 1) w.set(y * W + x, M.wall);
  return w;
}
// Laboratory hardware whose housing temperature is its setpoint.
const INSTRUMENTS = [M.pump, M.tempSensor, M.pressureSensor, M.forceEmitter, M.gravPump,
  M.cloner, M.drain, M.piston, M.frame, M.gravWall] as const;

// ---- Snapshots and multiplayer --------------------------------------------

test('a snapshot loaded into a used world behaves like one loaded fresh', () => {
  const ids = scenes.map(s => s[0]).filter(id => id !== 'empty') as Scene[];
  for (const [n, id] of ids.entries()) {
    const host = new World(WORLD_WIDTH, WORLD_HEIGHT);
    loadScene(host, id);
    advance(host, 30);
    const bytes = packWorld(host);
    const used = new World(WORLD_WIDTH, WORLD_HEIGHT);
    loadScene(used, ids[(n + 1) % ids.length]); // dirty every hidden buffer with another chamber
    if (ids[(n + 1) % ids.length] !== 'stabilizer') loadScene(used, 'stabilizer');
    advance(used, 30);
    unpackWorld(bytes, used);
    const fresh = unpackWorld(bytes);
    advance(used, 20); advance(fresh, 20);
    assert.equal(fnv1a(packWorld(used)), fnv1a(packWorld(fresh)), `${id} loaded in place drifts`);
  }
});

// ---- Instruments keep their setpoints --------------------------------------

test('a firework spark does not reprogram laboratory hardware', () => {
  for (const k of INSTRUMENTS) {
    const w = chamber(4, 3);
    w.set(5, k, -50);
    w.set(6, M.spark, 900);
    advance(w, 3);
    assert.equal(w.temp[5], -50, `${materials[k].name} kept its setpoint`);
  }
});

test('a thermite burn does not reprogram laboratory hardware', () => {
  for (const k of INSTRUMENTS) {
    const w = chamber(4, 3);
    w.set(5, k, -50);
    w.set(6, M.thermite, 900);
    advance(w, 3);
    assert.equal(w.temp[5], -50, `${materials[k].name} kept its setpoint`);
  }
});

test('a tractor force emitter stays a tractor under a running battery', () => {
  const w = new World(3, 1);
  w.set(0, M.battery);
  w.set(1, M.forceEmitter, -5);
  advance(w, 18 * 20);
  assert.ok(w.temp[1] < 0, `housing at ${w.temp[1].toFixed(1)} °C`);
});

test('the little planet keeps its warm stabilisers and gathers the grains at its heart for 10 s', () => {
  const w = new World(WORLD_WIDTH, WORLD_HEIGHT);
  loadScene(w, 'stabilizer');
  advance(w, 400);
  w.kind.forEach((k, i) => { if (k === M.gravPump) assert.equal(w.temp[i], 300, 'the core keeps its setpoint'); });
  let n = 0, sx = 0, sy = 0;
  w.kind.forEach((k, i) => {
    if ((k === M.sand || k === M.water || k === M.gravel) && w.gravity.zeroG[i]) { n++; sx += i % w.width; sy += (i / w.width) | 0; }
  });
  assert.ok(n > 50, `the feeds released grains into the cage (${n})`);
  const off = Math.hypot(sx / n - 224, sy / n - 126);
  assert.ok(off < 12, `the grains gather round the core (centroid ${off.toFixed(1)} cells off)`);
});

test('warm air does not convect inside a weightless cage', () => {
  // A hot spot in a box: under gravity the air above it streams upwards;
  // inside a sealed gravWall cage it only expands, evenly up and down.
  const netRise = (shell: Material, gravity: 'down' | 'off' = 'down') => {
    const W = 40, H = 40, w = new World(W, H);
    w.configure({ gravity });
    for (let y = 4; y < 36; y++) for (let x = 4; x < 36; x++)
      if (x === 4 || x === 35 || y === 4 || y === 35) w.set(y * W + x, shell);
    advance(w, 2);
    const hot = w.air.map[20 * W + 20];
    // Held hot the way the brush heats air: booked as heat the block gained.
    for (let n = 0; n < 40; n++) { w.air.thermalFlux[hot] += 400 - w.air.heat[hot]; w.air.heat[hot] = 400; w.step(); }
    let sum = 0;
    for (let a = 0; a < w.air.v.length; a++) {
      const bx = a % w.air.cols, by = (a / w.air.cols) | 0;
      // The buoyant updraft alone: the warmed gas also expands evenly both
      // ways, and that is not convection.
      if (bx >= 2 && bx <= 7 && by >= 2 && by <= 7) sum -= w.air.lift[a];
    }
    return sum;
  };
  assert.ok(netRise(M.wall) > 1, 'a plain box convects');
  assert.ok(Math.abs(netRise(M.gravWall)) < .2, 'the weightless cage does not');
  assert.ok(Math.abs(netRise(M.wall, 'off')) < .2, 'nor does a chamber with gravity switched off');
});

test('the filters of the ring of light keep their bands after 30 s', () => {
  const w = new World(WORLD_WIDTH, WORLD_HEIGHT);
  loadScene(w, 'optics');
  advance(w, 1200);
  const band = (i: number) => w.content[i] || filterBands(w.temp[i]);
  let filters = 0;
  w.kind.forEach((k, i) => {
    if (k !== M.filter) return;
    filters++;
    const y = (i / w.width) | 0;
    assert.equal(band(i), y < 100 ? 1 : y < 150 ? 2 : 4, `the filter at row ${y} kept its colour`);
  });
  assert.equal(filters, 15);
});

// ---- Sensors ---------------------------------------------------------------

function sensorAfterGate(gate: typeof M.pSilicon | typeof M.nSilicon, cells = 1) {
  // gate | sensor ×cells | metal, all at 20 °C, threshold 100 °C.
  const W = 2 + cells + 1, w = new World(W, 1);
  w.set(0, gate);
  for (let c = 0; c < cells; c++) w.set(1 + c, M.tempSensor, 100);
  w.set(W - 1, M.metal);
  w.brush(0, 0, 0, 'spark', M.empty);
  advance(w, 3);
  return w;
}

test('pSilicon puts a sensor in above-threshold mode, nSilicon in below', () => {
  const above = sensorAfterGate(M.pSilicon);
  advance(above, 30);
  assert.ok(above.chargeUntil[1] <= above.tick, 'above mode: 20 °C neighbours never trip a 100 °C sensor');
  const below = sensorAfterGate(M.nSilicon);
  advance(below, 30);
  assert.ok(below.chargeUntil[1] > below.tick - 18, 'below mode: 20 °C neighbours trip it');
});

test('a doped-silicon gate retrims the whole sensor cluster', () => {
  // nSilicon switches both cells to below-threshold mode, so both trip on 20 °C.
  const w = sensorAfterGate(M.nSilicon, 2);
  advance(w, 30);
  for (const i of [1, 2]) assert.ok(w.chargeUntil[i] > w.tick - 18, `cell ${i} trips`);
});

// Holds today; guards the polarity fix against the sensor's own output
// coming back through its nSilicon gate.
test('a sensor is never retrimmed by the echo of its own pulse', () => {
  const W = 24, w = new World(W, 14), at = (x: number, y: number) => y * W + x;
  w.set(at(6, 6), M.battery); w.set(at(6, 7), M.switch); w.set(at(6, 8), M.heater);
  w.set(at(7, 8), M.tempSensor, 200); w.set(at(7, 7), M.nSilicon);
  w.content[at(6, 7)] = 1;
  const mode = w.content[at(7, 8)];
  let flips = 0;
  for (let n = 0; n < 430; n++) { w.step(); if (w.content[at(7, 8)] !== mode) flips++; }
  assert.equal(flips, 0);
});

// ---- Transitions keep the particle's state ---------------------------------

test('freezing powder keeps the brine in the ice it makes', () => {
  const w = chamber(4, 3);
  w.set(5, M.freezePowder);
  w.set(6, M.brine);
  w.step();
  assert.equal(w.kind[6], M.ice);
  assert.equal(w.meltProduct[6], M.brine);
});

test('a flying drop that flashes to steam keeps its momentum', () => {
  const w = new World(16, 16);
  const i = 2 * 16 + 4;
  w.set(i, M.water, 200);
  w.drift[i] = 4;
  w.step();
  const steam = w.kind.indexOf(M.steam);
  assert.ok(steam >= 0, 'it flashed');
  assert.ok(w.drift[steam] > 1, `drift after the flash ${w.drift[steam].toFixed(2)}`);
});

test('wet soil gives its water off as vapour before it melts', () => {
  const w = chamber(5, 5);
  const soil = 3 * 5 + 2;
  w.set(soil, M.soil, 900);
  w.content[soil] = 6;
  let vapour = 0;
  for (let n = 0; n < 40; n++) {
    w.step();
    vapour = Math.max(vapour, count(w, M.steam) + count(w, M.water));
  }
  assert.ok(vapour >= 3, `the pores released their water (${vapour} vapour cells seen)`);
});

// ---- Bulk processes need room, not an empty neighbour ------------------------

test('brine heated from below boils at the bottom of the pot', () => {
  const W = 5, H = 14, w = chamber(W, H);
  for (let y = 4; y < H - 1; y++) for (let x = 1; x < W - 1; x++) w.set(y * W + x, M.brine, 60);
  let salt = 0;
  for (let n = 0; n < 40 && !salt; n++) {
    for (let x = 1; x < W - 1; x++) { const b = (H - 2) * W + x; if (w.kind[b] === M.brine) w.temp[b] = 400; }
    w.step();
    salt = count(w, M.salt);
  }
  assert.ok(salt > 0, 'the hot bottom left salt behind');
});

test('a quartz seed keeps growing under brine', () => {
  const W = 9, H = 9, w = chamber(W, H);
  for (let y = 3; y < H - 1; y++) for (let x = 1; x < W - 1; x++) w.set(y * W + x, M.brine);
  w.set((H - 2) * W + 4, M.quartz);
  advance(w, 2000);
  assert.ok(count(w, M.quartz) >= 3, `${count(w, M.quartz)} quartz cells`);
});

// ---- Air coupling must not depend on the 4×4 grid ---------------------------

test('a hot slab warms the air above it wherever it sits on the air grid', () => {
  for (const offset of [0, 1, 2, 3]) {
    const W = 64, H = 64, w = new World(W, H);
    for (let y = 16; y < 48; y++) for (let x = 16; x < 48; x++) {
      if (x < 18 || x > 45 || y < 18 || y > 45) w.set(y * W + x, M.wall);
      else if (y >= 34 + offset) w.set(y * W + x, M.metal, 300);
    }
    advance(w, 400);
    const air = w.air.heat[w.air.map[(32 + offset) * W + 30]];
    assert.ok(air > 40, `offset ${offset}: air over the slab at ${air.toFixed(1)} °C`);
  }
});

test('a pressure pump reaches the room wherever it sits on the air grid', () => {
  for (const offset of [0, 1, 2, 3]) {
    const W = 64, H = 64, w = new World(W, H);
    const x0 = 28 + offset, y0 = 28 + offset;
    for (let y = y0; y < y0 + 4; y++) for (let x = x0; x < x0 + 4; x++) w.set(y * W + x, M.pump, 120);
    w.brush(x0, y0, 0, 'spark', M.empty);
    advance(w, 200);
    const room = w.air.pressure[w.air.map[(y0 - 6) * W + x0]];
    assert.ok(room > .5, `offset ${offset}: room at ${room.toFixed(2)}`);
  }
});

test('frozen air never runs past the pressure limit', () => {
  const w = new World(40, 20);
  w.configure({ air: 'frozen' });
  for (let x = 0; x < 40; x++) w.set(19 * 40 + x, M.rock);
  for (let y = 15; y < 19; y++) for (let x = 0; x < 40; x++) w.set(y * 40 + x, M.lava, 1500);
  advance(w, 400);
  for (const p of w.air.pressure) assert.ok(Math.abs(p) <= 12, `pressure ${p.toFixed(2)}`);
});

// ---- Tools -----------------------------------------------------------------

test('lava poured into air with the bucket arrives at lava heat', () => {
  const w = new World(10, 10);
  w.fill(5, 5, M.lava);
  assert.equal(w.temp[55], materials[M.lava].temperature);
  w.step();
  assert.equal(count(w, M.rock), 0);
});

// ---- What the descriptions promise ------------------------------------------

test('burning magnesium lights a nearby photocell', () => {
  const W = 9, w = chamber(W, W);
  w.set(4 * W + 4, M.magnesium, 900);
  for (const [x, y] of [[1, 4], [7, 4], [4, 1], [4, 7], [1, 1], [7, 7]]) w.set(y * W + x, M.photocell);
  let lit = false;
  for (let n = 0; n < 80 && !lit; n++) {
    w.step();
    lit = w.kind.some((k, i) => k === M.photocell && w.chargeUntil[i] > w.tick);
  }
  assert.ok(lit);
});

test('a pulse ionises the whole noble gas tube, not just the first cell', () => {
  const W = 13, H = 3, w = new World(W, H);
  for (let x = 0; x < W; x++) { w.set(x, M.glass); w.set(2 * W + x, M.glass); }
  w.set(W, M.metal);
  for (let x = 1; x < W - 1; x++) w.set(W + x, M.nobleGas);
  w.set(W + W - 1, M.glass);
  w.brush(0, 1, 0, 'spark', M.empty);
  let far = false;
  for (let n = 0; n < 60 && !far; n++) { w.step(); far = w.kind[W + W - 2] === M.plasma; }
  assert.ok(far, 'the far end of the tube glowed');
});

test('a firework spark lights what it hits', () => {
  const w = chamber(4, 3);
  w.set(5, M.coal);
  w.set(6, M.spark, 900);
  w.life[6] = 30;
  advance(w, 2);
  assert.ok(w.life[5] > 0 || w.kind[5] === M.fire, 'the coal caught');
});

test('a drop flying up through the sieve never drags a grain down with it', () => {
  const W = 5, H = 7, w = new World(W, H);
  for (let x = 0; x < W; x++) { w.set(3 * W + x, M.grate); w.set((H - 1) * W + x, M.wall); }
  w.set(2 * W + 2, M.sand);
  w.set(1 * W + 2, M.wall); // a lid keeps the grain from simply being lifted away
  w.set(4 * W + 2, M.water);
  w.fall[4 * W + 2] = -4;
  advance(w, 3);
  const grain = w.kind.indexOf(M.sand);
  assert.ok(grain >= 0 && grain < 3 * W, `the grain stayed above the mesh (row ${(grain / W) | 0})`);
});

// ---- One ignition rule for every fuel ----------------------------------------

const lit = (w: World, i: number, fuel: Material) => w.kind[i] !== fuel || w.life[i] > 0 || w.content[i] > 0;
// The fuel at (1, 1) of a 3×3 box of chamber wall: no air at all.
function sealedHot(fuel: Material, temp: number) {
  const w = new World(3, 3);
  for (let i = 0; i < 9; i++) if (i !== 4) w.set(i, M.wall);
  w.set(4, fuel, temp);
  w.step();
  return w;
}

// Lithium sealed hot melts instead (powders: lithium).
test('heat alone lights a fuel only with air at its side', () => {
  // Oil boils off long before; its vapour is checked in substances.test.
  for (const [fuel, temp] of [[M.oilVapour, 400], [M.sawdust, 300], [M.plant, 300], [M.sponge, 400],
    [M.meltedWax, 500], [M.dust, 300], [M.seed, 300]] as const) {
    assert.ok(!lit(sealedHot(fuel, temp), 4, fuel), `${materials[fuel].name} sealed at ${temp} °C waits`);
    const open = new World(5, 4);
    for (let x = 0; x < 5; x++) open.set(3 * 5 + x, M.wall);
    open.set(2 * 5 + 2, fuel, temp);
    open.step();
    assert.ok(!open.kind.includes(fuel) || open.kind.includes(M.fire), `${materials[fuel].name} in open air at ${temp} °C burns`);
  }
  assert.equal(sealedHot(M.wood, 500).kind[4], M.coal, 'sealed hot wood chars');
});

test('fuels that carry their own oxidiser go up even sealed', () => {
  for (const [fuel, temp] of [[M.gunpowder, 400], [M.fusePowder, 400], [M.firework, 500], [M.magnesium, 700]] as const)
    assert.ok(lit(sealedHot(fuel, temp), 4, fuel), `${materials[fuel].name} sealed at ${temp} °C lit`);
});

test('a flame, lava or a spark at its side lights every fuel (lava smelts coal instead)', () => {
  for (const flame of [M.fire, M.lava, M.spark] as const) {
    for (const fuel of [M.wood, M.oil, M.coal, M.sawdust, M.gunpowder, M.magnesium, M.hydrogen, M.sponge, M.plant,
      M.yeast, M.deadYeast] as const) {
      // Molten rock smelts carbon instead of lighting it (guards: coal).
      if (flame === M.lava && fuel === M.coal) continue;
      const w = new World(4, 3);
      for (let i = 0; i < 12; i++) if (i !== 5 && i !== 6) w.set(i, M.wall);
      w.set(5, fuel, 20);
      w.set(6, flame, flame === M.lava ? 1500 : undefined);
      if (flame !== M.lava) w.life[6] = 100;
      // Flammables catch on TPT's roll, so one step is not enough for them;
      // the unflammable still catch at the touch on the first step. A spark
      // is held still with its long fuse, the way TPT's SPRK lingers frames.
      for (let n = 0; n < 400 && !lit(w, 5, fuel); n++) {
        if (flame === M.spark) { w.drift[6] = 0; w.fall[6] = 0; w.life[6] = 1000; }
        w.step();
      }
      assert.ok(lit(w, 5, fuel), `${materials[fuel].name} next to ${materials[flame].name} caught`);
    }
  }
});

test('brine in a vessel full to the lid builds pressure instead of boiling, and keeps its salt', () => {
  const W = 9, H = 9, w = chamber(W, H);
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) w.set(y * W + x, M.brine, 300);
  const salt = () => count(w, M.salt) + count(w, M.brine);
  const before = salt();
  advance(w, 60);
  assert.equal(salt(), before, 'every grain of salt is still there');
  assert.equal(count(w, M.steam), 0, 'no room, no vapour');
  assert.ok(w.air.pressure[w.air.map[4 * W + 4]] > 1, `the brine presses on the walls (${w.air.pressure[w.air.map[4 * W + 4]].toFixed(2)})`);
});

test('a block of clay paste fires to brick right through to its core', () => {
  const W = 9, H = 10, w = chamber(W, H);
  for (let y = 4; y < H - 1; y++) for (let x = 2; x < W - 2; x++) w.set(y * W + x, M.paste, 600);
  for (let n = 0; n < 120; n++) {
    for (let i = 0; i < W * H; i++) if (w.kind[i] === M.paste || w.kind[i] === M.pressedPaste) w.temp[i] = 600;
    w.step();
  }
  assert.equal(count(w, M.paste) + count(w, M.pressedPaste), 0, 'no raw paste left in the middle');
});

test('a drain vents the room wherever it sits on the air grid', () => {
  for (const offset of [0, 1, 2, 3]) {
    const room = (drain: boolean) => {
      const W = 64, H = 64, w = new World(W, H);
      if (drain) for (let y = 28 + offset; y < 32 + offset; y++) for (let x = 28 + offset; x < 32 + offset; x++) w.set(y * W + x, M.drain);
      w.air.pressure.fill(6);
      advance(w, 40);
      return w.air.pressure[w.air.map[(22 + offset) * W + 28 + offset]];
    };
    assert.ok(room(true) < room(false) - .1, `offset ${offset}: the drain lowered the room pressure`);
  }
});

test('frozen air stays exactly as it was, whatever burns in it', () => {
  const w = new World(40, 20);
  for (let x = 0; x < 40; x++) w.set(19 * 40 + x, M.rock);
  for (let y = 15; y < 19; y++) for (let x = 0; x < 40; x++) w.set(y * 40 + x, M.lava, 1500);
  w.configure({ air: 'frozen' });
  const before = Float32Array.from(w.air.pressure), wind = Float32Array.from(w.air.v);
  advance(w, 100);
  assert.deepEqual(Array.from(w.air.pressure), Array.from(before), 'pressure untouched');
  assert.deepEqual(Array.from(w.air.v), Array.from(wind), 'wind untouched');
});

test('the inspector retrims a firing sensor and its own pulse does not undo it', () => {
  // A below-mode sensor at 100 °C among 20 °C cells keeps firing into the
  // nSilicon beside it; switched to above mode it must stay there.
  const W = 5, w = new World(W, 1);
  w.set(1, M.nSilicon); w.set(2, M.tempSensor, 100); w.set(3, M.metal);
  w.content[2] = 1;
  advance(w, 40);
  assert.ok(w.chargeUntil[2] > w.tick - 18, 'it is firing');
  w.component(2, 0, { state: 0 });
  advance(w, 60);
  assert.equal(w.content[2], 0, 'still in above mode');
});

test('thawing frozen air does not burst into pressure', () => {
  const w = new World(40, 20);
  for (let x = 0; x < 40; x++) w.set(19 * 40 + x, M.rock);
  for (let y = 15; y < 19; y++) for (let x = 0; x < 40; x++) w.set(y * 40 + x, M.lava, 1500);
  w.configure({ air: 'frozen' });
  advance(w, 200);
  w.configure({ air: 'on' });
  w.step();
  for (const p of w.air.pressure) assert.ok(Math.abs(p) < .3, `first step after the thaw: ${p.toFixed(2)}`);
});

test('water under a sieve dissolves the salt grain resting on it, which never falls through', () => {
  const W = 3, H = 5, w = new World(W, H);
  for (let x = 0; x < W; x++) { w.set(2 * W + x, M.grate); w.set(4 * W + x, M.wall); w.set(3 * W + x, M.water); }
  w.set(1 * W + 1, M.salt);
  advance(w, 5);
  assert.equal(count(w, M.salt), 0, 'the grain dissolved');
  assert.equal(count(w, M.brine), 1, 'into the water under the mesh');
  assert.ok(w.kind.slice(0, 2 * W).every(k => k === M.empty), 'nothing is left above the sieve');
});

test('a pump or drain works each air block once per step, however many of its cells touch it', () => {
  // One drain cell, or a row of four, along the top of the same air block.
  const vented = (cells: number) => {
    const W = 32, H = 32, w = new World(W, H);
    for (let x = 0; x < W; x++) w.set(19 * W + x, M.wall);   // a floor under the block
    for (let n = 0; n < cells; n++) w.set(15 * W + 12 + n, M.drain);
    w.air.pressure.fill(6);
    w.step();
    return w.air.pressure[w.air.map[17 * W + 13]];
  };
  const one = vented(1), four = vented(4);
  assert.ok(Math.abs(four / one - 1) < .06, `four cells ${four.toFixed(3)} vs one ${one.toFixed(3)}`);
});

// A below-mode sensor at 100 °C among 20 °C cells keeps firing into the
// pSilicon gate beside it, so the gate silicon is always busy with the
// sensor's own pulse; a real gate pulse must still get through.
function firingSensorWithGate(phase: number) {
  const W = 6, w = new World(W, 3);
  w.set(W + 2, M.tempSensor, 100); w.content[W + 2] = 1;
  w.set(W + 3, M.metal); w.set(W + 1, M.pSilicon);
  advance(w, 30 + phase);
  return w;
}

test('a battery behind the gate retrims a firing sensor, whatever the phase', () => {
  for (let phase = 0; phase < 18; phase++) {
    const w = firingSensorWithGate(phase);
    w.set(6, M.battery); // above the silicon
    advance(w, 60);
    assert.equal(w.content[8], 0, `phase ${phase}: switched to above mode`);
  }
});

test('a hand spark on the gate retrims a firing sensor, whatever the phase', () => {
  for (let phase = 0; phase < 18; phase++) {
    const w = firingSensorWithGate(phase);
    for (let n = 0; n < 20; n++) { w.brush(1, 1, 0, 'spark', M.empty); w.step(); }
    assert.equal(w.content[8], 0, `phase ${phase}: switched to above mode`);
  }
});

test('a one-cell wall is airtight at every offset on the air grid, across and along', () => {
  for (const vertical of [true, false]) for (const offset of [0, 1, 2, 3]) {
    const W = 24, H = 24, w = new World(W, H);
    const line = 8 + offset;
    for (let n = 0; n < 24; n++) w.set(vertical ? n * W + line : line * W + n, M.wall);
    const near = vertical ? 12 * W + 2 : 2 * W + 12, far = vertical ? 12 * W + 21 : 21 * W + 12;
    for (let s = 0; s < 40; s++) { w.air.pressure[w.air.map[near]] = 6; w.air.heat[w.air.map[near]] = 300; w.step(); }
    assert.ok(Math.abs(w.air.pressure[w.air.map[far]]) < .05, `${vertical ? 'x' : 'y'}=${line}: pressure ${w.air.pressure[w.air.map[far]].toFixed(2)}`);
    assert.ok(w.air.heat[w.air.map[far]] < 21, `${vertical ? 'x' : 'y'}=${line}: heat ${w.air.heat[w.air.map[far]].toFixed(1)}`);
  }
});
