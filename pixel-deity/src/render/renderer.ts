/**
 * The world renderer: a Zorza 2D engine, three CPU-rastered textures (tile
 * art, flora shadows, territory overlay) and the sprite lanes that carry
 * everything else.
 *
 * One frame walks the dirty flags the simulation sets, re-rasters only the
 * changed tile blocks, computes the view (zoom, LOD, alpha ramps, shaken
 * camera), lets the entity and FX passes fill the lanes, refreshes the CSS
 * weather overlays and the DOM name plaques, and presents. Everything above
 * the canvas — wash, vignette, whiteout, labels — is interface, so it lives
 * in DOM per Zorza's "game rules belong to the caller" contract.
 */

import { createEngine2D } from "zorzajs/2d";
import type { Camera2D, Engine2D, Scene2D, Texture2D } from "zorzajs/2d";
import type { WorldState } from "../game/types.ts";
import { AtlasBank } from "./atlas.ts";
import { hexRgb, linearRgb, srgbToLinear, type LinearRgba } from "./colors.ts";
import type { CameraState, Lanes, PassHost, RenderOptions, ViewInfo } from "./context.ts";
import { LabelLayer } from "./labels.ts";
import { LAYER, LineLane, SpriteLane } from "./lanes.ts";
import { getLodTier, type LodTier } from "./lod.ts";
import { drawWorldEntities } from "./passes/world.ts";
import { drawFxPasses } from "./passes/fx.ts";
import { BORDER_PX, BorderLayer, TERRAIN_PX, TerrainLayer } from "./terrain.ts";

/** Sprite and line budgets: the whole world's flora plus peak FX still fits. */
const SPRITE_CAPACITY = 24_576;
const LINE_CAPACITY = 4_096;
/** The seamless deep-ocean backdrop behind the island (old canvas clear). */
const OCEAN_BACKDROP = "#1a4b93";
const WHITE_TINT: LinearRgba = [1, 1, 1, 1];

export class WorldRenderer implements PassHost {
  private engineRef!: Engine2D;
  private sceneRef!: Scene2D;
  private cameraRef!: Camera2D;
  private bankRef!: AtlasBank;
  private lanesRef!: Lanes;
  private terrainRef!: TerrainLayer;
  private worldRef!: WorldState;
  private optionsRef!: RenderOptions;
  private viewRef!: ViewInfo;

  private canvasEl!: HTMLCanvasElement;
  private stage!: HTMLDivElement;
  private washEl!: HTMLDivElement;
  private vignetteEl!: HTMLDivElement;
  private flashEl!: HTMLDivElement;
  private labels!: LabelLayer;

  private terrainTex!: Texture2D;
  private borderTex!: Texture2D;
  private shadowTex!: Texture2D;
  private terrainQuad = 0;
  private borderQuad = 0;
  private shadowQuad = 0;
  private borderLayerRef!: BorderLayer;

  private worldWidth = 0;
  private worldHeight = 0;
  private cssWidth = 0;
  private cssHeight = 0;
  private needsFullRaster = true;
  private lastTerrainSyncMs = -1e9;
  private lastFloraSyncMs = -1e9;
  private lastBorderSyncMs = -1e9;
  private lastBorderAlpha = -1;

  private readonly tintCache = new Map<string, LinearRgba>();
  private readonly parseCache = new Map<string, readonly [number, number, number, number]>();
  private kColorMap = new Map<number, string>();
  private kEraMap = new Map<number, number>();
  private lineCursor = 0;
  private readonly projectPoint = { x: 0, y: 0 };

  private lastWashKey = "";
  private lastVignetteKey = -1;
  private lastFlashKey = "";

  get bank(): AtlasBank {
    return this.bankRef;
  }
  get world(): WorldState {
    return this.worldRef;
  }
  get options(): RenderOptions {
    return this.optionsRef;
  }
  get view(): ViewInfo {
    return this.viewRef;
  }
  get lanes(): Lanes {
    return this.lanesRef;
  }
  get terrain(): TerrainLayer {
    return this.terrainRef;
  }
  /** True once the GPU device is lost; the host should rebuild the renderer. */
  get lost(): boolean {
    return this.engineRef?.lost ?? false;
  }

