// Native binary snapshot + .osyp save codec with zero dependencies.
// packWorld()/unpackWorld() are synchronous and allocate one exact-size
// buffer, so the editor can push full Undo snapshots every stroke. The async
// encodeWorld()/decodeWorld() pair pipes that buffer through the platform's
// own CompressionStream('deflate-raw'), which Node 24 and every modern
// browser ship without a single library.
//
// Version 2 is a 64-byte header followed by tagged sections (4 ASCII bytes,
// a u32 payload length, the payload padded to 8 bytes). A reader skips tags
// it does not know, so later layers (decorations, labels) need no version 3.
// Version 1 (one fixed layout, no light, gravity or settings) still loads.
import { clampTemperature } from './temperature.ts';
import { M, materials, type Material } from './materials.ts';
import { MAX_RAYS, filterBands } from './optics.ts';
import { meltProductUse } from './properties.ts';
import { DEFAULT_SETTINGS, normalizeSettings } from './settings.ts';
import { World, type Traveller } from './world.ts';

const phase = materials.map(m => m.phase);
const MAGIC = [0x4f, 0x53, 0x59, 0x50]; // 'OSYP'
const VERSION = 2;
const HEADER = 64;
const EMITTER = 16;
const TRAVELLER = 36;
// Pyre's own chamber is 448 x 252; this leaves room for much larger worlds
// while keeping a hostile header from asking for gigabytes.
const MAX_CELLS = 2 * 1024 * 1024;
// Header byte 5 holds flags; files written before it existed carry zero there.
// AIR_MEMORY: previousPressure holds the air pressure alone. Older files stored
// air plus the liquid head, so unpackWorld() reseeds it from the air for them.
const AIR_MEMORY = 1;

// Every stored cell-sized array in wire order, with its raw byte size. The
// grate-openness counter (air.solid) and the particle count are intentionally
// absent: unpackWorld() recomputes both from the grid, so a corrupted file
// can never desynchronise them.
const CELL_FIELDS = [
  ['kind', 1], ['shade', 1], ['life', 2],
  ['meltProduct', 1], ['content', 1],
  ['fall', 4], ['drift', 4], ['residual', 4], ['residualY', 4], ['columnLoad', 4],
  ['updated', 4], ['chargeUntil', 4], ['previousPressure', 4], ['latent', 4],
  ['temp', 8],
] as const;
const AIR_FIELDS = [
  ['pressure', 4], ['u', 4], ['v', 4], ['thermalFlux', 4], ['heat', 8],
] as const;

// Material ids by key, in id order. Saves carry this table, so a later Pyre
// that inserts or reorders materials still maps every old cell correctly.
const MATERIAL_KEYS = Object.entries(M).sort((a, b) => a[1] - b[1]).map(([key]) => key);
if (MATERIAL_KEYS.some((key, id) => M[key as keyof typeof M] !== id))
  throw new Error('OSYP: material ids must be dense from 0');
const KEYS_JSON = new TextEncoder().encode(JSON.stringify(MATERIAL_KEYS));

const pad = (n: number) => (n + 7) & ~7;

/**
 * A cell's meltProduct after a load or a paste, by what its kind keeps there
 * (see meltProductUse): a material id is remapped to this build's ids and
 * dropped (0) when it names nothing; a port side or heading outside its
 * range is dropped; a heading and a side turn with `turn` when the cell is
 * rotated; counters and flags pass through untouched.
 */
function carryMelt(kind: number, melt: number, content: number, remap: Uint8Array, turn?: (side: number) => number) {
  switch (meltProductUse[kind]) {
    case 'material': return melt && remap[melt] !== 255 ? remap[melt] : 0;
    case 'side': return melt >= 1 && melt <= 4 ? (turn ? turn(melt - 1) + 1 : melt) : 0;
    // The heading only means something while the cell carries (content).
    case 'heading': return melt > 3 ? 0 : turn && content ? turn(melt) : melt;
    // TRON counts left, up, right, down: one step round from the sides.
    case 'tronHeading': return melt > 3 ? 0 : turn && content ? (turn((melt + 3) & 3) + 1) & 3 : melt;
    default: return melt;
  }
}
const cellBytes = (cells: number) => CELL_FIELDS.reduce((sum, [, size]) => sum + pad(cells * size), 0);
const airBytes = (blocks: number) => AIR_FIELDS.reduce((sum, [, size]) => sum + pad(blocks * size), 0);
const lightBytes = (rays: number) => 8 + 4 * pad(rays * 4) + pad(rays) + pad(rays * 2);
const tagOf = (text: string) => [...text].map(c => c.charCodeAt(0));

