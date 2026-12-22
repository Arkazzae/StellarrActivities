export const WORLD_WIDTH = 240;
export const WORLD_HEIGHT = 156;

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
  | 'farm';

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

/** What a unit is busy with; the inspector shows it and the brains switch on it. */
export type UnitTask =
  | 'idle'
  | 'walk'
  | 'chop'
  | 'mine'
  | 'farm'
  | 'forage'
  | 'build'
  | 'haul'
  | 'rest'
  | 'chat'
  | 'patrol'
  | 'march'
  | 'fight'
  | 'flee'
  | 'firefight'
  | 'settle'
  | 'graze'
  | 'hunt'
  | 'sail';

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

export type BoatState = 'docked' | 'sailing' | 'fishing' | 'returning';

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
}

/**
 * One creature. Every field exists from birth (see `blankUnit`), so all units
 * share one object shape and the tick stays fast with thousands of them.
 */
export interface Unit {
  id: number;
  kind: CreatureKind;
  role: UnitRole;
  name: string;
  /** Family name; rulers of one house form a dynasty. */
  house: string;
  sex: UnitSex;
  /** 0 for the wild. */
  kingdomId: number;
  cityId: number;
  /** The party (army, raid, settlers, pack) the unit belongs to, 0 for none. */
  partyId: number;
  /** Index into the hostility table; derived from the kingdom or the nature of the beast. */
  side: number;
  /** Position in tiles, and where the unit stood one tick ago: rendering blends the two. */
  x: number;
  y: number;
  px: number;
  py: number;
  /** Tiles per second covered in the last tick. */
  vx: number;
  vy: number;
  facing: number;
  walkPhase: number;
  hp: number;
  maxHp: number;
  damage: number;
  /** Tiles per second on open grass. */
  speed: number;
  /** Attack distance in tiles. */
  reach: number;
  weaponTier: number;
  armorTier: number;
  age: number;
  lifespan: number;
  kills: number;
  traits: TraitId[];
  favorite: boolean;
  /** Set once a unit earned a name of its own in the chronicle. */
  hero: boolean;
  satiety: number;
  energy: number;
  mood: number;
  social: number;
  /** Seconds of plague left; 0 for the healthy. */
  sick: number;
  task: UnitTask;
  /** The tile or thing the task is about. */
  taskX: number;
  taskY: number;
  taskRef: number;
  workTimer: number;
  carryType: ResourceType | null;
  carryAmount: number;
  /** World tick of the next decision. */
  thinkAt: number;
  foeId: number;
  /** How the unit gets where it is going: standing, straight, along `path`, or down a flow field. */
  move: 0 | 1 | 2 | 3;
  goalX: number;
  goalY: number;
  path: number[];
  pathAt: number;
  fieldKey: number;
  stuck: number;
  attackCooldown: number;
  hitFlash: number;
  /** Counts down while the body topples; the unit is gone at zero. */
  koTimer: number;
  onBoat: boolean;
  boatId: number;
  isSwimming: boolean;
  /** Above zero for flyers. */
  altitude: number;
  breathTimer: number;
  interactionKind: InteractionKind | null;
  interactionTimer: number;
}

/** What a party set out to do. */
export type PartyKind = 'army' | 'raid' | 'settlers' | 'refugees' | 'horde' | 'pack' | 'undead' | 'demons' | 'bandits';

export type PartyState = 'muster' | 'march' | 'embark' | 'sail' | 'siege' | 'camp' | 'retreat';

/**
 * A group that moves as one. The anchor walks the flow field and the members
 * keep formation around it, so a thousand marching soldiers cost one route.
 */
export interface Party {
  id: number;
  kind: PartyKind;
  state: PartyState;
  name: string;
  kingdomId: number;
  /** Index into the hostility table, like a unit's. */
  side: number;
  captainId: number;
  x: number;
  y: number;
  px: number;
  py: number;
  /** Heading of the column, a unit vector. */
  dirX: number;
  dirY: number;
  homeCityId: number;
  goalCityId: number;
  goalX: number;
  goalY: number;
  /** Flow field the anchor follows, 0 for none. */
  fieldKey: number;
  size: number;
  /** Head count at the start of the march; losses are read against it. */
  strength: number;
  morale: number;
  timer: number;
  age: number;
  /** World tick of the next decision. */
  thinkAt: number;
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
  /** 0..1 while it is being raised, 1 once it stands. */
  progress: number;
  /** Countdown of whatever the building does: arrows, wages, nets. */
  timer: number;
}

export interface Boat {
  id: number;
  kingdomId: number;
  race: RaceType;
  kind: BoatKind;
  state: BoatState;
  x: number;
  y: number;
  px: number;
  py: number;
  vx: number;
  vy: number;
  hp: number;
  /** The harbor it belongs to. */
  cityId: number;
  targetCityId: number;
  partyId: number;
  goalX: number;
  goalY: number;
  fieldKey: number;
  passengerIds: number[];
  cargo: number;
  timer: number;
}

export interface Caravan {
  id: number;
  kingdomId: number;
  race: RaceType;
  originCityId: number;
  targetCityId: number;
  x: number;
  y: number;
  px: number;
  py: number;
  facing: number;
  walkPhase: number;
  returning: boolean;
  gold: number;
  hp: number;
  age: number;
  stuck: number;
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
  /** The people who live there; it can differ from the kingdom's after a conquest. */
  race: RaceType;
  tx: number;
  ty: number;
  isCapital: boolean;
  /** 0..100 loyalty to the crown. */
  loyalty: number;
  foundedYear: number;
  population: number;
  housing: number;
  /** Tiles claimed, and how far the claim reaches. */
  tileCount: number;
  radius: number;
  /** Births saved up; a child is born at one. */
  growth: number;
  /** Seconds until the council plans the next building. */
  buildTimer: number;
  /** Seconds of unrest, plague and celebration left. */
  unrest: number;
  plague: number;
  festival: number;
  /** World time of the last enemy blow inside the walls. */
  alarmAt: number;
  /** The quay: the land tile and the water tile beside it, -1 when landlocked. */
  quay: number;
  quaySea: number;
  captureProgress: number; // 0..100 siege progress toward surrender
  capturingKingdomId: number;
}

