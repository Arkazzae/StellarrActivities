// The third gap batch: HSWC the heat switch, INST the instant conductor,
// DLAY the temperature-delayed relay, ISZS the solid isotopZ, PVOD the
// powered void, RPEL the temperature field, the resist pair RSSS/RSST and
// the glow's finished chemistry.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world.ts';
import { M } from '../src/materials.ts';
import { conducts } from '../src/properties.ts';

const count = (w: World, k: number) => {
  let n = 0;
  for (let i = 0; i < w.kind.length; i++) if (w.kind[i] === k) n++;
  return n;
};
const sealed = (w: World) => {
  for (let x = 0; x < w.width; x++) { w.set(x, M.wall); w.set((w.height - 1) * w.width + x, M.wall); }
  for (let y = 0; y < w.height; y++) { w.set(y * w.width, M.wall); w.set(y * w.width + w.width - 1, M.wall); }
};

test('the heat switch insulates until the krzem turns it on', () => {
  const W = 12;
  const w = new World(W, W);
  sealed(w);
  const hot = 6 * W + 3, sw = 6 * W + 4, cold = 6 * W + 5;
  w.set(hot, M.rock, 200);
  w.set(sw, M.hswc);
  w.set(cold, M.rock, 20);
  for (let n = 0; n < 60; n++) { w.temp[hot] = 200; w.step(); }
  assert.ok(w.temp[cold] < 40, `the off switch insulated (${w.temp[cold].toFixed(1)})`);
  // The live krzem P turns it on, and the heat crosses.
  w.set(5 * W + 3, M.pSilicon);
  for (let n = 0; n < 120; n++) { w.temp[hot] = 200; w.chargeUntil[5 * W + 3] = w.tick + 50; w.step(); }
  assert.ok(w.temp[cold] > 60, `the on switch conducted (${w.temp[cold].toFixed(1)})`);
});

test('the heat switch carries its state to the cluster', () => {
  const W = 12;
  const w = new World(W, W);
  sealed(w);
  w.set(6 * W + 5, M.hswc);
  w.set(6 * W + 6, M.hswc); // the neighbour, off
  w.set(6 * W + 7, M.hswc); // and the one after it
  w.set(5 * W + 4, M.pSilicon);
  for (let n = 0; n < 10; n++) { w.chargeUntil[5 * W + 4] = w.tick + 50; w.step(); }
  assert.strictEqual(w.content[6 * W + 5], 1, 'the first is on');
  assert.strictEqual(w.content[6 * W + 6], 1, 'the cluster carried');
  assert.strictEqual(w.content[6 * W + 7], 1, 'and the one after it');
});

test('the instant conductor conducts', () => {
  assert.ok(conducts(M.inst, 20), 'INST is in the conductor table');
});

test('the delay counts its own temperature and fires at the krzem N', () => {
  const W = 12;
  const w = new World(W, W);
  sealed(w);
  const d = 6 * W + 6;
  w.set(d, M.dlay, 10); // a ten-degree delay
  w.set(5 * W + 5, M.pSilicon);
  for (let n = 0; n < 3; n++) { w.chargeUntil[5 * W + 5] = w.tick + 50; w.step(); }
  assert.strictEqual(w.content[d], 1, 'the krzem P armed it');
  assert.ok(w.life[d] >= 8 && w.life[d] <= 10, `the counter took the temperature (${w.life[d]})`);
  // No taker: the moments pass without a pulse.
  let pulsed = false;
  for (let n = 0; n < 30; n++) {
    w.chargeUntil[5 * W + 5] = w.tick + 50;
    w.step();
    if (w.chargeUntil[d] > w.tick) pulsed = true;
  }
  assert.ok(!pulsed, 'without the krzem N there is no pulse');
  // The krzem N arrives: the next completed count fires.
  w.set(7 * W + 7, M.nSilicon);
  let fired = false;
  for (let n = 0; n < 40 && !fired; n++) {
    w.chargeUntil[5 * W + 5] = w.tick + 50;
    w.chargeUntil[7 * W + 7] = w.tick + 50;
    w.step();
    fired = w.chargeUntil[d] > w.tick;
  }
  assert.ok(fired, 'the krzem N took the pulse');
});

