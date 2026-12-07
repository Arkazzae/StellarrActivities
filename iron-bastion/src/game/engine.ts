import { AI_TECH_TIERS, ARCHETYPE_COMBAT, attackCycleSec, BASE_ARTILLERY, DIFFICULTY_SPECS, EVEN_SPEC, TECH_GAIN, AI_TECH_MAX, techLoadout } from './aiBalance.ts';
import type { DifficultySpec } from './aiBalance.ts';
import { computeTacticalSteering, evaluateFactionTactic, selectTacticalObjective } from './aiTactics.ts';
import { BASE_CLASS_SWAP_COST, BASE_DOCK_RADIUS_TILES, BASE_INSTANT_REPAIR_COST, computeFactionSpawnIntervalSec, computePlayerRespawnSec } from './evolution.ts';
import { buildArena, buildDistrict, DISTRICTS, tileCenter } from './maps.ts';
import type { ParsedDistrict } from './maps.ts';
import { applyDockCommand, COMMAND_LINK_RANGE_TILES, DASH_RAM_DAMAGE, defaultWorkshop, deriveMods, ERA_COOLDOWN_SEC, FRAME_SPECS, frameForBlueprint, mountedParts, pickWreckPart, RADAR_VISION_BONUS, SHIELD_REGEN_SEC, STORAGE_SLOTS, WRECK_DROP_CHANCE, WRECK_PART_VALUE } from './parts.ts';
import type { DockCommand, DockResult, FrameId, PartId, TankMods, Workshop } from './parts.ts';
import { AI_TACTIC_LIST, AI_TACTIC_META, ALL_FACTIONS, DEFAULT_CUSTOMIZATION, ENEMY_FACTIONS, FACTION_META, FogState, GRID_COLS, GRID_ROWS, TANK_CLASSES, TILE_SIZE, TileType, VIEW_HEIGHT, VIEW_WIDTH } from './types.ts';
import type { AiTactic, BaseHudState, BaseTurret, BurningTile, Decal, Difficulty, DockOrder, EnemyArchetype, ExplosiveBarrel, Faction, FactionBase, FloatingText, GameAudioEvent, GamePhase, HudSnapshot, HumanCrew, InputState, MortarStrike, PartDrop, Particle, PlayerTank, PoiOwner, PoiPoint, PowerUpPickup, PowerUpType, Projectile, RadarPing, RunSnapshot, SonarWave, TankClassId, TankClassSpec, TankCustomization, TileCell, UnitTank, VfxEvent, WeatherType, HumanInput, MatchMode } from './types.ts';
import { buildWeatherHudState, computeEffectiveWeatherModifiers, createWeatherState, setWeatherImmediate, stepWeatherState, transitionWeatherTo, WEATHER_SPECS } from './weather.ts';
import type { EffectiveWeatherModifiers, WeatherState } from './weather.ts';
import { BATTLE_TEXTS, type BattleLocale, type BattleTexts } from './battleText.ts';

const PARTICLE_POOL_SIZE = 260;
const DECAL_POOL_SIZE = 240;
const FLOATING_TEXT_POOL_SIZE = 36;
const RADAR_PING_POOL_SIZE = 28;
const COMBO_WINDOW_SEC = 5.5;
const PLAYER_RADIUS = 6.0;
/** How long a wreck's part waits on the ground. */
const PART_DROP_LIFE_SEC = 30;
/** How long thermite keeps a forest tile burning before it is open ground. */
const FOREST_BURN_SEC = 6;
/** How long a tracer hit keeps the target lit on radar. */
const TRACER_REVEAL_SEC = 8;

/** What kind of hit lands: reactive blocks stop direct rounds, mesh stops splash. */
type HitKind = 'direct' | 'splash' | 'fire' | 'ram';

/** A networked human tank drives the solo assault hull; its parts do the rest. */
const CREW_CLASS: TankClassId = 'assault';
/** How long a knocked-out human tank waits before it rolls out of its HQ again. */
const CREW_RESPAWN_SEC = 4;
/** Every purse a networked match opens with. */
/** A target an AI gunner has picked, with how it is moving. */
interface HostileContact {
  x: number;
  y: number;
  dist: number;
  vx: number;
  vy: number;
}

const MATCH_START_SCRAP = 80;

/** Who pulls the trigger and with what: the solo player and human crews share one shot builder. */
interface ShotSource {
  x: number;
  y: number;
  angle: number;
  faction: Faction;
  fromPlayer: boolean;
  byHuman: boolean;
  cls: TankClassSpec;
  heavyHull: boolean;
  mods: TankMods;
  frame: FrameId;
  overdrive: boolean;
  piercer: boolean;
  artillery: boolean;
  aimActive: boolean;
  aimX: number;
  aimY: number;
}

/** What one networked match is built from: the start message, identical on every peer. */
export interface MatchBuildOptions {
  mode: MatchMode;
  seed: number;
  difficulty?: Difficulty;
  weather?: WeatherType | null;
  players: ReadonlyArray<{ faction: Faction; peerId: string }>;
}

/** Forward turret spotlight half-angle in radians (~30 deg each side) */
export const VISION_CONE_HALF_ANGLE = 0.54;

export interface EngineCallbacks {
  onAudio?: (event: GameAudioEvent) => void;
}

export class GameEngine {
  public phase: GamePhase = 'title';
  /** Match shape: solo run, cooperative alliance or free-for-all arena. */
  public mode: MatchMode = 'solo';
  /** Live grid extents of the loaded district or arena. */
  public gridCols = GRID_COLS;
  public gridRows = GRID_ROWS;
  /** Per-faction kill scores for the multiplayer modes. */
  public factionScores: Record<Faction, number> = { blue: 0, red: 0, green: 0, violet: 0 };
  /** Human-driven input frames keyed by unit id, fed before every step. */
  public humanInputs: Map<number, HumanInput> = new Map();
  /** The unit id this client steers, for HUD and camera focus. */
  public focusedUnitId: number | null = null;
  public difficulty: Difficulty = 'standard';
  public selectedClass: TankClassId = 'assault';
  public customization: TankCustomization = { ...DEFAULT_CUSTOMIZATION };
  public sectorIndex = 0;

  public tiles: TileCell[] = [];
  /** 0 = Unexplored, 1 = Explored memory, 2 = Actively Visible */
  public fogGrid: Uint8Array = new Uint8Array(this.gridCols * this.gridRows);
  /** Smoothly interpolated per-tile shroud opacity (0..0.94) to eliminate any flicker */
  public fogOpacity: Float32Array = new Float32Array(this.gridCols * this.gridRows);
  public exploredTilesCount = 0;

  public player: PlayerTank;
  public bases!: Record<Faction, FactionBase>;
  public turrets: BaseTurret[] = [];
  public pois: PoiPoint[] = [];
  public units: UnitTank[] = [];
  public projectiles: Projectile[] = [];
  public mortars: MortarStrike[] = [];
  public barrels: ExplosiveBarrel[] = [];
  public pickups: PowerUpPickup[] = [];

  /** The Alliance (blue) purse: the solo player's and the shared co-op scrap. */
  public scrap = 80;
  /** Purses of the other factions, used when humans drive them in FFA. */
  public rivalScrap: Record<Faction, number> = { blue: 0, red: 0, green: 0, violet: 0 };
  /**
   * Each side's war effort in tech points (aiBalance.ts): a new AI tank rolls
   * out with every tier up to floor(points). Seeded from the district and the
   * difficulty, then earned with kills, POIs, HQs and time.
   */
  public factionTech: Record<Faction, number> = { blue: 0, red: 0, green: 0, violet: 0 };
  /** The solo player's parts, storage and built frames; it survives districts and respawns. */
  public workshop: Workshop = defaultWorkshop();
  /** Stats derived from the solo player's loadout, refreshed on every dock change. */
  public playerMods: TankMods = deriveMods(defaultWorkshop().loadout);
  /** Frame blueprints each faction holds (the enemy factions whose HQ fell). */
  public blueprints: Record<Faction, Faction[]> = { blue: [], red: [], green: [], violet: [] };
  public partDrops: PartDrop[] = [];
  public burningTiles: BurningTile[] = [];
  /** Solo and co-op: only the first enemy HQ in a district hands over its blueprint. */
  /** Frame blueprints taken in this district: one per district, two on the FFA map. */
  /** Derived stats per (immutable) crew workshop. */
  private readonly crewModsCache = new WeakMap<Workshop, TankMods>();
  private trophiesThisDistrict: Record<Faction, number> = { blue: 0, red: 0, green: 0, violet: 0 };
  /** The player's last world-space aim point, where the 120 mm mortar lands. */
  private playerAimX = 0;
  private playerAimY = 0;
  private playerAimActive = false;

  public sonarWave: SonarWave = {
    active: false,
    x: 0,
    y: 0,
    radius: 0,
    maxRadius: TILE_SIZE * 15,
    alpha: 0,
  };

  public weather: WeatherState = createWeatherState('clear');
  public forcedInitialWeather: WeatherType | null = null;
  /** Match settings pin the weather: no mid-run cycling when true. */
  public weatherLocked = false;

  public radarPings: RadarPing[] = [];
  private pingCursor = 0;
  public particles: Particle[] = [];
  private particleCursor = 0;
  public decals: Decal[] = [];
  private decalCursor = 0;
  public floatingTexts: FloatingText[] = [];
  private floatingTextCursor = 0;
  public vfxEvents: VfxEvent[] = [];

  /** Smooth camera top-left corner in world coordinates */
  public camX = 0;
  public camY = 0;

  public score = 0;
  public bestScore = 0;
  public killsInSector = 0;
  public turretsDestroyedInSector = 0;
  public combo = 0;
  public comboTimer = 0;
  public maxCombo = 0;
  public sectorElapsedSec = 0;

  public empTimer = 0;
  public hitstopTimer = 0;
  public cameraTrauma = 0;
  public screenFlashAlpha = 0;
  public screenFlashColor = '#ffffff';
  public bannerText: string | null = null;
  public bannerTimer = 0;

  public lastRunSnapshot: RunSnapshot | null = null;

  public allyTacticOverride: AiTactic | null = null;
  private maxUnitsPerFaction = 9;
  private factionMix: Record<Faction, EnemyArchetype[]> = {
    blue: ['scout', 'bruiser', 'vanguard'],
    red: ['bruiser', 'vanguard', 'scout', 'mortar'],
    green: ['scout', 'vanguard', 'bruiser'],
    violet: ['mortar', 'vanguard', 'bruiser'],
  };
  private prevBaseShieldState: Record<Faction, boolean> = {
    blue: true,
    red: true,
    green: true,
    violet: true,
  };
  private shieldNoticeCooldown = 0;
  private fogRecomputeTimer = 0;
  private lastFogPlayerX = -999;
  private lastFogPlayerY = -999;
  private nextEntityId = 1;
  private beatTimer = 0;
  private pendingOutcome: {
    outcome: 'gameover' | 'sector_clear' | 'victory';
    reason: RunSnapshot['reason'];
  } | null = null;
  private rngState: number;
  private callbacks: EngineCallbacks;
  /** Localised battle strings (floating texts, banners); never feeds the sim. */
  public texts: BattleTexts;
  public simTime = 0;

