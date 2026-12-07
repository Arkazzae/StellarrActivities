// Every mesh the farm scene draws, as Zorza content meshes (float streams + materials + morph targets + flags),
// built from the ported model code. One entry per thing Zorza spawns; what each instance transform stands for is
// in `space`. Rigid subtrees are merged (assemble.ts); parts that cast shadows and parts that do not are kept in
// separate meshes (`<name>` and `<name>.noShadow`) because Zorza's castShadows is per instance, not per submesh.

import { atmosphereVolumeSurface, VOLUME_AXES, VOLUME_SIDES, VOLUME_TYPES } from '../scene/atmosphereVolumes.ts';
import { DEBRIS_KINDS, debrisSurface } from '../scene/spaceDebris.ts';
import { DRONE_ACCENT_PALETTE } from '../game/farmEngine.ts';
import { bakeInto, bakeSingle, flatten, matrixInSpace, meshesUnder, mergeParts, type BakedPart } from './assemble.ts';
import { createBotanicalGeometries } from './crops.ts';
import { createDroneModel, createSharedMaterials, type SharedMaterials } from './models.ts';
import { type MorphTargetSpec, xStretchTarget, yStretchTarget } from './morph.ts';
import { CROP_STRETCH_RANGES, RAIL_STRETCH_RANGE } from './morph-ranges.ts';
import {
  createDroneContactShadow, createEffectMeshes, createFarmBed, createFenceParts, createIsland,
  createSkyMeshes, createTileGeometry,
} from './scene-meshes.ts';
import * as THREE from './three-shim.ts';
import type { ProceduralTextureSet } from './textures.ts';
import type { HatType } from '../game/types.ts';

export interface ContentMesh {
  readonly name: string;
  /** Float streams (position, normal, uv, color), indexed; groups are the submeshes. */
  readonly geometry: THREE.BufferGeometry;
  /** Material of each group (group.materialIndex indexes this). */
  readonly materials: readonly THREE.Material[];
  /** Vertex colours are drawn (the three material had vertexColors). */
  readonly vertexColors: boolean;
  /** three BackSide: triangles are drawn from the inside. */
  readonly flipWinding: boolean;
  readonly morph: readonly MorphTargetSpec[];
  /** three's castShadow / receiveShadow of the parts in this mesh. */
  readonly castShadows: boolean;
  readonly receiveShadows: boolean;
  /** What an instance's transform is (position, rotation, uniform scale), relative to the three scene graph. */
  readonly space: string;
}

export interface FarmMeshes {
  readonly meshes: ContentMesh[];
  readonly shared: SharedMaterials;
  /** Registry name of every material object the meshes use. */
  readonly materialNames: Map<THREE.Material, string>;
  /** Drone eye material per accent colour (the palette) and the Power gold one, FarmScene3D.ts:1825–1831. */
  readonly eyeMaterials: { accentHex: number; material: THREE.MeshStandardMaterial; name: string }[];
  readonly eyePowerMaterial: THREE.MeshStandardMaterial;
}

const HAT_TYPES: HatType[] = ['Straw_Hat', 'Wizard_Hat', 'Traffic_Cone', 'Crown'];

/** Names for materials created inside the model functions (keyed by colour hex, unique within each model). */
const DRONE_MATERIAL_NAMES: Record<number, string> = {
  0xf1ece1: 'drone.hullWhite', 0x2c3238: 'drone.chassisDark', 0xb7c0c7: 'drone.brushedAluminum',
  0xd49a3a: 'drone.brassAccent', 0x20252a: 'drone.rotor', 0xdde7ee: 'drone.rotorBlur', 0x35e0c4: 'drone.eye',
};
const HAT_MATERIAL_NAMES: Record<number, string> = {
  0xe3bd64: 'hat.straw', 0xb8352a: 'hat.ribbon', 0x2e3570: 'hat.felt', 0xf0be43: 'hat.wizardGold',
  0xf05a1a: 'hat.coneOrange', 0xf4f4f2: 'hat.coneWhite', 0xf2bf38: 'hat.crownGold', 0xd92638: 'hat.ruby',
};

