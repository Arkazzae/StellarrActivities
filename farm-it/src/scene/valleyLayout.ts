export const TILE_STEP = 1.32;
export const TILE_SIZE = 1.24;
export const TILE_TOP_Y = 0.16;
export const VALLEY_WIDTH = 280;
export const VALLEY_ROW_STEP = 2;
export const STREAM_ROTATION = -0.14;
export const STREAM_LEVEL = 0.035;
export const STREAM_LENGTH = 136;
export const STREAM_HALF_WIDTH = 3.08;
const CHANNEL_RADIUS = 3.25;
const streamCos = Math.cos(STREAM_ROTATION);
const streamSin = Math.sin(STREAM_ROTATION);
const nearColumns = [0, 0.65, 1.35, 1.85, 2.4, 2.8, CHANNEL_RADIUS, 3.7, 4.4, 5, 6, 7, 8];
const farColumns = Array.from({ length: 48 }, (_, i) => 11 + i * 3);
const positiveColumns = [...nearColumns.slice(1), ...farColumns];
export const VALLEY_COLUMNS = [...positiveColumns.map(x => -x).reverse(), 0, ...positiveColumns];

export function smoothstep(low: number, high: number, value: number): number {
  const t = Math.max(0, Math.min(1, (value - low) / (high - low)));
  return t * t * (3 - 2 * t);
}

