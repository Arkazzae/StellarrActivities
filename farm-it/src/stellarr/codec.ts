// The room's wire format for one farm: tiles as parallel byte-quantised arrays, drones, inventory
// and the tech tree as small records, plus the events and per-seat script status since the last
// publish. A 30×30 megafarm snapshot stays well under the 64 KiB message limit, so the host can
// stream the whole farm at ~10 Hz and keep a failover mirror in the room state.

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

/** One seat's runner status as the room publishes it: seat, drone, line, state, error and the log tail. */
export type SeatStatus = {
  seatId: string;
  droneId: number;
  activeLine: number | null;
  status: 'idle' | 'running' | 'done' | 'error';
  error: string | null;
  logs: string[];
};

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
  /** Per-seat runner status. */
  st: SeatStatus[];
};

export function encodeFarm(farm: FarmState, seats: SeatStatus[]): FarmSnapshot {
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
    ev: farm.events,
    st: seats,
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