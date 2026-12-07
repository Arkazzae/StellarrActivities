import type {
  Direction,
  DroneActionEvent,
  DroneState,
  EntityType,
  FarmState,
  HatType,
  ItemType,
  TileState,
  UpgradeId,
  UpgradeNode,
} from './types.ts';

export const DRONE_ACCENT_PALETTE = [
  0x35e0c4, // Primary turquoise
  0xffb838, // Golden amber
  0x6ee06b, // Meadow green
  0x66b8ff, // Sky cobalt
  0xff7a9e, // Blossom rose
  0xc78cff, // Violet spark
  0xff884d, // Sunset coral
  0x4de8e8, // Aqua cyan
];

export const CROP_GROW_TIME: Record<EntityType, number> = {
  None: 0,
  Grass: 1.5,
  Bush: 2.6,
  Tree: 4.5,
  Carrot: 3.0,
  Pumpkin: 3.8,
  Wilted_Pumpkin: 0,
  Sunflower: 3.2,
  Cactus: 2.8,
};

export const CROP_PLANT_COST: Partial<Record<EntityType, Partial<Record<ItemType, number>>>> = {
  Carrot: { Hay: 1, Wood: 1 },
  Pumpkin: { Carrot: 2 },
  Sunflower: { Carrot: 1 },
  Cactus: { Pumpkin: 1 },
};

export const CROP_REQUIRES_SOIL: Record<EntityType, boolean> = {
  None: false,
  Grass: false,
  Bush: false,
  Tree: false,
  Carrot: true,
  Pumpkin: true,
  Wilted_Pumpkin: true,
  Sunflower: true,
  Cactus: true,
};

export const HARVEST_ITEM: Partial<Record<EntityType, ItemType>> = {
  Grass: 'Hay', Bush: 'Wood', Tree: 'Wood', Carrot: 'Carrot',
  Pumpkin: 'Pumpkin', Sunflower: 'Power', Cactus: 'Cactus',
};

const PUMPKIN_RIPE = 0.999;
const PUMPKIN_FRESH_SECONDS = 40;
const MERGED_PUMPKIN_FRESH_SECONDS = 45;
const PUMPKIN_DRY_TOLERANCE = 2.4;
const PUMPKIN_MIN_MOISTURE = 0.16;
const MAX_PUMPKIN_PATCH = 5;

const WATER_DOSE = 0.35;
const WATER_EVAPORATION = 0.025;
const WATER_GROWTH_BONUS = 2;

const WATER_SYSTEMS = {
  unlock_watering: { capacity: 12, refillSeconds: 4 },
  water_tank: { capacity: 28, refillSeconds: 2 },
  water_recycler: { capacity: 60, refillSeconds: 1 },
} as const;

