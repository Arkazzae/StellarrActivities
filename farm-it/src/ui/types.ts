import type {
  Direction,
  EntityType,
  FarmMode,
  FarmState,
  GameScreenState,
  HatType,
  Inventory,
  ItemType,
  UpgradeId,
} from '../game/types.ts';
import type { WateringBlock } from '../game/farmEngine.ts';

/**
 * Kontrakt warstwy UI (vanilla TS DOM). Panel sam nasłuchuje zdarzeń DOM i woła actions.
 * Pola oznaczone "pomocnicze" to doprecyzowanie ustalonego kontraktu, bez którego port
 * GameHud / TechTreeModal / DebugToolsPanel / PauseModal nie oddałby oryginału 1:1.
 */
export interface FarmActions {
  startCampaign(): void; // kontynuuje kampanię (w karcie, z zapisu albo nowe 3×3)
  newCampaign(): void; // nowa kampania 3×3 zastępuje zapis (menu pyta wcześniej)
  startShowcase(): void;
  resume(): void;
  resetClassic3x3(): void;
  runScript(): void; // uruchamia bieżący kod z edytora
  stopScript(): void;
  stepScript(): void;
  setCode(code: string): void;
  loadPreset(presetId: string): void; // controller: stop skryptu + ustaw kod szablonu
  insertSnippet(text: string): void; // controller: dopisuje snippet z odstępami (jak oryginał)
  purchaseUpgrade(id: UpgradeId): void;
  unlockSandbox(): void;
  setGridSize(size: number): void;
  seedShowcase(): void;
  setTimeScale(scale: number): void;
  cycleTimeScale(): void;
  setMaxDrones(n: number): void;
  launchSwarm(): void; // controller: liczy limit sam (oryginał: max(maxDrones, 8))
  changeHat(hat: HatType): void;
  doFlip(): void;
  manualMove(dir: Direction): void;
  manualHarvest(): void;
  manualTill(): void;
  manualPlant(entity: EntityType): void;
  manualWater(): void;
  toggleTurbo(): void;
  toggleFollowDrone(): void;
  toggleMute(): void;
  toggleTitleOrbit(): void;
  setDebugOpen(open: boolean): void;
  setTechTreeOpen(open: boolean): void;
  setEditorOpen(open: boolean): void;
  setManualPlantEntity(entity: EntityType | null): void;
  toggleDock(): void;
  // --- Pola pomocnicze (doprecyzowanie kontraktu dla portu 1:1) ---
  pause(): void; // przycisk "Pauza (Esc)" w HUD
  resetCamera(): void; // przycisk "Wyśrodkuj kamerę" w HUD
  goToTitle(): void; // "Ekran Główny" w PauzaModal
  growAll(): void; // debug: Wzrost 100%
  waterAll(): void; // debug: Podlej 100%
  tillAll(): void; // debug: Zaoraj pole
  clearField(): void; // debug: Wyczyść
  fillEntity(entity: EntityType): void; // debug: Wypełnij
  grantResources(): void; // debug: +1000 zasobów
  // --- Archipelag (kanał głosowy) ---
  setArchipelagoOpen(open: boolean): void;
  visitIsland(id: string): void;
  returnHome(): void;
  deliverToOrder(item: ItemType): void;
  rerollOrder(): void;
}

/** A neighbour islet's name tag: who, how big, and where it sits on screen. */
export interface IsletTag {
  id: string;
  name: string;
  size: number;
  /** The tag over this player's own island while they visit someone else. */
  me: boolean;
  x: number;
  y: number;
}

/** One island on the channel as the menu and the in-game panel show it. */
export interface IslandSnapshot {
  id: string;
  name: string;
  me: boolean;
  connected: boolean;
  /** Null until the player's tab reports in. */
  mode: 'menu' | 'campaign' | 'sandbox' | null;
  size: number;
  step: number;
  running: boolean;
  /** This player is looking at that island now. */
  visiting: boolean;
}

