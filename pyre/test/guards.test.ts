// Guards for behaviour that already works but that no other test noticed when
// it was switched off (mutation run, November 2026). Each test names the rule
// it pins, so a refactor that loses the rule turns this file red.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world.ts';
import { M, materials, type Material } from '../src/materials.ts';
import { loadScene } from '../src/scenes.ts';
import { WORLD_HEIGHT, WORLD_WIDTH } from '../src/viewport.ts';

const advance = (w: World, ticks: number) => { for (let n = 0; n < ticks; n++) w.step(); };
const count = (w: World, k: Material) => w.kind.reduce((acc, v) => acc + Number(v === k), 0);
// A chamber of indestructible wall with an open interior: the wall neither
// conducts heat nor reacts, so only the cells under test matter.
function chamber(W: number, H: number) {
  const w = new World(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++)
    if (x === 0 || y === 0 || x === W - 1 || y === H - 1) w.set(y * W + x, M.wall);
  return w;
}

// ---- Phase changes ---------------------------------------------------------

test('oxygen liquefies below its boiling point', () => {
  const w = chamber(3, 3);
  w.set(4, M.oxygen, -230);
  advance(w, 3);
  assert.equal(w.kind[4], M.liquidOxygen);
});

test('distilled water freezes and boils without losing its identity', () => {
  const cold = chamber(3, 3);
  cold.set(4, M.distilled, -15);
  advance(cold, 3);
  assert.equal(cold.kind[4], M.ice);
  assert.equal(cold.meltProduct[4], M.distilled);
  const hot = chamber(3, 3);
  hot.set(4, M.distilled, 130);
  advance(hot, 3);
  assert.equal(hot.kind[4], M.steam);
  assert.equal(hot.meltProduct[4], M.distilled);
});

test('steam deposits straight into rime below −5 °C', () => {
  const w = chamber(3, 3);
  w.set(4, M.steam, -30);
  advance(w, 2);
  assert.equal(w.kind[4], M.rime);
});

test('rime thaws into water above freezing', () => {
  const w = chamber(3, 3);
  w.set(4, M.rime, 15);
  advance(w, 2);
  assert.equal(w.kind[4], M.water);
});

test('a charged neighbour scatters rime into fog', () => {
  const w = chamber(4, 3);
  w.set(4 + 1, M.rime, -17);
  w.set(4 + 2, M.metal);
  w.brush(2, 1, 0, 'spark', M.empty);
  advance(w, 2);
  assert.equal(w.kind[5], M.fog);
});

test('fire cooled below 145 °C turns to smoke', () => {
  const w = chamber(3, 3);
  w.set(4, M.fire, 100);
  w.life[4] = 200;
  w.step();
  assert.equal(w.kind[4], M.smoke);
});

test('smoke above its auto-ignition point flashes back into fire', () => {
  const w = chamber(3, 3);
  w.set(4, M.smoke, 700);
  w.step();
  assert.equal(w.kind[4], M.fire);
});

// ---- Pressure-driven changes ----------------------------------------------

// One cell at (3, 3) resting on a wall floor, so the powder it may turn into stays put.
const onFloor = (k: Material, temp?: number) => {
  const w = new World(8, 8);
  for (let x = 0; x < 8; x++) w.set(4 * 8 + x, M.wall);
  w.set(27, k, temp);
  return w;
};
// The whole chamber is held at one pressure, so no gradient blows the cell
// away: the air is frozen, so neither the flow nor the open sky row touches it.
const holdPressure = (w: World, _i: number, p: number, ticks: number) => {
  w.configure({ air: 'frozen' });
  for (let n = 0; n < ticks; n++) { w.air.pressure.fill(p); w.step(); }
};

test('brick crumbles to gravel past its crushing pressure', () => {
  const w = onFloor(M.brick);
  holdPressure(w, 27, 6, 3);
  assert.equal(w.kind[27], M.gravel);
  const calm = onFloor(M.brick);
  holdPressure(calm, 27, 3, 10);
  assert.equal(calm.kind[27], M.brick);
});

test('ceramic falls apart into clay dust in a hard vacuum', () => {
  const w = onFloor(M.ceramic);
  holdPressure(w, 27, -5, 3);
  assert.equal(w.kind[27], M.clay);
});

test('tungsten shatters into grit on a sudden pressure jump', () => {
  const w = onFloor(M.tungsten);
  w.step();
  holdPressure(w, 27, 2, 1);
  assert.equal(w.kind[27], M.tungstenGrit);
});

test('pure ice shatters into snow on a hard shock', () => {
  const w = onFloor(M.ice, -20);
  w.step();
  holdPressure(w, 27, 3, 1);
  assert.equal(w.kind[27], M.snow);
});

test('the boiling point climbs with pressure', () => {
  // Water held at 105 °C boils in open air (100 °C) but not at +6 units
  // (100 + 6 × 1.5 = 109 °C).
  const open = chamber(3, 3);
  open.set(4, M.water, 105);
  for (let n = 0; n < 6 && open.kind[4] === M.water; n++) { open.temp[4] = 105; open.step(); }
  assert.equal(open.kind[4], M.steam);
  const pressed = chamber(3, 3);
  pressed.set(4, M.water, 105);
  for (let n = 0; n < 6; n++) { pressed.temp[4] = 105; pressed.air.pressure[0] = 6; pressed.step(); }
  assert.equal(pressed.kind[4], M.water);
});

// ---- Combustion and its products ------------------------------------------

test('oil heated in open air catches fire', () => {
  const w = new World(5, 4);
  for (let x = 0; x < 5; x++) w.set(3 * 5 + x, M.wall);
  w.set(2 * 5 + 2, M.oil, 260);
  w.step();
  assert.equal(count(w, M.fire), 1);
});

test('sawdust heated in open air catches fire', () => {
  const w = new World(5, 4);
  for (let x = 0; x < 5; x++) w.set(3 * 5 + x, M.wall);
  w.set(2 * 5 + 2, M.sawdust, 260);
  w.step();
  assert.equal(count(w, M.fire), 1);
});

test('hydrogen goes up from heat in open air, from a flame and from lava', () => {
  const open = new World(5, 5);
  open.set(12, M.hydrogen, 700);
  open.step();
  assert.equal(count(open, M.hydrogen), 0, 'hot hydrogen in open air burned');
  for (const [neighbour, temp] of [[M.fire, 20], [M.lava, 20]] as const) {
    // A sealed two-cell pocket: neither neighbour can drift away first.
    const w = chamber(4, 3);
    w.set(5, M.hydrogen, temp);
    w.set(6, neighbour, neighbour === M.lava ? 1500 : undefined);
    if (neighbour === M.fire) w.life[6] = 200;
    w.step();
    assert.equal(count(w, M.hydrogen), 0, `hydrogen next to ${neighbour} at ${temp} °C burned`);
  }
});

