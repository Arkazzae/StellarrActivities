import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world.ts';
import { M, materials } from '../src/materials.ts';
import { loadScene, scenes } from '../src/scenes.ts';
import { packRegion, packWorld, pasteRegion, unpackWorld } from '../src/snapshot.ts';
import { DEFAULT_SETTINGS } from '../src/settings.ts';

const advance = (w: World, steps: number) => { for (let n = 0; n < steps; n++) w.step(); };
const count = (w: World, k: number) => w.kind.reduce((n, v) => n + Number(v === k), 0);
const pad = (n: number) => (n + 7) & ~7;

// Split a version-2 snapshot into its sections and put one back together, so
// tests can rewrite a section the way an older or newer Osyp would have.
function sections(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const list: [string, Uint8Array][] = [];
  let off = 64;
  for (let n = view.getUint32(28, true); n > 0; n--) {
    const size = view.getUint32(off + 4, true);
    list.push([String.fromCharCode(...bytes.subarray(off, off + 4)), bytes.slice(off + 8, off + 8 + size)]);
    off += 8 + pad(size);
  }
  return list;
}
function assemble(header: Uint8Array, list: [string, Uint8Array][]) {
  const out = new Uint8Array(list.reduce((sum, [, data]) => sum + 8 + pad(data.length), 64));
  const view = new DataView(out.buffer);
  out.set(header.subarray(0, 64));
  view.setUint32(28, list.length, true);
  let off = 64;
  for (const [tag, data] of list) {
    out.set([...tag].map(c => c.charCodeAt(0)), off);
    view.setUint32(off + 4, data.length, true);
    out.set(data, off + 8);
    off += 8 + pad(data.length);
  }
  return out;
}

// The version-1 layout, exactly as Osyp wrote it before sections existed.
function packV1(world: World) {
  const fields = [['kind', 1], ['shade', 1], ['life', 2], ['meltProduct', 1], ['content', 1],
    ['fall', 4], ['drift', 4], ['residual', 4], ['residualY', 4], ['columnLoad', 4],
    ['updated', 4], ['chargeUntil', 4], ['previousPressure', 4], ['latent', 4], ['temp', 8]] as const;
  const airFields = [['pressure', 4], ['u', 4], ['v', 4], ['thermalFlux', 4], ['heat', 8]] as const;
  const cells = world.width * world.height, blocks = world.air.cols * world.air.rows;
  const size = 64 + world.emitters.length * 16 + fields.reduce((s, [, b]) => s + pad(cells * b), 0) +
    airFields.reduce((s, [, b]) => s + pad(blocks * b), 0);
  const out = new Uint8Array(size), view = new DataView(out.buffer);
  out.set([0x4f, 0x53, 0x59, 0x50]);
  out[4] = 1; out[5] = 1;
  view.setUint32(8, world.width, true); view.setUint32(12, world.height, true);
  view.setUint32(16, world.tick, true); view.setUint32(20, world.rngState >>> 0, true);
  view.setUint32(24, cells, true); view.setUint32(28, world.emitters.length, true); view.setUint32(32, blocks, true);
  let off = 64;
  for (const e of world.emitters) {
    view.setUint32(off, e.x, true); view.setUint32(off + 4, e.y, true);
    view.setUint32(off + 8, e.material, true); view.setUint32(off + 12, e.every, true);
    off += 16;
  }
  for (const [name, b] of fields) { const a = world[name]; out.set(new Uint8Array(a.buffer, a.byteOffset, cells * b), off); off += pad(cells * b); }
  for (const [name, b] of airFields) { const a = world.air[name]; out.set(new Uint8Array(a.buffer, a.byteOffset, blocks * b), off); off += pad(blocks * b); }
  return out;
}

test('every scene resumes from a snapshot byte for byte, light and gravity field included', () => {
  for (const [scene] of scenes) {
    const straight = new World(160, 90);
    loadScene(straight, scene);
    advance(straight, 60);
    const resumed = unpackWorld(packWorld(straight));
    advance(straight, 120);
    advance(resumed, 120);
    assert.deepEqual(packWorld(resumed), packWorld(straight), `${scene} diverged after a resume`);
  }
});

