// Farm scene choreography on Zorza. This module owns everything that moves: the camera orbit and
// its scripted poses, the instance handle pools for tiles, crops, fence, drones, atmosphere,
// debris and the effects ring buffers, and the per-frame sync from FarmState. The engine and the
// scene content live in FarmRenderer; the game rules live in the game layer, which this scene only
// reads. Every animation number is kept from the original three.js scene so the farm looks the
// same on either backend.

import {
  applyOrbit,
  attachOrbit,
  createOrbit,
  lookAt,
  stopOrbit,
  updateCamera,
  updateOrbit,
  type Camera,
  type Orbit,
} from 'zorzajs';
import { Color, Euler, Quaternion, Vector3 } from '../geometry/index.ts';
import { getPumpkinPatches, isTurboActive } from '../game/farmEngine.ts';
import type { DroneActionEvent, FarmState, GameScreenState, HatType } from '../game/types.ts';
import { createDroneModel, type DroneRig } from '../content/models.ts';
import { hash2D, smoothstep, TILE_STEP, TILE_TOP_Y } from '../scene/valleyLayout.ts';
import { islandDimensions } from '../scene/floatingIsland.ts';
import { DEBRIS_KINDS, type DebrisKind } from '../scene/spaceDebris.ts';
import { VOLUME_BOUNDS, VOLUME_TYPES, volumeView, type AtmosphereVolume } from '../scene/atmosphereVolumes.ts';
import type { FarmRenderer } from './renderer.ts';

const MAX_TILES = 900; // A 30×30 megafarm.
const MAX_DRONES = 16;
const MAX_FLYING_RESOURCES = 160;
const MAX_PARTICLES = 220;
const MAX_FENCE_POSTS = 160;
const MAX_FENCE_RAILS = 320;
const DEBRIS_PER_KIND = 3;
const VOLUME_VIEWS = 6;

const CLOUD_POSITIONS = [
  [-34, -12, -25, 4.7], [45, -19, 10, 4.2], [-41, -21, 22, 5.3], [34, -22, -43, 5.9],
  [10, -14, -33, 3.2], [-26, -16, -3, 2.8], [-11, -21, 39, 3.9], [19, -25, 27, 4.6],
] as const;

const HATS = ['Straw_Hat', 'Wizard_Hat', 'Traffic_Cone', 'Crown'] as const;

interface TileSlot {
  handle: number;
  material: number;
}

interface CropPool {
  mesh: string;
  /** 'axes' meshes draw a per-axis scale (growth); 'uniform' meshes take one scale. */
  scaleMode: 'axes' | 'uniform';
  handles: number[];
  count: number;
  visible: number;
}

interface DroneVisualSlot {
  inUse: boolean;
  droneId: number;
  rig: DroneRig;
  body: number;
  eye: number;
  rotors: number[];
  shadow: number;
  hats: number[];
  lastEyeMaterial: number;
  worldPos: Vector3;
  vel: Vector3;
  roll: number;
  flipProgress: number;
  spawnScale: number;
  hoverPhase: number;
  activeHat: HatType;
}

interface VolumePlacement {
  type: AtmosphereVolume;
  handles: number[];
  baseX: number;
  x: number;
  y: number;
  z: number;
  scale: number;
  rotY: number;
}

interface ParticleSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  scale: number;
  hex: number;
}

interface FlyingResourceSlot {
  active: boolean;
  delay: number;
  age: number;
  duration: number;
  droneId: number | undefined;
  p0x: number; p0y: number; p0z: number;
  p1x: number; p1y: number; p1z: number;
  p2x: number; p2y: number; p2z: number;
  p3x: number; p3y: number; p3z: number;
  spinSpeed: number;
  baseScale: number;
  hex: number;
}

/** Cubic Bézier written into `out`, allocation-free. */
function evalCubicBezier(
  out: Vector3, t: number,
  p0x: number, p0y: number, p0z: number,
  p1x: number, p1y: number, p1z: number,
  p2x: number, p2y: number, p2z: number,
  p3x: number, p3y: number, p3z: number,
): Vector3 {
  const mt = 1 - t;
  const mt2 = mt * mt;
  const mt3 = mt2 * mt;
  const t2 = t * t;
  const t3 = t2 * t;
  out.set(
    mt3 * p0x + 3 * mt2 * t * p1x + 3 * mt * t2 * p2x + t3 * p3x,
    mt3 * p0y + 3 * mt2 * t * p1y + 3 * mt * t2 * p2y + t3 * p3y,
    mt3 * p0z + 3 * mt2 * t * p1z + 3 * mt * t2 * p2z + t3 * p3z,
  );
  return out;
}

/** A neighbour island of the voice room's archipelago, as the scene places it. */
export interface SceneIslet {
  id: string;
  /** The neighbour's field side: a bigger farm floats as a bigger islet. */
  size: number;
}

const MAX_ISLETS = 7;
/** The camera starts at this orbit angle; the islets fan out on the far side of the island. */
const ISLET_BEARING = 0.56 + Math.PI;

export class FarmScene {
  private readonly container: HTMLElement;
  private readonly renderer: FarmRenderer;
  private readonly canvas: HTMLCanvasElement;
  private readonly camera: Camera;
  private readonly onTickCallback: (dt: number) => { farm: FarmState; events: DroneActionEvent[] };

  private readonly orbit: Orbit;
  private readonly detachOrbit: () => void;
  /** The scripted look-at point the camera lerps toward while the choreography owns the pose. */
  private readonly scriptLook = new Vector3(-2.2, 0.5, 0);

  private islandSize: ReturnType<typeof islandDimensions> = islandDimensions(3);
  private rebuilding = false;

  // Handle pools, respawned lazily after a rebuild.
  private tiles: TileSlot[] = [];
  private tileDefaultMaterial = 0;
  private crops: CropPool[] = [];
  private fencePosts: number[] = [];
  private fenceRails: number[] = [];
  private sky = 0;
  private stars = 0;
  private atmosphere: VolumePlacement[] = [];
  private debris: Record<DebrisKind, number[]> = {
    'basalt-shard': [], 'sandstone-shard': [], 'geode-pebble': [], 'cyan-crystal': [],
  };
  private isletTargets: SceneIslet[] = [];
  private isletHandles: (number | undefined)[] = [];
  private isletAnchors: { id: string; x: number; y: number; z: number }[] = [];
  private droneSlots: DroneVisualSlot[] = [];
  private droneSlotsById = new Map<number, DroneVisualSlot>();
  private primaryDroneWorldPos = new Vector3(0, 1.32, 0);
  private flyingRes: number[] = [];
  private flyingTrail: number[] = [];
  private particles: number[] = [];

  // Per-tile tactile spring arrays and pooled effect state (zero GC in the frame loop).
  private tilePlantPop = new Float32Array(MAX_TILES);
  private tileBounce = new Float32Array(MAX_TILES);
  private flyingResources: FlyingResourceSlot[] = [];
  private flyingCursor = 0;
  private particleSlots: ParticleSlot[] = [];
  private particleCursor = 0;

  private readonly _euler = new Euler();
  private readonly _quat = new Quaternion();
  private readonly _color = new Color();
  private readonly _bezierPt = new Vector3();
  private readonly _bezierTrail = new Vector3();

  // Camera & loop state.
  private screenState: GameScreenState = 'title';
  private titleOrbit = true;
  private titleAngle = 0.56;
  private editorRight = 0;
  private editorBottom = 0;
  private readonly reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  private debugOpen = false;
  private followDrone = false;
  private manualCameraActive = false;
  private cameraShake = 0;
  private elapsed = 0;
  private smoothedFps = 60;
  private disposed = false;

