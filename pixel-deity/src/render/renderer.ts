/**
 * The world renderer on Zorza 2D.
 *
 * A frame takes in what the simulation reports as changed (tiles that look
 * different, tiles that changed hands), works out the view, lets the passes
 * fill their pools and presents. Plants, ground and borders cost nothing while
 * they stay the same; the rest is position writes. The flash, the vignette and
 * the name plaques are interface and live in the DOM above the canvas.
 */

import { createEngine2D } from "zorzajs/2d";
import type { Camera2D, Engine2D, Scene2D, Sprite2D, Texture2D } from "zorzajs/2d";
import type { WorldState } from "../game/types.ts";
import { TICK, simOf, type Sim } from "../sim/sim.ts";
import { ArtBook } from "./artbook.ts";
import { AtlasBank, type AtlasRegion } from "./atlas.ts";
import { linearColor } from "./colors.ts";
import type { CameraState, PassHost, Ping, Pools, RenderOptions, ViewInfo } from "./context.ts";
import { FloraLayer } from "./flora.ts";
import { LabelLayer } from "./labels.ts";
import { LAYER, LineLane, SpriteLane, SpriteStream, type Budget } from "./lanes.ts";
import { getLodTier } from "./lod.ts";
import { PING_COLOR, PING_SECONDS, drawFxPasses } from "./passes/fx.ts";
import { drawWorldEntities } from "./passes/world.ts";
import { BORDER_PX, BorderLayer, TERRAIN_PX, TerrainLayer, type UploadRect } from "./terrain.ts";

/** Room for units, buildings and passing marks, on top of one plant a tile. */
const MOVING_CAPACITY = 14_000;
const LINE_CAPACITY = 6_000;
/** Changed tiles painted per frame; a nuke's worth is spread over a few. */
const PAINT_BUDGET = 700;
/** The deep ocean around the island. */
const BACKDROP = "#1a4b93";

export class WorldRenderer implements PassHost {
  book!: ArtBook;
  white!: AtlasRegion;
  world!: WorldState;
  sim!: Sim;
  options!: RenderOptions;
  view!: ViewInfo;
  pools!: Pools;
  terrain!: TerrainLayer;
  readonly pings: Ping[] = [];

  private engine!: Engine2D;
  private scene!: Scene2D;
  private camera!: Camera2D;
  private bank!: AtlasBank;
  private flora!: FloraLayer;
  private borders!: BorderLayer;
  private budget!: Budget;

  private stage!: HTMLDivElement;
  private canvasEl!: HTMLCanvasElement;
  private vignette!: HTMLDivElement;
  private flash!: HTMLDivElement;
  private labels!: LabelLayer;

  private ground: Texture2D | null = null;
  private groundSprite!: Sprite2D;
  private shade!: Texture2D;
  private shadeSprite!: Sprite2D;
  private realms!: Texture2D;
  private realmsSprite!: Sprite2D;

  private cssWidth = 0;
  private cssHeight = 0;
  private lastEventId = -1;
  private lastVignette = "";
  private lastFlash = "";
  private readonly projected = { x: 0, y: 0 };

  /** True once the GPU device is lost for good. */
  get lost(): boolean {
    return this.engine.lost;
  }

  /** The canvas the engine presents to, for pointer input. */
  get canvas(): HTMLCanvasElement {
    return this.canvasEl;
  }

  static async create(host: HTMLElement, width: number, height: number): Promise<WorldRenderer> {
    const renderer = new WorldRenderer();
    await renderer.init(host, width, height);
    return renderer;
  }

  private async init(host: HTMLElement, width: number, height: number): Promise<void> {
    const layer = (className: string): HTMLDivElement => {
      const element = document.createElement("div");
      element.className = className;
      return element;
    };
    this.stage = layer("pd-stage");
    this.canvasEl = document.createElement("canvas");
    this.vignette = layer("pd-overlay pd-vignette");
    this.flash = layer("pd-overlay pd-flash");
    this.stage.append(this.canvasEl, this.vignette);
    host.appendChild(this.stage);

    this.engine = await createEngine2D(this.canvasEl, {
      onError: (error) => console.error("[pixel-deity] renderer error", error),
    });
    const spriteCapacity = width * height + MOVING_CAPACITY;
    this.scene = this.engine.createScene({
      spriteCapacity,
      lineCapacity: LINE_CAPACITY,
      clearColor: linearColor(BACKDROP),
      // Ground, borders, plants and people come from different textures in one painter order.
      batchTextures: true,
    });
    this.camera = this.engine.createCamera({ x: width * 0.5, y: height * 0.5, zoom: 6, pixelSnap: true });
    this.budget = { left: spriteCapacity - 3 };
    this.bank = new AtlasBank(this.engine);
    this.book = new ArtBook(this.bank);
    this.white = this.bank.white;
    this.pools = this.createPools();
    this.flora = new FloraLayer(this.scene, this.budget, this.book);
    this.labels = new LabelLayer(this.stage);
    this.stage.appendChild(this.flash);
    this.buildWorldLayers(width, height);
    await this.scene.ready;
  }

