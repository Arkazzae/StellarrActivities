import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world.ts';
import { packWorld, unpackWorld } from '../src/snapshot.ts';
import { M, type Material } from '../src/materials.ts';

const advance = (w: World, steps: number) => { for (let n = 0; n < steps; n++) w.step(); };
const at = (w: World, x: number, y: number) => y * w.width + x;
const cell = (w: World, x: number, y: number) => w.kind[y * w.width + x];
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
// Switch a pump (or a whole touching cluster) on with the spark tool, exactly
// like a hand clicking it in the editor.
const ignitePump = (w: World, x: number, y: number) => w.brush(x, y, 0, 'spark', M.empty);
const where = (w: World, material: number) => {
  const found: [number, number][] = [];
  for (let y = 0; y < w.height; y++) for (let x = 0; x < w.width; x++)
    if (cell(w, x, y) === material) found.push([x, y]);
  return found;
};
const fieldPeak = (w: World) => {
  let peak = 0;
  for (let b = 0; b < w.gravity.gx.length; b++)
    peak = Math.max(peak, Math.abs(w.gravity.gx[b]), Math.abs(w.gravity.gy[b]));
  return peak;
};

test('a sealed gravWall cage freezes gravity with one-pixel accuracy', () => {
  const w = new World(24, 24);
  cage(w, 9, 8, 11, 11); // a 3x4 frame around the two cells (10, 9) and (10, 10)
  place(w, M.water, 10, 9);
  place(w, M.sand, 10, 10);
  place(w, M.sand, 16, 4); // the twin outside the cage: ordinary free fall
  advance(w, 40);
  assert.equal(w.gravity.zeroG[at(w, 10, 10)], 1, 'the sealed pocket is weightless');
  assert.equal(w.gravity.zeroG[at(w, 10, 9)], 1);
  assert.equal(w.gravity.zeroG[at(w, 4, 4)], 0, 'the open air keeps its gravity');
  assert.equal(cell(w, 10, 10), M.sand, 'the grain hangs inside the cage');
  assert.equal(cell(w, 10, 9), M.water, 'the drop floats above it');
  assert.equal(cell(w, 16, 23), M.sand, 'the grain outside fell to the floor');
  w.set(at(w, 10, 11), M.empty); // drill a hole through the cage floor
  advance(w, 40);
  assert.equal(w.gravity.zeroG[at(w, 10, 10)], 0, 'the leak drowns the weightless pocket');
  assert.equal(cell(w, 10, 23), M.sand, 'gravity returns the instant the cage opens');
});

test('a hot gravPump pulls grains in from all four sides and silicon cuts the field', () => {
  const w = new World(33, 33);
  cage(w, 2, 2, 30, 30);
  const core = place(w, M.gravPump, 16, 16, 240); // +240 °C: a strong attractor (dense sand 9 takes a hotter well)
  const starts: [number, number][] = [[16, 8], [16, 24], [8, 16], [24, 16]];
  for (const [x, y] of starts) place(w, M.sand, x, y);
  ignitePump(w, 16, 16); // the spark tool closes the whole cluster
  assert.equal(w.content[core], 1, 'the hand spark switches the stabiliser on');
  assert.equal(w.gravity.pumpCount, 1);
  advance(w, 10);
  const cols = w.gravity.cols;
  assert(w.gravity.gy[3 * cols + 4] > 0.5, 'the well drags grains from above downwards');
  assert(w.gravity.gy[5 * cols + 4] < -0.5, 'and from below upwards');
  assert(w.gravity.gx[4 * cols + 3] > 0.5, 'and sideways, too');
  advance(w, 120);
  const grains = where(w, M.sand);
  assert.equal(grains.length, 4, 'nothing was destroyed by the field');
  for (const [x, y] of grains)
    assert(Math.abs(x - 16) + Math.abs(y - 16) < 8,
      `the grain at (${x}, ${y}) left its start and gathered towards the pump core`);
  // An nSilicon pulse (fed by a battery) puts the whole cluster down again.
  w.set(at(w, 16, 17), M.nSilicon);
  w.set(at(w, 16, 18), M.battery);
  advance(w, 40);
  assert.equal(w.content[core], 0, 'the nSilicon gate switched the cluster off');
  assert.equal(w.gravity.pumpCount, 0);
  advance(w, 1);
  assert.equal(fieldPeak(w), 0, 'a switched-off stabiliser leaves no field behind');
});

