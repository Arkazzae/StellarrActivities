// GameController: the imperative orchestration the React App used to do. It owns the farm state,
// the simulation (campaign and showcase, in every launch mode), the archipelago of a voice room
// (island cards, the shared order, visits), the scene's onTick contract, the DOM harvest pickups
// and every panel's snapshots. Panels call FarmActions;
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
import { farmIcon, ITEM_LABELS_PL, RESOURCE_ICONS } from './ui/icons.ts';
import type {
  ArchipelagoSnapshot,
  ArchipelagoView,
  CampaignSummary,
  DebugView,
  EditorInsets,
  EditorSnapshot,
  EditorView,
  FarmActions,
  GameHudView,
  HudSnapshot,
  IsletTag,
  PauseView,
  PauseSnapshot,
  TechTreeView,
  TechTreeSnapshot,
  TitleSnapshot,
  TitleView,
  TrialInputs,
} from './ui/types.ts';
import { Archipelago, type ArchipelagoSession } from './stellarr/archipelago.ts';
import { encodeFarm } from './stellarr/codec.ts';
import { canReroll, orderProgress, remaining, type Amounts } from './stellarr/orders.ts';
import { type CoopSave, type PersonalSave, type PersonalSettings, type Saves } from './stellarr/saves.ts';

const HUD_SYNC_INTERVAL = 0.125;
const DEMO_STEP = 0.85;
const SAVE_INTERVAL = 10;
const LOG_TAIL = 15;
const PICKUP_CAP = 24;
const TIME_SCALES = [1, 2, 4] as const;
const VISIBLE_ITEMS: ItemType[] = ['Hay', 'Wood', 'Carrot', 'Pumpkin', 'Power', 'Cactus', 'Water'];
const OUTBOUND_EVENT_CAP = 240;
const CLAIMED_KEPT = 40;
const NOTICE_MS = 5000;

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
  archipelago: ArchipelagoView;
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
  private savedPersonal: PersonalSave | null = null;
  /** Order ids already paid out and crops owed to the campaign; both ride the personal save. */
  private coop: CoopSave = { claimed: [], pending: {} };
  // The archipelago (voice room only).
  private archipelago: Archipelago | null = null;
  private archipelagoOpen = false;
  /** Own drone events waiting for the next stream to visitors. */
  private outboundEvents: DroneActionEvent[] = [];
  private editorOpenBeforeVisit = true;
  private notice: { text: string; until: number } | null = null;
  private editorInsets: EditorInsets = { right: 0, bottom: 0, maximized: false };
  private islets: { id: string; name: string; size: number; me: boolean }[] = [];
  private appliedInsets = '';
  private disposed = false;
  private readonly unbinds: (() => void)[] = [];

  constructor(options: ControllerOptions) {
    this.workspace = options.workspace;
    this.views = options.views;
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
  }

  /** main.ts calls this once the scene exists; the onTick contract routes through tick(). */
  bindScene(scene: FarmScene): void {
    this.scene = scene;
    scene.setScreenState(this.screenState);
    scene.setDebugOpen(this.debugOpen && this.sandbox);
    scene.setFollowDrone(this.followDrone);
    this.appliedInsets = '';
    this.syncHud();
  }

  /** In a voice room every player farms their own island; the archipelago shares the rest. */
  connectArchipelago(session: ArchipelagoSession): void {
    this.archipelago = new Archipelago(session, {
      card: () => {
        const mode = this.screenState === 'title' || !this.mode ? 'menu' : this.mode;
        return {
          mode,
          size: this.farm.worldSize,
          step: mode === 'campaign' ? campaignProgress(this.farm.purchasedUpgrades).step : 0,
          harvested: Math.round(this.farm.totalHarvested),
          running: this.scriptRunning,
        };
      },
      snapshot: () => {
        const snapshot = encodeFarm(this.farm);
        snapshot.ev = this.outboundEvents.splice(0, this.outboundEvents.length);
        return snapshot;
      },
      payout: (done, items) => this.receivePayout(done.n, done.id, items),
      claimed: id => this.coop.claimed.includes(id),
      changed: () => this.syncHud(),
      visitEnded: name => {
        this.restoreAfterVisit();
        this.showNotice(`${name} zamyka swoją wyspę. Wracasz do siebie.`);
      },
    });
    this.syncHud();
  }

  private get sandbox(): boolean {
    return this.mode === 'sandbox';
  }

  // ======================== FRAME LOOP ========================

  /** The scene's onTick: the own island (title demo, simulation or a paused farm), then the
      archipelago's turn, which may hand the scene a visited island instead. */
  tick(dt: number): { farm: FarmState; events: DroneActionEvent[] } {
    if (this.disposed) return { farm: this.farm, events: [] };
    const own = this.tickOwn(dt);
    const archipelago = this.archipelago;
    if (!archipelago) return own;

    if (archipelago.hasVisitors && own.events.length > 0 && this.screenState !== 'title') {
      this.outboundEvents.push(...own.events);
      if (this.outboundEvents.length > OUTBOUND_EVENT_CAP) {
        this.outboundEvents.splice(0, this.outboundEvents.length - OUTBOUND_EVENT_CAP);
      }
    }
    archipelago.pump(performance.now());
    if (this.notice && performance.now() > this.notice.until) {
      this.notice = null;
      this.syncHud();
    }
    this.placeIslets();
    if (archipelago.visiting && this.screenState !== 'title') {
      const visit = archipelago.visitFrame();
      if (visit) {
        if (visit.events.length > 0) playEventAudio(visit.events);
        return visit;
      }
    }
    return own;
  }

  /** The neighbours float around whichever island is on screen: everyone else's open island,
      and this player's own one while they are away visiting. */
  private syncIslets(): void {
    const archipelago = this.archipelago;
    if (!archipelago) return;
    const centre = this.visitingIsland ? archipelago.visiting : archipelago.me;
    this.islets = archipelago.islands()
      .filter(island => island.id !== centre && island.connected
        && (island.card?.mode === 'campaign' || island.card?.mode === 'sandbox'))
      .map(island => ({ id: island.id, name: island.name, size: island.card!.size, me: island.me }));
    this.scene?.setIslets(this.islets);
  }

  private placeIslets(): void {
    if (!this.scene || this.screenState !== 'playing') return;
    const info = new Map(this.islets.map(islet => [islet.id, islet]));
    const tags: IsletTag[] = [];
    for (const point of this.scene.isletScreenPositions()) {
      const islet = info.get(point.id);
      if (islet) tags.push({ ...islet, x: point.x, y: point.y });
    }
    this.views.hud.placeIslets(tags);
  }

  private get visitingIsland(): boolean {
    return Boolean(this.archipelago?.visiting) && this.screenState !== 'title';
  }

  private tickOwn(dt: number): { farm: FarmState; events: DroneActionEvent[] } {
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
    if (events.length > 0 && !this.visitingIsland) {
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
    this.activeLine = this.runner?.activeLine ?? null;
    if (this.scene) this.renderStats = this.scene.getRenderStats();
    this.syncHud();
    // Wall-clock autosave: a slow frame rate must not stretch the interval.
    const now = performance.now();
    if (now - this.lastAutosave >= SAVE_INTERVAL * 1000 && this.screenState === 'playing') {
      this.lastAutosave = now;
      void this.savePersonal();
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
    if (state === 'title' && this.archipelago?.visiting) {
      this.archipelago.visit(null);
      this.editorOpen = this.editorOpenBeforeVisit;
    }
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
    this.applyPendingPayout();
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
    this.runner?.stop();
    despawnExtraDrones(this.farm);
    this.scriptRunning = false;
    this.activeLine = null;
    this.syncHud();
  }

  stepScript(): void {
    farmAudio.unlock();
    this.errorText = null;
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
    if (purchaseUpgrade(this.farm, id)) {
      this.syncHud();
      void this.savePersonal();
    }
  }

  unlockSandbox(): void {
    farmAudio.unlock();
    unlockSandboxMode(this.farm);
    this.syncHud();
  }

  setGridSize(size: number): void {
    farmAudio.unlock();
    unlockSandboxMode(this.farm);
    setFarmGridSize(this.farm, size);
    this.scene?.resetCamera();
    this.syncHud();
    void this.savePersonal();
  }

  seedShowcase(): void {
    farmAudio.unlock();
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
    setMaxDrones(this.farm, limit);
    this.syncHud();
  }

  launchSwarm(limit?: number): void {
    farmAudio.unlock();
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
    this.farm.unlockedHats[hat] = true;
    for (const drone of this.farm.drones) changeDroneHat(this.farm, hat, drone.id);
    this.syncHud();
  }

  doFlip(): void {
    farmAudio.unlock();
    for (const drone of this.farm.drones) triggerDroneFlip(this.farm, drone.id);
    this.syncHud();
  }

  manualMove(dir: Direction): void {
    farmAudio.unlock();
    moveDrone(this.farm, dir, this.myDroneId());
    this.syncHud();
  }

  manualHarvest(): void {
    farmAudio.unlock();
    harvestTile(this.farm, this.myDroneId());
    this.syncHud();
  }

  manualTill(): void {
    farmAudio.unlock();
    tillTile(this.farm, this.myDroneId());
    this.syncHud();
  }

  manualPlant(entity: EntityType): void {
    farmAudio.unlock();
    plantEntity(this.farm, entity, this.myDroneId());
    this.syncHud();
  }

  manualWater(): void {
    farmAudio.unlock();
    useItem(this.farm, 'Water', this.myDroneId());
    this.syncHud();
  }

  toggleTurbo(): void {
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

  /** The drone the manual controls move: the farm's primary drone. */
  private myDroneId(): number {
    return getDroneById(this.farm).id;
  }

  // ======================== ARCHIPELAGO ========================

  setArchipelagoOpen(open: boolean): void {
    this.archipelagoOpen = open && this.archipelago !== null;
    if (this.archipelagoOpen) this.techTreeOpen = false;
    this.syncHud();
  }

  /** Looks at another player's island. The own farm keeps running in this tab meanwhile. */
  visitIsland(id: string): void {
    const archipelago = this.archipelago;
    if (!archipelago || this.screenState === 'title' || id === archipelago.me) return;
    if (!archipelago.visiting) this.editorOpenBeforeVisit = this.editorOpen;
    archipelago.visit(id);
    this.editorOpen = false;
    this.techTreeOpen = false;
    this.archipelagoOpen = false;
    this.clearPickups();
    this.scene?.resetCamera();
    this.syncHud();
  }

  returnHome(): void {
    this.archipelago?.visit(null);
    this.restoreAfterVisit();
  }

  private restoreAfterVisit(): void {
    this.editorOpen = this.editorOpenBeforeVisit;
    this.scene?.resetCamera();
    this.syncHud();
  }

  /** Gives the order as much of an item as the island has and the order still needs. The crops
      leave the farm first and whatever the order did not take comes back. */
  async deliverToOrder(item: ItemType): Promise<void> {
    const archipelago = this.archipelago;
    const order = archipelago?.book().order ?? null;
    if (!archipelago || !order || this.mode !== 'campaign') return;
    const farm = this.farm;
    const amount = Math.min(Math.floor(farm.inventory[item]), remaining(order, item));
    if (amount <= 0) return;
    farm.inventory[item] -= amount;
    this.syncHud();
    const accepted = await archipelago.deliver(item, amount);
    const refund = amount - accepted;
    if (refund > 0) {
      // The campaign may have been swapped for the sandbox meanwhile: then the crops wait for it.
      if (farm === this.farm && this.mode === 'campaign') farm.inventory[item] += refund;
      else this.coop.pending[item] = (this.coop.pending[item] ?? 0) + refund;
    }
    if (accepted > 0) {
      this.prevInventory[item] = Math.round(this.farm.inventory[item]);
      this.showNotice(`Do zlecenia idzie ${accepted} × ${ITEM_LABELS_PL[item].toLowerCase()}.`);
    }
    this.syncHud();
    void this.savePersonal();
  }

  rerollOrder(): void {
    void this.archipelago?.reroll();
  }

  /** A completed order pays out into the campaign, or waits in the save until the campaign is open. */
  private receivePayout(n: number, id: string, items: Amounts): void {
    this.coop.claimed = [...this.coop.claimed, id].slice(-CLAIMED_KEPT);
    const entries = Object.entries(items).filter(([, amount]) => amount > 0) as [ItemType, number][];
    if (entries.length > 0) {
      if (this.mode === 'campaign') {
        for (const [item, amount] of entries) this.farm.inventory[item] += amount;
      } else {
        for (const [item, amount] of entries) this.coop.pending[item] = (this.coop.pending[item] ?? 0) + amount;
      }
      const list = entries.map(([item, amount]) => `${ITEM_LABELS_PL[item].toLowerCase()} +${amount}`).join(', ');
      this.showNotice(this.mode === 'campaign'
        ? `Zlecenie ${n} wykonane. Wypłata: ${list}.`
        : `Zlecenie ${n} wykonane. Wypłata czeka w kampanii: ${list}.`);
    }
    this.syncHud();
    void this.savePersonal();
  }

  /** Crops an order paid while the campaign was closed land when it opens. */
  private applyPendingPayout(): void {
    const entries = Object.entries(this.coop.pending).filter(([, amount]) => amount > 0) as [ItemType, number][];
    if (entries.length === 0 || this.mode !== 'campaign') return;
    for (const [item, amount] of entries) this.farm.inventory[item] += amount;
    this.coop.pending = {};
    this.showNotice(`Z archipelagu: ${entries.map(([item, amount]) => `${ITEM_LABELS_PL[item].toLowerCase()} +${amount}`).join(', ')}.`);
  }

  private showNotice(text: string): void {
    this.notice = { text, until: performance.now() + NOTICE_MS };
    this.syncHud();
  }

  private visitSnapshot(): HudSnapshot['visit'] {
    const archipelago = this.archipelago;
    const id = archipelago?.visiting;
    if (!archipelago || !id || this.screenState === 'title') return null;
    const island = archipelago.islands().find(entry => entry.id === id);
    return {
      name: island?.name ?? 'Gracz',
      size: island?.card?.size ?? 0,
      mode: island?.card?.mode === 'sandbox' ? 'sandbox' : 'campaign',
      loading: !archipelago.visitReady,
      stale: archipelago.visitStale,
    };
  }

  private archipelagoSnapshot(): ArchipelagoSnapshot | null {
    const archipelago = this.archipelago;
    if (!archipelago) return null;
    const book = archipelago.book();
    const order = book.order;
    const me = archipelago.me;
    const canGive = this.mode === 'campaign';
    return {
      islands: archipelago.islands().map(island => ({
        id: island.id,
        name: island.name,
        me: island.me,
        connected: island.connected,
        mode: island.card?.mode ?? null,
        size: island.card?.size ?? 0,
        step: island.card?.step ?? 0,
        running: island.card?.running ?? false,
        visiting: archipelago.visiting === island.id,
      })),
      ordersOpen: archipelago.ordersOpen(),
      order: order ? {
        n: order.n,
        progress: orderProgress(order),
        canReroll: canReroll(order),
        lines: order.lines.map(line => ({
          item: line.item,
          need: line.need,
          got: line.got,
          mine: order.by[me]?.[line.item] ?? 0,
          give: canGive ? Math.min(Math.floor(this.farm.inventory[line.item]), Math.max(0, line.need - line.got)) : 0,
        })),
      } : null,
      completed: book.done.length > 0 ? Math.max(...book.done.map(done => done.n)) : 0,
      canGive,
      visitors: archipelago.visitorNames(),
      open: this.archipelagoOpen,
    };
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
      visit: this.visitSnapshot(),
      notice: this.notice?.text ?? null,
      archipelagoOpen: this.archipelagoOpen,
    };
    this.views.hud.render(hud);
    this.syncIslets();
    const archipelago = this.archipelagoSnapshot();
    if (archipelago) {
      this.views.archipelago.render(archipelago);
      this.views.title.renderArchipelago(archipelago);
    }

    const editor: EditorSnapshot = {
      code: this.code,
      isRunning: this.scriptRunning,
      activeLine: this.activeLine,
      errorText: this.errorText,
      logs: this.logs,
      status: this.errorText !== null ? 'error' : this.scriptRunning ? 'running' : 'ready',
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
    // A visit hides the own editor and debug tools: the island on screen is someone else's.
    const visiting = this.visitingIsland;
    this.views.editor.root.hidden = state !== 'playing' || !this.editorOpen || visiting;
    this.views.techTree.root.hidden = state !== 'playing' || !this.techTreeOpen;
    this.views.debug.root.hidden = state !== 'playing' || !this.debugOpen || !this.sandbox || visiting;
    this.views.pause.root.hidden = state !== 'paused';
    this.views.archipelago.root.hidden = state !== 'playing' || !this.archipelagoOpen;
    this.applyEditorInsets();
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
    this.editorInsets = insets;
    this.appliedInsets = '';
    this.applyEditorInsets();
  }

  /** The camera and the dock make room for the editor only while it is on screen. */
  private applyEditorInsets(): void {
    const shown = this.screenState === 'playing' && this.editorOpen && !this.visitingIsland;
    const right = shown ? this.editorInsets.right : 0;
    const bottom = shown ? this.editorInsets.bottom : 0;
    const maximized = shown && this.editorInsets.maximized;
    const key = `${right}|${bottom}|${maximized}`;
    if (key === this.appliedInsets) return;
    this.appliedInsets = key;
    this.workspace.style.setProperty('--editor-right', `${right}px`);
    this.workspace.style.setProperty('--editor-bottom', `${bottom}px`);
    this.workspace.dataset.editorMaximized = String(maximized);
    this.scene?.setEditorInsets(right, bottom);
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
        } else if (this.archipelagoOpen) {
          this.setArchipelagoOpen(false);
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
      } else if (this.archipelago && (event.key === 'a' || event.key === 'A')) {
        event.preventDefault();
        this.setArchipelagoOpen(!this.archipelagoOpen);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    this.unbinds.push(() => window.removeEventListener('keydown', onKeyDown));
  }

  private bindLifecycle(): void {
    const onHide = (): void => {
      if (document.visibilityState === 'hidden') void this.savePersonal();
    };
    document.addEventListener('visibilitychange', onHide);
    this.unbinds.push(() => document.removeEventListener('visibilitychange', onHide));
  }

  // ======================== SAVES ========================

  applySave(save: PersonalSave | null): void {
    this.savedPersonal = save;
    if (!save) return;
    this.coop = { claimed: [...save.coop.claimed], pending: { ...save.coop.pending } };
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
    const keepFarm = this.mode === 'campaign' ? this.saves.farmSave(this.farm)
      : this.savedPersonal?.farm ?? null;
    const save: PersonalSave = {
      version: 1,
      farm: keepFarm,
      code: this.mode === 'campaign' ? this.code : this.savedPersonal?.code ?? null,
      coop: { claimed: [...this.coop.claimed], pending: { ...this.coop.pending } },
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
    this.archipelago?.dispose();
  }
}