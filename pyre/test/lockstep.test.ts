import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world.ts';
import { M } from '../src/materials.ts';
import { loadScene } from '../src/scenes.ts';
import { applyCommand, type Command } from '../src/session.ts';
import { packWorld, unpackWorld } from '../src/snapshot.ts';
import { Lockstep, chunkSnapshot, fnv1a, readChunk, type Json, type Transport } from '../src/lockstep.ts';

// A seeded, lossy network: messages arrive after 1–6 ticks, some are lost,
// some arrive twice, and order is not kept.
function network(seed: number, loss: number) {
  let s = seed;
  const rand = () => ((s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x6d2b79f5 | 0) >>> 0) / 4294967296;
  const peers = new Map<string, Lockstep>();
  let queue: { at: number, to: string, kind: string, data: Json | Uint8Array, from: string }[] = [];
  let now = 0;
  const state = { loss };
  const transport = (me: string): Transport => ({
    me,
    send(kind, data, to) {
      for (const id of peers.keys()) {
        if (id === me || (to !== undefined && to !== id)) continue;
        if (rand() < state.loss) continue;
        const copies = rand() < .05 ? 2 : 1;
        for (let c = 0; c < copies; c++) queue.push({ at: now + 1 + Math.floor(rand() * 6), to: id, kind, data, from: me });
      }
      return true;
    },
  });
  return {
    state, peers, transport,
    deliver() {
      now++;
      const due = queue.filter(m => m.at <= now);
      queue = queue.filter(m => m.at > now);
      due.sort(() => rand() - .5);
      for (const m of due) peers.get(m.to)?.receive(m.kind, m.data, m.from);
    },
  };
}

function peer(net: ReturnType<typeof network>, id: string) {
  const box = { world: new World(64, 40) };
  const lock = new Lockstep(net.transport(id), {
    apply: command => { box.world = applyCommand(box.world, command as unknown as Command); },
    step: () => box.world.step(),
    // Raw snapshots, no zlib: the real codec finishes on the thread pool at
    // whatever moment the machine allows, which made convergence depend on
    // CPU load. These settle in microtasks, the same on every run.
    // (session.test.ts covers the deflate round trip.)
    pack: async () => packWorld(box.world),
    load: async bytes => { box.world = unpackWorld(bytes, box.world); },
    hash: () => fnv1a(packWorld(box.world)),
  });
  net.peers.set(id, lock);
  return { lock, box };
}

const brush = (x: number, y: number, material: number): Json =>
  ({ type: 'brush', x, y, radius: 3, tool: 'draw', erase: false, material, dx: 0, dy: 0, shape: 'circle' });

async function run(net: ReturnType<typeof network>, ticks: number, each?: (t: number) => void) {
  for (let t = 0; t < ticks; t++) {
    each?.(t);
    net.deliver();
    for (const p of net.peers.values()) p.tick();
    // Let snapshot pack/load promises settle.
    await new Promise(resolve => setImmediate(resolve));
  }
}

async function settle(net: ReturnType<typeof network>, host: Lockstep) {
  net.state.loss = 0;
  host.setPaused(true);
  for (let n = 0; n < 400; n++) {
    await run(net, 1);
    const all = [...net.peers.values()];
    // A guest may still be inflating a snapshot that will replace its world.
    if (all.every(p => !p.waiting && !p.busy && p.next === host.next) && host.backlog === 0) {
      await run(net, 10);
      if (all.every(p => !p.busy && p.next === host.next)) return;
    }
  }
}

test('snapshot chunks survive the round trip and FNV hashes are stable', () => {
  const bytes = new Uint8Array(130_000).map((_, i) => i * 7);
  const chunks = chunkSnapshot(bytes, 9, 1234);
  assert.equal(chunks.length, 3);
  const parts = chunks.map(c => readChunk(c)!);
  assert.deepEqual(parts.map(p => [p.id, p.index, p.count, p.seq]), [[9, 0, 3, 1234], [9, 1, 3, 1234], [9, 2, 3, 1234]]);
  assert.ok(chunks.every(c => c.length <= 48 * 1024 + 24), 'every chunk fits a 64 KiB message');
  assert.equal(fnv1a(new Uint8Array([1, 2, 3])), fnv1a(new Uint8Array([1, 2, 3])));
  assert.notEqual(fnv1a(new Uint8Array([1, 2, 3])), fnv1a(new Uint8Array([1, 2, 4])));
});

test('three peers on a lossy network end bit-identical, edits from everyone included', async () => {
  const net = network(7, .12);
  const a = peer(net, 'a'), b = peer(net, 'b'), c = peer(net, 'c');
  loadScene(a.box.world, 'density');
  for (const p of [a, b, c]) p.lock.setHost('a');
  await run(net, 260, t => {
    if (t % 9 === 0) a.lock.submit(brush(10 + t % 40, 5, M.sand));
    if (t % 11 === 0) b.lock.submit(brush(20 + t % 30, 8, M.metal));
    if (t % 13 === 0) c.lock.submit(brush(30, 6 + t % 20, M.wood));
  });
  await settle(net, a.lock);
  const host = packWorld(a.box.world);
  assert.deepEqual(packWorld(b.box.world), host, 'guest b matches the host byte for byte');
  assert.deepEqual(packWorld(c.box.world), host, 'guest c matches the host byte for byte');
  assert.ok(a.box.world.count > 0);
  // Edits from guests really landed (metal from b, wood from c).
  const has = (k: number) => a.box.world.kind.includes(k);
  assert.ok(has(M.metal) && has(M.wood) && has(M.sand));
});

