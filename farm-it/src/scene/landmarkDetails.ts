type Coordinates = [number, number, number];

interface MeshTransform {
  position: { set(x: number, y: number, z: number): unknown };
  rotation: { set(x: number, y: number, z: number): unknown };
  castShadow: boolean;
  receiveShadow: boolean;
}

type GroupTransform = MeshTransform & { readonly isGroup: true };

interface LandmarkGeometry<Box, Cylinder, Material, Mesh extends MeshTransform, Group extends GroupTransform> {
  BoxGeometry: new (width: number, height: number, depth: number) => Box;
  CylinderGeometry: new (top: number, bottom: number, height: number, segments: number) => Cylinder;
  Mesh: new (geometry: NoInfer<Box | Cylinder>, material: NoInfer<Material>) => Mesh;
  Group: new () => Group & { add(...objects: (NoInfer<Mesh> | NoInfer<Group>)[]): unknown };
}

interface LandmarkMaterials<Material> {
  wood: Material;
  woodDark: Material;
  stone: Material;
  barnRed: Material;
  barnTrim: Material;
  roofShingle: Material;
  millRoof: Material;
  siloMetal: Material;
  hardware: Material;
  sailCanvas: Material;
}

const upright: Coordinates = [0, 0, 0];
const frontFacing: Coordinates = [Math.PI / 2, 0, 0];

function parts<Box, Cylinder, Material, Mesh extends MeshTransform, Group extends GroupTransform>(
  engine: LandmarkGeometry<Box, Cylinder, Material, Mesh, Group>,
  group: { add(mesh: Mesh): unknown },
) {
  const place = (geometry: Box | Cylinder, material: Material, at: Coordinates, turn: Coordinates, caster: boolean) => {
    const part = new engine.Mesh(geometry, material);
    part.position.set(...at);
    part.rotation.set(...turn);
    part.castShadow = caster;
    part.receiveShadow = true;
    group.add(part);
  };
  return {
    box(size: Coordinates, at: Coordinates, material: Material, turn = upright, caster = false) {
      place(new engine.BoxGeometry(...size), material, at, turn, caster);
    },
    cylinder(top: number, base: number, height: number, faces: number, at: Coordinates,
      material: Material, turn = upright, caster = true) {
      place(new engine.CylinderGeometry(top, base, height, faces), material, at, turn, caster);
    },
  };
}

