// Port of src/scene/cropGeometries.ts onto the three-free geometry module: only these import lines differ.
import { fernGeometry } from '../scene/meadowGrass.ts';
import * as THREE from '../geometry/index.ts';
import { mergeGeometries } from '../geometry/index.ts';

import { pumpkinSurface, type PumpkinModel } from '../scene/pumpkinGeometry.ts';

export interface BotanicalGeometryBundle {
  grassBlades: THREE.BufferGeometry;
  wheatEars: THREE.BufferGeometry;
  bushWood: THREE.BufferGeometry;
  bushFoliage: THREE.BufferGeometry;
  bushBerries: THREE.BufferGeometry;
  treeTrunk: THREE.BufferGeometry;
  treeCanopy: THREE.BufferGeometry;
  treeApples: THREE.BufferGeometry;
  carrotRoots: THREE.BufferGeometry;
  carrotFronds: THREE.BufferGeometry;
  pumpkin: THREE.BufferGeometry;
  giantPumpkin: THREE.BufferGeometry;
  wiltedPumpkin: THREE.BufferGeometry;
  pumpkinSprout: THREE.BufferGeometry;
  sunflowerStalk: THREE.BufferGeometry;
  sunflowerDisc: THREE.BufferGeometry;
  sunflowerPetals: THREE.BufferGeometry;
  cactusBody: THREE.BufferGeometry;
  cactusFlower: THREE.BufferGeometry;
  valleyPineTrunk: THREE.BufferGeometry;
  valleyPineCanopy: THREE.BufferGeometry;
  valleyOakTrunk: THREE.BufferGeometry;
  valleyOakCanopy: THREE.BufferGeometry;
  woodlandShrub: THREE.BufferGeometry;
  woodlandHazel: THREE.BufferGeometry;
  woodlandFern: THREE.BufferGeometry;
  dispose: () => void;
}

const _cA = new THREE.Color();
const _cB = new THREE.Color();
const _cOut = new THREE.Color();

