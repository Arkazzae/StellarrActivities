// GameController: the imperative orchestration the React App used to do. It owns the farm state,
// the personal simulation (campaign and showcase) or the shared room (voice mode), the scene's
// onTick contract, the DOM harvest pickups and every panel's snapshots. Panels call FarmActions;
// the controller pushes HudSnapshot/EditorSnapshot/… into the views at ≤8 Hz, exactly where the
// old hudTick throttle sat.

import {
  campaignProgress,
  canAffordUpgrade,
  canHarvest,
  changeDroneHat,
  clearFarm,
  createCampaignFarmState,
  createInitialFarmState,
  despawnExtraDrones,
  drainEvents,
  fillFieldWithEntity,
  getCurrentTile,
  getDroneById,
  getNextCampaignUpgrade,
  getPumpkinArea,
  getUpgradeFieldTask,
  getWateringBlock,
  grantDebugResources,
  growAllCrops,
  HARVEST_ITEM,
  harvestTile,
  isPumpkinDryRisk,
  moveDrone,
  plantEntity,
  purchaseUpgrade,
  pumpkinFreshSeconds,
  seedBotanicalShowcase,
  setFarmGridSize,
  setMaxDrones,
  tickFarm,
  tillAllTiles,
  tillTile,
  triggerDroneFlip,
  unlockSandboxMode,
  useItem,
  UPGRADES,
  waterAllTiles,
} from './game/farmEngine.ts';
import { advanceFarmSimulation, createFarmClock } from './game/farmSimulation.ts';
import { CAMPAIGN_STARTER, SCRIPT_PRESETS } from './game/presets.ts';
import { PythonRunner } from './game/pythonRuntime.ts';
import { farmAudio } from './game/sound.ts';
import type {
  Direction,
  DroneActionEvent,
  EntityType,
  FarmMode,
  FarmState,
  GameScreenState,
  HatType,
  Inventory,
  ItemType,
  UpgradeId,
} from './game/types.ts';
import type { FarmScene } from './render/farmScene.ts';
import { farmIcon, RESOURCE_ICONS } from './ui/icons.ts';
import type {
  CampaignSummary,
  DebugView,
  EditorInsets,
  EditorSnapshot,
  EditorView,
  FarmActions,
  GameHudView,
  HudSnapshot,
  PauseView,
  PauseSnapshot,
  TechTreeView,
  TechTreeSnapshot,
  TitleSnapshot,
  TitleView,
  TrialInputs,
} from './ui/types.ts';
import { SharedFarm } from './stellarr/room.ts';
import { type PersonalSave, type PersonalSettings, type Saves } from './stellarr/saves.ts';

const HUD_SYNC_INTERVAL = 0.125;
const DEMO_STEP = 0.85;
const SAVE_INTERVAL = 10;
const LOG_TAIL = 15;
const PICKUP_CAP = 24;
const TIME_SCALES = [1, 2, 4] as const;
const VISIBLE_ITEMS: ItemType[] = ['Hay', 'Wood', 'Carrot', 'Pumpkin', 'Power', 'Cactus', 'Water'];

const SWARM_PRESET = SCRIPT_PRESETS.find(preset => preset.id === 'megafarm_swarm')!;

/** Rate-limit overlapping cues per frame so a 16-drone swarm sounds crisp and musical. */
function playEventAudio(events: DroneActionEvent[]): void {
  let movePlayed = 0;
  let harvestPlayed = 0;
  let plantPlayed = 0;
  let tillPlayed = 0;
  let waterPlayed = 0;
  let spawnPlayed = 0;
  for (const ev of events) {
    if (ev.type === 'move' && movePlayed < 1) {
      farmAudio.playMove();
      movePlayed++;
    } else if (ev.type === 'harvest' && harvestPlayed < 2) {
      farmAudio.playHarvest(Boolean(ev.bonus));
      harvestPlayed++;
    } else if (ev.type === 'plant' && plantPlayed < 1) {
      farmAudio.playPlant();
      plantPlayed++;
    } else if (ev.type === 'till' && tillPlayed < 1) {
      farmAudio.playTill();
      tillPlayed++;
    } else if (ev.type === 'water' && waterPlayed < 1) {
      farmAudio.playWater();
      waterPlayed++;
    } else if (ev.type === 'spawn' && spawnPlayed < 1) {
      farmAudio.playSpawn();
      spawnPlayed++;
    } else if (ev.type === 'flip') {
      farmAudio.playFlip();
    } else if (ev.type === 'upgrade') {
      farmAudio.playUpgrade();
    }
  }
}

function createShowcase10x10Farm(): FarmState {
  const fresh = createInitialFarmState(10);
  unlockSandboxMode(fresh);
  setFarmGridSize(fresh, 10);
  seedBotanicalShowcase(fresh);
  drainEvents(fresh);
  return fresh;
}

