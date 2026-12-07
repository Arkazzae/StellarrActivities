/**
 * The workshop: real parts instead of upgrade levels. Every part has a mass
 * and the frame has a capacity it cannot exceed; speed is engine power over
 * the whole tank's mass. Parts come from the Alliance catalogue (scrap), from
 * enemy wrecks (by archetype) or sit in a six-slot storage between swaps.
 * Frames replace the old MK II/III purchase: the first enemy HQ destroyed in
 * a district hands over its faction's blueprint, two blueprints fuse into a
 * MK III frame.
 *
 * Everything here is pure data and pure functions, shared by the solo player,
 * the cooperative human tanks and the tests. Const maps only: the build
 * strips types and rejects enums.
 */

import type { EnemyArchetype, EvolutionId, Faction } from './types.ts';

export type SlotId = 'gun' | 'ammo' | 'armor' | 'drive' | 'elec';
export const SLOT_LIST: SlotId[] = ['gun', 'ammo', 'armor', 'drive', 'elec'];

export type PartId =
  | 'gun_57'
  | 'gun_40'
  | 'gun_60_rail'
  | 'gun_105'
  | 'gun_90'
  | 'gun_twin37'
  | 'gun_mortar120'
  | 'ammo_ap'
  | 'ammo_he'
  | 'ammo_tungsten'
  | 'ammo_tracer'
  | 'ammo_thermite'
  | 'armor_factory'
  | 'armor_mesh'
  | 'armor_plates'
  | 'armor_era'
  | 'armor_composite'
  | 'drive_diesel'
  | 'drive_turbodiesel'
  | 'drive_turbine'
  | 'elec_radar'
  | 'elec_shield'
  | 'elec_injector'
  | 'elec_repair'
  | 'elec_jammer'
  | 'elec_link';

export type FrameId = 'field' | 'ram' | 'node' | 'shade' | 'fortress' | 'wraith' | 'charge';

/** Look hints for the sprite baker; kept as plain strings so game code never imports render code. */
export type TurretLook = 'std' | 'twin' | 'rail' | 'howitzer' | 'mortar';
export type HullLook = 'std' | 'reactive' | 'lightweight';
export type GlowLook = 'none' | 'piercer' | 'ammo';

export interface PartSpec {
  id: PartId;
  slot: SlotId;
  /** Tonnes. */
  mass: number;
  /** Alliance catalogue price in scrap; null when the part is never sold. */
  price: number | null;
  /** The enemy archetype whose wrecks drop it; null when it never drops. */
  wreck: EnemyArchetype | null;
  /** Factory parts are always free to mount and never take storage. */
  factory: boolean;
  reloadMult?: number;
  damageBonus?: number;
  projectileSpeedMult?: number;
  splash?: number;
  rangeBonus?: number;
  twin?: boolean;
  mortar?: boolean;
  breaksBrickFast?: boolean;
  breaksSteel?: boolean;
  tracer?: boolean;
  thermite?: boolean;
  hpBonus?: number;
  era?: boolean;
  mesh?: boolean;
  horsepower?: number;
  dashCooldownMult?: number;
  loud?: boolean;
  radar?: boolean;
  autoShield?: number;
  repairAura?: boolean;
  jammer?: boolean;
  commandLink?: boolean;
  turret?: TurretLook;
  hull?: HullLook;
  glow?: GlowLook;
}

const part = (spec: PartSpec): PartSpec => spec;

