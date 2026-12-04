// Dev bench: who pays for a saturated chamber — the page or a worker?
// Same World, same Raster, same Zorza presentation; the toggle moves the
// step loop between the page thread (exactly main.ts's uncapped catch-up)
// and sim-worker.js (latest-frame-wins, no spiral). URL params for
// automation: ?mode=worker&fill=100000&tempo=1.
import { createEngine2D } from 'zorzajs/2d';
import { Raster } from './raster.ts';
import { World } from './world.ts';
import { M, type View } from './materials.ts';
import { WORLD_HEIGHT, WORLD_WIDTH } from './viewport.ts';

const STEP_HZ = 40;
const view: View = 'matter';
const query = new URLSearchParams(location.search);

const canvas = document.getElementById('s') as HTMLCanvasElement;
const fpsOut = document.getElementById('fps')!;
const stepOut = document.getElementById('steps')!;
const busyOut = document.getElementById('busy')!;
const countOut = document.getElementById('count')!;
const modeOut = document.getElementById('mode')!;

const engine = await createEngine2D(canvas, { onError: error => console.warn('Zorza:', error) });
engine.resize(WORLD_WIDTH, WORLD_HEIGHT, 1);
const scene = engine.createScene({ spriteCapacity: 1, lineCapacity: 0, clearColor: [0.0054, 0.0059, 0.0066] });
const camera = engine.createCamera({ x: WORLD_WIDTH / 2, y: WORLD_HEIGHT / 2, zoom: 1, pixelSnap: true });
const texture = engine.createTexture({ width: WORLD_WIDTH, height: WORLD_HEIGHT });
scene.addSprite({ texture, width: WORLD_WIDTH, height: WORLD_HEIGHT });

// ---- page-thread mode: the shipped main.ts loop, uncapped catch-up ---------
let world: World | null = null;
let raster: Raster | null = null;
let paused = false;
let tempo = +(query.get('tempo') ?? 1);
let stepMs = 1000 / (STEP_HZ * tempo);
let accumulator = 0;
let previous = performance.now();

// ---- worker mode: the page only uploads the newest painted frame ----------
const worker = new Worker('./src/sim-worker.js', { type: 'module' });
// Three whole-frame buffers rotate: one painted here, one in flight, one
// being painted by the worker. A frame the page has not seen yet is simply
// dropped by the next one: newest always wins, nothing ever queues.
let latest: Uint8ClampedArray | null = null;
let workerCount = 0, workerStepHz = 0, workerAvgMs = 0;
worker.onmessage = (event: MessageEvent) => {
  const m = event.data as {
    t: string; b?: Uint8ClampedArray; count?: number; stepHz?: number; avgStepMs?: number;
  };
  if (m.t === 'frame') {
    if (latest) worker.postMessage({ t: 'spare', b: latest }, [latest.buffer]);
    latest = m.b!;
    workerCount = m.count ?? 0;
  } else if (m.t === 'stats') {
    workerStepHz = m.stepHz ?? 0;
    workerAvgMs = m.avgStepMs ?? 0;
  } else if (m.t === 'ready') {
    for (let i = 0; i < 3; i++) {
      const b = new Uint8ClampedArray(WORLD_WIDTH * WORLD_HEIGHT * 4);
      worker.postMessage({ t: 'spare', b }, [b.buffer]);
    }
    const fill = +(query.get('fill') ?? 0);
    if (fill) worker.postMessage({ t: 'fill', count: fill, material: M.water });
  }
};

// ---- mode and controls ------------------------------------------------------
let mode = (query.get('mode') === 'worker' ? 'worker' : 'main') as 'main' | 'worker';
function pageFill(count: number) {
  if (!world) return;
  const stride = count ? WORLD_WIDTH * WORLD_HEIGHT / count : Infinity;
  for (let k = 0; k < count; k++) world.set(Math.floor(k * stride), M.water);
}
function applyMode() {
  modeOut.textContent = mode;
  modeOut.dataset.mode = mode;
  // Each mode owns its chamber, so a toggle starts a fresh one in the target.
  if (mode === 'main' && !world) {
    world = new World(WORLD_WIDTH, WORLD_HEIGHT);
    raster = new Raster(WORLD_WIDTH, WORLD_HEIGHT);
    const fill = +(query.get('fill') ?? 0);
    if (fill) pageFill(fill);
  }
}
for (const button of document.querySelectorAll<HTMLButtonElement>('button[data-act]')) {
  button.onclick = () => {
    const act = button.dataset.act!;
    if (act === 'mode') { mode = mode === 'main' ? 'worker' : 'main'; applyMode(); }
    else if (act === 'clear') { world?.reset(); worker.postMessage({ t: 'clear' }); }
    else if (act === 'pause') { paused = !paused; worker.postMessage({ t: 'paused', v: paused }); }
    else if (act === 'tempo') {
      tempo = tempo === 1 ? 2 : 1;
      stepMs = 1000 / (STEP_HZ * tempo);
      worker.postMessage({ t: 'tempo', v: tempo });
      document.querySelectorAll<HTMLElement>('[data-tempo]').forEach(el => { el.textContent = String(tempo); });
    } else {
      const count = +act;
      pageFill(count);
      worker.postMessage({ t: 'fill', count, material: M.water });
    }
  };
}
applyMode();

// ---- the frame: FPS, per-frame page busy time, step rates -------------------
let frames = 0, busyWindow = 0, pageSteps = 0, pageStepMs = 0, statsAt = performance.now();
function report(now: number) {
  const span = now - statsAt;
  if (span < 250) return;
  const fps = Math.round(frames * 1000 / span);
  const stepHz = mode === 'worker' ? workerStepHz : Math.round(pageSteps * 1000 / span);
  const stepMsAvg = mode === 'worker' ? workerAvgMs : pageStepMs / Math.max(1, pageSteps);
  fpsOut.textContent = String(fps);
  busyOut.textContent = (busyWindow / frames).toFixed(1) + ' ms';
  stepOut.textContent = `${stepHz} /s · ${stepMsAvg.toFixed(2)} ms`;
  countOut.textContent = (mode === 'worker' ? workerCount : world?.count ?? 0).toLocaleString('pl-PL');
  (globalThis as Record<string, unknown>).__bench = {
    mode, fps, stepHz, busyMs: +(busyWindow / frames).toFixed(2),
  };
  frames = 0; busyWindow = 0; pageSteps = 0; pageStepMs = 0; statsAt = now;
}

function frame(now: number) {
  const t0 = performance.now();
  if (mode === 'main' && world && raster) {
    const elapsed = Math.min(100, now - previous);
    if (!paused) {
      accumulator += elapsed;
      while (accumulator >= stepMs) { // the shipped uncapped catch-up, verbatim
        const s0 = performance.now();
        world.step();
        pageStepMs += performance.now() - s0;
        accumulator -= stepMs;
        pageSteps++;
      }
    }
    raster.paint(world, view);
    engine.writeTexture(texture, raster.bytes);
  } else if (latest) {
    engine.writeTexture(texture, latest);
  }
  previous = now;
  engine.render(scene, camera);
  frames++;
  busyWindow += performance.now() - t0;
  report(now);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
