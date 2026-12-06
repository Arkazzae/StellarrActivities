// Models baked on the Three-compatible geometry records, with shared landmark construction.
import { addCrateDetails, addSiloAndBarnDetails, addWellDetails, buildWindmill } from '../scene/landmarkDetails.ts';
import { MEADOW_ALPHA_CUTOFF } from '../scene/meadowGrass.ts';
import * as THREE from './three-shim.ts';
import type { HatType } from '../game/types.ts';
import type { ProceduralTextureSet } from './textures.ts';

export interface SharedMaterials {
  grassTile: THREE.MeshStandardMaterial;
  soilDryTile: THREE.MeshStandardMaterial;
  soilWetTile: THREE.MeshStandardMaterial;
  tileBorder: THREE.MeshStandardMaterial;
  wood: THREE.MeshStandardMaterial;
  woodDark: THREE.MeshStandardMaterial;
  bark: THREE.MeshStandardMaterial;
  stone: THREE.MeshStandardMaterial;
  barnRed: THREE.MeshStandardMaterial;
  barnTrim: THREE.MeshStandardMaterial;
  roofShingle: THREE.MeshStandardMaterial;
  siloMetal: THREE.MeshStandardMaterial;
  millRoof: THREE.MeshStandardMaterial;
  hardware: THREE.MeshStandardMaterial;
  baleStraw: THREE.MeshStandardMaterial;
  baleTwine: THREE.MeshStandardMaterial;
  sailCanvas: THREE.MeshStandardMaterial;
  valleyWater: THREE.MeshStandardMaterial;
  streambed: THREE.MeshStandardMaterial;
  pineLight: THREE.MeshStandardMaterial;
  pineDark: THREE.MeshStandardMaterial;
  oakCanopy: THREE.MeshStandardMaterial;
  grassBladeGreen: THREE.MeshStandardMaterial;
  grassBladeGold: THREE.MeshStandardMaterial;
  sunflowerPetal: THREE.MeshStandardMaterial;
  sunflowerDisc: THREE.MeshStandardMaterial;
  cactusFlower: THREE.MeshStandardMaterial;
  // Vertex-colored PBR materials for instanced botanical crops & valley trees
  botanicalFoliage: THREE.MeshStandardMaterial;
  forestCanopy: THREE.MeshStandardMaterial;
  meadowTufts: THREE.MeshBasicMaterial;
  footpath: THREE.MeshStandardMaterial;
  botanicalLeafDouble: THREE.MeshStandardMaterial;
  botanicalWood: THREE.MeshStandardMaterial;
  botanicalFruit: THREE.MeshStandardMaterial;
  botanicalPumpkin: THREE.MeshStandardMaterial;
  botanicalPetal: THREE.MeshStandardMaterial;
  botanicalCactus: THREE.MeshStandardMaterial;
  contactShadow: THREE.MeshBasicMaterial;
  cloud: THREE.MeshStandardMaterial;
  dispose: () => void;
}

