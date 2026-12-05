import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world.ts';
import { Light } from '../src/optics.ts';
import { M, materials, type Material } from '../src/materials.ts';

function advance(w: World, steps: number) {
  for (let n = 0; n < steps; n++) w.step();
}
const count = (w: World, k: number) => w.kind.reduce((sum, cell) => sum + Number(k === cell), 0);

test('every stable material ID has a definition and fits in a cell', () => {
  assert.deepEqual(
    Object.values(M),
    Array.from({ length: materials.length }, (_, n) => n),
  );
  assert(materials.length <= 256);
});

test('clay consumes water, stiffens under a water column and fires into brick and vapour', () => {
  const w = new World(1, 65);
  w.set(64, M.clay);
  w.set(63, M.water);
  advance(w, 2);
  assert.equal(w.kind[64], M.paste);
  assert.equal(w.count, 1);
  for (let i = 0; i < 64; i++) w.set(i, M.water);
  advance(w, 2);
  assert(w.pressureAt(64) > 0.65);
  assert.equal(w.kind[64], M.pressedPaste);
  // The fixed shelf carries the column above it.
  w.set(63, M.rock);
  advance(w, 2);
  assert.equal(w.kind[64], M.paste);
  w.set(63, M.empty);
  w.temp[64] = 630;
  w.step();
  assert.equal(w.kind[64], M.brick);
  assert.equal(count(w, M.steam), 1);
});

test('wax stores latent heat, pays it back on partial cooling and freezes after melting', () => {
  // TPT's WAX melts at 46 °C and its melt sets at 45 °C.
  const w = new World(1, 1);
  w.set(0, M.wax, 53);
  w.air.heat[0] = 46;
  w.step();
  assert.equal(w.kind[0], M.wax);
  assert.equal(w.temp[0], 46);
  assert(w.latent[0] > 6 && w.latent[0] < 8);
  w.temp[0] = 43;
  w.step();
  assert.equal(w.temp[0], 46);
  assert(w.latent[0] > 3 && w.latent[0] < 5);
  w.temp[0] = 73;
  w.step();
  assert.equal(w.kind[0], M.meltedWax);
  w.temp[0] = 10;
  w.step();
  assert.equal(w.kind[0], M.wax);
  assert(w.temp[0] > 10);
});

test('molten wax in the open waits for 400 °C before it catches', () => {
  // The air and the floor share the heat, so nothing cools the melt.
  const hot = (t: number) => {
    const w = new World(5, 4);
    for (let x = 0; x < 5; x++) w.set(3 * 5 + x, M.rock, t);
    w.set(2 * 5 + 2, M.meltedWax, t);
    w.air.heat.fill(t);
    w.step();
    return w.kind.includes(M.fire);
  };
  assert.equal(hot(380), false, 'at 380 °C it only steams');
  assert.equal(hot(430), true, 'past 400 °C it burns');
});

test('a pool of liquid oxygen goes up in one front at the touch of a flame', () => {
  // TPT's LO2 (Flammable 5000) burns at once; it does not wait to boil.
  const W = 10, H = 10, w = new World(W, H);
  for (let x = 0; x < W; x++) w.set((H - 1) * W + x, M.wall);
  for (let x = 2; x < 8; x++) w.set((H - 2) * W + x, M.liquidOxygen);
  w.set((H - 3) * W + 5, M.fire);
  w.life[(H - 3) * W + 5] = 100;
  let fire = 0;
  for (let n = 0; n < 12; n++) { w.step(); fire = Math.max(fire, count(w, M.fire)); }
  assert.equal(count(w, M.liquidOxygen), 0, 'the whole pool burned');
  assert.ok(fire >= 4, `as a flash of flame (${fire} cells at once)`);
  // The reach does not pass a vessel wall: a flame two cells off, behind glass.
  const flask = new World(7, 5);
  for (let y = 1; y < 4; y++) for (let x = 1; x < 4; x++) flask.set(y * 7 + x, M.glass, -200); // a chilled flask
  flask.set(2 * 7 + 2, M.liquidOxygen, -200);
  flask.air.heat.fill(-200);
  for (const j of [1 * 7 + 4, 3 * 7 + 4, 2 * 7 + 5]) flask.set(j, M.wall); // the flame is held in place
  flask.set(2 * 7 + 4, M.fire);
  flask.life[2 * 7 + 4] = 100;
  flask.step();
  assert.equal(flask.kind[2 * 7 + 2], M.liquidOxygen, 'the flame outside the glass does not reach the liquid oxygen');
});

test('cryogenic nitrogen has three phases and vaporization creates pressure', () => {
  const w = new World(1, 1);
  w.set(0, M.solidNitrogen, -192);
  w.step();
  assert.equal(w.kind[0], M.liquidNitrogen);
  w.temp[0] = -140;
  w.step();
  assert.equal(w.kind[0], M.nitrogen);
  assert(w.pressureAt(0) > 0);
  for (let n = 0; n < 8; n++) {
    w.brush(0, 0, 0, 'cool', M.sand);
    w.step();
  }
  assert.equal(w.kind[0], M.solidNitrogen);
});