export const UPGRADES: UpgradeNode[] = [
  {
    id: 'expand_5',
    name: 'Wyspa 5×5',
    description: 'Powiększa pole i otwiera badania nad marchwią i drzewami.',
    category: 'farm',
    cost: { Hay: 10, Wood: 6 },
  },
  {
    id: 'unlock_carrot',
    name: 'Marchew i orka',
    description: 'Udostępnia orkę i siew marchwi. 1 siano i 1 drewno dają 2 marchewki z dojrzałego pola.',
    category: 'crops',
    cost: { Hay: 6, Wood: 4 },
    requires: ['expand_5'],
  },
  {
    id: 'unlock_watering',
    name: 'Kondensator wody',
    description: 'Uruchamia podlewanie ręczne i przez use_item(Items.Water). Zbiornik mieści 12 porcji i odzyskuje jedną co 4 sekundy.',
    category: 'water',
    cost: { Hay: 6, Wood: 4, Carrot: 4 },
    requires: ['unlock_carrot'],
  },
  {
    id: 'expand_8',
    name: 'Wyspa 8×8',
    description: 'Otwiera badania nad dyniami. Na tej wyspie brzegi wysychają szybciej niż środek.',
    category: 'farm',
    cost: { Wood: 14, Carrot: 12 },
    requires: ['unlock_watering'],
  },
  {
    id: 'unlock_pumpkin',
    name: 'Dynie',
    description: 'Siej w prostokątach od 2×2. Podlewaj przed siewem i dosiewaj zwiędłe sztuki. Połączona dynia ma jeden termin zbioru.',
    category: 'crops',
    cost: { Hay: 8, Carrot: 10 },
    requires: ['expand_8'],
  },
  {
    id: 'expand_10',
    name: 'Wyspa 10×10',
    description: 'Zbierz pierwszą połączoną dynię i dostarcz zapas marchwi oraz dyń. Nowa wyspa otwiera badania nad słonecznikami.',
    category: 'farm',
    cost: { Carrot: 20, Pumpkin: 18 },
    requires: ['unlock_pumpkin'],
  },
  {
    id: 'unlock_sunflower',
    name: 'Słoneczniki i turbo',
    description: 'Słoneczniki dają Moc do trybu turbo. Użyj measure(), aby znaleźć dojrzały kwiat o największej liczbie płatków.',
    category: 'crops',
    cost: { Carrot: 18, Pumpkin: 8 },
    requires: ['expand_10'],
  },
  {
    id: 'expand_12',
    name: 'Wyspa 12×12',
    description: 'Dostawa plonów powiększa farmę do 144 pól i otwiera badania nad drugim dronem.',
    category: 'farm',
    cost: { Carrot: 32, Pumpkin: 38 },
    requires: ['unlock_sunflower'],
  },
  {
    id: 'expand_15',
    name: 'Wyspa 15×15',
    description: 'Powiększa pole do 225 działek i otwiera badania nad kaktusami.',
    category: 'farm',
    cost: { Carrot: 55, Pumpkin: 85 },
    requires: ['expand_12'],
  },
  {
    id: 'unlock_cactus',
    name: 'Kaktusy i sortowanie',
    description: 'Odblokowuje kaktusy i swap(). Mierz je i układaj według wysokości, aby zwiększyć plon.',
    category: 'crops',
    cost: { Carrot: 30, Pumpkin: 20 },
    requires: ['expand_15'],
  },
  {
    id: 'expand_20',
    name: 'Wyspa 20×20',
    description: 'Dostarcz dynie i kaktusy, aby powiększyć farmę do 400 pól.',
    category: 'farm',
    cost: { Pumpkin: 140, Cactus: 90 },
    requires: ['unlock_cactus'],
  },
  {
    id: 'expand_30',
    name: 'Wyspa 30×30',
    description: 'Zasil ostatnią rozbudowę drewnem, dyniami i kaktusami. Odblokowuje 900 pól.',
    category: 'farm',
    cost: { Wood: 96, Pumpkin: 320, Cactus: 220 },
    requires: ['expand_20'],
  },
  {
    id: 'water_tank',
    name: 'Pompa i większy zbiornik',
    description: 'Pojemność 28 porcji i jedna nowa porcja co 2 sekundy.',
    category: 'water',
    cost: { Wood: 16, Carrot: 10 },
    requires: ['expand_8'],
  },
  {
    id: 'water_recycler',
    name: 'Odzysk wilgoci',
    description: 'Pojemność 60 porcji i jedna nowa porcja na sekundę.',
    category: 'water',
    cost: { Wood: 30, Pumpkin: 24 },
    requires: ['water_tank', 'expand_12'],
  },
  {
    id: 'unlock_tree',
    name: 'Drzewa',
    description: 'Dają 5 sztuk drewna. Sąsiednie drzewa spowalniają wzrost, więc warto je sadzić w szachownicę.',
    category: 'crops',
    cost: { Hay: 10, Wood: 10 },
    requires: ['expand_5'],
  },
  {
    id: 'speed_1',
    name: 'Silniki bezszczotkowe I',
    description: 'Zwiększa liczbę akcji drona na sekundę z 3,4 do 5,2.',
    category: 'drone',
    cost: { Hay: 12, Wood: 6 },
  },
  {
    id: 'speed_2',
    name: 'Silniki bezszczotkowe II',
    description: 'Zwiększa liczbę akcji drona na sekundę do 7,6.',
    category: 'drone',
    cost: { Wood: 24, Carrot: 16 },
    requires: ['speed_1', 'unlock_carrot'],
  },
  {
    id: 'speed_3',
    name: 'Procesor kwantowy',
    description: 'Zwiększa liczbę akcji drona na sekundę do 11,2.',
    category: 'drone',
    cost: { Carrot: 45, Pumpkin: 25 },
    requires: ['speed_2', 'expand_12'],
  },
  {
    id: 'megafarm_2',
    name: 'Rój do 2 dronów',
    description: 'Udostępnia drugiego drona przez spawn_drone().',
    category: 'drone',
    cost: { Wood: 30, Carrot: 24 },
    requires: ['expand_12'],
  },
  {
    id: 'megafarm_4',
    name: 'Rój do 4 dronów',
    description: 'Zwiększa limit równoległej pracy do 4 dronów.',
    category: 'drone',
    cost: { Carrot: 60, Pumpkin: 35 },
    requires: ['megafarm_2', 'expand_15'],
  },
  {
    id: 'megafarm_8',
    name: 'Rój do 8 dronów',
    description: 'Zwiększa limit równoległej pracy do 8 dronów.',
    category: 'drone',
    cost: { Pumpkin: 140, Cactus: 75 },
    requires: ['megafarm_4', 'expand_20'],
  },
  {
    id: 'megafarm_16',
    name: 'Rój do 16 dronów',
    description: 'Zwiększa limit równoległej pracy do 16 dronów.',
    category: 'drone',
    cost: { Pumpkin: 260, Cactus: 160 },
    requires: ['megafarm_8', 'expand_30'],
  },
  {
    id: 'yield_1',
    name: 'Żyzna gleba I',
    description: 'Podwaja plony ze wszystkich zbiorów (×2).',
    category: 'special',
    cost: { Hay: 25, Carrot: 15 },
    requires: ['expand_8'],
  },
  {
    id: 'yield_2',
    name: 'Żyzna gleba II',
    description: 'Zwiększa mnożnik zbiorów do ×4.',
    category: 'special',
    cost: { Pumpkin: 45, Cactus: 25 },
    requires: ['yield_1', 'unlock_cactus'],
  },
  {
    id: 'hats_pack',
    name: 'Garderoba drona',
    description: 'Odblokowuje czapkę maga, pachołek i koronę.',
    category: 'special',
    cost: { Hay: 10, Carrot: 10 },
    requires: ['unlock_carrot'],
  },
];

export const CAMPAIGN_MILESTONES: readonly UpgradeId[] = [
  'expand_5', 'unlock_carrot', 'unlock_watering', 'expand_8', 'unlock_pumpkin', 'expand_10',
  'unlock_sunflower', 'expand_12', 'expand_15', 'unlock_cactus', 'expand_20', 'expand_30',
];

/** The island sizes the campaign climbs through, in order. */
export const CAMPAIGN_ISLAND_SIZES: readonly number[] = [3, 5, 8, 10, 12, 15, 20, 30];

/** How far a campaign has come: milestones bought, of how many, and the next one's name. */
export function campaignProgress(purchased: Readonly<Record<string, boolean>>): { step: number; total: number; next: string | null } {
  const step = CAMPAIGN_MILESTONES.filter(id => purchased[id]).length;
  const nextId = CAMPAIGN_MILESTONES.find(id => !purchased[id]);
  return { step, total: CAMPAIGN_MILESTONES.length, next: UPGRADES.find(node => node.id === nextId)?.name ?? null };
}

export function getNextCampaignUpgrade(state: FarmState): UpgradeNode | undefined {
  const next = CAMPAIGN_MILESTONES.find(id => !state.purchasedUpgrades[id]);
  return UPGRADES.find(node => node.id === next);
}

export function getUpgradeFieldTask(state: FarmState, id: UpgradeId): string | undefined {
  if (id === 'expand_10' && state.mergedPumpkinHarvests === 0) {
    return 'Zbierz jedną połączoną dynię z grządki co najmniej 2×2';
  }
}

function createTile(x: number, y: number, preGrown = false): TileState {
  return {
    x,
    y,
    ground: 'Grassland',
    entity: 'Grass',
    growth: preGrown ? 1 : 0.35 + ((x * 7 + y * 13) % 5) * 0.12,
    water: 0,
    measureValue: 0,
    version: 1,
  };
}

