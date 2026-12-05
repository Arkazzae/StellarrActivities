import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world.ts';
import { M, materials, type Material } from '../src/materials.ts';
import { melting } from '../src/properties.ts';
import { browse, families } from '../src/palette.ts';

const advance = (w: World, steps: number) => { for (let n = 0; n < steps; n++) w.step(); };
const count = (w: World, k: number) => w.kind.reduce((n, v) => n + Number(v === k), 0);
const floor = (w: World, k: Material = M.rock) => { for (let x = 0; x < w.width; x++) w.set((w.height - 1) * w.width + x, k); };

test('"Sypkie" lists every powder of the palette, new ones included', () => {
  const powders = browse(families[0]);
  const all = families.flatMap(f => f.items).filter(m => materials[m].phase === 'powder');
  assert.deepEqual(powders, all);
  for (const m of [M.shards, M.clay, M.sawdust, M.snow, M.filings, M.quartzDust, M.seed, M.tungstenGrit, M.silicon, M.crushedCoal, M.gunpowder, M.thermite,
    M.dust, M.cement, M.lithium, M.magnesium, M.antiPowder, M.uranium, M.fusePowder, M.firework, M.yeast, M.deadYeast, M.freezePowder, M.ash])
    assert.ok(powders.includes(m), `${materials[m].name} shows under Sypkie`);
  assert.ok(!powders.includes(M.spark), 'the reaction-born spark is not in the palette');
});

test('dust: a grain in the air flashes and pushes the air, a heap only burns', () => {
  const cloud = new World(20, 20);
  cloud.set(10 * 20 + 10, M.dust, 200);
  const a = cloud.air.map[10 * 20 + 10];
  cloud.step();
  assert.equal(cloud.kind.includes(M.dust), false);
  assert.ok(cloud.kind.includes(M.fire));
  assert.ok(cloud.air.pressure[a] > .5, 'a dust cloud explodes');
  const heap = new World(20, 20);
  floor(heap);
  for (let x = 5; x < 15; x++) for (let y = 15; y < 19; y++) heap.set(y * 20 + x, M.dust);
  heap.set(18 * 20 + 10, M.fire);
  advance(heap, 3);
  assert.ok(count(heap, M.fire) > 0, 'a heap catches fire from a flame');
  assert.ok(materials[M.dust].density < 2, 'dust is light enough for the wind');
});

test('cement takes up water and sets into concrete; concrete cracks on a shock and melts like rock', () => {
  const w = new World(10, 10);
  floor(w);
  w.set(8 * 10 + 4, M.cement);
  w.set(8 * 10 + 5, M.water);
  advance(w, 5);
  assert.equal(count(w, M.water), 0, 'the water was taken up');
  advance(w, 210);
  assert.equal(count(w, M.concrete), 1, 'about five seconds later it is concrete');
  const shock = new World(4, 4);
  shock.set(5, M.concrete);
  shock.step();
  shock.air.pressure.fill(3);
  shock.step();
  assert.equal(count(shock, M.concrete), 0);
  assert.equal(count(shock, M.gravel), 1, 'a 3 j.u. jump crushes it to gravel');
  assert.equal(melting[M.concrete]?.result, M.rock);
});

test('lithium floats, splits water into hydrogen, heats up and catches fire', () => {
  assert.ok(materials[M.lithium].density < materials[M.water].density);
  const w = new World(12, 12);
  floor(w);
  for (let x = 0; x < 12; x++) for (let y = 6; y < 11; y++) w.set(y * 12 + x, M.water);
  w.set(5 * 12 + 6, M.lithium);
  // It fizzes several times (each split warms it) before the heat that
  // builds up, once its own hydrogen blanket thins out, sets it alight.
  let hydrogen = 0, burned = false;
  for (let n = 0; n < 400 && !burned; n++) {
    w.step();
    hydrogen = Math.max(hydrogen, w.kind.filter(k => k === M.hydrogen).length);
    burned = !w.kind.includes(M.lithium);
  }
  assert.ok(hydrogen >= 3, `water next to lithium became hydrogen, again and again (${hydrogen})`);
  assert.ok(burned, 'the heated lithium went up in flames');
});

test('lithium is spent after about ten drops of water', () => {
  const W = 20, H = 20, w = new World(W, H);
  for (let i = 0; i < W * H; i++) w.set(i, M.water);
  for (let x = 0; x < W; x++) { w.set(x, M.wall); w.set((H - 1) * W + x, M.wall); }
  for (let y = 0; y < H; y++) { w.set(y * W, M.wall); w.set(y * W + W - 1, M.wall); }
  w.set(10 * W + 10, M.lithium);
  w.content[10 * W + 10] = 9; // nine drops already split; it is cold again
  advance(w, 300);
  assert.equal(count(w, M.hydrogen), 1, 'one more drop, then the coated lump stops reacting');
  assert.equal(count(w, M.lithium), 1);
});

