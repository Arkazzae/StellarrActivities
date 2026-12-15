// The wire and save format for one farm: tiles as parallel byte-quantised arrays, drones, inventory
// and the tech tree as small records, plus the drone events since the last send. A 30×30 megafarm
// snapshot stays well under the 64 KiB message limit, so an island can stream itself to visitors
// a few times a second, and the same shape is the personal campaign save.

import type {
  Direction,
  DroneActionEvent,
  DroneActionEventType,
  DroneState,
  EntityType,
  FarmState,
  HatType,
  Inventory,
  ItemType,
  TileState,
} from '../game/types.ts';

const ENTITY_ORDER: readonly EntityType[] = ['None', 'Grass', 'Bush', 'Tree', 'Carrot', 'Pumpkin', 'Wilted_Pumpkin', 'Sunflower', 'Cactus'];
const HAT_ORDER: readonly HatType[] = ['None', 'Straw_Hat', 'Wizard_Hat', 'Traffic_Cone', 'Crown'];
const ITEM_ORDER: readonly ItemType[] = ['Hay', 'Wood', 'Carrot', 'Pumpkin', 'Power', 'Cactus', 'Water'];
const GROUND_ORDER: readonly ('Grassland' | 'Soil')[] = ['Grassland', 'Soil'];

export function isItemType(value: unknown): value is ItemType {
  return ITEM_ORDER.some(item => item === value);
}

/** The wire shape of a drone action event: the enum fields ride as their string values. */
export type FarmEvent = {
  id: number;
  type: string;
  x: number;
  y: number;
  droneId?: number;
  entity?: string;
  amount?: number;
  bonus?: boolean;
  hat?: string;
};

export type FarmSnapshot = {
  /** worldSize. */
  w: number;
  /** Per tile, flat row-major: ground index, entity index, growth ×255, water ×255, measureValue,
      pumpkin ripe age ×10 (−1 absent), pumpkin dry age ×10 (−1 absent). */
  g: number[];
  e: number[];
  gr: number[];
  wa: number[];
  m: number[];
  ra: number[];
  da: number[];
  /** Per drone: id, x, y, hat index, accent hex. */
  d: [number, number, number, number, number][];
  /** Inventory in ITEM_ORDER. */
  inv: number[];
  /** Purchased upgrade ids. */
  up: string[];
  /** Unlocked entity / hat flags in ENTITY_ORDER / HAT_ORDER. */
  unE: number[];
  unH: number[];
  /** The simulation counters a resumed host needs. */
  s: {
    speed: number;
    turbo: number;
    turboActions: number;
    yield: number;
    waterCap: number;
    waterRegen: number;
    waterAcc: number;
    maxDrones: number;
    nextDroneId: number;
    patchVer: number;
    merged: number;
    wilted: number;
    waterUsed: number;
    harvested: number;
    elapsed: number;
    random: number;
    nextEventId: number;
  };
  /** Drone action events since the last publish. */
  ev: FarmEvent[];
};

function integer(value: number, min = 0, max = Number.MAX_SAFE_INTEGER): boolean {
  return Number.isSafeInteger(value) && value >= min && value <= max;
}

function integers(values: number[], length: number, min = 0, max = Number.MAX_SAFE_INTEGER): boolean {
  return Array.isArray(values) && values.length === length && values.every(value => integer(value, min, max));
}

function validEvent(event: FarmEvent): boolean {
  // A sandbox resize may have shrunk the grid since the last frame's events.
  return event && typeof event.type === 'string' && integer(event.id)
    && integer(event.x, 0, 29) && integer(event.y, 0, 29)
    && (event.droneId === undefined || integer(event.droneId))
    && (event.entity === undefined || ENTITY_ORDER.some(entity => entity === event.entity))
    && (event.hat === undefined || HAT_ORDER.some(hat => hat === event.hat))
    && (event.amount === undefined || integer(event.amount))
    && (event.bonus === undefined || typeof event.bonus === 'boolean');
}

/** Both saved campaigns and live visits cross a JSON boundary. Check the grid and the primary
    drone before the renderer or the simulation can index them. */