  private createPools(): Pools {
    const { scene, budget } = this;
    const stream = (layer: number, anchor = 0): SpriteStream => new SpriteStream(scene, budget, layer, anchor);
    return {
      bodies: new SpriteLane(scene, budget, 0, 0),
      units: new SpriteLane(scene, budget, 0.5, 1),
      gear: new SpriteLane(scene, budget, 0, 0),
      water: stream(LAYER.water),
      glints: stream(LAYER.glints),
      glows: stream(LAYER.glows),
      shadows: stream(LAYER.shadows),
      emotes: stream(LAYER.emotes),
      air: stream(LAYER.atmosphere),
      hud: stream(LAYER.hud),
      banners: stream(LAYER.banners),
      shots: stream(LAYER.projectiles, 0.5),
      dragons: stream(LAYER.dragons),
      particles: stream(LAYER.particles),
      gulls: stream(LAYER.gulls),
      clouds: stream(LAYER.clouds),
      storm: stream(LAYER.storm),
      sky: stream(LAYER.sky),
      brush: stream(LAYER.brush),
      rain: stream(LAYER.rain),
      lines: new LineLane(scene, LINE_CAPACITY),
    };
  }

  /** The textures the size of the world: ground, plant shadows and realms. */
  private buildWorldLayers(width: number, height: number): void {
    this.releaseWorldLayers();
    this.terrain = new TerrainLayer(width, height);
    this.borders = new BorderLayer(width, height);
    const cover = (texture: Texture2D, layer: number): Sprite2D =>
      this.scene.addSprite({ texture, x: 0, y: 0, width, height, anchorX: 0, anchorY: 0, layer });
    this.ground = this.engine.createTexture({ width: width * TERRAIN_PX, height: height * TERRAIN_PX, data: this.terrain.pixels });
    this.shade = this.engine.createTexture({ width: width * TERRAIN_PX, height: height * TERRAIN_PX, data: this.terrain.shadows });
    this.realms = this.engine.createTexture({ width: width * BORDER_PX, height: height * BORDER_PX, data: this.borders.pixels });
    this.groundSprite = cover(this.ground, LAYER.terrain);
    this.shadeSprite = cover(this.shade, LAYER.floraShadows);
    this.realmsSprite = cover(this.realms, LAYER.borders);
  }

  private releaseWorldLayers(): void {
    if (!this.ground) return;
    for (const sprite of [this.groundSprite, this.shadeSprite, this.realmsSprite]) sprite.remove();
    for (const texture of [this.ground, this.shade, this.realms]) this.engine.destroyTexture(texture);
    this.ground = null;
  }

  resize(cssWidth: number, cssHeight: number, dpr: number): void {
    this.cssWidth = cssWidth;
    this.cssHeight = cssHeight;
    this.engine.resize(cssWidth, cssHeight, dpr);
  }

  /** Draw one frame of `world` through `camera`. */
  render(world: WorldState, camera: CameraState, options: RenderOptions): void {
    if (this.engine.lost) return;
    const sim = simOf(world);
    this.options = options;
    if (world !== this.world || sim !== this.sim) {
      if (world.width !== this.terrain.width || world.height !== this.terrain.height) this.buildWorldLayers(world.width, world.height);
      this.world = world;
      this.sim = sim;
      sim.repaint = true;
      this.pings.length = 0;
      this.lastEventId = world.events[0]?.id ?? -1;
    }
    this.takeChanges();
    this.notePings();
    this.look(camera);
    this.showRealms();

    for (const pool of Object.values(this.pools)) pool.beginFrame();
    drawWorldEntities(this);
    drawFxPasses(this);
    for (const pool of Object.values(this.pools)) pool.endFrame();

    this.updateOverlays();
    this.labels.update(world, {
      showBorders: options.showBorders, zoom: this.view.zoom, lod: this.view.lod, width: this.cssWidth, height: this.cssHeight,
    }, (x, y) => this.projectTo(x, y));
    this.engine.render(this.scene, this.camera);
  }

  /** Screen CSS pixels of a world point. The result is reused by the next call. */
  projectTo(worldX: number, worldY: number): { x: number; y: number } {
    this.engine.worldToScreen(this.camera, worldX, worldY, this.projected);
    return this.projected;
  }

  /** World tile coordinates under a browser client point. */
  clientToWorld(clientX: number, clientY: number): { x: number; y: number } | null {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    const out = { x: 0, y: 0 };
    this.engine.screenToWorld(this.camera, clientX - rect.left, clientY - rect.top, out);
    return out;
  }

  /** Engine, atlas and pool counters for debugging. */
  stats(): Record<string, unknown> {
    let live = this.flora.live;
    for (const pool of Object.values(this.pools)) if (!(pool instanceof LineLane)) live += pool.live;
    return { ...this.engine.stats, ...this.bank.stats(), plants: this.flora.live, live, budget: this.budget.left };
  }

  destroy(): void {
    for (const pool of Object.values(this.pools)) pool.clear();
    this.flora.clear();
    this.releaseWorldLayers();
    this.labels.destroy();
    this.bank.destroy();
    this.scene.destroy();
    this.engine.destroy();
    this.stage.remove();
  }

