/**
 * Getting around.
 *
 * Long journeys follow flow fields: one flood from the destination gives every
 * tile its way there, so an army, its stragglers and the caravans behind it
 * share a single computation. Fields are built a slice per tick, kept while
 * they are used and rebuilt when the coastline moves. Short errands go
 * straight when nothing is in the way and fall back to a small bounded search.
 */

import type { Unit } from '../game/types.ts';
import { TICK, tileAt, type Field, type Sim } from './sim.ts';

const UNREACHED = 65535;
/** Fields kept at once; the least recently used one gives way. */
const MAX_FIELDS = 72;
/** Tiles settled per tick while a field is under construction. */
const FLOOD_PER_TICK = 5000;
/** Circular buckets of the flood; more than the dearest single step (84). */
const BUCKETS = 128;
/** A field this many ticks old is rebuilt if the coastline moved since. */
const STALE_TICKS = 60;

interface Flood {
  /** Null between two jobs; the scratch arrays stay for the next one. */
  field: Field | null;
  dist: Uint16Array;
  head: Int32Array;
  next: Int32Array;
  prev: Int32Array;
  at: number;
  left: number;
}

const floods = new WeakMap<Sim, Flood>();

export function fieldKey(target: number, sea = false): number {
  return target * 2 + (sea ? 2 : 1);
}

/**
 * The field towards a tile, by land or by sea. Returns null while it is still
 * being built; asking for it is what orders it.
 */
export function fieldTo(sim: Sim, target: number, sea = false): Field | null {
  const key = fieldKey(target, sea);
  let field = sim.fields.get(key);
  if (!field) {
    if (sim.fields.size >= MAX_FIELDS) evict(sim);
    field = {
      key,
      target,
      sea,
      dist: new Uint16Array(sim.n).fill(UNREACHED),
      ready: false,
      version: sim.navVersion,
      builtAt: sim.tick,
      usedAt: sim.tick,
    };
    sim.fields.set(key, field);
    sim.fieldQueue.push(field);
  } else if (field.ready && field.version !== sim.navVersion && sim.tick - field.builtAt > STALE_TICKS && !sim.fieldQueue.includes(field)) {
    sim.fieldQueue.push(field);
  }
  field.usedAt = sim.tick;
  return field.ready ? field : null;
}

/** The field with this key if it is ready (a unit or party remembers only the key). */
export function fieldByKey(sim: Sim, key: number): Field | null {
  if (key <= 0) return null;
  const sea = key % 2 === 0;
  return fieldTo(sim, (key - (sea ? 2 : 1)) / 2, sea);
}

function evict(sim: Sim): void {
  let oldest: Field | null = null;
  for (const field of sim.fields.values()) {
    if (sim.fieldQueue.includes(field)) continue;
    if (!oldest || field.usedAt < oldest.usedAt) oldest = field;
  }
  if (oldest) sim.fields.delete(oldest.key);
}

/** Carry on with the queued floods, at most `budget` tiles of work. */
export function buildFields(sim: Sim, budget = FLOOD_PER_TICK): void {
  while (budget > 0 && sim.fieldQueue.length > 0) {
    let flood = floods.get(sim);
    const field = sim.fieldQueue[0];
    if (!flood) {
      flood = {
        field: null,
        dist: new Uint16Array(sim.n),
        head: new Int32Array(BUCKETS),
        next: new Int32Array(sim.n),
        prev: new Int32Array(sim.n),
        at: 0,
        left: 0,
      };
      floods.set(sim, flood);
    }
    if (flood.field !== field) {
      flood.field = field;
      flood.dist.fill(UNREACHED);
      flood.head.fill(-1);
      flood.at = 0;
      flood.left = 1;
      flood.dist[field.target] = 0;
      flood.head[0] = field.target;
      flood.next[field.target] = -1;
      flood.prev[field.target] = -1;
    }
    budget = pour(sim, flood, field.sea, budget);
    if (flood.left > 0) return;
    const spare = field.dist;
    field.dist = flood.dist;
    field.ready = true;
    field.version = sim.navVersion;
    field.builtAt = sim.tick;
    sim.fieldQueue.shift();
    flood.dist = spare;
    flood.field = null;
  }
}