/** Windmill and moving sail assembly, built identically for WebGL and Zorza. */
export function buildWindmill<Box, Cylinder, Material, Mesh extends MeshTransform, Group extends GroupTransform>(
  engine: LandmarkGeometry<Box, Cylinder, Material, Mesh, Group>,
  mats: LandmarkMaterials<Material>,
) {
  const group = new engine.Group();
  const body = parts(engine, group);
  body.cylinder(0.99, 1.07, 0.19, 8, [0, 0.095, 0], mats.stone);
  body.cylinder(0.83, 0.98, 1.05, 8, [0, 0.64, 0], mats.stone);
  for (let course = 0; course < 3; course++) {
    for (let face = 0; face < 8; face++) {
      const angle = (face + 0.5) * Math.PI / 4;
      const drift = ((face + course) % 3 - 1) * 0.075;
      const radius = 0.895 - course * 0.042;
      body.box([0.60, 0.23 + drift * 0.22, 0.11],
        [Math.sin(angle) * radius + Math.cos(angle) * drift, 0.28 + course * 0.28,
          Math.cos(angle) * radius - Math.sin(angle) * drift], mats.stone, [0, angle, drift * 0.36]);
    }
  }
  body.cylinder(0.86, 0.9, 0.11, 8, [0, 1.13, 0], mats.stone);
  body.cylinder(0.60, 0.82, 2.45, 8, [0, 2.37, 0], mats.wood);
  for (let post = 0; post < 8; post++) {
    const angle = post * Math.PI / 4;
    body.box([0.11, 2.42, 0.10], [Math.sin(angle) * 0.71, 2.36, Math.cos(angle) * 0.71],
      mats.woodDark, [-0.086, angle, 0]);
  }
  body.cylinder(0.65, 0.71, 0.12, 8, [0, 2.90, 0], mats.woodDark);
  body.cylinder(0.78, 0.81, 0.16, 8, [0, 3.60, 0], mats.woodDark);
  body.cylinder(0.65, 0.87, 0.31, 8, [0, 3.79, 0], mats.millRoof);
  body.cylinder(0.36, 0.66, 0.39, 8, [0, 4.12, 0], mats.millRoof);
  body.cylinder(0.08, 0.37, 0.44, 8, [0, 4.52, 0], mats.millRoof);
  body.cylinder(0.13, 0.11, 0.15, 8, [0, 4.79, 0], mats.hardware);

  body.box([0.67, 0.89, 0.16], [0, 0.50, 0.91], mats.woodDark, upright, true);
  for (let plank = -1; plank <= 1; plank++) {
    body.box([0.174, 0.72, 0.055], [plank * 0.18, 0.49, 1.012], mats.wood);
  }
  body.box([0.54, 0.08, 0.08], [0, 0.67, 1.05], mats.woodDark);
  body.box([0.07, 0.65, 0.06], [0, 0.49, 1.055], mats.woodDark, [0, 0, -0.62]);
  body.box([0.07, 0.13, 0.06], [0.18, 0.52, 1.10], mats.hardware);
  body.box([0.76, 0.15, 0.36], [0, 0.075, 1.07], mats.stone, [0, 0.04, 0], true);
  body.box([0.53, 0.54, 0.09], [0.22, 2.16, 0.675], mats.woodDark);
  body.box([0.36, 0.39, 0.075], [0.22, 2.16, 0.73], mats.millRoof);
  body.box([0.046, 0.40, 0.05], [0.22, 2.16, 0.777], mats.barnTrim);
  body.box([0.39, 0.046, 0.05], [0.22, 2.16, 0.778], mats.barnTrim);

  const sails = new engine.Group();
  sails.position.set(0, 3.44, 0.94);
  sails.rotation.set(0, 0, 0.28);
  group.add(sails);
  const hub = parts(engine, sails);
  hub.cylinder(0.20, 0.23, 0.38, 10, [0, 0, -0.02], mats.woodDark, frontFacing);
  hub.cylinder(0.132, 0.145, 0.07, 8, [0, 0, 0.19], mats.hardware, frontFacing);
  for (let i = 0; i < 4; i++) {
    const arm = new engine.Group();
    arm.rotation.set(0, 0, i * Math.PI / 2);
    sails.add(arm);
    const sail = parts(engine, arm);
    sail.box([0.105, 2.17, 0.105], [0, 1.09, 0], mats.woodDark, upright, true);
    sail.box([0.053, 1.56, 0.073], [0.51, 1.33, 0.023], mats.woodDark, [0, 0, 0.024], true);
    sail.box([0.49, 0.97, 0.045], [0.25, 1.17, -0.015], mats.sailCanvas, [0, 0.06, 0], true);
    for (const y of [0.57, 0.85, 1.16, 1.48, 1.78, 2.07]) {
      sail.box([0.56, 0.045, 0.085], [0.25, y, 0.045], mats.wood, [0, 0, -0.028]);
    }
    sail.box([0.046, 0.48, 0.058], [0.24, 1.82, 0.05], mats.woodDark, [0, 0, -0.68]);
  }
  return { group, sails };
}