export function createSharedMaterials(tex: ProceduralTextureSet): SharedMaterials {
  const list: THREE.Material[] = [];
  const reg = <T extends THREE.Material>(m: T): T => {
    list.push(m);
    return m;
  };

  const grassTile = reg(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: tex.grassMap,
      bumpMap: tex.grassBump,
      bumpScale: 0.02,
      roughness: 1.0,
      metalness: 0.0,
      envMapIntensity: 0.06,
    }),
  );

  const soilDryTile = reg(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: tex.soilDryMap,
      bumpMap: tex.soilBump,
      bumpScale: 0.035,
      roughness: 1.0,
      metalness: 0.0,
      envMapIntensity: 0.05,
    }),
  );

  const soilWetTile = reg(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: tex.soilWetMap,
      bumpMap: tex.soilBump,
      bumpScale: 0.035,
      roughness: 0.92,
      metalness: 0.0,
      envMapIntensity: 0.1,
    }),
  );

  const tileBorder = reg(
    new THREE.MeshStandardMaterial({
      color: 0x5c4732,
      roughness: 0.95,
      metalness: 0.0,
      envMapIntensity: 0.12,
    }),
  );

  const wood = reg(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: tex.woodMap,
      bumpMap: tex.woodBump,
      bumpScale: 0.035,
      roughness: 0.9,
      metalness: 0.0,
      envMapIntensity: 0.22,
    }),
  );

  const woodDark = reg(
    new THREE.MeshStandardMaterial({
      color: 0x6f4b2d,
      bumpMap: tex.woodBump,
      bumpScale: 0.035,
      roughness: 0.92,
      metalness: 0.0,
      envMapIntensity: 0.2,
    }),
  );

  const bark = reg(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: tex.barkMap,
      bumpMap: tex.barkBump,
      bumpScale: 0.05,
      roughness: 0.96,
      metalness: 0.0,
      envMapIntensity: 0.16,
      vertexColors: true,
    }),
  );

  const stone = reg(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: tex.stoneMap,
      bumpMap: tex.stoneBump,
      bumpScale: 0.06,
      roughness: 0.95,
      metalness: 0.0,
      envMapIntensity: 0.18,
    }),
  );

  const barnRed = reg(
    new THREE.MeshStandardMaterial({
      color: 0xb43e2f,
      bumpMap: tex.woodBump,
      bumpScale: 0.025,
      roughness: 0.88,
      metalness: 0.0,
      envMapIntensity: 0.24,
    }),
  );

  const barnTrim = reg(
    new THREE.MeshStandardMaterial({
      color: 0xf2ead9,
      roughness: 0.82,
      metalness: 0.0,
      envMapIntensity: 0.25,
    }),
  );

  const roofShingle = reg(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: tex.roofMap,
      roughness: 0.88,
      metalness: 0.0,
      envMapIntensity: 0.22,
    }),
  );

  const siloMetal = reg(
    new THREE.MeshStandardMaterial({
      color: 0x929f96,
      roughness: 0.62,
      metalness: 0.42,
    }),
  );

  const millRoof = reg(new THREE.MeshStandardMaterial({ color: 0x435b4c, roughness: 0.96 }));
  const hardware = reg(new THREE.MeshStandardMaterial({ color: 0x4c544a, roughness: 0.64, metalness: 0.45 }));

  const baleStraw = reg(new THREE.MeshStandardMaterial({ color: 0xc3a052, roughness: 0.95 }));
  const baleTwine = reg(new THREE.MeshStandardMaterial({ color: 0x907044, roughness: 1 }));

  const sailCanvas = reg(
    new THREE.MeshStandardMaterial({
      color: 0xf4ebd6,
      roughness: 0.85,
      metalness: 0.0,
      side: THREE.DoubleSide,
    }),
  );

  const valleyWater = reg(new THREE.MeshStandardMaterial({
    map: tex.waterMap,
    bumpMap: tex.waterBump,
    bumpScale: 0.045,
    vertexColors: true,
    roughness: 0.32,
    metalness: 0.05,
    transparent: true,
    depthWrite: false,
    opacity: 0.59,
  }));
  const streambed = reg(new THREE.MeshStandardMaterial({
    map: tex.riverbedMap,
    vertexColors: true,
    roughness: 0.97,
  }));

  const pineLight = reg(
    new THREE.MeshStandardMaterial({
      color: 0x3f7b44,
      roughness: 0.84,
      metalness: 0.0,
      flatShading: true,
    }),
  );

  const pineDark = reg(
    new THREE.MeshStandardMaterial({
      color: 0x2c5c36,
      roughness: 0.88,
      metalness: 0.0,
      flatShading: true,
    }),
  );

  const oakCanopy = reg(
    new THREE.MeshStandardMaterial({
      color: 0x56963d,
      roughness: 0.8,
      metalness: 0.0,
      flatShading: true,
    }),
  );

  const grassBladeGreen = reg(
    new THREE.MeshStandardMaterial({
      color: 0x6cb843,
      roughness: 0.72,
      metalness: 0.0,
      side: THREE.DoubleSide,
    }),
  );

  const grassBladeGold = reg(
    new THREE.MeshStandardMaterial({
      color: 0xe3b948,
      roughness: 0.64,
      metalness: 0.04,
      side: THREE.DoubleSide,
    }),
  );

  const sunflowerPetal = reg(
    new THREE.MeshStandardMaterial({
      color: 0xf7c52b,
      emissive: 0x3d2800,
      emissiveIntensity: 0.14,
      roughness: 0.52,
      metalness: 0.02,
      side: THREE.DoubleSide,
    }),
  );

  const sunflowerDisc = reg(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: tex.sunflowerDiscMap,
      roughness: 0.86,
      metalness: 0.0,
    }),
  );

  const cactusFlower = reg(
    new THREE.MeshStandardMaterial({
      color: 0xee6194,
      roughness: 0.45,
      metalness: 0.02,
    }),
  );

  const botanicalFoliage = reg(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.0,
      envMapIntensity: 0.22,
    }),
  );

  const forestCanopy = reg(
    new THREE.MeshStandardMaterial({
      map: tex.forestCanopyMap,
      vertexColors: true,
      roughness: 0.94,
    }),
  );

  const meadowTufts = reg(new THREE.MeshBasicMaterial({
    map: tex.grassTuftMap,
    alphaTest: MEADOW_ALPHA_CUTOFF,
    side: THREE.DoubleSide,
  }));
  const footpath = reg(new THREE.MeshStandardMaterial({
    map: tex.footpathMap, transparent: true, depthWrite: false, roughness: 1,
  }));

  const botanicalLeafDouble = reg(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.84,
      metalness: 0.0,
      envMapIntensity: 0.22,
      side: THREE.DoubleSide,
    }),
  );

  const botanicalWood = reg(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      bumpMap: tex.barkBump,
      bumpScale: 0.035,
      roughness: 0.94,
      metalness: 0.0,
      envMapIntensity: 0.16,
    }),
  );

  const botanicalFruit = reg(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.48,
      metalness: 0.0,
      envMapIntensity: 0.35,
    }),
  );

  const botanicalPumpkin = reg(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.84,
      metalness: 0.0,
      envMapIntensity: 0.22,
      side: THREE.DoubleSide,
    }),
  );

  const botanicalPetal = reg(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      emissive: 0x2a1a00,
      emissiveIntensity: 0.14,
      roughness: 0.68,
      metalness: 0.0,
      envMapIntensity: 0.24,
      side: THREE.DoubleSide,
    }),
  );

  const botanicalCactus = reg(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.8,
      metalness: 0.0,
      envMapIntensity: 0.22,
    }),
  );

  const contactShadow = reg(
    new THREE.MeshBasicMaterial({
      map: tex.contactShadowMap,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    }),
  );

  const cloud = reg(
    new THREE.MeshStandardMaterial({
      color: 0xfaf7f0,
      roughness: 0.95,
      metalness: 0.0,
      flatShading: true,
    }),
  );

  return {
    grassTile,
    soilDryTile,
    soilWetTile,
    tileBorder,
    wood,
    woodDark,
    bark,
    stone,
    barnRed,
    barnTrim,
    roofShingle,
    siloMetal,
    millRoof,
    hardware,
    baleStraw,
    baleTwine,
    sailCanvas,
    valleyWater,
    streambed,
    pineLight,
    pineDark,
    oakCanopy,
    grassBladeGreen,
    grassBladeGold,
    sunflowerPetal,
    sunflowerDisc,
    cactusFlower,
    botanicalFoliage,
    forestCanopy,
    meadowTufts,
    footpath,
    botanicalLeafDouble,
    botanicalWood,
    botanicalFruit,
    botanicalPumpkin,
    botanicalPetal,
    botanicalCactus,
    contactShadow,
    cloud,
    dispose: () => {
      list.forEach((m) => m.dispose());
    },
  };
}

