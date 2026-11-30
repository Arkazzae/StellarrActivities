import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World, type Traveller } from '../src/world.ts';
import { M } from '../src/materials.ts';
import { LinkedEdges, SILENCE_MS, decodeEdge, encodeEdge, incomingKind, linkOrder, ring } from '../src/linked.ts';

const count = (w: World, k: number) => w.kind.reduce((n, v) => n + Number(v === k), 0);
const floor = (w: World, k = M.rock) => { for (let x = 0; x < w.width; x++) w.set((w.height - 1) * w.width + x, k); };

// Two chambers side by side: a's right edge is b's left edge. Each steps on
// its own; what leaves one is handed to the other, as the network would.
function pair(width = 40, height = 30) {
  const a = new World(width, height), b = new World(width, height);
  a.portals.right = true;
  b.portals.left = true;
  const flip = (list: Traveller[]) => list.map(t => ({ ...t, side: (1 - t.side) as 0 | 1 }));
  return {
    a, b,
    step(n = 1, air = true) {
      for (let k = 0; k < n; k++) {
        a.blockedRight.set(b.edgeMask(0));
        b.blockedLeft.set(a.edgeMask(1));
        if (air) {
          a.air.ghostRight = b.air.edgeColumn(0);
          b.air.ghostLeft = a.air.edgeColumn(1);
        }
        a.step();
        b.step();
        b.inject(flip(a.outbox.splice(0)));
        a.inject(flip(b.outbox.splice(0)));
      }
    },
  };
}

test('water poured against a passage flows into the neighbour and none is lost', () => {
  const { a, b, step } = pair();
  floor(a); floor(b);
  for (let x = 20; x < 40; x++) for (let y = 15; y < 29; y++) a.set(y * 40 + x, M.water);
  const total = count(a, M.water);
  step(300);
  assert.ok(count(b, M.water) > total / 4, `the neighbour got a share (${count(b, M.water)} of ${total})`);
  assert.equal(count(a, M.water) + count(b, M.water) + a.waiting + b.waiting, total, 'every cell of water is somewhere');
  // The crossing cells keep what they carried: temperature and paint.
  const hot = new World(10, 10), cold = new World(10, 10);
  hot.portals.right = true;
  hot.set(5 * 10 + 9, M.oil, 50); // warm, below oil's 60 °C boil
  hot.decor[5 * 10 + 9] = 0xff3366ff;
  hot.drift[5 * 10 + 9] = 2;
  hot.configure({ gravity: 'off' });
  for (let n = 0; n < 5 && !hot.outbox.length; n++) hot.step();
  assert.equal(hot.outbox.length, 1, 'a drifting drop at the edge crosses');
  cold.inject(hot.outbox.map(t => ({ ...t, side: 0 as const })));
  cold.configure({ gravity: 'off' });
  cold.step();
  const at = cold.kind.indexOf(M.oil);
  assert.ok(at >= 0 && at % 10 < 3, 'it lands at the near edge');
  assert.ok(Math.abs(cold.temp[at] - 50) < 5);
  assert.equal(cold.decor[at], 0xff3366ff);
});

test('pools meeting at an edge level out without trading columns, a bank there is a wall', () => {
  const { a, b, step } = pair(30, 30);
  floor(a); floor(b);
  for (let x = 0; x < 30; x++) for (let y = 15; y < 29; y++) { a.set(y * 30 + x, M.water); b.set(y * 30 + x, M.water); }
  let crossed = 0;
  for (let n = 0; n < 50; n++) { step(); crossed += a.outbox.length + b.outbox.length + a.waiting + b.waiting; }
  assert.ok(crossed < 20, `level pools stay put (${crossed} crossings in 50 steps)`);
  // The neighbour's edge is a sand bank: water poured against it stays home.
  const bank = pair(30, 30);
  floor(bank.a); floor(bank.b);
  for (let x = 0; x < 3; x++) for (let y = 10; y < 29; y++) bank.b.set(y * 30 + x, M.sand);
  for (let x = 15; x < 30; x++) for (let y = 15; y < 29; y++) bank.a.set(y * 30 + x, M.water);
  bank.step(150);
  assert.ok(bank.b.waiting < 30, `nothing piles up unseen behind the bank (${bank.b.waiting} waiting)`);
});