test('CO₂ sinks, sublimes from dry ice, and carbonates then leaves water', () => {
  const column = new World(1, 12);
  column.set(0, M.co2);
  advance(column, 20);
  assert.equal(column.kind[11], M.co2);
  const ice = new World(1, 1);
  ice.set(0, M.dryIce, -10);
  ice.step();
  assert.equal(ice.kind[0], M.co2);
  const w = new World(1, 2);
  w.set(0, M.co2);
  w.set(1, M.water);
  for (let n = 0; n < 400 && !w.kind.includes(M.soda); n++) w.step();
  assert.equal(w.count, 1);
  assert.equal(count(w, M.soda), 1);
  w.temp[w.kind.indexOf(M.soda)] = 80;
  w.step();
  assert.equal(count(w, M.co2), 1);
  assert.equal(count(w, M.water), 1);
});

test('soda water sealed with no room to degas boils into steam like water', () => {
  const w = new World(1, 1);
  w.set(0, M.soda, 150);
  for (let n = 0; n < 20 && w.kind[0] === M.soda; n++) { w.temp[0] = Math.max(w.temp[0], 150); w.step(); }
  assert.equal(w.kind[0], M.steam, 'it boils (TPT CBNW → WTRV)');
});

test('a grain dropped into soda water sets the whole glass fizzing', () => {
  const glass = (grain: boolean) => {
    const W = 9, H = 16, w = new World(W, H);
    for (let y = 2; y < H; y++) { w.set(y * W + 1, M.glass); w.set(y * W + 7, M.glass); }
    for (let x = 1; x < 8; x++) w.set((H - 1) * W + x, M.glass);
    for (let y = 5; y < H - 1; y++) for (let x = 2; x < 7; x++) w.set(y * W + x, M.soda);
    if (grain) w.set(4 * W + 4, M.sand);
    let co2 = 0;
    for (let n = 0; n < 120; n++) { w.step(); co2 = Math.max(co2, count(w, M.co2)); }
    return 50 - count(w, M.soda);
  };
  const still = glass(false), fizzed = glass(true);
  assert.ok(still <= 10, `left alone it degasses slowly (${still} of 50 cells)`);
  assert.ok(fizzed >= 25, `a grain of sand sets it off (${fizzed} of 50 cells gave up their CO₂)`);
});

test('a connected porous bed exchanges water, leaves solute behind and releases water on compression', () => {
  const w = new World(5, 1);
  w.set(0, M.brine);
  w.set(1, M.sponge);
  w.set(2, M.sponge);
  w.set(3, M.sponge);
  w.set(4, M.rock);
  advance(w, 4);
  assert.equal(w.kind[0], M.salt);
  assert.equal(w.content[1], 1);
  for (let n = 0; n < 7; n++) {
    w.set(0, M.water);
    for (let wait = 0; wait < 24 && (w.kind[0] as number) === M.water; wait++) w.step();
    assert.equal(w.kind[0], M.empty);
  }
  advance(w, 20);
  assert(w.content[3] > 0);
  assert.equal(
    w.content.reduce((a, b) => a + b, 0),
    8,
  );
  w.air.pressure.fill(4);
  w.step();
  assert.equal(count(w, M.water), 1);
  assert.equal(
    w.content.reduce((a, b) => a + b, 0),
    7,
  );
});

test('water held by mobile gel travels with it; heating releases exactly that inventory', () => {
  const w = new World(1, 8);
  w.set(0, M.water);
  w.set(1, M.gel);
  advance(w, 120);
  const gel = w.kind.indexOf(M.gel);
  assert.equal(gel, 7);
  assert.equal(w.content[gel], 1);
  w.temp[gel] = 175;
  w.step();
  assert.equal(count(w, M.steam), 1);
  assert.equal(
    w.content.reduce((a, b) => a + b, 0),
    0,
  );
});

test('brine feeds quartz only once per dissolved portion; cold crystals fracture more easily', () => {
  const w = new World(3, 1);
  w.set(0, M.brine);
  w.set(1, M.quartz);
  advance(w, 180);
  assert.equal(count(w, M.quartz), 2);
  assert.equal(count(w, M.water), 1);
  for (const cold of [true, false]) {
    const s = new World(1, 1);
    s.set(0, M.quartz, cold ? -85 : 30);
    s.air.pressure[0] = 1;
    s.step();
    assert.equal(s.kind[0], cold ? M.quartzDust : M.quartz);
  }
});

