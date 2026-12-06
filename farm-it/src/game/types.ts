export type GroundType = 'Grassland' | 'Soil';

export type EntityType =
  | 'None'
  | 'Grass'
  | 'Bush'
  | 'Tree'
  | 'Carrot'
  | 'Pumpkin'
  | 'Wilted_Pumpkin'
  | 'Sunflower'
  | 'Cactus';

export type Direction = 'North' | 'South' | 'East' | 'West';

export type HatType = 'None' | 'Straw_Hat' | 'Wizard_Hat' | 'Traffic_Cone' | 'Crown';

export type ItemType = 'Hay' | 'Wood' | 'Carrot' | 'Pumpkin' | 'Power' | 'Cactus' | 'Water';

export type GameScreenState = 'title' | 'playing' | 'paused' | 'gameover';
export type FarmMode = 'campaign' | 'sandbox';

export interface TileState {
  x: number;
  y: number;
  ground: GroundType;
  entity: EntityType;
  /** 0.0 = freshly planted sprout, 1.0 = fully mature and harvestable */
  growth: number;
  /** 0.0 to 1.0 soil moisture level */
  water: number;
  /** Entity-specific numeric trait: sunflower petals (7-15) or cactus size (0-9) */
  measureValue: number;
  /** Time spent ripe. Present on pumpkins planted during play. */
  pumpkinRipeAge?: number;
  /** Seconds of unrecovered moisture stress during growth. */
  pumpkinDryAge?: number;
  /** Visual version counter incremented when tile changes */
  version: number;
}

export interface DroneState {
  id: number;
  x: number;
  y: number;
  hat: HatType;
  lastDirection: Direction;
  flipCounter: number;
  accentHex: number;
}

export interface Inventory {
  Hay: number;
  Wood: number;
  Carrot: number;
  Pumpkin: number;
  Power: number;
  Cactus: number;
  Water: number;
}

export type UpgradeId =
  | 'speed_1'
  | 'speed_2'
  | 'speed_3'
  | 'megafarm_2'
  | 'megafarm_4'
  | 'megafarm_8'
  | 'megafarm_16'
  | 'expand_5'
  | 'expand_8'
  | 'expand_10'
  | 'expand_12'
  | 'expand_15'
  | 'expand_20'
  | 'expand_30'
  | 'unlock_carrot'
  | 'unlock_tree'
  | 'unlock_pumpkin'
  | 'unlock_sunflower'
  | 'unlock_cactus'
  | 'yield_1'
  | 'yield_2'
  | 'unlock_watering'
  | 'water_tank'
  | 'water_recycler'
  | 'hats_pack';

export interface UpgradeNode {
  id: UpgradeId;
  name: string;
  description: string;
  category: 'drone' | 'farm' | 'crops' | 'water' | 'special';
  cost: Partial<Record<ItemType, number>>;
  requires?: UpgradeId[];
}

export type DroneActionEventType =
  | 'move'
  | 'harvest'
  | 'plant'
  | 'till'
  | 'water'
  | 'swap'
  | 'flip'
  | 'hat'
  | 'spawn'
  | 'upgrade'
  | 'clear';

export interface DroneActionEvent {
  id: number;
  droneId?: number;
  type: DroneActionEventType;
  x: number;
  y: number;
  entity?: EntityType;
  amount?: number;
  bonus?: boolean;
  hat?: HatType;
}

export interface FarmState {
  worldSize: number;
  tiles: TileState[][];
  /** Primary drone (always references drones[0] for backward compatibility) */
  drone: DroneState;
  /** All active drones (1 up to maxDrones, max 16) */
  drones: DroneState[];
  maxDrones: number;
  nextDroneId: number;
  inventory: Inventory;
  unlockedEntities: Record<EntityType, boolean>;
  unlockedHats: Record<HatType, boolean>;
  purchasedUpgrades: Record<string, boolean>;
  speedLevel: number;
  turboEnabled: boolean;
  turboActions: number;
  yieldMultiplier: number;
  waterCapacity: number;
  waterRegenRate: number;
  waterRegenAccum: number;
  pumpkinPatchVersion: number;
  mergedPumpkinHarvests: number;
  wiltedPumpkins: number;
  waterUsed: number;
  randomState: number;
  totalHarvested: number;
  elapsedSeconds: number;
  nextEventId: number;
  events: DroneActionEvent[];
}

export interface ScriptPreset {
  id: string;
  title: string;
  summary: string;
  code: string;
}
