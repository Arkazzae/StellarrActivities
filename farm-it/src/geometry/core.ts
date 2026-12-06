// Ported from three.js r187 (https://github.com/mrdoob/three.js), MIT License,
// Copyright © 2010-2026 three.js authors. Full MIT text: ./LICENSE-three.txt (three's LICENSE).
//
// BufferAttribute and BufferGeometry (src/core/BufferAttribute.js, src/core/BufferGeometry.js): the parts
// geometry construction uses. Typed arrays are kept exactly where three keeps them, so every write rounds to
// float32 at the same step as in three. Not ported: normalized integer attributes (`normalized` is carried but
// never applied, as farm-it has none), interleaved attributes, morph attributes, GPU-side fields and events.

import { Matrix3, Matrix4, Vector2, Vector3 } from './math.ts';
import type { Quaternion } from './math.ts';

export type AttributeArray = Float32Array | Uint16Array | Uint32Array;

export class BufferAttribute {
  readonly isBufferAttribute = true;
  name = '';
  array: AttributeArray;
  itemSize: number;
  count: number;
  normalized: boolean;
  version = 0;

  constructor(array: AttributeArray, itemSize: number, normalized = false) {
    if (Array.isArray(array)) {
      throw new TypeError('BufferAttribute: array should be a Typed Array.');
    }
    this.array = array;
    this.itemSize = itemSize;
    this.count = array !== undefined ? array.length / itemSize : 0;
    this.normalized = normalized;
  }

  set needsUpdate(value: boolean) {
    if (value === true) this.version++;
  }

  copy(source: BufferAttribute): this {
    this.name = source.name;
    this.array = new (source.array.constructor as new (a: AttributeArray) => AttributeArray)(source.array);
    this.itemSize = source.itemSize;
    this.count = source.count;
    this.normalized = source.normalized;
    return this;
  }

  copyAt(index1: number, attribute: BufferAttribute, index2: number): this {
    index1 *= this.itemSize;
    index2 *= attribute.itemSize;
    for (let i = 0, l = this.itemSize; i < l; i++) {
      this.array[index1 + i] = attribute.array[index2 + i];
    }
    return this;
  }

  copyArray(array: ArrayLike<number>): this {
    this.array.set(array);
    return this;
  }

  applyMatrix3(m: Matrix3): this {
    if (this.itemSize === 2) {
      for (let i = 0, l = this.count; i < l; i++) {
        _vector2.fromBufferAttribute(this, i);
        _vector2.applyMatrix3(m);
        this.setXY(i, _vector2.x, _vector2.y);
      }
    } else if (this.itemSize === 3) {
      for (let i = 0, l = this.count; i < l; i++) {
        _vector.fromBufferAttribute(this, i);
        _vector.applyMatrix3(m);
        this.setXYZ(i, _vector.x, _vector.y, _vector.z);
      }
    }
    return this;
  }

  applyMatrix4(m: Matrix4): this {
    for (let i = 0, l = this.count; i < l; i++) {
      _vector.fromBufferAttribute(this, i);
      _vector.applyMatrix4(m);
      this.setXYZ(i, _vector.x, _vector.y, _vector.z);
    }
    return this;
  }

  applyNormalMatrix(m: Matrix3): this {
    for (let i = 0, l = this.count; i < l; i++) {
      _vector.fromBufferAttribute(this, i);
      _vector.applyNormalMatrix(m);
      this.setXYZ(i, _vector.x, _vector.y, _vector.z);
    }
    return this;
  }

  transformDirection(m: Matrix4): this {
    for (let i = 0, l = this.count; i < l; i++) {
      _vector.fromBufferAttribute(this, i);
      _vector.transformDirection(m);
      this.setXYZ(i, _vector.x, _vector.y, _vector.z);
    }
    return this;
  }

  set(value: ArrayLike<number>, offset = 0): this {
    this.array.set(value, offset);
    return this;
  }