export function isFarmSnapshot(data: unknown): data is FarmSnapshot {
  if (!data || typeof data !== 'object') return false;
  const snap = data as FarmSnapshot;
  const { w, s, d } = snap;
  if (!integer(w, 3, 30) || !s || typeof s !== 'object') return false;
  const cells = w * w;
  if (!integers(snap.g, cells, 0, GROUND_ORDER.length - 1)
    || !integers(snap.e, cells, 0, ENTITY_ORDER.length - 1)
    || !integers(snap.gr, cells, 0, 255) || !integers(snap.wa, cells, 0, 255)
    || !integers(snap.m, cells, 0, 15)
    || !integers(snap.ra, cells, -1) || !integers(snap.da, cells, -1)
    || !integers(snap.inv, ITEM_ORDER.length)
    || !integers(snap.unE, ENTITY_ORDER.length, 0, 1)
    || !integers(snap.unH, HAT_ORDER.length, 0, 1)
    || !Array.isArray(snap.up) || !snap.up.every(id => typeof id === 'string')) return false;

  if (!integer(s.maxDrones, 1, 16) || !integer(s.nextDroneId, 1)
    || !Array.isArray(d) || d.length < 1 || d.length > s.maxDrones || d[0]?.[0] !== 0) return false;
  const ids = new Set<number>();
  for (const drone of d) {
    if (!Array.isArray(drone) || drone.length !== 5) return false;
    const [id, x, y, hat, accent] = drone;
    if (!integer(id, 0, s.nextDroneId - 1) || ids.has(id) || !integer(x, 0, w - 1) || !integer(y, 0, w - 1)
      || !integer(hat, 0, HAT_ORDER.length - 1) || !integer(accent, 0, 0xffffff)) return false;
    ids.add(id);
  }
  return integer(s.speed, 1, 4) && integer(s.turbo, 0, 1) && integer(s.turboActions)
    && integer(s.yield, 1) && integer(s.waterCap) && integer(s.patchVer) && integer(s.merged)
    && integer(s.wilted) && integer(s.waterUsed) && integer(s.harvested) && integer(s.random)
    && integer(s.nextEventId, 1)
    && [s.waterRegen, s.waterAcc, s.elapsed].every(value => Number.isFinite(value) && value >= 0)
    && Array.isArray(snap.ev) && snap.ev.every(validEvent);
}

export function encodeFarm(farm: FarmState): FarmSnapshot {
  const size = farm.worldSize;
  const g: number[] = [];
  const e: number[] = [];
  const gr: number[] = [];
  const wa: number[] = [];
  const m: number[] = [];
  const ra: number[] = [];
  const da: number[] = [];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tile = farm.tiles[y][x];
      g.push(GROUND_ORDER.indexOf(tile.ground));
      e.push(ENTITY_ORDER.indexOf(tile.entity));
      gr.push(Math.round(tile.growth * 255));
      wa.push(Math.round(tile.water * 255));
      m.push(Math.round(tile.measureValue));
      ra.push(tile.pumpkinRipeAge === undefined ? -1 : Math.round(tile.pumpkinRipeAge * 10));
      da.push(tile.pumpkinDryAge === undefined ? -1 : Math.round(tile.pumpkinDryAge * 10));
    }
  }
  const purchased: string[] = [];
  for (const [id, owned] of Object.entries(farm.purchasedUpgrades)) if (owned) purchased.push(id);
  const unlockedEntities: number[] = [];
  for (const entity of ENTITY_ORDER) unlockedEntities.push(farm.unlockedEntities[entity] ? 1 : 0);
  const unlockedHats: number[] = [];
  for (const hat of HAT_ORDER) unlockedHats.push(farm.unlockedHats[hat] ? 1 : 0);
  const inventory: number[] = [];
  for (const item of ITEM_ORDER) inventory.push(farm.inventory[item]);

  return {
    w: size,
    g, e, gr, wa, m, ra, da,
    d: farm.drones.map(drone => [drone.id, drone.x, drone.y, HAT_ORDER.indexOf(drone.hat), drone.accentHex]),
    inv: inventory,
    up: purchased,
    unE: unlockedEntities,
    unH: unlockedHats,
    s: {
      speed: farm.speedLevel,
      turbo: farm.turboEnabled ? 1 : 0,
      turboActions: farm.turboActions,
      yield: farm.yieldMultiplier,
      waterCap: farm.waterCapacity,
      waterRegen: farm.waterRegenRate,
      waterAcc: farm.waterRegenAccum,
      maxDrones: farm.maxDrones,
      nextDroneId: farm.nextDroneId,
      patchVer: farm.pumpkinPatchVersion,
      merged: farm.mergedPumpkinHarvests,
      wilted: farm.wiltedPumpkins,
      waterUsed: farm.waterUsed,
      harvested: farm.totalHarvested,
      elapsed: farm.elapsedSeconds,
      random: farm.randomState,
      nextEventId: farm.nextEventId,
    },
    ev: farm.events.slice(),
  };
}

