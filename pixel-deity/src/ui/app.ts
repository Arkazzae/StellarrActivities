/**
 * The game orchestrator: owns the world, the simulation loop, the camera and
 * every interface piece. The renderer draws; this file decides what the
 * pointer and keys mean, keeps the HUD in sync at a throttled rate and moves
 * between the title screen, play, the pause menu and the modal dialogs.
 */

import type { ActivityState } from "@stellarr/sdk";
import { soundEngine } from "../game/audio.ts";
import type { DiplomacyHooks } from "../game/diplomacy.ts";
import {
  applyPower,
  claimTerritory,
  createHudSnapshot,
  findUnitAt,
  pushWorldEvent,
  spawnParticle,
  spawnUnit,
  stepWorld,
} from "../game/simulation.ts";
import { cycleGlobalWeather } from "../game/weather.ts";
import { POWER_MAP, POWERS, TABS } from "../game/powers.ts";
import type { BrushSize, PowerId, TabId, WorldState } from "../game/types.ts";
import { configFromTemplate, createWorld, randomSeed } from "../game/worldConfig.ts";
import { createRng } from "../game/worldGen.ts";
import { WorldRenderer, type CameraState } from "../render/renderer.ts";
import { packSave, restoreWorld, serializeWorld, unpackSave } from "../stellarr/save.ts";
import { connectSession, inStellarr, loadProgress, saveProgress } from "../stellarr/session.ts";
import { onLangChange, setLang } from "./i18n.ts";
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

/** Closest zoom-out on the classic map; larger maps may go further to fit the window. */
const MIN_ZOOM = 3.2;
const MAX_ZOOM = 46;
/** Seconds before a held continuous brush repeats, then between repeats. */
const PAINT_FIRST_REPEAT = 0.08;
const PAINT_REPEAT = 0.045;

type Inspected = { kind: InspectTarget["kind"]; id: number };

export class Game {
  private world!: WorldState;
  private rng = createRng(1);
  private camera: CameraState = { x: 0, y: 0, zoom: 6 };
  /** The zoom that fits the whole world on screen; the map control's 1.0×. */
  private fitZoom = 6;
  private renderer: WorldRenderer | null = null;

  /** False while the title screen is up. */
  private playing = false;
  /** True while the pause menu is open: the world, camera and brush hold. */
  private paused = false;
  /** A world worth continuing: restored from a save or played in this tab. */
  private resumable = false;
  /** The unsaved classic world generated at boot (honours `?seed`), not yet played. */
  private bootWorldFresh = false;
  private speed = 1;
  private showBorders = true;
  private showClouds = true;
  private showEmotes = true;
  private muted = false;
  private activeTab: TabId = "world";
  private activePower: PowerId = "grassland";
  private brushSize: BrushSize = 6;
  private inspected: Inspected | null = null;
  private hoverTile: TilePoint | null = null;
  private painting = false;
  private paintCooldown = 0;
  private following = false;
  private keys = new Set<string>();
  private hudAccum = 0;
  private saveAccum = 0;

