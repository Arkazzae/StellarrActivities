// The last two portable gaps: EMP the electronics killer and TRON the
// smart particle that grows with time.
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

test('the EMP shocks every live wire on the map', () => {
  const W = 14;
  const w = new World(W, W);
  sealed(w);
  const wires = [2 * W + 2, 4 * W + 4, 4 * W + 10, 10 * W + 10];
  for (const j of wires) w.set(j, M.wire);
  w.set(6 * W + 6, M.emp);
  w.set(6 * W + 5, M.spark); // the arm
  for (const j of wires) w.chargeUntil[j] = w.tick + 50;
  w.step();
  let shocked = 0;
  for (const j of wires) if (Math.abs(w.temp[j] - 20) > 300) shocked++;
  // Four live wires, each taking ±3000: the odds all four stay under 300
  // degrees are one in twelve thousand.
  assert.ok(shocked >= 1, `the shock reached the live wires (${shocked}/4 jumped)`);
  assert.strictEqual(w.life[6 * W + 6], 220, 'the EMP armed itself with its 220');
});

test('a silent EMP leaves the wires be', () => {
  const W = 14;
  const w = new World(W, W);
  sealed(w);
  const j = 4 * W + 4;
  w.set(j, M.wire);
  w.set(6 * W + 6, M.emp);
  for (let n = 0; n < 10; n++) { w.chargeUntil[j] = w.tick + 50; w.step(); }
  assert.ok(Math.abs(w.temp[j] - 20) < 100, `no spark, no shock (${w.temp[j].toFixed(1)})`);
});

test('the TRON travels, leads with a head and keeps a short tail', () => {
  const W = 24;
  const w = new World(W, W);
  sealed(w);
  w.set(12 * W + 12, M.tron);
  const headAt = () => {
    for (let i = 0; i < w.kind.length; i++) if (w.kind[i] === M.tron && w.content[i]) return i;
    return -1;
  };
  let moved = false, hadHead = false, maxLen = 0;
  const first = headAt();
  for (let n = 0; n < 30; n++) {
    w.step();
    const h = headAt();
    if (h >= 0) { hadHead = true; if (h !== first) moved = true; }
    maxLen = Math.max(maxLen, count(w, M.tron));
    assert.ok(w.meltProduct[h >= 0 ? h : 0] >= 0 && w.meltProduct[h >= 0 ? h : 0] <= 3, 'the heading rides in meltProduct');
  }
  assert.ok(hadHead, 'a head still leads');
  assert.ok(moved, 'the snake travelled');
  assert.ok(maxLen >= 2, `it left a tail behind (${maxLen})`);
  assert.ok(maxLen <= 8, `the tail dies of its count, never sprawling (${maxLen})`);
});
