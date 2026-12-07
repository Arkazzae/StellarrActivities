/**
 * The game orchestrator: owns the world, the simulation loop, the camera and
 * every interface piece. The renderer draws; this file decides what the
 * pointer and keys mean, keeps the HUD in sync at a throttled rate and moves
 * between the title screen, play and the modal dialogs.
 */

import type { ActivityState } from "@stellarr/sdk";
import { soundEngine } from "../game/audio.ts";
import { applyPower, createHudSnapshot, findUnitAt, stepWorld } from "../game/simulation.ts";
import { cycleGlobalWeather } from "../game/weather.ts";
import { POWER_MAP, TABS } from "../game/powers.ts";
import type { BrushSize, PowerId, TabId, WorldState } from "../game/types.ts";
import { configFromTemplate, createWorld, randomSeed } from "../game/worldConfig.ts";
import { createRng } from "../game/worldGen.ts";
import { WorldRenderer, type CameraState } from "../render/renderer.ts";
import { packSave, restoreWorld, serializeWorld, unpackSave } from "../stellarr/save.ts";
import { connectSession, inStellarr, loadProgress, saveProgress } from "../stellarr/session.ts";
import { setLang } from "./i18n.ts";
import { CanvasInput, type InputMode, type TilePoint } from "./input.ts";
import { el } from "./dom.ts";
import { TopHud } from "./hud.ts";
import { TitleScreen } from "./title.ts";
import { WorldCreator } from "./creator.ts";
import { Toolbar } from "./toolbar.ts";
import {
  DiplomacyModal,
  InspectorModal,
  PauseModal,
  TechModal,
  type InspectTarget,
} from "./modals.ts";
import { onLangChange } from "./i18n.ts";

/** Closest zoom-out on the classic map; larger maps may go further to fit the window. */
const MIN_ZOOM = 3.2;
const MAX_ZOOM = 46;

export class Game {
  private world!: WorldState;
  private rng = createRng(1);
  private camera: CameraState = { x: 0, y: 0, zoom: 6 };
  private renderer: WorldRenderer | null = null;

  private playing = false;
  private speed = 1;
  private showBorders = true;
  private showClouds = true;
  private showEmotes = true;
  private muted = false;
  private activeTab: TabId = "world";
  private activePower: PowerId = "grassland";
  private brushSize: BrushSize = 6;
  private inspectedId: number | null = null;
  private hoverTile: TilePoint | null = null;
  private painting = false;
  private following = false;
  private keys = new Set<string>();
  private hudAccum = 0;
  private viewWidth = 0;
  private viewHeight = 0;
  private saveAccum = 0;

  private ui!: HTMLElement;
  private hud!: TopHud;
  private toolbar!: Toolbar;
  private title!: TitleScreen;
  private creator!: WorldCreator;
  /** True when boot restored a saved world the title can offer to continue. */
  private restored = false;
  private pause!: PauseModal;
  private inspector!: InspectorModal;
  private tech!: TechModal;
  private diplomacy!: DiplomacyModal;