export function addSiloAndBarnDetails<Box, Cylinder, Material, Mesh extends MeshTransform, Group extends GroupTransform>(
  engine: LandmarkGeometry<Box, Cylinder, Material, Mesh, Group>,
  barn: { add(...objects: (NoInfer<Mesh> | NoInfer<Group>)[]): unknown },
  mats: LandmarkMaterials<Material>,
): void {
  const siloGroup = new engine.Group();
  siloGroup.position.set(2.05, 0, -0.25);
  barn.add(siloGroup);
  const silo = parts(engine, siloGroup);
  silo.cylinder(0.76, 0.82, 0.24, 12, [0, 0.12, 0], mats.stone);
  silo.cylinder(0.67, 0.70, 2.49, 24, [0, 1.43, 0], mats.siloMetal);
  for (let panel = 0; panel < 24; panel++) {
    const angle = panel * Math.PI / 12;
    silo.box([0.040, 2.33, 0.048], [Math.sin(angle) * 0.679, 1.43, Math.cos(angle) * 0.679],
      panel % 3 === 0 ? mats.hardware : mats.siloMetal, [0, angle, 0]);
  }
  for (const y of [0.31, 1.02, 1.76, 2.51]) {
    silo.cylinder(0.716, 0.716, 0.062, 24, [0, y, 0], mats.hardware, upright, false);
  }
  silo.cylinder(0.77, 0.76, 0.13, 12, [0, 2.67, 0], mats.hardware);
  silo.cylinder(0.50, 0.79, 0.23, 12, [0, 2.83, 0], mats.roofShingle);
  silo.cylinder(0.20, 0.505, 0.25, 12, [0, 3.065, 0], mats.roofShingle);
  silo.cylinder(0.20, 0.22, 0.11, 12, [0, 3.21, 0], mats.hardware);
  silo.cylinder(0.18, 0.20, 0.05, 10, [0, 3.29, 0], mats.barnRed);
  for (const x of [0.035, 0.305]) {
    silo.box([0.047, 2.52, 0.061], [x, 1.37, 0.754], mats.hardware);
  }
  for (let rung = 0; rung < 9; rung++) {
    silo.box([0.27, 0.038, 0.062], [0.17, 0.33 + rung * 0.255, 0.755], mats.hardware);
  }
  silo.box([0.32, 0.47, 0.11], [-0.37, 0.48, 0.62], mats.hardware, [0, -0.48, 0]);

  const trim = parts(engine, barn);
  for (const x of [-1.34, 1.34]) {
    trim.box([0.115, 1.69, 0.096], [x, 0.98, 1.116], mats.woodDark);
    trim.box([0.13, 1.67, 0.13], [x, 0.97, -1.07], mats.woodDark);
  }
  trim.box([2.83, 0.11, 0.09], [0, 1.78, 1.135], mats.woodDark);
  trim.box([0.55, 0.05, 0.17], [0, 1.99, 1.19], mats.barnTrim);
  for (const x of [-0.054, 0.054]) trim.box([0.028, 0.31, 0.035], [x, 2.24, 1.205], mats.wood);
  for (const x of [-0.71, 0.71]) {
    trim.box([0.31, 0.44, 0.08], [x, 1.08, 1.15], mats.woodDark);
    trim.box([0.21, 0.32, 0.038], [x, 1.08, 1.198], mats.millRoof);
    trim.box([0.29, 0.04, 0.07], [x, 0.88, 1.205], mats.barnTrim);
  }
  for (const z of [-0.88, -0.41, 0.06, 0.53, 1]) {
    trim.box([0.035, 1.52, 0.031], [1.409, 0.99, z], mats.woodDark);
  }
}

export function addWellDetails<Box, Cylinder, Material, Mesh extends MeshTransform, Group extends GroupTransform>(
  engine: LandmarkGeometry<Box, Cylinder, Material, Mesh, Group>,
  group: { add(mesh: Mesh): unknown },
  mats: LandmarkMaterials<Material>,
): void {
  const well = parts(engine, group);
  for (let stone = 0; stone < 10; stone++) {
    const angle = (stone + 0.5) * Math.PI / 5;
    const x = Math.sin(angle);
    const z = Math.cos(angle);
    const shift = (stone % 3 - 1) * 0.017;
    well.box([0.39, 0.12, 0.19], [x * 0.586, 0.639 + shift, z * 0.586], mats.stone, [shift, angle, shift]);
  }
  well.cylinder(0.61, 0.67, 0.10, 10, [0, 0.065, 0], mats.stone);
  for (const x of [-0.5, 0.5]) {
    well.box([0.09, 0.49, 0.105], [x * 0.74, 1.34, 0], mats.wood, [0, 0, x < 0 ? 0.52 : -0.52]);
  }
  well.cylinder(0.02, 0.02, 0.34, 7, [0.14, 1.015, 0], mats.wood);
  well.cylinder(0.14, 0.11, 0.22, 8, [0.14, 0.755, 0], mats.woodDark);
  well.cylinder(0.147, 0.147, 0.032, 8, [0.14, 0.83, 0], mats.hardware, upright, false);
  well.box([0.065, 0.24, 0.067], [0.61, 1.085, 0], mats.hardware);
  well.box([0.17, 0.06, 0.064], [0.69, 0.99, 0], mats.woodDark);
}

