import test from 'node:test';
import assert from 'node:assert/strict';
import { Air } from '../src/air.ts';
import { World, type Traveller } from '../src/world.ts';
import { MAX_TEMPERATURE } from '../src/temperature.ts';
import { M, type Material } from '../src/materials.ts';
import { loadScene } from '../src/scenes.ts';
import { WORLD_HEIGHT, WORLD_WIDTH } from '../src/viewport.ts';
import { packWorld, unpackWorld } from '../src/snapshot.ts';

const advance = (w: World, ticks: number) => { for (let n = 0; n < ticks; n++) w.step(); };
const count = (w: World, k: Material) => w.kind.reduce((acc, v) => acc + Number(v === k), 0);

test('a grain sinks through oil and water in a sealed column, carrying its properties', () => {
  const w = new World(1, 12);
  w.set(0, M.sand, 20, 199);
  for (let y = 1; y < 7; y++) w.set(y, M.oil);
  for (let y = 7; y < 12; y++) w.set(y, M.water);
  advance(w, 30);
  assert.equal(w.kind[11], M.sand);
  assert.equal(w.shade[11], 199);
  assert.equal(count(w, M.water), 5);
  assert.equal(count(w, M.oil), 6);
  assert.equal(w.count, 12);
});

test('water spreads on a floor and does not cross a full-height one-cell wall', () => {
  const w = new World(24, 16);
  for (let y = 0; y < w.height; y++) w.set(y * w.width + 12, M.rock);
  for (let y = 0; y < 9; y++) w.set(y * w.width + 4, M.water);
  advance(w, 300);
  assert.equal(count(w, M.water), 9);
  assert(w.kind.every((k, i) => k !== M.water || i % w.width < 12 && Math.floor(i / w.width) === 15));
});

test('a falling grain cannot skip a thin shelf', () => {
  const w = new World(1, 16);
  w.set(0, M.sand); w.set(9, M.rock);
  advance(w, 100);
  assert.equal(w.kind[8], M.sand);
  assert.equal(w.kind[9], M.rock);
});

test('heat crosses the contact between hot rock and ice and melts it', () => {
  const w = new World(2, 1);
  w.set(0, M.rock, 100); w.set(1, M.ice, -5);
  advance(w, 3);
  assert.equal(w.kind[1], M.water);
  assert(w.temp[0] < 100 && w.temp[1] > 0);
});

test('water boils, increases pressure, condenses, freezes and melts', () => {
  const w = new World(1, 1);
  w.set(0, M.water, 115); w.step();
  assert.equal(w.kind[0], M.steam);
  assert(w.air.pressure[0] > 0);
  w.brush(0,0,1,'cool',M.sand); w.brush(0,0,1,'cool',M.sand); w.step();
  assert.equal(w.kind[0], M.water);
  for (let n = 0; n < 5; n++) w.brush(0,0,1,'cool',M.sand);
  w.step(); assert.equal(w.kind[0], M.ice);
  w.brush(0,0,1,'heat',M.sand); w.brush(0,0,1,'heat',M.sand); w.step();
  assert.equal(w.kind[0], M.water);
});

test('a steam cloud hangs in warm air and rains out on the first cold surface', () => {
  const room = new World(15, 15);
  for (let x = 5; x <= 9; x++) for (let y = 6; y <= 10; y++) room.set(y * 15 + x, M.steam, 125);
  advance(room, 50);
  assert.equal(count(room, M.steam), 25, 'vapour neither condenses nor dies in twenty-degree air');
  for (let x = 0; x < 15; x++) room.set(15 + x, M.ice); // a frozen lid goes in overhead
  advance(room, 30);
  assert(count(room, M.water) > 0, 'the cloud wrings itself out against the frozen lid');
  assert(count(room, M.steam) < 25, 'and thins as it rains');
});

test('boiling water feeds a live plume instead of raining on its own surface', () => {
  const w = new World(11, 14);
  for (let x = 0; x < 11; x++) w.set(13 * 11 + x, M.rock);
  for (const x of [3, 4]) w.set(12 * 11 + x, M.battery);
  for (const x of [5, 6, 7]) w.set(12 * 11 + x, M.heater);
  for (let x = 1; x <= 9; x++) for (let y = 9; y <= 11; y++) w.set(y * 11 + x, M.water, 96);
  advance(w, 100);
  let airborne = 0;
  for (let i = 0; i < w.kind.length; i++) if (w.kind[i] === M.steam && ((i / 11) | 0) <= 8) airborne++;
  assert(airborne > 3, 'steam rides well above the pot rim instead of flashing back');
  assert(count(w, M.water) > 10, 'the pot still holds most of its water');
});

test('dissolved salt crystallizes when brine boils', () => {
  const w = new World(2, 1);
  w.set(0, M.salt); w.set(1, M.water);
  advance(w, 2);
  assert.equal(w.count, 1);
  assert.equal(count(w, M.brine), 1);
  w.temp[w.kind.indexOf(M.brine)] = 140;
  w.step();
  assert.equal(count(w, M.salt), 1);
  assert.equal(count(w, M.steam), 1);
});

