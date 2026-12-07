import { getRoadSpeedMultiplier, getTileRoadLevel, recordFootTraffic } from './roads.ts';
import type { PathPoint, TileData, Unit, WorldState } from './types.ts';
import { getWeatherProfile } from './weather.ts';
import { isWalkableLand, isWaterTile, type Rng } from './worldGen.ts';

export type NavDomain = 'land' | 'water' | 'amphibious';

export interface PathOptions {
  domain?: NavDomain;
  maxExpansions?: number;
  allowPartial?: boolean;
  avoidFire?: boolean;
  smooth?: boolean;
}

export interface PathResult {
  path: PathPoint[];
  reachable: boolean;
}

const SQRT2 = Math.SQRT2;
const DIRS: ReadonlyArray<readonly [number, number, number]> = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, SQRT2],
  [1, -1, SQRT2],
  [-1, 1, SQRT2],
  [-1, -1, SQRT2],
];

// Reusable A* scratch buffers (resized lazily when world dimensions grow — avoids per-call allocations)
let bufSize = 0;
let gScoreBuf = new Float32Array(0);
let cameFromBuf = new Int32Array(0);
let visitedStampBuf = new Uint32Array(0);
let closedStampBuf = new Uint32Array(0);
let currentStamp = 1;

// Min-heap storing (fScore, tileIndex)
let heapIdx = new Int32Array(0);
let heapF = new Float32Array(0);

function ensureScratchBuffers(size: number): void {
  if (size <= bufSize) return;
  bufSize = size;
  gScoreBuf = new Float32Array(size);
  cameFromBuf = new Int32Array(size);
  visitedStampBuf = new Uint32Array(size);
  closedStampBuf = new Uint32Array(size);
  heapIdx = new Int32Array(size * 2);
  heapF = new Float32Array(size * 2);
  currentStamp = 1;
}

function nextStamp(): number {
  currentStamp++;
  if (currentStamp >= 0xfffffff0) {
    visitedStampBuf.fill(0);
    closedStampBuf.fill(0);
    currentStamp = 1;
  }
  return currentStamp;
}

/**
 * Land movement cost model:
 * - Cobblestone roads (0.55) and dirt trails (0.78) are strongly preferred
 * - Grass/soil/sand = 1.0, hills = 1.65, shallow-water wading = 3.2
 * - Active fire carries steep avoidance penalty (14.0) so units route around flames
 * - Oceans, mountains, snow peaks, and lava are impassable (Infinity)
 */
export function getLandTileCost(tile: TileData, avoidFire = true): number {
  if (tile.type === 'lava' || tile.type === 'mountain' || tile.type === 'snow_peak') {
    return Infinity;
  }
  if (tile.type === 'deep_ocean' || tile.type === 'close_ocean') {
    return Infinity;
  }

  let cost: number;
  if (tile.type === 'shallow_water') {
    cost = 3.4;
  } else if (tile.type === 'hills') {
    cost = 1.65;
  } else if (isWalkableLand(tile.type)) {
    const roadLevel = getTileRoadLevel(tile);
    if (roadLevel >= 2) cost = 0.55;
    else if (roadLevel === 1) cost = 0.78;
    else cost = 1.0;
  } else {
    return Infinity;
  }

  if (avoidFire && tile.fire > 0) {
    cost += 14.0;
  }
  return cost;
}

/**
 * Amphibious movement cost model (land + swimming across straits & oceans):
 * - Strongly prefers roads (0.55 / 0.78) and dry land (1.0)
 * - Allows swimming through shallow_water (3.4), close_ocean (5.4), and deep_ocean (7.4)
 * - Mountains, snow peaks, and lava remain impassable (Infinity)
 */
export function getAmphibiousTileCost(tile: TileData, avoidFire = true): number {
  if (tile.type === 'lava' || tile.type === 'mountain' || tile.type === 'snow_peak') {
    return Infinity;
  }
  if (tile.type === 'shallow_water') return 3.4;
  if (tile.type === 'close_ocean') return 5.4;
  if (tile.type === 'deep_ocean') return 7.4;

  let cost: number;
  if (tile.type === 'hills') {
    cost = 1.65;
  } else if (isWalkableLand(tile.type)) {
    const roadLevel = getTileRoadLevel(tile);
    if (roadLevel >= 2) cost = 0.55;
    else if (roadLevel === 1) cost = 0.78;
    else cost = 1.0;
  } else {
    return Infinity;
  }

  if (avoidFire && tile.fire > 0) {
    cost += 14.0;
  }
  return cost;
}

/**
 * Water navigation cost model for boats & ships:
 * - Deep ocean (1.0) & close ocean (1.04) preferred over hugging shallow coastlines (1.28)
 */
export function getWaterTileCost(tile: TileData): number {
  if (tile.type === 'deep_ocean') return 1.0;
  if (tile.type === 'close_ocean') return 1.04;
  if (tile.type === 'shallow_water') return 1.28;
  return Infinity;
}

export function getTileNavCost(
  world: WorldState,
  tx: number,
  ty: number,
  domain: NavDomain,
  avoidFire = true
): number {
  if (tx < 1 || tx >= world.width - 1 || ty < 1 || ty >= world.height - 1) return Infinity;
  const tile = world.tiles[ty * world.width + tx];
  if (domain === 'water') return getWaterTileCost(tile);
  if (domain === 'amphibious') return getAmphibiousTileCost(tile, avoidFire);
  return getLandTileCost(tile, avoidFire);
}

export function isTilePassable(
  world: WorldState,
  tx: number,
  ty: number,
  domain: NavDomain = 'land'
): boolean {
  return Number.isFinite(getTileNavCost(world, tx, ty, domain, false));
}