// ======================== HERO DRONE MODEL (12+ PARTS + HATS) ========================

export interface DroneRig {
  root: THREE.Group;
  bodyTilt: THREE.Group;
  rotors: THREE.Object3D[];
  eyeMat: THREE.MeshStandardMaterial;
  hats: Record<HatType, THREE.Group>;
  setHat: (hat: HatType) => void;
}

export function createDroneModel(): DroneRig {
  const root = new THREE.Group();
  const bodyTilt = new THREE.Group();
  root.add(bodyTilt);

  const hullWhite = new THREE.MeshStandardMaterial({
    color: 0xf1ece1,
    roughness: 0.28,
    metalness: 0.14,
  });
  const chassisDark = new THREE.MeshStandardMaterial({
    color: 0x2c3238,
    roughness: 0.55,
    metalness: 0.42,
  });
  const brushedAluminum = new THREE.MeshStandardMaterial({
    color: 0xb7c0c7,
    roughness: 0.24,
    metalness: 0.84,
  });
  const brassAccent = new THREE.MeshStandardMaterial({
    color: 0xd49a3a,
    roughness: 0.3,
    metalness: 0.78,
  });
  const rotorMat = new THREE.MeshStandardMaterial({
    color: 0x20252a,
    roughness: 0.35,
    metalness: 0.5,
  });
  const rotorBlurMat = new THREE.MeshBasicMaterial({
    color: 0xdde7ee,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0x35e0c4,
    emissive: 0x20c9ad,
    emissiveIntensity: 1.5,
    roughness: 0.12,
    metalness: 0.2,
  });

  // 1. Primary sculpted fuselage (LatheGeometry saucer/dome)
  const hullPoints = [
    new THREE.Vector2(0.0, -0.14),
    new THREE.Vector2(0.18, -0.14),
    new THREE.Vector2(0.32, -0.05),
    new THREE.Vector2(0.35, 0.03),
    new THREE.Vector2(0.30, 0.12),
    new THREE.Vector2(0.17, 0.17),
    new THREE.Vector2(0.0, 0.18),
  ];
  const hullGeo = new THREE.LatheGeometry(hullPoints, 20);
  const hullMesh = new THREE.Mesh(hullGeo, hullWhite);
  hullMesh.castShadow = true;
  bodyTilt.add(hullMesh);

  // 2. Dark graphite equator bumper belt
  const beltMesh = new THREE.Mesh(new THREE.TorusGeometry(0.335, 0.035, 10, 24), chassisDark);
  beltMesh.rotation.x = Math.PI / 2;
  beltMesh.position.y = 0.01;
  bodyTilt.add(beltMesh);

  // 3. Brass top ring & battery status pack
  const topRing = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.02, 8, 20), brassAccent);
  topRing.rotation.x = Math.PI / 2;
  topRing.position.y = 0.165;
  bodyTilt.add(topRing);

  // 4. Front camera visor housing + glowing optical eye
  const visorHousing = new THREE.Mesh(
    new THREE.CylinderGeometry(0.088, 0.095, 0.1, 16),
    chassisDark,
  );
  visorHousing.rotation.x = Math.PI / 2;
  visorHousing.position.set(0, 0.02, 0.31);
  bodyTilt.add(visorHousing);

  const eyeLens = new THREE.Mesh(new THREE.SphereGeometry(0.064, 14, 12), eyeMat);
  eyeLens.scale.set(1, 1, 0.55);
  eyeLens.position.set(0, 0.02, 0.355);
  bodyTilt.add(eyeLens);

  // 5. Rear power cell / antenna
  const antennaStem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.012, 0.016, 0.18, 8),
    brushedAluminum,
  );
  antennaStem.position.set(0, 0.22, -0.22);
  antennaStem.rotation.x = -0.28;
  bodyTilt.add(antennaStem);

  const antennaTip = new THREE.Mesh(new THREE.SphereGeometry(0.026, 10, 8), brassAccent);
  antennaTip.position.set(0, 0.31, -0.25);
  bodyTilt.add(antennaTip);

  // 6. Underside agricultural laser/water nozzle turret
  const turretBase = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.1, 0.09, 14),
    chassisDark,
  );
  turretBase.position.y = -0.17;
  bodyTilt.add(turretBase);

  const nozzleTip = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.036, 0.08, 12),
    brassAccent,
  );
  nozzleTip.position.y = -0.23;
  bodyTilt.add(nozzleTip);

  // 7. 4 Diagonal arms, motor pods, protective guard rings & spinning rotors
  const rotors: THREE.Object3D[] = [];
  const armAngles = [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75];
  const armGeo = new THREE.CylinderGeometry(0.024, 0.032, 0.44, 8);
  const motorGeo = new THREE.CylinderGeometry(0.056, 0.05, 0.08, 12);
  const guardGeo = new THREE.TorusGeometry(0.22, 0.016, 8, 22);
  const bladeGeo = new THREE.BoxGeometry(0.36, 0.01, 0.044);
  const blurDiscGeo = new THREE.CircleGeometry(0.2, 18);

  for (const ang of armAngles) {
    const cos = Math.cos(ang);
    const sin = Math.sin(ang);

    const arm = new THREE.Mesh(armGeo, brushedAluminum);
    arm.position.set(cos * 0.38, 0.04, sin * 0.38);
    arm.rotation.z = Math.PI / 2;
    arm.rotation.y = -ang;
    arm.castShadow = true;
    bodyTilt.add(arm);

    const tipX = cos * 0.56;
    const tipZ = sin * 0.56;

    const motor = new THREE.Mesh(motorGeo, chassisDark);
    motor.position.set(tipX, 0.06, tipZ);
    motor.castShadow = true;
    bodyTilt.add(motor);

    const guard = new THREE.Mesh(guardGeo, brassAccent);
    guard.rotation.x = Math.PI / 2;
    guard.position.set(tipX, 0.1, tipZ);
    bodyTilt.add(guard);

    const rotorHub = new THREE.Group();
    rotorHub.position.set(tipX, 0.115, tipZ);

    const blade1 = new THREE.Mesh(bladeGeo, rotorMat);
    const blade2 = new THREE.Mesh(bladeGeo, rotorMat);
    blade2.rotation.y = Math.PI / 2;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.024, 10), brushedAluminum);
    const blurDisc = new THREE.Mesh(blurDiscGeo, rotorBlurMat);
    blurDisc.rotation.x = -Math.PI / 2;
    blurDisc.position.y = 0.004;

    rotorHub.add(blade1, blade2, cap, blurDisc);
    bodyTilt.add(rotorHub);
    rotors.push(rotorHub);
  }

  // 8. Equipable 3D hats
  const hatAnchor = new THREE.Group();
  hatAnchor.position.set(0, 0.175, 0);
  bodyTilt.add(hatAnchor);

  const hats: Record<HatType, THREE.Group> = {
    None: new THREE.Group(),
    Straw_Hat: createStrawHat(),
    Wizard_Hat: createWizardHat(),
    Traffic_Cone: createTrafficConeHat(),
    Crown: createCrownHat(),
  };

  Object.values(hats).forEach((g) => {
    g.visible = false;
    hatAnchor.add(g);
  });

  const setHat = (hat: HatType) => {
    (Object.keys(hats) as HatType[]).forEach((k) => {
      hats[k].visible = k === hat;
    });
  };
  setHat('Straw_Hat');

  return {
    root,
    bodyTilt,
    rotors,
    eyeMat,
    hats,
    setHat,
  };
}