export interface Alliance {
  id: number;
  name: string;
  color: string;
  founderId: number;
  memberIds: number[];
  foundedYear: number;
}

export type WarKind = 'conquest' | 'raid' | 'revenge' | 'independence' | 'civil_war' | 'coalition';

export interface WarRecord {
  id: number;
  name: string;
  kind: WarKind;
  startedYear: number;
  /** World time of the declaration and of the last blow struck in it. */
  startedAt: number;
  lastBlowAt: number;
  attackers: number[];
  defenders: number[];
  attackerCasualties: number;
  defenderCasualties: number;
  /** The city the war is about, 0 when any will do. */
  goalCityId: number;
  /** Cities taken by each side; it decides the terms. */
  attackerScore: number;
  defenderScore: number;
  warExhaustion: number; // 0..100
}

export interface Kingdom {
  id: number;
  name: string;
  race: RaceType;
  color: string;
  borderColor: string;
  /** Slot in the hostility table, 1..40. */
  slot: number;
  capitalX: number;
  capitalY: number;
  capitalCityId: number;
  kingId: number;
  /** The reigning family, and how many of them have ruled. */
  house: string;
  reign: number;
  /** World time the ruler took the throne. */
  crownedAt: number;
  food: number;
  wood: number;
  stone: number;
  gold: number;
  population: number;
  soldiers: number;
  tileCount: number;
  wars: number[]; // list of enemy kingdom IDs
  foundedYear: number;
  bannerSeed: number;
  era: EpochLevel;
  researchedTechs: TechId[];
  activeTech: TechId | null;
  researchProgress: number;
  priorityTech: TechId | null;
  researchRate: number;
  allianceId: number | null;
  diplomacyTrait: DiplomacyTrait;
  relations: Record<number, DiplomaticRelation>;
  warExhaustion: number;
  /** Seconds before the realm starts another war, colony or revolt of its own accord. */
  warCooldown: number;
  colonyCooldown: number;
  /** World time before which no new offensive sets out. */
  musterAt: number;
  /** Seconds the crown has gone hungry. */
  famine: number;
  parentKingdomId: number;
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
  /** Side slot and unit that loosed it, 0 for the heavens. */
  ownerSide: number;
  ownerId: number;
  targetId: number;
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

export type WorldEventKind = 'kingdom' | 'war' | 'disaster' | 'peace' | 'omen';

/** Names, numbers and vocabulary keys an event is told with. */
export type EventArgs = Record<string, string | number>;

/**
 * One line of the chronicle. The simulation records what happened (`key` and
 * `args`) and where; the interface words it in the reader's language.
 */
export interface WorldEventLog {
  id: number;
  year: number;
  kind: WorldEventKind;
  key: string;
  args: EventArgs;
  /** Tile the event happened at, -1 when it concerns the whole world. */
  x: number;
  y: number;
  /** 1 a footnote, 2 news, 3 history in the making. */
  weight: 1 | 2 | 3;
  /** Chronicle lines of older saves were stored as finished text. */
  text?: string;
}

/** Signs in the sky: long spells that bend the rules for everyone. */
export type OmenId =
  | 'comet'
  | 'long_winter'
  | 'golden_harvest'
  | 'black_sun'
  | 'aurora'
  | 'red_moon'
  | 'great_drought'
  | 'starfall';

export interface OmenState {
  id: OmenId | null;
  /** Seconds left of the omen, or of the quiet before the next one. */
  timer: number;
  duration: number;
  /** 0..1, blended in and out for the light over the world. */
  strength: number;
  last: OmenId | null;
}

/** What the storyteller remembers between beats. */
export interface StoryState {
  /** 0 a sleepy world, 100 a world on fire. */
  tension: number;
  nextBeat: number;
  /** World time each kind of beat was last told. */
  told: Record<string, number>;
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
  caravans: Caravan[];
  parties: Party[];
  kingdoms: Kingdom[];
  cities: City[];
  alliances: Alliance[];
  activeWars: WarRecord[];
  clouds: Cloud[];
  tornados: Tornado[];
  projectiles: Projectile[];
  shockwaves: Shockwave[];
  particles: Particle[];
  particleCursor: number;
  nextId: number;
  /** Simulated seconds since the beginning. */
  time: number;
  year: number;
  month: number;
  totalDeaths: number;
  totalExplosions: number;
  screenFlash: number;
  screenFlashColor: string;
  trauma: number;
  events: WorldEventLog[];
  weather: GlobalWeatherState;
  omen: OmenState;
  story: StoryState;
}

/** What the top bar shows; cheap enough to rebuild several times a second. */
export interface HudSnapshot {
  year: number;
  month: number;
  population: number;
  creatureCount: number;
  kingdomCount: number;
  buildingCount: number;
  totalDeaths: number;
  totalExplosions: number;
  weather: WeatherType;
  omen: OmenId | null;
  /** Harvest and sailing under this sky, in percent of a clear day. */
  crops: number;
  sea: number;
  latestEvent: WorldEventLog | null;
}

export interface KingdomTechView {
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
}

export interface DiplomacySnapshot {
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
  alliances: Alliance[];
  activeWars: WarRecord[];
  recentEvents: WorldEventLog[];
}