/** Dijkstra with buckets: costs are small integers, so no heap is needed. */
function pour(sim: Sim, flood: Flood, sea: boolean, budget: number): number {
  const { dist, head, next, prev } = flood;
  const cost = sea ? sim.sail : sim.walk;
  const w = sim.w;
  const h = sim.h;
  while (flood.left > 0 && budget > 0) {
    const bucket = flood.at % BUCKETS;
    const i = head[bucket];
    if (i < 0) {
      flood.at++;
      continue;
    }
    head[bucket] = next[i];
    if (next[i] >= 0) prev[next[i]] = -1;
    flood.left--;
    budget--;
    const base = flood.at;
    const x = i % w;
    const y = (i - x) / w;
    for (let dy = -1; dy <= 1; dy++) {
      const ny = y + dy;
      if (ny < 0 || ny >= h) continue;
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue;
        const nx = x + dx;
        if (nx < 0 || nx >= w) continue;
        const j = ny * w + nx;
        // Walking from j towards i pays for the ground at j.
        const c = cost[j];
        if (c === 0) continue;
        const diagonal = dx !== 0 && dy !== 0;
        if (diagonal && (cost[y * w + nx] === 0 || cost[ny * w + x] === 0)) continue;
        const d = base + (diagonal ? ((c * 14) / 10) | 0 : c);
        const known = dist[j];
        if (d >= known || d >= UNREACHED) continue;
        if (known !== UNREACHED) {
          if (prev[j] >= 0) next[prev[j]] = next[j];
          else head[known % BUCKETS] = next[j];
          if (next[j] >= 0) prev[next[j]] = prev[j];
          flood.left--;
        }
        dist[j] = d;
        const slot = d % BUCKETS;
        next[j] = head[slot];
        prev[j] = -1;
        if (head[slot] >= 0) prev[head[slot]] = j;
        head[slot] = j;
        flood.left++;
      }
    }
  }
  return budget;
}

/** The neighbouring tile that leads on towards the field's target, or -1 at the end or off the map of it. */
export function downhill(sim: Sim, field: Field, i: number): number {
  const { dist } = field;
  const cost = field.sea ? sim.sail : sim.walk;
  const w = sim.w;
  const x = i % w;
  const y = (i - x) / w;
  let best = -1;
  let bestD = dist[i];
  if (bestD === 0) return -1;
  for (let dy = -1; dy <= 1; dy++) {
    const ny = y + dy;
    if (ny < 0 || ny >= sim.h) continue;
    for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx;
      if ((dx === 0 && dy === 0) || nx < 0 || nx >= w) continue;
      const j = ny * w + nx;
      const d = dist[j];
      if (d >= bestD || cost[j] === 0) continue;
      if (dx !== 0 && dy !== 0 && (cost[y * w + nx] === 0 || cost[ny * w + x] === 0)) continue;
      best = j;
      bestD = d;
    }
  }
  return best;
}

/** Travel cost from a tile to a field's target, Infinity when there is no way. */
export function travelCost(field: Field, i: number): number {
  return field.dist[i] === UNREACHED ? Infinity : field.dist[i];
}

/** True when a walker can cross in a straight line without wading or going through a house. */
export function clearLine(sim: Sim, x0: number, y0: number, x1: number, y1: number): boolean {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const steps = Math.ceil(Math.sqrt(dx * dx + dy * dy) * 2);
  for (let s = 1; s < steps; s++) {
    const t = s / steps;
    const cost = sim.walk[tileAt(sim, x0 + dx * t, y0 + dy * t)];
    if (cost === 0 || cost >= 40) return false;
  }
  return true;
}

// ------------------------------------------------------- short searches ---

interface Search {
  g: Int32Array;
  from: Int32Array;
  seen: Int32Array;
  stamp: number;
  heap: Int32Array;
  score: Int32Array;
}

const searches = new WeakMap<Sim, Search>();
const MAX_NODES = 900;

