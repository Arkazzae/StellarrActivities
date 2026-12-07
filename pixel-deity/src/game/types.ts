export const WORLD_WIDTH = 240;
export const WORLD_HEIGHT = 156;
export const TILE_PX = 4; // 4x4 crisp pixel-art sub-pixels per tile (960x624 terrain buffer)



export type GameScreenState = 'title' | 'playing' | 'paused';

export type WorldPreset = 'random' | 'archipelago' | 'continent' | 'ring' | 'blank';

/** How much of the map the sea covers, how warm it is and how wooded. */
export type SeaLevel = 'low' | 'normal' | 'high';
export type Climate = 'cold' | 'temperate' | 'warm';
export type Vegetation = 'sparse' | 'normal' | 'lush';

/** Generation options beyond shape and seed; the defaults reproduce the classic world. */
export interface TerrainOptions {
  sea: SeaLevel;
  climate: Climate;
  forests: Vegetation;
}

export const DEFAULT_TERRAIN: Readonly<TerrainOptions> = { sea: 'normal', climate: 'temperate', forests: 'normal' };

export type WeatherType = 'clear' | 'rainy' | 'stormy';

export interface GlobalWeatherState {
  state: WeatherType;
  timer: number; // simulated seconds until next automatic weather shift
  duration: number; // total duration of current weather phase
  intensity: number; // 0..1 smoothly blended visual intensity (0 clear, ~0.6 rain, 1 storm)
  windX: number; // horizontal rain/cloud wind vector
  lightningCooldown: number; // timer between storm lightning flashes
  lastBoltX?: number;
  lastBoltY?: number;
  boltAlpha?: number; // decaying visual alpha for drawn sky-to-ground bolt
}

export type TileType =
  | 'deep_ocean'
  | 'close_ocean'
  | 'shallow_water'
  | 'sand'
  | 'soil'
  | 'grass'
  | 'hills'
  | 'mountain'
  | 'snow_peak'
  | 'lava'
  | 'scorched';

export type BiomeType =
  | 'none'
  | 'grassland'
  | 'savanna'
  | 'jungle'
  | 'snow'
  | 'corrupted'
  | 'infernal';

export type FloraType =
  | 'none'
  | 'sapling'
  | 'oak'
  | 'pine'
  | 'snow_pine'
  | 'palm'
  | 'acacia'
  | 'corrupted_tree'
  | 'infernal_tree'
  | 'bush'
  | 'stone_ore'
  | 'gold_ore'
  | 'tnt'
  | 'volcano'
  | 'farm'
  | 'road';

export type RaceType = 'humans' | 'elves' | 'dwarves' | 'orcs';

export type CreatureKind =
  | RaceType
  | 'sheep'
  | 'cow'
  | 'pig'
  | 'wolf'
  | 'bear'
  | 'dragon'
  | 'demon'
  | 'skeleton'
  | 'zombie';

export type UnitRole = 'villager' | 'soldier' | 'king' | 'archer' | 'wild' | 'monster';

export type UnitAiState =
  | 'idle'
  | 'wander'
  | 'gather'
  | 'deliver'
  | 'need_eat'
  | 'need_rest'
  | 'social'
  | 'board_ship'
  | 'attack_unit'
  | 'kite'
  | 'siege_building'
  | 'flee'
  | 'march_war'
  | 'defend_home'
  | 'patrol'
  | 'hunt'
  | 'swim'
  | 'nomad_settle';

export interface PathPoint {
  x: number;
  y: number;
}

export type ResourceType = 'wood' | 'stone' | 'food' | 'gold';

export type BuildingKind =
  | 'campfire'
  | 'tent'
  | 'house'
  | 'hall'
  | 'tower'
  | 'port'
  | 'windmill'
  | 'mine'
  | 'armory'
  | 'market'
  | 'pasture'
  | 'academy'
  | 'citadel';

export type EpochLevel = 1 | 2 | 3 | 4;

export type TechBranch = 'economy' | 'architecture' | 'warfare';

export type TechId =
  | 'gathering'
  | 'agriculture'
  | 'husbandry'
  | 'trade_guilds'
  | 'grand_granaries'
  | 'masonry'
  | 'navigation'
  | 'fortification'
  | 'grand_architecture'
  | 'bronze_working'
  | 'iron_smithing'
  | 'naval_warfare'
  | 'mithril_forging';