  /** The canvas the engine presents to, for pointer input wiring. */
  get canvas(): HTMLCanvasElement {
    return this.canvasEl;
  }

  static async create(host: HTMLElement, worldWidth: number, worldHeight: number): Promise<WorldRenderer> {
    const renderer = new WorldRenderer();
    await renderer.init(host, worldWidth, worldHeight);
    return renderer;
  }

  private async init(host: HTMLElement, worldWidth: number, worldHeight: number): Promise<void> {
    this.stage = document.createElement("div");
    this.stage.className = "pd-stage";
    this.canvasEl = document.createElement("canvas");
    this.stage.appendChild(this.canvasEl);
    this.washEl = document.createElement("div");
    this.washEl.className = "pd-overlay pd-wash";
    this.vignetteEl = document.createElement("div");
    this.vignetteEl.className = "pd-overlay pd-vignette";
    this.stage.appendChild(this.washEl);
    this.stage.appendChild(this.vignetteEl);
    host.appendChild(this.stage);

    this.engineRef = await createEngine2D(this.canvasEl, {
      onError: (error) => console.error("[pixel-deity] renderer error", error),
    });
    this.sceneRef = this.engineRef.createScene({
      spriteCapacity: SPRITE_CAPACITY,
      lineCapacity: LINE_CAPACITY,
      clearColor: linearRgb(OCEAN_BACKDROP),
    });
    this.cameraRef = this.engineRef.createCamera({
      x: worldWidth * 0.5,
      y: worldHeight * 0.5,
      zoom: 6,
      pixelSnap: true,
    });
    this.bankRef = new AtlasBank(this.engineRef);
    this.lanesRef = {
      flat: new SpriteLane(this.sceneRef, 0, 0),
      centered: new SpriteLane(this.sceneRef, 0.5, 0.5),
      units: new SpriteLane(this.sceneRef, 0.5, 1),
      unitFx: new SpriteLane(this.sceneRef, 0, 0),
      lines: new LineLane(this.sceneRef),
    };
    this.labels = new LabelLayer(this.stage);
    this.flashEl = document.createElement("div");
    this.flashEl.className = "pd-overlay pd-flash";
    this.stage.appendChild(this.flashEl);
    this.buildWorldLayers(worldWidth, worldHeight);
  }

  /** (Re)create the raster layers and their textures for a world size. */
  private buildWorldLayers(width: number, height: number): void {
    if (this.worldWidth === width && this.worldHeight === height) return;
    if (this.terrainTex) this.releaseWorldLayers();
    this.worldWidth = width;
    this.worldHeight = height;
    this.terrainRef = new TerrainLayer(width, height);
    this.borderLayerRef = new BorderLayer(width, height);
    this.terrainTex = this.engineRef.createTexture({
      width: width * TERRAIN_PX,
      height: height * TERRAIN_PX,
      data: this.terrainRef.pixels,
    });
    this.shadowTex = this.engineRef.createTexture({
      width: width * TERRAIN_PX,
      height: height * TERRAIN_PX,
      data: this.terrainRef.shadows,
    });
    this.borderTex = this.engineRef.createTexture({
      width: width * BORDER_PX,
      height: height * BORDER_PX,
      data: this.borderLayerRef.pixels,
    });
    this.terrainQuad = this.sceneRef.addSprite({
      texture: this.terrainTex, x: 0, y: 0, width, height, layer: LAYER.terrain, tint: WHITE_TINT,
    });
    this.borderQuad = this.sceneRef.addSprite({
      texture: this.borderTex, x: 0, y: 0, width, height, layer: LAYER.borders, tint: [1, 1, 1, 0],
    });
    this.shadowQuad = this.sceneRef.addSprite({
      texture: this.shadowTex, x: 0, y: 0, width, height, layer: LAYER.floraShadows, tint: WHITE_TINT,
    });
    this.needsFullRaster = true;
    this.lastTerrainSyncMs = -1e9;
    this.lastBorderSyncMs = -1e9;
    this.lastBorderAlpha = -1;
  }