test('lithium sealed above 180.5 °C melts instead of burning, and sets again as it cools', () => {
  const w = new World(3, 3);
  for (let i = 0; i < 9; i++) if (i !== 4) w.set(i, M.rock, 300);
  w.set(4, M.lithium, 300);
  advance(w, 3);
  assert.equal(w.kind[4], M.lava, 'with no air it melts');
  assert.equal(w.meltProduct[4], M.lithium, 'into molten lithium');
  assert.equal(count(w, M.fire), 0, 'without a flame');
  for (let i = 0; i < 9; i++) if (i !== 4) w.temp[i] = 20; // the rock is chilled
  advance(w, 300);
  assert.equal(w.kind[4], M.lithium, `cooled by the rock it sets back into lithium (${w.temp[4].toFixed(0)} °C)`);
  const open = new World(5, 4);
  for (let x = 0; x < 5; x++) open.set(3 * 5 + x, M.wall);
  open.set(2 * 5 + 2, M.lithium, 300);
  open.step();
  assert.ok(open.kind.includes(M.fire) && !open.kind.includes(M.lithium), 'in open air it burns');
  const wet = new World(3, 3);
  for (let i = 0; i < 9; i++) wet.set(i, i === 4 ? M.lithium : M.water, i === 4 ? 300 : 20);
  wet.step();
  assert.notEqual(wet.kind[4], M.lithium, 'hot and wet it burns with the water\'s oxygen');
  assert.ok(wet.kind[4] !== M.lava, 'and does not just melt');
});

test('molten lithium is a 200 °C metal, not magma: it lights no wood, and burns in air', () => {
  const sealed = new World(4, 3);
  for (let i = 0; i < 12; i++) if (i !== 5 && i !== 6) sealed.set(i, M.rock, 200);
  sealed.set(5, M.lava, 200);
  sealed.meltProduct[5] = M.lithium;
  sealed.set(6, M.wood, 200);
  sealed.step();
  assert.equal(sealed.kind[6], M.wood, 'the wood beside the melt does not catch');
  const open = new World(5, 4);
  for (let x = 0; x < 5; x++) open.set(3 * 5 + x, M.rock, 200);
  open.set(2 * 5 + 2, M.lava, 200);
  open.meltProduct[12] = M.lithium;
  open.step();
  assert.ok(open.kind.includes(M.fire), 'molten lithium meeting air burns');
});

test('magnesium burns white-hot, throws light, does not mind water and leaves ash', () => {
  // A one-cell channel of water with the magnesium in the middle.
  const w = new World(20, 12);
  floor(w);
  for (let y = 4; y < 11; y++) { w.set(y * 20 + 8, M.rock); w.set(y * 20 + 12, M.rock); }
  for (let y = 4; y < 11; y++) for (let x = 9; x < 12; x++) w.set(y * 20 + x, M.water);
  w.set(10 * 20 + 10, M.magnesium, 1500);
  let light = 0, hydrogen = false;
  for (let n = 0; n < 40; n++) {
    w.step();
    light = Math.max(light, w.light.count);
    hydrogen ||= w.kind.includes(M.hydrogen);
  }
  const burning = w.kind.indexOf(M.magnesium);
  assert.ok(burning >= 0 && w.temp[burning] >= 2800, 'it burns at about 2800 °C');
  assert.ok(light > 0, 'and sends out light rays');
  assert.ok(hydrogen, 'water beside it turns to hydrogen instead of putting it out');
  advance(w, 200);
  assert.ok(w.kind.includes(M.ash) && !w.kind.includes(M.magnesium), 'four seconds later only ash is left');
});

test('antipowder falls up, and fire cools it instead of heating it', () => {
  const w = new World(5, 20);
  w.set(15 * 5 + 2, M.antiPowder);
  advance(w, 40);
  assert.ok(w.kind.indexOf(M.antiPowder) < 10, `it gathered at the ceiling (cell ${w.kind.indexOf(M.antiPowder)})`);
  // Antipowder at the ceiling, a flame rising against it from below.
  const c = new World(5, 5);
  c.set(2, M.antiPowder, 20);
  c.set(7, M.fire);
  advance(c, 3);
  assert.ok(c.temp[c.kind.indexOf(M.antiPowder)] < -20, 'the flame took 200 °C away instead of heating it');
  assert.equal(c.kind.includes(M.fire), false, 'and died down');
});

