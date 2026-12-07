import type { DockCommand, FrameId, PartId, Workshop } from './parts.ts';

export type GamePhase =
  | 'title'
  | 'playing'
  | 'paused'
  | 'sector_clear'
  | 'victory'
  | 'gameover';

export type Difficulty = 'standard' | 'veteran' | 'elite';
/** 4 warring factions: Blue (Player & Allies), Red (Crimson), Green (Syndicate), Violet (Phantom) */
export type Faction = 'blue' | 'red' | 'green' | 'violet';
export type PoiOwner = 'neutral' | Faction;
export type TankClassId = 'recon' | 'assault' | 'heavy' | 'engineer';
export type WeatherType = 'clear' | 'light_rain' | 'dense_fog' | 'storm';
export type AiTactic = 'blitz' | 'flank' | 'fortify' | 'siege';
export type EvolutionTier = 1 | 2 | 3;
export type EvolutionId =
  | 'mk1_base'
  | 't2_stryker'
  | 't2_siege'
  | 't2_aegis'
  | 't3_phantom'
  | 't3_colossus'
  | 't3_command';

export const AI_TACTIC_LIST: AiTactic[] = ['blitz', 'flank', 'fortify', 'siege'];

export const AI_TACTIC_META: Record<
  AiTactic,
  { name: string; short: string; description: string; color: string }
> = {
  blitz: {
    name: 'Szturm',
    short: 'SZT',
    description: 'Zmasowany atak na najbliższy punkt POI lub odsłoniętą bazę.',
    color: '#f59e0b',
  },
  flank: {
    name: 'Oskrzydlenie',
    short: 'OSK',
    description: 'Zwiadowcy i Awangarda okrążają wroga z flanek.',
    color: '#38bdf8',
  },
  fortify: {
    name: 'Obrona',
    short: 'OBR',
    description: 'Wycofanie do obrony własnych 3 punktów POI i bazy HQ.',
    color: '#34d399',
  },
  siege: {
    name: 'Oblężenie',
    short: 'OBL',
    description: 'Ostrzał dystansowy artylerią i ciężkimi czołgami na cele HQ.',
    color: '#f87171',
  },
};

export interface WeatherHudState {
  type: WeatherType;
  name: string;
  shortLabel: string;
  visionPct: number;
  radarPct: number;
  transitioning: boolean;
}

export type TankPaintId = 'desert' | 'arctic' | 'forest' | 'crimson' | 'obsidian' | 'cobalt';
export type TankEmblemId = 'star' | 'chevron' | 'stripe' | 'cross';

/** Cosmetics only: the hardware lives in the workshop loadout (parts.ts). */
export interface TankCustomization {
  paint: TankPaintId;
  emblem: TankEmblemId;
}

export const DEFAULT_CUSTOMIZATION: TankCustomization = {
  paint: 'desert',
  emblem: 'star',
};

export const TANK_PAINT_LIST: TankPaintId[] = [
  'desert',
  'arctic',
  'forest',
  'crimson',
  'obsidian',
  'cobalt',
];

export const TANK_PAINT_SPECS: Record<
  TankPaintId,
  { name: string; swatch: string; accent: string }
> = {
  desert: { name: 'Pustynny', swatch: '#d97706', accent: '#fef08a' },
  arctic: { name: 'Arktyczny', swatch: '#94a3b8', accent: '#38bdf8' },
  forest: { name: 'Leśny', swatch: '#15803d', accent: '#bef264' },
  crimson: { name: 'Gwardzista', swatch: '#b91c1c', accent: '#fbbf24' },
  obsidian: { name: 'Obsydian', swatch: '#334155', accent: '#f59e0b' },
  cobalt: { name: 'Kobaltowy', swatch: '#1d4ed8', accent: '#7dd3fc' },
};

export const TANK_EMBLEM_LIST: TankEmblemId[] = ['star', 'chevron', 'stripe', 'cross'];

export const TANK_EMBLEM_SPECS: Record<TankEmblemId, { name: string }> = {
  star: { name: 'Gwiazda' },
  chevron: { name: 'Szewron' },
  stripe: { name: 'Pasy' },
  cross: { name: 'Celownik' },
};

export const ALL_FACTIONS: Faction[] = ['blue', 'red', 'green', 'violet'];
export const ENEMY_FACTIONS: Faction[] = ['red', 'green', 'violet'];

export const FACTION_META: Record<
  Faction,
  { name: string; color: string; dark: string; light: string }