// Connected-component landmass cache (auto-validates via fast walkability hash!)
interface NavRegionCache {
  width: number;
  height: number;
  walkabilityHash: number;
  landRegions: Int16Array;
  bfsQueue: Int32Array;
}

const navCacheMap = new WeakMap<WorldState, NavRegionCache>();

function computeLandWalkabilityHash(world: WorldState): number {
  const tiles = world.tiles;
  const len = tiles.length;
  let h = 2166136261 >>> 0;
  // Pack 1 bit per tile (strict land passability: grass/soil/sand/hills, excluding shallow_water)
  for (let i = 0; i < len; i++) {
    const t = tiles[i].type;
    const bit =
      t === 'grass' || t === 'sand' || t === 'soil' || t === 'hills' || t === 'scorched' ? 1 : 0;
    h = Math.imul(h ^ (bit + (i & 7)), 16777619) >>> 0;
  }
  return h;
}

/**
 * Lazily maintains an O(1)-lookup connected landmass ID grid for the world.
 * Two coordinates with the same non-zero landmass ID can walk between each other
 * on dry land without crossing deep ocean or solid mountain walls.
 */
export function ensureNavRegions(world: WorldState): Int16Array {
  const size = world.width * world.height;
  let cache = navCacheMap.get(world);
  const hash = computeLandWalkabilityHash(world);

  if (cache && cache.width === world.width && cache.height === world.height && cache.walkabilityHash === hash) {
    return cache.landRegions;
  }

  if (!cache || cache.width !== world.width || cache.height !== world.height) {
    cache = {
      width: world.width,
      height: world.height,
      walkabilityHash: hash,
      landRegions: new Int16Array(size),
      bfsQueue: new Int32Array(size),
    };
    navCacheMap.set(world, cache);
  } else {
    cache.walkabilityHash = hash;
    cache.landRegions.fill(0);
  }

  const { width, height, tiles } = world;
  const regions = cache.landRegions;
  const queue = cache.bfsQueue;
  let nextRegion = 1;

  for (let ty = 1; ty < height - 1; ty++) {
    const rowOff = ty * width;
    for (let tx = 1; tx < width - 1; tx++) {
      const idx = rowOff + tx;
      if (regions[idx] !== 0) continue;
      if (!isWalkableLand(tiles[idx].type)) continue;

      const regId = nextRegion++;
      let head = 0;
      let tail = 0;
      regions[idx] = regId;
      queue[tail++] = idx;

      while (head < tail) {
        const cur = queue[head++];
        const cx = cur % width;
        const cy = (cur - cx) / width;

        // 4-connected dry land flood-fill
        if (cx + 1 < width - 1) {
          const n = cur + 1;
          if (regions[n] === 0 && isWalkableLand(tiles[n].type)) {
            regions[n] = regId;
            queue[tail++] = n;
          }
        }
        if (cx - 1 >= 1) {
          const n = cur - 1;
          if (regions[n] === 0 && isWalkableLand(tiles[n].type)) {
            regions[n] = regId;
            queue[tail++] = n;
          }
        }
        if (cy + 1 < height - 1) {
          const n = cur + width;
          if (regions[n] === 0 && isWalkableLand(tiles[n].type)) {
            regions[n] = regId;
            queue[tail++] = n;
          }
        }
        if (cy - 1 >= 1) {
          const n = cur - width;
          if (regions[n] === 0 && isWalkableLand(tiles[n].type)) {
            regions[n] = regId;
            queue[tail++] = n;
          }
        }
      }
    }
  }

  return regions;
}

/**
 * The landmass grid as last validated. The simulation revalidates it once per
 * tick (`ensureNavRegions` in the AI step), so the many lookups inside a tick
 * reuse it instead of rehashing the whole map per call, which grew with area.
 */
function currentNavRegions(world: WorldState): Int16Array {
  const cache = navCacheMap.get(world);
  if (cache && cache.width === world.width && cache.height === world.height) return cache.landRegions;
  return ensureNavRegions(world);
}

export function getLandmassId(world: WorldState, x: number, y: number): number {
  const tx = Math.max(1, Math.min(world.width - 2, Math.floor(x)));
  const ty = Math.max(1, Math.min(world.height - 2, Math.floor(y)));
  const regions = currentNavRegions(world);
  const direct = regions[ty * world.width + tx];
  if (direct > 0) return direct;

  // If unit is wading shallow shore, check immediate cardinal neighbors for its adjacent island
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      const nx = tx + dx;
      const ny = ty + dy;
      if (nx < 1 || nx >= world.width - 1 || ny < 1 || ny >= world.height - 1) continue;
      const r = regions[ny * world.width + nx];
      if (r > 0) return r;
    }
  }
  return 0;
}

export function areSameLandmass(
  world: WorldState,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): boolean {
  const r1 = getLandmassId(world, x1, y1);
  if (r1 === 0) return false;
  const r2 = getLandmassId(world, x2, y2);
  return r1 === r2;
}

export function findNearestWalkableTile(
  world: WorldState,
  tx: number,
  ty: number,
  domain: NavDomain = 'land',
  maxRadius = 5
): { tx: number; ty: number } | null {
  const cx = Math.max(1, Math.min(world.width - 2, Math.floor(tx)));
  const cy = Math.max(1, Math.min(world.height - 2, Math.floor(ty)));
  if (isTilePassable(world, cx, cy, domain)) return { tx: cx, ty: cy };

  for (let r = 1; r <= maxRadius; r++) {
    let bestX = -1;
    let bestY = -1;
    let bestScore = Infinity;
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
        const nx = cx + dx;
        const ny = cy + dy;
        const c = getTileNavCost(world, nx, ny, domain, true);
        if (!Number.isFinite(c)) continue;
        const score = dx * dx + dy * dy + c * 0.5;
        if (score < bestScore) {
          bestScore = score;
          bestX = nx;
          bestY = ny;
        }
      }
    }
    if (bestX !== -1) return { tx: bestX, ty: bestY };
  }
  return null;
}

