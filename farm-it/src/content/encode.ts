// Content mesh (float streams) → Zorza MeshDesc in the static vertex layout (ARCHITECTURE §5): positions and uv0
// quantised (unorm16) to the mesh's box and UV range, octahedral normal and tangent (snorm16), vertex colours in
// bytes 20–23 as linear unorm8, morph deltas as snorm16 pairs, indices uint16 or uint32.

import { buildMesh, type MeshDesc } from 'zorzajs';
import type { ContentMesh } from './catalogue.ts';
import { packMorph } from './morph.ts';
import { computeTangents } from './tangents.ts';
import type * as THREE from './three-shim.ts';

/** Float streams of a content mesh as Zorza draws them: index (triangles, winding applied), and the attributes. */
export interface MeshStreams {
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  /** Linear RGB or RGBA per vertex, or null. */
  colors: Float32Array | null;
  indices: Uint32Array;
}

export function streamsOf(cm: ContentMesh): MeshStreams {
  const g = cm.geometry;
  const n = g.attributes.position.count;
  const positions = Float32Array.from(g.attributes.position.array);
  const normals = Float32Array.from(g.attributes.normal.array);
  // Degenerate triangles in a few procedural crops leave unused normals at zero.
  for (let i = 0; i < normals.length; i += 3) {
    if (Math.hypot(normals[i], normals[i + 1], normals[i + 2]) < 1e-9) normals[i + 1] = 1;
  }
  const uvs = g.attributes.uv ? Float32Array.from(g.attributes.uv.array) : new Float32Array(n * 2);
  const colors = cm.vertexColors && g.attributes.color ? Float32Array.from(g.attributes.color.array) : null;
  const indices = new Uint32Array(g.index ? g.index.count : n);
  for (let i = 0; i < indices.length; i++) indices[i] = g.index ? g.index.getX(i) : i;
  if (cm.flipWinding) {
    for (let i = 0; i + 2 < indices.length; i += 3) {
      const t = indices[i + 1];
      indices[i + 1] = indices[i + 2];
      indices[i + 2] = t;
    }
    for (let i = 0; i < normals.length; i++) normals[i] = -normals[i];
  }
  return { positions, normals, uvs, colors, indices };
}

/** uv0 units per metre of surface over triangles [first, first + count) (area weighted): sqrt(Σ uv area / Σ area). */
export function uvDensity(s: MeshStreams, first: number, count: number): number {
  let aw = 0, au = 0;
  const P = s.positions, U = s.uvs, I = s.indices;
  for (let i = first; i + 2 < first + count; i += 3) {
    const a = I[i], b = I[i + 1], c = I[i + 2];
    const e1x = P[b * 3] - P[a * 3], e1y = P[b * 3 + 1] - P[a * 3 + 1], e1z = P[b * 3 + 2] - P[a * 3 + 2];
    const e2x = P[c * 3] - P[a * 3], e2y = P[c * 3 + 1] - P[a * 3 + 1], e2z = P[c * 3 + 2] - P[a * 3 + 2];
    aw += 0.5 * Math.hypot(e1y * e2z - e1z * e2y, e1z * e2x - e1x * e2z, e1x * e2y - e1y * e2x);
    au += 0.5 * Math.abs((U[b * 2] - U[a * 2]) * (U[c * 2 + 1] - U[a * 2 + 1]) - (U[c * 2] - U[a * 2]) * (U[b * 2 + 1] - U[a * 2 + 1]));
  }
  return aw > 0 ? Math.sqrt(au / aw) : 0;
}

export interface EncodeContext {
  /** Zorza material index for a three material record drawn on submesh `group` of `mesh`. */
  materialIndex(material: THREE.Material, mesh: ContentMesh, uvPerMetre: number): number;
}

export function encodeMesh(cm: ContentMesh, ctx: EncodeContext): MeshDesc {
  const s = streamsOf(cm);
  const n = s.positions.length / 3;
  const needsTangents = cm.materials.some(m => m.type === 'MeshStandardMaterial' && (m as THREE.MeshStandardMaterial).bumpMap);
  const tangents = needsTangents ? computeTangents(s.positions, s.normals, s.uvs, s.indices) : defaultTangents(s.normals);
  const colors = s.colors ? new Float32Array(n * 4) : undefined;
  if (colors && s.colors) {
    const components = s.colors.length / n;
    for (let v = 0; v < n; v++) {
      colors.set(s.colors.subarray(v * components, (v + 1) * components), v * 4);
      if (components === 3) colors[v * 4 + 3] = 1;
    }
  }
  const submeshes = cm.geometry.groups.map(gr => ({
    firstIndex: gr.start,
    indexCount: gr.count,
    material: ctx.materialIndex(cm.materials[gr.materialIndex], cm, uvDensity(s, gr.start, gr.count)),
  }));
  let morphPart: Pick<MeshDesc, 'morph' | 'boundsMin' | 'boundsMax'> = {};
  if (cm.morph.length > 0) {
    if (cm.flipWinding) throw new Error(`${cm.name}: morph targets on a flipped mesh are not supported`);
    const packed = packMorph(s.positions, cm.morph);
    morphPart = { morph: packed.morph, boundsMin: packed.boundsMin, boundsMax: packed.boundsMax };
  }
  const mesh = buildMesh({
    name: cm.name,
    positions: s.positions,
    normals: s.normals,
    uvs: s.uvs,
    colors,
    tangents,
    indices: s.indices,
    wideIndices: true,
    submeshes,
  });
  return { ...mesh, ...morphPart };
}

/** Any unit tangent perpendicular to each normal (meshes without a normal map never read it). */
function defaultTangents(normals: Float32Array): Float32Array {
  const n = normals.length / 3;
  const out = new Float32Array(n * 4);
  for (let v = 0; v < n; v++) {
    const nx = normals[v * 3], ny = normals[v * 3 + 1], nz = normals[v * 3 + 2];
    let tx: number, ty: number, tz: number;
    if (Math.abs(nx) < 0.9) { tx = 0; ty = nz; tz = -ny; } else { tx = -nz; ty = 0; tz = nx; }
    const l = Math.hypot(tx, ty, tz) || 1;
    out[v * 4] = tx / l; out[v * 4 + 1] = ty / l; out[v * 4 + 2] = tz / l; out[v * 4 + 3] = 1;
  }
  return out;
}