> = {
  blue: { name: 'Sojusz', color: '#38bdf8', dark: '#0c4a6e', light: '#bae6fd' },
  red: { name: 'Szkarłatni', color: '#ef4444', dark: '#7f1d1d', light: '#fecaca' },
  green: { name: 'Syndykat', color: '#22c55e', dark: '#14532d', light: '#bbf7d0' },
  violet: { name: 'Widmo', color: '#a855f7', dark: '#4c1d95', light: '#e9d5ff' },
};

/** Expansive 72x54 urban city warzone at crisp 16x16 pixel-art tile scale */
export const TILE_SIZE = 16;
export const GRID_COLS = 72;
export const GRID_ROWS = 54;
export const WORLD_WIDTH = GRID_COLS * TILE_SIZE; // 1152
export const WORLD_HEIGHT = GRID_ROWS * TILE_SIZE; // 864

/** Crisp 16:10 pixel-art camera viewport (24x15 tiles visible at once) */
export const VIEW_WIDTH = 384;
export const VIEW_HEIGHT = 240;

/**
 * Const maps instead of TS enums: the activity build strips types with
 * Node's strip-only transform, which rejects `enum`. Member access and
 * comparisons keep working exactly the same.
 */
export const TileType = {
  Empty: 0,
  Brick: 1,
  Steel: 2,
  Water: 3,
  Forest: 4,
  Base: 5,
  Road: 6,
} as const;
export type TileType = (typeof TileType)[keyof typeof TileType];

export const FogState = {
  Unexplored: 0,
  Explored: 1,
  Visible: 2,
} as const;
export type FogState = (typeof FogState)[keyof typeof FogState];

export interface TileCell {
  type: TileType;
  hp: number;
  maxHp: number;
}

export interface TankClassSpec {
  id: TankClassId;
  name: string;
  role: string;
  description: string;
  maxHp: number;
  speed: number;
  dashSpeed: number;
  dashCooldown: number;
  fireCooldown: number;
  projectileSpeed: number;
  damage: number;
  breaksBrickFast: boolean;
  vision360: number;
  visionCone: number;
  sonarCooldown: number;
  captureRateMult: number;
  repairAura: boolean;
  accentHex: string;
}

export const TANK_CLASS_LIST: TankClassId[] = ['recon', 'assault', 'heavy', 'engineer'];

export const TANK_CLASSES: Record<TankClassId, TankClassSpec> = {
  recon: {
    id: 'recon',
    name: 'Zwiadowca',
    role: 'Szybki zwiad',
    description: 'Najdalszy zasięg wzroku, szybki radar i zwinność.',
    maxHp: 5,
    speed: 55,
    dashSpeed: 132,
    dashCooldown: 1.9,
    fireCooldown: 0.48,
    projectileSpeed: 170,
    damage: 1,
    breaksBrickFast: false,
    vision360: 8.2,
    visionCone: 12.4,
    sonarCooldown: 5.0,
    captureRateMult: 1.2,
    repairAura: false,
    accentHex: '#38bdf8',
  },
  assault: {
    id: 'assault',
    name: 'Szturmowiec',
    role: 'Czołg liniowy',
    description: 'Zbalansowany pancerz i celne działo liniowe.',
    maxHp: 6,
    speed: 45,
    dashSpeed: 118,
    dashCooldown: 2.5,
    fireCooldown: 0.6,
    projectileSpeed: 158,
    damage: 1,
    breaksBrickFast: false,
    vision360: 6.8,
    visionCone: 10.6,
    sonarCooldown: 7.0,
    captureRateMult: 1.0,
    repairAura: false,
    accentHex: '#f59e0b',
  },
  heavy: {
    id: 'heavy',
    name: 'Pancernik',
    role: 'Ciężki pancerz',
    description: 'Wysoki pancerz i pociski kruszące cegłę 1 strzałem.',
    maxHp: 9,
    speed: 36,
    dashSpeed: 98,
    dashCooldown: 3.3,
    fireCooldown: 0.95,
    projectileSpeed: 146,
    damage: 2,
    breaksBrickFast: true,
    vision360: 6.2,
    visionCone: 9.6,
    sonarCooldown: 8.0,
    captureRateMult: 1.0,
    repairAura: false,
    accentHex: '#eab308',
  },
  engineer: {
    id: 'engineer',
    name: 'Inżynier',
    role: 'Obrona i naprawa',
    description: 'Szybciej przejmuje POI i naprawia sojuszników radarem.',
    maxHp: 6,
    speed: 43,
    dashSpeed: 112,
    dashCooldown: 2.6,
    fireCooldown: 0.66,
    projectileSpeed: 152,
    damage: 1,
    breaksBrickFast: false,
    vision360: 7.2,
    visionCone: 11.0,
    sonarCooldown: 6.0,
    captureRateMult: 1.65,
    repairAura: true,
    accentHex: '#34d399',
  },
};