test('salt corrodes iron, gold reverses corrosion, pressure breaks weak metal', () => {
  const w = new World(2, 1);
  w.set(0, M.salt);
  w.set(1, M.iron);
  advance(w, 400);
  // Spent rust may already have crumbled into filings.
  assert.ok(w.kind[1] === M.rust || w.kind[1] === M.filings, 'the salt corroded the iron');
  w.set(1, M.rust);
  w.set(0, M.gold);
  w.step();
  assert.equal(w.kind[1], M.iron);
  w.set(0, M.empty);
  w.set(1, M.rust);
  w.air.pressure.fill(3);
  w.step();
  assert.equal(count(w, M.filings), 1);
});

test('a plant grows into water and exchanges CO₂ for oxygen', () => {
  // (Seeds and trees: plants.test.)
  const w = new World(3, 2);
  w.set(1, M.plant);
  w.set(4, M.sand);
  w.set(3, M.rock);
  w.set(5, M.rock);
  w.set(0, M.water);
  w.set(2, M.co2);
  w.step();
  assert(w.kind.includes(M.plant));
  for (let n = 0; n < 200 && !w.kind.includes(M.oxygen); n++) w.step();
  assert.equal(count(w, M.oxygen), 1);
  w.set(0, M.water);
  advance(w, 200);
  assert(w.kind.includes(M.plant));
  assert.equal(count(w, M.water), 0);
});

test('fog deposits on cold glass, a spark disperses rime and snow consumes salt', () => {
  const w = new World(2, 1);
  w.set(0, M.glass, -30);
  w.set(1, M.fog, -8);
  advance(w, 50);
  assert.equal(w.kind[1], M.rime);
  w.brush(1, 0, 0, 'spark', M.sand);
  assert.equal(w.kind[1], M.fog);
  w.set(0, M.salt);
  w.set(1, M.snow, -5);
  w.step();
  assert.equal(w.count, 1);
  assert(w.kind.includes(M.brine));
});

test('thermistors gate a powered wire according to the cell temperature', () => {
  for (const [kind, temperature, enabled] of [
    [M.ptc, 20, true],
    [M.ptc, 180, false],
    [M.ntc, 20, false],
    [M.ntc, 180, true],
  ] as const) {
    const w = new World(3, 1);
    w.air.heat.fill(temperature);
    w.set(0, M.battery, temperature);
    w.set(1, kind, temperature);
    w.set(2, M.metal, temperature);
    advance(w, 28);
    assert.equal(w.chargeUntil[2] > w.tick, enabled);
  }
});

test('liquid surface receives upward momentum from a falling grain', () => {
  const w = new World(7, 15);
  for (let x = 0; x < 7; x++) {
    w.set(14 * 7 + x, M.rock);
    w.set(13 * 7 + x, M.water);
  }
  w.set(3, M.gravel);
  let airborne = false;
  for (let n = 0; n < 20; n++) {
    w.step();
    airborne ||= w.kind.subarray(0, 12 * 7).includes(M.water);
  }
  assert(airborne);
  assert.equal(count(w, M.water), 7);
});

test('pulsing a lamp sends filtered photons all the way to an absorbing obstacle', () => {
  const w = new World(16, 5),
    row = 2 * 16;
  w.set(row, M.lamp);
  w.set(row + 1, M.filter, 20);
  w.set(row + 9, M.rock);
  w.brush(0, 2, 0, 'spark', M.sand);
  let green = false;
  for (let n = 0; n < 7; n++) {
    w.step();
    green ||= w.light.bands[row + 6] === 2;
  }
  assert(green);
  assert(w.temp[row + 9] > 20);
  w.reset();
  assert(w.light.bands.every((n) => n === 0));
  assert.equal(w.count, 0);
});

test('optics visits thin interfaces, bends rays in glass and reflects from metal', () => {
  const w = 26,
    h = 25;
  function path(glass: boolean) {
    const light = new Light(w, h),
      k = new Uint8Array(w * h),
      t = new Float32Array(w * h),
      s = new Uint8Array(w * h);
    if (glass) for (let y = 0; y < h; y++) k.fill(M.glass, y * w + 5, (y + 1) * w);
    light.emit(1.25, 1.2, 1, 0.68);
    const marks = new Set<number>();
    for (let n = 0; n < 15; n++) {
      light.step(k, t, s, new Uint8Array(k.length));
      for (let i = 0; i < k.length; i++) if (light.bands[i]) marks.add(i);
    }
    return Math.min(...[...marks].filter((i) => i % w === 21).map((i) => Math.floor(i / w)));
  }
  assert(path(true) < path(false) - 2);
  const light = new Light(8, 1),
    k = new Uint8Array(8),
    t = new Float32Array(8),
    s = new Uint8Array(8);
  k[5] = M.metal;
  light.emit(3.1, 0.5, 1, 0);
  light.step(k, t, s, new Uint8Array(k.length));
  light.step(k, t, s, new Uint8Array(k.length));
  assert(light.bands[0]);
  assert.equal(light.bands[6], 0);
});

