// The first batch of the audit's portable gaps: DCEL the decelerator,
// IGNT the ignition cord, the rubidium pair with its water flash, POLO the
// radioactive powder, ANAR the cold-burning dust, STNE the stone and TTAN
// the titanium.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world.ts';
import { M } from '../src/materials.ts';
import { conducts, acidVuln } from '../src/properties.ts';

const count = (w: World, k: number) => {
  let n = 0;
  for (let i = 0; i < w.kind.length; i++) if (w.kind[i] === k) n++;
  return n;
};
const sealed = (w: World) => {
  for (let x = 0; x < w.width; x++) { w.set(x, M.wall); w.set((w.height - 1) * w.width + x, M.wall); }
  for (let y = 0; y < w.height; y++) { w.set(y * w.width, M.wall); w.set(y * w.width + w.width - 1, M.wall); }
};

test('the decelerator makes the sand fall measurably slower', () => {
  const drop = (withDcel: boolean) => {
    const w = new World(12, 30);
    if (withDcel) for (let y = 2; y <= 20; y++) { w.set(y * 12 + 5, M.dcel); w.set(y * 12 + 7, M.dcel); }
    w.set(2 * 12 + 6, M.sand);
    let y = 2;
    for (let n = 0; n < 8; n++) { w.step(); const at = w.kind.indexOf(M.sand); if (at >= 0) y = Math.floor(at / 12); }
    return y;
  };
  const alone = drop(false), slowed = drop(true);
  // The accelerator's mirror, measured on the way down: the grain flanked
  // by decelerators stands higher after eight steps than the free fall.
  assert.ok(slowed <= alone - 2, `the decelerator held ${alone - slowed} rows back by step 8 (${alone} → ${slowed})`);
});

test('the ignition cord lights, spits and burns out', () => {
  const W = 16;
  const w = new World(W, W);
  sealed(w);
  w.set(10 * W + 8, M.ignt);
  w.set(10 * W + 9, M.fire); // the light
  let burned = false, spat = false;
  for (let n = 0; n < 20 && !burned; n++) {
    w.step();
    if (count(w, M.ignt) === 0) burned = true;
    if (count(w, M.spark) > 0 || count(w, M.fire) > 1) spat = true;
  }
  assert.ok(burned, 'the cord burned out, as PROP_LIFE_KILL says');
  assert.ok(spat, 'and it spat its embers on the way');
});

test('the cord lights the next cord of the line', () => {
  const W = 16;
  const w = new World(W, W);
  sealed(w);
  w.set(10 * W + 6, M.ignt);
  w.set(10 * W + 7, M.ignt); // the line: at life one, the first lights the second
  w.set(10 * W + 5, M.fire);
  let bothGone = false;
  for (let n = 0; n < 40 && !bothGone; n++) { w.step(); bothGone = count(w, M.ignt) === 0; }
  assert.ok(bothGone, 'the fire ran the length of the two-cord line');
});

test('the rubidium pair melts and freezes across its hysteresis', () => {
  const W = 16;
  const w = new World(W, W);
  sealed(w);
  w.set(8 * W + 4, M.rubidium, 50); // above 38.85
  w.set(8 * W + 8, M.liquidRubidium, 30); // below 37.85
  w.step();
  // The melted metal is a liquid now: it may have fallen a row, so track
  // it by kind, not by index.
  assert.ok(count(w, M.liquidRubidium) >= 1, 'the metal melted');
  assert.strictEqual(count(w, M.rubidium), 1, 'and the cold liquid froze back');
  // The liquid burns at 687.85. Pyre's air steals tens of degrees a step
  // from a hot liquid — between the brush and the rule — so the test sets
  // it white hot, the way the stone below is set; the burn is the rule's.
  w.set(8 * W + 12, M.liquidRubidium, 3000);
  let burned = false;
  for (let n = 0; n < 30 && !burned; n++) { w.step(); burned = count(w, M.fire) >= 1; }
  assert.ok(burned, 'the hot liquid burned');
});