export type EnemyArchetype = 'scout' | 'bruiser' | 'mortar' | 'vanguard';
export type PowerUpType =
  | 'overdrive'
  | 'piercer'
  | 'repair'
  | 'emp'
  | 'shield'
  | 'artillery'
  | 'turbo'
  | 'aim_optics'
  | 'enemy_tracker';

export interface PlayerTank {
  tankClass: TankClassId;
  customization: TankCustomization;
  /** The mounted frame (MK I–III); its parts live in the engine's workshop. */
  frame: FrameId;
  inBaseZone: boolean;
  deaths: number;
  respawnTimer: number;
  respawnDuration: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  hullAngle: number;
  turretAngle: number;
  hp: number;
  maxHp: number;
  shieldHp: number;
  maxAutoShield: number;
  shieldRegenTimer: number;
  lastDamageAge: number;
  fireCooldown: number;
  recoil: number;
  dashCooldown: number;
  dashMaxCooldown: number;
  dashTimer: number;
  dashDirX: number;
  dashDirY: number;
  sonarCooldown: number;
  sonarMaxCooldown: number;
  invulnTimer: number;
  hitFlashTimer: number;
  treadDist: number;
  lastTreadMarkDist: number;
  fireBuffer: number;
  dashBuffer: number;
  overdriveTimer: number;
  piercerTimer: number;
  artilleryTimer: number;
  turboTimer: number;
  aimOpticsTimer: number;
  enemyTrackerTimer: number;
  baseHealTimer: number;
  /** Reactive armour cooldown: the next hit is shrugged off when it reaches 0. */
  eraTimer: number;
  /** Mesh skirts flip on every splash hit and absorb every other one. */
  meshToggle: boolean;
  /** Units already rammed during the current dash. */
  ramHits: number[];
}

export type UnitAIState = 'patrol' | 'alert' | 'telegraph' | 'recover' | 'ko';

export interface UnitTank {
  id: number;
  faction: Faction;
  archetype: EnemyArchetype;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  hullAngle: number;
  turretAngle: number;
  hp: number;
  maxHp: number;
  speed: number;
  aiState: UnitAIState;
  stateTimer: number;
  moveDirX: number;
  moveDirY: number;
  repathTimer: number;
  fireCooldown: number;
  telegraphDuration: number;
  telegraphTargetX: number;
  telegraphTargetY: number;
  hasAttackToken: boolean;
  recoil: number;
  hitFlashTimer: number;
  treadDist: number;
  lastTreadMarkDist: number;
  koTimer: number;
  koSpin: number;
  isEliteDropper: boolean;
  burstRemaining: number;
  assignedPoiId: number | null;
  sonarRevealTimer: number;
  flankSide: -1 | 1;
  retreating: boolean;
  /** The faction's war-effort level this tank rolled out with (aiBalance.ts); 0 for crews. */
  tech: number;
  /** Seconds to the next round of a burst in progress. */
  burstTimer: number;
  /** Reactive armour recharge; ready at 0 on a tank that carries it. */
  eraTimer: number;
  /** A power-up crate this AI tank drove over: faster reload and drive while > 0. */
  boostTimer: number;
  /** Human-driven extras: dash/sonar buffers, cooldowns and invulnerability. */
  dashCooldown: number;
  dashMaxCooldown: number;
  sonarCooldown: number;
  sonarMaxCooldown: number;
  fireBuffer: number;
  dashBuffer: number;
  dashTimer: number;
  dashDirX: number;
  dashDirY: number;
  invulnTimer: number;
  /** Player camo override for a human-driven tank. */
  paint?: TankPaintId;
  /** The workshop and armour state of a human-driven tank (co-op and FFA). */
  crew?: HumanCrew;
}

/** A human tank's parts and the armour timers the solo player keeps on PlayerTank. */
export interface HumanCrew {
  workshop: Workshop;
  /** The last dock command applied from this tank's input frames. */
  dockSeq: number;
  shieldHp: number;
  shieldRegenTimer: number;
  lastDamageAge: number;
  eraTimer: number;
  meshToggle: boolean;
  ramHits: number[];
  /** Seconds until a knocked-out crew rolls out of its HQ again. */
  respawnTimer: number;
  peerId: string;
}