  getComponent(index: number, component: number): number {
    return this.array[index * this.itemSize + component];
  }

  setComponent(index: number, component: number, value: number): this {
    this.array[index * this.itemSize + component] = value;
    return this;
  }

  getX(index: number): number { return this.array[index * this.itemSize]; }
  setX(index: number, x: number): this { this.array[index * this.itemSize] = x; return this; }
  getY(index: number): number { return this.array[index * this.itemSize + 1]; }
  setY(index: number, y: number): this { this.array[index * this.itemSize + 1] = y; return this; }
  getZ(index: number): number { return this.array[index * this.itemSize + 2]; }
  setZ(index: number, z: number): this { this.array[index * this.itemSize + 2] = z; return this; }
  getW(index: number): number { return this.array[index * this.itemSize + 3]; }
  setW(index: number, w: number): this { this.array[index * this.itemSize + 3] = w; return this; }

  setXY(index: number, x: number, y: number): this {
    index *= this.itemSize;
    this.array[index + 0] = x;
    this.array[index + 1] = y;
    return this;
  }

  setXYZ(index: number, x: number, y: number, z: number): this {
    index *= this.itemSize;
    this.array[index + 0] = x;
    this.array[index + 1] = y;
    this.array[index + 2] = z;
    return this;
  }

  setXYZW(index: number, x: number, y: number, z: number, w: number): this {
    index *= this.itemSize;
    this.array[index + 0] = x;
    this.array[index + 1] = y;
    this.array[index + 2] = z;
    this.array[index + 3] = w;
    return this;
  }

  clone(): BufferAttribute {
    return new BufferAttribute(this.array, this.itemSize).copy(this);
  }
}

export class Float32BufferAttribute extends BufferAttribute {
  constructor(array: ArrayLike<number> | number, itemSize: number, normalized?: boolean) {
    super(new Float32Array(array as ArrayLike<number>), itemSize, normalized);
  }
}

export class Uint16BufferAttribute extends BufferAttribute {
  constructor(array: ArrayLike<number> | number, itemSize: number, normalized?: boolean) {
    super(new Uint16Array(array as ArrayLike<number>), itemSize, normalized);
  }
}

export class Uint32BufferAttribute extends BufferAttribute {
  constructor(array: ArrayLike<number> | number, itemSize: number, normalized?: boolean) {
    super(new Uint32Array(array as ArrayLike<number>), itemSize, normalized);
  }
}

/** three's utils.js arrayNeedsUint32. */
export function arrayNeedsUint32(array: ArrayLike<number>): boolean {
  // assumes larger values usually on last
  for (let i = array.length - 1; i >= 0; --i) {
    if (array[i] >= 65535) return true; // account for PRIMITIVE_RESTART_FIXED_INDEX, #24565
  }
  return false;
}

// ---------------------------------------------------------------------------
// Minimal Box3 / Sphere for the bounding volumes (src/math/Box3.js, src/math/Sphere.js).

export class Box3 {
  min = new Vector3(+Infinity, +Infinity, +Infinity);
  max = new Vector3(-Infinity, -Infinity, -Infinity);

  makeEmpty(): this {
    this.min.x = this.min.y = this.min.z = +Infinity;
    this.max.x = this.max.y = this.max.z = -Infinity;
    return this;
  }

  isEmpty(): boolean {
    return (this.max.x < this.min.x) || (this.max.y < this.min.y) || (this.max.z < this.min.z);
  }

  expandByPoint(point: Vector3): this {
    this.min.min(point);
    this.max.max(point);
    return this;
  }

  setFromBufferAttribute(attribute: BufferAttribute): this {
    this.makeEmpty();
    for (let i = 0, il = attribute.count; i < il; i++) {
      this.expandByPoint(_vector.fromBufferAttribute(attribute, i));
    }
    return this;
  }

