import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world.ts';
import { M, materials } from '../src/materials.ts';
import {
  MAX_FRAME_COMMANDS, MAX_FRAME_STEPS, MAX_LABELS, MAX_RADIUS,
  applyCommand, lineCells, sanitizeCommands, validateCommand, type Command,
} from '../src/session.ts';
import { packWorld, unpackWorld } from '../src/snapshot.ts';
import { Lockstep, MAX_CHUNKS, chunkSnapshot, fnv1a, readChunk, type Engine, type Json, type Transport } from '../src/lockstep.ts';

const info = { width: 64, height: 40 };
const brush = (extra: Record<string, unknown> = {}): Record<string, unknown> =>
  ({ type: 'brush', x: 10, y: 10, radius: 3, tool: 'draw', erase: false, material: M.sand, dx: 0, dy: 0, shape: 'circle', ...extra });
const bad = materials.length + 22;

// ---- validateCommand ---------------------------------------------------------

test('validateCommand refuses a material that does not exist, wherever a material goes', () => {
  assert.equal(validateCommand(brush({ material: bad }), info), null);
  assert.equal(validateCommand(brush({ material: -1 }), info), null);
  assert.equal(validateCommand(brush({ material: 1.5 }), info), null);
  assert.equal(validateCommand(brush({ replace: bad }), info), null);
  assert.equal(validateCommand({ type: 'rect', x0: 2, y0: 2, x1: 3, y1: 3, erase: false, material: bad, filled: true }, info), null);
  assert.equal(validateCommand({ type: 'rect', x0: 2, y0: 2, x1: 3, y1: 3, erase: false, material: M.sand, filled: true, replace: bad }, info), null);
  assert.equal(validateCommand({ type: 'fill', x: 1, y: 1, material: bad }, info), null);
  assert.ok(validateCommand(brush({ material: materials.length - 1 }), info), 'the last real material is fine');
  // The very commands that used to throw or poison a cloner.
  const world = new World(20, 20);
  assert.throws(() => applyCommand(world, { type: 'rect', x0: 2, y0: 2, x1: 3, y1: 3, erase: false, material: bad as never, filled: true }));
});

test('validateCommand refuses malformed labels and caps their text and number', () => {
  assert.equal(validateCommand({ type: 'label', label: undefined }, info), null);
  assert.equal(validateCommand({ type: 'label' }, info), null);
  assert.equal(validateCommand({ type: 'label', label: { id: 1, x: 1, y: 1, size: 1 } }, info), null);
  assert.equal(validateCommand({ type: 'label', label: { id: 1, x: 1, y: 1, text: 5, size: 1 } }, info), null);
  assert.equal(validateCommand({ type: 'label', label: { id: 1.5, x: 1, y: 1, text: 'a', size: 1 } }, info), null);
  assert.equal(validateCommand({ type: 'label', label: { id: 1, x: 1, y: 1, text: 'a', size: 9 } }, info), null);
  const long = validateCommand({ type: 'label', label: { id: 1, x: 1e9, y: -4, text: 'x'.repeat(5000), size: 2 } }, info) as Extract<Command, { type: 'label' }>;
  assert.equal(long.label.text.length, 120);
  assert.deepEqual([long.label.x, long.label.y], [63, 0]);
  // A new label past the cap is refused; replacing an existing one is not.
  const full = Array.from({ length: MAX_LABELS }, (_, id) => ({ id }));
  assert.equal(validateCommand({ type: 'label', label: { id: 999, x: 1, y: 1, text: 'a', size: 1 } }, { ...info, labels: full }), null);
  assert.ok(validateCommand({ type: 'label', label: { id: 3, x: 1, y: 1, text: 'a', size: 1 } }, { ...info, labels: full }));
});

