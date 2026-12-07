import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { World } from '../src/world.ts';
import { M } from '../src/materials.ts';
import { loadScene } from '../src/scenes.ts';
import { packRegion, packWorld, unpackWorld } from '../src/snapshot.ts';
import { createHost } from '../src/sim-worker-app.ts';
import { SimLink, type HostWorker } from '../src/sim-link.ts';
import type { FromWorker, ToWorker } from '../src/sim-protocol.ts';
import { WORLD_HEIGHT, WORLD_WIDTH } from '../src/viewport.ts';

// ---- The chamber host, driven in-process -------------------------------------

function rig() {
  const out: FromWorker[] = [];
  let now = 0;
  const host = createHost(m => { out.push(m); }, () => now);
  return {
    host, out,
    /** Advance the fake clock and run one timer wake. */
    tick(ms: number) { now += ms; host.pump(); },
    take<T extends FromWorker['t']>(t: T) { return out.filter((m): m is Extract<FromWorker, { t: T }> => m.t === t); },
  };
}

function sceneWorld(steps: number) {
  const w = new World(WORLD_WIDTH, WORLD_HEIGHT);
  loadScene(w, 'section');
  for (let n = 0; n < steps; n++) w.step();
  return w;
}

test('region request: the host answers with packRegion of its own, stepped, world', () => {
  const { host, out, tick } = rig();
  const start = sceneWorld(0);
  const bytes = packWorld(start);
  // The page's dormant mirror: the state that was handed over, never stepped.
  const mirror = unpackWorld(bytes);
  host.handle({ t: 'adopt', b: bytes });
  for (let n = 0; n < 40; n++) tick(25);
  assert.ok(host.world.tick > 10, 'the host stepped');
  assert.equal(mirror.tick, 0, 'the mirror did not');

  const [x, y, w, h] = [0, 0, WORLD_WIDTH, WORLD_HEIGHT];
  host.handle({ t: 'region', id: 7, x, y, w, h });
  const reply = out.find(m => m.t === 'region');
  assert.ok(reply && reply.t === 'region' && reply.id === 7);
  assert.deepEqual(reply.b, packRegion(host.world, x, y, w, h));
  // This is exactly what reading the mirror would have got wrong.
  assert.notDeepEqual(reply.b, packRegion(mirror, x, y, w, h));
});

test('region request is ordered with the edits sent before it', () => {
  const { host, out } = rig();
  host.handle({ t: 'cmd', c: { type: 'rect', x0: 10, y0: 10, x1: 19, y1: 19, erase: false, material: M.sand, filled: true } });
  host.handle({ t: 'region', id: 1, x: 10, y: 10, w: 10, h: 10 });
  host.handle({ t: 'cmd', c: { type: 'rect', x0: 10, y0: 10, x1: 19, y1: 19, erase: true, material: M.sand, filled: true } });
  host.handle({ t: 'region', id: 2, x: 10, y: 10, w: 10, h: 10 });
  const [before, after] = out.filter(m => m.t === 'region');
  assert.ok(before.t === 'region' && after.t === 'region');
  assert.notDeepEqual(before.b, after.b, 'the copy holds the sand, the later region does not');
  const sand = new World(WORLD_WIDTH, WORLD_HEIGHT);
  sand.rect(10, 10, 19, 19, false, M.sand, true);
  assert.deepEqual(before.b, packRegion(sand, 10, 10, 10, 10));
});

test('a failing request is answered with an error for its id, not thrown', () => {
  const { host, out } = rig();
  host.handle({ t: 'region', id: 5, x: -50, y: -50, w: 10, h: 10 });
  assert.equal(out.filter(m => m.t === 'region').length, 0);
  const [error] = out.filter(m => m.t === 'error');
  assert.ok(error && error.t === 'error');
  assert.equal(error.id, 5);
  assert.match(error.message, /empty region/);
  // The host keeps serving afterwards.
  host.handle({ t: 'pack', id: 6 });
  assert.ok(out.some(m => m.t === 'packed' && m.id === 6));
});

