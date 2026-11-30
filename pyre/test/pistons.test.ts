import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world.ts';
import { M } from '../src/materials.ts';
import { packWorld, unpackWorld } from '../src/snapshot.ts';

const advance = (w: World, ticks: number) => { for (let n = 0; n < ticks; n++) w.step(); };
const count = (w: World, k: number) => w.kind.reduce((acc, v) => acc + Number(v === k), 0);
// The cells of the beam along one row, as x coordinates.
const beamRow = (w: World, y: number) => {
  const xs: number[] = [];
  for (let x = 0; x < w.width; x++) if (w.kind[y * w.width + x] === M.frame) xs.push(x);
  return xs;
};

test('the hand spark drives the ram out and nSilicon reels the beam home', () => {
  const W = 24;
  const w = new World(W, 16);
  const at = (x: number, y: number) => y * W + x;
  for (let x = 0; x < W; x++) w.set(at(x, 15), M.rock);
  const piston = at(6, 8);
  w.set(piston, M.piston);
  w.set(at(7, 8), M.frame);
  w.set(at(8, 8), M.frame);
  w.set(at(6, 7), M.nSilicon);
  w.set(at(5, 7), M.battery);
  const before = w.count;
  assert.equal(w.content[piston], 0, 'a freshly painted piston sits retracted');
  assert.deepEqual(beamRow(w, 8), [7, 8], 'the beam starts seated in the port');
  w.brush(6, 8, 0, 'spark', M.empty);
  assert.equal(w.content[piston], 1, 'the hand spark sends the ram out');
  advance(w, 3);
  assert.deepEqual(beamRow(w, 8), [10, 11], 'the beam walked exactly one cell per tick');
  assert.equal(w.kind[at(7, 8)], 0, 'the open port stands empty while extended');
  assert.equal(w.count, before, 'the extension never grew or lost a particle');
  // The doped-silicon gate retracts the very same cluster.
  advance(w, 40);
  assert.equal(w.content[piston], 0, 'the nSilicon gate retracted the ram');
  assert.deepEqual(beamRow(w, 8), [7, 8], 'the beam sat back down into its port');
  advance(w, 20);
  assert.deepEqual(beamRow(w, 8), [7, 8], 'a seated beam stays put');
  assert.equal(w.count, before, 'the round trip kept every particle');
});

test('krzem P walks the beam out and krzem N reels it back', () => {
  const W = 24;
  const w = new World(W, 16);
  const at = (x: number, y: number) => y * W + x;
  for (let x = 0; x < W; x++) w.set(at(x, 15), M.rock);
  const piston = at(6, 8);
  w.set(piston, M.piston);
  w.set(at(7, 8), M.frame);
  w.set(at(8, 8), M.frame);
  w.set(at(6, 7), M.pSilicon);
  w.set(at(5, 7), M.battery);
  advance(w, 40);
  assert.equal(w.content[piston], 1, 'the pSilicon line opened the piston cluster');
  const tip = beamRow(w, 8).at(-1)!;
  assert(tip > 8, `the silicon pulse walked the beam out to x=${tip}`);
  w.set(at(6, 7), M.nSilicon);
  advance(w, 60);
  assert.deepEqual(beamRow(w, 8), [7, 8], 'krzem N reeled the whole beam home');
});

test('the beam sweeps sand and water down a sealed tube without losing anything', () => {
  const W = 24, H = 11;
  const w = new World(W, H);
  const at = (x: number, y: number) => y * W + x;
  for (let x = 1; x < W; x++) { w.set(at(x, 4), M.rock); w.set(at(x, 6), M.rock); }
  w.set(at(2, 5), M.piston);
  w.set(at(3, 5), M.frame);
  w.set(at(4, 5), M.frame);
  w.set(at(6, 5), M.sand);
  w.set(at(7, 5), M.sand);
  w.set(at(8, 5), M.water);
  w.set(at(9, 5), M.water);
  const before = w.count;
  w.brush(2, 5, 0, 'spark', M.empty);
  advance(w, 8);
  let pushed = 0;
  for (let x = 0; x < W; x++) if (w.kind[at(x, 5)] === M.sand && x >= 8) pushed++;
  assert.equal(pushed, 2, 'both grains got shoved down the tube');
  assert.equal(count(w, M.sand), 2, 'not a grain vanished in the sweep');
  assert.equal(count(w, M.water), 2, 'the water rode along intact');
  assert.equal(count(w, M.frame), 2, 'the beam kept both of its cells');
  assert.equal(w.count, before, 'the whole tube kept its exact particle count');
});