  async boot(host: HTMLElement): Promise<void> {
    const session = await connectSession();
    const applyLocale = (locale: string): void => {
      setLang(locale.toLowerCase().startsWith("pl") ? "pl" : "en");
    };
    applyLocale(session?.context.locale ?? navigator.language);
    session?.locale.subscribe(applyLocale);

    const stored = await unpackSave(await loadProgress());
    const restored = stored ? restoreWorld(stored) : null;
    if (restored) {
      this.world = restored;
      this.restored = true;
    } else {
      // A classic world drifts behind the title until the player picks one.
      const seedParam = Number(new URLSearchParams(window.location.search).get("seed"));
      const seed = Number.isFinite(seedParam) && seedParam > 0 ? Math.floor(seedParam) : randomSeed();
      this.world = createWorld(configFromTemplate("classic", seed));
    }
    this.rng = createRng(this.world.seed ^ 0x2026);
    this.centerCamera();

    try {
      this.renderer = await WorldRenderer.create(host, this.world.width, this.world.height);
    } catch (error) {
      console.error("[pixel-deity] renderer failed to start", error);
      const notice = el("div", { class: "pd-error" }, "Pixel Deity needs WebGPU. / Pixel Deity wymaga WebGPU.");
      host.appendChild(notice);
      return;
    }

    this.buildInterface(host);
    this.resize(host);
    if (new URLSearchParams(window.location.search).has("debug")) {
      const self = this;
      (window as unknown as Record<string, unknown>).__pixelDeity = {
        renderer: this.renderer,
        get camera(): CameraState {
          return self.camera;
        },
        get world(): WorldState {
          return self.world;
        },
      };
    }
    new ResizeObserver(() => this.resize(host)).observe(host);
    window.addEventListener("keydown", (event) => this.keyDown(event));
    window.addEventListener("keyup", (event) => this.keys.delete(event.code));
    window.addEventListener("blur", () => this.keys.clear());
    window.addEventListener("pagehide", () => void this.saveWorld());
    onLangChange(() => this.refreshHud());

    this.refreshHud();
    let last = performance.now();
    const frame = (now: number): void => {
      const dt = Math.min(Math.max((now - last) / 1000, 0.001), 0.05);
      last = now;
      this.stepCamera(dt);
      this.stepSimulation(dt);
      this.renderFrame();
      this.hudAccum += dt;
      if (this.hudAccum >= 0.25) {
        this.hudAccum = 0;
        this.refreshHud();
      }
      this.saveAccum += dt;
      if (this.saveAccum >= 45) {
        this.saveAccum = 0;
        void this.saveWorld();
      }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  /** Store the world through the host session; standalone play keeps none. */
  private async saveWorld(): Promise<void> {
    // Only a world the player chose is saved, never the one behind the title.
    if (!inStellarr() || !this.playing) return;
    const packed = await packSave(serializeWorld(this.world));
    await saveProgress(packed as unknown as ActivityState);
  }

  // ---------------------------------------------------------- interface ---

  private buildInterface(host: HTMLElement): void {
    const renderer = this.renderer!;
    this.ui = el("div", { class: "pd-ui" });

    this.hud = new TopHud({
      onSpeed: (speed) => {
        this.speed = speed;
        this.syncHud();
      },
      onToggleBorders: () => {
        this.showBorders = !this.showBorders;
        this.syncHud();
      },
      onToggleClouds: () => {
        this.showClouds = !this.showClouds;
        this.syncHud();
      },
      onToggleEmotes: () => {
        this.showEmotes = !this.showEmotes;
        this.syncHud();
      },
      onToggleMute: () => {
        this.muted = !this.muted;
        soundEngine.setMuted(this.muted);
        this.syncHud();
      },
      onCycleWeather: () => cycleGlobalWeather(this.world),
      onOpenDiplomacy: () => {
        this.diplomacy.update(this.world);
        this.diplomacy.open();
      },
      onOpenTech: () => {
        this.tech.update(this.world);
        this.tech.open();
      },
      onOpenWorldGen: () => this.openCreator(),
      onOpenPause: () => this.pause.open(),
    });

    this.toolbar = new Toolbar(
      (tab) => {
        this.activeTab = tab;
        this.syncToolbar();
      },
      (power) => {
        this.activePower = power;
        const def = POWER_MAP[power];
        if (def?.defaultBrush) this.brushSize = def.defaultBrush;
        this.syncToolbar();
      },
      (size) => {
        this.brushSize = size;
        this.syncToolbar();
      },
    );

    this.title = new TitleScreen({
      onContinue: () => this.enterPlay(),
      onCreate: () => this.openCreator(),
      onQuickStart: () => this.startWorld(createWorld(configFromTemplate("classic", randomSeed()))),
    });
    if (this.restored) {
      this.title.setResume({ year: this.world.year, kingdoms: this.world.kingdoms.length });
    }

    this.creator = new WorldCreator(
      (world) => this.startWorld(world),
      () => this.closeCreator(),
    );
    this.pause = new PauseModal(
      () => {
        this.pause.root.hidden = true;
      },
      () => {
        this.pause.root.hidden = true;
        this.openCreator();
      },
    );
    this.inspector = new InspectorModal(
      () => {
        this.inspectedId = null;
        this.following = false;
        this.inspector.root.hidden = true;
      },
      {
        isFollowing: () => this.following,
        onToggle: () => {
          this.following = !this.following;
          this.inspector.update(this.world, this.inspectTarget());
        },
      },
    );
    this.tech = new TechModal(() => {
      this.tech.root.hidden = true;
    });
    this.diplomacy = new DiplomacyModal(() => {
      this.diplomacy.root.hidden = true;
    });

    this.ui.append(
      this.hud.root,
      this.toolbar.root,
      this.pause.root,
      this.inspector.root,
      this.tech.root,
      this.diplomacy.root,
      this.title.root,
      this.creator.root,
    );
    host.appendChild(this.ui);

    new CanvasInput(renderer.canvas, renderer, {
      mode: (): InputMode => {
        if (this.activePower === "inspect") return "inspect";
        if (this.activePower === "move_camera") return "pan";
        return "paint";
      },
      onHover: (tile) => {
        this.hoverTile = tile;
      },
      onPress: (tile) => {
        if (this.activePower === "inspect") {
          this.inspectAt(tile);
        } else if (this.activePower !== "move_camera") {
          this.painting = true;
          this.applyAt(tile);
        }
      },
      onDrag: (tile) => {
        if (this.painting && tile) this.applyAt(tile);
      },
      onPanDelta: (dx, dy) => {
        this.following = false;
        this.camera.x -= dx / this.camera.zoom;
        this.camera.y -= dy / this.camera.zoom;
        this.clampCamera();
      },
      onRelease: () => {
        this.painting = false;
      },
      onWheel: (delta) => {
        const factor = delta > 0 ? 1 / 1.12 : 1.12;
        this.camera.zoom = Math.max(this.minZoom(), Math.min(MAX_ZOOM, this.camera.zoom * factor));
      },
    });

    this.syncHud();
    this.syncToolbar();
    this.hud.root.hidden = true;
    this.toolbar.root.hidden = true;
  }

  /** The creator covers everything; the title hides beneath it so focus stays inside. */
  private openCreator(): void {
    this.title.root.hidden = true;
    this.hud.root.hidden = true;
    this.toolbar.root.hidden = true;
    this.inspector.root.hidden = true;
    this.creator.open();
  }

  /** Back from the creator: to the running world, or to the title before one was chosen. */
  private closeCreator(): void {
    this.creator.close();
    if (this.playing) {
      this.hud.root.hidden = false;
      this.toolbar.root.hidden = false;
    } else {
      this.title.root.hidden = false;
    }
  }

  private startWorld(world: WorldState): void {
    this.world = world;
    this.rng = createRng(world.seed ^ 0x2026);
    this.centerCamera();
    this.inspectedId = null;
    this.following = false;
    this.creator.close();
    this.enterPlay();
    // A new world replaces the saved one at once, not 45 seconds later.
    this.saveAccum = 0;
    void this.saveWorld();
  }

  private enterPlay(): void {
    this.playing = true;
    this.title.root.hidden = true;
    this.hud.root.hidden = false;
    this.toolbar.root.hidden = false;
    this.refreshHud();
  }

  private centerCamera(): void {
    this.camera = { x: this.world.width * 0.5, y: this.world.height * 0.5, zoom: 6 };
  }

  private inspectAt(tile: TilePoint): void {
    const unit = findUnitAt(this.world, tile.tx + 0.5, tile.ty + 0.5);
    if (unit) {
      this.inspectedId = unit.id;
      this.inspector.update(this.world, { kind: "unit", unit });
      return;
    }
    const building = this.world.buildings.find((b) => b.tx === tile.tx && b.ty === tile.ty);
    if (building) {
      this.inspectedId = null;
      this.inspector.update(this.world, { kind: "building", building });
      return;
    }
    const kingdomId = this.world.tiles[tile.ty * this.world.width + tile.tx]?.kingdomId ?? 0;
    const kingdom = this.world.kingdoms.find((k) => k.id === kingdomId);
    if (kingdom) {
      this.inspectedId = null;
      this.inspector.update(this.world, { kind: "kingdom", kingdom });
      return;
    }
    this.inspectedId = null;
    this.inspector.root.hidden = true;
  }

  private applyAt(tile: TilePoint): void {
    const def = POWER_MAP[this.activePower];
    const radius = def?.usesBrush ? this.brushSize : 1;
    applyPower(this.world, this.activePower, tile.tx, tile.ty, radius, this.rng, (cue) =>
      soundEngine.playCue(cue),
    );
  }

  private inspectTarget(): InspectTarget | null {
    if (this.inspectedId === null) return null;
    const unit = this.world.units.find((u) => u.id === this.inspectedId);
    return unit ? { kind: "unit", unit } : null;
  }

  private syncHud(): void {
    this.hud.update(createHudSnapshot(this.world, this.inspectedId), {
      speed: this.speed,
      showBorders: this.showBorders,
      showClouds: this.showClouds,
      showEmotes: this.showEmotes,
      muted: this.muted,
    });
    this.toolbar.update(this.activeTab, this.activePower, this.brushSize);
  }

  private syncToolbar(): void {
    this.toolbar.update(this.activeTab, this.activePower, this.brushSize);
  }

  private refreshHud(): void {
    this.syncHud();
    if (this.inspector.isOpen) this.inspector.update(this.world, this.inspectTarget());
    if (this.tech.isOpen) this.tech.update(this.world);
    if (this.diplomacy.isOpen) this.diplomacy.update(this.world);
  }

  // ------------------------------------------------------------- runtime ---

  private resize(host: HTMLElement): void {
    this.viewWidth = host.clientWidth;
    this.viewHeight = host.clientHeight;
    this.renderer?.resize(host.clientWidth, host.clientHeight, window.devicePixelRatio || 1);
  }

  /** The zoom-out limit: the classic one, or whatever shows the whole map in this window. */
  private minZoom(): number {
    if (!this.world || this.viewWidth === 0) return MIN_ZOOM;
    const fit = Math.min(this.viewWidth / this.world.width, this.viewHeight / this.world.height) * 0.96;
    return Math.max(1, Math.min(MIN_ZOOM, fit));
  }

  private keyDown(event: KeyboardEvent): void {
    if (event.code === "Escape" && this.creator.isOpen) {
      this.closeCreator();
      return;
    }
    const target = event.target as HTMLElement | null;
    if (target && /^(INPUT|SELECT|TEXTAREA)$/.test(target.tagName)) return;
    if (!this.playing || this.creator.isOpen) return;
    this.keys.add(event.code);
    if (event.code === "Space") {
      event.preventDefault();
      this.speed = this.speed === 0 ? 1 : 0;
      this.syncHud();
      return;
    }
    if (event.code === "KeyG") {
      cycleGlobalWeather(this.world);
      this.syncHud();
      return;
    }
    const digit = Number(event.key);
    if (digit >= 1 && digit <= TABS.length) {
      this.activeTab = TABS[digit - 1].id;
      this.syncToolbar();
    }
  }

  private stepCamera(dt: number): void {
    const panning =
      this.keys.has("KeyW") || this.keys.has("KeyA") || this.keys.has("KeyS") || this.keys.has("KeyD") ||
      this.keys.has("ArrowUp") || this.keys.has("ArrowDown") || this.keys.has("ArrowLeft") || this.keys.has("ArrowRight");
    if (panning) this.following = false;
    if (this.following && this.inspectedId !== null) {
      const unit = this.world.units.find((u) => u.id === this.inspectedId && u.koTimer <= 0);
      if (unit) {
        this.camera.x = unit.x;
        this.camera.y = unit.y;
      } else {
        this.following = false;
      }
    }
    const panSpeed = (380 / this.camera.zoom) * dt;
    if (this.keys.has("KeyW") || this.keys.has("ArrowUp")) this.camera.y -= panSpeed;
    if (this.keys.has("KeyS") || this.keys.has("ArrowDown")) this.camera.y += panSpeed;
    if (this.keys.has("KeyA") || this.keys.has("ArrowLeft")) this.camera.x -= panSpeed;
    if (this.keys.has("KeyD") || this.keys.has("ArrowRight")) this.camera.x += panSpeed;
    if (this.keys.has("KeyE") || this.keys.has("NumpadAdd")) this.camera.zoom = Math.min(MAX_ZOOM, this.camera.zoom * (1 + dt * 2.2));
    if (this.keys.has("KeyQ") || this.keys.has("NumpadSubtract")) this.camera.zoom = Math.max(this.minZoom(), this.camera.zoom * (1 - dt * 2.2));
    this.clampCamera();
  }

  private clampCamera(): void {
    this.camera.x = Math.max(-8, Math.min(this.world.width + 8, this.camera.x));
    this.camera.y = Math.max(-8, Math.min(this.world.height + 8, this.camera.y));
  }

  private stepSimulation(dt: number): void {
    // The world holds still behind the creator.
    if (!this.playing || this.creator.isOpen) return;
    if (this.speed > 0) {
      const subSteps = this.speed >= 5 ? 3 : this.speed >= 2 ? 2 : 1;
      const stepDt = (dt * this.speed) / subSteps;
      for (let i = 0; i < subSteps; i++) {
        stepWorld(this.world, stepDt, this.rng, (cue) => soundEngine.playCue(cue));
      }
    } else {
      if (this.world.screenFlash > 0) this.world.screenFlash = Math.max(0, this.world.screenFlash - dt * 2);
      if (this.world.trauma > 0) this.world.trauma = Math.max(0, this.world.trauma - dt * 2);
    }
  }

  private renderFrame(): void {
    if (!this.renderer) return;
    const def = POWER_MAP[this.activePower];
    this.renderer.render(this.world, this.camera, {
      showBorders: this.showBorders,
      showClouds: this.showClouds,
      showEmotes: this.showEmotes,
      hoverTile: this.playing && !this.creator.isOpen ? this.hoverTile : null,
      brushRadius: def?.usesBrush ? this.brushSize : 1,
      showBrush:
        this.playing &&
        this.activePower !== "move_camera" &&
        this.activePower !== "inspect",
      inspectedUnitId: this.inspectedId,
    });
  }
}