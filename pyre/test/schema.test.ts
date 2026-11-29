// The per-cell field schema (CELL_SCHEMA in world.ts) against the paths
// that must honour it: every per-cell array is declared, swap() moves the
// particle's fields and leaves the cell's, a linked passage carries what
// travels, and a snapshot keeps everything saved.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CELL_SCHEMA, CELL_SCRATCH, World, type Traveller } from '../src/world.ts';
import { M } from '../src/materials.ts';
import { packWorld, unpackWorld } from '../src/snapshot.ts';

type Field = keyof typeof CELL_SCHEMA;
const FIELDS = Object.keys(CELL_SCHEMA) as Field[];
const W = 8, H = 6;
type Cells = Record<string, { [n: number]: number, length: number }>;
const arrays = (w: World) => w as unknown as Cells;
// A distinct, representable value for every field at cell i.
function stamp(w: World, i: number, seed: number) {
  const a = arrays(w);
  for (const [n, f] of FIELDS.entries()) {
    if (f === 'kind') a[f][i] = M.sand;
    else if (f === 'decor') a[f][i] = 0xff000000 + seed * 16 + n;
    // Velocities stay inside the ±6 speed limit a landing clamps them to.
    else if (f === 'fall' || f === 'drift') a[f][i] = seed * .5 + n * .125;
    else a[f][i] = seed * 10 + n + (f === 'temp' || f === 'latent' ? .5 : 1);
  }
}

test('every per-cell array of World is declared in the schema or as scratch', () => {
  const w = new World(W, H);
  const declared = new Set<string>([...FIELDS, ...CELL_SCRATCH]);
  const cells = Object.entries(w).filter(([, v]) => ArrayBuffer.isView(v) && (v as unknown as { length: number }).length === W * H).map(([k]) => k);
  assert.deepEqual(cells.filter(k => !declared.has(k)), [], 'a new per-cell array must be added to CELL_SCHEMA');
  for (const f of FIELDS) assert.ok(cells.includes(f), `${f} is a per-cell array`);
});

test('swap moves the particle fields and leaves the cell fields', () => {
  const w = new World(W, H);
  stamp(w, 1, 1); stamp(w, 2, 2);
  const before = Object.fromEntries(FIELDS.map(f => [f, [arrays(w)[f][1], arrays(w)[f][2]]]));
  (w as unknown as { swap(i: number, j: number): void }).swap(1, 2);
  for (const f of FIELDS) {
    if (f === 'updated') continue; // swap stamps both cells with the tick
    const [a, b] = before[f];
    if (CELL_SCHEMA[f].moves) assert.deepEqual([arrays(w)[f][1], arrays(w)[f][2]], [b, a], `${f} moves`);
    else assert.deepEqual([arrays(w)[f][1], arrays(w)[f][2]], [a, b], `${f} stays with the cell`);
  }
});

test('a linked passage carries exactly the fields that travel', () => {
  const from = new World(W, H), to = new World(W, H);
  const i = 2 * W;
  stamp(from, i, 3);
  const sent = Object.fromEntries(FIELDS.map(f => [f, arrays(from)[f][i]]));
  (from as unknown as { depart(i: number, side: 0 | 1, y: number): void }).depart(i, 0, 2);
  const traveller = from.outbox[0] as Traveller;
  assert.ok(traveller, 'the particle left');
  to.inject([{ ...traveller, side: 1 }]);
  (to as unknown as { land(): void }).land();
  const j = to.kind.indexOf(M.sand);
  assert.ok(j >= 0, 'and landed');
  for (const f of FIELDS) {
    if (!CELL_SCHEMA[f].travels) continue;
    assert.equal(arrays(to)[f][j], f === 'shade' ? sent[f] & 255 : sent[f], `${f} travels`);
  }
});

test('a snapshot keeps every saved field', () => {
  const w = new World(W, H);
  for (let i = 0; i < W * H; i++) stamp(w, i, i % 7);
  const back = unpackWorld(packWorld(w));
  for (const f of FIELDS) {
    if (!CELL_SCHEMA[f].saved) continue;
    assert.deepEqual(Array.from(arrays(back)[f] as ArrayLike<number>), Array.from(arrays(w)[f] as ArrayLike<number>), `${f} is saved`);
  }
});
