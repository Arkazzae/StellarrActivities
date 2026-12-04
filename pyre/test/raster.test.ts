// The chamber pixels moved from the 2D canvas into Raster so Zorza could
// upload them as a texture. These tests pin the parts a WebGPU browser cannot
// catch from the outside: every view paints a full opaque frame, and the
// vector views hand the view their arrows as segments.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world.ts';
import { M, type View } from '../src/materials.ts';
import { collectOverlay, Overlay, Raster } from '../src/raster.ts';

const VIEWS: View[] = ['matter', 'heat', 'pressure', 'flow', 'gravity', 'velocity', 'life'];

test('every view paints a fully opaque frame', () => {
  const world = new World(24, 12);
  world.set(6 * 24 + 3, M.sand);
  world.set(7 * 24 + 3, M.water);
  const raster = new Raster(24, 12);
  for (const view of VIEWS) {
    raster.paint(world, view);
    for (let i = 3; i < raster.bytes.length; i += 4) assert.equal(raster.bytes[i], 255, view);
  }
});

test('empty cells keep the frame background and matter does not', () => {
  const world = new World(24, 12);
  const raster = new Raster(24, 12);
  raster.paint(world, 'matter');
  assert.deepEqual([...raster.bytes.subarray(0, 4)], [17, 18, 20, 255]);
  world.set(6 * 24 + 6, M.gold);
  world.step();
  raster.paint(world, 'matter');
  const o = (6 * 24 + 6) * 4;
  assert.notDeepEqual([...raster.bytes.subarray(o, o + 4)], [17, 18, 20, 255]);
});

test('a moving particle gives the velocity view a shaft and an arrowhead', () => {
  const world = new World(24, 12);
  world.set(4 * 24 + 4, M.sand);
  world.drift[4 * 24 + 4] = 3;
  const overlay = new Overlay(64);
  collectOverlay(world, 'velocity', overlay);
  assert.equal(overlay.n, 2);
  assert.ok(overlay.seg[2] > overlay.seg[0], 'the shaft points along the drift');
});

test('a still chamber collects no arrows', () => {
  const overlay = new Overlay(64);
  collectOverlay(new World(24, 12), 'velocity', overlay);
  collectOverlay(new World(24, 12), 'flow', overlay);
  collectOverlay(new World(24, 12), 'gravity', overlay);
  assert.equal(overlay.n, 0);
});