test('escaping vapour pays its latent heat: brine charges up before it vents', () => {
  const w = new World(2, 1);
  w.set(0, M.brine, 113); // brine boils near 110 °C (TPT SLTW, 383 K)
  w.step();
  assert.equal(count(w, M.steam), 0, 'one superheated tick only saves up the boiling debt');
  let vented = -1;
  for (let n = 1; n < 12 && vented < 0; n++) {
    const b = w.kind.indexOf(M.brine);
    w.temp[b >= 0 ? b : 0] = 113; // keep the hotplate under the brine, wherever it sits
    w.step();
    if (count(w, M.steam)) vented = n;
  }
  assert(vented > 0, `the debt is paid off by tick ${vented}, then the vapour may leave`);
  const hot = new World(2, 1);
  hot.set(0, M.salt); hot.set(1, M.water);
  advance(hot, 2);
  hot.temp[hot.kind.indexOf(M.brine)] = 140;
  hot.step();
  assert(hot.temp[hot.kind.indexOf(M.salt)] < 138,
    'at 140 the venting still cools the leftover salt by about the 12-unit debt');
});

test('condensing steam hands the boiling heat back to the drop', () => {
  const w = new World(1, 1);
  w.set(0, M.steam, 80);
  w.air.heat[0] = 0; // freezing ambient air rains it out on the spot
  w.step();
  assert.equal(w.kind[0], M.water);
  assert(w.temp[0] > 81, `the drop left hotter than the cloud it fell out of (got ${w.temp[0].toFixed(1)})`);
});

test('melting snow and thawing rime pay the melting debt like ice', () => {
  const snow = new World(1, 1);
  snow.set(0, M.snow, 12);
  snow.step();
  assert.equal(snow.kind[0], M.water);
  assert(snow.temp[0] < 5, `meltwater is colder than the snow was (got ${snow.temp[0].toFixed(1)})`);
  const frost = new World(1, 1);
  frost.set(0, M.rime, 8);
  frost.step();
  assert.equal(frost.kind[0], M.water);
  assert(frost.temp[0] < 3, `thawed rime pays 6 units of its sensible heat (got ${frost.temp[0].toFixed(1)})`);
});

test('a one-cell wall seals the pressure field airtight', () => {
  const W = 21, H = 21;
  const w = new World(W, H);
  const x0 = 8, y0 = 4, x1 = 12, y1 = 8; // the walls sit on the MAC face lines
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++)
    if (x === x0 || x === x1 || y === y0 || y === y1) w.set(y * W + x, M.wall);
  const inner = w.air.map[6 * W + 10], outer = w.air.map[W + 1];
  assert.notEqual(inner, outer);
  w.air.pressure[inner] = 6;
  advance(w, 10);
  assert(w.air.pressure[inner] > 4.5, `the sealed box still holds its overpressure (${w.air.pressure[inner].toFixed(2)})`);
  assert(Math.abs(w.air.pressure[outer]) < 0.3, 'none of it reached the room outside');
});

test('gases sort themselves by density: hydrogen climbs out of a CO₂ pool', () => {
  const W = 10, H = 12;
  const w = new World(W, H);
  for (let y = 0; y < H; y++) { w.set(y * W, M.wall); w.set(y * W + W - 1, M.wall); }
  for (let x = 0; x < W; x++) w.set((H - 1) * W + x, M.wall);
  for (let y = 2; y < H - 1; y++) for (let x = 1; x < W - 1; x++) w.set(y * W + x, M.co2, 20);
  for (let x = 2; x < 8; x++) w.set(9 * W + x, M.hydrogen, 20); // a lens buried deep
  advance(w, 240);
  let h2low = 0;
  for (let y = 6; y < H; y++) for (let x = 0; x < W; x++) if (w.kind[y * W + x] === M.hydrogen) h2low++;
  assert.equal(h2low, 0, 'every hydrogen grain finds its way to the ceiling through the heavier gas');
});

test('a closed air block isolates the pressure field', () => {
  const air = new Air(20,4);
  air.solid[2] = 16;
  air.pressure[0] = 5;
  for (let n = 0; n < 8; n++) air.step();
  assert.notEqual(air.pressure[1], 0);
  assert.equal(air.pressure[3], 0);
});

const balloon = () => {
  const w = new World(12, 12);
  // A hollow glass ring whose walls and 2x2 interior share one interior air
  // block, so the trapped gas presses directly on its own container.
  for (let x = 4; x <= 7; x++) { w.set(4 * 12 + x, M.glass); w.set(7 * 12 + x, M.glass); }
  for (let y = 5; y <= 6; y++) { w.set(y * 12 + 4, M.glass); w.set(y * 12 + 7, M.glass); }
  return w;
};