test('validateCommand clamps coordinates, radii and forces and bounds a line', () => {
  const b = validateCommand(brush({ x: -50, y: 1e9, radius: 9999, dx: 1e12, dy: -1e12, strength: 99 }), info) as Extract<Command, { type: 'brush' }>;
  assert.deepEqual([b.x, b.y], [0, 39]);
  assert.equal(b.radius, MAX_RADIUS);
  assert.ok(Math.abs(b.dx) <= 64 && Math.abs(b.dy) <= 64);
  assert.ok(b.strength! <= 4);
  assert.equal((validateCommand(brush({ x: 3.7 }), info) as Extract<Command, { type: 'brush' }>).x, 3, 'fractions become whole cells');

  const line = validateCommand({ type: 'line', x0: 0, y0: 0, x1: 1e9, y1: -1e9, radius: 1, tool: 'draw', erase: false, material: M.sand, dx: 0, dy: 0, shape: 'circle' }, info) as Extract<Command, { type: 'line' }>;
  assert.deepEqual([line.x1, line.y1], [63, 0]);
  let cells = 0;
  lineCells(line.x0, line.y0, line.x1, line.y1, () => { cells++; });
  assert.ok(cells <= info.width + info.height, 'the clamped line is short');

  for (const junk of [NaN, Infinity, '3', null, {}, [1]]) {
    assert.equal(validateCommand(brush({ x: junk }), info), null, `x = ${String(junk)}`);
    assert.equal(validateCommand(brush({ radius: junk }), info), null);
  }
  assert.equal(validateCommand(brush({ tool: 'nope' }), info), null);
  assert.equal(validateCommand(brush({ shape: 'nope' }), info), null);
  assert.equal(validateCommand(brush({ erase: 'yes' }), info), null);
});

test('validateCommand is idempotent and keeps scene, load and paste off the network', () => {
  const clean = validateCommand(brush({ x: -3, radius: 400 }), info);
  assert.deepEqual(validateCommand(clean, info), clean);
  for (const c of [
    { type: 'scene', scene: 'section' }, { type: 'load', snapshot: new Uint8Array(4) },
    { type: 'paste', region: new Uint8Array(4), x: 0, y: 0, rotation: 0, flip: false }, { type: 'nope' }, null, 4, 'brush', [],
  ]) assert.equal(validateCommand(c, info), null);
  assert.equal(validateCommand({ type: 'settings', settings: null }, info), null);
  assert.deepEqual(validateCommand({ type: 'settings', settings: { tempo: 2, junk: 1, gravity: 7 } }, info), { type: 'settings', settings: { tempo: 2 } });
});

test('sanitizeCommands caps commands, steps and work per frame and keeps the $from stamp', () => {
  const many = Array.from({ length: 500 }, () => brush());
  assert.equal(sanitizeCommands(many, info).length, MAX_FRAME_COMMANDS);
  const steps = sanitizeCommands(Array.from({ length: 50 }, () => ({ type: 'step' })), info);
  assert.equal(steps.length, MAX_FRAME_STEPS);
  const big = { width: 448, height: 252 };
  const heavy = Array.from({ length: 50 }, () => ({ type: 'line', x0: 0, y0: 0, x1: 447, y1: 251, radius: 24, tool: 'draw', erase: false, material: M.sand, dx: 0, dy: 0, shape: 'circle' }));
  assert.ok(sanitizeCommands(heavy, big).length < 10, 'a flood of huge strokes is cut short');
  const stamped = sanitizeCommands([{ ...brush(), $from: 'bob' }, brush()], info) as { $from?: string }[];
  assert.equal(stamped[0].$from, 'bob');
  assert.equal(stamped[1].$from, undefined);
});

// ---- Lockstep ----------------------------------------------------------------

function recording(me: string, accept = () => true) {
  const sent: { kind: string, data: Json | Uint8Array, to?: string }[] = [];
  const transport: Transport = { me, send: (kind, data, to) => { if (!accept()) return false; sent.push({ kind, data, to }); return true; } };
  return { sent, transport };
}

function engine(over: Partial<Engine> = {}): Engine & { applied: Json[], steps: number } {
  const state = { applied: [] as Json[], steps: 0 };
  return Object.assign(state, {
    apply: (c: Json) => { state.applied.push(c); },
    step: () => { state.steps++; },
    pack: async () => new Uint8Array(10), load: async () => {}, hash: () => 0,
  }, over);
}