interface Pickup {
  id: number;
  el: HTMLElement;
}

/** The panel bundle main.ts wires; every view is persistent and toggled per screen state. */
export interface Views {
  title: TitleView;
  hud: GameHudView;
  editor: EditorView;
  techTree: TechTreeView;
  pause: PauseView;
  debug: DebugView;
}

export interface ControllerOptions {
  workspace: HTMLElement;
  views: Views;
  saves: Saves | null;
  voice: boolean;
  settings: PersonalSettings;
  autostart: boolean;
}

export class GameController implements FarmActions {
  private readonly workspace: HTMLElement;
  private readonly views: Views;
  /** The shared room, attached after construction so its phase callback can reach the controller. */
  private room: SharedFarm | null;
  private readonly saves: Saves | null;
  private readonly voice: boolean;
  private readonly autostart: boolean;
  private farm: FarmState;
  private previewFarm: FarmState;
  private runner: PythonRunner | null = null;
  private farmClock = createFarmClock();

  private screenState: GameScreenState;
  private mode: FarmMode | null;
  private scriptRunning = false;
  private timeScale: number;
  private followDrone: boolean;
  private muted: boolean;
  private titleOrbit: boolean;
  private code: string;
  private logs: string[] = [];
  private errorText: string | null = null;
  private activeLine: number | null = null;
  private manualPlantEntity: EntityType;
  private editorOpen = true;
  private debugOpen: boolean;
  private techTreeOpen = false;
  private dockCollapsed = false;
  private renderStats = { fps: 60, calls: 0, triangles: 0 };
  private prevInventory: Inventory;
  private pickups: Pickup[] = [];
  private pickupId = 0;
  private demoAccum = 0;
  private hudSyncAccum = 0;
  private lastAutosave = performance.now();
  private reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  private scene: FarmScene | null = null;
  private roomPhase: 'lobby' | 'running' = 'lobby';
  private savedPersonal: PersonalSave | null = null;
  private disposed = false;
  private readonly unbinds: (() => void)[] = [];

  constructor(options: ControllerOptions) {
    this.workspace = options.workspace;
    this.views = options.views;
    this.room = null;
    this.saves = options.saves;
    this.voice = options.voice;
    this.autostart = options.autostart;

    this.previewFarm = createShowcase10x10Farm();
    this.farm = this.autostart ? createShowcase10x10Farm() : this.previewFarm;
    this.runner = new PythonRunner(this.farm);
    this.screenState = this.autostart ? 'playing' : 'title';
    this.mode = this.autostart ? 'sandbox' : null;
    this.code = this.autostart ? SWARM_PRESET.code : CAMPAIGN_STARTER.code;
    this.manualPlantEntity = this.autostart ? 'Sunflower' : 'Bush';
    this.debugOpen = this.autostart;
    this.timeScale = options.settings.timeScale;
    this.followDrone = options.settings.followDrone;
    this.muted = options.settings.muted;
    this.titleOrbit = options.settings.titleOrbit;
    this.prevInventory = { ...this.farm.inventory };

    farmAudio.setMuted(this.muted);
    this.applyScreenState(this.screenState);
    this.bindShortcuts();
    this.bindLifecycle();
    if (this.room) {
      this.roomPhase = 'lobby';
    }
  }

  /** main.ts calls this once the scene exists; the onTick contract routes through tick(). */
  bindScene(scene: FarmScene): void {
    this.scene = scene;
    scene.setScreenState(this.screenState);
    scene.setDebugOpen(this.debugOpen && this.sandbox);
    scene.setFollowDrone(this.followDrone);
    this.syncHud();
  }

  /** main.ts attaches the shared room after the controller exists, so the phase callback binds. */
  attachRoom(room: SharedFarm): void {
    this.room = room;
  }

  private get sandbox(): boolean {
    return this.mode === 'sandbox';
  }

  // ======================== FRAME LOOP ========================