test('total internal reflection keeps a shallow ray inside its glass slab', () => {
  const width = 36, height = 10;
  const light = new Light(width, height);
  const kind = new Uint8Array(width * height);
  const temp = new Float32Array(kind.length);
  const shade = new Uint8Array(kind.length);
  kind.fill(M.glass, 4 * width);
  light.emit(2.1, 5.35, 1, -.3);
  let reflected = false;
  for (let n = 0; n < 14; n++) {
    light.step(kind, temp, shade, new Uint8Array(kind.length));
    assert(!light.bands.subarray(0, 4 * width).some(Boolean));
    reflected ||= light.bands.subarray(5 * width + 12, 6 * width).some(Boolean);
  }
  assert(reflected);
});

test('a sealed sponge holds its water under heat until a pore opens', () => {
  const w = new World(3, 1);
  w.set(0, M.water); w.set(1, M.sponge); w.set(2, M.insulator);
  w.step(); assert.equal(w.content[1], 1);
  w.set(0, M.insulator); w.temp[1] = 200;
  advance(w, 6);
  assert.equal(w.content[1], 1); assert(!w.kind.includes(M.steam));
  w.set(0, M.empty); w.step();
  assert.equal(w.content[1], 0); assert(w.kind.includes(M.steam));
});

test('a powered platinum electrode electrolyzes water 2:1 into hydrogen and oxygen', () => {
  const w = new World(5, 4);
  w.set(15, M.battery); w.set(16, M.metal); w.set(17, M.platinum);
  for (let y = 0; y < 3; y++) {
    w.set(y * 5 + 1, M.rock);
    w.set(y * 5 + 3, M.rock);
    w.set(y * 5 + 2, M.water);
  }
  for (let n = 0; n < 200 && (count(w, M.hydrogen) < 2 || count(w, M.oxygen) < 1); n++) w.step();
  assert.equal(count(w, M.hydrogen), 2, 'the electrode stoichiometry releases two hydrogen cells');
  assert.equal(count(w, M.oxygen), 1, 'for exactly one oxygen cell');
  assert.equal(count(w, M.water), 0, 'the split water left the shaft');
});

test('brine electrolysis keeps the salt behind and vents gas into the free neighbour', () => {
  const w = new World(4, 1);
  w.set(1, M.platinum); w.set(2, M.brine);
  w.brush(1, 0, 0, 'spark', M.sand);
  assert.equal(w.kind[2], M.salt);
  assert(w.kind[3] === M.hydrogen || w.kind[3] === M.oxygen);
  assert(w.air.pressure[0] > 0, 'the escaping bubble presses on the air');
});

test('a spark in the knallgas mixture detonates it into superheated steam', () => {
  const w = new World(3, 1);
  w.set(0, M.hydrogen); w.set(1, M.oxygen);
  w.brush(0, 0, 0, 'spark', M.sand);
  assert.equal(w.kind[0], M.steam);
  assert(w.temp[0] >= 1450, 'the steam comes out superheated');
  assert.equal(count(w, M.oxygen), 0, 'the reaction consumes the neighbouring oxygen');
  assert(w.air.pressure[0] > 3, 'and slams a strong shock wave into the air');
  const plain = new World(1, 1);
  plain.set(0, M.hydrogen);
  plain.brush(0, 0, 0, 'spark', M.sand);
  assert.equal(plain.kind[0], M.fire, 'hydrogen alone just burns');
  assert(plain.temp[0] >= 1100);
});

test('hydrogen is lighter than air and shoots up faster than ordinary gases', () => {
  const w = new World(1, 12);
  w.set(6, M.hydrogen);
  advance(w, 2);
  assert.equal(w.kind[4], M.hydrogen, 'hydrogen gains a full cell every tick');
});

test('a grain hurled into wood faster than 5 cells a step shreds it into sawdust', () => {
  const hit = (drift: number, fall: number) => {
    const w = new World(20, 20);
    for (let y = 0; y < 20; y++) w.set(y * 20 + 15, M.wood);
    for (let x = 0; x < 15; x++) w.set(14 * 20 + x, M.wood);
    const at = 10 * 20 + 11; // the air takes an eighth of the speed before the grain moves
    w.set(at, M.sand);
    w.drift[at] = drift; w.fall[at] = fall;
    w.step(); w.step();
    return count(w, M.sawdust);
  };
  assert.ok(hit(6, 0) >= 1, 'a blast-fast grain splinters the wall');
  assert.equal(hit(3, 0), 0, 'a slow one only bumps it');
  assert.equal(hit(0, 6), 0, 'a grain falling under its own weight never does');
});