test('PV = nRT: heating the trapped air raises pressure until the glass bursts', () => {
  const gentle = balloon();
  const block = gentle.air.map[5 * 12 + 5];
  for (let n = 0; n < 12; n++) gentle.brush(5, 5, 0, 'heat', M.sand);
  gentle.step();
  assert(gentle.air.pressure[block] > 0, 'the sealed gas must push harder as it warms');
  assert.equal(count(gentle, M.glass), 12, 'a gentle pressurization leaves the glass intact');
  const burst = balloon();
  for (let n = 0; n < 32; n++) burst.brush(5, 5, 0, 'heat', M.sand);
  burst.step();
  assert.equal(count(burst, M.shards), 12, 'the rapid pressure jump shatters every wall cell');
});

test('PV = nRT: a sudden chill pulls a vacuum inside the sealed chamber', () => {
  const w = balloon();
  const block = w.air.map[5 * 12 + 5];
  for (let n = 0; n < 8; n++) w.brush(5, 5, 0, 'cool', M.sand);
  w.step();
  assert(w.air.pressure[block] < 0, 'shrinking the cold gas must suck the walls inward');
  assert.equal(count(w, M.glass), 12);
});

test('hot wood burns and the resulting smoke disperses', () => {
  const w = new World(5, 8);
  w.set(20, M.wood, 500);
  w.step(); assert.equal(count(w, M.fire), 1);
  advance(w, 200); assert.equal(count(w, M.smoke), 1, 'a flame from fuel burns 2–4 s, then smokes');
  advance(w, 260); assert.equal(w.count, 0);
});

test('sealed wood pyrolyses into coal while open wood burns out without a fire-smoke loop', () => {
  const sealed = new World(5, 3);
  for (let i = 0; i < 15; i++) sealed.set(i, M.wood, 500);
  advance(sealed, 6);
  assert.equal(count(sealed, M.coal), 15);
  assert.equal(count(sealed, M.fire), 0);
  assert.equal(count(sealed, M.wood), 0);
  const open = new World(1, 10);
  open.set(0, M.wood, 500);
  open.step();
  assert.equal(count(open, M.fire), 1);
  advance(open, 600);
  assert.equal(open.count, 0);
});

test('heat exchange never overshoots equilibrium, between particles or across the air block', () => {
  const pair = new World(3, 3);
  for (let x = 0; x < 3; x++) {
    pair.set(x, M.insulator);
    pair.set(6 + x, M.insulator);
  }
  pair.set(3, M.tungsten, 500);
  pair.set(4, M.tungsten, 20);
  pair.set(5, M.insulator);
  for (let n = 0; n < 60; n++) {
    pair.step();
    assert(pair.temp[3] >= pair.temp[4], `hot cell undershot cold cell at tick ${n}`);
    assert(pair.temp[3] <= 500 && pair.temp[4] >= 20);
  }
  assert(Math.abs(pair.temp[3] - 260) < 5 && Math.abs(pair.temp[4] - 260) < 5);
  const block = new World(8, 8);
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) block.set(y * 8 + x * 2, M.metal, 300);
  block.step();
  // One Air block covers 16 cells, so the blocks' gain times 16 must equal
  // exactly the energy the particles lost — no flux may be booked more than once.
  let loss = 0;
  for (let i = 0; i < block.kind.length; i++) if (block.kind[i] === M.metal) loss += 0.8 * (300 - block.temp[i]);
  const booked = 16 * (block.air.heat[0] - 20) + 16 * (block.air.heat[1] - 20);
  assert(Math.abs(booked - loss) < loss * .01, `air booked ${booked} of the ${loss} particles released`);
  for (let n = 1; n < 400; n++) {
    block.step();
    assert(block.air.heat.every(h => h <= 300), 'air may not overshoot the hottest particle');
  }
});

test('ice and water bank latent heat across small heat steps', () => {
  const ice = new World(1, 1);
  ice.set(0, M.ice, 4);
  ice.air.heat[0] = 4;
  ice.step();
  assert.equal(ice.kind[0], M.ice);
  assert.equal(ice.temp[0], 0);
  assert(ice.latent[0] > 3.5 && ice.latent[0] < 4.5);
  ice.temp[0] = -3;
  ice.air.heat[0] = -3;
  ice.step();
  assert.equal(ice.kind[0], M.ice);
  assert.equal(ice.temp[0], 0);
  assert(ice.latent[0] > .5 && ice.latent[0] < 1.5, 'partial cooling must return stored latent heat');
  ice.temp[0] = 10;
  ice.air.heat[0] = 10;
  ice.step();
  assert.equal(ice.kind[0], M.water);
  assert(ice.temp[0] > 1 && ice.temp[0] < 3);
  assert.equal(ice.latent[0], 0);
  const water = new World(1, 1);
  water.set(0, M.water, 103);
  water.air.heat[0] = 103;
  water.step();
  assert.equal(water.kind[0], M.water);
  assert.equal(water.temp[0], 100);
  assert(water.latent[0] > 6 && water.latent[0] < 8);
  assert.equal(water.air.pressure[0], 0);
  water.temp[0] = 112;
  water.air.heat[0] = 500;
  water.step();
  assert.equal(water.kind[0], M.steam);
  assert(water.temp[0] > 100);
  assert(water.air.pressure[0] > 0);
});