type Bytes = Uint8Array | Uint16Array | Uint32Array | Float32Array | Float64Array;
const bytesOf = (array: Bytes, length: number) => new Uint8Array(array.buffer, array.byteOffset, length);

interface Section { tag: string; size: number; write(raw: Uint8Array, view: DataView, at: number): void }

export function packWorld(world: World): Uint8Array<ArrayBuffer> {
  const cells = world.width * world.height;
  const blocks = world.air.cols * world.air.rows;
  if (cells > MAX_CELLS) throw new Error(`OSYP: world too large to snapshot (${cells} cells)`);
  const { light, gravity } = world;
  const rays = light.count;
  const settings = new TextEncoder().encode(JSON.stringify(world.settings));
  const sections: Section[] = [
    { tag: 'KEYS', size: KEYS_JSON.length, write: (raw, _, at) => raw.set(KEYS_JSON, at) },
    { tag: 'SETS', size: settings.length, write: (raw, _, at) => raw.set(settings, at) },
    {
      tag: 'EMIT', size: world.emitters.length * EMITTER, write(_, view, at) {
        for (const e of world.emitters) {
          view.setUint32(at, e.x, true);
          view.setUint32(at + 4, e.y, true);
          view.setUint32(at + 8, e.material, true);
          view.setUint32(at + 12, e.every, true);
          at += EMITTER;
        }
      },
    },
    {
      tag: 'CELL', size: cellBytes(cells), write(raw, _, at) {
        for (const [name, size] of CELL_FIELDS) {
          raw.set(bytesOf(world[name], cells * size), at);
          at += pad(cells * size);
        }
      },
    },
    {
      tag: 'AIR ', size: airBytes(blocks), write(raw, _, at) {
        for (const [name, size] of AIR_FIELDS) {
          raw.set(bytesOf(world.air[name], blocks * size), at);
          at += pad(blocks * size);
        }
      },
    },
    {
      tag: 'LITE', size: lightBytes(rays), write(raw, view, at) {
        view.setUint32(at, rays, true);
        view.setUint32(at + 4, light.lit ? 1 : 0, true);
        at += 8;
        for (const array of [light.x, light.y, light.dx, light.dy]) {
          raw.set(bytesOf(array, rays * 4), at);
          at += pad(rays * 4);
        }
        raw.set(bytesOf(light.bandsOf, rays), at);
        raw.set(bytesOf(light.life, rays * 2), at + pad(rays));
      },
    },
    {
      tag: 'GRAV', size: 8 + pad(blocks * 4), write(raw, view, at) {
        view.setUint32(at, gravity.solving ? 1 : 0, true);
        raw.set(bytesOf(gravity.potential, blocks * 4), at + 8);
      },
    },
  ];
  // Optional layers ride along only when used, so plain chambers stay small.
  if (world.decor.some(v => v !== 0)) {
    sections.push({ tag: 'DECO', size: cells * 4, write: (raw, _, at) => raw.set(bytesOf(world.decor, cells * 4), at) });
  }
  // The buoyant updraft (only while some air is rising).
  if (world.air.lift.some(v => v !== 0)) {
    sections.push({ tag: 'LIFT', size: blocks * 4, write: (raw, _, at) => raw.set(bytesOf(world.air.lift, blocks * 4), at) });
  }
  // Which side each charge came in through (only while something is charged).
  if (world.pulseFrom.some(v => v !== 0)) {
    sections.push({ tag: 'PULS', size: cells, write: (raw, _, at) => raw.set(world.pulseFrom, at) });
  }
  if (world.labels.length) {
    const labels = new TextEncoder().encode(JSON.stringify(world.labels));
    sections.push({ tag: 'LABL', size: labels.length, write: (raw, _, at) => raw.set(labels, at) });
  }
  // Travelers in flight (waiting at a blocked edge or queued at the border)
  // belong to the world's state: without them a resynced guest would land
  // grains the host no longer has. The side byte's 8-bit marks the outbox.
  const arrivals = world.pendingArrivals, outbox = world.outbox;
  if (arrivals.length + outbox.length) {
    sections.push({
      tag: 'ARRI', size: (arrivals.length + outbox.length) * TRAVELLER, write(_, view, at) {
        const stamp = (list: readonly Traveller[], flag: number) => {
          for (const p of list) {
            view.setUint8(at, p.side | flag);
            view.setFloat32(at + 1, p.y, true);
            view.setUint8(at + 5, p.kind);
            view.setFloat64(at + 6, p.temp, true);
            view.setUint8(at + 14, p.shade);
            view.setUint16(at + 15, p.life, true);
            view.setUint8(at + 17, p.meltProduct);
            view.setUint8(at + 18, p.content);
            view.setFloat32(at + 19, p.fall, true);
            view.setFloat32(at + 23, p.drift, true);
            view.setFloat32(at + 27, p.latent, true);
            view.setUint32(at + 31, p.decor, true);
            at += TRAVELLER;
          }
        };
        stamp(arrivals, 0);
        stamp(outbox, 8);
      },
    });
  }
  const bytes = sections.reduce((sum, s) => sum + 8 + pad(s.size), HEADER);
  const buffer = new ArrayBuffer(bytes);
  const view = new DataView(buffer);
  const raw = new Uint8Array(buffer);
  raw.set(MAGIC, 0);
  view.setUint8(4, VERSION);
  view.setUint8(5, AIR_MEMORY);
  view.setUint32(8, world.width, true);
  view.setUint32(12, world.height, true);
  view.setUint32(16, world.tick, true);
  view.setUint32(20, world.rngState >>> 0, true);
  view.setUint32(24, cells, true);
  view.setUint32(28, sections.length, true);
  view.setUint32(32, blocks, true);
  let off = HEADER;
  for (const section of sections) {
    raw.set(tagOf(section.tag), off);
    view.setUint32(off + 4, section.size, true);
    section.write(raw, view, off + 8);
    off += 8 + pad(section.size);
  }
  return raw;
}

