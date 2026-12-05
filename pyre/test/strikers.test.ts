// TPT's strikers and traders: THDR the lightning, WARP the place-trader,
// BCLN the learning clone that breaks under pressure, FSEP the loose fuse.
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

test('the thunderbolt turns a conductor into a spark and dies', () => {
  const w = new World(16, 16);
  sealed(w);
  w.set(10 * 16 + 8, M.thdr);
  w.set(10 * 16 + 9, M.metal);
  let struck = false;
  for (let n = 0; n < 30 && !struck; n++) {
    w.step();
    struck = count(w, M.spark) > 0 && count(w, M.thdr) === 0;
  }
  assert.ok(struck, 'the metal sparked and the bolt was spent');
  assert.strictEqual(count(w, M.metal), 0, 'the metal left as a spark');
});

test('the thunderbolt never sparks the water, but the water still kills it', () => {
  const w = new World(16, 16);
  sealed(w);
  w.set(14 * 16 + 8, M.thdr);
  w.set(14 * 16 + 9, M.water); // both on the floor: the water is the first touch
  for (let n = 0; n < 30; n++) w.step();
  assert.strictEqual(count(w, M.spark), 0, 'the water stayed water');
  assert.strictEqual(count(w, M.water), 1, 'and it was not consumed either');
  assert.strictEqual(count(w, M.thdr), 0, 'the bolt died on the contact, as the source says');
});

test('the thunderbolt spares the diamond and rides on it', () => {
  const w = new World(16, 16);
  sealed(w);
  for (let x = 6; x <= 10; x++) w.set(10 * 16 + x, M.diamond); // the cradle
  w.set(9 * 16 + 8, M.thdr); // resting on the diamond, touching nothing else
  for (let n = 0; n < 30; n++) w.step();
  assert.strictEqual(count(w, M.thdr), 1, 'the bolt survived: diamond is exempt');
  assert.strictEqual(count(w, M.diamond), 5, 'and the cradle is intact');
});

test('the warper dies when it has nothing to trade with', () => {
  const w = new World(16, 16);
  sealed(w);
  // A sealed chamber walled entirely in diamond: the warper may never
  // touch it, so its born clock of 70 to 164 steps runs out and takes it.
  for (let x = 7; x <= 11; x++) { w.set(7 * 16 + x, M.wall); w.set(11 * 16 + x, M.wall); }
  for (let y = 8; y <= 10; y++) { w.set(y * 16 + 7, M.wall); w.set(y * 16 + 11, M.wall); }
  for (let y = 8; y <= 10; y++) for (let x = 8; x <= 10; x++) w.set(y * 16 + x, M.diamond);
  w.set(9 * 16 + 9, M.warp); // the middle of the diamond, replaced by the mist
  let died = false;
  for (let n = 0; n < 250 && !died; n++) { w.step(); died = count(w, M.warp) === 0; }
  assert.ok(died, 'PROP_LIFE_KILL took the warper');
  assert.strictEqual(count(w, M.diamond), 8, 'and never touched a single diamond');
});

test('the warper trades with the sand and outlives its born span', () => {
  const w = new World(16, 16);
  sealed(w);
  // The same sealed chamber packed with sand instead: every trade feeds
  // four steps to the warper's clock, so it outlives its 70-to-164 birth
  // while the sand never leaves the room.
  for (let x = 7; x <= 11; x++) { w.set(7 * 16 + x, M.wall); w.set(11 * 16 + x, M.wall); }
  for (let y = 8; y <= 10; y++) { w.set(y * 16 + 7, M.wall); w.set(y * 16 + 11, M.wall); }
  for (let y = 8; y <= 10; y++) for (let x = 8; x <= 10; x++) w.set(y * 16 + x, M.sand);
  w.set(9 * 16 + 9, M.warp);
  for (let n = 0; n < 300; n++) w.step();
  assert.strictEqual(count(w, M.warp), 1, 'the trades kept the warper alive');
  assert.strictEqual(count(w, M.sand), 8, 'and never lost or gained a grain');
});

test('the breakable clone learns the sand and spits copies', () => {
  const w = new World(16, 16);
  sealed(w);
  w.set(8 * 16 + 8, M.bcln); // a solid: it hangs in the air like the shields
  w.set(7 * 16 + 8, M.sand); // the grain rests on the clone, the only neighbour
  let copies = 0;
  for (let n = 0; n < 40 && copies < 2; n++) { w.step(); copies = count(w, M.sand); }
  assert.ok(copies >= 2, `the clone learned and copied (${copies} grains)`);
  assert.strictEqual(count(w, M.bcln), 1, 'the teacher endures');
});

test('pressure breaks the clone after its countdown', () => {
  const w = new World(16, 16);
  sealed(w);
  w.set(8 * 16 + 8, M.bcln); // alone: nothing to learn, only the clock to run
  let broken = false;
  for (let n = 0; n < 250 && !broken; n++) {
    w.air.pressure.fill(3); // past the clone's 2 (TPT's 4)
    w.step();
    broken = count(w, M.bcln) === 0;
  }
  assert.ok(broken, 'the 80-to-119 step countdown ran and PROP_LIFE_KILL_DEC took it');
});

test('the wind carries the breaking clone along', () => {
  const w = new World(24, 8);
  sealed(w);
  w.set(3 * 24 + 4, M.bcln); // alone in the air: no lesson, only the ride
  let x = 4;
  for (let n = 0; n < 8; n++) {
    w.air.pressure.fill(3);
    w.air.u.fill(1.5);
    w.step();
    const at = w.kind.indexOf(M.bcln);
    if (at >= 0) x = at % 24;
  }
  assert.ok(x >= 8, `the wind carried the breaking clone east (x=${x})`);
});

test('the fuse powder is born with a counter that does not run', () => {
  const w = new World(16, 16);
  sealed(w);
  w.set(14 * 16 + 8, M.fsep);
  for (let n = 0; n < 30; n++) w.step();
  const at = w.kind.indexOf(M.fsep);
  assert.ok(at >= 0, 'the powder endured');
  assert.strictEqual(w.life[at], 50, 'and its counter of fifty never moved');
});

test('a spark lights the fuse powder and it burns down to plasma', () => {
  const w = new World(16, 16);
  sealed(w);
  w.set(14 * 16 + 8, M.fsep);
  let burned = false;
  for (let n = 0; n < 400 && !burned; n++) {
    w.set(14 * 16 + 9, M.spark); // a fresh spark beside it every step
    w.step();
    burned = count(w, M.plasma) > 0 || count(w, M.fsep) === 0;
  }
  assert.ok(burned, 'the spark lit it and the slow burn ended in plasma');
});

test('its own heat lights the fuse powder', () => {
  const w = new World(16, 16);
  sealed(w);
  const i = 14 * 16 + 8;
  w.set(i, M.fsep, 800); // past its own 400 °C
  let burned = false;
  for (let n = 0; n < 200 && !burned; n++) {
    if (w.kind[i] === M.fsep) w.temp[i] = 800; // keep it hot: conduction would steal the fire
    w.step();
    burned = count(w, M.plasma) > 0 || count(w, M.fsep) === 0;
  }
  assert.ok(burned, 'the heat alone lit it');
});