test('pack, probe and encode requests are answered with their id', async () => {
  const { host, out } = rig();
  host.handle({ t: 'pack', id: 1 });
  host.handle({ t: 'probe', id: 2, x: 3, y: 3 });
  host.handle({ t: 'probe', id: 3, x: -1, y: 3 });
  host.handle({ t: 'encode', id: 4 });
  for (let n = 0; n < 100 && !out.some(m => m.t === 'encoded'); n++) await new Promise(r => setTimeout(r, 5));
  assert.ok(out.some(m => m.t === 'packed' && m.id === 1));
  const probes = out.filter(m => m.t === 'probe');
  assert.equal(probes.length, 2);
  assert.equal(probes[1].t === 'probe' && probes[1].sample, undefined);
  assert.ok(out.some(m => m.t === 'encoded' && m.id === 4));
});

test('a spare of the wrong size is discarded; the host paints into one of its own', () => {
  const { host, out } = rig();
  host.handle({ t: 'spare', b: new Uint8ClampedArray(16) });
  const [frame] = out.filter(m => m.t === 'frame');
  assert.ok(frame && frame.t === 'frame');
  assert.equal(frame.b.length, WORLD_WIDTH * WORLD_HEIGHT * 4);
  assert.equal(frame.w, WORLD_WIDTH);
});

test('importing a larger world: a spare of the old size never reaches the raster', () => {
  const { host, out, take, tick } = rig();
  const oldSize = WORLD_WIDTH * WORLD_HEIGHT * 4;
  host.handle({ t: 'spare', b: new Uint8ClampedArray(oldSize) });
  assert.equal(take('frame').length, 1);

  // The page returns the old-size buffer, then a larger snapshot arrives.
  host.handle({ t: 'spare', b: new Uint8ClampedArray(oldSize) });
  const bigger = new World(WORLD_WIDTH + 64, WORLD_HEIGHT + 32);
  bigger.rect(5, 5, 40, 40, false, M.sand, true);
  assert.doesNotThrow(() => host.handle({ t: 'cmd', c: { type: 'load', snapshot: packWorld(bigger) } }));
  assert.deepEqual(take('dims').at(-1), { t: 'dims', w: WORLD_WIDTH + 64, h: WORLD_HEIGHT + 32 });
  tick(25);
  const frames = take('frame');
  assert.equal(frames.length, 2, 'the next wake repainted into the host-held buffer');
  assert.equal(frames.at(-1)!.b.length, (WORLD_WIDTH + 64) * (WORLD_HEIGHT + 32) * 4);

  // An in-flight old-size spare arriving after the resize is replaced too.
  assert.doesNotThrow(() => host.handle({ t: 'spare', b: new Uint8ClampedArray(oldSize) }));
  assert.equal(take('frame').at(-1)!.b.length, (WORLD_WIDTH + 64) * (WORLD_HEIGHT + 32) * 4);
  assert.equal(out.filter(m => m.t === 'error').length, 0);
});

test('a spare held across a resize is replaced by one of the new size', () => {
  const { host, take, tick } = rig();
  const size = WORLD_WIDTH * WORLD_HEIGHT * 4;
  host.handle({ t: 'spare', b: new Uint8ClampedArray(size) }); // consumed by the first frame
  const held = new Uint8ClampedArray(size);
  host.handle({ t: 'spare', b: held }); // nothing to repaint yet: the host keeps it
  host.handle({ t: 'adopt', b: packWorld(new World(64, 48)) });
  tick(25);
  const last = take('frame').at(-1)!;
  assert.equal(last.b.length, 64 * 48 * 4);
  assert.notEqual(last.b.buffer, held.buffer);
  // A spare of the new size is taken as is.
  const mine = new Uint8ClampedArray(64 * 48 * 4);
  host.handle({ t: 'spare', b: mine });
  tick(25);
  assert.equal(take('frame').at(-1)!.b, mine);
});

