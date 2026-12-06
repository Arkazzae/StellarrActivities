import { hash2D, TILE_STEP } from './valleyLayout.ts';

// A multiple of eight keeps a vertex on every diagonal, including the 30×30 corners.
const SIDES = 40;
type Point = readonly [number, number, number];

export function islandDimensions(worldSize: number) {
  const fieldHalf = worldSize * TILE_STEP / 2;
  return {
    halfWidth: fieldHalf + 1.65,
    depth: 3.3 + fieldHalf * 0.72,
    bedSpan: fieldHalf * 2 + 0.4,
    fenceHalf: fieldHalf + 0.52,
    fenceSegments: Math.max(3, Math.min(18, Math.round(worldSize * 0.72))),
  };
}

/** A grassy shelf over a closed, faceted rock mass. The flat shelf fits the full crop grid. */
export function floatingIslandSurface(worldSize: number) {
  const { halfWidth, depth } = islandDimensions(worldSize);
  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const rings: Point[][] = [[], [], [], [], [], []];
  for (let i = 0; i < SIDES; i++) {
    const angle = 2 * Math.PI * i / SIDES;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const corner = 0.84 + Math.sin(angle * 3 + 0.5) * 0.21;
    const rim = Math.min(halfWidth / Math.max(Math.abs(cos), Math.abs(sin)),
      (halfWidth * 2 - corner) / (Math.abs(cos) + Math.abs(sin)));
    const broken = hash2D(i, 4.7) - 0.5;
    const x = cos * (rim + broken * 0.52);
    const z = sin * (rim + broken * 0.52);
    const ledge = 0.97 + broken * 0.14;
    const shoulder = 0.78 + (hash2D(i, 9.5) - 0.5) * 0.21;
    const root = 0.48 + (hash2D(i, 14.8) - 0.5) * 0.20;
    const toe = 0.19 + (hash2D(i, 24.7) - 0.5) * 0.12;
    rings[0].push([x, 0.025, z]);
    rings[1].push([x * 1.012, -0.22 + broken * 0.17, z * 1.012]);
    rings[2].push([x * ledge, -depth * 0.26 + broken * 0.42, z * ledge]);
    rings[3].push([x * shoulder - depth * 0.07, -depth * (0.50 + broken * 0.17), z * shoulder + depth * 0.04]);
    rings[4].push([x * root - depth * 0.13, -depth * (0.72 + broken * 0.14), z * root + depth * 0.09]);
    rings[5].push([x * toe - depth * 0.25, -depth * (0.91 + broken * 0.14), z * toe + depth * 0.15]);
  }

  const turf: Point = [0.63, 0.74, 0.52];
  const lip: Point = [0.31, 0.55, 0.24];
  const loam: Point = [0.205, 0.109, 0.060];
  const weathered: Point = [0.205, 0.225, 0.241];
  const slate: Point = [0.143, 0.16, 0.18];
  const deepRock: Point = [0.084, 0.107, 0.132];
  const layers = [turf, lip, loam, weathered, slate, deepRock];
  const vertex = (p: Point, color: Point, light: number) => {
    positions.push(...p);
    colors.push(color[0] * light, color[1] * light, color[2] * light);
    uvs.push(p[0] / 158 + 0.5, 0.5 - p[2] / 158);
    indices.push(indices.length);
  };

  for (let i = 0; i < SIDES; i++) {
    const next = (i + 1) % SIDES;
    const currentPoint = rings[0][i];
    const nextPoint = rings[0][next];
    vertex([0, 0.025, 0], turf, 1);
    vertex(nextPoint, turf, 1);
    vertex(currentPoint, turf, 1);
  }
  // Give the turf a thin irregular lip, then break the rock into alternating facets.
  for (let layer = 0; layer < rings.length - 1; layer++) {
    const upper = rings[layer];
    const lower = rings[layer + 1];
    for (let i = 0; i < SIDES; i++) {
      const next = (i + 1) % SIDES;
      const currentLight = 0.78 + hash2D(i + 0.2, layer + 4.3) * 0.56;
      const nextLight = 0.78 + hash2D(i + 7.5, layer + 6.7) * 0.56;
      vertex(upper[i], layers[layer], currentLight);
      vertex(upper[next], layers[layer], currentLight);
      vertex(lower[i], layers[layer + 1], currentLight);
      vertex(upper[next], layers[layer], nextLight);
      vertex(lower[next], layers[layer + 1], nextLight);
      vertex(lower[i], layers[layer + 1], nextLight);
    }
  }
  const tip: Point = [-depth * 0.28, -depth, depth * 0.17];
  const bottom = rings[rings.length - 1];
  for (let i = 0; i < SIDES; i++) {
    vertex(tip, deepRock, 0.72);
    vertex(bottom[i], deepRock, 0.92);
    vertex(bottom[(i + 1) % SIDES], deepRock, 0.92);
  }
  return { positions, colors, uvs, indices, turfIndexCount: SIDES * 9 };
}
