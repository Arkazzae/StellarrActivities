/**
 * Iron Bastion entry point: boot the session, build the interface, start the
 * Zorza renderer and drive the engine frame by frame.
 *
 * The loop keeps the original's rhythm — simulation step, one renderer
 * frame, meter writes every tick, HUD chrome only when a snapshot signature
 * moves — and wraps it in the Stellarr session: locale picks the language,
 * `progress` carries the district checkpoint between visits.
 */

import { BATTLE_TEXTS } from "./game/battleText.ts";
import { SoundEngine } from "./game/audio.ts";
import { createEmptyInput, GameEngine } from "./game/engine.ts";
import { DISTRICTS } from "./game/maps.ts";
import type { DockCommand } from "./game/parts.ts";
import {
  ALL_FACTIONS,
  DEFAULT_CUSTOMIZATION,
  TANK_CLASSES,
  TANK_EMBLEM_SPECS,
  TANK_PAINT_SPECS,
  type Difficulty,
  type DockOrder,
  type Faction,
  type GamePhase,
  type HudSnapshot,
  type HumanInput,
  type MatchMode,
  type RunSnapshot,
  type TankClassId,
  type TankCustomization,
  type UnitTank,
  type WeatherType,
  VIEW_HEIGHT,
  VIEW_WIDTH,
} from "./game/types.ts";
import { ArenaRenderer } from "./render/renderer.ts";
import { MatchNet } from "./net/match.ts";
import { sessionTransport, type LobbyPlayer, type LockstepFrame, type MatchStart, type Transport } from "./net/transport.ts";
import { packSnapshot, unpackSnapshot } from "./net/snapshot.ts";
import type { ActivityState } from "@stellarr/sdk";

import { connectSession, loadProgress, saveProgress } from "./stellarr/session.ts";
import {
  applyCheckpoint,
  parseCheckpoint,
  serializeCheckpoint,
  type Checkpoint,
} from "./stellarr/save.ts";
import { Hud } from "./ui/hud.ts";
import { HangarModal, type DockView } from "./ui/hangar.ts";
import { InputController } from "./ui/input.ts";
import { StatusModal } from "./ui/status.ts";
import { MenuScreen, type MenuState } from "./ui/menu.ts";
import { el } from "./ui/dom.ts";
import { getLang, setLang, localeFromBrowser, T, type Lang } from "./ui/i18n.ts";

const BEST_SCORE_KEY = "iron_bastion_best_score_v3";
const CUSTOM_KEY = "iron_bastion_custom_v1";

function readStoredCustomization(): TankCustomization {
  try {
    const raw = window.localStorage.getItem(CUSTOM_KEY);
    if (!raw) return { ...DEFAULT_CUSTOMIZATION };
    const parsed = JSON.parse(raw) as Partial<TankCustomization>;
    return {
      paint: parsed.paint && parsed.paint in TANK_PAINT_SPECS ? parsed.paint : DEFAULT_CUSTOMIZATION.paint,
      emblem:
        parsed.emblem && parsed.emblem in TANK_EMBLEM_SPECS ? parsed.emblem : DEFAULT_CUSTOMIZATION.emblem,
    };
  } catch {
    return { ...DEFAULT_CUSTOMIZATION };
  }
}

function writeStoredCustomization(cust: TankCustomization): void {
  try {
    window.localStorage.setItem(CUSTOM_KEY, JSON.stringify(cust));
  } catch {
    // Storage can be unavailable; the run simply forgets the paint job.
  }
}

function readStoredBestScore(): number {
  try {
    const raw = window.localStorage.getItem(BEST_SCORE_KEY);
    const parsed = raw ? Number(raw) : 0;
    return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed) : 0;
  } catch {
    return 0;
  }
}

function writeStoredBestScore(score: number): void {
  try {
    window.localStorage.setItem(BEST_SCORE_KEY, String(Math.round(score)));
  } catch {
    // Same grace as above.
  }
}

function phaseToBodyState(phase: GamePhase): string {
  if (phase === "sector_clear" || phase === "victory") return "gameover";
  return phase;
}

export class Game {
  static readonly SETTINGS_KEY = "iron_bastion_settings_v1";
  private engine!: GameEngine;
  private renderer!: ArenaRenderer;
  private hud!: Hud;
  private menu!: MenuScreen;
  private hangar!: HangarModal;
  private status!: StatusModal;
  private input!: InputController;
  private readonly sound = new SoundEngine();