  private releaseWorldLayers(): void {
    for (const handle of [this.terrainQuad, this.borderQuad, this.shadowQuad]) {
      if (handle) this.sceneRef.remove(handle);
    }
    this.engineRef.destroyTexture(this.terrainTex);
    this.engineRef.destroyTexture(this.borderTex);
    this.engineRef.destroyTexture(this.shadowTex);
    this.terrainQuad = this.borderQuad = this.shadowQuad = 0;
  }

  resize(cssWidth: number, cssHeight: number, dpr: number): void {
    this.cssWidth = cssWidth;
    this.cssHeight = cssHeight;
    this.engineRef.resize(cssWidth, cssHeight, dpr);
  }

  /** Render one frame of `world` through `cameraState` with `options`. */
  render(world: WorldState, cameraState: CameraState, options: RenderOptions): void {
    if (this.engineRef.lost) return;
    this.worldRef = world;
    this.optionsRef = options;
    if (world.width !== this.worldWidth || world.height !== this.worldHeight) {
      this.buildWorldLayers(world.width, world.height);
    }

    this.syncDirty(world);
    const view = this.computeView(world, cameraState);
    this.viewRef = view;

    // Palette lookups for this frame's kingdoms.
    this.kColorMap = new Map(world.kingdoms.map((k) => [k.id, k.borderColor]));
    this.kEraMap = new Map(world.kingdoms.map((k) => [k.id, k.era ?? 1]));

    this.cameraRef.setView(
      cameraState.x - view.shakeWorldX,
      cameraState.y - view.shakeWorldY,
      view.zoom,
    );

    // Territory overlay opacity per LOD, only when borders are on.
    const borderAlpha =
      options.showBorders && world.kingdoms.length > 0
        ? view.lod === "strategic"
          ? 1.0
          : view.lod === "closeup"
          ? 0.55
          : 0.85
        : 0;
    if (borderAlpha !== this.lastBorderAlpha) {
      this.sceneRef.setTint(this.borderQuad, 1, 1, 1, borderAlpha);
      this.lastBorderAlpha = borderAlpha;
    }

    for (const lane of [this.lanesRef.flat, this.lanesRef.centered, this.lanesRef.units, this.lanesRef.unitFx]) {
      lane.beginFrame();
    }
    this.lineCursor = 0;

    drawWorldEntities(this);
    drawFxPasses(this);

    this.lanesRef.flat.endFrame();
    this.lanesRef.centered.endFrame();
    this.lanesRef.units.endFrame();
    this.lanesRef.unitFx.endFrame();
    this.lanesRef.lines.endFrame(this.lineCursor);

    this.updateOverlays(world);
    this.labels.update(
      world,
      { showBorders: options.showBorders, zoom: view.zoom, lod: view.lod, width: this.cssWidth, height: this.cssHeight },
      (x, y) => this.projectTo(x, y),
    );

    this.engineRef.render(this.sceneRef, this.cameraRef);
  }

  /** Screen CSS pixels of a world point (for interface pinning). */
  projectTo(worldX: number, worldY: number): { x: number; y: number } {
    this.engineRef.worldToScreen(this.cameraRef, worldX, worldY, this.projectPoint);
    return this.projectPoint;
  }

  /** World tile coordinates under a browser client point. */
  clientToWorld(clientX: number, clientY: number): { x: number; y: number } | null {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    const out = { x: 0, y: 0 };
    this.engineRef.screenToWorld(this.cameraRef, clientX - rect.left, clientY - rect.top, out);
    return out;
  }

  /** Engine, atlas and lane counters for the debug HUD. */
  stats(): Record<string, number | string | boolean | null> {
    return {
      ...this.engineRef.stats,
      atlases: this.bankRef.stats().atlases,
      bakedSprites: this.bankRef.stats().sprites,
      liveSlots:
        this.lanesRef.flat.live + this.lanesRef.centered.live +
        this.lanesRef.units.live + this.lanesRef.unitFx.live,
    };
  }

  destroy(): void {
    for (const lane of [this.lanesRef.flat, this.lanesRef.centered, this.lanesRef.units, this.lanesRef.unitFx]) {
      lane.clear();
    }
    this.lanesRef.lines.clear();
    this.releaseWorldLayers();
    this.labels.destroy();
    this.bankRef.destroy();
    this.sceneRef.destroy();
    this.engineRef.destroy();
    this.stage.remove();
  }