/** A bounded A* for errands around a corner; null when it is too far, too costly this tick or impossible. */
export function findPath(sim: Sim, x0: number, y0: number, x1: number, y1: number): number[] | null {
  const start = tileAt(sim, x0, y0);
  const goal = tileAt(sim, x1, y1);
  if (start === goal) return [];
  if (sim.pathBudget <= 0 || sim.walk[goal] === 0 || sim.region[start] !== sim.region[goal]) return null;
  let s = searches.get(sim);
  if (!s) {
    s = {
      g: new Int32Array(sim.n),
      from: new Int32Array(sim.n),
      seen: new Int32Array(sim.n),
      stamp: 0,
      heap: new Int32Array(MAX_NODES * 9),
      score: new Int32Array(MAX_NODES * 9),
    };
    searches.set(sim, s);
  }
  const { g, from, seen, heap, score } = s;
  const stamp = ++s.stamp;
  const w = sim.w;
  const gx = goal % w;
  const gy = (goal - gx) / w;
  let size = 0;
  const push = (node: number, f: number): void => {
    let i = size++;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (score[parent] <= f) break;
      heap[i] = heap[parent];
      score[i] = score[parent];
      i = parent;
    }
    heap[i] = node;
    score[i] = f;
  };
  const pop = (): number => {
    const top = heap[0];
    const node = heap[--size];
    const f = score[size];
    let i = 0;
    for (;;) {
      let child = i * 2 + 1;
      if (child >= size) break;
      if (child + 1 < size && score[child + 1] < score[child]) child++;
      if (score[child] >= f) break;
      heap[i] = heap[child];
      score[i] = score[child];
      i = child;
    }
    heap[i] = node;
    score[i] = f;
    return top;
  };
  g[start] = 0;
  from[start] = -1;
  seen[start] = stamp;
  push(start, 0);
  let nodes = 0;
  while (size > 0 && nodes < MAX_NODES) {
    const i = pop();
    nodes++;
    if (i === goal) {
      const path: number[] = [];
      for (let at = goal; at !== start && at >= 0; at = from[at]) path.push(at);
      path.reverse();
      sim.pathBudget -= nodes;
      return path;
    }
    const x = i % w;
    const y = (i - x) / w;
    for (let dy = -1; dy <= 1; dy++) {
      const ny = y + dy;
      if (ny < 0 || ny >= sim.h) continue;
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx;
        if ((dx === 0 && dy === 0) || nx < 0 || nx >= w) continue;
        const j = ny * w + nx;
        const c = sim.walk[j];
        if (c === 0) continue;
        const diagonal = dx !== 0 && dy !== 0;
        if (diagonal && (sim.walk[y * w + nx] === 0 || sim.walk[ny * w + x] === 0)) continue;
        const cost = g[i] + (diagonal ? ((c * 14) / 10) | 0 : c);
        if (seen[j] === stamp && cost >= g[j]) continue;
        seen[j] = stamp;
        g[j] = cost;
        from[j] = i;
        if (size >= heap.length - 1) continue;
        const ax = Math.abs(nx - gx);
        const ay = Math.abs(ny - gy);
        push(j, cost + Math.max(ax, ay) * 8 + Math.min(ax, ay) * 3);
      }
    }
  }
  sim.pathBudget -= nodes;
  return null;
}

// ------------------------------------------------------------- walking ---

export function halt(u: Unit): void {
  u.move = 0;
  u.path.length = 0;
  u.pathAt = 0;
  u.fieldKey = 0;
  u.stuck = 0;
}

/** Send a unit to a point nearby. False when there is no way it could find. */
export function goTo(sim: Sim, u: Unit, x: number, y: number): boolean {
  const target = tileAt(sim, x, y);
  if (sim.walk[target] === 0) return false;
  u.goalX = x;
  u.goalY = y;
  u.stuck = 0;
  u.fieldKey = 0;
  const dx = x - u.x;
  const dy = y - u.y;
  if (dx * dx + dy * dy < 2.5 || clearLine(sim, u.x, u.y, x, y)) {
    u.move = 1;
    return true;
  }
  const path = findPath(sim, u.x, u.y, x, y);
  if (!path) return false;
  u.path = path;
  u.pathAt = 0;
  u.move = 2;
  return true;
}

/** Send a unit down a flow field, however long the way. */
export function follow(sim: Sim, u: Unit, target: number): void {
  u.goalX = (target % sim.w) + 0.5;
  u.goalY = Math.floor(target / sim.w) + 0.5;
  u.fieldKey = fieldKey(target);
  u.move = 3;
  u.stuck = 0;
  fieldTo(sim, target);
}