/**
 * Restore a snapshot. With a same-sized `target` the world is overwritten in
 * place (cheap Undo), otherwise a fresh World is built. Every header field,
 * section size, emitter bound and material id is validated; corrupted input
 * always raises a readable Error instead of a broken simulation.
 */
export function unpackWorld(bytes: Uint8Array, target?: World): World {
  if (bytes.length < HEADER) throw new Error(`OSYP: snapshot too short (${bytes.length} bytes)`);
  if (MAGIC.some((c, n) => bytes[n] !== c)) throw new Error('OSYP: not an OSYP snapshot (bad magic)');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const version = view.getUint8(4);
  if (version !== 1 && version !== 2) throw new Error(`OSYP: unsupported snapshot version ${version}`);
  const width = view.getUint32(8, true);
  const height = view.getUint32(12, true);
  const cells = view.getUint32(24, true);
  const blocks = view.getUint32(32, true);
  if (width < 1 || height < 1 || width * height !== cells || cells > MAX_CELLS)
    throw new Error(`OSYP: corrupt geometry ${width}x${height} (${cells} cells)`);
  if (blocks !== Math.ceil(width / 4) * Math.ceil(height / 4))
    throw new Error(`OSYP: corrupt air grid (${blocks} blocks for ${width}x${height})`);
  const sections = version === 1 ? sectionsV1(bytes, view, cells, blocks) : sectionsV2(bytes, view);
  const cell = sections.get('CELL'), air = sections.get('AIR ');
  if (!cell || cell.length !== cellBytes(cells)) throw new Error('OSYP: snapshot cell data missing or truncated');
  if (!air || air.length !== airBytes(blocks)) throw new Error('OSYP: snapshot air data missing or truncated');

  // Material table: saved id -> current id. Without one (version 1) the ids
  // are the ones this build uses.
  const remap = Uint8Array.from({ length: 256 }, (_, n) => n < materials.length ? n : 255);
  let identity = true;
  const keys = sections.get('KEYS');
  if (keys) {
    const saved = parseJson(keys, 'material table');
    if (!Array.isArray(saved) || saved.length > 256) throw new Error('OSYP: corrupt material table');
    remap.fill(255);
    saved.forEach((key, id) => {
      const now = typeof key === 'string' && Object.hasOwn(M, key) ? M[key as keyof typeof M] : 255;
      remap[id] = now;
      if (now !== id) identity = false;
    });
  }

  const world = target && target.width === width && target.height === height ? target : new World(width, height);
  world.emitters = [];
  const emit = sections.get('EMIT');
  if (emit) {
    if (emit.length % EMITTER) throw new Error('OSYP: corrupt emitter table');
    const ev = new DataView(emit.buffer, emit.byteOffset, emit.byteLength);
    for (let n = 0, at = 0; at < emit.length; n++, at += EMITTER) {
      const x = ev.getUint32(at, true);
      const y = ev.getUint32(at + 4, true);
      const saved = ev.getUint32(at + 8, true);
      const every = ev.getUint32(at + 12, true);
      const material = saved < 256 ? remap[saved] : 255;
      if (x >= width || y >= height || material === 255 || every < 1)
        throw new Error(material === 255 ? `OSYP: unknown material ${saved} in emitter #${n}` : `OSYP: corrupt emitter #${n} in snapshot`);
      world.emitters.push({ x, y, material: material as Material, every });
    }
  }
  let at = 0;
  for (const [name, item] of CELL_FIELDS) {
    bytesOf(world[name], cells * item).set(cell.subarray(at, at + cells * item));
    at += pad(cells * item);
  }
  at = 0;
  for (const [name, item] of AIR_FIELDS) {
    bytesOf(world.air[name], blocks * item).set(air.subarray(at, at + blocks * item));
    at += pad(blocks * item);
  }

  // Remap material ids and rebuild the derived counters; clamp anything
  // that could have rotted.
  let count = 0;
  const { kind, temp, meltProduct } = world;
  const solid = world.air.solid;
  solid.fill(0);
  for (let i = 0; i < cells; i++) {
    const saved = kind[i];
    const k = remap[saved];
    if (k === 255) throw new Error(`OSYP: unknown material ${saved} at cell ${i}`);
    if (!identity) kind[i] = k;
    meltProduct[i] = carryMelt(k, meltProduct[i], world.content[i], remap);
    if (k) {
      count++;
      if (phase[k] === 'solid' && k !== M.grate) solid[world.air.map[i]]++;
    }
    temp[i] = clampTemperature(temp[i]);
    // Saves from before latched filter bands: latch the band of the saved
    // temperature, which is what the filter passed when it was saved.
    if (k === M.filter && !world.content[i]) world.content[i] = filterBands(temp[i]);
  }
  world.rebuildAirSeals();
  if (!(view.getUint8(5) & AIR_MEMORY)) {
    const memory = world.previousPressure;
    for (let i = 0; i < cells; i++) memory[i] = world.air.pressure[world.air.map[i]];
  }
  const heat = world.air.heat;
  for (let a = 0; a < heat.length; a++) heat[a] = clampTemperature(heat[a]);
  world.count = count;
  world.tick = view.getUint32(16, true);
  world.rngState = view.getUint32(20, true);

  const deco = sections.get('DECO');
  if (deco && deco.length !== cells * 4) throw new Error('OSYP: corrupt decoration layer');
  if (deco) bytesOf(world.decor, cells * 4).set(deco);
  else world.decor.fill(0);
  const lift = sections.get('LIFT');
  if (lift && lift.length !== blocks * 4) throw new Error('OSYP: corrupt updraft layer');
  if (lift) bytesOf(world.air.lift, blocks * 4).set(lift);
  else world.air.lift.fill(0);
  const puls = sections.get('PULS');
  if (puls && puls.length !== cells) throw new Error('OSYP: corrupt pulse layer');
  if (puls) world.pulseFrom.set(puls);
  else world.pulseFrom.fill(0);
  world.labels = [];
  const labl = sections.get('LABL');
  if (labl) {
    const saved = parseJson(labl, 'labels');
    if (!Array.isArray(saved)) throw new Error('OSYP: corrupt labels');
    for (const label of saved) if (label && typeof label === 'object') world.writeLabel(label as never);
  }
  // In-flight travelers belong to the saved world; a queue the target still
  // held from the life this snapshot replaces must not leak into the new one.
  const queue = sections.get('ARRI');
  const arrivals: Traveller[] = [], outbox: Traveller[] = [];
  if (queue) {
    if (queue.byteLength % TRAVELLER) throw new Error('OSYP: corrupt traveller queue');
    const v = new DataView(queue.buffer, queue.byteOffset, queue.byteLength);
    for (let off = 0; off < queue.byteLength; off += TRAVELLER) {
      const flags = v.getUint8(off);
      const saved = v.getUint8(off + 5), kind = remap[saved];
      if (kind === 255) throw new Error(`OSYP: unknown material ${saved} in traveller #${off / TRAVELLER}`);
      const content = v.getUint8(off + 18);
      const t: Traveller = {
        side: (flags & 1) as 0 | 1, y: v.getFloat32(off + 1, true), kind,
        temp: v.getFloat64(off + 6, true), shade: v.getUint8(off + 14), life: v.getUint16(off + 15, true),
        meltProduct: carryMelt(kind, v.getUint8(off + 17), content, remap), content, fall: v.getFloat32(off + 19, true),
        drift: v.getFloat32(off + 23, true), latent: v.getFloat32(off + 27, true), decor: v.getUint32(off + 31, true),
      };
      (flags & 8 ? outbox : arrivals).push(t);
    }
  }
  world.restoreArrivals(arrivals, outbox);

  const sets = sections.get('SETS');
  world.settings = { ...DEFAULT_SETTINGS };
  world.configure(sets ? normalizeSettings(parseJson(sets, 'settings') as Record<string, unknown>, DEFAULT_SETTINGS) : DEFAULT_SETTINGS);

  world.light.reset();
  const lite = sections.get('LITE');
  if (lite) {
    const lv = new DataView(lite.buffer, lite.byteOffset, lite.byteLength);
    const rays = lite.length >= 8 ? lv.getUint32(0, true) : -1;
    if (rays < 0 || rays > MAX_RAYS || lite.length !== lightBytes(rays)) throw new Error('OSYP: corrupt light section');
    const light = world.light;
    light.count = rays;
    light.lit = lv.getUint32(4, true) === 1;
    let off = 8;
    for (const array of [light.x, light.y, light.dx, light.dy]) {
      bytesOf(array, rays * 4).set(lite.subarray(off, off + rays * 4));
      off += pad(rays * 4);
    }
    light.bandsOf.set(lite.subarray(off, off + rays));
    bytesOf(light.life, rays * 2).set(lite.subarray(off + pad(rays), off + pad(rays) + rays * 2));
  }
  // The gravity counters and shielding mask are derived from the grid; the
  // solver's potential is carried, because solve() starts from it.
  // A target World that ran another chamber still holds that chamber's
  // field vectors; they are not saved (solve() rebuilds them from the
  // potential), so start from the same blank state a fresh World has.
  const gravity = world.gravity;
  gravity.reset();
  gravity.rebuild(world.kind, world.content);
  const grav = sections.get('GRAV');
  if (grav) {
    if (grav.length !== 8 + pad(blocks * 4)) throw new Error('OSYP: corrupt gravity section');
    gravity.solving = new DataView(grav.buffer, grav.byteOffset, grav.byteLength).getUint32(0, true) === 1;
    bytesOf(gravity.potential, blocks * 4).set(grav.subarray(8, 8 + blocks * 4));
  }
  // chargeUntil and kind were restored above, behind World's incremental
  // power-gate bookkeeping; resync chargeMax/batteryCount from the grid.
  world.syncChargeState();
  return world;
}

