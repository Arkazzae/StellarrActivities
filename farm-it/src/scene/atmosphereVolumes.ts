import { smoothstep } from './valleyLayout.ts';

export const VOLUME_AXES = [0, 1, 2] as const;
export type VolumeAxis = typeof VOLUME_AXES[number];
export const VOLUME_SIDES = [-1, 1] as const;
export type VolumeSide = typeof VOLUME_SIDES[number];
export type AtmosphereVolume = 'cloud' | 'mist';
export const VOLUME_TYPES = ['cloud', 'mist'] as const;
export const VOLUME_BOUNDS = { cloud: [2.65, 1.48, 1.85], mist: [53, 7, 53] } as const;

const RES = 52;
const SLICES = 24;
const TILE = RES + 4;
const ATLAS_COLUMNS = 8;
const ATLAS_WIDTH = TILE * ATLAS_COLUMNS;
const ATLAS_HEIGHT = TILE * Math.ceil(3 * SLICES / ATLAS_COLUMNS);

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const random = (x: number, y: number, z: number): number => {
  let bits = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1274126177);
  bits = Math.imul(bits ^ (bits >>> 13), 1274126177);
  return ((bits ^ (bits >>> 16)) >>> 0) / 4294967296;
};

function noise(x: number, y: number, z: number): number {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const k = Math.floor(z);
  const u = smoothstep(0, 1, x - i);
  const v = smoothstep(0, 1, y - j);
  const w = smoothstep(0, 1, z - k);
  return mix(
    mix(mix(random(i, j, k), random(i + 1, j, k), u), mix(random(i, j + 1, k), random(i + 1, j + 1, k), u), v),
    mix(mix(random(i, j, k + 1), random(i + 1, j, k + 1), u), mix(random(i, j + 1, k + 1), random(i + 1, j + 1, k + 1), u), v),
    w,
  );
}

const puffs = [
  [-0.71, -0.08, 0.23, .29, .41, .40], [-0.43, 0.07, 0.13, .41, .51, .50],
  [0.02, 0.10, 0.05, .56, .61, .57], [0.41, -.02, .10, .45, .43, .47],
  [0.70, -.13, -.15, .31, .33, .38], [-0.29, .39, -.22, .39, .46, .40],
  [0.24, .45, -.23, .35, .43, .40], [0.02, -.25, -.32, .59, .31, .40],
];

function cloudDensity(x: number, y: number, z: number): number {
  let mass = 0;
  for (const [cx, cy, cz, rx, ry, rz] of puffs) {
    const distance = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 + ((z - cz) / rz) ** 2;
    mass += Math.exp(-3.2 * distance);
  }
  const detail = (noise(x * 5 + 6, y * 5, z * 5) - 0.5) * 0.16
    + (noise(x * 13, y * 13 + 19, z * 13) - 0.5) * 0.076;
  return smoothstep(.16, .69, mass + detail) * (1 - smoothstep(.83, .99, Math.max(Math.abs(x), Math.abs(y), Math.abs(z))));
}

function mistDensity(x: number, y: number, z: number): number {
  const radius = Math.hypot(x, z);
  const blanket = (1 - smoothstep(.53, .99, radius)) * (1 - smoothstep(.10, .98, Math.abs(y + .18)));
  const swirls = noise(x * 7 - y * .16, y * 1.65 + 5, z * 6 + y * .26) * .52 + noise(x * 14, y * 3.2, z * 11) * .22;
  return blanket * (0.22 + swirls * .68);
}

function atlasTile(axis: VolumeAxis, layer: number) {
  const id = axis * SLICES + layer;
  return [(id % ATLAS_COLUMNS) * TILE, Math.floor(id / ATLAS_COLUMNS) * TILE];
}