/** A dock command riding in a human input frame; the sequence makes it apply once. */
export interface DockOrder {
  seq: number;
  cmd: DockCommand;
}

export type MatchMode = 'solo' | 'coop' | 'ffa';

/** One human's control frame for a tick; aim arrives in world space. */
export interface HumanInput {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  fireHeld: boolean;
  fireJustPressed: boolean;
  dashJustPressed: boolean;
  sonarJustPressed: boolean;
  aimActive: boolean;
  aimX: number;
  aimY: number;
  /** A pending dock command, resent until the host frame applies it. */
  dock?: DockOrder;
}

export interface BaseTurret {
  id: number;
  faction: Faction;
  col: number;
  row: number;
  x: number;
  y: number;
  radius: number;
  angle: number;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  fireCooldown: number;
  telegraphTimer: number;
  telegraphMax: number;
  targetX: number;
  targetY: number;
  recoil: number;
  hitFlashTimer: number;
  /** A gun turret (default) or a base artillery piece lobbing shells over walls. */
  kind?: 'gun' | 'artillery';
}

export interface FactionBase {
  faction: Faction;
  /** Top-left tile of the 2x2 HQ bunker */
  col: number;
  row: number;
  x: number;
  y: number;
  spawnX: number;
  spawnY: number;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  /** True while HQ core is protected by energy shield (active while faction owns >= 1 of its 3 home POIs) */
  shielded: boolean;
  hitFlashTimer: number;
  shieldPingTimer: number;
  spawnTimer: number;
  spawnInterval: number;
  spawnQueueIndex: number;
  totalLosses: number;
  currentRespawnDelay: number;
  tactic: AiTactic;
  tacticTimer: number;
}

export interface PoiPoint {
  id: number;
  label: string;
  name: string;
  /** Faction whose HQ shield is tied to this POI (3 POIs per faction) */
  homeFaction: Faction;
  col: number;
  row: number;
  x: number;
  y: number;
  radius: number;
  owner: PoiOwner;
  capturingFaction: Faction | null;
  progress: number;
  contested: boolean;
  pulsePhase: number;
}

export interface Projectile {
  id: number;
  faction: Faction;
  fromPlayer: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  piercing: boolean;
  breaksSteel: boolean;
  breaksBrickFast: boolean;
  explosiveRadius: number;
  life: number;
  color: string;
  trailX: number;
  trailY: number;
  /** Fired by a human-driven unit: kills pay that faction's scrap. */
  byHuman?: boolean;
  /** Tracer rounds light the target up on radar. */
  tracer?: boolean;
  /** Thermite rounds set the forest they cross on fire. */
  thermite?: boolean;
}

export interface MortarStrike {
  id: number;
  faction: Faction;
  x: number;
  y: number;
  radius: number;
  timer: number;
  maxTimer: number;
  /** The player's own 120 mm round: credits the player like a shell. */
  fromPlayer?: boolean;
  byHuman?: boolean;
  damage?: number;
  thermite?: boolean;
}

/** A part left in an enemy wreck, waiting to be driven over. */
export interface PartDrop {
  id: number;
  part: PartId;
  x: number;
  y: number;
  life: number;
  bobPhase: number;
}

/** A forest tile on fire: it hurts the igniter's enemies, then burns down to open ground. */
export interface BurningTile {
  col: number;
  row: number;
  timer: number;
  tick: number;
  faction: Faction;
  byPlayer: boolean;
  /** Lit by a human crew's thermite: fire kills pay that crew's side. */
  byHuman?: boolean;
}

export interface ExplosiveBarrel {
  id: number;
  col: number;
  row: number;
  x: number;
  y: number;
  radius: number;
  exploded: boolean;
}

export interface PowerUpPickup {
  id: number;
  type: PowerUpType;
  x: number;
  y: number;
  life: number;
  bobPhase: number;
}

export interface SonarWave {
  active: boolean;
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  alpha: number;
}

export interface RadarPing {
  active: boolean;
  x: number;
  y: number;
  life: number;
  maxLife: number;
  color: string;
}

export interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
  drag: number;
  shape: 'square' | 'ring';
}

export interface Decal {
  active: boolean;
  x: number;
  y: number;
  angle: number;
  kind: 'tread' | 'scorch' | 'rubble';
  alpha: number;
  size: number;
}

