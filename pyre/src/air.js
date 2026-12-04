import { clampTemperature } from './temperature.js';

// Pressure and heat live at cell centres. Each velocity belongs to the face
// on the right or bottom, so neighbouring cells share one flux.
export const AIR_CELL = 4;
/** One side's air column: pressure and temperature per block row. */
                                                                       

export class Air {
           cols        ;
           rows        ;
           pressure              ;
           u              ;
           v              ;
  // The buoyant updraft on the same faces as v. It carries heat and
  // particles but not the gas's pressure: convection is a closed loop, and a
  // hot plume rising out of a room must not drain its pressure into the sky.
           lift              ;
           solid            ;
  // Face occlusion masks: a solid lies, for the air, on the block face it is
  // nearest to (the two cells either side of a face line are its cells). So
  // each face carries four bits per transverse row of cells, one per cell
  // position (two on each side of the face line), set while a solid sits
  // there. A row is blocked when any of its four is set; a wall anywhere
  // along a face's two cells blocks every row, so air and heat cross that
  // face not at all: a one-cell-thick wall is airtight at every offset.
           maskU             ; // vertical faces, rows × (cols + 1)
           maskV             ; // horizontal faces, (rows + 1) × cols
  // sealedU/sealedV as a single byte per face, kept in step with the masks by
  // blockU/blockV/clearSeals. A move() particle samples all four neighbours'
  // seal; a byte read replaces a call plus the four-row bit test, at no cost
  // to keeping it exact.
           sealU            ;
           sealV            ;
           map            ;
           heat              ;
  // Physical heat booked into a block since the last step(): particle exchange
  // and brush edits. Zeroed at the end of step(), like the advection heatDelta.
           thermalFlux              ;
                   heatDelta              ;
  /** Ambient temperature (°C) the air relaxes towards; set by World.configure(). */
  ambient = 20;
  /** Open chamber edges: the border blocks vent pressure and heat outside. */
  openEdges = false;
  /**
   * Hot air rises only under gravity: 0 in a weightless chamber. A block
   * the gravity shield marks as inside a sealed cage (zone 2) is weightless
   * too, so warm air there does not convect.
   */
  buoyancy = 1;
  shield                    = null;
  /**
   * Held fields (frozen air; no pressure; no velocity; air off). Reactions
   * and moving particles act on the air only through push, relax, bleed,
   * blow and nudgeV, which respect these and the ±12 pressure limit.
   */
  holdPressure = false;
  holdVelocity = false;

  push(a        , dp        ) {
    if (!this.holdPressure) this.pressure[a] = Math.max(-12, Math.min(12, this.pressure[a] + dp));
  }

  /** Pull the pressure towards `target` by `rate` of the gap. */
  relax(a        , target        , rate        ) {
    if (!this.holdPressure) this.pressure[a] += (target - this.pressure[a]) * rate;
  }

  /** Keep only `keep` of the pressure (a drain venting the block). */
  bleed(a        , keep        ) {
    if (!this.holdPressure) this.pressure[a] *= keep;
  }

  blow(a        , du        , dv        , limit        ) {
    if (this.holdVelocity) return;
    this.u[a] = Math.max(-limit, Math.min(limit, this.u[a] + du));
    this.v[a] = Math.max(-limit, Math.min(limit, this.v[a] + dv));
  }

  /** Vertical push only, kept within [lo, hi]. */
  nudgeV(a        , dv        , lo        , hi        ) {
    if (!this.holdVelocity) this.v[a] = Math.max(lo, Math.min(hi, this.v[a] + dv));
  }

  /** A buoyant updraft (hot rock, a flame): lift, not a mass flow. */
  rise(a        , dv        , lo        , hi        ) {
    if (!this.holdVelocity) this.lift[a] = Math.max(lo, Math.min(hi, this.lift[a] + dv));
  }
  /**
   * Linked chambers: the neighbour's edge column of pressure and heat (one
   * value per block row) beyond each side, so a pressure wave and warm air
   * cross the passage.
   */
  ghostLeft                 = null;
  ghostRight                 = null;
          inflowLeft = new Float32Array(0);

