// TPT's refrigerant pair: the gas RFRG and its hidden liquid RFGL, sitting
// at a pressure threshold, their temperature riding the pressure every step
// — compression heats, expansion cools — and the caustic gas's one special,
// oil vapour over pressure collapsing into the gas.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world.ts';
import { M, type Material } from '../src/materials.ts';
import { diffusion, acidVuln } from '../src/properties.ts';

const count = (w: World, k: number) => {
  let n = 0;
  for (let i = 0; i < w.kind.length; i++) if (w.kind[i] === k) n++;
  return n;
};
const advance = (w: World, steps: number) => { for (let n = 0; n < steps; n++) w.step(); };
const chamber = (fill: Material, W = 12, H = 12) => {
  const w = new World(W, H);
  for (let x = 0; x < W; x++) { w.set(x, M.wall); w.set((H - 1) * W + x, M.wall); }
  for (let y = 0; y < H; y++) { w.set(y * W, M.wall); w.set(y * W + W - 1, M.wall); }
  for (let y = H - 4; y < H - 1; y++) for (let x = 1; x < W - 1; x++) w.set(y * W + x, fill);
  return w;
};
const meanTemp = (w: World, k: number) => {
  let s = 0, n = 0;
  for (let i = 0; i < w.kind.length; i++) if (w.kind[i] === k) { s += w.temp[i]; n++; }
  return n ? s / n : NaN;
};

test('the refrigerant pair sits at its pressure threshold', () => {
  const boil = chamber(M.refrigLiquid);
  advance(boil, 30);
  assert.strictEqual(count(boil, M.refrigLiquid), 0, 'the liquid boils at the ambient pressure');
  assert.strictEqual(count(boil, M.refrigGas), 30, 'every cell of it, as gas');
  const hold = chamber(M.refrigGas);
  advance(hold, 30);
  assert.strictEqual(count(hold, M.refrigGas), 30, 'the gas holds at the ambient pressure');
});

test('pressure holds the liquid and collapses the gas', () => {
  const w = chamber(M.refrigGas);
  w.air.pressure.fill(3);
  advance(w, 30);
  assert.strictEqual(count(w, M.refrigGas), 0, 'the gas condenses above the threshold');
  assert.strictEqual(count(w, M.refrigLiquid), 30, 'every cell of it, as liquid');
  const liq = chamber(M.refrigLiquid);
  liq.air.pressure.fill(3);
  advance(liq, 30);
  assert.strictEqual(count(liq, M.refrigLiquid), 30, 'and the liquid holds under that pressure');
});

test('compression heats the refrigerant and expansion cools it', () => {
  const w = chamber(M.refrigLiquid);
  w.air.pressure.fill(3);
  advance(w, 5);
  assert.ok(Math.abs(meanTemp(w, M.refrigLiquid) - 20) < 1, 'the held liquid sits at the ambient temperature');
  w.air.pressure.fill(8);
  w.step();
  const hot = meanTemp(w, M.refrigLiquid);
  assert.ok(hot > 80, `compression heated it to ${hot.toFixed(0)} °C`);
  w.air.pressure.fill(.2);
  w.step();
  const cold = meanTemp(w, M.refrigGas);
  assert.ok(cold < 0, `expansion cooled the boiled gas to ${cold.toFixed(0)} °C`);
});

test('caustic gas collapses oil vapour over pressure into refrigerant', () => {
  const w = new World(16, 16);
  for (let x = 0; x < 16; x++) { w.set(x, M.wall); w.set(15 * 16 + x, M.wall); }
  for (let y = 0; y < 16; y++) { w.set(y * 16, M.wall); w.set(y * 16 + 15, M.wall); }
  w.set(8 * 16 + 8, M.caustic);
  w.set(8 * 16 + 9, M.oilVapour);
  w.air.pressure.fill(2);
  advance(w, 2);
  assert.strictEqual(count(w, M.caustic) + count(w, M.oilVapour), 0, 'the pair is gone');
  assert.strictEqual(count(w, M.refrigGas) + count(w, M.refrigLiquid), 2, 'both cells collapsed into refrigerant');
  const calm = new World(16, 16);
  for (let x = 0; x < 16; x++) { calm.set(x, M.wall); calm.set(15 * 16 + x, M.wall); }
  for (let y = 0; y < 16; y++) { calm.set(y * 16, M.wall); calm.set(y * 16 + 15, M.wall); }
  calm.set(8 * 16 + 8, M.caustic);
  calm.set(8 * 16 + 9, M.oilVapour);
  advance(calm, 60);
  assert.strictEqual(count(calm, M.refrigGas) + count(calm, M.refrigLiquid), 0,
    'and without the pressure nothing collapses');
});

test('the refrigerant carries the source’s numbers', () => {
  assert.strictEqual(diffusion[M.refrigGas], Math.fround(1.3), 'RFRG spreads fast');
  assert.strictEqual(acidVuln[M.refrigLiquid], 21);
  assert.strictEqual(acidVuln[M.refrigGas], 21);
});
