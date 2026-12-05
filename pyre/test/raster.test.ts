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

test('fire lights its own body and the room around it', () => {
  const world = new World(48, 24);
  for (let y = 10; y < 14; y++) for (let x = 22; x < 26; x++) world.set(y * 48 + x, M.fire, 500, 200);
  const raster = new Raster(48, 24);
  raster.paint(world, 'matter');
  const at = (x: number, y: number) => raster.bytes[(y * 48 + x) * 4];
  // The body itself: fire's own bright colour, well past the sky.
  assert.ok(at(24, 12) > 120, 'the fire body burns bright');
  // The room: the screen halo plus the wide additive tail light the air
  // several cells away, where the background (17) cannot reach.
  assert.ok(at(32, 12) > 17, `eight cells out the room still lights: ${at(32, 12)}`);
  assert.ok(at(24, 2) > 17 || at(24, 22) > 17, 'the light escapes sideways too');
});

test('hot metal whites out before its melt and cold metal does not', () => {
  const hot = new World(24, 12), cold = new World(24, 12);
  hot.set(6 * 24 + 5, M.metal, 4000);
  cold.set(6 * 24 + 5, M.metal, 20, 128);
  const rh = new Raster(24, 12), rc = new Raster(24, 12);
  rh.paint(hot, 'matter');
  rc.paint(cold, 'matter');
  const o = (6 * 24 + 5) * 4;
  const h = rh.bytes[o], c = rc.bytes[o];
  assert.ok(h > 200, `white-hot metal reads white-hot: ${h}`);
  assert.ok(h > c + 60, `and far brighter than the cold one: ${c}`);
  // The halo follows the heat: the air beside it lights up too.
  assert.ok(rh.bytes[(6 * 24 + 9) * 4] > 17, 'a hot block lights its neighbours');
});