test('a U-tube levels toward a capped lower arm without teleporting the cap across the wall', () => {
  const w = new World(9, 14);
  for (let y = 0; y < 12; y++) w.set(y * 9 + 4, M.rock);
  for (let y = 6; y < 14; y++) for (let x = 0; x < 4; x++) w.set(y * 9 + x, M.water);
  for (let y = 10; y < 14; y++) for (let x = 5; x < 9; x++) w.set(y * 9 + x, M.water);
  for (let y = 6; y < 9; y++) for (let x = 5; x < 9; x++) w.set(y * 9 + x, M.oil);
  advance(w, 1200);
  let leftOil = 0, rightOil = 0, water = 0, rightWater = 0;
  for (let i = 0; i < w.kind.length; i++) {
    const x = i % 9;
    if (w.kind[i] === M.oil) (x < 4 ? leftOil++ : rightOil++);
    if (w.kind[i] === M.water) { water++; if (x > 4) rightWater++; }
  }
  assert.equal(leftOil, 0, 'oil must rise in place, never cross the dividing wall');
  assert.equal(rightOil, 12);
  assert.equal(water, 48);
  assert(rightWater > 16, 'the taller open arm must still level toward the capped arm');
});

test('a diving bell of trapped oil is not displaced by the taller water arm', () => {
  const w = new World(9, 14);
  for (let y = 0; y < 13; y++) w.set(y * 9 + 4, M.rock);
  for (let x = 5; x < 9; x++) w.set(x, M.rock);
  for (let y = 1; y < 11; y++) for (let x = 5; x < 9; x++) w.set(y * 9 + x, M.oil);
  for (let y = 11; y < 14; y++) for (let x = 5; x < 9; x++) w.set(y * 9 + x, M.water);
  for (let y = 4; y < 14; y++) for (let x = 0; x < 4; x++) w.set(y * 9 + x, M.water);
  w.set(13 * 9 + 4, M.water);
  advance(w, 1200);
  let leftWater = 0, rightWater = 0, oil = 0, rightOil = 0, water = 0;
  for (let i = 0; i < w.kind.length; i++) {
    const x = i % 9;
    if (w.kind[i] === M.oil) { oil++; if (x > 4) rightOil++; }
    if (w.kind[i] === M.water) { water++; if (x > 4) rightWater++; else leftWater++; }
  }
  assert.equal(water, 53);
  assert.equal(oil, 40);
  assert.equal(rightOil, 40, 'the sealed cap may neither escape nor teleport');
  assert.equal(rightWater, 12, 'water may not illegally displace the gas-tight bell');
  assert.equal(leftWater, 41);
});

test('resetting the same scene reproduces particles and air; clearing removes sources', () => {
  const w = new World(96, 56);
  loadScene(w, 'section'); advance(w, 50);
  const kinds = w.kind.slice(), temps = w.temp.slice(), pressure = w.air.pressure.slice();
  loadScene(w, 'section'); advance(w, 50);
  assert.deepEqual(w.kind, kinds); assert.deepEqual(w.temp, temps); assert.deepEqual(w.air.pressure, pressure);
  loadScene(w, 'empty'); advance(w, 50);
  assert.equal(w.count, 0); assert.equal(w.emitters.length, 0);
  assert(w.air.solid.every(s => s === 0));
});

test('a U-shaped vessel equalizes its two arms through a submerged connection', () => {
  const w = new World(9, 14);
  for (let y = 0; y < 12; y++) w.set(y * 9 + 4, M.rock);
  for (let y = 3; y < 14; y++) for (let x = 0; x < 4; x++) w.set(y * 9 + x, M.water);
  advance(w, 750);
  const surfaces = Array.from({length:9}, (_, x) => {
    for (let y = 0; y < 14; y++) if (w.kind[y * 9 + x] === M.water) return y;
    return 14;
  }).filter((_, x) => x !== 4);
  assert(Math.max(...surfaces) - Math.min(...surfaces) <= 1);
  assert.equal(count(w, M.water), 44);
});

test('a pulse advances one metal cell per tick and stops at an insulator', () => {
  const w = new World(10, 1);
  for (let x = 0; x < 10; x++) w.set(x, M.metal);
  w.set(6, M.insulator);
  w.brush(0,0,0,'spark',M.sand);
  for (let n = 1; n <= 5; n++) {
    w.step();
    assert(w.chargeUntil[n] > w.tick);
    assert.equal(w.chargeUntil[n + 1], 0);
  }
  advance(w, 50);
  assert.equal(w.chargeUntil[7], 0);
});

