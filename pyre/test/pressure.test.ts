// Pressure as a lasting player, after TPT's air: a sealed vessel keeps its
// pressure, an open room relaxes through the sky, and every continuous
// source settles at a bounded level instead of ratcheting to the limit.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world.ts';
import { M, type Material } from '../src/materials.ts';

const advance = (w: World, steps: number) => { for (let n = 0; n < steps; n++) w.step(); };
const W = 64, H = 64;
// A 40 × 40 room sealed by chamber wall, aligned to the air grid.
function sealedRoom() {
  const w = new World(W, H);
  for (let y = 8; y < 56; y++) for (let x = 8; x < 56; x++) if (x < 12 || x >= 52 || y < 12 || y >= 52) w.set(y * W + x, M.wall);
  return w;
}
const inside = (w: World) => {
  const out: number[] = [];
  for (let b = 0; b < w.air.pressure.length; b++) {
    const bx = b % w.air.cols, by = (b / w.air.cols) | 0;
    if (bx >= 3 && bx < 13 && by >= 3 && by < 13) out.push(b);
  }
  return out;
};
const mean = (w: World, blocks: number[]) => blocks.reduce((s, b) => s + w.air.pressure[b], 0) / blocks.length;

test('a sealed vessel keeps its pressure for good', () => {
  const w = sealedRoom(), room = inside(w);
  for (const b of room) w.air.pressure[b] = 8;
  advance(w, 400);
  assert.ok(mean(w, room) > 7.2, `after 10 s it still holds ${mean(w, room).toFixed(2)} of 8`);
});

test('a pressure pulse in a sealed vessel evens out without ringing for ever', () => {
  const w = sealedRoom(), room = inside(w);
  w.air.pressure[room[0]] = 12;
  advance(w, 400);
  const ps = room.map(b => w.air.pressure[b]);
  const spread = Math.max(...ps) - Math.min(...ps);
  assert.ok(spread < .1, `after 10 s the room is even (spread ${spread.toFixed(3)})`);
  assert.ok(Math.abs(mean(w, room) - 12 / room.length) < .02, 'and the pulse is conserved, spread over the room');
});

test('an open room relaxes through the sky, a blast in the open spreads and fades', () => {
  const w = new World(W, H);
  for (let b = 0; b < w.air.pressure.length; b++) w.air.pressure[b] = 6;
  advance(w, 400);
  let max = 0;
  for (const p of w.air.pressure) max = Math.max(max, Math.abs(p));
  assert.ok(max < .3, `a whole 64 × 64 room pumped to 6 is near ambient in 10 s (${max.toFixed(2)})`);
  const blast = new World(160, 100);
  for (let x = 0; x < 160; x++) blast.set(99 * 160 + x, M.rock);
  for (let y = 92; y < 98; y++) for (let x = 77; x < 83; x++) blast.set(y * 160 + x, M.gunpowder);
  blast.brush(80, 97, 0, 'spark', M.empty);
  advance(blast, 120);
  max = 0;
  for (const p of blast.air.pressure) max = Math.max(max, Math.abs(p));
  assert.ok(max < .5, `3 s after a blast in the open the air is calm again (${max.toFixed(2)})`);
});

test('continuous sources settle at a bounded pressure in a sealed room', () => {
  const settle = (fill: (w: World) => void, steps: number) => {
    const w = sealedRoom(), room = inside(w);
    fill(w);
    advance(w, steps);
    const a = mean(w, room);
    advance(w, 400);
    return [a, mean(w, room)];
  };
  // Lava on the floor, fire, plasma: they heat the air, and the heat sets the pressure.
  const [lavaA, lavaB] = settle(w => { for (let x = 16; x < 48; x++) w.set(50 * W + x, M.lava, 1200); }, 400);
  assert.ok(lavaB < 4, `lava under a sealed room settles (${lavaA.toFixed(2)} → ${lavaB.toFixed(2)})`);
  assert.ok(lavaB - lavaA < .6, 'and stops climbing');
  // A sealed boil-and-rain cycle: water over a hot floor under a cold lid.
  const [cycA, cycB] = settle(w => {
    for (let x = 12; x < 52; x++) { w.set(51 * W + x, M.heater, 300); w.set(12 * W + x, M.metal, -40); }
    for (let y = 46; y < 51; y++) for (let x = 12; x < 52; x++) w.set(y * W + x, M.water);
  }, 800);
  assert.ok(Math.abs(cycB) < 4 && Math.abs(cycB - cycA) < .8, `a sealed water cycle settles (${cycA.toFixed(2)} → ${cycB.toFixed(2)})`);
});

test('air that cools gives its pressure back', () => {
  // A heater floor warms the sealed room; then a cold floor cools it.
  const w = sealedRoom(), room = inside(w);
  for (let x = 12; x < 52; x++) w.set(51 * W + x, M.metal, 600);
  for (let n = 0; n < 300; n++) { for (let x = 12; x < 52; x++) w.temp[51 * W + x] = 600; w.step(); }
  const hot = mean(w, room);
  assert.ok(hot > .3, `the warmed air presses on the walls (${hot.toFixed(2)})`);
  // The cold floor cools the stratified room from below, so give it time.
  for (let n = 0; n < 900; n++) { for (let x = 12; x < 52; x++) w.temp[51 * W + x] = -100; w.step(); }
  assert.ok(mean(w, room) < hot * .4, `cooled, it lets go (${hot.toFixed(2)} → ${mean(w, room).toFixed(2)})`);
});