export function addCrateDetails<Box, Cylinder, Material, Mesh extends MeshTransform, Group extends GroupTransform>(
  engine: LandmarkGeometry<Box, Cylinder, Material, Mesh, Group>,
  group: { add(mesh: Mesh): unknown },
  mats: LandmarkMaterials<Material>,
): void {
  const stash = parts(engine, group);
  for (const [x, y, z, size, yaw] of [[0, 0.34, 0, 0.68, 0.15], [0.72, 0.28, 0.18, 0.56, -0.32], [0.26, 0.9, 0.08, 0.5, 0.48]]) {
    const edge = size * 0.5 + 0.025;
    for (const dy of [-size * 0.31, size * 0.31]) {
      stash.box([size + 0.065, 0.073, size + 0.065], [x, y + dy, z], mats.woodDark, [0, yaw, 0]);
    }
    for (const localX of [-size * 0.33, size * 0.33]) {
      stash.box([0.064, size + 0.02, 0.051],
        [x + localX * Math.cos(yaw) + edge * Math.sin(yaw), y, z - localX * Math.sin(yaw) + edge * Math.cos(yaw)],
        mats.woodDark, [0, yaw, 0]);
    }
  }
  stash.cylinder(0.235, 0.19, 0.48, 9, [0.67, 0.24, -0.54], mats.wood, upright, true);
  for (const y of [0.09, 0.38]) {
    stash.cylinder(0.241, 0.241, 0.045, 9, [0.67, y, -0.54], mats.hardware, upright, false);
  }
}

export function buildHayBales<Box, Cylinder, Material, Mesh extends MeshTransform, Group extends GroupTransform>(
  engine: LandmarkGeometry<Box, Cylinder, Material, Mesh, Group>,
  mats: { baleStraw: Material; baleTwine: Material },
) {
  const stack = new engine.Group();
  for (const [x, y, z, yaw] of [[0, 0.39, 0, 0.38], [0.83, 0.39, -0.24, 0.25], [0.42, 0.94, -0.12, 0.52]]) {
    const bale = new engine.Group();
    bale.position.set(x, y, z);
    bale.rotation.set(0, yaw, Math.PI / 2);
    stack.add(bale);
    const hay = parts(engine, bale);
    hay.cylinder(0.39, 0.39, 0.63, 12, [0, 0, 0], mats.baleStraw);
    for (const side of [-1, 1]) {
      hay.cylinder(0.395, 0.395, 0.026, 12, [0, side * 0.185, 0], mats.baleTwine, upright, false);
      hay.cylinder(0.325, 0.325, 0.022, 12, [0, side * 0.313, 0], mats.baleTwine, upright, false);
      hay.cylinder(0.28, 0.28, 0.033, 12, [0, side * 0.313, 0], mats.baleStraw, upright, false);
      hay.cylinder(0.196, 0.196, 0.019, 10, [0, side * 0.328, 0], mats.baleTwine, upright, false);
      hay.cylinder(0.151, 0.151, 0.028, 10, [0, side * 0.329, 0], mats.baleStraw, upright, false);
      hay.cylinder(0.079, 0.079, 0.017, 8, [0, side * 0.340, 0], mats.baleTwine, upright, false);
    }
  }
  return stack;
}