test('four cold gravPumps levitate molten gold in the heart of the chamber', () => {
  const w = new World(33, 33);
  cage(w, 2, 2, 30, 30);
  const corners: [number, number][] = [[6, 6], [26, 6], [6, 26], [26, 26]];
  for (const [x, y] of corners) {
    place(w, M.gravPump, x, y, -150); // -150 °C: repelling stabilisers
    ignitePump(w, x, y);
  }
  assert.equal(w.gravity.pumpCount, 4);
  advance(w, 10);
  const cols = w.gravity.cols;
  // The potential hills stand at the pumps and the plateau between them
  // pushes outward on every side.
  assert(w.gravity.potential[4 * cols + 4] > w.gravity.potential[1 * cols + 1],
    'the chamber heart sits higher than a repulsor hill');
  assert(w.gravity.gx[1 * cols + 3] > 0.05, 'the field shoves grains away from the left pump');
  assert(w.gravity.gx[1 * cols + 4] < -0.05, 'and away from the right pump');
  const pour = place(w, M.lava, 12, 16, 1500); // molten gold, off centre
  w.meltProduct[pour] = M.gold;
  for (let n = 0; n < 150; n++) {
    if (n % 6 === 0) {
      const hot = w.kind.indexOf(M.lava);
      if (hot >= 0) w.temp[hot] = 1500; // keep the pour molten while it floats
    }
    w.step();
    const melt = w.kind.indexOf(M.lava);
    assert(melt >= 0, 'the pour never freezes mid-levitation');
    const x = melt % w.width;
    const y = (melt / w.width) | 0;
    assert(Math.abs(x - 16) <= 8 && Math.abs(y - 16) <= 8,
      `the stabilisers hold the melt at (${x}, ${y}), away from every wall`);
  }
  assert.equal(where(w, M.gold).length, 0, 'it stayed a molten levitating drop');
});

test('a stabiliser glued to the inner wall of the cage still fills it with field', () => {
  const w = new World(32, 32);
  cage(w, 4, 4, 27, 27); // wall x=4 and inner cells x=5..7 share coarse block bx=1
  const pump = place(w, M.gravPump, 5, 16, 300); // right beside the inner face
  ignitePump(w, 5, 16);
  assert.equal(w.content[pump], 1, 'the hand spark starts the stabiliser');
  const grain = place(w, M.sand, 20, 16);
  advance(w, 60);
  const cols = w.gravity.cols;
  assert(w.gravity.gx[4 * cols + 2] < -0.05, 'the screened field rolls towards the wall-hugging pump');
  assert(w.gravity.gx[4 * cols + 3] < -0.05, 'and keeps pulling two blocks deeper into the chamber');
  const [grainX] = where(w, M.sand)[0];
  assert(grainX < 18, `the grain crawled from x=20 to x=${grainX} towards the shield`);
  assert.equal(w.gravity.zeroG[grain], 1, 'the cage is still sealed while its pump runs');
  // The outside of the shield stays at absolute field zero, block by block.
  for (let by = 0; by < w.gravity.rows; by++)
    for (let bx = 0; bx < w.gravity.cols; bx++)
      if (bx === 0 || by === 0 || bx === w.gravity.cols - 1 || by === w.gravity.rows - 1)
        assert.equal(w.gravity.potential[by * cols + bx], 0,
          `outside block (${bx}, ${by}) keeps no leak from the inner pump`);
});

test('a pump in a shield-cut mixed block hands its source to the matching neighbour', () => {
  const w = new World(32, 32);
  cage(w, 6, 4, 27, 27); // wall x=6 splits block bx=1 (outer x=4,5 | inner x=7)
  const pump = place(w, M.gravPump, 7, 16, 300); // trapped in that mixed block
  ignitePump(w, 7, 16);
  const grain = place(w, M.sand, 18, 16);
  advance(w, 60);
  const cols = w.gravity.cols;
  assert.equal(w.gravity.potential[4 * cols + 1], 0, 'the shield-cut block itself stays inert');
  assert(w.gravity.potential[4 * cols + 2] > 0.5,
    'the inner neighbour block carries the relocated source instead');
  assert(w.gravity.zeroG[grain] === 1, 'the cage stays sealed');
  const [grainX] = where(w, M.sand)[0];
  assert(grainX < 16, `the attractor still hauls the grain to x=${grainX}`);
  for (let by = 0; by < w.gravity.rows; by++)
    assert.equal(w.gravity.potential[by * cols + 0], 0, 'nothing bleeds to the outer world');
});

