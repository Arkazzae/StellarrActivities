// TPT's young sensor family: VSNS the velocity probe, LSNS the life probe,
// DTEC the detector, LDTC the linear detector and TESC the tesla coil.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world.ts';
import { M } from '../src/materials.ts';

const count = (w: World, k: number) => {
  let n = 0;
  for (let i = 0; i < w.kind.length; i++) if (w.kind[i] === k) n++;
  return n;
};

test('the velocity sensor fires on motion and stays quiet in stillness', () => {
  const W = 12;
  const mk = () => { const w = new World(W, W); const s = 6 * W + 6; w.set(s, M.vsns); return { w, s }; };
  // A fast grain beside it: motion above the four-degree bar fires the pulse.
  {
    const { w, s } = mk();
    let fired = false;
    for (let n = 0; n < 10 && !fired; n++) {
      const j = 5 * W + 6;
      w.set(j, M.hydrogen);
      w.drift[j] = 0; w.fall[j] = -5;
      w.step();
      fired = w.chargeUntil[s] > w.tick;
    }
    assert.ok(fired, 'the fast neighbour tripped the above-mode bar');
  }
  // The same neighbour at rest: no pulse in above mode…
  {
    const { w, s } = mk();
    let fired = false;
    for (let n = 0; n < 10; n++) {
      const j = 5 * W + 6;
      w.set(j, M.hydrogen);
      w.drift[j] = 0; w.fall[j] = 0;
      w.step();
      if (w.chargeUntil[s] > w.tick) fired = true;
    }
    assert.ok(!fired, 'stillness kept the pulse away');
  }
  // …and the trimmed below mode takes the stillness as its signal.
  {
    const { w, s } = mk();
    w.content[s] = 1;
    let fired = false;
    for (let n = 0; n < 10 && !fired; n++) {
      const j = 5 * W + 6;
      w.set(j, M.hydrogen);
      w.drift[j] = 0; w.fall[j] = 0;
      w.step();
      fired = w.chargeUntil[s] > w.tick;
    }
    assert.ok(fired, 'the below mode fired on the calm');
  }
});

test('the life sensor reads counters and leaves metal alone', () => {
  const W = 12;
  const mk = () => { const w = new World(W, W); const s = 6 * W + 6; w.set(s, M.lsns); return { w, s }; };
  // A rock holding a counter of fifty: above the four-degree bar, it fires.
  {
    const { w, s } = mk();
    let fired = false;
    for (let n = 0; n < 10 && !fired; n++) {
      const j = 5 * W + 6;
      w.set(j, M.rock);
      w.life[j] = 50;
      w.step();
      fired = w.chargeUntil[s] > w.tick;
    }
    assert.ok(fired, 'the counted neighbour tripped it');
  }
  // Metal with the same counter: the source's own exclusion.
  {
    const { w, s } = mk();
    let fired = false;
    for (let n = 0; n < 10; n++) {
      const j = 5 * W + 6;
      w.set(j, M.metal);
      w.life[j] = 50;
      w.step();
      if (w.chargeUntil[s] > w.tick) fired = true;
    }
    assert.ok(!fired, 'metal never counts for the life sensor');
  }
});

test('the detector learns its neighbour and stands watch at radius two', () => {
  const W = 12;
  const w = new World(W, W);
  const s = 6 * W + 6;
  w.set(s, M.dtec);
  // Alone it wants nothing.
  for (let n = 0; n < 20; n++) w.step();
  assert.ok(w.chargeUntil[s] <= w.tick, 'an untaught detector is silent');
  // A rock beside it teaches the type — and the teacher is in range, so the
  // alarm goes at once, the way TPT's DTEC fires while its ctype is near.
  w.set(5 * W + 6, M.rock);
  let fired = false;
  for (let n = 0; n < 5 && !fired; n++) { w.step(); fired = w.chargeUntil[s] > w.tick; }
  assert.ok(fired, 'the teacher in range set the alarm');
  // Remove the teacher and let the pulse die: silence, then a new target.
  w.set(5 * W + 6, M.empty);
  for (let n = 0; n < 25; n++) w.step();
  assert.ok(w.chargeUntil[s] <= w.tick, 'the alarm fell silent with the teacher gone');
  // A rock at radius two: still the watched type.
  w.set(8 * W + 6, M.rock);
  let watched = false;
  for (let n = 0; n < 5 && !watched; n++) { w.step(); watched = w.chargeUntil[s] > w.tick; }
  assert.ok(watched, 'the rock at distance two is still the signal');
  // Remove it: the pulse dies with the target, after its cycle runs out.
  w.set(8 * W + 6, M.empty);
  for (let n = 0; n < 25; n++) w.step();
  assert.ok(w.chargeUntil[s] <= w.tick, 'and silent again');
});

test('the linear detector sees down the line and screens its teacher', () => {
  const W = 14;
  const w = new World(W, W);
  const s = 6 * W + 6;
  w.set(s, M.ldtc);
  w.set(5 * W + 6, M.metal); // the teacher beside it, to the west
  // Alone down the line: the teacher is screened, so silence.
  for (let n = 0; n < 10; n++) w.step();
  assert.ok(w.chargeUntil[s] <= w.tick, 'the teacher alone is not the target');
  // Metal three cells south: the ray lands on it and fires.
  w.set(9 * W + 6, M.metal);
  let fired = false;
  for (let n = 0; n < 5 && !fired; n++) { w.step(); fired = w.chargeUntil[s] > w.tick; }
  assert.ok(fired, 'the ray down the line tripped it');
  // A wall on the line blocks the sight: remove the metal, put a wall there.
  w.set(9 * W + 6, M.empty);
  w.set(7 * W + 6, M.wall);
  for (let n = 0; n < 25; n++) w.step();
  w.set(9 * W + 6, M.metal); // behind the wall now
  let screened = false;
  for (let n = 0; n < 10; n++) { w.step(); if (w.chargeUntil[s] > w.tick) screened = true; }
  assert.ok(!screened, 'the wall stopped the ray');
});

test('the tesla coil strikes while the pulse holds it', () => {
  const W = 16;
  const w = new World(W, W);
  const s = 8 * W + 8;
  w.set(s, M.tesc);
  // Unpowered: no lightning.
  for (let n = 0; n < 30; n++) w.step();
  assert.strictEqual(count(w, M.thdr), 0, 'a dark coil is silent');
  // Powered: the bolt rains two cells beyond an open neighbour.
  let struck = false;
  for (let n = 0; n < 60 && !struck; n++) {
    w.chargeUntil[s] = w.tick + 50;
    w.step();
    struck = count(w, M.thdr) > 0;
  }
  assert.ok(struck, 'the live coil struck lightning');
});