export type BoatKind = 'fishing' | 'trade' | 'transport';

export type BoatState = 'docked' | 'boarding' | 'sailing' | 'landing' | 'returning';

export type InteractionKind =
  | 'chat'
  | 'trade'
  | 'cheer'
  | 'spar'
  | 'gift'
  | 'rest'
  | 'eat'
  | 'settle_idea'
  | 'courtship'
  | 'birth';

export type UnitSex = 'M' | 'F';

export type GeneId =
  | 'titan_blood'
  | 'swift_legs'
  | 'iron_skin'
  | 'keen_eye'
  | 'fertile'
  | 'longevity'
  | 'genius_mind'
  | 'berserker_fury'
  | 'hardy_lungs'
  | 'silver_tongue'
  | 'slow_metabolism'
  | 'fragile_bones';

export type GeneSource = 'ancestral' | 'mother' | 'father' | 'both' | 'mutation';

export interface UnitGene {
  id: GeneId;
  potency: 1 | 2 | 3;
  source: GeneSource;
}

export interface GenomeModifiers {
  hpMult: number;
  dmgMult: number;
  speedMult: number;
  armorBonus: number;
  lifespanBonus: number;
  fertilityMult: number;
  researchMult: number;
  hungerMult: number;
  socialMult: number;
  scaleMult: number;
}

export interface LineageRecord {
  id: number;
  name: string;
  familyName: string;
  kind: CreatureKind;
  role: UnitRole;
  sex: UnitSex;
  kingdomId: number;
  bornYear: number;
  diedYear?: number;
  alive: boolean;
  generation: number;
  motherId?: number;
  fatherId?: number;
  partnerId?: number;
  childrenIds: number[];
  friendIds: number[];
  genes: UnitGene[];
}

export interface GenealogyNodeSnapshot {
  id: number;
  name: string;
  familyName: string;
  sex: UnitSex;
  alive: boolean;
  ageOrYears: string;
  generation: number;
  role: UnitRole;
  genesCount: number;
}

export interface FriendSnapshot {
  id: number;
  name: string;
  familyName: string;
  affinity: number;
  alive: boolean;
  isPartner: boolean;
  role: UnitRole;
}

export type TraitId =
  | 'strong'
  | 'giant'
  | 'swift'
  | 'wise'
  | 'blessed'
  | 'fireproof'
  | 'immortal'
  | 'mad';

export type TabId =
  | 'main'
  | 'world'
  | 'civilizations'
  | 'creatures'
  | 'nature'
  | 'destruction';

export type PowerId =
  // Main
  | 'inspect'
  | 'move_camera'
  // World shaping
  | 'deep_ocean'
  | 'shallow_water'
  | 'sand'
  | 'grassland'
  | 'savanna'
  | 'jungle'
  | 'snow'
  | 'corrupted'
  | 'infernal'
  | 'hills'
  | 'mountain'
  | 'trees'
  | 'ore'
  | 'road'
  // Civilizations
  | 'spawn_humans'
  | 'spawn_elves'
  | 'spawn_dwarves'
  | 'spawn_orcs'
  | 'blessing'
  | 'enlighten'
  | 'feast'
  | 'prosperity'
  | 'spite'
  | 'peace'
  | 'alliance'
  | 'rebellion'
  | 'found_city'
  | 'madness'
  // Creatures
  | 'spawn_sheep'
  | 'spawn_cow'
  | 'spawn_pig'
  | 'spawn_wolf'
  | 'spawn_bear'
  | 'spawn_dragon'
  | 'spawn_demon'
  | 'spawn_skeleton'
  | 'spawn_zombie'
  // Nature & Weather
  | 'rain'
  | 'rain_cloud'
  | 'snow_cloud'
  | 'acid_cloud'
  | 'lava'
  | 'volcano'
  | 'lightning'
  | 'tornado'
  | 'earthquake'
  // Destruction
  | 'fire'
  | 'tnt'
  | 'grenade'
  | 'meteor'
  | 'nuke'
  | 'tsar'
  | 'life_eraser';

export type BrushSize = 1 | 3 | 6 | 10;