test('a gravPump outside a closed gravWall cage never reaches into the cage', () => {
  const w = new World(32, 32);
  cage(w, 8, 8, 23, 23);
  const grain = place(w, M.sand, 16, 16);
  place(w, M.water, 14, 15);
  const pump = place(w, M.gravPump, 3, 3, 300); // a strong attractor outside
  ignitePump(w, 3, 3);
  advance(w, 60);
  assert.equal(w.content[pump], 1, 'the outside pump runs at full power');
  assert(fieldPeak(w) > 0.5, 'and its field rolls across the open world');
  assert.equal(w.gravity.zeroG[grain], 1, 'while the cage stays sealed');
  assert.equal(w.gravity.potential[4 * w.gravity.cols + 4], 0,
    'no potential crosses the shield into the chamber heart');
  assert.equal(w.gravity.gx[4 * w.gravity.cols + 4], 0);
  assert.equal(w.gravity.gy[4 * w.gravity.cols + 4], 0);
  assert.equal(w.gravity.gx[3 * w.gravity.cols + 3], 0);
  assert.equal(cell(w, 16, 16), M.sand, 'the trapped grain does not even tremble');
  assert.equal(cell(w, 14, 15), M.water, 'nor does the drop slide to the wall');
  // Undo semantics: a snapshot round trip rebuilds the field bookkeeping.
  const restored = unpackWorld(packWorld(w), new World(32, 32));
  advance(restored, 1);
  assert.equal(restored.gravity.wallCount, w.gravity.wallCount);
  assert.equal(restored.gravity.pumpCount, 1, 'the loaded pump is live again');
  assert.equal(restored.gravity.zeroG[grain], 1, 'the loaded cage shields again');
});

// --- Radial gravity: TPT's GRAV_RADIAL aims the field at the world's centre.

const sealed = (w: World) => {
  for (let x = 0; x < w.width; x++) { w.set(x, M.wall); w.set((w.height - 1) * w.width + x, M.wall); }
  for (let y = 0; y < w.height; y++) { w.set(y * w.width, M.wall); w.set(y * w.width + w.width - 1, M.wall); }
};
const meanDist = (w: World, mat: Material) => {
  let s = 0, n = 0;
  for (let i = 0; i < w.kind.length; i++) if (w.kind[i] === mat) {
    const x = i % w.width - w.width / 2 + .5, y = ((i / w.width) | 0) - w.height / 2 + .5;
    s += Math.hypot(x, y); n++;
  }
  return n ? s / n : 0;
};

test('radial gravity pulls powder in from every side towards the centre', () => {
  const w = new World(41, 41);
  w.configure({ gravity: 'radial' });
  sealed(w);
  for (let y = 2; y < 8; y++) for (let x = 2; x < 9; x++) w.set(y * 41 + x, M.sand);
  for (let y = 15; y < 25; y++) for (let x = 33; x < 39; x++) w.set(y * 41 + x, M.sand);
  const before = meanDist(w, M.sand);
  advance(w, 250);
  const after = meanDist(w, M.sand);
  assert.ok(after < before * .6, `the sand converged on the centre (${before.toFixed(1)} → ${after.toFixed(1)})`);
  let heart = 0;
  for (let i = 0; i < w.kind.length; i++) if (w.kind[i] === M.sand) {
    const x = i % 41 - 20.5, y = ((i / 41) | 0) - 20.5;
    if (Math.hypot(x, y) < 6) heart++;
  }
  assert.ok(heart > 10, `and it piled up near the heart of the chamber (${heart} grains)`);
});

test('radial gravity drives light gas out of the centre', () => {
  const w = new World(41, 41);
  w.configure({ gravity: 'radial' });
  sealed(w);
  place(w, M.hydrogen, 20, 20);
  place(w, M.hydrogen, 21, 20);
  const before = meanDist(w, M.hydrogen);
  advance(w, 100);
  const after = meanDist(w, M.hydrogen);
  assert.ok(after > before + 10, `the hydrogen fled outwards (${before.toFixed(1)} → ${after.toFixed(1)})`);
});

test('radial gravity stands the vertical column load down', () => {
  const w = new World(12, 20);
  w.configure({ gravity: 'radial' });
  sealed(w);
  for (let y = 8; y < 19; y++) for (let x = 1; x < 11; x++) w.set(y * 12 + x, M.water);
  advance(w, 30);
  let load = 0;
  for (let i = 0; i < w.columnLoad.length; i++) load = Math.max(load, Math.abs(w.columnLoad[i]));
  assert.strictEqual(load, 0, 'no vertical head is carried under radial gravity');
});