export interface FloatingText {
  active: boolean;
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export interface InputState {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  fireHeld: boolean;
  fireJustPressed: boolean;
  dashJustPressed: boolean;
  sonarJustPressed: boolean;
  mouseActive: boolean;
  /** Pointer position in camera viewport pixels (0..VIEW_WIDTH, 0..VIEW_HEIGHT) */
  mouseViewX: number;
  mouseViewY: number;
}

export interface PoiSpec {
  label: string;
  name: string;
  homeFaction: Faction;
  col: number;
  row: number;
}

export interface CityDistrictSpec {
  index: number;
  name: string;
  seed: number;
  baseCoords: Record<Faction, { col: number; row: number; exitDx: number; exitDy: number }>;
  pois: PoiSpec[];
  factionMix: Record<Faction, EnemyArchetype[]>;
  maxUnitsPerFaction: number;
  waterCanalRow?: number;
  waterCanalCol?: number;
}

export interface PoiHudState {
  id: number;
  label: string;
  homeFaction: Faction;
  owner: PoiOwner;
  contested: boolean;
  progress: number;
}

export interface BaseHudState {
  faction: Faction;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  shielded: boolean;
  turretsAlive: number;
  unitsAlive: number;
  homePoisHeld: number;
  homePoisTotal: number;
  tactic: AiTactic;
  respawnDelaySec: number;
  totalLosses: number;
  /** Research level the side's new tanks roll out with (aiBalance.ts). */
  techLevel: number;
}

export interface RunSnapshot {
  outcome: 'sector_clear' | 'victory' | 'gameover';
  reason: 'all_bases_destroyed' | 'ally_hq' | 'player_destroyed';
  tankClass: TankClassId;
  sectorIndex: number;
  sectorName: string;
  score: number;
  bestScore: number;
  kills: number;
  turretsDestroyed: number;
  enemyBasesDestroyed: number;
  enemyBasesTotal: number;
  poisHeld: number;
  poisTotal: number;
  exploredPct: number;
  maxCombo: number;
  clearTimeSec: number;
}

export interface HudSnapshot {
  phase: GamePhase;
  /** Match shape; the HUD shows faction scores in multiplayer modes. */
  mode: MatchMode;
  tankClass: TankClassId;
  customization: TankCustomization;
  frame: FrameId;
  frameTier: 1 | 2 | 3;
  /** A repair module or the Fortress frame makes the sonar heal allies. */
  repairAura: boolean;
  inBaseZone: boolean;
  playerDeaths: number;
  playerRespawnTimer: number;
  playerRespawnDuration: number;
  nextPlayerRespawnSec: number;
  allyTacticOverride: AiTactic | null;
  sectorIndex: number;
  sectorName: string;
  score: number;
  bestScore: number;
  scrap: number;
  combo: number;
  hp: number;
  maxHp: number;
  shieldHp: number;
  pois: PoiHudState[];
  allPoisHeldByBlue: boolean;
  exposedEnemyBases: number;
  bases: Record<Faction, BaseHudState>;
  enemyBasesDestroyed: number;
  enemyBasesTotal: number;
  totalUnitsActive: number;
  exploredPct: number;
  overdriveTimer: number;
  piercerTimer: number;
  artilleryTimer: number;
  turboTimer: number;
  aimOpticsTimer: number;
  enemyTrackerTimer: number;
  empTimer: number;
  weather: WeatherHudState;
  bannerText: string | null;
  /** Per-faction kill scores (multiplayer modes). */
  factionScores: Record<Faction, number>;
}

export interface GameAudioEvent {
  type:
    | 'shoot'
    | 'shoot_heavy'
    | 'brick_hit'
    | 'steel_ping'
    | 'explosion'
    | 'barrel_blast'
    | 'relay_destroy'
    | 'player_hurt'
    | 'dash'
    | 'sonar'
    | 'pickup'
    | 'mortar_warn'
    | 'emp'
    | 'thunder'
    | 'sector_clear'
    | 'gameover';
  weight?: number;
}

export type VfxEvent =
  | {
      kind: 'camera_shake';
      intensity: number;
      x: number;
      y: number;
      source: 'large_unit' | 'artillery' | 'hq' | 'barrel' | 'turret' | 'player_hit';
    }
  | {
      kind: 'armor_sparks';
      x: number;
      y: number;
      normalAngle: number;
      count: number;
      shield?: boolean;
    }
  | {
      kind: 'large_explosion';
      x: number;
      y: number;
      scale: number;
    }
  | {
      kind: 'artillery_impact';
      x: number;
      y: number;
      radius: number;
    };