export interface TileData {
  type: TileType;
  biome: BiomeType;
  flora: FloraType;
  height: number; // 0..1
  fire: number; // 0 = none, > 0 burning seconds remaining
  kingdomId: number; // 0 = unclaimed
  cityId?: number; // 0 or undefined = unclaimed, >0 = owning City id
  variant: number; // 0..255 deterministic visual dither seed
  watered: number; // 0..1 moisture timer
  road?: number; // 0 = none, 1 = dirt path, 2 = paved cobblestone road
  roadWear?: number; // accumulated foot traffic wearing organic trails
}

export interface Unit {
  id: number;
  name: string;
  kind: CreatureKind;
  role: UnitRole;
  kingdomId: number; // 0 = wild/monster
  x: number; // in tile coordinates (float)
  y: number;
  vx: number;
  vy: number;
  hp: number;
  maxHp: number;
  damage: number;
  speed: number;
  age: number;
  kills: number;
  traits: TraitId[];
  facing: number; // -1 left, 1 right
  walkPhase: number;
  attackCooldown: number;
  hitFlash: number;
  koTimer: number; // > 0 means dying topple animation
  targetX: number;
  targetY: number;
  aiTimer: number;
  favorite: boolean;
  onBoat: boolean;
  boatId?: number | null;
  boardingBoatId?: number | null;
  altitude: number; // > 0 for flying dragon
  breathTimer: number; // dragon fire breath cooldown
  carryType?: ResourceType | null;
  carryAmount?: number;
  gatherTx?: number;
  gatherTy?: number;
  workTimer?: number;
  weaponTier?: number; // 0=base, 1=iron, 2=steel, 3=mithril
  armorTier?: number; // 0=none, 1=leather, 2=chainmail, 3=plate
  satiety?: number; // 0..100 (100 = full, <35 = hungry)
  energy?: number; // 0..100 (100 = rested, <28 = tired)
  mood?: number; // 0..100 (100 = joyful)
  social?: number; // 0..100 (100 = fulfilled)
  friendsCount?: number;
  interactionKind?: InteractionKind | null;
  interactionTimer?: number;
  interactionCooldown?: number;
  interactionPartnerId?: number | null;
  activityLabel?: string;
  pastureId?: number | null; // building id for domesticated pasture livestock
  aiState?: UnitAiState;
  path?: PathPoint[];
  pathGoalX?: number;
  pathGoalY?: number;
  pathRepathTimer?: number;
  stuckTimer?: number;
  lastProgressX?: number;
  lastProgressY?: number;
  siegeBuildingId?: number | null;
  cityId?: number;
  isSwimming?: boolean;
  allowSwimPath?: boolean;
  settleTimer?: number; // Countdown before a wandering nomad gets the thought to found a village
  settleThoughtTimer?: number; // Brief pause while displaying the golden idea bubble before founding
  sex?: UnitSex;
  familyName?: string;
  generation?: number;
  motherId?: number;
  fatherId?: number;
  partnerId?: number;
  childrenIds?: number[];
  friendIds?: number[];
  relationships?: Record<number, number>; // unitId -> affinity (-100..+100)
  reproCooldown?: number;
  genes?: UnitGene[];
  maxAge?: number;
}

export interface Building {
  id: number;
  kind: BuildingKind;
  race: RaceType;
  kingdomId: number;
  cityId?: number;
  tx: number;
  ty: number;
  hp: number;
  maxHp: number;
  level: number;
  hitFlash: number;
}

export interface Boat {
  id: number;
  kingdomId: number;
  race: RaceType;
  kind: BoatKind;
  state: BoatState;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  hp: number;
  homePortX: number;
  homePortY: number;
  targetX: number;
  targetY: number;
  targetKingdomId: number;
  passengerIds: number[];
  cargoAmount: number;
  stateTimer: number;
  path?: PathPoint[];
  pathGoalX?: number;
  pathGoalY?: number;
  pathRepathTimer?: number;
}

export interface Caravan {
  id: number;
  kingdomId: number;
  race: RaceType;
  originCityId: number;
  targetKingdomId: number;
  targetCityId: number;
  originX: number;
  originY: number;
  targetX: number;
  targetY: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: number;
  walkPhase: number;
  state: 'outbound' | 'returning';
  cargoGold: number;
  cargoResource: ResourceType;
  cargoAmount: number;
  hp: number;
  path?: PathPoint[];
  pathRepathTimer?: number;
  stuckTimer?: number;
  age: number;
}

