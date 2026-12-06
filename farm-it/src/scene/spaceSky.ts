import { hash2D } from './valleyLayout.ts';

type Direction = [number, number, number];

function skyColor(x: number, y: number, z: number): Direction {
  const azimuth = Math.atan2(z, x);
  const tilt = 0.16 * Math.sin(azimuth * 2 - 0.9) + 0.14 * Math.cos(azimuth);
  const band = Math.exp(-5.9 * (y - tilt + 0.1) ** 2);
  const violet = Math.exp(-7 * (1 - (-0.85 * x - 0.11 * y + 0.36 * z))) * band;
  const blue = Math.exp(-8 * (1 - (0.18 * x - 0.12 * y - 0.90 * z))) * band;
  return [
    0.008 + band * 0.012 + violet * 0.069 + blue * 0.008,
    0.013 + band * 0.021 + violet * 0.015 + blue * 0.038,
    0.031 + band * 0.055 + violet * 0.10 + blue * 0.10,
  ];
}

const unit = (p: Direction): Direction => {
  const length = Math.hypot(...p);
  return [p[0] / length, p[1] / length, p[2] / length];
};

export function skyboxSurface() {
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const divisions = 24;
  const corners = divisions + 1;
  for (const axis of [0, 1, 2]) {
    const right = (axis + 1) % 3;
    const up = (axis + 2) % 3;
    for (const sign of [-1, 1]) {
      const offset = positions.length / 3;
      for (let y = 0; y <= divisions; y++) {
        for (let x = 0; x <= divisions; x++) {
          const pos: Direction = [0, 0, 0];
          pos[axis] = sign;
          pos[right] = sign * (x / divisions * 2 - 1);
          pos[up] = y / divisions * 2 - 1;
          colors.push(...skyColor(...unit(pos)));
          positions.push(...pos.map(v => v * 300));
          if (y === divisions || x === divisions) continue;
          const i = offset + y * corners + x;
          indices.push(i, i + 1, i + corners, i + 1, i + corners + 1, i + corners);
        }
      }
    }
  }
  return { positions, colors, indices };
}

export function starSurface() {
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const radius = 280;
  const count = 2048;
  const sides = 6;
  for (let i = 0; i < count; i++) {
    const y = 1 - (i + 0.5) * 2 / count;
    const azimuth = i * 2.399963 + (hash2D(i, 2.7) - 0.5) * 0.07;
    const base = Math.sqrt(1 - y * y);
    const x = Math.cos(azimuth) * base;
    const z = Math.sin(azimuth) * base;
    const background = skyColor(x, y, z);
    const power = hash2D(i, 19.8) ** 4;
    const size = 0.095 + power * 0.31;
    const brightness = 0.05 + power * 0.72;
    const warm = i % 7 === 0;
    const center = positions.length / 3;
    positions.push(x * radius, y * radius, z * radius);
    colors.push(brightness * (warm ? 1 : 0.70), brightness * (warm ? 0.73 : 0.87), brightness * (warm ? 0.42 : 1));
    for (let side = 0; side < sides; side++) {
      const angle = side * Math.PI * 2 / sides;
      const right = Math.cos(angle) * size;
      const up = Math.sin(angle) * size;
      positions.push(
        x * radius - Math.sin(azimuth) * right - y * Math.cos(azimuth) * up,
        y * radius + base * up,
        z * radius + Math.cos(azimuth) * right - y * Math.sin(azimuth) * up,
      );
      colors.push(...background);
      indices.push(center, center + 1 + side, center + 1 + (side + 1) % sides);
    }
  }
  return { positions, colors, indices };
}