function createStrawHat(): THREE.Group {
  const g = new THREE.Group();
  const strawMat = new THREE.MeshStandardMaterial({
    color: 0xe3bd64,
    roughness: 0.88,
    metalness: 0.0,
  });
  const ribbonMat = new THREE.MeshStandardMaterial({
    color: 0xb8352a,
    roughness: 0.7,
    metalness: 0.02,
  });

  // Curved woven brim via LatheGeometry
  const brimPts = [
    new THREE.Vector2(0.14, 0.02),
    new THREE.Vector2(0.28, 0.015),
    new THREE.Vector2(0.38, -0.015),
    new THREE.Vector2(0.41, -0.03),
    new THREE.Vector2(0.38, -0.04),
    new THREE.Vector2(0.14, 0.0),
  ];
  const brim = new THREE.Mesh(new THREE.LatheGeometry(brimPts, 20), strawMat);
  brim.castShadow = true;
  g.add(brim);

  // Domed crown
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.21, 0.16, 18), strawMat);
  crown.position.y = 0.09;
  crown.castShadow = true;
  g.add(crown);

  const crownCap = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), strawMat);
  crownCap.scale.set(1, 0.45, 1);
  crownCap.position.y = 0.165;
  g.add(crownCap);

  // Red farmer ribbon
  const ribbon = new THREE.Mesh(new THREE.CylinderGeometry(0.195, 0.212, 0.042, 18), ribbonMat);
  ribbon.position.y = 0.036;
  g.add(ribbon);

  return g;
}