export function createInitialFarmState(worldSize = 3): FarmState {
  const tiles: TileState[][] = [];
  for (let y = 0; y < worldSize; y++) {
    const row: TileState[] = [];
    for (let x = 0; x < worldSize; x++) {
      row.push(createTile(x, y, true));
    }
    tiles.push(row);
  }

  const primaryDrone: DroneState = {
    id: 0,
    x: 0,
    y: 0,
    hat: 'Straw_Hat',
    lastDirection: 'North',
    flipCounter: 0,
    accentHex: DRONE_ACCENT_PALETTE[0],
  };

  return {
    worldSize,
    tiles,
    drone: primaryDrone,
    drones: [primaryDrone],
    maxDrones: 1,
    nextDroneId: 1,
    inventory: {
      Hay: 8,
      Wood: 8,
      Carrot: 4,
      Pumpkin: 0,
      Power: 0,
      Cactus: 0,
      Water: 12,
    },
    unlockedEntities: {
      None: true,
      Grass: true,
      Bush: true,
      Tree: false,
      Carrot: true,
      Pumpkin: false,
      Wilted_Pumpkin: false,
      Sunflower: false,
      Cactus: false,
    },
    unlockedHats: {
      None: true,
      Straw_Hat: true,
      Wizard_Hat: false,
      Traffic_Cone: false,
      Crown: false,
    },
    purchasedUpgrades: {},
    speedLevel: 1,
    turboEnabled: true,
    turboActions: 0,
    yieldMultiplier: 1,
    waterCapacity: WATER_SYSTEMS.unlock_watering.capacity,
    waterRegenRate: 1 / WATER_SYSTEMS.unlock_watering.refillSeconds,
    waterRegenAccum: 0,
    pumpkinPatchVersion: 0,
    mergedPumpkinHarvests: 0,
    wiltedPumpkins: 0,
    waterUsed: 0,
    randomState: Math.floor(Math.random() * 0xffffffff) || 1,
    totalHarvested: 0,
    elapsedSeconds: 0,
    nextEventId: 1,
    events: [],
  };
}

export function createCampaignFarmState(): FarmState {
  const state = createInitialFarmState();
  state.inventory = { Hay: 0, Wood: 0, Carrot: 0, Pumpkin: 0, Power: 0, Cactus: 0, Water: 0 };
  state.unlockedEntities.Carrot = false;
  state.waterCapacity = 0;
  state.waterRegenRate = 0;
  state.turboEnabled = false;
  return state;
}

export function emitEvent(
  state: FarmState,
  event: Omit<DroneActionEvent, 'id'>,
): void {
  state.events.push({
    ...event,
    id: state.nextEventId++,
  });
  if (state.events.length > 160) {
    state.events.splice(0, state.events.length - 160);
  }
}

export function drainEvents(state: FarmState): DroneActionEvent[] {
  if (state.events.length === 0) return [];
  return state.events.splice(0, state.events.length);
}

export function getDroneById(state: FarmState, droneId = 0): DroneState {
  if (droneId === 0) return state.drone;
  return state.drones.find((d) => d.id === droneId) ?? state.drone;
}

export function spawnFarmDrone(
  state: FarmState,
  startX?: number,
  startY?: number,
  hat?: HatType,
): DroneState | null {
  if (state.drones.length >= state.maxDrones || state.drones.length >= 16) {
    return null;
  }
  const id = state.nextDroneId++;
  const s = state.worldSize;
  const x = startX !== undefined ? ((startX % s) + s) % s : state.drone.x;
  const y = startY !== undefined ? ((startY % s) + s) % s : state.drone.y;
  const d: DroneState = {
    id,
    x,
    y,
    hat: hat ?? state.drone.hat,
    lastDirection: 'North',
    flipCounter: 0,
    accentHex: DRONE_ACCENT_PALETTE[state.drones.length % DRONE_ACCENT_PALETTE.length],
  };
  state.drones.push(d);
  emitEvent(state, { type: 'spawn', droneId: d.id, x: d.x, y: d.y });
  return d;
}

export function despawnDroneById(state: FarmState, droneId: number): void {
  if (droneId === 0) return;
  const idx = state.drones.findIndex((d) => d.id === droneId);
  if (idx > 0) {
    state.drones.splice(idx, 1);
  }
}

export function despawnExtraDrones(state: FarmState, keepIds?: readonly number[]): void {
  if (keepIds) {
    // A co-op room runner despawns only the drones nobody keeps: its own swarm children go,
    // every seat's primary drone and the other seats stay.
    const keep = new Set(keepIds);
    state.drones = state.drones.filter((d) => keep.has(d.id));
    if (state.drones.length > 0 && state.drone !== state.drones[0]) state.drone = state.drones[0];
    return;
  }
  if (state.drones.length > 1) {
    state.drones.splice(1, state.drones.length - 1);
  }
}

export function setMaxDrones(state: FarmState, limit: number): void {
  state.maxDrones = Math.max(1, Math.min(16, Math.round(limit)));
  while (state.drones.length > state.maxDrones) {
    state.drones.pop();
  }
}

export function getTile(state: FarmState, x: number, y: number): TileState {
  const s = state.worldSize;
  const wx = ((x % s) + s) % s;
  const wy = ((y % s) + s) % s;
  return state.tiles[wy][wx];
}

export function getCurrentTile(state: FarmState, droneId = 0): TileState {
  const d = getDroneById(state, droneId);
  return getTile(state, d.x, d.y);
}

/** Actions per second executed by each drone based on upgrades & sunflower Power */
export function getDroneActionRate(state: FarmState): number {
  const baseRates = [3.4, 5.2, 7.6, 11.2];
  const base = baseRates[Math.min(state.speedLevel - 1, baseRates.length - 1)] ?? 3.4;
  const powerBoost = isTurboActive(state) ? 1.85 : 1.0;
  return base * powerBoost;
}

function countAdjacentTrees(state: FarmState, x: number, y: number): number {
  const dirs: [number, number][] = [
    [0, 1],
    [0, -1],
    [1, 0],
    [-1, 0],
  ];
  let count = 0;
  for (const [dx, dy] of dirs) {
    const nx = x + dx;
    const ny = y + dy;
    if (nx >= 0 && nx < state.worldSize && ny >= 0 && ny < state.worldSize) {
      if (state.tiles[ny][nx].entity === 'Tree') {
        count++;
      }
    }
  }
  return count;
}