test('gunpowder deflagration hurls the sand grain off the lid and aside', () => {
  const W = 27, H = 24;
  const w = new World(W, H);
  for (let y = 22; y < H; y++) for (let x = 0; x < W; x++) w.set(y * W + x, M.rock);
  // A cannon: the charge fills one airtight air block — barrel wall, partition
  // and hearth run along the MAC face lines — capped by a one-row lid laid one
  // cell short of the corner. The grain rides that lid. With nowhere else to
  // go, the deflagration vents up past the grain and around the partition,
  // kicking it up and off to the side.
  for (let y = 12; y <= 20; y++) w.set(11 + y * W, M.rock);
  for (let y = 17; y <= 20; y++) w.set(16 + y * W, M.rock);
  for (let x = 13; x <= 15; x++) w.set(16 * W + x, M.rock);
  for (let x = 12; x <= 15; x++) w.set(20 * W + x, M.rock);
  for (let y = 17; y <= 19; y++) for (let x = 12; x <= 14; x++) w.set(y * W + x, M.gunpowder);
  w.set(15 * W + 14, M.sand);
  w.brush(13, 19, 0, 'spark', M.sand);
  let minY = 15, sawFlash = false;
  for (let n = 0; n < 900; n++) {
    w.step();
    const i = w.kind.indexOf(M.sand);
    minY = Math.min(minY, (i / W) | 0);
    sawFlash ||= w.kind.includes(M.fire);
  }
  assert(sawFlash, 'the deflagration flashes into fire');
  assert(count(w, M.gunpowder) < 4, 'the charge is largely consumed');
  assert.equal(count(w, M.sand), 1);
  const i = w.kind.indexOf(M.sand);
  // Where it lands depends on how the vented gas swirls; it must come back
  // down to rest on solid ground, aside from where it started.
  assert.notEqual(w.kind[i + W], M.empty, 'after the arc it comes back down to rest');
  assert(i % W !== 14, 'and lands aside — the throw was two-dimensional');
});

test('thermite burns white-hot fully submerged and casts solid iron when it cools', () => {
  const w = new World(1, 14);
  w.set(13, M.thermite, 1100);
  for (let y = 0; y < 13; y++) w.set(y, M.water);
  w.step();
  assert.equal(w.kind[13], M.lava, 'aluminothermy carries its own oxygen — water cannot smother it');
  assert.equal(w.meltProduct[13], M.iron);
  assert(w.temp[13] >= 2450);
  for (let n = 0; n < 300 && w.kind.indexOf(M.iron) < 0; n++) w.step();
  assert.equal(w.kind[13], M.iron, 'the molten iron freezes once it has cooled below its melting point');
});

test('three electric sparks push dry thermite past its ignition point', () => {
  const w = new World(3, 3);
  w.set(4, M.thermite, 20);
  for (let n = 0; n < 3; n++) w.brush(1, 1, 0, 'spark', M.sand);
  w.step();
  const melt = w.kind.indexOf(M.lava);
  assert.ok(melt >= 0, 'the thermite burned to a melt');
  assert.equal(w.meltProduct[melt], M.iron);
});

// A charge lives exactly as long as one pulse cycle, so a line driven by the
// battery stays lit continuously: count the ticks a cell is charged instead of
// trying to tell one pulse from the next.
function liveTicks(w: World, cells: number[], steps: number) {
  let seen = 0;
  for (let n = 0; n < steps; n++) {
    w.step();
    for (const cell of cells) if (w.chargeUntil[cell] > w.tick) seen++;
  }
  return seen;
}

test('a lamp fed from above shines down through hydrogen and its photocell closes the far circuit', () => {
  const W = 16;
  const w = new World(W, 12);
  const at = (x: number, y: number) => y * W + x;
  w.set(at(4, 1), M.battery);
  w.set(at(4, 2), M.lamp);
  // A sealed glass tube of hydrogen: the beam must cross it without being eaten.
  w.set(at(4, 3), M.glass);
  w.set(at(4, 4), M.hydrogen);
  w.set(at(4, 5), M.hydrogen);
  w.set(at(4, 6), M.glass);
  w.set(at(3, 4), M.glass); w.set(at(5, 4), M.glass);
  w.set(at(3, 5), M.glass); w.set(at(5, 5), M.glass);
  w.set(at(4, 7), M.photocell);
  w.set(at(4, 8), M.wire);
  w.set(at(5, 8), M.wire);
  w.set(at(6, 8), M.heater);
  let caught = 0, litGas = 0, sideways = 0, burned = false;
  for (let n = 0; n < 60; n++) {
    w.step();
    if (w.light.hit[at(4, 7)]) caught++;
    if (w.light.bands[at(4, 4)] === 7) litGas++;
    for (let x = 5; x < W; x++) if (w.light.bands[at(x, 2)]) sideways++;
    burned ||= w.kind[at(4, 4)] !== M.hydrogen;
  }
  assert(caught, 'the downward beam lands on the photocell');
  assert(litGas, 'hydrogen is optically clear: white light crosses the whole tube');
  assert(!sideways, 'the pulse came from above, so nothing shines to the right');
  assert(!burned, 'a beam is not a spark — the hydrogen is still hydrogen');
  assert(liveTicks(w, [at(5, 8)], 40), 'the excited photocell drives the insulated line');
  assert(w.temp[at(6, 8)] > 100, 'and the far heater turns that pulse into heat');
});

