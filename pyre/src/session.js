import { World } from './world.js';
import { loadScene,            } from './scenes.js';
import { pasteRegion, unpackWorld } from './snapshot.js';
import { materials,                                           } from './materials.js';
                                                 
                                        
                                          

// Every edit of the chamber is a plain-data command. The UI only submits
// them; the session applies them right before the next simulation step, and
// every frame while paused. Solo applies them with no delay. A shared chamber
// will send the very same commands over the network, stamped with a step.
                     
                                                                                                                                                                                             
                                                                                                                                                                                                                      
                                                                                                                                             
                                                                                                
                                                              
                                   
                                          
                                                        
                                                                             
                                                                                             
                           
                                   
                     

export class Session {
  world       ;
  // Told when a command swaps in another World (a loaded snapshot can have a
  // different size), so the renderer and the view can follow.
  onReplace                         = () => {};
                   queue            = [];

  constructor(world       ) {
    this.world = world;
  }

  get pending() {
    return this.queue.length;
  }

  submit(command         ) {
    this.queue.push(command);
  }

  flush() {
    if (!this.queue.length) return false;
    // Take the batch first: a command that throws must not stay queued and
    // throw again on every later flush. The rest of the batch still applies;
    // the first error is rethrown once it is done.
    const batch = this.queue.splice(0);
    let failed = false, error         ;
    for (const command of batch) {
      try {
        const next = applyCommand(this.world, command);
        if (next !== this.world) {
          this.world = next;
          this.onReplace(next);
        }
      } catch (e) {
        if (!failed) { failed = true; error = e; }
      }
    }
    if (failed) throw error;
    return true;
  }
}

export function applyCommand(world       , c         )        {
  switch (c.type) {
    case 'brush':
      world.brush(c.x, c.y, c.radius, c.erase ? 'erase' : c.tool, c.material, c.dx, c.dy, c.shape, c.strength, c.replace);
      return world;
    case 'line':
      lineCells(c.x0, c.y0, c.x1, c.y1, (x, y) =>
        world.brush(x, y, c.radius, c.erase ? 'erase' : c.tool, c.material, c.dx, c.dy, c.shape, c.strength, c.replace));
      return world;
    case 'rect':
      world.rect(c.x0, c.y0, c.x1, c.y1, c.erase, c.material, c.filled, c.replace);
      return world;
    case 'paste':
      pasteRegion(world, c.region, c.x, c.y, c.rotation, c.flip);
      return world;
    case 'fill':
      world.fill(c.x, c.y, c.material);
      return world;
    case 'scene':
      loadScene(world, c.scene);
      return world;
    case 'load':
      return unpackWorld(c.snapshot, world);
    case 'settings':
      world.configure(c.settings);
      return world;
    case 'component':
      world.component(c.x, c.y, { temp: c.temp, state: c.state });
      return world;
    case 'decor':
      world.decorate(c.x, c.y, c.radius, c.shape, c.color);
      return world;
    case 'decor-clear':
      world.decor.fill(0);
      return world;
    case 'label':
      world.writeLabel(c.label);
      return world;
    case 'step':
      world.step();
      return world;
  }
}

// Continuous Bresenham segment, every cell visited once, ends included.
export function lineCells(x0        , y0        , x1        , y1        , visit                                ) {
  const dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0);
  const stepX = x0 < x1 ? 1 : -1, stepY = y0 < y1 ? 1 : -1;
  let err = dx - dy;
  for (;;) {
    visit(x0, y0);
    if (x0 === x1 && y0 === y1) break;
    const twice = err * 2;
    if (twice > -dy) { err -= dy; x0 += stepX; }
    if (twice < dx) { err += dx; y0 += stepY; }
  }
}

// ---- Trust boundary: commands that come from other players ----------------------
// A shared chamber applies what any participant sends, and any participant can
// become the host. Everything below is pure and deterministic (it reads only
// the command and the chamber's size), so the host and every peer reach the
// same verdict on the same bytes and the lockstep cannot drift.

/** What the validator needs to know about the chamber. */
                            
                
                 
                                                                              
                                     
 