/**
 * Checks whether a straight line between two points stays cleanly on passable tiles
 * WITHOUT clipping diagonal corners of impassable obstacles (supercover check),
 * and with no worse terrain cost than maxAllowedCost.
 */
export function hasClearDirectLine(
  world: WorldState,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  domain: NavDomain = 'land',
  avoidHazards = true,
  maxAllowedCost = Infinity
): boolean {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);
  const steps = Math.max(2, Math.ceil(dist * 3.0));
  let prevTx = Math.floor(x1);
  let prevTy = Math.floor(y1);

  const tileOk = (tx: number, ty: number): boolean => {
    const c = getTileNavCost(world, tx, ty, domain, avoidHazards);
    if (!Number.isFinite(c) || c > maxAllowedCost) return false;
    if (avoidHazards && domain === 'land' && world.tiles[ty * world.width + tx].fire > 0) {
      return false;
    }
    return true;
  };

  // Perpendicular safety margin so smoothed segments don't shave mountain/cliff corners
  const invDist = dist > 0.001 ? 1 / dist : 0;
  const perpX = -dy * invDist * 0.24;
  const perpY = dx * invDist * 0.24;

  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const px = x1 + dx * t;
    const py = y1 + dy * t;
    const sx = Math.floor(px);
    const sy = Math.floor(py);

    if (i < steps && !tileOk(sx, sy)) return false;

    // Supercover diagonal corner check: whenever stepping diagonally across a tile corner,
    // BOTH orthogonal corner neighbors must also be passable so units never snag on mountain corners!
    if (sx !== prevTx && sy !== prevTy) {
      if (!tileOk(sx, prevTy) || !tileOk(prevTx, sy)) return false;
    }

    // Lateral clearance check on interior samples to keep smoothed lines clear of rock/coast edges
    if (i < steps && dist > 1.2) {
      const lx1 = Math.floor(px + perpX);
      const ly1 = Math.floor(py + perpY);
      if ((lx1 !== sx || ly1 !== sy) && !isTilePassable(world, lx1, ly1, domain)) {
        return false;
      }
      const lx2 = Math.floor(px - perpX);
      const ly2 = Math.floor(py - perpY);
      if ((lx2 !== sx || ly2 !== sy) && !isTilePassable(world, lx2, ly2, domain)) {
        return false;
      }
    }

    prevTx = sx;
    prevTy = sy;
  }
  return true;
}

/**
 * Checks whether a solid impassable barrier (mountain, snow_peak, lava) lies
 * directly along the short line between two points (e.g. melee / social checks).
 */
export function hasSolidBarrierBetween(
  world: WorldState,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): boolean {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);
  const steps = Math.max(2, Math.ceil(dist * 3));
  let prevTx = Math.floor(x1);
  let prevTy = Math.floor(y1);

  const isBarrier = (tx: number, ty: number): boolean => {
    if (tx < 0 || tx >= world.width || ty < 0 || ty >= world.height) return true;
    const t = world.tiles[ty * world.width + tx].type;
    return t === 'mountain' || t === 'snow_peak' || t === 'lava';
  };

  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const sx = Math.floor(x1 + dx * t);
    const sy = Math.floor(y1 + dy * t);
    if (isBarrier(sx, sy)) return true;
    if (sx !== prevTx && sy !== prevTy) {
      if (isBarrier(sx, prevTy) && isBarrier(prevTx, sy)) return true;
    }
    prevTx = sx;
    prevTy = sy;
  }
  return false;
}

function smoothWaypoints(
  world: WorldState,
  raw: PathPoint[],
  domain: NavDomain,
  avoidFire: boolean
): PathPoint[] {
  if (raw.length <= 2) return raw;
  const out: PathPoint[] = [raw[0]];
  let anchor = 0;

  while (anchor < raw.length - 1) {
    let furthest = anchor + 1;
    const a = raw[anchor];
    const anchorCost = getTileNavCost(world, Math.floor(a.x), Math.floor(a.y), domain, avoidFire);

    // Try skipping intermediate collinear/clear tiles while preserving road curves & mountain corners
    const maxLookahead = Math.min(raw.length - 1, anchor + 8);
    for (let j = maxLookahead; j > anchor + 1; j--) {
      const b = raw[j];
      const bCost = getTileNavCost(world, Math.floor(b.x), Math.floor(b.y), domain, avoidFire);
      // Do not cut across higher-cost terrain when following a road!
      const cap = Math.max(anchorCost, bCost) + 0.08;
      if (hasClearDirectLine(world, a.x, a.y, b.x, b.y, domain, avoidFire, cap)) {
        furthest = j;
        break;
      }
    }
    out.push(raw[furthest]);
    anchor = furthest;
  }

  return out;
}

/**
 * High-performance 8-directional grid A* pathfinder supporting both land units
 * (preferring cobblestone/dirt roads and routing cleanly around long mountain ranges,
 * oceans, lava, and fires) and ships (routing smoothly around islands and peninsulas).
 */
