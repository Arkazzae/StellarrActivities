import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world.ts';
import { M } from '../src/materials.ts';
import { matches } from '../src/palette.ts';

const advance = (w: World, steps: number) => { for (let n = 0; n < steps; n++) w.step(); };
const count = (w: World, k: number) => w.kind.reduce((n, v) => n + Number(v === k), 0);
const floor = (w: World, k = M.rock) => { for (let x = 0; x < w.width; x++) w.set((w.height - 1) * w.width + x, k); };
const at = (w: World, x: number, y: number) => y * w.width + x;

test('the seed needs its bed under it and air over it, PT style', () => {
  const beds = new World(9, 12);
  floor(beds);
  for (let x = 0; x < 6; x++) for (let y = 9; y <= 10; y++) beds.set(at(beds, x, y), M.sand);
  beds.set(at(beds, 2, 8), M.seed);    // C: sand under it, droplet beside it — sprouts
  beds.set(at(beds, 1, 8), M.water);
  beds.set(at(beds, 7, 10), M.seed);   // B: droplet and air, but bare rock under it
  beds.set(at(beds, 7, 9), M.water);
  advance(beds, 120);
  assert.equal(count(beds, M.seed), 1, 'the grain over bare rock never roots');
  assert.equal(count(beds, M.plant), 2, 'only the grain over open sandy soil sprouts (seed + water cell)');
  const lid = new World(5, 8);
  floor(lid);
  lid.set(at(lid, 2, 6), M.sponge);
  lid.content[at(lid, 2, 6)] = 4;      // moisture right under the grain
  lid.set(at(lid, 2, 5), M.seed);
  lid.set(at(lid, 2, 4), M.rock);      // ...yet no room for the sprout overhead
  advance(lid, 60);
  assert.equal(count(lid, M.seed), 1, 'sealed under a slab the grain sleeps');
});

test('a wet sponge or wet soil bed sprouts seeds without a free droplet', () => {
  const spongeBed = new World(7, 10);
  floor(spongeBed);
  for (let x = 0; x < 7; x++) spongeBed.set(at(spongeBed, x, 8), M.sponge);
  spongeBed.content[at(spongeBed, 3, 8)] = 4;  // water stored in the pores
  spongeBed.set(at(spongeBed, 3, 7), M.seed);
  advance(spongeBed, 30);
  assert.equal(count(spongeBed, M.seed), 0, 'the grain drank from the sponge pores');
  assert.equal(count(spongeBed, M.plant), 1, 'and sprouted');

  const soilBed = new World(7, 10);
  floor(soilBed);
  for (let x = 0; x < 7; x++) soilBed.set(at(soilBed, x, 8), M.soil);
  soilBed.content[at(soilBed, 3, 8)] = 4;
  soilBed.set(at(soilBed, 3, 7), M.seed);
  advance(soilBed, 30);
  assert.equal(count(soilBed, M.plant), 1, 'humus sprouts seeds the same way');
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