function sectionsV2(bytes: Uint8Array, view: DataView) {
  const count = view.getUint32(28, true);
  const sections = new Map<string, Uint8Array>();
  let off = HEADER;
  for (let n = 0; n < count; n++) {
    if (off + 8 > bytes.length) throw new Error('OSYP: snapshot size mismatch (section header past the end)');
    const tag = String.fromCharCode(...bytes.subarray(off, off + 4));
    const size = view.getUint32(off + 4, true);
    if (off + 8 + size > bytes.length) throw new Error(`OSYP: snapshot size mismatch (section ${tag} past the end)`);
    sections.set(tag, bytes.subarray(off + 8, off + 8 + size));
    off += 8 + pad(size);
  }
  if (off !== bytes.length) throw new Error(`OSYP: snapshot size mismatch (have ${bytes.length}, expected ${off})`);
  return sections;
}

// Version 1: emitters, cells and air in one fixed layout after the header.
function sectionsV1(bytes: Uint8Array, view: DataView, cells: number, blocks: number) {
  const emitters = view.getUint32(28, true);
  const size = HEADER + emitters * EMITTER + cellBytes(cells) + airBytes(blocks);
  if (bytes.length !== size) throw new Error(`OSYP: snapshot size mismatch (have ${bytes.length}, expected ${size})`);
  let off = HEADER;
  const take = (length: number) => bytes.subarray(off, off += length);
  return new Map<string, Uint8Array>([
    ['EMIT', take(emitters * EMITTER)],
    ['CELL', take(cellBytes(cells))],
    ['AIR ', take(airBytes(blocks))],
  ]);
}

