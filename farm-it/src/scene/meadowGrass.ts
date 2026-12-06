export const MAX_MEADOW_PATCHES = 3900;
export const MEADOW_ALPHA_CUTOFF = 0.53;
export const FOOTPATH_WIDTH = 3.35;
export const FOOTPATH_LENGTH = 10.1;

/** A small cluster of upright cutout cards, ready for either geometry builder. */
export function meadowPatchGeometry() {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const tufts = [
    [-0.46, -0.29, 0.46, 0.33, 0.24], [0.07, -0.46, 0.62, 0.48, 1.10],
    [0.46, -0.23, 0.48, 0.34, 0.51], [-0.26, 0.05, 0.67, 0.47, 2.56],
    [0.26, 0.20, 0.61, 0.42, 0.84], [-0.45, 0.42, 0.48, 0.29, 0.65],
    [0.05, 0.55, 0.55, 0.36, 1.58], [0.57, 0.38, 0.46, 0.33, 0.96],
  ];
  for (const [x, z, width, height, yaw] of tufts) {
    for (let card = 0; card < 3; card++) {
      const angle = yaw + card * Math.PI / 3;
      const dx = Math.cos(angle) * width * 0.43;
      const dz = Math.sin(angle) * width * 0.43;
      const top = height * (card === 1 ? 0.74 : 0.88);
      const leanX = Math.sin(angle) * top * 0.36;
      const leanZ = -Math.cos(angle) * top * 0.36;
      const start = positions.length / 3;
      positions.push(
        x - dx, -0.024, z - dz,
        x + dx, -0.024, z + dz,
        x + dx + leanX, top, z + dz + leanZ,
        x - dx + leanX, top, z - dz + leanZ,
      );
      uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
      indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
    }
  }
  return { positions, uvs, indices };
}

/** Six arched fronds with folded leaflets and painted green ribs. */
export function fernGeometry() {
  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let frond = 0; frond < 6; frond++) {
    const angle = frond * 2.3999632;
    const a = Math.cos(angle);
    const b = Math.sin(angle);
    const spread = 0.49 + (frond % 3) * 0.13;
    const rise = 0.39 + (frond % 2) * 0.14;
    const heightAt = (t: number) => rise * Math.sin(t * Math.PI * 0.76);
    const vertex = (side: number, along: number, y: number, light: number) => {
      positions.push(a * along - b * side, y, b * along + a * side);
      colors.push(0.030 + light * 0.076, 0.092 + light * 0.169, 0.027 + light * 0.037);
      uvs.push(side, along);
    };

    for (let segment = 0; segment < 7; segment++) {
      const t = segment / 7;
      const end = (segment + 1) / 7;
      const start = positions.length / 3;
      vertex(-0.013, spread * t, heightAt(t), 0.55);
      vertex(0.013, spread * t, heightAt(t), 0.67);
      vertex(-0.012, spread * end, heightAt(end), 0.61);
      vertex(0.012, spread * end, heightAt(end), 0.68);
      indices.push(start, start + 2, start + 1, start + 1, start + 2, start + 3);

      for (const sign of [-1, 1]) {
        const length = (0.11 + 0.12 * Math.sin(end * Math.PI)) * (1 - 0.52 * end);
        const y = heightAt(end);
        const origin = spread * end;
        const leaf = positions.length / 3;
        vertex(0, origin, y, 0.31);
        vertex(sign * length * 0.55, origin + 0.01, y + 0.009, 0.51);
        vertex(sign * length, origin + length * 0.64, y + 0.028, 0.87);
        vertex(sign * length * 0.40, origin + length * 0.66, y + 0.025, 0.59);
        vertex(sign * length * 0.47, origin + length * 0.43, y + 0.035, 0.80);
        if (sign > 0) indices.push(leaf, leaf + 4, leaf + 1, leaf + 1, leaf + 4, leaf + 2, leaf + 2, leaf + 4, leaf + 3, leaf + 3, leaf + 4, leaf);
        else indices.push(leaf, leaf + 1, leaf + 4, leaf + 1, leaf + 2, leaf + 4, leaf + 2, leaf + 3, leaf + 4, leaf + 3, leaf, leaf + 4);
      }
    }
  }
  return { positions, colors, uvs, indices };
}
