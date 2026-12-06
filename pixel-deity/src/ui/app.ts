/**
 * The game orchestrator: owns the world, the simulation loop, the camera and
 * every interface piece. The renderer draws; this file decides what the
 * pointer and keys mean, keeps the HUD in sync at a throttled rate and moves
 * between the title screen, play and the modal dialogs.
 */

import type { ActivityState } from "@stellarr/sdk";
import { soundEngine } from "../game/audio.ts";
import { applyPower, createHudSnapshot, findUnitAt, seedStarterCivilizations, stepWorld } from "../game/simulation.ts";
import { cycleGlobalWeather } from "../game/weather.ts";
import { POWER_MAP, TABS } from "../game/powers.ts";
import type { BrushSize, PowerId, TabId, WorldPreset, WorldState } from "../game/types.ts";
import { WORLD_HEIGHT, WORLD_WIDTH } from "../game/types.ts";
import { createRng, generateWorld } from "../game/worldGen.ts";
import { WorldRenderer, type CameraState } from "../render/renderer.ts";
import { applyWorldSave, freshWorld, packSave, serializeWorld, unpackSave } from "../stellarr/save.ts";
import { connectSession, inStellarr, loadProgress, saveProgress } from "../stellarr/session.ts";
import { setLang } from "./i18n.ts";
import { CanvasInput, type InputMode, type TilePoint } from "./input.ts";
import { el } from "./dom.ts";
import { TopHud } from "./hud.ts";
import { TitleScreen } from "./title.ts";
import { Toolbar } from "./toolbar.ts";
import {
  DiplomacyModal,
  InspectorModal,
  PauseModal,
  TechModal,
  WorldGenModal,
  type InspectTarget,
} from "./modals.ts";
import { onLangChange } from "./i18n.ts";

const MIN_ZOOM = 3.2;
const MAX_ZOOM = 46;

export class Game {
  private world!: WorldState;
  private rng = createRng(1);
  private camera: CameraState = { x: WORLD_WIDTH * 0.5, y: WORLD_HEIGHT * 0.5, zoom: 6 };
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
  private saveAccum = 0;

  private ui!: HTMLElement;
  private hud!: TopHud;
  private toolbar!: Toolbar;
  private title!: TitleScreen;
  private worldGen!: WorldGenModal;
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

    const saved = await loadProgress();
    const stored = await unpackSave(saved);
    if (stored && stored.v === 1) {
      const seed = stored.seed as number;
      this.world = freshWorld(stored.preset as WorldPreset, seed);
      applyWorldSave(this.world, stored);
      this.rng = createRng(seed ^ 0x2026);
    } else {
      const seedParam = Number(new URLSearchParams(window.location.search).get("seed"));
      const seed =
        Number.isFinite(seedParam) && seedParam > 0
          ? Math.floor(seedParam)
          : Math.floor(Math.random() * 899999) + 100000;
      this.world = freshWorld("random", seed);
      seedStarterCivilizations(this.world);
      this.rng = createRng(seed ^ 0x2026);
    }

    try {
      this.renderer = await WorldRenderer.create(host, WORLD_WIDTH, WORLD_HEIGHT);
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
    if (!inStellarr()) return;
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
      onOpenWorldGen: () => this.openWorldGen(),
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

    this.title = new TitleScreen(
      (preset) => {
        this.worldPreset = preset;
      },
      () => {
        this.playing = true;
        this.title.root.hidden = true;
        this.hud.root.hidden = false;
        this.toolbar.root.hidden = false;
        this.startWorld(this.worldPreset, Math.floor(Math.random() * 899999) + 100000, true);
      },
    );

    this.worldGen = new WorldGenModal(
      (preset, seed, populate) => this.startWorld(preset, seed, populate),
      () => void (this.worldGen.root.hidden = true),
    );
    this.pause = new PauseModal(
      () => {
        this.pause.root.hidden = true;
      },
      () => {
        this.pause.root.hidden = true;
        this.openWorldGen();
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
      this.worldGen.root,
      this.pause.root,
      this.inspector.root,
      this.tech.root,
      this.diplomacy.root,
      this.title.root,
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
        this.camera.zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, this.camera.zoom * factor));
      },
    });

    this.syncHud();
    this.syncToolbar();
    this.hud.root.hidden = true;
    this.toolbar.root.hidden = true;
  }

  private worldPreset: WorldPreset = "random";

  private openWorldGen(): void {
    this.worldGen.open();
  }

  private startWorld(preset: WorldPreset, seed: number, populate = true): void {
    this.world = generateWorld(preset, seed, WORLD_WIDTH, WORLD_HEIGHT);
    if (populate) seedStarterCivilizations(this.world);
    this.rng = createRng(seed ^ 0x2026);
    this.camera = { x: WORLD_WIDTH * 0.5, y: WORLD_HEIGHT * 0.5, zoom: 6 };
    this.inspectedId = null;
    this.following = false;
    this.playing = true;
    this.title.root.hidden = true;
    this.hud.root.hidden = false;
    this.toolbar.root.hidden = false;
    this.refreshHud();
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
    const kingdomId = this.world.tiles[tile.ty * WORLD_WIDTH + tile.tx]?.kingdomId ?? 0;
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
    this.renderer?.resize(host.clientWidth, host.clientHeight, window.devicePixelRatio || 1);
  }

  private keyDown(event: KeyboardEvent): void {
    const target = event.target as HTMLElement | null;
    if (target && /^(INPUT|SELECT|TEXTAREA)$/.test(target.tagName)) return;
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
    if (this.keys.has("KeyQ") || this.keys.has("NumpadSubtract")) this.camera.zoom = Math.max(MIN_ZOOM, this.camera.zoom * (1 - dt * 2.2));
    this.clampCamera();
  }

  private clampCamera(): void {
    this.camera.x = Math.max(-8, Math.min(WORLD_WIDTH + 8, this.camera.x));
    this.camera.y = Math.max(-8, Math.min(WORLD_HEIGHT + 8, this.camera.y));
  }

  private stepSimulation(dt: number): void {
    if (!this.playing) return;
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
      hoverTile: this.playing ? this.hoverTile : null,
      brushRadius: def?.usesBrush ? this.brushSize : 1,
      showBrush:
        this.playing &&
        this.activePower !== "move_camera" &&
        this.activePower !== "inspect",
      inspectedUnitId: this.inspectedId,
    });
  }
}