export function buildFarmMeshes(worldSize: number, textures: ProceduralTextureSet): FarmMeshes {
  const meshes: ContentMesh[] = [];
  const names = new Map<THREE.Material, string>();
  const shared = createSharedMaterials(textures);
  for (const [key, m] of Object.entries(shared)) {
    if (typeof m === 'object' && m && 'type' in m) names.set(m as THREE.Material, key);
  }
  const nameBy = (m: THREE.Material, table: Record<number, string>, fallback: string): void => {
    if (names.has(m)) return;
    const n = table[m.color.getHex()];
    names.set(m, n ?? fallback);
  };

  const add = (
    name: string,
    geometry: THREE.BufferGeometry,
    materials: readonly THREE.Material[],
    o: Partial<Omit<ContentMesh, 'name' | 'geometry' | 'materials'>> & { space: string },
  ): ContentMesh => {
    const vertexColors = o.vertexColors ?? materials.some(m => m.vertexColors);
    if (!vertexColors && geometry.hasAttribute('color')) geometry.deleteAttribute('color');
    // A three Mesh with one material draws the whole geometry with it and ignores the geometry's own groups
    // (Box has six, Cylinder three): one submesh. Multi-material meshes come from mergeParts with their groups.
    if (materials.length === 1) {
      geometry.clearGroups();
      geometry.addGroup(0, geometry.index ? geometry.index.count : geometry.attributes.position.count, 0);
    }
    const mesh: ContentMesh = {
      name, geometry, materials, vertexColors,
      flipWinding: o.flipWinding ?? materials.some(m => m.side === THREE.BackSide),
      morph: o.morph ?? [],
      castShadows: o.castShadows ?? false,
      receiveShadows: o.receiveShadows ?? false,
      space: o.space,
    };
    meshes.push(mesh);
    return mesh;
  };

  /**
   * A rigid subtree as one or two meshes (shadow casters and the rest), baked into `space`. `morph` builds the
   * targets of each merged geometry. `flat` gives every part face normals after baking (flatShading materials).
   */
  const addMerged = (
    name: string, parts: BakedPart[], space: string,
    opts: { morph?: (g: THREE.BufferGeometry) => MorphTargetSpec[]; flat?: boolean } = {},
  ): void => {
    if (opts.flat) for (const p of parts) (p as { geometry: THREE.BufferGeometry }).geometry = flatten(p.geometry);
    const cast = parts.filter(p => p.mesh.castShadow);
    const rest = parts.filter(p => !p.mesh.castShadow);
    const emit = (n: string, ps: BakedPart[], castShadows: boolean): void => {
      if (ps.length === 0) return;
      const { geometry, materials } = mergeParts(ps);
      add(n, geometry, materials, {
        space, castShadows, receiveShadows: ps.some(p => p.mesh.receiveShadow), morph: opts.morph ? opts.morph(geometry) : [],
      });
    };
    if (cast.length > 0 && rest.length > 0) {
      emit(name, cast, true);
      emit(`${name}.noShadow`, rest, false);
    } else {
      emit(name, parts, cast.length > 0);
    }
  };

  // ---------------- Sky and floating island ----------------
  for (const [name, mesh] of Object.entries(createSkyMeshes())) {
    names.set(mesh.material, name);
    add(name, mesh.geometry, [mesh.material], { space: 'camera center' });
  }

  const island = createIsland(textures, worldSize);
  names.set(island.turf, 'island.turf');
  names.set(island.cliff, 'island.cliff');
  add('island', island.geometry, [island.turf, island.cliff], {
    space: 'world origin; rebuilt with the field size', receiveShadows: true,
  });
  // A voice room's neighbour islands: one small island the scene places and scales per neighbour.
  const islet = createIsland(textures, 3);
  names.set(islet.turf, 'islet.turf');
  names.set(islet.cliff, 'islet.cliff');
  add('islet', islet.geometry, [islet.turf, islet.cliff], { space: 'islet origin; 3×3 island scale' });

  for (const type of VOLUME_TYPES) {
    const material = new THREE.MeshBasicMaterial({
      map: type === 'cloud' ? textures.cloudVolumeMap : textures.mistVolumeMap,
      transparent: true, side: THREE.DoubleSide, depthWrite: false, fog: false,
    });
    names.set(material, `atmosphere.${type}`);
    for (const axis of VOLUME_AXES) for (const side of VOLUME_SIDES) {
      const surface = atmosphereVolumeSurface(type, axis, side);
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(surface.positions, 3));
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(surface.uvs, 2));
      geometry.setIndex(surface.indices);
      geometry.computeVertexNormals();
      const view = axis * 2 + (side > 0 ? 1 : 0);
      add(`atmosphere.${type}.${view}`, geometry, [material], { space: 'world-space density slices' });
    }
  }

  const rock = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, envMapIntensity: 0.22 });
  names.set(rock, 'debris');
  for (const kind of DEBRIS_KINDS) {
    const surface = debrisSurface(kind);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(surface.positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(surface.colors, 3));
    geometry.setIndex(surface.indices);
    geometry.computeVertexNormals();
    add(`space.${kind}`, geometry, [rock], { space: 'orbiting rock fragment' });
  }

  // ---------------- Farm bed, tiles, fence ----------------
  const bed = createFarmBed(shared, worldSize);
  const bedRoot = new THREE.Group();
  bedRoot.add(bed);
  add('farmBed', bakeSingle(bed, bedRoot), [bed.material], {
    space: `world origin (y 0.05 baked); rebuilt for each world size (this one: ${worldSize})`, receiveShadows: true,
  });
  add('tile', createTileGeometry(), [shared.grassTile], {
    space: 'tile slab (materials override: soilDryTile, soilWetTile)', receiveShadows: true,
  });
  const fence = createFenceParts(shared);
  add('fence.post', fence.post.geometry, [fence.post.material], { space: 'post', castShadows: true, receiveShadows: true });
  add('fence.rail', fence.rail.geometry, [fence.rail.material], {
    space: 'rail: position, rotation y, scale 1, weight railStretch = segLen − 1', castShadows: true, receiveShadows: true,
    morph: [xStretchTarget(fence.rail.geometry, RAIL_STRETCH_RANGE, 'railStretch')],
  });

  // ---------------- Crops (FarmScene3D.ts:831–849); parts that share every matrix and shadow flag are merged ----------------
  const bot = createBotanicalGeometries();
  const m = shared;
  const crop = (name: string, geo: THREE.BufferGeometry, mat: THREE.Material, cast: boolean, range?: readonly [number, number]): void => {
    add(name, geo, [mat], {
      space: range ? 'crop: uniform scale sx, weight cropStretch = sy/sx − 1' : 'crop: uniform scale s',
      castShadows: cast, receiveShadows: true, morph: range ? [yStretchTarget(geo, range, 'cropStretch')] : [],
    });
  };
  const cropMerged = (name: string, parts: [THREE.BufferGeometry, THREE.Material][], cast: boolean, range?: readonly [number, number]): void => {
    const merged = mergeParts(parts.map(([g, mt]) => ({ mesh: castMesh(g, mt), geometry: g, material: mt })));
    add(name, merged.geometry, merged.materials, {
      space: range ? 'crop: uniform scale sx, weight cropStretch = sy/sx − 1' : 'crop: uniform scale s',
      castShadows: cast, receiveShadows: true, morph: range ? [yStretchTarget(merged.geometry, range, 'cropStretch')] : [],
    });
  };
  const R = CROP_STRETCH_RANGES;
  crop('crop.grassBlades', bot.grassBlades, m.botanicalLeafDouble, false, R.grass);
  crop('crop.wheatEars', bot.wheatEars, m.botanicalFruit, false, R.wheat);
  crop('crop.bushWood', bot.bushWood, m.botanicalWood, false);
  crop('crop.bushFoliage', bot.bushFoliage, m.botanicalFoliage, true);
  crop('crop.bushBerries', bot.bushBerries, m.botanicalFruit, false);
  cropMerged('crop.tree', [[bot.treeTrunk, m.bark], [bot.treeCanopy, m.botanicalFoliage]], true, R.tree);
  crop('crop.treeApples', bot.treeApples, m.botanicalFruit, false, R.tree);
  crop('crop.carrotRoots', bot.carrotRoots, m.botanicalFruit, true, R.carrot);
  crop('crop.carrotFronds', bot.carrotFronds, m.botanicalLeafDouble, false, R.carrot);
  crop('crop.pumpkin', bot.pumpkin, m.botanicalPumpkin, true, R.pumpkin);
  add('crop.giantPumpkin', bot.giantPumpkin, [m.botanicalPumpkin], {
    space: 'merged pumpkin patch footprint', castShadows: true, receiveShadows: true,
  });
  crop('crop.wiltedPumpkin', bot.wiltedPumpkin, m.botanicalPumpkin, true);
  crop('crop.pumpkinSprout', bot.pumpkinSprout, m.botanicalPumpkin, false);
  crop('crop.sunflowerStalk', bot.sunflowerStalk, m.botanicalLeafDouble, true);
  cropMerged('crop.sunflowerHead', [[bot.sunflowerDisc, m.sunflowerDisc], [bot.sunflowerPetals, m.botanicalPetal]], false);
  crop('crop.cactusBody', bot.cactusBody, m.botanicalCactus, true, R.cactus);
  crop('crop.cactusFlower', bot.cactusFlower, m.botanicalPetal, false, R.cactus);

  // ---------------- Drone (bodyTilt space), hats, contact shadow ----------------
  const rig = createDroneModel();
  const eye = meshesUnder(rig.bodyTilt).find(x => x.material === rig.eyeMat);
  if (!eye) throw new Error('drone eye lens not found');
  const hatAnchor = rig.hats.Straw_Hat.parent;
  if (!hatAnchor) throw new Error('hat anchor not found');
  for (const x of meshesUnder(rig.root, new Set([hatAnchor]))) nameBy(x.material, DRONE_MATERIAL_NAMES, `drone.material${names.size}`);
  const bodyExclude = new Set<THREE.Object3D>([eye, hatAnchor, ...rig.rotors]);
  addMerged('drone.body', bakeInto(meshesUnder(rig.bodyTilt, bodyExclude), rig.bodyTilt),
    'drone body: root position, uniform scale (spawn pop), rotation = bodyTilt Euler XYZ (pitch, 0, roll/flip)');
  add('drone.eye', bakeSingle(eye, rig.bodyTilt), [eye.material], {
    space: 'drone body transform (attach, identity offset); material per accent: drone.eye.<hex> / drone.eye.power',
  });
  const hub = rig.rotors[0];
  addMerged('drone.rotor', bakeInto(meshesUnder(hub), hub),
    'rotor hub i: attach to body, offset position (cos a·0.56, 0.115, sin a·0.56), rotation y spinning ±34 rad/s');
  for (const hat of HAT_TYPES) {
    const g = rig.hats[hat];
    for (const x of meshesUnder(g)) nameBy(x.material, HAT_MATERIAL_NAMES, `hat.material${names.size}`);
    addMerged(`hat.${hat}`, bakeInto(meshesUnder(g), rig.bodyTilt), 'drone body transform (attach, identity offset)');
  }
  const shadow = createDroneContactShadow(shared);
  add('drone.shadow', shadow.geometry, [shadow.material], {
    space: 'ground under the drone (y = TILE_TOP_Y + 0.025), uniform scale',
  });

  // ---------------- Effects ----------------
  const fx = createEffectMeshes();
  names.set(fx.flyingRes.material, 'fx.flyingRes');
  names.set(fx.flyingTrail.material, 'fx.flyingTrail');
  names.set(fx.particle.material, 'fx.particle');
  add('fx.flyingRes', fx.flyingRes.geometry, [fx.flyingRes.material], { space: 'per resource, colour by tint' });
  add('fx.flyingTrail', fx.flyingTrail.geometry, [fx.flyingTrail.material], { space: 'per trail bead, colour by tint' });
  add('fx.particle', fx.particle.geometry, [fx.particle.material], { space: 'per particle, colour by tint' });

  // Eye materials: one per accent colour, and the Power one (FarmScene3D.ts:1825–1831).
  const eyeMat = (color: number, emissive: number): THREE.MeshStandardMaterial => {
    const e = new THREE.MeshStandardMaterial({ color: 0x35e0c4, emissive: 0x20c9ad, emissiveIntensity: 1.5, roughness: 0.12, metalness: 0.2 });
    e.color.setHex(color);
    e.emissive.setHex(emissive);
    return e;
  };
  const eyeMaterials = DRONE_ACCENT_PALETTE.map(hex => {
    const material = eyeMat(hex, hex);
    const name = `drone.eye.${hex.toString(16).padStart(6, '0')}`;
    names.set(material, name);
    return { accentHex: hex, material, name };
  });
  const eyePowerMaterial = eyeMat(0xffd23f, 0xffa200);
  names.set(eyePowerMaterial, 'drone.eye.power');

  for (const mesh of meshes) for (const mt of mesh.materials) if (!names.has(mt)) throw new Error(`unnamed material in ${mesh.name}`);
  return { meshes, shared, materialNames: names, eyeMaterials, eyePowerMaterial };
}

/** A stand-in Mesh for merging geometries that are not in a tree (crop bundles): it carries the shadow flag. */
function castMesh(g: THREE.BufferGeometry, m: THREE.Material): THREE.Mesh {
  const x = new THREE.Mesh(g, m);
  x.castShadow = true;
  return x;
}

export { matrixInSpace };
