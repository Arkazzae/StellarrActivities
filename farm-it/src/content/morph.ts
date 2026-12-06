// Morph targets that stand in for the non-uniform scales the three.js scene puts on instances (Zorza instances
// take a uniform scale only). Each target is linear in its weight, so one target reproduces one stretch axis
// exactly, positions and normals both:
//
//   stretch along y by s = 1 + w:      p' = p + w·(0, y, 0)            n' ∝ n + w·(nx, 0, nz)
//   stretch along x by s = 1 + w:      p' = p + w·(x, 0, 0)            n' ∝ n + w·(0, ny, nz)
//   stretch x and z about (cx, cz):    p' = p + w·(x − cx, 0, z − cz)  n' ∝ n + w·(0, ny, 0)
//
// (the normal of a surface scaled by diag(s) is diag(1/s)·n, which is proportional to the expressions above). Two
// targets that touch different components (a y stretch and an xz stretch) add up to the exact combined scale, which
// the silo halo uses. A non-uniform instance scale (sx, sy, sx) becomes uniform scale sx and weight sy/sx − 1.

import type { MorphDesc } from 'zorzajs';
import type { BufferGeometry } from '../geometry/index.ts';

export interface MorphTargetSpec {
  readonly name: string;
  /** Position delta per vertex (xyz), at weight 1. */
  readonly dp: Float32Array;
  /** Normal delta per vertex (xyz), at weight 1; the shader renormalises. */
  readonly dn: Float32Array;
  /** The weights the game can give it: bounds are sized for every weight in [min, max]. */
  readonly range: readonly [number, number];
  /** Default weight (the undeformed shape: 0). */
  readonly defaultWeight: number;
}

function targetFrom(
  name: string,
  geo: BufferGeometry,
  range: readonly [number, number],
  fn: (p: number[], n: number[], dp: number[], dn: number[]) => void,
): MorphTargetSpec {
  const pos = geo.attributes.position;
  const nrm = geo.attributes.normal;
  const n = pos.count;
  const dp = new Float32Array(n * 3);
  const dn = new Float32Array(n * 3);
  const p = [0, 0, 0], q = [0, 0, 0], a = [0, 0, 0], b = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    p[0] = pos.getX(i); p[1] = pos.getY(i); p[2] = pos.getZ(i);
    q[0] = nrm.getX(i); q[1] = nrm.getY(i); q[2] = nrm.getZ(i);
    a[0] = a[1] = a[2] = 0; b[0] = b[1] = b[2] = 0;
    fn(p, q, a, b);
    dp[i * 3] = a[0]; dp[i * 3 + 1] = a[1]; dp[i * 3 + 2] = a[2];
    dn[i * 3] = b[0]; dn[i * 3 + 1] = b[1]; dn[i * 3 + 2] = b[2];
  }
  return { name, dp, dn, range: [range[0], range[1]], defaultWeight: 0 };
}

/** Stretch along y by 1 + w (about y = 0). */
export function yStretchTarget(geo: BufferGeometry, range: readonly [number, number], name = 'stretchY'): MorphTargetSpec {
  return targetFrom(name, geo, range, (p, n, dp, dn) => { dp[1] = p[1]; dn[0] = n[0]; dn[2] = n[2]; });
}

/** Stretch along x by 1 + w (about x = 0). */
export function xStretchTarget(geo: BufferGeometry, range: readonly [number, number], name = 'stretchX'): MorphTargetSpec {
  return targetFrom(name, geo, range, (p, n, dp, dn) => { dp[0] = p[0]; dn[1] = n[1]; dn[2] = n[2]; });
}

/** Stretch along x and z by 1 + w about the vertical line through (cx, cz). */
export function xzStretchTarget(
  geo: BufferGeometry, cx: number, cz: number, range: readonly [number, number], name = 'stretchXZ',
): MorphTargetSpec {
  return targetFrom(name, geo, range, (p, n, dp, dn) => { dp[0] = p[0] - cx; dp[2] = p[2] - cz; dn[1] = n[1]; });
}

/** Float position of vertex i under the given weights (one per target): the shape the GPU draws, unquantised. */
export function morphedPosition(base: ArrayLike<number>, targets: readonly MorphTargetSpec[], weights: ArrayLike<number>, i: number, out: number[]): number[] {
  out[0] = base[i * 3]; out[1] = base[i * 3 + 1]; out[2] = base[i * 3 + 2];
  for (let t = 0; t < targets.length; t++) {
    const w = weights[t];
    out[0] += w * targets[t].dp[i * 3]; out[1] += w * targets[t].dp[i * 3 + 1]; out[2] += w * targets[t].dp[i * 3 + 2];
  }
  return out;
}

