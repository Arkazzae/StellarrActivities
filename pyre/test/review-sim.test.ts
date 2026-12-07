import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deflate, inflate, packRegion, packWorld, pasteRegion, unpackWorld } from '../src/snapshot.ts';
import { World, type Traveller } from '../src/world.ts';
import { M } from '../src/materials.ts';

const pad = (n: number) => (n + 7) & ~7;
const advance = (w: World, steps: number) => { for (let n = 0; n < steps; n++) w.step(); };

// Split a version-2 snapshot into its sections and put one back together, so a
// test can rewrite a section the way an older or hand-crafted file would.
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
// Rewrites a snapshot's key table to that of a build where sand and gravel
// traded ids, so every saved id is remapped on load.
function swappedTable(raw: Uint8Array) {
  const keys = Object.entries(M).sort((a, b) => a[1] - b[1]).map(([k]) => k);
  [keys[M.sand], keys[M.gravel]] = [keys[M.gravel], keys[M.sand]];
  const table = new TextEncoder().encode(JSON.stringify(keys));
  return (list: [string, Uint8Array][]) =>
    assemble(raw, list.map(([tag, data]): [string, Uint8Array] => [tag, tag === 'KEYS' ? table : data]));
}

test('a stamp keeps the virus death clock and a reordered save keeps every non-material meltProduct', () => {
  const W = 40;
  const w = new World(W, 40);
  const i = 10 * W + 10;
  w.set(i, M.virs);
  assert.equal(w.meltProduct[i], 250);
  const target = new World(W, 40);
  pasteRegion(target, packRegion(w, 8, 8, 5, 5), 8, 8);
  assert.equal(target.kind[i], M.virs);
  assert.equal(target.meltProduct[i], 250, 'the pasted virus still has its death clock');
  w.set(i + 1, M.plant);
  w.meltProduct[i + 1] = 7; // a growing-tree mark, not a material
  w.set(i + 2, M.sing);
  w.meltProduct[i + 2] = 200; // the belly tally
  const raw = packWorld(w);
  const loaded = unpackWorld(swappedTable(raw)(sections(raw)));
  assert.equal(loaded.meltProduct[i], 250);
  assert.equal(loaded.meltProduct[i + 1], 7);
  assert.equal(loaded.meltProduct[i + 2], 200);
});

test('rotating a stamp turns pipe and TRON headings with it, like a piston side', () => {
  const W = 20;
  const src = new World(W, W);
  const pipe = 5 * W + 5, tron = 5 * W + 6, piston = 5 * W + 7, tail = 5 * W + 8;
  src.set(pipe, M.pipe);
  src.content[pipe] = M.sand; src.meltProduct[pipe] = 1; // carrying sand, heading right
  src.set(tron, M.tron);
  src.content[tron] = 1; src.meltProduct[tron] = 1; // a head heading up (TRON counts left, up, right, down)
  src.set(piston, M.piston);
  src.meltProduct[piston] = 2; // port on the right (side 1, stored + 1)
  src.set(tail, M.tron);
  src.content[tail] = 0; src.meltProduct[tail] = 3; // a tail's stale heading means nothing
  const stamp = packRegion(src, 5, 5, 4, 1);
  const dst = new World(W, W);
  pasteRegion(dst, stamp, 2, 2, 1); // a quarter turn clockwise: a 4x1 row becomes a 1x4 column
  const cell = (n: number) => (2 + n) * W + 2;
  assert.equal(dst.kind[cell(0)], M.pipe);
  assert.equal(dst.meltProduct[cell(0)], 2, 'right turned clockwise points down');
  assert.equal(dst.meltProduct[cell(1)], 2, 'a TRON head turned from up points right');
  assert.equal(dst.meltProduct[cell(2)], 3, 'a piston side + 1 turns too (right -> down)');
  assert.equal(dst.meltProduct[cell(3)], 3, 'a tail carries nothing: its byte is left alone');
});