test('a wall across the lane jams the ram dead', () => {
  const W = 16;
  const w = new World(W, 16);
  const at = (x: number, y: number) => y * W + x;
  for (let x = 0; x < W; x++) w.set(at(x, 15), M.rock);
  const piston = at(4, 8);
  w.set(piston, M.piston);
  w.set(at(5, 8), M.frame);
  w.set(at(6, 8), M.frame);
  w.set(at(9, 8), M.wall);
  w.brush(4, 8, 0, 'spark', M.empty);
  advance(w, 20);
  assert.deepEqual(beamRow(w, 8), [7, 8], 'the beam stopped right before the wall');
  assert.equal(w.kind[at(9, 8)], M.wall, 'the wall shrugged off every shove');
  advance(w, 20);
  assert.deepEqual(beamRow(w, 8), [7, 8], 'a jammed ram stays jammed while switched on');
});

test('the ram compresses the trapped gas and the chamber pressure climbs', () => {
  const W = 24;
  const w = new World(W, 24);
  // A solid wall donut: one sealed 4 × 4 air block inside (same rig as the
  // pressure pump tests).
  for (let y = 8; y <= 19; y++) for (let x = 8; x <= 19; x++)
    if (x < 12 || x > 15 || y < 12 || y > 15) w.set(y * W + x, M.wall);
  const piston = 15 * W + 11; // sealed into the left wall, level with the floor
  w.set(piston, M.piston);
  w.set(15 * W + 12, M.frame);
  w.set(15 * W + 13, M.frame);
  for (let y = 12; y <= 15; y++) for (let x = 12; x <= 15; x++)
    if (w.kind[y * W + x] === M.empty) w.set(y * W + x, M.co2);
  const gas = count(w, M.co2);
  const before = w.count;
  w.brush(11, 15, 0, 'spark', M.empty);
  const a = w.air.map[15 * W + 15]; // the chamber's own air block
  advance(w, 10);
  const early = w.air.pressure[a];
  advance(w, 30);
  assert(early > 0, `the crushed pocket starts fighting back at once (${early})`);
  assert(w.air.pressure[a] > .5, `the ram keeps loading the gas (${w.air.pressure[a]})`);
  assert.deepEqual(beamRow(w, 15), [12, 13], 'the beam holds its ground against the compressed gas');
  assert.equal(count(w, M.co2), gas, 'not a breath of gas escaped the chamber');
  assert.equal(w.count, before, 'compression alone never changes the particle count');
});

test('a ceiling piston drives its beam down and reels it back up', () => {
  const W = 16;
  const w = new World(W, 20);
  const at = (x: number, y: number) => y * W + x;
  w.set(at(7, 4), M.piston);
  w.set(at(7, 5), M.frame);
  w.set(at(7, 6), M.frame);
  const beamYs = () => {
    const ys: number[] = [];
    for (let y = 0; y < 20; y++) if (w.kind[y * W + 7] === M.frame) ys.push(y);
    return ys;
  };
  w.brush(7, 4, 0, 'spark', M.empty);
  assert.deepEqual(beamYs(), [5, 6], 'the beam starts seated under the piston');
  advance(w, 3);
  assert.deepEqual(beamYs(), [8, 9], 'the vertical beam walked down one cell per tick');
  w.set(at(6, 4), M.nSilicon);
  w.set(at(5, 4), M.battery);
  advance(w, 40);
  assert.equal(w.content[at(7, 4)], 0, 'the nSilicon gate retracted the vertical ram');
  assert.deepEqual(beamYs(), [5, 6], 'the ram reeled the beam back up into the ceiling port');
});

test('a snapshot taken mid-stroke resumes the exact same extension', () => {
  const W = 24;
  const w = new World(W, 16);
  const at = (x: number, y: number) => y * W + x;
  for (let x = 0; x < W; x++) w.set(at(x, 15), M.rock);
  const piston = at(6, 8);
  w.set(piston, M.piston);
  w.set(at(7, 8), M.frame);
  w.set(at(8, 8), M.frame);
  w.brush(6, 8, 0, 'spark', M.empty);
  advance(w, 2);
  assert.deepEqual(beamRow(w, 8), [9, 10], 'the ram is caught mid-stroke');
  const bytes = packWorld(w);
  const copy = unpackWorld(bytes);
  assert.equal(copy.content[piston], 1, 'the extended state survived the codec');
  assert.equal(copy.meltProduct[piston], 2, 'the piston kept its port direction (right)');
  advance(w, 10);
  advance(copy, 10);
  assert.deepEqual(copy.kind, w.kind, 'both worlds walked on to the very same state');
  assert.deepEqual(beamRow(copy, 8), [19, 20], 'the restored piston keeps stroking out');
  assert.equal(copy.count, w.count);
});

