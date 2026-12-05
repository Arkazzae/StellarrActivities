// TPT's SOAP: the liquid that foams under pressure and floats — the last
// big material of the master diff.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world.ts';
import { M } from '../src/materials.ts';

const sealed = (w: World) => {
  for (let x = 0; x < w.width; x++) { w.set(x, M.wall); w.set((w.height - 1) * w.width + x, M.wall); }
  for (let y = 0; y < w.height; y++) { w.set(y * w.width, M.wall); w.set(y * w.width + w.width - 1, M.wall); }
};

test('plain soap is a quiet liquid', () => {
  const W = 16;
  const w = new World(W, W);
  sealed(w);
  w.set(4 * W + 8, M.soap);
  for (let n = 0; n < 30; n++) w.step();
  const at = w.kind.indexOf(M.soap);
  assert.ok(at >= 0, 'the soap endured');
  assert.strictEqual(w.content[at], 0, 'no pressure, no foam');
  assert.ok(Math.floor(at / W) >= 12, `it settled like a liquid (row ${Math.floor(at / W)})`);
});

test('pressure foams the soap with a counter of ten', () => {
  const W = 16;
  const w = new World(W, W);
  sealed(w);
  w.set(8 * W + 8, M.soap);
  w.air.pressure.fill(0.5); // past the soap's 0.25
  w.step();
  // The foam may have fallen a row in the same step: track it, don't trust the index.
  let at = w.kind.indexOf(M.soap);
  assert.strictEqual(w.content[at], 1, 'the bubble flag is on');
  assert.strictEqual(w.life[at], 10, 'the born counter of ten');
  // No pressure from here: the bubble still rises, but its counter runs.
  for (let n = 0; n < 12; n++) w.step();
  at = w.kind.indexOf(M.soap);
  assert.ok(w.life[at] === 0 || w.content[at] === 0, 'the counter ran out');
});

test('the bubble floats up through the air', () => {
  const W = 16;
  const w = new World(W, W);
  sealed(w);
  w.set(14 * W + 8, M.soap);
  let y = 14;
  for (let n = 0; n < 20; n++) {
    w.air.pressure.fill(0.5);
    w.step();
    const at = w.kind.indexOf(M.soap);
    if (at >= 0) y = Math.floor(at / W);
  }
  assert.ok(y <= 4, `the foam climbed from row 14 to row ${y}`);
});

test('the frozen bubble does not float', () => {
  const W = 16;
  const w = new World(W, W);
  sealed(w);
  const i = 14 * W + 8;
  w.set(i, M.soap);
  w.air.pressure.fill(0.5);
  w.step(); // foam it
  for (let n = 0; n < 15; n++) {
    w.air.pressure.fill(0.5);
    const at = w.kind.indexOf(M.soap);
    if (at >= 0) w.temp[at] = -30; // colder than the source's 248.15 K
    w.step();
  }
  const at = w.kind.indexOf(M.soap);
  assert.ok(at >= 0 && Math.floor(at / W) >= 12, `the frozen foam stayed put (row ${Math.floor(at / W)})`);
});

test('an alone bubble melts back; a pair of bubbles stands', () => {
  const W = 16;
  const w = new World(W, W);
  sealed(w);
  // Three grains locked in pockets — lids above and walls beside, because
  // a liquid spreads sideways before a bubble can rise, and the foam must
  // stay put to be checked.
  w.set(13 * W + 4, M.wall); w.set(14 * W + 3, M.wall); w.set(14 * W + 5, M.wall);
  w.set(13 * W + 10, M.wall); w.set(13 * W + 11, M.wall);
  w.set(14 * W + 9, M.wall); w.set(14 * W + 12, M.wall);
  w.set(14 * W + 4, M.soap);
  w.set(14 * W + 10, M.soap);
  w.set(14 * W + 11, M.soap);
  w.air.pressure.fill(0.5);
  w.step(); // one stir foams all three
  w.air.pressure.fill(0); // the stir is over: no pressure to re-foam with
  let foam = 0;
  for (let i = 0; i < w.kind.length; i++) if (w.kind[i] === M.soap && w.content[i]) foam++;
  assert.strictEqual(foam, 3, 'one stir foamed all three');
  // No pressure from here: the counters run, and the alone grain collapses
  // while the pair keeps its mate.
  for (let n = 0; n < 15; n++) w.step();
  foam = 0;
  let plain = 0;
  for (let i = 0; i < w.kind.length; i++) {
    if (w.kind[i] !== M.soap) continue;
    if (w.content[i]) foam++; else plain++;
  }
  assert.strictEqual(foam, 2, 'the pair of bubbles stands');
  assert.strictEqual(plain, 1, 'the alone bubble melted back into plain soap');
});

test('the soap shares its momentum with oil', () => {
  const W = 16;
  const w = new World(W, W);
  sealed(w);
  w.set(8 * W + 8, M.soap);
  w.set(8 * W + 9, M.oil);
  w.fall[8 * W + 8] = 0; w.fall[8 * W + 9] = 2;
  w.step();
  // Both were adrift: track them, the way the foam leaves them — closer
  // in momentum than they started.
  const sAt = w.kind.indexOf(M.soap);
  assert.ok(w.fall[sAt] > 0.4, `the soap took the oil's momentum (${w.fall[sAt].toFixed(2)})`);
});
