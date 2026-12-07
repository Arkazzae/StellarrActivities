// Zorza's engine and scene lifecycle for the farm: the WebGPU engine, the procedural content for
// one world size, the floating-island and debris models decoded from their GLB files, the lights,
// the fog and the rebuild that swaps the whole scene when the farm grows. Every per-frame pose
// write lives in FarmScene, which drives this renderer's scene through its instance handles.

import {
  createEngine,
  sceneColorForDisplay,
  type Camera,
  type Engine,
  type MeshDesc,
  type Scene,
  type TextureDesc,
} from 'zorzajs';
import { Color } from '../geometry/index.ts';
import { buildFarmContent, buildFarmGeometryContent, type FarmGeometryContent } from '../content/index.ts';
import type { TextureCanvases } from '../scene/textureSources.ts';
import { ISLET_SIZE, scaledIslandModel, type SpaceIslandAssets } from './assets.ts';
import { encodeLandmark } from './landmarkContent.ts';

const linear = (hex: number): number[] => new Color(hex).toArray();
// Zorza's built-in studio stands in for the reflection environment until one can be loaded.
const ambient = { sky: linear(0xd8f0ff), ground: linear(0x3f612b), intensity: 1.3 };
const studioIntensity = 1.5;
// The ACES operator includes a 1/0.6 brighter-viewing-environment factor.
const exposure = 0.96 / 0.6;
const skyColor = sceneColorForDisplay(new Float64Array(3), [11 / 255, 22 / 255, 40 / 255], 'aces', exposure);
// Fog is applied after tone mapping, so an inverse-ACES sky colour would over-tint nearby objects.
const fogColor = linear(0x101a2d);
// Meshes that may carry a per-axis scale (growth, fence rails, harvest squash).
const STRETCH = ['fence.rail', 'crop.grassBlades', 'crop.wheatEars',
  'crop.tree', 'crop.treeApples', 'crop.carrotRoots', 'crop.carrotFronds', 'crop.pumpkin', 'crop.giantPumpkin',
  'crop.cactusBody', 'crop.cactusFlower'];

export class FarmRenderer {
  readonly engine: Engine;
  readonly camera: Camera;
  scene: Scene;
  content: FarmGeometryContent;
  private readonly textures: TextureDesc[];
  private modelTextures: TextureDesc[];
  private readonly assets: SpaceIslandAssets;
  private readonly onFailure: (error: unknown) => void;
  private rebuilding = false;
  private disposed = false;

  private constructor(
    readonly canvas: HTMLCanvasElement,
    engine: Engine,
    content: FarmGeometryContent,
    scene: Scene,
    modelTextures: TextureDesc[],
    textures: TextureDesc[],
    assets: SpaceIslandAssets,
    onFailure: (error: unknown) => void,
  ) {
    this.engine = engine;
    this.camera = engine.createCamera(Math.PI * 40 / 180, 0.25);
    this.content = content;
    this.scene = scene;
    this.modelTextures = modelTextures;
    this.textures = textures;
    this.assets = assets;
    this.onFailure = onFailure;
    this.canvas.dataset.renderer = 'zorza';
  }

  static async create(
    canvas: HTMLCanvasElement,
    worldSize: number,
    textures: TextureCanvases,
    assets: SpaceIslandAssets,
    onFailure: (error: unknown) => void,
  ): Promise<FarmRenderer> {
    let active = false;
    let gpuError: Error | undefined;
    const engine = await createEngine(canvas, {
      tier: 'high',
      onError(message) {
        gpuError = new Error(message);
        if (active) onFailure(gpuError);
      },
    });
    let content: Awaited<ReturnType<typeof buildFarmContent>> | undefined;
    try {
      engine.post.toneMapper = 'aces';
      content = await buildFarmContent(worldSize, textures);
      const built = await FarmRenderer.buildScene(engine, content, assets);
      if (gpuError) {
        built.scene.destroy();
        FarmRenderer.closeTextures(built.modelTextures);
        throw gpuError;
      }
      const renderer = new FarmRenderer(canvas, engine, content, built.scene, built.modelTextures, content.textures, assets, onFailure);
      active = true;
      return renderer;
    } catch (error) {
      engine.destroy();
      FarmRenderer.closeTextures(content?.textures ?? []);
      throw error;
    }
  }