  private muted = false;
  private hangarOpen = false;
  private difficulty: Difficulty = "standard";
  private tankClass: TankClassId = "assault";
  private customization: TankCustomization = readStoredCustomization();
  private checkpoint: Checkpoint | null = null;
  private transport: Transport | null = null;
  private matchNet: MatchNet | null = null;

  private netMode: MatchMode = "solo";
  private weatherSetting: WeatherType = "clear";
  private ownUnitId: number | null = null;
  private ownFaction: Faction | null = null;
  private matchBuilt = false;
  /** Dock orders waiting for the host frame that applies them; the head rides in every input. */
  private dockQueue: DockOrder[] = [];
  private dockSeq = 0;
  /** Taps seen by the render loop since the last control frame took them. */
  private pendingTaps = { fire: false, dash: false, sonar: false };
  /** What the open dock last showed, so a busy world redraws it only on a real change. */
  private dockSignature = "";
  private defeatShown = false;
  private lobbyRoster: LobbyPlayer[] = [];
  private lastPhase: GamePhase | null = null;

  private app!: HTMLElement;
  private menuRoot!: HTMLElement;
  private hangarRoot!: HTMLElement;
  private statusRoot!: HTMLElement;
  private canvasWrap!: HTMLElement;
  private worldCanvas!: HTMLCanvasElement;