  /** The scene's onTick: title demo, personal simulation, shared room, or a static paused farm. */
  tick(dt: number): { farm: FarmState; events: DroneActionEvent[] } {
    if (this.disposed) return { farm: this.farm, events: [] };

    if (this.voice && this.room && this.roomPhase === 'running') {
      const stepped = this.room.step(dt);
      if (stepped.farm) this.farm = stepped.farm;
      if (stepped.events.length > 0) {
        playEventAudio(stepped.events);
        this.spawnPickups(stepped.events);
      }
      this.hudSync(dt);
      return { farm: this.farm, events: stepped.events };
    }

    if (this.screenState === 'title') {
      const farm = this.previewFarm;
      tickFarm(farm, dt);
      this.demoAccum += dt;
      if (this.demoAccum >= DEMO_STEP) {
        this.demoAccum = 0;
        if (canHarvest(farm) && farm.drone.x === 0) {
          harvestTile(farm);
        } else {
          moveDrone(farm, 'North');
          if (farm.drone.y === 0) moveDrone(farm, 'East');
        }
      }
      return { farm, events: drainEvents(farm) };
    }

    if (this.screenState !== 'playing') return { farm: this.farm, events: [] };

    const simDt = dt * this.timeScale;
    const runner = this.scriptRunning ? this.runner : null;
    advanceFarmSimulation(this.farm, this.farmClock, simDt, runner, step => {
      if (step.logs.length > 0) this.logs = [...this.logs.slice(-LOG_TAIL), ...step.logs];
      if (step.status === 'running') return;
      this.scriptRunning = false;
      this.activeLine = step.activeLine;
      if (step.status === 'error') this.errorText = step.error ?? 'Błąd wykonania';
      this.syncHud();
    });

    const events = drainEvents(this.farm);
    if (events.length > 0) {
      playEventAudio(events);
      this.spawnPickups(events);
    }
    this.hudSync(dt);
    return { farm: this.farm, events };
  }

  private hudSync(dt: number): void {
    this.hudSyncAccum += dt;
    if (this.hudSyncAccum < HUD_SYNC_INTERVAL) return;
    this.hudSyncAccum = 0;
    this.activeLine = this.voice && this.room ? this.room.myStatus()?.activeLine ?? null : this.runner?.activeLine ?? null;
    if (this.scene) this.renderStats = this.scene.getRenderStats();
    this.syncHud();
    if (!this.voice) {
      // Wall-clock autosave: a slow frame rate must not stretch the interval.
      const now = performance.now();
      if (now - this.lastAutosave >= SAVE_INTERVAL * 1000 && this.screenState === 'playing') {
        this.lastAutosave = now;
        void this.savePersonal();
      }
    }
  }

  // ======================== PICKUPS ========================

  /** Harvest pickups fly from the crop to its HUD resource icon; one element per item per frame. */
  private spawnPickups(events: DroneActionEvent[]): void {
    if (this.reducedMotion.matches || this.screenState !== 'playing') return;
    const layer = this.views.hud.pickupLayer;
    const incoming = new Map<ItemType, { amount: number; from: { x: number; y: number }; to: { x: number; y: number } }>();
    for (const event of events) {
      if (event.type !== 'harvest' || !event.entity || !event.amount) continue;
      const item = HARVEST_ITEM[event.entity];
      if (!item) continue;
      const previous = incoming.get(item);
      if (previous) {
        previous.amount += event.amount;
        continue;
      }
      const from = this.scene?.cropScreenPosition(event.x, event.y, this.farm.worldSize);
      const icon = document.getElementById(`farm-resource-${item}`)?.firstElementChild;
      if (!from || !icon) continue;
      const rect = icon.getBoundingClientRect();
      incoming.set(item, {
        amount: event.amount,
        from: { x: from.x - 12, y: from.y - 12 },
        to: { x: rect.left + rect.width * 0.5 - 12, y: rect.top + rect.height * 0.5 - 12 },
      });
    }
    for (const [item, pickup] of incoming) {
      if (this.pickups.length >= PICKUP_CAP) {
        const oldest = this.pickups.shift()!;
        oldest.el.remove();
      }
      const el = document.createElement('div');
      el.setAttribute('aria-hidden', 'true');
      el.dataset.harvestPickup = item;
      el.className = 'farm-hud__pickup';
      const img = farmIcon(RESOURCE_ICONS[item], 24);
      const amount = document.createElement('span');
      amount.className = 'farm-hud__pickup-amount';
      amount.textContent = `+${pickup.amount}`;
      el.append(img, amount);
      layer.appendChild(el);
      const { from, to } = pickup;
      const midX = from.x + (to.x - from.x) * 0.38 + 18;
      const midY = from.y + (to.y - from.y) * 0.65 - 28;
      const animation = el.animate([
        { offset: 0, transform: `translate(${from.x}px, ${from.y}px) scale(0.6)`, opacity: 0 },
        { offset: 0.33, transform: `translate(${from.x + (midX - from.x) * 0.66}px, ${from.y + (midY - from.y) * 0.66}px) scale(0.86)`, opacity: 1 },
        { offset: 0.5, transform: `translate(${midX}px, ${midY}px) scale(1)`, opacity: 1 },
        { offset: 0.75, transform: `translate(${midX + (to.x - midX) * 0.5}px, ${midY + (to.y - midY) * 0.5}px) scale(0.77)`, opacity: 1 },
        { offset: 1, transform: `translate(${to.x}px, ${to.y}px) scale(0.54)`, opacity: 0 },
      ], { duration: 660, easing: 'ease-out', fill: 'forwards' });
      const pickupRecord: Pickup = { id: this.pickupId++, el };
      this.pickups.push(pickupRecord);
      animation.onfinish = () => {
        el.remove();
        const index = this.pickups.indexOf(pickupRecord);
        if (index >= 0) this.pickups.splice(index, 1);
      };
    }
  }