  getCenter(target: Vector3): Vector3 {
    return this.isEmpty() ? target.set(0, 0, 0) : target.addVectors(this.min, this.max).multiplyScalar(0.5);
  }

  clone(): Box3 {
    const b = new Box3();
    b.min.copy(this.min);
    b.max.copy(this.max);
    return b;
  }
}

export class Sphere {
  center = new Vector3();
  radius = -1;

  clone(): Sphere {
    const s = new Sphere();
    s.center.copy(this.center);
    s.radius = this.radius;
    return s;
  }
}

export interface GeometryGroup {
  start: number;
  count: number;
  materialIndex: number;
}

export class BufferGeometry {
  readonly isBufferGeometry = true;
  name = '';
  type = 'BufferGeometry';
  index: BufferAttribute | null = null;
  attributes: Record<string, BufferAttribute> = {};
  groups: GeometryGroup[] = [];
  boundingBox: Box3 | null = null;
  boundingSphere: Sphere | null = null;
  drawRange = { start: 0, count: Infinity };
  userData: Record<string, unknown> = {};
  // Subclasses store their constructor arguments here, as three does.
  parameters: Record<string, any> = {};

  getIndex(): BufferAttribute | null {
    return this.index;
  }

  setIndex(index: number[] | BufferAttribute | null): this {
    if (Array.isArray(index)) {
      this.index = new (arrayNeedsUint32(index) ? Uint32BufferAttribute : Uint16BufferAttribute)(index, 1);
    } else {
      this.index = index;
    }
    return this;
  }

  getAttribute(name: string): BufferAttribute {
    return this.attributes[name];
  }

  setAttribute(name: string, attribute: BufferAttribute): this {
    this.attributes[name] = attribute;
    return this;
  }

  deleteAttribute(name: string): this {
    delete this.attributes[name];
    return this;
  }

  hasAttribute(name: string): boolean {
    return this.attributes[name] !== undefined;
  }

  addGroup(start: number, count: number, materialIndex = 0): void {
    this.groups.push({
      start: start,
      count: count,
      materialIndex: materialIndex,
    });
  }

  clearGroups(): void {
    this.groups = [];
  }

  setDrawRange(start: number, count: number): void {
    this.drawRange.start = start;
    this.drawRange.count = count;
  }

  applyMatrix4(matrix: Matrix4): this {
    const position = this.attributes.position;
    if (position !== undefined) {
      position.applyMatrix4(matrix);
      position.needsUpdate = true;
    }
    const normal = this.attributes.normal;
    if (normal !== undefined) {
      const normalMatrix = new Matrix3().getNormalMatrix(matrix);
      normal.applyNormalMatrix(normalMatrix);
      normal.needsUpdate = true;
    }
    const tangent = this.attributes.tangent;
    if (tangent !== undefined) {
      tangent.transformDirection(matrix);
      tangent.needsUpdate = true;
    }
    if (this.boundingBox !== null) {
      this.computeBoundingBox();
    }
    if (this.boundingSphere !== null) {
      this.computeBoundingSphere();
    }
    return this;
  }

  applyQuaternion(q: Quaternion): this {
    _m1.makeRotationFromQuaternion(q);
    this.applyMatrix4(_m1);
    return this;
  }

  rotateX(angle: number): this {
    _m1.makeRotationX(angle);
    this.applyMatrix4(_m1);
    return this;
  }

  rotateY(angle: number): this {
    _m1.makeRotationY(angle);
    this.applyMatrix4(_m1);
    return this;
  }

  rotateZ(angle: number): this {
    _m1.makeRotationZ(angle);
    this.applyMatrix4(_m1);
    return this;
  }

  translate(x: number, y: number, z: number): this {
    _m1.makeTranslation(x, y, z);
    this.applyMatrix4(_m1);
    return this;
  }

  scale(x: number, y: number, z: number): this {
    _m1.makeScale(x, y, z);
    this.applyMatrix4(_m1);
    return this;
  }