// ---- SimLink against a fake worker -------------------------------------------

class FakeWorker implements HostWorker {
  onmessage: HostWorker['onmessage'] = null;
  onerror: HostWorker['onerror'] = null;
  sent: ToWorker[] = [];
  terminated = false;
  postMessage(m: ToWorker) { this.sent.push(m); }
  terminate() { this.terminated = true; }
  reply(m: FromWorker) { this.onmessage?.({ data: m } as MessageEvent<FromWorker>); }
  crash(message = 'boom') { this.onerror?.({ message } as ErrorEvent); }
}

function linked() {
  const fake = new FakeWorker();
  const link = new SimLink('x', () => fake);
  return { fake, link };
}

test('SimLink: requests resolve by id, region carries its box', async () => {
  const { fake, link } = linked();
  const region = link.packRegion(1, 2, 3, 4);
  const pack = link.pack();
  assert.deepEqual(fake.sent[0], { t: 'region', id: 1, x: 1, y: 2, w: 3, h: 4 });
  assert.deepEqual(fake.sent[1], { t: 'pack', id: 2 });
  fake.reply({ t: 'packed', id: 2, b: new Uint8Array([2]) });
  fake.reply({ t: 'region', id: 1, b: new Uint8Array([1]) });
  assert.deepEqual(await region, new Uint8Array([1]));
  assert.deepEqual(await pack, new Uint8Array([2]));
});

test('SimLink: an error reply rejects only the matching request', async () => {
  const { fake, link } = linked();
  const a = link.encode();
  const b = link.probe(1, 1);
  fake.reply({ t: 'error', id: 1, message: 'no room' });
  await assert.rejects(a, /no room/);
  fake.reply({ t: 'probe', id: 2, sample: undefined });
  assert.equal(await b, undefined);
});

test('SimLink: terminate rejects every pending request and later ones', async () => {
  const { fake, link } = linked();
  const pending = [link.pack(), link.encode(), link.probe(0, 0), link.packRegion(0, 0, 1, 1)];
  const settled = Promise.allSettled(pending);
  link.terminate();
  assert.ok(fake.terminated);
  for (const r of await settled) assert.equal(r.status, 'rejected');
  await assert.rejects(link.pack(), /stopped/);
  const sentBefore = fake.sent.length;
  link.pause(true);
  link.send({ type: 'step' });
  assert.equal(fake.sent.length, sentBefore, 'nothing is posted to a terminated host');
});

test('SimLink: a worker error rejects pending requests and reports once', async () => {
  const { fake, link } = linked();
  const errors: Error[] = [];
  link.onError = e => errors.push(e);
  const pending = link.pack();
  fake.crash('RangeError: offset is out of bounds');
  await assert.rejects(pending, /offset is out of bounds/);
  assert.equal(errors.length, 1);
  assert.match(errors[0].message, /offset is out of bounds/);
});

test('SimLink: a stray reply for a settled id is ignored', async () => {
  const { fake, link } = linked();
  const p = link.pack();
  fake.reply({ t: 'packed', id: 1, b: new Uint8Array([9]) });
  await p;
  assert.doesNotThrow(() => fake.reply({ t: 'packed', id: 1, b: new Uint8Array([9]) }));
  assert.doesNotThrow(() => fake.reply({ t: 'error', id: 99, message: 'late' }));
});

// ---- The protocol stays type-only --------------------------------------------

test('sim-protocol.ts strips to nothing; its importers keep no runtime import of it', () => {
  const read = (name: string) => stripTypeScriptTypes(readFileSync(new URL('../src/' + name, import.meta.url), 'utf8'));
  const code = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').trim();
  assert.equal(code(read('sim-protocol.ts')), '');
  assert.doesNotMatch(read('sim-link.ts'), /sim-protocol/);
  assert.doesNotMatch(read('sim-worker-app.ts'), /sim-protocol/);
});