test('oxygen feeds a flame: the fire lives longer and the gas joins it', () => {
  const w = chamber(4, 3);
  w.set(5, M.fire, 700);
  w.life[5] = 10;
  w.set(6, M.oxygen);
  w.step();
  assert.ok(w.life[5] > 10, 'the flame got more life');
  assert.equal(w.kind[6], M.fire);
});

test('coal glows after a flame touches it, sheds fire and finally burns away', () => {
  const w = new World(5, 4);
  for (let x = 0; x < 5; x++) w.set(3 * 5 + x, M.wall);
  w.set(2 * 5 + 2, M.coal);
  for (let n = 0; n < 10 && !w.life[12]; n++) {
    if (w.kind[11] !== M.fire) { w.set(11, M.fire, 700); w.life[11] = 200; }
    w.step();
  }
  assert.ok(w.life[12] > 0, 'the coal started glowing');
  w.set(2 * 5 + 1, M.empty);
  let shed = 0;
  for (let n = 0; n < 120 && w.kind[12] === M.coal; n++) { w.step(); shed = Math.max(shed, count(w, M.fire)); }
  assert.ok(shed > 0, 'the glowing coal threw flames into the open cells');
  // The coal's own flame may drift off at once; a flame is there all the same.
  assert.notEqual(w.kind[12], M.coal, 'the glow ran out');
  assert.ok(w.kind.includes(M.fire), 'and the coal itself burned');
});

test('crushed coal glows from a flame just like the lump', () => {
  const w = new World(5, 4);
  for (let x = 0; x < 5; x++) w.set(3 * 5 + x, M.wall);
  w.set(2 * 5 + 2, M.crushedCoal);
  for (let n = 0; n < 10 && !w.life[12]; n++) {
    if (w.kind[11] !== M.fire) { w.set(11, M.fire, 700); w.life[11] = 200; }
    w.step();
  }
  assert.ok(w.life[12] > 0);
});

test('molten iron smelts the coal sunk in it instead of lighting it', () => {
  const w = new World(7, 7);
  for (let i = 0; i < 49; i++) { w.set(i, M.lava, 1750); w.meltProduct[i] = M.iron; }
  w.set(24, M.coal);
  let glowed = false, fire = false;
  for (let n = 0; n < 400 && w.kind.includes(M.coal); n++) {
    w.step();
    const at = w.kind.indexOf(M.coal);
    if (at >= 0 && w.life[at]) glowed = true;
    if (w.kind.includes(M.fire)) fire = true;
  }
  assert.equal(glowed, false, 'the lava did not set the coal glowing');
  assert.equal(fire, false, 'no flame in a vessel with no air');
  assert.equal(w.kind.includes(M.coal), false, 'the coal went into the melt');
  assert.ok([...w.meltProduct].some((m, i) => w.kind[i] === M.lava && m === M.metal), 'and turned the iron into steel');
});

test('glowing coal throws fire almost every step, into its diagonals too', () => {
  const W = 9, w = new World(W, 6);
  for (let x = 0; x < W; x++) w.set(5 * W + x, M.rock);
  const at = 4 * W + 4;
  for (const j of [at - 1, at + 1, at - W]) w.set(j, M.rock);
  w.set(at, M.coal);
  w.life[at] = 99;
  let flames = 0;
  for (let n = 0; n < 30; n++) {
    const before = count(w, M.fire);
    w.step();
    if (count(w, M.fire) > before) flames++;
  }
  assert.ok(flames >= 2, `with only its upper corners open it still sheds flames (${flames} of 30 steps)`);
  // In the open, most steps throw a flame.
  const o = new World(W, 6);
  for (let x = 0; x < W; x++) o.set(5 * W + x, M.rock);
  o.set(at, M.coal);
  o.life[at] = 99;
  let open = 0;
  for (let n = 0; n < 20; n++) {
    const before = count(o, M.fire);
    o.step();
    if (count(o, M.fire) > before) open++;
  }
  assert.ok(open >= 7, `out in the open it sheds a flame on most steps (${open} of 20)`);
});

test('coal lights from heat where air reaches it, not sealed and not below 700 °C', () => {
  const open = (t: number) => {
    const w = new World(5, 4);
    for (let x = 0; x < 5; x++) w.set(3 * 5 + x, M.rock);
    w.set(2 * 5 + 2, M.coal, t);
    w.step();
    return w.life[12];
  };
  // The open air cools the lump before its rule reads it (about 120 °C).
  assert.ok(open(950) > 0, 'hot coal in the open starts glowing');
  assert.equal(open(700), 0, 'warm coal does not');
  const sealed = new World(3, 3);
  for (let i = 0; i < 9; i++) sealed.set(i, M.rock, 760);
  sealed.set(4, M.coal, 760);
  sealed.step();
  assert.equal(sealed.life[4], 0, 'sealed in rock it only chars');
});

test('coal under heavy pressure crumbles into crushed coal', () => {
  const w = onFloor(M.coal);
  holdPressure(w, 27, 6, 45);
  assert.equal(w.kind[27], M.crushedCoal);
});

test('platinum turns touching smoke into CO₂', () => {
  const w = chamber(4, 3);
  w.set(5, M.platinum, 900);
  let co2 = 0;
  for (let n = 0; n < 40 && !co2; n++) {
    if (w.kind[6] !== M.smoke) w.set(6, M.smoke, 80);
    w.step();
    co2 = count(w, M.co2);
  }
  assert.ok(co2 > 0);
});

// ---- Lifetimes -------------------------------------------------------------

test('a spark dies within its lifetime', () => {
  const w = chamber(5, 5);
  w.set(12, M.spark, 900);
  advance(w, 40);
  assert.equal(count(w, M.spark), 0);
});

test('plasma that was not noble gas burns out at the end of its life', () => {
  // Kept at full heat, so only its lifetime can end it.
  const w = chamber(5, 5);
  w.set(12, M.plasma);
  for (let n = 0; n < 250; n++) { for (let i = 0; i < 25; i++) if (w.kind[i] === M.plasma) w.temp[i] = 9000; w.step(); }
  assert.equal(count(w, M.plasma), 0);
});

// ---- Crystals and the dispenser -------------------------------------------