  center(): this {
    this.computeBoundingBox();
    this.boundingBox!.getCenter(_offset).negate();
    this.translate(_offset.x, _offset.y, _offset.z);
    return this;
  }

  setFromPoints(points: { x: number; y: number; z?: number }[]): this {
    const positionAttribute = this.getAttribute('position');
    if (positionAttribute === undefined) {
      const position: number[] = [];
      for (let i = 0, l = points.length; i < l; i++) {
        const point = points[i];
        position.push(point.x, point.y, point.z || 0);
      }
      this.setAttribute('position', new Float32BufferAttribute(position, 3));
    } else {
      const l = Math.min(points.length, positionAttribute.count);
      for (let i = 0; i < l; i++) {
        const point = points[i];
        positionAttribute.setXYZ(i, point.x, point.y, point.z || 0);
      }
      positionAttribute.needsUpdate = true;
    }
    return this;
  }

  computeBoundingBox(): void {
    if (this.boundingBox === null) {
      this.boundingBox = new Box3();
    }
    const position = this.attributes.position;
    if (position !== undefined) {
      this.boundingBox.setFromBufferAttribute(position);
    } else {
      this.boundingBox.makeEmpty();
    }
  }

  computeBoundingSphere(): void {
    if (this.boundingSphere === null) {
      this.boundingSphere = new Sphere();
    }
    const position = this.attributes.position;
    if (position) {
      const center = this.boundingSphere.center;
      _box.setFromBufferAttribute(position);
      _box.getCenter(center);
      let maxRadiusSq = 0;
      for (let i = 0, il = position.count; i < il; i++) {
        _vector.fromBufferAttribute(position, i);
        maxRadiusSq = Math.max(maxRadiusSq, center.distanceToSquared(_vector));
      }
      this.boundingSphere.radius = Math.sqrt(maxRadiusSq);
    }
  }

  computeVertexNormals(): void {
    const index = this.index;
    const positionAttribute = this.getAttribute('position');
    if (positionAttribute !== undefined) {
      let normalAttribute = this.getAttribute('normal');
      if (normalAttribute === undefined || normalAttribute.count !== positionAttribute.count) {
        normalAttribute = new BufferAttribute(new Float32Array(positionAttribute.count * 3), 3);
        this.setAttribute('normal', normalAttribute);
      } else {
        for (let i = 0, il = normalAttribute.count; i < il; i++) {
          normalAttribute.setXYZ(i, 0, 0, 0);
        }
      }
      const pA = new Vector3(), pB = new Vector3(), pC = new Vector3();
      const nA = new Vector3(), nB = new Vector3(), nC = new Vector3();
      const cb = new Vector3(), ab = new Vector3();
      if (index) {
        for (let i = 0, il = index.count; i < il; i += 3) {
          const vA = index.getX(i + 0);
          const vB = index.getX(i + 1);
          const vC = index.getX(i + 2);
          pA.fromBufferAttribute(positionAttribute, vA);
          pB.fromBufferAttribute(positionAttribute, vB);
          pC.fromBufferAttribute(positionAttribute, vC);
          cb.subVectors(pC, pB);
          ab.subVectors(pA, pB);
          cb.cross(ab);
          nA.fromBufferAttribute(normalAttribute, vA);
          nB.fromBufferAttribute(normalAttribute, vB);
          nC.fromBufferAttribute(normalAttribute, vC);
          nA.add(cb);
          nB.add(cb);
          nC.add(cb);
          normalAttribute.setXYZ(vA, nA.x, nA.y, nA.z);
          normalAttribute.setXYZ(vB, nB.x, nB.y, nB.z);
          normalAttribute.setXYZ(vC, nC.x, nC.y, nC.z);
        }
      } else {
        for (let i = 0, il = positionAttribute.count; i < il; i += 3) {
          pA.fromBufferAttribute(positionAttribute, i + 0);
          pB.fromBufferAttribute(positionAttribute, i + 1);
          pC.fromBufferAttribute(positionAttribute, i + 2);
          cb.subVectors(pC, pB);
          ab.subVectors(pA, pB);
          cb.cross(ab);
          normalAttribute.setXYZ(i + 0, cb.x, cb.y, cb.z);
          normalAttribute.setXYZ(i + 1, cb.x, cb.y, cb.z);
          normalAttribute.setXYZ(i + 2, cb.x, cb.y, cb.z);
        }
      }
      this.normalizeNormals();
      normalAttribute.needsUpdate = true;
    }
  }