export function tickFarm(state: FarmState, dt: number): void {
  if (dt <= 0) return;
  state.elapsedSeconds += dt;

  if (state.inventory.Water < state.waterCapacity) {
    state.waterRegenAccum += dt * state.waterRegenRate;
    const add = Math.floor(state.waterRegenAccum + 1e-9);
    state.inventory.Water = Math.min(state.waterCapacity, state.inventory.Water + add);
    state.waterRegenAccum = Math.max(0, state.waterRegenAccum - add);
  }
  if (state.inventory.Water >= state.waterCapacity) state.waterRegenAccum = 0;

  let expiringPumpkins: TileState[] | undefined;
  for (let y = 0; y < state.worldSize; y++) {
    for (let x = 0; x < state.worldSize; x++) {
      const tile = state.tiles[y][x];

      // Auto-sprout grass on empty Grassland
      if (tile.ground === 'Grassland' && tile.entity === 'None') {
        tile.entity = 'Grass';
        tile.growth = 0;
        tile.version++;
      }

      if (tile.water > 0) {
        tile.water = Math.max(0, tile.water - dt * soilEvaporationRate(state, tile));
      }

      if (tile.entity === 'Pumpkin' && tile.pumpkinRipeAge !== undefined) {
        if (tile.growth >= PUMPKIN_RIPE) {
          tile.pumpkinRipeAge += dt;
          if (tile.pumpkinRipeAge >= PUMPKIN_FRESH_SECONDS) (expiringPumpkins ??= []).push(tile);
          continue;
        }
        const dryAge = tile.pumpkinDryAge ?? 0;
        tile.pumpkinDryAge = isPumpkinDryRisk(tile) ? dryAge + dt : Math.max(0, dryAge - 2 * dt);
        if (tile.pumpkinDryAge >= PUMPKIN_DRY_TOLERANCE) {
          wiltPumpkin(state, tile);
          continue;
        }
      }

      if (tile.entity !== 'None' && tile.entity !== 'Wilted_Pumpkin' && tile.growth < 1) {
        const baseTime = CROP_GROW_TIME[tile.entity] || 2.0;
        let speedMult = 1 + tile.water * WATER_GROWTH_BONUS;
        if (tile.entity === 'Tree') {
          const neighbors = countAdjacentTrees(state, x, y);
          if (neighbors > 0) {
            speedMult /= Math.pow(2, neighbors);
          }
        }
        const oldGrowth = tile.growth;
        tile.growth = Math.min(1, oldGrowth + (dt * speedMult) / baseTime);
        if (tile.entity === 'Pumpkin' && oldGrowth < PUMPKIN_RIPE && tile.growth >= PUMPKIN_RIPE) {
          state.pumpkinPatchVersion++;
        }
      }
    }
  }
  if (expiringPumpkins) expirePumpkins(state, expiringPumpkins);
}

function soilEvaporationRate(state: FarmState, tile: TileState): number {
  if (state.worldSize < 8) return WATER_EVAPORATION;
  const edge = state.worldSize - 1;
  const depth = Math.min(tile.x, tile.y, edge - tile.x, edge - tile.y);
  return WATER_EVAPORATION * (1.3 - Math.min(2, depth) * 0.3);
}

export function isTurboActive(state: FarmState): boolean {
  return state.turboEnabled && state.inventory.Power > 0;
}

function consumePowerTick(state: FarmState): void {
  if (!isTurboActive(state)) return;
  state.turboActions++;
  if (state.turboActions >= 5) {
    state.turboActions = 0;
    state.inventory.Power--;
  }
}

export function moveDrone(state: FarmState, dir: Direction, droneId = 0): boolean {
  const d = getDroneById(state, droneId);
  const s = state.worldSize;
  let dx = 0;
  let dy = 0;
  if (dir === 'North') dy = 1;
  else if (dir === 'South') dy = -1;
  else if (dir === 'East') dx = 1;
  else if (dir === 'West') dx = -1;

  const targetX = ((d.x + dx) % s + s) % s;
  const targetY = ((d.y + dy) % s + s) % s;
  // Two drones never share a tile: a move into an occupied tile is refused.
  for (const other of state.drones) {
    if (other.id !== d.id && other.x === targetX && other.y === targetY) return false;
  }
  d.x = targetX;
  d.y = targetY;
  d.lastDirection = dir;
  consumePowerTick(state);
  emitEvent(state, { type: 'move', droneId: d.id, x: d.x, y: d.y });
  return true;
}

function wiltPumpkin(state: FarmState, tile: TileState): void {
  tile.entity = 'Wilted_Pumpkin';
  tile.growth = 0;
  tile.pumpkinRipeAge = undefined;
  tile.pumpkinDryAge = undefined;
  tile.version++;
  state.pumpkinPatchVersion++;
  state.wiltedPumpkins++;
}

export function isPumpkinDryRisk(tile: TileState): boolean {
  return tile.water < PUMPKIN_MIN_MOISTURE;
}

export function canHarvest(state: FarmState, droneId = 0): boolean {
  const tile = getCurrentTile(state, droneId);
  return tile.entity !== 'None' && tile.entity !== 'Wilted_Pumpkin' && tile.growth >= PUMPKIN_RIPE;
}

interface PumpkinPatch {
  x: number;
  y: number;
  width: number;
  height: number;
}

const pumpkinPatches = new WeakMap<FarmState, { version: number; byTile: (PumpkinPatch | undefined)[] }>();

/** Assign mature fruit to disjoint rectangular beds, shared by harvest and rendering. */
export function getPumpkinPatches(state: FarmState): readonly (PumpkinPatch | undefined)[] {
  const cached = pumpkinPatches.get(state);
  if (cached?.version === state.pumpkinPatchVersion) return cached.byTile;

  const size = state.worldSize;
  const byTile = new Array<PumpkinPatch | undefined>(size * size);
  const available = Uint8Array.from(state.tiles.flat(), tile =>
    tile.entity === 'Pumpkin' && tile.growth >= PUMPKIN_RIPE ? 1 : 0,
  );

  for (let y = 0; y + 1 < size; y++) {
    for (let x = 0; x + 1 < size; x++) {
      if (!available[y * size + x]) continue;
      let maxWidth = Math.min(size - x, MAX_PUMPKIN_PATCH);
      let bestWidth = 0;
      let bestHeight = 0;
      for (let height = 1; height <= Math.min(size - y, MAX_PUMPKIN_PATCH); height++) {
        const row = (y + height - 1) * size + x;
        let width = 0;
        while (width < maxWidth && available[row + width]) width++;
        maxWidth = width;
        if (width < 2) break;
        if (height >= 2 && width * height > bestWidth * bestHeight) {
          bestWidth = width;
          bestHeight = height;
        }
      }
      if (!bestWidth) continue;
      const patch = { x, y, width: bestWidth, height: bestHeight };
      for (let dy = 0; dy < bestHeight; dy++) for (let dx = 0; dx < bestWidth; dx++) {
        const cell = (y + dy) * size + x + dx;
        byTile[cell] = patch;
        available[cell] = 0;
      }
    }
  }

  pumpkinPatches.set(state, { version: state.pumpkinPatchVersion, byTile });
  return byTile;
}

