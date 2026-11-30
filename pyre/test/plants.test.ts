import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world.ts';
import { M, type Material } from '../src/materials.ts';
import { matches } from '../src/palette.ts';

const advance = (w: World, steps: number) => { for (let n = 0; n < steps; n++) w.step(); };
const count = (w: World, k: number) => w.kind.reduce((n, v) => n + Number(v === k), 0);
const floor = (w: World, k = M.rock) => { for (let x = 0; x < w.width; x++) w.set((w.height - 1) * w.width + x, k); };
const at = (w: World, x: number, y: number) => y * w.width + x;

// A seed has sprouted once it is gone and its tree (wood or leaves) stands.
const sprouted = (w: World) => count(w, M.seed) === 0 && count(w, M.wood) + count(w, M.plant) > 0;

test('the seed needs its bed under it and air over it, PT style', () => {
  // A rock basin with a sand floor, a seed in its middle and water around it.
  const basin = (floorKind: Material) => {
    const w = new World(9, 24);
    floor(w);
    for (let y = 18; y < 23; y++) { w.set(at(w, 0, y), M.rock); w.set(at(w, 8, y), M.rock); }
    for (let x = 1; x < 8; x++) w.set(at(w, x, 22), floorKind);
    w.set(at(w, 4, 21), M.seed);
    for (const x of [1, 2, 3, 5, 6, 7]) w.set(at(w, x, 21), M.water);
    advance(w, 400);
    return w;
  };
  assert.ok(sprouted(basin(M.sand)), 'the grain over sandy soil drank and sprouted');
  assert.equal(count(basin(M.rock), M.seed), 1, 'the grain over bare rock never roots');
  const lid = new World(5, 8);
  floor(lid);
  lid.set(at(lid, 2, 6), M.sponge);
  lid.content[at(lid, 2, 6)] = 12;     // moisture right under the grain
  lid.set(at(lid, 2, 5), M.seed);
  lid.set(at(lid, 2, 4), M.rock);      // ...yet no room for the sprout overhead
  advance(lid, 400);
  assert.equal(count(lid, M.seed), 1, 'sealed under a slab the grain sleeps');
});

test('a wet sponge or wet soil bed sprouts seeds without a free droplet', () => {
  for (const bed of [M.sponge, M.soil] as const) {
    const w = new World(7, 30);
    floor(w);
    for (let x = 0; x < 7; x++) { w.set(at(w, x, 28), bed); w.content[at(w, x, 28)] = 6; }
    w.set(at(w, 3, 27), M.seed);
    advance(w, 400);
    assert.ok(sprouted(w), `the grain drank from the ${bed === M.sponge ? 'sponge' : 'humus'} pores and sprouted`);
  }
  const dry = new World(7, 10);
  floor(dry);
  for (let x = 0; x < 7; x++) dry.set(at(dry, x, 8), M.sand);
  dry.set(at(dry, 3, 7), M.seed);
  advance(dry, 400);
  assert.equal(count(dry, M.seed), 1, 'on dry sand it waits for water');
});

test('compost: dead yeast or ash on wet sand turns into soil, which then drinks water', () => {
  const w = new World(9, 12);
  floor(w);
  for (let x = 0; x < 9; x++) w.set(at(w, x, 9), M.sand);
  w.set(at(w, 3, 8), M.deadYeast);
  w.set(at(w, 5, 8), M.ash);
  w.set(at(w, 2, 8), M.water);   // soak the yeast from both sides so it cannot drain away
  w.set(at(w, 4, 8), M.water);
  w.set(at(w, 6, 8), M.water);
  advance(w, 600);
  assert.ok(count(w, M.soil) >= 2, 'both the yeast and the ash rotted into humus');
  const dry = new World(9, 12);
  floor(dry);
  for (let x = 0; x < 9; x++) dry.set(at(dry, x, 9), M.soil);
  for (let x = 2; x <= 4; x++) dry.set(at(dry, x, 8), M.water);
  advance(dry, 300);
  let wet = 0;
  for (let i = 0; i < dry.kind.length; i++) if (dry.kind[i] === M.soil && dry.content[i] > 0) wet++;
  assert(wet > 0, 'soil holds the spilt water in its pores');
});