export const PART_SPECS: Record<PartId, PartSpec> = {
  gun_57: part({ id: 'gun_57', slot: 'gun', mass: 2, price: null, wreck: null, factory: true, turret: 'std' }),
  gun_40: part({ id: 'gun_40', slot: 'gun', mass: 1.5, price: 120, wreck: null, factory: false, reloadMult: 0.75, turret: 'std' }),
  gun_60_rail: part({ id: 'gun_60_rail', slot: 'gun', mass: 2.5, price: 160, wreck: null, factory: false, projectileSpeedMult: 1.22, rangeBonus: 2, turret: 'rail' }),
  gun_105: part({ id: 'gun_105', slot: 'gun', mass: 3, price: 160, wreck: null, factory: false, splash: 14, rangeBonus: 1, turret: 'howitzer' }),
  gun_90: part({ id: 'gun_90', slot: 'gun', mass: 3.5, price: null, wreck: 'bruiser', factory: false, damageBonus: 1, breaksBrickFast: true, reloadMult: 1.3, rangeBonus: 1, turret: 'howitzer' }),
  gun_twin37: part({ id: 'gun_twin37', slot: 'gun', mass: 3, price: null, wreck: 'vanguard', factory: false, twin: true, turret: 'twin' }),
  gun_mortar120: part({ id: 'gun_mortar120', slot: 'gun', mass: 4, price: null, wreck: 'mortar', factory: false, mortar: true, splash: 24, reloadMult: 2, turret: 'mortar' }),
  ammo_ap: part({ id: 'ammo_ap', slot: 'ammo', mass: 0.5, price: null, wreck: null, factory: true }),
  ammo_he: part({ id: 'ammo_he', slot: 'ammo', mass: 0.5, price: 140, wreck: null, factory: false, splash: 10, breaksBrickFast: true, glow: 'ammo' }),
  ammo_tungsten: part({ id: 'ammo_tungsten', slot: 'ammo', mass: 0.5, price: 270, wreck: null, factory: false, breaksSteel: true, glow: 'piercer' }),
  ammo_tracer: part({ id: 'ammo_tracer', slot: 'ammo', mass: 0.5, price: null, wreck: 'scout', factory: false, tracer: true }),
  ammo_thermite: part({ id: 'ammo_thermite', slot: 'ammo', mass: 0.5, price: null, wreck: 'mortar', factory: false, thermite: true, glow: 'ammo' }),
  armor_factory: part({ id: 'armor_factory', slot: 'armor', mass: 0, price: null, wreck: null, factory: true }),
  armor_mesh: part({ id: 'armor_mesh', slot: 'armor', mass: 0.5, price: 90, wreck: null, factory: false, mesh: true }),
  armor_plates: part({ id: 'armor_plates', slot: 'armor', mass: 3, price: 110, wreck: null, factory: false, hpBonus: 2 }),
  armor_era: part({ id: 'armor_era', slot: 'armor', mass: 2, price: null, wreck: 'bruiser', factory: false, era: true, hull: 'reactive' }),
  armor_composite: part({ id: 'armor_composite', slot: 'armor', mass: 2, price: 360, wreck: null, factory: false, hpBonus: 3 }),
  drive_diesel: part({ id: 'drive_diesel', slot: 'drive', mass: 2.5, price: null, wreck: null, factory: true, horsepower: 400 }),
  drive_turbodiesel: part({ id: 'drive_turbodiesel', slot: 'drive', mass: 3, price: 100, wreck: null, factory: false, horsepower: 550, dashCooldownMult: 0.85 }),
  drive_turbine: part({ id: 'drive_turbine', slot: 'drive', mass: 2, price: null, wreck: 'scout', factory: false, horsepower: 560, loud: true, hull: 'lightweight' }),
  elec_radar: part({ id: 'elec_radar', slot: 'elec', mass: 1, price: 100, wreck: null, factory: false, radar: true }),
  elec_shield: part({ id: 'elec_shield', slot: 'elec', mass: 1.5, price: 130, wreck: null, factory: false, autoShield: 1 }),
  elec_injector: part({ id: 'elec_injector', slot: 'elec', mass: 0.5, price: 90, wreck: null, factory: false, dashCooldownMult: 0.84 }),
  elec_repair: part({ id: 'elec_repair', slot: 'elec', mass: 1.5, price: 200, wreck: null, factory: false, repairAura: true }),
  elec_jammer: part({ id: 'elec_jammer', slot: 'elec', mass: 1, price: null, wreck: 'scout', factory: false, jammer: true }),
  elec_link: part({ id: 'elec_link', slot: 'elec', mass: 1, price: null, wreck: 'vanguard', factory: false, commandLink: true }),
};