function createWizardHat(): THREE.Group {
  const g = new THREE.Group();
  const feltMat = new THREE.MeshStandardMaterial({ color: 0x2e3570, roughness: 0.84, metalness: 0.05 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xf0be43, roughness: 0.3, metalness: 0.72 });

  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.39, 0.025, 20), feltMat);
  g.add(brim);

  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.045, 16), goldMat);
  band.position.y = 0.035;
  g.add(band);

  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.19, 0.44, 16), feltMat);
  cone.position.set(0, 0.25, -0.02);
  cone.rotation.x = -0.14;
  cone.castShadow = true;
  g.add(cone);

  const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.042, 0), goldMat);
  star.position.set(0, 0.46, -0.05);
  g.add(star);

  return g;
}

function createTrafficConeHat(): THREE.Group {
  const g = new THREE.Group();
  const orangeMat = new THREE.MeshStandardMaterial({ color: 0xf05a1a, roughness: 0.45, metalness: 0.05 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf4f4f2, roughness: 0.32, metalness: 0.1 });

  const base = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.035, 0.32), orangeMat);
  g.add(base);

  const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.15, 0.36, 14), orangeMat);
  cone.position.y = 0.19;
  cone.castShadow = true;
  g.add(cone);

  const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.102, 0.085, 14), whiteMat);
  stripe.position.y = 0.21;
  g.add(stripe);

  return g;
}