test('battery and wire heat water through a resistor; a disconnected heater stays cold', () => {
  const experiment = (connected: boolean) => {
    const w = new World(7,2);
    w.set(7, M.battery); w.set(8, connected ? M.metal : M.insulator); w.set(9,M.heater);
    w.set(10,M.water); w.set(11,M.rock);
    let steam = false;
    for (let n = 0; n < 250; n++) { w.step(); steam ||= w.kind.includes(M.steam); }
    return {steam, heater:w.temp[9]};
  };
  assert(experiment(true).steam);
  assert.equal(experiment(false).heater, 20);
});

test('glass remembers local pressure, breaks on a pressure step and melts back to glass', () => {
  const w = new World(1,1);
  w.configure({ air: 'frozen' }); // a one-cell world is all open sky; hold the pressure as set
  w.air.pressure[0] = 4;
  w.set(0,M.glass); w.step();
  assert.equal(w.kind[0],M.glass);
  w.air.pressure[0] = 0; w.step();
  assert.equal(w.kind[0],M.shards);
  w.temp[0] = 1800; w.step(); assert.equal(w.kind[0],M.lava);
  w.temp[0] = 700; w.step(); assert.equal(w.kind[0],M.glass);
});

test('molten metal retains its composition after flowing into another cell', () => {
  const w = new World(1,5);
  w.set(0, M.metal, 1450); advance(w, 20);
  assert.equal(w.kind[4], M.lava);
  w.temp[4] = 700; w.step();
  assert.equal(w.kind[4], M.metal);
});

test('moving air transports heat downstream and hot air rises', () => {
  const moving = new Air(24,4), still = new Air(24,4);
  moving.heat[2] = still.heat[2] = 180;
  moving.u[2] = 1.5;
  moving.step(); still.step();
  assert(moving.heat[3] > still.heat[3] + 10);
  const rising = new Air(4,16);
  rising.heat[2] = 140; rising.step();
  // Buoyancy lifts the hot air (the updraft field) and carries its heat up.
  assert(rising.lift[1] < 0 && rising.heat[1] > 20);
});

test('hot air transfers heat into particles', () => {
  const w = new World(4,4);
  w.set(10, M.metal, 20);
  w.air.heat[0] = 600;
  advance(w, 20);
  assert(w.temp[10] > 100);
});

test('a launched grain traces a true 2D parabola and stops dead before a one-cell wall', () => {
  const w = new World(40, 34);
  for (let y = 6; y < 34; y++) w.set(y * 40 + 27, M.rock);
  w.set(2 + 30 * 40, M.sand);
  w.drift[2 + 30 * 40] = 4.4;
  w.fall[2 + 30 * 40] = -3.4;
  const path: [number, number][] = [];
  for (let n = 0; n < 160; n++) {
    w.step();
    const i = w.kind.indexOf(M.sand);
    path.push([i % 40, Math.floor(i / 40)]);
  }
  const apex = path.reduce((best, p, n) => p[1] < path[best][1] ? n : best, 0);
  assert(apex > 3 && apex < path.length - 20, 'the arc must rise for a while, then fall');
  for (let n = 1; n <= apex; n++) {
    assert(path[n][1] <= path[n - 1][1] && path[n][0] >= path[n - 1][0],
      `the grain rises while moving right up to the apex (tick ${n})`);
  }
  assert(path[apex][0] >= path[0][0] + 8 && path[apex][1] <= 20, 'the apex is far right and high up');
  for (let n = apex + 1; n < path.length; n++)
    assert(path[n][1] >= path[n - 1][1], 'after the apex it only falls');
  assert(path.every(p => p[0] <= 26), 'the grain never tunnels through the one-cell wall');
  assert.deepEqual(path[path.length - 1], [26, 33], 'it settles at the foot of the wall');
});

test('a fast grain never cuts through a sealed diagonal corner', () => {
  const w = new World(10, 10);
  for (let x = 0; x < 10; x++) { w.set(x, M.rock); w.set(9 * 10 + x, M.rock); }
  for (let y = 1; y < 9; y++) if (y !== 5) w.set(y * 10 + 8, M.rock);
  w.set(4 * 10 + 7, M.rock); w.set(5 * 10 + 7, M.rock); // seal the corner beside the gap
  w.set(6 * 10 + 3, M.sand);
  w.drift[6 * 10 + 3] = 2.6;
  w.fall[6 * 10 + 3] = -2.2;
  let pressed = false;
  for (let n = 0; n < 300; n++) {
    w.step();
    const i = w.kind.indexOf(M.sand);
    const x = i % 10, y = Math.floor(i / 10);
    assert(x < 8, `the sealed corner and wall hold — the grain crossed at tick ${n}`);
    if (x >= 6 && y <= 6) pressed = true;
  }
  assert(pressed, 'the grain must actually reach the corner for the test to mean anything');
});