  constructor(container: HTMLElement, renderer: FarmRenderer, initialFarm: FarmState,
    onTick: (dt: number) => { farm: FarmState; events: DroneActionEvent[] }) {
    this.container = container;
    this.renderer = renderer;
    this.canvas = renderer.canvas;
    this.camera = renderer.camera;
    this.onTickCallback = onTick;

    const startAngle = 0.56;
    lookAt(this.camera, Math.sin(startAngle) * 14.2, 8.2, Math.cos(startAngle) * 14.2, -2.2, 0.5, 0);

    // Manual control: the orbit eases user input; the choreography owns the pose otherwise.
    this.orbit = createOrbit(startAngle, 0.5, 14.2, {
      target: [-2.2, 0.5, 0],
      minDistance: 4.5,
      maxDistance: 95,
      // OrbitControls' polar 0.2…0.56π is the elevation −0.19…1.37 rad here.
      minPitch: Math.PI / 2 - Math.PI * 0.56,
      maxPitch: Math.PI / 2 - 0.2,
      damping: 0.2,
      inertia: 0,
      enableKeys: false,
    });
    // Sync the pose before Zorza queues the first input, since stopOrbit clears queued motion.
    this.canvas.addEventListener('pointerdown', this.markManualCamera);
    this.canvas.addEventListener('wheel', this.markManualCamera, { passive: true });
    this.detachOrbit = attachOrbit(this.orbit, this.canvas);
    window.addEventListener('resize', this.handleResize);

    this.spawnStatics();
    this.initCropPools();
    this.initAtmosphere();
    this.initEffectPools();

    this.applyWorldSizeLayout(initialFarm.worldSize);
    this.syncTiles(initialFarm);
    const startPos = this.tileToWorld(initialFarm.drone.x, initialFarm.drone.y, initialFarm.worldSize);
    const primary = this.acquireDroneSlot(initialFarm.drone.id, startPos.x, startPos.z, initialFarm.drone.hat, true);
    this.primaryDroneWorldPos.copy(primary.worldPos);

    this.renderer.engine.start(this.renderer.scene, this.camera, this.update);
    this.handleResize();
  }

  // ======================== POOLS ========================

  /** Spawns one instance with the content's shadow flag: only crops, fence and drones cast. */
  private spawnMesh(mesh: string): number {
    return this.renderer.scene.spawn(mesh, {
      castShadows: this.renderer.content.meshInfo[mesh]?.castShadows ?? false,
    });
  }

  private spawnStatics(): void {
    this.sky = this.spawnMesh('sky');
    this.stars = this.spawnMesh('stars');
    // The island and the bed keep identity transforms; the content builds them at the farm size.
    this.spawnMesh('island');
    this.spawnMesh('farmBed');
  }

  private initCropPools(): void {
    // The merged meshes: crop.tree carries trunk + canopy, crop.sunflowerHead carries disc + petals.
    const defs: [string, 'axes' | 'uniform'][] = [
      ['crop.grassBlades', 'axes'], ['crop.wheatEars', 'axes'],
      ['crop.bushWood', 'uniform'], ['crop.bushFoliage', 'uniform'], ['crop.bushBerries', 'uniform'],
      ['crop.tree', 'axes'], ['crop.treeApples', 'axes'],
      ['crop.carrotRoots', 'axes'], ['crop.carrotFronds', 'axes'],
      ['crop.pumpkin', 'axes'], ['crop.giantPumpkin', 'axes'], ['crop.wiltedPumpkin', 'uniform'],
      ['crop.pumpkinSprout', 'uniform'],
      ['crop.sunflowerStalk', 'uniform'], ['crop.sunflowerHead', 'uniform'],
      ['crop.cactusBody', 'axes'], ['crop.cactusFlower', 'axes'],
    ];
    this.crops = defs.map(([mesh, scaleMode]) => ({ mesh, scaleMode, handles: [], count: 0, visible: 0 }));
  }

  private cropOf(name: string): CropPool {
    return this.crops.find(pool => pool.mesh === `crop.${name}`)!;
  }

  private initAtmosphere(): void {
    this.atmosphere = [];
    for (const type of VOLUME_TYPES) {
      const placements: readonly (readonly [number, number, number, number])[] =
        type === 'cloud' ? CLOUD_POSITIONS : [[0, -20, 0, 1]];
      for (const [i, [x, y, z, scale]] of placements.entries()) {
        this.atmosphere.push({ type, handles: [], baseX: x, x, y, z, scale, rotY: i * 2.399963 });
      }
    }
  }