  private clearPickups(): void {
    for (const pickup of this.pickups) pickup.el.remove();
    this.pickups.length = 0;
  }

  // ======================== SCREEN STATE ========================

  private applyScreenState(state: GameScreenState): void {
    // Leaving play by any road (Esc, P, the pause button, the menu) writes the campaign down.
    const leavingPlay = this.screenState === 'playing' && state !== 'playing';
    this.screenState = state;
    if (leavingPlay) void this.savePersonal();
    document.body.dataset.state = state;
    this.scene?.setScreenState(state);
    if (state !== 'playing') this.clearPickups();
    this.syncHud();
  }

  // ======================== FARM ACTIONS ========================

  /** Continue the campaign: the one live in this tab, else the saved one, else a fresh 3×3. */
  startCampaign(): void {
    farmAudio.unlock();
    this.blurActive();
    if (this.voice && this.room) {
      // The host decides; the phase callback moves the room into running.
      void this.room.command('start', null);
      return;
    }
    if (this.mode === 'campaign') {
      this.resume();
      return;
    }
    const saved = this.savedPersonal?.farm ? this.savedPersonal : null;
    const fresh = saved ? this.saves!.farmFrom(saved)! : createCampaignFarmState();
    this.beginFarm(fresh, 'campaign', saved?.code ?? CAMPAIGN_STARTER.code);
  }

  /** A fresh 3×3 campaign that replaces the saved one. The menu asks before it calls this. */
  newCampaign(): void {
    farmAudio.unlock();
    this.blurActive();
    this.beginFarm(createCampaignFarmState(), 'campaign', CAMPAIGN_STARTER.code);
    void this.savePersonal();
  }

  startShowcase(): void {
    farmAudio.unlock();
    this.blurActive();
    if (this.voice) return; // The shared room runs the campaign only.
    this.beginFarm(createShowcase10x10Farm(), 'sandbox', SWARM_PRESET.code);
  }

  private beginFarm(fresh: FarmState, mode: FarmMode, code: string, debug = false): void {
    this.farm = fresh;
    this.runner = new PythonRunner(fresh);
    this.scriptRunning = false;
    this.farmClock = createFarmClock();
    this.mode = mode;
    this.code = code;
    this.logs = [];
    this.errorText = null;
    this.activeLine = null;
    this.manualPlantEntity = mode === 'sandbox' ? 'Sunflower' : 'Bush';
    this.editorOpen = true;
    this.debugOpen = debug;
    this.followDrone = false;
    this.timeScale = 1;
    this.techTreeOpen = false;
    this.prevInventory = { ...fresh.inventory };
    this.applyScreenState('playing');
    this.scene?.resetCamera();
    this.scene?.setDebugOpen(debug && this.sandbox);
    this.scene?.setFollowDrone(false);
  }

  resume(): void {
    farmAudio.unlock();
    this.applyScreenState('playing');
  }

  pause(): void {
    this.applyScreenState('paused');
  }

  /** Sandbox debug: the starting 3×3 field, still a sandbox, so the saved campaign stays. */
  resetClassic3x3(): void {
    farmAudio.unlock();
    this.blurActive();
    this.beginFarm(createCampaignFarmState(), 'sandbox', CAMPAIGN_STARTER.code, true);
  }

  goToTitle(): void {
    this.techTreeOpen = false;
    this.applyScreenState('title');
  }

  runScript(): void {
    farmAudio.unlock();
    this.errorText = null;
    this.logs = [];
    if (this.voice && this.room) {
      void this.room.command('run', { code: this.code });
      return;
    }
    this.runner = new PythonRunner(this.farm);
    const res = this.runner.compileAndStart(this.code);
    if (!res.ok) {
      this.errorText = res.error ?? 'Błąd składni';
      this.scriptRunning = false;
      this.syncHud();
      return;
    }
    this.farmClock.actionProgress = 1;
    this.scriptRunning = true;
    this.syncHud();
  }

  stopScript(): void {
    if (this.voice && this.room) {
      void this.room.command('stop', null);
      return;
    }
    this.runner?.stop();
    despawnExtraDrones(this.farm);
    this.scriptRunning = false;
    this.activeLine = null;
    this.syncHud();
  }

  stepScript(): void {
    farmAudio.unlock();
    this.errorText = null;
    if (this.voice) return; // A shared farm steps on the host only.
    if (this.runner?.status !== 'running') {
      this.runner = new PythonRunner(this.farm);
      const compiled = this.runner.compileAndStart(this.code);
      if (!compiled.ok) {
        this.errorText = compiled.error ?? 'Błąd składni';
        this.syncHud();
        return;
      }
    }
    this.scriptRunning = false;
    const step = this.runner.stepUntilAction();
    if (step.logs.length > 0) this.logs = [...this.logs.slice(-LOG_TAIL), ...step.logs];
    if (step.status === 'error') this.errorText = step.error ?? 'Błąd wykonania';
    this.activeLine = step.activeLine;
    this.syncHud();
  }