test('a pressure spike scatters grains radially but a sealed wall reflects the shock', () => {
  const W = 33, H = 25;
  const w = new World(W, H);
  for (let y = 21; y < 25; y++) for (let x = 0; x < W; x++) w.set(y * W + x, M.rock); // 4-row floor seal
  for (let y = 0; y <= 20; y++) for (const x of [4, 5, 6]) w.set(y * W + x, M.rock); // 3-wide wall
  for (let x = 8; x <= 24; x++) if (x < 16 || x > 19) { w.set(12 * W + x, M.rock); w.set(13 * W + x, M.rock); } // airtight shelf, vented over the spike
  w.set(20 * W, M.sand); w.set(20 * W + 2, M.sand); // sealed chamber behind the wall
  for (let x = 8; x <= 24; x++) w.set(11 * W + x, M.sand);
  w.air.pressure[3 * w.air.cols + 4] = 16; // shock under the vent (dense sand 9 needs a harder slap)
  w.air.pressure[5 * w.air.cols + 1] = 16; // spike buried inside the wall itself
  let lofted = false, leftmost = 8, rightmost = 24;
  for (let n = 0; n < 60; n++) {
    w.step();
    for (let i = 0; i < w.kind.length; i++) {
      if (w.kind[i] !== M.sand) continue;
      const x = i % W, y = Math.floor(i / W);
      if (y <= 10 && x > 7 && x < 26) lofted = true;
      if (y >= 11 && x >= 7 && x <= 16) leftmost = Math.min(leftmost, x);
      if (y >= 11 && x >= 19) rightmost = Math.max(rightmost, x);
    }
  }
  assert(lofted, 'the minus pressure gradient must throw grains upward above the spike');
  assert(leftmost < 8 && rightmost >= 26, 'grains scatter outward on both sides');
  assert.equal(count(w, M.sand), 19);
  assert.equal(w.kind[20 * W], M.sand, 'sealed chamber grains never move');
  assert.equal(w.kind[20 * W + 2], M.sand);
  assert(w.air.pressure[5 * w.air.cols] < 0.5, 'no shock leaks through the sealed wall');
});

test('particles retain their horizontal momentum when a gust stops', () => {
  const w = new World(30, 80);
  w.set(4 + 30 * 3, M.sand);
  for (let tick = 0; tick < 5; tick++) {
    w.air.u.fill(4);
    w.step();
  }
  const before = w.kind.indexOf(M.sand);
  w.air.u.fill(0); w.air.v.fill(0); w.air.pressure.fill(0);
  advance(w, 2);
  assert(w.kind.indexOf(M.sand) % 30 > before % 30);
  assert.equal(w.count, 1);
});

test("Pascal's law: a tall water column presses a connected sealed chamber sideways and up", () => {
  const W = 24, H = 120;
  const w = new World(W, H);
  const at = (x: number, y: number) => y * W + x;
  for (let x = 0; x < W; x++) w.set(at(x, H - 1), M.rock);
  // Two thick walls between the reservoir and the chamber, opened only as a
  // bottom channel at rows 114..118.
  for (let y = 0; y < H - 6; y++) { w.set(at(13, y), M.rock); w.set(at(14, y), M.rock); }
  // The side chamber (x 15..16) is capped by a thin one-cell glass ceiling.
  for (let y = 69; y < H - 1; y++) w.set(at(17, y), M.rock);
  for (let x = 15; x <= 16; x++) w.set(at(x, 69), M.glass);
  for (let y = 8; y < H - 1; y++) for (let x = 0; x <= 12; x++) w.set(at(x, y), M.water);
  w.set(at(15, H - 2), M.paste);
  w.set(at(16, H - 2), M.paste);
  const water = count(w, M.water);
  advance(w, 2500);
  assert.equal(count(w, M.pressedPaste), 2,
    'the connected head squeezes the paste on the chamber floor');
  assert.equal(count(w, M.glass), 0, 'the same head crosses the liquid and blows out the ceiling');
  assert.equal(count(w, M.shards), 2, 'exactly the two glass plates broke — nothing else');
  assert.equal(count(w, M.water), water, 'the hydraulics conserve the inventory');
});

test('a static liquid head never cracks glass walls: the density tower and a bucket-filled tank hold', () => {
  const tower = new World(WORLD_WIDTH, WORLD_HEIGHT);
  loadScene(tower, 'density');
  const water = count(tower, M.water), glass = count(tower, M.glass);
  advance(tower, 400);
  assert.equal(count(tower, M.shards), 0, 'the scene loads its full head in one step without a crack');
  assert.equal(count(tower, M.glass), glass);
  assert.equal(count(tower, M.water), water, 'no water leaks out of the tall tank');
  // A one-cell glass tank 80 cells deep, flooded by the bucket in one go.
  const W = 12, H = 81;
  const tank = new World(W, H);
  for (let y = 0; y < H; y++) { tank.set(y * W + 1, M.glass); tank.set(y * W + 10, M.glass); }
  for (let x = 1; x <= 10; x++) tank.set((H - 1) * W + x, M.glass);
  tank.fill(5, H - 2, M.water);
  const walls = count(tank, M.glass), filled = count(tank, M.water);
  assert.equal(filled, 8 * (H - 1));
  advance(tank, 200);
  assert.equal(count(tank, M.glass), walls, 'the deep head bears on the walls without breaking them');
  assert.equal(count(tank, M.water), filled);
});