test('the solid isotopZ melts back and decays only under suction', () => {
  const W = 12;
  // The melt: past 26.85 °C it is isotopZ again.
  {
    const w = new World(W, W);
    sealed(w);
    w.set(6 * W + 6, M.iszs, 30);
    w.step();
    assert.strictEqual(count(w, M.isotopeZ), 1, 'the solid melted back into its liquid');
  }
  // Stability at added pressure, kept cold so the melt cannot steal the test.
  {
    const w = new World(W, W);
    sealed(w);
    w.set(6 * W + 6, M.iszs);
    for (let n = 0; n < 1000; n++) {
      const at = w.kind.indexOf(M.iszs);
      if (at >= 0) w.temp[at] = -100;
      w.air.pressure.fill(1);
      w.step();
    }
    assert.strictEqual(count(w, M.iszs), 1, 'added pressure keeps the solid whole');
  }
  // The decay under suction: a plasma flash, as the family does.
  {
    const w = new World(W, W);
    sealed(w);
    w.set(6 * W + 6, M.iszs);
    let flashed = false;
    for (let n = 0; n < 40000 && !flashed; n++) {
      const at = w.kind.indexOf(M.iszs);
      if (at >= 0) w.temp[at] = -100;
      w.air.pressure.fill(-8);
      w.step();
      flashed = count(w, M.plasma) > 0;
    }
    assert.ok(flashed, 'the suction decayed the solid into a flash');
  }
});

test('the powered void eats only when activated', () => {
  const W = 12;
  const w = new World(W, W);
  sealed(w);
  const v = 9 * W + 6;
  w.set(v, M.pvod);
  // The sand rests on the floor directly under the void: even if it
  // spreads a cell sideways along the floor, it stays within radius one.
  w.set(10 * W + 6, M.sand);
  for (let n = 0; n < 15; n++) w.step();
  assert.strictEqual(count(w, M.sand), 1, 'the dark void let the sand be');
  w.set(8 * W + 5, M.pSilicon);
  for (let n = 0; n < 5; n++) { w.chargeUntil[8 * W + 5] = w.tick + 50; w.step(); }
  assert.strictEqual(count(w, M.sand), 0, 'the activated void ate the sand');
});

test('the repeller pushes when warm and pulls when cold', () => {
  const W = 24;
  const drop = (temp: number, want: (d: number) => boolean) => {
    const w = new World(W, W);
    sealed(w);
    w.set(12 * W + 12, M.rpel, temp);
    const grains = [[10, 12], [14, 12], [12, 10], [12, 14], [9, 13]];
    for (let n = 0; n < 60; n++) {
      // The field samples eleven random cells of four hundred forty-one a
      // step, so the grains are re-placed and the whole world scanned for
      // the kick's signature rather than one cell's.
      for (const [gx, gy] of grains) { w.set(gy * W + gx, M.sand); w.drift[gy * W + gx] = 0; w.fall[gy * W + gx] = 0; }
      w.step();
      for (let i = 0; i < w.kind.length; i++) {
        if (w.kind[i] === M.sand && want(w.drift[i])) return true;
      }
    }
    return false;
  };
  assert.ok(drop(100, d => d < -1), 'the warm field pushed the grain away');
  assert.ok(drop(-100, d => d > 1), 'the cold field pulled the grain in');
});

test('the neutron liquefies the solidified resist and is spent', () => {
  const W = 12;
  const w = new World(W, W);
  sealed(w);
  w.set(6 * W + 6, M.rsss);
  w.set(6 * W + 5, M.neutron);
  let liquefied = false;
  for (let n = 0; n < 10 && !liquefied; n++) {
    // Hold the neutron beside the solid: it flies on its own heading, and
    // the test is about the contact, not the flight.
    const at = w.kind.indexOf(M.neutron);
    if (at >= 0 && at !== 6 * W + 5) {
      const life = w.life[at], temp = w.temp[at];
      w.set(6 * W + 5, M.neutron);
      w.life[6 * W + 5] = life;
      w.temp[6 * W + 5] = temp;
    }
    w.step();
    liquefied = count(w, M.rsst) > 0;
  }
  assert.ok(liquefied, 'the resist solidified melts into liquid');
  assert.strictEqual(count(w, M.rsss), 0, 'and the solid is gone');
});

test('the spark destroys the resist liquid; the gel turns the glow into resist', () => {
  const W = 12;
  {
    const w = new World(W, W);
    sealed(w);
    w.set(6 * W + 6, M.rsst);
    w.set(6 * W + 5, M.spark);
    for (let n = 0; n < 3; n++) w.step();
    assert.strictEqual(count(w, M.rsst), 0, 'the spark destroyed the resist');
  }
  {
    const w = new World(W, W);
    sealed(w);
    w.set(6 * W + 6, M.glow);
    w.set(6 * W + 5, M.gel);
    w.step();
    assert.strictEqual(count(w, M.rsst), 1, 'the gel became resist');
    assert.strictEqual(count(w, M.glow), 0, 'and the glow was spent');
  }
});