test('a mirrored stamp turns pipe and TRON headings on the right axis', () => {
  // One cell stamped alone, so where it lands never matters. A pipe counts
  // up, right, down, left; a TRON head left, up, right, down.
  const lands = (kind: number, heading: number, rotation: number, flip: boolean) => {
    const src = new World(12, 12);
    src.set(5 * 12 + 5, kind as never);
    src.content[5 * 12 + 5] = kind === M.pipe ? M.sand : 1;
    src.meltProduct[5 * 12 + 5] = heading;
    const dst = new World(12, 12);
    pasteRegion(dst, packRegion(src, 5, 5, 1, 1), 5, 5, rotation, flip);
    return dst.meltProduct[5 * 12 + 5];
  };
  assert.equal(lands(M.pipe, 1, 0, true), 3, 'a mirrored pipe heading right now heads left');
  assert.equal(lands(M.pipe, 0, 0, true), 0, 'and one heading up still does');
  assert.equal(lands(M.tron, 0, 0, true), 2, 'a mirrored TRON head going left now goes right');
  assert.equal(lands(M.tron, 1, 0, true), 1, 'and one going up still does');
  assert.equal(lands(M.pipe, 1, 1, true), 0, 'mirrored, then a quarter turn: right -> left -> up');
  assert.equal(lands(M.tron, 1, 1, true), 2, 'up -> up -> right');
  assert.equal(lands(M.tron, 0, 1, true), 3, 'left -> right -> down');
  assert.equal(lands(M.tron, 3, 2, false), 1, 'down turned half a turn goes up');
});

test('a meltProduct that names no material never survives a load or a paste', () => {
  const W = 20;
  const w = new World(W, W);
  const a = 4 * W + 4;
  w.set(a, M.cloner);
  w.meltProduct[a] = 200; // hand-crafted: no such material
  w.set(a + 1, M.lava);
  w.meltProduct[a + 1] = M.rock;
  w.set(a + 2, M.piston);
  w.meltProduct[a + 2] = 9; // a side is 0..4
  const loaded = unpackWorld(packWorld(w));
  assert.equal(loaded.meltProduct[a], 0);
  assert.equal(loaded.meltProduct[a + 1], M.rock);
  assert.equal(loaded.meltProduct[a + 2], 0);
  assert.doesNotThrow(() => advance(loaded, 6));
  const target = new World(W, W);
  pasteRegion(target, packRegion(w, 0, 0, W, W), 0, 0);
  assert.equal(target.meltProduct[a], 0);
  assert.doesNotThrow(() => advance(target, 6));
});

test('travellers in a save are remapped and validated, and a ragged queue is refused', () => {
  const w = new World(30, 20);
  const t: Traveller = { side: 0, y: 5, kind: M.sand, temp: 20, shade: 1, life: 0, meltProduct: 0, content: 0, fall: 0, drift: 0, latent: 0, decor: 0 };
  const lava: Traveller = { ...t, kind: M.lava, meltProduct: M.sand };
  w.restoreArrivals([t, lava], []);
  const raw = packWorld(w);
  const loaded = unpackWorld(swappedTable(raw)(sections(raw)));
  assert.deepEqual(loaded.pendingArrivals.map(p => [p.kind, p.meltProduct]), [[M.gravel, 0], [M.lava, M.gravel]]);
  const list = sections(raw);
  const ragged = list.map(([tag, data]): [string, Uint8Array] => [tag, tag === 'ARRI' ? data.subarray(0, data.length - 5) : data]);
  assert.throws(() => unpackWorld(assemble(raw, ragged)), /traveller/);
  const bad = list.map(([tag, data]): [string, Uint8Array] => {
    if (tag !== 'ARRI') return [tag, data];
    const copy = data.slice();
    copy[5] = 250; // the first traveller's kind
    return [tag, copy];
  });
  assert.throws(() => unpackWorld(assemble(raw, bad)), /unknown material/);
});

test('inflate stops at its size limit instead of allocating whatever a tiny file promises', async () => {
  const zeros = await deflate(new Uint8Array(1 << 20));
  assert.ok(zeros.length < 4096, 'a megabyte of zeros is a tiny file');
  assert.equal((await inflate(zeros)).length, 1 << 20);
  await assert.rejects(inflate(zeros, 1 << 16), /inflates past/);
});

test('an armed gravity bomb burns for exactly its 60 ticks', () => {
  const W = 40;
  const w = new World(W, 40);
  w.configure({ gravity: 'off' } as never);
  const i = 20 * W + 20;
  w.set(i, M.gravityBomb);
  w.set(i + 1, M.rock);
  let armedAt = -1, goneAt = -1;
  for (let t = 1; t < 200 && goneAt < 0; t++) {
    w.step();
    let at = -1;
    for (let c = 0; c < w.kind.length; c++) if (w.kind[c] === M.gravityBomb) at = c;
    if (at >= 0 && armedAt < 0 && w.life[at] > 0) armedAt = t;
    if (at < 0) goneAt = t;
  }
  assert.ok(armedAt > 0 && goneAt > 0);
  assert.equal(goneAt - armedAt, 60, 'the fuse is the rule\'s 60, not 30');
  assert.equal(w.gravity.pumpCount, 0);
});