test('uranium warms under positive air pressure only', () => {
  const w = new World(8, 8);
  w.configure({ air: 'frozen' });
  floor(w);
  w.set(6 * 8 + 2, M.uranium);
  w.air.pressure.fill(4);
  advance(w, 20);
  assert.ok(w.temp[w.kind.indexOf(M.uranium)] > 60);
  const calm = new World(8, 8);
  floor(calm);
  calm.set(6 * 8 + 2, M.uranium);
  advance(calm, 20);
  assert.ok(Math.abs(calm.temp[calm.kind.indexOf(M.uranium)] - 20) < 1);
});

test('fuse powder burns slowly and visibly, cell by cell', () => {
  const W = 30;
  const w = new World(W, 4);
  floor(w);
  for (let x = 2; x < 22; x++) w.set(2 * W + x, M.fusePowder);
  w.temp[2 * W + 2] = 500; // lit at one end
  advance(w, 60);
  const left = count(w, M.fusePowder);
  assert.ok(left > 10 && left < 20, `after 1,5 s the fire has crept only a few cells (${left} of 20 left)`);
  advance(w, 400);
  assert.equal(count(w, M.fusePowder), 0, 'in the end the whole fuse burned');
});

test('a fuse glow jumps a one-cell gap and every cell ends in a flame', () => {
  const W = 20;
  const w = new World(W, 4);
  floor(w);
  for (let x = 2; x < 14; x++) if (x !== 8) w.set(2 * W + x, M.fusePowder);
  w.temp[2 * W + 2] = 500;
  let flames = 0;
  for (let n = 0; n < 400 && count(w, M.fusePowder); n++) {
    const before = count(w, M.fusePowder);
    w.step();
    if (count(w, M.fusePowder) < before && w.kind.includes(M.fire)) flames++;
  }
  assert.equal(count(w, M.fusePowder), 0, 'the glow crossed the gap and the whole fuse burned');
  assert.ok(flames >= 8, `burned-out cells flare up as fire (${flames})`);
});

test('an electric pulse lights fuse powder', () => {
  const w = new World(5, 2);
  for (let x = 0; x < 5; x++) w.set(5 + x, M.rock);
  w.set(0, M.battery);
  w.set(1, M.metal);
  w.set(2, M.metal);
  w.set(3, M.fusePowder);
  let lit = false;
  for (let n = 0; n < 40 && !lit; n++) { w.step(); lit = w.kind[3] !== M.fusePowder || w.content[3] === 1; }
  assert.ok(lit, 'the wire fires the fuse');
});

test('a lit firework rises, then bursts into coloured sparks that light what they hit', () => {
  const w = new World(30, 40);
  floor(w);
  const start = 37 * 30 + 15;
  w.set(start, M.firework, 450);
  let top = 37, sparks = 0;
  for (let n = 0; n < 40; n++) {
    w.step();
    const at = w.kind.indexOf(M.firework);
    if (at >= 0) top = Math.min(top, Math.floor(at / 30));
    sparks = Math.max(sparks, count(w, M.spark));
  }
  assert.ok(top < 30, `it shot up (highest row ${top})`);
  assert.ok(sparks >= 10, `and burst into ${sparks} sparks`);
  const touch = new World(5, 5);
  touch.set(12, M.wood);
  touch.set(13, M.spark);
  touch.life[13] = 1000;
  // TPT's spark rolls Flammable a frame at a time while it lingers, so the
  // catch is a roll, not a touch; hold the spark still and let it roll.
  for (let n = 0; n < 400 && touch.kind[12] === M.wood; n++) {
    touch.drift[13] = 0; touch.fall[13] = 0; touch.life[13] = 1000;
    touch.step();
  }
  assert.equal(count(touch, M.wood), 0, 'a spark sets the wood it touches alight');
});

