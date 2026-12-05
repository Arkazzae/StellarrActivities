// TPT's portal-and-wireless trio: PRTI and PRTO on temperature channels,
// and WIFI relaying sparks through the air.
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

test('the portals carry a guest across the map on its channel', () => {
  const W = 14;
  const w = new World(W, W);
  sealed(w);
  // Both domes on the floor at room temperature: one channel.
  w.set(12 * W + 4, M.prti);
  w.set(12 * W + 10, M.prto);
  w.set(12 * W + 5, M.water); // the guest, beside the IN dome
  let crossed = false;
  for (let n = 0; n < 20 && !crossed; n++) {
    // The guest is held beside the IN while it waits: a spreading liquid
    // might wander out of reach, and the test is about the channel.
    const wt = w.kind.indexOf(M.water);
    if (wt >= 0 && wt % W <= 6) w.set(12 * W + 5, M.water);
    w.step();
    for (let i = 0; i < w.kind.length; i++) {
      if (w.kind[i] !== M.water) continue;
      // The guest stands beside the OUT dome now, not beside the IN.
      crossed = Math.abs((i % W) - 10) <= 3 && ((i / W) | 0) >= 11;
      if (crossed) break;
    }
  }
  assert.ok(crossed, 'the water teleported to the OUT portal');
  assert.strictEqual(count(w, M.water), 1, 'and only the one guest exists');
});

test('portals on different channels do not talk', () => {
  const W = 14;
  const w = new World(W, W);
  sealed(w);
  w.set(12 * W + 4, M.prti);       // channel of 20 degrees
  w.set(12 * W + 10, M.prto, 150); // a different channel entirely
  w.set(12 * W + 5, M.water);
  for (let n = 0; n < 20; n++) w.step();
  assert.strictEqual(count(w, M.water), 1, 'the guest exists');
  // And it never crossed: it is still on the IN side of the map.
  let nearOut = false;
  for (let i = 0; i < w.kind.length; i++) {
    if (w.kind[i] === M.water && (i % W) >= 8) nearOut = true;
  }
  assert.ok(!nearOut, 'the wrong channel kept the guest home');
});

test('the wifi relays a spark through the air on its channel', () => {
  const W = 14;
  const w = new World(W, W);
  sealed(w);
  w.set(6 * W + 3, M.pSilicon); // the sender's hand
  w.set(6 * W + 4, M.wifi);     // the transmitting dome
  w.set(6 * W + 9, M.wifi);     // the receiving dome, cells away
  w.set(6 * W + 10, M.nSilicon);
  let sparked = false;
  for (let n = 0; n < 10 && !sparked; n++) {
    w.chargeUntil[6 * W + 3] = w.tick + 50;
    w.step();
    sparked = w.kind[6 * W + 10] !== M.nSilicon;
  }
  assert.ok(sparked, 'the receiving dome sparked its neighbour through the air');
});

test('a wifi on another channel stays silent', () => {
  const W = 14;
  const w = new World(W, W);
  sealed(w);
  w.set(6 * W + 3, M.pSilicon);
  w.set(6 * W + 4, M.wifi);
  w.set(6 * W + 9, M.wifi, 150); // a different channel
  w.set(6 * W + 10, M.nSilicon);
  for (let n = 0; n < 20; n++) { w.chargeUntil[6 * W + 3] = w.tick + 50; w.step(); }
  assert.strictEqual(w.kind[6 * W + 10], M.nSilicon, 'the silent channel spared the krzem');
});