test('doped silicon closes and opens the switch without ever leaking onto its line', () => {
  const W = 5;
  const w = new World(W, 3);
  const at = (x: number, y: number) => y * W + x;
  const line = [at(3, 1), at(4, 1)];
  w.set(at(0, 1), M.battery);
  w.set(at(1, 1), M.metal);
  w.set(at(2, 1), M.switch);
  w.set(at(3, 1), M.metal);
  w.set(at(4, 1), M.heater);
  assert.equal(w.content[at(2, 1)], 0, 'a painted switch starts open');
  assert.equal(liveTicks(w, line, 40), 0, 'an open switch blocks the battery');
  assert(w.chargeUntil[at(1, 1)] > w.tick, 'the input side of the line does get pulsed');
  w.set(at(2, 0), M.pSilicon);
  w.brush(2, 0, 0, 'spark', M.sand);
  w.step();
  assert.equal(w.content[at(2, 1)], 1, 'one pulse through the P gate closes the contact');
  assert(liveTicks(w, line, 40) > 0, 'the closed switch feeds the output');
  assert(w.temp[at(4, 1)] > 50, 'so the heater on the far side warms up');
  const input = at(1, 1);
  w.set(at(2, 0), M.nSilicon);
  w.brush(2, 0, 0, 'spark', M.sand);
  w.step();
  assert.equal(w.content[at(2, 1)], 0, 'a pulse through the N gate opens it again');
  assert(w.chargeUntil[at(2, 1)] <= w.tick, 'the contact drops its own charge');
  // The control pulse only travels as far as the contact: the battery keeps
  // ringing the input side, yet the output stays dead once the line drains.
  advance(w, 20);
  assert.equal(liveTicks(w, line, 40), 0, 'nothing breaks through to the line once it is open');
  assert(liveTicks(w, [input], 40) > 0, 'and the input side is still alive — the test can see pulses');
  // The gate only reads the line; working current never runs back into it.
  const g = new World(3, 2);
  g.set(0, M.battery);
  g.set(1, M.switch);
  g.set(2, M.metal);
  g.set(4, M.pSilicon);
  g.content[1] = 1;
  assert.equal(liveTicks(g, [4], 40), 0, 'a closed switch does not feed its own gate');
  assert.equal(g.content[1], 1, 'and the gate stays closed');
});

test('an insulated wire crosses a bare bus in both directions without a short', () => {
  const W = 7, H = 7;
  const grid = (w: World) => {
    const at = (x: number, y: number) => y * W + x;
    for (let y = 0; y < H; y++) w.set(at(3, y), M.metal);
    for (const x of [0, 1, 2, 4, 5, 6]) w.set(at(x, 3), M.wire);
    return at;
  };
  const down = new World(W, H), bus = grid(down);
  down.brush(0, 3, 0, 'spark', M.sand);
  const metal: number[] = [];
  for (let y = 0; y < H; y++) metal.push(bus(3, y));
  assert.equal(liveTicks(down, metal, 20), 0, 'the crossing never wakes the bare metal bus');
  assert(liveTicks(down, [bus(6, 3)], 40) > 0, 'the insulated line hops the wall and carries on');
  const across = new World(W, H), lane = grid(across);
  across.brush(3, 0, 0, 'spark', M.sand);
  const wires = [0, 1, 2, 4, 5, 6].map((x) => lane(x, 3));
  assert.equal(liveTicks(across, wires, 20), 0, 'the bare bus ignores the insulated wires it touches');
  assert(liveTicks(across, [lane(3, 6)], 40) > 0, 'the pulse still walks the bus from top to bottom');
  // Two parallel buses lying side by side must not short either.
  const side = new World(6, 2);
  for (let x = 0; x < 6; x++) {
    side.set(x, M.metal);
    side.set(6 + x, M.wire);
  }
  side.brush(0, 0, 0, 'spark', M.sand);
  const insulated = [6, 7, 8, 9, 10, 11];
  assert.equal(liveTicks(side, insulated, 20), 0, 'touching is not shorting: the insulated row stays dead');
  assert(liveTicks(side, [5], 40) > 0, 'while the bare bus still carries its own pulse');
});

test('a live wire now and then lights a fuel at its side, if air reaches it', () => {
  // Battery, a metal wire along the floor, wood on top of the wire.
  const open = (sealed: boolean) => {
    const W = 12, w = new World(W, 4);
    for (let x = 0; x < W; x++) w.set(3 * W + x, M.rock);
    w.set(2 * W, M.battery);
    for (let x = 1; x < W; x++) w.set(2 * W + x, M.metal);
    for (let x = 3; x < 9; x++) w.set(1 * W + x, M.wood);
    if (sealed) for (let x = 0; x < W; x++) { w.set(x, M.rock); if (x < 3 || x >= 9) w.set(W + x, M.rock); }
    let lit = -1;
    for (let n = 0; n < 400 && lit < 0; n++) { w.step(); if (count(w, M.wood) < 6) lit = n; }
    return lit;
  };
  const at = open(false);
  assert.ok(at > 5, `not on the first pulse (${at})`);
  assert.ok(at >= 0, 'the wire set the wood alight in the end');
  assert.equal(open(true), -1, 'sealed off from the air the wood only warms');
});

