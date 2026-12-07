import { brushTemperature, celsius, clampTemperature } from './temperature.ts';
import { LiquidLevels } from './level.ts';
import { Light, filterBands } from './optics.ts';
import { phaseChange, reactSubstance, kindleNow, pulseLights } from './reactions.ts';
import { EXPLOSIVE, FIRE_IONIZATION, FLAME, KINDLE_DEFLAGRATE, KINDLE_FLAME, KINDLE_HYDROGEN, LAVA_LIGHTS, LATENT_CHARGING, LATENT_IDLE, WATER_SUBLIME, canLink, heatInert, capacity, conducts, diffusion, fireproof, liquidMobility, melting, meltingPoint, meltsInRule, noDisplace, porous, waterLike } from './properties.ts';
import { NO_DISPLACE, NO_POWDER_DISPLACE, SPARKABLE, WATER_LIKE } from './properties.ts';
import { Air, AIR_CELL } from './air.ts';
import { Gravity } from './gravity.ts';
import { M, materials, type BrushShape, type Material, type Tool } from './materials.ts';
import { DEFAULT_SETTINGS, normalizeSettings, type SimSettings } from './settings.ts';
import { inShape, shapeCells } from './brush.ts';

const phase = materials.map(m => m.phase);
const density = materials.map(m => m.density);
const conduct = materials.map(m => m.conduct);
const PULSE_CYCLE = 18;
// The biggest frame beam a ram can drive, and the longest file it shoves (TPT's
// PSTN pushes 31).
const BEAM_LIMIT = 4096;
const FILE_LIMIT = 31;
const SENSORS = new Set<number>([M.tempSensor, M.pressureSensor, M.vsns, M.lsns, M.dtec, M.ldtc, M.dlay]);
// Fuels whose flame sometimes leaves ash behind instead of only smoke.
const ASHES = new Set<number>([M.wood, M.sawdust, M.plant, M.vine, M.soil, M.coal, M.crushedCoal]);
// Components the inspector can retrim (state and/or housing temperature).
// What a dispenser may dispense (anything but hardware and wiring) and what
// a drain may filter for (anything that moves).
function feedable(k: Material, component: number) {
  if (component === M.drain) return phase[k] === 'powder' || phase[k] === 'liquid' || phase[k] === 'gas';
  return !!k && !fireproof.has(k) && k !== M.insulator && k !== M.pSilicon && k !== M.nSilicon &&
    k !== M.switch && k !== M.wire && k !== M.photocell;
}
export const COMPONENTS = new Set<number>([M.switch, M.pump, M.gravPump, M.tempSensor, M.pressureSensor, M.vsns, M.lsns, M.cloner, M.drain, M.piston]);
const SPEED_LIMIT = 6;
const clampSpeed = (v: number) => v < -SPEED_LIMIT ? -SPEED_LIMIT : v > SPEED_LIMIT ? SPEED_LIMIT : v;
export const STEP_HZ = 40;
/**
 * Revision of the simulation rules. Bump it in every change that makes
 * step() compute anything differently: a shared room refuses to mix
 * revisions, because peers running different rules can never stay in step.
 */
export const SIM_REVISION = 57;
export interface Emitter { x: number; y: number; material: Material; every: number }
/**
 * A particle crossing into a linked neighbour: every field it carries, the
 * row it crossed at and the edge (0 left, 1 right) it is on.
 */
export interface Traveller {
  side: 0 | 1; y: number; kind: number; temp: number; shade: number; life: number;
  meltProduct: number; content: number; fall: number; drift: number; latent: number; decor: number;
}
/**
 * Every per-cell array of World and the paths that must carry it. A new
 * field goes here first; test/schema.test.ts checks each path honours it.
 * - moves: swap() carries it with the particle (else it belongs to the cell)
 * - travels: a linked passage carries it in a Traveller
 * - saved: a snapshot carries it
 */
export const CELL_SCHEMA = {
  kind: { moves: true, travels: true, saved: true },
  temp: { moves: true, travels: true, saved: true },
  shade: { moves: true, travels: true, saved: true },
  life: { moves: true, travels: true, saved: true },
  fall: { moves: true, travels: true, saved: true },
  drift: { moves: true, travels: true, saved: true },
  // Sub-cell travel starts afresh at the far side of a passage.
  residual: { moves: true, travels: false, saved: true },
  residualY: { moves: true, travels: false, saved: true },
  meltProduct: { moves: true, travels: true, saved: true },
  // A tick of this chamber's clock; linked chambers run their own clocks.
  chargeUntil: { moves: true, travels: false, saved: true },
  content: { moves: true, travels: true, saved: true },
  latent: { moves: true, travels: true, saved: true },
  decor: { moves: true, travels: true, saved: true },
  // Tied to chargeUntil, so it never crosses a passage either.
  pulseFrom: { moves: true, travels: false, saved: true },
  // Belong to the cell, not the particle in it.
  columnLoad: { moves: false, travels: false, saved: true },
  previousPressure: { moves: false, travels: false, saved: true },
  updated: { moves: false, travels: false, saved: true },
} as const;
/** Per-cell scratch buffers: no state, never saved or moved. */
export const CELL_SCRATCH = ['fillQueue', 'fillSeen', 'pushQueue', 'pushPrev', 'beamMark', 'beamCells', 'beamMovers', 'beamDone', 'beamOrder', 'nearFlame'] as const;

/** A note written on the board; it never touches the physics. */
export interface Label { id: number; x: number; y: number; text: string; size: 0 | 1 | 2 }