test('a sealed cage stays weightless under radial gravity', () => {
  const w = new World(32, 32);
  w.configure({ gravity: 'radial' });
  cage(w, 10, 10, 20, 20);
  const grain = place(w, M.sand, 15, 15);
  advance(w, 60);
  assert.equal(w.kind[grain], M.sand, 'the caged grain does not fall towards the centre');
  assert.equal(grain % 32, 15);
  assert.equal((grain / 32) | 0, 15);
});

test('a radial world grows a rocky core inside a water mantle', () => {
  const W = 41, w = new World(W, W);
  w.configure({ gravity: 'radial' });
  sealed(w);
  // Sand falls in from the top-left, water from the bottom-right; they meet
  // at the centre of the world and stratify the way density demands.
  for (let y = 2; y < 12; y++) for (let x = 2; x < 13; x++) w.set(y * W + x, M.sand);
  for (let y = 28; y < 39; y++) for (let x = 28; x < 39; x++) w.set(y * W + x, M.water);
  advance(w, 1200);
  let coreSand = 0, ringSand = 0, ringWater = 0, shellWater = 0, cx = 0, cy = 0, cn = 0;
  for (let i = 0; i < w.kind.length; i++) {
    const x = i % W - W / 2 + .5, y = ((i / W) | 0) - W / 2 + .5;
    const r = Math.hypot(x, y);
    if (w.kind[i] === M.sand) {
      cx += x; cy += y; cn++;
      if (r < 4) coreSand++;
      if (r >= 8 && r <= 13) ringSand++;
    } else if (w.kind[i] === M.water) {
      if (r >= 8 && r <= 13) ringWater++;
      if (r >= 10) shellWater++;
    }
  }
  const mx = cx / cn, my = cy / cn;
  // The margins are the mass's own: two unequal heaps converging through a
  // breathing wind settle a cell or two off dead centre, and the shell keeps
  // trading cells with the mantle as the world relaxes. The shape is the
  // point — core inside, mantle around, sitting on the centre of the world.
  assert.ok(Math.hypot(mx, my) < 4, `the mass sits on the centre of the world (${mx.toFixed(1)}, ${my.toFixed(1)})`);
  assert.ok(coreSand > 5, `sand sank into a core (${coreSand} grains inside r=4)`);
  assert.ok(ringWater > ringSand, `the ring around it is water, not rock (${ringWater} vs ${ringSand})`);
  assert.ok(shellWater > 6, `and the water lies in a shell outside (${shellWater} cells past r=10)`);
});

test('custom gravity falls where the dial points', () => {
  const heap = (dir: [number, number]) => {
    const w = new World(41, 41);
    w.configure({ gravity: 'custom', customGravity: dir });
    sealed(w);
    for (let y = 18; y < 23; y++) for (let x = 18; x < 23; x++) w.set(y * 41 + x, M.sand);
    advance(w, 200);
    let sx = 0, sy = 0, n = 0;
    for (let i = 0; i < w.kind.length; i++) if (w.kind[i] === M.sand) { sx += i % 41; sy += (i / 41) | 0; n++; }
    return [sx / n, sy / n] as const;
  };
  const right = heap([1, 0]);
  assert.ok(right[0] > 35, `the sand fell east and piled against the wall (${right[0].toFixed(1)})`);
  assert.ok(Math.abs(right[1] - 20) < 4, 'and not a degree off the equator');
  const up = heap([0, -1]);
  assert.ok(up[1] < 6, `it fell north to the ceiling (${up[1].toFixed(1)})`);
  const diag = heap([1, 1]);
  assert.ok(diag[0] > 33 && diag[1] > 27, `and south-east into the corner (${diag[0].toFixed(1)}, ${diag[1].toFixed(1)})`);
});

test('a zero custom vector holds everything weightless', () => {
  const w = new World(41, 41);
  w.configure({ gravity: 'custom', customGravity: [0, 0] });
  sealed(w);
  for (let y = 18; y < 23; y++) for (let x = 18; x < 23; x++) w.set(y * 41 + x, M.sand);
  advance(w, 200);
  let moved = 0;
  for (let i = 0; i < w.kind.length; i++) {
    if (w.kind[i] !== M.sand) continue;
    const x = i % 41 - 20, y = ((i / 41) | 0) - 20;
    if (Math.abs(x) > 3 || Math.abs(y) > 3) moved++;
  }
  assert.strictEqual(moved, 0, 'not one grain leaves the heap it was placed in');
});