  constructor(width        , height        ) {
    this.cols = Math.ceil(width / AIR_CELL);
    this.rows = Math.ceil(height / AIR_CELL);
    const count = this.cols * this.rows;
    this.pressure = new Float32Array(count);
    this.u = new Float32Array(count);
    this.v = new Float32Array(count);
    this.lift = new Float32Array(count);
    this.solid = new Uint8Array(count);
    this.maskU = new Uint16Array((this.cols + 1) * this.rows);
    this.maskV = new Uint16Array(this.cols * (this.rows + 1));
    this.sealU = new Uint8Array((this.cols + 1) * this.rows);
    this.sealV = new Uint8Array(this.cols * (this.rows + 1));
    this.heat = new Float64Array(count).fill(20);
    this.heatDelta = new Float32Array(count);
    this.thermalFlux = new Float32Array(count);
    this.map = Int32Array.from({ length: width * height }, (_, i) =>
      Math.floor(i % width / AIR_CELL) + Math.floor(Math.floor(i / width) / AIR_CELL) * this.cols);
  }

  /** The air column along one side, for a linked neighbour's ghost. */
  edgeColumn(side       )          {
    const pressure = new Float32Array(this.rows), heat = new Float32Array(this.rows);
    for (let y = 0; y < this.rows; y++) {
      const i = y * this.cols + (side === 0 ? 0 : this.cols - 1);
      pressure[y] = this.pressure[i];
      heat[y] = this.heat[i];
    }
    return { pressure, heat };
  }

  /**
   * World's set/shift paths flag one cell of one face row as covered.
   * `pos` 0–1 are the two cells before the face line (0 nearest), 2–3 the
   * two after it (2 nearest).
   */
  blockU(face        , row        , pos        , on         ) {
    const m = on ? this.maskU[face] |= 1 << (row * 4 | pos) : this.maskU[face] &= ~(1 << (row * 4 | pos));
    this.sealU[face] = Air.sealed(m) ? 1 : 0;
  }

  blockV(face        , col        , pos        , on         ) {
    const m = on ? this.maskV[face] |= 1 << (col * 4 | pos) : this.maskV[face] &= ~(1 << (col * 4 | pos));
    this.sealV[face] = Air.sealed(m) ? 1 : 0;
  }

  /** Wipe both face masks and their sealed bytes together (bulk rebuilds). */
  clearSeals() {
    this.maskU.fill(0);
    this.maskV.fill(0);
    this.sealU.fill(0);
    this.sealV.fill(0);
  }

  /** How many of the face's four rows a wall covers. */
          static covered(mask        ) {
    return (mask & 0xf ? 1 : 0) + (mask & 0xf0 ? 1 : 0) + (mask & 0xf00 ? 1 : 0) + (mask & 0xf000 ? 1 : 0);
  }

  /** A fully covered face: nothing, not even a pressure shock, crosses it.
   *  All four row-nibbles carry a bit; the fold drops each onto its low bit. */
          static sealed(mask        ) {
    const fold = mask | mask >>> 1 | mask >>> 2 | mask >>> 3;
    return (fold & 0x1111) === 0x1111;
  }

  sealedU(face        ) { return this.sealU[face] === 1; }

  sealedV(face        ) { return this.sealV[face] === 1; }

  // A face towards a neighbour's ghost block: the same momentum rule as an
  // inner face, heat flowing one way only (the neighbour books its own half).
          ghostFace(i        , y        , ghost         , flow        , outward        , mask        ) {
    const openness = Math.min(1 - Math.min(1, this.solid[i] / 12), 1 - Air.covered(mask) / 4);
    const next = Math.max(-4, Math.min(4, (.971 * flow + .30 * outward * (this.pressure[i] - (ghost.pressure[y] || 0))) * openness));
    const a = this.heat[i] - this.ambient, b = (Number.isFinite(ghost.heat[y]) ? ghost.heat[y] : this.ambient) - this.ambient;
    const fraction = Math.min(.18, Math.max(-.18, next * outward * .16));
    this.heatDelta[i] -= fraction * (fraction > 0 ? a : b) + .034 * openness * (a - b);
    return next;
  }

  reset() {
    this.pressure.fill(0);
    this.u.fill(0);
    this.v.fill(0);
    this.lift.fill(0);
    this.solid.fill(0);
    this.clearSeals();
    this.heat.fill(this.ambient);
    this.heatDelta.fill(0);
    this.thermalFlux.fill(0);
  }

