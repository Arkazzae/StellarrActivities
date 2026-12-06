type Point = readonly [number, number, number];
type Ring = readonly [width: number, height: number, furrow: number];
export type PumpkinModel = 'fruit' | 'giant' | 'wilted' | 'sprout';

const FRUIT_RINGS: readonly Ring[] = [
  [.17, .018, .06], [.29, .039, .10], [.374, .095, .14], [.427, .18, .16],
  [.443, .279, .17], [.428, .378, .16], [.388, .466, .17], [.317, .527, .17],
  [.232, .557, .17], [.142, .561, .13], [.071, .533, .07], [.034, .523, .02],
];
const GIANT_RINGS: readonly Ring[] = [
  [.176, .022, .05], [.296, .048, .10], [.377, .127, .14], [.428, .227, .18],
  [.451, .356, .17], [.445, .475, .17], [.408, .573, .18], [.325, .646, .20],
  [.235, .679, .17], [.142, .673, .13], [.070, .639, .07], [.038, .628, .02],
];
const WILTED_RINGS: readonly Ring[] = [
  [.172, .017, .05], [.285, .03, .15], [.376, .07, .19], [.414, .142, .17],
  [.392, .228, .24], [.334, .289, .27], [.275, .309, .30], [.217, .278, .27],
  [.150, .202, .18], [.075, .152, .10], [.028, .146, .04],
];

const clamp = (n: number) => Math.min(1, Math.max(0, n));
function linear(hex: number): Point {
  const channel = (value: number) => {
    const scale = value / 255;
    return scale <= 0.04045 ? scale / 12.92 : ((scale + .055) / 1.055) ** 2.4;
  };
  return [channel((hex >>> 16) & 255), channel((hex >>> 8) & 255), channel(hex & 255)];
}
const mix = (a: Point, b: Point, t: number): Point => [
  a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t,
];

const FRUIT_PALETTE = [0x8c321b, 0xce5822, 0xf0a24b, 0x86602e].map(linear);
const GIANT_PALETTE = [0x84311d, 0xc94f21, 0xf0923a, 0x80552c].map(linear);
const WILTED_PALETTE = [0x35271f, 0x7d5539, 0xa57b51, 0x3c2b21].map(linear);
const WOOD = [0x514228, 0x766747, 0xab9267, 0xc8ae7d].map(linear);
const GREEN = [0x2d4d32, 0x4e713e, 0x779450, 0xa2ad62].map(linear);
const DRY = [0x49341e, 0x73502d, 0x9f763f, 0xb39058].map(linear);

interface Surface {
  positions: number[];
  uvs: number[];
  colors: number[];
  indices: number[];
}

function addVertex(mesh: Surface, at: Point, color: Point, u: number, v: number): number {
  const index = mesh.positions.length / 3;
  mesh.positions.push(...at);
  mesh.colors.push(...color);
  mesh.uvs.push(u, v);
  return index;
}