export function hash2D(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

export function terrainHeightAt(x: number, z: number, flatRadius: number): number {
  const dist = Math.max(Math.abs(x), Math.abs(z)) * 0.62 + Math.hypot(x, z) * 0.38;
  const hillMask = smoothstep(flatRadius, flatRadius + 24, dist);
  if (hillMask <= 0.0001) return 0;
  const rolls = Math.sin(x * 0.036 + 0.5) * Math.cos(z * 0.032 - 0.3) * 5.2
    + Math.sin(x * 0.068 - z * 0.052 + 1.2) * 2.4 + Math.cos((x + z) * 0.022) * 3.1;
  const baseRise = smoothstep(flatRadius + 6, flatRadius + 75, dist) * 9.5;
  return Math.max(0, (rolls + baseRise + 3.2) * hillMask);
}

export function worldSizeMetrics(worldSize: number) {
  const totalSpan = worldSize * TILE_STEP + 0.4;
  const fenceHalf = worldSize * TILE_STEP * 0.5 + 0.52;
  const fenceSegments = Math.max(3, Math.min(18, Math.round(worldSize * 0.72)));
  const gateX = ((Math.floor(fenceSegments / 2) + 0.5) / fenceSegments - 0.5) * fenceHalf * 2;
  const barnX = -Math.min(fenceHalf * 0.45, 7.5) - 2.4;
  const barnZ = -fenceHalf - 4.65;
  return {
    totalSpan, fenceHalf, fenceSegments, gateX, flatRadius: fenceHalf + 11,
    barnX, barnZ, cartX: barnX + 4.7, cartZ: barnZ + 1.8,
    windmillX: -fenceHalf - 5.35, windmillZ: -Math.min(fenceHalf * 0.22, 4.2),
    wellX: -fenceHalf - 3.55, wellZ: Math.min(fenceHalf * 0.52, 7.2),
    streamX: fenceHalf + 6.7,
  };
}

export type ValleyMetrics = ReturnType<typeof worldSizeMetrics>;

const streamBend = (along: number): number => Math.sin(along * 0.077) * 4.35
  + Math.sin(along * 0.23) * 1.26 * smoothstep(4, 17, Math.abs(along));

function bankScale(along: number, side: number): number {
  return 1 + smoothstep(2.4, 10.5, Math.abs(along)) * (
    -0.10 + 0.16 * Math.sin(along * 0.19 + side * 0.9)
    + 0.085 * Math.sin(along * 0.46 - side * 1.4));
}

export function streamOffset(across: number, along: number): number {
  const scale = bankScale(along, Math.sign(across));
  return streamBend(along) + across + Math.sign(across) * Math.min(CHANNEL_RADIUS, Math.abs(across)) * (scale - 1);
}

export function streamPoint(across: number, along: number, streamX: number) {
  const bent = streamOffset(across, along);
  return { x: streamX + bent * streamCos + along * streamSin, z: along * streamCos - bent * streamSin };
}

function streamCoordinates(x: number, z: number, streamX: number) {
  const along = (x - streamX) * streamSin + z * streamCos;
  const offset = (x - streamX) * streamCos - z * streamSin - streamBend(along);
  const scale = bankScale(along, Math.sign(offset));
  const across = Math.sign(offset) * (Math.abs(offset) <= CHANNEL_RADIUS * scale
    ? Math.abs(offset) / scale
    : Math.abs(offset) - CHANNEL_RADIUS * (scale - 1));
  return { across, along };
}

export function distanceToStream(x: number, z: number, streamX: number): number {
  return Math.abs(streamCoordinates(x, z, streamX).across);
}

export function riverbedAt(across: number, along: number, x: number, z: number, valley: ValleyMetrics): number {
  const ground = terrainHeightAt(x, z, valley.flatRadius) - 0.02;
  const d = Math.abs(across);
  const bed = -0.69 + 0.82 * smoothstep(0.52, CHANNEL_RADIUS, d)
    + Math.sin(along * 0.31 + across * 0.9) * 0.046 + Math.sin(along * 0.22) * 0.028;
  const cut = (1 - smoothstep(CHANNEL_RADIUS, 6.7, d)) * (1 - smoothstep(53, 67, Math.abs(along)));
  return ground + (bed - ground) * cut;
}

/** Sample the same triangles that draw the banks and bed. */
export function valleyGroundY(x: number, z: number, valley: ValleyMetrics): number {
  const { across, along } = streamCoordinates(x, z, valley.streamX);
  let low = 0;
  let high = VALLEY_COLUMNS.length - 1;
  while (low + 1 < high) {
    const middle = (low + high) >>> 1;
    if (VALLEY_COLUMNS[middle] <= across) low = middle;
    else high = middle;
  }
  const left = VALLEY_COLUMNS[low];
  const right = VALLEY_COLUMNS[high];
  const back = Math.floor(along / VALLEY_ROW_STEP) * VALLEY_ROW_STEP;
  const front = back + VALLEY_ROW_STEP;
  const u = (across - left) / (right - left);
  const v = (along - back) / VALLEY_ROW_STEP;
  const sample = (a: number, b: number) => {
    const point = streamPoint(a, b, valley.streamX);
    return riverbedAt(a, b, point.x, point.z, valley);
  };
  const rightBack = sample(right, back);
  const leftFront = sample(left, front);
  return u + v <= 1
    ? sample(left, back) * (1 - u - v) + rightBack * u + leftFront * v
    : sample(right, front) * (u + v - 1) + rightBack * (1 - v) + leftFront * (1 - u);
}

export function clearanceAt(x: number, z: number, valley: ValleyMetrics): number {
  const { fenceHalf, gateX, barnX, barnZ, windmillX, windmillZ, wellX, wellZ, cartX, cartZ, streamX } = valley;
  const path = z > fenceHalf - 0.1 && z < fenceHalf + 10.6 ? Math.abs(x - gateX) - 1.15 : Infinity;
  return Math.min(
    Math.max(Math.abs(x), Math.abs(z)) - fenceHalf, path, distanceToStream(x, z, streamX) - 2.85,
    Math.hypot(x - barnX - 0.75, z - barnZ) - 2.85,
    Math.hypot(x - windmillX, z - windmillZ) - 1.35,
    Math.hypot(x - wellX + 0.16, z - wellZ) - 1.05,
    Math.hypot(x - cartX, z - cartZ) - 0.85,
  );
}

export const TREE_KINDS = ['pine', 'birch', 'fir', 'oak', 'spruce', 'oldOak'] as const;
export const UNDERGROWTH_KINDS = ['shrub', 'hazel', 'bramble', 'fern'] as const;
export const WOODLAND_PLANTS = [...TREE_KINDS, ...UNDERGROWTH_KINDS];
export type WoodlandPlant = typeof WOODLAND_PLANTS[number];
type TreeKind = typeof TREE_KINDS[number];

export const PLANT_CAPACITY = {
  pine: 124, birch: 112, fir: 170, oak: 135, spruce: 135, oldOak: 92, shrub: 435, hazel: 240, bramble: 240, fern: 435,
};
export const TREE_HEIGHT = { pine: 5.1, birch: 4.9, fir: 4.13, oak: 3.4, spruce: 4.13, oldOak: 3.4 };
const HEIGHT_RANGE: Record<TreeKind, readonly [number, number]> = {
  pine: [4.8, 8.05], birch: [4.25, 6.9], fir: [3.1, 5.75], oak: [3.45, 5.30], spruce: [5.15, 8.2], oldOak: [4.8, 7.1],
};
const TREE_WEIGHTS: readonly TreeKind[] = ['spruce', 'pine', 'fir', 'birch', 'oak', 'spruce', 'pine', 'oldOak', 'birch', 'fir'];

interface Plant {
  x: number;
  z: number;
  scale: number;
  yaw: number;
  light: number;
}

export interface WoodlandLayout {
  plants: Record<WoodlandPlant, Plant[]>;
  shadeAt(x: number, z: number): number;
}

export function buildWoodlandLayout(valley: ValleyMetrics): WoodlandLayout {
  const { fenceHalf, windmillX, windmillZ, barnX, barnZ } = valley;
  const plants: WoodlandLayout['plants'] = { pine: [], birch: [], fir: [], oak: [], spruce: [], oldOak: [], shrub: [], hazel: [], bramble: [], fern: [] };
  const shades: { x: number; z: number; inverseRadiusSquared: number }[] = [];

  const treeSpacing = 4.05;
  const extent = Math.floor((fenceHalf + 32) / treeSpacing);
  for (let row = -extent; row <= extent; row++) {
    for (let col = -extent; col <= extent; col++) {
      const x = (col + (hash2D(col - 0.7, row) - 0.5) * 0.77) * treeSpacing;
      const z = (row + (hash2D(row + 5.7, col) - 0.5) * 0.77) * treeSpacing;
      const rear = z < -fenceHalf - 3.2;
      const west = x < -fenceHalf - 5.1;
      const acrossStream = x > fenceHalf + 9.1 && z < fenceHalf * 0.36;
      const gap = Math.max(Math.abs(x), Math.abs(z)) - fenceHalf;
      // Draw a continuous forest around the valley. The approach has a deeper clearing for the default camera.
      const verge = rear || west || acrossStream ? 4.8 : z > fenceHalf && x < 0 ? 9.9 : 13.7;
      if (gap < verge || gap > 32 || clearanceAt(x, z, valley) < 1.15) continue;
      if (Math.hypot(x - windmillX, z - windmillZ) < 3.45 || Math.hypot(x - barnX - 0.8, z - barnZ) < 4.5) continue;
      const grove = 0.5 + 0.5 * Math.sin(x * 0.23 + z * 0.12) * Math.cos(z * 0.22);
      if (hash2D(col + 1.55, row - 7) > 0.63 + grove * 0.29) continue;

      const pick = hash2D(row + 23.8, col - 12.3);
      const kind = TREE_WEIGHTS[Math.floor(pick * TREE_WEIGHTS.length)];
      const age = hash2D(row + 1.31, col + 15.6);
      const [min, max] = HEIGHT_RANGE[kind];
      const height = min + age * (max - min);
      if (plants[kind].length >= PLANT_CAPACITY[kind]) continue;
      plants[kind].push({ x, z, scale: height / TREE_HEIGHT[kind], yaw: age * Math.PI * 2, light: 0.74 + grove * 0.26 });
      const radius = height * (kind === 'oldOak' || kind === 'oak' ? 0.66 : 0.48);
      shades.push({ x: x - height * 0.32, z: z - height * 0.27, inverseRadiusSquared: 1 / (radius * radius) });
    }
  }

  const shadeAt = (x: number, z: number): number => {
    let light = 1;
    for (const patch of shades) {
      const dz = z - patch.z;
      if (Math.abs(dz) > 5.5) continue;
      const dx = x - patch.x;
      const d = (dx * dx + dz * dz) * patch.inverseRadiusSquared;
      if (d < 1) light = Math.min(light, 1 - 0.46 * (1 - d) ** 2);
    }
    return light;
  };

  const scrubSpacing = 2.05;
  const scrubExtent = Math.floor((fenceHalf + 19.3) / scrubSpacing);
  for (let row = -scrubExtent; row <= scrubExtent; row++) {
    for (let col = -scrubExtent; col <= scrubExtent; col++) {
      const x = (col + (hash2D(row + 32, col + 7) - 0.5) * 0.9) * scrubSpacing;
      const z = (row + (hash2D(col + 15, row - 16) - 0.5) * 0.9) * scrubSpacing;
      const gap = Math.max(Math.abs(x), Math.abs(z)) - fenceHalf;
      if (gap > 18 || clearanceAt(x, z, valley) < 0.53) continue;
      const shade = shadeAt(x, z);
      const seed = hash2D(row - 11.6, col + 29.6);
      const edge = 1 - smoothstep(0, 7, gap);
      if (seed > 0.13 + edge * 0.32 + (1 - shade) * 0.75) continue;
      const pick = hash2D(row + 1.1, col - 0.5);
      const kind = UNDERGROWTH_KINDS[Math.floor(pick * UNDERGROWTH_KINDS.length)];
      if (plants[kind].length >= PLANT_CAPACITY[kind]) continue;
      plants[kind].push({ x, z, scale: 0.55 + hash2D(col - 2.56, row - 11) * 0.74, yaw: seed * 31, light: 0.64 + shade * 0.36 });
    }
  }
  const vergeLength = fenceHalf + 18;
  for (const side of [-1, 1]) {
    for (let i = -10; i <= 10; i++) {
      const along = i * vergeLength / 10 + (hash2D(i, side) - 0.5) * 1.8;
      if (Math.abs(along) < 2.3) continue;
      const seed = hash2D(i + 8.3, side);
      const { x, z } = streamPoint(side * (3.17 + seed * 0.68), along, valley.streamX);
      if (clearanceAt(x, z, valley) < 0.3) continue;
      const kind = seed < 0.27 ? 'shrub' : 'fern';
      plants[kind].push({ x, z, scale: 0.48 + seed * 0.70, yaw: seed * 19, light: 0.72 + shadeAt(x, z) * 0.28 });
    }
  }
  return { plants, shadeAt };
}

export function meadowLight(x: number, z: number, light: number): number {
  const pools = 0.5 + 0.5 * Math.sin(x * 0.30 + z * 0.16) * Math.cos(z * 0.21);
  return (0.90 + pools * 0.15) * light;
}