const quiet = (lock: Lockstep) => { const errors: unknown[] = []; lock.onError = e => errors.push(e); return errors; };

test('a guest applies the rest of a frame, survives a throwing command and asks to resync', () => {
  const { sent, transport } = recording('guest');
  let calls = 0;
  const eng = engine({ apply: () => { if (calls++ === 0) throw new Error('boom'); } });
  const guest = new Lockstep(transport, eng);
  const errors = quiet(guest);
  guest.setHost('host');
  for (const chunk of chunkSnapshot(new Uint8Array(10), 1, 0)) guest.receive('snap', chunk, 'host');
  return new Promise<void>(resolve => setTimeout(() => {
    assert.equal(guest.waiting, false);
    guest.receive('f', [{ s: 0, t: 1, c: [{ type: 'a' }, { type: 'b' }] }, { s: 1, t: 1, c: [] }] as unknown as Json, 'host');
    assert.doesNotThrow(() => guest.tick());
    assert.equal(calls, 2, 'the second command of the frame still ran');
    assert.equal(eng.steps, 1, 'and frame 0 stepped; frame 1 waits for the snapshot');
    assert.equal(errors.length, 1);
    assert.equal(guest.waiting, true);
    assert.ok(sent.some(m => m.kind === 'hello' && m.to === 'host'), 'a new snapshot was requested');
    resolve();
  }, 20));
});

test('a throwing host step does not escape tick and re-anchors the room, rate limited', async () => {
  const { sent, transport } = recording('host');
  const eng = engine({ step: () => { throw new Error('step'); } });
  const host = new Lockstep(transport, eng);
  const errors = quiet(host);
  host.setHost('host');
  await new Promise(r => setTimeout(r, 5));
  const before = sent.filter(m => m.kind === 'snap').length;
  for (let n = 0; n < 30; n++) assert.doesNotThrow(() => host.tick());
  await new Promise(r => setTimeout(r, 5));
  assert.equal(errors.length, 30);
  assert.equal(sent.filter(m => m.kind === 'snap').length, before + 1, 'one snapshot, not one per tick');
});

test('malformed frames, inputs, hashes and chunks are dropped without throwing', async () => {
  const { transport } = recording('guest');
  const eng = engine();
  const guest = new Lockstep(transport, eng);
  quiet(guest);
  guest.setHost('host');
  for (const chunk of chunkSnapshot(new Uint8Array(10), 1, 0)) guest.receive('snap', chunk, 'host');
  await new Promise(r => setTimeout(r, 20));
  const junk: unknown[] = [
    null, 7, 'x', {}, [null], [{}], [{ s: 0 }], [{ s: 0, t: 1 }], [{ s: 0, t: 1, c: 'nope' }], [{ s: 0, t: 5, c: [] }],
    [{ s: 0.5, t: 1, c: [] }], [{ s: -1, t: 1, c: [] }], [{ s: 0, t: 1, c: [], p: 4 }], [{ s: 0, t: 1, c: new Array(5000).fill(0) }],
    [{ s: 1e300, t: 1, c: [] }],
  ];
  for (const data of junk) assert.doesNotThrow(() => guest.receive('f', data as Json, 'host'));
  assert.doesNotThrow(() => guest.tick());
  assert.equal(guest.applied, 0, 'none of it was applied');
  assert.equal(eng.steps, 0);
  // A frame of an object without the right shape is dropped, a good one lands.
  guest.receive('f', [{ s: 0, t: 1, c: [], p: '' }] as unknown as Json, 'host');
  guest.tick();
  assert.equal(guest.applied, 1);

  const { transport: t2 } = recording('host');
  const host = new Lockstep(t2, engine());
  quiet(host);
  host.setHost('host');
  for (const data of [null, 5, 'x', [], {}, { c: 5 }, { c: null }, { s: 1 }, { s: 'a', h: 'b' }]) {
    for (const kind of ['in', 'h', 'need', 'hello']) assert.doesNotThrow(() => host.receive(kind, data as Json, 'guest'));
  }
});