test('insulator burns, but slowly, in a flame', () => {
  const W = 22, w = new World(W, 4);
  for (let x = 0; x < W; x++) w.set(3 * W + x, M.rock);
  for (let x = 1; x < W - 1; x++) w.set(2 * W + x, M.insulator);
  const feed = () => { for (let x = 1; x < W - 1; x++) if (w.kind[W + x] !== M.fire) { w.set(W + x, M.fire); w.life[W + x] = 100; } };
  for (let n = 0; n < 10; n++) { feed(); w.step(); }
  const early = 20 - count(w, M.insulator);
  assert.ok(early >= 1 && early < 10, `under a sheet of flame only a few cells caught in 10 steps (${early} of 20)`);
  for (let n = 0; n < 290; n++) { feed(); w.step(); }
  assert.ok(count(w, M.insulator) <= 5, `in the end most of it burned (${count(w, M.insulator)} left)`);
});

test('water and soda water carry a pulse, distilled water does not, and none of them warms from it', () => {
  // Battery, a trough of liquid six cells long, a heater at the far end.
  const run = (liquid: Material) => {
    const W = 10, w = new World(W, 3);
    for (let x = 0; x < W; x++) { w.set(x, M.glass); w.set(2 * W + x, M.glass); }
    w.set(W, M.battery);
    for (let x = 1; x < 7; x++) w.set(W + x, liquid);
    w.set(W + 7, M.heater);
    let heater = -Infinity;
    for (let n = 0; n < 120; n++) { w.step(); heater = Math.max(heater, w.temp[W + 7]); }
    return heater;
  };
  for (const liquid of [M.water, M.soda] as const) {
    const heater = run(liquid);
    assert.ok(heater > 120, `${materials[liquid].name} feeds the heater (peak ${heater.toFixed(0)} °C)`);
  }
  const distilled = run(M.distilled);
  assert.ok(distilled < 40, `distilled water insulates (peak ${distilled.toFixed(0)} °C)`);
  const W = 10, quiet = new World(W, 3);
  for (let x = 0; x < W; x++) { quiet.set(x, M.glass); quiet.set(2 * W + x, M.glass); }
  quiet.set(W, M.battery);
  for (let x = 1; x < W; x++) quiet.set(W + x, M.water);
  quiet.air.heat.fill(20);
  advance(quiet, 400);
  for (let x = 1; x < W; x++) assert.ok(quiet.temp[W + x] < 25, `the pulses leave the water cool (${quiet.temp[W + x].toFixed(1)} °C)`);
});

test('a hydrogen bubble in live water stays: a pulse never lights hydrogen', () => {
  const W = 8, H = 6, w = new World(W, H);
  for (let i = 0; i < W * H; i++) w.set(i, M.glass);
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) w.set(y * W + x, M.water);
  w.set(2 * W + 1, M.battery);
  w.set(1 * W + 4, M.hydrogen);
  w.set(1 * W + 5, M.oxygen);
  advance(w, 200);
  assert.equal(count(w, M.hydrogen), 1, 'the knallgas bubble did not go off');
});

test('a battery and a wire detonate a charge and light a tube of noble gas at a distance', () => {
  const w = new World(5, 1);
  w.set(0, M.battery);
  w.set(1, M.metal);
  w.set(2, M.metal);
  w.set(3, M.gunpowder);
  w.set(4, M.rock);
  for (let n = 0; n < 40 && w.kind[3] === M.gunpowder; n++) w.step();
  assert.notEqual(w.kind[3], M.gunpowder, 'the remote fuse fires the charge');
  assert(w.kind.includes(M.fire), 'the deflagration flashes into fire');
  const tube = new World(4, 1);
  tube.set(0, M.battery);
  tube.set(1, M.metal);
  tube.set(2, M.nobleGas);
  tube.set(3, M.rock);
  let glow = false;
  for (let n = 0; n < 40 && !glow; n++) {
    tube.step();
    glow = tube.kind.includes(M.plasma);
  }
  assert(glow, 'the wire ionises the gas it touches');
});

