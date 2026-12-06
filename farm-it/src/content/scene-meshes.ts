// Shared geometry adapters for the flying farm, crop grid, fence and effects.

import { floatingIslandSurface, islandDimensions } from '../scene/floatingIsland.ts';
import { fencePost, fenceRail } from '../scene/fenceAssets.ts';
import { skyboxSurface, starSurface } from '../scene/spaceSky.ts';
import { TILE_SIZE } from '../scene/valleyLayout.ts';
import * as THREE from './three-shim.ts';
import type { SharedMaterials } from './models.ts';
import type { ProceduralTextureSet } from './textures.ts';

export { hash2D, smoothstep, terrainHeightAt, TILE_STEP, TILE_SIZE, TILE_TOP_Y, worldSizeMetrics } from '../scene/valleyLayout.ts';

export function createSkyMeshes() {
  const mesh = (source: ReturnType<typeof skyboxSurface>, side: typeof THREE.BackSide | typeof THREE.DoubleSide) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(source.positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(source.colors, 3));
    geometry.setIndex(source.indices);
    geometry.computeVertexNormals();
    return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true, side, fog: false }));
  };
  return {
    sky: mesh(skyboxSurface(), THREE.BackSide),
    stars: mesh(starSurface(), THREE.DoubleSide),
  };
}

export function createIsland(textures: ProceduralTextureSet, worldSize: number) {
  const surface = floatingIslandSurface(worldSize);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(surface.positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(surface.colors, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(surface.uvs, 2));
  geometry.setIndex(surface.indices);
  geometry.addGroup(0, surface.turfIndexCount, 0);
  geometry.addGroup(surface.turfIndexCount, surface.indices.length - surface.turfIndexCount, 1);
  geometry.computeVertexNormals();
  const turf = new THREE.MeshStandardMaterial({
    map: textures.valleyGrassMap, vertexColors: true, roughness: 1, envMapIntensity: 0.13,
  });
  const cliff = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 1, envMapIntensity: 0.18,
  });
  return { geometry, turf, cliff };
}

/** Timber farm bed for one world size (FarmScene3D.ts:791–797, scaled at 868). */
export function createFarmBed(materials: SharedMaterials, worldSize: number): THREE.Mesh {
  const farmBedMesh = new THREE.Mesh(
    new THREE.BoxGeometry(1, 0.14, 1),
    materials.tileBorder,
  );
  farmBedMesh.position.y = 0.05;
  farmBedMesh.receiveShadow = true;
  const { bedSpan } = islandDimensions(worldSize);
  farmBedMesh.scale.set(bedSpan, 1, bedSpan);
  return farmBedMesh;
}

/** Tile slab geometry shared by the three ground materials (FarmScene3D.ts:800–803). */
export function createTileGeometry(): THREE.BufferGeometry {
  return new THREE.BoxGeometry(TILE_SIZE, 0.14, TILE_SIZE);
}

/** Meshy post and rail with the shared timber material. The rail's unit length is stretched per span. */
export function createFenceParts(materials: SharedMaterials) {
  const mesh = (surface: typeof fencePost) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(surface.positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(surface.normals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(surface.uvs, 2));
    geometry.setIndex(surface.indices);
    return new THREE.Mesh(geometry, materials.wood);
  };
  return {
    post: mesh(fencePost),
    rail: mesh(fenceRail),
  };
}

/** The fence's segment count and segment length for a world size (FarmScene3D.ts:1024–1025 with 1007). */
export function fenceSegments(worldSize: number): { segments: number; segLen: number } {
  const { fenceHalf, fenceSegments: segments } = islandDimensions(worldSize);
  const segLen = (fenceHalf * 2) / segments;
  return { segments, segLen };
}

export function createDroneContactShadow(materials: SharedMaterials): THREE.Mesh {
  const geometry = new THREE.PlaneGeometry(1.15, 1.15).rotateX(-Math.PI / 2);
  return new THREE.Mesh(geometry, materials.contactShadow);
}

/**
 * Pooled flying harvest resources, trail beads and particles. Their colours are per instance (setColorAt).
 */
export function createEffectMeshes(): {
  flyingRes: THREE.Mesh;
  flyingTrail: THREE.Mesh;
  particle: THREE.Mesh;
} {
  const resGeo = new THREE.DodecahedronGeometry(0.24, 0);
  const resMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0x4a3812,
    emissiveIntensity: 0.42,
    roughness: 0.2,
    metalness: 0.16,
  });
  const trailGeo = new THREE.SphereGeometry(0.115, 8, 6);
  const trailMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });
  const pGeo = new THREE.OctahedronGeometry(0.08, 0);
  const pMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.45,
    metalness: 0.05,
  });
  return {
    flyingRes: new THREE.Mesh(resGeo, resMat),
    flyingTrail: new THREE.Mesh(trailGeo, trailMat),
    particle: new THREE.Mesh(pGeo, pMat),
  };
}