function loftFruit(mesh: Surface, model: Exclude<PumpkinModel, 'sprout'>): void {
  const giant = model === 'giant';
  const wilted = model === 'wilted';
  const rings = wilted ? WILTED_RINGS : giant ? GIANT_RINGS : FRUIT_RINGS;
  const [grooveColor, rind, shoulder, stemScar] = wilted ? WILTED_PALETTE : giant ? GIANT_PALETTE : FRUIT_PALETTE;
  const segments = (giant ? 10 : wilted ? 8 : 9) * 5;
  const angles = [0, .13, .33, .58, .81];
  for (const [row, [width, height, furrow]] of rings.entries()) {
    const t = row / (rings.length - 1);
    for (let col = 0; col < segments; col++) {
      const lobe = Math.floor(col / 5);
      const section = angles[col % 5];
      const a = (lobe + section) * Math.PI * 10 / segments;
      const theta = a + .028 * Math.sin(a * 3 + t * 5) + .022 * Math.sin(a * 7 - t * 4);
      const rib = Math.sin(section * Math.PI) ** .78;
      const asymmetry = 1 + .042 * Math.sin(theta * 3 + .24) + .026 * Math.cos(theta * 5 + t * 3);
      const creased = wilted ? 1 + .133 * Math.sin(theta * 5 - row * 1.3) : 1;
      const radial = width * (1 - furrow * (1 - rib)) * asymmetry * creased;
      const x = Math.cos(theta) * radial + .024 * t * t;
      const z = Math.sin(theta) * radial * (giant ? 1 : .94) - .019 * t;
      const shoulders = Math.sin(t * Math.PI);
      const sag = wilted
        ? .073 * Math.sin(theta + .8) * shoulders
        : (.012 * Math.sin(theta * 3 + .8) + .011 * Math.sin(theta * 7 - t * 5)) * shoulders;
      const y = Math.max(.008, height + sag + (rib - .5) * .028 * shoulders);

      const lobeTone = Math.sin(lobe * 2.4) * rib;
      const warmPatch = .19 + .18 * lobeTone + .13 * Math.sin(theta * 3 + t * 11)
        + .065 * Math.cos(theta * 7 - t * 17);
      const base = mix(rind, shoulder, clamp(warmPatch + .36 * shoulders));
      const bruise = wilted ? .30 * Math.max(0, Math.sin(theta * 4 - t * 19)) : 0;
      const shade = .59 * (1 - rib) + .35 * Math.max(0, 1 - t * 4) + bruise;
      const scar = clamp((row - rings.length + 4) * (wilted ? .33 : .20) + .08 * (1 - rib));
      const color = mix(mix(base, grooveColor, clamp(shade)), stemScar, scar);
      addVertex(mesh, [x, y, z], color, col / segments, t);
    }
  }
  for (let row = 0; row < rings.length - 1; row++) {
    for (let col = 0; col < segments; col++) {
      const left = row * segments + col;
      const right = row * segments + (col + 1) % segments;
      mesh.indices.push(left, left + segments, right, right, left + segments, right + segments);
    }
  }
  const bottom = addVertex(mesh, [0, .012, 0], grooveColor, .5, 0);
  const crown = addVertex(mesh, [.024, rings.at(-1)![1] - .01, -.019], stemScar, .5, 1);
  const last = (rings.length - 1) * segments;
  for (let col = 0; col < segments; col++) {
    const next = (col + 1) % segments;
    mesh.indices.push(bottom, col, next, crown, last + next, last + col);
  }
}

/** A curved, tapered tube with a cut on its tip. */
function stem(mesh: Surface, path: Point[], radii: number[], palette: Point[], sides = 6): void {
  const first = mesh.positions.length / 3;
  for (const [row, p] of path.entries()) {
    const a = path[Math.max(0, row - 1)];
    const b = path[Math.min(path.length - 1, row + 1)];
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const len = Math.hypot(dx, dy, dz);
    const forward: Point = [dx / len, dy / len, dz / len];
    // Use the same reference axis along the stem so adjacent rings stay aligned.
    const cross: Point = [forward[1], -forward[0], 0];
    const length = Math.hypot(...cross);
    const right: Point = [cross[0] / length, cross[1] / length, cross[2] / length];
    const up: Point = [
      forward[1] * right[2] - forward[2] * right[1],
      forward[2] * right[0] - forward[0] * right[2],
      forward[0] * right[1] - forward[1] * right[0],
    ];
    for (let col = 0; col < sides; col++) {
      const a = col * Math.PI * 2 / sides + row * .07;
      const radius = radii[row] * (col % 2 === 0 ? 1 : .9);
      const x = Math.cos(a) * radius;
      const y = Math.sin(a) * radius;
      const center: Point = [p[0] + right[0] * x + up[0] * y, p[1] + right[1] * x + up[1] * y, p[2] + right[2] * x + up[2] * y];
      const color = palette[row === path.length - 1 ? 2 : col % 3 === 1 ? 0 : 1];
      addVertex(mesh, center, color, col / sides, row / (path.length - 1));
      if (row + 1 < path.length) {
        const old = first + row * sides + col;
        const next = first + row * sides + (col + 1) % sides;
        mesh.indices.push(old, next, old + sides, next, next + sides, old + sides);
      }
    }
  }
  const last = first + (path.length - 1) * sides;
  const cap = addVertex(mesh, path[path.length - 1], palette[3], .5, 1);
  const lip = cap + 1;
  for (let i = 0; i < sides; i++) {
    const p = (last + i) * 3;
    addVertex(mesh, [mesh.positions[p], mesh.positions[p + 1], mesh.positions[p + 2]], palette[2], i / sides, 1);
    mesh.indices.push(cap, lip + i, lip + (i + 1) % sides);
  }
}

const LEAF_RIM: Point[] = [
  [.025, -.14, .02], [.22, -.43, .06], [.32, -.38, .08], [.39, -.54, -.01],
  [.54, -.38, .11], [.65, -.41, .05], [.72, -.24, .12], [.87, -.28, .04],
  [.9, -.09, .12], [1, 0, .1], [.87, .135, .12], [.80, .15, .16],
  [.78, .35, .065], [.61, .30, .11], [.51, .49, .02], [.36, .35, .09],
  [.25, .48, .015], [.16, .27, .08], [.025, .14, .03],
];