export function findTilePath(
  world: WorldState,
  startX: number,
  startY: number,
  goalX: number,
  goalY: number,
  options: PathOptions = {}
): PathResult {
  const domain: NavDomain = options.domain ?? 'land';
  const maxExpansions =
    options.maxExpansions ??
    (domain === 'water' ? 4200 : domain === 'amphibious' ? 4200 : 3600);
  const allowPartial = options.allowPartial ?? false;
  const avoidFire = options.avoidFire ?? true;
  const smooth = options.smooth ?? true;

  const { width, height } = world;
  const total = width * height;
  ensureScratchBuffers(total);

  const startSnap = findNearestWalkableTile(world, startX, startY, domain, 6);
  if (!startSnap) return { path: [], reachable: false };

  const goalSnap = findNearestWalkableTile(world, goalX, goalY, domain, allowPartial ? 5 : 3);
  if (!goalSnap) return { path: [], reachable: false };

  const sx = startSnap.tx;
  const sy = startSnap.ty;
  const gx = goalSnap.tx;
  const gy = goalSnap.ty;

  if (sx === gx && sy === gy) {
    return { path: [{ x: gx + 0.5, y: gy + 0.5 }], reachable: true };
  }

  // Fast O(1) island/mountain-wall connectivity reject when searching strict land paths without partial fallback
  if (domain === 'land' && !allowPartial) {
    const rStart = getLandmassId(world, sx, sy);
    const rGoal = getLandmassId(world, gx, gy);
    if (rStart > 0 && rGoal > 0 && rStart !== rGoal) {
      return { path: [], reachable: false };
    }
  }

  const stamp = nextStamp();
  // Slightly informed octile heuristic (1.02 for land/amphibious, 1.04 for water):
  // Still strongly favors roads (g = 0.55 vs 1.0) while slicing efficiently around 40-tile mountain ridges
  // instead of wasting budget expanding backwards like Dijkstra!
  const hScale = domain === 'water' ? 1.04 : 1.02;

  const startIdx = sy * width + sx;
  const goalIdx = gy * width + gx;

  visitedStampBuf[startIdx] = stamp;
  gScoreBuf[startIdx] = 0;
  cameFromBuf[startIdx] = -1;

  // Push start node into binary min-heap
  let heapSize = 0;
  const pushHeap = (idx: number, f: number) => {
    let pos = heapSize++;
    if (pos >= heapIdx.length) {
      const nextLen = heapIdx.length * 2;
      const ni = new Int32Array(nextLen);
      const nf = new Float32Array(nextLen);
      ni.set(heapIdx);
      nf.set(heapF);
      heapIdx = ni;
      heapF = nf;
    }
    heapIdx[pos] = idx;
    heapF[pos] = f;
    while (pos > 0) {
      const parent = (pos - 1) >> 1;
      if (heapF[parent] <= f) break;
      heapIdx[pos] = heapIdx[parent];
      heapF[pos] = heapF[parent];
      pos = parent;
    }
    heapIdx[pos] = idx;
    heapF[pos] = f;
  };

  const popHeap = (): number => {
    const top = heapIdx[0];
    heapSize--;
    if (heapSize > 0) {
      const lastI = heapIdx[heapSize];
      const lastF = heapF[heapSize];
      let pos = 0;
      const half = heapSize >> 1;
      while (pos < half) {
        let child = (pos << 1) + 1;
        const right = child + 1;
        if (right < heapSize && heapF[right] < heapF[child]) child = right;
        if (lastF <= heapF[child]) break;
        heapIdx[pos] = heapIdx[child];
        heapF[pos] = heapF[child];
        pos = child;
      }
      heapIdx[pos] = lastI;
      heapF[pos] = lastF;
    }
    return top;
  };

  const heuristic = (x: number, y: number): number => {
    const dx = Math.abs(x - gx);
    const dy = Math.abs(y - gy);
    const diag = dx < dy ? dx : dy;
    const straight = dx + dy - 2 * diag;
    return (straight + diag * SQRT2) * hScale;
  };

  pushHeap(startIdx, heuristic(sx, sy));

  let expansions = 0;
  let reached = false;
  let closestIdx = startIdx;
  let closestDist = Math.hypot(sx - gx, sy - gy);

  while (heapSize > 0 && expansions < maxExpansions) {
    const curIdx = popHeap();
    if (closedStampBuf[curIdx] === stamp) continue;
    closedStampBuf[curIdx] = stamp;

    if (curIdx === goalIdx) {
      reached = true;
      closestIdx = curIdx;
      break;
    }

    expansions++;
    const cx = curIdx % width;
    const cy = (curIdx - cx) / width;

    const dToGoal = Math.hypot(cx - gx, cy - gy);
    if (dToGoal < closestDist) {
      closestDist = dToGoal;
      closestIdx = curIdx;
    }

    const curG = gScoreBuf[curIdx];

    for (let d = 0; d < 8; d++) {
      const dx = DIRS[d][0];
      const dy = DIRS[d][1];
      const stepMult = DIRS[d][2];
      const nx = cx + dx;
      const ny = cy + dy;

      if (nx < 1 || nx >= width - 1 || ny < 1 || ny >= height - 1) continue;
      const nIdx = ny * width + nx;
      if (closedStampBuf[nIdx] === stamp) continue;

      const tileCost = getTileNavCost(world, nx, ny, domain, avoidFire);
      if (!Number.isFinite(tileCost)) continue;

      // Prevent diagonal corner-cutting across water, mountains, lava, or islands
      if (dx !== 0 && dy !== 0) {
        const c1 = getTileNavCost(world, cx + dx, cy, domain, false);
        const c2 = getTileNavCost(world, cx, cy + dy, domain, false);
        if (!Number.isFinite(c1) || !Number.isFinite(c2)) continue;
      }

      const tentativeG = curG + tileCost * stepMult;
      if (visitedStampBuf[nIdx] !== stamp || tentativeG < gScoreBuf[nIdx]) {
        visitedStampBuf[nIdx] = stamp;
        gScoreBuf[nIdx] = tentativeG;
        cameFromBuf[nIdx] = curIdx;
        pushHeap(nIdx, tentativeG + heuristic(nx, ny));
      }
    }
  }

  if (!reached && !allowPartial) {
    return { path: [], reachable: false };
  }

  // If the entire connected component was exhausted (heapSize === 0) without reaching the goal,
  // do NOT return a dead-end partial path into a mountain wall — clearly signal unreachable!
  if (!reached && heapSize === 0) {
    return { path: [], reachable: false };
  }

  const endIdx = reached ? goalIdx : closestIdx;
  if (endIdx === startIdx) {
    return { path: [], reachable: reached };
  }

  // Reconstruct tile centers from endIdx back to startIdx (excluding start tile itself)
  const reversed: PathPoint[] = [];
  let trace = endIdx;
  while (trace !== -1 && trace !== startIdx) {
    const tx = trace % width;
    const ty = (trace - tx) / width;
    reversed.push({ x: tx + 0.5, y: ty + 0.5 });
    trace = cameFromBuf[trace];
  }
  reversed.reverse();

  const finalPath = smooth ? smoothWaypoints(world, reversed, domain, avoidFire) : reversed;
  return { path: finalPath, reachable: reached };
}