test('a file from before air-only glass memory loads its deep tank without a crack', () => {
  const W = 12, H = 81;
  const tank = new World(W, H);
  for (let y = 0; y < H; y++) { tank.set(y * W + 1, M.glass); tank.set(y * W + 10, M.glass); }
  for (let x = 1; x <= 10; x++) tank.set((H - 1) * W + x, M.glass);
  tank.fill(5, H - 2, M.water);
  advance(tank, 20);
  // Older files remembered air plus the liquid head on every brittle cell.
  for (let i = 0; i < tank.kind.length; i++) tank.previousPressure[i] = tank.pressureAt(i);
  const old = packWorld(tank);
  old[5] = 0;
  const loaded = unpackWorld(old);
  const walls = count(loaded, M.glass);
  advance(loaded, 20);
  assert.equal(count(loaded, M.glass), walls, 'the old head memory must not read as a shock');
  // A current snapshot keeps its memory as is, so a resumed run stays identical.
  const fresh = unpackWorld(packWorld(tank));
  assert.deepEqual(fresh.previousPressure, tank.previousPressure);
});

test('the laboratory wall shrugs off extreme heat, pressure jumps, thermite and light', () => {
  const W = 20, H = 16;
  const w = new World(W, H);
  const at = (x: number, y: number) => y * W + x;
  for (let y = 0; y < H; y++) for (let x = 8; x <= 11; x++) w.set(at(x, y), M.wall);
  const wall = () => count(w, M.wall);
  assert.equal(wall(), 64);
  const cols = w.air.cols;
  assert(Array.from({ length: w.air.rows }, (_, r) => w.air.solid[r * cols + 2]).every(s => s === 16),
    'the four wall columns fully shade the air blocks they cross');
  // A refractory cell never melts, cools or conducts.
  w.set(at(8, 8), M.wall, MAX_TEMPERATURE);
  // A pressure slam never cracks it and never leaks through it: the wall
  // columns fully shade the air blocks they cross.
  w.air.pressure.fill(0);
  for (let r = 0; r < w.air.rows; r++) w.air.pressure[r * cols + 1] = 12;
  advance(w, 3);
  let pressed = 0;
  for (let r = 1; r < w.air.rows; r++) pressed += w.air.pressure[r * cols] + w.air.pressure[r * cols + 1];
  assert(pressed > 15, `the pressed side keeps its shock (${pressed.toFixed(1)})`);
  // Over time it leaks away through the open sky row, never through the wall.
  for (let n = 0; n < 37; n++) {
    w.step();
    for (let r = 0; r < w.air.rows; r++) assert(Math.abs(w.air.pressure[r * cols + 3]) < .5, 'no shock crosses the sealed wall');
  }
  assert.equal(wall(), 64, 'pressure jumps do not crack the wall');
  assert.equal(w.temp[at(8, 8)], MAX_TEMPERATURE, 'conduct 0 and no melting entry: it holds the extreme');
  // Thermite burns right against it without lending it a single degree.
  w.set(at(7, 5), M.thermite, 1100);
  advance(w, 30);
  assert.equal(w.kind[at(8, 5)], M.wall);
  assert.equal(w.temp[at(8, 5)], 20, 'not even the thermite spark warms the wall');
  // A light beam is swallowed without heating the wall at all.
  w.light.emit(7.5, 3.5, 1, 0);
  advance(w, 6);
  assert.equal(w.kind[at(8, 3)], M.wall);
  assert.equal(w.temp[at(8, 3)], 20, 'absorbed light never warms the laboratory wall');
  assert.equal(wall(), 64);
});

test('a grate sieve drains every drop under the mesh and keeps every grain on top', () => {
  for (const thick of [1, 2, 4]) {
    const W = 24, H = 32;
    const w = new World(W, H);
    const at = (x: number, y: number) => y * W + x;
    for (let x = 0; x < W; x++) {
      w.set(at(x, H - 1), M.rock);
      for (let t = 0; t < thick; t++) w.set(at(x, 20 + t), M.grate);
    }
    let poured = 0;
    for (let y = 10; y <= 16; y++)
      for (let x = 6; x <= 17; x++) {
        const roll = (x * 31 + y * 17 + thick * 7) % 10;
        if (roll < 6) w.set(at(x, y), M.water);
        else if (roll < 8) w.set(at(x, y), M.sand);
        else if (roll === 8) w.set(at(x, y), M.gravel);
        if (roll < 9) poured++;
      }
    const water = count(w, M.water), grains = count(w, M.sand) + count(w, M.gravel);
    assert(water > 0 && grains > 0);
    advance(w, 700);
    assert.equal(count(w, M.water) + count(w, M.sand) + count(w, M.gravel), poured, 'nothing evaporates or vanishes');
    for (let i = 0; i < w.kind.length; i++) {
      const y = Math.floor(i / W);
      if (w.kind[i] === M.water)
        assert(y >= 20 + thick, `a water drop is stuck above the ${thick}-cell grate at row ${y}`);
      if (w.kind[i] === M.sand || w.kind[i] === M.gravel)
        assert(y < 20, `grain ${w.kind[i]} at row ${y} fell through the ${thick}-cell sieve`);
    }
    assert.equal(count(w, M.water), water, 'every drop made it under the mesh');
    assert.equal(count(w, M.sand) + count(w, M.gravel), grains, 'every grain stayed on top');
  }
});