  normalizeNormals(): void {
    const normals = this.attributes.normal;
    for (let i = 0, il = normals.count; i < il; i++) {
      _vector.fromBufferAttribute(normals, i);
      _vector.normalize();
      normals.setXYZ(i, _vector.x, _vector.y, _vector.z);
    }
  }

  /** Returns `this` (not a copy) when the geometry has no index, exactly as three does. */
  toNonIndexed(): BufferGeometry {
    function convertBufferAttribute(attribute: BufferAttribute, indices: AttributeArray): BufferAttribute {
      const array = attribute.array;
      const itemSize = attribute.itemSize;
      const normalized = attribute.normalized;
      const array2 = new (array.constructor as new (n: number) => AttributeArray)(indices.length * itemSize);
      let index = 0, index2 = 0;
      for (let i = 0, l = indices.length; i < l; i++) {
        index = indices[i] * itemSize;
        for (let j = 0; j < itemSize; j++) {
          array2[index2++] = array[index++];
        }
      }
      return new BufferAttribute(array2, itemSize, normalized);
    }
    if (this.index === null) {
      return this;
    }
    const geometry2 = new BufferGeometry();
    const indices = this.index.array;
    const attributes = this.attributes;
    for (const name in attributes) {
      const attribute = attributes[name];
      const newAttribute = convertBufferAttribute(attribute, indices);
      geometry2.setAttribute(name, newAttribute);
    }
    const groups = this.groups;
    for (let i = 0, l = groups.length; i < l; i++) {
      const group = groups[i];
      geometry2.addGroup(group.start, group.count, group.materialIndex);
    }
    return geometry2;
  }

  clone(): BufferGeometry {
    return new (this.constructor as new () => BufferGeometry)().copy(this);
  }

  copy(source: BufferGeometry): this {
    this.index = null;
    this.attributes = {};
    this.groups = [];
    this.boundingBox = null;
    this.boundingSphere = null;
    this.name = source.name;
    const index = source.index;
    if (index !== null) {
      this.setIndex(index.clone());
    }
    const attributes = source.attributes;
    for (const name in attributes) {
      const attribute = attributes[name];
      this.setAttribute(name, attribute.clone());
    }
    const groups = source.groups;
    for (let i = 0, l = groups.length; i < l; i++) {
      const group = groups[i];
      this.addGroup(group.start, group.count, group.materialIndex);
    }
    const boundingBox = source.boundingBox;
    if (boundingBox !== null) {
      this.boundingBox = boundingBox.clone();
    }
    const boundingSphere = source.boundingSphere;
    if (boundingSphere !== null) {
      this.boundingSphere = boundingSphere.clone();
    }
    this.drawRange.start = source.drawRange.start;
    this.drawRange.count = source.drawRange.count;
    this.userData = source.userData;
    // three's geometry subclasses add this line in their own copy().
    this.parameters = Object.assign({}, source.parameters);
    return this;
  }

  dispose(): void {}
}

const _m1 = /*@__PURE__*/ new Matrix4();
const _offset = /*@__PURE__*/ new Vector3();
const _box = /*@__PURE__*/ new Box3();
const _vector = /*@__PURE__*/ new Vector3();
const _vector2 = /*@__PURE__*/ new Vector2();
