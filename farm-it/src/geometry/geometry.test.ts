// Regression test for the three-free geometry port. The expected values were captured from three.js r187
// itself (the port is bit-identical to it on every geometry farm-it builds); this file does not import three,
// so it keeps guarding the port after three is removed. Run: npx tsx --test src/zorza/geometry/geometry.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BoxGeometry,
  BufferGeometry,
  CatmullRomCurve3,
  CircleGeometry,
  ConeGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  IcosahedronGeometry,
  LatheGeometry,
  mergeGeometries,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
} from './index.ts';

interface Golden {
  vertexCount: number;
  attributes: string[];
  indexCount: number;
  indexHead: number[];
  indexTail: number[];
  groups: number[][];
  /** Per attribute: [sum of |v|, sum of v · ((i mod 13) + 1)], rounded to 1e-6. */
  sums: Record<string, [number, number]>;
}

function check(g: BufferGeometry, want: Golden): void {
  assert.equal(g.attributes.position.count, want.vertexCount, 'vertex count');
  assert.deepEqual(Object.keys(g.attributes), want.attributes, 'attribute order');
  const idx = g.index ? Array.from(g.index.array) : [];
  assert.equal(idx.length, want.indexCount, 'index count');
  assert.deepEqual(idx.slice(0, 6), want.indexHead, 'first indices');
  assert.deepEqual(want.indexCount ? idx.slice(-3) : [], want.indexTail, 'last indices');
  assert.deepEqual(g.groups.map(x => [x.start, x.count, x.materialIndex]), want.groups, 'groups');
  for (const [name, [abs, weighted]] of Object.entries(want.sums)) {
    const a = g.attributes[name].array;
    let s = 0, w = 0;
    for (let i = 0; i < a.length; i++) {
      s += Math.abs(a[i]);
      w += a[i] * ((i % 13) + 1);
    }
    assert.ok(Math.abs(s - abs) <= 2e-6, `${name} sum |v| ${s} vs ${abs}`);
    assert.ok(Math.abs(w - weighted) <= 2e-6, `${name} weighted sum ${w} vs ${weighted}`);
  }
}

const PI = Math.PI;

test('BoxGeometry matches three r187 (groups per face, index winding)', () => {
  check(new BoxGeometry(2.8, 1.85, 2.2), { vertexCount: 24, attributes: ['position', 'normal', 'uv'], indexCount: 36, indexHead: [0, 2, 1, 2, 3, 1], indexTail: [22, 23, 21], groups: [[0, 6, 0], [6, 6, 1], [12, 6, 2], [18, 6, 3], [24, 6, 4], [30, 6, 5]], sums: { position: [82.2, -18.124999], normal: [24, -1], uv: [24, 160] } });
});

test('SphereGeometry with partial theta matches three r187', () => {
  check(new SphereGeometry(0.175, 14, 8, 0, PI * 2, PI * 0.5, PI * 0.5), { vertexCount: 135, attributes: ['position', 'normal', 'uv'], indexCount: 630, indexHead: [1, 0, 16, 0, 15, 16], indexTail: [119, 118, 134], groups: [], sums: { position: [32.937186, -109.301318], normal: [188.212486, -624.57894], uv: [134.535715, 922.142859] } });
});

test('open-ended ConeGeometry matches three r187', () => {
  check(new ConeGeometry(0.36, 0.95, 16, 1, true), { vertexCount: 34, attributes: ['position', 'normal', 'uv'], indexCount: 48, indexHead: [17, 18, 1, 18, 19, 2], indexTail: [32, 33, 16], groups: [[0, 48, 0]], sums: { position: [23.749369, 1.195928], normal: [51.527299, 102.167146], uv: [34, 227.125] } });
});