function parseJson(bytes: Uint8Array, what: string): unknown {
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new Error(`OSYP: corrupt ${what}`);
  }
}

// ---- Stamps: a rectangle of cells ------------------------------------------
// A region carries every cell field of a w × h rectangle (row-major), the
// emitters inside it and the material key table. Step counters (chargeUntil,
// updated) are stored relative to the tick, so a stamp pasted later keeps its
// pulses in phase. Pasting copies fields directly (set() would reset state
// and draw a new shade), then rebuilds the counters like unpackWorld().
const REGION_MAGIC = [0x4f, 0x53, 0x52, 0x47]; // 'OSRG'
const REGION_HEADER = 32;
const RELATIVE = new Set(['chargeUntil', 'updated']);

export function packRegion(world: World, x: number, y: number, w: number, h: number): Uint8Array<ArrayBuffer> {
  const left = Math.max(0, x), top = Math.max(0, y);
  const width = Math.min(world.width, x + w) - left, height = Math.min(world.height, y + h) - top;
  if (width < 1 || height < 1) throw new Error('OSYP: empty region');
  const cells = width * height;
  const emitters = world.emitters.filter(e => e.x >= left && e.x < left + width && e.y >= top && e.y < top + height);
  const size = REGION_HEADER + pad(KEYS_JSON.length) + emitters.length * EMITTER + cellBytes(cells) + cells * 4;
  const raw = new Uint8Array(size), view = new DataView(raw.buffer);
  raw.set(REGION_MAGIC);
  view.setUint8(4, 2); // version 2 adds the decoration layer
  view.setUint32(8, width, true);
  view.setUint32(12, height, true);
  view.setUint32(16, emitters.length, true);
  view.setUint32(20, KEYS_JSON.length, true);
  let off = REGION_HEADER;
  raw.set(KEYS_JSON, off);
  off += pad(KEYS_JSON.length);
  for (const e of emitters) {
    view.setUint32(off, e.x - left, true);
    view.setUint32(off + 4, e.y - top, true);
    view.setUint32(off + 8, e.material, true);
    view.setUint32(off + 12, e.every, true);
    off += EMITTER;
  }
  for (const [name, size] of CELL_FIELDS) {
    const source = world[name];
    const out = new (source.constructor as Float64ArrayConstructor)(cells) as unknown as Bytes;
    for (let row = 0; row < height; row++) {
      const from = (top + row) * world.width + left;
      out.set(source.subarray(from, from + width) as never, row * width);
    }
    if (RELATIVE.has(name)) {
      const steps = out as Uint32Array;
      for (let n = 0; n < cells; n++) if (steps[n]) steps[n] = (steps[n] - world.tick) | 0;
    }
    raw.set(bytesOf(out, cells * size), off);
    off += pad(cells * size);
  }
  const decor = new Uint32Array(cells);
  for (let row = 0; row < height; row++) {
    const from = (top + row) * world.width + left;
    decor.set(world.decor.subarray(from, from + width), row * width);
  }
  raw.set(bytesOf(decor, cells * 4), off);
  return raw;
}