function createCrownHat(): THREE.Group {
  const g = new THREE.Group();
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xf2bf38, roughness: 0.22, metalness: 0.88 });
  const rubyMat = new THREE.MeshStandardMaterial({ color: 0xd92638, roughness: 0.15, metalness: 0.2 });

  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.17, 0.1, 16), goldMat);
  band.position.y = 0.05;
  g.add(band);

  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.048, 0.12, 6), goldMat);
    spike.position.set(Math.cos(a) * 0.175, 0.145, Math.sin(a) * 0.175);
    g.add(spike);

    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.024, 0), rubyMat);
    gem.position.set(Math.cos(a) * 0.192, 0.055, Math.sin(a) * 0.192);
    g.add(gem);
  }
  return g;
}

// ======================== COUNTRYSIDE DIORAMA LANDMARKS ========================

export function createBarnAndSilo(mats: SharedMaterials): THREE.Group {
  const g = new THREE.Group();

  // Barn main timber body
  const body = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.85, 2.2), mats.barnRed);
  body.position.set(0, 0.925, 0);
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  // Stone foundation plinth
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(2.94, 0.24, 2.34), mats.stone);
  plinth.position.set(0, 0.12, 0);
  plinth.receiveShadow = true;
  g.add(plinth);

  // Gambrel / Pitched gable roof
  const roofShape = new THREE.Shape();
  roofShape.moveTo(-1.58, 0);
  roofShape.lineTo(-1.05, 0.78);
  roofShape.lineTo(0, 1.16);
  roofShape.lineTo(1.05, 0.78);
  roofShape.lineTo(1.58, 0);
  roofShape.closePath();

  const roofGeo = new THREE.ExtrudeGeometry(roofShape, {
    depth: 2.48,
    bevelEnabled: true,
    bevelSize: 0.04,
    bevelThickness: 0.04,
    bevelSegments: 2,
  });
  roofGeo.translate(0, 0, -1.24);
  const roof = new THREE.Mesh(roofGeo, mats.roofShingle);
  roof.position.y = 1.82;
  roof.castShadow = true;
  g.add(roof);

  // White cross-braced barn doors
  const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(1.12, 1.24, 0.08), mats.barnTrim);
  doorFrame.position.set(0, 0.74, 1.1);
  g.add(doorFrame);

  const doorInset = new THREE.Mesh(new THREE.BoxGeometry(0.96, 1.1, 0.09), mats.barnRed);
  doorInset.position.set(0, 0.74, 1.11);
  g.add(doorInset);

  const cross1 = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.08, 0.11), mats.barnTrim);
  cross1.position.set(0, 0.74, 1.12);
  cross1.rotation.z = 0.72;
  g.add(cross1);

  const cross2 = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.08, 0.11), mats.barnTrim);
  cross2.position.set(0, 0.74, 1.12);
  cross2.rotation.z = -0.72;
  g.add(cross2);

  // Hayloft window
  const loft = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.44, 0.12), mats.barnTrim);
  loft.position.set(0, 2.24, 1.12);
  g.add(loft);

  const loftGlass = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.3, 0.14), mats.woodDark);
  loftGlass.position.set(0, 2.24, 1.13);
  g.add(loftGlass);

  addSiloAndBarnDetails(THREE, g, mats);
  return g;
}