test('a plant cut off from water and CO₂ dries into wood in about six seconds', () => {
  const w = new World(7, 10);
  floor(w);
  w.set(at(w, 3, 5), M.plant);
  advance(w, 50);
  assert.equal(count(w, M.plant), 1, 'a moment of thirst is not death yet');
  assert(w.content[at(w, 3, 5)] >= 40, 'the stalk counts its dry ticks');
  advance(w, 300);
  assert.equal(count(w, M.plant), 0);
  assert.equal(count(w, M.wood), 1, 'the parched stem lignified into firewood');
});

test('vine climbs a wooden trellis and drinks like a plant', () => {
  const w = new World(12, 12);
  floor(w);
  for (let y = 2; y <= 10; y++) w.set(at(w, 6, y), M.wood);
  w.set(at(w, 5, 10), M.vine);
  advance(w, 300);
  assert(count(w, M.vine) > 2, 'the shoot crept up along the boards');
  const drink = new World(7, 10);
  floor(drink);
  drink.set(at(drink, 3, 8), M.vine);
  drink.set(at(drink, 3, 7), M.water);
  advance(drink, 200);
  assert.equal(count(drink, M.water), 0, 'it wrings the water out of the cell');
  assert.equal(count(drink, M.vine), 2, 'and grows into it');
});

test('the palette finds the new materials by their Polish names', () => {
  assert(matches(M.soil, 'ziemia') && matches(M.soil, 'gleba'), 'soil answers to gleba and ziemia');
  assert(matches(M.vine, 'pnacz') && matches(M.vine, 'bluszcz'), 'vine answers to pnacz and bluszcz');
});

test('frost presses ice crystals out of damp humus', () => {
  const w = new World(7, 10);
  floor(w);
  for (let x = 0; x < 7; x++) w.set(at(w, x, 8), M.soil, -12);
  const cell = at(w, 3, 8);
  w.content[cell] = 4;
  advance(w, 20);
  assert(w.kind.includes(M.ice), 'the frost crystallised the pore water');
  assert(w.content[cell] < 4, 'and the pores emptied');
});

test('dry humus smoulders at a hot touch, steaming mud does not burn', () => {
  const dry = new World(7, 10);
  floor(dry);
  dry.set(at(dry, 3, 5), M.soil, 380);
  advance(dry, 3);
  assert(dry.kind.includes(M.fire) || dry.kind.includes(M.ash), 'the dry humus caught');
  const wet = new World(7, 10);
  floor(wet);
  wet.set(at(wet, 3, 5), M.soil, 380);
  wet.content[at(wet, 3, 5)] = 6;
  advance(wet, 4);
  assert.equal(count(wet, M.fire), 0, 'the soil steams off its water before any flame');
});

test('lava roasts humus: it fuses and sets as sterile gravel', () => {
  const w = new World(7, 10);
  floor(w);
  w.set(at(w, 3, 5), M.soil, 1100);
  advance(w, 2);
  assert.equal(count(w, M.lava), 1, 'above 983 °C the humus burns out and fuses');
  w.temp[w.kind.indexOf(M.lava)] = 40;
  advance(w, 2);
  assert.equal(count(w, M.gravel), 1, 'what cools down is sterile gravel, not soil');
});

test('a watered seed grows a branching tree: a wooden trunk, branches and a leafy crown', () => {
  const W = 41, H = 60, w = new World(W, H);
  floor(w);
  for (let x = 0; x < W; x++) { w.set(at(w, x, H - 2), M.sponge); w.content[at(w, x, H - 2)] = 12; }
  w.set(at(w, 20, H - 3), M.seed);
  advance(w, 900); // the tree is grown in about 9 s
  assert.equal(count(w, M.seed), 0, 'the seed sprouted');
  const cells = (k: number) => { const out: [number, number][] = []; for (let i = 0; i < w.kind.length; i++) if (w.kind[i] === k) out.push([i % W, Math.floor(i / W)]); return out; };
  const wood = cells(M.wood), leaves = cells(M.plant);
  assert.ok(wood.length >= 12, `a trunk and branches of wood (${wood.length} cells)`);
  assert.ok(leaves.length >= 10, `a crown of leaves (${leaves.length} cells)`);
  const top = Math.min(...wood.map(([, y]) => y));
  assert.ok(H - 3 - top >= 10, `it grew tall (${H - 3 - top} rows)`);
  const xs = wood.map(([x]) => x);
  assert.ok(Math.min(...xs) < 18 && Math.max(...xs) > 22, 'and branched out to both sides');
  advance(w, 600);
  assert.ok(count(w, M.plant) >= leaves.length * .8, 'the crown does not wither: the tree waters its leaves');
});
