// Golden run: hash the full world state of every demo scene and of a set of
// seeded random chambers after fixed numbers of steps, and time the steps.
//
//   node tools/golden.mjs record <file>   write the hashes to <file>
//   node tools/golden.mjs check <file>    compare against <file>, exit 1 on drift
//
// A refactor that must not change behaviour has to leave every hash as it
// was; a commit that changes physics on purpose records a new file. The
// random chambers reach materials the scenes never touch (soil, powders,
// components), so both corpora are needed.
import { readFile, writeFile } from 'node:fs/promises';
import { World } from '../src/world.ts';
import { M, materials } from '../src/materials.ts';
import { loadScene, scenes } from '../src/scenes.ts';
import { packWorld } from '../src/snapshot.ts';
import { fnv1a } from '../src/lockstep.ts';
import { WORLD_HEIGHT, WORLD_WIDTH } from '../src/viewport.ts';

const [mode, file] = process.argv.slice(2);
if ((mode !== 'record' && mode !== 'check') || !file) {
  console.error('usage: node tools/golden.mjs record|check <file>');
  process.exit(2);
}

const hash = w => fnv1a(packWorld(w)).toString(16).padStart(8, '0');
const results = {};
const timing = {};

for (const [id] of scenes) {
  if (id === 'empty') continue;
  const w = new World(WORLD_WIDTH, WORLD_HEIGHT);
  loadScene(w, id);
  const marks = [];
  const t0 = performance.now();
  for (const at of [40, 400]) {
    while (w.tick < at) w.step();
    marks.push(hash(w));
  }
  timing[id] = Math.round(400 / ((performance.now() - t0) / 1000));
  results['scene:' + id] = marks.join(' ');
}

const TOOLS = ['draw', 'draw', 'draw', 'erase', 'heat', 'cool', 'spark', 'mix', 'press', 'vacuum', 'wind', 'grav'];
for (let run = 0; run < 16; run++) {
  let s = 0x9e3779b9 ^ (run * 2654435761);
  const rnd = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; };
  const W = 96, H = 64, w = new World(W, H);
  w.reset(1 + run);
  // Every material appears in some chamber: run r covers ids r, r+16, r+32, ...
  const palette = [];
  for (let k = 1 + run; k < materials.length; k += 16) palette.push(k);
  palette.push(M.water, M.sand, M.metal, M.battery);
  const marks = [];
  for (let step = 1; step <= 300; step++) {
    if (rnd() < .3) {
      const tool = TOOLS[Math.floor(rnd() * TOOLS.length)], mat = palette[Math.floor(rnd() * palette.length)];
      const x = Math.floor(rnd() * W), y = Math.floor(rnd() * H), r = Math.floor(rnd() * 5);
      const pickTool = rnd();
      if (pickTool < .06) w.fill(x, y, mat);
      else if (pickTool < .12) w.rect(x, y, x + 6, y + 3, rnd() < .2, mat, rnd() < .5);
      else w.brush(x, y, r, tool, mat, rnd() - .5, rnd() - .5, rnd() < .5 ? 'circle' : 'square', 1 + rnd(), 0);
    }
    w.step();
    if (step === 150 || step === 300) marks.push(hash(w));
  }
  results['random:' + run] = marks.join(' ');
}

const perf = Object.entries(timing).map(([id, sps]) => `${id} ${sps}`).join(', ');
if (mode === 'record') {
  await writeFile(file, JSON.stringify({ results, timing }, null, 2) + '\n');
  console.log(`recorded ${Object.keys(results).length} goldens to ${file}`);
  console.log(`steps/s: ${perf}`);
} else {
  const golden = JSON.parse(await readFile(file, 'utf8'));
  const drift = Object.keys(results).filter(k => golden.results[k] !== results[k]);
  console.log(`steps/s: ${perf}`);
  console.log(`steps/s before: ${Object.entries(golden.timing).map(([id, sps]) => `${id} ${sps}`).join(', ')}`);
  if (drift.length) {
    console.log(`DRIFT in ${drift.length}/${Object.keys(results).length}: ${drift.join(', ')}`);
    process.exit(1);
  }
  console.log(`all ${Object.keys(results).length} goldens identical`);
}