test('a wide painted switch contact flips as one element with a single gate pulse', () => {
  const W = 9;
  const w = new World(W, 3);
  const at = (x: number, y: number) => y * W + x;
  w.set(at(0, 1), M.battery);
  w.set(at(1, 1), M.metal);
  // A brush stroke four cells thick is still one contact.
  const plate = [at(2, 1), at(3, 1), at(4, 1), at(5, 1)];
  for (const cell of plate) w.set(cell, M.switch);
  w.set(at(6, 1), M.metal);
  w.set(at(7, 1), M.heater);
  assert.deepEqual(plate.map(cell => w.content[cell]), [0, 0, 0, 0], 'a painted plate starts fully open');
  w.set(at(2, 0), M.pSilicon);
  w.brush(2, 0, 0, 'spark', M.sand);
  w.step();
  assert.deepEqual(plate.map(cell => w.content[cell]), [1, 1, 1, 1],
    'one pulse on one corner of the plate closes all four cells together');
  assert(liveTicks(w, [at(7, 1)], 40) > 0, 'the closed plate feeds the line on its far edge');
  w.set(at(2, 0), M.nSilicon);
  w.brush(2, 0, 0, 'spark', M.sand);
  w.step();
  assert.deepEqual(plate.map(cell => w.content[cell]), [0, 0, 0, 0],
    'the N gate opens the whole plate again');
  advance(w, 20); // let the still-closed line drain its last charge first
  assert.equal(liveTicks(w, [at(7, 1)], 40), 0, 'and the line goes dead all the way out');
});

test('a grate filter under both arms still levels the water of connected vessels', () => {
  const W = 11;
  const w = new World(W, 16);
  const at = (x: number, y: number) => y * W + x;
  for (let x = 0; x < W; x++) w.set(at(x, 15), M.rock);
  // Both arms stand on a mesh floor above one shared bottom channel, so the
  // only liquid path between the arms runs through the grate.
  for (let x = 0; x < W; x++) if (x !== 5) w.set(at(x, 13), M.grate);
  for (let y = 0; y <= 13; y++) w.set(at(5, y), M.rock);
  for (let y = 6; y < 13; y++) for (let x = 0; x < 5; x++) w.set(at(x, y), M.water);
  // Prime the right arm a little — the levelled search runs through the
  // connected liquid, and the mesh is open to it in both directions.
  for (let y = 11; y < 13; y++) for (let x = 6; x < W; x++) w.set(at(x, y), M.water);
  advance(w, 900);
  assert.equal(count(w, M.water), 45, 'all the water survives the filter');
  assert.equal(count(w, M.grate), 10, 'the mesh itself never moves');
  let left = 0, right = 0;
  for (let i = 0; i < w.kind.length; i++) {
    if (w.kind[i] !== M.water) continue;
    assert(Math.floor(i / W) !== 13, 'liquid never rests in a mesh cell');
    (i % W < 5 ? left++ : right++);
  }
  assert(right > 0, 'water filtered down and climbed back up the other arm');
  assert(Math.abs(left - right) <= 4, `the arms level out through the mesh (${left} vs ${right})`);
});

test('hot oil boils off into vapour that condenses when cooled or pressed', () => {
  const pot = new World(3, 6);
  for (let y = 0; y < 6; y++) { pot.set(y * 3, M.rock, 120); pot.set(y * 3 + 2, M.rock, 120); }
  pot.set(5 * 3 + 1, M.rock, 120);
  pot.set(4 * 3 + 1, M.oil, 120);
  pot.air.heat.fill(120);
  for (let n = 0; n < 40; n++) { pot.temp[4 * 3 + 1] = Math.max(pot.temp[4 * 3 + 1], 120); pot.step(); }
  assert.ok(pot.kind.includes(M.oilVapour), 'past 60 °C the oil boils into vapour (TPT OIL → GAS)');
  const cool = new World(1, 1);
  cool.set(0, M.oilVapour, 20);
  cool.air.heat.fill(20);
  advance(cool, 40);
  assert.equal(cool.kind[0], M.oil, 'cooled, the vapour condenses back into oil');
  const pressed = new World(1, 1);
  pressed.set(0, M.oilVapour, 80);
  pressed.air.heat.fill(80);
  for (let n = 0; n < 40 && pressed.kind[0] === M.oilVapour; n++) { pressed.air.pressure.fill(5); pressed.temp[0] = 80; pressed.step(); }
  assert.equal(pressed.kind[0], M.oil, 'pressed, it liquefies even warm (TPT GAS → OIL)');
});

test('a cloud of oil vapour goes up in one fireball at a flame', () => {
  const W = 20, H = 12, w = new World(W, H);
  for (let y = 2; y < 8; y++) for (let x = 6; x < 14; x++) w.set(y * W + x, M.oilVapour, 70);
  w.air.heat.fill(70);
  w.set(5 * W + 5, M.fire);
  w.life[5 * W + 5] = 100;
  let fire = 0;
  // The 600-in-1000 roll burns the cloud a chain at a time, and the vapour
  // that drifts out of the flame's reach is not owed to anyone.
  for (let n = 0; n < 30; n++) { w.step(); fire = Math.max(fire, count(w, M.fire)); }
  assert.ok(count(w, M.oilVapour) < 24, `the cloud burned out (${count(w, M.oilVapour)} of 48 left)`);
  assert.ok(fire >= 20, `in a fireball (${fire} cells of flame at once)`);
});