  constructor(options?: {
    seed?: number;
    bestScore?: number;
    callbacks?: EngineCallbacks;
    locale?: BattleLocale;
  }) {
    this.rngState = (options?.seed ?? 0x51a7f3) >>> 0;
    this.bestScore = options?.bestScore ?? 0;
    this.callbacks = options?.callbacks ?? {};
    this.texts = BATTLE_TEXTS[options?.locale ?? 'pl'];

    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        size: 2,
        life: 0,
        maxLife: 1,
        color: '#ffffff',
        drag: 4,
        shape: 'square',
      });
    }
    for (let i = 0; i < DECAL_POOL_SIZE; i++) {
      this.decals.push({
        active: false,
        x: 0,
        y: 0,
        angle: 0,
        kind: 'tread',
        alpha: 0.3,
        size: 8,
      });
    }
    for (let i = 0; i < FLOATING_TEXT_POOL_SIZE; i++) {
      this.floatingTexts.push({
        active: false,
        x: 0,
        y: 0,
        vy: -12,
        text: '',
        color: '#fbbf24',
        life: 0,
        maxLife: 0.9,
      });
    }
    for (let i = 0; i < RADAR_PING_POOL_SIZE; i++) {
      this.radarPings.push({
        active: false,
        x: 0,
        y: 0,
        life: 0,
        maxLife: 1.1,
        color: '#f87171',
      });
    }

    this.player = this.createPlayerForClass(this.selectedClass, (this.gridCols * TILE_SIZE) / 2, (this.gridRows * TILE_SIZE) / 2);
    this.loadSector(0, false);
  }

  /** The rng cursor, exposed for match snapshots and resync. */
  public rngCursor(): number {
    return this.rngState;
  }

  public restoreRng(state: number): void {
    this.rngState = state >>> 0;
  }

  private rand(): number {
    this.rngState = (this.rngState + 0x6d2b79f5) >>> 0;
    let t = this.rngState;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  private emitAudio(event: GameAudioEvent): void {
    this.callbacks.onAudio?.(event);
  }

  private createPlayerForClass(
    tankClass: TankClassId,
    x: number,
    y: number,
    deaths = 0,
  ): PlayerTank {
    const spec = TANK_CLASSES[tankClass];
    this.playerMods = deriveMods(this.workshop.loadout);
    const mods = this.playerMods;
    const cust = this.customization;
    // Difficulty strengthens the hostile AI; it never trims the player's own hull.
    const baseMaxHp = spec.maxHp;
    const maxHp = baseMaxHp + mods.hpBonus;
    const maxAutoShield = mods.autoShield;

    return {
      tankClass,
      customization: { ...cust },
      frame: this.workshop.loadout.frame,
      inBaseZone: true,
      deaths,
      respawnTimer: 0,
      respawnDuration: 0,
      x,
      y,
      vx: 0,
      vy: 0,
      radius: tankClass === 'heavy' ? 6.5 : tankClass === 'recon' ? 5.6 : PLAYER_RADIUS,
      hullAngle: -Math.PI / 4,
      turretAngle: -Math.PI / 4,
      hp: maxHp,
      maxHp,
      shieldHp: Math.min(5, maxAutoShield),
      maxAutoShield,
      shieldRegenTimer: 0,
      lastDamageAge: 10,
      fireCooldown: 0,
      recoil: 0,
      dashCooldown: 0,
      dashMaxCooldown: spec.dashCooldown * mods.dashCooldownMult,
      dashTimer: 0,
      dashDirX: 0.707,
      dashDirY: -0.707,
      sonarCooldown: 0,
      sonarMaxCooldown: spec.sonarCooldown * Math.pow(0.85, mods.radarLevel),
      invulnTimer: 0,
      hitFlashTimer: 0,
      treadDist: 0,
      lastTreadMarkDist: 0,
      fireBuffer: 0,
      dashBuffer: 0,
      overdriveTimer: 0,
      piercerTimer: 0,
      artilleryTimer: 0,
      turboTimer: 0,
      aimOpticsTimer: 0,
      enemyTrackerTimer: 0,
      baseHealTimer: 0,
      eraTimer: 0,
      meshToggle: false,
      ramHits: [],
    };
  }

  public startNewGame(
    difficulty?: Difficulty,
    startSector = 0,
    tankClass?: TankClassId,
    customization?: TankCustomization,
  ): void {
    this.mode = 'solo';
    if (difficulty) this.difficulty = difficulty;
    if (tankClass) this.selectedClass = tankClass;
    if (customization) this.customization = { ...customization };
    this.score = 0;
    this.scrap = 80;
    this.rivalScrap = { blue: 0, red: 0, green: 0, violet: 0 };
    this.workshop = defaultWorkshop();
    this.blueprints = { blue: [], red: [], green: [], violet: [] };
    this.allyTacticOverride = null;
    this.maxCombo = 0;
    this.lastRunSnapshot = null;
    this.loadSector(startSector, true);
  }

  public advanceNextSector(): void {
    const nextIdx = (this.sectorIndex + 1) % DISTRICTS.length;
    this.lastRunSnapshot = null;
    // The workshop (parts, storage, frames, blueprints) rides into the next district with bonus scrap.
    this.scrap += 140;
    this.loadSector(nextIdx, true);
  }

  public loadSector(index: number, enterPlaying: boolean): void {
    const clampedIdx = Math.max(0, Math.min(DISTRICTS.length - 1, index));
    this.sectorIndex = clampedIdx;
    this.applyParsedDistrict(buildDistrict(DISTRICTS[clampedIdx]), enterPlaying);
  }

  /**
   * The FFA arena: symmetric 48×32 duel field, four HQs, no POI and no AI
   * garrison — every faction slot is a human tank or stays empty.
   */
  public loadArena(): void {
    this.mode = 'ffa';
    this.scrap = MATCH_START_SCRAP;
    this.rivalScrap = { blue: MATCH_START_SCRAP, red: MATCH_START_SCRAP, green: MATCH_START_SCRAP, violet: MATCH_START_SCRAP };
    this.blueprints = { blue: [], red: [], green: [], violet: [] };
    this.applyParsedDistrict(buildArena(), true);
    for (const f of ALL_FACTIONS) this.bases[f].shielded = false;
    this.player.hp = 0;
    this.player.respawnTimer = 0;
  }

  private applyParsedDistrict(parsed: ParsedDistrict, enterPlaying: boolean): void {
    this.gridCols = parsed.cols ?? GRID_COLS;
    this.gridRows = parsed.rows ?? GRID_ROWS;
    this.tiles = parsed.tiles;
    this.fogGrid = new Uint8Array(this.gridCols * this.gridRows);
    this.fogOpacity = new Float32Array(this.gridCols * this.gridRows);
    this.fogOpacity.fill(0.94);
    this.exploredTilesCount = 0;
    this.fogRecomputeTimer = 0;
    this.lastFogPlayerX = -999;
    this.lastFogPlayerY = -999;

    this.player = this.createPlayerForClass(
      this.selectedClass,
      parsed.playerSpawn.x,
      parsed.playerSpawn.y,
      0,
    );
    this.trophiesThisDistrict = { blue: 0, red: 0, green: 0, violet: 0 };

    this.factionMix = parsed.factionMix;
    this.maxUnitsPerFaction = parsed.maxUnitsPerFaction;
    for (const f of ALL_FACTIONS) this.factionTech[f] = this.startingTech(f);

    this.bases = {} as Record<Faction, FactionBase>;
    this.turrets = [];

    const initialTactics: Record<Faction, AiTactic> = {
      blue: this.allyTacticOverride ?? 'blitz',
      red: 'blitz',
      green: 'flank',
      violet: 'siege',
    };

    for (const faction of ALL_FACTIONS) {
      const pb = parsed.bases[faction];
      const spec = this.sideSpec(faction);
      const baseHp = spec.hqHp;
      const turretHp = spec.turretHp;
      const baseSpawnInterval = faction === 'blue' ? 6.0 : 6.2 - spec.spawnHaste;
      this.bases[faction] = {
        faction,
        col: pb.col,
        row: pb.row,
        x: pb.x,
        y: pb.y,
        spawnX: pb.spawnX,
        spawnY: pb.spawnY,
        hp: baseHp,
        maxHp: baseHp,
        destroyed: false,
        shielded: true,
        hitFlashTimer: 0,
        shieldPingTimer: 0,
        spawnTimer: 3.4 + this.rand() * 2.2,
        spawnInterval: baseSpawnInterval,
        spawnQueueIndex: 0,
        totalLosses: 0,
        currentRespawnDelay: baseSpawnInterval,
        tactic: initialTactics[faction],
        tacticTimer: 8 + this.rand() * 5,
      };
      this.prevBaseShieldState[faction] = true;

      for (const spot of pb.turretSpots) {
        const initAngle = Math.atan2((this.gridRows * TILE_SIZE) / 2 - spot.y, (this.gridCols * TILE_SIZE) / 2 - spot.x);
        this.turrets.push({
          id: this.nextEntityId++,
          faction,
          col: spot.col,
          row: spot.row,
          x: spot.x,
          y: spot.y,
          radius: 6.2,
          angle: initAngle,
          hp: turretHp,
          maxHp: turretHp,
          destroyed: false,
          fireCooldown: 0.9 + this.rand() * 0.7,
          telegraphTimer: 0,
          telegraphMax: 0.42,
          targetX: (this.gridCols * TILE_SIZE) / 2,
          targetY: (this.gridRows * TILE_SIZE) / 2,
          recoil: 0,
          hitFlashTimer: 0,
        });
      }

      for (const spot of pb.artillerySpots) {
        const initAngle = Math.atan2((this.gridRows * TILE_SIZE) / 2 - spot.y, (this.gridCols * TILE_SIZE) / 2 - spot.x);
        const artilleryHp = Math.round(turretHp * BASE_ARTILLERY.hpMult);
        this.turrets.push({
          id: this.nextEntityId++,
          faction,
          col: spot.col,
          row: spot.row,
          x: spot.x,
          y: spot.y,
          radius: 7.5,
          angle: initAngle,
          hp: artilleryHp,
          maxHp: artilleryHp,
          destroyed: false,
          fireCooldown: 3 + this.rand() * 3,
          telegraphTimer: 0,
          telegraphMax: BASE_ARTILLERY.telegraph,
          targetX: (this.gridCols * TILE_SIZE) / 2,
          targetY: (this.gridRows * TILE_SIZE) / 2,
          recoil: 0,
          hitFlashTimer: 0,
          kind: 'artillery',
        });
      }
    }

    // Each of the 4 factions starts owning its 3 defensive shield POIs (12 total)
    this.pois = parsed.pois.map((p) => ({
      id: this.nextEntityId++,
      label: p.label,
      name: p.name,
      homeFaction: p.homeFaction,
      col: p.col,
      row: p.row,
      x: p.x,
      y: p.y,
      radius: TILE_SIZE * 1.85,
      owner: p.homeFaction,
      capturingFaction: p.homeFaction,
      progress: 100,
      contested: false,
      pulsePhase: this.rand() * Math.PI * 2,
    }));

    this.barrels = parsed.barrels.map((b) => ({
      id: this.nextEntityId++,
      col: b.col,
      row: b.row,
      x: b.x,
      y: b.y,
      radius: 5.8,
      exploded: false,
    }));

    this.units = parsed.initialUnits.map((init) =>
      this.createUnit(init.faction, init.x, init.y, init.archetype, init.dropper),
    );

    this.projectiles = [];
    this.mortars = [];
    this.pickups = [];
    this.partDrops = [];
    this.burningTiles = [];
    this.sonarWave.active = false;

    // Seed 2 forward tactical recon power-ups near Blue's outer avenues (Sight-Lines & Off-Screen Arrows)
    const bluePois = this.pois.filter((p) => p.homeFaction === 'blue');
    if (bluePois[0]) {
      this.spawnPowerUp('enemy_tracker', bluePois[0].x + TILE_SIZE * 2, bluePois[0].y - TILE_SIZE * 1.5);
    }
    if (bluePois[1]) {
      this.spawnPowerUp('aim_optics', bluePois[1].x + TILE_SIZE * 1.5, bluePois[1].y - TILE_SIZE * 2);
    }

    for (const p of this.particles) p.active = false;
    for (const d of this.decals) d.active = false;
    for (const ft of this.floatingTexts) ft.active = false;
    for (const rp of this.radarPings) rp.active = false;
    this.vfxEvents = [];

    for (const f of ALL_FACTIONS) this.factionScores[f] = 0;
    this.humanInputs.clear();
    this.focusedUnitId = null;
    this.shieldNoticeCooldown = 0;
    this.killsInSector = 0;
    this.turretsDestroyedInSector = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.sectorElapsedSec = 0;
    this.empTimer = 0;
    this.hitstopTimer = 0;
    this.cameraTrauma = 0;
    this.screenFlashAlpha = 0;
    this.beatTimer = 0;
    this.pendingOutcome = null;

    const defaultWeather: WeatherType =
      this.forcedInitialWeather ??
      (this.sectorIndex === 0 ? 'clear' : this.sectorIndex === 1 ? 'light_rain' : 'dense_fog');
    setWeatherImmediate(this.weather, defaultWeather, () => this.rand());

    this.bannerText =
      this.mode === 'ffa'
        ? this.texts.ffaBanner
        : this.texts.startBanner(this.sectorIndex, this.selectedClass);
    this.bannerTimer = 2.6;

    this.snapCameraToPlayer();
    this.recomputeFogOfWar(0, true);

    if (enterPlaying) {
      this.phase = 'playing';
    }
  }

  /** The difficulty a side fights at: the hostile AI gets the edge, allies and FFA stay even. */
  public sideSpec(faction: Faction): DifficultySpec {
    return this.mode !== 'ffa' && faction !== 'blue' ? DIFFICULTY_SPECS[this.difficulty] : EVEN_SPEC;
  }

  /** Tech points a side opens the district with: campaign progress plus the hostile head start. */
  private startingTech(faction: Faction): number {
    if (this.mode === 'ffa') return 0;
    return Math.min(AI_TECH_MAX, this.sectorIndex * TECH_GAIN.perSector + this.sideSpec(faction).techStart);
  }

  /** The tech level a side's next tank rolls out with. */
  public techLevelOf(faction: Faction): number {
    return Math.max(0, Math.min(AI_TECH_MAX, Math.floor(this.factionTech[faction] + 1e-6)));
  }

  /** Credit a side's war effort; hostile sides research faster on harder settings. */
  private gainTech(faction: Faction | null | undefined, amount: number): void {
    if (!faction || this.mode === 'ffa') return;
    const before = this.techLevelOf(faction);
    this.factionTech[faction] = Math.min(AI_TECH_MAX, this.factionTech[faction] + amount * this.sideSpec(faction).techRate);
    const after = this.techLevelOf(faction);
    if (after > before && faction !== 'blue') {
      // A rival rolling out better tanks is worth a banner, unless one is up.
      if (this.bannerTimer <= 0) {
        this.bannerText = this.texts.techBanner(faction, after, AI_TECH_TIERS[after - 1].part);
        this.bannerTimer = 2.4;
      }
    }
  }

  private createUnit(
    faction: Faction,
    x: number,
    y: number,
    archetype: EnemyArchetype,
    isDropper: boolean,
  ): UnitTank {
    const base = ARCHETYPE_COMBAT[archetype];
    const spec = this.sideSpec(faction);
    const tech = this.mode === 'ffa' ? 0 : this.techLevelOf(faction);
    const kit = techLoadout(tech);
    const hp = base.hp + spec.hpBonus + kit.hpBonus;
    const speed = base.speed * spec.speedMult * kit.speedMult;
    const radius = base.radius;

    const startAngle = Math.atan2((this.gridRows * TILE_SIZE) / 2 - y, (this.gridCols * TILE_SIZE) / 2 - x);
    return {
      id: this.nextEntityId++,
      faction,
      archetype,
      x,
      y,
      vx: 0,
      vy: 0,
      radius,
      hullAngle: startAngle,
      turretAngle: startAngle,
      hp,
      maxHp: hp,
      speed,
      aiState: 'patrol',
      stateTimer: 0,
      moveDirX: Math.cos(startAngle),
      moveDirY: Math.sin(startAngle),
      repathTimer: 0.35 + this.rand() * 0.6,
      fireCooldown: 1.0 + this.rand() * 0.9,
      telegraphDuration: 0.5,
      telegraphTargetX: x,
      telegraphTargetY: y,
      hasAttackToken: false,
      recoil: 0,
      hitFlashTimer: 0,
      treadDist: 0,
      lastTreadMarkDist: 0,
      koTimer: 0,
      koSpin: 0,
      isEliteDropper: faction !== 'blue' && isDropper,
      burstRemaining: 0,
      assignedPoiId: null,
      sonarRevealTimer: 0,
      flankSide: this.rand() < 0.5 ? -1 : 1,
      dashCooldown: 0,
      dashMaxCooldown: 2.2,
      sonarCooldown: 0,
      sonarMaxCooldown: 6.0,
      fireBuffer: 0,
      dashBuffer: 0,
      dashTimer: 0,
      dashDirX: 0,
      dashDirY: 0,
      invulnTimer: 0,
      retreating: false,
      tech,
      burstTimer: 0,
      eraTimer: 0,
      boostTimer: 0,
    };
  }

  /** Scrap in a faction's wallet: the Alliance spends `scrap`, rivals keep their own purse. */
  public scrapOf(faction: Faction): number {
    return faction === 'blue' ? this.scrap : this.rivalScrap[faction];
  }

  private grantScrap(faction: Faction, amount: number): void {
    if (faction === 'blue') this.scrap = Math.max(0, this.scrap + amount);
    else this.rivalScrap[faction] = Math.max(0, this.rivalScrap[faction] + amount);
  }

  /**
   * One dock action for the solo player: buy, mount, store, scrap a part, or
   * build/switch a frame. Swaps between parts already owned are free; only the
   * catalog and frame builds cost scrap. Works only while parked in the HQ zone.
   */
  public dockCommand(cmd: DockCommand): DockResult {
    const refuse = (reason: DockResult['reason']): DockResult => ({
      ok: false,
      reason,
      workshop: this.workshop,
      scrapDelta: 0,
    });
    if (this.phase !== 'playing' || this.player.hp <= 0 || this.player.respawnTimer > 0) return refuse('away');
    this.player.inBaseZone = this.isPlayerInBaseZone();
    if (!this.player.inBaseZone) return refuse('away');
    if (cmd.kind === 'repair') {
      return this.instantBaseRepair()
        ? { ok: true, workshop: this.workshop, scrapDelta: -BASE_INSTANT_REPAIR_COST }
        : refuse(this.player.hp >= this.player.maxHp ? 'same' : 'scrap');
    }

    const result = applyDockCommand(this.workshop, { scrap: this.scrap, blueprints: this.blueprints.blue }, cmd);
    if (!result.ok) return result;
    this.scrap = Math.max(0, this.scrap + result.scrapDelta);
    this.workshop = result.workshop;
    this.refreshPlayerLoadout();
    this.announceDockResult(this.player.x, this.player.y, result);
    return result;
  }

  /** Puts a saved workshop back and rebuilds the player's tank from it at full health. */
  public restoreWorkshop(ws: Workshop): void {
    this.workshop = ws;
    const p = this.player;
    this.player = this.createPlayerForClass(p.tankClass, p.x, p.y, p.deaths);
  }

  /** Floating text, ring and sound for a dock result at a tank's position. */
  private announceDockResult(x: number, y: number, result: DockResult, own = true): void {
    // Several dock moves in a row (the solo world stands still meanwhile)
    // would stack their captions into one smear: the newest replaces the rest.
    for (const ft of this.floatingTexts) {
      if (ft.active && Math.abs(ft.x - x) < 2 && ft.y <= y - 10 && ft.y > y - 30) ft.active = false;
    }
    const subject = result.subject;
    let text = '';
    let color = '#fbbf24';
    if (result.event === 'built' && subject && subject in FRAME_SPECS) {
      const frame = subject as keyof typeof FRAME_SPECS;
      color = FRAME_SPECS[frame].accentHex;
      text = this.texts.frameSwitched(frame);
      if (own) {
        this.bannerText = this.texts.frameBuiltBanner(frame);
        this.bannerTimer = 2.6;
        this.emitAudio({ type: 'sector_clear' });
      }
      this.spawnRing(x, y, color, 28, 0.42);
      this.spawnBurst(x, y, 16, color, 20, 72, 0.35, 2.2);
      this.spawnFloatingText(x, y - 12, text, color);
      return;
    }
    if (result.event === 'switched' && subject && subject in FRAME_SPECS) {
      const frame = subject as keyof typeof FRAME_SPECS;
      color = FRAME_SPECS[frame].accentHex;
      text = this.texts.frameSwitched(frame);
    } else if (subject && !(subject in FRAME_SPECS)) {
      const part = subject as PartId;
      if (result.event === 'bought') text = this.texts.partBought(part);
      else if (result.event === 'mounted') text = this.texts.partMounted(part);
      else if (result.event === 'unmounted') {
        text = this.texts.partStored(part);
        color = '#94a3b8';
      } else if (result.event === 'dismantled') {
        text = this.texts.partScrapped(result.scrapDelta);
        color = '#fde047';
      }
    }
    if (text) this.spawnFloatingText(x, y - 10, text, color);
    this.spawnRing(x, y, color, 18, 0.28);
    if (own) this.emitAudio({ type: 'pickup' });
  }

  /**
   * Re-derives the player's stats from the mounted loadout after a dock change.
   * Extra armour arrives repaired; lost armour trims hp but never kills.
   */
  private refreshPlayerLoadout(): void {
    const p = this.player;
    const cls = TANK_CLASSES[p.tankClass];
    this.playerMods = deriveMods(this.workshop.loadout);
    const mods = this.playerMods;
    const baseMaxHp = cls.maxHp;
    // Armour moves with the plates: gained points arrive whole, lost points
    // come off the current hull. Swapping back and forth never heals.
    const prevMaxHp = p.maxHp;
    p.maxHp = baseMaxHp + mods.hpBonus;
    if (p.maxHp > prevMaxHp && p.hp > 0) {
      p.hp = Math.min(p.maxHp, p.hp + (p.maxHp - prevMaxHp));
    } else if (p.maxHp < prevMaxHp) {
      p.hp = Math.max(1, Math.min(p.maxHp, p.hp - (prevMaxHp - p.maxHp)));
    }
    // A newly mounted generator starts empty and charges on its own timer.
    p.maxAutoShield = mods.autoShield;
    if (p.shieldHp > p.maxAutoShield) p.shieldHp = p.maxAutoShield;
    p.dashMaxCooldown = cls.dashCooldown * mods.dashCooldownMult;
    p.dashCooldown = Math.min(p.dashCooldown, p.dashMaxCooldown);
    p.sonarMaxCooldown = cls.sonarCooldown * Math.pow(0.85, mods.radarLevel);
    p.sonarCooldown = Math.min(p.sonarCooldown, p.sonarMaxCooldown);
    p.radius = p.tankClass === 'heavy' ? 6.5 : p.tankClass === 'recon' ? 5.6 : PLAYER_RADIUS;
    p.frame = this.workshop.loadout.frame;
    if (!mods.era) p.eraTimer = 0;
  }

  public isPlayerInBaseZone(): boolean {
    const blueHq = this.bases?.blue;
    if (!blueHq || blueHq.destroyed) return false;
    return Math.hypot(this.player.x - blueHq.x, this.player.y - blueHq.y) <= TILE_SIZE * BASE_DOCK_RADIUS_TILES;
  }

  /** True when a tank stands in its own faction's dock ring and that HQ still stands. */
  public isUnitInOwnBase(u: UnitTank): boolean {
    const hq = this.bases?.[u.faction];
    if (!hq || hq.destroyed) return false;
    return Math.hypot(u.x - hq.x, u.y - hq.y) <= TILE_SIZE * BASE_DOCK_RADIUS_TILES;
  }

  /** Hull points of a human crew's factory tank before any armour part. */
  public crewBaseMaxHp(): number {
    const cls = TANK_CLASSES[CREW_CLASS];
    return cls.maxHp;
  }

  /**
   * Builds a networked match from the start message alone: the same seed,
   * entity ids, purses and human tanks on every peer, host included, whatever
   * each engine did before. Returns the human tank ids in player order.
   */
  public buildMatch(opts: MatchBuildOptions): number[] {
    this.restoreRng(opts.seed);
    this.nextEntityId = 1;
    this.simTime = 0;
    this.forcedInitialWeather = opts.weather ?? null;
    this.weatherLocked = true;
    // Whatever the solo run left behind stays out of the match.
    this.workshop = defaultWorkshop();
    this.blueprints = { blue: [], red: [], green: [], violet: [] };
    this.allyTacticOverride = null;
    if (opts.mode === 'ffa') {
      if (opts.difficulty) this.difficulty = opts.difficulty;
      this.selectedClass = CREW_CLASS;
      this.customization = { ...DEFAULT_CUSTOMIZATION };
      this.loadArena();
    } else {
      this.startNewGame(opts.difficulty ?? 'standard', 0, CREW_CLASS, DEFAULT_CUSTOMIZATION);
      this.mode = opts.mode;
      this.scrap = MATCH_START_SCRAP;
    }
    this.player.hp = 0;
    this.player.respawnTimer = 0;
    this.hitstopTimer = 0;
    this.humanInputs.clear();
    return opts.players.map((p) => this.addCoopTank(p.faction, p.peerId));
  }

  /**
   * Applies one lockstep frame's inputs: each human tank's controls for the
   * coming step and, once per sequence number, its dock order. Every peer runs
   * this on the same frame, so a dock change lands on the same tick everywhere.
   * Edges (fire, dash, sonar taps) count for one frame only.
   */
  public applyFrameInputs(inputs: ReadonlyArray<{ unitId: number; input: HumanInput }>): void {
    for (const [id, held] of this.humanInputs) {
      if (held.fireJustPressed || held.dashJustPressed || held.sonarJustPressed || held.dock) {
        this.humanInputs.set(id, {
          ...held,
          fireJustPressed: false,
          dashJustPressed: false,
          sonarJustPressed: false,
          dock: undefined,
        });
      }
    }
    for (const item of inputs) {
      this.humanInputs.set(item.unitId, item.input);
      if (item.input.dock) this.applyCrewDockOrder(item.unitId, item.input.dock);
    }
  }

  /** One dock order from a human crew, spent once whether or not it can be carried out. */
  private applyCrewDockOrder(unitId: number, order: DockOrder): void {
    const u = this.units.find((x) => x.id === unitId);
    const crew = u?.crew;
    if (!u || !crew || order.seq <= crew.dockSeq) return;
    crew.dockSeq = order.seq;
    if (this.phase !== 'playing' || u.aiState === 'ko' || !this.isUnitInOwnBase(u)) return;
    const own = u.id === this.focusedUnitId;
    const cmd = order.cmd;
    if (cmd.kind === 'repair') {
      if (u.hp >= u.maxHp || this.scrapOf(u.faction) < BASE_INSTANT_REPAIR_COST) return;
      this.grantScrap(u.faction, -BASE_INSTANT_REPAIR_COST);
      u.hp = u.maxHp;
      this.spawnRing(u.x, u.y, '#34d399', 20, 0.3);
      this.spawnFloatingText(u.x, u.y - 10, this.texts.hqRepaired, '#34d399');
      if (own) this.emitAudio({ type: 'pickup' });
      return;
    }
    const result = applyDockCommand(
      crew.workshop,
      { scrap: this.scrapOf(u.faction), blueprints: this.blueprints[u.faction] },
      cmd,
    );
    if (!result.ok) return;
    crew.workshop = result.workshop;
    this.grantScrap(u.faction, result.scrapDelta);
    this.refreshCrewLoadout(u);
    this.announceDockResult(u.x, u.y, result, own);
  }

  /** Re-derives a human crew's hull from its parts, the way refreshPlayerLoadout does for solo. */
  private refreshCrewLoadout(u: UnitTank): void {
    const crew = u.crew;
    if (!crew) return;
    const cls = TANK_CLASSES[CREW_CLASS];
    const mods = this.crewMods(crew);
    const prevMaxHp = u.maxHp;
    u.maxHp = this.crewBaseMaxHp() + mods.hpBonus;
    if (u.maxHp > prevMaxHp && u.hp > 0) {
      u.hp = Math.min(u.maxHp, u.hp + (u.maxHp - prevMaxHp));
    } else if (u.maxHp < prevMaxHp) {
      u.hp = Math.max(1, Math.min(u.maxHp, u.hp - (prevMaxHp - u.maxHp)));
    }
    if (crew.shieldHp > mods.autoShield) crew.shieldHp = mods.autoShield;
    u.speed = cls.speed * mods.speedFactor;
    u.dashMaxCooldown = cls.dashCooldown * mods.dashCooldownMult;
    u.dashCooldown = Math.min(u.dashCooldown, u.dashMaxCooldown);
    u.sonarMaxCooldown = cls.sonarCooldown * Math.pow(0.85, mods.radarLevel);
    u.sonarCooldown = Math.min(u.sonarCooldown, u.sonarMaxCooldown);
    u.radius = PLAYER_RADIUS;
    if (!mods.era) crew.eraTimer = 0;
  }

  /** Brings a knocked-out crew back at its HQ, or retires it when the HQ is gone. */
  private respawnCrew(u: UnitTank, index: number): void {
    const base = this.bases[u.faction];
    if (!u.crew || base.destroyed) {
      this.units.splice(index, 1);
      return;
    }
    u.x = base.spawnX;
    u.y = base.spawnY;
    u.vx = 0;
    u.vy = 0;
    u.koSpin = 0;
    u.hp = u.maxHp;
    u.aiState = 'patrol';
    u.dashTimer = 0;
    u.dashCooldown = 0;
    u.fireCooldown = 0;
    u.invulnTimer = 1.5;
    u.crew.eraTimer = 0;
    u.crew.shieldRegenTimer = 0;
    u.crew.ramHits = [];
    this.spawnRing(u.x, u.y, FACTION_META[u.faction].color, 18, 0.3);
  }

  /** Seconds until a knocked-out crew rolls out again; 0 while it fights. */
  public crewRespawnIn(u: UnitTank): number {
    return u.aiState === 'ko' && u.crew ? Math.max(0, u.crew.respawnTimer) : 0;
  }

  /** The id the next spawned entity takes; snapshots carry it so resynced peers stay in step. */
  public entityCursor(): number {
    return this.nextEntityId;
  }

  public restoreEntityCursor(next: number): void {
    this.nextEntityId = next;
  }

  /** HQ blueprints already taken per side in this district. */
  public trophyCounts(): Record<Faction, number> {
    return { ...this.trophiesThisDistrict };
  }

  public restoreTrophyCounts(counts: Record<Faction, number>): void {
    this.trophiesThisDistrict = { ...counts };
  }

  /** Paint and emblem only: hardware now lives in the parts workshop. Free. */
  public modifyTankInBase(nextCust: TankCustomization): boolean {
    if (this.phase !== 'playing' || this.player.hp <= 0 || this.player.respawnTimer > 0) {
      return false;
    }
    this.player.inBaseZone = this.isPlayerInBaseZone();
    if (!this.player.inBaseZone) return false;

    const prev = this.player.customization;
    if (prev.paint === nextCust.paint && prev.emblem === nextCust.emblem) return false;

    this.customization = { paint: nextCust.paint, emblem: nextCust.emblem };
    this.player.customization = { ...this.customization };

    this.spawnRing(this.player.x, this.player.y, '#fbbf24', 18, 0.28);
    this.spawnFloatingText(this.player.x, this.player.y - 10, this.texts.newPaint, '#fbbf24');
    this.emitAudio({ type: 'pickup' });
    return true;
  }

  /**
   * Live in-base class reconfiguration (Recon / Assault / Heavy / Engineer).
   */
  public swapTankClassInBase(nextClass: TankClassId): boolean {
    if (this.phase !== 'playing' || this.player.hp <= 0 || this.player.respawnTimer > 0) {
      return false;
    }
    if (this.player.tankClass === nextClass) return false;
    this.player.inBaseZone = this.isPlayerInBaseZone();
    if (!this.player.inBaseZone) return false;
    if (this.scrap < BASE_CLASS_SWAP_COST) return false;

    this.scrap -= BASE_CLASS_SWAP_COST;
    this.selectedClass = nextClass;
    this.player.tankClass = nextClass;
    this.player.maxHp = 0;
    this.refreshPlayerLoadout();
    this.player.hp = this.player.maxHp;

    this.spawnRing(this.player.x, this.player.y, TANK_CLASSES[nextClass].accentHex, 22, 0.32);
    this.spawnFloatingText(
      this.player.x,
      this.player.y - 11,
      this.texts.classSwapText(nextClass),
      TANK_CLASSES[nextClass].accentHex,
    );
    this.emitAudio({ type: 'pickup' });
    return true;
  }

  /**
   * Instant full hull repair inside Blue HQ dock.
   */
  public instantBaseRepair(): boolean {
    if (this.phase !== 'playing' || this.player.hp <= 0 || this.player.respawnTimer > 0) {
      return false;
    }
    this.player.inBaseZone = this.isPlayerInBaseZone();
    if (!this.player.inBaseZone) return false;
    if (this.player.hp >= this.player.maxHp) return false;
    if (this.scrap < BASE_INSTANT_REPAIR_COST) return false;

    this.scrap -= BASE_INSTANT_REPAIR_COST;
    this.player.hp = this.player.maxHp;
    this.spawnRing(this.player.x, this.player.y, '#34d399', 20, 0.3);
    this.spawnFloatingText(this.player.x, this.player.y - 10, this.texts.hqRepaired, '#34d399');
    this.emitAudio({ type: 'pickup' });
    return true;
  }

  /**
   * Sets or cycles Allied (Blue) AI tactical doctrine directly from the HUD or [T] hotkey.
   */
  public setAllyTactic(tactic: AiTactic | null): void {
    this.allyTacticOverride = tactic;
    if (tactic) {
      this.bases.blue.tactic = tactic;
      const meta = AI_TACTIC_META[tactic];
      this.spawnFloatingText(
        this.player.x,
        this.player.y - 12,
        `TAKTYKA SOJUSZU: ${meta.name.toUpperCase()}`,
        meta.color,
      );
    }
  }

  public cycleAllyTactic(): AiTactic {
    const current = this.allyTacticOverride ?? this.bases.blue.tactic;
    const idx = AI_TACTIC_LIST.indexOf(current);
    const next = AI_TACTIC_LIST[(idx + 1) % AI_TACTIC_LIST.length];
    this.setAllyTactic(next);
    return next;
  }

  public setPhase(phase: GamePhase): void {
    this.phase = phase;
  }

  public togglePause(): void {
    if (this.phase === 'playing') this.phase = 'paused';
    else if (this.phase === 'paused') this.phase = 'playing';
  }

  public getTile(col: number, row: number): TileCell | null {
    if (col < 0 || col >= this.gridCols || row < 0 || row >= this.gridRows) return null;
    return this.tiles[(row) * this.gridCols + (col)];
  }

  public getFog(col: number, row: number): FogState {
    if (col < 0 || col >= this.gridCols || row < 0 || row >= this.gridRows) return FogState.Unexplored;
    return this.fogGrid[(row) * this.gridCols + (col)] as FogState;
  }

  public getFogOpacity(col: number, row: number): number {
    if (col < 0 || col >= this.gridCols || row < 0 || row >= this.gridRows) return 0.94;
    return this.fogOpacity[(row) * this.gridCols + (col)];
  }

  public isPointVisible(x: number, y: number): boolean {
    const col = Math.floor(x / TILE_SIZE);
    const row = Math.floor(y / TILE_SIZE);
    return this.getFog(col, row) === FogState.Visible;
  }

  public isUnitVisible(u: UnitTank): boolean {
    if (u.faction === 'blue') return true;
    return this.isPointVisible(u.x, u.y) || u.sonarRevealTimer > 0;
  }

  public getExploredPct(): number {
    return Math.min(100, Math.round((this.exploredTilesCount / (this.gridCols * this.gridRows)) * 100));
  }

  public getPoisHeldCount(owner: PoiOwner): number {
    let count = 0;
    for (const p of this.pois) {
      if (p.owner === owner) count++;
    }
    return count;
  }

  public getFactionHomePois(faction: Faction): PoiPoint[] {
    return this.pois.filter((p) => p.homeFaction === faction);
  }

  public getFactionHomePoisHeldCount(faction: Faction): number {
    let count = 0;
    for (const p of this.pois) {
      if (p.homeFaction === faction && p.owner === faction) count++;
    }
    return count;
  }

  /**
   * True when ALL 3 of `faction`'s defensive POIs have been captured by rival faction(s),
   * regardless of WHICH rival faction(s) hold them!
   */
  public areAllHomePoisCapturedByRivals(faction: Faction): boolean {
    const homePois = this.getFactionHomePois(faction);
    if (homePois.length === 0) return false;
    return homePois.every((p) => p.owner !== faction && p.owner !== 'neutral');
  }

  public areAllPoisHeldBy(faction: Faction): boolean {
    return this.pois.length > 0 && this.getPoisHeldCount(faction) === this.pois.length;
  }

  public getEnemyBasesDestroyedCount(): number {
    let count = 0;
    for (const f of ENEMY_FACTIONS) {
      if (this.bases[f].destroyed) count++;
    }
    return count;
  }

  public getHudSnapshot(): HudSnapshot {
    const basesHud = {} as Record<Faction, BaseHudState>;
    let totalUnitsActive = 0;
    let exposedEnemyBases = 0;

    for (const f of ALL_FACTIONS) {
      const b = this.bases[f];
      let turretsAlive = 0;
      for (const t of this.turrets) {
        if (t.faction === f && !t.destroyed && t.kind !== 'artillery') turretsAlive++;
      }
      let unitsAlive = 0;
      for (const u of this.units) {
        if (u.faction === f && u.aiState !== 'ko') unitsAlive++;
      }
      totalUnitsActive += unitsAlive;
      const homePois = this.getFactionHomePois(f);
      const homePoisHeld = homePois.filter((p) => p.owner === f).length;
      if (f !== 'blue' && !b.destroyed && !b.shielded) {
        exposedEnemyBases++;
      }
      basesHud[f] = {
        faction: f,
        hp: Math.max(0, Math.round(b.hp)),
        maxHp: b.maxHp,
        destroyed: b.destroyed,
        shielded: b.shielded,
        turretsAlive,
        unitsAlive,
        homePoisHeld,
        homePoisTotal: homePois.length,
        tactic: b.tactic,
        respawnDelaySec: Math.round(b.currentRespawnDelay * 10) / 10,
        totalLosses: Math.round(b.totalLosses),
        techLevel: this.techLevelOf(f),
      };
    }

    return {
      phase: this.phase,
      tankClass: this.player.tankClass,
      customization: { ...this.customization },
      frame: this.workshop.loadout.frame,
      frameTier: this.playerMods.frameTier,
      repairAura: this.playerMods.repairAura,
      inBaseZone: this.player.inBaseZone,
      playerDeaths: this.player.deaths,
      playerRespawnTimer: this.player.respawnTimer,
      playerRespawnDuration: this.player.respawnDuration,
      nextPlayerRespawnSec: computePlayerRespawnSec(this.player.deaths + 1, this.sectorElapsedSec),
      allyTacticOverride: this.allyTacticOverride,
      sectorIndex: this.sectorIndex,
      sectorName: DISTRICTS[this.sectorIndex]?.name ?? 'Miasto',
      score: Math.round(this.score),
      bestScore: Math.round(this.bestScore),
      scrap: Math.round(this.scrap),
      combo: this.combo,
      hp: this.player.hp,
      maxHp: this.player.maxHp,
      shieldHp: this.player.shieldHp,
      pois: this.pois.map((p) => ({
        id: p.id,
        label: p.label,
        homeFaction: p.homeFaction,
        owner: p.owner,
        contested: p.contested,
        progress: Math.round(p.progress),
      })),
      allPoisHeldByBlue: this.areAllPoisHeldBy('blue'),
      exposedEnemyBases,
      bases: basesHud,
      enemyBasesDestroyed: this.getEnemyBasesDestroyedCount(),
      enemyBasesTotal: ENEMY_FACTIONS.length,
      totalUnitsActive,
      exploredPct: this.getExploredPct(),
      overdriveTimer: this.player.overdriveTimer,
      piercerTimer: this.player.piercerTimer,
      artilleryTimer: this.player.artilleryTimer,
      turboTimer: this.player.turboTimer,
      aimOpticsTimer: this.player.aimOpticsTimer,
      enemyTrackerTimer: this.player.enemyTrackerTimer,
      empTimer: this.empTimer,
      weather: buildWeatherHudState(this.weather, this.playerMods.radarLevel),
      bannerText: this.bannerTimer > 0 ? this.bannerText : null,
      mode: this.mode,
      factionScores: { ...this.factionScores },
    };
  }

  public getWeatherModifiers(): EffectiveWeatherModifiers {
    return computeEffectiveWeatherModifiers(this.weather, this.playerMods.radarLevel);
  }

  public setWeather(type: WeatherType, immediate = true): void {
    if (immediate) {
      setWeatherImmediate(this.weather, type, () => this.rand());
      this.recomputeFogOfWar(0, true);
    } else {
      transitionWeatherTo(this.weather, type, () => this.rand(), 5.0);
    }
  }

  public emitVfx(event: VfxEvent): void {
    if (this.vfxEvents.length >= 120) {
      this.vfxEvents.shift();
    }
    this.vfxEvents.push(event);
  }

  public drainVfxEvents(): VfxEvent[] {
    if (this.vfxEvents.length === 0) return [];
    const drained = this.vfxEvents;
    this.vfxEvents = [];
    return drained;
  }

  private isTileBlockingTank(col: number, row: number): boolean {
    const cell = this.getTile(col, row);
    if (!cell) return true;
    return (
      cell.type === TileType.Brick ||
      cell.type === TileType.Steel ||
      cell.type === TileType.Water ||
      cell.type === TileType.Base
    );
  }

  private isTileBlockingProjectile(col: number, row: number): boolean {
    const cell = this.getTile(col, row);
    if (!cell) return true;
    return cell.type === TileType.Brick || cell.type === TileType.Steel || cell.type === TileType.Base;
  }

  private hasLineOfSightToTile(ox: number, oy: number, tc: number, tr: number): boolean {
    const tx = tc + 0.5;
    const ty = tr + 0.5;
    const dx = tx - ox;
    const dy = ty - oy;
    const dist = Math.hypot(dx, dy);
    if (dist < 0.75) return true;

    const steps = Math.max(2, Math.ceil(dist * 1.6));
    const stepX = dx / steps;
    const stepY = dy / steps;
    const tiles = this.tiles;

    for (let s = 1; s < steps; s++) {
      const c = Math.floor(ox + stepX * s);
      const r = Math.floor(oy + stepY * s);
      if (c === tc && r === tr) return true;
      if (c < 0 || c >= this.gridCols || r < 0 || r >= this.gridRows) return false;
      const t = tiles[r * this.gridCols + c].type;
      if (t === TileType.Brick || t === TileType.Steel) {
        return false;
      }
    }
    return true;
  }

  private applyVisionSource(
    worldX: number,
    worldY: number,
    radius360: number,
    coneRange = 0,
    coneAngle = 0,
  ): void {
    const ox = worldX / TILE_SIZE;
    const oy = worldY / TILE_SIZE;
    const maxR = Math.max(radius360, coneRange);
    const maxRSq = maxR * maxR;
    const r360Sq = radius360 * radius360;
    const hasCone = coneRange > radius360;
    const minC = Math.max(0, Math.floor(ox - maxR));
    const maxC = Math.min(this.gridCols - 1, Math.ceil(ox + maxR));
    const minR = Math.max(0, Math.floor(oy - maxR));
    const maxRRow = Math.min(this.gridRows - 1, Math.ceil(oy + maxR));
    const fg = this.fogGrid;

    for (let r = minR; r <= maxRRow; r++) {
      const dy = r + 0.5 - oy;
      const dySq = dy * dy;
      const rowOff = r * this.gridCols;
      for (let c = minC; c <= maxC; c++) {
        if (fg[rowOff + c] === FogState.Visible) continue;
        const dx = c + 0.5 - ox;
        const distSq = dx * dx + dySq;
        if (distSq > maxRSq) continue;

        if (distSq > r360Sq) {
          if (!hasCone) continue;
          const ang = Math.atan2(dy, dx);
          const diff = Math.abs(wrapAngle(ang - coneAngle));
          if (diff >= VISION_CONE_HALF_ANGLE) continue;
          const coneFactor = 1 - diff / VISION_CONE_HALF_ANGLE;
          const allowedRange = radius360 + coneFactor * (coneRange - radius360);
          if (distSq > allowedRange * allowedRange) continue;
        }

        if (this.hasLineOfSightToTile(ox, oy, c, r)) {
          this.markTileVisible(c, r);
        }
      }
    }
  }

  public recomputeFogOfWar(dt = 0.016, snapImmediate = false): void {
    const fg = this.fogGrid;
    this.fogRecomputeTimer -= dt;
    const movedFar =
      Math.abs(this.player.x - this.lastFogPlayerX) > 4 ||
      Math.abs(this.player.y - this.lastFogPlayerY) > 4;
    const weatherMods = this.getWeatherModifiers();
    const shouldRebuildTargets =
      snapImmediate || movedFar || this.fogRecomputeTimer <= 0 || this.weather.transition < 1;

    if (shouldRebuildTargets) {
      this.fogRecomputeTimer = 0.075;
      this.lastFogPlayerX = this.player.x;
      this.lastFogPlayerY = this.player.y;
      for (let i = 0; i < fg.length; i++) {
        if (fg[i] === FogState.Visible) {
          fg[i] = FogState.Explored;
        }
      }

      const cls = TANK_CLASSES[this.player.tankClass];
      const radarBonus = this.playerMods.radarLevel * RADAR_VISION_BONUS;
      const vMult = weatherMods.visionMult;
      const alliedVMult = 0.3 + 0.7 * vMult;
      if (this.player.hp > 0 && this.player.respawnTimer <= 0) {
        this.applyVisionSource(
          this.player.x,
          this.player.y,
          Math.max(2.6, (cls.vision360 + radarBonus) * vMult),
          Math.max(3.6, (cls.visionCone + radarBonus * 1.2) * vMult),
          this.player.turretAngle,
        );
      }

      // Blue HQ perimeter vision
      const blueHq = this.bases.blue;
      if (!blueHq.destroyed) {
        this.applyVisionSource(blueHq.x, blueHq.y, Math.max(3.2, 6.2 * alliedVMult));
      }

      // Blue-owned POIs share local tactical intel
      for (const poi of this.pois) {
        if (poi.owner === 'blue') {
          this.applyVisionSource(poi.x, poi.y, Math.max(2.6, 4.6 * alliedVMult));
        }
      }

      // Living Blue allied units share vision
      for (const u of this.units) {
        if (u.faction === 'blue' && u.aiState !== 'ko') {
          // A human crew's radar widens its share of the picture, as the solo player's does.
          const radar = u.crew ? this.crewMods(u.crew).radarLevel * RADAR_VISION_BONUS : 0;
          this.applyVisionSource(u.x, u.y, Math.max(2.2, (4.0 + radar) * alliedVMult));
        }
      }
    }

    const blend = snapImmediate ? 1 : Math.min(1, dt * 8.5);
    const exploredAlpha = weatherMods.exploredFogAlpha;
    const fo = this.fogOpacity;
    for (let i = 0; i < fg.length; i++) {
      const state = fg[i];
      const target =
        state === FogState.Visible ? 0 : state === FogState.Explored ? exploredAlpha : 0.94;
      fo[i] += (target - fo[i]) * blend;
    }
  }

  private markTileVisible(col: number, row: number): void {
    if (col < 0 || col >= this.gridCols || row < 0 || row >= this.gridRows) return;
    const idx = (row) * this.gridCols + (col);
    if (this.fogGrid[idx] === FogState.Unexplored) {
      this.exploredTilesCount++;
    }
    this.fogGrid[idx] = FogState.Visible;
  }

  private revealExploredCircle(centerX: number, centerY: number, radiusTiles: number): void {
    const cx = Math.floor(centerX / TILE_SIZE);
    const cy = Math.floor(centerY / TILE_SIZE);
    const rCeil = Math.ceil(radiusTiles);
    for (let r = cy - rCeil; r <= cy + rCeil; r++) {
      for (let c = cx - rCeil; c <= cx + rCeil; c++) {
        if (c < 0 || c >= this.gridCols || r < 0 || r >= this.gridRows) continue;
        if (Math.hypot(c - cx, r - cy) <= radiusTiles) {
          const idx = (r) * this.gridCols + (c);
          if (this.fogGrid[idx] === FogState.Unexplored) {
            this.fogGrid[idx] = FogState.Explored;
            this.exploredTilesCount++;
          }
        }
      }
    }
  }

  private snapCameraToPlayer(): void {
    this.camX = Math.max(0, Math.min((this.gridCols * TILE_SIZE) - VIEW_WIDTH, this.player.x - VIEW_WIDTH / 2));
    this.camY = Math.max(0, Math.min((this.gridRows * TILE_SIZE) - VIEW_HEIGHT, this.player.y - VIEW_HEIGHT / 2));
  }

  private updateCamera(dt: number): void {
    const focused =
      this.focusedUnitId !== null
        ? this.units.find((u) => u.id === this.focusedUnitId)
        : undefined;
    const focusX = focused
      ? focused.x + Math.cos(focused.turretAngle) * 16
      : this.player.respawnTimer > 0 && !this.bases.blue.destroyed
        ? this.bases.blue.x
        : this.player.x + Math.cos(this.player.turretAngle) * 16;
    const focusY = focused
      ? focused.y + Math.sin(focused.turretAngle) * 16
      : this.player.respawnTimer > 0 && !this.bases.blue.destroyed
        ? this.bases.blue.y
        : this.player.y + Math.sin(this.player.turretAngle) * 16;

    const targetX = focusX - VIEW_WIDTH / 2;
    const targetY = focusY - VIEW_HEIGHT / 2;

    const clampedX = Math.max(0, Math.min((this.gridCols * TILE_SIZE) - VIEW_WIDTH, targetX));
    const clampedY = Math.max(0, Math.min((this.gridRows * TILE_SIZE) - VIEW_HEIGHT, targetY));

    const smooth = Math.min(1, dt * 6.5);
    this.camX += (clampedX - this.camX) * smooth;
    this.camY += (clampedY - this.camY) * smooth;
  }

  public triggerSonar(): boolean {
    const p = this.player;
    if (p.sonarCooldown > 0 || p.hp <= 0 || p.respawnTimer > 0) return false;
    const cls = TANK_CLASSES[p.tankClass];
    const mods = this.playerMods;
    const weatherMods = this.getWeatherModifiers();
    const baseSonarTiles = (p.tankClass === 'recon' ? 17 : 14) + mods.radarLevel * 2;
    p.sonarCooldown = p.sonarMaxCooldown;
    this.sonarWave = {
      active: true,
      x: p.x,
      y: p.y,
      radius: 4,
      maxRadius: TILE_SIZE * Math.max(6.5, baseSonarTiles * weatherMods.radarRangeMult),
      alpha: 1,
    };
    this.emitAudio({ type: 'sonar' });

    if (cls.repairAura || mods.repairAura) {
      let healedCount = 0;
      for (const u of this.units) {
        if (u.faction !== 'blue' || u.aiState === 'ko') continue;
        if (Math.hypot(u.x - p.x, u.y - p.y) <= TILE_SIZE * 7.5 && u.hp < u.maxHp) {
          u.hp = Math.min(u.maxHp, u.hp + 1);
          healedCount++;
          this.spawnRing(u.x, u.y, '#34d399', 13, 0.25);
        }
      }
      if (p.hp < p.maxHp) {
        p.hp = Math.min(p.maxHp, p.hp + 1);
      } else if (p.shieldHp < 3) {
        p.shieldHp = Math.min(3, p.shieldHp + 1);
      }
      this.spawnFloatingText(
        p.x,
        p.y - 10,
        healedCount > 0 ? `RADAR + NAPRAWA (${healedCount})` : 'RADAR + NAPRAWA',
        '#34d399',
      );
    } else {
      this.spawnFloatingText(p.x, p.y - 10, this.texts.radarScan, '#34d399');
    }
    return true;
  }

  public step(rawDt: number, input: InputState): void {
    const dt = Math.min(Math.max(rawDt, 0), 0.05);
    this.simTime += dt;

    if (this.phase !== 'playing') return;

    this.cameraTrauma = Math.max(0, this.cameraTrauma - dt * 3.4);
    this.screenFlashAlpha = Math.max(0, this.screenFlashAlpha - dt * 3.8);
    this.shieldNoticeCooldown = Math.max(0, this.shieldNoticeCooldown - dt);
    this.player.hitFlashTimer = Math.max(0, this.player.hitFlashTimer - dt);
    if (this.bannerTimer > 0) this.bannerTimer = Math.max(0, this.bannerTimer - dt);

    for (const f of ALL_FACTIONS) {
      this.bases[f].hitFlashTimer = Math.max(0, this.bases[f].hitFlashTimer - dt);
      this.bases[f].shieldPingTimer = Math.max(0, this.bases[f].shieldPingTimer - dt);
    }
    for (const t of this.turrets) t.hitFlashTimer = Math.max(0, t.hitFlashTimer - dt);
    for (const u of this.units) u.hitFlashTimer = Math.max(0, u.hitFlashTimer - dt);

    if (this.pendingOutcome !== null) {
      this.updateParticlesAndTexts(dt);
      this.beatTimer -= dt;
      if (this.beatTimer <= 0) {
        this.finalizeOutcome(this.pendingOutcome.outcome, this.pendingOutcome.reason);
      }
      return;
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      return;
    }

    this.sectorElapsedSec += dt;
    // Every side keeps researching while the district is contested.
    for (const f of ALL_FACTIONS) {
      if (!this.bases[f]?.destroyed) this.gainTech(f, (TECH_GAIN.perMinute / 60) * dt);
    }

    if (this.combo > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.combo = 0;
        this.comboTimer = 0;
      }
    }

    if (this.empTimer > 0) {
      this.empTimer = Math.max(0, this.empTimer - dt);
    }

    if (!this.weatherLocked) {
      const weatherEv = stepWeatherState(this.weather, dt, () => this.rand());
      if (weatherEv.changedTo) {
        const wSpec = WEATHER_SPECS[weatherEv.changedTo];
        this.bannerText = this.texts.weatherBanner(weatherEv.changedTo);
        this.bannerTimer = 2.6;
        this.spawnFloatingText(
          this.player.x,
          this.player.y - 14,
          this.texts.weatherText(weatherEv.changedTo),
          wSpec.accentColor,
        );
      }
      if (weatherEv.thunderTriggered) {
        this.emitAudio({ type: 'thunder' });
      }
    }

    this.updatePlayer(dt, input);
    this.updateCamera(dt);
    this.updatePois(dt);
    this.updateBasesAndShields(dt);
    this.updateTurrets(dt);
    this.updateUnits(dt);
    this.recomputeFogOfWar(dt, false);
    this.updateSonarWave(dt);
    this.updateProjectiles(dt);
    this.updateMortars(dt);
    this.updatePickups(dt);
    this.updatePartDrops(dt);
    this.updateBurningTiles(dt);
    this.updateParticlesAndTexts(dt);

    // Check Siege Victory / Defeat
    if (this.pendingOutcome === null) {
      if (this.getEnemyBasesDestroyedCount() === ENEMY_FACTIONS.length) {
        const isFinal = this.mode === 'ffa' || this.sectorIndex >= DISTRICTS.length - 1;
        this.pendingOutcome = {
          outcome: isFinal ? 'victory' : 'sector_clear',
          reason: 'all_bases_destroyed',
        };
        this.beatTimer = 0.7;
        this.emitAudio({ type: 'sector_clear' });
      } else if (this.bases.blue.destroyed) {
        this.pendingOutcome = {
          outcome: 'gameover',
          reason: 'ally_hq',
        };
        this.beatTimer = 0.7;
        this.emitAudio({ type: 'gameover' });
      }
    }
  }

  private updatePlayer(dt: number, input: InputState): void {
    const p = this.player;
    const cls = TANK_CLASSES[p.tankClass];
    const mods = this.playerMods;

    p.fireCooldown = Math.max(0, p.fireCooldown - dt);
    p.dashCooldown = Math.max(0, p.dashCooldown - dt);
    p.sonarCooldown = Math.max(0, p.sonarCooldown - dt);
    p.invulnTimer = Math.max(0, p.invulnTimer - dt);
    p.overdriveTimer = Math.max(0, p.overdriveTimer - dt);
    p.piercerTimer = Math.max(0, p.piercerTimer - dt);
    p.artilleryTimer = Math.max(0, p.artilleryTimer - dt);
    p.turboTimer = Math.max(0, p.turboTimer - dt);
    p.aimOpticsTimer = Math.max(0, p.aimOpticsTimer - dt);
    p.enemyTrackerTimer = Math.max(0, p.enemyTrackerTimer - dt);
    p.recoil = Math.max(0, p.recoil - dt * 14);
    p.lastDamageAge += dt;
    p.eraTimer = Math.max(0, p.eraTimer - dt);
    // The shield generator rebuilds one point after a quiet spell.
    if (p.maxAutoShield > 0 && p.shieldHp < p.maxAutoShield && p.hp > 0) {
      p.shieldRegenTimer += dt;
      if (p.shieldRegenTimer >= SHIELD_REGEN_SEC) {
        p.shieldRegenTimer = 0;
        p.shieldHp = Math.min(p.maxAutoShield, p.shieldHp + 1);
        this.spawnRing(p.x, p.y, '#2dd4bf', 14, 0.22);
      }
    } else {
      p.shieldRegenTimer = 0;
    }

    // Player Escalating Respawn Countdown at Blue HQ
    if (p.respawnTimer > 0) {
      p.inBaseZone = false;
      p.vx = 0;
      p.vy = 0;
      if (this.bases.blue.destroyed) {
        // Blue HQ fell while waiting to respawn -> Game Over
        if (this.pendingOutcome === null) {
          this.pendingOutcome = { outcome: 'gameover', reason: 'ally_hq' };
          this.beatTimer = 0.6;
          this.emitAudio({ type: 'gameover' });
        }
        return;
      }
      p.respawnTimer = Math.max(0, p.respawnTimer - dt);
      if (p.respawnTimer <= 0) {
        const blueHq = this.bases.blue;
        p.x = blueHq.x + TILE_SIZE * 2.8;
        p.y = blueHq.y - TILE_SIZE * 2.4;
        p.hp = p.maxHp;
        p.hullAngle = -Math.PI / 4;
        p.turretAngle = -Math.PI / 4;
        p.inBaseZone = true;
        this.spawnRing(p.x, p.y, '#38bdf8', 24, 0.35);
        this.spawnFloatingText(p.x, p.y - 12, this.texts.tankRebuilt, '#38bdf8');
        this.emitAudio({ type: 'pickup' });
      }
      return;
    }

    if (p.hp <= 0) {
      p.inBaseZone = false;
      return;
    }

    p.inBaseZone = this.isPlayerInBaseZone();

    if (input.fireJustPressed) p.fireBuffer = 0.12;
    else p.fireBuffer = Math.max(0, p.fireBuffer - dt);

    if (input.dashJustPressed) p.dashBuffer = 0.14;
    else p.dashBuffer = Math.max(0, p.dashBuffer - dt);

    if (input.sonarJustPressed) {
      this.triggerSonar();
    }

    let moveX = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    let moveY = (input.down ? 1 : 0) - (input.up ? 1 : 0);
    const moveLen = Math.hypot(moveX, moveY);
    if (moveLen > 0) {
      moveX /= moveLen;
      moveY /= moveLen;
    }

    const engineMult = mods.speedFactor;
    const turboMult = p.turboTimer > 0 ? 1.32 : 1.0;

    if (p.dashBuffer > 0 && p.dashCooldown <= 0 && p.dashTimer <= 0) {
      p.dashBuffer = 0;
      p.dashCooldown = p.turboTimer > 0 ? p.dashMaxCooldown * 0.65 : p.dashMaxCooldown;
      p.dashTimer = 0.17;
      p.ramHits = [];
      if (moveLen > 0) {
        p.dashDirX = moveX;
        p.dashDirY = moveY;
      } else {
        p.dashDirX = Math.cos(p.hullAngle);
        p.dashDirY = Math.sin(p.hullAngle);
      }
      this.emitAudio({ type: 'dash' });
      this.spawnBurst(p.x, p.y, 7, cls.accentHex, 18, 50, 0.22, 2);
      this.spawnRing(p.x, p.y, cls.accentHex, 13, 0.2);
    }

    const baseSpeed =
      cls.speed * engineMult * turboMult * (p.overdriveTimer > 0 ? 1.12 : 1.0);
    if (p.dashTimer > 0) {
      p.dashTimer = Math.max(0, p.dashTimer - dt);
      p.vx = p.dashDirX * cls.dashSpeed * engineMult;
      p.vy = p.dashDirY * cls.dashSpeed * engineMult;
      if (this.rand() < 0.7) {
        this.spawnParticle(
          p.x - p.dashDirX * 5,
          p.y - p.dashDirY * 5,
          -p.dashDirX * 14 + (this.rand() - 0.5) * 12,
          -p.dashDirY * 14 + (this.rand() - 0.5) * 12,
          2,
          0.2,
          cls.accentHex,
          5,
          'square',
        );
      }
      if (mods.dashRam) this.applyDashRam(p.x, p.y, p.radius, p.dashDirX, p.dashDirY, 'blue', p.ramHits, true);
    } else {
      const accel = 13;
      const targetVx = moveX * baseSpeed;
      const targetVy = moveY * baseSpeed;
      p.vx += (targetVx - p.vx) * Math.min(1, accel * dt);
      p.vy += (targetVy - p.vy) * Math.min(1, accel * dt);
      if (moveLen === 0 && Math.hypot(p.vx, p.vy) < 1.5) {
        p.vx = 0;
        p.vy = 0;
      }
    }

    const prevX = p.x;
    const prevY = p.y;
    this.moveCircleWithSlide(p, p.vx * dt, p.vy * dt, 'player');

    const movedDist = Math.hypot(p.x - prevX, p.y - prevY);
    p.treadDist += movedDist;
    if (p.treadDist - p.lastTreadMarkDist >= 7) {
      p.lastTreadMarkDist = p.treadDist;
      this.spawnDecal(p.x, p.y, p.hullAngle, 'tread', 0.24, 9);
    }

    if (moveLen > 0) {
      p.hullAngle = lerpAngle(p.hullAngle, Math.atan2(moveY, moveX), Math.min(1, dt * 11));
    }

    this.playerAimActive = input.mouseActive;
    if (input.mouseActive) {
      const worldMouseX = this.camX + input.mouseViewX;
      const worldMouseY = this.camY + input.mouseViewY;
      this.playerAimX = worldMouseX;
      this.playerAimY = worldMouseY;
      const aimAngle = Math.atan2(worldMouseY - p.y, worldMouseX - p.x);
      p.turretAngle = lerpAngle(p.turretAngle, aimAngle, Math.min(1, dt * 18));
    } else if (moveLen > 0) {
      p.turretAngle = lerpAngle(p.turretAngle, Math.atan2(moveY, moveX), Math.min(1, dt * 14));
    }

    if ((p.fireBuffer > 0 || input.fireHeld) && p.fireCooldown <= 0) {
      p.fireBuffer = 0;
      this.firePlayerWeapon();
    }
  }

  private firePlayerWeapon(): void {
    const p = this.player;
    const isArtillery = p.artilleryTimer > 0;
    const shot = this.fireLoadoutShot({
      x: p.x,
      y: p.y,
      angle: p.turretAngle,
      faction: 'blue',
      fromPlayer: true,
      byHuman: false,
      cls: TANK_CLASSES[p.tankClass],
      heavyHull: p.tankClass === 'heavy',
      mods: this.playerMods,
      frame: this.workshop.loadout.frame,
      overdrive: p.overdriveTimer > 0,
      piercer: p.piercerTimer > 0,
      artillery: isArtillery,
      aimActive: this.playerAimActive,
      aimX: this.playerAimX,
      aimY: this.playerAimY,
    });
    p.fireCooldown = shot.cooldown;
    p.recoil = shot.recoil;
    this.cameraTrauma = Math.min(
      1,
      this.cameraTrauma + (shot.mortar ? 0.08 : p.tankClass === 'heavy' || isArtillery ? 0.07 : 0.03),
    );
    this.emitAudio({ type: shot.heavy ? 'shoot_heavy' : 'shoot' });
  }

  /**
   * One trigger pull from a loadout. The solo player and every human crew
   * fire through here, so each mounted part behaves the same for both: the
   * 120 mm lobs onto the aim point (or straight ahead at full reach), the
   * rest send shells that die at their reach.
   */
  private fireLoadoutShot(src: ShotSource): { cooldown: number; recoil: number; heavy: boolean; mortar: boolean } {
    const { cls, mods } = src;
    const cooldown = cls.fireCooldown * mods.reloadMult * (src.overdrive ? 0.68 : 1.0);
    const damage = cls.damage + mods.damageBonus + (src.piercer ? 1 : 0);
    const rangeTiles =
      8 + mods.rangeBonus + (src.piercer ? 2 : 0) + (src.artillery || src.heavyHull ? 1 : 0);
    const heavy = src.heavyHull || src.piercer || src.artillery || mods.damageBonus >= 1;
    const dirX = Math.cos(src.angle);
    const dirY = Math.sin(src.angle);

    if (mods.mortar && !src.artillery) {
      const reach = rangeTiles * TILE_SIZE;
      let tx = src.x + dirX * reach;
      let ty = src.y + dirY * reach;
      if (src.aimActive) {
        const dx = src.aimX - src.x;
        const dy = src.aimY - src.y;
        const dist = Math.hypot(dx, dy);
        const clamped = Math.max(TILE_SIZE * 2, Math.min(reach, dist));
        tx = src.x + (dx / (dist || 1)) * clamped;
        ty = src.y + (dy / (dist || 1)) * clamped;
      }
      this.launchMortar(src.faction, src.x, src.y, tx, ty, Math.max(18, mods.splash), damage, src.fromPlayer, src.byHuman, mods.thermite);
      this.spawnBurst(src.x + dirX * 8, src.y + dirY * 8, 6, '#fb923c', 12, 36, 0.2, 2);
      return { cooldown, recoil: 3.2, heavy: true, mortar: true };
    }

    const perpX = -dirY;
    const perpY = dirX;
    const speed = cls.projectileSpeed * mods.projectileSpeedMult * (src.piercer ? 1.2 : 1.0);
    const explosiveRadius = Math.max(src.artillery ? 22 : 0, mods.splash);
    const piercing = src.piercer;
    const breaksSteel = src.piercer || mods.breaksSteel;
    const breaksBrickFast = cls.breaksBrickFast || src.piercer || src.artillery || mods.breaksBrickFast;
    const color =
      src.artillery || explosiveRadius > 0
        ? '#fb923c'
        : breaksSteel || mods.turret === 'rail'
          ? '#38bdf8'
          : src.overdrive
            ? '#fde047'
            : mods.frameTier >= 2
              ? FRAME_SPECS[src.frame].accentHex
              : src.fromPlayer
                ? cls.accentHex
                : FACTION_META[src.faction].color;

    const spawnBullet = (sideOffset: number, angleOffset = 0) => {
      const ang = src.angle + angleOffset;
      const mx = src.x + dirX * 9 + perpX * sideOffset;
      const my = src.y + dirY * 9 + perpY * sideOffset;
      this.projectiles.push({
        id: this.nextEntityId++,
        faction: src.faction,
        fromPlayer: src.fromPlayer,
        byHuman: src.byHuman || undefined,
        x: mx,
        y: my,
        vx: Math.cos(ang) * speed,
        vy: Math.sin(ang) * speed,
        radius: piercing || explosiveRadius > 0 || src.heavyHull || mods.frameTier >= 3 ? 2.2 : 1.7,
        damage,
        piercing,
        breaksSteel,
        breaksBrickFast,
        explosiveRadius,
        life: (rangeTiles * TILE_SIZE) / speed,
        color,
        trailX: mx,
        trailY: my,
        tracer: mods.tracer || undefined,
        thermite: mods.thermite || undefined,
      });
      this.spawnBurst(mx, my, 3, explosiveRadius > 0 ? '#fb923c' : '#fde68a', 16, 40, 0.12, 1.6);
    };

    if (src.artillery) {
      spawnBullet(0, -0.1);
      spawnBullet(0, 0);
      spawnBullet(0, 0.1);
    } else if (src.overdrive || mods.twin) {
      spawnBullet(-2.4);
      spawnBullet(2.4);
    } else {
      spawnBullet(0);
    }
    const recoil =
      src.piercer || src.artillery || src.heavyHull || mods.splash > 0 || mods.damageBonus > 0 ? 2.8 : 2.0;
    return { cooldown, recoil, heavy, mortar: false };
  }

  /** Queues a mortar round on the map; flight time grows with distance. */
  private launchMortar(
    faction: Faction,
    fromX: number,
    fromY: number,
    tx: number,
    ty: number,
    radius: number,
    damage: number,
    fromPlayer: boolean,
    byHuman: boolean,
    thermite: boolean,
  ): void {
    const cx = Math.max(TILE_SIZE, Math.min(this.gridCols * TILE_SIZE - TILE_SIZE, tx));
    const cy = Math.max(TILE_SIZE, Math.min(this.gridRows * TILE_SIZE - TILE_SIZE, ty));
    const flight = 0.55 + Math.hypot(cx - fromX, cy - fromY) / 420;
    this.mortars.push({
      id: this.nextEntityId++,
      faction,
      x: cx,
      y: cy,
      radius,
      timer: flight,
      maxTimer: flight,
      fromPlayer: fromPlayer || undefined,
      byHuman: byHuman || undefined,
      damage,
      thermite: thermite || undefined,
    });
  }

  private updatePois(dt: number): void {
    const cls = TANK_CLASSES[this.player.tankClass];
    const radarCapMult = 1 + this.playerMods.radarLevel * 0.25;

    for (const poi of this.pois) {
      poi.pulsePhase += dt * 3.0;

      const powerByFaction: Record<Faction, number> = {
        blue: 0,
        red: 0,
        green: 0,
        violet: 0,
      };
      let presentFactions = 0;

      if (
        this.player.hp > 0 &&
        this.player.respawnTimer <= 0 &&
        Math.hypot(this.player.x - poi.x, this.player.y - poi.y) <= poi.radius
      ) {
        // The player captures like any tank; only class and radar scale it.
        powerByFaction.blue += 1.0 * cls.captureRateMult * radarCapMult;
      }

      for (const u of this.units) {
        if (u.aiState === 'ko') continue;
        if (Math.hypot(u.x - poi.x, u.y - poi.y) <= poi.radius) {
          powerByFaction[u.faction] += 1.0;
        }
      }

      let activeFaction: Faction | null = null;
      for (const f of ALL_FACTIONS) {
        if (powerByFaction[f] > 0) {
          presentFactions++;
          activeFaction = f;
        }
      }

      poi.contested = presentFactions > 1;
      const prevOwner = poi.owner;

      if (!poi.contested && activeFaction !== null) {
        const rate = powerByFaction[activeFaction] * 22 * dt;
        if (poi.owner === activeFaction) {
          poi.progress = Math.min(100, poi.progress + rate);
          poi.capturingFaction = activeFaction;
        } else if (poi.owner === 'neutral') {
          if (poi.capturingFaction === null || poi.capturingFaction === activeFaction) {
            poi.capturingFaction = activeFaction;
            poi.progress = Math.min(100, poi.progress + rate);
            if (poi.progress >= 100) {
              poi.owner = activeFaction;
              poi.progress = 100;
              this.gainTech(activeFaction, TECH_GAIN.poi);
            }
          } else {
            poi.progress -= rate;
            if (poi.progress <= 0) {
              poi.progress = Math.abs(poi.progress);
              poi.capturingFaction = activeFaction;
            }
          }
        } else {
          // Neutralizing another faction's owned POI first
          poi.progress -= rate;
          if (poi.progress <= 0) {
            poi.owner = 'neutral';
            poi.capturingFaction = activeFaction;
            poi.progress = Math.abs(poi.progress);
          }
        }
      }

      if (poi.owner !== prevOwner) {
        // Trigger immediate tactical reassessment for affected home faction
        this.bases[poi.homeFaction].tacticTimer = Math.min(this.bases[poi.homeFaction].tacticTimer, 0.4);

        if (poi.owner === 'blue') {
          this.score += 220;
          this.scrap += 75;
          if (this.score > this.bestScore) this.bestScore = this.score;
          this.spawnRing(poi.x, poi.y, '#38bdf8', poi.radius, 0.35);
          this.spawnFloatingText(poi.x, poi.y - 10, this.texts.poiCaptured(poi.label), '#38bdf8');
          this.emitAudio({ type: 'pickup' });
          if (this.pickups.length < 10) {
            this.spawnRandomPowerUp(poi.x, poi.y);
          }
        } else if (prevOwner === 'blue') {
          this.spawnRing(poi.x, poi.y, '#f87171', poi.radius, 0.35);
          this.spawnFloatingText(poi.x, poi.y - 10, this.texts.poiLost(poi.label), '#f87171');
          this.emitAudio({ type: 'mortar_warn' });
        }
      }
    }
  }

  private updateBasesAndShields(dt: number): void {
    // Per-faction 3-POI shield rule:
    // Any faction's HQ shield drops as soon as ALL 3 of ITS home POIs are captured by rivals (regardless of WHICH rival)!
    for (const f of ALL_FACTIONS) {
      const base = this.bases[f];
      if (base.destroyed) {
        base.shielded = false;
        continue;
      }

      // The FFA arena has no POIs: its HQs stand open from the first second.
      const exposed = this.mode === 'ffa' || this.areAllHomePoisCapturedByRivals(f);
      base.shielded = !exposed;

      const wasShielded = this.prevBaseShieldState[f];
      if (wasShielded && !base.shielded) {
        this.bannerText = this.texts.shieldDownBanner(f);
        this.bannerTimer = 3.2;
        this.emitAudio({ type: f === 'blue' ? 'mortar_warn' : 'sector_clear' });
        this.spawnFloatingText(
          base.x,
          base.y - 14,
          f === 'blue' ? this.texts.hqShieldDown : this.texts.baseExposed,
          f === 'blue' ? '#ef4444' : '#fde047',
        );
      } else if (!wasShielded && base.shielded) {
        this.bannerText = this.texts.shieldRestoredBanner(f);
        this.bannerTimer = 2.2;
      }
      this.prevBaseShieldState[f] = base.shielded;

      // Dynamic Faction AI Tactical Doctrine Evaluation
      base.tacticTimer -= dt;
      if (f === 'blue' && this.allyTacticOverride !== null) {
        base.tactic = this.allyTacticOverride;
      } else if (base.tacticTimer <= 0) {
        base.tactic = evaluateFactionTactic({
          faction: f,
          bases: this.bases,
          pois: this.pois,
          units: this.units,
          rand: () => this.rand(),
        });
        base.tacticTimer = 9.0 + this.rand() * 5.0;
      }
    }

    // Count active units per faction
    const counts: Record<Faction, number> = { blue: 0, red: 0, green: 0, violet: 0 };
    for (const u of this.units) {
      if (u.aiState !== 'ko') counts[u.faction]++;
    }

    // Spawn units from each surviving HQ base with escalating respawn duration based on attrition & battle time!
    for (const f of ALL_FACTIONS) {
      const base = this.bases[f];
      if (base.destroyed) continue;

      const heldPois = this.getPoisHeldCount(f);
      base.currentRespawnDelay = computeFactionSpawnIntervalSec(
        base.spawnInterval,
        base.totalLosses,
        this.sectorElapsedSec,
        heldPois,
      );

      if (counts[f] < this.maxUnitsPerFaction + this.sideSpec(f).extraUnits) {
        base.spawnTimer -= dt;
        if (base.spawnTimer <= 0) {
          base.spawnTimer = base.currentRespawnDelay;
          const mix = this.factionMix[f];
          const arch = mix[base.spawnQueueIndex % mix.length];
          base.spawnQueueIndex++;
          const jitterX = (this.rand() - 0.5) * 20;
          const jitterY = (this.rand() - 0.5) * 20;
          const unit = this.createUnit(
            f,
            base.spawnX + jitterX,
            base.spawnY + jitterY,
            arch,
            f !== 'blue' && (arch === 'vanguard' || base.spawnQueueIndex % 3 === 0),
          );
          this.units.push(unit);
          counts[f]++;
          if (f === 'blue' || this.isPointVisible(unit.x, unit.y)) {
            this.spawnRing(unit.x, unit.y, FACTION_META[f].color, 13, 0.25);
          }
        }
      }
    }
  }

  private updateTurrets(dt: number): void {
    const empFrozen = this.empTimer > 0;
    const range = TILE_SIZE * 7.8;

    for (const t of this.turrets) {
      if (t.destroyed) continue;
      t.recoil = Math.max(0, t.recoil - dt * 12);

      if (empFrozen && t.faction !== 'blue') {
        continue;
      }

      t.fireCooldown = Math.max(0, t.fireCooldown - dt);

      if (t.kind === 'artillery') {
        this.updateArtillery(t, dt);
        continue;
      }

      // Find nearest hostile tank/player within range & clear of steel/brick walls
      let targetX: number | null = null;
      let targetY: number | null = null;
      let bestDist = range;
      let turnRate = 8;

      if (t.faction !== 'blue' && this.player.hp > 0 && this.player.respawnTimer <= 0) {
        // A loud turbine carries further; the jammer slows the turret's lock.
        const mods = this.playerMods;
        const dp = Math.hypot(this.player.x - t.x, this.player.y - t.y) / (mods.loud ? 1.5 : 1);
        if (dp < bestDist && !this.hasSolidWallBetween(t.x, t.y, this.player.x, this.player.y)) {
          bestDist = dp;
          targetX = this.player.x;
          targetY = this.player.y;
          if (mods.jammer) turnRate = 3.5;
        }
      }

      for (const u of this.units) {
        if (u.aiState === 'ko' || u.faction === t.faction) continue;
        const cm = u.crew ? this.crewMods(u.crew) : null;
        const du = Math.hypot(u.x - t.x, u.y - t.y) / (cm?.loud ? 1.5 : 1);
        if (du < bestDist && !this.hasSolidWallBetween(t.x, t.y, u.x, u.y)) {
          bestDist = du;
          targetX = u.x;
          targetY = u.y;
          turnRate = cm?.jammer ? 3.5 : 8;
        }
      }

      if (targetX !== null && targetY !== null) {
        const aimAngle = Math.atan2(targetY - t.y, targetX - t.x);
        t.angle = lerpAngle(t.angle, aimAngle, Math.min(1, dt * turnRate));
        t.targetX = targetX;
        t.targetY = targetY;

        if (t.telegraphTimer > 0) {
          t.telegraphTimer -= dt;
          if (t.telegraphTimer <= 0) {
            this.fireTurretShell(t);
          }
        } else if (t.fireCooldown <= 0) {
          t.telegraphTimer = t.telegraphMax;
        }
      } else {
        t.telegraphTimer = 0;
      }
    }
  }

  /**
   * A base artillery piece: picks the nearest hostile tank between its minimum
   * and maximum range (no line of sight needed, it fires over walls), lays the
   * gun during a telegraph, then lobs a marked shell where the target is heading.
   */
  private updateArtillery(t: BaseTurret, dt: number): void {
    const maxRange = BASE_ARTILLERY.rangeTiles * TILE_SIZE;
    const minRange = BASE_ARTILLERY.minRangeTiles * TILE_SIZE;
    let best: HostileContact | null = null;

    if (t.faction !== 'blue' && this.player.hp > 0 && this.player.respawnTimer <= 0) {
      const d = Math.hypot(this.player.x - t.x, this.player.y - t.y);
      if (d >= minRange && d <= maxRange * (this.playerMods.jammer ? 0.75 : 1)) {
        best = { x: this.player.x, y: this.player.y, dist: d, vx: this.player.vx, vy: this.player.vy };
      }
    }
    for (const u of this.units) {
      if (u.aiState === 'ko' || u.faction === t.faction) continue;
      const d = Math.hypot(u.x - t.x, u.y - t.y);
      if (d < minRange || d > maxRange || (best && d >= best.dist)) continue;
      const [vx, vy] = this.unitVelocity(u);
      best = { x: u.x, y: u.y, dist: d, vx, vy };
    }

    if (!best) {
      t.telegraphTimer = 0;
      return;
    }

    // Lead the target over the shell's flight, as well as the side's gunners can.
    const flight = 0.55 + best.dist / 420 + BASE_ARTILLERY.extraFlight;
    const lead = this.sideSpec(t.faction).leadAccuracy;
    const aimX = best.x + best.vx * flight * lead;
    const aimY = best.y + best.vy * flight * lead;
    t.angle = lerpAngle(t.angle, Math.atan2(aimY - t.y, aimX - t.x), Math.min(1, dt * 3));
    t.targetX = aimX;
    t.targetY = aimY;

    if (t.telegraphTimer > 0) {
      t.telegraphTimer -= dt;
      if (t.telegraphTimer <= 0) this.fireArtillery(t, aimX, aimY, flight);
    } else if (t.fireCooldown <= 0) {
      t.telegraphTimer = t.telegraphMax;
    }
  }

  private fireArtillery(t: BaseTurret, aimX: number, aimY: number, flight: number): void {
    const spread = BASE_ARTILLERY.spread;
    const tx = Math.max(TILE_SIZE, Math.min(this.gridCols * TILE_SIZE - TILE_SIZE, aimX + (this.rand() - 0.5) * 2 * spread));
    const ty = Math.max(TILE_SIZE, Math.min(this.gridRows * TILE_SIZE - TILE_SIZE, aimY + (this.rand() - 0.5) * 2 * spread));
    this.mortars.push({
      id: this.nextEntityId++,
      faction: t.faction,
      x: tx,
      y: ty,
      radius: BASE_ARTILLERY.splashRadius,
      timer: flight,
      maxTimer: flight,
      damage: BASE_ARTILLERY.damage,
    });
    // Reload scales with the side's turret cooldown: hostile batteries fire faster on harder settings.
    t.fireCooldown = BASE_ARTILLERY.cooldown * (this.sideSpec(t.faction).turretCooldown / EVEN_SPEC.turretCooldown);
    t.recoil = 3.2;
    const muzzleX = t.x + Math.cos(t.angle) * 11;
    const muzzleY = t.y + Math.sin(t.angle) * 11;
    if (t.faction === 'blue' || this.isPointVisible(t.x, t.y)) {
      this.spawnBurst(muzzleX, muzzleY, 8, '#fb923c', 18, 52, 0.24, 2.2);
    }
    const nearPlayer = Math.hypot(t.x - this.player.x, t.y - this.player.y) < TILE_SIZE * 12;
    if (nearPlayer) this.emitAudio({ type: 'shoot_heavy' });
    if (Math.hypot(tx - this.player.x, ty - this.player.y) < TILE_SIZE * 6) {
      this.emitAudio({ type: 'mortar_warn' });
    }
  }

  private fireTurretShell(t: BaseTurret): void {
    const dirX = Math.cos(t.angle);
    const dirY = Math.sin(t.angle);
    const mx = t.x + dirX * 9;
    const my = t.y + dirY * 9;
    const speed = 132;
    const color = FACTION_META[t.faction].color;

    t.recoil = 2.4;
    t.fireCooldown = this.sideSpec(t.faction).turretCooldown;

    this.projectiles.push({
      id: this.nextEntityId++,
      faction: t.faction,
      fromPlayer: false,
      x: mx,
      y: my,
      vx: dirX * speed,
      vy: dirY * speed,
      radius: 1.9,
      damage: 1,
      piercing: false,
      breaksSteel: false,
      breaksBrickFast: false,
      explosiveRadius: 0,
      // The shell carries to whatever the turret locked onto, a loud tank included.
      life: Math.max(7 * TILE_SIZE, Math.hypot(t.targetX - t.x, t.targetY - t.y) + TILE_SIZE) / speed,
      color,
      trailX: mx,
      trailY: my,
    });
    this.spawnBurst(mx, my, 4, color, 16, 40, 0.14, 1.8);
    if (Math.hypot(t.x - this.player.x, t.y - this.player.y) < TILE_SIZE * 12) {
      this.emitAudio({ type: 'shoot', weight: 0.65 });
    }
  }

  private updateSonarWave(dt: number): void {
    if (!this.sonarWave.active) return;
    const weatherMods = this.getWeatherModifiers();
    const prevR = this.sonarWave.radius;
    this.sonarWave.radius += dt * 260;
    this.sonarWave.alpha = Math.max(0, 1 - this.sonarWave.radius / this.sonarWave.maxRadius);

    const revealDuration = Math.max(2.0, 4.5 * weatherMods.sonarRevealMult);
    for (const u of this.units) {
      if (u.faction === 'blue' || u.aiState === 'ko') continue;
      const d = Math.hypot(u.x - this.sonarWave.x, u.y - this.sonarWave.y);
      if (d >= prevR - 12 && d <= this.sonarWave.radius + 8) {
        u.sonarRevealTimer = Math.max(u.sonarRevealTimer, revealDuration);
        this.spawnRadarPing(u.x, u.y, FACTION_META[u.faction].color);
      }
    }

    const maxRevealTiles = Math.max(4.5, (10 + this.playerMods.radarLevel * 1.5) * weatherMods.radarRangeMult);
    const mapRadius = Math.min(this.sonarWave.radius / TILE_SIZE, maxRevealTiles);
    this.revealExploredCircle(this.sonarWave.x, this.sonarWave.y, mapRadius);

    if (this.sonarWave.radius >= this.sonarWave.maxRadius) {
      this.sonarWave.active = false;
    }
  }

  private countActiveAttackTokensForFaction(faction: Faction): number {
    let count = 0;
    for (const u of this.units) {
      if (u.faction === faction && u.hasAttackToken && u.aiState !== 'ko') count++;
    }
    return count;
  }

  private pickStrategicObjectiveForUnit(u: UnitTank): { x: number; y: number } {
    const tactic = this.bases[u.faction].tactic;
    const res = selectTacticalObjective(
      u,
      tactic,
      this.bases,
      this.pois,
      (this.gridCols * TILE_SIZE),
      (this.gridRows * TILE_SIZE),
    );
    u.assignedPoiId = res.poiId;
    u.retreating = res.retreating;
    return { x: res.x, y: res.y };
  }

  public crewMods(crew: HumanCrew): TankMods {
    let mods = this.crewModsCache.get(crew.workshop);
    if (!mods) {
      mods = deriveMods(crew.workshop.loadout);
      this.crewModsCache.set(crew.workshop, mods);
    }
    return mods;
  }

  /** True when a friendly tank carrying a command link is within reach of `u`. */
  private isUnderCommandLink(u: UnitTank): boolean {
    const reach = TILE_SIZE * COMMAND_LINK_RANGE_TILES;
    const p = this.player;
    if (
      u.faction === 'blue' &&
      this.playerMods.commandLink &&
      p.hp > 0 &&
      p.respawnTimer <= 0 &&
      Math.hypot(p.x - u.x, p.y - u.y) <= reach
    ) {
      return true;
    }
    for (const other of this.units) {
      if (!other.crew || other === u || other.faction !== u.faction || other.aiState === 'ko') continue;
      if (!this.crewMods(other.crew).commandLink) continue;
      if (Math.hypot(other.x - u.x, other.y - u.y) <= reach) return true;
    }
    return false;
  }

  private findNearestHostileForUnit(u: UnitTank): HostileContact | null {
    let best: HostileContact | null = null;
    const scanRange = TILE_SIZE * 9.0;

    // 1. Player (hostile to Red, Green, Violet); the jammer hides it until close.
    if (u.faction !== 'blue' && this.player.hp > 0 && this.player.respawnTimer <= 0) {
      const dp = Math.hypot(this.player.x - u.x, this.player.y - u.y);
      if (dp < scanRange * (this.playerMods.jammer ? 0.6 : 1)) {
        best = { x: this.player.x, y: this.player.y, dist: dp, vx: this.player.vx, vy: this.player.vy };
      }
    }

    // 2. Any unit belonging to ANY other faction (true 4-way war!)
    for (const other of this.units) {
      if (other.aiState === 'ko' || other.faction === u.faction) continue;
      const d = Math.hypot(other.x - u.x, other.y - u.y);
      const reach = other.crew && this.crewMods(other.crew).jammer ? scanRange * 0.6 : scanRange;
      if (d < reach && (!best || d < best.dist)) {
        const [vx, vy] = this.unitVelocity(other);
        best = { x: other.x, y: other.y, dist: d, vx, vy };
      }
    }

    // 3. Rival defense turrets
    for (const t of this.turrets) {
      if (t.destroyed || t.faction === u.faction) continue;
      const d = Math.hypot(t.x - u.x, t.y - u.y);
      if (d < TILE_SIZE * 7.5 && (!best || d < best.dist)) {
        best = { x: t.x, y: t.y, dist: d, vx: 0, vy: 0 };
      }
    }

    // 4. Unshielded rival HQ bases
    for (const f of ALL_FACTIONS) {
      if (f === u.faction) continue;
      const base = this.bases[f];
      if (base.destroyed || base.shielded) continue;
      const d = Math.hypot(base.x - u.x, base.y - u.y);
      if (d < TILE_SIZE * 8.0 && (!best || d < best.dist)) {
        best = { x: base.x, y: base.y, dist: d, vx: 0, vy: 0 };
      }
    }

    return best;
  }

  private updateUnits(dt: number): void {
    const empFrozen = this.empTimer > 0;

    for (let i = this.units.length - 1; i >= 0; i--) {
      const u = this.units[i];
      u.recoil = Math.max(0, u.recoil - dt * 12);
      u.sonarRevealTimer = Math.max(0, u.sonarRevealTimer - dt);

      if (u.aiState === 'ko') {
        if (u.crew && u.koTimer <= 0) {
          // The wreck is gone; the crew waits at its HQ for a new hull.
          u.crew.respawnTimer -= dt;
          if (u.crew.respawnTimer <= 0) this.respawnCrew(u, i);
          continue;
        }
        u.koTimer -= dt;
        u.hullAngle += u.koSpin * dt;
        u.x += u.vx * dt;
        u.y += u.vy * dt;
        u.vx *= Math.max(0, 1 - dt * 6);
        u.vy *= Math.max(0, 1 - dt * 6);
        if (this.rand() < 0.35) {
          this.spawnParticle(
            u.x + (this.rand() - 0.5) * 6,
            u.y + (this.rand() - 0.5) * 6,
            (this.rand() - 0.5) * 10,
            -8 - this.rand() * 10,
            2,
            0.26,
            '#52525b',
            2,
            'square',
          );
        }
        if (u.koTimer <= 0 && !u.crew) {
          this.units.splice(i, 1);
        }
        continue;
      }

      if (empFrozen && u.faction !== 'blue') {
        if (this.rand() < 0.08 && this.isUnitVisible(u)) {
          this.spawnParticle(
            u.x + (this.rand() - 0.5) * 10,
            u.y + (this.rand() - 0.5) * 10,
            (this.rand() - 0.5) * 16,
            (this.rand() - 0.5) * 16,
            1.5,
            0.16,
            '#38bdf8',
            4,
            'square',
          );
        }
        continue;
      }

      // A command link nearby speeds the allied AI's reload by 10%.
      const linked = !u.crew && this.isUnderCommandLink(u);
      u.fireCooldown = Math.max(0, u.fireCooldown - dt * (linked ? 1.1 : 1));
      u.eraTimer = Math.max(0, u.eraTimer - dt);
      u.boostTimer = Math.max(0, u.boostTimer - dt);
      u.repathTimer -= dt;
      // Spawn protection runs out whether or not the crew is at the controls.
      if (u.crew) u.invulnTimer = Math.max(0, u.invulnTimer - dt);

      const human = this.humanInputs.get(u.id);
      if (human) {
        this.updateHumanUnit(u, dt, human);
        continue;
      }

      const hostile = this.findNearestHostileForUnit(u);
      const objective = this.pickStrategicObjectiveForUnit(u);
      // Guns lead a moving target by where it will be when the shell arrives.
      const [aimX, aimY] = hostile ? this.leadPoint(u, hostile) : [objective.x, objective.y];
      const angleToTarget = Math.atan2(aimY - u.y, aimX - u.x);

      if (u.aiState === 'telegraph') {
        u.stateTimer -= dt;
        if (u.archetype !== 'mortar' && hostile) {
          u.turretAngle = lerpAngle(u.turretAngle, angleToTarget, Math.min(1, dt * 7));
          u.telegraphTargetX = aimX;
          u.telegraphTargetY = aimY;
        }
        if (u.stateTimer <= 0) {
          this.executeUnitAttack(u);
        }
        continue;
      }

      if (u.aiState === 'recover') {
        u.stateTimer -= dt;
        if (u.burstRemaining > 0) {
          if (hostile) u.turretAngle = lerpAngle(u.turretAngle, angleToTarget, Math.min(1, dt * 7));
          u.burstTimer -= dt;
          if (u.burstTimer <= 0) {
            u.burstRemaining -= 1;
            u.burstTimer = ARCHETYPE_COMBAT[u.archetype].burstGap * this.unitReloadMult(u);
            this.fireUnitShell(u);
          }
        }
        if (u.stateTimer <= 0) {
          u.aiState = hostile ? 'alert' : 'patrol';
          u.hasAttackToken = false;
        }
      }

      if (u.repathTimer <= 0) {
        this.chooseUnitDirection(u, objective.x, objective.y, hostile);
      }

      const prevX = u.x;
      const prevY = u.y;
      const factionTactic = this.bases[u.faction].tactic;
      const tacticSpeedBonus =
        factionTactic === 'blitz' ? 1.07 : factionTactic === 'flank' ? 1.04 : 1.0;
      const moveMult =
        (u.aiState === 'recover' ? 0.45 : u.retreating ? 1.05 : hostile ? 0.9 : 0.88) *
        tacticSpeedBonus *
        (u.boostTimer > 0 ? 1.15 : 1);
      const moved = this.moveCircleWithSlide(
        u,
        u.moveDirX * u.speed * moveMult * dt,
        u.moveDirY * u.speed * moveMult * dt,
        'unit',
      );

      if (moved < u.speed * moveMult * dt * 0.25) {
        u.repathTimer = Math.min(u.repathTimer, 0.18);
      }

      // Retreating damaged AI tanks slowly field-repair when they reach their own HQ bay
      const ownBase = this.bases[u.faction];
      if (
        !ownBase.destroyed &&
        u.hp < u.maxHp &&
        Math.hypot(u.x - ownBase.x, u.y - ownBase.y) <= TILE_SIZE * 4.6 &&
        this.rand() < dt * 0.32
      ) {
        u.hp = Math.min(u.maxHp, u.hp + 1);
      }

      const stepDist = Math.hypot(u.x - prevX, u.y - prevY);
      u.treadDist += stepDist;
      if (u.treadDist - u.lastTreadMarkDist >= 11) {
        u.lastTreadMarkDist = u.treadDist;
        this.spawnDecal(u.x, u.y, u.hullAngle, 'tread', 0.15, 8);
      }

      if (Math.hypot(u.moveDirX, u.moveDirY) > 0.1) {
        u.hullAngle = lerpAngle(u.hullAngle, Math.atan2(u.moveDirY, u.moveDirX), Math.min(1, dt * 8));
      }
      u.turretAngle = lerpAngle(
        u.turretAngle,
        hostile ? angleToTarget : u.hullAngle,
        Math.min(1, dt * 7),
      );

      if (hostile && (u.aiState === 'patrol' || u.aiState === 'alert') && u.fireCooldown <= 0) {
        const canEngage = this.canUnitStartAttack(u, hostile);
        const spec = this.sideSpec(u.faction);
        if (canEngage && this.countActiveAttackTokensForFaction(u.faction) < spec.attackTokens) {
          u.hasAttackToken = true;
          u.aiState = 'telegraph';
          u.telegraphTargetX = u.archetype === 'mortar' ? hostile.x : aimX;
          u.telegraphTargetY = u.archetype === 'mortar' ? hostile.y : aimY;
          u.telegraphDuration = ARCHETYPE_COMBAT[u.archetype].telegraph * spec.telegraphMult;
          u.stateTimer = u.telegraphDuration;
        }
      }
    }
  }

  /**
   * A human-driven tank: the player movement craft applied to a unit —
   * buffered fire and dash, world-space aim, archetype ballistics and a
   * local sonar pulse. AI steering never runs for this unit.
   */
  private updateHumanUnit(u: UnitTank, dt: number, hi: HumanInput): void {
    u.dashCooldown = Math.max(0, u.dashCooldown - dt);
    u.dashTimer = Math.max(0, u.dashTimer - dt);
    u.sonarCooldown = Math.max(0, u.sonarCooldown - dt);
    if (!u.crew) u.invulnTimer = Math.max(0, u.invulnTimer - dt);

    const crew = u.crew;
    const mods = crew ? this.crewMods(crew) : null;
    if (crew && mods) {
      crew.lastDamageAge += dt;
      crew.eraTimer = Math.max(0, crew.eraTimer - dt);
      // The shield generator rebuilds one point after a quiet spell.
      if (mods.autoShield > 0 && crew.shieldHp < mods.autoShield) {
        crew.shieldRegenTimer += dt;
        if (crew.shieldRegenTimer >= SHIELD_REGEN_SEC) {
          crew.shieldRegenTimer = 0;
          crew.shieldHp = Math.min(mods.autoShield, crew.shieldHp + 1);
          this.spawnRing(u.x, u.y, '#2dd4bf', 14, 0.22);
        }
      } else {
        crew.shieldRegenTimer = 0;
      }
    }

    if (hi.fireJustPressed) u.fireBuffer = 0.12;
    else u.fireBuffer = Math.max(0, u.fireBuffer - dt);
    if (hi.dashJustPressed) u.dashBuffer = 0.14;
    else u.dashBuffer = Math.max(0, u.dashBuffer - dt);

    if (hi.sonarJustPressed && u.sonarCooldown <= 0) {
      u.sonarCooldown = u.sonarMaxCooldown;
      this.spawnRing(u.x, u.y, '#34d399', 20, 0.3);
      const reach = TILE_SIZE * (10 + (mods ? mods.radarLevel * 2 : 0));
      for (const other of this.units) {
        if (other.faction === u.faction || other.aiState === 'ko') continue;
        if (Math.hypot(other.x - u.x, other.y - u.y) <= reach) {
          other.sonarRevealTimer = Math.max(other.sonarRevealTimer, 2.5);
        }
      }
      // The repair module (or the Node frame) turns the pulse into a field repair.
      if (mods?.repairAura) {
        for (const ally of this.units) {
          if (ally.faction !== u.faction || ally.aiState === 'ko' || ally.hp >= ally.maxHp) continue;
          if (Math.hypot(ally.x - u.x, ally.y - u.y) > TILE_SIZE * 7.5) continue;
          ally.hp = Math.min(ally.maxHp, ally.hp + 1);
          this.spawnRing(ally.x, ally.y, '#34d399', 13, 0.25);
        }
      }
    }

    let moveX = (hi.right ? 1 : 0) - (hi.left ? 1 : 0);
    let moveY = (hi.down ? 1 : 0) - (hi.up ? 1 : 0);
    const moveLen = Math.hypot(moveX, moveY);
    if (moveLen > 0) {
      moveX /= moveLen;
      moveY /= moveLen;
    }

    if (u.dashBuffer > 0 && u.dashCooldown <= 0 && u.dashTimer <= 0) {
      u.dashBuffer = 0;
      u.dashCooldown = u.dashMaxCooldown;
      u.dashTimer = 0.17;
      if (crew) crew.ramHits = [];
      if (moveLen > 0) {
        u.dashDirX = moveX;
        u.dashDirY = moveY;
      } else {
        u.dashDirX = Math.cos(u.hullAngle);
        u.dashDirY = Math.sin(u.hullAngle);
      }
      if (u.id === this.focusedUnitId) this.emitAudio({ type: 'dash' });
    }

    if (u.dashTimer > 0) {
      const dashSpeed = mods ? TANK_CLASSES[CREW_CLASS].dashSpeed * mods.speedFactor : u.speed * 2.4;
      u.vx = u.dashDirX * dashSpeed;
      u.vy = u.dashDirY * dashSpeed;
      if (crew && mods?.dashRam) {
        this.applyDashRam(u.x, u.y, u.radius, u.dashDirX, u.dashDirY, u.faction, crew.ramHits, false, true);
      }
    } else {
      const accel = 13;
      u.vx += (moveX * u.speed - u.vx) * Math.min(1, accel * dt);
      u.vy += (moveY * u.speed - u.vy) * Math.min(1, accel * dt);
      if (moveLen === 0 && Math.hypot(u.vx, u.vy) < 1.5) {
        u.vx = 0;
        u.vy = 0;
      }
    }

    const prevX = u.x;
    const prevY = u.y;
    this.moveCircleWithSlide(u, u.vx * dt, u.vy * dt, 'unit');
    u.treadDist += Math.hypot(u.x - prevX, u.y - prevY);
    if (u.treadDist - u.lastTreadMarkDist >= 9) {
      u.lastTreadMarkDist = u.treadDist;
      this.spawnDecal(u.x, u.y, u.hullAngle, 'tread', 0.2, 9);
    }

    if (moveLen > 0) {
      u.hullAngle = lerpAngle(u.hullAngle, Math.atan2(moveY, moveX), Math.min(1, dt * 11));
    }
    if (hi.aimActive) {
      u.turretAngle = lerpAngle(
        u.turretAngle,
        Math.atan2(hi.aimY - u.y, hi.aimX - u.x),
        Math.min(1, dt * 18),
      );
    } else if (moveLen > 0) {
      u.turretAngle = lerpAngle(u.turretAngle, Math.atan2(moveY, moveX), Math.min(1, dt * 14));
    }

    if ((u.fireBuffer > 0 || hi.fireHeld) && u.fireCooldown <= 0) {
      u.fireBuffer = 0;
      if (crew && mods) {
        const shot = this.fireLoadoutShot({
          x: u.x,
          y: u.y,
          angle: u.turretAngle,
          faction: u.faction,
          fromPlayer: false,
          byHuman: true,
          cls: TANK_CLASSES[CREW_CLASS],
          heavyHull: false,
          mods,
          frame: crew.workshop.loadout.frame,
          overdrive: false,
          piercer: false,
          artillery: false,
          aimActive: hi.aimActive,
          aimX: hi.aimX,
          aimY: hi.aimY,
        });
        u.fireCooldown = shot.cooldown;
        u.recoil = shot.recoil;
        if (u.id === this.focusedUnitId) {
          this.emitAudio({ type: shot.heavy ? 'shoot_heavy' : 'shoot' });
        } else if (Math.hypot(u.x - this.camX - VIEW_WIDTH / 2, u.y - this.camY - VIEW_HEIGHT / 2) < TILE_SIZE * 10) {
          this.emitAudio({ type: 'shoot', weight: 0.48 });
        }
        return;
      }
      if (u.archetype === 'mortar') {
        this.mortars.push({
          id: this.nextEntityId++,
          faction: u.faction,
          x: hi.aimActive ? hi.aimX : u.x + Math.cos(u.turretAngle) * TILE_SIZE * 6,
          y: hi.aimActive ? hi.aimY : u.y + Math.sin(u.turretAngle) * TILE_SIZE * 6,
          radius: 18,
          timer: 0.92,
          maxTimer: 0.92,
        });
        u.fireCooldown = attackCycleSec(ARCHETYPE_COMBAT.mortar);
      } else {
        // Single shots at the AI tank's sustained rate: same firepower, no burst.
        const combat = ARCHETYPE_COMBAT[u.archetype];
        this.fireUnitShell(u);
        u.fireCooldown = attackCycleSec(combat) / combat.burst;
      }
    }
  }

  /**
   * Spawns a human tank at a faction's HQ: the assault hull with factory
   * parts and its own workshop, changed only through dock orders. Returns its id.
   */
  public addCoopTank(faction: Faction = 'blue', peerId = ''): number {
    const base = this.bases[faction];
    const u = this.createUnit(faction, base.spawnX, base.spawnY, 'vanguard', false);
    u.crew = {
      workshop: defaultWorkshop(),
      dockSeq: 0,
      shieldHp: 0,
      shieldRegenTimer: 0,
      lastDamageAge: 99,
      eraTimer: 0,
      meshToggle: false,
      ramHits: [],
      respawnTimer: 0,
      peerId,
    };
    u.maxHp = 0;
    u.tech = 0;
    this.refreshCrewLoadout(u);
    u.hp = u.maxHp;
    u.fireCooldown = 0;
    this.units.push(u);
    return u.id;
  }

  private chooseUnitDirection(
    u: UnitTank,
    objX: number,
    objY: number,
    hostile: { x: number; y: number; dist: number } | null,
  ): void {
    const res = computeTacticalSteering({
      unitX: u.x,
      unitY: u.y,
      archetype: u.archetype,
      flankSide: u.flankSide,
      tactic: this.bases[u.faction].tactic,
      retreating: u.retreating,
      objX,
      objY,
      hostile,
      rand: () => this.rand(),
    });
    u.moveDirX = res.dirX;
    u.moveDirY = res.dirY;
    u.repathTimer = res.repathTime;
  }

  private canUnitStartAttack(u: UnitTank, hostile: { x: number; y: number; dist: number }): boolean {
    // Researched rail guns reach further, so their crews open fire from further out.
    const reach = (ARCHETYPE_COMBAT[u.archetype].rangeTiles + techLoadout(u.tech).rangeBonus) * TILE_SIZE;
    if (u.archetype === 'mortar') {
      return hostile.dist < reach;
    }
    if (u.archetype === 'bruiser') {
      return (
        hostile.dist < reach &&
        !this.hasSteelWallBetween(u.x, u.y, hostile.x, hostile.y)
      );
    }
    return (
      hostile.dist < reach &&
      !this.hasSolidWallBetween(u.x, u.y, hostile.x, hostile.y)
    );
  }

  private hasSteelWallBetween(x0: number, y0: number, x1: number, y1: number): boolean {
    const dist = Math.hypot(x1 - x0, y1 - y0);
    const steps = Math.ceil(dist / (TILE_SIZE * 0.5));
    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      const cell = this.getTile(
        Math.floor((x0 + (x1 - x0) * t) / TILE_SIZE),
        Math.floor((y0 + (y1 - y0) * t) / TILE_SIZE),
      );
      if (cell && cell.type === TileType.Steel) return true;
    }
    return false;
  }

  private hasSolidWallBetween(x0: number, y0: number, x1: number, y1: number): boolean {
    const dist = Math.hypot(x1 - x0, y1 - y0);
    const steps = Math.ceil(dist / (TILE_SIZE * 0.5));
    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      const cell = this.getTile(
        Math.floor((x0 + (x1 - x0) * t) / TILE_SIZE),
        Math.floor((y0 + (y1 - y0) * t) / TILE_SIZE),
      );
      if (cell && (cell.type === TileType.Steel || cell.type === TileType.Brick)) return true;
    }
    return false;
  }

  /** How a tank appears to move, for a gunner leading it. */
  private unitVelocity(other: UnitTank): [number, number] {
    if (this.humanInputs.has(other.id)) return [other.vx, other.vy];
    if (other.aiState === 'telegraph' || other.aiState === 'ko') return [0, 0];
    const mult = other.aiState === 'recover' ? 0.45 : 0.9;
    return [other.moveDirX * other.speed * mult, other.moveDirY * other.speed * mult];
  }

  /** Where to point the gun: the target plus its travel during the shell's flight. */
  private leadPoint(u: UnitTank, target: HostileContact): [number, number] {
    const lead = this.sideSpec(u.faction).leadAccuracy;
    const speed = this.unitShellSpeed(u);
    if (lead <= 0 || speed <= 0) return [target.x, target.y];
    const t = target.dist / speed;
    return [target.x + target.vx * t * lead, target.y + target.vy * t * lead];
  }

  /** Reload multiplier for an AI tank: difficulty edge, faction tech, a picked-up boost. */
  private unitReloadMult(u: UnitTank): number {
    return this.sideSpec(u.faction).reloadMult * techLoadout(u.tech).reloadMult * (u.boostTimer > 0 ? 0.7 : 1);
  }

  private unitShellSpeed(u: UnitTank): number {
    return ARCHETYPE_COMBAT[u.archetype].shellSpeed * techLoadout(u.tech).shellSpeedMult;
  }

  private executeUnitAttack(u: UnitTank): void {
    const color = FACTION_META[u.faction].color;
    const combat = ARCHETYPE_COMBAT[u.archetype];
    const reload = this.unitReloadMult(u);
    if (u.faction !== 'blue' && !this.isPointVisible(u.x, u.y)) {
      if (Math.hypot(u.x - this.player.x, u.y - this.player.y) < TILE_SIZE * 14) {
        this.spawnRadarPing(u.x, u.y, color);
      }
    }

    if (u.archetype === 'mortar') {
      const spread = 12;
      const tx = Math.max(
        TILE_SIZE,
        Math.min((this.gridCols * TILE_SIZE) - TILE_SIZE, u.telegraphTargetX + (this.rand() - 0.5) * spread),
      );
      const ty = Math.max(
        TILE_SIZE,
        Math.min((this.gridRows * TILE_SIZE) - TILE_SIZE, u.telegraphTargetY + (this.rand() - 0.5) * spread),
      );
      this.mortars.push({
        id: this.nextEntityId++,
        faction: u.faction,
        x: tx,
        y: ty,
        radius: 18,
        timer: 0.92,
        maxTimer: 0.92,
        damage: combat.damage,
      });
      u.recoil = 2.2;
      u.aiState = 'recover';
      u.stateTimer = combat.recover;
      // The cooldown ticks during recover too, so it is counted from the attack.
      u.fireCooldown = combat.recover + combat.cooldown * reload;
      if (Math.hypot(u.x - this.player.x, u.y - this.player.y) < TILE_SIZE * 13) {
        this.emitAudio({ type: 'mortar_warn' });
      }
      this.spawnBurst(u.x, u.y, 4, color, 10, 30, 0.22, 2);
      return;
    }

    // One telegraph, then the whole burst: the first round now, the rest in recover.
    this.fireUnitShell(u);
    u.burstRemaining = combat.burst - 1;
    u.burstTimer = combat.burstGap * reload;
    u.aiState = 'recover';
    u.stateTimer = (combat.burst - 1) * combat.burstGap * reload + combat.recover;
    // The cooldown ticks during the burst too: it starts once the burst is over.
    u.fireCooldown = u.stateTimer + combat.cooldown * reload;
  }

  /** One round from an AI tank's gun, with the difficulty's aim error. */
  private fireUnitShell(u: UnitTank): void {
    const combat = ARCHETYPE_COMBAT[u.archetype];
    const kit = techLoadout(u.tech);
    // A human at the controls aims for themselves; only the AI gets the difficulty's aim error.
    const jitter = this.humanInputs.has(u.id) ? 0 : this.sideSpec(u.faction).aimJitter;
    const angle = u.turretAngle + (this.rand() - 0.5) * 2 * jitter;
    const speed = combat.shellSpeed * kit.shellSpeedMult;
    const color = FACTION_META[u.faction].color;
    const dirX = Math.cos(angle);
    const dirY = Math.sin(angle);
    const mx = u.x + dirX * (u.radius + 3);
    const my = u.y + dirY * (u.radius + 3);
    u.recoil = combat.damage >= 2 ? 2.6 : 2.0;
    const rangeTiles = combat.rangeTiles + kit.rangeBonus;
    this.projectiles.push({
      id: this.nextEntityId++,
      faction: u.faction,
      fromPlayer: false,
      x: mx,
      y: my,
      vx: dirX * speed,
      vy: dirY * speed,
      radius: combat.damage >= 2 ? 2.2 : 1.7,
      damage: combat.damage,
      piercing: false,
      breaksSteel: false,
      breaksBrickFast: combat.damage >= 2,
      explosiveRadius: 0,
      life: (rangeTiles * TILE_SIZE) / speed,
      color,
      trailX: mx,
      trailY: my,
    });
    this.spawnBurst(mx, my, 3, color, 14, 34, 0.12, 1.5);
    if (Math.hypot(u.x - this.player.x, u.y - this.player.y) < TILE_SIZE * 10) {
      this.emitAudio({ type: 'shoot', weight: combat.damage >= 2 ? 0.62 : 0.48 });
    }
  }

  private updateProjectiles(dt: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const proj = this.projectiles[i];
      proj.trailX = proj.x;
      proj.trailY = proj.y;
      proj.x += proj.vx * dt;
      proj.y += proj.vy * dt;
      proj.life -= dt;

      if (
        proj.life <= 0 ||
        proj.x < 0 ||
        proj.x > (this.gridCols * TILE_SIZE) ||
        proj.y < 0 ||
        proj.y > (this.gridRows * TILE_SIZE)
      ) {
        this.projectiles.splice(i, 1);
        continue;
      }

      if (proj.thermite) {
        const fc = Math.floor(proj.x / TILE_SIZE);
        const fr = Math.floor(proj.y / TILE_SIZE);
        if (this.getTile(fc, fr)?.type === TileType.Forest) this.igniteForestTile(fc, fr, proj.faction, proj.fromPlayer, proj.byHuman === true);
      }

      // Explosive barrels
      let consumed = false;
      for (const barrel of this.barrels) {
        if (barrel.exploded) continue;
        if (Math.hypot(proj.x - barrel.x, proj.y - barrel.y) <= barrel.radius + proj.radius) {
          this.detonateBarrel(barrel, proj.fromPlayer, proj.faction);
          if (!proj.piercing) {
            consumed = true;
            break;
          }
        }
      }
      if (consumed) {
        this.projectiles.splice(i, 1);
        continue;
      }

      // Defense turrets collision
      let hitTurret = false;
      for (const t of this.turrets) {
        if (t.destroyed || t.faction === proj.faction) continue;
        if (Math.hypot(proj.x - t.x, proj.y - t.y) <= t.radius + proj.radius) {
          const hitNormal = Math.atan2(-proj.vy, -proj.vx);
          this.damageTurret(t, proj.damage, proj.fromPlayer, hitNormal, proj.byHuman === true, proj.faction);
          if (proj.explosiveRadius > 0) {
            this.detonateAreaBlast(
              proj.x,
              proj.y,
              proj.explosiveRadius,
              1,
              proj.fromPlayer,
              proj.faction,
              true,
              proj.byHuman === true,
            );
          }
          if (!proj.piercing) {
            hitTurret = true;
            break;
          }
        }
      }
      if (hitTurret) {
        this.projectiles.splice(i, 1);
        continue;
      }

      // Tile collision (Brick, Steel, HQ Bases)
      const col = Math.floor(proj.x / TILE_SIZE);
      const row = Math.floor(proj.y / TILE_SIZE);
      if (this.isTileBlockingProjectile(col, row)) {
        const cell = this.getTile(col, row)!;
        const hitNormal = Math.atan2(-proj.vy, -proj.vx);
        if (cell.type === TileType.Brick) {
          cell.hp -= proj.breaksBrickFast ? 2 : proj.damage;
          this.spawnBurst(proj.x, proj.y, 5, '#d97757', 16, 48, 0.22, 2);
          if (proj.explosiveRadius > 0) {
            this.detonateAreaBlast(
              proj.x,
              proj.y,
              proj.explosiveRadius,
              1,
              proj.fromPlayer,
              proj.faction,
              true,
              proj.byHuman === true,
            );
          }
          if (Math.hypot(proj.x - this.player.x, proj.y - this.player.y) < TILE_SIZE * 12) {
            this.emitAudio({ type: 'brick_hit', weight: proj.fromPlayer ? 1 : 0.5 });
          }
          if (cell.hp <= 0) {
            cell.type = TileType.Empty;
            cell.hp = 0;
            const c = tileCenter(col, row);
            this.spawnDecal(c.x, c.y, this.rand() * Math.PI * 2, 'rubble', 0.45, 11);
            this.spawnBurst(c.x, c.y, 8, '#b84a32', 20, 62, 0.28, 2.0);
          }
          if (!proj.piercing) {
            this.projectiles.splice(i, 1);
            continue;
          }
        } else if (cell.type === TileType.Steel) {
          const isOuterBorder =
            col === 0 || col === this.gridCols - 1 || row === 0 || row === this.gridRows - 1;
          this.emitVfx({
            kind: 'armor_sparks',
            x: proj.x,
            y: proj.y,
            normalAngle: hitNormal,
            count: 8,
          });
          if (proj.explosiveRadius > 0) {
            this.detonateAreaBlast(
              proj.x,
              proj.y,
              proj.explosiveRadius,
              1,
              proj.fromPlayer,
              proj.faction,
              true,
              proj.byHuman === true,
            );
          }
          if (proj.breaksSteel && !isOuterBorder) {
            cell.hp -= 2;
            this.spawnBurst(proj.x, proj.y, 7, '#94a3b8', 22, 62, 0.24, 2);
            this.emitAudio({ type: 'brick_hit' });
            if (cell.hp <= 0) {
              cell.type = TileType.Empty;
              cell.hp = 0;
              const c = tileCenter(col, row);
              this.spawnDecal(c.x, c.y, 0, 'scorch', 0.45, 12);
            }
          } else {
            this.spawnBurst(proj.x, proj.y, 4, '#e2e8f0', 20, 52, 0.15, 1.5);
            if (proj.fromPlayer) this.emitAudio({ type: 'steel_ping' });
          }
          this.projectiles.splice(i, 1);
          continue;
        } else if (cell.type === TileType.Base) {
          for (const f of ALL_FACTIONS) {
            const b = this.bases[f];
            if (
              !b.destroyed &&
              f !== proj.faction &&
              col >= b.col &&
              col <= b.col + 1 &&
              row >= b.row &&
              row <= b.row + 1
            ) {
              this.damageBase(b, proj.damage, proj.fromPlayer, hitNormal, proj.faction);
              break;
            }
          }
          this.projectiles.splice(i, 1);
          continue;
        }
      }

      // Projectile vs Player (if fired by any rival faction)
      if (
        proj.faction !== 'blue' &&
        this.player.hp > 0 &&
        Math.hypot(proj.x - this.player.x, proj.y - this.player.y) <=
          this.player.radius + proj.radius
      ) {
        const hitNormal = Math.atan2(-proj.vy, -proj.vx);
        this.damagePlayer(proj.damage, hitNormal, 'direct');
        this.projectiles.splice(i, 1);
        continue;
      }

      // Projectile vs Any Hostile Unit (true 4-faction war!)
      let hitUnit = false;
      for (const u of this.units) {
        if (u.aiState === 'ko' || u.faction === proj.faction) continue;
        if (Math.hypot(proj.x - u.x, proj.y - u.y) <= u.radius + proj.radius) {
          if (proj.tracer) u.sonarRevealTimer = Math.max(u.sonarRevealTimer, TRACER_REVEAL_SEC);
          this.damageUnit(u, proj.damage, proj.vx, proj.vy, proj.fromPlayer, proj.faction, proj.byHuman === true);
          if (proj.explosiveRadius > 0) {
            this.detonateAreaBlast(
              proj.x,
              proj.y,
              proj.explosiveRadius,
              1,
              proj.fromPlayer,
              proj.faction,
              true,
              proj.byHuman === true,
            );
          }
          if (proj.thermite) this.igniteForestAround(proj.x, proj.y, TILE_SIZE, proj.faction, proj.fromPlayer, proj.byHuman === true);
          if (!proj.piercing) {
            hitUnit = true;
            break;
          }
        }
      }
      if (hitUnit) {
        this.projectiles.splice(i, 1);
        continue;
      }

    }
  }

  public damageTurret(
    t: BaseTurret,
    amount: number,
    creditPlayer: boolean,
    hitNormal = 0,
    byHuman = false,
    attackerFaction?: Faction,
  ): void {
    if (t.destroyed) return;
    t.hp -= amount;
    t.hitFlashTimer = 0.08;
    this.spawnBurst(t.x, t.y, 5, FACTION_META[t.faction].color, 16, 48, 0.2, 1.8);
    this.emitVfx({
      kind: 'armor_sparks',
      x: t.x,
      y: t.y,
      normalAngle: hitNormal,
      count: 9,
    });
    if (creditPlayer) this.emitAudio({ type: 'brick_hit' });

    if (t.hp <= 0) {
      t.hp = 0;
      t.destroyed = true;
      this.bases[t.faction].totalLosses += 1.5;
      this.gainTech(attackerFaction ?? (creditPlayer ? 'blue' : null), TECH_GAIN.turret);
      this.spawnDecal(t.x, t.y, 0, 'scorch', 0.55, 13);
      this.spawnBurst(t.x, t.y, 14, '#f97316', 20, 72, 0.34, 2.4);
      this.spawnRing(t.x, t.y, '#fbbf24', 18, 0.25);
      this.emitVfx({ kind: 'large_explosion', x: t.x, y: t.y, scale: 1.05 });
      this.emitVfx({
        kind: 'camera_shake',
        intensity: 0.52,
        x: t.x,
        y: t.y,
        source: 'turret',
      });

      if (byHuman && !creditPlayer && attackerFaction && attackerFaction !== t.faction) {
        this.grantScrap(attackerFaction, 60);
      }
      if (t.faction !== 'blue') {
        this.turretsDestroyedInSector++;
        if (creditPlayer) {
          this.score += 180;
          this.scrap += 60;
          if (this.score > this.bestScore) this.bestScore = this.score;
          this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.16);
          this.spawnFloatingText(t.x, t.y - 8, this.texts.turretDestroyed, '#fde047');
        }
        if (this.rand() < 0.45) {
          this.spawnRandomPowerUp(t.x, t.y);
        }
      }
      if (Math.hypot(t.x - this.player.x, t.y - this.player.y) < TILE_SIZE * 14) {
        this.emitAudio({ type: 'explosion' });
      }
    }
  }

  public damageBase(
    base: FactionBase,
    amount: number,
    creditPlayer: boolean,
    hitNormal = 0,
    attackerFaction?: Faction,
  ): void {
    if (base.destroyed) return;

    // SHIELDED HQ RULE: Base stays shielded while its faction still holds >= 1 of its 3 home POIs!
    if (base.shielded) {
      base.shieldPingTimer = 0.28;
      this.spawnBurst(base.x, base.y, 6, '#38bdf8', 16, 44, 0.2, 1.8);
      this.emitVfx({
        kind: 'armor_sparks',
        x: base.x,
        y: base.y,
        normalAngle: hitNormal,
        count: 10,
        shield: true,
      });
      if (creditPlayer) {
        this.emitAudio({ type: 'steel_ping' });
        if (this.shieldNoticeCooldown <= 0) {
          this.shieldNoticeCooldown = 1.6;
          this.spawnFloatingText(base.x, base.y - 16, this.texts.shieldHint, '#38bdf8');
        }
      }
      return;
    }

    base.hp = Math.max(0, base.hp - amount);
    base.hitFlashTimer = 0.09;
    const sparkColor = FACTION_META[base.faction].color;
    this.spawnBurst(base.x, base.y, 7, sparkColor, 18, 55, 0.24, 2);
    this.emitVfx({
      kind: 'armor_sparks',
      x: base.x,
      y: base.y,
      normalAngle: hitNormal,
      count: 11,
    });
    if (creditPlayer || Math.hypot(base.x - this.player.x, base.y - this.player.y) < TILE_SIZE * 14) {
      this.emitAudio({ type: 'brick_hit' });
    }

    if (base.hp <= 0) {
      base.destroyed = true;
      this.gainTech(attackerFaction ?? (creditPlayer ? 'blue' : null), TECH_GAIN.hq);
      for (let dr = 0; dr <= 1; dr++) {
        for (let dc = 0; dc <= 1; dc++) {
          const cell = this.getTile(base.col + dc, base.row + dr);
          if (cell) {
            cell.type = TileType.Empty;
            cell.hp = 0;
          }
        }
      }

      // Chain-detonate remaining turrets of this destroyed base
      for (const t of this.turrets) {
        if (t.faction === base.faction && !t.destroyed) {
          t.destroyed = true;
          this.spawnBurst(t.x, t.y, 10, '#f97316', 18, 60, 0.3, 2.0);
          this.emitVfx({ kind: 'large_explosion', x: t.x, y: t.y, scale: 0.9 });
        }
      }

      if (base.faction !== 'blue') {
        this.score += 1000;
        if (this.score > this.bestScore) this.bestScore = this.score;
        this.bannerText = `BAZA ${FACTION_META[base.faction].name.toUpperCase()} ZNISZCZONA!`;
        this.bannerTimer = 2.6;
        const taker = creditPlayer || attackerFaction === 'blue' ? 'blue' : attackerFaction;
        const trophy = this.takeHqTrophy(base, taker);
        if (!trophy) {
          this.grantScrap(taker ?? 'blue', 150);
          this.spawnFloatingText(base.x, base.y - 14, this.texts.hqDestroyed, '#fde047');
        }
        this.spawnRandomPowerUp(base.x, base.y);
      } else {
        this.spawnFloatingText(base.x, base.y - 14, this.texts.allyBaseDestroyed, '#ef4444');
      }

      this.hitstopTimer = Math.max(this.hitstopTimer, 0.045);
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.4);
      this.emitVfx({ kind: 'large_explosion', x: base.x, y: base.y, scale: 1.65 });
      this.emitVfx({
        kind: 'camera_shake',
        intensity: 0.92,
        x: base.x,
        y: base.y,
        source: 'hq',
      });
      this.screenFlashAlpha = 0.2;
      this.screenFlashColor = base.faction !== 'blue' ? '#fbbf24' : '#ef4444';
      this.emitAudio({ type: 'relay_destroy' });
      this.spawnBurst(base.x, base.y, 26, '#f97316', 24, 92, 0.44, 2.8);
      this.spawnRing(base.x, base.y, '#fbbf24', 38, 0.34);
    }
  }

  /**
   * The first enemy HQ a side destroys in a district hands over its faction's
   * frame blueprint (two on the FFA map). A blueprint already owned pays scrap.
   * Returns true when a blueprint was taken.
   */
  private takeHqTrophy(base: FactionBase, taker: Faction | undefined): boolean {
    if (!taker || taker === base.faction) return false;
    const limit = this.mode === 'ffa' ? 2 : 1;
    if (this.trophiesThisDistrict[taker] >= limit) return false;
    const frame = frameForBlueprint(base.faction);
    if (!frame) return false;
    const owned = this.blueprints[taker];
    if (owned.includes(base.faction)) return false;
    this.blueprints[taker] = [...owned, base.faction];
    this.trophiesThisDistrict[taker]++;
    if (taker === this.viewerFaction()) {
      this.bannerText = this.texts.blueprintBanner(frame);
      this.bannerTimer = 3.0;
    }
    this.spawnFloatingText(base.x, base.y - 14, this.texts.hqBlueprint(frame), FRAME_SPECS[frame].accentHex);
    return true;
  }

  /** The side this client watches: its own human tank's, or the Alliance in solo. */
  private viewerFaction(): Faction {
    if (this.focusedUnitId === null) return 'blue';
    return this.units.find((u) => u.id === this.focusedUnitId)?.faction ?? 'blue';
  }

  private updateMortars(dt: number): void {
    for (let i = this.mortars.length - 1; i >= 0; i--) {
      const m = this.mortars[i];
      m.timer -= dt;
      if (m.timer <= 0) {
        this.mortars.splice(i, 1);
        const hitsBases = m.fromPlayer === true || m.byHuman === true;
        this.detonateAreaBlast(m.x, m.y, m.radius, m.damage ?? 1, m.fromPlayer === true, m.faction, true, m.byHuman === true, hitsBases);
        if (m.thermite) this.igniteForestAround(m.x, m.y, m.radius, m.faction, m.fromPlayer === true, m.byHuman === true);
      }
    }
  }

  public detonateBarrel(
    barrel: ExplosiveBarrel,
    creditPlayer: boolean,
    attackerFaction: Faction = 'blue',
  ): void {
    if (barrel.exploded) return;
    barrel.exploded = true;
    this.hitstopTimer = Math.max(this.hitstopTimer, 0.032);
    this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.3);
    this.emitVfx({ kind: 'large_explosion', x: barrel.x, y: barrel.y, scale: 1.2 });
    this.emitVfx({
      kind: 'camera_shake',
      intensity: 0.65,
      x: barrel.x,
      y: barrel.y,
      source: 'barrel',
    });
    this.screenFlashAlpha = 0.12;
    this.screenFlashColor = '#fb923c';
    this.emitAudio({ type: 'barrel_blast' });
    this.detonateAreaBlast(
      barrel.x,
      barrel.y,
      TILE_SIZE * 2.4,
      3,
      creditPlayer,
      attackerFaction,
      false,
    );
  }

  private detonateAreaBlast(
    x: number,
    y: number,
    radius: number,
    damage: number,
    creditPlayer: boolean,
    attackerFaction: Faction,
    isArtillery = false,
    byHuman = false,
    hitsBases = false,
  ): void {
    this.spawnDecal(x, y, this.rand() * Math.PI * 2, 'scorch', 0.55, radius * 0.85);
    this.spawnBurst(x, y, 14, '#f97316', 20, 74, 0.32, 2.3);
    this.spawnBurst(x, y, 7, '#fef08a', 14, 48, 0.2, 1.5);
    this.spawnRing(x, y, '#fb923c', radius, 0.24);

    if (isArtillery) {
      this.emitVfx({ kind: 'artillery_impact', x, y, radius });
      this.emitVfx({
        kind: 'camera_shake',
        intensity: radius >= 24 ? 0.76 : 0.58,
        x,
        y,
        source: 'artillery',
      });
      if (Math.hypot(x - this.player.x, y - this.player.y) < TILE_SIZE * 16) {
        this.emitAudio({ type: 'explosion', weight: 1.0 });
      }
    }

    const minCol = Math.max(1, Math.floor((x - radius) / TILE_SIZE));
    const maxCol = Math.min(this.gridCols - 2, Math.floor((x + radius) / TILE_SIZE));
    const minRow = Math.max(1, Math.floor((y - radius) / TILE_SIZE));
    const maxRow = Math.min(this.gridRows - 2, Math.floor((y + radius) / TILE_SIZE));

    for (let r = minRow; r <= maxRow; r++) {
      for (let c = minCol; c <= maxCol; c++) {
        const cell = this.getTile(c, r);
        if (!cell) continue;
        const center = tileCenter(c, r);
        if (Math.hypot(center.x - x, center.y - y) > radius) continue;

        if (cell.type === TileType.Brick || (creditPlayer && damage >= 3 && cell.type === TileType.Steel)) {
          cell.type = TileType.Empty;
          cell.hp = 0;
          this.spawnDecal(center.x, center.y, this.rand() * Math.PI, 'rubble', 0.4, 10);
        }
      }
    }

    for (const other of this.barrels) {
      if (!other.exploded && Math.hypot(other.x - x, other.y - y) <= radius + other.radius) {
        this.detonateBarrel(other, creditPlayer, attackerFaction);
      }
    }

    for (const t of this.turrets) {
      if (t.destroyed || t.faction === attackerFaction) continue;
      if (Math.hypot(t.x - x, t.y - y) <= radius + t.radius) {
        this.damageTurret(t, damage, creditPlayer, Math.atan2(t.y - y, t.x - x), byHuman, attackerFaction);
      }
    }

    // The 120 mm drops its rounds on HQs too; AI mortars keep to tanks and walls.
    if (hitsBases) {
      for (const f of ALL_FACTIONS) {
        const base = this.bases[f];
        if (f === attackerFaction || base.destroyed) continue;
        if (Math.hypot(base.x - x, base.y - y) <= radius + TILE_SIZE) {
          this.damageBase(base, damage, creditPlayer, Math.atan2(base.y - y, base.x - x), attackerFaction);
        }
      }
    }

    for (const u of this.units) {
      if (u.aiState === 'ko' || u.faction === attackerFaction) continue;
      const dist = Math.hypot(u.x - x, u.y - y);
      if (dist <= radius + u.radius) {
        const nx = (u.x - x) / (dist || 1);
        const ny = (u.y - y) / (dist || 1);
        this.damageUnit(u, damage, nx * 82, ny * 82, creditPlayer, attackerFaction, byHuman, 'splash');
      }
    }

    // Same blast, same rules: the player takes what a tank in its spot would.
    if (
      attackerFaction !== 'blue' &&
      Math.hypot(this.player.x - x, this.player.y - y) <= radius + this.player.radius
    ) {
      this.damagePlayer(damage, Math.atan2(this.player.y - y, this.player.x - x), 'splash');
    }
  }

  public damageUnit(
    u: UnitTank,
    amount: number,
    impulseVx: number,
    impulseVy: number,
    creditPlayer: boolean,
    creditFaction?: Faction,
    byHuman = false,
    kind: HitKind = 'direct',
  ): void {
    if (u.aiState === 'ko') return;
    if (u.crew) {
      if (u.invulnTimer > 0) return;
      amount = this.absorbCrewHit(u, u.crew, amount, kind, Math.atan2(-impulseVy, -impulseVx));
      if (amount <= 0) return;
    } else if (kind === 'direct' && u.eraTimer <= 0 && techLoadout(u.tech).era) {
      // Researched reactive armour shrugs one direct hit per recharge, as on the player's tank.
      u.eraTimer = ERA_COOLDOWN_SEC;
      this.armorShrug(u.x, u.y, Math.atan2(-impulseVy, -impulseVx), null);
      return;
    }
    u.hp -= amount;
    u.hitFlashTimer = 0.065;
    if (u.faction !== 'blue') {
      u.sonarRevealTimer = Math.max(u.sonarRevealTimer, 1.5);
    }

    const impLen = Math.hypot(impulseVx, impulseVy) || 1;
    const knX = (impulseVx / impLen) * 36;
    const knY = (impulseVy / impLen) * 36;
    const hitNormal = Math.atan2(-impulseVy, -impulseVx);

    // Directional metallic armor sparks on every hit
    this.emitVfx({
      kind: 'armor_sparks',
      x: u.x - (impulseVx / impLen) * (u.radius * 0.55),
      y: u.y - (impulseVy / impLen) * (u.radius * 0.55),
      normalAngle: hitNormal,
      count: u.archetype === 'bruiser' || u.archetype === 'vanguard' ? 12 : 9,
    });

    if (u.hp <= 0) {
      u.hp = 0;
      u.aiState = 'ko';
      u.hasAttackToken = false;
      u.koTimer = 0.3;
      u.koSpin = (this.rand() < 0.5 ? -1 : 1) * (4.0 + this.rand() * 3.0);
      if (u.crew) {
        u.crew.respawnTimer = CREW_RESPAWN_SEC;
        u.crew.shieldHp = 0;
      }
      u.vx = knX;
      u.vy = knY;
      this.bases[u.faction].totalLosses += 1;
      this.gainTech(creditFaction ?? (creditPlayer ? 'blue' : null), TECH_GAIN.kill);
      if (creditFaction) {
        this.factionScores[creditFaction] +=
          u.archetype === 'vanguard'
            ? 320
            : u.archetype === 'bruiser'
              ? 240
              : u.archetype === 'mortar'
                ? 200
                : 120;
      }

      const isLargeUnit =
        u.archetype === 'bruiser' || u.archetype === 'vanguard' || u.archetype === 'mortar';
      const explosionScale =
        u.archetype === 'vanguard' ? 1.35 : u.archetype === 'bruiser' ? 1.25 : isLargeUnit ? 1.05 : 0.75;
      this.emitVfx({ kind: 'large_explosion', x: u.x, y: u.y, scale: explosionScale });

      if (isLargeUnit) {
        this.emitVfx({
          kind: 'camera_shake',
          intensity: u.archetype === 'vanguard' ? 0.76 : u.archetype === 'bruiser' ? 0.68 : 0.54,
          x: u.x,
          y: u.y,
          source: 'large_unit',
        });
      }

      if (u.faction !== 'blue') {
        this.killsInSector++;
        if (creditPlayer) {
          this.combo = Math.min(8, this.combo + 1);
          this.comboTimer = COMBO_WINDOW_SEC;
          this.maxCombo = Math.max(this.maxCombo, this.combo);

          const basePts =
            u.archetype === 'vanguard'
              ? 320
              : u.archetype === 'bruiser'
                ? 240
                : u.archetype === 'mortar'
                  ? 200
                  : 120;
          const awarded = basePts * this.combo;
          this.score += awarded;
          this.scrap += u.archetype === 'bruiser' || u.archetype === 'vanguard' ? 45 : 35;
          if (this.score > this.bestScore) this.bestScore = this.score;

          this.hitstopTimer = Math.max(this.hitstopTimer, isLargeUnit ? 0.036 : 0.022);
          this.cameraTrauma = Math.min(1, this.cameraTrauma + (isLargeUnit ? 0.24 : 0.12));
          this.spawnFloatingText(
            u.x,
            u.y - 7,
            this.combo > 1 ? `+${awarded} x${this.combo}` : `+${awarded}`,
            this.combo >= 3 ? '#fde047' : '#f8fafc',
          );
        }
        if (u.isEliteDropper && this.pickups.length < 7) {
          this.spawnRandomPowerUp(u.x, u.y);
        }
      }
      const killer = creditPlayer ? 'blue' : byHuman ? creditFaction : undefined;
      if (killer && killer !== u.faction) {
        if (byHuman && !creditPlayer) {
          this.grantScrap(killer, u.archetype === 'bruiser' || u.archetype === 'vanguard' ? 45 : 35);
        }
        this.maybeDropWreckPart(u);
      }

      if (Math.hypot(u.x - this.player.x, u.y - this.player.y) < TILE_SIZE * 14) {
        this.emitAudio({ type: 'explosion', weight: creditPlayer || isLargeUnit ? 1 : 0.55 });
      }
      this.spawnDecal(u.x, u.y, this.rand() * Math.PI * 2, 'scorch', 0.45, isLargeUnit ? 16 : 13);
      this.spawnBurst(u.x, u.y, 12, '#f97316', 20, 68, 0.32, 2.2);
      this.spawnBurst(u.x, u.y, 6, '#fde047', 14, 48, 0.2, 1.5);
      this.spawnRing(u.x, u.y, FACTION_META[u.faction].color, isLargeUnit ? 20 : 15, 0.24);
    } else {
      this.moveCircleWithSlide(u, knX * 0.045, knY * 0.045, 'unit');
      this.spawnBurst(u.x, u.y, 5, FACTION_META[u.faction].light, 16, 46, 0.18, 1.5);
      if (creditPlayer) {
        this.emitAudio({ type: 'brick_hit', weight: 0.85 });
      }
    }
  }

  public damagePlayer(amount: number, hitNormal = -Math.PI / 2, kind: HitKind = 'direct'): void {
    const p = this.player;
    if (this.pendingOutcome !== null) return;
    p.lastDamageAge = 0;
    p.shieldRegenTimer = 0;
    const mods = this.playerMods;

    // Reactive blocks shrug off one direct round per cooldown.
    if (kind === 'direct' && mods.era && p.eraTimer <= 0) {
      p.eraTimer = ERA_COOLDOWN_SEC;
      this.armorShrug(p.x, p.y, hitNormal, this.texts.eraBlock);
      return;
    }
    // Mesh skirts halve splash: single fragments are stopped every other hit.
    if (kind === 'splash' && mods.mesh) {
      if (amount <= 1) {
        p.meshToggle = !p.meshToggle;
        if (p.meshToggle) {
          this.armorShrug(p.x, p.y, hitNormal, null);
          return;
        }
      } else {
        amount = Math.ceil(amount / 2);
      }
    }

    // The shield soaks what it holds; the rest goes through, as on any crew tank.
    const soaked = Math.min(p.shieldHp, amount);
    if (soaked > 0) {
      p.shieldHp -= soaked;
      amount -= soaked;
    }
    if (soaked > 0 && amount <= 0) {
      p.hitFlashTimer = 0.09;
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.14);
      this.emitVfx({
        kind: 'armor_sparks',
        x: p.x,
        y: p.y,
        normalAngle: hitNormal,
        count: 11,
        shield: true,
      });
      this.emitVfx({
        kind: 'camera_shake',
        intensity: 0.26,
        x: p.x,
        y: p.y,
        source: 'player_hit',
      });
      this.spawnRing(p.x, p.y, '#34d399', 15, 0.24);
      this.emitAudio({ type: 'steel_ping' });
      return;
    }

    p.hp = Math.max(0, p.hp - amount);
    p.hitFlashTimer = 0.1;
    this.combo = 0;
    this.comboTimer = 0;

    this.hitstopTimer = Math.max(this.hitstopTimer, 0.028);
    this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.26);
    this.emitVfx({
      kind: 'armor_sparks',
      x: p.x,
      y: p.y,
      normalAngle: hitNormal,
      count: 13,
    });
    this.emitVfx({
      kind: 'camera_shake',
      intensity: p.hp <= 0 ? 0.82 : 0.42,
      x: p.x,
      y: p.y,
      source: 'player_hit',
    });
    this.screenFlashAlpha = 0.18;
    this.screenFlashColor = '#ef4444';
    this.emitAudio({ type: 'player_hurt' });
    this.spawnBurst(p.x, p.y, 10, '#ef4444', 20, 60, 0.28, 2);

    if (p.hp <= 0) {
      this.emitVfx({ kind: 'large_explosion', x: p.x, y: p.y, scale: 1.4 });
      this.spawnBurst(p.x, p.y, 20, '#f97316', 24, 82, 0.4, 2.6);
      this.bases.blue.totalLosses += 1;

      if (!this.bases.blue.destroyed) {
        // Player respawns at Blue HQ with escalating rebuild timer!
        p.deaths++;
        const respawnSec = computePlayerRespawnSec(p.deaths, this.sectorElapsedSec);
        p.respawnTimer = respawnSec;
        p.respawnDuration = respawnSec;
        p.inBaseZone = false;
        this.bannerText = `CZOŁG ZNISZCZONY · RESPAWN W HQ: ${respawnSec.toFixed(1)}s`;
        this.bannerTimer = 2.8;
        this.spawnFloatingText(p.x, p.y - 10, this.texts.respawnText(respawnSec), '#f87171');
        this.emitAudio({ type: 'explosion', weight: 1 });
      } else {
        this.pendingOutcome = { outcome: 'gameover', reason: 'player_destroyed' };
        this.beatTimer = 0.55;
        this.emitAudio({ type: 'gameover' });
      }
    }
  }

  /** Sparks and a ping for a hit the armour absorbed; optional floating text. */
  private armorShrug(x: number, y: number, hitNormal: number, text: string | null): void {
    this.emitVfx({ kind: 'armor_sparks', x, y, normalAngle: hitNormal, count: 12 });
    this.spawnBurst(x, y, 6, '#fbbf24', 16, 48, 0.2, 1.8);
    if (text) this.spawnFloatingText(x, y - 10, text, '#fbbf24');
    this.emitAudio({ type: 'steel_ping' });
  }

  /**
   * Armour, mesh and shield of a human-driven tank. Returns the damage that
   * still reaches its hull.
   */
  private absorbCrewHit(u: UnitTank, crew: HumanCrew, amount: number, kind: HitKind, hitNormal: number): number {
    const mods = this.crewMods(crew);
    crew.lastDamageAge = 0;
    crew.shieldRegenTimer = 0;
    if (kind === 'direct' && mods.era && crew.eraTimer <= 0) {
      crew.eraTimer = ERA_COOLDOWN_SEC;
      this.armorShrug(u.x, u.y, hitNormal, this.texts.eraBlock);
      return 0;
    }
    if (kind === 'splash' && mods.mesh) {
      if (amount <= 1) {
        crew.meshToggle = !crew.meshToggle;
        if (crew.meshToggle) {
          this.armorShrug(u.x, u.y, hitNormal, null);
          return 0;
        }
      } else {
        amount = Math.ceil(amount / 2);
      }
    }
    if (crew.shieldHp > 0) {
      const soaked = Math.min(crew.shieldHp, amount);
      crew.shieldHp -= soaked;
      amount -= soaked;
      this.spawnRing(u.x, u.y, '#34d399', 14, 0.22);
      if (amount <= 0) {
        this.emitVfx({ kind: 'armor_sparks', x: u.x, y: u.y, normalAngle: hitNormal, count: 9, shield: true });
        return 0;
      }
    }
    return amount;
  }

  /** A wreck sometimes leaves a part from its archetype's pool. */
  private maybeDropWreckPart(u: UnitTank): void {
    if (this.rand() >= WRECK_DROP_CHANCE) return;
    const part = pickWreckPart(u.archetype, this.rand());
    if (!part) return;
    this.partDrops.push({
      id: this.nextEntityId++,
      part,
      x: u.x,
      y: u.y,
      life: PART_DROP_LIFE_SEC,
      bobPhase: this.rand() * Math.PI * 2,
    });
  }

  /** Part drops bob, expire and go to whoever drives over them first. */
  private updatePartDrops(dt: number): void {
    const p = this.player;
    const playerAlive = this.mode === 'solo' && p.hp > 0 && p.respawnTimer <= 0;
    for (let i = this.partDrops.length - 1; i >= 0; i--) {
      const d = this.partDrops[i];
      d.life -= dt;
      d.bobPhase += dt * 4;
      if (d.life <= 0) {
        this.partDrops.splice(i, 1);
        continue;
      }
      if (playerAlive && Math.hypot(p.x - d.x, p.y - d.y) <= p.radius + 7) {
        this.partDrops.splice(i, 1);
        const result = this.storeFoundPart(this.workshop, d.part);
        this.workshop = result.workshop;
        if (result.scrap > 0) this.scrap += result.scrap;
        this.announcePartFound(d.x, d.y, d.part, result.scrap);
        continue;
      }
      for (const u of this.units) {
        if (!u.crew || u.aiState === 'ko') continue;
        if (Math.hypot(u.x - d.x, u.y - d.y) > u.radius + 7) continue;
        this.partDrops.splice(i, 1);
        const result = this.storeFoundPart(u.crew.workshop, d.part);
        u.crew.workshop = result.workshop;
        if (result.scrap > 0) this.grantScrap(u.faction, result.scrap);
        this.announcePartFound(d.x, d.y, d.part, result.scrap);
        break;
      }
    }
  }

  /** Puts a found part into storage, or scraps it when it is a duplicate or storage is full. */
  private storeFoundPart(ws: Workshop, part: PartId): { workshop: Workshop; scrap: number } {
    const owned = ws.storage.includes(part) || mountedParts(ws.loadout).includes(part);
    if (owned || ws.storage.length >= STORAGE_SLOTS) {
      return { workshop: ws, scrap: WRECK_PART_VALUE };
    }
    return { workshop: { ...ws, storage: [...ws.storage, part] }, scrap: 0 };
  }

  private announcePartFound(x: number, y: number, part: PartId, scrap: number): void {
    const text = scrap > 0 ? this.texts.partFoundScrapped(scrap) : this.texts.partFound(part);
    this.spawnFloatingText(x, y - 10, text, scrap > 0 ? '#fde047' : '#fbbf24');
    this.spawnRing(x, y, '#fbbf24', 14, 0.24);
    this.emitAudio({ type: 'pickup' });
  }

  /** Thermite sets every forest tile within `radius` alight. */
  private igniteForestAround(x: number, y: number, radius: number, faction: Faction, byPlayer: boolean, byHuman = false): void {
    const minCol = Math.max(0, Math.floor((x - radius) / TILE_SIZE));
    const maxCol = Math.min(this.gridCols - 1, Math.floor((x + radius) / TILE_SIZE));
    const minRow = Math.max(0, Math.floor((y - radius) / TILE_SIZE));
    const maxRow = Math.min(this.gridRows - 1, Math.floor((y + radius) / TILE_SIZE));
    for (let r = minRow; r <= maxRow; r++) {
      for (let c = minCol; c <= maxCol; c++) {
        const center = tileCenter(c, r);
        if (Math.hypot(center.x - x, center.y - y) > radius + TILE_SIZE * 0.5) continue;
        this.igniteForestTile(c, r, faction, byPlayer, byHuman);
      }
    }
  }

  private igniteForestTile(col: number, row: number, faction: Faction, byPlayer: boolean, byHuman = false): void {
    const cell = this.getTile(col, row);
    if (!cell || cell.type !== TileType.Forest) return;
    if (this.burningTiles.some((b) => b.col === col && b.row === row)) return;
    this.burningTiles.push({ col, row, timer: FOREST_BURN_SEC, tick: 0.5, faction, byPlayer, byHuman: byHuman || undefined });
  }

  /** Burning forest hurts whoever stands in it, then burns down to open ground. */
  private updateBurningTiles(dt: number): void {
    for (let i = this.burningTiles.length - 1; i >= 0; i--) {
      const b = this.burningTiles[i];
      b.timer -= dt;
      b.tick -= dt;
      const center = tileCenter(b.col, b.row);
      if (this.rand() < dt * 10) {
        this.spawnParticle(
          center.x + (this.rand() - 0.5) * TILE_SIZE * 0.8,
          center.y + (this.rand() - 0.5) * TILE_SIZE * 0.8,
          (this.rand() - 0.5) * 6,
          -10 - this.rand() * 12,
          2,
          0.4,
          this.rand() < 0.5 ? '#f97316' : '#fde047',
          3,
          'square',
        );
      }
      if (b.tick <= 0) {
        b.tick = 1;
        const reach = TILE_SIZE * 0.75;
        for (const u of this.units) {
          if (u.aiState === 'ko' || u.faction === b.faction) continue;
          if (Math.hypot(u.x - center.x, u.y - center.y) <= reach) {
            this.damageUnit(u, 1, 0, -1, b.byPlayer, b.faction, b.byHuman === true, 'fire');
          }
        }
        const p = this.player;
        if (b.faction !== 'blue' && p.hp > 0 && p.respawnTimer <= 0 && Math.hypot(p.x - center.x, p.y - center.y) <= reach) {
          this.damagePlayer(1, -Math.PI / 2, 'fire');
        }
      }
      if (b.timer <= 0) {
        this.burningTiles.splice(i, 1);
        const cell = this.getTile(b.col, b.row);
        if (cell && cell.type === TileType.Forest) {
          cell.type = TileType.Empty;
          cell.hp = 0;
          this.spawnDecal(center.x, center.y, this.rand() * Math.PI * 2, 'scorch', 0.5, 12);
        }
      }
    }
  }

  /**
   * The Charge frame's boost rams: every hostile tank the dash passes through
   * loses DASH_RAM_DAMAGE armour, once per dash.
   */
  private applyDashRam(
    x: number,
    y: number,
    radius: number,
    dirX: number,
    dirY: number,
    faction: Faction,
    hits: number[],
    creditPlayer: boolean,
    byHuman = false,
  ): void {
    for (const u of this.units) {
      if (u.aiState === 'ko' || u.faction === faction || hits.includes(u.id)) continue;
      if (Math.hypot(u.x - x, u.y - y) > radius + u.radius + 2) continue;
      hits.push(u.id);
      this.damageUnit(u, DASH_RAM_DAMAGE, dirX * 120, dirY * 120, creditPlayer, faction, byHuman, 'ram');
      this.spawnFloatingText(u.x, u.y - 8, this.texts.dashRam, '#fb923c');
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.18);
    }
  }

  public spawnRandomPowerUp(x: number, y: number): void {
    const types: PowerUpType[] = [
      'overdrive',
      'piercer',
      'repair',
      'emp',
      'shield',
      'artillery',
      'turbo',
      'aim_optics',
      'enemy_tracker',
    ];
    const type = types[Math.floor(this.rand() * types.length)];
    this.spawnPowerUp(type, x, y);
  }

  public spawnPowerUp(type: PowerUpType, x: number, y: number): void {
    const cx = Math.max(TILE_SIZE * 1.5, Math.min((this.gridCols * TILE_SIZE) - TILE_SIZE * 1.5, x));
    const cy = Math.max(TILE_SIZE * 1.5, Math.min((this.gridRows * TILE_SIZE) - TILE_SIZE * 1.5, y));
    this.pickups.push({
      id: this.nextEntityId++,
      type,
      x: cx,
      y: cy,
      life: 28,
      bobPhase: 0,
    });
  }

  private updatePickups(dt: number): void {
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const item = this.pickups[i];
      item.life -= dt;
      item.bobPhase += dt * 4.0;
      if (item.life <= 0) {
        this.pickups.splice(i, 1);
        continue;
      }
      if (
        this.player.hp > 0 &&
        this.player.respawnTimer <= 0 &&
        Math.hypot(this.player.x - item.x, this.player.y - item.y) <= this.player.radius + 7
      ) {
        this.applyPowerUp(item.type, item.x, item.y);
        this.pickups.splice(i, 1);
        continue;
      }
      // Rival AI tanks grab crates they drive over too: the player has no monopoly
      // on supplies. Allied AI leaves them to the player.
      const grabber = this.units.find(
        (u) =>
          !u.crew &&
          u.faction !== 'blue' &&
          u.aiState !== 'ko' &&
          Math.hypot(u.x - item.x, u.y - item.y) <= u.radius + 7,
      );
      if (grabber) {
        this.applyUnitPowerUp(grabber, item.type);
        this.pickups.splice(i, 1);
      }
    }
  }

  /** A crate in an AI tank's hands: field repair, or a reload-and-drive boost. */
  private applyUnitPowerUp(u: UnitTank, type: PowerUpType): void {
    if (type === 'repair' || type === 'shield') {
      u.hp = Math.min(u.maxHp, u.hp + 2);
    } else {
      u.boostTimer = 10;
    }
    if (u.faction === 'blue' || this.isPointVisible(u.x, u.y)) {
      this.spawnRing(u.x, u.y, FACTION_META[u.faction].color, 14, 0.3);
    }
  }

  public applyPowerUp(type: PowerUpType, x: number, y: number): void {
    this.score += 150;
    this.scrap += 25;
    if (this.score > this.bestScore) this.bestScore = this.score;
    this.emitAudio({ type: type === 'emp' ? 'emp' : 'pickup' });

    switch (type) {
      case 'overdrive':
        this.player.overdriveTimer = 12;
        this.spawnFloatingText(x, y - 6, this.texts.pickupOverdrive, '#fde047');
        this.spawnRing(x, y, '#fde047', 18, 0.25);
        break;
      case 'piercer':
        this.player.piercerTimer = 12;
        this.spawnFloatingText(x, y - 6, this.texts.pickupPiercer, '#38bdf8');
        this.spawnRing(x, y, '#38bdf8', 18, 0.25);
        break;
      case 'repair':
        if (this.player.hp < this.player.maxHp) {
          this.player.hp = Math.min(this.player.maxHp, this.player.hp + 2);
        } else {
          this.player.shieldHp = Math.min(5, this.player.shieldHp + 1);
        }
        this.spawnFloatingText(x, y - 6, this.texts.pickupRepair, '#34d399');
        this.spawnRing(x, y, '#34d399', 20, 0.28);
        break;
      case 'shield':
        this.player.shieldHp = Math.min(5, this.player.shieldHp + 2);
        this.spawnFloatingText(x, y - 6, this.texts.pickupShield, '#2dd4bf');
        this.spawnRing(x, y, '#2dd4bf', 22, 0.3);
        break;
      case 'artillery':
        this.player.artilleryTimer = 10;
        this.spawnFloatingText(x, y - 6, this.texts.pickupArtillery, '#fb923c');
        this.spawnRing(x, y, '#fb923c', 22, 0.3);
        break;
      case 'turbo':
        this.player.turboTimer = 12;
        this.spawnFloatingText(x, y - 6, this.texts.pickupTurbo, '#facc15');
        this.spawnRing(x, y, '#facc15', 20, 0.28);
        break;
      case 'emp':
        this.empTimer = 7.0;
        this.screenFlashAlpha = 0.14;
        this.screenFlashColor = '#38bdf8';
        this.spawnFloatingText(x, y - 6, this.texts.pickupEmp, '#a78bfa');
        this.spawnRing(x, y, '#a78bfa', 65, 0.35);
        break;
      case 'aim_optics':
        this.player.aimOpticsTimer = 18;
        this.spawnFloatingText(x, y - 6, this.texts.pickupAimOptics, '#fb7185');
        this.spawnRing(x, y, '#fb7185', 24, 0.32);
        break;
      case 'enemy_tracker':
        this.player.enemyTrackerTimer = 20;
        this.spawnFloatingText(x, y - 6, this.texts.pickupEnemyTracker, '#34d399');
        this.spawnRing(x, y, '#34d399', 24, 0.32);
        break;
    }
  }

  private finalizeOutcome(
    outcome: 'sector_clear' | 'victory' | 'gameover',
    reason: RunSnapshot['reason'],
  ): void {
    this.pendingOutcome = null;
    if (this.score > this.bestScore) this.bestScore = this.score;
    this.lastRunSnapshot = {
      outcome,
      reason,
      tankClass: this.player.tankClass,
      sectorIndex: this.sectorIndex,
      sectorName: DISTRICTS[this.sectorIndex]?.name ?? 'Miasto',
      score: Math.round(this.score),
      bestScore: Math.round(this.bestScore),
      kills: this.killsInSector,
      turretsDestroyed: this.turretsDestroyedInSector,
      enemyBasesDestroyed: this.getEnemyBasesDestroyedCount(),
      enemyBasesTotal: ENEMY_FACTIONS.length,
      poisHeld: this.getPoisHeldCount('blue'),
      poisTotal: this.pois.length,
      exploredPct: this.getExploredPct(),
      maxCombo: this.maxCombo,
      clearTimeSec: Math.round(this.sectorElapsedSec),
    };
    this.phase = outcome;
  }

  public moveCircleWithSlide(
    entity: { x: number; y: number; radius: number },
    dx: number,
    dy: number,
    kind: 'player' | 'unit',
  ): number {
    const startX = entity.x;
    const startY = entity.y;

    entity.x += dx;
    this.resolveTileCollisions(entity, dx, 0, kind === 'player');

    entity.y += dy;
    this.resolveTileCollisions(entity, 0, dy, kind === 'player');

    if (kind !== 'player' && this.player.hp > 0) {
      this.separateCircles(entity, this.player, 0.55);
    }

    for (const u of this.units) {
      if (u === (entity as unknown as UnitTank) || u.aiState === 'ko') continue;
      this.separateCircles(entity, u, 0.5);
    }

    for (const t of this.turrets) {
      if (t.destroyed) continue;
      this.separateCircleStatic(entity, t.x, t.y, t.radius);
    }

    for (const b of this.barrels) {
      if (b.exploded) continue;
      this.separateCircleStatic(entity, b.x, b.y, b.radius);
    }

    const pad = TILE_SIZE + entity.radius;
    entity.x = Math.max(pad, Math.min((this.gridCols * TILE_SIZE) - pad, entity.x));
    entity.y = Math.max(pad, Math.min((this.gridRows * TILE_SIZE) - pad, entity.y));

    return Math.hypot(entity.x - startX, entity.y - startY);
  }

  private resolveTileCollisions(
    entity: { x: number; y: number; radius: number },
    moveX: number,
    moveY: number,
    allowCornerSlide: boolean,
  ): void {
    const r = entity.radius;
    const minCol = Math.floor((entity.x - r) / TILE_SIZE);
    const maxCol = Math.floor((entity.x + r) / TILE_SIZE);
    const minRow = Math.floor((entity.y - r) / TILE_SIZE);
    const maxRow = Math.floor((entity.y + r) / TILE_SIZE);

    for (let row = minRow; row <= maxRow; row++) {
      for (let col = minCol; col <= maxCol; col++) {
        if (!this.isTileBlockingTank(col, row)) continue;

        const rectLeft = col * TILE_SIZE;
        const rectTop = row * TILE_SIZE;
        const rectRight = rectLeft + TILE_SIZE;
        const rectBottom = rectTop + TILE_SIZE;

        const closestX = Math.max(rectLeft, Math.min(entity.x, rectRight));
        const closestY = Math.max(rectTop, Math.min(entity.y, rectBottom));

        const distX = entity.x - closestX;
        const distY = entity.y - closestY;
        const distSq = distX * distX + distY * distY;

        if (distSq < r * r) {
          const dist = Math.sqrt(distSq);
          if (dist > 0.0001) {
            const overlap = r - dist;
            entity.x += (distX / dist) * overlap;
            entity.y += (distY / dist) * overlap;

            if (allowCornerSlide) {
              if (Math.abs(moveX) > 0 && Math.abs(moveY) === 0 && Math.abs(distY) > r * 0.4) {
                entity.y += Math.sign(distY) * Math.min(overlap, 1.1);
              } else if (Math.abs(moveY) > 0 && Math.abs(moveX) === 0 && Math.abs(distX) > r * 0.4) {
                entity.x += Math.sign(distX) * Math.min(overlap, 1.1);
              }
            }
          } else {
            if (moveX > 0) entity.x = rectLeft - r;
            else if (moveX < 0) entity.x = rectRight + r;
            if (moveY > 0) entity.y = rectTop - r;
            else if (moveY < 0) entity.y = rectBottom + r;
          }
        }
      }
    }
  }

  private separateCircles(
    a: { x: number; y: number; radius: number },
    b: { x: number; y: number; radius: number },
    ratioA: number,
  ): void {
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    const minDist = a.radius + b.radius;
    const distSq = dx * dx + dy * dy;
    if (distSq > 0.0001 && distSq < minDist * minDist) {
      const dist = Math.sqrt(distSq);
      const overlap = minDist - dist;
      const nx = dx / dist;
      const ny = dy / dist;
      a.x += nx * overlap * ratioA;
      a.y += ny * overlap * ratioA;
      b.x -= nx * overlap * (1 - ratioA);
      b.y -= ny * overlap * (1 - ratioA);
    }
  }

  private separateCircleStatic(
    a: { x: number; y: number; radius: number },
    bx: number,
    by: number,
    br: number,
  ): void {
    const dx = a.x - bx;
    const dy = a.y - by;
    const minDist = a.radius + br;
    const distSq = dx * dx + dy * dy;
    if (distSq > 0.0001 && distSq < minDist * minDist) {
      const dist = Math.sqrt(distSq);
      const overlap = minDist - dist;
      a.x += (dx / dist) * overlap;
      a.y += (dy / dist) * overlap;
    }
  }

  private spawnRadarPing(x: number, y: number, color: string): void {
    const rp = this.radarPings[this.pingCursor];
    this.pingCursor = (this.pingCursor + 1) % RADAR_PING_POOL_SIZE;
    rp.active = true;
    rp.x = x;
    rp.y = y;
    rp.life = 1.1;
    rp.maxLife = 1.1;
    rp.color = color;
  }

  private spawnParticle(
    x: number,
    y: number,
    vx: number,
    vy: number,
    size: number,
    life: number,
    color: string,
    drag: number,
    shape: 'square' | 'ring',
  ): void {
    const p = this.particles[this.particleCursor];
    this.particleCursor = (this.particleCursor + 1) % PARTICLE_POOL_SIZE;
    p.active = true;
    p.x = x;
    p.y = y;
    p.vx = vx;
    p.vy = vy;
    p.size = size;
    p.life = life;
    p.maxLife = life;
    p.color = color;
    p.drag = drag;
    p.shape = shape;
  }

  private spawnBurst(
    x: number,
    y: number,
    count: number,
    color: string,
    minSpeed: number,
    maxSpeed: number,
    maxLife: number,
    size: number,
  ): void {
    for (let i = 0; i < count; i++) {
      const ang = this.rand() * Math.PI * 2;
      const spd = minSpeed + this.rand() * (maxSpeed - minSpeed);
      this.spawnParticle(
        x,
        y,
        Math.cos(ang) * spd,
        Math.sin(ang) * spd,
        size * (0.7 + this.rand() * 0.5),
        maxLife * (0.6 + this.rand() * 0.5),
        color,
        4.5,
        'square',
      );
    }
  }

  private spawnRing(x: number, y: number, color: string, size: number, life: number): void {
    this.spawnParticle(x, y, 0, 0, size, life, color, 0, 'ring');
  }

  private spawnDecal(
    x: number,
    y: number,
    angle: number,
    kind: 'tread' | 'scorch' | 'rubble',
    alpha: number,
    size: number,
  ): void {
    const d = this.decals[this.decalCursor];
    this.decalCursor = (this.decalCursor + 1) % DECAL_POOL_SIZE;
    d.active = true;
    d.x = x;
    d.y = y;
    d.angle = angle;
    d.kind = kind;
    d.alpha = alpha;
    d.size = size;
  }

  private spawnFloatingText(x: number, y: number, text: string, color: string): void {
    const ft = this.floatingTexts[this.floatingTextCursor];
    this.floatingTextCursor = (this.floatingTextCursor + 1) % FLOATING_TEXT_POOL_SIZE;
    ft.active = true;
    ft.x = x;
    ft.y = y;
    ft.vy = -12;
    ft.text = text;
    ft.color = color;
    ft.life = 1.0;
    ft.maxLife = 1.0;
  }

  private updateParticlesAndTexts(dt: number): void {
    for (const p of this.particles) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      if (p.shape !== 'ring') {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        const damp = Math.max(0, 1 - p.drag * dt);
        p.vx *= damp;
        p.vy *= damp;
      }
    }

    for (const ft of this.floatingTexts) {
      if (!ft.active) continue;
      ft.life -= dt;
      if (ft.life <= 0) {
        ft.active = false;
        continue;
      }
      ft.y += ft.vy * dt;
      ft.vy *= Math.max(0, 1 - dt * 2.5);
    }

    for (const rp of this.radarPings) {
      if (!rp.active) continue;
      rp.life -= dt;
      if (rp.life <= 0) rp.active = false;
    }
  }
}

export function wrapAngle(a: number): number {
  let diff = a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

export function lerpAngle(current: number, target: number, factor: number): number {
  return current + wrapAngle(target - current) * factor;
}

export function createEmptyInput(): InputState {
  return {
    up: false,
    down: false,
    left: false,
    right: false,
    fireHeld: false,
    fireJustPressed: false,
    dashJustPressed: false,
    sonarJustPressed: false,
    mouseActive: false,
    mouseViewX: VIEW_WIDTH / 2,
    mouseViewY: VIEW_HEIGHT / 2,
  };
}
