import { M, materials, type Material, type Phase, type View } from './materials.ts';
import { formatTemperature } from './temperature.ts';
import { s } from './i18n.ts';
import { samplePressure, type CellSample } from './cell-sample.ts';
import { pumpStrength } from './gravity.ts';

// What sits in one cell, read the same way by the cursor probe, the status
// bar and (later) the pinned inspector. Readers take a CellSample, never the
// World: in worker mode the chamber lives on another thread and the worker
// answers with the very same record.
export interface Reading {
  kind: Material;
  name: string;
  // Live mode of a switchable component and what a dispenser holds.
  detail: string;
  // The value for the active view: temperature, pressure or gravity.
  value: string;
}

const switchable = new Set<number>([M.switch, M.gravPump, M.pump, M.tempSensor, M.pressureSensor, M.cloner, M.drain, M.piston]);

export function probe(sample: CellSample, view: View): Reading {
  const k = sample.kind;
  const thresholded = k === M.tempSensor || k === M.pressureSensor;
  const parts: string[] = [];
  if (k === M.cloner && sample.meltProduct) parts.push('→ ' + materials[sample.meltProduct].name);
  if (switchable.has(k)) {
    parts.push(sample.content
      ? (thresholded ? s.probe.over : k === M.piston ? s.probe.out : s.probe.on)
      : (thresholded ? s.probe.under : k === M.piston ? s.probe.in : s.probe.off));
  }
  const value = view === 'pressure' ? samplePressure(sample).toFixed(2).replace('.', ',').replace('-', '−') + s.probe.unit
    : view === 'gravity' ? s.probe.gravityAt + Math.sqrt(sample.gravX * sample.gravX + sample.gravY * sample.gravY).toFixed(2).replace('.', ',')
      : formatTemperature(k ? sample.temp : sample.heat);
  return { kind: k, name: materials[k].name, detail: parts.join(' · '), value };
}

// ---- The pinned inspector ---------------------------------------------------
export interface Setpoint {
  label: string;
  /** In the setpoint's own unit (°C for the temperature sensor, j.u. otherwise). */
  value: number;
  text: string;
  step: number;
  /** The housing temperature that encodes a setpoint value. */
  toTemp(value: number): number;
  note: string;
}
export interface ComponentInfo {
  stateLabel: string;
  states: [string, string];
  state: 0 | 1;
  setpoint: Setpoint | null;
  live: string;
}
export interface Inspection {
  kind: Material;
  name: string;
  phase: string;
  temp: number;
  pressure: number;
  /** Cells per step, and the heading in degrees (0 = right, 90 = down). */
  speed: number;
  heading: number;
  /** Seconds left for short-lived matter (fire, smoke, plasma), else null. */
  life: number | null;
  component: ComponentInfo | null;
}

// Słowo fazy czytane z katalogu przy każdym odczycie; pustą komórkę inspektor
// nazywa powietrzem, nie próżnią.
const phaseWord = (phase: Phase) => phase === 'empty' ? s.probe.air : s.phases[phase];
const fieldText = (q: number) => q.toFixed(2).replace('.', s.probe.decimal);
export const pressureText = (p: number) => Math.abs(p) < .005 ? s.probe.zeroUnits : (p > 0 ? '+' : '−') + Math.abs(p).toFixed(2).replace('.', ',') + s.probe.unit;
const HZ = 40;

export function inspect(sample: CellSample): Inspection {
  const k = sample.kind;
  const temp = k ? sample.temp : sample.heat;
  const vx = k ? sample.drift : sample.airU, vy = k ? sample.fall : sample.airV + sample.airLift;
  const life = (k === M.fire || k === M.smoke || k === M.plasma) && sample.life ? sample.life / HZ : null;
  return {
    kind: k, name: materials[k].name, phase: phaseWord(materials[k].phase), temp,
    pressure: samplePressure(sample), speed: Math.sqrt(vx * vx + vy * vy), heading: Math.atan2(vy, vx) * 180 / Math.PI,
    life, component: componentInfo(sample, k),
  };
}