test('a closed edge and blocked rows still act as a wall', () => {
  const closed = new World(20, 20);
  floor(closed);
  for (let x = 10; x < 20; x++) for (let y = 10; y < 19; y++) closed.set(y * 20 + x, M.water);
  for (let n = 0; n < 100; n++) closed.step();
  assert.equal(closed.outbox.length, 0, 'no passage, no travellers');
  const { a, b, step } = pair(20, 20);
  floor(a); floor(b);
  // The neighbour's whole edge is rock: nothing can arrive there.
  for (let y = 0; y < 20; y++) b.set(y * 20, M.rock);
  for (let x = 10; x < 20; x++) for (let y = 10; y < 19; y++) a.set(y * 20 + x, M.water);
  const before = count(a, M.water);
  step(150);
  assert.equal(count(a, M.water), before, 'the water stayed home');
  assert.equal(count(b, M.water), 0);
  // A paused neighbour reports every row blocked.
  assert.ok(new World(8, 8).edgeMask(0, true).every(v => v === 1));
});

test('arrivals that find the edge full wait and land when there is room', () => {
  const w = new World(10, 10);
  w.configure({ gravity: 'off' });
  for (let y = 0; y < 10; y++) for (let x = 0; x < 3; x++) w.set(y * 10 + x, M.rock);
  const t: Traveller = { side: 0, y: 5, kind: M.sand, temp: 20, shade: 3, life: 0, meltProduct: 0, content: 0, fall: 0, drift: 0, latent: 0, decor: 0 };
  w.inject([t, { ...t, kind: 999 }, { ...t, y: Number.NaN }]);
  w.step();
  assert.equal(w.waiting, 1, 'one good traveller waits, the broken ones are dropped');
  w.set(5 * 10, M.empty);
  w.step();
  assert.equal(w.waiting, 0);
  assert.equal(w.kind[5 * 10], M.sand);
});

test('a pressure wave crosses the passage through the ghost columns', () => {
  const { a, b, step } = pair(40, 40);
  for (let i = 0; i < a.air.pressure.length; i++) if (i % a.air.cols >= a.air.cols - 3) a.air.pressure[i] = 6;
  step(20);
  const edge = b.air.pressure[Math.floor(b.air.rows / 2) * b.air.cols];
  assert.ok(edge > .2, `the neighbour's edge felt it (${edge.toFixed(2)})`);
  // Without the ghosts the same wave stays home.
  const lone = pair(40, 40);
  for (let i = 0; i < lone.a.air.pressure.length; i++) if (i % lone.a.air.cols >= lone.a.air.cols - 3) lone.a.air.pressure[i] = 6;
  lone.step(20, false);
  assert.ok(lone.b.air.pressure.every(p => p === 0));
});

test('an edge message survives the round trip and rejects junk', () => {
  const w = new World(30, 20);
  w.portals.left = true;
  w.set(3 * 30, M.rock);
  const travellers: Traveller[] = [
    { side: 0, y: 7, kind: M.water, temp: 31.5, shade: 9, life: 12, meltProduct: M.sand, content: 4, fall: 1.5, drift: -2, latent: 3, decor: 0x80112233 },
  ];
  const bytes = encodeEdge({ side: 0, paused: false, mask: w.edgeMask(0), air: w.air.edgeColumn(0), travellers });
  const back = decodeEdge(bytes)!;
  assert.equal(back.side, 0);
  assert.equal(back.paused, false);
  assert.equal(back.mask[3], 1);
  assert.equal(back.mask[4], 0);
  assert.equal(back.air.pressure.length, w.air.rows);
  assert.deepEqual(back.travellers, travellers);
  assert.equal(decodeEdge(new Uint8Array([1, 2, 3])), null);
  assert.equal(decodeEdge(bytes.subarray(0, bytes.length - 5)), null);
});