function visitPumpkinPatch(state: FarmState, patch: PumpkinPatch, visit: (tile: TileState) => void): void {
  for (let y = patch.y; y < patch.y + patch.height; y++) {
    for (let x = patch.x; x < patch.x + patch.width; x++) visit(state.tiles[y][x]);
  }
}

function pumpkinPatchAge(state: FarmState, patch: PumpkinPatch): number {
  // The merged fruit starts its clock as soon as the last member ripens.
  let age = Infinity;
  visitPumpkinPatch(state, patch, tile => { age = Math.min(age, tile.pumpkinRipeAge ?? Infinity); });
  return age;
}

export function getPumpkinArea(state: FarmState, tile: TileState): number {
  if (tile.entity !== 'Pumpkin' || tile.growth < PUMPKIN_RIPE) return 0;
  const patch = getPumpkinPatches(state)[tile.y * state.worldSize + tile.x];
  return patch ? patch.width * patch.height : 1;
}

export function pumpkinFreshSeconds(state: FarmState, tile: TileState): number | undefined {
  if (tile.entity !== 'Pumpkin' || tile.growth < PUMPKIN_RIPE) return undefined;
  const patch = getPumpkinPatches(state)[tile.y * state.worldSize + tile.x];
  const age = patch ? pumpkinPatchAge(state, patch) : tile.pumpkinRipeAge ?? Infinity;
  if (!Number.isFinite(age)) return undefined;
  const limit = patch ? MERGED_PUMPKIN_FRESH_SECONDS : PUMPKIN_FRESH_SECONDS;
  return Math.max(0, Math.ceil(limit - age));
}

function expirePumpkins(state: FarmState, candidates: TileState[]): void {
  const patches = getPumpkinPatches(state);
  const checked = new Set<PumpkinPatch>();
  for (const tile of candidates) {
    const patch = patches[tile.y * state.worldSize + tile.x];
    if (!patch) {
      wiltPumpkin(state, tile);
    } else if (!checked.has(patch)) {
      checked.add(patch);
      const age = pumpkinPatchAge(state, patch);
      if (Number.isFinite(age) && age >= MERGED_PUMPKIN_FRESH_SECONDS) {
        visitPumpkinPatch(state, patch, cell => wiltPumpkin(state, cell));
      }
    }
  }
}

function isCactusSortedCluster(state: FarmState, startX: number, startY: number): boolean {
  const t = state.tiles[startY][startX];
  if (t.entity !== 'Cactus' || t.growth < 0.999) return false;
  const s = state.worldSize;
  let neighborsChecked = 0;
  if (startX + 1 < s) {
    const east = state.tiles[startY][startX + 1];
    if (east.entity === 'Cactus') {
      neighborsChecked++;
      if (east.measureValue < t.measureValue) return false;
    }
  }
  if (startX - 1 >= 0) {
    const west = state.tiles[startY][startX - 1];
    if (west.entity === 'Cactus') {
      neighborsChecked++;
      if (west.measureValue > t.measureValue) return false;
    }
  }
  if (startY + 1 < s) {
    const north = state.tiles[startY + 1][startX];
    if (north.entity === 'Cactus') {
      neighborsChecked++;
      if (north.measureValue < t.measureValue) return false;
    }
  }
  if (startY - 1 >= 0) {
    const south = state.tiles[startY - 1][startX];
    if (south.entity === 'Cactus') {
      neighborsChecked++;
      if (south.measureValue > t.measureValue) return false;
    }
  }
  return neighborsChecked > 0;
}

export function harvestTile(state: FarmState, droneId = 0): boolean {
  const d = getDroneById(state, droneId);
  const tile = getTile(state, d.x, d.y);
  if (tile.entity === 'None' || tile.entity === 'Wilted_Pumpkin') return false;

  if (tile.growth < 0.999) {
    // Harvesting an unripe plant clears it without yield
    tile.entity = tile.ground === 'Grassland' ? 'Grass' : 'None';
    tile.growth = 0;
    tile.measureValue = 0;
    tile.pumpkinRipeAge = undefined;
    tile.pumpkinDryAge = undefined;
    tile.version++;
    return false;
  }

  consumePowerTick(state);
  const harvestedEntity = tile.entity;
  let amount = 0;
  let bonus = false;

  if (harvestedEntity === 'Grass') {
    amount = 1 * state.yieldMultiplier;
    state.inventory.Hay += amount;
  } else if (harvestedEntity === 'Bush') {
    amount = 1 * state.yieldMultiplier;
    state.inventory.Wood += amount;
  } else if (harvestedEntity === 'Tree') {
    amount = 5 * state.yieldMultiplier;
    state.inventory.Wood += amount;
    bonus = true;
  } else if (harvestedEntity === 'Carrot') {
    amount = 2 * state.yieldMultiplier;
    state.inventory.Carrot += amount;
  } else if (harvestedEntity === 'Pumpkin') {
    const patch = getPumpkinPatches(state)[tile.y * state.worldSize + tile.x];
    state.pumpkinPatchVersion++;
    if (patch) {
      const area = patch.width * patch.height;
      const shortSide = Math.min(patch.width, patch.height);
      amount = (area * 2 + Math.floor(area * (shortSide - 1) / 2)) * state.yieldMultiplier;
      state.inventory.Pumpkin += amount;
      state.totalHarvested += amount;
      state.mergedPumpkinHarvests++;
      visitPumpkinPatch(state, patch, cell => {
        cell.entity = 'None';
        cell.growth = 0;
        cell.measureValue = 0;
        cell.pumpkinRipeAge = undefined;
        cell.pumpkinDryAge = undefined;
        cell.version++;
      });
      emitEvent(state, {
        type: 'harvest', droneId: d.id, x: tile.x, y: tile.y, entity: 'Pumpkin', amount, bonus: true,
      });
      return true;
    }
    amount = state.yieldMultiplier;
    state.inventory.Pumpkin += amount;
  } else if (harvestedEntity === 'Sunflower') {
    // Check if this sunflower has the highest petal count on the farm
    let maxPetals = tile.measureValue;
    for (let ry = 0; ry < state.worldSize; ry++) {
      for (let rx = 0; rx < state.worldSize; rx++) {
        const other = state.tiles[ry][rx];
        if (other.entity === 'Sunflower' && other.growth >= 0.999) {
          if (other.measureValue > maxPetals) maxPetals = other.measureValue;
        }
      }
    }
    const isMax = tile.measureValue >= maxPetals;
    amount = (isMax ? 8 : 3) * state.yieldMultiplier;
    state.inventory.Power += amount;
    bonus = isMax;
  } else if (harvestedEntity === 'Cactus') {
    const sorted = isCactusSortedCluster(state, tile.x, tile.y);
    amount = (sorted ? 6 : 2) * state.yieldMultiplier;
    state.inventory.Cactus += amount;
    bonus = sorted;
  }

  tile.entity = tile.ground === 'Grassland' ? 'Grass' : 'None';
  tile.growth = 0;
  tile.measureValue = 0;
  tile.pumpkinRipeAge = undefined;
  tile.pumpkinDryAge = undefined;
  tile.version++;
  state.totalHarvested += amount;

  emitEvent(state, {
    type: 'harvest',
    droneId: d.id,
    x: tile.x,
    y: tile.y,
    entity: harvestedEntity,
    amount,
    bonus,
  });
  return true;
}