export const MAX_RADIUS = 24;            // the brush dial stops at 18
export const MAX_FORCE = 64;             // |dx|, |dy| of a stroke, in cells
export const MAX_STRENGTH = 4;
export const MAX_LABELS = 64;
export const MAX_LABEL_TEXT = 120;
export const MAX_FRAME_COMMANDS = 96;    // commands one frame may carry
export const MAX_FRAME_STEPS = 4;        // 'step' commands one frame may carry
export const MAX_FRAME_WORK = 3_000_000; // estimated cell visits one frame may cost

const TOOLS                    = ['draw', 'erase', 'heat', 'cool', 'wind', 'spark', 'fill', 'press', 'vacuum', 'mix', 'grav'];
const SHAPES                    = ['circle', 'square', 'triangle', 'ellipse'];
const isRecord = (v         )                               =>
  typeof v === 'object' && v !== null && !Array.isArray(v) && !ArrayBuffer.isView(v);
const num = (v         )                => typeof v === 'number' && Number.isFinite(v) ? v : null;
// A cell coordinate: finite, whole (a fraction would index between cells) and
// clamped to the grid.
const cell = (v         , size        )                => {
  const n = num(v);
  return n === null ? null : Math.max(0, Math.min(size - 1, Math.floor(n)));
};
const material = (v         )                  =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < materials.length ? v             : null;
const clampRadius = (r        ) => Math.max(0, Math.min(MAX_RADIUS, Math.floor(r)));

/**
 * A command from the network, rebuilt from known fields only, or null when it
 * is malformed or not allowed over the network (scene, load and paste never
 * travel). Coordinates are clamped to the grid, radii and forces are capped,
 * materials must exist. Idempotent: validating a result returns it unchanged.
 */
export function validateCommand(raw         , info           )                 {
  if (!isRecord(raw)) return null;
  const { width, height } = info;
  switch (raw.type) {
    case 'brush':
    case 'line': {
      const line = raw.type === 'line';
      const x = cell(line ? raw.x0 : raw.x, width), y = cell(line ? raw.y0 : raw.y, height);
      const x1 = line ? cell(raw.x1, width) : 0, y1 = line ? cell(raw.y1, height) : 0;
      const radius = num(raw.radius), dx = num(raw.dx), dy = num(raw.dy);
      const mat = material(raw.material);
      if (x === null || y === null || x1 === null || y1 === null || radius === null || dx === null || dy === null || mat === null) return null;
      if (typeof raw.tool !== 'string' || !TOOLS.includes(raw.tool) || typeof raw.shape !== 'string' || !SHAPES.includes(raw.shape)) return null;
      if (typeof raw.erase !== 'boolean') return null;
      const common = {
        radius: clampRadius(radius), tool: raw.tool        , erase: raw.erase, material: mat,
        dx: Math.max(-MAX_FORCE, Math.min(MAX_FORCE, dx)), dy: Math.max(-MAX_FORCE, Math.min(MAX_FORCE, dy)), shape: raw.shape              ,
      };
      const out                          = line ? { type: 'line', x0: x, y0: y, x1, y1, ...common } : { type: 'brush', x, y, ...common };
      if (raw.strength !== undefined) {
        const strength = num(raw.strength);
        if (strength === null) return null;
        out.strength = Math.max(0, Math.min(MAX_STRENGTH, strength));
      }
      if (raw.replace !== undefined) {
        const replace = material(raw.replace);
        if (replace === null) return null;
        out.replace = replace;
      }
      return out                      ;
    }
    case 'rect': {
      const x0 = cell(raw.x0, width), y0 = cell(raw.y0, height), x1 = cell(raw.x1, width), y1 = cell(raw.y1, height);
      const mat = material(raw.material);
      if (x0 === null || y0 === null || x1 === null || y1 === null || mat === null) return null;
      if (typeof raw.erase !== 'boolean' || typeof raw.filled !== 'boolean') return null;
      const out                          = { type: 'rect', x0, y0, x1, y1, erase: raw.erase, material: mat, filled: raw.filled };
      if (raw.replace !== undefined) {
        const replace = material(raw.replace);
        if (replace === null) return null;
        out.replace = replace;
      }
      return out                      ;
    }
    case 'fill': {
      const x = cell(raw.x, width), y = cell(raw.y, height), mat = material(raw.material);
      return x === null || y === null || mat === null ? null : { type: 'fill', x, y, material: mat };
    }
    case 'decor': {
      const x = cell(raw.x, width), y = cell(raw.y, height), radius = num(raw.radius), color = num(raw.color);
      if (x === null || y === null || radius === null || color === null || !Number.isInteger(color) || color < 0 || color > 0xffffffff) return null;
      if (typeof raw.shape !== 'string' || !SHAPES.includes(raw.shape)) return null;
      return { type: 'decor', x, y, radius: clampRadius(radius), shape: raw.shape              , color };
    }
    case 'decor-clear':
      return { type: 'decor-clear' };
    case 'step':
      return { type: 'step' };
    case 'component': {
      const x = cell(raw.x, width), y = cell(raw.y, height);
      if (x === null || y === null) return null;
      const out                                                                            = { type: 'component', x, y };
      if (raw.temp !== undefined) {
        const temp = num(raw.temp);
        if (temp === null) return null;
        out.temp = temp;
      }
      if (raw.state !== undefined) {
        if (raw.state !== 0 && raw.state !== 1) return null;
        out.state = raw.state;
      }
      return out;
    }
    case 'label': {
      const label = raw.label;
      if (!isRecord(label) || typeof label.text !== 'string') return null;
      const id = num(label.id), x = cell(label.x, width), y = cell(label.y, height);
      if (id === null || !Number.isInteger(id) || id < -0x80000000 || id > 0x7fffffff || x === null || y === null) return null;
      if (label.size !== 0 && label.size !== 1 && label.size !== 2) return null;
      // A new label past the cap is refused; replacing or clearing one is not.
      if (info.labels && info.labels.length >= MAX_LABELS && !info.labels.some(l => l.id === id)) return null;
      return { type: 'label', label: { id, x, y, text: label.text.slice(0, MAX_LABEL_TEXT), size: label.size } };
    }
    case 'settings': {
      if (!isRecord(raw.settings)) return null;
      const src = raw.settings, out                          = {};
      for (const key of ['gravity', 'edges', 'air']         ) {
        const v = src[key];
        if (typeof v === 'string' && v.length <= 16) out[key] = v;
      }
      for (const key of ['ambient', 'tempo']         ) {
        const v = num(src[key]);
        if (v !== null) out[key] = v;
      }
      if (typeof src.newtonianGravity === 'boolean') out.newtonianGravity = src.newtonianGravity;
      const g = src.customGravity;
      if (Array.isArray(g) && g.length === 2 && num(g[0]) !== null && num(g[1]) !== null) out.customGravity = [g[0], g[1]];
      return { type: 'settings', settings: out                         };
    }
    default:
      return null;
  }
}

