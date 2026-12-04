// The bench's step engine: owns the World and the Raster off the page and
// hands finished RGBA frames back as transferables, so the main thread never
// waits for a step. Dev harness for the worker offload; the activity itself
// still steps on the page thread.
import { Raster } from './raster.js';
import { World } from './world.js';
import { M,                          } from './materials.js';
import { WORLD_HEIGHT, WORLD_WIDTH } from './viewport.js';

                                                    
                                                                
                              
                                            
                                         
                                                      

const ctx = self                
                                                                 
                                                              
 ;

const STEP_HZ = 40;
const view       = 'matter';
// One timer wake never runs more steps than this: the worker must stay able
// to answer the page (spares, fills, pauses) even while the chamber lags.
const MAX_CATCHUP = 16;

const world = new World(WORLD_WIDTH, WORLD_HEIGHT);
const raster = new Raster(WORLD_WIDTH, WORLD_HEIGHT);

let spare                           = null;
let paused = false;
let tempo = 1;
let stepMs = 1000 / STEP_HZ;
let accumulator = 0;
let previous = performance.now();
let paintedTick = -1;
// Whole-run counters; the page turns the deltas into rates per window.
let stepsTotal = 0, msTotal = 0, statsAt = performance.now(), stepsMark = 0, msMark = 0;

function send(message         , transfer                 ) { ctx.postMessage(message, transfer); }

// Paint into the page's spare buffer and hand it back whole: nothing is
// copied on either side, and with one spare in flight the newest frame
// always wins — a lagging page drops frames, the worker never queues them.
function flush() {
  if (!spare || paintedTick === world.tick) return;
  paintedTick = world.tick;
  raster.paint(world, view);
  spare.set(raster.bytes);
  const out = spare;
  spare = null;
  send({ t: 'frame', b: out, tick: world.tick, count: world.count }, [out.buffer]);
}

function pump() {
  const now = performance.now();
  const elapsed = Math.min(200, now - previous);
  previous = now;
  if (!paused) {
    accumulator += elapsed;
    let caught = 0;
    while (accumulator >= stepMs && caught < MAX_CATCHUP) {
      const t0 = performance.now();
      world.step();
      msTotal += performance.now() - t0;
      accumulator -= stepMs;
      stepsTotal++;
      caught++;
    }
    // A chamber slower than the clock drops the unpayable backlog instead of
    // starving the message channel: the sim runs as fast as it can, no spiral.
    if (accumulator >= stepMs) accumulator = 0;
  }
  flush();
  if (now - statsAt >= 250) {
    const steps = stepsTotal - stepsMark, ms = msTotal - msMark;
    stepsMark = stepsTotal;
    msMark = msTotal;
    send({
      t: 'stats',
      stepHz: Math.round(steps * 1000 / (now - statsAt)),
      avgStepMs: steps ? +(ms / steps).toFixed(2) : 0,
      target: STEP_HZ * tempo,
    });
    statsAt = now;
  }
}

ctx.onmessage = (event                        ) => {
  const m = event.data;
  if (m.t === 'spare') { spare = m.b; flush(); return; }
  if (m.t === 'fill') {
    const count = Math.min(m.count, WORLD_WIDTH * WORLD_HEIGHT);
    const stride = count ? WORLD_WIDTH * WORLD_HEIGHT / count : Infinity;
    for (let k = 0; k < count; k++) world.set(Math.floor(k * stride), m.material ?? M.water);
    return;
  }
  if (m.t === 'clear') { world.reset(); return; }
  if (m.t === 'paused') { paused = m.v; flush(); return; }
  if (m.t === 'tempo') { tempo = m.v; stepMs = 1000 / (STEP_HZ * tempo); return; }
};

send({ t: 'ready', cells: WORLD_WIDTH * WORLD_HEIGHT });
setInterval(pump, 4);