export function tillTile(state: FarmState, droneId = 0): boolean {
  if (!state.unlockedEntities.Carrot) return false;
  const d = getDroneById(state, droneId);
  const tile = getTile(state, d.x, d.y);
  consumePowerTick(state);

  if (tile.ground === 'Grassland') {
    tile.ground = 'Soil';
    if (tile.entity === 'Grass') {
      tile.entity = 'None';
      tile.growth = 0;
    }
  } else {
    tile.ground = 'Grassland';
    if (tile.entity !== 'Bush' && tile.entity !== 'Tree') {
      if (tile.entity === 'Pumpkin') state.pumpkinPatchVersion++;
      tile.entity = 'Grass';
      tile.growth = 0;
      tile.pumpkinRipeAge = undefined;
      tile.pumpkinDryAge = undefined;
    }
  }
  tile.version++;
  emitEvent(state, { type: 'till', droneId: d.id, x: tile.x, y: tile.y });
  return true;
}

export function plantEntity(state: FarmState, entity: EntityType, droneId = 0): boolean {
  const d = getDroneById(state, droneId);
  const tile = getTile(state, d.x, d.y);
  if (entity === 'None' || !state.unlockedEntities[entity]) return false;
  if (tile.entity !== 'None' && tile.entity !== 'Wilted_Pumpkin'
      && (tile.entity !== 'Grass' || entity === 'Grass')) return false;

  if (CROP_REQUIRES_SOIL[entity] && tile.ground !== 'Soil') {
    return false;
  }

  if (entity === 'Grass' && tile.ground !== 'Grassland') {
    return false;
  }

  const cost = CROP_PLANT_COST[entity];
  if (cost) {
    for (const [item, req] of Object.entries(cost) as [ItemType, number][]) {
      if (state.inventory[item] < req) {
        return false;
      }
    }
    for (const [item, req] of Object.entries(cost) as [ItemType, number][]) {
      state.inventory[item] -= req;
    }
  }

  consumePowerTick(state);
  tile.entity = entity;
  tile.growth = 0;
  tile.pumpkinRipeAge = entity === 'Pumpkin' ? 0 : undefined;
  tile.pumpkinDryAge = entity === 'Pumpkin' ? 0 : undefined;
  if (entity === 'Sunflower') {
    tile.measureValue = 7 + Math.floor(nextFarmRandom(state) * 9);
  } else if (entity === 'Cactus') {
    tile.measureValue = Math.floor(nextFarmRandom(state) * 10);
  } else {
    tile.measureValue = 0;
  }
  tile.version++;

  emitEvent(state, { type: 'plant', droneId: d.id, x: tile.x, y: tile.y, entity });
  return true;
}

function nextFarmRandom(state: FarmState): number {
  let seed = state.randomState || 1;
  seed ^= seed << 13;
  seed ^= seed >>> 17;
  seed ^= seed << 5;
  state.randomState = seed >>> 0;
  return state.randomState / 0x100000000;
}

export type WateringBlock = 'locked' | 'empty' | 'wet';

export function getWateringBlock(state: FarmState, tile = getCurrentTile(state)): WateringBlock | null {
  if (state.waterCapacity <= 0) return 'locked';
  if (state.inventory.Water <= 0) return 'empty';
  if (tile.water > 1 - WATER_DOSE) return 'wet';
  return null;
}

export function useItem(state: FarmState, item: ItemType, droneId = 0): boolean {
  if (item !== 'Water') return false;
  const d = getDroneById(state, droneId);
  const tile = getTile(state, d.x, d.y);
  if (getWateringBlock(state, tile)) return false;

  consumePowerTick(state);
  state.inventory.Water--;
  state.waterUsed++;
  tile.water = Math.min(1, tile.water + WATER_DOSE);
  tile.version++;
  emitEvent(state, { type: 'water', droneId: d.id, x: tile.x, y: tile.y });
  return true;
}

export function swapTile(state: FarmState, dir: Direction, droneId = 0): boolean {
  if (!state.unlockedEntities.Cactus) return false;
  const d = getDroneById(state, droneId);
  const s = state.worldSize;
  const cx = d.x;
  const cy = d.y;
  let nx = cx;
  let ny = cy;
  if (dir === 'North') ny = (cy + 1) % s;
  else if (dir === 'South') ny = (cy - 1 + s) % s;
  else if (dir === 'East') nx = (cx + 1) % s;
  else if (dir === 'West') nx = (cx - 1 + s) % s;

  const a = state.tiles[cy][cx];
  const b = state.tiles[ny][nx];

  if (a.entity === 'Pumpkin' || b.entity === 'Pumpkin') state.pumpkinPatchVersion++;
  const tmpAge = a.pumpkinRipeAge;
  const tmpDryAge = a.pumpkinDryAge;
  const tmpEntity = a.entity;
  const tmpGrowth = a.growth;
  const tmpMeasure = a.measureValue;
  a.entity = b.entity;
  a.growth = b.growth;
  a.measureValue = b.measureValue;
  a.pumpkinRipeAge = b.pumpkinRipeAge;
  a.pumpkinDryAge = b.pumpkinDryAge;
  b.entity = tmpEntity;
  b.growth = tmpGrowth;
  b.measureValue = tmpMeasure;
  b.pumpkinRipeAge = tmpAge;
  b.pumpkinDryAge = tmpDryAge;
  a.version++;
  b.version++;

  consumePowerTick(state);
  emitEvent(state, { type: 'swap', droneId: d.id, x: cx, y: cy });
  return true;
}

