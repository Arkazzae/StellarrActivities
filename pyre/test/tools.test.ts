import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world.ts';
import { M } from '../src/materials.ts';
import { inShape, shapeCells, shapeRadii } from '../src/brush.ts';
import { packRegion, pasteRegion, regionSize } from '../src/snapshot.ts';
import { Session } from '../src/session.ts';
import { loadScene } from '../src/scenes.ts';

const count = (w: World, k: number) => w.kind.reduce((n, v) => n + Number(v === k), 0);
const cellsOf = (shape: 'circle' | 'square' | 'triangle' | 'ellipse', r: number) => {
  const out: string[] = [];
  shapeCells(10, 10, r, shape, 30, 30, (x, y) => out.push(`${x - 10},${y - 10}`));
  return out;
};

test('brush shapes: circle, square, apex-up triangle and a 2:1 ellipse', () => {
  assert.equal(cellsOf('square', 2).length, 25);
  assert.equal(cellsOf('circle', 2).length, 13);
  const triangle = cellsOf('triangle', 2);
  assert.deepEqual(triangle.filter(c => c.endsWith(',-2')), ['0,-2'], 'a single apex cell on top');
  assert.equal(triangle.filter(c => c.endsWith(',2')).length, 5, 'the full base at the bottom');
  assert.deepEqual(shapeRadii(4, 'ellipse'), [4, 2]);
  const ellipse = cellsOf('ellipse', 4);
  assert.ok(ellipse.includes('4,0') && ellipse.includes('0,2') && !ellipse.includes('0,3'), 'wide and flat');
  assert.ok(inShape(0, 0, 1, 'triangle') && !inShape(1, -1, 1, 'triangle'));
  // Clipped at the chamber edge, never out of range.
  let visits = 0;
  shapeCells(0, 0, 3, 'square', 30, 30, (x, y) => { assert.ok(x >= 0 && y >= 0); visits++; });
  assert.equal(visits, 16);
});

test('replace mode paints only over the target material, at full density', () => {
  const w = new World(20, 10);
  for (let x = 0; x < 20; x++) { w.set(5 * 20 + x, M.water); w.set(6 * 20 + x, M.rock); }
  w.brush(10, 5, 3, 'draw', M.oil, 0, 0, 'square', 1, M.water);
  assert.equal(count(w, M.oil), 7, 'every water cell under the brush became oil');
  assert.equal(count(w, M.rock), 20, 'rock under the same brush stayed');
  assert.equal(count(w, M.empty), 200 - 40, 'empty cells were not painted');
});

test('field brushes: pressure, vacuum, strength, mixing and a gravity pull', () => {
  const w = new World(40, 40);
  const block = w.air.map[20 * 40 + 20];
  w.brush(20, 20, 3, 'press', M.sand);
  const once = w.air.pressure[block];
  assert.ok(once > 0);
  w.brush(20, 20, 3, 'press', M.sand, 0, 0, 'circle', 2);
  assert.ok(Math.abs(w.air.pressure[block] - 3 * once) < 1e-6, 'strength 2 pushes twice as hard');
  for (let n = 0; n < 40; n++) w.brush(20, 20, 3, 'press', M.sand, 0, 0, 'circle', 2);
  assert.equal(w.air.pressure[block], 12, 'clamped at +12');
  for (let n = 0; n < 60; n++) w.brush(20, 20, 3, 'vacuum', M.sand, 0, 0, 'circle', 2);
  assert.equal(w.air.pressure[block], -12, 'and at −12');
  // Mixing trades loose cells only.
  const mix = new World(20, 20);
  for (let y = 10; y < 20; y++) for (let x = 0; x < 20; x++) mix.set(y * 20 + x, y < 15 ? M.sand : M.water);
  mix.set(12 * 20 + 10, M.rock);
  for (let n = 0; n < 20; n++) mix.brush(10, 14, 4, 'mix', M.sand);
  assert.equal(mix.kind[12 * 20 + 10], M.rock, 'solids never move');
  assert.equal(count(mix, M.sand), 99, 'the rock took one sand cell; mixing only moves the rest');
  assert.equal(count(mix, M.water), 100);
  let waterHigh = 0;
  for (let i = 0; i < 15 * 20; i++) if (mix.kind[i] === M.water) waterHigh++;
  assert.ok(waterHigh > 0, 'some water was stirred up into the sand');
  // Gravity pull points every loose cell at the brush centre.
  const pull = new World(20, 20);
  pull.set(5 * 20 + 2, M.sand);
  pull.brush(8, 5, 6, 'grav', M.sand, 0, 0, 'square');
  assert.ok(pull.drift[5 * 20 + 2] > .8, 'a grain left of the centre is pulled right');
});