test('quartz dust regrows into crystal beside brine and open space', () => {
  const w = chamber(5, 3);
  w.set(6, M.brine);
  w.set(7, M.quartzDust);
  let grown = false;
  for (let n = 0; n < 200 && !grown; n++) { w.step(); grown = w.kind[7] === M.quartz; }
  assert.ok(grown, 'the dust became quartz');
});

test('the dispenser never latches walls or the insulator, only feed material', () => {
  const w = chamber(5, 4);
  w.set(1 * 5 + 1, M.insulator);
  w.set(1 * 5 + 2, M.cloner);
  w.step();
  assert.equal(w.meltProduct[7], 0, 'neither the wall nor the insulator was latched');
  w.set(2 * 5 + 2, M.sand);
  w.step();
  assert.equal(w.meltProduct[7], M.sand);
});

// ---- Movement --------------------------------------------------------------

test('a fast grain never flies through a diagonal corner of two solids', () => {
  const W = 4, H = 4, w = new World(W, H);
  w.set(1 * W + 2, M.rock); w.set(2 * W + 1, M.rock);
  w.set(1 * W + 1, M.sand);
  w.drift[1 * W + 1] = 3; w.fall[1 * W + 1] = 3;
  w.step();
  const grain = w.kind.indexOf(M.sand);
  assert.ok(grain % W < 2, `the grain stayed on its side of the corner (x=${grain % W})`);
});

test('a drop never slips through a diagonal corner of two solids', () => {
  const W = 3, H = 3;
  const w = new World(W, H);
  w.set(0, M.rock); w.set(2, M.rock); w.set(W + 1, M.rock);
  w.set(1, M.water);
  advance(w, 20);
  assert.equal(w.kind[1], M.water);
  assert.equal(count(w, M.water), 1);
});

test('water runs four cells sideways per step, oil only one', () => {
  for (const [liquid, reach] of [[M.water, 4], [M.oil, 1]] as const) {
    const W = 8, H = 2;
    const w = new World(W, H);
    for (let x = 0; x < W; x++) w.set(W + x, M.wall);
    w.set(0, liquid);
    w.step();
    assert.equal(w.kind.indexOf(liquid), reach, `${liquid} front after one step`);
  }
});

test('damp clay and snow pile up steeper than sand', () => {
  const height = (k: Material) => {
    // A big enough heap that one row of cohesion shows over the sand's slope.
    const W = 41, H = 40, w = new World(W, H);
    for (let x = 0; x < W; x++) w.set((H - 1) * W + x, M.wall);
    for (let n = 0; n < 240; n++) { if (!w.kind[20]) w.set(20, k); w.step(); }
    advance(w, 200);
    let top = H;
    for (let i = 0; i < W * (H - 1); i++) if (w.kind[i] === k) top = Math.min(top, (i / W) | 0);
    return H - 1 - top;
  };
  const sand = height(M.sand);
  assert.ok(height(M.clay) > sand, 'clay heap is taller than the sand heap');
  assert.ok(height(M.snow) > sand, 'snow heap is taller than the sand heap');
});

// ---- Heat ------------------------------------------------------------------

test('lava loses heat to the air slowly enough to keep running', () => {
  const W = 5, H = 4, w = new World(W, H);
  for (let x = 0; x < W; x++) w.set(3 * W + x, M.wall);
  w.set(2 * W + 2, M.lava, 1500);
  advance(w, 40);
  const lava = w.kind.indexOf(M.lava);
  assert.ok(lava >= 0 && w.temp[lava] > 1150, `still molten and hot after 1 s (${lava >= 0 ? w.temp[lava].toFixed(0) : 'frozen'})`);
});

test('salt dissolving into water mixes the two temperatures', () => {
  const w = chamber(4, 3);
  w.set(5, M.salt, 200);
  w.set(6, M.water, 20);
  w.step();
  const brine = w.kind.indexOf(M.brine);
  assert.ok(brine >= 0);
  assert.ok(w.temp[brine] > 30 && w.temp[brine] < 150, `between the two (${w.temp[brine].toFixed(1)})`);
});

test('a resting liquid presses on the solid set into its wall', () => {
  const W = 3, H = 40, w = new World(W, H);
  for (let y = 0; y < H; y++) { w.set(y * W, M.rock); w.set(y * W + 2, M.rock); }
  for (let y = 0; y < H - 1; y++) w.set(y * W + 1, M.water);
  w.set((H - 1) * W + 1, M.rock);
  const glass = (H - 5) * W + 2;
  w.set(glass, M.glass);
  advance(w, 2);
  assert.ok(w.columnLoad[glass] > .3, `the glass feels the head (${w.columnLoad[glass].toFixed(3)})`);
});

test('half-paid latent heat travels with a falling drop', () => {
  const W = 3, H = 6, w = new World(W, H);
  w.set(1, M.water, 100);
  w.latent[1] = 3;
  w.step();
  const drop = w.kind.indexOf(M.water);
  assert.notEqual(drop, 1, 'the drop fell');
  assert.ok(w.latent[drop] > 0, `the debt moved with it (${w.latent[drop].toFixed(2)})`);
  assert.equal(w.latent[1], 0, 'nothing stayed behind in the empty cell');
});

// ---- Electricity -----------------------------------------------------------

function charged(w: World, i: number, ticks: number) {
  for (let n = 0; n < ticks; n++) { w.step(); if (w.chargeUntil[i] > w.tick) return n + 1; }
  return -1;
}

test('the P→N junction passes a pulse one way only', () => {
  const line = (a: Material, b: Material) => {
    const w = new World(5, 1);
    w.set(0, M.battery); w.set(1, M.metal); w.set(2, a); w.set(3, b); w.set(4, M.metal);
    return charged(w, 4, 60);
  };
  assert.ok(line(M.pSilicon, M.nSilicon) > 0, 'P then N conducts');
  assert.equal(line(M.nSilicon, M.pSilicon), -1, 'N then P blocks');
});

test('a pulse crawls through brine three times slower than through metal', () => {
  const run = (k: Material) => {
    const W = 8, H = 3, w = new World(W, H);
    for (let x = 0; x < W; x++) { w.set(x, M.wall); w.set(2 * W + x, M.wall); }
    for (let x = 0; x < W; x++) w.set(W + x, k);
    w.brush(0, 1, 0, 'spark', M.empty);
    return charged(w, W + W - 1, 120);
  };
  const metal = run(M.metal), brine = run(M.brine);
  assert.ok(metal > 0 && brine > 0);
  assert.ok(brine >= metal * 2.5, `brine ${brine} ticks vs metal ${metal}`);
});

