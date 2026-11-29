import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WORLD_HEIGHT, WORLD_WIDTH, clampView, home, percent, pinch, showsWhole, visibleFraction, wholeView, zoomAt } from '../src/viewport.ts';

const W = WORLD_WIDTH, H = WORLD_HEIGHT;

test('the fixed chamber is 16:9 with 100–115 thousand cells', () => {
  assert.equal(W / H, 16 / 9);
  assert.ok(W * H >= 100000 && W * H <= 115000);
});

test('a landscape stage shows the whole chamber, centred', () => {
  const v = home(1056, 772, W, H);
  assert.ok(v.scale > 2.3 && v.scale < 2.4);
  assert.ok(Math.abs(v.x - (1056 - W * v.scale) / 2) < 1e-9);
  assert.ok(showsWhole(visibleFraction(v, 1056, 772, W, H)));
});

test('a portrait phone fills the height and pans sideways', () => {
  const v = home(390, 645, W, H);
  assert.ok(Math.abs(v.scale - 645 / H) < 1e-9);
  const seen = visibleFraction(v, 390, 645, W, H);
  assert.ok(seen.width < 0.5);
  assert.equal(seen.height, 1);
});

test('zooming keeps the cell under the cursor in place', () => {
  const v = wholeView(1056, 772, W, H);
  const cx = 700, cy = 400;
  const cellX = (cx - v.x) / v.scale, cellY = (cy - v.y) / v.scale;
  const z = zoomAt(v, 2.5, cx, cy);
  assert.ok(Math.abs((cx - z.x) / z.scale - cellX) < 1e-9);
  assert.ok(Math.abs((cy - z.y) / z.scale - cellY) < 1e-9);
});

test('zoom is capped at 16 px per cell', () => {
  assert.equal(zoomAt(wholeView(1056, 772, W, H), 100, 0, 0).scale, 16);
});

test('a zoomed chamber cannot slide past the stage edges', () => {
  const z = clampView({ scale: 6, x: 500, y: -5000 }, 1056, 772, W, H);
  assert.equal(z.x, 0);
  assert.equal(z.y, 772 - H * 6);
});

test('pinch scales by the finger spread around the midpoint', () => {
  const start = { scale: 2, x: 0, y: 0 };
  const p = pinch(start, [100, 100], 100, [100, 100], 200);
  assert.equal(p.scale, 4);
  assert.equal(p.x, -100);
  assert.equal(p.y, -100);
});

test('zoom reads as a whole percentage', () => {
  assert.equal(percent(2.389), '239%');
});
