import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readGlbBytes } from './glb.ts';

const ISLANDS = ['moonlet', 'red-canyon', 'frost-cobalt', 'basalt', 'amethyst', 'verdant', 'gold-geode', 'obsidian'];
const DEBRIS = ['basalt-shard', 'sandstone-shard', 'geode-pebble', 'cyan-crystal'];

function assetOf(id: string) {
  const file = readFileSync(new URL(`../scene/spaceAssets/${id}.glb`, import.meta.url));
  const buffer = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer;
  return readGlbBytes(buffer);
}

function finite(stream: Float32Array | Uint32Array, label: string): void {
  for (let i = 0; i < stream.length; i++) {
    assert.ok(Number.isFinite(stream[i]), `${label}[${i}] is finite`);
  }
}

test('every island and debris asset decodes to one finite mesh, a material and an image', () => {
  for (const id of [...ISLANDS, ...DEBRIS]) {
    const asset = assetOf(id);
    finite(asset.streams.positions, `${id} positions`);
    finite(asset.streams.normals, `${id} normals`);
    if (asset.streams.uvs) finite(asset.streams.uvs, `${id} uvs`);
    for (const index of asset.streams.indices) {
      assert.ok(index < asset.streams.positions.length / 3, `${id} index in range`);
    }
    assert.ok(asset.image, `${id} carries a base-colour image`);
    assert.ok(asset.image.bytes.length > 0, `${id} image has bytes`);
    const { color, roughness, metallic, alphaMode, doubleSided } = asset.material;
    assert.ok(color.length === 4 && color.every(Number.isFinite), `${id} material colour`);
    assert.ok(Number.isFinite(roughness) && Number.isFinite(metallic), `${id} material factors`);
    assert.ok(['opaque', 'mask', 'blend'].includes(alphaMode), `${id} alpha mode`);
    assert.equal(typeof doubleSided, 'boolean', `${id} double sided`);
  }
});

test('normals stay unit length after the node transform bake', () => {
  for (const id of [...ISLANDS, ...DEBRIS]) {
    const { normals } = assetOf(id).streams;
    for (let i = 0; i < normals.length; i += 3) {
      const length = Math.hypot(normals[i], normals[i + 1], normals[i + 2]);
      assert.ok(Math.abs(length - 1) < 1e-3, `${id} normal ${i / 3} is unit length`);
    }
  }
});