/**
 * Spatial hash grid rebuilt once per simulation tick for fast O(1)-amortized
 * enemy, ally, prey, and crowd-separation queries.
 */
export class SpatialUnitGrid {
  private readonly cellSize: number;
  private readonly cols: number;
  private readonly rows: number;
  private readonly buckets: Unit[][];

  constructor(worldWidth: number, worldHeight: number, cellSize = 8) {
    this.cellSize = cellSize;
    this.cols = Math.max(1, Math.ceil(worldWidth / cellSize));
    this.rows = Math.max(1, Math.ceil(worldHeight / cellSize));
    this.buckets = Array.from({ length: this.cols * this.rows }, () => []);
  }

  rebuild(units: Unit[]): void {
    for (let i = 0; i < this.buckets.length; i++) {
      this.buckets[i].length = 0;
    }
    const inv = 1 / this.cellSize;
    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      if (u.koTimer > 0 || u.onBoat) continue;
      const cx = Math.max(0, Math.min(this.cols - 1, Math.floor(u.x * inv)));
      const cy = Math.max(0, Math.min(this.rows - 1, Math.floor(u.y * inv)));
      this.buckets[cy * this.cols + cx].push(u);
    }
  }

  forEachInRadius(x: number, y: number, radius: number, visitor: (u: Unit) => void): void {
    const inv = 1 / this.cellSize;
    const minCx = Math.max(0, Math.floor((x - radius) * inv));
    const maxCx = Math.min(this.cols - 1, Math.floor((x + radius) * inv));
    const minCy = Math.max(0, Math.floor((y - radius) * inv));
    const maxCy = Math.min(this.rows - 1, Math.floor((y + radius) * inv));
    const r2 = radius * radius;

    for (let cy = minCy; cy <= maxCy; cy++) {
      const rowOff = cy * this.cols;
      for (let cx = minCx; cx <= maxCx; cx++) {
        const bucket = this.buckets[rowOff + cx];
        for (let i = 0; i < bucket.length; i++) {
          const u = bucket[i];
          const dx = u.x - x;
          const dy = u.y - y;
          if (dx * dx + dy * dy <= r2) {
            visitor(u);
          }
        }
      }
    }
  }
}

/**
 * Evaluates 8 radial escape vectors away from (threatX, threatY) and selects
 * the safest walkable, hazard-free dry-land point on the same landmass.
 * Prevents fleeing villagers, sheep, and kiting archers from backing into oceans or fire!
 */
export function pickSafeEscapeTarget(
  world: WorldState,
  x: number,
  y: number,
  threatX: number,
  threatY: number,
  distance: number,
  rng: Rng
): PathPoint | null {
  const awayAngle = Math.atan2(y - threatY, x - threatX);
  const myRegion = getLandmassId(world, x, y);
  // Fan outward symmetrically from straight-away angle
  const offsets = [0, 0.45, -0.45, 0.9, -0.9, 1.35, -1.35, 1.85, -1.85, 2.4, -2.4];

  let bestPoint: PathPoint | null = null;
  let bestScore = -Infinity;

  for (let i = 0; i < offsets.length; i++) {
    const ang = awayAngle + offsets[i];
    for (const frac of [1.0, 0.65, 0.4]) {
      const d = distance * frac;
      const cx = Math.max(2, Math.min(world.width - 3, x + Math.cos(ang) * d));
      const cy = Math.max(2, Math.min(world.height - 3, y + Math.sin(ang) * d));
      const tx = Math.floor(cx);
      const ty = Math.floor(cy);
      const tile = world.tiles[ty * world.width + tx];
      if (!tile || !isWalkableLand(tile.type) || tile.fire > 0) continue;
      if (myRegion > 0 && getLandmassId(world, cx, cy) !== myRegion) continue;

      const distFromThreat = Math.hypot(cx - threatX, cy - threatY);
      const lineClear = hasClearDirectLine(world, x, y, cx, cy, 'land', true, 2.0);
      const score =
        distFromThreat * 2.2 -
        Math.abs(offsets[i]) * 2.5 +
        (lineClear ? 4.5 : -2.0) +
        (tile.type === 'hills' ? -1.0 : 0) +
        rng() * 0.4;

      if (score > bestScore) {
        bestScore = score;
        bestPoint = { x: cx, y: cy };
      }
      if (lineClear && frac === 1.0) break;
    }
  }

  return bestPoint;
}

export function clearUnitPath(unit: Unit): void {
  if (unit.path) unit.path.length = 0;
  unit.pathGoalX = undefined;
  unit.pathGoalY = undefined;
  unit.stuckTimer = 0;
}

/**
 * Returns true if the tile at (tx, ty) has impassable rock/water walls pinching it
 * on opposite sides (1-tile mountain pass / narrow bridge / doorway).
 */