function ensureNonIndexedAndNorm(raw: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = raw.index ? raw.toNonIndexed() : raw.clone();
  if (!g.attributes.normal) {
    g.computeVertexNormals();
  }
  const count = g.attributes.position.count;
  if (!g.attributes.uv) {
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  if (!g.attributes.color) {
    const arr = new Float32Array(count * 3);
    arr.fill(1);
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  }
  // Keep only canonical attributes so mergeGeometries never rejects mismatches
  for (const key of Object.keys(g.attributes)) {
    if (key !== 'position' && key !== 'normal' && key !== 'uv' && key !== 'color') {
      g.deleteAttribute(key);
    }
  }
  return g;
}

function paintVerticalGradient(
  raw: THREE.BufferGeometry,
  bottomHex: number,
  topHex: number,
  minY?: number,
  maxY?: number,
): THREE.BufferGeometry {
  const g = ensureNonIndexedAndNorm(raw);
  const pos = g.attributes.position;
  let lo = minY ?? Infinity;
  let hi = maxY ?? -Infinity;
  if (minY === undefined || maxY === undefined) {
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      if (minY === undefined && y < lo) lo = y;
      if (maxY === undefined && y > hi) hi = y;
    }
  }
  const span = Math.max(0.0001, hi - lo);
  _cA.setHex(bottomHex);
  _cB.setHex(topHex);
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const t = THREE.MathUtils.clamp((pos.getY(i) - lo) / span, 0, 1);
    _cOut.copy(_cA).lerp(_cB, t);
    colors[i * 3] = _cOut.r;
    colors[i * 3 + 1] = _cOut.g;
    colors[i * 3 + 2] = _cOut.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

function paintSolid(raw: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const g = ensureNonIndexedAndNorm(raw);
  _cA.setHex(hex);
  const count = g.attributes.position.count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = _cA.r;
    colors[i * 3 + 1] = _cA.g;
    colors[i * 3 + 2] = _cA.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

function mergeNormalized(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const normalized = parts.map((p) => ensureNonIndexedAndNorm(p));
  const merged = mergeGeometries(normalized, false);
  parts.forEach((p) => p.dispose());
  normalized.forEach((n) => n.dispose());
  if (!merged) {
    throw new Error('Failed to merge normalized botanical geometries');
  }
  merged.computeBoundingSphere();
  return merged;
}

/** Creates an arched, tapering botanical blade/frond strip curved naturally outward. */
function makeCurvedBlade(
  width: number,
  height: number,
  arch: number,
  segments = 5,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const ringPts: [THREE.Vector3, THREE.Vector3][] = [];

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const halfW = width * 0.5 * (1 - Math.pow(t, 1.35)) * (0.85 + Math.sin(t * Math.PI) * 0.35);
    const y = Math.sin(t * Math.PI * 0.54) * height;
    const z = Math.pow(t, 1.75) * arch;
    const cup = Math.sin(t * Math.PI) * width * 0.14;
    ringPts.push([
      new THREE.Vector3(-halfW, y, z + cup),
      new THREE.Vector3(halfW, y, z + cup),
    ]);
  }

  for (let i = 0; i < segments; i++) {
    const [l0, r0] = ringPts[i];
    const [l1, r1] = ringPts[i + 1];
    const v0 = i / segments;
    const v1 = (i + 1) / segments;
    // Triangle 1
    positions.push(l0.x, l0.y, l0.z, r0.x, r0.y, r0.z, r1.x, r1.y, r1.z);
    uvs.push(0, v0, 1, v0, 1, v1);
    // Triangle 2
    positions.push(l0.x, l0.y, l0.z, r1.x, r1.y, r1.z, l1.x, l1.y, l1.z);
    uvs.push(0, v0, 1, v1, 0, v1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

/** Creates a broad heart/teardrop botanical leaf with gentle midrib cup and arch. */
function makeBroadLeaf(width: number, length: number, droop = 0.08): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.bezierCurveTo(width * 0.65, length * 0.22, width * 0.55, length * 0.72, 0, length);
  shape.bezierCurveTo(-width * 0.55, length * 0.72, -width * 0.65, length * 0.22, 0, 0);

  const geo = new THREE.ShapeGeometry(shape, 5);
  // Rotate from XY to XZ (+Z outward) and sculpt gentle arch + midrib fold
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = -pos.getZ(i);
    const t = THREE.MathUtils.clamp(z / length, 0, 1);
    const archY = Math.sin(t * Math.PI) * droop * 0.65 - t * t * droop + Math.abs(x) * 0.14;
    pos.setXYZ(i, x, archY, z);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Creates a softly ruffled organic foliage puff sphere. */
function makeOrganicPuff(radius: number, detail: number, seed: number): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(radius, detail);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n =
      1 +
      0.11 * Math.sin(x * 7.1 + seed) * Math.cos(z * 6.3 - seed) +
      0.07 * Math.cos(y * 8.4 + seed * 1.7);
    pos.setXYZ(i, x * n, y * n * 0.9, z * n);
  }
  geo.computeVertexNormals();
  return geo;
}

function makePumpkinGeometry(model: PumpkinModel): THREE.BufferGeometry {
  const { positions, colors, uvs, indices } = pumpkinSurface(model);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** Creates an 8-fluted star-ribbed saguaro cactus column with domed crown and 2 curved elbow arms. */
function makeSculptedCactus(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // 1. Fluted main column with rounded domed top
  const fluteSegs = 32;
  const hSegs = 12;
  const body = new THREE.CylinderGeometry(0.135, 0.145, 0.68, fluteSegs, hSegs, false);
  body.translate(0, 0.34, 0);
  const bNon = body.toNonIndexed();
  body.dispose();

  const pos = bNon.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const grooveCol = new THREE.Color(0x215c36);
  const ridgeCol = new THREE.Color(0x52b068);
  const tipCol = new THREE.Color(0x74cc7e);

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const r = Math.hypot(x, z);
    const theta = Math.atan2(z, x);
    const rib = 0.5 + 0.5 * Math.cos(theta * 8); // 8 saguaro flutes

    // Dome top gently above y=0.58
    let domeScale = 1;
    if (y > 0.56) {
      const t = (y - 0.56) / 0.12;
      domeScale = Math.cos(t * Math.PI * 0.42);
      y = 0.56 + Math.sin(t * Math.PI * 0.5) * 0.16;
    }

    if (r > 0.005) {
      const fluteMult = (0.84 + 0.24 * Math.pow(rib, 1.3)) * domeScale;
      x *= fluteMult;
      z *= fluteMult;
    } else if (y > 0.6) {
      y = 0.725;
    }

    pos.setXYZ(i, x, y, z);
    _cOut.copy(grooveCol).lerp(ridgeCol, rib);
    if (y > 0.5) _cOut.lerp(tipCol, ((y - 0.5) / 0.24) * 0.4);
    colors[i * 3] = _cOut.r;
    colors[i * 3 + 1] = _cOut.g;
    colors[i * 3 + 2] = _cOut.b;
  }
  bNon.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  bNon.computeVertexNormals();
  parts.push(bNon);

  // 2. Left & right organically curved saguaro elbow arms (TubeGeometry + rounded tip)
  const addArm = (dir: number, startY: number, reach: number, rise: number, zOff: number, rad: number) => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(dir * 0.09, startY, zOff),
      new THREE.Vector3(dir * (reach * 0.85), startY - 0.01, zOff),
      new THREE.Vector3(dir * reach, startY + 0.07, zOff),
      new THREE.Vector3(dir * reach, startY + rise, zOff),
    ]);
    const tube = new THREE.TubeGeometry(curve, 12, rad, 10, false);
    parts.push(paintVerticalGradient(tube, 0x2a7041, 0x5cc070, startY - 0.05, startY + rise + 0.05));
    const cap = new THREE.SphereGeometry(rad * 0.99, 10, 8);
    cap.translate(dir * reach, startY + rise, zOff);
    parts.push(paintSolid(cap, 0x67c777));
  };

  addArm(-1, 0.33, 0.25, 0.24, 0.02, 0.068);
  addArm(1, 0.24, 0.23, 0.21, -0.04, 0.062);

  return mergeNormalized(parts);
}