  private ui!: HTMLElement;
  private hud!: TopHud;
  private toolbar!: Toolbar;
  private title!: TitleScreen;
  private creator!: WorldCreator;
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
    } else {
      // A classic world waits behind the title until the player picks one.
      const seedParam = Number(new URLSearchParams(window.location.search).get("seed"));
      const seed = Number.isFinite(seedParam) && seedParam > 0 ? Math.floor(seedParam) : randomSeed();
      this.world = createWorld(configFromTemplate("classic", seed));
    }
    this.rng = createRng(this.world.seed ^ 0x2026);
    this.resumable = restored !== null;
    this.bootWorldFresh = restored === null;

    try {
      this.renderer = await WorldRenderer.create(host, this.world.width, this.world.height);
    } catch (error) {
      console.error("[pixel-deity] renderer failed to start", error);
      const notice = el("div", { class: "pd-error" }, "Pixel Deity needs WebGPU or WebGL 2. / Pixel Deity wymaga WebGPU lub WebGL 2.");
      host.appendChild(notice);
      return;
    }

    this.buildInterface(host);
    this.resize(host);
    this.fitCamera();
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
        get state() {
          return { playing: self.playing, paused: self.paused, resumable: self.resumable, speed: self.speed };
        },
      };
    }
    new ResizeObserver(() => this.resize(host)).observe(host);
    window.addEventListener("keydown", (event) => this.keyDown(event));
    window.addEventListener("keyup", (event) => this.keys.delete(event.code));
    window.addEventListener("blur", () => this.releaseInputs());
    window.addEventListener("pagehide", () => void this.saveWorld());
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) return;
      this.releaseInputs();
      void this.saveWorld();
    });
    onLangChange(() => this.refreshHud());

    this.showTitle();
    let last = performance.now();
    const frame = (now: number): void => {
      const dt = Math.min(Math.max((now - last) / 1000, 0.001), 0.05);
      last = now;
      this.stepCamera(dt);
      this.stepPainting(dt);
      this.stepSimulation(dt);
      this.renderFrame();
      this.hudAccum += dt;
      if (this.hudAccum >= 0.25) {
        this.hudAccum = 0;
        if (this.playing) this.refreshHud();
      }
      if (this.active()) {
        this.saveAccum += dt;
        if (this.saveAccum >= 45) {
          this.saveAccum = 0;
          void this.saveWorld();
        }
      }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  /** Store the world through the host session; standalone play keeps none. */
  private async saveWorld(): Promise<void> {
    if (!inStellarr() || !this.resumable) return;
    const packed = await packSave(serializeWorld(this.world));
    await saveProgress(packed as unknown as ActivityState);
  }

  /** Playing with no pause menu or world creator over the world. */
  private active(): boolean {
    return this.playing && !this.paused && !this.creator?.isOpen;
  }

  // ---------------------------------------------------------- interface ---

  private buildInterface(host: HTMLElement): void {
    const renderer = this.renderer!;
    this.ui = el("div", { class: "pd-ui" });

    this.hud = new TopHud({
      onSpeed: (speed) => {
        soundEngine.playUiClick();
        this.speed = speed;
        this.syncHud();
      },
      onToggleBorders: () => this.toggleBorders(),
      onToggleClouds: () => {
        soundEngine.playUiClick();
        this.showClouds = !this.showClouds;
        this.syncHud();
      },
      onToggleEmotes: () => {
        soundEngine.playUiClick();
        this.showEmotes = !this.showEmotes;
        this.syncHud();
      },
      onToggleMute: () => this.toggleMute(),
      onCycleWeather: () => this.cycleWeather(),
      onOpenDiplomacy: () => this.openDiplomacy(),
      onOpenTech: () => this.openTech(),
      onOpenPause: () => this.openPause(),
      onZoom: (direction) => {
        soundEngine.playUiClick();
        this.zoomBy(direction > 0 ? 1.25 : 1 / 1.25);
      },
    });

    this.toolbar = new Toolbar(
      (tab) => this.selectTab(tab),
      (power) => {
        soundEngine.playUiClick();
        this.activePower = power;
        const def = POWER_MAP[power];
        if (def?.defaultBrush) this.brushSize = def.defaultBrush;
        this.syncToolbar();
      },
      (size) => {
        soundEngine.playUiClick();
        this.brushSize = size;
        this.syncToolbar();
      },
    );

    this.title = new TitleScreen({
      onContinue: () => {
        soundEngine.playUiClick();
        this.enterPlay();
      },
      onCreate: () => this.openCreator(),
      onQuickStart: () => {
        soundEngine.playUiClick();
        // The classic world already behind the title is the one to play,
        // unless it has been played before.
        if (this.bootWorldFresh) this.enterPlay();
        else this.startWorld(createWorld(configFromTemplate("classic", randomSeed())));
      },
    });

    this.creator = new WorldCreator(
      (world) => {
        soundEngine.playUiClick();
        this.startWorld(world);
      },
      () => this.closeCreator(),
    );
    this.pause = new PauseModal(
      () => this.resume(),
      () => {
        this.resume();
        this.openCreator();
      },
      () => this.showTitle(),
    );
    this.inspector = new InspectorModal(
      () => this.closeInspector(),
      {
        isFollowing: () => this.following,
        onToggle: () => {
          soundEngine.playUiClick();
          this.following = !this.following;
          this.inspector.update(this.world, this.inspectTarget());
        },
      },
    );
    this.tech = new TechModal(() => {
      this.tech.root.hidden = true;
    });
    this.diplomacy = new DiplomacyModal(
      () => {
        this.diplomacy.root.hidden = true;
      },
      {
        hooks: () => this.diplomacyHooks(),
        rng: () => this.rng,
        changed: () => this.refreshHud(),
        showTile: (tx, ty) => {
          soundEngine.playUiClick();
          this.diplomacy.root.hidden = true;
          this.following = false;
          this.camera = { x: tx + 0.5, y: ty + 0.5, zoom: Math.max(this.camera.zoom, Math.min(MAX_ZOOM, this.fitZoom * 3)) };
          this.clampCamera();
          this.syncHud();
        },
        foundCity: () => {
          this.diplomacy.root.hidden = true;
          this.selectTab("civilizations");
          this.activePower = "found_city";
          this.syncToolbar();
        },
      },
    );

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
        if (!this.active()) return;
        this.hoverTile = tile;
        if (this.activePower === "inspect") {
          this.inspectAt(tile);
        } else if (this.activePower !== "move_camera") {
          // One application per press; continuous powers repeat while held.
          this.painting = true;
          this.paintCooldown = PAINT_FIRST_REPEAT;
          this.applyAt(tile);
        }
      },
      onDrag: (tile) => {
        if (tile) this.hoverTile = tile;
      },
      onPanDelta: (dx, dy) => {
        if (!this.active()) return;
        this.following = false;
        this.camera.x -= dx / this.camera.zoom;
        this.camera.y -= dy / this.camera.zoom;
        this.clampCamera();
      },
      onRelease: () => {
        this.painting = false;
      },
      onWheel: (delta) => {
        if (!this.active()) return;
        const factor = delta > 0 ? 1 / 1.12 : 1.12;
        this.camera.zoom = Math.max(this.minZoom(), Math.min(MAX_ZOOM, this.camera.zoom * factor));
      },
    });

    this.syncHud();
    this.syncToolbar();
  }

  /** The hooks the diplomacy rules use for chronicle, sound, particles and settlers. */
  private diplomacyHooks(): DiplomacyHooks {
    const world = this.world;
    return {
      claimTerritory,
      spawnCitizen: (w, kingdom, x, y, rng) => spawnUnit(w, kingdom.race, x, y, rng, kingdom.id),
      pushEvent: pushWorldEvent,
      emitParticle: (x, y, vx, vy, color, size, life) => spawnParticle(world, x, y, vx, vy, color, size, life),
      onSound: (kind) => {
        soundEngine.playCue({ kind: kind === "war" ? "war" : kind === "build" ? "build" : "peace" });
      },
    };
  }

  // ------------------------------------------------------------ screens ---

  private showTitle(): void {
    void this.saveWorld();
    this.playing = false;
    this.paused = false;
    this.painting = false;
    this.following = false;
    this.releaseInputs();
    this.pause.hide();
    this.creator.close();
    this.tech.root.hidden = true;
    this.diplomacy.root.hidden = true;
    this.closeInspector();
    this.hud.root.hidden = true;
    this.toolbar.root.hidden = true;
    const hud = createHudSnapshot(this.world, null);
    this.title.show(
      this.resumable,
      this.resumable ? { year: hud.year, population: hud.population, kingdoms: hud.kingdomCount } : null,
    );
  }

  private enterPlay(): void {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    this.bootWorldFresh = false;
    this.playing = true;
    this.paused = false;
    this.resumable = true;
    this.saveAccum = 0;
    this.releaseInputs();
    this.title.root.hidden = true;
    this.hud.root.hidden = false;
    this.toolbar.root.hidden = false;
    this.refreshHud();
  }

  private startWorld(world: WorldState): void {
    this.world = world;
    this.rng = createRng(world.seed ^ 0x2026);
    this.closeInspector();
    this.tech.root.hidden = true;
    this.diplomacy.root.hidden = true;
    this.creator.close();
    this.fitCamera();
    this.enterPlay();
    // A new world replaces the saved one at once, not 45 seconds later.
    void this.saveWorld();
  }

  /** The creator covers everything; the title hides beneath it so focus stays inside. */
  private openCreator(): void {
    soundEngine.playUiClick();
    this.painting = false;
    this.releaseInputs();
    this.title.root.hidden = true;
    this.hud.root.hidden = true;
    this.toolbar.root.hidden = true;
    this.tech.root.hidden = true;
    this.diplomacy.root.hidden = true;
    this.closeInspector();
    this.creator.open();
  }

  /** Back from the creator: to the running world, or to the title before one was chosen. */
  private closeCreator(): void {
    soundEngine.playUiClick();
    this.creator.close();
    if (this.playing) {
      this.hud.root.hidden = false;
      this.toolbar.root.hidden = false;
    } else {
      this.title.root.hidden = false;
    }
  }

  private openPause(): void {
    if (!this.playing) return;
    soundEngine.playUiClick();
    this.paused = true;
    this.painting = false;
    this.releaseInputs();
    this.pause.open(this.world);
  }

  private resume(): void {
    soundEngine.playUiClick();
    this.paused = false;
    this.pause.hide();
  }

  private openTech(): void {
    soundEngine.playUiClick();
    this.diplomacy.root.hidden = true;
    this.tech.update(this.world);
    this.tech.open();
  }

  private openDiplomacy(): void {
    soundEngine.playUiClick();
    this.tech.root.hidden = true;
    this.diplomacy.open();
    this.refreshHud();
  }

  /** Esc closes the topmost dialog first, then toggles the pause menu. */
  private escape(): void {
    if (this.diplomacy.isOpen) this.diplomacy.root.hidden = true;
    else if (this.tech.isOpen) this.tech.root.hidden = true;
    else if (this.inspector.isOpen) this.closeInspector();
    else if (this.paused) this.resume();
    else this.openPause();
  }

  // ------------------------------------------------------------ actions ---

  private selectTab(tab: TabId): void {
    soundEngine.playUiClick();
    this.activeTab = tab;
    // A tab switch arms its first power, as the toolbar shows it highlighted.
    const first = POWERS.find((power) => power.tab === tab);
    if (first) {
      this.activePower = first.id;
      if (first.defaultBrush) this.brushSize = first.defaultBrush;
    }
    this.syncToolbar();
  }

  private toggleBorders(): void {
    soundEngine.playUiClick();
    this.showBorders = !this.showBorders;
    this.syncHud();
  }

  private toggleMute(): void {
    this.muted = !this.muted;
    soundEngine.setMuted(this.muted);
    if (!this.muted) soundEngine.playUiClick();
    this.syncHud();
  }

  private cycleWeather(): void {
    const next = cycleGlobalWeather(this.world, pushWorldEvent);
    if (next.state === "stormy") soundEngine.playCue({ kind: "lightning" });
    else if (next.state === "rainy") soundEngine.playCue({ kind: "splash" });
    else soundEngine.playUiClick();
    this.refreshHud();
  }

  private fitCamera(): void {
    // Centre on the world first, so an unmeasured canvas still shows the middle of it.
    this.following = false;
    this.camera = { x: this.world.width * 0.5, y: this.world.height * 0.5, zoom: this.fitZoom };
    const rect = this.renderer?.canvas.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;
    const fit = Math.min(rect.width / this.world.width, rect.height / this.world.height) * 1.04;
    // Large maps may need a wider view than the classic zoom-out to fit.
    this.fitZoom = Math.max(1, Math.min(20, fit));
    this.camera = { x: this.world.width * 0.5, y: this.world.height * 0.5, zoom: this.fitZoom };
  }

  /** The zoom-out limit: the classic one, or whatever shows the whole map in this window. */
  private minZoom(): number {
    const rect = this.renderer?.canvas.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return MIN_ZOOM;
    const fit = Math.min(rect.width / this.world.width, rect.height / this.world.height) * 0.96;
    return Math.max(1, Math.min(MIN_ZOOM, fit));
  }

  private zoomBy(factor: number): void {
    if (!this.active()) return;
    this.camera.zoom = Math.max(this.minZoom(), Math.min(MAX_ZOOM, this.camera.zoom * factor));
    this.syncHud();
  }

  /** The zoom shown on the map control: 1.0× is the whole-world view. */
  private zoomLabel(): string {
    return `${(this.camera.zoom / this.fitZoom).toFixed(1)}×`;
  }

  private inspectAt(tile: TilePoint): void {
    soundEngine.playUiClick();
    const unit = findUnitAt(this.world, tile.tx + 0.5, tile.ty + 0.5);
    const building = unit ? undefined : this.world.buildings.find((b) => b.tx === tile.tx && b.ty === tile.ty);
    const kingdomId = this.world.tiles[tile.ty * this.world.width + tile.tx]?.kingdomId ?? 0;
    const kingdom = unit || building ? undefined : this.world.kingdoms.find((k) => k.id === kingdomId);
    this.following = false;
    if (unit) this.inspected = { kind: "unit", id: unit.id };
    else if (building) this.inspected = { kind: "building", id: building.id };
    else if (kingdom) this.inspected = { kind: "kingdom", id: kingdom.id };
    else this.inspected = null;
    this.inspector.update(this.world, this.inspectTarget());
  }

  private closeInspector(): void {
    this.inspected = null;
    this.following = false;
    this.inspector.root.hidden = true;
  }

  private applyAt(tile: TilePoint): void {
    const def = POWER_MAP[this.activePower];
    const radius = def?.usesBrush ? this.brushSize : 1;
    applyPower(this.world, this.activePower, tile.tx, tile.ty, radius, this.rng, (cue) =>
      soundEngine.playCue(cue),
    );
  }

  /** The live object under inspection, or null once it is gone. */
  private inspectTarget(): InspectTarget | null {
    const sel = this.inspected;
    if (!sel) return null;
    if (sel.kind === "unit") {
      const unit = this.world.units.find((u) => u.id === sel.id);
      return unit ? { kind: "unit", unit } : null;
    }
    if (sel.kind === "building") {
      const building = this.world.buildings.find((b) => b.id === sel.id);
      return building ? { kind: "building", building } : null;
    }
    const kingdom = this.world.kingdoms.find((k) => k.id === sel.id);
    return kingdom ? { kind: "kingdom", kingdom } : null;
  }

  private inspectedUnitId(): number | null {
    return this.inspected?.kind === "unit" ? this.inspected.id : null;
  }

  private syncHud(): void {
    this.hud.update(createHudSnapshot(this.world, this.inspectedUnitId()), {
      speed: this.speed,
      showBorders: this.showBorders,
      showClouds: this.showClouds,
      showEmotes: this.showEmotes,
      muted: this.muted,
      zoomLabel: this.zoomLabel(),
    });
    this.toolbar.update(this.activeTab, this.activePower, this.brushSize);
  }

  private syncToolbar(): void {
    this.toolbar.update(this.activeTab, this.activePower, this.brushSize);
  }

  private refreshHud(): void {
    const snapshot = createHudSnapshot(this.world, this.inspectedUnitId());
    this.hud.update(snapshot, {
      speed: this.speed,
      showBorders: this.showBorders,
      showClouds: this.showClouds,
      showEmotes: this.showEmotes,
      muted: this.muted,
      zoomLabel: this.zoomLabel(),
    });
    this.syncToolbar();
    if (this.inspector.isOpen) {
      const target = this.inspectTarget();
      if (!target) this.inspected = null;
      this.inspector.update(this.world, target);
    }
    if (this.tech.isOpen) this.tech.update(this.world);
    if (this.diplomacy.isOpen) this.diplomacy.update(this.world, snapshot.diplomacy);
  }

  // ------------------------------------------------------------- runtime ---

  private resize(host: HTMLElement): void {
    this.renderer?.resize(host.clientWidth, host.clientHeight, window.devicePixelRatio || 1);
  }

  private releaseInputs(): void {
    this.keys.clear();
    this.painting = false;
  }

  private keyDown(event: KeyboardEvent): void {
    // The creator has fields of its own; only Esc belongs to the game there.
    if (this.creator.isOpen) {
      if (event.code === "Escape") {
        event.preventDefault();
        this.closeCreator();
      }
      return;
    }
    const target = event.target as HTMLElement | null;
    if (target && /^(INPUT|SELECT|TEXTAREA)$/.test(target.tagName)) return;
    // Space and Enter are game keys: a button left focused by a click (even a
    // hidden title button) must not fire again on them.
    if ((event.code === "Space" || event.code === "Enter") && document.activeElement instanceof HTMLButtonElement) {
      event.preventDefault();
      document.activeElement.blur();
    }
    if (!this.playing) {
      if (event.code === "Enter" || event.code === "Space") {
        event.preventDefault();
        this.title.primary();
      }
      return;
    }
    if (event.code === "Escape" || event.code === "KeyP") {
      event.preventDefault();
      this.escape();
      return;
    }
    if (this.paused) return;
    this.keys.add(event.code);
    switch (event.code) {
      case "Space":
        event.preventDefault();
        this.speed = this.speed === 0 ? 1 : 0;
        this.syncHud();
        return;
      case "KeyG":
        this.cycleWeather();
        return;
      case "KeyT":
        if (this.tech.isOpen) this.tech.root.hidden = true;
        else this.openTech();
        return;
      case "KeyM":
        this.toggleMute();
        return;
      case "KeyB":
        this.toggleBorders();
        return;
      case "Digit0":
      case "Numpad0":
        this.fitCamera();
        return;
    }
    const digit = /^Digit([1-9])$/.exec(event.code);
    if (digit && Number(digit[1]) <= TABS.length) this.selectTab(TABS[Number(digit[1]) - 1].id);
  }

  private stepCamera(dt: number): void {
    if (!this.active()) return;
    const panning =
      this.keys.has("KeyW") || this.keys.has("KeyA") || this.keys.has("KeyS") || this.keys.has("KeyD") ||
      this.keys.has("ArrowUp") || this.keys.has("ArrowDown") || this.keys.has("ArrowLeft") || this.keys.has("ArrowRight");
    if (panning) this.following = false;
    const followed = this.inspectedUnitId();
    if (this.following && followed !== null) {
      const unit = this.world.units.find((u) => u.id === followed && u.koTimer <= 0);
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
    if (this.keys.has("KeyE") || this.keys.has("Equal") || this.keys.has("NumpadAdd")) {
      this.camera.zoom = Math.min(MAX_ZOOM, this.camera.zoom * (1 + dt * 2.2));
    }
    if (this.keys.has("KeyQ") || this.keys.has("Minus") || this.keys.has("NumpadSubtract")) {
      this.camera.zoom = Math.max(this.minZoom(), this.camera.zoom * (1 - dt * 2.2));
    }
    this.clampCamera();
  }

  /** Continuous powers repeat at the pointer while the button stays down. */
  private stepPainting(dt: number): void {
    if (!this.painting || !this.active() || !this.hoverTile) return;
    if (!POWER_MAP[this.activePower]?.continuous) return;
    this.paintCooldown -= dt;
    if (this.paintCooldown > 0) return;
    this.paintCooldown = PAINT_REPEAT;
    this.applyAt(this.hoverTile);
  }

  private clampCamera(): void {
    this.camera.x = Math.max(-8, Math.min(this.world.width + 8, this.camera.x));
    this.camera.y = Math.max(-8, Math.min(this.world.height + 8, this.camera.y));
  }

  private stepSimulation(dt: number): void {
    if (!this.active()) return;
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
      hoverTile: this.active() ? this.hoverTile : null,
      brushRadius: def?.usesBrush ? this.brushSize : 1,
      showBrush:
        this.active() &&
        this.activePower !== "move_camera" &&
        this.activePower !== "inspect",
      inspectedUnitId: this.inspectedUnitId(),
    });
  }
}
