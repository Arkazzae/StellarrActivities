import { clampTemperature } from './temperature.ts';

// Pressure and heat live at cell centres. Each velocity belongs to the face
// on the right or bottom, so neighbouring cells share one flux.
export const AIR_CELL = 4;
/** One side's air column: pressure and temperature per block row. */
export interface EdgeAir { pressure: Float32Array; heat: Float32Array }

export class Air {
  readonly cols: number;
  readonly rows: number;
  readonly pressure: Float32Array;
  readonly u: Float32Array;
  readonly v: Float32Array;
  readonly solid: Uint8Array;
  readonly map: Int32Array;
  readonly heat: Float64Array;
  // Physical heat booked into a block since the last step(): particle exchange
  // and brush edits. Zeroed at the end of step(), like the advection heatDelta.
  readonly thermalFlux: Float32Array;
  private readonly heatDelta: Float32Array;
  /** Ambient temperature (°C) the air relaxes towards; set by World.configure(). */
  ambient = 20;
  /** Open chamber edges: the border blocks vent pressure and heat outside. */
  openEdges = false;
  /**
   * Linked chambers: the neighbour's edge column of pressure and heat (one
   * value per block row) beyond each side, so a pressure wave and warm air
   * cross the passage.
   */
  ghostLeft: EdgeAir | null = null;
  ghostRight: EdgeAir | null = null;
  private inflowLeft = new Float32Array(0);

  constructor(width: number, height: number) {
    this.cols = Math.ceil(width / AIR_CELL);
    this.rows = Math.ceil(height / AIR_CELL);
    const count = this.cols * this.rows;
    this.pressure = new Float32Array(count);
    this.u = new Float32Array(count);
    this.v = new Float32Array(count);
    this.solid = new Uint8Array(count);
    this.heat = new Float64Array(count).fill(20);
    this.heatDelta = new Float32Array(count);
    this.thermalFlux = new Float32Array(count);
    this.map = Int32Array.from({ length: width * height }, (_, i) =>
      Math.floor(i % width / AIR_CELL) + Math.floor(Math.floor(i / width) / AIR_CELL) * this.cols);
  }

  /** The air column along one side, for a linked neighbour's ghost. */
  edgeColumn(side: 0 | 1): EdgeAir {
    const pressure = new Float32Array(this.rows), heat = new Float32Array(this.rows);
    for (let y = 0; y < this.rows; y++) {
      const i = y * this.cols + (side === 0 ? 0 : this.cols - 1);
      pressure[y] = this.pressure[i];
      heat[y] = this.heat[i];
    }
    return { pressure, heat };
  }

  // A face towards a neighbour's ghost block: the same momentum rule as an
  // inner face, heat flowing one way only (the neighbour books its own half).
  private ghostFace(i: number, y: number, ghost: EdgeAir, flow: number, outward: number) {
    const openness = 1 - Math.min(1, this.solid[i] / 12);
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
    this.solid.fill(0);
    this.heat.fill(this.ambient);
    this.heatDelta.fill(0);
    this.thermalFlux.fill(0);
  }

  private face(i: number, j: number, velocity: Float32Array, vertical: boolean) {
    const openness = 1 - Math.min(1, Math.max(this.solid[i], this.solid[j]) / 12);
    const a = this.heat[i] - this.ambient, b = this.heat[j] - this.ambient;
    const lift = vertical ? Math.max(-.16, Math.min(.08, -(a + b) * .00032)) : 0;
    const flow = (.971 * velocity[i] + .30 * (this.pressure[i] - this.pressure[j]) + lift) * openness;
    velocity[i] = flow;
    // Donor-cell advection of temperature relative to the ambient baseline.
    // Bounding each face flux keeps a cell from exporting more heat than it has.
    const fraction = Math.min(.18, Math.max(-.18, flow * .16));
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
        if (x + 1 < cols) this.face(i, i + 1, u, false);
        else if (this.ghostRight) u[i] = this.ghostFace(i, y, this.ghostRight, u[i], 1);
        else u[i] = 0;
        if (x === 0 && this.ghostLeft) {
          if (this.inflowLeft.length !== rows) this.inflowLeft = new Float32Array(rows);
          this.inflowLeft[y] = this.ghostFace(i, y, this.ghostLeft, this.inflowLeft[y], -1);
        }
        if (y + 1 < rows) this.face(i, i + cols, v, true);
        else v[i] = 0;
      }
    }
    const { solid, thermalFlux } = this;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const i = y * cols + x;
        const incoming = (x ? u[i - 1] : this.ghostLeft ? this.inflowLeft[y] : 0) + (y ? v[i - cols] : 0);
        // PV = nRT at constant volume: every degree the gas gained this tick —
        // by advection/diffusion, particle exchange or the brush (but never the
        // passive sky leak) — pushes the pressure up proportionally. The top
        // block row is the open isobaric atmosphere, so it never books this.
        let next = pressure[i] * .985 + .42 * (incoming - u[i] - v[i]);
        if (y > 0 && solid[i] < 16) {
          next += .006 * (1 - solid[i] / 16) * (this.heatDelta[i] + thermalFlux[i]);
        }
        const border = this.openEdges && (x === 0 || x + 1 === cols || y + 1 === rows);
        if (border) next *= .9;
        pressure[i] = Math.max(-12, Math.min(12, next));
        const leak = y === 0 || border ? .025 : .0005;
        heat[i] = clampTemperature(this.ambient + (heat[i] + this.heatDelta[i] - this.ambient) * (1 - leak));
      }
    }
    thermalFlux.fill(0);
  }
}