export interface OrderLineSnapshot {
  item: ItemType;
  need: number;
  got: number;
  /** What this player delivered to the line. */
  mine: number;
  /** What this player could deliver now: min(own stock, still needed), 0 outside the campaign. */
  give: number;
}

export interface ArchipelagoSnapshot {
  islands: IslandSnapshot[];
  /** At least two campaign islands are on the channel. */
  ordersOpen: boolean;
  order: { n: number; progress: number; canReroll: boolean; lines: OrderLineSnapshot[] } | null;
  /** The number of the last completed order, 0 before the first. */
  completed: number;
  /** Deliveries come from the campaign only. */
  canGive: boolean;
  /** Names of the players looking at this player's island. */
  visitors: string[];
  open: boolean;
}

export interface ArchipelagoView {
  readonly root: HTMLElement;
  render(snapshot: ArchipelagoSnapshot): void;
  dispose(): void;
}

export interface HudSnapshot {
  screenState: GameScreenState;
  mode: 'campaign' | 'sandbox';
  inventory: Inventory;
  gained: Partial<Record<ItemType, number>>; // od ostatniej synchronizacji (pulse)
  objective: { id: UpgradeId; name: string; affordable: boolean } | null; // następny cel kampanii
  cropHint: string | null;
  dronePos: { x: number; y: number };
  water: { current: number; capacity: number };
  power: number;
  elapsedSeconds: number;
  totalHarvested: number;
  mergedPumpkinHarvests: number;
  wiltedPumpkins: number;
  renderStats: { fps: number; calls: number; triangles: number };
  timeScale: number;
  turboEnabled: boolean;
  followDrone: boolean;
  muted: boolean;
  drones: number;
  maxDrones: number;
  // --- Pola pomocnicze (controller uzupełnia) ---
  unlockedEntities: Record<EntityType, boolean>; // ukrywanie zasobów + bramki Orki/Turbo/Sadź
  affordableUpgrades: number; // licznik przy badge "Ulepszenia" (canAffordUpgrade per UPGRADES)
  manualPlantEntity: EntityType; // wybrana uprawa w CropPicker
  dockCollapsed: boolean;
  editorOpen: boolean;
  debugOpen: boolean;
  tileMoisture: number; // 0..1 wilgotność pola pod dronem (title zasobu Woda / Podlej)
  waterRegenAccum: number; // akumulacja regeneracji wody (text "następna porcja za N s")
  waterRegenRate: number; // porcje na sekundę
  // --- Rozszerzenia integracyjne (controller uzupełnia; hud.ts używa) ---
  fieldTask: string | null; // zadanie polowe następnego celu (getUpgradeFieldTask, np. bramka expand_10)
  wateringBlock: WateringBlock | null; // blokada "Podlej" (locked/empty/wet/null) + waterTitle
  voice: boolean; // kanał głosowy: w docku pojawia się Archipelag
  /** The island being visited, null at home. */
  visit: { name: string; size: number; mode: 'campaign' | 'sandbox'; loading: boolean; stale: boolean } | null;
  /** A short message (a payout, a delivery, a closed visit), null when there is none. */
  notice: string | null;
  archipelagoOpen: boolean;
}

export interface EditorSnapshot {
  code: string;
  isRunning: boolean;
  activeLine: number | null;
  errorText: string | null;
  logs: string[]; // ostatnie 15
  status: 'ready' | 'running' | 'error';
}

export interface TechTreeSnapshot {
  purchased: Record<string, boolean>;
  inventory: Inventory;
  unlockedEntities: Record<EntityType, boolean>;
  campaignNext: UpgradeId | null;
  mode: 'campaign' | 'sandbox';
  worldSize: number;
  // --- Pola pomocnicze (controller uzupełnia) ---
  mergedPumpkinHarvests: number; // bramka zadania polowego dla expand_10 (getUpgradeFieldTask)
  waterCapacity: number; // pasek zasobów: Woda x/y vs "Zablokowana"
}