test('the ring puts everyone between two neighbours; two players make a cylinder', () => {
  assert.deepEqual(ring(['a', 'b', 'c'], 'a'), { left: 'c', right: 'b' });
  assert.deepEqual(ring(['a', 'b', 'c'], 'c'), { left: 'b', right: 'a' });
  assert.deepEqual(ring(['a', 'b'], 'a'), { left: 'b', right: 'b' });
  assert.deepEqual(ring(['a'], 'a'), { left: null, right: null });
  assert.deepEqual(ring(['a', 'b'], 'x'), { left: null, right: null });
});

test('the ring order is sorted ids of seated, connected players, seats first', () => {
  // Sorted, not join order: every client builds the same ring even when it
  // hears about participants in a different sequence.
  assert.deepEqual(linkOrder(['c', 'a', 'b'], ['a', 'b', 'c', 'd']), ['a', 'b', 'c']);
  assert.deepEqual(linkOrder([], ['c', 'a', 'b']), ['a', 'b', 'c']);
  assert.deepEqual(linkOrder(['a', 'x'], ['a', 'b']), ['a'], 'a disconnected seat drops out');
  assert.deepEqual(linkOrder(['b', 'b', 'a'], ['a', 'b']), ['a', 'b'], 'duplicates collapse');
  assert.deepEqual(linkOrder([], []), []);
  assert.deepEqual(ring(linkOrder(['c', 'b', 'a'], ['a', 'b', 'c']), 'b'), { left: 'a', right: 'c' });
});

test('the arrival signal picks the most common material of the window', () => {
  const now = 10_000;
  const list = [
    { kind: M.water, at: now - 900 }, { kind: M.water, at: now - 400 },
    { kind: M.sand, at: now - 300 }, { kind: M.water, at: now - 1200 },
  ];
  assert.equal(incomingKind(list, now, 1000), M.water, 'two waters beat one sand in the last second');
  assert.equal(incomingKind(list, now, 2000), M.water, 'the older drop counts in a wider window');
  assert.equal(incomingKind([{ kind: M.water, at: now - 5000 }], now, 1000), 0, 'nothing recent: no signal');
  assert.equal(incomingKind([], now, 1000), 0);
});