test('electrolysis gives two hydrogen cells for every oxygen cell', () => {
  const W = 10, H = 12, w = new World(W, H);
  for (let x = 0; x < W; x++) w.set((H - 1) * W + x, M.wall);
  for (let y = 0; y < H; y++) { w.set(y * W, M.wall); w.set(y * W + W - 1, M.wall); }
  w.set((H - 2) * W + 4, M.battery);
  w.set((H - 3) * W + 4, M.platinum);
  for (let y = 2; y < H - 1; y++) for (let x = 1; x < W - 1; x++) if (!w.kind[y * W + x]) w.set(y * W + x, M.water);
  advance(w, 18 * 12);
  const h = count(w, M.hydrogen), o = count(w, M.oxygen);
  assert.ok(o >= 2, `several oxygen cells formed (${o})`);
  assert.ok(Math.abs(h - 2 * o) <= 1, `H₂ ${h} : O₂ ${o}`);
});

// ---- Conservation in the demo chambers --------------------------------------

const WATER_FAMILY = [M.water, M.ice, M.steam, M.rime, M.fog, M.snow, M.brine, M.distilled, M.soda];

test('the water cycle chamber neither makes nor loses water in 10 s', () => {
  const w = new World(WORLD_WIDTH, WORLD_HEIGHT);
  loadScene(w, 'cycle');
  const water = () => WATER_FAMILY.reduce((n, k) => n + count(w, k), 0);
  const before = water();
  advance(w, 400);
  assert.equal(water(), before);
});

test('the electrolysis chamber turns water into gas cell for cell in 10 s', () => {
  const w = new World(WORLD_WIDTH, WORLD_HEIGHT);
  loadScene(w, 'electrolysis');
  const inventory = () => count(w, M.distilled) + count(w, M.hydrogen) + count(w, M.oxygen);
  const before = inventory();
  advance(w, 400);
  assert.ok(count(w, M.hydrogen) > 0, 'the plates split the water');
  // Every split cell of water became one cell of gas; only the float valves
  // add a drop now and then when a ripple bares the cell beside them.
  assert.ok(inventory() >= before, 'no water or gas vanished');
  assert.ok(inventory() - before < 30, `the float valves only top up (${inventory() - before})`);
});

test('a heavy grain splashing into water throws the surface up on both sides', () => {
  for (const gap of [4, 1]) { // a hit in free flight, and landing right on the surface
    const W = 9, H = 12, w = new World(W, H);
    for (let x = 0; x < W; x++) { w.set((H - 1) * W + x, M.wall); for (let y = 8; y < H - 1; y++) w.set(y * W + x, M.water); }
    const grain = (8 - gap) * W + 4;
    w.set(grain, M.gravel);
    w.fall[grain] = 5;
    w.step();
    const thrown = [3, 5].filter(x => w.fall[8 * W + x] < -1 || w.fall[7 * W + x] < -1);
    assert.equal(thrown.length, 2, `gap ${gap}: both neighbours of the impact were thrown up`);
  }
});

// ---- Water family after TPT -------------------------------------------------

test('gases layer by their real weight against air: oxygen and fog sink a little, nitrogen rises a little', () => {
  assert.equal(materials[M.oxygen].density, 1.1);
  assert.equal(materials[M.fog].density, 1.03);
  assert.equal(materials[M.nitrogen].density, 0.97);
  assert.equal(materials[M.soda].density, materials[M.water].density, 'soda water weighs what water does (TPT CBNW)');
  assert.equal(materials[M.dryIce].conduct, 0.03, 'dry ice barely conducts (TPT DRIC 2)');
  assert.equal(materials[M.hydrogen].conduct, 0.3, 'hydrogen conducts heat well (TPT H2 251)');
  // Oxygen released mid-air drifts down, not up.
  const w = new World(20, 40);
  const at = 20 * 20 + 10;
  w.set(at, M.oxygen);
  advance(w, 120);
  const row = Math.floor(w.kind.indexOf(M.oxygen) / 20);
  assert.ok(row >= 20, `oxygen does not climb (row ${row}, from 20)`);
});

test('steam frosts into rime just below 0 °C', () => {
  const w = new World(5, 5);
  w.air.heat.fill(-2);
  w.set(12, M.steam, -2);
  let rime = false;
  for (let n = 0; n < 40 && !rime; n++) { w.temp[w.kind.indexOf(M.steam) >= 0 ? w.kind.indexOf(M.steam) : 12] = -2; w.step(); rime = w.kind.includes(M.rime); }
  assert.ok(rime, 'at −2 °C the vapour deposits');
});

test('brine boils near 110 °C, not at water\'s 100', () => {
  const w = new World(2, 1);
  w.set(0, M.brine, 106);
  for (let n = 0; n < 20; n++) { const b = w.kind.indexOf(M.brine); w.temp[b >= 0 ? b : 0] = 106; w.step(); }
  assert.equal(count(w, M.steam), 0, 'held at 106 °C it does not boil');
});

test('salt melts ice below zero into brine and is used up; brine melts ice into fresh water', () => {
  const held = (a: Material, b: Material) => {
    const w = new World(2, 1);
    w.set(0, a, -10); w.set(1, b, -10);
    w.air.heat.fill(-10);
    for (let n = 0; n < 200; n++) { w.temp[0] = Math.max(w.temp[0], -10); w.temp[1] = Math.max(w.temp[1], -10); w.step(); }
    return [w.kind[0], w.kind[1]];
  };
  assert.deepEqual(held(M.ice, M.salt), [M.brine, M.empty], 'at −10 °C the salt melts the ice and goes into it');
  assert.deepEqual(held(M.ice, M.brine), [M.water, M.brine], 'brine melts the ice beside it; the salt stays in the brine');
  assert.deepEqual(held(M.snow, M.brine), [M.water, M.brine], 'and the snow');
});

test('ice crushes into snow under sustained pressure, and the snow remembers what water it was', () => {
  const w = onFloor(M.ice, -30); // frozen brine holds only below −21 °C
  w.meltProduct[27] = M.brine;
  w.air.heat.fill(-30);
  holdPressure(w, 27, 1, 3);
  assert.equal(w.kind[27], M.snow, 'TPT ICEI gives way past 0.8');
  assert.equal(w.meltProduct[27], M.brine, 'frozen brine crushes into brine snow');
  const calm = onFloor(M.ice, -10);
  holdPressure(calm, 27, .5, 3);
  assert.equal(calm.kind[27], M.ice, 'light pressure does not');
});