  setCode(code: string): void {
    this.code = code;
  }

  loadPreset(presetId: string): void {
    this.stopScript();
    const preset = SCRIPT_PRESETS.find(entry => entry.id === presetId);
    if (preset) this.code = preset.code;
    this.errorText = null;
    this.logs = [];
    this.syncHud();
  }

  insertSnippet(text: string): void {
    this.code = `${this.code.trimEnd()}\n\n${text}\n`;
    this.syncHud();
  }

  purchaseUpgrade(id: UpgradeId): void {
    farmAudio.unlock();
    if (this.voice && this.room) {
      void this.room.command('buy', { id });
      return;
    }
    if (purchaseUpgrade(this.farm, id)) {
      this.syncHud();
      void this.savePersonal();
    }
  }

  unlockSandbox(): void {
    farmAudio.unlock();
    if (this.voice) return;
    unlockSandboxMode(this.farm);
    this.syncHud();
  }

  setGridSize(size: number): void {
    farmAudio.unlock();
    if (this.voice) return;
    unlockSandboxMode(this.farm);
    setFarmGridSize(this.farm, size);
    this.scene?.resetCamera();
    this.syncHud();
    void this.savePersonal();
  }

  seedShowcase(): void {
    farmAudio.unlock();
    if (this.voice) return;
    unlockSandboxMode(this.farm);
    seedBotanicalShowcase(this.farm);
    this.techTreeOpen = false;
    this.syncHud();
  }

  setTimeScale(scale: number): void {
    this.timeScale = scale;
    this.syncHud();
  }

  cycleTimeScale(): void {
    const index = TIME_SCALES.indexOf(this.timeScale as (typeof TIME_SCALES)[number]);
    this.timeScale = TIME_SCALES[(index + 1) % TIME_SCALES.length];
    this.syncHud();
  }

  setMaxDrones(limit: number): void {
    farmAudio.unlock();
    if (this.voice) return;
    setMaxDrones(this.farm, limit);
    this.syncHud();
  }

  launchSwarm(limit?: number): void {
    farmAudio.unlock();
    if (this.voice) return;
    unlockSandboxMode(this.farm);
    setMaxDrones(this.farm, limit ?? Math.max(this.farm.maxDrones, 8));
    this.code = SWARM_PRESET.code;
    this.errorText = null;
    this.logs = [];
    this.runner?.stop();
    this.runner = new PythonRunner(this.farm);
    const res = this.runner.compileAndStart(SWARM_PRESET.code);
    if (res.ok) {
      this.farmClock.actionProgress = 1;
      this.scriptRunning = true;
    } else {
      this.errorText = res.error ?? 'Błąd składni';
    }
    this.syncHud();
  }

  changeHat(hat: HatType): void {
    farmAudio.unlock();
    if (this.voice) return;
    this.farm.unlockedHats[hat] = true;
    for (const drone of this.farm.drones) changeDroneHat(this.farm, hat, drone.id);
    this.syncHud();
  }

  doFlip(): void {
    farmAudio.unlock();
    if (this.voice) return;
    for (const drone of this.farm.drones) triggerDroneFlip(this.farm, drone.id);
    this.syncHud();
  }

  manualMove(dir: Direction): void {
    farmAudio.unlock();
    if (this.voice && this.room) {
      void this.room.command('action', { type: 'move', dir });
      return;
    }
    moveDrone(this.farm, dir, this.myDroneId());
    this.syncHud();
  }

  manualHarvest(): void {
    farmAudio.unlock();
    if (this.voice && this.room) {
      void this.room.command('action', { type: 'harvest' });
      return;
    }
    harvestTile(this.farm, this.myDroneId());
    this.syncHud();
  }

  manualTill(): void {
    farmAudio.unlock();
    if (this.voice && this.room) {
      void this.room.command('action', { type: 'till' });
      return;
    }
    tillTile(this.farm, this.myDroneId());
    this.syncHud();
  }

  manualPlant(entity: EntityType): void {
    farmAudio.unlock();
    if (this.voice && this.room) {
      void this.room.command('action', { type: 'plant', entity });
      return;
    }
    plantEntity(this.farm, entity, this.myDroneId());
    this.syncHud();
  }

  manualWater(): void {
    farmAudio.unlock();
    if (this.voice && this.room) {
      void this.room.command('action', { type: 'water' });
      return;
    }
    useItem(this.farm, 'Water', this.myDroneId());
    this.syncHud();
  }

