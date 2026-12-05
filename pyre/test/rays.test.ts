// TPT's rays (ARAY, BRAY, CRAY, DRAY) wake on a spark beside them and walk a
// beam away from it: the wake, the walk, the adoption and the copy.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world.ts';
import { M } from '../src/materials.ts';

test('the ray emitter wakes on a spark and lights a beam of points', () => {
  const w = new World(48, 24);
  w.set(12 * 48 + 20, M.rayEmitter);
  w.set(11 * 48 + 20, M.spark);
  w.step();
  const points = (from: number, to: number) => {
    let n = 0;
    for (let y = from; y < to; y++) if (w.kind[y * 48 + 20] === M.rayPoint) n++;
    return n;
  };
  assert.ok(points(13, 24) >= 8, 'the beam walks away from the spark');
  // The spark wakes the emitter every step and re-lights the trace, so lift
  // it away before asking whether the trace fades.
  w.set(11 * 48 + 20, M.empty);
  for (let n = 0; n < 40; n++) w.step();
  assert.equal(points(13, 24), 0, 'the trace fades once the wake is gone');
});

test('the beam stops on matter and leaves a spark there', () => {
  const w = new World(48, 24);
  w.set(12 * 48 + 20, M.rayEmitter);
  w.set(11 * 48 + 20, M.spark);
  w.set(16 * 48 + 20, M.rock);
  w.step();
  assert.equal(w.kind[16 * 48 + 20], M.spark, 'matter catches the spark and stops the beam');
  let points = 0;
  for (let y = 13; y < 16; y++) if (w.kind[y * 48 + 20] === M.rayPoint) points++;
  assert.equal(points, 3, 'points only up to the wall');
});

test('the particle ray adopts a neighbour and fires it along the beam', () => {
  const w = new World(48, 24);
  w.set(12 * 48 + 20, M.particleRay);
  w.set(12 * 48 + 21, M.sand);
  w.set(11 * 48 + 20, M.spark);
  w.step();
  let sand = 0;
  for (let y = 13; y < 24; y++) if (w.kind[y * 48 + 20] === M.sand) sand++;
  assert.ok(sand >= 8, 'sand flies along the beam');
});

test('the duplicator ray copies the run ahead of it', () => {
  const w = new World(48, 24);
  w.set(12 * 48 + 20, M.dupRay);
  w.set(11 * 48 + 20, M.spark);
  for (let y = 14; y < 18; y++) w.set(y * 48 + 20, M.rock);
  w.step();
  let rock = 0;
  for (let y = 13; y < 24; y++) if (w.kind[y * 48 + 20] === M.rock) rock++;
  assert.ok(rock >= 6, 'the run plus its copy stand in the column');
});