export const PART_LIST: PartId[] = Object.keys(PART_SPECS) as PartId[];

export function partsForSlot(slot: SlotId): PartId[] {
  return PART_LIST.filter((id) => PART_SPECS[id].slot === slot);
}

export interface FrameSpec {
  id: FrameId;
  tier: 1 | 2 | 3;
  /** Own mass in tonnes. */
  mass: number;
  /** The most the mounted parts may weigh, in tonnes. */
  capacity: number;
  /** Electronics sockets. */
  sockets: number;
  hpBonus: number;
  /** Scrap to build it once a blueprint unlocks it; the field frame is free. */
  buildCost: number;
  /** MK II: the faction whose HQ hands over the blueprint. */
  blueprint: Faction | null;
  /** MK III: the two MK II frames whose blueprints it fuses. */
  parents: [FrameId, FrameId] | null;
  repairAura: boolean;
  jammer: boolean;
  dashRam: boolean;
  /** The evolution sprite set the frame reuses. */
  look: EvolutionId;
  accentHex: string;
}

export const FRAME_SPECS: Record<FrameId, FrameSpec> = {
  field: { id: 'field', tier: 1, mass: 12, capacity: 9, sockets: 1, hpBonus: 0, buildCost: 0, blueprint: null, parents: null, repairAura: false, jammer: false, dashRam: false, look: 'mk1_base', accentHex: '#94a3b8' },
  ram: { id: 'ram', tier: 2, mass: 14, capacity: 13, sockets: 1, hpBonus: 2, buildCost: 100, blueprint: 'red', parents: null, repairAura: false, jammer: false, dashRam: false, look: 't2_siege', accentHex: '#ef4444' },
  node: { id: 'node', tier: 2, mass: 12, capacity: 10, sockets: 3, hpBonus: 0, buildCost: 100, blueprint: 'green', parents: null, repairAura: false, jammer: false, dashRam: false, look: 't2_aegis', accentHex: '#22c55e' },
  shade: { id: 'shade', tier: 2, mass: 9, capacity: 8, sockets: 2, hpBonus: 0, buildCost: 100, blueprint: 'violet', parents: null, repairAura: false, jammer: false, dashRam: false, look: 't2_stryker', accentHex: '#a855f7' },
  fortress: { id: 'fortress', tier: 3, mass: 15, capacity: 14, sockets: 3, hpBonus: 2, buildCost: 200, blueprint: null, parents: ['ram', 'node'], repairAura: true, jammer: false, dashRam: false, look: 't3_colossus', accentHex: '#f59e0b' },
  wraith: { id: 'wraith', tier: 3, mass: 10, capacity: 10, sockets: 3, hpBonus: 0, buildCost: 200, blueprint: null, parents: ['node', 'shade'], repairAura: false, jammer: true, dashRam: false, look: 't3_command', accentHex: '#38bdf8' },
  charge: { id: 'charge', tier: 3, mass: 12, capacity: 12, sockets: 2, hpBonus: 0, buildCost: 200, blueprint: null, parents: ['shade', 'ram'], repairAura: false, jammer: false, dashRam: true, look: 't3_phantom', accentHex: '#fb923c' },
};

export const FRAME_LIST: FrameId[] = ['field', 'ram', 'node', 'shade', 'fortress', 'wraith', 'charge'];

/** The faction whose HQ yields each MK II blueprint, reversed. */
export function frameForBlueprint(faction: Faction): FrameId | null {
  for (const id of FRAME_LIST) {
    if (FRAME_SPECS[id].blueprint === faction) return id;
  }
  return null;
}

