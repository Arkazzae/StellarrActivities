// TPT's base: the corrosive alkaline liquor with its concentration of one
// to a hundred, born at seventy-six.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world.ts';
import { M } from '../src/materials.ts';

const count = (w: World, k: number) => {
  let n = 0;
  for (let i = 0; i < w.kind.length; i++) if (w.kind[i] === k) n++;
  return n;
};
const sealed = (w: World) => {
  for (let x = 0; x < w.width; x++) { w.set(x, M.wall); w.set((w.height - 1) * w.width + x, M.wall); }
  for (let y = 0; y < w.height; y++) { w.set(y * w.width, M.wall); w.set(y * w.width + w.width - 1, M.wall); }
};

test('the base is born at seventy-six', () => {
  const W = 14;
  const w = new World(W, W);
  sealed(w);
  w.set(10 * W + 6, M.base);
  assert.strictEqual(w.life[10 * W + 6], 76, 'the born concentration');
});

test('the water dilutes the base into a second cell', () => {
  const W = 14;
  const w = new World(W, W);
  sealed(w);
  // A pool of water along the floor with the base standing in it: the
  // pool keeps the contact alive while the liquids level themselves.
  for (let x = 5; x <= 12; x++) if (x !== 10) w.set(12 * W + x, M.water);
  w.set(12 * W + 10, M.base);
  let doubled = false;
  for (let n = 0; n < 150 && !doubled; n++) { w.step(); doubled = count(w, M.base) >= 2; }
  assert.ok(doubled, 'a water cell became base at half the concentration');
});

test('the base neutralizes the acid into brine', () => {
  const W = 14;
  const w = new World(W, W);
  sealed(w);
  // The same pool, with acid instead of water.
  for (let x = 5; x <= 12; x++) if (x !== 10) w.set(12 * W + x, M.acid);
  w.set(12 * W + 10, M.base);
  let brined = false;
  for (let n = 0; n < 80 && !brined; n++) { w.step(); brined = count(w, M.brine) >= 1; }
  assert.ok(brined, 'the acid traded its life for brine');
});

test('the concentrated base saponifies oil and rusts metal', () => {
  const W = 14;
  // Oil into soap at seventy-plus: both liquids settle on the floor side
  // by side, and the rule runs before the move.
  {
    const w = new World(W, W);
    sealed(w);
    w.set(12 * W + 6, M.base);
    w.life[12 * W + 6] = 80;
    w.set(12 * W + 7, M.oil);
    w.step();
    assert.ok(count(w, M.soap) >= 1, 'the oil became soap');
    assert.strictEqual(count(w, M.oil), 0, 'and the oil was spent');
  }
  // Metal into rust past ten, one step in ten: the metal is solid and
  // stays, and the base is held beside it while the roll runs.
  {
    const w = new World(W, W);
    sealed(w);
    w.set(12 * W + 7, M.metal);
    let rusted = false;
    for (let n = 0; n < 80 && !rusted; n++) {
      if (count(w, M.base) > 0) w.set(12 * W + 6, M.base);
      else w.set(12 * W + 6, M.base);
      w.step();
      rusted = count(w, M.rust) >= 1;
    }
    assert.ok(rusted, 'the conductive solid rusted');
  }
});

test('the base dissolves the soft wood', () => {
  const W = 14;
  const w = new World(W, W);
  sealed(w);
  w.set(12 * W + 7, M.wood); // hardness sixteen: soft, and past a third concentration
  w.set(12 * W + 6, M.base);
  let dissolved = false;
  for (let n = 0; n < 150 && !dissolved; n++) {
    if (count(w, M.base) > 0) w.set(12 * W + 6, M.base);
    w.step();
    dissolved = count(w, M.wood) === 0;
  }
  assert.ok(dissolved, 'the slow dissolve ate the wood');
});

test('the base freezes below minus a quarter of its concentration', () => {
  const W = 14;
  const w = new World(W, W);
  sealed(w);
  const b = 10 * W + 6;
  w.set(b, M.base);
  w.life[b] = 100; // the freezing point sits at minus twenty-five
  w.temp[b] = -30;
  w.step();
  assert.strictEqual(count(w, M.ice), 1, 'the cold froze it');
});

test('the concentration diffuses between base cells', () => {
  const W = 14;
  const w = new World(W, W);
  sealed(w);
  // A two-cell pocket on the floor: the liquids spread hard on open
  // ground, and the diffusion needs the pair to stay neighbours.
  w.set(12 * W + 5, M.wall);
  w.set(12 * W + 8, M.wall);
  w.set(11 * W + 6, M.wall);
  w.set(11 * W + 7, M.wall);
  const a = 12 * W + 6, b = 12 * W + 7;
  w.set(a, M.base);
  w.set(b, M.base);
  w.life[a] = 90;
  w.life[b] = 10;
  for (let n = 0; n < 5; n++) w.step();
  assert.ok(Math.abs(w.life[a] - w.life[b]) <= 2, `the gap closed (${w.life[a]} vs ${w.life[b]})`);
});