test('lockstep gives the engine only what its sanitizer returns, on the host and on a guest', async () => {
  const sanitize = (list: Json[]) => list.filter(c => (c as { ok?: boolean })?.ok === true);
  const { transport } = recording('host');
  const eng = engine({ sanitize });
  const host = new Lockstep(transport, eng);
  host.setHost('host');
  host.receive('in', { c: [{ ok: true, n: 1 }, { ok: false }, 5, null, { type: '$pause', paused: 'yes' }] } as unknown as Json, 'bob');
  host.tick();
  assert.equal(eng.applied.length, 1);
  assert.equal((eng.applied[0] as { $from?: string }).$from, 'bob', 'the sender is stamped after validation');
  assert.equal(host.paused, false, 'a non-boolean pause request does not pause');
  // A hostile host's frame is cut down on the guest as well.
  const g = engine({ sanitize });
  const guest = new Lockstep(recording('guest').transport, g);
  guest.setHost('mallory');
  for (const chunk of chunkSnapshot(new Uint8Array(10), 1, 0)) guest.receive('snap', chunk, 'mallory');
  await new Promise(r => setTimeout(r, 20));
  guest.receive('f', [{ s: 0, t: 0, c: [{ ok: false }, { ok: true }, 'junk'] }] as unknown as Json, 'mallory');
  guest.tick();
  assert.equal(g.applied.length, 1);
});

test('a host frame carries a bounded number of commands; the rest waits', () => {
  const { sent, transport } = recording('host');
  const host = new Lockstep(transport, engine());
  host.setHost('host');
  for (let n = 0; n < 300; n++) host.submit({ type: 'x', n });
  host.tick(); host.tick(); host.tick(); host.tick();
  const frames = sent.filter(m => m.kind === 'f').flatMap(m => m.data as unknown as { c: Json[] }[]);
  assert.ok(frames.every(f => f.c.length <= MAX_FRAME_COMMANDS));
  assert.equal(frames.reduce((n, f) => n + f.c.length, 0), 300, 'nothing was lost, only spread over frames');
});

// ---- snapshot chunks -----------------------------------------------------------

test('readChunk refuses a hostile chunk count instead of letting a guest allocate for it', () => {
  const chunk = chunkSnapshot(new Uint8Array(100), 1, 0)[0];
  const view = new DataView(chunk.buffer);
  view.setUint32(12, 0xffffffff, true);
  assert.equal(readChunk(chunk), null);
  view.setUint32(12, MAX_CHUNKS + 1, true);
  assert.equal(readChunk(chunk), null);
  view.setUint32(12, MAX_CHUNKS, true);
  assert.ok(readChunk(chunk));
  view.setUint32(12, 3, true);
  view.setUint32(8, 3, true);
  assert.equal(readChunk(chunk), null, 'an index past the count');
  view.setUint32(8, 0, true);
  view.setUint32(12, 0, true);
  assert.equal(readChunk(chunk), null, 'a zero count');

  // And a guest fed that chunk neither throws nor starts a load.
  let loads = 0;
  const guest = new Lockstep(recording('g').transport, engine({ load: async () => { loads++; } }));
  guest.setHost('h');
  view.setUint32(12, 0xffffffff, true);
  assert.doesNotThrow(() => guest.receive('snap', chunk, 'h'));
  assert.equal(loads, 0);
});

test('a guest ignores chunks that contradict the transfer they claim to join', async () => {
  let loaded: Uint8Array | null = null;
  const guest = new Lockstep(recording('g').transport, engine({ load: async b => { loaded = b; } }));
  guest.setHost('h');
  const real = chunkSnapshot(new Uint8Array(100_000).fill(7), 5, 10);
  assert.equal(real.length, 3);
  guest.receive('snap', real[0], 'h');
  const liar = chunkSnapshot(new Uint8Array(1_000_000), 5, 99);
  guest.receive('snap', liar[1], 'h');
  guest.receive('snap', real[1], 'h');
  guest.receive('snap', real[2], 'h');
  await new Promise(r => setTimeout(r, 20));
  assert.equal(loaded!.length, 100_000);
});