          face(i        , j        , velocity              , vertical         , mask        ) {
    const openness = Math.min(1 - Math.min(1, Math.max(this.solid[i], this.solid[j]) / 12), 1 - Air.covered(mask) / 4);
    const a = this.heat[i] - this.ambient, b = this.heat[j] - this.ambient;
    const calm = !this.buoyancy || (this.shield !== null && ((this.shield[i] & 3) === 2 || (this.shield[j] & 3) === 2));
    // The velocity keeps 92% a step: enough for blast winds to carry, damped
    // enough that a pressure pulse in a sealed pocket stops sloshing within
    // a couple of seconds instead of ringing (the pressure itself is kept).
    const flow = (.92 * velocity[i] + .30 * (this.pressure[i] - this.pressure[j])) * openness;
    velocity[i] = flow;
    let carry = flow;
    if (vertical) {
      const buoy = calm ? 0 : Math.max(-.16, Math.min(.08, -(a + b) * .00032));
      // No pressure holds the updraft back, so it is damped harder (a
      // steady plume of about a block a step at the most).
      this.lift[i] = (.85 * this.lift[i] + buoy) * openness;
      carry += this.lift[i];
    }
    // Donor-cell advection of temperature relative to the ambient baseline,
    // with the updraft. Bounding each face flux keeps a cell from exporting
    // more heat than it has.
    const fraction = Math.min(.18, Math.max(-.18, carry * .16));
    const transfer = fraction * (fraction > 0 ? a : b) + .034 * openness * (a - b);
    this.heatDelta[i] -= transfer;
    this.heatDelta[j] += transfer;
  }

  step() {
    const { cols, rows, pressure, heat, u, v } = this;
    this.heatDelta.fill(0);
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const i = y * cols + x;
        const faceU = y * (cols + 1) + x;
        if (x + 1 < cols) this.face(i, i + 1, u, false, this.maskU[faceU + 1]);
        else if (this.ghostRight) u[i] = this.ghostFace(i, y, this.ghostRight, u[i], 1, this.maskU[y * (cols + 1) + cols]);
        else u[i] = 0;
        if (x === 0 && this.ghostLeft) {
          if (this.inflowLeft.length !== rows) this.inflowLeft = new Float32Array(rows);
          this.inflowLeft[y] = this.ghostFace(i, y, this.ghostLeft, this.inflowLeft[y], -1, this.maskU[y * (cols + 1)]);
        }
        if (y + 1 < rows) this.face(i, i + cols, v, true, this.maskV[(y + 1) * cols + x]);
        else v[i] = 0;
      }
    }
    const { solid, thermalFlux } = this;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const i = y * cols + x;
        const incoming = (x ? u[i - 1] : this.ghostLeft ? this.inflowLeft[y] : 0) + (y ? v[i - cols] : 0);
        // Pressure is all but conserved: the face fluxes only move it between
        // blocks, and it leaves the chamber where the chamber is open — the top block
        // row is the open sky, relaxing towards ambient as TPT's border cells
        // do, and with open edges so are the sides and the floor. A sealed
        // vessel keeps its pressure for good.
        const border = this.openEdges && (x === 0 || x + 1 === cols || y + 1 === rows);
        const leak = y === 0 || border ? .025 : .0005;
        const before = heat[i];
        heat[i] = clampTemperature(this.ambient + (before + this.heatDelta[i] - this.ambient) * (1 - leak));
        // A whisper of loss everywhere, TPT's AIR_PLOSS (0.9999 a frame).
        let next = pressure[i] * .99985 + .42 * (incoming - u[i] - v[i]);
        // PV = nRT at constant volume: the pressure follows the heat the gas
        // really gains or loses — from particles and the brush (thermalFlux)
        // and to the ambient (the leak) — so warm air pressing on a lid lets
        // go as it cools. Heat the wind carries from block to block travels
        // with its gas, whose pressure the face fluxes already move, so it is
        // not booked again: that would leave every room a hot plume rises out
        // of short of pressure. The open sky row is isobaric and books none.
        if (y > 0 && solid[i] < 16) {
          const leakDelta = heat[i] - (before + this.heatDelta[i]);
          next += .006 * (1 - solid[i] / 16) * (thermalFlux[i] + leakDelta);
        }
        if (y === 0 || border) next *= .8;
        pressure[i] = Math.max(-12, Math.min(12, next));
      }
    }
    thermalFlux.fill(0);
  }
}
