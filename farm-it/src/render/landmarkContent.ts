// Encode one decoded space model into Zorza records: the mesh through the public builder and the
// material plus its sRGB base-colour bitmap. GLB UVs have their origin at the top left, the same
// orientation Zorza's textures expect, so nothing flips here.

import { buildMesh, type MaterialDesc, type MeshDesc, type TextureDesc } from 'zorzajs';
import type { SpaceModel } from './assets.ts';

export interface LandmarkContent {
  mesh: MeshDesc;
  material: MaterialDesc;
  texture?: TextureDesc;
}

export async function encodeLandmark(asset: SpaceModel): Promise<LandmarkContent> {
  const mesh = buildMesh({
    name: asset.name,
    positions: asset.positions,
    normals: asset.normals,
    uvs: asset.uvs ?? undefined,
    indices: asset.indices,
    wideIndices: true,
  });
  const material: MaterialDesc = {
    name: asset.name,
    baseColorFactor: asset.material.color,
    emissiveFactor: asset.material.emissive ?? [0, 0, 0],
    roughnessFactor: asset.material.roughness,
    metallicFactor: asset.material.metallic,
    normalScale: 1,
    occlusionStrength: 1,
    alphaMode: asset.material.alphaMode,
    alphaCutoff: asset.material.alphaCutoff,
    doubleSided: asset.material.doubleSided,
  };
  const image = asset.image;
  const texture: TextureDesc | undefined = image ? {
    name: asset.name,
    usage: 'baseColor',
    colorSpace: 'srgb',
    image: await createImageBitmap(new Blob([image.bytes], { type: image.mime }), {
      premultiplyAlpha: 'none',
      colorSpaceConversion: 'none',
    }),
  } : undefined;
  return { mesh, material, texture };
}