/** Restores the enum fields of one wire event into the domain event shape. */
export function decodeEvent(event: FarmEvent): DroneActionEvent {
  return {
    ...event,
    type: event.type as DroneActionEventType,
    entity: event.entity as EntityType | undefined,
    hat: event.hat as HatType | undefined,
  };
}

/** Rebuilds a full FarmState from a snapshot: the clients render it and a resumed host simulates on it. */
export function decodeFarm(snap: FarmSnapshot): FarmState {
  if (!isFarmSnapshot(snap)) throw new TypeError('Invalid farm snapshot.');
  const size = snap.w;
  const tiles: TileState[][] = [];
  for (let y = 0; y < size; y++) {
    const row: TileState[] = [];
    for (let x = 0; x < size; x++) {
      const flat = y * size + x;
      const ripe = snap.ra[flat];
      const dry = snap.da[flat];
      row.push({
        x,
        y,
        ground: GROUND_ORDER[snap.g[flat]],
        entity: ENTITY_ORDER[snap.e[flat]],
        growth: snap.gr[flat] / 255,
        water: snap.wa[flat] / 255,
        measureValue: snap.m[flat],
        pumpkinRipeAge: ripe >= 0 ? ripe / 10 : undefined,
        pumpkinDryAge: dry >= 0 ? dry / 10 : undefined,
        version: 0,
      });
    }
    tiles.push(row);
  }
  const drones: DroneState[] = snap.d.map(([id, x, y, hat, accentHex]) => ({
    id,
    x,
    y,
    hat: HAT_ORDER[hat],
    lastDirection: 'North' as Direction,
    flipCounter: 0,
    accentHex,
  }));
  const inventory = {} as Inventory;
  for (const [i, item] of ITEM_ORDER.entries()) inventory[item] = snap.inv[i];
  const purchasedUpgrades: Record<string, boolean> = {};
  for (const id of snap.up) purchasedUpgrades[id] = true;
  const unlockedEntities = {} as Record<EntityType, boolean>;
  for (const [i, entity] of ENTITY_ORDER.entries()) unlockedEntities[entity] = snap.unE[i] === 1;
  const unlockedHats = {} as Record<HatType, boolean>;
  for (const [i, hat] of HAT_ORDER.entries()) unlockedHats[hat] = snap.unH[i] === 1;

  return {
    worldSize: size,
    tiles,
    drone: drones[0],
    drones,
    maxDrones: snap.s.maxDrones,
    nextDroneId: snap.s.nextDroneId,
    inventory,
    unlockedEntities,
    unlockedHats,
    purchasedUpgrades,
    speedLevel: snap.s.speed,
    turboEnabled: snap.s.turbo === 1,
    turboActions: snap.s.turboActions,
    yieldMultiplier: snap.s.yield,
    waterCapacity: snap.s.waterCap,
    waterRegenRate: snap.s.waterRegen,
    waterRegenAccum: snap.s.waterAcc,
    pumpkinPatchVersion: snap.s.patchVer,
    mergedPumpkinHarvests: snap.s.merged,
    wiltedPumpkins: snap.s.wilted,
    waterUsed: snap.s.waterUsed,
    randomState: snap.s.random,
    totalHarvested: snap.s.harvested,
    elapsedSeconds: snap.s.elapsed,
    nextEventId: snap.s.nextEventId,
    events: snap.ev.map(decodeEvent),
  };
}