test('a firework bursts into one colour of about thirty sparks with a real bang', () => {
  for (const seed of [1, 2, 3, 4, 5]) {
    const w = new World(60, 60);
    w.reset(seed);
    const at = 30 * 60 + 30;
    w.set(at, M.firework);
    w.content[at] = 1;
    w.life[at] = 1; // the flight is over: it bursts on this step
    const a = w.air.map[at];
    w.step();
    const sparks: number[] = [];
    for (let i = 0; i < w.kind.length; i++) if (w.kind[i] === M.spark) sparks.push(i);
    assert.ok(sparks.length >= 25 && sparks.length <= 41, `seed ${seed}: ${sparks.length} sparks`);
    const hues = new Set(sparks.map(i => w.shade[i] >> 6));
    assert.equal(hues.size, 1, `seed ${seed}: one burst, one colour`);
    for (const i of sparks) assert.ok(w.life[i] >= 39 && w.life[i] <= 70, `seed ${seed}: spark life ${w.life[i]}`);
    assert.ok(w.air.pressure[a] >= 2, `seed ${seed}: the burst pushes the air (${w.air.pressure[a].toFixed(2)})`);
  }
});

test('a spark flies a ballistic arc: it keeps its launch speed and sinks, it does not rise like a gas', () => {
  const w = new World(80, 40);
  const start = 20 * 80 + 5;
  w.set(start, M.spark);
  w.drift[start] = 4;
  w.life[start] = 60;
  advance(w, 6);
  const at = w.kind.indexOf(M.spark);
  assert.ok(at >= 0, 'still flying');
  const x = at % 80, y = Math.floor(at / 80);
  assert.ok(x >= 5 + 12, `it carried its speed (x ${x})`);
  assert.ok(y >= 20, `it did not shoot up like a hot gas (y ${y})`);
  // Left alone it drops, slowly.
  const drop = new World(20, 60);
  drop.set(10 * 20 + 10, M.spark);
  drop.life[10 * 20 + 10] = 60;
  advance(drop, 30);
  const sank = drop.kind.indexOf(M.spark), row = Math.floor(sank / 20);
  assert.ok(sank >= 0 && row > 15 && row < 35, `a resting spark sinks, slowly (row ${row} after 30 steps from row 10)`);
});

test('a spark goes out a step after it hits something and does not bake what it touches', () => {
  const w = new World(20, 20);
  floor(w, M.glass);
  const on = 18 * 20 + 10;
  w.set(on, M.spark);
  w.life[on] = 60;
  w.step();
  assert.ok(w.temp[19 * 20 + 10] < 100, `the glass it landed on stays cool (${w.temp[19 * 20 + 10].toFixed(0)} °C)`);
  advance(w, 2);
  assert.equal(count(w, M.spark), 0, 'the spark is gone');
});

// That a flame lights yeast and dead yeast: regressions, 'lights every fuel'.
test('yeast dies beside dead yeast, and dead yeast bakes to dust', () => {
  const heap = new World(12, 6);
  floor(heap);
  for (let y = 2; y < 5; y++) for (let x = 2; x < 10; x++) heap.set(y * 12 + x, M.yeast);
  heap.set(4 * 12 + 2, M.deadYeast);
  advance(heap, 300);
  assert.equal(count(heap, M.yeast), 0, 'the death spreads through a cold heap');
  const oven = new World(3, 3);
  for (let i = 0; i < 9; i++) oven.set(i, M.rock, 260);
  oven.set(4, M.deadYeast, 260);
  oven.step();
  assert.equal(oven.kind[4], M.dust, 'above 200 °C dead yeast is just dust');
});

test('yeast grows into warm water and dies when hot', () => {
  const w = new World(10, 10);
  floor(w);
  for (let x = 0; x < 10; x++) for (let y = 5; y < 9; y++) w.set(y * 10 + x, M.water, 37);
  w.set(4 * 10 + 5, M.yeast, 37);
  w.configure({ ambient: 37 });
  advance(w, 600);
  assert.ok(count(w, M.yeast) > 1, `the yeast grew (${count(w, M.yeast)})`);
  const hotYeast = new World(4, 4);
  hotYeast.set(5, M.yeast, 80);
  hotYeast.step();
  assert.equal(count(hotYeast, M.deadYeast), 1, 'above 60 °C yeast dies');
});

test('freezing powder turns water into −40 °C ice until its cold is spent, then becomes snow', () => {
  // A grain inside water freezes a neighbour every step.
  const w = new World(9, 9);
  for (let i = 0; i < 81; i++) w.set(i, M.water);
  w.set(40, M.freezePowder);
  w.step();
  assert.equal(count(w, M.ice), 1, 'a neighbour froze');
  assert.equal(w.temp[w.kind.indexOf(M.ice)], -40, 'into −40 °C ice');
  advance(w, 3);
  const grain = w.kind.indexOf(M.freezePowder);
  assert.equal(w.content[grain], 4, 'eight cells of cold, four used (small ice melts back in warm water)');
  // The last cell of cold spent: the grain is plain snow.
  const spent = new World(5, 5);
  spent.set(12, M.freezePowder);
  spent.content[12] = 1;
  spent.set(13, M.brine);
  spent.step();
  assert.equal(count(spent, M.ice), 1, 'brine freezes too');
  assert.equal(count(spent, M.snow), 1);
  assert.equal(count(spent, M.freezePowder), 0);
});

