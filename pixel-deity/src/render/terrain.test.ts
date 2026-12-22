import test from 'node:test';
import assert from 'node:assert/strict';
import { linearColor, shadeHex } from './colors.ts';
import { entityLayer, LAYER } from './lanes.ts';
import { tileRuns } from './terrain.ts';

test('changed tiles become few uploads that cover all of them', () => {
  const width = 100;
  const tiles = [205, 203, 209, 260, 301, 0, 99];
  const rects = tileRuns(tiles, width, 16);
  assert.deepEqual(rects.map((r) => [r.x / 16, r.y / 16, r.width / 16]).sort((a, b) => a[1] - b[1] || a[0] - b[0]), [[0, 0, 1], [99, 0, 1], [3, 2, 7], [60, 2, 1], [1, 3, 1]]);
  assert.ok(rects.every((r) => r.height === 16));
});

test('things lower on the map are drawn over things above them, under the sky', () => {
  assert.ok(entityLayer(10.7, 1) > entityLayer(10.5, 5, 3));
  assert.ok(entityLayer(0, 0) > LAYER.ripples);
  assert.ok(entityLayer(260, 7, 3) < LAYER.emotes);
});

test('colours are parsed once and shared', () => {
  assert.equal(linearColor('#336699'), linearColor('#336699'));
  assert.deepEqual([...linearColor('#ffffff')].map((v) => Math.round(v * 1000)), [1000, 1000, 1000]);
  assert.match(shadeHex('#808080', 0.5), /^#[0-9a-f]{6}$/);
});