test('rectangles fill or outline every cell and erase emitters inside', () => {
  const w = new World(20, 12);
  w.rect(2, 2, 7, 5, false, M.sand, true);
  assert.equal(count(w, M.sand), 24, 'no grain gaps in a rectangle');
  w.rect(10, 2, 15, 6, false, M.rock, false);
  assert.equal(count(w, M.rock), 2 * 6 + 2 * 3, 'outline only');
  w.emitters.push({ x: 4, y: 3, material: M.sand, every: 5 });
  w.rect(0, 0, 8, 8, true, M.empty);
  assert.equal(count(w, M.sand), 0);
  assert.equal(w.emitters.length, 0);
  // The same thing through the session.
  const session = new Session(new World(20, 12));
  session.submit({ type: 'rect', x0: 1, y0: 1, x1: 3, y1: 3, erase: false, material: M.metal, filled: true });
  session.flush();
  assert.equal(count(session.world, M.metal), 9);
});

test('stamps keep every field, land rotated and mirrored, and only where they have particles', () => {
  const w = new World(30, 20);
  // An L of three cells with a falling grain, a piston pushing right and an emitter.
  w.set(2 * 30 + 2, M.metal, 300);
  w.set(3 * 30 + 2, M.sand);
  w.fall[3 * 30 + 2] = 2;
  w.drift[3 * 30 + 2] = 1;
  w.set(3 * 30 + 3, M.piston);
  w.meltProduct[3 * 30 + 3] = 2; // side 1 (right) + 1
  w.emitters.push({ x: 3, y: 2, material: M.water, every: 7 });
  w.chargeUntil[2 * 30 + 2] = w.tick + 5;
  const region = packRegion(w, 2, 2, 2, 2);
  assert.deepEqual(regionSize(region), { width: 2, height: 2 });

  const copy = new World(30, 20);
  copy.set(10 * 30 + 11, M.rock); // under the stamp's empty corner
  copy.tick = 100;
  pasteRegion(copy, region, 10, 10);
  assert.equal(copy.kind[10 * 30 + 10], M.metal);
  assert.equal(copy.temp[10 * 30 + 10], 300, 'temperature travels with the cell');
  assert.equal(copy.chargeUntil[10 * 30 + 10], 105, 'pulse timers are relative to the tick');
  assert.equal(copy.kind[11 * 30 + 10], M.sand);
  assert.equal(copy.fall[11 * 30 + 10], 2);
  assert.equal(copy.kind[11 * 30 + 11], M.piston);
  assert.equal(copy.kind[10 * 30 + 11], M.rock, 'the empty stamp corner leaves the cell under it alone');
  assert.equal(copy.count, 4);
  assert.deepEqual(copy.emitters, [{ x: 11, y: 10, material: M.water, every: 7 }]);

  // One clockwise quarter turn: (sx, sy) -> (1 - sy, sx) in a 2 × 2 stamp.
  const turned = new World(30, 20);
  pasteRegion(turned, region, 10, 10, 1);
  assert.equal(turned.kind[10 * 30 + 11], M.metal);
  assert.equal(turned.kind[10 * 30 + 10], M.sand);
  assert.equal(turned.fall[10 * 30 + 10], 1, 'down-right motion turns into down-left');
  assert.equal(turned.drift[10 * 30 + 10], -2);
  assert.equal(turned.kind[11 * 30 + 10], M.piston);
  assert.equal(turned.meltProduct[11 * 30 + 10], 3, 'the piston now pushes down');
  // Mirror: the piston faces left.
  const mirrored = new World(30, 20);
  pasteRegion(mirrored, region, 10, 10, 0, true);
  assert.equal(mirrored.kind[11 * 30 + 10], M.piston);
  assert.equal(mirrored.meltProduct[11 * 30 + 10], 4);
  assert.equal(mirrored.drift[11 * 30 + 11], -1);
});

test('a pasted stamp of a busy scene keeps the chamber consistent', () => {
  const w = new World(120, 70);
  loadScene(w, 'circuit');
  for (let n = 0; n < 30; n++) w.step();
  const region = packRegion(w, 30, 20, 60, 40);
  const target = new World(120, 70);
  pasteRegion(target, region, 0, 0, 3, true);
  let solid = 0;
  for (let i = 0; i < target.kind.length; i++) if (target.kind[i]) solid++;
  assert.equal(target.count, solid, 'the particle count is rebuilt');
  for (let n = 0; n < 40; n++) target.step();
  assert.ok(target.count > 0);
});