test('non-default settings travel in the snapshot and resume identically', () => {
  const straight = new World(120, 80);
  loadScene(straight, 'cycle');
  straight.configure({ gravity: 'off', edges: 'void', air: 'no-velocity', ambient: 60, tempo: 2, customGravity: [1, -1], newtonianGravity: false });
  advance(straight, 40);
  const resumed = unpackWorld(packWorld(straight));
  assert.deepEqual(resumed.settings, { gravity: 'off', edges: 'void', air: 'no-velocity', ambient: 60, tempo: 2, customGravity: [1, -1], newtonianGravity: false });
  advance(straight, 80);
  advance(resumed, 80);
  assert.deepEqual(packWorld(resumed), packWorld(straight));
});

test('a version-1 file still loads, with default settings and no beams', () => {
  const w = new World(60, 40);
  loadScene(w, 'section');
  advance(w, 30);
  const loaded = unpackWorld(packV1(w));
  assert.deepEqual(loaded.kind, w.kind);
  assert.deepEqual(loaded.temp, w.temp);
  assert.deepEqual(loaded.air.pressure, w.air.pressure);
  assert.equal(loaded.tick, w.tick);
  assert.equal(loaded.rngState, w.rngState);
  assert.deepEqual(loaded.settings, DEFAULT_SETTINGS);
  assert.equal(loaded.light.count, 0);
});

test('the material key table maps cells and melt products when ids move', () => {
  const w = new World(8, 4);
  w.set(0, M.sand);
  w.set(1, M.gravel);
  w.set(2, M.lava);
  w.meltProduct[2] = M.sand;
  const raw = packWorld(w);
  // A build where sand and gravel traded ids wrote the same chamber like this:
  const keys = Object.entries(M).sort((a, b) => a[1] - b[1]).map(([k]) => k);
  [keys[M.sand], keys[M.gravel]] = [keys[M.gravel], keys[M.sand]];
  const list = sections(raw).map(([tag, data]): [string, Uint8Array] =>
    [tag, tag === 'KEYS' ? new TextEncoder().encode(JSON.stringify(keys)) : data]);
  const loaded = unpackWorld(assemble(raw, list));
  assert.equal(loaded.kind[0], M.gravel, 'saved id 1 meant gravel in that build');
  assert.equal(loaded.kind[1], M.sand);
  assert.equal(loaded.kind[2], M.lava);
  assert.equal(loaded.meltProduct[2], M.gravel, 'melt products are material ids too');
  // A key this build does not know is refused with a readable error.
  keys[M.sand] = 'unobtainium';
  const unknown = sections(raw).map(([tag, data]): [string, Uint8Array] =>
    [tag, tag === 'KEYS' ? new TextEncoder().encode(JSON.stringify(keys)) : data]);
  assert.throws(() => unpackWorld(assemble(raw, unknown)), /unknown material/);
});

test('sections a build does not know are skipped, missing cell data is refused', () => {
  const w = new World(10, 8);
  w.set(5, M.water);
  const raw = packWorld(w);
  const list = sections(raw);
  const withExtra = assemble(raw, [...list, ['XTRA', new Uint8Array([1, 2, 3])]]);
  assert.equal(unpackWorld(withExtra).kind[5], M.water);
  const noCells = assemble(raw, list.filter(([tag]) => tag !== 'CELL'));
  assert.throws(() => unpackWorld(noCells), /cell data/);
});

