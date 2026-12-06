import assert from 'node:assert/strict';
import test from 'node:test';
import { DRONE_ACCENT_PALETTE } from '../game/farmEngine.ts';
import { floatingIslandSurface, islandDimensions } from '../scene/floatingIsland.ts';
import { buildFarmGeometryContent } from './index.ts';

test('procedural farm content passes the public Zorza mesh builder for every farm size in the showcase', () => {
  for (const size of [3, 10, 30]) {
    const content = buildFarmGeometryContent(size);
    const { mesh, material } = content.registry;
    assert.ok(content.meshes[mesh['crop.grassBlades']].indicesChecked);
    const island = content.meshes[mesh.island];
    assert.equal(island.vertexColors, true);
    assert.deepEqual(island.submeshes.map(group => content.materials[group.material].name), ['island.turf', 'island.cliff']);
    assert.equal(content.materials[material['island.turf']].baseColorTexture, content.registry.texture.grass);
    assert.equal(content.materials[material.sky].fog, false);
    assert.equal(content.materials[material.sky].baseColorTexture, undefined);
    assert.ok(content.meshes[mesh.stars].vertexColors);
    assert.ok(Number.isInteger(mesh['drone.shadow']));
    assert.equal(mesh['drone.reticle'], undefined);
    for (const [type, texture] of [['cloud', 'cloudVolume'], ['mist', 'mistVolume']]) {
      const volume = content.materials[material[`atmosphere.${type}`]];
      assert.equal(volume.baseColorTexture, content.registry.texture[texture]);
      assert.equal(volume.alphaMode, 'blend');
      assert.equal(volume.fog, false);
      assert.ok(Array.from({ length: 6 }, (_, view) => mesh[`atmosphere.${type}.${view}`]).every(Number.isInteger));
    }
    for (const name of ['valley', 'barn', 'barn.siloHalo', 'windmill', 'stream.water', 'farm.cart']) {
      assert.equal(mesh[name], undefined, name);
    }
    assert.equal(content.materials[material['soilDryTile@tile']].name, 'soilDryTile@tile');
    assert.equal(content.materials[material['soilWetTile@tile']].name, 'soilWetTile@tile');
    assert.equal(content.materials[content.eyeMaterial.power].name, 'drone.eye.power');
    for (const accent of DRONE_ACCENT_PALETTE) {
      assert.equal(content.materials[content.eyeMaterial[accent]].name, `drone.eye.${accent.toString(16).padStart(6, '0')}`);
    }
  }
});

test('the floating island covers the fence and forms a closed shell at every farm size', () => {
  for (const size of [3, 10, 30]) {
    const { positions, indices } = floatingIslandSurface(size);
    const { fenceHalf, depth } = islandDimensions(size);
    const corners = [[fenceHalf, fenceHalf], [-fenceHalf, fenceHalf], [-fenceHalf, -fenceHalf], [fenceHalf, -fenceHalf]];
    const coveredCorners = new Set<number>();
    const edges = new Map<string, { count: number; direction: number }>();
    let bottom = 0;
    for (let i = 0; i < indices.length; i += 3) {
      const points = indices.slice(i, i + 3).map(index => positions.slice(index * 3, index * 3 + 3));
      const [a, b, c] = points;
      bottom = Math.min(bottom, a[1], b[1], c[1]);
      if (points.every(point => point[1] === 0.025)) {
        const side = (p: number[], q: number[], x: number, z: number) => (q[2] - p[2]) * (x - p[0]) - (q[0] - p[0]) * (z - p[2]);
        assert.ok(side(a, b, c[0], c[2]) > 0);
        corners.forEach(([x, z], corner) => {
          if (side(a, b, x, z) >= -1e-8 && side(b, c, x, z) >= -1e-8 && side(c, a, x, z) >= -1e-8) coveredCorners.add(corner);
        });
      }
      for (let j = 0; j < points.length; j++) {
        const from = points[j].join(',');
        const to = points[(j + 1) % points.length].join(',');
        const forward = from < to;
        const key = forward ? `${from}:${to}` : `${to}:${from}`;
        const edge = edges.get(key) ?? { count: 0, direction: 0 };
        edge.count++;
        edge.direction += forward ? 1 : -1;
        edges.set(key, edge);
      }
    }
    assert.equal(coveredCorners.size, 4, 'each fence corner has solid ground beneath it');
    assert.equal(bottom, -depth);
    for (const edge of edges.values()) {
      assert.equal(edge.count, 2);
      assert.equal(edge.direction, 0);
    }
  }
});
