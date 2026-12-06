import { hash2D } from './valleyLayout.ts';

export const DEBRIS_KINDS = ['basalt-shard', 'sandstone-shard', 'geode-pebble', 'cyan-crystal'] as const;
export type DebrisKind = typeof DEBRIS_KINDS[number];

const palette = {
  'basalt-shard': [[0.15, 0.177, 0.222], [0.27, 0.33, 0.41], [0.036, 0.37, 0.36]],
  'sandstone-shard': [[0.36, 0.16, 0.088], [0.62, 0.33, 0.17], [0.29, 0.18, 0.20]],
  'geode-pebble': [[0.11, 0.11, 0.19], [0.22, 0.23, 0.31], [0.34, 0.15, 0.60]],
  'cyan-crystal': [[0.09, 0.17, 0.20], [0.18, 0.31, 0.32], [0.04, 0.47, 0.55]],
};

export function debrisSurface(kind: DebrisKind) {
  const seed = DEBRIS_KINDS.indexOf(kind);
  const sides = 6;
  const height = [0.84, 0.57, 0.86, 1.15][seed];
  const rings = [0, 1].map(layer => Array.from({ length: sides }, (_, i) => {
    const angle = i * 2 * Math.PI / sides + layer * 0.28;
    const radius = (layer === 0 ? 0.40 : 0.49) * (0.76 + hash2D(i, seed * 3.8 + layer) * 0.47);
    return [Math.cos(angle) * radius, -layer * height * 0.45 + height * 0.18, Math.sin(angle) * radius];
  }));
  const top = [-0.12, height * 0.52, -0.07];
  const bottom = [0.15, -height * 0.56, 0.04];
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const face = (a: number[], b: number[], c: number[], color: number[], light: number) => {
    for (const point of [a, b, c]) {
      positions.push(...point);
      colors.push(...color.map(channel => channel * light));
      indices.push(indices.length);
    }
  };
  const [stone, cut, mineral] = palette[kind];
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    const light = 0.78 + hash2D(i, seed + 13.7) * 0.44;
    face(top, rings[0][j], rings[0][i], i === seed ? mineral : cut, light);
    face(rings[0][i], rings[0][j], rings[1][i], stone, light);
    face(rings[0][j], rings[1][j], rings[1][i], i === seed ? mineral : stone, light * 0.78);
    face(bottom, rings[1][i], rings[1][j], stone, light * 0.86);
  }
  return { positions, colors, indices };
}