  /** Assembles one scene: the procedural content, the GLB island and debris models replacing their
      procedural counterparts by name, the two directional lights and the studio ambient. */
  private static async buildScene(
    engine: Engine,
    content: FarmGeometryContent & { textures: TextureDesc[] },
    assets: SpaceIslandAssets,
  ): Promise<{ scene: Scene; modelTextures: TextureDesc[] }> {
    const size = content.worldSize;
    const models = await assets.forSize(size);
    const byName = new Map(models.map(model => [model.name, model]));
    const meshes: MeshDesc[] = [];
    const materials = [...content.materials];
    const modelTextures: TextureDesc[] = [];
    try {
      for (const { morph, boundsMin, boundsMax, ...mesh } of content.meshes) {
        const model = byName.get(mesh.name);
        if (!model) {
          meshes.push(mesh);
          continue;
        }
        const encoded = await encodeLandmark(model.name === 'island' ? scaledIslandModel(model, size)
          : model.name === 'islet' ? scaledIslandModel(model, ISLET_SIZE) : model);
        const { mesh: imported, material, texture } = encoded;
        meshes.push({ ...imported, submeshes: imported.submeshes.map(group => ({ ...group, material: materials.length })) });
        materials.push(texture ? { ...material, baseColorTexture: content.textures.length + modelTextures.push(texture) - 1 } : material);
      }
      const scene = await engine.createScene({
        meshes,
        materials,
        textures: [...content.textures, ...modelTextures],
        statics: [],
        lights: [
          { kind: 'directional', position: [0, 0, 0], range: 0, layer: 0, direction: [-22, -34, -18],
            color: linear(0xffedd0), intensity: 1.58, castShadows: !engine.caps.isFallbackAdapter,
            shadow: { cascades: 3, distance: Math.max(34, size * 2.8) } },
          { kind: 'directional', position: [0, 0, 0], range: 0, layer: 0, direction: [20, -14, 22],
            color: linear(0x8fcaff), intensity: 0.44 },
        ],
      }, {
        ambient,
        fog: { color: fogColor, density: size >= 20 ? 0.0011 : 0.0015 },
        stretch: STRETCH,
        // A 30×30 megafarm parks tiles, crops, fence, drones and effects pools together.
        dynamicCapacity: 8192,
      });
      scene.clearColor.set(skyColor);
      scene.exposure = exposure;
      scene.envIntensity = studioIntensity;
      return { scene, modelTextures };
    } catch (error) {
      FarmRenderer.closeTextures(modelTextures);
      throw error;
    }
  }

  get worldSize(): number {
    return this.content.worldSize;
  }

  /** Swaps in the content and scene of another farm size. Callers reset their handle pools once
      the returned promise settles; a stale or disposed request drops the new scene instead. */
  async rebuild(size: number): Promise<boolean> {
    if (this.disposed || this.rebuilding) return false;
    this.rebuilding = true;
    try {
      const content = buildFarmGeometryContent(size);
      const built = await FarmRenderer.buildScene(this.engine, { ...content, textures: this.textures }, this.assets);
      if (this.disposed || this.content.worldSize !== size && content.worldSize !== size) {
        built.scene.destroy();
        FarmRenderer.closeTextures(built.modelTextures);
        return false;
      }
      this.scene.destroy();
      FarmRenderer.closeTextures(this.modelTextures);
      this.scene = built.scene;
      this.modelTextures = built.modelTextures;
      this.content = content;
      return true;
    } catch (error) {
      if (!this.disposed) this.onFailure(error);
      return false;
    } finally {
      this.rebuilding = false;
    }
  }

  resize(width: number, height: number): void {
    this.engine.resize(width, height, Math.min(window.devicePixelRatio || 1, 2));
  }

  get stats() {
    return this.engine.stats;
  }

  private static closeTextures(textures: TextureDesc[]): void {
    for (const { image } of textures) if (image instanceof ImageBitmap) image.close();
  }

  dispose(): void {
    this.disposed = true;
    this.engine.destroy();
    FarmRenderer.closeTextures(this.textures);
    FarmRenderer.closeTextures(this.modelTextures);
    this.assets.dispose();
    this.canvas.remove();
  }
}