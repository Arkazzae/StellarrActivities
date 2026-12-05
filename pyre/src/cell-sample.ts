// One cell's worth of state, as a plain record. The cursor probe, the status
// bar and the pinned inspector read a cell through this, never through the
// World itself: in worker mode the chamber lives on another thread, and the
// worker answers cell questions with the very same record (see sim-worker-app
// .ts). Keeping the readers off World is what lets the page stay a view.
import { materials, type Material } from './materials.ts';
import type { World } from './world.ts';

export interface CellSample {
  kind: Material;
  temp: number;
  /** Component mode / dispenser portion, per World.content. */
  content: number;
  meltProduct: number;
  /** Charge deadline in ticks, 0 when idle (World.chargeUntil). */
  chargeUntil: number;
  life: number;
  drift: number;
  fall: number;
  // The air block under the cell: heat and the face velocities it carries.
  heat: number;
  airU: number;
  airV: number;
  airLift: number;
  airPressure: number;
  /** The quasi-static liquid head above the cell (World.columnLoad). */
  columnLoad: number;
  gravX: number;
  gravY: number;
  tick: number;
}

/** Reads one cell plus its air block and gravity column, for probe/inspect. */
export function sampleCell(world: World, x: number, y: number): CellSample {
  const i = y * world.width + x, a = world.air.map[i];
  return {
    kind: world.kind[i] as Material,
    temp: world.temp[i],
    content: world.content[i],
    meltProduct: world.meltProduct[i],
    chargeUntil: world.chargeUntil[i],
    life: world.life[i],
    drift: world.drift[i],
    fall: world.fall[i],
    heat: world.air.heat[a],
    airU: world.air.u[a],
    airV: world.air.v[a],
    airLift: world.air.lift[a],
    airPressure: world.air.pressure[a],
    columnLoad: world.columnLoad[i],
    gravX: world.gravity.gx[a],
    gravY: world.gravity.gy[a],
    tick: world.tick,
  };
}

/** World.pressureAt, from the sample: the block's air plus the liquid head. */
export function samplePressure(s: CellSample) {
  return s.airPressure + (s.kind !== 0 && materials[s.kind].phase !== 'gas' ? s.columnLoad : 0);
}