export function regionSize(bytes: Uint8Array) {
  if (bytes.length < REGION_HEADER || REGION_MAGIC.some((c, n) => bytes[n] !== c)) throw new Error('OSYP: not a stamp');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { width: view.getUint32(8, true), height: view.getUint32(12, true) };
}

/**
 * Paste a stamp with its top-left corner at (x, y) after mirroring it
 * left-right (flip) and turning it `rotation` quarter turns clockwise. Only
 * the stamp's particles land: its empty cells leave the chamber as it is.
 */
export function pasteRegion(world: World, bytes: Uint8Array, x: number, y: number, rotation = 0, flip = false) {
  const { width: rw, height: rh } = regionSize(bytes);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const emitterCount = view.getUint32(16, true), keysLength = view.getUint32(20, true);
  const cells = rw * rh, version = view.getUint8(4);
  if (rw < 1 || rh < 1 || cells > MAX_CELLS) throw new Error('OSYP: corrupt stamp size');
  if (version !== 1 && version !== 2) throw new Error(`OSYP: unsupported stamp version ${version}`);
  const size = REGION_HEADER + pad(keysLength) + emitterCount * EMITTER + cellBytes(cells) + (version === 2 ? cells * 4 : 0);
  if (bytes.length !== size) throw new Error(`OSYP: stamp size mismatch (have ${bytes.length}, expected ${size})`);
  let off = REGION_HEADER;
  const saved = parseJson(bytes.subarray(off, off + keysLength), 'stamp material table');
  off += pad(keysLength);
  if (!Array.isArray(saved)) throw new Error('OSYP: corrupt stamp material table');
  const remap = new Uint8Array(256).fill(255);
  saved.forEach((key, id) => { if (typeof key === 'string' && Object.hasOwn(M, key)) remap[id] = M[key as keyof typeof M]; });
  const emitters: [number, number, number, number][] = [];
  for (let n = 0; n < emitterCount; n++, off += EMITTER)
    emitters.push([view.getUint32(off, true), view.getUint32(off + 4, true), view.getUint32(off + 8, true), view.getUint32(off + 12, true)]);
  const fields = new Map<string, Bytes>();
  for (const [name, item] of CELL_FIELDS) {
    const target = world[name];
    const copy = new (target.constructor as Float64ArrayConstructor)(cells) as unknown as Bytes;
    bytesOf(copy, cells * item).set(bytes.subarray(off, off + cells * item));
    fields.set(name, copy);
    off += pad(cells * item);
  }
  const decor = new Uint32Array(cells);
  if (version === 2) bytesOf(decor, cells * 4).set(bytes.subarray(off, off + cells * 4));
  const kinds = fields.get('kind') as Uint8Array;
  for (let n = 0; n < cells; n++) {
    if (remap[kinds[n]] === 255) throw new Error(`OSYP: unknown material ${kinds[n]} in stamp`);
  }
  const turns = ((rotation % 4) + 4) % 4;
  // Where a stamp cell lands, in stamp coordinates after flip and turns.
  const place = (sx: number, sy: number): [number, number] => {
    let px = flip ? rw - 1 - sx : sx, py = sy, w = rw, h = rh;
    for (let t = 0; t < turns; t++) {
      [px, py] = [h - 1 - py, px];
      [w, h] = [h, w];
    }
    return [px, py];
  };
  const turnVector = (vx: number, vy: number): [number, number] => {
    if (flip) vx = -vx;
    for (let t = 0; t < turns; t++) [vx, vy] = [-vy, vx];
    return [vx, vy];
  };
  const turnSide = (side: number) => ((flip && side % 2 ? side ^ 2 : side) + turns) % 4;
  const ww = world.width, wh = world.height;
  const drift = fields.get('drift') as Float32Array, fall = fields.get('fall') as Float32Array;
  const residual = fields.get('residual') as Float32Array, residualY = fields.get('residualY') as Float32Array;
  for (let sy = 0; sy < rh; sy++) {
    for (let sx = 0; sx < rw; sx++) {
      const n = sy * rw + sx;
      const k = remap[kinds[n]];
      if (!k) continue;
      const [px, py] = place(sx, sy);
      const tx = x + px, ty = y + py;
      if (tx < 0 || ty < 0 || tx >= ww || ty >= wh) continue;
      const i = ty * ww + tx;
      for (const [name] of CELL_FIELDS) (world[name] as Bytes)[i] = (fields.get(name) as Bytes)[n];
      world.kind[i] = k;
      world.meltProduct[i] = carryMelt(k, world.meltProduct[i], world.content[i], remap, turnSide);
      [world.drift[i], world.fall[i]] = turnVector(drift[n], fall[n]);
      [world.residual[i], world.residualY[i]] = turnVector(residual[n], residualY[n]);
      for (const name of RELATIVE) {
        const steps = world[name as 'updated'];
        const rel = (fields.get(name) as Uint32Array)[n] | 0;
        steps[i] = rel ? Math.max(0, world.tick + rel) : 0;
      }
      world.decor[i] = decor[n];
      // Stamps carry no pulse direction; a pasted charge counts as self-made.
      world.pulseFrom[i] = 0;
      // A filter from a stamp made before bands were latched takes the band
      // of the temperature it was saved at.
      if (k === M.filter && !world.content[i]) world.content[i] = filterBands(world.temp[i]);
      // No false pressure shock and no stale column load on arrival.
      world.previousPressure[i] = world.air.pressure[world.air.map[i]];
      world.columnLoad[i] = 0;
      world.temp[i] = clampTemperature(world.temp[i]);
    }
  }
  for (const [ex, ey, material, every] of emitters) {
    const [px, py] = place(ex, ey);
    const tx = x + px, ty = y + py, m = material < 256 ? remap[material] : 255;
    if (tx < 0 || ty < 0 || tx >= ww || ty >= wh || m === 255 || every < 1) continue;
    world.emitters = world.emitters.filter(e => e.x !== tx || e.y !== ty);
    world.emitters.push({ x: tx, y: ty, material: m as Material, every });
  }
  recount(world);
  // The paste wrote chargeUntil/kind directly; resync the power-gate counters.
  world.syncChargeState();
}