// A rough count of the cells a command touches, so one frame's total work
// can be bounded (a full-width line with the widest brush is the worst case).
function cost(c         , { width, height }           )         {
  const area = (r        ) => (2 * r + 1) * (2 * r + 1);
  switch (c.type) {
    case 'brush': case 'decor': return area(c.radius);
    case 'line': return (Math.max(Math.abs(c.x1 - c.x0), Math.abs(c.y1 - c.y0)) + 1) * area(c.radius);
    case 'rect': return (Math.abs(c.x1 - c.x0) + 1) * (Math.abs(c.y1 - c.y0) + 1);
    case 'fill': case 'component': case 'decor-clear': return width * height;
    default: return 1;
  }
}

/**
 * Validate the commands of one frame as a whole: each through validateCommand
 * (a string `$from` stamp is carried over), at most MAX_FRAME_COMMANDS of them,
 * MAX_FRAME_STEPS steps and MAX_FRAME_WORK of estimated work; what does not
 * fit is dropped. Pure, so every peer reaches the same list. Idempotent.
 */
export function sanitizeCommands(list                    , info           )         {
  const out         = [];
  let steps = 0, work = 0;
  for (const raw of list) {
    if (out.length >= MAX_FRAME_COMMANDS) break;
    const c = validateCommand(raw, info);
    if (!c) continue;
    if (c.type === 'step' && ++steps > MAX_FRAME_STEPS) continue;
    work += cost(c, info);
    if (work > MAX_FRAME_WORK) break;
    const from = (raw                       ).$from;
    out.push((typeof from === 'string' ? { ...c, $from: from } : c)                   );
  }
  return out;
}