test('burnt wood sometimes leaves ash', () => {
  const W = 30;
  const w = new World(W, 12);
  floor(w);
  for (let x = 2; x < 28; x++) for (let y = 7; y < 11; y++) w.set(y * W + x, M.wood, 500);
  let ash = 0;
  for (let n = 0; n < 600; n++) { w.step(); ash = Math.max(ash, count(w, M.ash)); }
  assert.ok(ash > 0, 'some flames left ash instead of only smoke');
});

test('gravel is heavier than sand, so the two grains sort into layers', () => {
  const W = 12, H = 24;
  const onSand = new World(W, H);
  floor(onSand);
  for (let x = 0; x < W; x++) for (let y = 12; y < H - 1; y++) onSand.set(y * W + x, M.sand);
  onSand.set(6, M.gravel);
  advance(onSand, 120);
  assert.equal((onSand.kind.indexOf(M.gravel) / W) | 0, H - 2, 'the gravel grain sinks through the sand bed to the floor');
  const onGravel = new World(W, H);
  floor(onGravel);
  for (let x = 0; x < W; x++) for (let y = 12; y < H - 1; y++) onGravel.set(y * W + x, M.gravel);
  onGravel.set(6, M.sand);
  advance(onGravel, 120);
  assert.equal(onGravel.kind.indexOf(M.sand), 11 * W + 6, 'a sand grain rests on the gravel bed too');
});

test('a genuinely heavier grain still ploughs down through the lighter powder', () => {
  const W = 12, H = 24;
  const w = new World(W, H);
  floor(w);
  for (let x = 0; x < W; x++) for (let y = 12; y < H - 1; y++) w.set(y * W + x, M.salt);
  w.set(6, M.gravel);
  advance(w, 300);
  assert.equal((w.kind.indexOf(M.gravel) / W) | 0, H - 2, 'the gravel sank through the salt down to the floor');
});

test('a sawdust bed vetoes every powder but still lets the water soak through', () => {
  const W = 12, H = 24;
  const w = new World(W, H);
  floor(w);
  for (let x = 0; x < W; x++) for (let y = 12; y < H - 1; y++) w.set(y * W + x, M.sawdust);
  w.set(2, M.gravel);
  w.set(9, M.filings);
  w.set(3 * W + 6, M.water);
  w.set(3 * W + 7, M.water);
  advance(w, 250);
  assert.equal(w.kind.indexOf(M.gravel), 11 * W + 2, 'gravel floats on the chips');
  assert.equal(w.kind.indexOf(M.filings), 11 * W + 9, 'iron filings float on them too');
  let deep = false;
  for (let i = 0; i < w.kind.length; i++) if (w.kind[i] === M.water && ((i / W) | 0) >= 20) deep = true;
  assert.ok(deep, 'the water still sinks through the sawdust (only powders are vetoed)');
});

test('nothing displaces a gel pool, yet the gel itself still flows down through water', () => {
  const W = 12, H = 24;
  const pool = new World(W, H);
  floor(pool);
  for (let x = 0; x < W; x++) for (let y = 18; y < H - 1; y++) pool.set(y * W + x, M.gel);
  pool.set(2, M.sand);
  pool.set(6, M.salt);
  pool.set(10, M.filings);
  advance(pool, 300);
  for (let i = 0; i < pool.kind.length; i++) {
    const y = (i / W) | 0;
    if (pool.kind[i] === M.gel) assert.ok(y >= 18, 'no gel was pushed above the pool surface');
    if (pool.kind[i] === M.sand || pool.kind[i] === M.salt || pool.kind[i] === M.filings)
      assert.ok(y < 18, 'every grain stays on top of the gel');
  }
  const sink = new World(W, H);
  floor(sink);
  for (let x = 0; x < W; x++) for (let y = 18; y < H - 1; y++) sink.set(y * W + x, M.water);
  sink.set(5, M.gel);
  sink.set(6, M.gel);
  advance(sink, 250);
  let deep = false;
  for (let i = 0; i < sink.kind.length; i++) if (sink.kind[i] === M.gel && ((i / W) | 0) >= 20) deep = true;
  assert.ok(deep, 'the veto is one-way: heavier gel still trades down with lighter water');
});