export function createWindmill(mats: SharedMaterials): { group: THREE.Group; sails: THREE.Group } {
  return buildWindmill(THREE, mats);
}

export function createCloudCluster(mats: SharedMaterials, scale = 1): THREE.Group {
  const g = new THREE.Group();
  const puffs: [number, number, number, number][] = [
    [0, 0, 0, 1.1],
    [-1.0, -0.15, 0.2, 0.85],
    [1.05, -0.18, -0.1, 0.9],
    [0.35, 0.35, 0.2, 0.72],
    [-0.45, 0.28, -0.25, 0.68],
  ];
  for (const [x, y, z, r] of puffs) {
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), mats.cloud);
    m.position.set(x, y, z);
    m.scale.set(1.25, 0.72, 1.0);
    g.add(m);
  }
  g.scale.setScalar(scale);
  return g;
}

export function createWaterWell(mats: SharedMaterials): THREE.Group {
  const g = new THREE.Group();

  const stoneRing = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.68, 0.62, 10), mats.stone);
  stoneRing.position.y = 0.31;
  stoneRing.castShadow = true;
  stoneRing.receiveShadow = true;
  g.add(stoneRing);

  const waterSurface = new THREE.Mesh(
    new THREE.CircleGeometry(0.48, 12),
    new THREE.MeshStandardMaterial({ color: 0x3b95c9, roughness: 0.16, metalness: 0.2 }),
  );
  waterSurface.rotation.x = -Math.PI / 2;
  waterSurface.position.y = 0.56;
  g.add(waterSurface);

  const postGeo = new THREE.BoxGeometry(0.1, 1.05, 0.1);
  const postL = new THREE.Mesh(postGeo, mats.woodDark);
  postL.position.set(-0.5, 1.04, 0);
  postL.castShadow = true;
  const postR = new THREE.Mesh(postGeo, mats.woodDark);
  postR.position.set(0.5, 1.04, 0);
  postR.castShadow = true;
  g.add(postL, postR);

  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.12, 8), mats.wood);
  beam.rotation.z = Math.PI / 2;
  beam.position.set(0, 1.18, 0);
  g.add(beam);

  const roof = new THREE.Mesh(new THREE.ConeGeometry(0.88, 0.62, 4), mats.roofShingle);
  roof.rotation.y = Math.PI / 4;
  roof.position.y = 1.72;
  roof.castShadow = true;
  g.add(roof);

  addWellDetails(THREE, g, mats);
  return g;
}

