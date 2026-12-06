// Ported from three.js r187 (https://github.com/mrdoob/three.js), MIT License,
// Copyright © 2010-2026 three.js authors. Full MIT text: ./LICENSE-three.txt (three's LICENSE).
//
// mergeGeometries / mergeAttributes from examples/jsm/utils/BufferGeometryUtils.js. Same validation (all
// indexed or none, same attribute set, same array type / itemSize / normalized) and the same output: index
// offsets, attribute order of the first geometry, one group per input when `useGroups`. Morph attributes and
// interleaved attributes are not ported (farm-it has neither); a failed merge returns null and logs, as three.

import { BufferAttribute, BufferGeometry } from './core.ts';
import type { AttributeArray } from './core.ts';

export function mergeGeometries(geometries: BufferGeometry[], useGroups = false): BufferGeometry | null {
  const isIndexed = geometries[0].index !== null;
  const attributesUsed = new Set(Object.keys(geometries[0].attributes));
  const attributes: Record<string, BufferAttribute[]> = {};
  const mergedGeometry = new BufferGeometry();
  let offset = 0;
  for (let i = 0; i < geometries.length; ++i) {
    const geometry = geometries[i];
    let attributesCount = 0;
    // ensure that all geometries are indexed, or none
    if (isIndexed !== (geometry.index !== null)) {
      console.error('BufferGeometryUtils: .mergeGeometries() failed with geometry at index ' + i + '. All geometries must have compatible attributes; make sure index attribute exists among all geometries, or in none of them.');
      return null;
    }
    // gather attributes, exit early if they're different
    for (const name in geometry.attributes) {
      if (!attributesUsed.has(name)) {
        console.error('BufferGeometryUtils: .mergeGeometries() failed with geometry at index ' + i + '. All geometries must have compatible attributes; make sure "' + name + '" attribute exists among all geometries, or in none of them.');
        return null;
      }
      if (attributes[name] === undefined) attributes[name] = [];
      attributes[name].push(geometry.attributes[name]);
      attributesCount++;
    }
    // ensure geometries have the same number of attributes
    if (attributesCount !== attributesUsed.size) {
      console.error('BufferGeometryUtils: .mergeGeometries() failed with geometry at index ' + i + '. Make sure all geometries have the same number of attributes.');
      return null;
    }
    if (useGroups) {
      let count: number;
      if (isIndexed) {
        count = geometry.index!.count;
      } else if (geometry.attributes.position !== undefined) {
        count = geometry.attributes.position.count;
      } else {
        console.error('BufferGeometryUtils: .mergeGeometries() failed with geometry at index ' + i + '. The geometry must have either an index or a position attribute');
        return null;
      }
      mergedGeometry.addGroup(offset, count, i);
      offset += count;
    }
  }
  // merge indices
  if (isIndexed) {
    let indexOffset = 0;
    const mergedIndex: number[] = [];
    for (let i = 0; i < geometries.length; ++i) {
      const index = geometries[i].index!;
      for (let j = 0; j < index.count; ++j) {
        mergedIndex.push(index.getX(j) + indexOffset);
      }
      indexOffset += geometries[i].attributes.position.count;
    }
    mergedGeometry.setIndex(mergedIndex);
  }
  // merge attributes
  for (const name in attributes) {
    const mergedAttribute = mergeAttributes(attributes[name]);
    if (!mergedAttribute) {
      console.error('BufferGeometryUtils: .mergeGeometries() failed while trying to merge the ' + name + ' attribute.');
      return null;
    }
    mergedGeometry.setAttribute(name, mergedAttribute);
  }
  return mergedGeometry;
}

export function mergeAttributes(attributes: BufferAttribute[]): BufferAttribute | null {
  let TypedArray: (new (n: number) => AttributeArray) | undefined;
  let itemSize: number | undefined;
  let normalized: boolean | undefined;
  let arrayLength = 0;
  for (let i = 0; i < attributes.length; ++i) {
    const attribute = attributes[i];
    if (TypedArray === undefined) TypedArray = attribute.array.constructor as new (n: number) => AttributeArray;
    if (TypedArray !== attribute.array.constructor) {
      console.error('BufferGeometryUtils: .mergeAttributes() failed. BufferAttribute.array must be of consistent array types across matching attributes.');
      return null;
    }
    if (itemSize === undefined) itemSize = attribute.itemSize;
    if (itemSize !== attribute.itemSize) {
      console.error('BufferGeometryUtils: .mergeAttributes() failed. BufferAttribute.itemSize must be consistent across matching attributes.');
      return null;
    }
    if (normalized === undefined) normalized = attribute.normalized;
    if (normalized !== attribute.normalized) {
      console.error('BufferGeometryUtils: .mergeAttributes() failed. BufferAttribute.normalized must be consistent across matching attributes.');
      return null;
    }
    arrayLength += attribute.count * itemSize;
  }
  const array = new TypedArray!(arrayLength);
  const result = new BufferAttribute(array, itemSize!, normalized);
  let offset = 0;
  for (let i = 0; i < attributes.length; ++i) {
    const attribute = attributes[i];
    array.set(attribute.array, offset);
    offset += attribute.count * itemSize!;
  }
  return result;
}