export interface DebugSnapshot {
  worldSize: number;
  speedLevel: number;
  turboEnabled: boolean;
  turboActions: number;
  maxDrones: number;
  drones: number;
  timeScale: number;
  waterCapacity: number;
  waterRegenRate: number;
  inventory: Inventory;
  // --- Pola pomocnicze (controller uzupełnia) ---
  renderStats: { fps: number; calls: number; triangles: number }; // telemetria FPS/calls/trójkąty
  activeLine: number | null; // telemetria "Linia"
  droneHat: HatType; // podświetlenie aktywnego kapelusza
}

/** The campaign the menu offers to continue, live in this tab or saved. */
export interface CampaignSummary {
  worldSize: number;
  /** Campaign milestones bought, of `total`. */
  step: number;
  total: number;
  /** The next milestone's name, null once the campaign is complete. */
  next: string | null;
  elapsedSeconds: number;
}

export interface TitleSnapshot {
  session: { mode: FarmMode; worldSize: number } | null; // bieżąca rozgrywka w tej karcie
  campaign: CampaignSummary | null;
  damagedSave: boolean;
  muted: boolean;
  titleOrbit: boolean;
}

export interface PauseSnapshot {
  totalHarvested: number;
  worldSize: number;
  elapsedSeconds: number;
  mode: FarmMode; // "Nowa Farma" restartuje w trybie bieżącej sesji
}

export interface TrialInputs {
  farm: FarmState; // structuredClone od controllera
  playerCode: string;
  unlockedEntities: Record<EntityType, boolean>;
}

export interface EditorInsets {
  right: number;
  bottom: number;
  maximized: boolean;
}

export interface EditorPanelOptions {
  getTrialInputs(): TrialInputs; // świeży structuredClone farmy dla zakładki "Próba"
  insetsChanged(insets: EditorInsets): void; // controller: --editor-right/--editor-bottom + dataset.editorMaximized
}

export interface ScriptTrialPanelOptions {
  getTrialInputs(): TrialInputs;
}

export interface CropPickerState {
  selected: EntityType;
  unlocked: Record<EntityType, boolean>;
  inventory: Inventory;
}

// --- Widoki paneli: fabryka createX(root, actions, ...) -> render(snapshot) + dispose() ---
// Każdy view eksponuje też swój root (controller przełącza widoczność per screen state).

export interface TitleView {
  readonly root: HTMLElement;
  /** A slot under the menu's actions; the voice room puts the archipelago there. */
  readonly extra: HTMLElement;
  render(snapshot: TitleSnapshot): void;
  /** The voice room's islands and order under the menu's actions. */
  renderArchipelago(snapshot: ArchipelagoSnapshot): void;
  dispose(): void;
}

export interface GameHudView {
  readonly root: HTMLElement;
  render(snapshot: HudSnapshot): void;
  dispose(): void;
  /** Warstwa na animowane pickups — controller dokleja własne <img> (oryginał: motion.div). */
  readonly pickupLayer: HTMLElement;
  /** Name tags over the archipelago's neighbour islets, placed every frame. */
  placeIslets(tags: IsletTag[]): void;
}

export interface EditorView {
  readonly root: HTMLElement;
  render(snapshot: EditorSnapshot): void;
  dispose(): void;
}

export interface TechTreeView {
  readonly root: HTMLElement;
  render(snapshot: TechTreeSnapshot): void;
  dispose(): void;
}

export interface ScriptTrialView {
  readonly root: HTMLElement;
  render(): void; // odczytuje świeże TrialInputs (kod, odblokowania) i odświeża panel
  dispose(): void;
}

export interface PauseView {
  readonly root: HTMLElement;
  render(snapshot: PauseSnapshot): void;
  dispose(): void;
}

export interface DebugView {
  readonly root: HTMLElement;
  render(snapshot: DebugSnapshot): void;
  dispose(): void;
}

export interface CropPickerView {
  readonly root: HTMLElement;
  render(): void; // odświeża etykietę/koszty bieżącej uprawy
  dispose(): void;
  /** Element kontrolki .farm-hud__plant (wstawiony do docka przez HUD). */
  readonly element: HTMLElement;
}
