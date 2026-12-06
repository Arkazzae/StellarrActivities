// Zorza material records share their source canvases with the WebGL renderer.
import type { CanvasName } from '../scene/textureSources.ts';
import * as THREE from './three-shim.ts';

export type { CanvasName } from '../scene/textureSources.ts';

export interface ProceduralTextureSet {
  grassMap: THREE.CanvasTexture;
  valleyGrassMap: THREE.CanvasTexture;
  grassBump: THREE.CanvasTexture;
  grassTuftMap: THREE.CanvasTexture;
  footpathMap: THREE.CanvasTexture;
  soilDryMap: THREE.CanvasTexture;
  soilWetMap: THREE.CanvasTexture;
  soilBump: THREE.CanvasTexture;
  woodMap: THREE.CanvasTexture;
  woodBump: THREE.CanvasTexture;
  barkMap: THREE.CanvasTexture;
  barkBump: THREE.CanvasTexture;
  stoneMap: THREE.CanvasTexture;
  stoneBump: THREE.CanvasTexture;
  forestCanopyMap: THREE.CanvasTexture;
  roofMap: THREE.CanvasTexture;
  waterMap: THREE.CanvasTexture;
  waterBump: THREE.CanvasTexture;
  riverbedMap: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
  sunflowerDiscMap: THREE.CanvasTexture;
  cloudVolumeMap: THREE.CanvasTexture;
  mistVolumeMap: THREE.CanvasTexture;
  dispose: () => void;
}

function configureTexture(
  canvas: CanvasName,
  isColor: boolean,
  anisotropy: number,
  repeat = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas, canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.anisotropy = anisotropy;
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

export function describeProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  const aniso = Math.min(maxAnisotropy, 8);
  const grassMap = configureTexture('grass', true, aniso, 1);
  const valleyGrassMap = configureTexture('grass', true, aniso, 72);
  const grassBump = configureTexture('grassBump', false, aniso, 1);
  const grassTuftMap = configureTexture('grassTuft', true, aniso);
  grassTuftMap.wrapS = grassTuftMap.wrapT = THREE.ClampToEdgeWrapping;
  const footpathMap = configureTexture('footpath', true, aniso);
  footpathMap.wrapS = footpathMap.wrapT = THREE.ClampToEdgeWrapping;
  const soilDryMap = configureTexture('soilDry', true, aniso, 1);
  const soilWetMap = configureTexture('soilWet', true, aniso, 1);
  const soilBump = configureTexture('soilBump', false, aniso, 1);
  const woodMap = configureTexture('wood', true, aniso, 1);
  const woodBump = configureTexture('woodBump', false, aniso, 1);
  const barkMap = configureTexture('bark', true, aniso, 1);
  const barkBump = configureTexture('barkBump', false, aniso, 1);
  const stoneMap = configureTexture('stone', true, aniso, 2);
  const stoneBump = configureTexture('stoneBump', false, aniso, 2);
  const forestCanopyMap = configureTexture('canopy', true, aniso);
  const roofMap = configureTexture('roof', true, aniso);
  const waterMap = configureTexture('water', true, aniso);
  const waterBump = configureTexture('waterBump', false, aniso);
  waterMap.repeat.set(1.7, 23);
  waterBump.repeat.set(waterMap.repeat.x, waterMap.repeat.y);
  const riverbedMap = configureTexture('stone', true, aniso, 90);
  const contactShadowMap = configureTexture('contactShadow', true, 1, 1);
  contactShadowMap.wrapS = THREE.ClampToEdgeWrapping;
  contactShadowMap.wrapT = THREE.ClampToEdgeWrapping;
  const cloudVolumeMap = configureTexture('cloudVolume', true, 1);
  const mistVolumeMap = configureTexture('mistVolume', true, 1);
  cloudVolumeMap.wrapS = cloudVolumeMap.wrapT = THREE.ClampToEdgeWrapping;
  mistVolumeMap.wrapS = mistVolumeMap.wrapT = THREE.ClampToEdgeWrapping;
  const sunflowerDiscMap = configureTexture('sunflowerDisc', true, aniso, 1);

  const all = [
    grassMap,
    valleyGrassMap,
    grassBump,
    grassTuftMap,
    footpathMap,
    soilDryMap,
    soilWetMap,
    soilBump,
    woodMap,
    woodBump,
    barkMap,
    barkBump,
    stoneMap,
    stoneBump,
    forestCanopyMap,
    roofMap,
    waterMap,
    waterBump,
    riverbedMap,
    contactShadowMap,
    sunflowerDiscMap,
    cloudVolumeMap,
    mistVolumeMap,
  ];

  return {
    grassMap,
    valleyGrassMap,
    grassBump,
    grassTuftMap,
    footpathMap,
    soilDryMap,
    soilWetMap,
    soilBump,
    woodMap,
    woodBump,
    barkMap,
    barkBump,
    stoneMap,
    stoneBump,
    forestCanopyMap,
    roofMap,
    waterMap,
    waterBump,
    riverbedMap,
    contactShadowMap,
    sunflowerDiscMap,
    cloudVolumeMap,
    mistVolumeMap,
    dispose: () => {
      all.forEach((t) => t.dispose());
    },
  };
}