/** The blueprints a frame needs: none, its own faction, or both parents'. */
export function frameBlueprints(id: FrameId): Faction[] {
  const spec = FRAME_SPECS[id];
  if (spec.blueprint) return [spec.blueprint];
  if (spec.parents) {
    return spec.parents.map((p) => FRAME_SPECS[p].blueprint).filter((f): f is Faction => f !== null);
  }
  return [];
}

export function isFrameUnlocked(id: FrameId, blueprints: readonly Faction[]): boolean {
  return frameBlueprints(id).every((f) => blueprints.includes(f));
}

export const STORAGE_SLOTS = 6;
export const WRECK_DROP_CHANCE = 0.25;
/** Starting horsepower over starting mass: the speed every class is tuned for. */
export const BASE_KM_PER_TONNE = 400 / 17;
export const SPEED_FACTOR_MIN = 0.6;
export const SPEED_FACTOR_MAX = 1.4;
export const RADAR_VISION_BONUS = 1.4;
export const ERA_COOLDOWN_SEC = 12;
export const SHIELD_REGEN_SEC = 6;
export const COMMAND_LINK_RANGE_TILES = 6;
export const DASH_RAM_DAMAGE = 2;
export const WRECK_PART_VALUE = 50;

export interface Loadout {
  frame: FrameId;
  gun: PartId;
  ammo: PartId;
  armor: PartId;
  drive: PartId;
  /** One entry per electronics socket of the frame. */
  elec: Array<PartId | null>;
}

export interface Workshop {
  loadout: Loadout;
  storage: PartId[];
  builtFrames: FrameId[];
}

export function defaultLoadout(): Loadout {
  return { frame: 'field', gun: 'gun_57', ammo: 'ammo_ap', armor: 'armor_factory', drive: 'drive_diesel', elec: [null] };
}

export function defaultWorkshop(): Workshop {
  return { loadout: defaultLoadout(), storage: [], builtFrames: ['field'] };
}

export function cloneWorkshop(ws: Workshop): Workshop {
  return {
    loadout: { ...ws.loadout, elec: [...ws.loadout.elec] },
    storage: [...ws.storage],
    builtFrames: [...ws.builtFrames],
  };
}

export function mountedParts(loadout: Loadout): PartId[] {
  const out: PartId[] = [loadout.gun, loadout.ammo, loadout.armor, loadout.drive];
  for (const e of loadout.elec) if (e) out.push(e);
  return out;
}

export function partsMass(loadout: Loadout): number {
  let total = 0;
  for (const id of mountedParts(loadout)) total += PART_SPECS[id].mass;
  return Math.round(total * 10) / 10;
}

/** Scrap a stored part is worth when dismantled. */
export function dismantleValue(id: PartId): number {
  const price = PART_SPECS[id].price;
  return price !== null ? Math.round(price * 0.4) : WRECK_PART_VALUE;
}

export interface TankMods {
  partsMass: number;
  totalMass: number;
  capacity: number;
  sockets: number;
  horsepower: number;
  kmPerTonne: number;
  /** Multiplier on the class speed, clamped to 0.6–1.4. */
  speedFactor: number;
  hpBonus: number;
  reloadMult: number;
  damageBonus: number;
  projectileSpeedMult: number;
  splash: number;
  rangeBonus: number;
  twin: boolean;
  mortar: boolean;
  breaksBrickFast: boolean;
  breaksSteel: boolean;
  tracer: boolean;
  thermite: boolean;
  era: boolean;
  mesh: boolean;
  loud: boolean;
  /** 1 with a radar mounted: the old LV1 radar curve for vision, sonar, capture and weather. */
  radarLevel: number;
  autoShield: number;
  repairAura: boolean;
  jammer: boolean;
  commandLink: boolean;
  dashRam: boolean;
  dashCooldownMult: number;
  frameTier: 1 | 2 | 3;
  turret: TurretLook;
  hull: HullLook;
  glow: GlowLook;
  shieldNode: boolean;
}

export function speedFactorFor(horsepower: number, totalMass: number): number {
  const kmt = horsepower / totalMass;
  return Math.max(SPEED_FACTOR_MIN, Math.min(SPEED_FACTOR_MAX, kmt / BASE_KM_PER_TONNE));
}