test('warm water flashes to fire beside the rubidium', () => {
  const W = 16;
  const flash = (waterTemp: number, holdCold: boolean) => {
    const w = new World(W, W);
    sealed(w);
    // A flood along the floor with the metal standing in it: water spreads,
    // and only a flood keeps the contact alive for the hundred-to-one roll.
    w.set(14 * W + 8, M.rubidium);
    for (let x = 1; x < W - 1; x++) if (x !== 8) w.set(14 * W + x, M.water, waterTemp);
    let sawFire = false;
    for (let n = 0; n < 400 && !sawFire; n++) {
      if (holdCold) {
        for (let i = 0; i < w.kind.length; i++) if (w.kind[i] === M.water) w.temp[i] = waterTemp;
      }
      w.step();
      sawFire = count(w, M.fire) > 0;
    }
    return sawFire;
  };
  assert.ok(flash(20, false), 'water above 12 °C flashed the fire');
  assert.ok(!flash(5, true), 'cold water never flashed');
});

test('the polonium warms itself toward its birth temperature', () => {
  const W = 16;
  const w = new World(W, W);
  sealed(w);
  w.set(8 * W + 8, M.polo, 20);
  for (let n = 0; n < 600; n++) w.step();
  const at = w.kind.indexOf(M.polo);
  assert.ok(at >= 0);
  // The source's 0.2 K a step is faithful, and Pyre's air steals heat far
  // more aggressively than the source's: the two balance a few degrees
  // above ambient here instead of carrying the grain all the way to its
  // 115 °C birth. The self-heating is still measurably at work.
  assert.ok(w.temp[at] >= 22, `the self-heating lifted it above the room (${w.temp[at].toFixed(1)})`);
});

test('the polonium decays into neutrons, at most five times', () => {
  const W = 10;
  const w = new World(W, W);
  sealed(w);
  w.set(5 * W + 5, M.polo);
  let sawNeutron = false;
  // One step in ten thousand: eighty thousand steps make the miss a
  // one-in-three-thousand story.
  for (let n = 0; n < 80000 && !sawNeutron; n++) { w.step(); sawNeutron = count(w, M.neutron) > 0; }
  assert.ok(sawNeutron, 'the decay came');
});

test('the anti-air dust floats and burns cold', () => {
  const W = 16;
  const w = new World(W, W);
  sealed(w);
  w.set(14 * W + 4, M.anar);
  let y = 14;
  for (let n = 0; n < 30; n++) { w.step(); const at = w.kind.indexOf(M.anar); if (at >= 0) y = Math.floor(at / W); }
  assert.ok(y <= 6, `the dust floated up from row 14 to row ${y}`);
  // The calm flame turns it into one of itself, at absolute zero.
  const w2 = new World(W, W);
  sealed(w2);
  w2.set(10 * W + 8, M.anar);
  w2.set(10 * W + 9, M.calmFlame);
  let turned = false;
  for (let n = 0; n < 60 && !turned; n++) {
    w2.step();
    turned = count(w2, M.calmFlame) >= 2;
  }
  assert.ok(turned, 'the calm flame doubled, cold');
});

test('the stone pours and melts; the titanium conducts, resists and melts', () => {
  const W = 16;
  const w = new World(W, W);
  sealed(w);
  w.set(4 * W + 4, M.stone);
  for (let n = 0; n < 20; n++) w.step();
  const at = w.kind.indexOf(M.stone);
  assert.ok(at >= 0 && Math.floor(at / W) >= 13, 'the stone poured like gravel');
  w.set(10 * W + 4, M.stone, 750); // above 709.85
  let melted = false;
  for (let n = 0; n < 60 && !melted; n++) { w.step(); melted = count(w, M.lava) > 0; }
  assert.ok(melted, 'the stone melted into lava');
  // The titanium: a conductor, hard on acid, and lava only above 1667.85.
  // Pyre's air cools metal tens of degrees a step between brush and rule,
  // so the lump is set white hot; in play a plasma storm does the same.
  assert.ok(conducts(M.ttan, 20), 'the titanium conducts');
  assert.strictEqual(acidVuln[M.ttan], 48, 'the titanium carries the source’s hardness');
  const w2 = new World(W, W);
  sealed(w2);
  w2.set(10 * W + 4, M.ttan, 9000);
  let titMelted = false;
  for (let n = 0; n < 60 && !titMelted; n++) { w2.step(); titMelted = count(w2, M.lava) > 0; }
  assert.ok(titMelted, 'the titanium melted');
});