/** Unit normal of vertex i under the given weights (as the shader renormalises it). */
export function morphedNormal(base: ArrayLike<number>, targets: readonly MorphTargetSpec[], weights: ArrayLike<number>, i: number, out: number[]): number[] {
  out[0] = base[i * 3]; out[1] = base[i * 3 + 1]; out[2] = base[i * 3 + 2];
  for (let t = 0; t < targets.length; t++) {
    const w = weights[t];
    out[0] += w * targets[t].dn[i * 3]; out[1] += w * targets[t].dn[i * 3 + 1]; out[2] += w * targets[t].dn[i * 3 + 2];
  }
  const l = Math.hypot(out[0], out[1], out[2]) || 1;
  out[0] /= l; out[1] /= l; out[2] /= l;
  return out;
}

const SNORM16_MAX = 32767;

/**
 * Packs targets in Zorza's layout (MorphDesc, attributes 2: per target and vertex three u32 words holding snorm16
 * px py pz nx ny nz, each over its target's largest component; see zorzajs src/asset/pack-format.ts MORPH_WORDS),
 * and returns the box every weight combination inside the ranges can reach (corners of the range box: every
 * coordinate is linear in each weight).
 */
export function packMorph(
  positions: Float32Array, targets: readonly MorphTargetSpec[],
): { morph: MorphDesc; boundsMin: number[]; boundsMax: number[] } {
  const count = positions.length / 3;
  const deltas = new Int16Array(targets.length * count * 6);
  const scales: number[] = [];
  targets.forEach((t, k) => {
    let sp = 0, sn = 0;
    for (let i = 0; i < count * 3; i++) {
      sp = Math.max(sp, Math.abs(t.dp[i]));
      sn = Math.max(sn, Math.abs(t.dn[i]));
    }
    sp = Math.fround(sp); sn = Math.fround(sn);
    scales.push(sp, sn, 0);
    const q = (v: number, s: number): number => (s > 0 ? Math.round(Math.max(-1, Math.min(1, v / s)) * SNORM16_MAX) : 0);
    for (let v = 0; v < count; v++) {
      const o = (k * count + v) * 6;
      for (let c = 0; c < 3; c++) {
        deltas[o + c] = q(t.dp[v * 3 + c], sp);
        deltas[o + 3 + c] = q(t.dn[v * 3 + c], sn);
      }
    }
  });
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let v = 0; v < count; v++) {
    for (let c = 0; c < 3; c++) {
      let a = positions[v * 3 + c], b = a;
      for (const t of targets) {
        const d = t.dp[v * 3 + c];
        const e0 = d * t.range[0], e1 = d * t.range[1];
        a += Math.min(e0, e1, 0 * d);
        b += Math.max(e0, e1, 0 * d);
      }
      if (a < lo[c]) lo[c] = a;
      if (b > hi[c]) hi[c] = b;
    }
  }
  return {
    morph: {
      targetCount: targets.length,
      attributes: 2,
      deltas: new Uint8Array(deltas.buffer),
      scales,
      weights: targets.map(t => t.defaultWeight),
    },
    boundsMin: lo,
    boundsMax: hi,
  };
}

/** Decodes packed deltas back to floats (what the vertex shader reads): for the quantisation column of the report. */
export function unpackMorph(morph: MorphDesc, count: number): { dp: Float32Array; dn: Float32Array }[] {
  const d = new Int16Array(morph.deltas.buffer, morph.deltas.byteOffset, morph.deltas.byteLength / 2);
  const out: { dp: Float32Array; dn: Float32Array }[] = [];
  for (let t = 0; t < morph.targetCount; t++) {
    const sp = morph.scales[t * 3], sn = morph.scales[t * 3 + 1];
    const dp = new Float32Array(count * 3), dn = new Float32Array(count * 3);
    for (let v = 0; v < count; v++) {
      const o = (t * count + v) * 6;
      for (let c = 0; c < 3; c++) {
        dp[v * 3 + c] = Math.max(d[o + c] / SNORM16_MAX, -1) * sp;
        dn[v * 3 + c] = Math.max(d[o + 3 + c] / SNORM16_MAX, -1) * sn;
      }
    }
    out.push({ dp, dn });
  }
  return out;
}