test('LatheGeometry (drone hull profile) matches three r187', () => {
  const pts = [[0, -0.14], [0.18, -0.14], [0.32, -0.05], [0.35, 0.03], [0.3, 0.12], [0.17, 0.17], [0, 0.18]].map(([x, y]) => new Vector2(x, y));
  check(new LatheGeometry(pts, 20), { vertexCount: 147, attributes: ['position', 'uv', 'normal'], indexCount: 720, indexHead: [0, 7, 1, 8, 1, 7], indexTail: [146, 139, 145], groups: [], sums: { position: [52.086608, 36.625598], uv: [147, 1008.050003], normal: [191.209419, 59.021634] } });
});

test('TubeGeometry on a centripetal CatmullRomCurve3 matches three r187', () => {
  const curve = new CatmullRomCurve3([[0, 0.45, 0], [0.02, 0.54, 0.01], [0.08, 0.62, -0.02], [0.14, 0.61, -0.05]].map(([x, y, z]) => new Vector3(x, y, z)));
  check(new TubeGeometry(curve, 10, 0.042, 7, false), { vertexCount: 88, attributes: ['position', 'normal', 'uv'], indexCount: 420, indexHead: [0, 8, 1, 8, 9, 1], indexTail: [86, 87, 79], groups: [], sums: { position: [57.094009, 371.3843], normal: [128.602023, 81.044704], uv: [88.000001, 604.628579] } });
});

test('ExtrudeGeometry with bevel (barn roof) matches three r187', () => {
  const s = new Shape();
  s.moveTo(-1.58, 0); s.lineTo(-1.05, 0.78); s.lineTo(0, 1.16); s.lineTo(1.05, 0.78); s.lineTo(1.58, 0); s.closePath();
  const g = new ExtrudeGeometry(s, { depth: 2.48, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 2 });
  check(g, { vertexCount: 168, attributes: ['position', 'uv', 'normal'], indexCount: 0, indexHead: [], indexTail: [], groups: [[0, 18, 0], [18, 150, 1]], sums: { position: [486.018609, 2116.051804], uv: [322.232123, -115.352973], normal: [234.436547, 325.606333] } });
});

test('ShapeGeometry of a bezier leaf (earcut) matches three r187', () => {
  const s = new Shape();
  s.moveTo(0, 0); s.bezierCurveTo(0.2, 0.07, 0.17, 0.23, 0, 0.32); s.bezierCurveTo(-0.17, 0.23, -0.2, 0.07, 0, 0);
  check(new ShapeGeometry(s, 5), { vertexCount: 10, attributes: ['position', 'normal', 'uv'], indexCount: 24, indexHead: [1, 0, 9, 9, 8, 7], indexTail: [3, 1, 7], groups: [], sums: { position: [2.44, 9.94896], normal: [10, 61], uv: [2.44, 10.44272] } });
});

test('IcosahedronGeometry detail 1 (smooth normals, seam UVs) matches three r187', () => {
  check(new IcosahedronGeometry(0.72, 1), { vertexCount: 240, attributes: ['position', 'normal', 'uv'], indexCount: 0, indexHead: [], indexTail: [], groups: [], sums: { position: [253.137465, -15.22655], normal: [351.579813, -21.147988], uv: [246.000002, 1728.602711] } });
});

test('mergeGeometries with groups matches three r187', () => {
  const g = mergeGeometries([
    new BoxGeometry(0.36, 0.01, 0.044),
    new CylinderGeometry(0.028, 0.028, 0.024, 10).translate(0, 0.01, 0),
    new CircleGeometry(0.2, 18).rotateX(-PI / 2),
  ], true);
  assert.ok(g);
  check(g, { vertexCount: 108, attributes: ['position', 'normal', 'uv'], indexCount: 210, indexHead: [0, 2, 1, 2, 3, 1], indexTail: [106, 107, 88], groups: [[0, 36, 0], [36, 120, 1], [156, 54, 2]], sums: { position: [12.034301, 1.732074], normal: [113.255006, 145.189266], uv: [109.5, 736.22118] } });
});