  private initEffectPools(): void {
    for (let i = 0; i < MAX_FLYING_RESOURCES; i++) {
      this.flyingResources.push({
        active: false, delay: 0, age: 0, duration: 0.95, droneId: undefined,
        p0x: 0, p0y: 0, p0z: 0, p1x: 0, p1y: 0, p1z: 0, p2x: 0, p2y: 0, p2z: 0, p3x: 0, p3y: 0, p3z: 0,
        spinSpeed: 6, baseScale: 1, hex: 0xffffff,
      });
    }
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particleSlots.push({ active: false, x: 0, y: -50, z: 0, vx: 0, vy: 0, vz: 0, age: 0, life: 1, scale: 0, hex: 0xffffff });
    }
  }

  /** Clears every pool after a scene rebuild; handles respawn lazily on the next frame. */
  private resetPools(): void {
    this.tiles.length = 0;
    this.tileDefaultMaterial = 0;
    for (const pool of this.crops) { pool.handles.length = 0; pool.count = pool.visible = 0; }
    this.fencePosts.length = 0;
    this.fenceRails.length = 0;
    this.spawnStatics();
    for (const placement of this.atmosphere) placement.handles.length = 0;
    for (const kind of DEBRIS_KINDS) this.debris[kind].length = 0;
    this.isletHandles.length = 0;
    this.droneSlots = this.droneSlots.filter(slot => slot.inUse);
    for (const slot of this.droneSlots) {
      // Slots persist across a rebuild; their handles die with the old scene and respawn here.
      slot.body = this.spawnMesh('drone.body');
      slot.eye = this.spawnMesh('drone.eye');
      slot.shadow = this.spawnMesh('drone.shadow');
      slot.rotors = [this.spawnMesh('drone.rotor'), this.spawnMesh('drone.rotor'),
        this.spawnMesh('drone.rotor'), this.spawnMesh('drone.rotor')];
      slot.hats = HATS.map(hatName => this.spawnMesh(`hat.${hatName}`));
      slot.lastEyeMaterial = -1;
    }
    this.flyingRes.length = 0;
    this.flyingTrail.length = 0;
    this.particles.length = 0;
  }

  // ======================== LAYOUT ========================

  private tileToWorld(gx: number, gy: number, worldSize: number): { x: number; z: number } {
    const half = (worldSize - 1) * 0.5;
    return { x: (gx - half) * TILE_STEP, z: (half - gy) * TILE_STEP };
  }

  private applyWorldSizeLayout(worldSize: number): void {
    this.islandSize = islandDimensions(worldSize);
    const { fenceHalf, fenceSegments } = this.islandSize;
    this.rebuildFence(fenceSegments, fenceHalf);
    this.updateOrbitRange();
    this.manualCameraActive = false;
  }

  private overviewDistance(aspect: number): number {
    const { halfWidth } = this.islandSize;
    return Math.max(halfWidth * 2.7 + 2.6, halfWidth * 4.26 / Math.max(0.35, aspect));
  }

  private updateOrbitRange(): void {
    this.orbit.maxDistance = Math.min(256, Math.max(36, this.overviewDistance(this.camera.aspect) * 1.95));
  }

  /** Post-and-rail fence around the bed, with corner posts deduplicated as in the original. */
  private rebuildFence(segments: number, halfSpan: number): void {
    const scene = this.renderer.scene;
    const segLen = (halfSpan * 2) / segments;
    let postIdx = 0;
    let railIdx = 0;

    const addSide = (startX: number, startZ: number, dirX: number, dirZ: number, rotY: number): void => {
      for (let i = 0; i <= segments; i++) {
        if (dirZ !== 0 && (i === 0 || i === segments)) {
          // Corner posts belong to the horizontal sides; the vertical sides only add rails.
        } else if (postIdx < MAX_FENCE_POSTS) {
          const handle = this.fencePosts[postIdx] ||= this.spawnMesh('fence.post');
          scene.setVisible(handle, true);
          scene.setTransform(handle, startX + dirX * i * segLen, 0.395, startZ + dirZ * i * segLen, 0, 0, 0, 1, 1);
          postIdx++;
        }
        if (i < segments) {
          const mx = startX + dirX * (i + 0.5) * segLen;
          const mz = startZ + dirZ * (i + 0.5) * segLen;
          for (const ry of [0.26, 0.54]) {
            if (railIdx >= MAX_FENCE_RAILS) break;
            const handle = this.fenceRails[railIdx] ||= this.spawnMesh('fence.rail');
            scene.setVisible(handle, true);
            this._euler.set(0, rotY, 0);
            this._quat.setFromEuler(this._euler);
            scene.setTransformAxes(handle, mx, ry, mz,
              this._quat.x, this._quat.y, this._quat.z, this._quat.w, segLen, 1, 1);
            railIdx++;
          }
        }
      }
    };

    addSide(-halfSpan, -halfSpan, 1, 0, 0);
    addSide(-halfSpan, halfSpan, 1, 0, 0);
    addSide(-halfSpan, -halfSpan, 0, 1, Math.PI / 2);
    addSide(halfSpan, -halfSpan, 0, 1, Math.PI / 2);

    for (let i = postIdx; i < this.fencePosts.length; i++) scene.setVisible(this.fencePosts[i], false);
    for (let i = railIdx; i < this.fenceRails.length; i++) scene.setVisible(this.fenceRails[i], false);
  }

  // ======================== FRAME LOOP ========================

  private update = (rawDt: number): void => {
    if (this.disposed) return;
    if (rawDt > 0.0005 && rawDt < 1.0) {
      const instFps = 1 / rawDt;
      this.smoothedFps = this.smoothedFps * 0.88 + instFps * 0.12;
    }
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
    this.elapsed += dt;

    const { farm, events } = this.onTickCallback(dt);

    if (farm.worldSize !== this.renderer.worldSize) {
      if (this.rebuilding) return;
      this.rebuilding = true;
      void this.renderer.rebuild(farm.worldSize).then(swapped => {
        this.rebuilding = false;
        if (swapped && !this.disposed) {
          // Old handles belong to the destroyed scene, including the fence used by the layout.
          this.resetPools();
          this.applyWorldSizeLayout(this.renderer.worldSize);
          // Even if the farm changed again during loading, restart so the next tick can catch up.
          this.renderer.engine.start(this.renderer.scene, this.camera, this.update);
        }
      });
      return;
    }

    this.updateTileSprings(dt);
    this.syncTiles(farm);
    this.syncDrones(farm, dt);
    if (events.length > 0) this.processEvents(farm, events);
    this.animateDebris();
    this.animateIslets();
    this.updateFlyingResources(dt);
    this.updateParticles(dt);
    this.updateCamera(dt);
    const scene = this.renderer.scene;
    const eye = this.camera.position;
    scene.setTransform(this.sky, eye[0], eye[1], eye[2], 0, 0, 0, 1, 1);
    scene.setTransform(this.stars, eye[0], eye[1], eye[2], 0, 0, 0, 1, 1);
    this.updateAtmosphere();
    this.canvas.dataset.worldSize = String(farm.worldSize);
  };

  private updateTileSprings(dt: number): void {
    const popDecay = dt * 3.1;
    const bounceDecay = dt * 4.4;
    for (let i = 0; i < MAX_TILES; i++) {
      if (this.tilePlantPop[i] > 0) this.tilePlantPop[i] = Math.max(0, this.tilePlantPop[i] - popDecay);
      if (this.tileBounce[i] > 0) this.tileBounce[i] = Math.max(0, this.tileBounce[i] - bounceDecay);
    }
  }

  // ======================== TILES & CROPS ========================

  private writeCrop(pool: CropPool, index: number,
    px: number, py: number, pz: number, rx: number, ry: number, rz: number,
    sx: number, sy: number, sz: number): void {
    const scene = this.renderer.scene;
    const handle = pool.handles[index] ||= this.spawnMesh(pool.mesh);
    this._euler.set(rx, ry, rz);
    this._quat.setFromEuler(this._euler);
    if (pool.scaleMode === 'axes') {
      scene.setTransformAxes(handle, px, py, pz, this._quat.x, this._quat.y, this._quat.z, this._quat.w, sx, sy, sz);
    } else {
      scene.setTransform(handle, px, py, pz, this._quat.x, this._quat.y, this._quat.z, this._quat.w, sz);
    }
  }

  private syncTiles(farm: FarmState): void {
    const scene = this.renderer.scene;
    const size = farm.worldSize;
    const half = (size - 1) * 0.5;
    const tNow = this.elapsed;
    const pumpkinPatches = getPumpkinPatches(farm);
    if (this.tileDefaultMaterial === 0) {
      const tileMesh = this.renderer.content.meshes[this.renderer.content.registry.mesh.tile];
      this.tileDefaultMaterial = tileMesh.submeshes[0].material;
    }

    const grass = this.cropOf('grassBlades');
    const wheat = this.cropOf('wheatEars');
    const bushWood = this.cropOf('bushWood');
    const bushFoliage = this.cropOf('bushFoliage');
    const bushBerries = this.cropOf('bushBerries');
    const tree = this.cropOf('tree');
    const treeApples = this.cropOf('treeApples');
    const carrotRoots = this.cropOf('carrotRoots');
    const carrotFronds = this.cropOf('carrotFronds');
    const pumpkin = this.cropOf('pumpkin');
    const giantPumpkin = this.cropOf('giantPumpkin');
    const wiltedPumpkin = this.cropOf('wiltedPumpkin');
    const pumpkinSprout = this.cropOf('pumpkinSprout');
    const sunStalk = this.cropOf('sunflowerStalk');
    const sunHead = this.cropOf('sunflowerHead');
    const cactusBody = this.cropOf('cactusBody');
    const cactusFlower = this.cropOf('cactusFlower');
    grass.count = wheat.count = bushWood.count = bushFoliage.count = bushBerries.count = 0;
    tree.count = treeApples.count = carrotRoots.count = carrotFronds.count = 0;
    pumpkin.count = giantPumpkin.count = wiltedPumpkin.count = pumpkinSprout.count = 0;
    sunStalk.count = sunHead.count = cactusBody.count = cactusFlower.count = 0;

    for (let y = 0; y < size; y++) {
      const row = farm.tiles[y];
      const wz = (half - y) * TILE_STEP;
      for (let x = 0; x < size; x++) {
        const tile = row[x];
        const wx = (x - half) * TILE_STEP;
        const flatIdx = y * size + x;

        const bounce = flatIdx < MAX_TILES ? this.tileBounce[flatIdx] : 0;
        const bounceOffset = bounce > 0.001 ? -Math.sin(bounce * Math.PI) * 0.075 : 0;

        // 1. The tile ground slab, with its tactile till/harvest vertical bounce.
        const slot = this.tiles[flatIdx] ||= { handle: this.spawnMesh('tile'), material: this.tileDefaultMaterial };
        scene.setTransform(slot.handle, wx, 0.09 + bounceOffset, wz, 0, 0, 0, 1, 1);
        if (tile.ground === 'Grassland') {
          if (slot.material !== this.tileDefaultMaterial) {
            scene.setMaterial(slot.handle, this.tileDefaultMaterial);
            slot.material = this.tileDefaultMaterial;
          }
        } else {
          const wet = tile.water > 0.12;
          const material = this.renderer.content.registry.material[wet ? 'soilWetTile@tile' : 'soilDryTile@tile'];
          if (slot.material !== material) {
            scene.setMaterial(slot.handle, material);
            slot.material = material;
          }
        }

        if (tile.entity === 'None') continue;

        // Elastic plant pop-in multiplier when freshly sown.
        const popRaw = flatIdx < MAX_TILES ? this.tilePlantPop[flatIdx] : 0;
        const popMult = popRaw > 0.001
          ? 0.45 + 0.55 * (1 - popRaw) + Math.sin((1 - popRaw) * Math.PI) * 0.34
          : 1.0;

        const g = tile.growth;
        const h = hash2D(x, y);
        const yaw = h * Math.PI * 2;
        const sizeJitter = (0.93 + hash2D(y + 17, x + 31) * 0.14) * popMult;
        const phase = tNow * 2.1 + x * 0.72 + y * 0.88;
        const baseY = TILE_TOP_Y + bounceOffset;

        if (tile.entity === 'Grass') {
          const swayZ = Math.sin(phase) * 0.055;
          const swayX = Math.cos(phase * 0.8) * 0.035;
          const sx = (0.86 + g * 0.16) * sizeJitter;
          const sy = (0.34 + g * 0.68) * sizeJitter;
          this.writeCrop(grass, grass.count++, wx, baseY, wz, swayX, yaw, swayZ, sx, sy, sx);
          if (g > 0.55) {
            const wg = smoothstep(0.55, 1.0, g);
            this.writeCrop(wheat, wheat.count++, wx, baseY, wz, 0, yaw, 0,
              sx * (0.7 + wg * 0.34), sy * (0.55 + wg * 0.5), sx * (0.7 + wg * 0.34));
          }
        } else if (tile.entity === 'Bush') {
          const swayZ = Math.sin(phase) * 0.032;
          const s = (0.28 + g * 0.76) * sizeJitter;
          this.writeCrop(bushWood, bushWood.count++, wx, baseY, wz, 0, yaw, swayZ, s, s, s);
          this.writeCrop(bushFoliage, bushFoliage.count++, wx, baseY, wz, 0, yaw, swayZ, s, s, s);
          if (g > 0.65) {
            const bg = smoothstep(0.65, 1.0, g);
            this.writeCrop(bushBerries, bushBerries.count++, wx, baseY, wz, 0, yaw, swayZ, s * bg, s * bg, s * bg);
          }
        } else if (tile.entity === 'Tree') {
          const swayZ = Math.sin(phase * 0.8) * 0.024;
          const sx = (0.24 + g * 0.82) * sizeJitter;
          const sy = (0.26 + g * 0.86) * sizeJitter;
          this.writeCrop(tree, tree.count++, wx, baseY, wz, 0, yaw, swayZ, sx, sy, sx);
          if (g > 0.72) {
            const ag = smoothstep(0.72, 1.0, g);
            this.writeCrop(treeApples, treeApples.count++, wx, baseY, wz, 0, yaw, swayZ,
              sx * (0.65 + ag * 0.35), sy * (0.65 + ag * 0.35), sx * (0.65 + ag * 0.35));
          }
        } else if (tile.entity === 'Carrot') {
          const swayZ = Math.sin(phase) * 0.048;
          const sx = (0.3 + g * 0.72) * sizeJitter;
          const sy = (0.24 + g * 0.82) * sizeJitter;
          this.writeCrop(carrotRoots, carrotRoots.count++, wx, baseY, wz, 0, yaw, 0, sx, sy, sx);
          this.writeCrop(carrotFronds, carrotFronds.count++, wx, baseY, wz,
            Math.cos(phase * 0.9) * 0.03, yaw, swayZ, sx, sy, sx);
        } else if (tile.entity === 'Pumpkin' || tile.entity === 'Wilted_Pumpkin') {
          const patch = pumpkinPatches[flatIdx];
          if (patch) {
            if (x !== patch.x || y !== patch.y) continue;
            const shortSide = Math.min(patch.width, patch.height);
            this.writeCrop(giantPumpkin, giantPumpkin.count++,
              wx + (patch.width - 1) * TILE_STEP * 0.5, baseY, wz - (patch.height - 1) * TILE_STEP * 0.5,
              0, 0, 0, patch.width * 1.36, 1.02 + shortSide * 0.56, patch.height * 1.36);
          } else if (tile.entity === 'Wilted_Pumpkin') {
            const s = 0.94 + h * 0.14;
            this.writeCrop(wiltedPumpkin, wiltedPumpkin.count++, wx, baseY, wz, 0, yaw, 0, s, s, s);
          } else if (g < 0.32) {
            const s = (0.63 + g * 1.15) * sizeJitter;
            this.writeCrop(pumpkinSprout, pumpkinSprout.count++, wx, baseY, wz,
              0, yaw, Math.sin(phase) * 0.034, s, s, s);
          } else {
            const progress = (g - 0.32) / 0.68;
            const sx = (0.36 + progress * 0.68) * sizeJitter;
            const sy = (0.36 + progress * 0.72) * sizeJitter;
            this.writeCrop(pumpkin, pumpkin.count++, wx, baseY, wz, 0, yaw, 0, sx, sy, sx);
          }
        } else if (tile.entity === 'Sunflower') {
          const swayZ = Math.sin(phase) * 0.042;
          const petalBoost = 0.86 + (Math.min(15, Math.max(7, tile.measureValue || 11)) - 7) * 0.032;
          const s = (0.28 + g * 0.78) * petalBoost * sizeJitter;
          // Face sunflowers roughly south-southeast toward the warm morning sun.
          const sunYaw = 0.25 + (h - 0.5) * 0.85;
          const tiltX = Math.cos(phase * 0.8) * 0.02;
          this.writeCrop(sunStalk, sunStalk.count++, wx, baseY, wz, tiltX, sunYaw, swayZ, s, s, s);
          this.writeCrop(sunHead, sunHead.count++, wx, baseY, wz, tiltX, sunYaw, swayZ, s, s, s);
        } else if (tile.entity === 'Cactus') {
          const hFactor = 0.68 + (Math.min(9, Math.max(0, tile.measureValue)) / 9) * 0.62;
          const sx = (0.3 + g * 0.72) * sizeJitter;
          const sy = (0.28 + g * 0.76) * hFactor * sizeJitter;
          const swayZ = Math.sin(phase * 0.7) * 0.012;
          this.writeCrop(cactusBody, cactusBody.count++, wx, baseY, wz, 0, yaw, swayZ, sx, sy, sx);
          if (g > 0.78) {
            const fg = smoothstep(0.78, 1.0, g);
            this.writeCrop(cactusFlower, cactusFlower.count++, wx, baseY, wz, 0, yaw, swayZ, sx * fg, sy * fg, sx * fg);
          }
        }
      }
    }

    // A transform does not unhide a reused handle. Only touch slots that changed visibility.
    for (const pool of this.crops) {
      for (let i = pool.count; i < pool.visible; i++) scene.setVisible(pool.handles[i], false);
      for (let i = pool.visible; i < pool.count; i++) scene.setVisible(pool.handles[i], true);
      pool.visible = pool.count;
    }
  }

  // ======================== DRONES ========================

  private setDroneVisible(slot: DroneVisualSlot, visible: boolean): void {
    const scene = this.renderer.scene;
    scene.setVisible(slot.body, visible);
    scene.setVisible(slot.eye, visible);
    scene.setVisible(slot.shadow, visible);
    for (const rotor of slot.rotors) scene.setVisible(rotor, visible);
    // The active drone's hat is selected in syncDrones.
    if (!visible) for (const hat of slot.hats) scene.setVisible(hat, false);
  }

  private acquireDroneSlot(droneId: number, wx: number, wz: number, hat: HatType, instant = false): DroneVisualSlot {
    const existing = this.droneSlotsById.get(droneId);
    if (existing) return existing;

    let slot = this.droneSlots.find(s => !s.inUse);
    if (!slot) {
      if (this.droneSlots.length >= MAX_DRONES) return this.droneSlots[0];
      slot = {
        inUse: false,
        droneId: -1,
        rig: createDroneModel(),
        body: this.spawnMesh('drone.body'),
        eye: this.spawnMesh('drone.eye'),
        rotors: [this.spawnMesh('drone.rotor'), this.spawnMesh('drone.rotor'),
          this.spawnMesh('drone.rotor'), this.spawnMesh('drone.rotor')],
        shadow: this.spawnMesh('drone.shadow'),
        hats: HATS.map(hatName => this.spawnMesh(`hat.${hatName}`)),
        lastEyeMaterial: -1,
        worldPos: new Vector3(wx, 1.32, wz),
        vel: new Vector3(),
        roll: 0,
        flipProgress: 0,
        spawnScale: 1,
        hoverPhase: this.droneSlots.length * 1.17,
        activeHat: hat,
      };
      this.droneSlots.push(slot);
    } else {
      this.setDroneVisible(slot, true);
    }

    slot.inUse = true;
    slot.droneId = droneId;
    slot.worldPos.set(wx, 1.32, wz);
    slot.vel.set(0, 0, 0);
    slot.roll = 0;
    slot.flipProgress = 0;
    slot.rig.bodyTilt.rotation.set(0, 0, 0);
    slot.spawnScale = instant ? 1 : 0.05;
    slot.activeHat = hat;
    slot.rig.setHat(hat);
    this.droneSlotsById.set(droneId, slot);
    return slot;
  }

  private syncDrones(farm: FarmState, dt: number): void {
    const scene = this.renderer.scene;
    const activeIds = new Set<number>();
    const dampAlpha = 1 - Math.exp(-11.5 * dt);
    const hasPower = isTurboActive(farm);

    // A script can replace an entire swarm between frames. Free its slots before allocating.
    for (const drone of farm.drones) activeIds.add(drone.id);
    for (const [id, slot] of this.droneSlotsById) {
      if (!activeIds.has(id)) {
        slot.inUse = false;
        slot.droneId = -1;
        this.setDroneVisible(slot, false);
        this.droneSlotsById.delete(id);
      }
    }

    for (const drone of farm.drones) {
      const targetXZ = this.tileToWorld(drone.x, drone.y, farm.worldSize);
      const slot = this.acquireDroneSlot(drone.id, targetXZ.x, targetXZ.z, drone.hat, false);

      if (drone.hat !== slot.activeHat) {
        slot.activeHat = drone.hat;
        slot.rig.setHat(drone.hat);
      }

      // Elastic holographic spawn scale-in.
      if (slot.spawnScale < 0.999) slot.spawnScale = Math.min(1, slot.spawnScale + dt * 4.4);
      const s = slot.spawnScale;
      const elastic = s < 1 ? s + Math.sin(s * Math.PI) * 0.2 : 1;

      // Damped flight kinematics.
      const prevX = slot.worldPos.x;
      const prevZ = slot.worldPos.z;
      slot.worldPos.x += (targetXZ.x - slot.worldPos.x) * dampAlpha;
      slot.worldPos.z += (targetXZ.z - slot.worldPos.z) * dampAlpha;
      const hoverY = 1.24 + Math.sin(this.elapsed * 3.9 + slot.hoverPhase) * 0.075;
      slot.worldPos.y = hoverY;
      slot.vel.set((slot.worldPos.x - prevX) / dt, 0, (slot.worldPos.z - prevZ) / dt);

      // Tilt smoothly into flight velocity, then the acrobatics flip on top of the flight roll.
      const targetPitch = Math.min(0.34, Math.max(-0.34, slot.vel.z * 0.048));
      const targetRoll = Math.min(0.34, Math.max(-0.34, -slot.vel.x * 0.048));
      slot.rig.bodyTilt.rotation.x += (targetPitch - slot.rig.bodyTilt.rotation.x) * dampAlpha;
      slot.roll += (targetRoll - slot.roll) * dampAlpha;
      slot.flipProgress = Math.max(0, slot.flipProgress - dt * 2.1);
      const flipAngle = slot.flipProgress > 0 ? (1 - slot.flipProgress) * Math.PI * 2 : 0;
      slot.rig.bodyTilt.rotation.z = slot.roll + flipAngle;

      const px = slot.worldPos.x, py = slot.worldPos.y, pz = slot.worldPos.z;
      const bodyQ = slot.rig.bodyTilt.quaternion;
      scene.setTransform(slot.body, px, py, pz, bodyQ.x, bodyQ.y, bodyQ.z, bodyQ.w, elastic);
      scene.setTransform(slot.eye, px, py, pz, bodyQ.x, bodyQ.y, bodyQ.z, bodyQ.w, elastic);
      const eyeMaterial = hasPower
        ? this.renderer.content.eyeMaterial.power
        : this.renderer.content.eyeMaterial[drone.accentHex];
      if (eyeMaterial !== undefined && eyeMaterial !== slot.lastEyeMaterial) {
        scene.setMaterial(slot.eye, eyeMaterial);
        slot.lastEyeMaterial = eyeMaterial;
      }

      // Spin the 4 rotors fast around their arm tips.
      for (let i = 0; i < slot.rotors.length; i++) {
        const hub = slot.rig.rotors[i];
        hub.rotation.y += dt * (i % 2 === 0 ? 34 : -34);
        const offset = hub.position;
        // world = body ∘ hub: rotate the hub offset by the body, then compose the quaternions.
        this._quat.set(bodyQ.x, bodyQ.y, bodyQ.z, bodyQ.w).multiply(hub.quaternion);
        this._bezierPt.set(offset.x, offset.y, offset.z).applyQuaternion(bodyQ);
        scene.setTransform(slot.rotors[i],
          px + this._bezierPt.x, py + this._bezierPt.y, pz + this._bezierPt.z,
          this._quat.x, this._quat.y, this._quat.z, this._quat.w, elastic);
      }

      // Contact shadow on the tile plane, shrinking as the drone hovers higher.
      const shadowScale = (1.05 - (hoverY - 1.24) * 0.6) * slot.spawnScale;
      scene.setTransform(slot.shadow, px, TILE_TOP_Y + 0.025, pz, 0, 0, 0, 1, shadowScale);

      // Hats ride the body; only the worn one shows.
      for (let i = 0; i < HATS.length; i++) {
        const worn = slot.activeHat === HATS[i];
        scene.setVisible(slot.hats[i], worn);
        if (worn) scene.setTransform(slot.hats[i], px, py, pz, bodyQ.x, bodyQ.y, bodyQ.z, bodyQ.w, elastic);
      }

      if (drone.id === 0) this.primaryDroneWorldPos.copy(slot.worldPos);
    }
  }

  // ======================== EVENTS & EFFECTS ========================

  private processEvents(farm: FarmState, events: DroneActionEvent[]): void {
    const size = farm.worldSize;
    for (const ev of events) {
      const pos = this.tileToWorld(ev.x, ev.y, size);
      const flatIdx = ev.y * size + ev.x;
      const slot = this.droneSlotsById.get(ev.droneId ?? 0) ?? this.droneSlots[0];

      if (ev.type === 'harvest') {
        if (this.screenState === 'title' && !this.reducedMotion.matches) {
          const hex =
            ev.entity === 'Carrot' ? 0xff7417
              : ev.entity === 'Pumpkin' ? 0xff9b14
                : ev.entity === 'Sunflower' ? 0xffe84a
                  : ev.entity === 'Cactus' ? 0x4ee87d
                    : ev.entity === 'Bush' || ev.entity === 'Tree' ? 0xc87f3e
                      : 0xf7d046;
          this.spawnFlyingResources(pos.x, TILE_TOP_Y + 0.38, pos.z, ev.bonus ? 7 : 4, hex, slot);
        }
        if (flatIdx >= 0 && flatIdx < MAX_TILES) this.tileBounce[flatIdx] = 0.85;
        if (ev.bonus) this.cameraShake = Math.min(0.45, this.cameraShake + 0.18);
      } else if (ev.type === 'plant') {
        if (flatIdx >= 0 && flatIdx < MAX_TILES) this.tilePlantPop[flatIdx] = 1.0;
      } else if (ev.type === 'till') {
        if (flatIdx >= 0 && flatIdx < MAX_TILES) this.tileBounce[flatIdx] = 1.0;
        this.spawnParticles(pos.x, TILE_TOP_Y + 0.12, pos.z, 8, 0x6f4b2d, 1.7, 2.0);
      } else if (ev.type === 'water') {
        this.spawnParticles(pos.x, TILE_TOP_Y + 0.5, pos.z, 10, 0x56c8f5, 1.4, 0.9);
      } else if (ev.type === 'flip' && slot) {
        slot.flipProgress = 1.0;
      } else if (ev.type === 'upgrade') {
        this.cameraShake = Math.min(0.4, this.cameraShake + 0.2);
      }
    }
  }

  private spawnFlyingResources(
    wx: number, wy: number, wz: number, count: number, hexColor: number, drone: DroneVisualSlot | undefined,
  ): void {
    const dest = drone?.worldPos;
    const dx = (dest?.x ?? wx) - wx;
    const dz = (dest?.z ?? wz) - wz;
    const dist = Math.hypot(dx, dz);
    const destY = (dest?.y ?? wy + 0.85) - 0.12;

    for (let i = 0; i < count; i++) {
      const f = this.flyingResources[this.flyingCursor];
      this.flyingCursor = (this.flyingCursor + 1) % this.flyingResources.length;

      const spreadAng = (i / Math.max(1, count)) * Math.PI * 2 + Math.random() * 0.8;
      const spreadR = 0.25 + Math.random() * 0.44;
      const sideSway = (Math.random() - 0.5) * (1.8 + dist * 0.12);

      f.active = true;
      f.delay = i * 0.05;
      f.age = 0;
      f.duration = 0.58 + Math.min(0.34, dist * 0.027) + Math.random() * 0.14;
      f.droneId = drone?.droneId;
      f.p0x = wx + (Math.random() - 0.5) * 0.25;
      f.p0y = wy;
      f.p0z = wz + (Math.random() - 0.5) * 0.25;

      // Control point 1: buoyant burst upward & outward from the harvested plant.
      f.p1x = wx + Math.cos(spreadAng) * spreadR;
      f.p1y = wy + 0.8 + Math.random() * 0.55;
      f.p1z = wz + Math.sin(spreadAng) * spreadR;

      // Ease the pickup toward the drone from above.
      const midX = wx + dx * 0.62 - (dz / Math.max(1, dist)) * sideSway;
      const midZ = wz + dz * 0.62 + (dx / Math.max(1, dist)) * sideSway;
      f.p2x = midX;
      f.p2y = destY + 0.45 + Math.min(1, dist * 0.12) + Math.random() * 0.5;
      f.p2z = midZ;

      f.p3x = wx + dx;
      f.p3y = destY;
      f.p3z = wz + dz;

      f.spinSpeed = 5.5 + Math.random() * 4.5;
      f.baseScale = 0.9 + Math.random() * 0.35;
      f.hex = hexColor;
    }
  }

  private updateFlyingResources(dt: number): void {
    const scene = this.renderer.scene;
    for (let i = 0; i < this.flyingResources.length; i++) {
      const f = this.flyingResources[i];
      const resHandle = this.flyingRes[i] ||= this.spawnMesh('fx.flyingRes');
      if (!f.active) {
        scene.setVisible(resHandle, false);
        for (let t = 0; t < 3; t++) scene.setVisible(this.flyingTrail[i * 3 + t] ||= this.spawnMesh('fx.flyingTrail'), false);
        continue;
      }

      if (f.delay > 0) {
        f.delay -= dt;
        scene.setVisible(resHandle, false);
        continue;
      }

      f.age += dt;
      const drone = f.droneId === undefined ? undefined : this.droneSlotsById.get(f.droneId);
      if (drone) {
        f.p3x = drone.worldPos.x;
        f.p3y = drone.worldPos.y - 0.12;
        f.p3z = drone.worldPos.z;
      }

      if (f.age >= f.duration) {
        f.active = false;
        scene.setVisible(resHandle, false);
        for (let t = 0; t < 3; t++) scene.setVisible(this.flyingTrail[i * 3 + t], false);
        this.spawnParticles(f.p3x, f.p3y, f.p3z, 2, f.hex, 1.3, 2.0);
        continue;
      }

      const rawT = f.age / f.duration;
      // Smooth buoyant launch + a quick pull into the drone.
      const easeT = rawT < 0.5 ? 2 * rawT * rawT : 1 - Math.pow(-2 * rawT + 2, 2.3) / 2;
      evalCubicBezier(this._bezierPt, easeT,
        f.p0x, f.p0y, f.p0z, f.p1x, f.p1y, f.p1z, f.p2x, f.p2y, f.p2z, f.p3x, f.p3y, f.p3z);

      // Crisp pop-in, full size mid-arc, contracting at the drone.
      const scalePop = rawT < 0.14
        ? 0.32 + (rawT / 0.14) * 0.88
        : rawT > 0.84
          ? Math.max(0.3, (1 - rawT) / 0.16)
          : 1.18;
      this._euler.set(f.age * f.spinSpeed, f.age * (f.spinSpeed * 0.78), f.age * 2.4);
      this._quat.setFromEuler(this._euler);
      const scale = f.baseScale * scalePop;
      this._color.setHex(f.hex);
      scene.setVisible(resHandle, true);
      scene.setTransform(resHandle, this._bezierPt.x, this._bezierPt.y, this._bezierPt.z,
        this._quat.x, this._quat.y, this._quat.z, this._quat.w, scale);
      scene.setTint(resHandle, this._color.r, this._color.g, this._color.b, 1);

      // A 3-bead luminous comet ribbon tail along the same Bézier curve.
      const trailOffsets = [0.042, 0.088, 0.135];
      const trailScales = [0.95, 0.68, 0.42];
      for (let t = 0; t < 3; t++) {
        const handle = this.flyingTrail[i * 3 + t] ||= this.spawnMesh('fx.flyingTrail');
        const trailT = Math.max(0, easeT - trailOffsets[t]);
        evalCubicBezier(this._bezierTrail, trailT,
          f.p0x, f.p0y, f.p0z, f.p1x, f.p1y, f.p1z, f.p2x, f.p2y, f.p2z, f.p3x, f.p3y, f.p3z);
        scene.setVisible(handle, true);
        scene.setTransform(handle, this._bezierTrail.x, this._bezierTrail.y, this._bezierTrail.z, 0, 0, 0, 1, scale * trailScales[t]);
        scene.setTint(handle, this._color.r, this._color.g, this._color.b, 1);
      }
    }
  }

  private spawnParticles(wx: number, wy: number, wz: number, count: number, hexColor: number, speed = 2.4, upward = 2.5): void {
    for (let i = 0; i < count; i++) {
      const p = this.particleSlots[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % this.particleSlots.length;
      const angle = Math.random() * Math.PI * 2;
      const rad = 0.2 + Math.random() * speed;
      p.active = true;
      p.x = wx + (Math.random() - 0.5) * 0.35;
      p.y = wy + Math.random() * 0.2;
      p.z = wz + (Math.random() - 0.5) * 0.35;
      p.vx = Math.cos(angle) * rad;
      p.vy = upward * (0.6 + Math.random() * 0.7);
      p.vz = Math.sin(angle) * rad;
      p.age = 0;
      p.life = 0.45 + Math.random() * 0.4;
      p.scale = 0.75 + Math.random() * 0.65;
      p.hex = hexColor;
    }
  }

  private updateParticles(dt: number): void {
    const scene = this.renderer.scene;
    for (let i = 0; i < this.particleSlots.length; i++) {
      const p = this.particleSlots[i];
      const handle = this.particles[i] ||= this.spawnMesh('fx.particle');
      if (!p.active) {
        scene.setVisible(handle, false);
        continue;
      }
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        scene.setVisible(handle, false);
        continue;
      }
      p.vy -= 7.8 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.y < TILE_TOP_Y) {
        p.y = TILE_TOP_Y;
        p.vy *= -0.35;
        p.vx *= 0.7;
        p.vz *= 0.7;
      }
      const t = 1 - p.age / p.life;
      this._euler.set(p.age * 5, p.age * 3.7, 0);
      this._quat.setFromEuler(this._euler);
      this._color.setHex(p.hex);
      scene.setVisible(handle, true);
      scene.setTransform(handle, p.x, p.y, p.z, this._quat.x, this._quat.y, this._quat.z, this._quat.w, p.scale * t);
      scene.setTint(handle, this._color.r, this._color.g, this._color.b, 1);
    }
  }

  // ======================== SKY, DEBRIS & ATMOSPHERE ========================

  private animateDebris(): void {
    const scene = this.renderer.scene;
    const { halfWidth, depth } = this.islandSize;
    for (const [kindIndex, kind] of DEBRIS_KINDS.entries()) {
      const pool = this.debris[kind];
      for (let i = 0; i < DEBRIS_PER_KIND; i++) {
        const seed = i * DEBRIS_KINDS.length + kindIndex;
        const motion = this.elapsed * (0.12 + hash2D(seed, 19.2) * 0.28);
        const angle = seed * 2.399963 + motion * 0.16;
        const scatter = hash2D(seed, 41.9);
        const distance = halfWidth * (1.45 + scatter * 0.43);
        const handle = pool[i] ||= this.spawnMesh(`space.${kind}`);
        this._euler.set(seed * 0.9 + motion * 0.44, angle + motion * 0.37, seed + motion * 0.31);
        this._quat.setFromEuler(this._euler);
        scene.setTransform(handle,
          Math.cos(angle) * distance,
          -depth * (0.36 + hash2D(seed, 7.24) * 0.81) + Math.sin(motion + seed) * (0.13 + halfWidth * 0.017),
          Math.sin(angle) * distance,
          this._quat.x, this._quat.y, this._quat.z, this._quat.w,
          (0.42 + scatter * 0.70) * (0.5 + halfWidth * 0.093));
        scene.setVisible(handle, true);
      }
    }
  }

  private updateAtmosphere(): void {
    const scene = this.renderer.scene;
    const eye = this.camera.position;
    for (const placement of this.atmosphere) {
      if (placement.type === 'cloud') {
        placement.x = placement.baseX + Math.sin(this.elapsed * 0.038 + placement.baseX) * 2.6;
      } else {
        placement.y = -this.islandSize.depth - 12;
        placement.scale = 1 + this.islandSize.halfWidth * 0.014;
      }
      const x = eye[0] - placement.x;
      const z = eye[2] - placement.z;
      const cos = Math.cos(placement.rotY);
      const sin = Math.sin(placement.rotY);
      const bounds = VOLUME_BOUNDS[placement.type];
      const active = volumeView(
        (x * cos - z * sin) / bounds[0],
        (eye[1] - placement.y) / bounds[1],
        (x * sin + z * cos) / bounds[2],
      );
      this._euler.set(0, placement.rotY, 0);
      this._quat.setFromEuler(this._euler);
      for (let view = 0; view < VOLUME_VIEWS; view++) {
        const handle = placement.handles[view] ||= this.spawnMesh(`atmosphere.${placement.type}.${view}`);
        scene.setTransform(handle, placement.x, placement.y, placement.z,
          this._quat.x, this._quat.y, this._quat.z, this._quat.w, placement.scale);
        scene.setVisible(handle, active === view);
      }
    }
  }

  // ======================== CAMERA ========================

  private markManualCamera = (): void => {
    if (this.disposed || this.screenState !== 'playing') return;
    if (!this.manualCameraActive) {
      this.manualCameraActive = true;
      this.syncOrbitFromCamera();
    }
  };

  private syncOrbitFromCamera(): void {
    const p = this.camera.position;
    const t = this.camera.target;
    const dx = p[0] - t[0], dy = p[1] - t[1], dz = p[2] - t[2];
    const length = Math.max(1e-6, Math.hypot(dx, dy, dz));
    this.orbit.yaw = Math.atan2(dx, dz);
    this.orbit.pitch = Math.asin(Math.min(1, Math.max(-1, dy / length)));
    this.orbit.distance = Math.max(this.orbit.minDistance, Math.min(this.orbit.maxDistance, length));
    this.orbit.target[0] = t[0];
    this.orbit.target[1] = t[1];
    this.orbit.target[2] = t[2];
    stopOrbit(this.orbit);
  }

  private updateCamera(dt: number): void {
    const camDamp = 1 - Math.exp(-4.2 * dt);
    const framingDamp = this.reducedMotion.matches ? 1 : camDamp;
    const islandCenterY = -this.islandSize.depth * 0.32;
    const cam = this.camera;
    const aspect = cam.aspect;
    const pos = cam.position;
    const look = this.scriptLook;

    if (this.screenState === 'title') {
      const orbiting = this.titleOrbit && !this.reducedMotion.matches;
      if (orbiting) this.titleAngle += dt * 0.13;
      const orbitAngle = this.titleAngle;
      const wideMenu = window.innerWidth >= 860;
      const titleShift = wideMenu ? 0.35 : 0;
      const dist = this.overviewDistance(aspect * (1 - titleShift));
      const radius = dist * 0.92;
      const shift = -titleShift * dist * aspect * Math.tan(Math.PI / 9);
      const targetY = wideMenu ? islandCenterY : islandCenterY - dist * 0.18;
      const bob = orbiting ? Math.sin(this.elapsed * 0.4) * 0.32 : 0;
      const tx = Math.cos(orbitAngle) * shift + Math.sin(orbitAngle) * radius;
      const ty = targetY + dist * 0.34 + bob;
      const tz = -Math.sin(orbitAngle) * shift + Math.cos(orbitAngle) * radius;
      pos[0] += (tx - pos[0]) * framingDamp;
      pos[1] += (ty - pos[1]) * framingDamp;
      pos[2] += (tz - pos[2]) * framingDamp;
      look.x += (Math.cos(orbitAngle) * shift - look.x) * framingDamp;
      look.y += (targetY - look.y) * framingDamp;
      look.z += (-Math.sin(orbitAngle) * shift - look.z) * framingDamp;
      lookAt(cam, pos[0], pos[1], pos[2], look.x, look.y, look.z);
    } else if (this.screenState === 'playing') {
      if (this.followDrone && !this.manualCameraActive) {
        const offsetX = this.debugOpen ? 0 : this.editorRight * 5.2 / window.innerWidth;
        const offsetY = this.editorBottom * 3 / window.innerHeight;
        const lx = this.primaryDroneWorldPos.x + offsetX;
        const ly = 0.5 - offsetY;
        const lz = this.primaryDroneWorldPos.z;
        pos[0] += (lx + 4.8 - pos[0]) * camDamp;
        pos[1] += (5.6 - offsetY - pos[1]) * camDamp;
        pos[2] += (lz + 5.5 - pos[2]) * camDamp;
        look.x += (lx - look.x) * camDamp;
        look.y += (ly - look.y) * camDamp;
        look.z += (lz - look.z) * camDamp;
        lookAt(cam, pos[0], pos[1], pos[2], look.x, look.y, look.z);
      } else if (!this.manualCameraActive) {
        const leftPx = window.innerWidth >= 1024 && this.debugOpen ? 286 : 0;
        const visibleWidth = Math.max(0.36, 1 - (this.editorRight + leftPx) / window.innerWidth);
        const coveredHeight = Math.min(0.62, this.editorBottom / window.innerHeight);
        const visibleHeight = 1 - coveredHeight;
        const roomAspect = aspect * visibleWidth / visibleHeight;
        const sceneMargin = this.editorRight || this.editorBottom ? 1.13 : 1;
        const dist = Math.min(this.orbit.maxDistance, sceneMargin * this.overviewDistance(roomAspect) / visibleHeight);
        const halfViewHeight = dist * Math.tan(Math.PI / 9);
        const shiftX = (this.editorRight - leftPx) / window.innerWidth * halfViewHeight * aspect;
        const shiftY = coveredHeight * halfViewHeight;
        const lx = shiftX * 0.78;
        const ly = islandCenterY - shiftY;
        const lz = -shiftX * 0.62;
        pos[0] += (lx + dist * 0.57 - pos[0]) * framingDamp;
        pos[1] += (ly + dist * 0.41 - pos[1]) * framingDamp;
        pos[2] += (lz + dist * 0.72 - pos[2]) * framingDamp;
        look.x += (lx - look.x) * framingDamp;
        look.y += (ly - look.y) * framingDamp;
        look.z += (lz - look.z) * framingDamp;
        lookAt(cam, pos[0], pos[1], pos[2], look.x, look.y, look.z);
      } else {
        updateOrbit(this.orbit, dt);
        applyOrbit(this.orbit, cam);
      }

      if (this.cameraShake > 0.001) {
        const mag = this.cameraShake * this.cameraShake * 0.4;
        pos[0] += (Math.random() - 0.5) * mag;
        pos[1] += (Math.random() - 0.5) * mag;
        this.cameraShake = Math.max(0, this.cameraShake - dt * 1.6);
      }
    }
  }

  /** The neighbour islands to float around this one, in the order they take their places. */
  setIslets(islets: readonly SceneIslet[]): void {
    this.isletTargets = islets.slice(0, MAX_ISLETS);
  }

  /** Neighbours fan out behind the island, alternating sides, each a little lower and farther. */
  private animateIslets(): void {
    const scene = this.renderer.scene;
    const { halfWidth, depth } = this.islandSize;
    this.isletAnchors.length = 0;
    for (let i = 0; i < MAX_ISLETS; i++) {
      const target = this.isletTargets[i];
      let handle = this.isletHandles[i];
      if (!target) {
        if (handle !== undefined) scene.setVisible(handle, false);
        continue;
      }
      if (handle === undefined) handle = this.isletHandles[i] = this.spawnMesh('islet');
      // Off to the far left and right, never straight behind the field, each pair wider and lower.
      const rank = Math.floor(i / 2) + 1;
      const side = i % 2 === 0 ? 1 : -1;
      const angle = ISLET_BEARING + side * (0.5 + rank * 0.42);
      const distance = halfWidth + 9 + rank * 2.2;
      const scale = 0.3 + 0.045 * Math.pow(target.size, 0.75);
      const drift = this.reducedMotion.matches ? 0 : this.elapsed;
      const x = Math.sin(angle) * distance;
      const z = Math.cos(angle) * distance;
      const y = -depth * 0.3 - rank * 0.8 + Math.sin(drift * 0.35 + i * 1.7) * 0.3;
      this._euler.set(0, i * 1.3 + drift * 0.02, 0);
      this._quat.setFromEuler(this._euler);
      scene.setTransform(handle, x, y, z, this._quat.x, this._quat.y, this._quat.z, this._quat.w, scale);
      scene.setVisible(handle, true);
      this.isletAnchors.push({ id: target.id, x, y: y + 0.35, z });
    }
  }

  /** Where each islet's name tag goes on screen; islets behind the camera are left out. */
  isletScreenPositions(): { id: string; x: number; y: number }[] {
    const placed: { id: string; x: number; y: number }[] = [];
    for (const anchor of this.isletAnchors) {
      const point = this.projectToScreen(anchor.x, anchor.y, anchor.z);
      if (point) placed.push({ id: anchor.id, ...point });
    }
    return placed;
  }

  /** Projects a tile onto the screen for the DOM harvest pickups; null when off-camera. */
  cropScreenPosition(x: number, y: number, worldSize: number): { x: number; y: number } | null {
    const world = this.tileToWorld(x, y, worldSize);
    return this.projectToScreen(world.x, TILE_TOP_Y + 0.45, world.z);
  }

  private projectToScreen(px: number, py: number, pz: number): { x: number; y: number } | null {
    const vp = this.camera.viewProj;
    const w = vp[3] * px + vp[7] * py + vp[11] * pz + vp[15];
    if (Math.abs(w) < 1e-9) return null;
    const ndcX = (vp[0] * px + vp[4] * py + vp[8] * pz + vp[12]) / w;
    const ndcY = (vp[1] * px + vp[5] * py + vp[9] * pz + vp[13]) / w;
    // Zorza runs reverse-Z: near maps to 1 and far to 0.
    const ndcZ = (vp[2] * px + vp[6] * py + vp[10] * pz + vp[14]) / w;
    if (ndcZ < 0 || ndcZ > 1 || Math.abs(ndcX) > 1 || Math.abs(ndcY) > 1) return null;
    const { left, top, width, height } = this.container.getBoundingClientRect();
    return { x: left + (ndcX + 1) * width / 2, y: top + (1 - ndcY) * height / 2 };
  }

  // ======================== PUBLIC API ========================

  setScreenState(state: GameScreenState): void {
    const prev = this.screenState;
    this.screenState = state;
    if (prev === 'title' && state === 'playing') {
      this.manualCameraActive = false;
    }
  }

  setTitleOrbit(enabled: boolean): void {
    this.titleOrbit = enabled;
  }

  setEditorInsets(right: number, bottom: number): void {
    this.editorRight = right;
    this.editorBottom = bottom;
  }

  setDebugOpen(open: boolean): void {
    this.debugOpen = open;
    this.manualCameraActive = false;
  }

  setFollowDrone(follow: boolean): void {
    this.followDrone = follow;
    this.manualCameraActive = false;
  }

  resetCamera(): void {
    this.manualCameraActive = false;
  }

  getRenderStats(): { fps: number; calls: number; triangles: number } {
    return {
      fps: Math.round(this.smoothedFps),
      calls: this.renderer.stats.drawCalls,
      triangles: this.renderer.stats.triangles,
    };
  }

  private handleResize = (): void => {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    updateCamera(this.camera, w / h);
    this.updateOrbitRange();
    this.renderer.resize(w, h);
  };

  dispose(): void {
    this.disposed = true;
    this.renderer.engine.stop();
    this.detachOrbit();
    this.canvas.removeEventListener('pointerdown', this.markManualCamera);
    this.canvas.removeEventListener('wheel', this.markManualCamera);
    window.removeEventListener('resize', this.handleResize);
    this.renderer.dispose();
  }
}