test('brine and fresh water mix slowly, salt counted; distilled water beside water is spoiled', () => {
  const pair = (a: Material, b: Material, steps: number) => {
    const w = new World(2, 1);
    w.set(0, a); w.set(1, b);
    let flips = 0, last = w.kind[0];
    for (let n = 0; n < steps; n++) {
      w.step();
      if (w.kind[0] !== last) { flips++; last = w.kind[0]; }
      assert.equal(count(w, M.brine) + count(w, M.salt), a === M.brine || b === M.brine ? 1 : 0, 'no salt made or lost');
    }
    return { flips, kinds: [w.kind[0], w.kind[1]] };
  };
  assert.ok(pair(M.brine, M.water, 12000).flips >= 1, 'the salt wanders into the fresh water');
  assert.ok(pair(M.brine, M.distilled, 12000).flips >= 1, 'and into distilled water');
  assert.deepEqual(pair(M.distilled, M.water, 600).kinds, [M.water, M.water], 'tap water spoils distilled water (TPT 1 in 100)');
});

test('the vapour boiled off brine condenses as distilled water', () => {
  const w = new World(1, 4);
  w.set(3, M.brine, 140);
  let steam = -1;
  for (let n = 0; n < 40 && steam < 0; n++) { w.temp[w.kind.indexOf(M.brine) >= 0 ? w.kind.indexOf(M.brine) : 3] = 140; w.step(); steam = w.kind.indexOf(M.steam); }
  assert.ok(steam >= 0, 'the brine boils');
  assert.equal(w.meltProduct[steam], M.distilled, 'its vapour carries no salt');
});

test('brine kills a plant beside it long before thirst would', () => {
  const pot = (liquid: Material) => {
    const w = new World(2, 1);
    w.set(0, M.plant); w.set(1, liquid);
    advance(w, 150);
    return w.kind[0];
  };
  assert.equal(pot(M.brine), M.wood, 'salted, it dies (TPT SLTW kills PLNT 1 in 40)');
  assert.equal(pot(M.empty), M.plant, 'dry, it still lives on its reserve');
});

test('running water wears rock into sand and gravel; still water does not', () => {
  const stream = (speed: number) => {
    const w = new World(3, 1);
    w.set(0, M.rock); w.set(1, M.water); w.set(2, M.wall);
    for (let n = 0; n < 6000 && w.kind[0] === M.rock; n++) { w.drift[1] = speed; w.residual[1] = 0; w.step(); }
    return w.kind[0];
  };
  const worn = stream(.8);
  assert.ok(worn === M.sand || worn === M.gravel, 'TPT: moving water erodes rock, 1 in 1000 a step');
  assert.equal(stream(0), M.rock, 'standing water leaves it');
});

// ---- Electricity and light after TPT ------------------------------------------

test('insulated wire and both thermistors melt at 1687 K and set back into themselves', () => {
  for (const k of [M.wire, M.ntc, M.ptc] as const) {
    const w = new World(3, 3);
    for (let i = 0; i < 9; i++) w.set(i, M.rock, 1500);
    w.set(4, k, 1500);
    advance(w, 4);
    assert.equal(w.kind[4], M.lava, `${materials[k].name} melts at 1500 °C`);
    assert.equal(w.meltProduct[4], k);
    for (let i = 0; i < 9; i++) if (i !== 4) w.temp[i] = 20;
    advance(w, 300);
    assert.equal(w.kind[4], k, `and sets back into ${materials[k].name}`);
  }
});

test('quartz carries a pulse only when colder than −100 °C', () => {
  const line = (t: number) => {
    const w = new World(6, 1);
    w.set(0, M.battery, t); w.set(1, M.metal, t); w.set(2, M.quartz, t); w.set(3, M.quartz, t); w.set(4, M.metal, t); w.set(5, M.wall);
    w.air.heat.fill(t);
    let far = false;
    for (let n = 0; n < 60; n++) { w.step(); if (w.chargeUntil[4] > w.tick) far = true; }
    return far;
  };
  assert.equal(line(-150), true, 'TPT QRTZ conducts below 173 K');
  assert.equal(line(20), false, 'at room heat it insulates');
});

test('light passes a bed of glass shards or quartz dust', () => {
  for (const bed of [M.shards, M.quartzDust] as const) {
    const W = 9, w = new World(W, 10);
    const at = (x: number, y: number) => y * W + x;
    w.set(at(4, 1), M.battery);
    w.set(at(4, 2), M.lamp);
    for (const y of [5, 6]) { w.set(at(3, y), M.glass); w.set(at(5, y), M.glass); w.set(at(4, y), bed); }
    w.set(at(4, 7), M.photocell);
    let caught = 0;
    for (let n = 0; n < 60; n++) { w.step(); if (w.light.hit[at(4, 7)]) caught++; }
    assert.ok(caught > 0, `the beam crosses ${materials[bed].name} (TPT: broken glass and powdered quartz pass photons)`);
  }
});

test('gold, platinum and cool silicon take a pulse across a three-cell gap', () => {
  const gap = (k: Material, t = 20) => {
    const w = new World(10, 1);
    w.set(0, M.battery); w.set(1, M.metal); w.set(2, M.metal);
    w.set(6, k, t); // cells 3, 4, 5 are empty: four cells from the last metal
    w.air.heat.fill(t);
    let live = false;
    for (let n = 0; n < 60; n++) { w.step(); if (w.chargeUntil[6] > w.tick) live = true; }
    return live;
  };
  for (const k of [M.gold, M.platinum, M.silicon] as const) assert.equal(gap(k), true, `${materials[k].name} picks up the pulse (TPT GOLD/PTNM)`);
  assert.equal(gap(M.silicon, 150), false, 'hot silicon does not');
  assert.equal(gap(M.metal), false, 'plain metal does not');
});

test('a glowing neon tube carries the pulse on into the metal beyond it', () => {
  const W = 9, w = new World(W, 3);
  for (let x = 0; x < W; x++) { w.set(x, M.glass); w.set(2 * W + x, M.glass); }
  w.set(W, M.battery); w.set(W + 1, M.metal);
  for (let x = 2; x < 6; x++) w.set(W + x, M.nobleGas);
  w.set(W + 6, M.metal); w.set(W + 7, M.metal); w.set(W + 8, M.glass);
  let far = false;
  for (let n = 0; n < 80; n++) { w.step(); if (w.chargeUntil[W + 7] > w.tick) far = true; }
  assert.ok(far, 'metal | neon | metal closes the circuit (TPT: ionised gas conducts)');
});