  // -------------------------------------------------- what changed ---

  private takeChanges(): void {
    const { sim } = this;
    if (sim.repaint) {
      sim.repaint = false;
      this.drain();
      this.terrain.paintAll(sim);
      this.borders.paintAll(sim);
      this.flora.plantAll(sim);
      this.engine.writeTexture(this.ground!, this.terrain.pixels);
      this.engine.writeTexture(this.shade, this.terrain.shadows);
      this.engine.writeTexture(this.realms, this.borders.pixels);
      return;
    }
    const { width } = this.terrain;
    if (sim.changed.length > 0) {
      this.flora.refresh(sim, sim.changed);
      this.terrain.note(sim, sim.changed);
      this.upload(this.shade, this.terrain.shadows, width * TERRAIN_PX, this.terrain.refreshShadows(sim.changed));
    }
    this.upload(this.ground!, this.terrain.pixels, width * TERRAIN_PX, this.terrain.paintStale(PAINT_BUDGET));
    this.terrain.refreshPoints(performance.now());
    if (sim.claimed.length > 0) {
      this.upload(this.realms, this.borders.pixels, width * BORDER_PX, this.borders.refresh(sim, sim.claimed));
    }
    this.drain();
  }

  private drain(): void {
    const { sim } = this;
    for (const i of sim.changed) sim.changedFlag[i] = 0;
    for (const i of sim.claimed) sim.claimedFlag[i] = 0;
    sim.changed.length = 0;
    sim.claimed.length = 0;
  }

  private upload(texture: Texture2D, pixels: Uint8Array, stride: number, rects: readonly UploadRect[]): void {
    for (const rect of rects) {
      this.engine.writeTextureRegion(texture, rect, pixels, { offset: (rect.y * stride + rect.x) * 4, bytesPerRow: stride * 4 });
    }
  }

  /** News of weight since the last frame call for attention where they happened. */
  private notePings(): void {
    const { events, time } = this.world;
    for (const event of events) {
      if (event.id <= this.lastEventId) break;
      if (event.weight >= 2 && event.x >= 0) this.pings.push({ x: event.x + 0.5, y: event.y + 0.5, color: PING_COLOR[event.kind], bornAt: time });
    }
    this.lastEventId = Math.max(this.lastEventId, events[0]?.id ?? -1);
    while (this.pings.length > 0 && time - this.pings[0].bornAt > PING_SECONDS) this.pings.shift();
  }

  // -------------------------------------------------------- the view ---

  private look({ x, y, zoom }: CameraState): void {
    const { world, sim } = this;
    const time = world.time + (sim.alpha - 1) * TICK;
    const tremor = world.trauma * world.trauma * 16;
    const shakeX = tremor > 0.1 ? (Math.sin(performance.now() * 0.073) * tremor) / zoom : 0;
    const shakeY = tremor > 0.1 ? (Math.cos(performance.now() * 0.061) * tremor) / zoom : 0;
    const width = this.cssWidth / zoom;
    const height = this.cssHeight / zoom;
    const left = x - width * 0.5;
    const top = y - height * 0.5;
    this.view = {
      zoom,
      lod: getLodTier(zoom),
      closeup: Math.max(0, Math.min(1, (zoom - 15.5) / 5.5)),
      time,
      blend: sim.alpha,
      beat: Math.max(0, Math.floor(time * 7)),
      minTx: Math.max(0, Math.floor(left) - 3),
      maxTx: Math.min(world.width - 1, Math.ceil(left + width) + 3),
      minTy: Math.max(0, Math.floor(top) - 3),
      maxTy: Math.min(world.height - 1, Math.ceil(top + height) + 3),
      left,
      top,
      width,
      height,
    };
    this.camera.setView(x - shakeX, y - shakeY, zoom);
  }

  private showRealms(): void {
    const { options, view, world } = this;
    const alpha = !options.showBorders || world.kingdoms.length === 0 ? 0 : view.lod === "strategic" ? 1 : view.lod === "closeup" ? 0.55 : 0.85;
    if (this.realmsSprite.alpha !== alpha) this.realmsSprite.alpha = alpha;
  }

  private updateOverlays(): void {
    const { world } = this;
    // The gradient peaks at 0.38; its opacity brings it to the strength wanted.
    const vignette = ((0.24 + world.weather.intensity * 0.14) / 0.38).toFixed(2);
    if (vignette !== this.lastVignette) {
      this.vignette.style.opacity = vignette;
      this.lastVignette = vignette;
    }
    const flash = world.screenFlash > 0.01 ? `${world.screenFlashColor}|${Math.min(0.85, world.screenFlash).toFixed(2)}` : "";
    if (flash === this.lastFlash) return;
    this.lastFlash = flash;
    if (flash === "") {
      this.flash.style.opacity = "0";
      return;
    }
    const [color, opacity] = flash.split("|");
    this.flash.style.background = color;
    this.flash.style.opacity = opacity;
  }
}

export type { CameraState, RenderOptions };