export type DiplomacyTrait =
  | 'peaceful'
  | 'expansionist'
  | 'militarist'
  | 'mercantile'
  | 'diplomatic';

export type RelationStatus =
  | 'war'
  | 'hostile'
  | 'neutral'
  | 'friendly'
  | 'allied'
  | 'truce';

export interface DiplomaticFactor {
  label: string;
  delta: number;
}

export interface DiplomaticRelation {
  opinion: number; // -100..+100
  status: RelationStatus;
  truceUntilYear: number;
  tradeCount: number;
  factors: DiplomaticFactor[];
}

export interface City {
  id: number;
  name: string;
  kingdomId: number;
  race: RaceType;
  tx: number;
  ty: number;
  isCapital: boolean;
  loyalty: number; // 0..100
  unrestTimer: number;
  foundedYear: number;
  population: number;
  tileCount: number;
  captureProgress?: number; // 0..100 siege progress toward surrender or total destruction
  capturingKingdomId?: number;
}

export interface Alliance {
  id: number;
  name: string;
  motto: string;
  color: string;
  founderId: number;
  memberIds: number[];
  foundedYear: number;
}

export type WarKind = 'conquest' | 'civil_war' | 'coalition';

export interface WarRecord {
  id: number;
  name: string;
  kind: WarKind;
  startedYear: number;
  attackers: number[];
  defenders: number[];
  attackerCasualties: number;
  defenderCasualties: number;
  warExhaustion: number; // 0..100
}

export interface Kingdom {
  id: number;
  name: string;
  race: RaceType;
  color: string;
  borderColor: string;
  capitalX: number;
  capitalY: number;
  kingId: number | null;
  food: number;
  wood: number;
  stone: number;
  gold: number;
  population: number;
  tileCount: number;
  wars: number[]; // list of enemy kingdom IDs
  foundedYear: number;
  bannerSeed: number;
  buildCooldown: number;
  spawnCooldown: number;
  era?: EpochLevel;
  researchedTechs?: TechId[];
  activeTech?: TechId | null;
  researchProgress?: number;
  priorityTech?: TechId | null;
  researchRate?: number;
  allianceId?: number | null;
  diplomacyTrait?: DiplomacyTrait;
  relations?: Record<number, DiplomaticRelation>;
  warExhaustion?: number;
  rebellionCooldown?: number;
  colonizeCooldown?: number;
  parentKingdomId?: number | null;
}

export interface Cloud {
  id: number;
  kind: 'normal' | 'rain' | 'snow' | 'acid';
  x: number;
  y: number;
  radius: number;
  speed: number;
  life: number;
  maxLife: number;
  dropTimer: number;
}

export interface Tornado {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  angle: number;
}

export interface Projectile {
  id: number;
  kind: 'arrow' | 'fireball' | 'meteor' | 'nuke_bomb' | 'tsar_bomb' | 'grenade';
  x: number;
  y: number;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  progress: number; // 0..1
  duration: number;
  ownerKingdomId: number;
  damage: number;
  altitude: number;
}

export interface Shockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  alpha: number;
  lineWidth: number;
}

export interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  z: number;
  vz: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  gravity: number;
}

export interface WorldEventLog {
  id: number;
  year: number;
  text: string;
  kind: 'kingdom' | 'war' | 'disaster' | 'peace';
}

export interface WorldState {
  width: number;
  height: number;
  seed: number;
  preset: WorldPreset;
  /** Generation options the world was made with; absent means the defaults. */
  terrain?: TerrainOptions;
  /** False stops wild flocks and predators from appearing on their own. */
  wildlife?: boolean;
  tiles: TileData[];
  units: Unit[];
  buildings: Building[];
  boats: Boat[];
  caravans?: Caravan[];
  kingdoms: Kingdom[];
  cities?: City[];
  alliances?: Alliance[];
  activeWars?: WarRecord[];
  clouds: Cloud[];
  tornados: Tornado[];
  projectiles: Projectile[];
  shockwaves: Shockwave[];
  particles: Particle[];
  particleCursor: number;
  nextId: number;
  time: number;
  year: number;
  month: number;
  totalDeaths: number;
  totalExplosions: number;
  terrainDirty: boolean;
  floraDirty: boolean;
  bordersDirty: boolean;
  screenFlash: number;
  screenFlashColor: string;
  trauma: number;
  hitstop: number;
  events: WorldEventLog[];
  weather?: GlobalWeatherState;
  genealogy?: Record<number, LineageRecord>;
}