export function changeDroneHat(state: FarmState, hat: HatType, droneId = 0): boolean {
  if (!state.unlockedHats[hat]) return false;
  const d = getDroneById(state, droneId);
  d.hat = hat;
  emitEvent(state, { type: 'hat', droneId: d.id, x: d.x, y: d.y, hat });
  return true;
}

export function triggerDroneFlip(state: FarmState, droneId = 0): boolean {
  const d = getDroneById(state, droneId);
  d.flipCounter += 1;
  emitEvent(state, { type: 'flip', droneId: d.id, x: d.x, y: d.y });
  return true;
}

export function clearFarm(state: FarmState): void {
  state.pumpkinPatchVersion++;
  for (let y = 0; y < state.worldSize; y++) {
    for (let x = 0; x < state.worldSize; x++) {
      const tile = state.tiles[y][x];
      tile.ground = 'Grassland';
      tile.entity = 'Grass';
      tile.growth = 0.6;
      tile.water = 0;
      tile.pumpkinRipeAge = undefined;
      tile.pumpkinDryAge = undefined;
      tile.measureValue = 0;
      tile.version++;
    }
  }
  despawnExtraDrones(state);
  state.drone.x = 0;
  state.drone.y = 0;
  emitEvent(state, { type: 'clear', droneId: 0, x: 0, y: 0 });
}

export function resizeFarmGrid(state: FarmState, newSize: number): void {
  if (newSize <= state.worldSize) return;
  setFarmGridSize(state, newSize);
}

export function setFarmGridSize(state: FarmState, newSize: number): void {
  const clamped = Math.max(3, Math.min(30, Math.round(newSize)));
  if (clamped === state.worldSize) return;
  const nextTiles: TileState[][] = [];
  for (let y = 0; y < clamped; y++) {
    const row: TileState[] = [];
    for (let x = 0; x < clamped; x++) {
      if (y < state.worldSize && x < state.worldSize) {
        row.push(state.tiles[y][x]);
      } else {
        row.push(createTile(x, y, true));
      }
    }
    nextTiles.push(row);
  }
  state.worldSize = clamped;
  state.tiles = nextTiles;
  state.pumpkinPatchVersion++;
  for (const d of state.drones) {
    d.x = Math.min(d.x, clamped - 1);
    d.y = Math.min(d.y, clamped - 1);
  }
  emitEvent(state, { type: 'upgrade', droneId: 0, x: state.drone.x, y: state.drone.y, bonus: true });
}

export function seedBotanicalShowcase(state: FarmState): void {
  state.pumpkinPatchVersion++;
  const s = state.worldSize;
  const bandEntities: EntityType[] = [
    'Grass',
    'Bush',
    'Tree',
    'Carrot',
    'Pumpkin',
    'Sunflower',
    'Cactus',
  ];
  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const tile = state.tiles[y][x];
      const ent = bandEntities[x % bandEntities.length];
      if (ent === 'Tree' && (x + y) % 2 === 1) {
        // Checkerboard spacing for trees with carrots in between
        tile.ground = 'Soil';
        tile.entity = 'Carrot';
        tile.water = 0.45;
      } else if (CROP_REQUIRES_SOIL[ent]) {
        tile.ground = 'Soil';
        tile.entity = ent;
        tile.water = (x + y) % 3 === 0 ? 0.55 : 0.1;
      } else {
        tile.ground = 'Grassland';
        tile.entity = ent;
        tile.water = 0;
      }
      if (s >= 8 && x >= 3 && x <= 5 && y >= 3 && y <= 6) {
        tile.ground = 'Soil';
        tile.entity = y === 6 && x !== 4 ? 'Wilted_Pumpkin' : 'Pumpkin';
        tile.water = y === 6 ? 0 : 0.36;
      }
      tile.growth = 1.0;
      if (tile.entity === 'Wilted_Pumpkin') tile.growth = 0;
      tile.pumpkinRipeAge = undefined;
      tile.pumpkinDryAge = undefined;
      if (tile.entity === 'Sunflower') {
        tile.measureValue = 9 + ((x * 5 + y * 3) % 7);
      } else if (tile.entity === 'Cactus') {
        tile.measureValue = (x * 3 + y * 2) % 10;
      } else {
        tile.measureValue = 0;
      }
      tile.version++;
    }
  }
  emitEvent(state, { type: 'upgrade', x: state.drone.x, y: state.drone.y, bonus: true });
}

export function growAllCrops(state: FarmState): void {
  state.pumpkinPatchVersion++;
  for (let y = 0; y < state.worldSize; y++) {
    for (let x = 0; x < state.worldSize; x++) {
      const tile = state.tiles[y][x];
      if (tile.entity !== 'None' && tile.entity !== 'Wilted_Pumpkin') {
        tile.growth = 1.0;
        tile.version++;
      }
    }
  }
  emitEvent(state, { type: 'upgrade', x: state.drone.x, y: state.drone.y, bonus: true });
}

export function waterAllTiles(state: FarmState): void {
  for (let y = 0; y < state.worldSize; y++) {
    for (let x = 0; x < state.worldSize; x++) {
      const tile = state.tiles[y][x];
      tile.water = 1.0;
      tile.version++;
    }
  }
  emitEvent(state, { type: 'water', x: state.drone.x, y: state.drone.y });
}

export function tillAllTiles(state: FarmState): void {
  for (let y = 0; y < state.worldSize; y++) {
    for (let x = 0; x < state.worldSize; x++) {
      const tile = state.tiles[y][x];
      tile.ground = 'Soil';
      if (tile.entity === 'Grass') {
        tile.entity = 'None';
        tile.growth = 0;
      }
      tile.version++;
    }
  }
  emitEvent(state, { type: 'till', x: state.drone.x, y: state.drone.y });
}