test('a gravity bomb that crosses a passage armed leaves the pump counter balanced', () => {
  const w = new World(40, 40);
  w.inject([{ side: 0, y: 20, kind: M.gravityBomb, temp: 25, shade: 0, life: 30, meltProduct: 0, content: 1, fall: 0, drift: 0, latent: 0, decor: 0 }]);
  advance(w, 80);
  assert.equal(w.kind.filter(k => k === M.gravityBomb).length, 0, 'the bomb burnt out');
  assert.equal(w.gravity.pumpCount, 0, 'it is not owed to the counter');
  // A stabiliser that crosses switched off must not be counted either.
  const off = new World(40, 40);
  off.inject([{ side: 0, y: 20, kind: M.gravPump, temp: 25, shade: 0, life: 0, meltProduct: 0, content: 0, fall: 0, drift: 0, latent: 0, decor: 0 }]);
  advance(off, 3);
  assert.equal(off.kind.filter(k => k === M.gravPump).length, 1);
  assert.equal(off.gravity.pumpCount, 0);
  assert.equal(unpackWorld(packWorld(off)).gravity.pumpCount, off.gravity.pumpCount);
});

test('base and freshly placed acid react the same whichever the sweep reaches first', () => {
  const W = 40;
  const run = (acidAbove: boolean) => {
    const w = new World(W, 40);
    w.reset(7);
    for (let y = 5; y < 16; y++) for (let x = 5; x < 16; x++) w.set(y * W + x, M.wall);
    const b = 10 * W + 10, a = acidAbove ? 9 * W + 10 : 11 * W + 10;
    w.set(b, M.empty); w.set(a, M.empty);
    w.set(b, M.base); w.set(a, M.acid);
    w.step();
    // Liquids trade places within a step, so compare the pair, not the cells.
    return [[w.kind[a], w.life[a]], [w.kind[b], w.life[b]]].sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  };
  assert.deepEqual(run(true), run(false));
  assert.ok(run(true).some(([k]) => k === M.acid), 'one bite of a fresh pool does not turn it to brine');
  assert.ok(!run(true).some(([k]) => k === M.brine));
  const born = new World(8, 8);
  born.set(9, M.acid);
  born.set(10, M.caustic);
  assert.deepEqual([born.life[9], born.life[10]], [75, 75], 'acid and caustic are born with their 75');
});

test('a warper that trades a gravity wall away leaves the same cage a restored world builds', () => {
  const W = 60;
  const w = new World(W, 60);
  w.reset(11);
  for (let x = 20; x <= 40; x++) { w.set(20 * W + x, M.gravWall); w.set(40 * W + x, M.gravWall); }
  for (let y = 20; y <= 40; y++) { w.set(y * W + 20, M.gravWall); w.set(y * W + 40, M.gravWall); }
  w.set(30 * W + 19, M.warp);
  for (const [x, y] of [[19, 29], [19, 31], [18, 30], [18, 29], [18, 31]]) w.set(y * W + x, M.rock);
  w.step();
  assert.ok(w.gravity.zeroG.some(v => v), 'the cage is sealed');
  let moved = false;
  for (let t = 0; t < 300 && !moved; t++) {
    w.step();
    moved = w.kind[30 * W + 20] !== M.gravWall;
  }
  assert.ok(moved, 'the warper displaced a wall cell');
  const fresh = unpackWorld(packWorld(w));
  advance(w, 2);
  advance(fresh, 2);
  assert.deepEqual(Array.from(w.gravity.zeroG), Array.from(fresh.gravity.zeroG), 'a running world and its snapshot agree on the cage');
});

test('a demolition charge leaves frozen air alone', () => {
  const W = 80;
  const w = new World(W, 80);
  w.reset(4);
  w.configure({ air: 'frozen' } as never);
  w.step();
  const u = Float32Array.from(w.air.u), v = Float32Array.from(w.air.v);
  w.set(40 * W + 40, M.demolish);
  w.set(40 * W + 41, M.sand);
  w.step();
  assert.equal(w.kind[40 * W + 40], M.empty, 'the charge went off');
  assert.deepEqual(Array.from(w.air.u), Array.from(u));
  assert.deepEqual(Array.from(w.air.v), Array.from(v));
});