/** Generate 3 orthogonal stacks from the same lit 3D density field. No image assets or noise textures. */
export function paintAtmosphereVolume(canvas: HTMLCanvasElement, type: AtmosphereVolume): void {
  canvas.width = ATLAS_WIDTH;
  canvas.height = ATLAS_HEIGHT;
  const ctx = canvas.getContext('2d')!;
  const image = ctx.createImageData(ATLAS_WIDTH, ATLAS_HEIGHT);
  const density = type === 'cloud' ? cloudDensity : mistDensity;
  const grid = new Float32Array(RES ** 3);
  const sample = (i: number) => i / (RES - 1) * 2 - 1;
  const index = (x: number, y: number, z: number) => (z * RES + y) * RES + x;
  for (let z = 0; z < RES; z++) for (let y = 0; y < RES; y++) for (let x = 0; x < RES; x++) {
    grid[index(x, y, z)] = density(sample(x), sample(y), sample(z));
  }
  const lit = new Float32Array(grid.length);
  for (let z = 0; z < RES; z++) for (let y = 0; y < RES; y++) for (let x = 0; x < RES; x++) {
    let lightDepth = 0;
    for (let step = 1; step <= 7 && y + step * 3 < RES; step++) {
      lightDepth += grid[index(Math.min(RES - 1, x + step * 2), y + step * 3, Math.min(RES - 1, z + step))];
    }
    lit[index(x, y, z)] = Math.exp(-lightDepth * (type === 'cloud' ? .47 : .28));
  }
  const position = [0, 0, 0];
  const colorShadow = type === 'cloud' ? [69, 84, 125] : [44, 58, 103];
  const colorLight = type === 'cloud' ? [218, 228, 255] : [126, 158, 221];
  for (const axis of VOLUME_AXES) {
    const right = (axis + 1) % 3;
    const up = (axis + 2) % 3;
    for (let layer = 0; layer < SLICES; layer++) {
      const [tx, ty] = atlasTile(axis, layer);
      position[axis] = Math.round((layer + .5) / SLICES * (RES - 1));
      for (let v = 0; v < RES; v++) {
        position[up] = v;
        for (let u = 0; u < RES; u++) {
          position[right] = u;
          const voxel = index(position[0], position[1], position[2]);
          const alpha = 1 - Math.exp(-grid[voxel] * (type === 'cloud' ? .30 : .105));
          const pixel = ((ty + 2 + RES - 1 - v) * ATLAS_WIDTH + tx + 2 + u) * 4;
          const light = lit[voxel];
          for (let channel = 0; channel < 3; channel++) {
            image.data[pixel + channel] = Math.round(mix(colorShadow[channel], colorLight[channel], light));
          }
          image.data[pixel + 3] = Math.round(alpha * 255);
        }
      }
    }
  }
  ctx.putImageData(image, 0, 0);
}

/** Slice order is back to front for the selected camera octant. */
export function atmosphereVolumeSurface(type: AtmosphereVolume, axis: VolumeAxis, side: VolumeSide) {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let slice = 0; slice < SLICES; slice++) {
    const layer = side > 0 ? slice : SLICES - 1 - slice;
    const [tx, ty] = atlasTile(axis, layer);
    const index = positions.length / 3;
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const vertex = [0, 0, 0];
      vertex[axis] = (layer + .5) / SLICES * 2 - 1;
      vertex[(axis + 1) % 3] = x;
      vertex[(axis + 2) % 3] = y;
      positions.push(...vertex.map((coordinate, i) => coordinate * VOLUME_BOUNDS[type][i]));
      uvs.push(
        (tx + 2.5 + (x + 1) * .5 * (RES - 1)) / ATLAS_WIDTH,
        1 - (ty + 2.5 + (1 - y) * .5 * (RES - 1)) / ATLAS_HEIGHT,
      );
    }
    indices.push(index, index + 1, index + 2, index, index + 2, index + 3);
  }
  return { positions, uvs, indices };
}

export function volumeView(x: number, y: number, z: number): number {
  const lengths = [x, y, z];
  let axis = 0;
  if (Math.abs(lengths[1]) > Math.abs(lengths[axis])) axis = 1;
  if (Math.abs(lengths[2]) > Math.abs(lengths[axis])) axis = 2;
  return axis * 2 + (lengths[axis] >= 0 ? 1 : 0);
}