function componentInfo(sample: CellSample, k: Material): ComponentInfo | null {
  const t = sample.temp, on = sample.content ? 1 : 0;
  const firing = sample.chargeUntil > sample.tick;
  const ju = (t0: number) => (t0 - 20) * .05;
  const fromJu = (v: number) => 20 + v / .05;
  switch (k) {
    case M.tempSensor:
      return {
        stateLabel: s.probe.mode, states: [s.probe.overThreshold, s.probe.underThreshold], state: on as 0 | 1, live: firing ? s.probe.sends : s.probe.waits,
        setpoint: { label: s.probe.threshold, value: t, text: formatTemperature(t), step: 5, toTemp: v => v, note: s.probe.savedAsShell },
      };
    case M.pressureSensor:
      return {
        stateLabel: s.probe.mode, states: [s.probe.overThreshold, s.probe.underThreshold], state: on as 0 | 1, live: firing ? s.probe.sends : s.probe.waits,
        setpoint: { label: s.probe.threshold, value: ju(t), text: pressureText(ju(t)), step: .05, toTemp: fromJu, note: s.probe.shell(formatTemperature(t)) },
      };
    case M.pump: {
      const target = Math.max(-10, Math.min(10, ju(t)));
      return {
        stateLabel: s.probe.state, states: [s.probe.offCap, s.probe.onCap], state: on as 0 | 1, live: s.probe.block + pressureText(sample.airPressure),
        setpoint: { label: s.probe.setpoint, value: target, text: pressureText(target), step: .1, toTemp: fromJu, note: s.probe.shell(formatTemperature(t)) },
      };
    }
    case M.switch:
      return { stateLabel: s.probe.state, states: [s.probe.open, s.probe.closed], state: on as 0 | 1, live: on ? s.probe.passes : s.probe.breaks, setpoint: null };
    case M.piston:
      return { stateLabel: s.probe.state, states: [s.probe.retract, s.probe.extend], state: on as 0 | 1, live: '', setpoint: null };
    case M.gravPump: {
      // The housing temperature is the field: warm attracts, cold repels.
      const q = pumpStrength(t);
      return {
        stateLabel: s.probe.state, states: [s.probe.offCap, s.probe.onCap], state: on as 0 | 1, live: '', setpoint: {
          label: s.probe.fieldStrength, value: q, step: .5, note: s.probe.shell(formatTemperature(t)),
          text: q > 0 ? s.probe.attracts(fieldText(q)) : q < 0 ? s.probe.repels(fieldText(-q)) : s.probe.noField,
          toTemp: v => v > 0 ? Math.max(2, Math.min(14, v) / .045) : v < 0 ? Math.min(-2, Math.max(-14, v) / .06) : 0,
        },
      };
    }
    case M.cloner:
    case M.drain:
      return {
        stateLabel: s.probe.state, states: [s.probe.offCap, s.probe.onCap], state: on as 0 | 1, setpoint: null,
        live: k === M.cloner ? (sample.meltProduct ? s.probe.feeds + materials[sample.meltProduct].name : '')
          : sample.meltProduct ? s.probe.catches + materials[sample.meltProduct].name : s.probe.catchesAll,
      };
    default:
      return null;
  }
}

// One line for the status bar: "Lawa · 1150 °C · x 350 · y 195".
export function probeLine(r: Reading, x: number, y: number) {
  return [r.name, r.detail, r.value, 'x ' + x + ' · y ' + y].filter(Boolean).join(' · ');
}

// Polish counting forms: 1 cząstka, 2–4 cząstki, 5+ cząstek (12–14 cząstek).
export function particles(n: number) {
  const tens = n % 100, ones = n % 10;
  // Katalog widzi tylko przedziały 1 / 2–4 / reszta, a polszczyzna każe 22 czy
  // 1934 liczyć jak "2–4" — formę wyznacza więc rachunek poniżej, katalog tylko
  // podaje słowo w wybranej formie.
  const few = ones >= 2 && ones <= 4 && (tens < 12 || tens > 14);
  return new Intl.NumberFormat('pl-PL').format(n) + ' ' + s.probe.particle(n === 1 ? 1 : few ? 3 : 5);
}