export function createWildflowerPatch(mats: SharedMaterials, seed = 1): THREE.Group {
  const g = new THREE.Group();
  const floret = new THREE.DodecahedronGeometry(0.061, 0);
  const petals = new THREE.Shape();
  for (let point = 0; point < 20; point++) {
    const angle = point * Math.PI / 10;
    const radius = [0.039, 0.075, 0.088, 0.075][point % 4];
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (point === 0) petals.moveTo(x, y);
    else petals.lineTo(x, y);
  }
  petals.closePath();
  const flower = new THREE.ShapeGeometry(petals).rotateX(-Math.PI / 2);
  const colors = [mats.sunflowerPetal, mats.barnTrim, mats.cactusFlower];
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2 + seed;
    const spread = 0.15 + (i % 3) * 0.16;
    const x = Math.cos(angle) * spread;
    const z = Math.sin(angle) * spread;
    const height = 0.18 + (i % 3) * 0.055;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.013, height, 5), mats.grassBladeGreen);
    stem.position.set(x, height / 2, z);
    const leaf = new THREE.Mesh(floret, mats.grassBladeGreen);
    leaf.position.set(x + 0.024, height * 0.48, z);
    leaf.scale.set(0.9, 0.23, 0.36);
    leaf.rotation.set(0, angle, 0.37);
    g.add(stem, leaf);
    const color = colors[(i + Math.floor(seed)) % colors.length];
    const blossom = new THREE.Mesh(flower, color);
    blossom.position.set(x, height + 0.003, z);
    blossom.rotation.y = -angle;
    g.add(blossom);
    const core = new THREE.Mesh(floret, mats.baleStraw);
    core.position.set(x, height + 0.027, z);
    core.scale.set(0.43, 0.29, 0.43);
    g.add(core);
  }
  return g;
}

export function createWoodenBridge(mats: SharedMaterials): THREE.Group {
  const g = new THREE.Group();
  const plankCount = 13;
  const span = 5.4;
  const plankGeo = new THREE.BoxGeometry(0.36, 0.09, 2.15);

  for (let i = 0; i < plankCount; i++) {
    const t = i / (plankCount - 1) - 0.5;
    const x = t * span;
    const archY = Math.cos(t * Math.PI) * 0.52 + 0.08;
    const plank = new THREE.Mesh(plankGeo, i % 2 === 0 ? mats.wood : mats.woodDark);
    plank.position.set(x, archY, 0);
    plank.rotation.z = -Math.sin(t * Math.PI) * 0.28;
    plank.castShadow = true;
    plank.receiveShadow = true;
    g.add(plank);
  }

  // Handrail posts & curved side rails
  const postGeo = new THREE.BoxGeometry(0.14, 0.92, 0.14);
  for (const side of [-1.02, 1.02]) {
    const railPts: THREE.Vector3[] = [];
    for (let i = 0; i < 5; i++) {
      const t = i / 4 - 0.5;
      const x = t * span;
      const archY = Math.cos(t * Math.PI) * 0.52 + 0.12;
      const post = new THREE.Mesh(postGeo, mats.woodDark);
      post.position.set(x, archY + 0.42, side);
      post.castShadow = true;
      g.add(post);
      railPts.push(new THREE.Vector3(x, archY + 0.84, side));
    }
    const railCurve = new THREE.CatmullRomCurve3(railPts);
    const rail = new THREE.Mesh(new THREE.TubeGeometry(railCurve, 14, 0.055, 6, false), mats.wood);
    rail.castShadow = true;
    g.add(rail);
  }
  return g;
}

export function createSupplyCrates(mats: SharedMaterials): THREE.Group {
  const g = new THREE.Group();
  const specs: [number, number, number, number, number][] = [
    [0, 0.34, 0, 0.68, 0.15],
    [0.72, 0.28, 0.18, 0.56, -0.32],
    [0.26, 0.9, 0.08, 0.5, 0.48],
  ];
  for (const [x, y, z, s, ry] of specs) {
    const crate = new THREE.Mesh(new THREE.BoxGeometry(s, s, s), mats.wood);
    crate.position.set(x, y, z);
    crate.rotation.y = ry;
    crate.castShadow = true;
    crate.receiveShadow = true;
    g.add(crate);

  }
  addCrateDetails(THREE, g, mats);
  return g;
}