// ---- setHost ---------------------------------------------------------------------

test('setHost drops what was queued for the old host', async () => {
  let open = false;
  const { sent, transport } = recording('guest', () => open);
  const guest = new Lockstep(transport, engine());
  guest.setHost('old');
  guest.submit({ type: 'x', n: 1 });
  for (let n = 0; n < 6; n++) guest.tick();
  assert.ok(guest.backlog >= 2, 'a hello and an input wait, the platform refused them');
  guest.setHost('new');
  open = true;
  for (let n = 0; n < 200; n++) guest.tick();
  assert.ok(sent.length > 0, 'the new host was greeted');
  assert.ok(sent.every(m => m.to === 'new'), 'nothing went to the old host: ' + JSON.stringify(sent.map(m => m.to)));
  assert.ok(sent.some(m => m.kind === 'hello'));
});

test('setHost forgets inputs, hashes and unsent frames of the old run', async () => {
  const { sent, transport } = recording('a');
  const eng = engine();
  const lock = new Lockstep(transport, eng);
  lock.setHost('a');
  lock.receive('in', { c: [{ type: 'x' }] } as unknown as Json, 'b');
  lock.setHost('b');
  lock.setHost('a');
  lock.tick();
  assert.equal(eng.applied.length, 0, "a guest's input addressed to the old run is not framed in the new one");
  // The old run's hash book is gone, so a stale guest hash cannot trigger a snapshot.
  await new Promise(r => setTimeout(r, 5));
  sent.length = 0;
  for (let n = 0; n < 41; n++) lock.tick();
  lock.setHost('c');
  lock.setHost('a');
  await new Promise(r => setTimeout(r, 5));
  sent.length = 0;
  lock.receive('h', { s: 0, h: 12345 }, 'b');
  await new Promise(r => setTimeout(r, 5));
  assert.equal(sent.filter(m => m.kind === 'snap').length, 0);
});

// ---- snapshot amplification ----------------------------------------------------

test('a guest asking again while its snapshot is still queued does not start another one', async () => {
  let packs = 0;
  let open = false;
  const { sent, transport } = recording('host', () => open);
  const host = new Lockstep(transport, engine({ pack: async () => { packs++; return new Uint8Array(200_000); } }));
  // The host's own start-up snapshot drains first.
  open = true;
  host.setHost('host');
  await new Promise(r => setTimeout(r, 5));
  for (let n = 0; n < 400; n++) host.tick();
  assert.equal(host.backlog, 0);
  open = false;
  const base = packs;
  for (let n = 0; n < 5; n++) host.receive('hello', {}, 'g');
  await new Promise(r => setTimeout(r, 10));
  assert.equal(packs, base + 1, 'five hellos, one pack');
  // The first transfer is out and a later hello may start a new one.
  open = true;
  for (let n = 0; n < 400; n++) host.tick();
  assert.equal(host.backlog, 0);
  host.receive('hello', {}, 'g');
  await new Promise(r => setTimeout(r, 10));
  assert.equal(packs, base + 2);
  assert.ok(sent.some(m => m.kind === 'snap'));
});

// ---- the engine rules this relies on -------------------------------------------------

test('a poisoned command no longer stays queued in a Session', async () => {
  const { Session } = await import('../src/session.ts');
  const session = new Session(new World(20, 20));
  session.submit({ type: 'rect', x0: 2, y0: 2, x1: 3, y1: 3, erase: false, material: bad as never, filled: true });
  assert.throws(() => session.flush());
  assert.equal(session.pending, 0);
  assert.doesNotThrow(() => session.flush());
});

test('a world reloaded from a snapshot still agrees with its hash (sanity for the helpers)', () => {
  const w = new World(20, 20);
  w.set(5, M.sand);
  assert.equal(fnv1a(packWorld(unpackWorld(packWorld(w)))), fnv1a(packWorld(w)));
});