// --- Newtonian gravity: TPT's EnableNewtonianGravity creates and destroys
// the solver itself — off is not a mode but the absence of the machinery.

test('the Newtonian enable off rests the field at zero and the grains hang', () => {
  const w = new World(33, 33);
  cage(w, 2, 2, 30, 30);
  place(w, M.gravPump, 16, 16, 240); // +240 °C: a strong attractor
  for (const [x, y] of [[16, 8], [16, 24], [8, 16], [24, 16]]) place(w, M.sand, x, y);
  ignitePump(w, 16, 16);
  advance(w, 10);
  assert(fieldPeak(w) > 0.5, 'the running pump rolls a field while the enable is on');
  // The wind is held still for the hanging phase: the hot pump would
  // otherwise convection-stir the cage and blur the verdict.
  w.configure({ newtonianGravity: false, air: 'no-velocity' });
  assert.equal(w.gravity.enabled, false, 'the setting rides into the solver');
  assert.equal(fieldPeak(w), 0, 'the flip rests the field at zero at once, the way TPT zeroes gravOut');
  // The grains carry the momentum of the ten live-field steps; sixty steps
  // let that drift die out, and then they hang exactly where they stood.
  advance(w, 60);
  assert.equal(fieldPeak(w), 0, 'and no step wakes the field again while the solver is gone');
  assert.equal(w.gravity.pumpCount, 1, 'the pump keeps its bookkeeping for the day the enable returns');
  assert.equal(w.gravity.zeroG[at(w, 16, 8)], 1, 'the cage keeps sealing — it lives in the air system');
  const grains = () => {
    const found: [number, number][] = [];
    for (let i = 0; i < w.kind.length; i++) if (w.kind[i] === M.sand) found.push([i % w.width, (i / w.width) | 0]);
    return found.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  };
  const hung = grains();
  assert.equal(hung.length, 4, 'nothing was destroyed while the field rested');
  advance(w, 120);
  assert.deepEqual(grains(), hung, 'the grains hang, frozen, where the resting field left them');
  // The enable returns: the next step picks the pumps back up.
  w.configure({ newtonianGravity: true, air: 'on' });
  advance(w, 180);
  assert(fieldPeak(w) > 0.5, 'the field rolls again the moment the solver returns');
  const gathered = grains().map(([x, y]) => Math.abs(x - 16) + Math.abs(y - 16));
  assert.equal(gathered.length, 4);
  assert.ok(gathered.every(d => d < 8),
    `the well hauls every grain back towards its core (${gathered.join(', ')})`);
});

test('antipowder answers the Newtonian field backwards, the way TPT ANAR says', () => {
  const w = new World(33, 33);
  cage(w, 2, 2, 30, 30);
  place(w, M.gravPump, 16, 16, 240);
  ignitePump(w, 16, 16);
  place(w, M.antiPowder, 16, 8); // above the well
  advance(w, 120);
  assert.equal(where(w, M.antiPowder).length, 1, 'the antipowder survives the field');
  const [gx, gy] = where(w, M.antiPowder)[0];
  assert.ok(gy < 8, `it is shoved away from the attractor, up to y=${gy} (the grains fall towards it)`);
  assert.ok(Math.abs(gx - 16) <= 2, `and it stays on the well's column (x=${gx})`);
});

test('a snapshot resumed with the enable off keeps the field asleep', () => {
  const w = new World(33, 33);
  cage(w, 2, 2, 30, 30);
  place(w, M.gravPump, 16, 16, 240);
  place(w, M.sand, 16, 8);
  ignitePump(w, 16, 16);
  advance(w, 10);
  assert(fieldPeak(w) > 0.5, 'the field is live when the snapshot is taken');
  w.configure({ newtonianGravity: false, air: 'no-velocity' });
  advance(w, 60); // the grains' momentum dies out; they hang
  const hung = where(w, M.sand)[0];
  const restored = unpackWorld(packWorld(w), new World(33, 33));
  assert.equal(restored.settings.newtonianGravity, false, 'the enable travels in the settings');
  assert.equal(restored.gravity.enabled, false, 'and rides into the solver on resume');
  assert.equal(restored.gravity.pumpCount, 1, 'the pump bookkeeping rebuilds from the grid');
  advance(restored, 30);
  assert.equal(fieldPeak(restored), 0, 'the resumed world never wakes the resting field');
  assert.deepEqual(where(restored, M.sand)[0], hung, 'the grain resumes exactly where it hung');
});