export class World {
  readonly width: number;
  readonly height: number;
  readonly kind: Uint8Array;
  readonly temp: Float64Array;
  readonly shade: Uint8Array;
  readonly life: Uint16Array;
  readonly fall: Float32Array;
  readonly drift: Float32Array;
  readonly residual: Float32Array;
  readonly residualY: Float32Array;
  private readonly levels: LiquidLevels;
  readonly meltProduct: Uint8Array;
  readonly chargeUntil: Uint32Array;
  readonly content: Uint8Array;
  readonly latent: Float32Array;
  readonly columnLoad: Float32Array;
  /**
   * Decoration: a colour painted on a particle (RGBA, alpha in the top byte,
   * 0 = none). It travels with the particle and never touches the physics.
   */
  readonly decor: Uint32Array;
  /**
   * The side (0 top … 3 left, stored +1) the cell's current charge came in
   * through; 0 for a pulse a source made itself or the brush gave it. A
   * doped-silicon gate uses it to tell a sensor's own echo from a real call.
   */
  readonly pulseFrom: Uint8Array;
  labels: Label[] = [];
  // Preallocated stack for the surface-connected switch cluster, so painting
  // a thick contact with a big brush never allocates on the heap.
  private readonly switchStack: Int32Array;
  // Precomputed neighbour indices (side-major: index<<2 | side). Neighbour is
  // asked many times per cell per tick; a lookup drops the switch and the two
  // modulo divisions it used to lean on. The chamber is fixed-size, so it is
  // built once here and never again.
  private readonly nbrTable: Int32Array;
  /** One dilation of the flame family: which cells sit within two of a flame. */
  readonly nearFlame: Uint8Array;
  // Preallocated BFS buffers for the flood-fill bucket tool.
  private readonly fillQueue: Int32Array;
  private readonly fillSeen: Uint32Array;
  private fillGeneration = 0;
  // Scratch buffers for the spawner shove (displace), sized on first use.
  private pushQueue: Int32Array = new Int32Array(0);
  private pushPrev: Int32Array = new Int32Array(0);
  private readonly blockScratch = new Int32Array(4);
  // Which step last pumped or drained each air block, so a big instrument
  // works a block once per step instead of once per cell touching it.
  // stepSerial only ever grows (never saved), so stale stamps from a world
  // loaded in place can never match.
  private stepSerial = 0;
  // Fuels that caught during this step burst into flame only after the
  // sweep, so whether a fire spreads never depends on scan order: every
  // cell decides against the same picture. Triples: cell, fuel, action.
  private kindled: number[] = [];
  // Cells queued for a flame this step: a fuel that just caught stays put
  // until its flame comes due, so nothing density-swaps it out from under
  // its own ignition between the rule and the queue's application.
  private holdKindled: number[] = [];
  private sweeping = false;
  private readonly pumpedAt: Uint32Array;
  private readonly drainedAt: Uint32Array;
  readonly light: Light;
  readonly previousPressure: Float32Array;
  readonly updated: Uint32Array;
  readonly air: Air;
  readonly gravity: Gravity;
  emitters: Emitter[] = [];
  count = 0;
  tick = 0;
  // Power-scan gate. In a world with no live current every conductor cell still
  // asks its four neighbours for a pulse, and every answer is false — the waste
  // the profile put at ~15% of a saturated step. chargeMax is the highest
  // chargeUntil ever written (an upper bound that only ever rises, so it can
  // never under-report a live pulse); batteryCount is the number of batteries,
  // the one source that fires without a charge. chargeDirty marks a bulk load
  // (snapshot, paste) that wrote chargeUntil/kind behind our back; powerLive is
  // the per-step verdict react() reads to skip the whole conductor scan.
  private chargeMax = 0;
  private batteryCount = 0;
  private powerLive = false;
  private seed = 1;
  /** Chamber settings; change them with configure() so the engine follows. */
  settings: SimSettings = { ...DEFAULT_SETTINGS };
  // Cached from settings for the hot loops.
  private weightless = false;
  // Radial gravity mode: every free particle's weight aims at the world's
  // centre, TPT's GRAV_RADIAL. Set by configure() from the settings.
  private radial = false;
  // Tilted gravity: radial, or custom — TPT's GRAV_CUSTOM, a uniform
  // vector the source sets from Lua alone and Pyre's settings panel sets
  // with a dial. While it rules, "down" is not the cell below, so the
  // vertical-only machinery (column load, liquid levels) stands down.
  private tilted = false;
  private customX = 0;
  private customY = 0;
  private voidEdges = false;
  /**
   * Linked chambers: a side edge that is a passage to a neighbour. A particle
   * leaving through it lands in `outbox` instead of stopping at the wall;
   * rows the neighbour cannot take (blocked masks) still act as a wall.
   */
  portals = { left: false, right: false };
  readonly blockedLeft: Uint8Array;
  readonly blockedRight: Uint8Array;
  outbox: Traveller[] = [];
  private arrivals: Traveller[] = [];

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    const size = width * height;
    this.kind = new Uint8Array(size);
    this.temp = new Float64Array(size).fill(20);
    this.shade = new Uint8Array(size);
    this.life = new Uint16Array(size);
    this.fall = new Float32Array(size);
    this.drift = new Float32Array(size);
    this.residual = new Float32Array(size);
    this.residualY = new Float32Array(size);
    this.levels = new LiquidLevels(size);
    this.meltProduct = new Uint8Array(size);
    this.chargeUntil = new Uint32Array(size);
    this.content = new Uint8Array(size);
    this.latent = new Float32Array(size);
    this.columnLoad = new Float32Array(size);
    this.decor = new Uint32Array(size);
    this.pulseFrom = new Uint8Array(size);
    this.switchStack = new Int32Array(1024);
    this.fillQueue = new Int32Array(size);
    this.fillSeen = new Uint32Array(size);
    this.light = new Light(width,height);
    this.previousPressure = new Float32Array(size);
    this.updated = new Uint32Array(size);
    this.air = new Air(width, height);
    this.gravity = new Gravity(width, height);
    this.air.shield = this.gravity.shielded;
    this.pumpedAt = new Uint32Array(this.air.pressure.length);
    this.drainedAt = new Uint32Array(this.air.pressure.length);
    this.blockedLeft = new Uint8Array(height);
    this.blockedRight = new Uint8Array(height);
    // Fill the neighbour table: side 0 up, 1 right, 2 down, 3 left; -1 at an
    // edge, exactly as neighbour() returned by hand.
    const nbr = this.nbrTable = new Int32Array(size * 4);
    this.nearFlame = new Uint8Array(size);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x, s = i << 2;
        nbr[s] = y > 0 ? i - width : -1;
        nbr[s + 1] = x + 1 < width ? i + 1 : -1;
        nbr[s + 2] = y + 1 < height ? i + width : -1;
        nbr[s + 3] = x > 0 ? i - 1 : -1;
      }
    }
  }

  reset(seed = 1) {
    this.kind.fill(0);
    this.temp.fill(20);
    this.shade.fill(0);
    this.life.fill(0);
    this.fall.fill(0);
    this.drift.fill(0);
    this.residual.fill(0);
    this.residualY.fill(0);
    this.updated.fill(0);
    this.chargeUntil.fill(0);
    this.chargeMax = 0;
    this.batteryCount = 0;
    this.powerLive = false;
    this.meltProduct.fill(0);
    this.content.fill(0);
    this.latent.fill(0);
    this.columnLoad.fill(0);
    this.decor.fill(0);
    this.pulseFrom.fill(0);
    this.labels = [];
    this.light.reset();
    this.previousPressure.fill(0);
    this.air.reset();
    this.gravity.reset();
    this.emitters = [];
    this.seed = seed || 1;
    this.count = this.tick = 0;
    this.configure(DEFAULT_SETTINGS);
  }

  /**
   * Recompute the power-gate counters from the grid. A bulk load (snapshot,
   * region paste) writes chargeUntil and kind directly, behind the incremental
   * bookkeeping in set()/pulse(); this resyncs chargeMax and batteryCount from
   * the arrays so the gate never under-reports a live circuit. O(grid), once
   * per load, never per step.
   */
  syncChargeState() {
    let max = 0, batteries = 0;
    const cu = this.chargeUntil, kind = this.kind;
    for (let i = 0, n = cu.length; i < n; i++) {
      if (cu[i] > max) max = cu[i];
      if (kind[i] === M.battery) batteries++;
    }
    this.chargeMax = max;
    this.batteryCount = batteries;
  }

  /**
   * Apply chamber settings. Values the engine cannot run (radial or custom
   * gravity, looping edges, out-of-range numbers) keep the current value.
   */
  configure(next: Partial<SimSettings>) {
    const wasFrozen = this.settings.air === 'frozen';
    const s = this.settings = normalizeSettings(next, this.settings);
    // Thawing starts from the frozen state; heat the brush banked into the
    // frozen air must not burst into pressure all at once.
    if (wasFrozen && s.air !== 'frozen') this.air.thermalFlux.fill(0);
    this.weightless = s.gravity === 'off';
    this.radial = s.gravity === 'radial';
    this.tilted = this.radial || s.gravity === 'custom';
    this.customX = s.customGravity[0];
    this.customY = s.customGravity[1];
    // TPT's EnableNewtonianGravity rides along with the settings: off rests
    // the solver's field at zero at once, on lets the next step pick the
    // pumps back up. The cage mask never waits for this switch.
    this.gravity.setEnabled(s.newtonianGravity);
    this.voidEdges = s.edges === 'void';
    this.air.ambient = s.ambient;
    this.air.buoyancy = this.weightless ? 0 : 1;
    this.air.holdPressure = s.air === 'frozen' || s.air === 'no-pressure' || s.air === 'off';
    this.air.holdVelocity = s.air === 'frozen' || s.air === 'no-velocity' || s.air === 'off';
    this.air.openEdges = this.voidEdges;
    return s;
  }

  random() {
    let n = this.seed;
    n ^= n << 13;
    n ^= n >>> 17;
    n ^= n << 5;
    this.seed = n;
    return (n >>> 0) / 4294967296;
  }

  /** Raw PRNG state: snapshots carry it so future steps stay deterministic. */
  get rngState() { return this.seed; }
  set rngState(value: number) { this.seed = (value | 0) || 1; }

  // Face occlusion follows the face line, not the block tally: the MAC grid's
  // face lines run between particle columns 3 and 0 of neighbouring blocks,
  // so only columns 0 and 3 (and rows 0 and 3 for the horizontal faces)
  // flank a face. A cell on a face line blocks its row; a wall drawn along
  // the face blocks every row and seals it airtight, while solids packed
  // deep inside a block keep shading faces the old, averaged way.
  private airBlock(x: number, y: number, on: boolean) {
    const air = this.air;
    const bx = (x / AIR_CELL) | 0, by = (y / AIR_CELL) | 0;
    const ox = x - bx * AIR_CELL, oy = y - by * AIR_CELL;
    // A solid covers the face it is nearest to: columns 0–1 of a block the
    // west face, 2–3 the east face; rows 0–1 the north face, 2–3 the south.
    // Positions: 0 = last cell before the face line, 1 = the one before it,
    // 2 = first cell after it, 3 = the one after that.
    if (ox < 2) air.blockU(by * (air.cols + 1) + bx, y & 3, ox === 0 ? 2 : 3, on);
    else air.blockU(by * (air.cols + 1) + bx + 1, y & 3, ox === AIR_CELL - 1 ? 0 : 1, on);
    if (oy < 2) air.blockV(by * air.cols + bx, x & 3, oy === 0 ? 2 : 3, on);
    else air.blockV((by + 1) * air.cols + bx, x & 3, oy === AIR_CELL - 1 ? 0 : 1, on);
  }

  /** Rebuild both face masks from the grid: for paths that wrote kind[]
   * in bulk (snapshot loads, stamp pastes, scene loads). */
  rebuildAirSeals() {
    this.air.clearSeals();
    const w = this.width;
    for (let i = 0, n = this.kind.length; i < n; i++) {
      const k = this.kind[i];
      if (phase[k] === 'solid' && k !== M.grate) this.airBlock(i % w, (i / w) | 0, true);
    }
  }

  set(i: number, type: Material, temp = materials[type].temperature, tone?: number) {
    const old = this.kind[i];
    const block = this.air.map[i];
    // A grate mesh is open work: wind and pressure waves cross it freely, so
    // it never shades the Air block nor its faces, even though it is a solid
    // on the grid.
    const sealedOld = phase[old] === 'solid' && old !== M.grate;
    const sealedNew = phase[type] === 'solid' && type !== M.grate;
    if (sealedOld !== sealedNew) {
      this.air.solid[block] += sealedNew ? 1 : -1;
      this.airBlock(i % this.width, (i / this.width) | 0, sealedNew);
    }
    // Keep the gravity field's bookkeeping in step with every stroke.
    if (old === M.gravWall) { this.gravity.wallCount--; this.gravity.shieldDirty = true; }
    else if (old === M.gravPump && this.content[i]) this.gravity.pumpCount--;
    if (old === M.gravityBomb && this.content[i]) this.gravity.pumpCount--;
    if (type === M.gravWall) { this.gravity.wallCount++; this.gravity.shieldDirty = true; }
    if (old === M.battery) this.batteryCount--;
    if (type === M.battery) this.batteryCount++;
    this.count += Number(type !== 0) - Number(old !== 0);
    this.kind[i] = type;
    this.temp[i] = clampTemperature(temp);
    this.shade[i] = tone ?? Math.floor(this.random() * 256);
    this.life[i] = 0;
    if (type === M.fire) this.life[i] = 18 + this.random() * 30;
    if (type === M.plasma) this.life[i] = 120 + this.random() * 50;
    if (type === M.smoke) this.life[i] = 110 + this.random() * 130;
    if (type === M.spark) this.life[i] = 15 + this.random() * 20;
    // The sub-zero flame carries TPT's own born span, 50 to 199 steps.
    if (type === M.calmFlame) this.life[i] = 50 + this.random() * 150;
    // The singularity is born hungry: TPT's own span, 60 to 109 steps.
    if (type === M.sing) this.life[i] = 60 + Math.floor(this.random() * 50);
    // The warper dies of its own clock: TPT's between, 70 to 164 steps.
    if (type === M.warp) this.life[i] = 70 + Math.floor(this.random() * 95);
    // The fuse powder is born with its counter at fifty, and it does not
    // run on its own — the rule spends it by hand, like the source.
    if (type === M.fsep) this.life[i] = 50;
    // The liquid crystal is born dark: the state machine paints the shade
    // from the charge every step, so the first frame is not a random grey.
    if (type === M.lcrv) this.shade[i] = 8;
    // The ignition cord is born with its three, as the source's
    // DefaultProperties says, and they wait for a flame to spend them.
    if (type === M.ignt) this.life[i] = 3;
    this.fall[i] = 0;
    this.drift[i] = this.residual[i] = this.residualY[i] = 0;
    this.meltProduct[i] = 0;
    this.chargeUntil[i] = 0;
    this.pulseFrom[i] = 0;
    this.content[i] = 0;
    // The virus is born with its death counter at two hundred and fifty,
    // the source's DefaultProperties.tmp4, spent one step in eight by the
    // rule. Form changes carry the counter through in the rule itself.
    if (type === M.virs || type === M.vrss || type === M.vrsg) this.meltProduct[i] = 250;
    // The dispenser, the drain and both pumps are laboratory fixtures:
    // painted by hand they work straight away (TPT's PUMP and GPMP start
    // with life 10), and only nSilicon ever shuts them down.
    if (type === M.cloner || type === M.drain || type === M.pump || type === M.gravPump) this.content[i] = 1;
    if (type === M.gravPump) this.gravity.pumpCount++;
    // Freezing powder carries enough cold for about eight cells of water.
    if (type === M.freezePowder) this.content[i] = 8;
    // A filter latches the band of the temperature it was made at.
    if (type === M.filter) this.content[i] = filterBands(this.temp[i]);
    this.latent[i] = 0;
    // The TRON is painted as a head: a random heading in meltProduct, the
    // source's tail length of four in latent, and its five-step birth
    // counter — the create's own numbers.
    if (type === M.tron) {
      this.content[i] = 1;
      this.meltProduct[i] = Math.floor(this.random() * 4);
      this.latent[i] = 4;
      this.life[i] = 5;
    }
    // The proton is born with its fuel of 680 and the create's heading:
    // two units of speed at a random angle, carried in drift and fall.
    if (type === M.prot) {
      this.life[i] = 680;
      const a = this.random() * Math.PI * 2;
      this.drift[i] = 2 * Math.cos(a);
      this.fall[i] = 2 * Math.sin(a);
    }
    // The base is born at the source's DefaultProperties.life: seventy-six
    // parts in a hundred, and the concentration is the life.
    if (type === M.base) this.life[i] = 76;
    // Acid and caustic are born with the source's 75 parts of dissolving
    // budget, so a base next to a fresh pool reads the same life whichever
    // of them the sweep reaches first.
    if (type === M.acid || type === M.caustic) this.life[i] = 75;
    this.previousPressure[i] = this.air.pressure[this.air.map[i]];
    this.updated[i] = this.tick;
    // Paint stays on a particle that changes state, but not on emptiness.
    if (!type) this.decor[i] = 0;
  }

  /**
   * The particle at i becomes `type` (TPT's part_change_type), as opposed to
   * set(), which creates a fresh particle. Turning into vacuum erases.
   */
  changeType(i: number, type: Material, temp: number) {
    if (!type) { this.set(i, M.empty); return; }
    // The particle keeps its look and, between moving phases, its momentum:
    // a flying drop that flashes to steam flies on.
    const moving = phase[type] !== 'solid' && phase[this.kind[i]] !== 'solid';
    const drift = this.drift[i], fall = this.fall[i], rx = this.residual[i], ry = this.residualY[i];
    this.set(i, type, temp, this.shade[i]);
    if (moving) {
      this.drift[i] = drift; this.fall[i] = fall;
      this.residual[i] = rx; this.residualY[i] = ry;
    }
  }

  /**
   * Room for a byproduct (vapour, gas, a crystal tip) right above i when no
   * neighbour is empty: the first empty cell up the loose column over i,
   * within `reach`. Only liquid and gas can be pushed aside; a solid, a
   * powder bed or the top of the world closes the column, and -1 means the
   * vessel is truly full. Pure lookup; openRoomAbove makes the room.
   */
  roomAbove(i: number, reach = 48) {
    const w = this.width;
    for (let top = i - w, n = 0; top >= 0 && n < reach; top -= w, n++) {
      const k = this.kind[top];
      if (!k) return top;
      if (phase[k] !== 'liquid' && phase[k] !== 'gas') return -1;
    }
    return -1;
  }

  /** Shift the column between i and the empty cell `top` up by one, like a
   * rising bubble, and return the freed cell right above i. */
  openRoomAbove(i: number, top: number) {
    const w = this.width;
    for (let c = top; c < i - w; c += w) this.swap(c, c + w);
    return i - w;
  }

  // The air block that the open side of solid cell i towards its neighbour
  // j opens into. The face masks count a solid in the inner two rows (or
  // columns) of a block as lying on the block face it is nearest to, so the
  // vacuum on the far side of such a cell is, for the air, already across
  // that face: in the next block. Matching that keeps the coupling the same
  // wherever a slab lies on the 4×4 grid.
  private openAir(i: number, j: number) {
    // Only solids lie on faces; a grain or a drop opens into its own block.
    const k = this.kind[i];
    if (phase[k] !== 'solid' || k === M.grate) return this.air.map[j];
    const w = this.width, x = i % w, y = (i / w) | 0;
    const ox = x % AIR_CELL, oy = y % AIR_CELL;
    if (j === i - w && oy === 1 && y >= 2) return this.air.map[i - 2 * w];
    if (j === i + w && oy === 2 && y + 2 < this.height) return this.air.map[i + 2 * w];
    if (j === i - 1 && ox === 1 && x >= 2) return this.air.map[i - 2];
    if (j === i + 1 && ox === 2 && x + 2 < w) return this.air.map[i + 2];
    return this.air.map[j];
  }

  // The distinct air blocks cell i touches through open faces (vacuum,
  // fluids, the grate's mesh), into blockScratch; returns how many. A solid
  // instrument works the air through them, so a pump packed into a block of
  // its own still reaches the room.
  private openBlocks(i: number) {
    let n = 0;
    for (let side = 0; side < 4; side++) {
      const j = this.neighbour(i, side);
      if (j < 0) continue;
      const k = this.kind[j];
      if (phase[k] === 'solid' && k !== M.grate) continue;
      const b = this.openAir(i, j);
      let seen = false;
      for (let m = 0; m < n; m++) if (this.blockScratch[m] === b) { seen = true; break; }
      if (!seen) this.blockScratch[n++] = b;
    }
    return n;
  }

  /** No weight here: gravity is off, or the cell sits in a sealed cage. */
  weightlessAt(i: number) {
    return this.weightless || this.gravity.zeroG[i] === 1;
  }

  neighbour(i: number, side: number) {
    return this.nbrTable[(i << 2) + side];
  }

  // A one-cell glass lid with open space above it bursts when the resting
  // liquid under it pushes up with more than the shock threshold: the ceiling
  // of a pressure chamber fed by a taller column. Walls and floors never burst
  // from a head, and a thicker lid is held by the glass above it.
  private liftsLid(i: number, y: number) {
    const below = i + this.width;
    if (y === 0 || below >= this.kind.length) return false;
    const over = this.kind[i - this.width];
    return (!over || phase[over] === 'gas') && phase[this.kind[below]] === 'liquid' &&
      this.fall[below] < 1 && this.columnLoad[below] > .42;
  }

  pressureAt(i: number) {
    return this.air.pressure[this.air.map[i]] + (this.kind[i] && phase[this.kind[i]] !== 'gas' ? this.columnLoad[i] : 0);
  }

  capacityAt(i: number) {
    const k = this.kind[i];
    return capacity[k] + (porous(k) ? this.content[i] * capacity[M.water] : 0);
  }

  private conductivityAt(i: number) {
    // The heat switch conducts only when it is on: TPT's IsHeatInsulator
    // lists a life that is not 10 among the insulators, and Pyre's off
    // state is content 0 — the switch is a perfect insulator until the
    // krzem turns it on.
    if (this.kind[i] === M.hswc && this.content[i] !== 1) return 0;
    // TPT scales gel's heat conduction by its temperature (gel_scale =
    // tmp * 2.55, rolled over 250): a cold gel insulates, a warm one conducts.
    // The roll caps at 1 and floors at 0 — a rate outside [0, 1] would
    // overshoot the neighbour (or diverge away from it) out of range.
    return this.kind[i] === M.gel
      ? (.04 + this.content[i] * .026) * Math.max(0, Math.min(1, this.temp[i] * 2.55 / 250))
      : conduct[this.kind[i]];
  }

  /** TPT's liquid convection: swap heat with the same medium down-gravity. */
  private convect(i: number, x: number, y: number, a: number) {
    const ox = Math.max(-1, Math.min(1, Math.round(this.gravity.gx[a] + x) - x));
    const oy = Math.max(-1, Math.min(1, Math.round(this.gravity.gy[a] + y) - y));
    if (!ox && !oy) return;
    const nx = x + ox, ny = y + oy;
    if (nx < 0 || ny < 0 || nx >= this.width || ny >= this.height) return;
    const j = ny * this.width + nx;
    if (this.kind[j] !== this.kind[i] || this.temp[i] <= this.temp[j]) return;
    const hot = this.temp[i];
    this.temp[i] = this.temp[j];
    this.temp[j] = hot;
  }

  // PT's ParticleCreate: a spawner shoves its new particle in even when the
  // cell is taken — the holder is pushed out of the way, if it can move at
  // all. Walls (frames) and anchored solids stop the spawner instead; that is
  // PT's rule too, where static particles cannot be dispersed.
  // Returns the freed cell, or -1 when nothing gives way.
  private displace(i: number): number {
    const held = this.kind[i];
    if (held === M.frame || (held && phase[held] === 'solid')) return -1;
    if (!held) return i;
    const w = this.width, h = this.height, size = w * h;
    if (this.pushQueue.length !== size) { this.pushQueue = new Int32Array(size); this.pushPrev = new Int32Array(size); }
    const q = this.pushQueue, prev = this.pushPrev;
    // The way out is searched breadth-first through everything that can give
    // way, just like PT scatters particles until the intruder fits. Frame
    // cells and anchored solids dam the wave up.
    prev.fill(-1);
    let head = 0, tail = 0, found = -1, visited = 0;
    q[tail++] = i; prev[i] = i;
    while (head < tail && found < 0 && visited < 1024) {
      const c = q[head++]; visited++;
      const cx = c % w, cy = (c / w) | 0;
      for (let dy = -1; dy <= 1 && found < 0; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const nx = cx + dx, ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const n = nx + ny * w;
          if (prev[n] >= 0) continue;
          const k = this.kind[n];
          if (k === M.frame || (k && phase[k] === 'solid')) continue;
          prev[n] = c;
          if (!k) { found = n; break; }
          q[tail++] = n;
        }
      }
    }
    if (found < 0) return -1;
    // Shift the whole chain one step outwards, farthest pair first: the
    // newborn's neighbour gives way to its neighbour, and so on to the hole.
    let c = found, p = prev[c];
    while (c !== i) { this.swap(p, c); c = p; p = prev[c]; }
    return i;
  }

  private swap(i: number, j: number) {
    // Solids never move. All particle-local properties travel together.
    const k = this.kind[i], t = this.temp[i], s = this.shade[i], l = this.life[i], f = this.fall[i];
    this.kind[i] = this.kind[j]; this.kind[j] = k;
    this.temp[i] = this.temp[j]; this.temp[j] = t;
    this.shade[i] = this.shade[j]; this.shade[j] = s;
    this.life[i] = this.life[j]; this.life[j] = l;
    this.fall[i] = this.fall[j]; this.fall[j] = f;
    const vx = this.drift[i], remainder = this.residual[i], remainderY = this.residualY[i];
    this.drift[i] = this.drift[j]; this.drift[j] = vx;
    this.residual[i] = this.residual[j]; this.residual[j] = remainder;
    this.residualY[i] = this.residualY[j]; this.residualY[j] = remainderY;
    const product = this.meltProduct[i], charge = this.chargeUntil[i];
    this.meltProduct[i] = this.meltProduct[j]; this.meltProduct[j] = product;
    this.chargeUntil[i] = this.chargeUntil[j]; this.chargeUntil[j] = charge;
    const content = this.content[i], latent = this.latent[i];
    this.content[i] = this.content[j]; this.content[j] = content;
    this.latent[i] = this.latent[j]; this.latent[j] = latent;
    const decor = this.decor[i], from = this.pulseFrom[i];
    this.decor[i] = this.decor[j]; this.decor[j] = decor;
    this.pulseFrom[i] = this.pulseFrom[j]; this.pulseFrom[j] = from;
    this.updated[i] = this.updated[j] = this.tick;
  }

  private canMove(i: number, j: number, dy: number) {
    const other = this.kind[j];
    if (!other) return true;
    if (phase[other] === 'solid' || !dy) return false;
    // The gel veto stops every mover dead; the sawdust bed only powders fail
    // to cross, exactly like the SAWD and GEL rows of Powder Toy's can_move.
    if (NO_DISPLACE[other]) return false;
    if (NO_POWDER_DISPLACE[other] && phase[this.kind[i]] === 'powder') return false;
    // Antipowder weighs less than nothing: it falls up through whatever
    // lies above it, the lightest gas too, as TPT's ANAR does.
    const mine = this.kind[i] === M.antiPowder ? -density[M.antiPowder] : density[this.kind[i]];
    const theirs = other === M.antiPowder ? -density[M.antiPowder] : density[other];
    return dy * (mine - theirs) > 0;
  }

  // A resting or falling liquid or gas soaks straight through a grate filter
  // of any thickness, like TPT's liquid-and-gas wall: it hops over the run of
  // grate cells in the step direction into the first cell beyond, while the
  // grate itself never budges. Powders are sieved out.
  private grateJump(i: number, sx: number, sy: number, sideways: boolean) {
    const state = phase[this.kind[i]];
    if (state !== 'liquid' && state !== 'gas') return false;
    const w = this.width, h = this.height;
    let j = i;
    for (;;) {
      const x = j % w + sx, y = ((j / w) | 0) + sy;
      if (x < 0 || x >= w || y < 0 || y >= h) return false;
      j = y * w + x;
      if (this.kind[j] !== M.grate) break;
    }
    // The sieve works both ways: a fluid never trades places with a grain on
    // the far side of the mesh, or the grain would slip through.
    if (sideways ? !this.kind[j] : phase[this.kind[j]] !== 'powder' && this.canMove(i, j, sy) && !this.holdsKindled(j)) {
      this.swap(i, j);
      return true;
    }
    return false;
  }

  // Does particle i, falling at `speed`, splash into a liquid of kind `hit`?
  // A gel surface never splashes: nothing displaces it, not even itself.
  private splashes(i: number, hit: number, speed: number) {
    return phase[this.kind[i]] !== 'gas' && phase[hit] === 'liquid' && !noDisplace.has(hit) &&
      this.fall[i] > .5 && speed > 1.85;
  }

  // A heavy drop or grain slamming into the liquid at `hit` throws the
  // exposed surface cells on either side up and outwards, in proportion to
  // its speed, and keeps only a little of its own fall.
  private splash(i: number, hit: number, speed: number) {
    const w = this.width, hx = hit % w;
    for (let side = -1; side <= 1; side += 2) {
      if (hx + side < 0 || hx + side >= w) continue;
      const surface = hit + side;
      if (phase[this.kind[surface]] === 'liquid' && surface >= w && !this.kind[surface - w]) {
        this.fall[surface] = clampSpeed(-speed * .58);
        this.drift[surface] = clampSpeed(this.drift[surface] + side * speed * .26);
      }
    }
    this.fall[i] = .2;
  }

  private move(i: number, x: number, y: number) {
    const type = this.kind[i];
    const state = phase[type];
    if (state === 'solid') return;
    const w = this.width;
    const a = this.air.map[i];
    const { cols, rows, pressure, solid, sealU, sealV } = this.air;
    const ax = a % cols, ay = (a / cols) | 0;
    // Velocities live on the MAC faces at a block's right and bottom edge, so
    // average both sides of the block. The right and bottom columns of blocks
    // feel the gust through their inner face too.
    const windX = .5 * (this.air.u[a] + (ax > 0 ? this.air.u[a - 1] : this.air.u[a]));
    const { v: airV, lift } = this.air;
    const windY = .5 * (airV[a] + lift[a] + (ay > 0 ? airV[a - cols] + lift[a - cols] : airV[a] + lift[a]));
    // A neighbour block packed with solids (solid >= 12), or a face sealed by
    // a wall running along it, is a wall: reflect this block's own pressure
    // instead of reading through, so a shock wave never leaks into the sealed
    // chamber behind it. A face only transmits when both blocks are open and
    // the face line itself is clear — exactly like the openness in Air.face.
    const open = solid[a] < 12;
    const faceU = ay * (cols + 1) + ax;
    const faceV = ay * cols + ax;
    const left = open && ax > 0 && solid[a - 1] < 12 && !sealU[faceU] ? pressure[a - 1] : pressure[a];
    const right = open && ax + 1 < cols && solid[a + 1] < 12 && !sealU[faceU + 1] ? pressure[a + 1] : pressure[a];
    const up = open && ay > 0 && solid[a - cols] < 12 && !sealV[faceV] ? pressure[a - cols] : pressure[a];
    const down = open && ay + 1 < rows && solid[a + cols] < 12 && !sealV[faceV + cols] ? pressure[a + cols] : pressure[a];
    // -∇p kicks every free particle against the gradient, lighter first.
    const kick = .45 / Math.max(.5, density[type]);
    const gradX = (right - left) * .5 * kick;
    const gradY = (down - up) * .5 * kick;
    const gas = state === 'gas';
    // A spark is an ember on a ballistic arc (TPT EMBR): it keeps most of its
    // launch speed and sinks slowly, instead of rising like a hot gas.
    const ember = type === M.spark;
    // Inside a sealed gravWall cage there is no Earth weight and no buoyancy
    // at all, and the screened pump field pushes on every free particle —
    // powder, liquid and gas alike.
    const weightless = this.weightless || this.gravity.zeroG[i] === 1;
    // Antipowder answers the air and the gravity field backwards (TPT ANAR:
    // advection −0.7, Newtonian gravity −1): it drifts against the wind and
    // is pushed away from a well.
    const anti = type === M.antiPowder ? -1 : 1;
    const fieldX = this.gravity.gx[a] * anti;
    const fieldY = this.gravity.gy[a] * anti;
    // Radial gravity, TPT's GRAV_RADIAL, or custom gravity, TPT's
    // GRAV_CUSTOM: the field is a direction — towards the world's centre
    // (its GetGravityField's XCNTR/YCNTR) for radial, the set vector for
    // custom — so this step's "down" is a unit vector instead of the cell
    // below. Weight, ember fall and gas buoyancy project onto it; the
    // vertical-only machinery — column load, liquid levels — stands down
    // while it rules. In the default mode the projection is the identity
    // (fxn 0, fyn 1) and every term below is bit-for-bit what it always was.
    let fxn = 0, fyn = 1;
    if (this.radial) {
      const cdx = w * .5 - x, cdy = this.height * .5 - y;
      const dist = Math.hypot(cdx, cdy);
      if (dist > .01) { fxn = cdx / dist; fyn = cdy / dist; }
      else { fxn = 0; fyn = 0; }
    } else if (this.tilted) {
      // TPT's raw pair, normalised to a direction; a zero vector holds
      // everything weightless while the air still carries it.
      const d = Math.hypot(this.customX, this.customY);
      if (d > 1e-9) { fxn = this.customX / d; fyn = this.customY / d; }
      else { fxn = 0; fyn = 0; }
    }
    // The settling axis: the dominant cell step of the field the particle
    // falls along. Powders and liquids fall with it, antipowder against it,
    // and a gas floats out when it is lighter than the air (or submerged)
    // and sinks when it is heavier. At the exact centre of a radial field,
    // on a zero custom vector, in a zeroG cage, or in the default mode this
    // stays 0/0 and the velocity rule below takes over exactly as it always
    // did.
    let sgx = 0, sgy = 0, sSink = 1;
    if (this.tilted && !weightless && (fxn || fyn)) {
      let s = anti;
      if (gas) {
        const l = density[type] * 273 / Math.max(40, this.temp[i] + 273);
        s = (l < 1 || (y > 0 && phase[this.kind[i - w]] === 'liquid')) ? -1 : 1;
      }
      // The density rule reads a move as sinking (+1) when it runs with the
      // particle's own gravity and rising (−1) against it: everything falling
      // in towards the centre sinks, a light gas floating out of it rises.
      sSink = gas ? s : 1;
      if (Math.abs(fxn) >= Math.abs(fyn)) sgx = Math.sign(fxn) * s;
      else sgy = Math.sign(fyn) * s;
    }
    let dir = this.random() < .5 ? -1 : 1;
    if (Math.abs(windX) > .13 && this.random() < Math.min(.96, Math.abs(windX))) dir = Math.sign(windX);
    const mobile = state !== 'liquid' || this.random() <= liquidMobility(type, this.content[i]);
    // Exposed: the face it would rest on is open (below it for antipowder).
    // Under radial gravity the resting face is the one away from the
    // settling axis — the side the wind and the drag read.
    let restFace = -1;
    if (this.tilted && (sgx || sgy)) {
      const ex = x - sgx, ey = y - sgy;
      if (ex >= 0 && ex < w && ey >= 0 && ey < this.height) restFace = ey * w + ex;
    }
    const exposed = gas || (restFace >= 0 ? !this.kind[restFace]
      : anti > 0 ? y > 0 && !this.kind[i - w] : y + 1 < this.height && !this.kind[i + w]);
    // Air drags the particle, pressure pushes against its gradient. Both
    // velocity components persist across ticks until something absorbs them.
    this.drift[i] = clampSpeed(this.drift[i] * (ember ? .9 : exposed ? .87 : .55) +
      windX * anti * (gas ? .38 : exposed ? .13 : .025) - gradX + fieldX);
    if (ember) {
      const grav = weightless ? 0 : .07;
      this.fall[i] = clampSpeed(this.fall[i] * .9 + grav * fyn + windY * .38 - gradY + fieldY);
      if (fxn) this.drift[i] = clampSpeed(this.drift[i] + grav * fxn);
    } else if (gas) {
      const submerged = y > 0 && phase[this.kind[i - w]] === 'liquid';
      // Ideal gas: warm gas is lighter than the same gas cold, so the density
      // table alone steers the sky — hydrogen shoots up fastest, fog hangs
      // low, and CO₂ pools on the floor until a fire lifts it.
      const light = density[type] * 273 / Math.max(40, this.temp[i] + 273);
      const buoyancy = weightless ? 0 : submerged ? -.65 : Math.max(-1.15, Math.min(1.15, 1.25 * (light - 1)));
      // The wind and buoyancy set where its vertical speed heads; a push
      // past that (a force beam, a blast) fades by 40% a step instead of
      // vanishing at once.
      const target = windY + buoyancy * fyn - gradY + fieldY;
      this.fall[i] = clampSpeed(target + (this.fall[i] - target) * .6);
      // Radial: a light gas heads away from the centre at the speed the
      // vertical buoyancy would give it — .13 a step is exactly the drift
      // damping that balances the projection.
      if (fxn) this.drift[i] = clampSpeed(this.drift[i] + buoyancy * fxn * .13);
      // Diffusion, TPT's per-element coefficient: every step the gas takes a
      // uniform kick of ±d on the sideways axis — the source kicks vx and vy
      // alike, but here buoyancy and the wind own the vertical and a resting
      // gas banks no vertical residual, so the kick that moves it is the
      // horizontal one. Steam wanders into every corner of a sealed room,
      // oxygen bleeds through the whole chamber, and smoke or fire, whose
      // coefficient is 0, holds its shape on wind and buoyancy alone.
      const d = diffusion[type];
      if (d) this.drift[i] = clampSpeed(this.drift[i] + d * (2 * this.random() - 1));
    } else if (mobile) {
      const lift = exposed ? anti * windY * .52 / Math.max(1, density[type]) : 0;
      // Antipowder weighs less than nothing: it "falls" towards the ceiling.
      const weight = weightless ? 0 : type === M.antiPowder ? -.32 : .32;
      // Under weight the speed limit stands in for air drag; weightless, the
      // air damps vertical motion just like horizontal, or a grain caught in
      // a stabiliser well would swing through it for ever.
      const carried = weightless ? this.fall[i] * (exposed ? .87 : .55) : this.fall[i];
      this.fall[i] = clampSpeed(carried + weight * fyn + lift - gradY + fieldY);
      // Radial: weight aims at the centre too — powders stream in along the
      // field and antipowder, weighing less than nothing, streams out.
      if (fxn) this.drift[i] = clampSpeed(this.drift[i] + weight * fxn);
    }
    // Only gases sprinting with real momentum leave the buoyant drift phase.
    const flies = !gas || ember || this.drift[i] * this.drift[i] + this.fall[i] * this.fall[i] > 1.6 * 1.6;
    // Sub-pixel travel is banked in `residual`/`residualY` until a full cell
    // is crossed. A resting stack keeps its banked push for the gust case.
    this.residual[i] += this.drift[i];
    const ix0 = Math.trunc(this.residual[i]);
    const belowEmpty = y + 1 < this.height && !this.kind[i + w];
    // A weightless gas nudged by a weak pump field has no buoyancy to make it
    // "fly", so it banks its slow climb through the open cell ahead too.
    if (mobile && (flies && (this.fall[i] < 0 || ix0 !== 0 || belowEmpty) ||
        gas && (flies || weightless && this.fall[i] !== 0 &&
          (this.fall[i] < 0 ? y > 0 && !this.kind[i - w] : belowEmpty)))) {
      this.residualY[i] += this.fall[i];
    }
    const ix = Math.trunc(this.residual[i]);
    const iy = mobile ? Math.trunc(this.residualY[i]) : 0;
    const steps = Math.max(Math.abs(ix), Math.abs(iy));
    let flew = false;
    if (steps >= 1) {
      // Walk the 2D segment cell by cell (Bresenham). Every intermediate cell
      // is inspected, so nothing ever tunnels through a one-cell barrier.
      const sx = Math.sign(ix), sy = Math.sign(iy);
      const ox = x, oy = y;
      for (let s = 1; s <= steps; s++) {
        const nx = ox + Math.round(ix * s / steps);
        const ny = oy + Math.round(iy * s / steps);
        if (nx === x && ny === y) continue;
        if (nx < 0 || nx >= w || ny < 0 || ny >= this.height) {
          // A passage to a linked neighbour takes the particle across.
          const pass = this.passage(nx, ny);
          if (pass !== -1) { this.depart(i, pass, ny); return; }
          // An open edge lets the particle leave the chamber for good.
          if (this.voidEdges) { this.set(i, M.empty); return; }
          if (nx < 0 || nx >= w) this.drift[i] = this.residual[i] = 0;
          else this.fall[i] = this.residualY[i] = 0;
          break;
        }
        const movingX = nx !== x, movingY = ny !== y;
        // Two solid side cells seal the diagonal corner; never cut through.
        if (movingX && movingY &&
            phase[this.kind[y * w + nx]] === 'solid' && phase[this.kind[ny * w + x]] === 'solid') break;
        const next = ny * w + nx;
        const other = this.kind[next];
        if (!other) {
          if (movingX) this.residual[i] -= sx;
          if (movingY) this.residualY[i] -= sy;
          const b = this.air.map[next];
          this.air.blow(b, this.drift[i] * .004, this.fall[i] * .004, 4);
          this.swap(i, next);
          i = next; x = nx; y = ny;
          flew = true;
          continue;
        }
        // A fluid with real momentum drinks through the mesh mid-flight.
        if (other === M.grate && (state === 'liquid' || gas) &&
            this.grateJump(i, Math.sign(nx - x), Math.sign(ny - y), movingX && !movingY)) {
          flew = true;
          break;
        }
        // Collision with a blocked cell.
        const speed = Math.sqrt(this.drift[i] * this.drift[i] + this.fall[i] * this.fall[i]);
        // A grain or drop hurled faster than 5 cells a step shreds the wood it
        // hits into sawdust (TPT: WOOD → SAWD). Pyre's speed limit lets a long
        // fall reach that too, so only the sideways and upward part counts.
        if (other === M.wood && !gas && this.drift[i] * this.drift[i] + Math.min(0, this.fall[i]) ** 2 > 25)
          this.changeType(next, M.sawdust, this.temp[next]);
        const loose = phase[other] === 'powder' || phase[other] === 'liquid';
        let absorbed = false;
        if (movingY && this.splashes(i, other, speed)) {
          this.splash(i, next, speed);
          absorbed = true;
        } else {
          // Inelastic hit: a loose grain or drop takes a fraction of the momentum.
          if (loose && speed > 1) {
            this.fall[next] = clampSpeed(this.fall[next] + this.fall[i] * .35);
            this.drift[next] = clampSpeed(this.drift[next] + this.drift[i] * .35);
          }
          // A possible density swap continues the step in the contact phase.
          absorbed = movingY && !this.canMove(i, next, sy);
          if (absorbed) this.fall[i] = 0;
        }
        if (movingX) this.drift[i] = this.residual[i] = 0;
        if (movingY && absorbed) this.residualY[i] = 0;
        break;
      }
    }
    if (gas && (x + dir < 0 || x + dir >= w)) {
      const pass = this.passage(x + dir, y);
      if (pass !== -1 && this.random() < .34) { this.depart(i, pass, y); return; }
    }
    if (gas && !ember && this.random() < .34 && x + dir >= 0 && x + dir < w) {
      if (!this.kind[i + dir]) {
        this.swap(i, i + dir);
        return;
      }
      if (this.grateJump(i, dir, 0, true)) return;
    }
    // An ember travels on its own velocity alone; it never slides or settles.
    if (!mobile || ember) return;
    // Still airborne: the banked velocity owns the next flight pass, so the
    // contact phase (and its sideways slide) must not touch a moving particle.
    // Under radial gravity the cell that matters is the one the settling
    // axis points at; in the default mode it is the one the velocity does.
    let rest = -1;
    if (this.tilted && (sgx || sgy)) {
      const rx = x + sgx, ry = y + sgy;
      if (rx >= 0 && rx < w && ry >= 0 && ry < this.height) rest = ry * w + rx;
    } else {
      rest = this.fall[i] < 0 ? (y > 0 ? i - w : -1) : (y + 1 < this.height ? i + w : -1);
    }
    if (flew && (rest < 0 || !this.kind[rest])) return;
    // Weightless settling: with no column weight behind it, a particle that
    // drifts slower than one cell per tick rides its banked residual alone.
    // The gravity-driven slide below would otherwise drag it cell by cell
    // down to the floor even with zero velocity.
    if (weightless && Math.abs(this.fall[i]) < 1) return;
    // A custom vector of zero holds everything weightless while the air
    // still carries it: a slow particle has no field to settle along and
    // simply stays, exactly as the weightless chamber keeps its grain.
    if (this.tilted && !(fxn || fyn) && Math.abs(this.fall[i]) < 1) return;
    // Contact phase: density swaps, buoyancy and spreading. The flight above
    // already consumed the empty-space travel, so multi-cell jumps stay at 1
    // once the free-flight pass has run. The step runs along the settling
    // axis under radial gravity and straight down (or up, for a rising
    // particle) in the default mode.
    let dx = 0;
    let dy = this.fall[i] < 0 ? -1 : 1;
    if (this.tilted && (sgx || sgy)) { dx = sgx; dy = sgy; }
    // Under radial gravity "down" is the settling axis, so the density rule
    // asks whether the move sinks or rises in that frame; in the default
    // mode it reads the grid step exactly as it always did.
    const sink = this.tilted && (sgx || sgy) ? sSink : dy;
    const nextX = x + dx;
    const nextY = y + dy;
    if (this.voidEdges && (nextY < 0 || nextY >= this.height || nextX < 0 || nextX >= w)) { this.set(i, M.empty); return; }
    if (nextY >= 0 && nextY < this.height && nextX >= 0 && nextX < w) {
      const below = i + dy * w + dx;
      const belowKind = this.kind[below];
      // Landing straight on a liquid surface (no free-flight step this tick)
      // splashes just like a hit in flight.
      if (dy === 1 && belowKind) {
        const speed = Math.sqrt(this.drift[i] * this.drift[i] + this.fall[i] * this.fall[i]);
        if (this.splashes(i, belowKind, speed)) {
          this.splash(i, below, speed);
          this.residualY[i] = 0;
        }
      }
      // Resting on mesh, a fluid keeps sinking (or a bubble keeps rising)
      // straight through the grate into the space below. Only a vertical
      // settle reads the mesh; a sideways one walks past it.
      if (belowKind === M.grate && dy !== 0 && this.grateJump(i, 0, dy, false)) return;
      // Empty-space travel past this cell already happened in free flight.
      // A cell waiting for its queued flame is not anyone's to swap away.
      if (this.canMove(i, below, sink) && !this.holdsKindled(below) && (!flew || belowKind)) {
        const distance = gas || flew || this.tilted ? 1 : Math.max(1, Math.floor(Math.abs(this.fall[i])));
        let target = below;
        // Only cross empty cells. A density swap must involve direct neighbours.
        if (!this.kind[below]) {
          for (let step = 2; step <= distance && y + dy * step >= 0 && y + dy * step < this.height; step++) {
            const candidate = i + dy * step * w;
            if (this.kind[candidate]) break;
            target = candidate;
          }
        }
        if (!gas && !this.kind[below]) {
          const b = this.air.map[i];
          this.air.nudgeV(b, this.fall[i] * .004, -3, 3);
        }
        this.swap(i, target);
        return;
      }
      // Damp sideways slip in cohesive dry clay and snow banks.
      if ((type === M.clay || type === M.snow) && this.kind[below] === type && this.random() < .62) {
        this.fall[i] = 0;
        return;
      }
      for (const side of [dir, -dir]) {
        // The slide runs perpendicular to the settling axis: sideways under
        // a vertical gravity, up and down under a horizontal one.
        const sx = dy !== 0 ? side : 0;
        const sy = dy !== 0 ? 0 : side;
        const nx = x + sx, ny = y + dy + sy;
        if (nx < 0 || nx >= w || ny < 0 || ny >= this.height) {
          // A heap against a passage spills over into the neighbour.
          const pass = this.passage(nx, ny);
          if (pass !== -1) { this.depart(i, pass, ny); return; }
          continue;
        }
        // Two closed faces make an impermeable corner.
        if (phase[this.kind[i + sx + sy * w]] === 'solid' && phase[this.kind[below]] === 'solid') continue;
        const slideCell = below + sx + sy * w;
        if (this.canMove(i, slideCell, sink) && !this.holdsKindled(slideCell)) {
          this.fall[i] = 0;
          this.swap(i, slideCell);
          return;
        }
      }
    }
    this.fall[i] = 0;
    if (state === 'powder' && Math.abs(windX) < 1) return;
    const range = waterLike.has(type) ? 4 : type === M.gel ? 1 + (this.content[i] >> 2) : 1;
    // The spread runs perpendicular to the settling axis: sideways under a
    // vertical gravity, up and down under a horizontal one — which is what
    // rounds a radial ocean into a world-ocean instead of a band at the
    // centre's height.
    const vertical = dy === 0 && dx !== 0;
    for (const side of [dir, -dir]) {
      const sx = vertical ? 0 : side;
      const sy = vertical ? side : 0;
      // A liquid at a passage spreads on into the neighbour's chamber.
      if (vertical ? (y + side < 0 || y + side >= this.height) : (x + side < 0 || x + side >= w)) {
        const pass = this.passage(x + sx, y + sy);
        if (pass !== -1 && state === 'liquid') { this.depart(i, pass, y + sy); return; }
        continue;
      }
      let target = i;
      for (let d = 1; d <= range; d++) {
        const cx = x + sx * d, cy = y + sy * d;
        if (cx < 0 || cx >= w || cy < 0 || cy >= this.height) break;
        const cell = cy * w + cx;
        if (this.kind[cell]) {
          // Spreading along a channel closed by mesh: seep through it instead.
          if (this.kind[cell] === M.grate && (state === 'liquid' || gas) &&
              this.grateJump(i, sx, sy, !vertical)) return;
          break;
        }
        target = cell;
        // The target keeps its place only while the settling side still
        // holds it — a liquid never spreads out over a hole it would fall
        // into. In the default mode that side is straight below, as always.
        if (!this.tilted) {
          if (nextY >= 0 && nextY < this.height && !this.kind[cell + dy * w]) break;
        } else {
          const tx = cx + dx, ty = cy + dy;
          if (tx >= 0 && tx < w && ty >= 0 && ty < this.height && !this.kind[ty * w + tx]) break;
        }
      }
      if (target !== i) {
        this.swap(i, target);
        return;
      }
    }
  }

  private exchange(i: number, j: number) {
    const other = this.kind[j];
    if (!other) return;
    const ci = this.capacityAt(i), cj = this.capacityAt(j);
    // One step may approach the capacity-weighted equilibrium of the pair,
    // but never cross it.
    const gain = Math.min(this.conductivityAt(i), this.conductivityAt(j), (ci * cj) / (ci + cj));
    const diff = (this.temp[i] - this.temp[j]) * gain;
    this.temp[i] -= diff / ci;
    this.temp[j] += diff / cj;
  }

  // A powered platinum or gold electrode splits the neighbouring water cell:
  // the content counter cycles 0→1→2, so exactly two hydrogen cells form for
  // every oxygen cell. Brine gives up its gas into a free neighbour and keeps
  // the salt behind as solid M.salt.
  private electrolysis(i: number) {
    for (let side = 0; side < 4; side++) {
      const j = this.neighbour(i, side);
      if (j < 0) continue;
      const k = this.kind[j];
      if (k !== M.water && k !== M.distilled && k !== M.brine) continue;
      let outlet = j;
      if (k === M.brine) {
        outlet = -1;
        for (let escape = 0; escape < 4; escape++) {
          const gap = this.neighbour(j, escape);
          if (gap >= 0 && !this.kind[gap]) { outlet = gap; break; }
        }
        if (outlet < 0) {
          // Deep in a brine pool the bubble lifts the brine above it.
          const top = this.roomAbove(j);
          if (top < 0) continue;
          outlet = this.openRoomAbove(j, top);
        }
      }
      this.content[i] = (this.content[i] + 1) % 3;
      const gas = this.content[i] === 0 ? M.oxygen : M.hydrogen;
      if (k === M.brine) {
        this.changeType(j, M.salt, this.temp[j]);
        this.set(outlet, gas, this.temp[j]);
      } else this.changeType(j, gas, this.temp[j]);
      const a = this.air.map[outlet];
      this.air.push(a, .15);
      return;
    }
  }

  // Charges cell i with a fresh pulse and keeps chargeMax an upper bound on
  // every charge. This is the only way chargeUntil turns non-zero during a
  // step, so tracking the max here (plus a full resync after bulk loads) means
  // the power-scan gate never misses a live circuit.
  /** TPT's young sensor family — the velocity, life, detector and linear
   *  detector. All four are one-way pulse sources like the temperature and
   *  pressure probes: they sample the neighbourhood — radius two, the
   *  source's tmp2 default — and fire a pulse into the line they feed when
   *  the sample trips. The velocity and life probes compare against their
   *  own temperature, the source's four-degree default, and take the
   *  above/below trim from the doped silicon exactly like their elders; the
   *  velocity probe samples only what is unstuck, and the life probe leaves
   *  metal alone, both as the source says. The two detectors eavesdrop the
   *  first neighbouring type the way the clone latches — Pyre's brush
   *  carries no pulse-encoded values — the detector stands watch at radius
   *  two while the linear one casts eight rays to the edge of the map with
   *  its teacher screened from the sight, because the source's rays run
   *  away from the trigger that woke them. */
  private senseProbe(i: number, type: Material) {
    const W = this.width, H = this.height, x = i % W, y = (i - x) / W;
    if (type === M.dtec || type === M.ldtc) {
      if (!this.meltProduct[i]) {
        for (let dy = -1; dy <= 1 && !this.meltProduct[i]; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (!dx && !dy) continue;
            const nx = x + dx, ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
            const j = ny * W + nx;
            const k = this.kind[j];
            if (!k || k === M.dtec || k === M.ldtc) continue;
            this.meltProduct[i] = k;
            this.latent[i] = j; // the teacher's cell, screened from the rays
            break;
          }
        }
      }
      const target = this.meltProduct[i];
      if (!target || this.chargeUntil[i] > this.tick) return;
      if (type === M.dtec) {
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            if (!dx && !dy) continue;
            const nx = x + dx, ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
            if (this.kind[ny * W + nx] === target) { this.pulse(i); return; }
          }
        }
        return;
      }
      // The linear detector: eight rays, the first hit wins, the teacher
      // screened — its own cell is behind the detector, not down the line.
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          let nx = x + dx, ny = y + dy;
          while (nx >= 0 && ny >= 0 && nx < W && ny < H) {
            const j = ny * W + nx;
            const k = this.kind[j];
            if (k) {
              if (k === target && j !== this.latent[i]) { this.pulse(i); return; }
              break;
            }
            nx += dx; ny += dy;
          }
        }
      }
      return;
    }
    // The velocity and life probes: the silicon trims the mode, the
    // radius-two neighbourhood is the sample, the probe's own temperature
    // is the bar.
    const gate = this.sensorGate(i, type);
    if (gate >= 0) this.setCluster(i, type, gate === 1 ? 0 : 1);
    const threshold = this.temp[i];
    const above = this.content[i] === 0;
    let fire = false;
    for (let dy = -2; dy <= 2 && !fire; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (!dx && !dy) continue;
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const j = ny * W + nx;
        const k = this.kind[j];
        if (!k || k === type) continue;
        if (type === M.vsns) {
          if (phase[k] === 'solid') continue; // the source samples only the unstuck
          const vm = Math.hypot(this.drift[j], this.fall[j]);
          if (above ? vm > threshold : vm <= threshold) fire = true;
        } else {
          if (k === M.metal) continue; // TYP(r) != PT_METL, as in the source
          if (above ? this.life[j] > threshold : this.life[j] <= threshold) fire = true;
        }
      }
    }
    if (fire && this.chargeUntil[i] <= this.tick) this.pulse(i);
  }

  /** TPT's delay: the relay whose countdown is its own temperature. A live
   *  krzem P within two arms it — the counter takes the probe's degrees,
   *  floored at one exactly as the source floors its temperature — and the
   *  age clock spends it down like any life field. When the count ends, a
   *  live krzem N beside it takes the pulse into the line, in that one
   *  moment the source's oldl == 1 allows; without the taker, the moment
   *  passes. The chain synchronisation between delays was TPT pulse
   *  wiring, and Pyre's wires chain themselves. */
  private delayStep(i: number) {
    if (this.temp[i] < 1) this.temp[i] = 1;
    const W = this.width, H = this.height, x = i % W, y = (i - x) / W;
    if (this.content[i]) {
      if (this.life[i] !== 0) return; // still counting down
      let taker = false;
      for (let dy = -2; dy <= 2 && !taker; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          if (!dx && !dy) continue;
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
          const j = ny * W + nx;
          if (this.kind[j] === M.nSilicon && this.chargeUntil[j] > this.tick) { taker = true; break; }
        }
      }
      this.content[i] = 0; // the moment passes either way
      if (taker) this.pulse(i);
      return;
    }
    if (this.life[i]) return;
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (!dx && !dy) continue;
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const j = ny * W + nx;
        if (this.kind[j] === M.pSilicon && this.chargeUntil[j] > this.tick) {
          this.content[i] = 1;
          this.life[i] = Math.max(1, Math.round(this.temp[i]));
          return;
        }
      }
    }
  }

  /** The fan wall: Pyre's own wall type — TPT has no fans. A wall segment
   *  that knows one way to blow: exactly one open cardinal face, in bounds
   *  and not a sealed solid — the map runs on beyond the edge, so an edge
   *  face never counts. Embedded in the chamber wall it faces the room and
   *  pushes air into it persistently, the force emitter's corridor mechanism
   *  at a constant gentle rate: a steady wind of one and a half down the
   *  corridor and a shove of three hundredths on every loose particle it
   *  passes. In the open field, with nothing to push against, it stays
   *  silent. */
  private fanBlow(i: number) {
    let open = 0, side = -1;
    for (let s = 0; s < 4; s++) {
      const j = this.neighbour(i, s);
      if (j < 0) continue;
      const k = this.kind[j];
      if (!k || phase[k] !== 'solid' || k === M.grate) { open++; side = s; }
    }
    if (open !== 1) return;
    const bx = side === 1 ? 1 : side === 3 ? -1 : 0;
    const by = side === 2 ? 1 : side === 0 ? -1 : 0;
    let c = i;
    for (let d = 1; d <= 14; d++) {
      const j = this.neighbour(c, side);
      if (j < 0) break;
      const k = this.kind[j];
      if (k === M.wall || k === M.gravWall) break;
      if (k && (phase[k] === 'powder' || phase[k] === 'liquid' || phase[k] === 'gas')) {
        this.drift[j] = clampSpeed(this.drift[j] + .03 * bx);
        this.fall[j] = clampSpeed(this.fall[j] + .03 * by);
      }
      const a = this.air.map[j];
      this.air.blow(a, .12 * bx, .12 * by, 1.5);
      c = j;
    }
  }

  private pulse(i: number) {
    this.chargeUntil[i] = this.tick + PULSE_CYCLE;
    if (this.chargeMax < this.chargeUntil[i]) this.chargeMax = this.chargeUntil[i];
  }

  // A pulse entering a lamp through the wall on `fromSide` leaves through the
  // opposite wall, exactly like ARAY in TPT. The brush has no side, so a hand
  // sparked lamp keeps shining to the right.
  private spark(i: number, fromSide = -1) {
    if (this.kind[i] === M.gravPump) {
      // Only the hand spark switches a stabiliser matrix on; a pulse that
      // arrives through the wiring must never disturb a set cluster.
      if (fromSide < 0) this.setPump(i, 1);
      return;
    }
    if (this.kind[i] === M.pump || this.kind[i] === M.cloner || this.kind[i] === M.drain || this.kind[i] === M.piston) {
      // Same etiquette as for the stabilisers: the hand spark closes the
      // pump / dispenser / drain cluster and drives the piston ram out, the
      // wiring never touches its state.
      if (fromSide < 0) this.setCluster(i, this.kind[i], 1);
      return;
    }
    if (this.kind[i] === M.rime) { this.disperseRime(i); return; }
    if (this.kind[i] === M.nobleGas) {
      this.changeType(i, M.plasma, Math.max(this.temp[i], celsius(3500)));
      this.life[i] = 50 + this.random() * 150;
      this.meltProduct[i] = M.nobleGas;
      // The discharge runs on: the fresh plasma relays the pulse to the gas
      // beside it on the next tick, so the whole tube lights, not one cell.
      this.pulse(i);
      // A gentle pop per ionised cell: a discharge front up to two cells wide
      // stays under the glass's shock threshold, so a neon tube survives it.
      const a = this.air.map[i];
      this.air.push(a, .2);
      return;
    }
    // Only the hand spark reaches hydrogen (a pulse through the wiring does
    // not: it is not sparkable), so its combustion is handled right here.
    if (this.kind[i] === M.hydrogen) { this.kindle(i, KINDLE_HYDROGEN); return; }
    if (this.kind[i] === M.gunpowder) { this.kindle(i, KINDLE_DEFLAGRATE); return; }
    if (this.kind[i] === M.fusePowder) { this.lightFuse(i); return; }
    if (this.kind[i] === M.thermite) {
      // Three electric pulses (3 * 320 °C) can lift thermite past its ignition
      // point, so the spark alone lights it.
      this.temp[i] = clampTemperature(this.temp[i] + 320);
      return;
    }
    const live = conducts(this.kind[i], this.temp[i]) ||
      (this.kind[i] === M.switch && this.content[i] === 1);
    if (!live || (this.chargeUntil[i] > this.tick && !this.echoGivesWay(i, fromSide))) return;
    this.pulse(i);
    this.pulseFrom[i] = fromSide + 1;
    pulseLights(this, i);
    // An accepted pulse is what drives the electrodes, never a rejected one.
    // Iron splits water too, now and then (TPT: 3 in 100 a spark frame).
    if (this.kind[i] === M.platinum || this.kind[i] === M.gold || this.kind[i] === M.iron && this.random() < .12) this.electrolysis(i);
    if (this.kind[i] === M.lamp) {
      const x = i % this.width, y = Math.floor(i / this.width);
      const side = fromSide < 0 ? 1 : (fromSide + 2) & 3;
      const out = this.neighbour(i, side);
      if (out >= 0 && this.kind[out] !== M.lamp) {
        const px = x + .5 + (side === 1 ? .501 : side === 3 ? -.501 : 0);
        const py = y + .5 + (side === 2 ? .501 : side === 0 ? -.501 : 0);
        for (const angle of [-.27, 0, .27]) {
          if (side & 1) this.light.emit(px, py, side === 1 ? 1 : -1, angle);
          else this.light.emit(px, py, angle, side === 2 ? 1 : -1);
        }
      }
    }
    // The force emitter fires an invisible corridor along the cardinal the
    // pulse arrived from — exactly like the lamp shines back through its
    // entry wall; the brush has no side, so a hand sparked emitter fires to
    // the right. Warm housings shove every free particle away down the beam,
    // a sub-zero one reverses the corridor into a tractor beam.
    if (this.kind[i] === M.forceEmitter) {
      const side = fromSide < 0 ? 1 : (fromSide + 2) & 3;
      const bx = side === 1 ? 1 : side === 3 ? -1 : 0;
      const by = side === 2 ? 1 : side === 0 ? -1 : 0;
      // The push grows with the housing's heat, °C / 10 a pulse (TPT FRAY).
      const shove = Math.max(-6, Math.min(6, this.temp[i] / 10));
      let c = i;
      for (let d = 1; d <= 14; d++) {
        const j = this.neighbour(c, side);
        if (j < 0) break;
        const k = this.kind[j];
        if (k === M.wall || k === M.gravWall) break;
        if (k && (phase[k] === 'powder' || phase[k] === 'liquid' || phase[k] === 'gas')) {
          this.drift[j] = clampSpeed(this.drift[j] + shove * bx);
          this.fall[j] = clampSpeed(this.fall[j] + shove * by);
        }
        const a = this.air.map[j];
        this.air.blow(a, shove * .2 * bx, shove * .2 * by, 4);
        c = j;
      }
    }
    // Joule heat: the heater turns the pulse into heat, a wire warms a little;
    // an instrument shell's temperature is its setpoint and stays put. A
    // pulse through water, soda or brine leaves no heat (TPT returns sparked
    // water to room temperature), or a battery would boil a lake.
    // A tungsten filament takes a lot of it, up to 3595 K (TPT TUNG), so a
    // powered filament glows.
    const k = this.kind[i];
    if (!heatInert[k] && k !== M.water && k !== M.soda && k !== M.brine)
      this.temp[i] = clampTemperature(this.temp[i] + (k === M.heater ? 150 :
        (k === M.tungsten || k === M.tungstenGrit) && this.temp[i] < celsius(3595) ? 60 : .7));
  }

  // A closed switch passes a working pulse on; an open one only listens to the
  // doped-silicon gate, which must never leak into the switched line.
  private sendsPower(j: number, receiver: number) {
    const src = this.kind[j];
    if (src === M.nSilicon && receiver === M.pSilicon) return false;
    if (src === M.switch && (receiver === M.pSilicon || receiver === M.nSilicon)) return false;
    if (!canLink(src, receiver)) return false;
    if (src === M.battery) return this.tick % PULSE_CYCLE === 0;
    // The force emitter only receives: it spends the pulse on its beam.
    if (src === M.forceEmitter) return false;
    if (src === M.switch) return this.content[j] === 1 && this.chargeUntil[j] - this.tick === PULSE_CYCLE - 1;
    const delay = src === M.brine || src === M.water || src === M.soda ? 3 : 1;
    // Ionised noble gas carries the discharge on to the gas beside it and
    // into any conductor, so metal | neon | metal closes a circuit. (Only a
    // receiver that conducts at its own temperature ever asks.)
    const live = conducts(src, this.temp[j]) || (src === M.plasma && this.meltProduct[j] === M.nobleGas);
    // A pulse can only propagate on a later tick, regardless of scan order.
    return live && this.chargeUntil[j] - this.tick === PULSE_CYCLE - delay;
  }

  // Insulated wiring hops over a one-cell wall of bare metal or insulator,
  // and bare metal hops over a one-cell insulated wire: the pulse jumps two
  // cells in a straight line. That is how a flat grid gets a crossing that
  // never shorts into the line it crosses, whichever line runs on top.
  private hoppable(wall: number, far: number, receiver: number) {
    const k = this.kind[wall];
    if (receiver === M.metal) return k === M.wire && this.kind[far] === M.metal;
    return (k === M.metal || k === M.insulator) && this.kind[far] === M.wire;
  }

  // Gold, platinum and cool silicon take a pulse from a live conductor
  // exactly four cells off in a straight line, whatever lies between (TPT
  // GOLD and PTNM look for a spark there).
  private leap(i: number, x: number, y: number, receiver: number) {
    const w = this.width;
    const live = (j: number) => this.kind[j] !== M.battery && this.sendsPower(j, receiver);
    if (x >= 4 && live(i - 4)) return 3;
    if (x + 4 < w && live(i + 4)) return 1;
    if (y >= 4 && live(i - 4 * w)) return 0;
    if (y + 4 < this.height && live(i + 4 * w)) return 2;
    return -1;
  }

  private bridge(i: number, x: number, y: number, receiver: number) {
    const w = this.width;
    if (x >= 2 && this.hoppable(i - 1, i - 2, receiver) && this.sendsPower(i - 2, receiver)) return 3;
    if (x + 2 < w && this.hoppable(i + 1, i + 2, receiver) && this.sendsPower(i + 2, receiver)) return 1;
    if (y >= 2 && this.hoppable(i - w, i - 2 * w, receiver) && this.sendsPower(i - 2 * w, receiver)) return 0;
    if (y + 2 < this.height && this.hoppable(i + w, i + 2 * w, receiver) && this.sendsPower(i + 2 * w, receiver)) return 2;
    return -1;
  }

  // One cluster flip walks every surface-connected cell of a switchable
  // component: the contact plate, a matrix of stabilisers painted with one
  // brush, a row of pumps, dispensers or drains — a thick element drawn with
  // a big brush always flips as a single circuit. The walk rides the
  // preallocated stack; on an unusually giant plate it batches through
  // whole-grid resweeps instead. onFlip observes every cell right before its
  // state changes, so each component can keep its derived counters honest.
  private setCluster(i: number, material: Material, state: 0 | 1, onFlip?: (j: number) => void) {
    const w = this.width, kind = this.kind, content = this.content, stack = this.switchStack;
    let top = 0, overflowed = false;
    const flip = (j: number) => {
      if (content[j] === state) return;
      onFlip?.(j);
      content[j] = state;
      if (top < stack.length) stack[top++] = j;
      else overflowed = true;
    };
    flip(i);
    for (;;) {
      overflowed = false;
      while (top > 0) {
        const c = stack[--top];
        const x = c % w;
        if (x > 0 && kind[c - 1] === material && content[c - 1] !== state) flip(c - 1);
        if (x + 1 < w && kind[c + 1] === material && content[c + 1] !== state) flip(c + 1);
        if (c >= w && kind[c - w] === material && content[c - w] !== state) flip(c - w);
        if (c + w < kind.length && kind[c + w] === material && content[c + w] !== state) flip(c + w);
      }
      if (!overflowed) break;
      // The stack filled up mid-plate: re-scan the grid for cells of the same
      // component that now touch the flipped cluster and keep going in batches.
      for (let j = 0, n = kind.length; j < n; j++) {
        if (kind[j] !== material || content[j] === state) continue;
        const x = j % w;
        const live = (x > 0 && kind[j - 1] === material && content[j - 1] === state) ||
          (x + 1 < w && kind[j + 1] === material && content[j + 1] === state) ||
          (j >= w && kind[j - w] === material && content[j - w] === state) ||
          (j + w < n && kind[j + w] === material && content[j + w] === state);
        if (live) flip(j);
      }
      if (!overflowed && top === 0) break;
    }
  }

  // An open contact loses whatever charge it still carried.
  private setSwitch(i: number, state: 0 | 1) {
    this.setCluster(i, M.switch, state, !state ? j => { this.chargeUntil[j] = 0; } : undefined);
  }

  /**
   * Switch the pump-like cell at i (a stabiliser or an armed gravity bomb)
   * on or off, and book the change in the gravity field's pump counter. The
   * one place besides set(), the cluster edges and gravity.rebuild() that
   * touches either, so they always agree.
   */
  latchPump(i: number, on: number) {
    this.gravity.pumpCount += (on ? 1 : 0) - (this.content[i] ? 1 : 0);
    this.content[i] = on ? 1 : 0;
  }

  // Every ON/OFF edge of the stabiliser matrix books straight into the
  // gravity field's pump counter.
  private setPump(i: number, state: 0 | 1) {
    this.setCluster(i, M.gravPump, state, j => { this.gravity.pumpCount += this.content[j] ? -1 : 1; });
  }

  // Does doped silicon i hold the echo of a sensor's own pulse, i.e. is its
  // charge one that came in from a sensor cell beside it?
  private holdsEcho(i: number) {
    const k = this.kind[i], from = this.pulseFrom[i];
    if ((k !== M.pSilicon && k !== M.nSilicon) || !from || this.chargeUntil[i] <= this.tick) return false;
    const j = this.neighbour(i, from - 1);
    return j >= 0 && SENSORS.has(this.kind[j]);
  }

  // A pulse arriving through `side` (-1: the brush) may replace an echo the
  // silicon holds, unless it is the sensor's next pulse again.
  private echoGivesWay(i: number, side: number) {
    if (!this.holdsEcho(i)) return false;
    if (side < 0) return true;
    const j = this.neighbour(i, side);
    return j < 0 || !SENSORS.has(this.kind[j]);
  }

  // Does j power receiver type? While the receiver holds an echo, a sensor
  // beside it does not count: that would only be the echo again.
  private feeds(j: number, receiver: number, echo: boolean) {
    return (!echo || !SENSORS.has(this.kind[j])) && this.sendsPower(j, receiver);
  }

  // The gate of a sensor: like clusterGate, but a silicon cell holding the
  // echo of a sensor's own pulse (its charge came in from that sensor) does
  // not count, so a thermostat's output never retrims it.
  private sensorGate(i: number, sensor: Material) {
    for (let side = 0; side < 4; side++) {
      const j = this.neighbour(i, side);
      if (j < 0) continue;
      const k = this.kind[j];
      if ((k !== M.pSilicon && k !== M.nSilicon) || !this.sendsPower(j, sensor)) continue;
      if (!this.holdsEcho(j)) return k === M.nSilicon ? 0 : 1;
    }
    return -1;
  }

  // The doped-silicon gate commands the whole cluster: 1 when krzem P calls
  // (on, or a sensor's above-threshold mode), 0 when krzem N does (off, or
  // below-threshold). Bare metal or insulated wire passing beside it is
  // ignored on purpose. -1 = nobody is calling this tick.
  private clusterGate(i: number) {
    for (let side = 0; side < 4; side++) {
      const j = this.neighbour(i, side);
      if (j < 0) continue;
      const k = this.kind[j];
      if ((k === M.pSilicon || k === M.nSilicon) && this.sendsPower(j, this.kind[i]))
        return k === M.nSilicon ? 0 : 1;
    }
    return -1;
  }

  // Carry one beam or swept particle between two cells, keeping the Air
  // block's solid tally honest: swap() never relocates solids on its own, so
  // a frame cell stepping across a 4 × 4 block border books itself there.
  private shiftInto(from: number, to: number) {
    const a = this.air.map[from], b = this.air.map[to];
    const k = this.kind[from], other = this.kind[to];
    const moving = phase[k] === 'solid' && k !== M.grate ? 1 : 0;
    const displaced = phase[other] === 'solid' && other !== M.grate ? 1 : 0;
    this.swap(from, to);
    this.air.solid[a] += displaced - moving;
    this.air.solid[b] += moving - displaced;
    if (moving !== displaced) {
      this.airBlock(from % this.width, (from / this.width) | 0, displaced === 1);
      this.airBlock(to % this.width, (to / this.width) | 0, moving === 1);
    }
  }

  // The piston is a fixed actuator: its ram grows out of the port face that
  // touches its M.frame beam (recorded in meltProduct, so a snapshot restores
  // a mid-stroke piston; re-detected whenever no beam lies down the stored
  // lane). The beam is every frame cell connected to the one in the lane, and
  // it moves as one rigid body, as TPT's FRME does: while switched on it
  // steps one cell per tick, sweeping the file ahead of each leading face —
  // loose matter and any solid but walls, mesh and laboratory hardware. If any
  // face is blocked the whole beam holds; a gas pocket crushed against the
  // blocker takes the work as pressure instead. Switched off, it reels home,
  // pushing lane debris back to the port mouth and squeezing it out sideways
  // there, and dragging the grains and drops stuck to its far face (TPT's
  // sticky frame). One ram cell or many, the beam moves once per tick. No
  // coin flips: fully deterministic.
  private beamMark = new Uint32Array(0);
  private beamStamp = 0;
  private beamCells = new Int32Array(0);
  private beamMovers = new Int32Array(0);
  private beamDone = new Uint32Array(0);
  private beamOrder = new Int32Array(0);
  private beamCounts = new Int32Array(0);

  private drivePiston(i: number) {
    let dir = this.meltProduct[i] - 1;
    const kind = this.kind;
    let anchor = dir >= 0 ? this.beamDown(i, dir) : -1;
    if (anchor < 0) {
      // No beam down the stored lane: the port is whichever face touches a
      // frame now (sides 0..3 = up, right, down, left, stored +1).
      for (let side = 0; side < 4; side++) {
        const j = this.neighbour(i, side);
        if (j >= 0 && kind[j] === M.frame) { this.meltProduct[i] = side + 1; dir = side; anchor = j; break; }
      }
      if (anchor < 0) return;
    }
    const front = this.neighbour(i, dir);
    const retract = !this.content[i];
    if (retract && anchor === front) {
      // Seated home: whatever crushing work is still banked goes back into
      // the gas beyond the beam's far face, a little each step.
      if (this.latent[i] > 0 && this.beamDone.length === kind.length) {
        const n = this.gatherBeam(anchor);
        if (n > 0) this.giveBack(n, dir, i);
      }
      return;
    }
    const size = kind.length;
    if (this.beamDone.length !== size) {
      this.beamMark = new Uint32Array(size); this.beamCells = new Int32Array(size);
      this.beamMovers = new Int32Array(size); this.beamDone = new Uint32Array(size); this.beamOrder = new Int32Array(size);
    }
    if (this.beamDone[anchor] === this.tick + 1) return; // this beam already had its turn
    const n = this.gatherBeam(anchor);
    if (n < 0) return; // too big to drive
    this.moveBeam(n, retract ? (dir + 2) & 3 : dir, i, retract);
    const cells = this.beamCells;
    for (let q = 0; q < n; q++) this.beamDone[cells[q]] = this.tick + 1;
  }

  // The first frame cell down the lane from the port, past empty cells and
  // loose debris; -1 when something else closes the lane first.
  private beamDown(i: number, dir: number) {
    for (let c = this.neighbour(i, dir); c >= 0; c = this.neighbour(c, dir)) {
      const k = this.kind[c];
      if (k === M.frame) return c;
      if (k && !this.loose(k)) return -1;
    }
    return -1;
  }

  private loose(k: number) {
    const p = phase[k];
    return p === 'powder' || p === 'liquid' || p === 'gas';
  }

  // The rigid beam: every frame cell connected to `anchor`, into beamCells
  // (marked with a fresh stamp). -1 past BEAM_LIMIT: the ram cannot drive it.
  private gatherBeam(anchor: number) {
    const mark = this.beamMark, cells = this.beamCells, stamp = ++this.beamStamp;
    let n = 0, head = 0;
    mark[anchor] = stamp;
    cells[n++] = anchor;
    while (head < n) {
      const c = cells[head++];
      for (let side = 0; side < 4; side++) {
        const j = this.neighbour(c, side);
        if (j < 0 || this.kind[j] !== M.frame || mark[j] === stamp) continue;
        if (n >= BEAM_LIMIT) return -1;
        mark[j] = stamp;
        cells[n++] = j;
      }
    }
    return n;
  }

  // Move the gathered beam one cell along `dir` with what it pushes and drags.
  private moveBeam(n: number, dir: number, piston: number, retract: boolean) {
    const kind = this.kind, mark = this.beamMark, stamp = this.beamStamp;
    const cells = this.beamCells, movers = this.beamMovers;
    const back = (dir + 2) & 3;
    let m = 0, blocked = false;
    for (let q = 0; q < n; q++) {
      const c = cells[q];
      movers[m++] = c;
      // The far face drags its stuck file home (powders and liquids only:
      // gas just expands into the room the beam leaves).
      if (retract) {
        let t = this.neighbour(c, back);
        for (let length = 0; t >= 0 && mark[t] !== stamp && length < FILE_LIMIT; length++) {
          const p = phase[kind[t]];
          if (p !== 'powder' && p !== 'liquid') break;
          movers[m++] = t;
          t = this.neighbour(t, back);
        }
      }
      const next = this.neighbour(c, dir);
      if (next < 0) { blocked = true; continue; }
      if (mark[next] === stamp) continue;
      // A leading face: the file ahead must end in an empty cell.
      let f = next, prev = -1, gas = false, length = 0;
      for (;;) {
        const k = kind[f];
        if (!k || mark[f] === stamp) break;
        const pushable = this.loose(k) || !retract && phase[k] === 'solid' && !fireproof.has(k as Material);
        if (f === piston || !pushable || length >= FILE_LIMIT) {
          // Debris packed against the port mouth is squeezed out sideways.
          if (retract && f === piston && prev >= 0 && this.squeezeOut(prev, dir)) break;
          // Gas crushed against the blocker takes the work as pressure; the
          // ram keeps count of it (latent) to give it back on the way home.
          if (gas && !retract && prev >= 0 && this.air.pressure[this.air.map[prev]] < 6) {
            this.air.push(this.air.map[prev], .1);
            this.latent[piston] += .1;
          }
          blocked = true;
          break;
        }
        if (phase[k] === 'gas') gas = true;
        movers[m++] = f;
        prev = f;
        length++;
        const nf = this.neighbour(f, dir);
        if (nf < 0) { blocked = true; break; }
        f = nf;
      }
    }
    if (blocked) return false;
    // Backing off, the ram lets the gas it squeezed expand into the room its
    // far face leaves: it hands back the work it banked (the rest once it
    // seats, see drivePiston).
    if (retract) this.giveBack(n, back, piston);
    // Farthest along the motion first, so every cell steps into room that is
    // already free: a counting sort on the position along the motion.
    const w = this.width, h = this.height, range = dir & 1 ? w : h;
    const along = (c: number) => dir === 0 ? h - 1 - ((c / w) | 0) : dir === 2 ? (c / w) | 0 : dir === 1 ? c % w : w - 1 - c % w;
    const counts = this.beamCounts.length >= range + 1 ? this.beamCounts : (this.beamCounts = new Int32Array(Math.max(w, h) + 1));
    counts.fill(0, 0, range + 1);
    for (let q = 0; q < m; q++) counts[range - 1 - along(movers[q])]++;
    for (let r = 0, total = 0; r <= range; r++) { const k = counts[r]; counts[r] = total; total += k; }
    const order = this.beamOrder;
    for (let q = 0; q < m; q++) order[counts[range - 1 - along(movers[q])]++] = movers[q];
    for (let q = 0; q < m; q++) {
      const c = order[q];
      const to = this.neighbour(c, dir);
      if (to >= 0 && !kind[to]) this.shiftInto(c, to);
    }
    // The beam cells now sit one step on: re-gather them for the done stamp.
    for (let q = 0; q < n; q++) {
      const to = this.neighbour(cells[q], dir);
      if (to >= 0) cells[q] = to;
    }
    return true;
  }

  // The crushing work a ram banked (latent) flows back into the gas beyond
  // the gathered beam's far face (the side `away` points to), at most 0.1 a
  // lane per step.
  private giveBack(n: number, away: number, piston: number) {
    if (this.latent[piston] <= 0) return;
    const cells = this.beamCells, mark = this.beamMark, stamp = this.beamStamp;
    let lanes = 0;
    for (let q = 0; q < n; q++) { const t = this.neighbour(cells[q], away); if (t >= 0 && mark[t] !== stamp) lanes++; }
    if (!lanes) return;
    const give = Math.min(this.latent[piston], .1 * lanes);
    this.latent[piston] -= give;
    for (let q = 0; q < n; q++) {
      let t = this.neighbour(cells[q], away);
      if (t < 0 || mark[t] === stamp) continue;
      // Into the first block past the face that the air can flow through: a
      // block the beam mostly fills would sink it and keep it.
      for (let k = 0; k < AIR_CELL && this.air.solid[this.air.map[t]] >= 8; k++) {
        const next = this.neighbour(t, away);
        if (next < 0) break;
        t = next;
      }
      this.air.push(this.air.map[t], -give / lanes);
    }
  }

  // A cell of lane debris at the port mouth slips out to either side.
  private squeezeOut(c: number, dir: number) {
    for (const side of [(dir + 1) & 3, (dir + 3) & 3]) {
      const j = this.neighbour(c, side);
      if (j >= 0 && !this.kind[j]) { this.shiftInto(c, j); return true; }
    }
    return false;
  }

  /** Set fuel i alight at the end of this step (see `kindled`). */
  ignite(i: number) {
    // TPT adds a quarter of pressure to anything explosive that catches.
    if (EXPLOSIVE[this.kind[i]]) this.air.push(this.air.map[i], .25);
    this.kindle(i, KINDLE_FLAME);
  }

  /**
   * Queue a deferred ignition of the fuel at i; it stops moving this step.
   * Outside a step (a brush spark) the fuel goes up at once.
   */
  kindle(i: number, action: number) {
    if (!this.sweeping) { kindleNow(this, i, action); return; }
    this.kindled.push(i, this.kind[i], action);
    this.holdKindled.push(i);
  }

  /** Is this cell waiting for its queued flame? */
  private holdsKindled(i: number) {
    for (let n = 0; n < this.holdKindled.length; n++) if (this.holdKindled[n] === i) return true;
    return false;
  }

  /** An explosive front reaching fuel j while the queue is being applied. */
  chainKindle(j: number, action: number) {
    this.kindled.push(j, this.kind[j], action);
  }

  /** The flame itself, when a queued ignition comes due. */
  flameUp(i: number) {
    const fuel = this.kind[i];
    this.changeType(i, M.fire, Math.max(this.temp[i], materials[M.fire].temperature));
    // Burning fuel keeps a flame going far longer than a flame painted alone.
    this.life[i] = 80 + this.random() * 80;
    // A flame remembers burning wood, sawdust, a plant or coal: it may leave ash.
    if (ASHES.has(fuel)) this.meltProduct[i] = fuel;
  }

  changeFlamePhase(i: number, next: typeof M.fire | typeof M.plasma) {
    const remaining = this.life[i];
    this.changeType(i, next, this.temp[i]);
    this.life[i] = remaining;
  }

  waterPhase(i: number, next: Material, temperature = this.temp[i]) {
    const source = (this.meltProduct[i] || this.kind[i]) as Material;
    const liquid = waterLike.has(source) ? source : M.water;
    this.changeType(i, next === M.water ? liquid : next, temperature);
    if (next !== M.water && liquid !== M.water) this.meltProduct[i] = liquid;
  }

  /**
   * The one latent-heat ledger. Sensible heat past `threshold` (above it for
   * sign 1, below for −1) is banked in `latent` until it covers `cost`, with
   * the temperature pinned on the threshold meanwhile; cooling back reverses
   * a half-paid debt and hands the heat back. Returns LATENT_IDLE (not past
   * the threshold, or just reversed), LATENT_CHARGING, or the surplus energy
   * (>= 0) once the debt is paid, when the caller performs the change.
   */
  payLatent(i: number, threshold: number, cost: number, sign: 1 | -1, ci: number) {
    const excess = (this.temp[i] - threshold) * sign;
    const stored = this.latent[i] * sign;
    if (stored < 0 || (excess <= 0 && !stored)) return LATENT_IDLE;
    const energy = stored + excess * ci;
    if (energy <= 0) {
      this.latent[i] = 0;
      this.temp[i] = clampTemperature(threshold + (sign * energy) / ci);
      return LATENT_IDLE;
    }
    if (energy < cost) {
      this.latent[i] = energy * sign;
      this.temp[i] = threshold;
      return LATENT_CHARGING;
    }
    return energy - cost;
  }

  // A water-family phase change through the ledger. waterPhase keeps the
  // meltProduct identity, so distilled water and brine survive the cycle.
  // True while the debt is charging or once the change happened.
  waterLatent(i: number, next: Material, threshold: number, cost: number, sign: 1 | -1, impulse = 0) {
    const surplus = this.payLatent(i, threshold, cost, sign, this.capacityAt(i));
    if (surplus === LATENT_IDLE) return false;
    if (surplus === LATENT_CHARGING) return true;
    this.waterPhase(i, next, threshold + (sign * surplus) / capacity[next]);
    if (impulse) {
      const a = this.air.map[i];
      this.air.push(a, impulse);
    }
    return true;
  }

  /** Vapour that leaves through a hole instead of transforming the cell
   * itself (boiling brine): the escaping drop pays its boiling debt through
   * the ledger. True only once it is paid; the caller may then place steam. */
  ventLatent(i: number, threshold: number, cost: number) {
    const ci = this.capacityAt(i);
    const surplus = this.payLatent(i, threshold, cost, 1, ci);
    if (surplus < 0) return false;
    this.latent[i] = 0;
    this.temp[i] = clampTemperature(threshold + surplus / ci);
    return true;
  }

  disperseRime(i: number, life = 60 + Math.floor(this.random() * 60)) {
    // Sublimating frost pays for its own vapour: rime and fog differ by the
    // full melting + boiling debt, so the cell chills as the crystal scatters.
    this.temp[i] = clampTemperature(this.temp[i] - WATER_SUBLIME / this.capacityAt(i));
    this.waterPhase(i, M.fog);
    this.life[i] = life;
  }

  /** The end of the vibranium countdown: the stored charge leaves as
   *  plasma, where the source's last count scattered 7000 K ELEC, PHOT
   *  and BREC into the orbit around it and turned itself into EXOT —
   *  Pyre has no exotic matter, and its plasma is the hottest thing it
   *  can make. */
  private vibrBurst(i: number) {
    const W = this.width, H = this.height, x = i % W, y = (i - x) / W;
    let spawned = 0;
    for (let dy = -1; dy <= 1 && spawned < 3; dy++) {
      for (let dx = -1; dx <= 1 && spawned < 3; dx++) {
        if (!dx && !dy) continue;
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const j = ny * W + nx;
        if (!this.kind[j]) { this.set(j, M.plasma, celsius(6727)); spawned++; }
      }
    }
    this.set(i, M.plasma, celsius(6727));
  }

  /** The starving singularity pops: the swallowed pressure comes back as
   *  a wave over the nine blocks around the hole, and the eaten matter
   *  leaves as plasma in the empty neighbours — the source's burst of
   *  PHOT, NEUT and ELEC at half its maximum temperature, which Pyre's
   *  plasma carries at 4727 °C. The tally in meltProduct is the belly
   *  count, on the halved pressure scale. */
  private singPop(i: number) {
    const W = this.width, H = this.height, x = i % W, y = (i - x) / W;
    const wave = this.meltProduct[i] / 2;
    const seen = new Set<number>();
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const a = this.air.map[ny * W + nx];
        if (seen.has(a)) continue;
        seen.add(a);
        this.air.push(a, wave);
      }
    }
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const j = ny * W + nx;
        if (!this.kind[j]) this.set(j, M.plasma, celsius(4727));
      }
    }
    this.set(i, M.empty);
  }

  /** A full particle exchange — the warper's displacement — with the air's
   *  solid bookkeeping kept in step for both cells, so a solid traded into
   *  open air still seals its block and vice versa. */
  swapParticles(i: number, j: number) {
    // A traded gravity wall moves the cage it belongs to.
    if (this.kind[i] === M.gravWall || this.kind[j] === M.gravWall) this.gravity.shieldDirty = true;
    const sealedOf = (k: number) => phase[k] === 'solid' && k !== M.grate;
    const si = sealedOf(this.kind[i]) ? 1 : 0, sj = sealedOf(this.kind[j]) ? 1 : 0;
    if (si !== sj) {
      const ai = this.air.map[i], aj = this.air.map[j];
      this.air.solid[ai] += sj - si;
      this.air.solid[aj] += si - sj;
      const W = this.width;
      this.airBlock(i % W, (i / W) | 0, !!sj);
      this.airBlock(j % W, (j / W) | 0, !!si);
    }
    this.swap(i, j);
  }

  private age(i: number) {
    // These life fields are not countdowns: deuterium's is concentration,
    // anti-matter's a contact tally, and acid's and caustic's the
    // dissolution budget their own rules spend, bite by bite. The clock runs
    // before displacement, including for particles later moved by neighbours.
    if (this.kind[i] === M.deuterium || this.kind[i] === M.antiMatter) return;
    if (this.kind[i] === M.acid || this.kind[i] === M.caustic) return;
    // The fuse powder's counter is spent by its own rule, by hand, exactly
    // as the source decrements it inside the burning branch only.
    if (this.kind[i] === M.fsep) return;
    // The liquid crystal's counter is the charge its state machine climbs
    // and drains by hand; the clock must not spend it.
    if (this.kind[i] === M.lcrv) return;
    // The ignition cord's three are spent by its own rule, by hand, inside
    // the burning branch only — PROP_LIFE_KILL, never PROP_LIFE_DEC.
    if (this.kind[i] === M.ignt) return;
    // The proton's fuel burns down by hand, only while it stands alone in
    // the void — the source's life counts inside matter, and dies outside.
    if (this.kind[i] === M.prot) return;
    // The base's life is not a countdown but the concentration, one to a
    // hundred, climbed and spent by the rule's own hand.
    if (this.kind[i] === M.base) return;
    // The gravity bomb's fuse is spent by its own rule, one a step.
    if (this.kind[i] === M.gravityBomb) return;
    if (--this.life[i] !== 0) return;
    switch (this.kind[i]) {
      case M.calmFlame:
        // The cold flame is born dead: PROP_LIFE_KILL takes it with no
        // residue, unlike the smoke a hot flame leaves.
        this.set(i, M.empty);
        break;
      case M.goo:
        // The pressure countdown ran out: the deformed goo is gone, as
        // PROP_LIFE_KILL_DEC says, without a trace.
        this.set(i, M.empty);
        break;
      case M.vibr: this.vibrBurst(i); break;
      case M.sing: this.singPop(i); break;
      case M.warp:
        // The warper's clock ran out far from anything to trade with:
        // PROP_LIFE_KILL takes it, as the source says.
        this.set(i, M.empty);
        break;
      case M.bcln:
        // The pressure countdown ended: the breakable clone is gone, as
        // PROP_LIFE_KILL_DEC says, with no residue.
        this.set(i, M.empty);
        break;
      case M.fire:
        // Only extreme overheating burns the flame away; a dying flame leaves
        // cool smoke behind so it cannot flash back into fire.
        if (this.temp[i] >= FIRE_IONIZATION) this.set(i, M.empty);
        // A hydrogen flame leaves water vapour, not soot.
        else if (this.meltProduct[i] === M.hydrogen) this.changeType(i, M.steam, Math.min(this.temp[i] * .45, 220));
        else if (this.meltProduct[i] && this.random() < .35) this.changeType(i, M.ash, Math.min(this.temp[i] * .45, 220));
        else this.changeType(i, M.smoke, Math.min(this.temp[i] * .45, 220));
        break;
      case M.spark: this.set(i, M.empty); break;
      // Cement that took up water has set.
      case M.cement: this.changeType(i, M.concrete, this.temp[i]); break;
      case M.magnesium: this.changeType(i, M.ash, this.temp[i]); break;
      case M.fusePowder: {
        // The glow runs on to every cold fuse next door and jumps a one-cell
        // gap (TPT's FSEP reaches two cells), then the cell flares up, so the
        // end of a fuse lights whatever it touches.
        for (let side = 0; side < 4; side++) {
          const j = this.neighbour(i, side);
          if (j < 0) continue;
          if (this.kind[j] === M.fusePowder) { this.lightFuse(j); continue; }
          if (this.kind[j]) continue;
          const far = this.neighbour(j, side);
          if (far >= 0 && this.kind[far] === M.fusePowder) this.lightFuse(far);
        }
        // A short, cool flare: enough to light what it touches, too little to
        // heat the room and blow the rest of the trail apart.
        this.changeType(i, M.fire, Math.max(this.temp[i], 450));
        this.life[i] = 10 + this.random() * 10;
        break;
      }
      case M.firework: this.burst(i); break;
      case M.plasma:
        if (this.meltProduct[i] === M.nobleGas) {
          this.changeType(i, M.nobleGas, this.temp[i]);
          this.air.push(this.air.map[i], -.2); // the pop of the discharge, given back
        } else this.set(i, M.empty);
        break;
      case M.smoke: this.set(i, M.empty); break;
      case M.rayPoint: this.set(i, M.empty); break;
      case M.neutron: this.set(i, M.empty); break;
      case M.tron: this.set(i, M.empty); break; // the tail's count ran out: LIFE_KILL
      case M.coal:
      case M.crushedCoal: this.ignite(i); break;
      // Fog's timer only controls deposition. The gas itself persists.
    }
  }

  private react(i: number, x: number, y: number) {
    const type = this.kind[i];
    const t = this.temp[i];
    const a = this.air.map[i];
    const localPressure = this.pressureAt(i);
    const w = this.width;
    // TPT's liquid convection (TransitionPhase): a liquid trades its heat
    // with the same medium one step along the gravity field, so a warm pocket
    // climbs through the pool instead of sitting still. Gel only convects
    // while its temperature scale (tmp * 2.55) clears TPT's random gate.
    if (phase[type] === 'liquid') {
      if (type !== M.gel || t * 2.55 > 1 + this.random() * 254) this.convect(i, x, y, a);
    }
    if (type === M.switch) {
      // The gate is read even while the contact is mid-pulse, so a control
      // signal is never swallowed by a working pulse that arrived a tick ago.
      // A control pulse is never carried further than the contact itself.
      let gate = -1, from = -1;
      for (let side = 0; side < 4; side++) {
        const j = this.neighbour(i, side);
        if (j < 0 || !this.sendsPower(j, type)) continue;
        const k = this.kind[j];
        if (k === M.pSilicon || k === M.nSilicon) { if (gate < 0) gate = side; }
        else if (from < 0) from = side;
      }
      if (gate >= 0) this.setSwitch(i, this.kind[this.neighbour(i, gate)] === M.nSilicon ? 0 : 1);
      else if (from >= 0 && this.content[i] === 1 && this.chargeUntil[i] <= this.tick) {
        this.spark(i, from);
        if (this.kind[i] !== type) return;
      }
    } else if (type === M.gravPump) {
      // The doped-silicon gate commands the whole stabiliser cluster.
      const gate = this.clusterGate(i);
      if (gate >= 0) this.setPump(i, gate as 0 | 1);
    } else if (type === M.pump) {
      // Krzem P (or the hand spark) starts the pump, krzem N stops it; while
      // it runs, the block's pressure relaxes towards the setpoint the pump's
      // own temperature encodes: 20 °C holds the ambient 0, heat compresses,
      // cold pulls a vacuum.
      const gate = this.clusterGate(i);
      if (gate >= 0) this.setCluster(i, M.pump, gate as 0 | 1);
      if (this.content[i]) {
        const target = Math.max(-10, Math.min(10, (t - 20) * .05));
        // It works the air it touches, wherever that sits on the air grid.
        for (let n = this.openBlocks(i), m = 0; m < n; m++) {
          const b = this.blockScratch[m];
          if (this.pumpedAt[b] === this.stepSerial) continue;
          this.pumpedAt[b] = this.stepSerial;
          this.air.relax(b, target, .35);
        }
      }
    } else if (type === M.pipe) {
      this.pipeStep(i, x, y);
      return;
    } else if (type === M.cloner || type === M.drain) {
      const gate = this.clusterGate(i);
      if (gate >= 0) this.setCluster(i, type, gate as 0 | 1);
      if (!this.content[i]) return;
      if (type === M.cloner) {
        // After TPT's CLNE: latch whatever feed material touches an empty
        // hopper, diagonals included, and what a melt is made of (kept in
        // latent: a fireproof hopper never melts, so the field is free);
        // share the pattern with still-blind neighbouring hoppers; then,
        // every second tick, drop one portion into a free neighbour of the
        // eight.
        const W = this.width, H = this.height;
        const around = (visit: (j: number) => boolean) => {
          for (let dy = -1; dy <= 1; dy++) {
            if (y + dy < 0 || y + dy >= H) continue;
            for (let dx = -1; dx <= 1; dx++)
              if ((dx || dy) && x + dx >= 0 && x + dx < W && visit(i + dy * W + dx)) return;
          }
        };
        if (!this.meltProduct[i]) {
          around(j => {
            const k = this.kind[j];
            if (!k || !feedable(k as Material, M.cloner)) return false;
            this.meltProduct[i] = k;
            this.latent[i] = this.meltProduct[j];
            return true;
          });
        }
        if (this.meltProduct[i]) {
          around(p => {
            if (this.kind[p] === M.cloner && !this.meltProduct[p]) { this.meltProduct[p] = this.meltProduct[i]; this.latent[p] = this.latent[i]; }
            return false;
          });
        }
        if (this.meltProduct[i] && this.tick % 2 === 0) {
          let spots = 0;
          around(j => { if (!this.kind[j]) spots++; return false; });
          if (spots) {
            let pick = Math.floor(this.random() * spots);
            around(j => {
              if (this.kind[j] || pick--) return false;
              this.set(j, this.meltProduct[i] as Material);
              if (this.latent[i]) this.meltProduct[j] = this.latent[i];
              return true;
            });
          }
        }
      } else {
        // An open drain swallows every mobile neighbour, or only the one
        // material it filters (meltProduct), and gently vents the air it
        // touches.
        const filter = this.meltProduct[i];
        for (let side = 0; side < 4; side++) {
          const j = this.neighbour(i, side);
          if (j < 0) continue;
          const k = this.kind[j], p = phase[k];
          if ((p === 'powder' || p === 'liquid' || p === 'gas') && (!filter || k === filter)) this.set(j, M.empty);
        }
        for (let n = this.openBlocks(i), m = 0; m < n; m++) {
          const b = this.blockScratch[m];
          if (this.drainedAt[b] === this.stepSerial) continue;
          this.drainedAt[b] = this.stepSerial;
          this.air.bleed(b, .85);
        }
      }
    } else if (type === M.tempSensor || type === M.pressureSensor) {
      // One-way sources like the photocell: they feed the insulated line but
      // never take working current back; only the doped-silicon gate retrims
      // them. content 0 watches for samples above the setpoint, 1 below it:
      // krzem P selects above, krzem N below, for the whole sensor cluster;
      // the echo of the sensor's own pulse through the silicon it feeds
      // never retrims it.
      const gate = this.sensorGate(i, type);
      if (gate >= 0) this.setCluster(i, type, gate === 1 ? 0 : 1);
      const threshold = type === M.tempSensor ? t : (t - 20) * .05;
      const above = this.content[i] === 0;
      let fire = false, sampled = false;
      for (let side = 0; side < 4 && !fire; side++) {
        const j = this.neighbour(i, side);
        if (j < 0) continue;
        const k = this.kind[j];
        // Walls, shields, other instruments and the wiring a sensor feeds
        // or is trimmed through are not what it measures.
        if (k === M.wall || k === M.gravWall || k === M.insulator || k === M.tempSensor ||
          k === M.pressureSensor || k === M.photocell || k === M.wire || k === M.pSilicon ||
          k === M.nSilicon || k === M.switch) continue;
        const sample = !k ? (type === M.tempSensor ? this.air.heat[this.openAir(i, j)] : this.air.pressure[this.openAir(i, j)])
          : type === M.tempSensor ? this.temp[j] : this.pressureAt(j);
        sampled = true;
        fire = above ? sample > threshold : sample < threshold;
      }
      if (!sampled) {
        // Nothing but skipped components around: fall back to the sensor's own
        // air block, so a probe buried in the wall still reads the room.
        const sample = type === M.tempSensor ? this.air.heat[a] : this.air.pressure[a];
        fire = above ? sample > threshold : sample < threshold;
      }
      if (fire && this.chargeUntil[i] <= this.tick) this.pulse(i);
    } else if (type === M.vsns || type === M.lsns || type === M.dtec || type === M.ldtc) {
      this.senseProbe(i, type);
    } else if (type === M.dlay) {
      this.delayStep(i);
    } else if (type === M.fanWall) {
      this.fanBlow(i);
    } else if (type === M.piston) {
      // Krzem P (or the hand spark) sends the ram out, krzem N reels the beam
      // back until it seats in the port again.
      const gate = this.clusterGate(i);
      if (gate >= 0) this.setCluster(i, M.piston, gate as 0 | 1);
      this.drivePiston(i);
    } else if (type === M.frame) {
      // A rigid beam cell: it only ever travels when its piston drives it.
    } else if (this.powerLive && type !== M.photocell && (conducts(type, t) || SPARKABLE[type] === 1) &&
        (this.chargeUntil[i] <= this.tick || this.holdsEcho(i))) {
      // 0 top, 1 right, 2 bottom, 3 left: the wall the pulse came through.
      // A silicon gate that only holds a sensor's echo takes any other call.
      const echo = this.chargeUntil[i] > this.tick;
      let from = -1;
      if (x > 0 && this.feeds(i - 1, type, echo)) from = 3;
      else if (x + 1 < w && this.feeds(i + 1, type, echo)) from = 1;
      else if (y > 0 && this.feeds(i - w, type, echo)) from = 0;
      else if (y + 1 < this.height && this.feeds(i + w, type, echo)) from = 2;
      else if ((type === M.wire || type === M.metal) && !echo) from = this.bridge(i, x, y, type);
      else if (!echo && (type === M.gold || type === M.platinum || type === M.silicon && t < 100)) from = this.leap(i, x, y, type);
      if (from >= 0) {
        this.spark(i, from);
        if (this.kind[i] !== type) return;
      }
    }
    const melt = melting[type as Material];
    // Wet humus boils its pores dry before it can melt, so no water vanishes.
    if (melt && !meltsInRule[type] && !(porous(type) && this.content[i]) &&
        phaseChange(this, i, M.lava, meltingPoint(type as Material, localPressure), 6, 1)) {
      if (this.kind[i] === M.lava) this.meltProduct[i] = melt.result;
      return;
    }
    if (type === M.quartz || type === M.ice || type === M.glass || type === M.tungsten || type === M.concrete || type === M.rock) {
      // A shock is a jump in the air pressure alone. The static head of a
      // resting liquid never counts, so a tank filled in one go keeps its
      // walls however deep it is.
      const pressure = this.air.pressure[this.air.map[i]];
      const jump = Math.abs(pressure - this.previousPressure[i]);
      this.previousPressure[i] = pressure;
      if (type === M.tungsten && jump > .5) { this.changeType(i, M.tungstenGrit, t); return; }
      if (type === M.concrete && jump > 1.5) { this.changeType(i, M.gravel, t); return; }
      // Rock gives way only to the heaviest air pressure held for about two
      // seconds (TPT ROCK, 120 of 256). Every sealed blast in Pyre's air
      // touches its ceiling of 12 for a moment, so the strain is counted
      // in content and a passing shock never cracks a rock vessel.
      if (type === M.rock) {
        if (pressure > 10) {
          if (++this.content[i] > 80) { this.changeType(i, M.gravel, t); return; }
        } else this.content[i] = 0;
      }
      if (type === M.glass && (jump > .42 || this.liftsLid(i, y))) { this.changeType(i, M.shards, t); return; }
      if (type === M.quartz && jump > Math.max(.28,1.7 + t * .014)) {
        const feed = this.content[i];
        this.changeType(i, M.quartzDust, t);
        this.content[i] = feed;
        return;
      }
      // A shock, or a sustained push past TPT ICEI's 0.8, crushes ice into
      // snow that remembers which water it froze from.
      if (type === M.ice && (jump > 1.15 || pressure > .8)) { this.waterPhase(i, M.snow, t); return; }
    }
    reactSubstance(this, i, type as Material, t, localPressure);
  }

  /**
   * Pyre's pipe: a chain of touching pipes becomes a network, and every
   * empty pipe drinks the powder, liquid or gas touching it as cargo — the
   * temperatures mixing by capacity, like between the source's conducting
   * pipes. The cargo then walks its heading, one cell a step: it enters
   * pointing into the network, runs straight on through a junction, turns
   * into a branch only when the line ahead is closed, steps back out as a
   * particle at an open end — and a ring sheds it at the first corner whose
   * heading runs open. TPT pushes its cargo with random walks at two cells
   * a frame and learns colours to keep it honest; Pyre's heading rides in
   * meltProduct — the field the drain already uses as its filter — because
   * content is a byte and 120 materials plus a direction do not fit in it.
   * The gate latches like TPT's PPIP triggers: a live nSilicon pauses the
   * pipe, a live pSilicon or a hand spark runs it again. The source's pipe
   * bursts past 10 of its ±256 — Pyre's mapped 5 — and has no broken metal
   * to leave behind: it pops and vents.
   */
  private pipeStep(i: number, x: number, y: number) {
    const w = this.width, H = this.height, kind = this.kind;
    for (let side = 0; side < 4; side++) {
      const j = this.neighbour(i, side);
      if (j < 0 || !this.sendsPower(j, M.pipe)) continue;
      if (kind[j] === M.nSilicon) this.latent[i] = 1;
      else if (kind[j] === M.pSilicon) this.latent[i] = 0;
    }
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if ((!dx && !dy) || x + dx < 0 || y + dy < 0 || x + dx >= w || y + dy >= H) continue;
        if (kind[(y + dy) * w + x + dx] === M.spark) this.latent[i] = 0;
      }
    }
    if (this.air.pressure[this.air.map[i]] > 5) {
      this.air.push(this.air.map[i], .3);
      this.set(i, M.empty);
      return;
    }
    if (this.latent[i]) return;
    const cargo = this.content[i];
    if (cargo) {
      // The heading rides in meltProduct — the field the drain already uses
      // as its filter — because content is a byte and 120 materials plus a
      // direction do not fit in it.
      const dir = this.meltProduct[i];
      const ahead = dir === 0 ? (y > 0 ? i - w : -1)
        : dir === 1 ? (x + 1 < w ? i + 1 : -1)
        : dir === 2 ? (y + 1 < H ? i + w : -1)
        : (x > 0 ? i - 1 : -1);
      if (ahead >= 0) {
        const k = kind[ahead];
        if (!k) {
          // The open end: the cargo steps out as a particle at the pipe's
          // own temperature, with a little of its heading so the grain
          // never walks home into an intake — TPT's ejection is velocity-
          // less because its learned colours keep it from coming back.
          this.set(ahead, cargo as Material, this.temp[i]);
          if (dir === 0) this.fall[ahead] = -1.5;
          else if (dir === 2) this.fall[ahead] = 1.5;
          else if (dir === 1) this.drift[ahead] = 1.5;
          else this.drift[ahead] = -1.5;
          this.content[i] = 0;
          this.meltProduct[i] = 0;
          // The burp cooldown: age() spends this counter down, and the pipe
          // refuses to drink again while it runs.
          this.life[i] = 3;
          return;
        }
        if (k === M.pipe && !this.content[ahead]) {
          const cc = capacity[cargo], cp = capacity[M.pipe];
          this.temp[ahead] = clampTemperature((cc * this.temp[i] + cp * this.temp[ahead]) / (cc + cp));
          this.content[ahead] = cargo;
          this.meltProduct[ahead] = dir;
          this.content[i] = 0;
          this.meltProduct[i] = 0;
          // One cell a step, never a ride down the whole sweep: the cell
          // that just received the cargo is spent for this step.
          this.updated[ahead] = this.tick;
          return;
        }
      }
      // The line ahead is closed: take the first open branch, or wait.
      for (let side = 0; side < 4; side++) {
        if (side === dir) continue;
        const b = this.neighbour(i, side);
        if (b < 0 || kind[b] !== M.pipe || this.content[b]) continue;
        const cc = capacity[cargo], cp = capacity[M.pipe];
        this.temp[b] = clampTemperature((cc * this.temp[i] + cp * this.temp[b]) / (cc + cp));
        this.content[b] = cargo;
        this.meltProduct[b] = side;
        this.content[i] = 0;
        this.meltProduct[i] = 0;
        this.updated[b] = this.tick;
        return;
      }
      return;
    }
    // The burp cooldown: a pipe that just stepped cargo out will not drink
    // again until its counter runs down.
    if (this.life[i]) return;
    // An empty pipe drinks from any powder, liquid or gas touching it —
    // uniformly among the candidates, as the source picks at random — and
    // the cargo leaves pointing the way it came in, into the network.
    let target = -1, tdx = 0, tdy = 0, picks = 0;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if ((!dx && !dy) || x + dx < 0 || y + dy < 0 || x + dx >= w || y + dy >= H) continue;
        const j = (y + dy) * w + x + dx;
        const k = kind[j];
        if (!k || k === M.spark) continue; // a spark is a trigger, not cargo
        const ph = phase[k];
        if (ph !== 'powder' && ph !== 'liquid' && ph !== 'gas') continue;
        picks++;
        if (this.random() * picks < 1) { target = j; tdx = dx; tdy = dy; }
      }
    }
    if (target < 0) return;
    const k = kind[target];
    // A diagonal drink reads as the horizontal side first, so a grain
    // falling past an intake still enters pointing along the line.
    const side = Math.abs(tdx) >= Math.abs(tdy) ? (tdx > 0 ? 1 : 3) : (tdy > 0 ? 2 : 0);
    const c1 = this.capacityAt(target), c2 = this.capacityAt(i);
    this.temp[i] = clampTemperature((c1 * this.temp[target] + c2 * this.temp[i]) / (c1 + c2));
    this.content[i] = k;
    this.meltProduct[i] = (side + 2) & 3;
    this.set(target, M.empty);
  }

  // A grate soaked with resting liquid — touching the mesh from any side —
  // conducts Pascal's head through its eyes, so a filter set into a pipe or
  // between vessels does not break the law of communicating columns.
  private meshWet(n: number) {
    const { kind, fall, width: w } = this;
    const x = n % w;
    return (x > 0 && phase[kind[n - 1]] === 'liquid' && fall[n - 1] < 1) ||
      (x + 1 < w && phase[kind[n + 1]] === 'liquid' && fall[n + 1] < 1) ||
      (n >= w && phase[kind[n - w]] === 'liquid' && fall[n - w] < 1) ||
      (n + w < kind.length && phase[kind[n + w]] === 'liquid' && fall[n + w] < 1);
  }

  // Pascal's law along one row: connected resting liquid equalises its head
  // sideways, so water under an overhang or a shared ceiling feels the full
  // pressure at its own depth. A submerged grate conducts the head too.
  private balanceLiquidRow(y: number) {
    const w = this.width, kind = this.kind, load = this.columnLoad, fall = this.fall;
    for (let x = 1, i = y * w + 1; x < w; x++, i++) {
      const left = i - 1;
      if ((phase[kind[left]] === 'liquid' && fall[left] < 1 || kind[left] === M.grate && this.meshWet(left)) &&
          (phase[kind[i]] === 'liquid' && fall[i] < 1 || kind[i] === M.grate && this.meshWet(i)) &&
          load[left] > load[i]) load[i] = load[left];
    }
    for (let x = w - 2, i = y * w + w - 2; x >= 0; x--, i--) {
      const right = i + 1;
      if ((phase[kind[right]] === 'liquid' && fall[right] < 1 || kind[right] === M.grate && this.meshWet(right)) &&
          (phase[kind[i]] === 'liquid' && fall[i] < 1 || kind[i] === M.grate && this.meshWet(i)) &&
          load[right] > load[i]) load[i] = load[right];
    }
  }

  step() {
    this.tick++;
    this.stepSerial++;
    this.land();
    for (const e of this.emitters) {
      // PT's ParticleCreate: the newborn pushes into its cell, whatever sat
      // there steps aside. Only frames, anchored solids or a walled-in mouth
      // hold a spawner back — a clogged spawner no longer just idles.
      if (this.tick % e.every !== 0) continue;
      const mouth = this.displace(e.x + e.y * this.width);
      if (mouth >= 0) this.set(mouth, e.material);
    }
    // Air modes: "frozen" keeps the last state, the others hold parts at zero.
    const airMode = this.settings.air;
    // The air reads the cage mask (no convection without weight).
    this.gravity.refreshShield(this.kind);
    if (airMode !== 'frozen') this.air.step();
    if (airMode === 'no-pressure' || airMode === 'off') this.air.pressure.fill(0);
    if (airMode === 'no-velocity' || airMode === 'off') { this.air.u.fill(0); this.air.v.fill(0); this.air.lift.fill(0); }
    // Zero-G cages and the screened pump field refresh before kinematics.
    this.gravity.step(this.kind, this.content, this.temp);
    this.light.step(this.kind, this.temp, this.shade, this.content);
    // A photocell turns the light that reached it into one fresh pulse, exactly
    // like a battery: it feeds the line but never takes current back from it.
    if (this.light.absorbed) {
      const hit = this.light.hit;
      for (let i = 0, n = this.kind.length; i < n; i++) {
        if (this.kind[i] === M.photocell && hit[i] && this.chargeUntil[i] <= this.tick) {
          this.pulse(i);
        }
      }
    }
    const { width: w, height: h, kind, temp } = this;
    const frozen = airMode === 'frozen';
    let surface = -1, surfaces = 0;
    const balance = this.tick % 2 === 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0, i = y * w; x < w; x++, i++) {
        // Quasi-static head from the contiguous column above. A fixed shelf
        // takes the load. A void breaks the column, and free fall unloads it.
        // For powders this stays the pure silo-arch column; for resting
        // liquids Pascal then spreads the head sideways across the row.
        this.columnLoad[i] = 0;
        if (this.life[i] > 0 && this.updated[i] !== this.tick) this.age(i);
        if (!kind[i]) continue;
        // In free fall a liquid column carries no weight at all. Radial
        // gravity has no vertical head to carry: the load stands down and
        // everything that reads it sees a zero column.
        if (!this.tilted && y > 0 && phase[kind[i]] !== 'gas' && !this.weightless && !this.gravity.zeroG[i]) {
          const above = i - w, k = kind[above];
          if ((phase[k] === 'liquid' || phase[k] === 'powder' || k === M.pressedPaste) && this.fall[above] < 1) {
            this.columnLoad[i] = Math.min(8, this.columnLoad[above] + density[k] * .0035);
          } else if (k === M.grate && y >= 2) {
            // A submerged filter mesh presses on the cell below with the full
            // head of the resting liquid that bears on it from above.
            const sup = above - w, ks = kind[sup];
            if (phase[ks] === 'liquid' && this.fall[sup] < 1)
              this.columnLoad[i] = Math.min(8, this.columnLoad[above] + density[ks] * .0035);
          }
        }
        if (balance && !this.tilted && !this.weightless && !this.gravity.zeroG[i] && (WATER_LIKE[kind[i]] === 1 || kind[i] === M.oil)) {
          const over = y > 0 ? kind[i - w] : 0;
          if (!over || (phase[over] !== 'solid' && density[over] < density[kind[i]])) {
            if (this.random() * ++surfaces < 1) surface = i;
          }
        }
        if (x + 1 < w) this.exchange(i, i + 1);
        if (y + 1 < h) this.exchange(i, i + w);
        // A gas trades heat with the air it floats in; anything else with
        // the air on its open side, whichever block that face opens into, so
        // a slab whose top lies on a block border still warms the room.
        let a = -1;
        if (conduct[kind[i]]) {
          if (phase[kind[i]] === 'gas' || y === 0) a = this.air.map[i];
          else if (!kind[i - w]) a = this.openAir(i, i - w);
          else if (x > 0 && !kind[i - 1]) a = this.openAir(i, i - 1);
          else if (x + 1 < w && !kind[i + 1]) a = this.openAir(i, i + 1);
          else if (y + 1 < h && !kind[i + w]) a = this.openAir(i, i + w);
        }
        if (a >= 0) {
          // Molten matter (lava, and every metal or glass melt, which is lava
          // carrying a meltProduct) loses heat to the air much more slowly, so
          // a brushed lava flow runs for seconds instead of crusting at once.
          const flux = (temp[i] - this.air.heat[a]) * this.conductivityAt(i) * (kind[i] === M.lava ? .02 : .075);
          temp[i] -= flux / this.capacityAt(i);
          // Frozen air is a fixed bath: it neither warms nor banks the heat
          // it would turn into pressure the moment it thaws.
          if (!frozen) {
            // One Air block averages AIR_CELL * AIR_CELL = 16 cell fluxes.
            this.air.heat[a] = clampTemperature(this.air.heat[a] + flux / (AIR_CELL * AIR_CELL));
            // Book the same physical gain for the isochoric pressure term.
            this.air.thermalFlux[a] += flux / (AIR_CELL * AIR_CELL);
          }
        }
      }
      this.balanceLiquidRow(y);
    }
    // Pass two, bottom-up: the connected resting liquid pushes the head back
    // up a siphon, minus the weight of the liquid column it must lift, then
    // equalises the row again.
    for (let y = h - 2; y >= 0; y--) {
      for (let x = 0, i = y * w; x < w; x++, i++) {
        const k = kind[i];
        if (phase[k] !== 'liquid' || this.fall[i] >= 1 || this.weightless || this.gravity.zeroG[i]) continue;
        const below = i + w, kb = kind[below];
        if (phase[kb] === 'liquid' && this.fall[below] < 1) {
          const siphon = this.columnLoad[below] - density[k] * .0035;
          if (siphon > this.columnLoad[i]) this.columnLoad[i] = siphon;
        }
      }
      this.balanceLiquidRow(y);
    }
    // A solid or porous cell touching a pressurised resting liquid (a pressure
    // chamber's glass ceiling, a sponge, a grate) feels that head too — but a
    // solid never relays it on, so a rock partition keeps isolating what sits
    // under it.
    for (let y = 0; y < h; y++) {
      for (let x = 0, i = y * w; x < w; x++, i++) {
        const k = kind[i];
        if (!k || phase[k] === 'liquid' || phase[k] === 'gas') continue;
        for (let side = 0; side < 4; side++) {
          const j = this.neighbour(i, side);
          if (j >= 0 && phase[kind[j]] === 'liquid' && this.fall[j] < 1 &&
              this.columnLoad[j] > this.columnLoad[i]) this.columnLoad[i] = this.columnLoad[j];
        }
      }
    }
    if (surface >= 0) {
      const outlet = this.levels.outlet(kind, w, surface);
      if (outlet >= 0) {
        // Rotate the lighter column above the outlet up by one cell into the
        // free space, so the surface liquid takes its place without any
        // particle crossing the wall.
        for (let c = this.levels.top; c < outlet; c += w) this.swap(c, c + w);
        this.swap(surface, outlet);
      }
    }
    // The power-scan gate: decide whether any neighbour could send a pulse
    // this tick. Without a charge in the last PULSE_CYCLE-3 ticks and no
    // battery on its firing tick, every feeds() answer is false and react()
    // skips the whole conductor scan. Bulk loads resync the counters via
    // syncChargeState() before the next step.
    this.powerLive = this.chargeMax >= this.tick + 15 ||
      (this.batteryCount > 0 && this.tick % PULSE_CYCLE === 0);
    // TPT's flammables roll from anything burning within two cells; one
    // dilation pass per step keeps that lookup O(1) inside the reactions.
    const nf = this.nearFlame;
    nf.fill(0);
    for (let i = 0, n = kind.length; i < n; i++) {
      const k = kind[i];
      if (!FLAME[k] || (k === M.lava && temp[i] <= LAVA_LIGHTS)) continue;
      const fx = i % w, fy = (i / w) | 0;
      for (let dy = -2; dy <= 2; dy++) {
        const ny = fy + dy;
        if (ny < 0 || ny >= h) continue;
        for (let dx = -2; dx <= 2; dx++) {
          const nx = fx + dx;
          if (nx >= 0 && nx < w) nf[ny * w + nx] = 1;
        }
      }
    }
    this.sweeping = true;
    this.holdKindled.length = 0;
    for (let y = h - 1; y >= 0; y--) {
      const dir = this.random() < .5 ? -1 : 1;
      let x = dir === 1 ? 0 : w - 1;
      for (let n = 0; n < w; n++, x += dir) {
        const i = y * w + x;
        if (!kind[i] || this.updated[i] === this.tick) continue;
        this.updated[i] = this.tick;
        this.react(i, x, y);
        // A fuel that just caught stays put until its flame comes due.
        if (kind[i] && !this.holdsKindled(i)) this.move(i, x, y);
      }
    }
    for (let n = 0; n < this.kindled.length; n += 3) {
      const i = this.kindled[n];
      if (this.kind[i] !== this.kindled[n + 1]) continue; // the fuel moved on meanwhile
      kindleNow(this, i, this.kindled[n + 2]);
      // A new flame holds still for its first step, so every neighbour sees it.
      this.updated[i] = this.tick + 1;
    }
    this.kindled.length = 0;
    this.sweeping = false;
  }

  // Bucket fill: replace the whole 4-connected region that shares the start
  // cell's material with `material`, using the preallocated BFS queue. The
  // walk stops at any cell of a different kind, so a one-cell wall seals the
  // chamber. Filling M.empty erases an area; filling it with a liquid or a
  // gas floods the room. Temperatures of the touched cells survive the swap.
  fill(startX: number, startY: number, material: Material) {
    const w = this.width;
    const x0 = Math.floor(startX), y0 = Math.floor(startY);
    if (x0 < 0 || y0 < 0 || x0 >= w || y0 >= this.height) return;
    const start = y0 * w + x0;
    const target = this.kind[start];
    if (target === material) return;
    const { kind, fillQueue: queue, fillSeen: seen } = this;
    const serial = ++this.fillGeneration;
    let read = 0, write = 1;
    queue[0] = start;
    seen[start] = serial;
    while (read < write) {
      const i = queue[read++];
      // Replacing one material with another keeps each cell's temperature;
      // pouring into vacuum brings the material at its own temperature.
      this.set(i, material, target ? this.temp[i] : materials[material].temperature);
      const x = i % w;
      if (x > 0 && kind[i - 1] === target && seen[i - 1] !== serial) {
        seen[i - 1] = serial; queue[write++] = i - 1;
      }
      if (x + 1 < w && kind[i + 1] === target && seen[i + 1] !== serial) {
        seen[i + 1] = serial; queue[write++] = i + 1;
      }
      if (i >= w && kind[i - w] === target && seen[i - w] !== serial) {
        seen[i - w] = serial; queue[write++] = i - w;
      }
      if (i + w < kind.length && kind[i + w] === target && seen[i + w] !== serial) {
        seen[i + w] = serial; queue[write++] = i + w;
      }
    }
  }

  /**
   * Apply a tool over a brush shape. Field tools (heat, cool, wind, press,
   * vacuum) also act once on every Air block the shape touches. `strength`
   * scales field tools (0.5 weak, 1 normal, 2 strong); `replace` limits
   * drawing to cells of that material (0 = draw into empty cells).
   */
  brush(cx: number, cy: number, radius: number, tool: Tool, material: Material, dx = 0, dy = 0,
    shape: BrushShape = 'circle', strength = 1, replace = 0) {
    if (tool === 'erase') this.emitters = this.emitters.filter(e => !inShape(e.x - cx, e.y - cy, radius, shape));
    const blocks = tool === 'wind' || tool === 'heat' || tool === 'cool' || tool === 'press' || tool === 'vacuum'
      ? new Set<number>() : null;
    shapeCells(cx, cy, radius, shape, this.width, this.height, (x, y) => {
      const i = y * this.width + x;
      this.applyTool(i, x, y, tool, material, cx, cy, strength, replace, false);
      if (blocks) blocks.add(this.air.map[i]);
    });
    if (!blocks) return;
    const { air } = this;
    for (const a of blocks) {
      if (tool === 'heat' || tool === 'cool') {
        const before = air.heat[a];
        air.heat[a] = brushTemperature(air.heat[a], (tool === 'heat' ? 10 : -8) * strength);
        // The brushed degrees count as a physical temperature gain for PV = nRT.
        air.thermalFlux[a] += air.heat[a] - before;
      } else if (tool === 'wind') {
        const len = Math.sqrt(dx * dx + dy * dy) || 1;
        air.u[a] = Math.min(5, Math.max(-5, air.u[a] + dx / len * 1.4 * strength));
        air.v[a] = Math.min(5, Math.max(-5, air.v[a] + dy / len * 1.4 * strength));
        air.pressure[a] = Math.min(8, air.pressure[a] + .8);
      } else {
        const push = (tool === 'press' ? .7 : -.7) * strength;
        air.pressure[a] = Math.max(-12, Math.min(12, air.pressure[a] + push));
      }
    }
  }

  /** One cell of a tool stroke. `solid` fills every cell (rectangles, no grain gaps). */
  private applyTool(i: number, x: number, y: number, tool: Tool, material: Material,
    cx: number, cy: number, strength: number, replace: number, solid: boolean) {
    const kind = this.kind[i];
    switch (tool) {
      case 'erase':
        if (kind) this.set(i, M.empty);
        return;
      case 'draw':
        if (replace) {
          if (kind === replace && replace !== material) this.set(i, material);
        } else if (kind === M.drain || kind === M.cloner) {
          // TPT's ctype draw: a material painted onto a drain becomes its
          // filter, onto a dispenser its feed; painting the component itself
          // clears it.
          if (material === kind) { this.meltProduct[i] = 0; this.latent[i] = 0; }
          else if (feedable(material, kind)) { this.meltProduct[i] = material; this.latent[i] = 0; }
        } else if (!kind && (solid || phase[material] === 'solid' || this.random() < .37)) this.set(i, material);
        return;
      case 'heat':
      case 'cool':
        if (kind) this.temp[i] = brushTemperature(this.temp[i], (tool === 'heat' ? 25 : -18) * strength);
        // Heating or cooling a filter on purpose retunes its band.
        if (kind === M.filter) this.content[i] = filterBands(this.temp[i]);
        return;
      case 'spark':
        this.spark(i);
        return;
      case 'mix': {
        // Stir: a loose cell trades places with a random loose or empty
        // neighbour up to two cells away. Solids stay put.
        if (!kind || phase[kind] === 'solid' || this.random() > .35 * strength) return;
        const nx = x + Math.floor(this.random() * 5) - 2, ny = y + Math.floor(this.random() * 5) - 2;
        if (nx < 0 || ny < 0 || nx >= this.width || ny >= this.height) return;
        const j = ny * this.width + nx;
        if (j !== i && phase[this.kind[j]] !== 'solid') this.swap(i, j);
        return;
      }
      case 'grav': {
        // Pull every free particle towards the brush centre, like the force
        // emitter's corridor but radial; the gravity solver is not touched.
        if (!kind || phase[kind] === 'solid') return;
        const ox = cx - x, oy = cy - y;
        const d = Math.sqrt(ox * ox + oy * oy);
        if (!d) return;
        this.drift[i] = clampSpeed(this.drift[i] + ox / d * .9 * strength);
        this.fall[i] = clampSpeed(this.fall[i] + oy / d * .9 * strength);
        return;
      }
      default:
        return;
    }
  }

  /**
   * Retrim a component cluster from the inspector: its housing temperature
   * (which is the setpoint of sensors and pumps) and/or its state, exactly
   * what heating the housing or a doped-silicon gate would do.
   */
  component(x: number, y: number, change: { temp?: number, state?: 0 | 1 }) {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    const i = y * this.width + x, k = this.kind[i] as Material;
    if (!COMPONENTS.has(k)) return;
    if (change.state === 0 || change.state === 1) {
      if (k === M.gravPump) this.setPump(i, change.state);
      else if (k === M.switch) this.setCluster(i, M.switch, change.state, !change.state ? j => { this.chargeUntil[j] = 0; } : undefined);
      else this.setCluster(i, k, change.state);
    }
    if (change.temp !== undefined && Number.isFinite(change.temp)) {
      const temp = clampTemperature(change.temp);
      const w = this.width, { kind, fillQueue: queue, fillSeen: seen } = this;
      const serial = ++this.fillGeneration;
      let read = 0, write = 1;
      queue[0] = i;
      seen[i] = serial;
      while (read < write) {
        const c = queue[read++];
        this.temp[c] = temp;
        const cx = c % w;
        for (const n of [cx > 0 ? c - 1 : -1, cx + 1 < w ? c + 1 : -1, c - w, c + w]) {
          if (n >= 0 && n < kind.length && kind[n] === k && seen[n] !== serial) { seen[n] = serial; queue[write++] = n; }
        }
      }
    }
  }

  /** Paint (color != 0) or wipe (color 0) the decoration of particles under a brush. */
  decorate(cx: number, cy: number, radius: number, shape: BrushShape, color: number) {
    shapeCells(cx, cy, radius, shape, this.width, this.height, (x, y) => {
      const i = y * this.width + x;
      if (this.kind[i]) this.decor[i] = color >>> 0;
    });
  }

  /** Add a label or replace the one with the same id; empty text removes it. */
  writeLabel(label: Label) {
    this.labels = this.labels.filter(l => l.id !== label.id);
    const text = String(label.text).slice(0, 120).trim();
    if (!text) return;
    const size = label.size === 0 || label.size === 2 ? label.size : 1;
    this.labels.push({ id: label.id | 0, x: Math.max(0, Math.min(this.width - 1, label.x | 0)), y: Math.max(0, Math.min(this.height - 1, label.y | 0)), text, size });
  }

  // ---- Linked chambers ------------------------------------------------------

  /** The passage side (0 left, 1 right) a move to (x, y) would cross, or -1. */
  private passage(x: number, y: number): -1 | 0 | 1 {
    if (y < 0 || y >= this.height) return -1;
    if (x < 0) return this.portals.left && !this.blockedLeft[y] ? 0 : -1;
    if (x >= this.width) return this.portals.right && !this.blockedRight[y] ? 1 : -1;
    return -1;
  }

  private depart(i: number, side: 0 | 1, y: number) {
    this.outbox.push({
      side, y, kind: this.kind[i], temp: this.temp[i], shade: this.shade[i], life: this.life[i],
      meltProduct: this.meltProduct[i], content: this.content[i], fall: this.fall[i], drift: this.drift[i],
      latent: this.latent[i], decor: this.decor[i],
    });
    this.set(i, M.empty);
  }

  /** Particles from a neighbour; they land at the start of the next step. */
  inject(list: Traveller[]) {
    for (const t of list) this.arrivals.push(t);
    // A neighbour that keeps pushing into a full edge loses the oldest.
    if (this.arrivals.length > 4000) this.arrivals.splice(0, this.arrivals.length - 4000);
  }

  /** How many arrivals still wait for room at the edge. */
  get waiting() {
    return this.arrivals.length;
  }

  /** Travelers in flight that never reached a cell: snapshots carry them,
   * so a resynced guest and the host keep walking one and the same world. */
  get pendingArrivals(): readonly Traveller[] { return this.arrivals; }

  /** Snapshot apply: the saved queues replace whatever was in flight here. */
  restoreArrivals(arrivals: Traveller[], outbox: Traveller[]) {
    this.arrivals.length = 0;
    this.outbox.length = 0;
    this.inject(arrivals);
    for (const t of outbox) this.outbox.push(t);
  }

  // Each arrival takes the first free cell at its edge near its row, at most
  // two cells in; the rest wait for the next step. A cell behind the edge is
  // only reachable while the border cell of that row lies open — arrivals
  // never teleport through a wall the neighbour pushed them against.
  private land() {
    if (!this.arrivals.length) return;
    const w = this.width, left: Traveller[] = [];
    for (const t of this.arrivals) {
      if (!(t.kind > 0 && t.kind < materials.length) || !Number.isFinite(t.y)) continue;
      let placed = false;
      for (let d = 0; d < 3 && !placed; d++) {
        const x = t.side === 0 ? d : w - 1 - d;
        for (const dy of [0, -1, 1, -2, 2]) {
          const y = Math.round(t.y) + dy;
          if (y < 0 || y >= this.height) continue;
          const i = y * w + x;
          if (this.kind[i]) continue;
          let open = true;
          for (let c = 0; c <= d; c++) {
            if (this.kind[y * w + (t.side === 0 ? c : w - 1 - c)]) { open = false; break; }
          }
          if (!open) continue;
          this.set(i, t.kind as Material, clampTemperature(t.temp), t.shade & 255);
          this.life[i] = t.life;
          this.meltProduct[i] = t.meltProduct;
          if (t.kind === M.gravPump || t.kind === M.gravityBomb) this.latchPump(i, t.content);
          else this.content[i] = t.content;
          this.fall[i] = clampSpeed(t.fall);
          this.drift[i] = clampSpeed(t.drift);
          this.latent[i] = t.latent;
          this.decor[i] = t.decor >>> 0;
          placed = true;
          break;
        }
      }
      if (!placed) left.push(t);
    }
    this.arrivals = left;
  }

  /**
   * Rows of an edge that cannot take arrivals now: any particle in the edge
   * cell (two pools meeting at an edge level out through the rows above the
   * lower surface instead of trading columns every step), or a long queue.
   */
  edgeMask(side: 0 | 1, paused = false) {
    const mask = new Uint8Array(this.height);
    const x = side === 0 ? 0 : this.width - 1;
    const full = paused || this.arrivals.length > 300;
    for (let y = 0; y < this.height; y++) mask[y] = full || this.kind[y * this.width + x] ? 1 : 0;
    return mask;
  }

  /** Set a cold fuse cell glowing: it smoulders 12 steps, then passes it on. */
  lightFuse(i: number) {
    if (this.life[i]) return;
    this.life[i] = 12;
    this.content[i] = 1;
    this.temp[i] = Math.max(this.temp[i], 450);
  }

  // A firework at the top of its flight bursts like TPT's FIRW: about thirty
  // embers of one colour, each thrown at 2–5 cells a step in a random
  // direction on top of half the shell's own speed, with a bang a little
  // stronger than a grain of gunpowder.
  private burst(i: number) {
    const w = this.width, x0 = i % w, y0 = (i - x0) / w;
    const hue = [3, 85, 170, 252][Math.floor(this.random() * 4)];
    const vx = this.drift[i] * .5, vy = this.fall[i] * .5;
    const ember = (j: number) => {
      this.shade[j] = hue + Math.floor(this.random() * 7) - 3;
      this.life[j] = 40 + this.random() * 30;
      const angle = this.random() * Math.PI * 2, speed = 2 + this.random() * 3;
      this.drift[j] = clampSpeed(vx + Math.cos(angle) * speed);
      this.fall[j] = clampSpeed(vy + Math.sin(angle) * speed);
      this.residual[j] = this.residualY[j] = 0;
    };
    const sparks = 27 + Math.floor(this.random() * 8);
    for (let n = 0, tries = 0; n < sparks && tries < 120; tries++) {
      const x = x0 + Math.floor(this.random() * 9) - 4, y = y0 + Math.floor(this.random() * 9) - 4;
      if (x < 0 || y < 0 || x >= w || y >= this.height) continue;
      const j = y * w + x;
      if (this.kind[j]) continue;
      this.set(j, M.spark, 900);
      ember(j);
      n++;
    }
    this.changeType(i, M.spark, 900);
    ember(i);
    this.air.push(this.air.map[i], 3);
  }

  /** A filled or outlined rectangle of material (or erasure), every cell solid. */
  rect(x0: number, y0: number, x1: number, y1: number, erase: boolean, material: Material, filled = true, replace = 0) {
    const left = Math.max(0, Math.min(x0, x1)), right = Math.min(this.width - 1, Math.max(x0, x1));
    const top = Math.max(0, Math.min(y0, y1)), bottom = Math.min(this.height - 1, Math.max(y0, y1));
    const outer = { left: Math.min(x0, x1), right: Math.max(x0, x1), top: Math.min(y0, y1), bottom: Math.max(y0, y1) };
    if (erase) this.emitters = this.emitters.filter(e => e.x < left || e.x > right || e.y < top || e.y > bottom);
    for (let y = top; y <= bottom; y++) {
      for (let x = left; x <= right; x++) {
        if (!filled && x !== outer.left && x !== outer.right && y !== outer.top && y !== outer.bottom) continue;
        this.applyTool(y * this.width + x, x, y, erase ? 'erase' : 'draw', material, 0, 0, 1, replace, true);
      }
    }
  }

}
