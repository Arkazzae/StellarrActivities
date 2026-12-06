// The slice of three.js's scene graph and material classes that farm-it's model code uses, as plain records,
// so the ported model files (models.ts, crops.ts) stay line-for-line translations of the three.js originals.
// Nothing here renders: a Mesh is a geometry, a material record and a local transform; assemble.ts bakes and
// merges them into Zorza meshes, and materials.ts turns the material records into Zorza MaterialDescs.
//
// Object3D's transform bookkeeping (rotation ↔ quaternion sync, matrix = compose(position, quaternion, scale))
// follows three.js r187 (https://github.com/mrdoob/three.js, MIT License, Copyright © 2010-2026 three.js authors;
// see ../geometry/LICENSE-three.txt).

import { BufferGeometry, Color, Euler, Matrix4, Quaternion, Vector3 } from '../geometry/index.ts';

export * from '../geometry/index.ts';

export const FrontSide = 0;
export const BackSide = 1;
export const DoubleSide = 2;
export type Side = typeof FrontSide | typeof BackSide | typeof DoubleSide;

export const RepeatWrapping = 1000;
export const ClampToEdgeWrapping = 1001;

/**
 * Stands in for a THREE.CanvasTexture: which canvas it shows and how it is placed. `source` names the canvas
 * (textures.ts draws it), `repeat` and `offset` are texture.repeat / texture.offset, `wrapS`/`wrapT` the wrap modes.
 */
export class CanvasTexture {
  readonly isTexture = true;
  readonly name: string;
  readonly source: string;
  repeat = { x: 1, y: 1, set(x: number, y: number) { this.x = x; this.y = y; } };
  offset = { x: 0, y: 0, set(x: number, y: number) { this.x = x; this.y = y; } };
  wrapS = RepeatWrapping;
  wrapT = RepeatWrapping;
  anisotropy = 1;
  colorSpace: 'srgb' | '' = '';
  needsUpdate = false;
  constructor(name: string, source: string) {
    this.name = name;
    this.source = source;
  }
  dispose(): void {}
}

export interface MaterialParameters {
  color?: number;
  map?: CanvasTexture | null;
  bumpMap?: CanvasTexture | null;
  bumpScale?: number;
  emissive?: number;
  emissiveIntensity?: number;
  roughness?: number;
  metalness?: number;
  envMapIntensity?: number;
  vertexColors?: boolean;
  flatShading?: boolean;
  side?: Side;
  transparent?: boolean;
  opacity?: number;
  alphaTest?: number;
  depthWrite?: boolean;
  fog?: boolean;
}

/** Common fields of the two material classes, with three's defaults. */
abstract class MaterialRecord {
  abstract readonly type: 'MeshStandardMaterial' | 'MeshBasicMaterial';
  name = '';
  color = new Color(0xffffff);
  map: CanvasTexture | null = null;
  side: Side = FrontSide;
  transparent = false;
  opacity = 1;
  alphaTest = 0;
  depthWrite = true;
  vertexColors = false;
  fog = true;
  dispose(): void {}
}

export class MeshStandardMaterial extends MaterialRecord {
  readonly type = 'MeshStandardMaterial';
  readonly isMeshStandardMaterial = true;
  bumpMap: CanvasTexture | null = null;
  bumpScale = 1;
  emissive = new Color(0x000000);
  emissiveIntensity = 1;
  roughness = 1;
  metalness = 0;
  envMapIntensity = 1;
  flatShading = false;
  constructor(p: MaterialParameters = {}) {
    super();
    if (p.color !== undefined) this.color.setHex(p.color);
    if (p.emissive !== undefined) this.emissive.setHex(p.emissive);
    if (p.map !== undefined) this.map = p.map;
    if (p.bumpMap !== undefined) this.bumpMap = p.bumpMap;
    if (p.bumpScale !== undefined) this.bumpScale = p.bumpScale;
    if (p.emissiveIntensity !== undefined) this.emissiveIntensity = p.emissiveIntensity;
    if (p.roughness !== undefined) this.roughness = p.roughness;
    if (p.metalness !== undefined) this.metalness = p.metalness;
    if (p.envMapIntensity !== undefined) this.envMapIntensity = p.envMapIntensity;
    if (p.vertexColors !== undefined) this.vertexColors = p.vertexColors;
    if (p.flatShading !== undefined) this.flatShading = p.flatShading;
    if (p.side !== undefined) this.side = p.side;
    if (p.transparent !== undefined) this.transparent = p.transparent;
    if (p.opacity !== undefined) this.opacity = p.opacity;
    if (p.alphaTest !== undefined) this.alphaTest = p.alphaTest;
    if (p.depthWrite !== undefined) this.depthWrite = p.depthWrite;
    if (p.fog !== undefined) this.fog = p.fog;
  }
}

export class MeshBasicMaterial extends MaterialRecord {
  readonly type = 'MeshBasicMaterial';
  readonly isMeshBasicMaterial = true;
  constructor(p: MaterialParameters = {}) {
    super();
    if (p.color !== undefined) this.color.setHex(p.color);
    if (p.map !== undefined) this.map = p.map;
    if (p.vertexColors !== undefined) this.vertexColors = p.vertexColors;
    if (p.side !== undefined) this.side = p.side;
    if (p.transparent !== undefined) this.transparent = p.transparent;
    if (p.opacity !== undefined) this.opacity = p.opacity;
    if (p.alphaTest !== undefined) this.alphaTest = p.alphaTest;
    if (p.depthWrite !== undefined) this.depthWrite = p.depthWrite;
    if (p.fog !== undefined) this.fog = p.fog;
  }
}

export type Material = MeshStandardMaterial | MeshBasicMaterial;

export class Object3D {
  readonly isObject3D = true;
  name = '';
  parent: Object3D | null = null;
  children: Object3D[] = [];
  readonly position = new Vector3();
  readonly rotation = new Euler();
  readonly quaternion = new Quaternion();
  readonly scale = new Vector3(1, 1, 1);
  readonly matrix = new Matrix4();
  visible = true;
  castShadow = false;
  receiveShadow = false;
  frustumCulled = true;

  constructor() {
    // three.js keeps the quaternion in step with the Euler rotation through this callback (the model code
    // only ever writes `rotation`, so the reverse callback three also installs is not needed).
    this.rotation._onChange(() => { this.quaternion.setFromEuler(this.rotation, false); });
  }

  add(...objects: Object3D[]): this {
    for (const o of objects) {
      if (o.parent) o.parent.children.splice(o.parent.children.indexOf(o), 1);
      o.parent = this;
      this.children.push(o);
    }
    return this;
  }

  updateMatrix(): void {
    this.matrix.compose(this.position, this.quaternion, this.scale);
  }

  traverse(fn: (o: Object3D) => void): void {
    fn(this);
    for (const c of this.children) c.traverse(fn);
  }
}

export class Group extends Object3D {
  readonly isGroup = true;
}

export class Mesh extends Object3D {
  readonly isMesh = true;
  readonly geometry: BufferGeometry;
  readonly material: Material;
  constructor(geometry: BufferGeometry, material: Material) {
    super();
    this.geometry = geometry;
    this.material = material;
  }
}