function leaf(mesh: Surface, base: Point, angle: number, size: number, lift: number, palette: Point[]): void {
  const x = Math.cos(angle), z = Math.sin(angle);
  const at = (u: number, v: number, h: number): Point =>
    [base[0] + size * (u * x - v * z), base[1] + size * h + lift * u, base[2] + size * (u * z + v * x)];
  const joint = addVertex(mesh, at(0, 0, .014), palette[0], 0, .5);
  const mid = addVertex(mesh, at(.46, 0, .19), palette[2], .46, .5);
  const border = LEAF_RIM.map(([u, v, h], i) =>
    addVertex(mesh, at(u, v, h), palette[i % 4 === 1 ? 1 : i % 4 === 2 ? 2 : 0], u, .5 + v));
  mesh.indices.push(mid, border[0], joint);
  for (let i = 0; i + 1 < border.length; i++) mesh.indices.push(mid, border[i + 1], border[i]);
  mesh.indices.push(mid, joint, border.at(-1)!);

  for (const [start, endU, endV, endH] of [
    [.045, .92, 0, .10], [.27, .57, -.33, .083], [.28, .46, .36, .05],
    [.50, .79, -.22, .095], [.53, .71, .24, .10],
  ]) {
    const veinWidth = .011 * (endV === 0 ? 1.35 : .75);
    const first = addVertex(mesh, at(start, -veinWidth, .15), palette[2], start, .49);
    const second = addVertex(mesh, at(start, veinWidth, .15), palette[3], start, .51);
    const tip = addVertex(mesh, at(endU, endV, endH + .023), palette[2], endU, .5 + endV);
    mesh.indices.push(first, second, tip);
  }
}

function vineCurl(mesh: Surface, center: Point, size: number): void {
  const curls = 13;
  const path: Point[] = [[center[0] - .15, center[1] - .045, center[2] + .07]];
  for (let i = 0; i <= curls; i++) {
    const progress = i / curls;
    const theta = (progress * 2.35 - .78) * Math.PI;
    const r = size * (1 - progress * .72);
    path.push([
      center[0] + Math.cos(theta) * r,
      center[1] + Math.sin(theta) * r * .78 + progress * .035,
      center[2] - progress * .055,
    ]);
  }
  stem(mesh, path, path.map((_, i) => .010 - .006 * i / path.length), GREEN, 5);
}

export function pumpkinSurface(model: PumpkinModel): Surface {
  const mesh: Surface = { positions: [], uvs: [], colors: [], indices: [] };
  if (model === 'sprout') {
    for (const [direction, size, lift] of [[.28, .26, .15], [2.78, .235, .11], [4.67, .205, .14]]) {
      const root: Point = [Math.cos(direction) * .042, .065, Math.sin(direction) * .042];
      stem(mesh, [[0, .009, 0], [root[0] * .6, .048, root[2] * .6], root], [.015, .012, .008], GREEN, 5);
      leaf(mesh, root, direction, size, lift, GREEN);
    }
    return mesh;
  }

  loftFruit(mesh, model);
  if (model === 'wilted') {
    stem(mesh, [[.025, .14, -.020], [.062, .245, -.028], [.117, .280, -.062], [.156, .241, -.096]],
      [.041, .038, .034, .031], DRY);
    leaf(mesh, [.22, .050, .245], 1.30, .243, -.052, DRY);
    leaf(mesh, [-.24, .030, -.20], -2.52, .2, -.018, DRY);
    return mesh;
  }

  const y = model === 'giant' ? .61 : .51;
  const stemScale = model === 'giant' ? .76 : 1;
  stem(mesh, [[.023, y, -.015], [.02, y + .065 * stemScale, -.023], [.036, y + .134 * stemScale, -.038],
    [.074, y + .181 * stemScale, -.049], [.104, y + .192 * stemScale, -.050]],
    [.060, .052, .044, .034, .034].map(r => r * stemScale), WOOD, 7);
  const size = model === 'giant' ? .18 : .28;
  leaf(mesh, [.22, .081, .275], 1.12, size, .025, GREEN);
  leaf(mesh, [-.255, .115, -.214], -2.80, size * .82, .047, GREEN);
  vineCurl(mesh, [.404, .106, -.175], model === 'giant' ? .060 : .076);
  return mesh;
}