// ---- The beam as one rigid body (after TPT's PSTN and FRME) ----------------

const frameCells = (w: World) => {
  const cells: [number, number][] = [];
  for (let i = 0; i < w.kind.length; i++) if (w.kind[i] === M.frame) cells.push([i % w.width, Math.floor(i / w.width)]);
  return cells;
};

test('a plate of rams drives its beam as one block: one blocked lane stops it all', () => {
  const W = 9, H = 16, w = new World(W, H);
  const at = (x: number, y: number) => y * W + x;
  for (let x = 3; x <= 5; x++) {
    w.set(at(x, 13), M.piston);
    for (let y = 10; y <= 12; y++) w.set(at(x, y), M.frame);
  }
  w.set(at(4, 6), M.wall);
  w.brush(4, 13, 0, 'spark', M.empty);
  advance(w, 8);
  const rows = new Set(frameCells(w).map(([, y]) => y));
  assert.equal(frameCells(w).length, 9, 'no frame lost');
  assert.deepEqual([...rows].sort((a, b) => a - b), [7, 8, 9], 'the block stopped whole under the wall, no lane sheared off');
});

test('a T-shaped beam carries its crossbar with it', () => {
  const W = 15, H = 14, w = new World(W, H);
  const at = (x: number, y: number) => y * W + x;
  w.set(at(7, 11), M.piston);
  for (let y = 8; y <= 10; y++) w.set(at(7, y), M.frame);
  for (let x = 4; x <= 10; x++) w.set(at(x, 7), M.frame);
  w.brush(7, 11, 0, 'spark', M.empty);
  advance(w, 3);
  const cells = frameCells(w);
  assert.equal(cells.length, 10);
  assert.deepEqual(new Set(cells.filter(([x]) => x !== 7).map(([, y]) => y)), new Set([4]), 'the whole crossbar rose three rows with the stem');
});

test('the beam pushes a loose solid ahead of it, but a wall stops it', () => {
  const W = 20, w = new World(W, 3);
  const at = (x: number, y: number) => y * W + x;
  w.set(at(2, 1), M.piston);
  w.set(at(3, 1), M.frame);
  w.set(at(5, 1), M.wood);
  w.set(at(6, 1), M.glass);
  w.set(at(14, 1), M.wall);
  w.brush(2, 1, 0, 'spark', M.empty);
  advance(w, 20);
  assert.equal(w.kind[at(13, 1)], M.glass, 'the wood and glass were shoved up against the wall');
  assert.equal(w.kind[at(12, 1)], M.wood);
  assert.equal(w.kind[at(11, 1)], M.frame, 'where the beam stopped');
});

test('a retracting beam drags home the grains stuck to its face', () => {
  const W = 16, w = new World(W, 3);
  const at = (x: number, y: number) => y * W + x;
  for (let x = 0; x < W; x++) w.set(at(x, 2), M.rock);
  w.set(at(1, 1), M.piston);
  w.set(at(2, 1), M.frame);
  w.brush(1, 1, 0, 'spark', M.empty);
  advance(w, 4); // beam at x 6
  w.set(at(7, 1), M.sand);
  w.set(at(1, 0), M.nSilicon); w.set(at(0, 0), M.battery);
  advance(w, 40);
  assert.equal(w.kind[at(2, 1)], M.frame, 'the beam sat home');
  assert.equal(w.kind[at(3, 1)], M.sand, 'and the grain on its face came with it (TPT sticky frame)');
});

test('a seated piston finds a beam painted on another face', () => {
  const W = 9, w = new World(W, 9);
  const at = (x: number, y: number) => y * W + x;
  w.set(at(4, 4), M.piston);
  w.meltProduct[at(4, 4)] = 2; // it remembers a right-hand port, where nothing is now
  w.set(at(4, 3), M.frame);     // the beam sits on top instead
  w.brush(4, 4, 0, 'spark', M.empty);
  advance(w, 3);
  assert.equal(w.kind[at(4, 0)], M.frame, 'the ram drove the new beam up');
});