export function createBotanicalGeometries(): BotanicalGeometryBundle {
  // ---------------- 1. GRASS & GOLDEN WHEAT EARS ----------------
  const grassBladeParts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 16; i++) {
    const ang = (i / 16) * Math.PI * 2 + (i % 3) * 0.14;
    const ring = i < 6 ? 0.08 : i < 12 ? 0.21 : 0.34;
    const h = 0.36 + (i % 4) * 0.075;
    const arch = 0.11 + (i % 3) * 0.065;
    const blade = makeCurvedBlade(0.072, h, arch, 4);
    blade.rotateY(ang);
    blade.translate(Math.cos(ang) * ring, 0, Math.sin(ang) * ring);
    grassBladeParts.push(paintVerticalGradient(blade, 0x2a6125, 0x8fd64c, 0, h));
  }
  const grassBlades = mergeNormalized(grassBladeParts);

  const wheatParts: THREE.BufferGeometry[] = [];
  const earProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.036, 0.04),
    new THREE.Vector2(0.044, 0.11),
    new THREE.Vector2(0.034, 0.18),
    new THREE.Vector2(0.015, 0.23),
    new THREE.Vector2(0.0, 0.25),
  ];
  for (let i = 0; i < 7; i++) {
    const ang = (i / 7) * Math.PI * 2 + 0.3;
    const r = i === 0 ? 0.04 : 0.16 + (i % 2) * 0.11;
    const sx = Math.cos(ang) * r;
    const sz = Math.sin(ang) * r;
    const stalkH = 0.44 + (i % 3) * 0.07;

    const stalkCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(sx, 0, sz),
      new THREE.Vector3(sx + Math.cos(ang) * 0.03, stalkH * 0.55, sz + Math.sin(ang) * 0.03),
      new THREE.Vector3(sx + Math.cos(ang) * 0.1, stalkH, sz + Math.sin(ang) * 0.1),
    ]);
    const stalk = new THREE.TubeGeometry(stalkCurve, 6, 0.012, 5, false);
    wheatParts.push(paintVerticalGradient(stalk, 0x7e9438, 0xd8b84c, 0, stalkH));

    const ear = new THREE.LatheGeometry(earProfile, 7);
    ear.rotateZ(-0.42);
    ear.rotateY(-ang);
    ear.translate(sx + Math.cos(ang) * 0.1, stalkH - 0.01, sz + Math.sin(ang) * 0.1);
    wheatParts.push(paintVerticalGradient(ear, 0xc89228, 0xffe274, stalkH - 0.02, stalkH + 0.24));
  }
  const wheatEars = mergeNormalized(wheatParts);

  // ---------------- 2. BERRY BUSH ----------------
  const bushWoodParts: THREE.BufferGeometry[] = [];
  const mainStem = new THREE.CylinderGeometry(0.052, 0.082, 0.28, 7);
  mainStem.translate(0, 0.14, 0);
  bushWoodParts.push(paintVerticalGradient(mainStem, 0x3b2616, 0x6c4a2e, 0, 0.28));
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    const twig = new THREE.CylinderGeometry(0.022, 0.038, 0.24, 5);
    twig.translate(0, 0.12, 0);
    twig.rotateZ(0.55);
    twig.rotateY(a);
    twig.translate(0, 0.16, 0);
    bushWoodParts.push(paintSolid(twig, 0x5c3e26));
  }
  const bushWood = mergeNormalized(bushWoodParts);

  const bushFoliageParts: THREE.BufferGeometry[] = [];
  const bushPuffs: [number, number, number, number, number][] = [
    [0, 0.42, 0, 0.26, 1.1],
    [-0.2, 0.31, 0.12, 0.2, 2.3],
    [0.21, 0.3, -0.1, 0.21, 3.7],
    [0.08, 0.34, 0.21, 0.19, 4.9],
    [-0.14, 0.33, -0.19, 0.19, 5.5],
    [0.19, 0.39, 0.12, 0.16, 6.2],
    [-0.18, 0.41, -0.08, 0.16, 7.1],
    [0.02, 0.54, -0.02, 0.17, 8.4],
    [-0.04, 0.24, 0.24, 0.14, 9.2],
  ];
  for (const [x, y, z, r, sd] of bushPuffs) {
    const puff = makeOrganicPuff(r, 1, sd);
    puff.translate(x, y, z);
    bushFoliageParts.push(paintVerticalGradient(puff, 0x1d5225, 0x62b840, 0.14, 0.68));
  }
  const bushFoliage = mergeNormalized(bushFoliageParts);

  const bushBerryParts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + (i % 2) * 0.22;
    const elev = 0.28 + (i % 3) * 0.1;
    const rad = i % 3 === 2 ? 0.22 : 0.32;
    const berry = new THREE.SphereGeometry(0.042, 8, 6);
    berry.translate(Math.cos(a) * rad, elev, Math.sin(a) * rad);
    bushBerryParts.push(paintVerticalGradient(berry, 0xa81620, 0xff5a54, elev - 0.04, elev + 0.04));
  }
  // Tiny cream wildflower buds tucked on the berry bush
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.7;
    const bud = new THREE.OctahedronGeometry(0.038, 0);
    bud.translate(Math.cos(a) * 0.28, 0.45, Math.sin(a) * 0.28);
    bushBerryParts.push(paintSolid(bud, 0xfff5d4));
  }
  const bushBerries = mergeNormalized(bushBerryParts);

  // ---------------- 3. ORCHARD TREE ----------------
  const treeTrunkParts: THREE.BufferGeometry[] = [];
  const trunkProfile = [
    new THREE.Vector2(0.18, 0.0),
    new THREE.Vector2(0.13, 0.1),
    new THREE.Vector2(0.105, 0.28),
    new THREE.Vector2(0.09, 0.56),
    new THREE.Vector2(0.075, 0.76),
  ];
  const trunkLathe = new THREE.LatheGeometry(trunkProfile, 10);
  // Keep vertex colors bright warm-neutral so barkMap albedo shows rich brown grain without double-darkening
  treeTrunkParts.push(paintVerticalGradient(trunkLathe, 0xb8a594, 0xf5ece2, 0, 0.76));
  const boughSpecs: [number, number, number][] = [
    [0.5, 0.55, 0.32],
    [2.6, 0.52, 0.3],
    [4.7, 0.58, 0.28],
  ];
  for (const [ang, startY, len] of boughSpecs) {
    const bough = new THREE.CylinderGeometry(0.03, 0.055, len, 6);
    bough.translate(0, len * 0.5, 0);
    bough.rotateZ(0.68);
    bough.rotateY(ang);
    bough.translate(0, startY, 0);
    treeTrunkParts.push(paintSolid(bough, 0xe2d4c6));
  }
  const treeTrunk = mergeNormalized(treeTrunkParts);

  const treeCanopyParts: THREE.BufferGeometry[] = [];
  const canopyPuffs: [number, number, number, number, number][] = [
    [0, 0.92, 0, 0.36, 1.4],
    [-0.25, 0.82, 0.14, 0.26, 2.2],
    [0.26, 0.83, -0.1, 0.27, 3.1],
    [0.12, 0.85, 0.24, 0.25, 4.5],
    [-0.14, 0.86, -0.23, 0.24, 5.2],
    [0.16, 1.06, 0.08, 0.25, 6.4],
    [-0.17, 1.09, -0.07, 0.24, 7.6],
    [0.02, 1.22, 0.0, 0.22, 8.9],
    [-0.24, 0.96, -0.14, 0.2, 9.3],
    [0.24, 0.97, 0.14, 0.2, 10.1],
  ];
  for (const [x, y, z, r, sd] of canopyPuffs) {
    const puff = makeOrganicPuff(r, 1, sd);
    puff.translate(x, y, z);
    treeCanopyParts.push(paintVerticalGradient(puff, 0x225429, 0x76c244, 0.62, 1.42));
  }
  const treeCanopy = mergeNormalized(treeCanopyParts);

  const treeAppleParts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + 0.5;
    const r = 0.29 + (i % 2) * 0.08;
    const y = 0.72 + (i % 3) * 0.08;
    const apple = new THREE.SphereGeometry(0.052, 8, 6);
    apple.scale(1, 0.92, 1);
    apple.translate(Math.cos(a) * r, y, Math.sin(a) * r);
    treeAppleParts.push(paintVerticalGradient(apple, 0xb81e20, 0xf56338, y - 0.05, y + 0.05));
  }
  const treeApples = mergeNormalized(treeAppleParts);

  // ---------------- 4. CARROTS ----------------
  const carrotRootParts: THREE.BufferGeometry[] = [];
  const carrotFrondParts: THREE.BufferGeometry[] = [];
  const carrotProfile = [
    new THREE.Vector2(0.02, 0.0),
    new THREE.Vector2(0.075, 0.05),
    new THREE.Vector2(0.105, 0.11),
    new THREE.Vector2(0.112, 0.155),
    new THREE.Vector2(0.082, 0.185),
    new THREE.Vector2(0.0, 0.195),
  ];
  const carrotSpots: [number, number, number, number][] = [
    [0.0, 0.0, 1.04, 0.2],
    [-0.24, 0.19, 0.86, 1.4],
    [0.23, -0.18, 0.9, 2.8],
    [0.18, 0.22, 0.78, 4.1],
  ];
  for (const [cx, cz, sc, rot] of carrotSpots) {
    // Little dark soil collar mound hugging each emerging carrot
    const mound = new THREE.CylinderGeometry(0.095 * sc, 0.145 * sc, 0.05, 9);
    mound.translate(cx, 0.022, cz);
    carrotRootParts.push(paintSolid(mound, 0x452b18));

    const root = new THREE.LatheGeometry(carrotProfile, 12);
    root.scale(sc, sc, sc);
    root.translate(cx, 0.0, cz);
    carrotRootParts.push(paintVerticalGradient(root, 0xc9480e, 0xff8c28, 0.02, 0.2 * sc));

    // Lush rosette of 7 curved arching feathery fronds
    for (let f = 0; f < 7; f++) {
      const fa = (f / 7) * Math.PI * 2 + rot;
      const fh = (0.28 + (f % 3) * 0.065) * sc;
      const frond = makeCurvedBlade(0.068 * sc, fh, 0.15 * sc, 4);
      frond.rotateY(fa);
      frond.translate(cx, 0.165 * sc, cz);
      carrotFrondParts.push(paintVerticalGradient(frond, 0x266e26, 0x74d147, 0.16 * sc, 0.16 * sc + fh));
    }
  }
  const carrotRoots = mergeNormalized(carrotRootParts);
  const carrotFronds = mergeNormalized(carrotFrondParts);

  // ---------------- 5. PUMPKIN ----------------
  const pumpkin = makePumpkinGeometry('fruit');
  const giantPumpkin = makePumpkinGeometry('giant');
  const wiltedPumpkin = makePumpkinGeometry('wilted');
  const pumpkinSprout = makePumpkinGeometry('sprout');

  // ---------------- 6. SUNFLOWER ----------------
  const sfStalkParts: THREE.BufferGeometry[] = [];
  const sfCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0.35, -0.02),
    new THREE.Vector3(0, 0.66, 0.01),
    new THREE.Vector3(0, 0.82, 0.07),
  ]);
  const sfStalk = new THREE.TubeGeometry(sfCurve, 12, 0.042, 8, false);
  sfStalkParts.push(paintVerticalGradient(sfStalk, 0x2a6626, 0x62b03a, 0, 0.84));

  // 4 broad drooping leaves stepping up the stalk
  const sfLeaves: [number, number, number][] = [
    [0.22, 0.9, 0.32],
    [0.36, -1.1, 0.3],
    [0.5, 2.2, 0.27],
    [0.62, -2.5, 0.24],
  ];
  for (const [ly, ang, len] of sfLeaves) {
    const leaf = makeBroadLeaf(len * 0.78, len, 0.12);
    leaf.rotateY(ang);
    leaf.translate(0, ly, 0);
    sfStalkParts.push(paintVerticalGradient(leaf, 0x2b6b28, 0x6ec242, ly - 0.1, ly + 0.08));
  }

  // Green calyx backing bowl tucked cleanly behind the Fibonacci seed disc
  const calyx = new THREE.SphereGeometry(0.175, 14, 8, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5);
  calyx.scale(1, 0.45, 1);
  calyx.rotateX(Math.PI * 0.5 - 0.38);
  calyx.translate(0, 0.805, 0.055);
  sfStalkParts.push(paintSolid(calyx, 0x3b852e));
  const sunflowerStalk = mergeNormalized(sfStalkParts);

  // Domed seed disc with clean circular UVs for sunflowerDiscMap
  const discGeo = new THREE.CylinderGeometry(0.175, 0.165, 0.065, 20);
  discGeo.rotateX(Math.PI / 2);
  // Gently bulge front face
  const dPos = discGeo.attributes.position;
  for (let i = 0; i < dPos.count; i++) {
    const x = dPos.getX(i);
    const y = dPos.getY(i);
    const z = dPos.getZ(i);
    if (z > 0.01) {
      const r2 = (x * x + y * y) / (0.175 * 0.175);
      dPos.setZ(i, z + (1 - Math.min(1, r2)) * 0.04);
    }
  }
  discGeo.rotateX(-0.38);
  discGeo.translate(0, 0.82, 0.09);
  discGeo.computeVertexNormals();
  const sunflowerDisc = mergeNormalized([paintSolid(discGeo, 0xffffff)]);

  // Double staggered ring of 22 cupped pointed golden petals radiating outward around the seed disc
  const sfPetalParts: THREE.BufferGeometry[] = [];
  const headCenter = new THREE.Vector3(0, 0.82, 0.09);
  const headQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.38, 0, 0));
  for (let ring = 0; ring < 2; ring++) {
    const count = 11;
    for (let p = 0; p < count; p++) {
      const a = (p / count) * Math.PI * 2 + ring * (Math.PI / count);
      const petal = makeBroadLeaf(0.105, 0.24 + ring * 0.035, 0.04);
      // makeBroadLeaf extends along +Z; rotateX(-PI/2) maps +Z -> +Y so petal points OUTWARD radially!
      petal.rotateX(-Math.PI / 2);
      petal.rotateZ(a - Math.PI / 2);
      // Gentle forward/back splay between inner & outer rings for lush 3D flower volume
      const radialAxis = new THREE.Vector3(-Math.sin(a), Math.cos(a), 0).normalize();
      petal.applyMatrix4(new THREE.Matrix4().makeRotationAxis(radialAxis, ring === 0 ? 0.14 : -0.1));
      petal.translate(Math.cos(a) * 0.145, Math.sin(a) * 0.145, ring === 0 ? 0.018 : -0.012);

      // Paint base-to-tip rich amber-gold -> luminous canary yellow
      const colored = ensureNonIndexedAndNorm(petal);
      const pPos = colored.attributes.position;
      const pCols = new Float32Array(pPos.count * 3);
      _cA.setHex(0xe88e12);
      _cB.setHex(0xffea54);
      for (let k = 0; k < pPos.count; k++) {
        const dist = Math.hypot(pPos.getX(k), pPos.getY(k));
        const t = THREE.MathUtils.clamp((dist - 0.14) / 0.25, 0, 1);
        _cOut.copy(_cA).lerp(_cB, t);
        pCols[k * 3] = _cOut.r;
        pCols[k * 3 + 1] = _cOut.g;
        pCols[k * 3 + 2] = _cOut.b;
      }
      colored.setAttribute('color', new THREE.BufferAttribute(pCols, 3));

      // Apply head tilt & move to top of stalk
      const mat = new THREE.Matrix4().compose(headCenter, headQuat, new THREE.Vector3(1, 1, 1));
      colored.applyMatrix4(mat);
      sfPetalParts.push(colored);
    }
  }
  const sunflowerPetals = mergeNormalized(sfPetalParts);

  // ---------------- 7. CACTUS & DESERT LOTUS BLOSSOM ----------------
  const cactusBody = makeSculptedCactus();

  const cfParts: THREE.BufferGeometry[] = [];
  // Outer ring of 8 cupped magenta petals + inner ring of 6 coral petals + golden stamen core
  for (let p = 0; p < 8; p++) {
    const a = (p / 8) * Math.PI * 2;
    const petal = makeBroadLeaf(0.068, 0.125, -0.045);
    petal.rotateX(-0.35);
    petal.rotateY(a);
    petal.translate(0, 0.725, 0);
    cfParts.push(paintVerticalGradient(petal, 0xc72467, 0xff7fb2, 0.71, 0.85));
  }
  for (let p = 0; p < 6; p++) {
    const a = (p / 6) * Math.PI * 2 + 0.3;
    const petal = makeBroadLeaf(0.052, 0.092, -0.055);
    petal.rotateX(-0.68);
    petal.rotateY(a);
    petal.translate(0, 0.735, 0);
    cfParts.push(paintVerticalGradient(petal, 0xe8487f, 0xffa6c9, 0.72, 0.85));
  }
  const stamen = new THREE.SphereGeometry(0.04, 8, 6);
  stamen.translate(0, 0.755, 0);
  cfParts.push(paintSolid(stamen, 0xffd54a));
  const cactusFlower = mergeNormalized(cfParts);

  // ---------------- 8. INSTANCED VALLEY TREES (PINE & OAK) ----------------
  const vpTrunk = new THREE.CylinderGeometry(0.14, 0.25, 1.35, 8);
  vpTrunk.translate(0, 0.675, 0);
  const valleyPineTrunk = mergeNormalized([paintVerticalGradient(vpTrunk, 0x452b1a, 0x6b472c, 0, 1.35)]);

  const vpCanopyParts: THREE.BufferGeometry[] = [];
  const tiers: [number, number, number, number, number][] = [
    [1.12, 1.45, 1.55, 0x204d2b, 0x356f3c],
    [0.88, 1.35, 2.38, 0x275d32, 0x438744],
    [0.64, 1.15, 3.12, 0x31703a, 0x5aa34e],
    [0.36, 0.82, 3.72, 0x428744, 0x76bf58],
  ];
  for (const [rad, h, y, cBot, cTop] of tiers) {
    const cone = new THREE.ConeGeometry(rad, h, 8);
    cone.translate(0, y, 0);
    vpCanopyParts.push(paintVerticalGradient(cone, cBot, cTop, y - h * 0.5, y + h * 0.5));
  }
  const valleyPineCanopy = mergeNormalized(vpCanopyParts);

  const voTrunkParts: THREE.BufferGeometry[] = [];
  const voBase = new THREE.CylinderGeometry(0.18, 0.3, 1.55, 8);
  voBase.translate(0, 0.775, 0);
  voTrunkParts.push(paintVerticalGradient(voBase, 0x452c1b, 0x724e31, 0, 1.55));
  const valleyOakTrunk = mergeNormalized(voTrunkParts);

  const voCanopyParts: THREE.BufferGeometry[] = [];
  const voPuffs: [number, number, number, number, number][] = [
    [0, 2.05, 0, 0.96, 1.1],
    [0.62, 1.85, 0.32, 0.72, 2.4],
    [-0.58, 1.9, -0.28, 0.7, 3.6],
    [0.18, 1.92, -0.58, 0.68, 4.8],
    [-0.22, 1.88, 0.56, 0.65, 5.2],
    [0.08, 2.65, 0.04, 0.68, 6.7],
  ];
  for (const [x, y, z, r, sd] of voPuffs) {
    const puff = makeOrganicPuff(r, 1, sd);
    puff.translate(x, y, z);
    voCanopyParts.push(paintVerticalGradient(puff, 0x26592b, 0x79c246, 1.2, 3.35));
  }
  const valleyOakCanopy = mergeNormalized(voCanopyParts);

  const shrubClusters = [
    [0, 0.54, 0.03, 0.49], [0.45, 0.39, 0.20, 0.39], [-0.38, 0.36, -0.07, 0.38],
    [0.03, 0.34, -0.32, 0.43], [-0.18, 0.28, 0.33, 0.34], [0.29, 0.27, -0.17, 0.32],
    [-0.12, 0.82, -0.04, 0.32],
  ];
  const woodlandShrub = mergeNormalized(shrubClusters.map(([x, y, z, radius], seed) => {
    const puff = makeOrganicPuff(radius, 1, seed + 3.2);
    puff.scale(1.05, 0.78, 0.95);
    puff.translate(x, y, z);
    return paintVerticalGradient(puff, 0x386034, seed % 3 === 0 ? 0x85a661 : 0x63955d, 0.12, 1.05);
  }));
  const hazelCenters = [[-0.31, 0.79, 0.08, 0.38], [0.26, 0.92, 0.13, 0.38], [0.10, 1.25, -0.15, 0.39],
    [-0.12, 0.62, -0.34, 0.35], [0.47, 0.54, -0.22, 0.29]];
  const woodlandHazel = mergeNormalized(hazelCenters.map(([x, y, z, radius], seed) => {
    const crown = makeOrganicPuff(radius, 1, seed + 9.16);
    crown.scale(0.94, 1.04, 0.88);
    crown.translate(x, y, z);
    return paintVerticalGradient(crown, 0x355d37, 0x82a66b, 0.38, 1.45);
  }).concat([-0.18, 0.02, 0.27].map((x, i) => {
    const stem = new THREE.CylinderGeometry(0.032, 0.078, 0.91, 6);
    stem.rotateZ((i - 1) * -0.28);
    stem.translate(x * 0.46, 0.40, 0.03);
    return paintVerticalGradient(stem, 0x2a4030, 0x536844, 0, 0.9);
  })));
  const fern = fernGeometry();
  const woodlandFern = new THREE.BufferGeometry();
  woodlandFern.setAttribute('position', new THREE.Float32BufferAttribute(fern.positions, 3));
  woodlandFern.setAttribute('color', new THREE.Float32BufferAttribute(fern.colors, 3));
  woodlandFern.setAttribute('uv', new THREE.Float32BufferAttribute(fern.uvs, 2));
  woodlandFern.setIndex(fern.indices);
  woodlandFern.computeVertexNormals();

  const allGeos = [
    grassBlades,
    wheatEars,
    bushWood,
    bushFoliage,
    bushBerries,
    treeTrunk,
    treeCanopy,
    treeApples,
    carrotRoots,
    carrotFronds,
    pumpkin,
    giantPumpkin,
    wiltedPumpkin,
    pumpkinSprout,
    sunflowerStalk,
    sunflowerDisc,
    sunflowerPetals,
    cactusBody,
    cactusFlower,
    valleyPineTrunk,
    valleyPineCanopy,
    valleyOakTrunk,
    valleyOakCanopy,
    woodlandShrub,
    woodlandHazel,
    woodlandFern,
  ];

  return {
    grassBlades,
    wheatEars,
    bushWood,
    bushFoliage,
    bushBerries,
    treeTrunk,
    treeCanopy,
    treeApples,
    carrotRoots,
    carrotFronds,
    pumpkin,
    giantPumpkin,
    wiltedPumpkin,
    pumpkinSprout,
    sunflowerStalk,
    sunflowerDisc,
    sunflowerPetals,
    cactusBody,
    cactusFlower,
    valleyPineTrunk,
    valleyPineCanopy,
    valleyOakTrunk,
    valleyOakCanopy,
    woodlandShrub,
    woodlandHazel,
    woodlandFern,
    dispose: () => {
      allGeos.forEach((g) => g.dispose());
    },
  };
}