  // -------------------------------------------------------- PassHost ---

  tint(color: string, alpha = 1): LinearRgba {
    const quantized = Math.round(alpha * 255);
    const key = `${color}|${quantized}`;
    const cached = this.tintCache.get(key);
    if (cached) return cached;
    const [r, g, b, base] = parseColor(color, this.parseCache);
    const tuple: LinearRgba = [
      srgbToLinear(r / 255),
      srgbToLinear(g / 255),
      srgbToLinear(b / 255),
      (base / 255) * (quantized / 255),
    ];
    this.tintCache.set(key, tuple);
    return tuple;
  }

  white(): Texture2D {
    return this.bankRef.white;
  }

  kingdomColor(kingdomId: number): string {
    return this.kColorMap.get(kingdomId) ?? "#60a5fa";
  }

  kingdomEra(kingdomId: number): number {
    return this.kEraMap.get(kingdomId) ?? 1;
  }

  lineSlot(): number {
    return this.lineCursor++;
  }

  lineSlots(count: number): number {
    const first = this.lineCursor;
    this.lineCursor += count;
    return first;
  }

  // ---------------------------------------------------------- internals ---

  private syncDirty(world: WorldState): void {
    const nowMs = performance.now();
    const bufW = world.width * TERRAIN_PX;

    if (this.needsFullRaster) {
      // A fresh world (or a resized layer): raster everything once and prime
      // the signatures so later diffs stay exact.
      this.terrainRef.rasterizeAll(world);
      this.terrainRef.sync(world);
      this.terrainRef.rebuildFloraEntries(world);
      this.terrainRef.rebuildShadows(world);
      this.engineRef.writeTexture(this.terrainTex, this.terrainRef.pixels);
      this.engineRef.writeTexture(this.shadowTex, this.terrainRef.shadows);
      this.needsFullRaster = false;
      this.lastTerrainSyncMs = nowMs;
      this.lastFloraSyncMs = nowMs;
      world.terrainDirty = false;
      world.floraDirty = false;
    } else if (world.terrainDirty && nowMs - this.lastTerrainSyncMs > 120) {
      const dirty = this.terrainRef.sync(world);
      if (dirty.length > 0) {
        for (const rect of this.terrainRef.rasterizeDirty(world, dirty)) {
          this.engineRef.writeTextureRegion(this.terrainTex, rect, this.terrainRef.pixels, {
            offset: (rect.y * bufW + rect.x) * 4,
            bytesPerRow: bufW * 4,
          });
        }
        this.terrainRef.rebuildFloraEntries(world);
        this.terrainRef.rebuildShadows(world);
        this.engineRef.writeTexture(this.shadowTex, this.terrainRef.shadows);
      }
      this.lastTerrainSyncMs = nowMs;
      this.lastFloraSyncMs = nowMs;
      world.terrainDirty = false;
      world.floraDirty = false;
    }

    if (world.floraDirty && nowMs - this.lastFloraSyncMs > 90) {
      this.terrainRef.rebuildFloraEntries(world);
      this.terrainRef.rebuildShadows(world);
      this.engineRef.writeTexture(this.shadowTex, this.terrainRef.shadows);
      this.lastFloraSyncMs = nowMs;
      world.floraDirty = false;
    }

    if (world.bordersDirty && nowMs - this.lastBorderSyncMs > 140) {
      this.borderLayerRef.rebuild(world);
      this.engineRef.writeTexture(this.borderTex, this.borderLayerRef.pixels);
      this.lastBorderSyncMs = nowMs;
      world.bordersDirty = false;
    }
  }