test('edges over a network: open after the first report, a wall while paused or silent', () => {
  // Two chambers, a in-memory network delivering each report on the next tick.
  const worlds = { a: new World(30, 20), b: new World(30, 20) };
  let queue: { to: 'a' | 'b', from: 'a' | 'b', bytes: Uint8Array }[] = [];
  const mk = (me: 'a' | 'b') => new LinkedEdges({ send: (bytes, to) => { queue.push({ to: to as 'a' | 'b', from: me, bytes }); return true; } });
  const edges = { a: mk('a'), b: mk('b') };
  edges.a.setNeighbours('b', 'b');
  edges.b.setNeighbours('a', 'a');
  for (const w of Object.values(worlds)) floor(w);
  for (let x = 15; x < 30; x++) for (let y = 10; y < 19; y++) worlds.a.set(y * 30 + x, M.water);
  const total = count(worlds.a, M.water);
  let now = 0;
  const paused = { a: false, b: false };
  const silent = { a: false, b: false };
  const tick = (n: number) => {
    for (let k = 0; k < n; k++) {
      now += 25;
      const due = queue;
      queue = [];
      for (const m of due) edges[m.to].receive(m.bytes, m.from, worlds[m.to], now);
      for (const id of ['a', 'b'] as const) {
        // A hidden tab runs no frames: no step and no report.
        if (silent[id]) continue;
        edges[id].prepare(worlds[id], now);
        if (!paused[id]) worlds[id].step();
        edges[id].report(worlds[id], paused[id], now);
      }
    }
  };
  assert.equal(edges.a.state(1, now), 'waiting');
  tick(2);
  assert.equal(edges.a.state(1, now), 'open', 'the first report opens the passage');
  tick(200);
  const inB = count(worlds.b, M.water);
  assert.ok(inB > 0, `water crossed (${inB})`);
  // b pauses: its edges report every row blocked, nothing more arrives.
  paused.b = true;
  tick(4);
  assert.equal(edges.a.state(1, now), 'paused');
  const frozen = count(worlds.b, M.water) + worlds.b.waiting;
  tick(80);
  assert.equal(count(worlds.b, M.water) + worlds.b.waiting, frozen, 'a paused neighbour takes nothing');
  paused.b = false;
  // b goes quiet (a hidden tab): after the silence the edge is a wall.
  silent.b = true;
  tick(Math.ceil(SILENCE_MS / 25) + 2);
  assert.equal(edges.a.state(1, now), 'silent');
  assert.equal(worlds.a.portals.right, false);
  silent.b = false;
  tick(3);
  assert.equal(edges.a.state(1, now), 'open', 'and opens again when b is back');
  tick(40);
  const travelling = queue.reduce((n, m) => n + decodeEdge(m.bytes)!.travellers.length, 0);
  const all = (['a', 'b'] as const).reduce((n, id) => n + count(worlds[id], M.water) + worlds[id].waiting + worlds[id].outbox.length, travelling);
  assert.equal(all, total, 'through all of it no water was lost or doubled');
  // Leaving the mode closes both edges and takes back what was on its way.
  edges.a.close(worlds.a);
  assert.equal(worlds.a.portals.left || worlds.a.portals.right, false);
  assert.equal(worlds.a.air.ghostLeft, null);
});

test('arrivals never tunnel behind a sealed edge column', () => {
  const W = 9, H = 9;
  const w = new World(W, H);
  for (let y = 0; y < H; y++) if (y !== 6) w.set(y * W, M.glass);
  w.set(6 * W, M.water); // the one open row plugged up since the edge report
  w.portals = { left: true, right: false };
  const grain: Traveller = { side: 0, y: 6, kind: M.sand, temp: 20, shade: 7, life: 0,
    meltProduct: 0, content: 0, fall: 0, drift: 0, latent: 0, decor: 0 };
  w.inject([grain]);
  w.step();
  assert.equal(w.waiting, 1, 'the arrival keeps waiting for the opening');
  assert.equal(w.kind.indexOf(M.sand), -1, 'nothing teleported into the pocket behind the glass');
});

test('nothing is lost when the network drops and repeats edge messages', () => {
  const W = 60, H = 40;
  const a = new World(W, H), b = new World(W, H);
  for (const w of [a, b]) for (let x = 0; x < W; x++) w.set((H - 1) * W + x, M.rock);
  for (let y = 5; y < H - 1; y++) for (let x = W - 12; x < W; x++) a.set(y * W + x, M.water);
  for (let y = 1; y < 5; y++) for (let x = W - 20; x < W; x++) a.set(y * W + x, M.steam, 120);
  let now = 0, sent = 0, lossy = true;
  // Every 7th message is lost and every 11th arrives twice while lossy.
  const wire = (deliver: (d: Uint8Array) => void) => ({ send: (d: Uint8Array) => {
    sent++;
    if (lossy && sent % 7 === 0) return true;
    deliver(d);
    if (lossy && sent % 11 === 0) deliver(d);
    return true;
  } });
  const ea: LinkedEdges = new LinkedEdges(wire(d => eb.receive(d, 'A', b, now)));
  const eb: LinkedEdges = new LinkedEdges(wire(d => ea.receive(d, 'B', a, now)));
  ea.setNeighbours('B', 'B'); eb.setNeighbours('A', 'A');
  const total = () => a.count + b.count + a.waiting + b.waiting + a.outbox.length + b.outbox.length + ea.inFlight + eb.inFlight;
  const start = total();
  const run = (ticks: number, paused = false) => {
    for (let n = 0; n < ticks; n++) {
      now += 25;
      ea.prepare(a, now); eb.prepare(b, now);
      a.step(); b.step();
      ea.report(a, paused, now); eb.report(b, paused, now);
    }
  };
  run(1200);
  lossy = false;
  run(200);
  // Both pause: the passages close, nothing new sets out, the acks of what
  // already arrived come back. (Until then a delivered batch is counted twice:
  // in the receiver's chamber and in the sender's unacknowledged list.)
  run(100, true);
  assert.ok(b.count > 50, `particles did cross (${b.count} in b)`);
  assert.equal(ea.inFlight + eb.inFlight, 0, 'every batch was acknowledged');
  assert.equal(total(), start, 'every particle is still somewhere');
});

