// Baking three-style object trees into Zorza meshes.
//
// A rigid subtree of the three.js scene (a landmark, the drone body, a hat) becomes one mesh: every Mesh under it
// is baked into the subtree's space with three's own arithmetic (matrix chain = product of the local
// compose(position, quaternion, scale) matrices, then BufferGeometry.applyMatrix4, which transforms normals with
// the normal matrix and renormalises them, exactly what three's renderer does per vertex), and the baked parts are
// merged with one submesh per material.
//
// Merge rule (the parity harness applies the same rule with three.js itself):
//   1. parts are taken in depth-first order of the tree (three's traverse order), invisible ones included;
//   2. they are ordered stably by their material's first appearance, so each material is one contiguous submesh;
//   3. a part without an index gets the identity index 0…n−1 (three's polyhedra are not indexed), so indexed and
//      non-indexed parts merge into one indexed mesh without duplicating vertices;
//   4. attributes kept: position, normal, uv (and color when every part has it);
//   5. mergeGeometries(parts, true), then consecutive groups of one material are joined.

import * as THREE from './three-shim.ts';

export interface BakedPart {
  readonly mesh: THREE.Mesh;
  readonly geometry: THREE.BufferGeometry;
  readonly material: THREE.Material;
}

/** The product of the local matrices from `space` (exclusive) down to `obj` (inclusive). */
export function matrixInSpace(obj: THREE.Object3D, space: THREE.Object3D): THREE.Matrix4 {
  const chain: THREE.Object3D[] = [];
  let o: THREE.Object3D | null = obj;
  while (o && o !== space) {
    chain.push(o);
    o = o.parent;
  }
  if (o !== space) throw new Error('matrixInSpace: object is not under the given space');
  const m = new THREE.Matrix4();
  for (let i = chain.length - 1; i >= 0; i--) {
    chain[i].updateMatrix();
    m.multiply(chain[i].matrix);
  }
  return m;
}

/** Every Mesh under `root` (depth first, root included), minus the excluded subtrees. */
export function meshesUnder(root: THREE.Object3D, exclude: ReadonlySet<THREE.Object3D> = new Set()): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  const walk = (o: THREE.Object3D): void => {
    if (exclude.has(o)) return;
    if ((o as THREE.Mesh).isMesh) out.push(o as THREE.Mesh);
    for (const c of o.children) walk(c);
  };
  walk(root);
  return out;
}

/** Bakes each mesh's geometry into `space`. */
export function bakeInto(meshes: readonly THREE.Mesh[], space: THREE.Object3D): BakedPart[] {
  return meshes.map(mesh => ({
    mesh,
    geometry: mesh.geometry.clone().applyMatrix4(matrixInSpace(mesh, space)),
    material: mesh.material,
  }));
}

const KEEP = ['position', 'normal', 'uv', 'color'];

/** Merges baked parts by the rule above: one group (submesh) per material, materials in first-appearance order. */
export function mergeParts(parts: readonly BakedPart[]): { geometry: THREE.BufferGeometry; materials: THREE.Material[] } {
  if (parts.length === 0) throw new Error('mergeParts: nothing to merge');
  const materials: THREE.Material[] = [];
  for (const p of parts) if (!materials.includes(p.material)) materials.push(p.material);
  const ordered = [...parts].sort((a, b) => materials.indexOf(a.material) - materials.indexOf(b.material));
  const allColor = ordered.every(p => p.geometry.hasAttribute('color'));
  const geos = ordered.map(p => {
    const g = p.geometry;
    for (const key of Object.keys(g.attributes)) {
      if (!KEEP.includes(key) || (key === 'color' && !allColor)) g.deleteAttribute(key);
    }
    if (!g.index) {
      const n = g.attributes.position.count;
      const idx: number[] = new Array(n);
      for (let i = 0; i < n; i++) idx[i] = i;
      g.setIndex(idx);
    }
    return g;
  });
  const merged = THREE.mergeGeometries(geos, true);
  if (!merged) throw new Error('mergeParts: mergeGeometries failed');
  const groups = merged.groups.slice();
  merged.clearGroups();
  for (let i = 0; i < groups.length; i++) {
    const mi = materials.indexOf(ordered[i].material);
    const last = merged.groups[merged.groups.length - 1];
    if (last && last.materialIndex === mi && last.start + last.count === groups[i].start) {
      last.count += groups[i].count;
    } else {
      merged.addGroup(groups[i].start, groups[i].count, mi);
    }
  }
  return { geometry: merged, materials };
}

/** A single mesh baked into `space` (its own local matrix applied when space is its parent). */
export function bakeSingle(mesh: THREE.Mesh, space: THREE.Object3D): THREE.BufferGeometry {
  return mesh.geometry.clone().applyMatrix4(matrixInSpace(mesh, space));
}

/** Face normals for a non-indexed geometry (three's flatShading, which derives them per pixel). */
export function flatten(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.computeVertexNormals();
  return g;
}