  private computeView(world: WorldState, cameraState: CameraState): ViewInfo & { shakeWorldX: number; shakeWorldY: number } {
    const zoom = cameraState.zoom;
    const shakeAmt = world.trauma * world.trauma * 16;
    const shakeX = shakeAmt > 0.1 ? Math.sin(world.time * 73) * shakeAmt : 0;
    const shakeY = shakeAmt > 0.1 ? Math.cos(world.time * 61) * shakeAmt : 0;
    const shakeWorldX = shakeX / zoom;
    const shakeWorldY = shakeY / zoom;

    // Cull against the shaken view, exactly like the old offset-based code.
    const centerX = cameraState.x - shakeWorldX;
    const centerY = cameraState.y - shakeWorldY;
    const viewW = this.cssWidth / zoom;
    const viewH = this.cssHeight / zoom;
    const left = centerX - viewW * 0.5;
    const top = centerY - viewH * 0.5;
    const minTx = Math.max(0, Math.floor(left) - 2);
    const maxTx = Math.min(world.width - 1, Math.ceil(left + viewW) + 2);
    const minTy = Math.max(0, Math.floor(top) - 2);
    const maxTy = Math.min(world.height - 1, Math.ceil(top + viewH) + 2);

    return {
      zoom,
      lod: getLodTier(zoom),
      unitLodAlpha: Math.max(0, Math.min(1, (zoom - 4.2) / 2.2)),
      closeupAlpha: Math.max(0, Math.min(1, (zoom - 15.5) / 5.5)),
      time: world.time,
      wavePhase: Math.floor(world.time * 2.5),
      flameFrame: Math.floor(world.time * 7),
      minTx,
      maxTx,
      minTy,
      maxTy,
      // Screen-space passes anchor to the unshaken viewport.
      viewLeft: cameraState.x - viewW * 0.5,
      viewTop: cameraState.y - viewH * 0.5,
      viewRight: cameraState.x + viewW * 0.5,
      viewBottom: cameraState.y + viewH * 0.5,
      viewportW: this.cssWidth,
      viewportH: this.cssHeight,
      shakeWorldX,
      shakeWorldY,
    };
  }

  private updateOverlays(world: WorldState): void {
    const intensity = world.weather?.intensity ?? 0;

    if (intensity > 0.02) {
      const stormy = intensity > 0.72;
      const alpha = stormy ? Math.min(0.32, intensity * 0.31) : Math.min(0.2, intensity * 0.24);
      const color = stormy ? "#0b1830" : "#183052";
      const key = `${color}|${alpha.toFixed(3)}`;
      if (key !== this.lastWashKey) {
        this.washEl.style.background = color;
        this.washEl.style.opacity = alpha.toFixed(3);
        this.lastWashKey = key;
      }
    } else if (this.lastWashKey !== "") {
      this.washEl.style.opacity = "0";
      this.lastWashKey = "";
    }

    const vignetteKey = Math.round((0.24 + intensity * 0.14) * 50);
    if (vignetteKey !== this.lastVignetteKey) {
      // The CSS gradient peaks at 0.38 alpha; opacity scales it to target.
      this.vignetteEl.style.opacity = ((0.24 + intensity * 0.14) / 0.38).toFixed(3);
      this.lastVignetteKey = vignetteKey;
    }

    if (world.screenFlash > 0.01) {
      const key = `${world.screenFlashColor}|${world.screenFlash.toFixed(2)}`;
      if (key !== this.lastFlashKey) {
        this.flashEl.style.background = world.screenFlashColor;
        this.flashEl.style.opacity = Math.min(0.85, world.screenFlash).toFixed(2);
        this.lastFlashKey = key;
      }
    } else if (this.lastFlashKey !== "") {
      this.flashEl.style.opacity = "0";
      this.lastFlashKey = "";
    }
  }
}

/** Parse `#hex` or `rgb(a)` into RGBA with a per-color cache. */
function parseColor(
  color: string,
  cache: Map<string, readonly [number, number, number, number]>,
): readonly [number, number, number, number] {
  const cached = cache.get(color);
  if (cached) return cached;
  let parsed: readonly [number, number, number, number];
  if (color.startsWith("#")) {
    const [r, g, b] = hexRgb(color);
    parsed = [r, g, b, 255];
  } else {
    const m = /rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+))?\s*\)/.exec(color);
    parsed = m
      ? [+m[1], +m[2], +m[3], Math.round((m[4] === undefined ? 1 : +m[4]) * 255)]
      : [255, 0, 255, 255];
  }
  cache.set(color, parsed);
  return parsed;
}

export type { CameraState, RenderOptions, LodTier };