test('a late message from a neighbour\'s previous run neither repeats particles nor fakes an ack', () => {
  const W = 10, H = 6, world = new World(W, H);
  const edge = new LinkedEdges({ send: () => true });
  edge.setNeighbours('B', null);
  const grain: Traveller = { side: 1, y: 2, kind: M.sand, temp: 20, shade: 0, life: 0, meltProduct: 0, content: 0, fall: 0, drift: 0, latent: 0, decor: 0 };
  const msg = (epoch: number, seq: number, ack = 0, ackEpoch = 0) => encodeEdge({
    side: 1, paused: false, mask: new Uint8Array(H), air: world.air.edgeColumn(1), travellers: seq ? [grain] : [], seq, ack, epoch, ackEpoch,
  });
  edge.receive(msg(7, 1), 'B', world, 0);
  edge.receive(msg(9, 1), 'B', world, 0);   // the neighbour reloaded: a new run
  edge.receive(msg(7, 1), 'B', world, 0);   // the old run's batch, late and repeated
  assert.equal(world.waiting, 2, 'one batch from each run, no repeat');
  // My own batch must survive an ack that counts another run of mine.
  world.portals.left = true;
  world.outbox.push({ ...grain, side: 0 });
  edge.report(world, false, 0, true);
  assert.equal(edge.inFlight, 1);
  edge.receive(msg(9, 0, 5, 12345), 'B', world, 1);
  assert.equal(edge.inFlight, 1, 'an ack for some other run of mine retires nothing');
});

test('a neighbour flickering out of the ring and back neither drops nor copies particles in flight', () => {
  const W = 10, H = 6, world = new World(W, H);
  const sent: Uint8Array[] = [];
  const edge = new LinkedEdges({ send: d => { sent.push(d); return true; } });
  edge.setNeighbours(null, 'B');
  const grain: Traveller = { side: 1, y: 2, kind: M.sand, temp: 20, shade: 0, life: 0, meltProduct: 0, content: 0, fall: 0, drift: 0, latent: 0, decor: 0 };
  // B speaks first so the edge is open, then I send a batch to it.
  const fromB = (seq = 0, ack = 0, ackEpoch = 0) => encodeEdge({ side: 0, paused: false, mask: new Uint8Array(H), air: world.air.edgeColumn(0), travellers: seq ? [grain] : [], seq, ack, epoch: 5, ackEpoch });
  edge.receive(fromB(), 'B', world, 0);
  world.outbox.push({ ...grain });
  edge.report(world, false, 0, true);
  assert.equal(edge.inFlight, 1);
  const myEpoch = decodeEdge(sent[sent.length - 1])!.epoch!;
  edge.setNeighbours(null, null);          // the presence list flickers
  edge.setNeighbours(null, 'B');
  assert.equal(edge.inFlight, 1, 'the batch is neither dropped nor taken back');
  assert.equal(world.waiting, 0, 'nothing came home to be counted twice');
  edge.receive(fromB(0, 1, myEpoch), 'B', world, 10);
  assert.equal(edge.inFlight, 0, 'B acknowledges it after the flicker');
});