  toggleTurbo(): void {
    if (this.voice) return;
    this.farm.turboEnabled = !this.farm.turboEnabled;
    this.syncHud();
  }

  toggleFollowDrone(): void {
    this.followDrone = !this.followDrone;
    this.scene?.setFollowDrone(this.followDrone);
    this.syncHud();
  }

  toggleMute(): void {
    this.muted = !this.muted;
    farmAudio.setMuted(this.muted);
    void this.savePersonal();
    this.syncHud();
  }

  toggleTitleOrbit(): void {
    this.titleOrbit = !this.titleOrbit;
    this.scene?.setTitleOrbit(this.titleOrbit);
    void this.savePersonal();
    this.syncHud();
  }

  setDebugOpen(open: boolean): void {
    this.debugOpen = open;
    this.scene?.setDebugOpen(open && this.sandbox);
    this.syncHud();
  }

  setTechTreeOpen(open: boolean): void {
    this.techTreeOpen = open;
    this.syncHud();
  }

  setEditorOpen(open: boolean): void {
    this.editorOpen = open;
    if (!open) requestAnimationFrame(() => document.getElementById('toggle-code-editor')?.focus());
    this.syncHud();
  }

  setManualPlantEntity(entity: EntityType | null): void {
    if (entity !== null) this.manualPlantEntity = entity;
    this.syncHud();
  }

  toggleDock(): void {
    this.dockCollapsed = !this.dockCollapsed;
    this.syncHud();
  }

  resetCamera(): void {
    this.scene?.resetCamera();
  }

  // Debug tools (sandbox only).
  growAll(): void {
    farmAudio.unlock();
    growAllCrops(this.farm);
    this.syncHud();
  }

  waterAll(): void {
    farmAudio.unlock();
    waterAllTiles(this.farm);
    this.syncHud();
  }

  tillAll(): void {
    farmAudio.unlock();
    tillAllTiles(this.farm);
    this.syncHud();
  }

  clearField(): void {
    farmAudio.unlock();
    clearFarm(this.farm);
    this.syncHud();
  }

  fillEntity(entity: EntityType): void {
    farmAudio.unlock();
    unlockSandboxMode(this.farm);
    fillFieldWithEntity(this.farm, entity);
    this.syncHud();
  }

  grantResources(): void {
    farmAudio.unlock();
    grantDebugResources(this.farm, 1000);
    this.syncHud();
  }

  /** This player's drone: the primary in personal mode, the seat's drone in the shared room. */
  private myDroneId(): number {
    return this.voice && this.room ? this.room.myDroneId() ?? 0 : getDroneById(this.farm).id;
  }

  // ======================== ROOM WIRING ========================

  /** The shared room's phase callback: a running room takes the controller into playing. */
  onRoomPhase(phase: 'lobby' | 'running', _worldSize: number): void {
    this.roomPhase = phase;
    if (phase === 'running') {
      this.mode = 'campaign';
      const seat = this.room?.mySeat();
      this.code = (seat && this.room ? this.room.scriptFor(seat) : null) ?? CAMPAIGN_STARTER.code;
      this.logs = [];
      this.errorText = null;
      this.activeLine = null;
      this.scriptRunning = false;
      this.editorOpen = true;
      this.prevInventory = { ...this.farm.inventory };
      this.applyScreenState('playing');
      this.scene?.resetCamera();
    } else {
      this.applyScreenState('title');
    }
  }

  // ======================== SNAPSHOTS ========================