function isNarrowCorridorTile(world: WorldState, tx: number, ty: number, domain: NavDomain): boolean {
  const leftBlocked = !isTilePassable(world, tx - 1, ty, domain);
  const rightBlocked = !isTilePassable(world, tx + 1, ty, domain);
  const upBlocked = !isTilePassable(world, tx, ty - 1, domain);
  const downBlocked = !isTilePassable(world, tx, ty + 1, domain);
  return (leftBlocked && rightBlocked) || (upBlocked && downBlocked);
}

/**
 * Unified A* waypoint follower + tangential crowd separation + obstacle wall-sliding
 * + impassable-tile rescue + road speed bonus + stuck recovery for all ground units.
 */
export function stepUnitLocomotion(
  world: WorldState,
  unit: Unit,
  dt: number,
  grid: SpatialUnitGrid,
  isSentient: boolean
): { moved: number; reachedGoal: boolean; blocked: boolean; unreachable?: boolean } {
  const curTx = Math.max(0, Math.min(world.width - 1, Math.floor(unit.x)));
  const curTy = Math.max(0, Math.min(world.height - 1, Math.floor(unit.y)));
  const currentTile = world.tiles[curTy * world.width + curTx];

  // EMERGENCY RESCUE: if knockback, tornado, or god-painted mountains/lava placed a unit
  // inside an impassable tile, smoothly slide/rescue it out to the nearest walkable tile!
  if (
    currentTile.type === 'mountain' ||
    currentTile.type === 'snow_peak' ||
    currentTile.type === 'lava'
  ) {
    const safeTile =
      findNearestWalkableTile(world, unit.x, unit.y, 'land', 10) ??
      findNearestWalkableTile(world, unit.x, unit.y, 'amphibious', 12);
    if (safeTile) {
      const sx = safeTile.tx + 0.5;
      const sy = safeTile.ty + 0.5;
      const rdx = sx - unit.x;
      const rdy = sy - unit.y;
      const rd = Math.hypot(rdx, rdy);
      if (rd > 0.05) {
        const rescueStep = Math.min(rd, Math.max(unit.speed * 1.4, 4.5) * dt);
        unit.x = Math.max(1.1, Math.min(world.width - 2.1, unit.x + (rdx / rd) * rescueStep));
        unit.y = Math.max(1.1, Math.min(world.height - 2.1, unit.y + (rdy / rd) * rescueStep));
        unit.vx = (rdx / rd) * unit.speed;
        unit.vy = (rdy / rd) * unit.speed;
        unit.walkPhase += rescueStep * 5.2;
        if (Math.abs(unit.vx) > 0.2) unit.facing = unit.vx >= 0 ? 1 : -1;
        clearUnitPath(unit);
        return { moved: rescueStep, reachedGoal: false, blocked: false };
      }
    }
  }

  const goalDx = unit.targetX - unit.x;
  const goalDy = unit.targetY - unit.y;
  const goalDist = Math.hypot(goalDx, goalDy);

  if (unit.pathRepathTimer && unit.pathRepathTimer > 0) {
    unit.pathRepathTimer = Math.max(0, unit.pathRepathTimer - dt);
  }

  const inWaterNow = isWaterTile(currentTile.type);
  unit.isSwimming = inWaterNow;

  // Determine whether this unit can swim across water to reach its current goal
  const canSwimGoal = Boolean(unit.allowSwimPath) || inWaterNow;
  const navDomain: NavDomain = canSwimGoal ? 'amphibious' : 'land';

  // Detect whether a mountain/cliff/water obstacle sits directly between the unit and its target
  const directBlocked =
    goalDist > 0.55 &&
    !hasClearDirectLine(world, unit.x, unit.y, unit.targetX, unit.targetY, navDomain, false);

  // Recompute A* path when goal shifted meaningfully, path ran dry while far or blocked, or unit got stuck
  const goalMoved =
    unit.pathGoalX === undefined ||
    unit.pathGoalY === undefined ||
    Math.hypot(unit.targetX - unit.pathGoalX, unit.targetY - unit.pathGoalY) > 1.75;

  const hasPath = Boolean(unit.path && unit.path.length > 0);
  const urgentRepath = (!hasPath && (goalDist > 1.5 || directBlocked)) || (unit.stuckTimer ?? 0) > 0.45;
  const needPath =
    (goalDist > 1.5 || directBlocked) &&
    (urgentRepath || goalMoved) &&
    (unit.pathRepathTimer ?? 0) <= 0;

  if (needPath) {
    // Fast-path: skip A* when destination is very close (< 4.5 tiles) with a completely clear, low-cost straight line
    const directMaxCost = inWaterNow ? 8.0 : 1.15;
    const directClear =
      goalDist < 4.5 &&
      !directBlocked &&
      hasClearDirectLine(world, unit.x, unit.y, unit.targetX, unit.targetY, navDomain, true, directMaxCost);

    if (directClear) {
      unit.path = [{ x: unit.targetX, y: unit.targetY }];
      unit.pathGoalX = unit.targetX;
      unit.pathGoalY = unit.targetY;
      unit.pathRepathTimer = 0.3;
    } else {
      let res = findTilePath(world, unit.x, unit.y, unit.targetX, unit.targetY, {
        domain: navDomain,
        maxExpansions: navDomain === 'amphibious' ? 4200 : 3600,
        allowPartial: false,
        avoidFire: !unit.traits.includes('fireproof'),
        smooth: true,
      });

      // Fallback 1: if land A* hit ocean/inland sea on a swim-capable unit, escalate to amphibious swim route!
      if (!res.reachable && navDomain === 'land' && isSentient && unit.allowSwimPath) {
        res = findTilePath(world, unit.x, unit.y, unit.targetX, unit.targetY, {
          domain: 'amphibious',
          maxExpansions: 4400,
          allowPartial: false,
          avoidFire: !unit.traits.includes('fireproof'),
          smooth: true,
        });
      }

      // Fallback 2: for genuinely distant cross-map marches (> 26 tiles) on the same landmass, allow a long partial leg
      if (
        !res.reachable &&
        goalDist > 26 &&
        (navDomain === 'amphibious' || areSameLandmass(world, unit.x, unit.y, unit.targetX, unit.targetY))
      ) {
        res = findTilePath(world, unit.x, unit.y, unit.targetX, unit.targetY, {
          domain: navDomain,
          maxExpansions: 4600,
          allowPartial: true,
          avoidFire: !unit.traits.includes('fireproof'),
          smooth: true,
        });
      }

      unit.path = res.path;
      unit.pathGoalX = unit.targetX;
      unit.pathGoalY = unit.targetY;
      unit.pathRepathTimer = res.reachable ? 0.45 : 0.75;

      // If destination is genuinely unreachable (sealed behind mountains/water) or no progress path exists,
      // stop immediately and signal `unreachable: true` so AI blacklists this target and moves on!
      if (!res.reachable && res.path.length === 0) {
        unit.targetX = unit.x;
        unit.targetY = unit.y;
        unit.vx *= 0.4;
        unit.vy *= 0.4;
        unit.stuckTimer = 0;
        return { moved: 0, reachedGoal: false, blocked: true, unreachable: true };
      }

      // Only clear stuckTimer when we received a genuinely different multi-step route
      if (res.path.length > 0 && res.reachable) {
        unit.stuckTimer = Math.min(unit.stuckTimer ?? 0, 0.2);
      }
    }
  }

  // Pop reached waypoints along the cached A* route
  let steerX = unit.targetX;
  let steerY = unit.targetY;
  if (unit.path && unit.path.length > 0) {
    while (unit.path.length > 0) {
      const wp = unit.path[0];
      if (Math.hypot(wp.x - unit.x, wp.y - unit.y) <= 0.58) {
        unit.path.shift();
      } else {
        break;
      }
    }
    if (unit.path.length > 0) {
      steerX = unit.path[0].x;
      steerY = unit.path[0].y;
    }
  } else if (directBlocked && goalDist > 0.55) {
    // Never walk face-first into a mountain wall while waiting on repath cooldown!
    unit.pathRepathTimer = 0;
    return { moved: 0, reachedGoal: false, blocked: true, unreachable: (unit.stuckTimer ?? 0) > 1.2 };
  }

  const mdx = steerX - unit.x;
  const mdy = steerY - unit.y;
  const mdist = Math.hypot(mdx, mdy);

  // Check if unit is currently squeezing through a 1-tile mountain pass / narrow corridor
  const inNarrowPass = isNarrowCorridorTile(world, curTx, curTy, navDomain);

  // Soft tangential crowd-separation so units don't stack on identical pixels
  // AND never deadlock head-on in narrow mountain passes!
  let sepX = 0;
  let sepY = 0;
  const sepRadius = inNarrowPass ? 0.52 : 0.85;
  const headingX = mdist > 0.05 ? mdx / mdist : 0;
  const headingY = mdist > 0.05 ? mdy / mdist : 0;

  grid.forEachInRadius(unit.x, unit.y, sepRadius, (other) => {
    if (other.id === unit.id || other.kind === 'dragon') return;
    const ox = unit.x - other.x;
    const oy = unit.y - other.y;
    const d2 = ox * ox + oy * oy;
    if (d2 > 0.0025 && d2 < sepRadius * sepRadius) {
      const d = Math.sqrt(d2);
      const push = (sepRadius - d) / sepRadius;
      let px = (ox / d) * push;
      let py = (oy / d) * push;

      // If this neighbor is directly in front of us while we are moving, convert most of the
      // backward head-on push into a consistent right-hand side-step so units slip past each other!
      if (mdist > 0.35) {
        const backwardDot = -(px * headingX + py * headingY);
        if (backwardDot > 0) {
          // Remove 75% of pure backward stall force and add right-hand tangential pass-through
          px += headingX * backwardDot * 0.75;
          py += headingY * backwardDot * 0.75;
          const tangSign = (unit.id & 1) === 0 ? 1 : -1;
          px += -headingY * backwardDot * 0.45 * tangSign;
          py += headingX * backwardDot * 0.45 * tangSign;
        }
      }
      sepX += px;
      sepY += py;
    } else if (d2 <= 0.0025) {
      const ang = ((unit.id * 2654435761) & 255) * (Math.PI / 128);
      sepX += Math.cos(ang) * 0.55;
      sepY += Math.sin(ang) * 0.55;
    }
  });

  // Cap separation magnitude so a crowd can NEVER overpower path steering and shove a unit into mountains
  const rawSepMag = Math.hypot(sepX, sepY);
  if (rawSepMag > 1.2) {
    sepX = (sepX / rawSepMag) * 1.2;
    sepY = (sepY / rawSepMag) * 1.2;
  }

  const roadBoost = inWaterNow ? 1.0 : getRoadSpeedMultiplier(currentTile);
  const terrainMult =
    currentTile.type === 'deep_ocean'
      ? 0.4
      : currentTile.type === 'close_ocean'
        ? 0.45
        : currentTile.type === 'shallow_water'
          ? 0.58
          : currentTile.type === 'hills'
            ? 0.74
            : 1.0;
  const swimWeatherMult = isWaterTile(currentTile.type)
    ? getWeatherProfile(world).swimSpeedMult
    : 1.0;
  const stepSpeed = unit.speed * terrainMult * swimWeatherMult * roadBoost;

  const isInteracting = (unit.interactionTimer ?? 0) > 0;
  const sepMag = Math.hypot(sepX, sepY);
  if (mdist > 0.25 && !isInteracting) {
    const arriveScale =
      mdist < 1.0 && sepMag > 0.25 && (!unit.path || unit.path.length <= 1)
        ? Math.max(0.32, (mdist - 0.25) / 0.75)
        : 1.0;
    // Inside narrow mountain passes, drastically soften crowd separation so lines flow smoothly through!
    const sepStrength = inNarrowPass ? 0.35 : mdist < 1.3 ? 1.45 : 1.05;
    let desiredVx = (mdx / mdist) * stepSpeed * arriveScale + sepX * sepStrength;
    let desiredVy = (mdy / mdist) * stepSpeed * arriveScale + sepY * sepStrength;
    const mag = Math.hypot(desiredVx, desiredVy);
    if (mag > stepSpeed * 1.15) {
      const clamp = (stepSpeed * 1.15) / mag;
      desiredVx *= clamp;
      desiredVy *= clamp;
    }
    const blend = Math.min(1, dt * 11);
    unit.vx += (desiredVx - unit.vx) * blend;
    unit.vy += (desiredVy - unit.vy) * blend;
  } else if (!isInteracting && sepMag > 0.08 && !inNarrowPass) {
    unit.vx += (sepX * 1.35 - unit.vx) * Math.min(1, dt * 7);
    unit.vy += (sepY * 1.35 - unit.vy) * Math.min(1, dt * 7);
  } else {
    unit.vx *= Math.max(0, 1 - dt * 10);
    unit.vy *= Math.max(0, 1 - dt * 10);
  }

  const canStepTile = (nx: number, ny: number): boolean => {
    const ntx = Math.floor(nx);
    const nty = Math.floor(ny);
    if (ntx < 1 || ntx >= world.width - 1 || nty < 1 || nty >= world.height - 1) return false;
    const nt = world.tiles[nty * world.width + ntx];
    if (isWalkableLand(nt.type)) return true;
    // Swim seamlessly through shallow_water, close_ocean, and deep_ocean when swimming or on amphibious route
    if (isWaterTile(nt.type)) {
      if (canSwimGoal) return true;
      if (nt.type === 'shallow_water') {
        return currentTile.type === 'shallow_water' || (unit.path !== undefined && unit.path.length > 0);
      }
      return false;
    }
    return false;
  };

  const candX = Math.max(1.1, Math.min(world.width - 2.1, unit.x + unit.vx * dt));
  const candY = Math.max(1.1, Math.min(world.height - 2.1, unit.y + unit.vy * dt));

  let moved = 0;
  let blocked = false;

  if (canStepTile(candX, candY)) {
    moved = Math.hypot(candX - unit.x, candY - unit.y);
    unit.x = candX;
    unit.y = candY;
  } else if (canStepTile(candX, unit.y)) {
    moved = Math.abs(candX - unit.x);
    unit.x = candX;
    unit.vy *= 0.2;
  } else if (canStepTile(unit.x, candY)) {
    moved = Math.abs(candY - unit.y);
    unit.y = candY;
    unit.vx *= 0.2;
  } else {
    // Corner-snag recovery: nudge smoothly toward the center of our current passable tile
    // or toward the best passable neighbor aligned with our steering vector!
    const centerTx = curTx + 0.5;
    const centerTy = curTy + 0.5;
    const cdx = centerTx - unit.x;
    const cdy = centerTy - unit.y;
    const cd = Math.hypot(cdx, cdy);
    if (cd > 0.08 && canStepTile(centerTx, centerTy)) {
      const nudge = Math.min(cd, stepSpeed * dt * 0.9);
      unit.x += (cdx / cd) * nudge;
      unit.y += (cdy / cd) * nudge;
      moved = nudge;
    } else {
      blocked = true;
      unit.vx *= -0.15;
      unit.vy *= -0.15;
    }
    unit.stuckTimer = (unit.stuckTimer ?? 0) + dt * 2.0;
  }

  const afterTx = Math.max(0, Math.min(world.width - 1, Math.floor(unit.x)));
  const afterTy = Math.max(0, Math.min(world.height - 1, Math.floor(unit.y)));
  unit.isSwimming = isWaterTile(world.tiles[afterTy * world.width + afterTx].type);

  if (moved > 0.005) {
    unit.walkPhase += moved * (unit.isSwimming ? 4.0 : 5.2);
    if (Math.abs(unit.vx) > 0.2) unit.facing = unit.vx >= 0 ? 1 : -1;
    if (moved > 0.03 && isSentient && !unit.isSwimming) {
      recordFootTraffic(world, unit.x, unit.y, dt);
    }
  }

  // Stuck progress monitor: if unit wants to move yet barely progressed, escalate to immediate repath & unstuck
  let unreachable = false;
  if (goalDist > 1.2 && !isInteracting) {
    const px = unit.lastProgressX ?? unit.x;
    const py = unit.lastProgressY ?? unit.y;
    if (Math.hypot(unit.x - px, unit.y - py) > 0.55) {
      unit.lastProgressX = unit.x;
      unit.lastProgressY = unit.y;
      unit.stuckTimer = 0;
    } else {
      unit.stuckTimer = (unit.stuckTimer ?? 0) + dt;
      if ((unit.stuckTimer ?? 0) > 1.8) {
        // Persistent jam: clear stale path and signal AI to blacklist/re-pick target
        clearUnitPath(unit);
        unit.pathRepathTimer = 0;
        blocked = true;
        unreachable = true;
      }
    }
  } else {
    unit.lastProgressX = unit.x;
    unit.lastProgressY = unit.y;
    unit.stuckTimer = 0;
  }

  return {
    moved,
    reachedGoal: goalDist <= 0.65 && !directBlocked,
    blocked,
    unreachable,
  };
}
