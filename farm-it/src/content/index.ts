// farm-it's 3D content as Zorza data: every mesh, material and texture the farm scene draws, with a name registry,
// the morph targets that replace three's non-uniform instance scales, and what Zorza's records cannot say (per-
// material environment intensity, fog, shadow flags, run-time recolouring) for the scene to apply.
//
//   buildFarmGeometryContent(worldSize)   meshes + materials + registry, synchronous, no DOM (Node, tests)
//   buildFarmContent(worldSize)            the same plus the textures (browser: draws the canvases)
//
// The floating island and the farm bed depend on the world size.

import type { MaterialDesc, MeshDesc, TextureDesc } from 'zorzajs';
import type { TextureCanvases } from '../scene/textureSources.ts';
import { buildFarmMeshes, type ContentMesh } from './catalogue.ts';
import { encodeMesh } from './encode.ts';
import { COLOR_TEXTURES, MaterialTable, NORMAL_TEXTURES, type MaterialInfo, type MaterialOptions } from './materials.ts';
import { createTextureDescs } from './texture-descs.ts';
import { describeProceduralTextures, type ProceduralTextureSet } from './textures.ts';
import type * as THREE from './three-shim.ts';

export { cropStretchWeight, CROP_STRETCH_RANGES, railStretchWeight, RAIL_STRETCH_RANGE, barnSquash, BARN_SQUASH_RANGE, haloStretchWeight, HALO_STRETCH_RANGE } from './morph-ranges.ts';
export { terrainHeightAt, worldSizeMetrics, fenceSegments, hash2D, smoothstep, TILE_STEP, TILE_SIZE, TILE_TOP_Y } from './scene-meshes.ts';
export type { MaterialInfo } from './materials.ts';
export type { ContentMesh } from './catalogue.ts';

export interface MeshInfo {
  readonly index: number;
  readonly castShadows: boolean;
  readonly receiveShadows: boolean;
  readonly space: string;
  readonly morphTargets: readonly { name: string; range: readonly [number, number] }[];
  /** Default material name of each submesh. */
  readonly submeshMaterials: readonly string[];
}

export interface FarmGeometryContent {
  readonly worldSize: number;
  readonly meshes: MeshDesc[];
  readonly materials: MaterialDesc[];
  readonly meshInfo: Record<string, MeshInfo>;
  readonly materialInfo: readonly MaterialInfo[];
  /** Name → index. */
  readonly registry: {
    readonly mesh: Readonly<Record<string, number>>;
    readonly material: Readonly<Record<string, number>>;
    readonly texture: Readonly<Record<string, number>>;
  };
  /** Eye material per drone accent colour (hex → material index), and the Power one. */
  readonly eyeMaterial: Readonly<Record<number, number>> & { power: number };
  /** The content meshes before encoding (float streams), for tools and the parity harness. */
  readonly source: { meshes: ContentMesh[] };
}

/** Material options the scene relies on, by base material name. */
function materialOptions(base: string): Partial<MaterialOptions> {
  switch (base) {
    case 'fx.flyingRes': case 'fx.flyingTrail': case 'fx.particle':
      return { runtime: 'tint rgb = the instance colour (setColorAt)' };
    default:
      return {};
  }
}

function buildFrom(worldSize: number, textures: ProceduralTextureSet): FarmGeometryContent {
  const built = buildFarmMeshes(worldSize, textures);
  const table = new MaterialTable();
  const names = built.materialNames;
  const nameFor = (m: THREE.Material, meshName: string): string => {
    const base = names.get(m);
    if (!base) throw new Error(`unnamed material on ${meshName}`);
    const bumped = m.type === 'MeshStandardMaterial' && !!(m as THREE.MeshStandardMaterial).bumpMap;
    return bumped ? `${base}@${meshName}` : base;
  };
  const addMat = (m: THREE.Material, meshName: string, uvPerMetre: number): number => {
    const base = names.get(m) as string;
    return table.add(m, { name: nameFor(m, meshName), uvPerMetre, ...materialOptions(base) });
  };

  const meshes: MeshDesc[] = [];
  const meshInfo: Record<string, MeshInfo> = {};
  const meshIndex: Record<string, number> = {};
  let tileDensity = 0;
  for (const cm of built.meshes) {
    const desc = encodeMesh(cm, {
      materialIndex: (m, mesh, uvPerMetre) => {
        if (mesh.name === 'tile') tileDensity = uvPerMetre;
        return addMat(m, mesh.name, uvPerMetre);
      },
    });
    meshIndex[cm.name] = meshes.length;
    meshInfo[cm.name] = {
      index: meshes.length,
      castShadows: cm.castShadows,
      receiveShadows: cm.receiveShadows,
      space: cm.space,
      morphTargets: cm.morph.map(t => ({ name: t.name, range: t.range })),
      submeshMaterials: cm.geometry.groups.map(g => nameFor(cm.materials[g.materialIndex], cm.name)),
    };
    meshes.push(desc);
  }

  // Materials that only overrides use: the other two tile grounds and the eye per accent and on Power.
  const s = built.shared;
  const tile = built.meshes.find(m => m.name === 'tile') as ContentMesh;
  addMat(s.soilDryTile, tile.name, tileDensity);
  addMat(s.soilWetTile, tile.name, tileDensity);
  const eyeMaterial: Record<number, number> & { power: number } = { power: 0 };
  for (const e of built.eyeMaterials) {
    eyeMaterial[e.accentHex] = table.add(e.material, { name: e.name, runtime: 'eye of a drone with this accent (spawn materials override of drone.eye)' });
  }
  eyeMaterial.power = table.add(built.eyePowerMaterial, { name: 'drone.eye.power', runtime: 'eye of every drone while Power > 0' });

  const material: Record<string, number> = {};
  for (const n of table.names()) material[n] = table.index(n);
  const texture: Record<string, number> = {};
  COLOR_TEXTURES.forEach((n, i) => { texture[n] = i; });
  NORMAL_TEXTURES.forEach((n, i) => { texture[`${n}.normal`] = COLOR_TEXTURES.length + i; });

  return {
    worldSize,
    meshes,
    materials: table.descs,
    meshInfo,
    materialInfo: table.info,
    registry: { mesh: meshIndex, material, texture },
    eyeMaterial,
    source: { meshes: built.meshes },
  };
}

/** Meshes, materials and registry for a world size, without textures (no DOM needed). */
export function buildFarmGeometryContent(worldSize: number): FarmGeometryContent {
  return buildFrom(worldSize, describeProceduralTextures(8));
}

export interface FarmContent extends FarmGeometryContent {
  readonly textures: TextureDesc[];
  /** The drawn canvases' texture records (for tools that compare them with three's). */
  readonly textureSet: ProceduralTextureSet;
}

/** Encodes the loaded textures already shared with the WebGL scene. */
export async function buildFarmContent(worldSize: number, canvases: TextureCanvases): Promise<FarmContent> {
  const textureSet = describeProceduralTextures(8);
  const content = buildFrom(worldSize, textureSet);
  const textures = await createTextureDescs(canvases);
  return { ...content, textures, textureSet };
}