/** Rebuild the particle count, Air openness and the gravity bookkeeping. */
function recount(world: World) {
  let count = 0;
  const solid = world.air.solid;
  solid.fill(0);
  for (let i = 0, n = world.kind.length; i < n; i++) {
    const k = world.kind[i];
    if (!k) continue;
    count++;
    if (phase[k] === 'solid' && k !== M.grate) solid[world.air.map[i]]++;
  }
  world.count = count;
  world.gravity.rebuild(world.kind, world.content);
  world.rebuildAirSeals();
}

// The .osyp file format: the exact packWorld() payload deflated with the
// platform's native raw-DEFLATE streams.
export async function encodeWorld(world: World): Promise<Uint8Array<ArrayBuffer>> {
  return deflate(packWorld(world));
}

export async function decodeWorld(bytes: Uint8Array): Promise<World> {
  return unpackWorld(await inflate(bytes));
}

// Raw DEFLATE on its own, so the editor can also squeeze older Undo entries
// in the background while it keeps the newest one ready to restore at once.
export async function deflate(bytes: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
  const stream = new Blob([new Uint8Array(bytes)]).stream()
    .pipeThrough(new CompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

// The biggest payload a valid file can inflate to: a snapshot or stamp of
// MAX_CELLS cells with every optional layer, plus room for labels, settings
// and the key table. A deflated stream can stand for any number of zeros, so
// reading stops, and the file is refused, the moment it passes this.
export const MAX_INFLATED = cellBytes(MAX_CELLS) + airBytes(Math.ceil(MAX_CELLS / 16) + 1024) + MAX_CELLS * 5 + (8 << 20);

export async function inflate(bytes: Uint8Array, limit = MAX_INFLATED): Promise<Uint8Array<ArrayBuffer>> {
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    const stream = new Blob([new Uint8Array(bytes)]).stream()
      .pipeThrough(new DecompressionStream('deflate-raw'));
    const reader = stream.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > limit) {
        await reader.cancel().catch(() => {});
        break;
      }
      chunks.push(value);
    }
  } catch (cause) {
    throw new Error('OSYP: the .osyp stream is not deflated data', { cause });
  }
  if (total > limit) throw new Error(`OSYP: the .osyp stream inflates past ${limit} bytes`);
  const out = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) { out.set(chunk, at); at += chunk.length; }
  return out;
}