test('settings drive the engine: weightless sand, open edges, still air, warm ambient', () => {
  // Gravity off: a grain in mid-air stays where it is.
  const floating = new World(10, 20);
  floating.configure({ gravity: 'off' });
  floating.set(5 * 10 + 5, M.sand);
  advance(floating, 30);
  assert.equal(floating.kind[5 * 10 + 5], M.sand);
  // Open edges: sand poured on the bottom row leaves the chamber.
  const open = new World(10, 10);
  open.configure({ edges: 'void' });
  for (let x = 2; x < 8; x++) open.set(9 * 10 + x, M.sand);
  advance(open, 5);
  assert.equal(count(open, M.sand), 0);
  const walled = new World(10, 10);
  for (let x = 2; x < 8; x++) walled.set(9 * 10 + x, M.sand);
  advance(walled, 5);
  assert.equal(count(walled, M.sand), 6, 'the default wall keeps it');
  // Air off: pressure and wind stay at zero whatever happens.
  const still = new World(16, 16);
  still.configure({ air: 'off' });
  still.air.pressure.fill(5);
  still.air.u.fill(2);
  still.step();
  assert.ok(still.air.pressure.every(p => p === 0) && still.air.u.every(u => u === 0));
  // Frozen air keeps its state untouched.
  const frozen = new World(16, 16);
  frozen.configure({ air: 'frozen' });
  frozen.air.pressure.fill(3);
  frozen.step();
  assert.ok(frozen.air.pressure.every(p => p === 3));
  // Ambient: the open sky relaxes towards the chosen temperature.
  const warm = new World(16, 16);
  warm.configure({ ambient: 80 });
  advance(warm, 400);
  assert.ok(warm.air.heat[0] > 40, `the top air warms towards 80 °C (${warm.air.heat[0].toFixed(1)})`);
  // Unsupported modes keep the current value; scenes start from defaults.
  // Radial and custom gravity are in; the looping edge is not.
  warm.configure({ gravity: 'radial', edges: 'loop' as never, tempo: 7 });
  assert.equal(warm.settings.gravity, 'radial');
  assert.equal(warm.settings.edges, 'wall');
  assert.equal(warm.settings.tempo, 1);
  warm.configure({ gravity: 'custom', customGravity: [1, -1] });
  assert.equal(warm.settings.gravity, 'custom');
  assert.deepEqual(warm.settings.customGravity, [1, -1]);
  warm.configure({ gravity: 'nonsense' as never, customGravity: [9, 'x'] as never });
  assert.equal(warm.settings.gravity, 'custom', 'an unknown mode keeps the current value');
  assert.deepEqual(warm.settings.customGravity, [1, -1], 'a malformed vector keeps the current one');
  warm.configure({ newtonianGravity: 'yes' as never });
  assert.equal(warm.settings.newtonianGravity, true, 'a malformed enable keeps the current value');
  loadScene(warm, 'empty');
  assert.deepEqual(warm.settings, DEFAULT_SETTINGS);
  assert.ok(materials.length > 0);
});

test('decoration rides on particles and, like labels, travels in snapshots and stamps', () => {
  const w = new World(20, 12);
  for (let x = 0; x < 20; x++) w.set(11 * 20 + x, M.rock);
  w.set(2 * 20 + 5, M.sand);
  w.decorate(5, 2, 0, 'square', 0xe698cde3);
  w.decorate(10, 11, 2, 'square', 0xff0000ff);
  w.decorate(10, 3, 2, 'square', 0xff00ff00);
  assert.equal(w.decor[3 * 20 + 10], 0, 'empty cells take no paint');
  for (let n = 0; n < 30; n++) w.step();
  const grain = w.kind.findIndex((k, i) => k === M.sand && i !== 2 * 20 + 5);
  assert.ok(grain >= 0 && w.decor[grain] === 0xe698cde3, 'the painted grain carries its colour down');
  assert.equal(w.decor[2 * 20 + 5], 0, 'and leaves none behind');
  w.writeLabel({ id: 1, x: 3, y: 4, text: '  tu woda paruje  ', size: 2 });
  w.writeLabel({ id: 2, x: 99, y: -5, text: 'róg', size: 7 as never });
  assert.deepEqual(w.labels.map(l => [l.text, l.x, l.y, l.size]), [['tu woda paruje', 3, 4, 2], ['róg', 19, 0, 1]]);
  w.writeLabel({ id: 2, x: 0, y: 0, text: '   ', size: 1 });
  assert.equal(w.labels.length, 1, 'empty text removes the label');
  const copy = unpackWorld(packWorld(w));
  assert.deepEqual(copy.decor, w.decor);
  assert.deepEqual(copy.labels, w.labels);
  // A plain chamber writes neither layer.
  const plain = sections(packWorld(new World(8, 8))).map(([tag]) => tag);
  assert.ok(!plain.includes('DECO') && !plain.includes('LABL'));
  // Stamps keep the paint too.
  const target = new World(20, 12);
  pasteRegion(target, packRegion(w, 8, 9, 5, 3), 0, 0);
  assert.equal(target.decor[2 * 20 + 2], 0xff0000ff);
  // Erasing a painted particle clears its colour.
  w.set(11 * 20 + 10, M.empty);
  assert.equal(w.decor[11 * 20 + 10], 0);
});