export function deriveMods(loadout: Loadout): TankMods {
  const frame = FRAME_SPECS[loadout.frame];
  const parts = mountedParts(loadout).map((id) => PART_SPECS[id]);
  const gun = PART_SPECS[loadout.gun];
  const ammo = PART_SPECS[loadout.ammo];
  const armor = PART_SPECS[loadout.armor];
  const drive = PART_SPECS[loadout.drive];
  const mass = partsMass(loadout);
  const totalMass = frame.mass + mass;
  const horsepower = drive.horsepower ?? 400;
  let dashCooldownMult = 1;
  let autoShield = 0;
  let radar = false;
  let repairAura = frame.repairAura;
  let jammer = frame.jammer;
  let commandLink = false;
  for (const p of parts) {
    if (p.dashCooldownMult) dashCooldownMult *= p.dashCooldownMult;
    if (p.autoShield) autoShield += p.autoShield;
    if (p.radar) radar = true;
    if (p.repairAura) repairAura = true;
    if (p.jammer) jammer = true;
    if (p.commandLink) commandLink = true;
  }
  return {
    partsMass: mass,
    totalMass,
    capacity: frame.capacity,
    sockets: frame.sockets,
    horsepower,
    kmPerTonne: horsepower / totalMass,
    speedFactor: speedFactorFor(horsepower, totalMass),
    hpBonus: frame.hpBonus + (armor.hpBonus ?? 0),
    reloadMult: gun.reloadMult ?? 1,
    damageBonus: gun.damageBonus ?? 0,
    projectileSpeedMult: gun.projectileSpeedMult ?? 1,
    splash: Math.max(gun.splash ?? 0, ammo.splash ?? 0),
    rangeBonus: gun.rangeBonus ?? 0,
    twin: gun.twin === true,
    mortar: gun.mortar === true,
    breaksBrickFast: gun.breaksBrickFast === true || ammo.breaksBrickFast === true,
    breaksSteel: ammo.breaksSteel === true,
    tracer: ammo.tracer === true,
    thermite: ammo.thermite === true,
    era: armor.era === true,
    mesh: armor.mesh === true,
    loud: drive.loud === true,
    radarLevel: radar ? 1 : 0,
    autoShield,
    repairAura,
    jammer,
    commandLink,
    dashRam: frame.dashRam,
    dashCooldownMult,
    frameTier: frame.tier,
    turret: gun.turret ?? 'std',
    hull: armor.hull ?? drive.hull ?? 'std',
    glow: ammo.glow ?? 'none',
    shieldNode: autoShield > 0,
  };
}

/**
 * Hull sprite for a loadout: frames past MK I, heavy plating and reactive
 * blocks wear skirts; a turbine gives the lightweight hull.
 */
export function hullLookFor(mods: TankMods, heavyClass: boolean): HullLook {
  if (heavyClass || mods.hull === 'reactive' || mods.frameTier >= 2 || mods.hpBonus >= 2) return 'reactive';
  return mods.hull === 'lightweight' ? 'lightweight' : 'std';
}

export type DockCommand =
  | { kind: 'mount'; slot: SlotId; socket?: number; part: PartId }
  | { kind: 'unmount'; socket: number }
  | { kind: 'dismantle'; part: PartId }
  | { kind: 'frame'; frame: FrameId }
  | { kind: 'repair' };

export type DockFailure =
  | 'invalid'
  | 'same'
  | 'capacity'
  | 'scrap'
  | 'storage_full'
  | 'not_owned'
  | 'locked'
  | 'duplicate'
  | 'away';

export type DockEvent = 'bought' | 'mounted' | 'unmounted' | 'dismantled' | 'built' | 'switched';

export interface DockResult {
  ok: boolean;
  reason?: DockFailure;
  /** The workshop after the command; the input is never mutated. */
  workshop: Workshop;
  /** Scrap gained (positive) or spent (negative). */
  scrapDelta: number;
  event?: DockEvent;
  /** The part or frame the command touched, for feedback text. */
  subject?: PartId | FrameId;
}