export function fillFieldWithEntity(state: FarmState, entity: EntityType): void {
  if (entity === 'None') {
    clearFarm(state);
    return;
  }
  state.pumpkinPatchVersion++;
  const needsSoil = Boolean(CROP_REQUIRES_SOIL[entity]);
  for (let y = 0; y < state.worldSize; y++) {
    for (let x = 0; x < state.worldSize; x++) {
      const tile = state.tiles[y][x];
      tile.ground = needsSoil ? 'Soil' : 'Grassland';
      tile.entity = entity;
      tile.growth = entity === 'Wilted_Pumpkin' ? 0 : 1;
      tile.pumpkinRipeAge = undefined;
      tile.pumpkinDryAge = undefined;
      tile.water = needsSoil ? 0.5 : 0;
      if (entity === 'Sunflower') {
        tile.measureValue = 8 + ((x * 5 + y * 3) % 8);
      } else if (entity === 'Cactus') {
        tile.measureValue = (x * 3 + y * 2) % 10;
      } else {
        tile.measureValue = 0;
      }
      tile.version++;
    }
  }
  emitEvent(state, { type: 'upgrade', x: state.drone.x, y: state.drone.y, bonus: true });
}

export function grantDebugResources(state: FarmState, amount = 1000): void {
  const keys: ItemType[] = ['Hay', 'Wood', 'Carrot', 'Pumpkin', 'Power', 'Cactus', 'Water'];
  for (const k of keys) {
    state.inventory[k] += amount;
    if (k === 'Water') state.inventory.Water = Math.min(state.waterCapacity, state.inventory.Water);
  }
  emitEvent(state, { type: 'upgrade', x: state.drone.x, y: state.drone.y, bonus: true });
}

export function canAffordUpgrade(state: FarmState, id: UpgradeId): boolean {
  if (state.purchasedUpgrades[id]) return false;
  if (getUpgradeFieldTask(state, id)) return false;
  const node = UPGRADES.find((u) => u.id === id);
  if (!node) return false;
  if (node.requires) {
    for (const reqId of node.requires) {
      if (!state.purchasedUpgrades[reqId]) return false;
    }
  }
  for (const [item, req] of Object.entries(node.cost) as [ItemType, number][]) {
    if (state.inventory[item] < req) return false;
  }
  return true;
}

export function purchaseUpgrade(state: FarmState, id: UpgradeId): boolean {
  if (!canAffordUpgrade(state, id)) return false;
  const node = UPGRADES.find((u) => u.id === id)!;

  for (const [item, req] of Object.entries(node.cost) as [ItemType, number][]) {
    state.inventory[item] -= req;
  }

  state.purchasedUpgrades[id] = true;

  switch (id) {
    case 'speed_1':
      state.speedLevel = Math.max(state.speedLevel, 2);
      break;
    case 'speed_2':
      state.speedLevel = Math.max(state.speedLevel, 3);
      break;
    case 'speed_3':
      state.speedLevel = Math.max(state.speedLevel, 4);
      break;
    case 'megafarm_2':
      state.maxDrones = Math.max(state.maxDrones, 2);
      break;
    case 'megafarm_4':
      state.maxDrones = Math.max(state.maxDrones, 4);
      break;
    case 'megafarm_8':
      state.maxDrones = Math.max(state.maxDrones, 8);
      break;
    case 'megafarm_16':
      state.maxDrones = Math.max(state.maxDrones, 16);
      break;
    case 'expand_5':
      resizeFarmGrid(state, 5);
      break;
    case 'expand_8':
      resizeFarmGrid(state, 8);
      break;
    case 'expand_10':
      resizeFarmGrid(state, 10);
      break;
    case 'expand_12':
      resizeFarmGrid(state, 12);
      break;
    case 'expand_15':
      resizeFarmGrid(state, 15);
      break;
    case 'expand_20':
      resizeFarmGrid(state, 20);
      break;
    case 'expand_30':
      resizeFarmGrid(state, 30);
      break;
    case 'unlock_carrot':
      state.unlockedEntities.Carrot = true;
      break;
    case 'unlock_tree':
      state.unlockedEntities.Tree = true;
      break;
    case 'unlock_pumpkin':
      state.unlockedEntities.Pumpkin = true;
      break;
    case 'unlock_sunflower':
      state.unlockedEntities.Sunflower = true;
      break;
    case 'unlock_cactus':
      state.unlockedEntities.Cactus = true;
      break;
    case 'yield_1':
      state.yieldMultiplier = Math.max(state.yieldMultiplier, 2);
      break;
    case 'yield_2':
      state.yieldMultiplier = Math.max(state.yieldMultiplier, 4);
      break;
    case 'unlock_watering':
    case 'water_tank':
    case 'water_recycler': {
      const { capacity, refillSeconds } = WATER_SYSTEMS[id];
      state.waterCapacity = capacity;
      state.waterRegenRate = 1 / refillSeconds;
      state.waterRegenAccum = 0;
      if (id === 'unlock_watering') state.inventory.Water = capacity;
      break;
    }
    case 'hats_pack':
      state.unlockedHats.Wizard_Hat = true;
      state.unlockedHats.Traffic_Cone = true;
      state.unlockedHats.Crown = true;
      break;
  }

  emitEvent(state, { type: 'upgrade', droneId: 0, x: state.drone.x, y: state.drone.y, bonus: true });
  return true;
}

export function unlockSandboxMode(state: FarmState): void {
  for (const node of UPGRADES) {
    state.purchasedUpgrades[node.id] = true;
  }
  state.unlockedEntities.Carrot = true;
  state.unlockedEntities.Tree = true;
  state.unlockedEntities.Pumpkin = true;
  state.unlockedEntities.Sunflower = true;
  state.unlockedEntities.Cactus = true;
  state.unlockedHats.Wizard_Hat = true;
  state.unlockedHats.Traffic_Cone = true;
  state.unlockedHats.Crown = true;
  state.speedLevel = 3;
  state.maxDrones = 16;
  state.yieldMultiplier = 2;
  state.waterCapacity = 999;
  state.waterRegenRate = 2.0;
  state.turboEnabled = true;
  state.inventory.Hay = Math.max(state.inventory.Hay, 150);
  state.inventory.Wood = Math.max(state.inventory.Wood, 150);
  state.inventory.Carrot = Math.max(state.inventory.Carrot, 150);
  state.inventory.Pumpkin = Math.max(state.inventory.Pumpkin, 100);
  state.inventory.Water = Math.max(state.inventory.Water, 100);
  if (state.worldSize < 5) {
    resizeFarmGrid(state, 5);
  }
  emitEvent(state, { type: 'upgrade', droneId: 0, x: state.drone.x, y: state.drone.y, bonus: true });
}
