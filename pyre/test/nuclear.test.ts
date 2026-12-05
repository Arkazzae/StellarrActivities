// TPT's nuclear cluster (NEUT, DEUT, AMTR, ISOZ, PLUT) on Pyre's fields:
// the neutron shower, the fission shove, the annihilation and the
// concentration. Isotope-Z's stochastic decay only gets a range smoke test.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world.ts';
import { M } from '../src/materials.ts';
import { MIN_TEMPERATURE, MAX_TEMPERATURE } from '../src/temperature.ts';

const count = (w: World, k: number) => {
  let n = 0;
  for (let i = 0; i < w.kind.length; i++) if (w.kind[i] === k) n++;
  return n;
};
const peak = (w: World) => {
  let p = 0;
  for (let i = 0; i < w.air.pressure.length; i++) p = Math.max(p, w.air.pressure[i]);
  return p;
};

test('a neutron sets concentrated deuterium off into a shower of neutrons', () => {
  const w = new World(32, 32);
  w.set(16 * 32 + 16, M.deuterium, -100);
  w.life[16 * 32 + 16] = 100;
  w.set(15 * 32 + 16, M.neutron);
  w.life[15 * 32 + 16] = 500;
  w.step();
  assert.equal(w.kind[16 * 32 + 16], M.empty, 'the deuterium is gone');
  assert.ok(count(w, M.neutron) >= 2, 'the concentration became neutrons');
  assert.ok(peak(w) > 0, 'the blast pushes the air');
});

test('a neutron fissiles plutonium into lava or uranium with a shove', () => {
  const w = new World(32, 32);
  w.set(16 * 32 + 16, M.plutonium);
  w.set(15 * 32 + 16, M.neutron);
  w.life[15 * 32 + 16] = 500;
  w.step();
  const k = w.kind[16 * 32 + 16];
  assert.ok(k === M.lava || k === M.uranium, 'plutonium fissions');
  assert.ok(peak(w) > 0, 'the split pushes the air');
});

test('anti-matter annihilates its neighbour and then goes out', () => {
  const w = new World(32, 32);
  w.set(16 * 32 + 16, M.antiMatter);
  w.set(16 * 32 + 17, M.rock);
  // One neighbour: the tally climbs one a tick, so the rock faces all four
  // rolls of the annihilator instead of having them spread over two.
  for (let n = 0; n < 30 && w.kind[16 * 32 + 16] === M.antiMatter; n++) w.step();
  assert.notEqual(w.kind[16 * 32 + 16], M.antiMatter, 'four contacts and it is gone');
  assert.equal(count(w, M.rock), 0, 'the rock was annihilated');
});

test('cold deuterium concentrates into itself', () => {
  const w = new World(32, 32);
  w.set(16 * 32 + 16, M.deuterium, -100);
  w.set(16 * 32 + 17, M.deuterium, -100);
  for (let n = 0; n < 20; n++) w.step();
  const lives = [w.life[16 * 32 + 16], w.life[16 * 32 + 17]];
  assert.ok(count(w, M.deuterium) === 1 || Math.max(lives[0], lives[1]) > 10,
    'one drop swallowed the other');
});

test('isotope-Z sits under negative pressure without leaving the range', () => {
  const w = new World(32, 32);
  w.set(16 * 32 + 16, M.isotopeZ);
  w.air.pressure.fill(-12);
  for (let n = 0; n < 300; n++) {
    w.step();
    for (let i = 0; i < w.temp.length; i++) {
      assert.ok(w.temp[i] >= MIN_TEMPERATURE && w.temp[i] <= MAX_TEMPERATURE);
    }
  }
  // It is a liquid: wherever it settled, it is still isotope-Z or its flash.
  assert.ok(count(w, M.isotopeZ) + count(w, M.plasma) >= 1);
});