test('a bare metal line hops a one-cell insulated wire that crosses it', () => {
  const W = 7, w = new World(W, 3);
  w.set(W, M.battery); w.set(W + 1, M.metal); w.set(W + 2, M.metal);
  for (let y = 0; y < 3; y++) w.set(y * W + 3, M.wire); // a wire runs across the metal line
  w.set(W + 4, M.metal); w.set(W + 5, M.metal);
  let far = false, wire = false;
  for (let n = 0; n < 60; n++) { w.step(); if (w.chargeUntil[W + 5] > w.tick) far = true; if (w.chargeUntil[3] > w.tick) wire = true; }
  assert.ok(far, 'the metal beyond the crossing is live');
  assert.equal(wire, false, 'and the crossing wire stays dead: no short');
});

test('platinum joins hydrogen and oxygen into distilled water, and makes oil of hot pressed steam and coal', () => {
  const cell = new World(3, 1);
  cell.set(0, M.hydrogen); cell.set(1, M.platinum); cell.set(2, M.oxygen);
  cell.step();
  assert.deepEqual([cell.kind[0], cell.kind[2]], [M.distilled, M.distilled], 'TPT PTNM + H2 + O2 → 2 DSTW');
  const press = (p: number) => {
    const w = new World(3, 1);
    w.set(0, M.steam, 300); w.set(1, M.platinum, 300); w.set(2, M.crushedCoal, 300);
    w.air.heat.fill(300);
    w.configure({ air: 'frozen' }); // the pressure stays as set
    w.air.pressure.fill(p);
    w.step();
    return w.kind[2];
  };
  assert.equal(press(8), M.oil, 'past 200 °C and pressure 7 the coal turns to oil');
  assert.equal(press(0), M.crushedCoal, 'unpressed it does not');
});

test('molten silicon and molten salt make molten lithium', () => {
  const W = 3, H = 6, w = new World(W, H);
  for (let y = 0; y < H; y++) { w.set(y * W, M.wall); w.set(y * W + 2, M.wall); }
  for (let x = 0; x < W; x++) { w.set(x, M.wall); w.set((H - 1) * W + x, M.wall); }
  for (let y = 1; y < H - 1; y++) { w.set(y * W + 1, M.lava, 3500); w.meltProduct[y * W + 1] = y === H - 2 ? M.silicon : M.salt; }
  let lithium = false;
  for (let n = 0; n < 4000 && !lithium; n++) {
    for (let i = 0; i < w.kind.length; i++) if (w.kind[i] === M.lava) w.temp[i] = 3500;
    w.step();
    lithium = [...w.meltProduct].some((m, i) => w.kind[i] === M.lava && m === M.lithium);
  }
  assert.ok(lithium, 'TPT LAVA(SLCN) + LAVA(SALT) → LAVA(LITH)');
});

test('powered iron splits water now and then; iron rusts at once in liquid oxygen, sooner in oxygen', () => {
  const W = 6, w = new World(W, 3);
  for (let x = 0; x < W; x++) { w.set(x, M.glass); w.set(2 * W + x, M.glass); }
  w.set(W, M.battery); w.set(W + 1, M.metal); w.set(W + 2, M.iron);
  for (let x = 3; x < W; x++) w.set(W + x, M.distilled); // distilled, so the pulse stops at the iron
  advance(w, 18 * 40);
  assert.ok(count(w, M.hydrogen) + count(w, M.oxygen) > 0, 'TPT: sparked iron electrolyses water');
  const rusts = (gas: Material, steps: number) => {
    const r = new World(2, 1);
    r.set(0, M.iron); r.set(1, gas, gas === M.liquidOxygen ? -190 : 20);
    r.air.heat.fill(gas === M.liquidOxygen ? -190 : 20);
    for (let n = 0; n < steps && r.kind[0] === M.iron; n++) r.step();
    return r.kind[0] === M.rust;
  };
  assert.equal(rusts(M.liquidOxygen, 1), true, 'liquid oxygen rusts it on the spot');
  assert.equal(rusts(M.oxygen, 1500), true, 'oxygen rusts it within seconds');
});

test('a powered tungsten filament heats up, and flash-melts in oxygen once white-hot', () => {
  const W = 6, w = new World(W, 3);
  for (let x = 0; x < W; x++) { w.set(x, M.wall); w.set(2 * W + x, M.wall); }
  w.set(W, M.battery); w.set(W + 1, M.metal); w.set(W + 2, M.tungsten); w.set(W + 3, M.metal); w.set(W + 4, M.wall);
  let peak = -Infinity;
  for (let n = 0; n < 18 * 20; n++) { w.step(); peak = Math.max(peak, w.temp[W + 2]); }
  assert.ok(peak > 300, `twenty pulses heat the filament well past a plain wire (${peak.toFixed(0)} °C)`);
  const burn = new World(2, 1);
  burn.set(0, M.tungsten, 2300); burn.set(1, M.oxygen, 2300);
  burn.air.heat.fill(2300);
  burn.step();
  assert.equal(burn.kind[0], M.lava, 'TPT TUNG: past 2400 K beside oxygen it flash-melts');
  assert.equal(burn.meltProduct[0], M.tungsten);
  const sealed = new World(1, 1);
  sealed.set(0, M.tungsten, 2300);
  sealed.air.heat.fill(2300);
  sealed.step();
  assert.equal(sealed.kind[0], M.tungsten, 'without oxygen it holds');
});

test('hydrogen past 2000 °C under heavy pressure fuses into noble gas with a flash of heat', () => {
  const fuse = (p: number) => {
    const w = new World(5, 5);
    for (let i = 0; i < 25; i++) w.set(i, M.wall);
    for (let y = 1; y < 4; y++) for (let x = 1; x < 4; x++) w.set(y * 5 + x, M.hydrogen, 2500);
    w.air.heat.fill(2500);
    w.configure({ air: 'frozen' }); // the pressure stays as set
    let hottest = -Infinity;
    for (let n = 0; n < 20; n++) {
      w.air.pressure.fill(p); w.step();
      for (let i = 0; i < 25; i++) if (w.kind[i] === M.nobleGas) hottest = Math.max(hottest, w.temp[i]);
    }
    return { noble: count(w, M.nobleGas), hottest };
  };
  const hot = fuse(10);
  assert.equal(hot.noble, 9, `pressed past 8 it all fuses (TPT H2: past 2273 K and heavy pressure): ${hot.noble} of 9`);
  assert.ok(hot.hottest > 3000, `each fusion flashes the gas hotter (${hot.hottest.toFixed(0)} °C)`);
  assert.equal(fuse(2).noble, 0, 'lightly pressed it does not');
});

