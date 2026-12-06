// TPT's gravtot path: a strong Newtonian field crushes matter the way deep
// pressure does. The source checks, per element with a HighPressureTransition,
// whether the field's magnitude (gravtot = |forceX| + |forceY|) beats a
// quarter of the pressure threshold, and crushes the cell if it does — an
// alternative trigger to the pv path, not a separate one. Pyre's stabiliser
// wells produce that field. Brick is the clean reference: ambient-stable, so
// only the field can turn it, and the crush is isolated from any pressure.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world.ts';
import { M, type Material } from '../src/materials.ts';

const advance = (w: World, steps: number) => { for (let n = 0; n < steps; n++) w.step(); };
const at = (w: World, x: number, y: number) => y * w.width + x;
const place = (w: World, material: Material, x: number, y: number, temp?: number) => {
  const i = at(w, x, y);
  w.set(i, material, temp);
  return i;
};
// Closed rectangular frame of M.gravWall through the inclusive corners.
const cage = (w: World, x0: number, y0: number, x1: number, y1: number) => {
  for (let x = x0; x <= x1; x++) { w.set(at(w, x, y0), M.gravWall); w.set(at(w, x, y1), M.gravWall); }
  for (let y = y0; y <= y1; y++) { w.set(at(w, x0, y), M.gravWall); w.set(at(w, x1, y), M.gravWall); }
};
// Switch a pump on with the spark tool, exactly like a hand clicking it.
const ignitePump = (w: World, x: number, y: number) => w.brush(x, y, 0, 'spark', M.empty);
const where = (w: World, material: number) => {
  const found: [number, number][] = [];
  for (let y = 0; y < w.height; y++) for (let x = 0; x < w.width; x++)
    if (w.kind[y * w.width + x] === material) found.push([x, y]);
  return found;
};

test('a strong Newtonian field crushes brick into gravel without any pressure', () => {
  const w = new World(41, 41);
  cage(w, 2, 2, 38, 38);
  place(w, M.gravPump, 20, 20, 240); // +240 °C: a strong attractor that trades no heat
  ignitePump(w, 20, 20);
  // Brick a few cells out, inside the well's reach. Ambient air pressure is
  // nil, so the pv path cannot fire — only the field can crush it.
  place(w, M.brick, 24, 20);
  advance(w, 70);
  assert.equal(where(w, M.brick).length, 0, 'the brick crushed under the field alone');
  assert.ok(where(w, M.gravel).length > 0, 'and it turned to gravel');
});

test('with the Newtonian enable off the field crushes nothing', () => {
  const w = new World(41, 41);
  cage(w, 2, 2, 38, 38);
  place(w, M.gravPump, 20, 20, 240);
  ignitePump(w, 20, 20);
  w.configure({ newtonianGravity: false }); // the solver rests; the field is zero
  const brick = place(w, M.brick, 24, 20);
  advance(w, 70);
  assert.equal(w.gravity.enabled, false, 'the enable stayed off through the steps');
  assert.equal(w.kind[brick], M.brick, 'the brick survives the resting field');
  assert.equal(where(w, M.gravel).length, 0, 'and nothing turned to gravel');
});

test('a weak field leaves brick alone — the quarter-threshold is real', () => {
  const w = new World(61, 41);
  cage(w, 2, 2, 58, 38);
  place(w, M.gravPump, 8, 20, 240);
  ignitePump(w, 8, 20);
  // Brick held far from the well, where the field has faded below a quarter
  // of brick's 4.5 threshold: the pull is weak and the crush never fires.
  const brick = place(w, M.brick, 40, 20);
  w.set(at(w, 40, 21), M.wall); // a floor so it cannot be dragged down and in
  advance(w, 70);
  assert.equal(w.kind[brick], M.brick, 'the distant brick stays brick');
  assert.equal(where(w, M.gravel).length, 0, 'and no gravel appears far from the well');
});