/** Send a unit out along the way its city field would bring it home, reversed. */
export function goOut(sim: Sim, u: Unit, cityTile: number, target: number): boolean {
  const field = fieldTo(sim, cityTile);
  if (!field || field.dist[target] === UNREACHED) return goTo(sim, u, (target % sim.w) + 0.5, Math.floor(target / sim.w) + 0.5);
  const x = (target % sim.w) + 0.5;
  const y = Math.floor(target / sim.w) + 0.5;
  if (clearLine(sim, u.x, u.y, x, y)) return goTo(sim, u, x, y);
  // Walk back from the target until the way passes close to where the unit stands.
  const trail: number[] = [target];
  let at = target;
  for (let step = 0; step < 70; step++) {
    const ax = (at % sim.w) + 0.5;
    const ay = Math.floor(at / sim.w) + 0.5;
    if (Math.abs(ax - u.x) + Math.abs(ay - u.y) < 5 && clearLine(sim, u.x, u.y, ax, ay)) {
      trail.reverse();
      u.path = trail;
      u.pathAt = 0;
      u.goalX = x;
      u.goalY = y;
      u.move = 2;
      u.stuck = 0;
      u.fieldKey = 0;
      return true;
    }
    at = downhill(sim, field, at);
    if (at < 0) break;
    trail.push(at);
  }
  return goTo(sim, u, x, y);
}

/**
 * Move a unit one tick along whatever it is following. Returns true on the
 * tick it arrives; a unit that cannot get through stops with `stuck` raised.
 */
export function walk(sim: Sim, u: Unit, speed: number): boolean {
  if (u.move === 0) {
    u.vx = 0;
    u.vy = 0;
    return false;
  }
  let tx = u.goalX;
  let ty = u.goalY;
  let last = true;
  if (u.move === 2 && u.pathAt < u.path.length) {
    const i = u.path[u.pathAt];
    tx = (i % sim.w) + 0.5;
    ty = Math.floor(i / sim.w) + 0.5;
    last = false;
  } else if (u.move === 3) {
    const field = fieldByKey(sim, u.fieldKey);
    if (!field) {
      u.vx = 0;
      u.vy = 0;
      return false;
    }
    const here = tileAt(sim, u.x, u.y);
    const next = downhill(sim, field, here);
    if (next >= 0) {
      // Each walker keeps to a side of the road, so a crowd does not march in single file.
      const lean = ((u.id % 7) - 3) * 0.09;
      tx = (next % sim.w) + 0.5 + lean;
      ty = Math.floor(next / sim.w) + 0.5 - lean;
      last = false;
    } else if (field.dist[here] === UNREACHED) {
      halt(u);
      u.stuck = 99;
      u.vx = 0;
      u.vy = 0;
      return false;
    }
  }
  const dx = tx - u.x;
  const dy = ty - u.y;
  const d = Math.sqrt(dx * dx + dy * dy);
  if (d < (last ? 0.12 : 0.4)) {
    if (last) {
      halt(u);
      u.vx = 0;
      u.vy = 0;
      return true;
    }
    if (u.move === 2) u.pathAt++;
  }
  stride(sim, u, d > 0.001 ? dx / d : 0, d > 0.001 ? dy / d : 0, Math.min(speed, d / TICK));
  if (u.stuck > 24) {
    halt(u);
    u.stuck = 99;
  }
  return false;
}

/** One step in a direction, sliding along whatever is in the way. */
export function stride(sim: Sim, u: Unit, dirX: number, dirY: number, speed: number): void {
  const here = sim.walk[tileAt(sim, u.x, u.y)];
  const flying = u.altitude > 0;
  const pace = flying || here === 0 ? speed : speed * (here <= 6 ? 1.35 : here <= 8 ? 1.2 : here >= 60 ? 0.8 : here >= 40 ? 0.45 : here > 14 ? 0.75 : 1);
  const sx = dirX * pace * TICK;
  const sy = dirY * pace * TICK;
  let nx = u.x + sx;
  let ny = u.y + sy;
  if (!flying && here !== 0) {
    if (sim.walk[tileAt(sim, nx, ny)] === 0) {
      if (sim.walk[tileAt(sim, nx, u.y)] !== 0) ny = u.y;
      else if (sim.walk[tileAt(sim, u.x, ny)] !== 0) nx = u.x;
      else {
        nx = u.x;
        ny = u.y;
      }
      u.stuck++;
    } else if (u.stuck > 0) {
      u.stuck--;
    }
  }
  nx = Math.max(0.5, Math.min(sim.w - 0.5, nx));
  ny = Math.max(0.5, Math.min(sim.h - 0.5, ny));
  u.vx = (nx - u.x) / TICK;
  u.vy = (ny - u.y) / TICK;
  u.x = nx;
  u.y = ny;
  if (Math.abs(u.vx) > 0.15) u.facing = u.vx > 0 ? 1 : -1;
  u.walkPhase += Math.sqrt(u.vx * u.vx + u.vy * u.vy) * TICK * 4.4;
}