test('a 45° staircase of metal turns a beam through a right angle', () => {
  const W = 20, H = 16, y = 4, w = new World(W, H);
  const at = (x: number, yy: number) => yy * W + x;
  w.set(at(2, y), M.battery);
  w.set(at(3, y), M.lamp);
  for (let d = -3; d <= 3; d++) w.set(at(10 + d, y + d), M.metal); // a one-cell diagonal mirror
  w.set(at(9, y + 6), M.photocell);
  let caught = 0;
  for (let n = 0; n < 60; n++) { w.step(); if (w.light.hit[at(9, y + 6)]) caught++; }
  assert.ok(caught > 0, 'the beam is turned down onto the photocell (TPT estimates the surface normal)');
  // A flat wall of metal, three cells thick, reflects the lamp's fan as a
  // plain mirror: the light stays symmetric about the lamp's row.
  const flat = new World(W, H);
  flat.set(at(2, y), M.battery);
  flat.set(at(3, y), M.lamp);
  for (let yy = 0; yy < H; yy++) for (let x = 12; x < 15; x++) flat.set(at(x, yy), M.metal);
  const lit = new Uint16Array(W * H);
  for (let n = 0; n < 60; n++) { flat.step(); for (let i = 0; i < W * H; i++) if (flat.light.bands[i]) lit[i]++; }
  let asymmetric = 0;
  for (let x = 4; x < 12; x++) for (let d = 1; d <= 4; d++) if (Boolean(lit[at(x, y - d)]) !== Boolean(lit[at(x, y + d)])) asymmetric++;
  assert.equal(asymmetric, 0, 'the flat mirror keeps the fan symmetric');
});

// ---- Minerals and organics after TPT ------------------------------------------

test('seeds, freeze powder and yeast weigh what TPT gives them', () => {
  assert.equal(materials[M.seed].density, 4.5, 'a seed sinks in water (TPT SEED)');
  assert.equal(materials[M.freezePowder].density, 4.5);
  assert.equal(materials[M.yeast].density, 5.5);
});

test('lava painted on its own sets as gravel; pressed hard it sets as rock; rock melt in a vacuum as gravel', () => {
  const cool = (product: Material, p: number) => {
    const w = new World(3, 3);
    for (let i = 0; i < 9; i++) w.set(i, M.rock, 300);
    w.set(4, M.lava, 900);
    w.meltProduct[4] = product;
    w.configure({ air: 'frozen' }); // the pressure stays as set
    for (let n = 0; n < 400 && w.kind[4] === M.lava; n++) { w.air.pressure.fill(p); w.step(); }
    return w.kind[4];
  };
  assert.equal(cool(M.empty, 0), M.gravel, 'TPT: lava without a source sets as stone');
  assert.equal(cool(M.empty, 9), M.rock, 'pressed past 8 it sets as rock');
  assert.equal(cool(M.rock, -10), M.gravel, 'rock melt in a deep vacuum sets as gravel');
  assert.equal(cool(M.rock, 0), M.rock);
});

test('rock crushes into gravel under the heaviest pressure; cement melts at 850 °C', () => {
  const w = onFloor(M.rock);
  holdPressure(w, 27, 11, 90);
  assert.equal(w.kind[27], M.gravel, 'TPT ROCK gives way to its top pressure, held');
  const shock = onFloor(M.rock);
  holdPressure(shock, 27, 12, 30);
  assert.equal(shock.kind[27], M.rock, 'a passing blast does not crack it');
  const calm = onFloor(M.rock);
  holdPressure(calm, 27, 8, 90);
  assert.equal(calm.kind[27], M.rock);
  const kiln = new World(3, 3);
  for (let i = 0; i < 9; i++) kiln.set(i, M.rock, 900);
  kiln.set(4, M.cement, 900);
  advance(kiln, 4);
  assert.equal(kiln.kind[4], M.lava, 'cement melts like TPT CNCT at 1123 K');
  assert.equal(kiln.meltProduct[4], M.cement);
});

test('fresh rust creeps into the iron it touches, then slowly crumbles into filings', () => {
  // An iron plate, its corner touched by liquid oxygen, which rusts it at
  // once. How far a patch creeps varies, so sum six plates.
  const W = 8;
  let crept = 0, filings = 0, iron = Infinity;
  for (let seed = 1; seed <= 6; seed++) {
    const w = new World(W, W);
    w.reset(seed);
    for (let i = 0; i < W * W; i++) w.set(i, M.iron);
    w.set(0, M.liquidOxygen, -190);
    w.step();
    w.set(0, M.wall);
    let patch = 0;
    for (let n = 0; n < 600; n++) { w.step(); patch = Math.max(patch, count(w, M.rust) + count(w, M.filings)); }
    crept += patch;
    iron = Math.min(iron, count(w, M.iron));
    advance(w, 4000);
    filings += count(w, M.filings);
  }
  assert.ok(crept >= 15, `patches of rust spread over the plates (${crept} cells in six)`);
  assert.ok(iron > W * W / 2, 'but each runs out long before eating its plate');
  assert.ok(filings > 0, 'spent rust crumbles into filings');
  const painted = new World(2, 1);
  painted.set(0, M.rust); painted.set(1, M.iron);
  advance(painted, 2000);
  assert.deepEqual([painted.kind[0], painted.kind[1]], [M.rust, M.iron], 'painted rust neither spreads nor crumbles');
});

test('antipowder falls up through a layer of gas and drifts against the wind', () => {
  const W = 5, H = 20, w = new World(W, H);
  for (let y = 0; y < 6; y++) for (let x = 0; x < W; x++) w.set(y * W + x, M.hydrogen);
  w.set(15 * W + 2, M.antiPowder);
  advance(w, 120);
  const row = Math.floor(w.kind.indexOf(M.antiPowder) / W);
  assert.ok(row < 3, `it rose through even the lightest gas to the ceiling (row ${row})`);
  const gust = (k: Material, y: number) => {
    const g = new World(40, 10);
    g.set(y * 40 + 20, k);
    for (let n = 0; n < 40; n++) { g.air.u.fill(.6); g.step(); }
    return g.kind.indexOf(k) % 40;
  };
  assert.ok(gust(M.sand, 9) > 20, 'sand on the floor goes with the wind');
  assert.ok(gust(M.antiPowder, 0) < 20, 'antipowder on the ceiling goes against it (TPT ANAR, advection −0.7)');
});

