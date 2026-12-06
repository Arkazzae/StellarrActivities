// The non-uniform instance scales FarmScene3D writes, as uniform scale + morph weight, and the weight range each
// can reach. Phase 3 computes the same weights per frame with the *Weight functions; the ranges size the bounds.

import { fenceSegments } from './scene-meshes.ts';

// FarmScene3D.ts:139–142
function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * sy/sx − 1 of each crop part as a function of growth g (and the cactus height factor), FarmScene3D.ts:1191–1296.
 * sizeJitter and popMult multiply sx and sy alike, so they do not enter the weight.
 */
export const cropStretchWeight = {
  grass: (g: number): number => (0.34 + g * 0.68) / (0.86 + g * 0.16) - 1,
  wheat: (g: number): number => {
    const wg = smoothstep(0.55, 1.0, g);
    return ((0.34 + g * 0.68) * (0.55 + wg * 0.5)) / ((0.86 + g * 0.16) * (0.7 + wg * 0.34)) - 1;
  },
  tree: (g: number): number => (0.26 + g * 0.86) / (0.24 + g * 0.82) - 1,
  carrot: (g: number): number => (0.24 + g * 0.82) / (0.3 + g * 0.72) - 1,
  pumpkin: (g: number): number => {
    const progress = (g - 0.32) / 0.68;
    return (0.36 + progress * 0.72) / (0.36 + progress * 0.68) - 1;
  },
  /** hFactor = 0.68 + (clamp(measureValue, 0, 9) / 9)·0.62 */
  cactus: (g: number, hFactor: number): number => ((0.28 + g * 0.76) * hFactor) / (0.3 + g * 0.72) - 1,
};

function rangeOf(f: (g: number) => number, g0: number, g1: number): [number, number] {
  let lo = Infinity, hi = -Infinity;
  const steps = 20000;
  for (let i = 0; i <= steps; i++) {
    const w = f(g0 + ((g1 - g0) * i) / steps);
    if (w < lo) lo = w;
    if (w > hi) hi = w;
  }
  // Sampled at 5e-5 in g; the functions are smooth, so a 1e-6 margin covers the gaps between samples.
  return [lo - 1e-6, hi + 1e-6];
}

const union = (a: [number, number], b: [number, number]): [number, number] => [Math.min(a[0], b[0]), Math.max(a[1], b[1])];

/** Weight ranges of the crop stretch targets (wheat ears only exist above g = 0.55, as FarmScene3D draws them). */
export const CROP_STRETCH_RANGES = {
  grass: rangeOf(cropStretchWeight.grass, 0, 1),
  wheat: rangeOf(cropStretchWeight.wheat, 0.55, 1),
  tree: rangeOf(cropStretchWeight.tree, 0, 1),
  carrot: rangeOf(cropStretchWeight.carrot, 0, 1),
  pumpkin: rangeOf(cropStretchWeight.pumpkin, 0.32, 1),
  cactus: union(rangeOf(g => cropStretchWeight.cactus(g, 0.68), 0, 1), rangeOf(g => cropStretchWeight.cactus(g, 1.3), 0, 1)),
};

/** Fence rail stretch: scale (segLen, 1, 1) → weight segLen − 1 (FarmScene3D.ts:1066). */
export function railStretchWeight(worldSize: number): number {
  return fenceSegments(worldSize).segLen - 1;
}

/** Every world size the game allows (3…30), enumerated: segLen is not monotonic in the world size. */
export const RAIL_STRETCH_RANGE: [number, number] = (() => {
  let lo = Infinity, hi = -Infinity;
  for (let ws = 3; ws <= 30; ws++) {
    const w = railStretchWeight(ws);
    lo = Math.min(lo, w);
    hi = Math.max(hi, w);
  }
  return [lo - 1e-6, hi + 1e-6];
})();

/**
 * Barn squash (FarmScene3D.ts:1719): scale (1 − 0.015p, 1 + 0.042p, 1 − 0.015p), p = silo pulse in [0, 1]
 * → uniform scale 1 − 0.015p and y-stretch weight (1 + 0.042p)/(1 − 0.015p) − 1.
 */
export function barnSquash(p: number): { scale: number; weight: number } {
  return { scale: 1 - p * 0.015, weight: (1 + p * 0.042) / (1 - p * 0.015) - 1 };
}
export const BARN_SQUASH_RANGE: [number, number] = [0, barnSquash(1).weight + 1e-6];

/** Silo halo scale (haloSc, haloSc, 1) in its own frame (FarmScene3D.ts:1717–1718) → xz-stretch weight haloSc − 1 in barn space. */
export function haloStretchWeight(p: number): number {
  return p * 0.34;
}
export const HALO_STRETCH_RANGE: [number, number] = [0, 0.34 + 1e-6];