export interface DockContext {
  scrap: number;
  blueprints: readonly Faction[];
}

const fail = (ws: Workshop, reason: DockFailure): DockResult => ({ ok: false, reason, workshop: ws, scrapDelta: 0 });

function removeOne(list: PartId[], id: PartId): boolean {
  const idx = list.indexOf(id);
  if (idx < 0) return false;
  list.splice(idx, 1);
  return true;
}

/**
 * Validates and applies one dock command. Swaps from storage and factory
 * parts are free; only catalogue purchases and frame builds cost scrap.
 * The removed part goes to storage unless it is a factory part.
 */
export function applyDockCommand(input: Workshop, ctx: DockContext, cmd: DockCommand): DockResult {
  const ws = cloneWorkshop(input);
  const lo = ws.loadout;
  switch (cmd.kind) {
    case 'mount': {
      const spec = PART_SPECS[cmd.part];
      if (!spec || spec.slot !== cmd.slot) return fail(input, 'invalid');
      let previous: PartId | null;
      if (cmd.slot === 'elec') {
        const socket = cmd.socket ?? 0;
        if (socket < 0 || socket >= lo.elec.length) return fail(input, 'invalid');
        previous = lo.elec[socket];
        if (previous === cmd.part) return fail(input, 'same');
        if (lo.elec.some((e, i) => i !== socket && e === cmd.part)) return fail(input, 'duplicate');
        lo.elec[socket] = cmd.part;
      } else {
        previous = lo[cmd.slot];
        if (previous === cmd.part) return fail(input, 'same');
        lo[cmd.slot] = cmd.part;
      }
      let cost = 0;
      let event: DockEvent = 'mounted';
      if (!removeOne(ws.storage, cmd.part) && !spec.factory) {
        if (spec.price === null) return fail(input, 'not_owned');
        if (ctx.scrap < spec.price) return fail(input, 'scrap');
        cost = spec.price;
        event = 'bought';
      }
      if (previous && !PART_SPECS[previous].factory) ws.storage.push(previous);
      if (ws.storage.length > STORAGE_SLOTS) return fail(input, 'storage_full');
      if (partsMass(lo) > FRAME_SPECS[lo.frame].capacity + 1e-9) return fail(input, 'capacity');
      return { ok: true, workshop: ws, scrapDelta: cost > 0 ? -cost : 0, event, subject: cmd.part };
    }
    case 'unmount': {
      const previous = lo.elec[cmd.socket];
      if (cmd.socket < 0 || cmd.socket >= lo.elec.length || !previous) return fail(input, 'invalid');
      lo.elec[cmd.socket] = null;
      ws.storage.push(previous);
      if (ws.storage.length > STORAGE_SLOTS) return fail(input, 'storage_full');
      return { ok: true, workshop: ws, scrapDelta: 0, event: 'unmounted', subject: previous };
    }
    case 'dismantle': {
      if (!removeOne(ws.storage, cmd.part)) return fail(input, 'invalid');
      return { ok: true, workshop: ws, scrapDelta: dismantleValue(cmd.part), event: 'dismantled', subject: cmd.part };
    }
    case 'frame': {
      const spec = FRAME_SPECS[cmd.frame];
      if (!spec) return fail(input, 'invalid');
      if (lo.frame === cmd.frame) return fail(input, 'same');
      let cost = 0;
      let event: DockEvent = 'switched';
      if (!ws.builtFrames.includes(cmd.frame)) {
        if (!isFrameUnlocked(cmd.frame, ctx.blueprints)) return fail(input, 'locked');
        if (ctx.scrap < spec.buildCost) return fail(input, 'scrap');
        cost = spec.buildCost;
        event = 'built';
        ws.builtFrames.push(cmd.frame);
      }
      // Electronics beyond the new frame's sockets go to storage.
      const kept = lo.elec.slice(0, spec.sockets);
      for (const extra of lo.elec.slice(spec.sockets)) if (extra) ws.storage.push(extra);
      while (kept.length < spec.sockets) kept.push(null);
      lo.elec = kept;
      lo.frame = cmd.frame;
      if (ws.storage.length > STORAGE_SLOTS) return fail(input, 'storage_full');
      if (partsMass(lo) > spec.capacity + 1e-9) return fail(input, 'capacity');
      return { ok: true, workshop: ws, scrapDelta: cost > 0 ? -cost : 0, event, subject: cmd.frame };
    }
    case 'repair':
      // Repair needs the live tank; the engine handles it before this point.
      return fail(input, 'invalid');
  }
}