test('plants pass water down a chain, so a plant far from the water lives on', () => {
  const W = 7, w = new World(W, 1);
  for (let x = 1; x < W; x++) w.set(x, M.plant);
  for (let n = 0; n < 500; n++) { if (w.kind[0] !== M.water) w.set(0, M.water); w.step(); }
  for (let x = 1; x < W; x++) assert.equal(w.kind[x], M.plant, `the plant ${x} cells from the water still lives`);
  const cut = new World(3, 1);
  cut.set(0, M.plant); cut.set(1, M.plant);
  advance(cut, 400);
  assert.equal(cut.kind[0], M.wood, 'a chain with no water still dries out');
});

test('a vine climbs a dotted trellis: wood at a diagonal counts', () => {
  const W = 14, w = new World(W, 14);
  for (let k = 2; k <= 10; k += 2) w.set(k * W + k, M.wood);
  w.set(2 * W + 3, M.vine);
  advance(w, 2000);
  assert.ok(count(w, M.vine) >= 4, `the vine followed the dots (${count(w, M.vine)} cells)`);
});

test('freeze powder ice keeps cooling and freezes the water around it; warm or pressed powder gives out', () => {
  const W = 15, w = new World(W, W);
  for (let i = 0; i < W * W; i++) w.set(i, M.water, 5);
  w.air.heat.fill(5);
  w.set(7 * W + 7, M.freezePowder);
  let coldest = Infinity;
  for (let n = 0; n < 200; n++) { w.step(); for (let i = 0; i < W * W; i++) if (w.kind[i] === M.ice) coldest = Math.min(coldest, w.temp[i]); }
  assert.ok(count(w, M.ice) > 12, `the frost runs on through the water (TPT FRZW): ${count(w, M.ice)} cells of ice from a grain worth 8`);
  assert.ok(coldest < -60, `and its ice keeps getting colder (${coldest.toFixed(0)} °C)`);
  const warm = new World(3, 3);
  warm.set(4, M.freezePowder, 30);
  warm.air.heat.fill(30);
  advance(warm, 30);
  assert.equal(count(warm, M.freezePowder), 0, 'above 0 °C it loses its cold and gives out');
  const pressed = new World(3, 3);
  pressed.set(4, M.freezePowder);
  pressed.configure({ air: 'frozen' }); // the pressure stays as set
  for (let n = 0; n < 2; n++) { pressed.air.pressure.fill(2); pressed.step(); }
  assert.equal(count(pressed, M.freezePowder), 0, 'pressed past 1.8 it crushes into snow (TPT FRZZ)');
});

// ---- Components after TPT --------------------------------------------------------

test('a force emitter pushes as hard as its housing is warm, and passes no pulse on', () => {
  const shove = (t: number) => {
    const w = new World(20, 3);
    w.set(20 + 2, M.forceEmitter, t);
    w.set(20 + 6, M.sand);
    w.brush(2, 1, 0, 'spark', M.empty); // the brush fires it to the right
    return w.drift[20 + 6];
  };
  assert.ok(shove(100) > shove(20) * 2.5, `a 100 °C housing pushes harder than a 20 °C one (${shove(100).toFixed(2)} vs ${shove(20).toFixed(2)}; TPT FRAY: °C / 10)`);
  assert.ok(shove(-40) < 0, 'a cold one pulls');
  const relay = new World(5, 1);
  relay.set(0, M.battery); relay.set(1, M.forceEmitter); relay.set(2, M.metal);
  let metal = false;
  for (let n = 0; n < 60; n++) { relay.step(); if (relay.chargeUntil[2] > relay.tick) metal = true; }
  assert.equal(metal, false, 'the emitter takes the pulse and keeps it (TPT FRAY conducts nothing)');
});

test('a gas keeps part of a push up or down for a few steps', () => {
  const w = new World(9, 30);
  const at = 20 * 9 + 4;
  w.set(at, M.nitrogen);
  w.fall[at] = -4;
  advance(w, 3);
  const row = Math.floor(w.kind.indexOf(M.nitrogen) / 9);
  assert.ok(row <= 16, `pushed up, it rises well before the push fades (row ${row}, from 20)`);
});

test('a temperature sensor reads the matter around it, not its own wiring or its own air', () => {
  const fires = (setup: (w: World) => void, threshold: number, below: boolean, airHeat = 20) => {
    const w = new World(5, 5);
    w.set(12, M.tempSensor, threshold);
    if (below) w.content[12] = 1;
    setup(w);
    w.air.heat.fill(airHeat);
    // Every rock cell is held at the heat it was laid with.
    const held = [...w.kind].map((k, j) => k === M.rock ? w.temp[j] : NaN);
    let fired = 0;
    for (let n = 0; n < 40; n++) {
      held.forEach((t, j) => { if (!Number.isNaN(t)) w.temp[j] = t; });
      w.step(); w.temp[12] = threshold;
      if (w.chargeUntil[12] > w.tick) fired++;
    }
    return fired;
  };
  // Below 100 °C mode beside 150 °C rock, with an insulated wire on its other side.
  const wired = fires(w => { w.set(11, M.rock, 150); w.set(13, M.wire); w.set(7, M.wall); w.set(17, M.wall); }, 100, true);
  assert.equal(wired, 0, 'the wire it feeds is not a sample');
  // Above 50 °C mode wrapped in −28 °C rock, its own air block hot.
  const iced = fires(w => { for (const j of [7, 11, 13, 17]) w.set(j, M.rock, -28); }, 50, false, 200);
  assert.equal(iced, 0, 'with matter all round it reads the matter, not its own air');
});

test('the dispenser latches diagonally, clones every second step into any open neighbour, and keeps what a melt is made of', () => {
  const W = 9, w = new World(W, W);
  const cl = 4 * W + 4;
  w.set(cl, M.cloner);
  w.set(3 * W + 3, M.lava, 1500); w.meltProduct[3 * W + 3] = M.gold; // molten gold at a corner only
  w.step();
  assert.equal(w.meltProduct[cl], M.lava, 'TPT CLNE latches from all eight neighbours');
  w.set(3 * W + 3, M.empty);
  for (let i = 0; i < W * W; i++) if (w.kind[i] === M.lava) w.set(i, M.empty);
  let made = 0;
  for (let n = 0; n < 12; n++) {
    w.step();
    for (let i = 0; i < W * W; i++) if (w.kind[i] === M.lava) { made++; assert.equal(w.meltProduct[i], M.gold, 'a clone of molten gold is molten gold'); w.set(i, M.empty); }
  }
  assert.ok(made >= 5, `it dispenses every second step (${made} in 12)`);
});