test('a late joiner, a host handover and edits while paused all converge', async () => {
  const net = network(21, .1);
  const a = peer(net, 'a'), b = peer(net, 'b');
  loadScene(a.box.world, 'cycle');
  for (const p of [a, b]) p.lock.setHost('a');
  await run(net, 120, t => { if (t % 7 === 0) b.lock.submit(brush(5 + t % 50, 3, M.sand)); });
  // A third player joins mid-stroke.
  const c = peer(net, 'c');
  c.lock.setHost('a');
  await run(net, 120, t => { if (t % 5 === 0) c.lock.submit(brush(40, 4 + t % 10, M.water)); });
  // The host leaves; the platform promotes b, who re-anchors everyone.
  net.peers.delete('a');
  for (const p of [b, c]) p.lock.setHost('b');
  await run(net, 150, t => { if (t % 6 === 0) c.lock.submit(brush(20, 10, M.oil)); });
  // Paused: edits still travel, as frames that do not step.
  c.lock.setPaused(true);
  await run(net, 60);
  const pausedAt = b.box.world.tick;
  c.lock.submit(brush(30, 12, M.rock));
  await run(net, 60);
  assert.ok(b.lock.paused, 'a guest can pause the shared chamber');
  assert.equal(b.lock.pausedBy, 'c', 'and everyone sees who paused');
  assert.equal(b.box.world.tick, pausedAt, 'no step while paused');
  await settle(net, b.lock);
  assert.ok(b.box.world.kind.includes(M.rock), 'the paused edit landed');
  assert.deepEqual(packWorld(c.box.world), packWorld(b.box.world), 'joiner and new host agree');
  assert.equal(c.lock.paused, true);
});

test('a guest whose world drifted is put right by the hash check', async () => {
  const net = network(3, 0);
  const a = peer(net, 'a'), b = peer(net, 'b');
  loadScene(a.box.world, 'section');
  for (const p of [a, b]) p.lock.setHost('a');
  await run(net, 60);
  // Corrupt the guest behind the lockstep's back.
  b.box.world.set(5, M.lava);
  await run(net, 200);
  await settle(net, a.lock);
  assert.deepEqual(packWorld(b.box.world), packWorld(a.box.world));
});

test('a guest that finishes an older snapshot last still ends on the newest one', async () => {
  // Two complete transfers arrive while the first load is still inflating;
  // the loads resolve in the opposite order.
  const loads: { bytes: Uint8Array, done: () => void }[] = [];
  let world = 'start';
  const guest = new Lockstep({ me: 'guest', send: () => true }, {
    apply: () => {}, step: () => {}, pack: async () => new Uint8Array(),
    load: bytes => new Promise<void>(done => loads.push({ bytes, done: () => { world = new TextDecoder().decode(bytes); done(); } })),
    hash: () => 0,
  });
  guest.setHost('host');
  const old = new TextEncoder().encode('old'), fresh = new TextEncoder().encode('fresh');
  for (const chunk of chunkSnapshot(old, 1, 100)) guest.receive('snap', chunk, 'host');
  for (const chunk of chunkSnapshot(fresh, 2, 140)) guest.receive('snap', chunk, 'host');
  // Finish whatever loads the guest started, newest first, each exactly once;
  // a guest that queues the newest transfer starts it only later.
  const settle = async () => { for (let n = 0; n < 5; n++) await new Promise(r => setTimeout(r, 0)); };
  for (let round = 0; round < 3; round++) {
    const started = loads.splice(0);
    for (const load of started.reverse()) { load.done(); await settle(); }
  }
  assert.equal(world, 'fresh', 'the world is the newest snapshot');
  guest.receive('f', [{ s: 140, t: 0, c: [] }] as unknown as Json, 'host');
  guest.tick();
  assert.equal(guest.applied, 1, 'frame 140, right after the newest snapshot, applies');
});

test('a guest refuses a host that runs other simulation rules', () => {
  let loaded = 0;
  const seen: number[] = [];
  const guest = new Lockstep({ me: 'guest', send: () => true }, {
    apply: () => {}, step: () => {}, pack: async () => new Uint8Array(),
    load: async () => { loaded++; }, hash: () => 0, revision: 2,
  });
  guest.onMismatch = rev => seen.push(rev);
  guest.setHost('host');
  for (const chunk of chunkSnapshot(new Uint8Array(10), 1, 50, 1)) guest.receive('snap', chunk, 'host');
  // A host from before revisions sends the old 20-byte header.
  const legacy = new Uint8Array(30);
  new DataView(legacy.buffer).setUint32(0, 0x504e534f, true);
  guest.receive('snap', legacy, 'host');
  assert.equal(loaded, 0, 'neither chamber was loaded');
  assert.deepEqual(seen, [1, -1]);
  assert.equal(guest.waiting, true);
  for (const chunk of chunkSnapshot(new Uint8Array(10), 2, 60, 2)) guest.receive('snap', chunk, 'host');
  assert.equal(loaded, 1, 'a host on the same rules is loaded');
  assert.equal(guest.mismatch, null);
});

test('a guest refused for its rules stops asking the host for chambers', () => {
  const sent: string[] = [];
  const guest = new Lockstep({ me: 'guest', send: kind => { sent.push(kind); return true; } }, {
    apply: () => {}, step: () => {}, pack: async () => new Uint8Array(), load: async () => {}, hash: () => 0, revision: 2,
  });
  guest.setHost('host');
  for (const chunk of chunkSnapshot(new Uint8Array(10), 1, 50, 1)) guest.receive('snap', chunk, 'host');
  sent.length = 0;
  for (let n = 0; n < 400; n++) guest.tick();
  assert.equal(sent.filter(k => k === 'hello').length, 0, 'no hello every two seconds');
});