export interface HudSnapshot {
  year: number;
  month: number;
  population: number;
  creatureCount: number;
  kingdomCount: number;
  buildingCount: number;
  totalDeaths: number;
  totalExplosions: number;
  weather: {
    state: WeatherType;
    label: string;
    description: string;
    cropGrowthPct: number; // e.g. 100, 135, 75
    seaTravelPct: number; // e.g. 100, 85, 50
  };
  topKingdoms: Array<{
    id: number;
    name: string;
    race: RaceType;
    color: string;
    population: number;
    warsCount: number;
    era: EpochLevel;
  }>;
  kingdomsTech: Array<{
    id: number;
    name: string;
    race: RaceType;
    color: string;
    era: EpochLevel;
    population: number;
    wood: number;
    stone: number;
    food: number;
    gold: number;
    researchedTechs: TechId[];
    activeTech: TechId | null;
    researchProgress: number;
    researchCost: number;
    researchRate: number;
    priorityTech: TechId | null;
    hasCoastalAccess: boolean;
    hasOreAccess: boolean;
  }>;
  diplomacy: {
    kingdoms: Array<{
      id: number;
      name: string;
      race: RaceType;
      color: string;
      era: EpochLevel;
      population: number;
      armyCount: number;
      diplomacyTrait: DiplomacyTrait;
      allianceId: number | null;
      allianceName: string | null;
      allianceColor: string | null;
      wars: number[];
      warExhaustion: number;
      cities: Array<{
        id: number;
        name: string;
        isCapital: boolean;
        loyalty: number;
        population: number;
        tx: number;
        ty: number;
      }>;
      relations: Array<{
        otherId: number;
        otherName: string;
        otherColor: string;
        otherRace: RaceType;
        opinion: number;
        status: RelationStatus;
        truceUntilYear: number;
        tradeCount: number;
        factors: DiplomaticFactor[];
      }>;
    }>;
    alliances: Array<{
      id: number;
      name: string;
      motto: string;
      color: string;
      foundedYear: number;
      memberIds: number[];
    }>;
    activeWars: Array<{
      id: number;
      name: string;
      kind: WarKind;
      startedYear: number;
      attackers: number[];
      defenders: number[];
      attackerCasualties: number;
      defenderCasualties: number;
      warExhaustion: number;
    }>;
    recentEvents: WorldEventLog[];
  };
  latestEvent: WorldEventLog | null;
  inspectedUnit: {
    id: number;
    name: string;
    kind: CreatureKind;
    role: UnitRole;
    kingdomId: number;
    kingdomName: string | null;
    kingdomColor: string | null;
    kingdomEra: EpochLevel;
    activeTech: TechId | null;
    activeTechProgressPct: number;
    hp: number;
    maxHp: number;
    damage: number;
    age: number;
    kills: number;
    traits: TraitId[];
    favorite: boolean;
    carryType: ResourceType | null;
    carryAmount: number;
    isWorking: boolean;
    onBoat: boolean;
    weaponTier: number;
    armorTier: number;
    satiety: number;
    energy: number;
    mood: number;
    social: number;
    friendsCount: number;
    activityLabel: string;
    interactionKind: InteractionKind | null;
    sex: UnitSex;
    familyName: string;
    generation: number;
    maxAge: number;
    isChild: boolean;
    genes: UnitGene[];
    genomeModifiers: GenomeModifiers;
    familyTree: {
      grandparents: GenealogyNodeSnapshot[];
      parents: GenealogyNodeSnapshot[];
      siblings: GenealogyNodeSnapshot[];
      partner: GenealogyNodeSnapshot | null;
      children: GenealogyNodeSnapshot[];
      grandchildren: GenealogyNodeSnapshot[];
    };
    friends: FriendSnapshot[];
    kingdomResources: {
      wood: number;
      stone: number;
      food: number;
      gold: number;
    } | null;
    kingdomBuildings: {
      farms: number;
      mines: number;
      ports: number;
      armories: number;
      markets: number;
      pastures: number;
      livestock: number;
      towers: number;
      academies: number;
      citadels: number;
      boats: number;
    } | null;
  } | null;
}