  async boot(root: HTMLElement): Promise<void> {
    const session = await connectSession();
    const applyLocale = (locale: string): void => {
      const lang: Lang = locale.toLowerCase().startsWith("pl") ? "pl" : "en";
      setLang(lang);
      if (this.engine) this.engine.texts = BATTLE_TEXTS[lang];
      this.menu?.refresh();
      this.hangar?.refreshLang();
      this.status?.refreshLang();
      this.hud?.invalidate();
      this.worldCanvas?.setAttribute("aria-label", T().menu.canvasLabel);
    };
    applyLocale(session?.context.locale ?? localeFromBrowser());
    // Dev/test hook: ?lang=en|pl overrides the handshake locale.
    const langParam = new URLSearchParams(window.location.search).get("lang");
    if (langParam === "en" || langParam === "pl") setLang(langParam);
    session?.locale.subscribe(applyLocale);

    // Stored settings win over the handshake on boot: language and sound.
    const settings = this.readSettings();
    if (settings.lang) setLang(settings.lang);
    if (settings.muted) {
      this.muted = true;
      this.sound.setMuted(true);
    }
    if (settings.weather) this.weatherSetting = settings.weather;
    if (settings.tankClass) this.tankClass = settings.tankClass;

    this.checkpoint = parseCheckpoint(await loadProgress());
    const bestScore = Math.max(readStoredBestScore(), this.checkpoint?.bestScore ?? 0);

    this.buildDom(root);

    this.transport = session ? sessionTransport(session) : null;
    if (this.transport) {
      this.matchNet = new MatchNet(this.transport, {
        ownFrame: () => this.ownFrame(),
        onLobby: (players) => {
          this.lobbyRoster = players;
          this.menu?.refresh();
        },
        onStart: (start) => this.beginMatch(start),
        onFrame: (frame) => this.applyFrame(frame),
        onSnapshot: (blob) => void this.applySnapshotBlob(blob),
        hostSnapshot: () => this.buildSnapshotBlob(),
      });
      this.matchNet.join(this.netMode, this.lobbyPrefs());
    }
    this.menu = new MenuScreen(
      this.menuRoot,
      {
        onStart: () => this.handleStartGame(),
        onContinue: () => this.handleContinue(),
        onSelectDifficulty: (difficulty) => {
          this.difficulty = difficulty;
          this.menu?.refresh();
        },
        onSelectClass: (cls) => {
          this.tankClass = cls;
          this.writeSettings({ tankClass: cls });
          this.menu?.refresh();
        },
        onSetWeather: (weather) => {
          this.weatherSetting = weather;
          this.writeSettings({ weather });
          this.menu?.refresh();
        },
        onSelectMode: (mode) => this.handleSelectMode(mode),
        onSetLang: (lang) => this.applyLang(lang),
        onToggleMute: () => this.handleToggleMute(),
        onSetFaction: (faction) => this.handleSetLobbyFaction(faction),
        onToggleReady: () => this.handleToggleLobbyReady(),
        onHostStart: () => this.handleHostStart(),
      },
      () => this.menuState(),
    );
    this.renderer = await ArenaRenderer.create({
      world: this.worldCanvas,
      overlay: this.overlayCanvas,
    });

    this.engine = new GameEngine({
      bestScore,
      locale: getLang(),
      callbacks: { onAudio: (ev) => this.sound.play(ev) },
    });
    const paramClass = new URLSearchParams(window.location.search).get("class") as TankClassId | null;
    if (paramClass && paramClass in TANK_CLASSES) {
      this.tankClass = paramClass;
    }

    this.hud = new Hud(this.hudRoot, {
      onToggleHangar: () => this.handleToggleHangar(),
      onCycleAllyTactic: () => this.handleCycleAllyTactic(),
      onToggleMute: () => this.handleToggleMute(),
      onTogglePause: () => this.handleTogglePause(),
      onRestart: () => this.handleRestart(),
    });
    this.hangar = new HangarModal(this.hangarRoot, {
      onClose: () => this.handleCloseHangar(),
      onCommand: (cmd) => this.handleDockCommand(cmd),
      onModifyTank: (next) => this.handleModifyInBase(next),
    });
    this.status = new StatusModal(this.statusRoot, {
      onResume: () => this.handleResume(),
      onNextSector: () => this.handleNextSector(),
      onRestart: () => this.handleRestart(),
      onReturnTitle: () => this.handleReturnTitle(),
    });
    this.input = new InputController({
      getEngine: () => this.engine,
      isHangarOpen: () => this.hangarOpen,
      canvasRect: () => this.worldCanvas.getBoundingClientRect(),
      onStart: () => this.handleStartGame(),
      onToggleMute: () => this.handleToggleMute(),
      onTogglePause: () => this.handleTogglePause(),
      onToggleHangar: () => this.handleToggleHangar(),
      onCloseHangar: () => this.handleCloseHangar(),
      onCycleAllyTactic: () => this.handleCycleAllyTactic(),
      onRestart: () => this.handleRestart(),
      onNextSector: () => this.handleNextSector(),
    });
    this.input.attach();

    const resize = () => {
      const stage = this.stageEl;
      const availW = stage.clientWidth - 16;
      const availH = stage.clientHeight - 48;
      const scale = Math.max(0.1, Math.min(availW / VIEW_WIDTH, availH / VIEW_HEIGHT));
      const cssW = VIEW_WIDTH * scale;
      const cssH = VIEW_HEIGHT * scale;
      this.canvasWrap.style.width = `${cssW}px`;
      this.canvasWrap.style.height = `${cssH}px`;
      this.renderer.resize(cssW, cssH, Math.min(2, window.devicePixelRatio || 1));
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(this.stageEl);
    window.addEventListener("resize", resize);

    document.body.dataset.state = "title";
    this.startLoop();
  }

  private overlayCanvas!: HTMLCanvasElement;
  private hudRoot!: HTMLElement;
  private stageEl!: HTMLElement;

  private buildDom(root: HTMLElement): void {
    this.app = el("div", { class: "ib-app" });
    this.hudRoot = el("div", { class: "ib-hud-root" });
    this.stageEl = el("div", { class: "ib-stage" });
    this.canvasWrap = el("div", { class: "ib-canvas-wrap" });
    this.worldCanvas = el("canvas", {
      class: "ib-world",
      width: VIEW_WIDTH,
      height: VIEW_HEIGHT,
      tabindex: 0,
      dataset: { testid: "game-canvas" },
      "aria-label": T().menu.canvasLabel,
    });
    this.overlayCanvas = el("canvas", { class: "ib-overlay", "aria-hidden": "true" });
    this.canvasWrap.append(this.worldCanvas, this.overlayCanvas);
    this.stageEl.append(this.canvasWrap);
    this.menuRoot = el("div", { class: "ib-menu-root" });
    this.hangarRoot = el("div", { class: "ib-hangar-root" });
    this.statusRoot = el("div", { class: "ib-status-root" });
    this.app.append(this.hudRoot, this.stageEl, this.menuRoot, this.hangarRoot, this.statusRoot);
    root.append(this.app);
  }

  private startLoop(): void {
    let lastTime = performance.now();
    let hudAccum = 0;
    let lastSignature = "";

    const frame = (now: number) => {
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;

      if (this.matchNet && this.matchNet.started) {
        // The world never waits for the dock here: every peer, host included,
        // steps only from the host's numbered frames.
        const inp = this.input.state;
        this.pendingTaps.fire ||= inp.fireJustPressed;
        this.pendingTaps.dash ||= inp.dashJustPressed;
        this.pendingTaps.sonar ||= inp.sonarJustPressed;
        this.matchNet.pump(rawDt);
        this.watchNetDock();
      } else if (!this.hangarOpen) {
        this.engine.step(rawDt, this.input.state);
      }
      this.input.state.fireJustPressed = false;
      this.input.state.dashJustPressed = false;
      this.input.state.sonarJustPressed = false;

      this.renderer.render(this.engine, this.input.state, {
        dockLabel: T().dock.here,
        dockAwayLabel: T().dock.away,
      });
      this.hud.tickBars(this.engine.player);

      const phase = this.engine.phase;
      if (phase !== this.lastPhase) {
        this.lastPhase = phase;
        document.body.dataset.state = phaseToBodyState(phase);
        this.menuRoot.classList.toggle("ib-hidden", phase !== "title");
        this.hudRoot.classList.toggle("ib-hidden-hud", phase === "title");
        if (phase === "title") {
          this.hangar.hide();
          this.hangarOpen = false;
          this.status.hide();
        } else if (phase === "playing") {
          this.status.hide();
        } else {
          this.syncStatus();
        }
        // A network match never writes over the solo checkpoint.
        if ((phase === "sector_clear" || phase === "victory" || phase === "gameover") && !this.isNetMatch()) {
          void this.saveCheckpoint(phase);
        }
        this.hud.invalidate();
      }

      if (
        this.netMode === "ffa" &&
        this.ownFaction &&
        this.engine.bases[this.ownFaction].destroyed &&
        this.engine.phase === "playing" &&
        !this.defeatShown
      ) {
        this.defeatShown = true;
        this.status.show(
          "gameover",
          { reason: "ally_hq" } as RunSnapshot,
          this.engine.factionScores[this.ownFaction],
          "",
        );
      }

      if (phase === "playing" || phase === "paused") {
        hudAccum += Math.min(rawDt, 0.05);
        const snap = this.engine.getHudSnapshot();
        this.mergeOwnSnapshot(snap);
        if (snap.bestScore > readStoredBestScore()) {
          writeStoredBestScore(snap.bestScore);
        }
        const signature = `${snap.phase}|${snap.score}|${snap.scrap}|${snap.hp}|${snap.maxHp}|${snap.shieldHp}|${snap.frame}|${snap.bannerText ?? ""}|${Math.ceil(snap.playerRespawnTimer * 5)}|${getLang()}|${this.muted ? 1 : 0}|${this.hangarOpen ? 1 : 0}`;
        if (signature !== lastSignature && hudAccum >= 0.08) {
          lastSignature = signature;
          hudAccum = 0;
          this.hud.sync(snap, this.muted, this.hangarOpen);
        }
      }

      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  private syncStatus(): void {
    const snap = this.engine.getHudSnapshot();
    const sectorName = T().districts[this.engine.sectorIndex] ?? snap.sectorName;
    this.status.show(this.engine.phase, this.engine.lastRunSnapshot, snap.score, sectorName);
  }

  private async saveCheckpoint(phase: GamePhase): Promise<void> {
    if (!this.engine) return;
    const data = serializeCheckpoint(this.engine);
    if (phase === "sector_clear" || phase === "victory") {
      data.sector = (this.engine.sectorIndex + 1) % DISTRICTS.length;
    }
    this.checkpoint = parseCheckpoint(data);
    await saveProgress(data);
    this.menu?.refresh();
  }

  private clearAllInputs(): void {
    this.input.clearAllInputs();
  }

  private handleStartGame(): void {
    this.leaveNetMatch();
    this.clearAllInputs();
    this.setHangarOpen(false);
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    this.engine.forcedInitialWeather = this.weatherSetting;
    this.engine.weatherLocked = true;
    this.engine.startNewGame(this.difficulty, 0, this.tankClass, this.customization);
    document.body.dataset.state = "playing";
    this.focusCanvas();
  }

  private handleContinue(): void {
    const cp = this.checkpoint;
    if (!cp) return;
    this.leaveNetMatch();
    this.clearAllInputs();
    this.setHangarOpen(false);
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    this.engine.forcedInitialWeather = this.weatherSetting;
    this.engine.weatherLocked = true;
    this.engine.startNewGame(cp.difficulty, cp.sector, cp.tankClass, cp.customization);
    applyCheckpoint(this.engine, cp);
    this.engine.bannerText = this.engine.texts.startBanner(this.engine.sectorIndex, this.engine.selectedClass);
    this.engine.bannerTimer = 2.6;
    document.body.dataset.state = "playing";
    this.focusCanvas();
  }

  private handleResume(): void {
    this.clearAllInputs();
    this.setHangarOpen(false);
    this.engine.setPhase("playing");
    document.body.dataset.state = "playing";
    this.focusCanvas();
  }

  private handleNextSector(): void {
    // A district change in a match would run on this peer alone: leave instead.
    if (this.isNetMatch()) {
      this.handleReturnTitle();
      return;
    }
    this.clearAllInputs();
    this.setHangarOpen(false);
    this.engine.advanceNextSector();
    document.body.dataset.state = "playing";
    this.focusCanvas();
  }

  private handleRestart(): void {
    if (this.isNetMatch()) {
      this.handleReturnTitle();
      return;
    }
    this.clearAllInputs();
    this.setHangarOpen(false);
    this.engine.startNewGame(
      this.engine.difficulty,
      0,
      this.engine.selectedClass,
      this.engine.customization,
    );
    document.body.dataset.state = "playing";
    this.focusCanvas();
  }

  private handleReturnTitle(): void {
    this.leaveNetMatch();
    this.clearAllInputs();
    this.setHangarOpen(false);
    this.engine.loadSector(0, false);
    this.engine.setPhase("title");
    document.body.dataset.state = "title";
    this.menuRoot.classList.remove("ib-hidden");
    this.hudRoot.classList.add("ib-hidden-hud");
    this.status.hide();
    this.menu?.refresh();
  }

  private handleTogglePause(): void {
    if (this.hangarOpen) {
      this.setHangarOpen(false);
      this.focusCanvas();
      return;
    }
    // A network match never pauses: one frozen peer would fall out of lockstep.
    if (this.isNetMatch()) return;
    if (this.engine.phase === "playing" || this.engine.phase === "paused") {
      this.clearAllInputs();
      this.engine.togglePause();
      document.body.dataset.state = phaseToBodyState(this.engine.phase);
    }
  }

  private handleToggleMute(): void {
    this.muted = !this.muted;
    this.sound.setMuted(this.muted);
    this.writeSettings({ muted: this.muted });
    this.menu?.refresh();
    this.hud.invalidate();
  }

  private handleToggleHangar(): void {
    if (this.engine.phase !== "playing") return;
    if (this.hangarOpen) {
      this.setHangarOpen(false);
      this.clearAllInputs();
      this.focusCanvas();
      return;
    }
    const docked = this.isNetMatch()
      ? this.ownCrewDocked()
      : this.engine.isPlayerInBaseZone() && this.engine.player.respawnTimer <= 0;
    if (!docked) {
      this.engine.bannerText = T().hud.returnToBase;
      this.engine.bannerTimer = 1.8;
      return;
    }
    this.clearAllInputs();
    this.setHangarOpen(true);
  }

  private handleCloseHangar(): void {
    this.setHangarOpen(false);
    this.clearAllInputs();
    this.focusCanvas();
  }

  private setHangarOpen(open: boolean): void {
    this.hangarOpen = open;
    if (open) {
      const view = this.dockView();
      if (!view) {
        this.hangarOpen = false;
        return;
      }
      this.dockSignature = dockSignatureOf(view);
      this.hangar.show(view);
    } else {
      this.hangar.hide();
    }
    this.hud.invalidate();
  }

  /**
   * What the dock shows: in solo the player's tank and the Alliance purse; in
   * a network match this client's own crew and its side's shared purse.
   */
  private dockView(): DockView | null {
    const e = this.engine;
    if (this.isNetMatch()) {
      const u = this.ownUnit();
      if (!u?.crew) return null;
      return {
        workshop: u.crew.workshop,
        blueprints: e.blueprints[u.faction],
        scrap: Math.round(e.scrapOf(u.faction)),
        tankClass: "assault",
        hp: u.hp,
        maxHp: u.maxHp,
        baseMaxHp: e.crewBaseMaxHp(),
        customization: { ...DEFAULT_CUSTOMIZATION, paint: u.paint ?? DEFAULT_CUSTOMIZATION.paint },
        inBaseZone: this.ownCrewDocked(),
        canPaint: false,
      };
    }
    const p = e.player;
    const cls = TANK_CLASSES[p.tankClass];
    return {
      workshop: e.workshop,
      blueprints: e.blueprints.blue,
      scrap: Math.round(e.scrap),
      tankClass: p.tankClass,
      hp: p.hp,
      maxHp: p.maxHp,
      baseMaxHp: e.difficulty === "veteran" ? cls.veteranMaxHp : cls.maxHp,
      customization: e.customization,
      inBaseZone: e.isPlayerInBaseZone() && p.respawnTimer <= 0,
    };
  }

  private handleDockCommand(cmd: DockCommand): void {
    if (this.isNetMatch()) {
      // The order rides in this client's input until a host frame spends it;
      // the shared purse and the workshop change on every peer on that frame.
      const crew = this.ownUnit()?.crew;
      if (!crew) return;
      const key = JSON.stringify(cmd);
      if (this.dockQueue.some((order) => JSON.stringify(order.cmd) === key)) return;
      const last = this.dockQueue[this.dockQueue.length - 1]?.seq ?? 0;
      this.dockSeq = Math.max(this.dockSeq, crew.dockSeq, last) + 1;
      this.dockQueue.push({ seq: this.dockSeq, cmd });
      return;
    }
    this.engine.dockCommand(cmd);
    this.refreshDock();
    this.hud.invalidate();
  }

  private handleModifyInBase(next: TankCustomization): void {
    if (this.isNetMatch()) return;
    if (this.engine.modifyTankInBase(next)) {
      this.customization = next;
      writeStoredCustomization(next);
      this.refreshDock();
      this.hud.invalidate();
    }
  }

  /** Redraws the open dock when what it shows has changed. */
  private refreshDock(): void {
    if (!this.hangarOpen) return;
    const view = this.dockView();
    if (!view) return;
    const signature = dockSignatureOf(view);
    if (signature === this.dockSignature) return;
    this.dockSignature = signature;
    this.hangar.update(view);
  }

  /**
   * Network dock upkeep after each render frame: drop orders the host has
   * spent, close the dock when the own tank is knocked out, and redraw it
   * when parts, purse or hull changed under it.
   */
  private watchNetDock(): void {
    const u = this.ownUnit();
    const spent = u?.crew?.dockSeq ?? Number.POSITIVE_INFINITY;
    while (this.dockQueue.length > 0 && this.dockQueue[0].seq <= spent) this.dockQueue.shift();
    if (!this.hangarOpen) return;
    if (!u || u.aiState === "ko") {
      this.setHangarOpen(false);
      return;
    }
    this.refreshDock();
  }

  /** Drops this client out of a network match so the next game, solo or not, starts clean. */
  private leaveNetMatch(): void {
    if (!this.matchNet?.started && !this.matchBuilt) return;
    this.matchNet?.end();
    this.matchBuilt = false;
    this.ownUnitId = null;
    this.engine.focusedUnitId = null;
    this.engine.humanInputs.clear();
    this.dockQueue = [];
    this.pendingTaps = { fire: false, dash: false, sonar: false };
    this.defeatShown = false;
  }

  private isNetMatch(): boolean {
    return !!this.matchNet?.started && this.ownUnitId !== null;
  }

  private ownUnit(): UnitTank | undefined {
    if (this.ownUnitId === null) return undefined;
    return this.engine.units.find((x) => x.id === this.ownUnitId);
  }

  private ownCrewDocked(): boolean {
    const u = this.ownUnit();
    return !!u && u.aiState !== "ko" && this.engine.isUnitInOwnBase(u);
  }

  private handleCycleAllyTactic(): void {
    if (this.engine.phase !== "playing") return;
    // The ally doctrine steers the shared AI; one peer changing it alone would desync.
    if (this.isNetMatch()) return;
    this.engine.cycleAllyTactic();
    this.hud.invalidate();
    this.focusCanvas();
  }

  private lobbyPrefs(): { faction: Faction | null; paint: TankCustomization["paint"]; tankClass: TankClassId } {
    return { faction: this.ownFaction, paint: this.customization.paint, tankClass: this.tankClass };
  }

  private menuState(): MenuState {
    const self = this.lobbyRoster.find((p) => p.peerId === this.matchNet?.selfId);
    return {
      difficulty: this.difficulty,
      weather: this.weatherSetting,
      tankClass: this.tankClass,
      bestScore: Math.max(readStoredBestScore(), this.checkpoint?.bestScore ?? 0),
      continueSector: this.checkpoint ? this.checkpoint.sector : null,
      muted: this.muted,
      lang: getLang(),
      netMode: this.netMode,
      inChamber: this.transport !== null,
      roster: this.lobbyRoster,
      selfId: this.matchNet?.selfId ?? "local",
      isHost: this.matchNet?.host ?? true,
      canStart: this.lobbyRoster.length >= 2 && this.lobbyRoster.every((p) => p.ready),
      ready: self?.ready ?? false,
      faction: this.ownFaction,
    };
  }

  private applyLang(lang: Lang): void {
    setLang(lang);
    if (this.engine) this.engine.texts = BATTLE_TEXTS[lang];
    this.writeSettings({ lang });
    this.menu?.refresh();
    this.hangar?.refreshLang();
    this.status?.refreshLang();
    this.hud?.invalidate();
    this.worldCanvas?.setAttribute("aria-label", T().menu.canvasLabel);
  }

  private readSettings(): { lang?: Lang; muted?: boolean; weather?: WeatherType; tankClass?: TankClassId } {
    try {
      const raw = window.localStorage.getItem(Game.SETTINGS_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw) as {
        lang?: Lang;
        muted?: boolean;
        weather?: WeatherType;
        tankClass?: TankClassId;
      };
      return {
        lang: parsed.lang === "pl" || parsed.lang === "en" ? parsed.lang : undefined,
        muted: parsed.muted === true ? true : undefined,
        weather:
          parsed.weather === "clear" ||
          parsed.weather === "light_rain" ||
          parsed.weather === "dense_fog" ||
          parsed.weather === "storm"
            ? parsed.weather
            : undefined,
        tankClass:
          parsed.tankClass && parsed.tankClass in TANK_CLASSES
            ? (parsed.tankClass as TankClassId)
            : undefined,
      };
    } catch {
      return {};
    }
  }

  private writeSettings(patch: {
    lang?: Lang;
    muted?: boolean;
    weather?: WeatherType;
    tankClass?: TankClassId;
  }): void {
    try {
      const merged = { ...this.readSettings(), ...patch };
      window.localStorage.setItem(Game.SETTINGS_KEY, JSON.stringify(merged));
    } catch {
      // Storage can be unavailable; the session simply forgets.
    }
  }

  private handleSelectMode(mode: MatchMode): void {
    this.netMode = mode;
    this.matchNet?.join(mode, this.lobbyPrefs());
    this.menu?.refresh();
  }

  private handleSetLobbyFaction(faction: Faction | null): void {
    this.ownFaction = faction;
    this.matchNet?.setPrefs(this.lobbyPrefs());
    this.menu?.refresh();
  }

  private handleToggleLobbyReady(): void {
    const ready = !(this.lobbyRoster.find((p) => p.peerId === this.matchNet?.selfId)?.ready ?? false);
    this.matchNet?.setReady(ready);
    this.menu?.refresh();
  }

  private handleHostStart(): void {
    if (!this.matchNet?.host) return;
    this.hostBeginMatch();
  }

  /** The host builds the shared world, assigns units and broadcasts start. */
  private hostBeginMatch(): void {
    const net = this.matchNet;
    if (!net) return;
    const roster = [...net.roster].sort((a, b) => (a.peerId < b.peerId ? -1 : 1));
    const taken: Faction[] = [];
    const players = roster.map((p) => {
      const faction: Faction = this.netMode === "ffa" ? (p.faction ?? this.freeFaction(taken)) : "blue";
      if (!taken.includes(faction)) taken.push(faction);
      return { peerId: p.peerId, faction, unitId: 0, paint: p.paint, tankClass: p.tankClass };
    });
    const start: MatchStart = {
      mode: this.netMode,
      seed: (Math.random() * 0x7fffffff) >>> 0,
      difficulty: this.difficulty,
      weather: this.weatherSetting,
      players,
    };
    const ids = this.engine.buildMatch(start);
    players.forEach((player, i) => {
      player.unitId = ids[i];
    });
    this.matchBuilt = true;
    net.hostStart(start);
  }

  private freeFaction(taken: Faction[]): Faction {
    for (const f of ALL_FACTIONS) {
      if (!taken.includes(f)) return f;
    }
    return "blue";
  }

  /** Every peer rebuilds the same world from the start assignments. */
  private beginMatch(start: MatchStart): void {
    if (!this.matchBuilt) {
      // A peer builds the host's world from the start message alone.
      const ids = this.engine.buildMatch(start);
      if (ids.some((id, i) => id !== start.players[i]?.unitId)) {
        console.warn("[iron-bastion] match build drifted from the host's unit ids");
      }
    }
    this.matchBuilt = true;
    this.dockQueue = [];
    this.dockSeq = 0;
    this.pendingTaps = { fire: false, dash: false, sonar: false };
    this.netMode = start.mode;
    for (const player of start.players) {
      const u = this.engine.units.find((x) => x.id === player.unitId);
      if (u) u.paint = player.paint;
    }
    const mine = start.players.find((p) => p.peerId === this.matchNet?.selfId);
    this.ownUnitId = mine?.unitId ?? null;
    this.ownFaction = mine?.faction ?? null;
    this.engine.focusedUnitId = this.ownUnitId;
    this.defeatShown = false;
    document.body.dataset.state = "playing";
    this.menuRoot.classList.add("ib-hidden");
    this.hudRoot.classList.remove("ib-hidden-hud");
    this.status.hide();
    this.focusCanvas();
  }

  /** Own control frame: view-space aim anchored on the own tank, not the camera. */
  private buildOwnInput(): HumanInput {
    const u =
      this.ownUnitId !== null
        ? this.engine.units.find((x) => x.id === this.ownUnitId)
        : undefined;
    const basisX = u?.x ?? this.engine.player.x;
    const basisY = u?.y ?? this.engine.player.y;
    const inp = this.input.state;
    // Taps wait here until a control frame carries them, then are spent.
    const taps = this.pendingTaps;
    this.pendingTaps = { fire: false, dash: false, sonar: false };
    const dock = this.dockQueue[0];
    if (this.hangarOpen) {
      // Parked in the dock: the tank holds still while the world goes on.
      return {
        up: false,
        down: false,
        left: false,
        right: false,
        fireHeld: false,
        fireJustPressed: false,
        dashJustPressed: false,
        sonarJustPressed: false,
        aimActive: false,
        aimX: basisX,
        aimY: basisY,
        dock,
      };
    }
    return {
      up: inp.up,
      down: inp.down,
      left: inp.left,
      right: inp.right,
      fireHeld: inp.fireHeld,
      fireJustPressed: taps.fire,
      dashJustPressed: taps.dash,
      sonarJustPressed: taps.sonar,
      aimActive: inp.mouseActive,
      aimX: basisX + (inp.mouseViewX - VIEW_WIDTH / 2),
      aimY: basisY + (inp.mouseViewY - VIEW_HEIGHT / 2),
      dock,
    };
  }

  private ownFrame() {
    if (!this.matchNet?.started || this.ownUnitId === null) return null;
    return { unitId: this.ownUnitId, input: this.buildOwnInput() };
  }

  /** One host frame, the same on every peer: inputs and dock orders first, then the step. */
  private applyFrame(frame: LockstepFrame): void {
    this.engine.applyFrameInputs(frame.inputs);
    this.engine.step(frame.dt, createEmptyInput());
  }

  private async buildSnapshotBlob(): Promise<string> {
    const packed = await packSnapshot(this.engine);
    return String(packed.blob ?? "");
  }

  private async applySnapshotBlob(blob: string): Promise<void> {
    await unpackSnapshot(this.engine, { blob } as ActivityState);
  }

  /** In multiplayer the HUD reads this client's own tank, not the idle player. */
  private mergeOwnSnapshot(snap: HudSnapshot): void {
    if (this.ownUnitId === null) return;
    const u = this.engine.units.find((x) => x.id === this.ownUnitId);
    if (!u) return;
    snap.hp = u.hp;
    snap.maxHp = u.maxHp;
    snap.playerRespawnTimer = u.aiState === "ko" ? Math.max(0.2, this.engine.crewRespawnIn(u)) : 0;
    const crew = u.crew;
    if (!crew) {
      snap.shieldHp = 0;
      return;
    }
    const mods = this.engine.crewMods(crew);
    snap.shieldHp = crew.shieldHp;
    snap.scrap = Math.round(this.engine.scrapOf(u.faction));
    snap.frame = crew.workshop.loadout.frame;
    snap.frameTier = mods.frameTier;
    snap.repairAura = mods.repairAura;
  }

  private focusCanvas(): void {
    this.worldCanvas.focus();
  }
}

/** What decides whether the open dock needs a redraw. */
function dockSignatureOf(view: DockView): string {
  return JSON.stringify([
    view.workshop,
    view.blueprints,
    view.scrap,
    view.hp,
    view.maxHp,
    view.inBaseZone,
    view.customization,
  ]);
}

const root = document.getElementById("root");
if (root) void new Game().boot(root);
