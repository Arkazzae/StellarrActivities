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
import {
  ALL_FACTIONS,
  DEFAULT_CUSTOMIZATION,
  TANK_BARREL_SPECS,
  TANK_CHASSIS_SPECS,
  TANK_CLASSES,
  TANK_EMBLEM_SPECS,
  TANK_PAINT_SPECS,
  type Difficulty,
  type EvolutionId,
  type Faction,
  type GamePhase,
  type HudSnapshot,
  type HumanInput,
  type MatchMode,
  type RunSnapshot,
  type TankClassId,
  type TankCustomization,
  type UpgradeKey,
  type WeatherType,
  VIEW_HEIGHT,
  VIEW_WIDTH,
} from "./game/types.ts";
import { ArenaRenderer } from "./render/renderer.ts";
import { FRAME_DT, MatchNet } from "./net/match.ts";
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
import type { AiTactic } from "./game/types.ts";
import { Hud } from "./ui/hud.ts";
import { HangarModal } from "./ui/hangar.ts";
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
      chassis:
        parsed.chassis && parsed.chassis in TANK_CHASSIS_SPECS
          ? parsed.chassis
          : DEFAULT_CUSTOMIZATION.chassis,
      barrel:
        parsed.barrel && parsed.barrel in TANK_BARREL_SPECS ? parsed.barrel : DEFAULT_CUSTOMIZATION.barrel,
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
  private tickAccum = 0;
  private matchBuilt = false;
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
      onBuyUpgrade: (key) => this.handleBuyUpgrade(key),
      onToggleHangar: () => this.handleToggleHangar(),
      onCycleAllyTactic: () => this.handleCycleAllyTactic(),
      onToggleMute: () => this.handleToggleMute(),
      onTogglePause: () => this.handleTogglePause(),
      onRestart: () => this.handleRestart(),
    });
    this.hangar = new HangarModal(this.hangarRoot, {
      onClose: () => this.handleCloseHangar(),
      onEvolve: (id) => this.handleEvolveInBase(id),
      onModifyTank: (next) => this.handleModifyInBase(next),
      onSwapClass: (next) => this.handleSwapClassInBase(next),
      onInstantRepair: () => this.handleInstantRepair(),
      onSetAllyTactic: (tactic) => this.handleSetAllyTactic(tactic),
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
      onBuyUpgrade: (key) => this.handleBuyUpgrade(key),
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
        if (!this.hangarOpen) {
          this.tickAccum += Math.min(rawDt, 0.1);
          while (this.tickAccum >= FRAME_DT) {
            this.tickAccum -= FRAME_DT;
            this.feedOwnInput();
            this.matchNet.pump(FRAME_DT);
            this.engine.step(FRAME_DT, createEmptyInput());
          }
        }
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
        if (phase === "sector_clear" || phase === "victory" || phase === "gameover") {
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
        if (snap.bestScore > readStoredBestScore()) {
          writeStoredBestScore(snap.bestScore);
        }
        const signature = `${snap.phase}|${snap.score}|${snap.scrap}|${snap.hp}|${snap.shieldHp}|${snap.bannerText ?? ""}|${Math.ceil(snap.playerRespawnTimer * 5)}|${getLang()}|${this.muted ? 1 : 0}|${this.hangarOpen ? 1 : 0}`;
        if (signature !== lastSignature && hudAccum >= 0.08) {
          lastSignature = signature;
          hudAccum = 0;
          this.mergeOwnSnapshot(snap);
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
    this.clearAllInputs();
    this.setHangarOpen(false);
    this.engine.advanceNextSector();
    document.body.dataset.state = "playing";
    this.focusCanvas();
  }

  private handleRestart(): void {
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

  private handleBuyUpgrade(key: UpgradeKey): void {
    if (this.engine.buyUpgrade(key)) this.hud.invalidate();
    this.focusCanvas();
  }

  private handleToggleHangar(): void {
    if (this.engine.phase !== "playing") return;
    if (this.hangarOpen) {
      this.setHangarOpen(false);
      this.clearAllInputs();
      this.focusCanvas();
      return;
    }
    if (!this.engine.isPlayerInBaseZone() || this.engine.player.respawnTimer > 0) {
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
      this.hangar.show(this.engine.getHudSnapshot());
    } else {
      this.hangar.hide();
    }
    this.hud.invalidate();
  }

  private handleEvolveInBase(targetId: EvolutionId): void {
    if (this.engine.evolvePlayer(targetId)) {
      this.hangar.show(this.engine.getHudSnapshot());
      this.hud.invalidate();
    }
  }

  private handleModifyInBase(next: TankCustomization): void {
    if (this.engine.modifyTankInBase(next)) {
      this.customization = next;
      writeStoredCustomization(next);
      this.hangar.show(this.engine.getHudSnapshot());
      this.hud.invalidate();
    }
  }

  private handleSwapClassInBase(nextClass: TankClassId): void {
    if (this.engine.swapTankClassInBase(nextClass)) {
      this.tankClass = nextClass;
      this.hangar.show(this.engine.getHudSnapshot());
      this.hud.invalidate();
    }
  }

  private handleInstantRepair(): void {
    if (this.engine.instantBaseRepair()) {
      this.hangar.show(this.engine.getHudSnapshot());
      this.hud.invalidate();
    }
  }

  private handleSetAllyTactic(tactic: AiTactic | null): void {
    this.engine.setAllyTactic(tactic);
    this.hangar.show(this.engine.getHudSnapshot());
    this.hud.invalidate();
  }

  private handleCycleAllyTactic(): void {
    if (this.engine.phase !== "playing") return;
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

  private readSettings(): { lang?: Lang; muted?: boolean; weather?: WeatherType } {
    try {
      const raw = window.localStorage.getItem(Game.SETTINGS_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw) as { lang?: Lang; muted?: boolean; weather?: WeatherType };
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
      };
    } catch {
      return {};
    }
  }

  private writeSettings(patch: { lang?: Lang; muted?: boolean; weather?: WeatherType }): void {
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
    this.matchBuilt = true;
    this.engine.forcedInitialWeather = this.weatherSetting;
    this.engine.weatherLocked = true;
    if (this.netMode === "ffa") this.engine.loadArena();
    else this.engine.startNewGame(this.difficulty, 0, this.tankClass, this.customization);
    this.engine.player.hp = 0;
    this.engine.player.respawnTimer = 0;
    for (const player of players) {
      const unitId = this.engine.addCoopTank(player.faction);
      player.unitId = unitId;
      const u = this.engine.units.find((x) => x.id === unitId);
      if (u) u.paint = player.paint;
    }
    net.hostStart({ mode: this.netMode, seed: 0x51a7f3, players });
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
      this.engine.forcedInitialWeather = this.weatherSetting;
      this.engine.weatherLocked = true;
      if (start.mode === "ffa") this.engine.loadArena();
      else this.engine.startNewGame(this.difficulty, 0, this.tankClass, this.customization);
      this.engine.player.hp = 0;
      this.engine.player.respawnTimer = 0;
    }
    this.matchBuilt = true;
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
    return {
      up: inp.up,
      down: inp.down,
      left: inp.left,
      right: inp.right,
      fireHeld: inp.fireHeld,
      fireJustPressed: inp.fireJustPressed,
      dashJustPressed: inp.dashJustPressed,
      sonarJustPressed: inp.sonarJustPressed,
      aimActive: inp.mouseActive,
      aimX: basisX + (inp.mouseViewX - VIEW_WIDTH / 2),
      aimY: basisY + (inp.mouseViewY - VIEW_HEIGHT / 2),
    };
  }

  private ownFrame() {
    if (!this.matchNet?.started || this.ownUnitId === null) return null;
    return { unitId: this.ownUnitId, input: this.buildOwnInput() };
  }

  private feedOwnInput(): void {
    if (this.ownUnitId === null) return;
    this.engine.humanInputs.set(this.ownUnitId, this.buildOwnInput());
  }

  private applyFrame(frame: LockstepFrame): void {
    for (const item of frame.inputs) {
      if (item.unitId === this.ownUnitId) continue;
      this.engine.humanInputs.set(item.unitId, item.input);
    }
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
    snap.shieldHp = 0;
    snap.playerRespawnTimer = u.aiState === "ko" ? 0.2 : 0;
  }

  private focusCanvas(): void {
    this.worldCanvas.focus();
  }
}

const root = document.getElementById("root");
if (root) void new Game().boot(root);