/** Where a stored or missing part can come from, for the dock list. */
export type PartAvailability = 'mounted' | 'stored' | 'factory' | 'catalog' | 'wreck';

export function partAvailability(ws: Workshop, id: PartId): PartAvailability {
  if (mountedParts(ws.loadout).includes(id)) return 'mounted';
  if (ws.storage.includes(id)) return 'stored';
  const spec = PART_SPECS[id];
  if (spec.factory) return 'factory';
  if (spec.price !== null) return 'catalog';
  return 'wreck';
}

/** The parts an archetype's wreck can leave behind. */
export function wreckPool(archetype: EnemyArchetype): PartId[] {
  return PART_LIST.filter((id) => PART_SPECS[id].wreck === archetype);
}

/** Picks a wreck part from a uniform roll in [0, 1); null when the archetype drops nothing. */
export function pickWreckPart(archetype: EnemyArchetype, roll: number): PartId | null {
  const pool = wreckPool(archetype);
  if (pool.length === 0) return null;
  return pool[Math.min(pool.length - 1, Math.floor(roll * pool.length))];
}

/** Accepts a loadout from untrusted storage: unknown ids fall back to the default. */
export function sanitizeWorkshop(raw: unknown): Workshop {
  const ws = defaultWorkshop();
  if (!raw || typeof raw !== 'object') return ws;
  const data = raw as Record<string, unknown>;
  const isPart = (v: unknown, slot: SlotId): v is PartId =>
    typeof v === 'string' && v in PART_SPECS && PART_SPECS[v as PartId].slot === slot;
  const isFrame = (v: unknown): v is FrameId => typeof v === 'string' && v in FRAME_SPECS;
  const lo = (data.loadout ?? {}) as Record<string, unknown>;
  if (isFrame(lo.frame)) ws.loadout.frame = lo.frame;
  if (isPart(lo.gun, 'gun')) ws.loadout.gun = lo.gun;
  if (isPart(lo.ammo, 'ammo')) ws.loadout.ammo = lo.ammo;
  if (isPart(lo.armor, 'armor')) ws.loadout.armor = lo.armor;
  if (isPart(lo.drive, 'drive')) ws.loadout.drive = lo.drive;
  const sockets = FRAME_SPECS[ws.loadout.frame].sockets;
  const elecRaw = Array.isArray(lo.elec) ? lo.elec : [];
  ws.loadout.elec = Array.from({ length: sockets }, (_, i) => (isPart(elecRaw[i], 'elec') ? (elecRaw[i] as PartId) : null));
  if (Array.isArray(data.storage)) {
    ws.storage = data.storage
      .filter((v): v is PartId => typeof v === 'string' && v in PART_SPECS)
      .slice(0, STORAGE_SLOTS);
  }
  if (Array.isArray(data.builtFrames)) {
    const built = data.builtFrames.filter(isFrame);
    ws.builtFrames = built.includes('field') ? built : ['field', ...built];
  }
  if (!ws.builtFrames.includes(ws.loadout.frame)) ws.builtFrames.push(ws.loadout.frame);
  if (partsMass(ws.loadout) > FRAME_SPECS[ws.loadout.frame].capacity + 1e-9) return defaultWorkshop();
  return ws;
}