  private syncHud(): void {
    if (this.disposed) return;
    const farm = this.farm;
    const gained: Partial<Record<ItemType, number>> = {};
    for (const item of VISIBLE_ITEMS) {
      const current = Math.round(farm.inventory[item]);
      const previous = Math.round(this.prevInventory[item] ?? 0);
      if (current > previous) gained[item] = current - previous;
      this.prevInventory[item] = current;
    }
    const nextUpgrade = this.sandbox ? undefined : getNextCampaignUpgrade(farm);
    const tile = getCurrentTile(farm);
    const moisture = Math.round(tile.water * 100);
    const freshSeconds = pumpkinFreshSeconds(farm, tile);
    const pumpkinArea = getPumpkinArea(farm, tile);
    const cropHint = tile.entity === 'Wilted_Pumpkin' ? 'Zwiędła dynia · podlej i posadź ponownie'
      : freshSeconds !== undefined
        ? `${pumpkinArea > 1 ? `Połączona dynia · ${pumpkinArea} pól` : 'Dynia gotowa'} · ${freshSeconds} s do zwiędnięcia`
        : (tile.entity === 'Pumpkin' || this.manualPlantEntity === 'Pumpkin') && isPumpkinDryRisk(tile)
          ? `Ryzyko suszy · wilgotność ${moisture}%`
          : null;

    const hud: HudSnapshot = {
      screenState: this.screenState,
      mode: this.sandbox ? 'sandbox' : 'campaign',
      inventory: farm.inventory,
      gained,
      objective: nextUpgrade
        ? { id: nextUpgrade.id, name: nextUpgrade.name, affordable: canAffordUpgrade(farm, nextUpgrade.id) }
        : null,
      cropHint,
      dronePos: { x: getDroneById(farm, this.myDroneId()).x, y: getDroneById(farm, this.myDroneId()).y },
      water: { current: farm.inventory.Water, capacity: farm.waterCapacity },
      power: farm.inventory.Power,
      elapsedSeconds: farm.elapsedSeconds,
      totalHarvested: farm.totalHarvested,
      mergedPumpkinHarvests: farm.mergedPumpkinHarvests,
      wiltedPumpkins: farm.wiltedPumpkins,
      renderStats: this.renderStats,
      timeScale: this.timeScale,
      turboEnabled: farm.turboEnabled,
      followDrone: this.followDrone,
      muted: this.muted,
      drones: farm.drones.length,
      maxDrones: farm.maxDrones,
      unlockedEntities: farm.unlockedEntities,
      affordableUpgrades: UPGRADES.filter(upgrade => canAffordUpgrade(farm, upgrade.id)).length,
      manualPlantEntity: this.manualPlantEntity,
      dockCollapsed: this.dockCollapsed,
      editorOpen: this.editorOpen,
      debugOpen: this.debugOpen,
      tileMoisture: tile.water,
      waterRegenAccum: farm.waterRegenAccum,
      waterRegenRate: farm.waterRegenRate,
      fieldTask: nextUpgrade ? getUpgradeFieldTask(farm, nextUpgrade.id) ?? null : null,
      wateringBlock: getWateringBlock(farm, tile),
      voice: this.voice,
    };
    this.views.hud.render(hud);

    const status = this.voice && this.room ? this.room.myStatus() : null;
    const editor: EditorSnapshot = {
      code: this.code,
      isRunning: this.voice ? status?.status === 'running' : this.scriptRunning,
      activeLine: this.activeLine,
      errorText: this.errorText,
      logs: this.voice ? status?.logs ?? [] : this.logs,
      status: this.errorText !== null
        ? 'error'
        : (this.voice ? status?.status === 'running' : this.scriptRunning) ? 'running' : 'ready',
    };
    this.views.editor.render(editor);

    const techTree: TechTreeSnapshot = {
      purchased: farm.purchasedUpgrades,
      inventory: farm.inventory,
      unlockedEntities: farm.unlockedEntities,
      campaignNext: nextUpgrade?.id ?? null,
      mode: this.sandbox ? 'sandbox' : 'campaign',
      worldSize: farm.worldSize,
      mergedPumpkinHarvests: farm.mergedPumpkinHarvests,
      waterCapacity: farm.waterCapacity,
    };
    this.views.techTree.render(techTree);

    const pause: PauseSnapshot = {
      totalHarvested: farm.totalHarvested,
      worldSize: farm.worldSize,
      elapsedSeconds: farm.elapsedSeconds,
      mode: this.sandbox ? 'sandbox' : 'campaign',
    };
    this.views.pause.render(pause);

    const title: TitleSnapshot = {
      session: this.mode ? { mode: this.mode, worldSize: farm.worldSize } : null,
      campaign: this.campaignSummary(),
      muted: this.muted,
      titleOrbit: this.titleOrbit,
    };
    this.views.title.render(title);

    if (this.debugOpen && this.sandbox) {
      this.views.debug.render({
        worldSize: farm.worldSize,
        speedLevel: farm.speedLevel,
        turboEnabled: farm.turboEnabled,
        turboActions: farm.turboActions,
        maxDrones: farm.maxDrones,
        drones: farm.drones.length,
        timeScale: this.timeScale,
        waterCapacity: farm.waterCapacity,
        waterRegenRate: farm.waterRegenRate,
        inventory: farm.inventory,
        renderStats: this.renderStats,
        activeLine: this.activeLine,
        droneHat: getDroneById(farm, this.myDroneId()).hat,
      });
    }
    this.applyViewVisibility();
  }

  /** The campaign the menu offers to continue: the live one in this tab, else the saved one. */
  private campaignSummary(): CampaignSummary | null {
    if (this.mode === 'campaign') {
      return { worldSize: this.farm.worldSize, elapsedSeconds: this.farm.elapsedSeconds, ...campaignProgress(this.farm.purchasedUpgrades) };
    }
    const saved = this.savedPersonal?.farm;
    if (!saved) return null;
    const purchased: Record<string, boolean> = {};
    for (const id of saved.up) purchased[id] = true;
    return { worldSize: saved.w, elapsedSeconds: saved.s.elapsed, ...campaignProgress(purchased) };
  }