test('wind, pressure waves and light cross the grate mesh as if it were not there', () => {
  const w = new World(20, 12);
  const at = (x: number, y: number) => y * 20 + x;
  for (let y = 0; y < 12; y++) w.set(at(8, y), M.grate);
  assert(w.air.solid.every(s => s === 0), 'a grate never shades an air block');
  // The pulse starts below the open sky row, which would let it out upwards.
  const cols = w.air.cols;
  w.air.pressure[2 * cols] = 4;
  let peak = 0;
  for (let n = 0; n < 30; n++) {
    w.step();
    peak = Math.max(peak, w.air.pressure[2 * cols + 2], w.air.pressure[2 * cols + 3]);
  }
  assert(peak > .5, `the pressure wave walks through the mesh (peak ${peak.toFixed(2)})`);
  const before = w.temp[at(8, 1)];
  w.light.emit(3.5, 1.5, 1, 0);
  let lit = false;
  for (let n = 0; n < 8 && !lit; n++) {
    w.step();
    for (let x = 9; x < 20; x++) lit = lit || !!w.light.bands[at(x, 1)];
  }
  assert(lit, 'the beam crosses the grate and lights the far cells');
  assert.equal(w.temp[at(8, 1)], before, 'open mesh does not even absorb the ray');
});

test('brushed lava stays runny for seconds before it crusts into rock', () => {
  const W = 120, H = 60;
  const w = new World(W, H);
  for (let x = 0; x < W; x++) w.set((H - 1) * W + x, M.rock);
  w.brush(60, 40, 5, 'draw', M.lava);
  const poured = count(w, M.lava);
  assert.equal(w.temp[w.kind.indexOf(M.lava)], 1500, 'brushed lava starts at 1500 °C, as in TPT');
  advance(w, 40);
  assert.ok(count(w, M.lava) > poured / 2, `after 1 s most of it still flows (${count(w, M.lava)}/${poured}); it used to crust in 0,9 s`);
  advance(w, 600);
  assert.equal(count(w, M.lava), 0, 'and it does set in the end');
});

test('a spawner shoves into a packed cell like PT, and anchored mouths stop it', () => {
  const W = 40, H = 20;
  const w = new World(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W - 2; x++) w.set(x + y * W, M.sand);
  const sand = count(w, M.sand);
  w.emitters.push({ x: 20, y: 10, material: M.lava, every: 1 });
  advance(w, 60);
  // The cold sand quenches the newborns into gravel (plain lava sets as
  // TPT's stone), but they must be born: the old spawner idled forever on
  // its first occupied cell and made none.
  assert.ok(count(w, M.lava) + count(w, M.gravel) > 10, 'a clogged spawner still births lava, shifting the sand aside');
  assert.equal(count(w, M.sand), sand, 'the shove moves sand, it never destroys it');
  const w2 = new World(20, 10);
  w2.set(5 + 5 * 20, M.metal);
  w2.set(15 + 5 * 20, M.frame);
  w2.emitters.push({ x: 5, y: 5, material: M.lava, every: 1 }, { x: 15, y: 5, material: M.lava, every: 1 });
  advance(w2, 30);
  assert.equal(count(w2, M.lava), 0, 'solids and frames dam the shove, as in PT');
  assert.equal(w2.kind[5 + 5 * 20], M.metal, 'and the blocker stays put');
});

test('a snapshot carries the travelers waiting at the edge', () => {
  const W = 9, H = 9;
  const w = new World(W, H);
  for (let y = 0; y < H; y++) if (y !== 6) w.set(y * W, M.glass);
  const grain = (y: number): Traveller => ({ side: 0, y, kind: M.sand, temp: 20, shade: 7, life: 0,
    meltProduct: 0, content: 0, fall: 0, drift: 0, latent: 0, decor: 0 });
  w.inject([grain(2)]);
  w.outbox.push(grain(3));
  const copy = unpackWorld(packWorld(w));
  assert.equal(copy.waiting, 1, 'the arrival riding a blocked row travels with the file');
  assert.equal(copy.outbox.length, 1, 'and so does the overflow queued at the border');
  w.set(2 * W, 0); // the blocked row opens at last
  copy.set(2 * W, 0);
  advance(w, 1);
  advance(copy, 1);
  assert.equal(w.kind.indexOf(M.sand), 2 * W, 'the traveler lands where it waited');
  advance(w, 1);
  advance(copy, 1);
  assert.deepEqual(packWorld(w), packWorld(copy), 'a restored world and its twin keep agreeing step for step');
});
