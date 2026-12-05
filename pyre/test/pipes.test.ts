// TPT's PIPE/PPIP in Pyre's frame: the pipe network carries cargo along its
// heading, gates like the pumps, and the burst pops the pipe.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world.ts';
import { M } from '../src/materials.ts';

const count = (w: World, k: number) => {
  let n = 0;
  for (let i = 0; i < w.kind.length; i++) if (w.kind[i] === k) n++;
  return n;
};
const advance = (w: World, steps: number) => { for (let n = 0; n < steps; n++) w.step(); };
const line = (w: World, x0: number, y: number, len: number) => {
  for (let x = x0; x < x0 + len; x++) w.set(y * w.width + x, M.pipe);
};
const floor = (w: World, x0: number, x1: number, y: number) => {
  for (let x = x0; x <= x1; x++) w.set(y * w.width + x, M.wall);
};

test('a pipe line carries sand from one end to the other', () => {
  const W = 30, H = 12, w = new World(W, H);
  floor(w, 2, 20, 7);
  line(w, 5, 6, 12);            // pipes at x5..16, y6
  w.set(6 * W + 4, M.sand);     // sand resting against the left tip
  advance(w, 60);
  assert.strictEqual(count(w, M.sand), 1, 'the sand survived the ride');
  assert.strictEqual(count(w, M.pipe), 12, 'and every pipe is still a pipe');
  const idx = w.kind.indexOf(M.sand);
  assert.ok(idx % W > 16, `it stepped out past the far end (x ${idx % W})`);
});

test('the pipe carries a liquid and keeps some of its heat', () => {
  const W = 30, H = 12, w = new World(W, H);
  floor(w, 2, 14, 7);
  line(w, 5, 6, 4);
  w.set(6 * W + 4, M.water, 80); // hot water resting at the intake
  advance(w, 40);
  const idx = w.kind.indexOf(M.water);
  assert.ok(idx >= 0, 'the water rode the line');
  assert.ok(w.temp[idx] > 30, `and came out warm, not ambient (${w.temp[idx].toFixed(0)} °C)`);
});

test('a sealed dead end keeps its cargo waiting', () => {
  const W = 16, H = 16, w = new World(W, H);
  floor(w, 2, 14, 9);
  w.set(8 * W + 8, M.pipe);   // the lone pipe
  w.set(8 * W + 9, M.wall);   // right: a wall — the heading runs into it
  w.set(7 * W + 8, M.wall);   // above: a wall; below is the floor
  w.set(8 * W + 7, M.sand);   // sand resting at the open left intake
  advance(w, 60);
  assert.strictEqual(count(w, M.pipe), 1, 'the stub stands');
  assert.strictEqual(w.kind.indexOf(M.sand), -1, 'the sand rides as cargo, never lost');
});

test('a junction sends cargo straight on', () => {
  const W = 24, H = 16, w = new World(W, H);
  floor(w, 2, 16, 9);
  line(w, 4, 8, 9);             // the main line x4..12 at y8
  for (let y = 4; y < 8; y++) w.set(y * W + 8, M.pipe); // a branch up at x8
  w.set(8 * W + 3, M.sand);
  advance(w, 80);
  const idx = w.kind.indexOf(M.sand);
  assert.ok(idx >= 0, 'the sand came out somewhere');
  assert.ok(idx % W > 12, `it ran straight past the branch (x ${idx % W}, y ${(idx / W) | 0})`);
});

test('the silicon gate pauses the line and the spark runs it again', () => {
  const W = 30, H = 12, w = new World(W, H);
  floor(w, 2, 20, 7);
  line(w, 5, 6, 10);            // pipes x5..14 at y6
  w.set(5 * W + 5, M.nSilicon); // above the intake tip
  w.set(4 * W + 5, M.battery);  // the battery feeds the silicon
  advance(w, 40);               // let the gate latch on real pulses first
  w.set(6 * W + 4, M.sand);
  advance(w, 60);
  const paused = w.kind.indexOf(M.sand);
  assert.ok(paused >= 0 && paused % W === 4, 'the paused line never touched the sand');
  // Cut the circuit, then a hand spark at the intake tip runs the line again.
  w.set(4 * W + 5, M.empty);
  w.set(5 * W + 5, M.empty);
  w.set(5 * W + 5, M.spark, 900);
  advance(w, 60);
  const out = w.kind.indexOf(M.sand);
  assert.ok(out >= 0 && out % W > 14, `the spark set the line running (sand at x ${out < 0 ? '?' : out % W})`);
});

test('the pipe bursts past its pressure and vents', () => {
  const W = 16, H = 16, w = new World(W, H);
  line(w, 4, 8, 6);
  w.air.pressure.fill(7);
  advance(w, 2);
  assert.strictEqual(count(w, M.pipe), 0, 'the line popped');
});