  /** Persistent panels toggle per screen state, exactly where React mounted them conditionally. */
  private applyViewVisibility(): void {
    const state = this.screenState;
    this.views.title.root.hidden = state !== 'title';
    this.views.hud.root.hidden = state !== 'playing';
    this.views.editor.root.hidden = state !== 'playing' || !this.editorOpen;
    this.views.techTree.root.hidden = state !== 'playing' || !this.techTreeOpen;
    this.views.debug.root.hidden = state !== 'playing' || !this.debugOpen || !this.sandbox;
    this.views.pause.root.hidden = state !== 'paused';
  }

  /** Fresh trial inputs for the editor's Próba tab: a cloned farm, the code and the unlocks. */
  trialInputs(): TrialInputs {
    return {
      farm: structuredClone(this.farm),
      playerCode: this.code,
      unlockedEntities: this.farm.unlockedEntities,
    };
  }

  /** The farm the scene renders right now (personal sim or the newest room snapshot). */
  currentFarm(): FarmState {
    return this.farm;
  }

  // ======================== INSETS & LIFECYCLE ========================

  handleEditorInsets(insets: EditorInsets): void {
    this.workspace.style.setProperty('--editor-right', `${insets.right}px`);
    this.workspace.style.setProperty('--editor-bottom', `${insets.bottom}px`);
    this.workspace.dataset.editorMaximized = String(insets.maximized);
    this.scene?.setEditorInsets(insets.right, insets.bottom);
  }

  private blurActive(): void {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }

  private bindShortcuts(): void {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.defaultPrevented) return;
      const tag = (event.target as HTMLElement | null)?.tagName;
      const isEditingText = tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'SELECT';
      if (this.screenState === 'title') return;

      if (event.key === 'Escape') {
        event.preventDefault();
        if (this.techTreeOpen) {
          this.setTechTreeOpen(false);
        } else if (this.screenState === 'playing') {
          this.applyScreenState('paused');
        } else if (this.screenState === 'paused') {
          this.applyScreenState('playing');
        }
        return;
      }
      if (isEditingText) return;

      if (event.key === 'p' || event.key === 'P') {
        event.preventDefault();
        this.applyScreenState(this.screenState === 'playing' ? 'paused' : this.screenState === 'paused' ? 'playing' : this.screenState);
      } else if (event.key === 'm' || event.key === 'M') {
        event.preventDefault();
        this.toggleMute();
      } else if (event.key === 'e' || event.key === 'E') {
        event.preventDefault();
        this.setEditorOpen(!this.editorOpen);
      } else if (this.sandbox && (event.key === 'd' || event.key === 'D')) {
        event.preventDefault();
        this.setDebugOpen(!this.debugOpen);
      } else if (event.key === 'u' || event.key === 'U') {
        event.preventDefault();
        this.setTechTreeOpen(!this.techTreeOpen);
      } else if (event.key === 'h' || event.key === 'H') {
        event.preventDefault();
        this.toggleDock();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    this.unbinds.push(() => window.removeEventListener('keydown', onKeyDown));
  }

  private bindLifecycle(): void {
    const onHide = (): void => {
      if (document.visibilityState === 'hidden' && !this.voice) void this.savePersonal();
    };
    document.addEventListener('visibilitychange', onHide);
    this.unbinds.push(() => document.removeEventListener('visibilitychange', onHide));
  }

  // ======================== SAVES ========================

  applySave(save: PersonalSave | null): void {
    this.savedPersonal = save;
    if (!save) return;
    this.muted = save.settings.muted;
    this.titleOrbit = save.settings.titleOrbit;
    this.timeScale = save.settings.timeScale;
    this.followDrone = save.settings.followDrone;
    farmAudio.setMuted(this.muted);
    this.scene?.setTitleOrbit(this.titleOrbit);
    this.scene?.setFollowDrone(this.followDrone);
    this.syncHud();
  }

  private async savePersonal(): Promise<void> {
    if (!this.saves) return;
    // The shared room owns the farm; personal saves keep the campaign and the settings only.
    const keepFarm = !this.voice && this.mode === 'campaign' ? this.saves.farmSave(this.farm)
      : this.savedPersonal?.farm ?? null;
    const save: PersonalSave = {
      version: 1,
      farm: keepFarm,
      code: !this.voice && this.mode === 'campaign' ? this.code : this.savedPersonal?.code ?? null,
      settings: {
        muted: this.muted,
        titleOrbit: this.titleOrbit,
        timeScale: this.timeScale,
        followDrone: this.followDrone,
      },
    };
    // The next continue, sandbox autosave or menu summary reads this copy, never the boot one.
    this.savedPersonal = save;
    await this.saves.save(save);
  }

  dispose(): void {
    this.disposed = true;
    for (const unbind of this.unbinds) unbind();
    this.unbinds.length = 0;
    this.clearPickups();
    this.room?.dispose();
  }
}