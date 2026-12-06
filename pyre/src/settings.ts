// Simulation settings that belong to a chamber: they travel in snapshots and,
// in a shared chamber, change only through a session command. Display
// preferences (temperature scale) live in the UI, not here.
import { MAX_TEMPERATURE, MIN_TEMPERATURE } from './temperature.ts';

export type GravityMode = 'down' | 'off' | 'radial' | 'custom';
export type EdgeMode = 'wall' | 'void' | 'loop';
/**
 * on: full air model · no-pressure: pressure held at zero · no-velocity: wind
 * held at zero · off: both held at zero · frozen: the air keeps its last state.
 */
export type AirMode = 'on' | 'no-pressure' | 'no-velocity' | 'off' | 'frozen';

export interface SimSettings {
  gravity: GravityMode;
  edges: EdgeMode;
  air: AirMode;
  /** Ambient temperature in °C: the air relaxes towards it. */
  ambient: number;
  /** Simulation speed as a multiple of 40 steps per second (¼× to 4×). */
  tempo: number;
  /**
   * The direction custom gravity falls in, as an x/y pair (any magnitude;
   * the engine normalises it, and 0/0 holds everything weightless). TPT's
   * custom gravity is a raw pair too — set there only from Lua; Pyre gives
   * it a dial of its own.
   */
  customGravity: [number, number];
  /**
   * TPT's Newtonian gravity, as its own enable and not a mode: when it is
   * on, the mass sources feed the gravity solver and the field pulls the
   * loose particles — with the antipowder answering it backwards, as TPT's
   * ANAR NewtonianGravity −1 says. TPT's sources are the gravitons, the
   * black and white holes, the gravity bomb and the gravity pump; Pyre's
   * are its gravPump and gravityBomb. Off, the solver rests and the field
   * pushes on nothing — TPT's EnableNewtonianGravity(false), where the
   * solver is destroyed and gravOut rests at zero. Pyre keeps it on by
   * default, unlike TPT's off-by-default prefs: Pyre's stabiliser and bomb
   * are palette citizens, not niche elements, and a loaded chamber must
   * keep its field.
   */
  newtonianGravity: boolean;
}

export const DEFAULT_SETTINGS: Readonly<SimSettings> = Object.freeze({
  gravity: 'down', edges: 'wall', air: 'on', ambient: 20, tempo: 1,
  customGravity: [0, 1] as [number, number],
  newtonianGravity: true,
});

// Radial and custom gravity are in: their "down" is a direction — towards
// the world's centre for radial, a set vector for custom — projected onto
// weight, ember fall and gas buoyancy, with the vertical-only machinery
// (column load, liquid levels) standing down while either rules. The looping
// edge still needs the engine to stop assuming that "down" is i + width
// everywhere, so it is listed for the UI but not accepted yet.
export const GRAVITY_MODES: readonly GravityMode[] = ['down', 'off', 'radial', 'custom'];
export const EDGE_MODES: readonly EdgeMode[] = ['wall', 'void', 'loop'];
export const AIR_MODES: readonly AirMode[] = ['on', 'no-pressure', 'no-velocity', 'off', 'frozen'];
export const SUPPORTED_GRAVITY: readonly GravityMode[] = ['down', 'off', 'radial', 'custom'];
export const SUPPORTED_EDGES: readonly EdgeMode[] = ['wall', 'void'];
export const TEMPOS: readonly number[] = [.25, .5, 1, 2, 4];
export const AMBIENT_RANGE: readonly [number, number] = [-50, 200];

const pick = <T>(value: unknown, allowed: readonly T[], fallback: T) =>
  allowed.includes(value as T) ? value as T : fallback;

/** Keep only values the engine can run; anything else falls back to the current value. */
export function normalizeSettings(next: Partial<SimSettings> | Record<string, unknown>, current: SimSettings = DEFAULT_SETTINGS): SimSettings {
  const ambient = Number(next.ambient);
  const tempo = Number(next.tempo);
  const cg = (next as Partial<SimSettings>).customGravity;
  const customGravity: [number, number] = Array.isArray(cg) && cg.length === 2 &&
    Number.isFinite(Number(cg[0])) && Number.isFinite(Number(cg[1]))
    ? [Number(cg[0]), Number(cg[1])]
    : current.customGravity;
  return {
    gravity: pick(next.gravity, SUPPORTED_GRAVITY, current.gravity),
    edges: pick(next.edges, SUPPORTED_EDGES, current.edges),
    air: pick(next.air, AIR_MODES, current.air),
    ambient: Number.isFinite(ambient)
      ? Math.max(Math.max(MIN_TEMPERATURE, AMBIENT_RANGE[0]), Math.min(Math.min(MAX_TEMPERATURE, AMBIENT_RANGE[1]), ambient))
      : current.ambient,
    tempo: pick(tempo, TEMPOS, current.tempo),
    customGravity,
    newtonianGravity: typeof next.newtonianGravity === 'boolean' ? next.newtonianGravity : current.newtonianGravity,
  };
}

export const sameSettings = (a: SimSettings, b: SimSettings) =>
  a.gravity === b.gravity && a.edges === b.edges && a.air === b.air && a.ambient === b.ambient && a.tempo === b.tempo &&
  a.customGravity[0] === b.customGravity[0] && a.customGravity[1] === b.customGravity[1] &&
  a.newtonianGravity === b.newtonianGravity;

/** One step faster (dir 1) or slower (dir −1) through TEMPOS, held at both ends. */
export function shiftTempo(tempo: number, dir: 1 | -1) {
  const at = TEMPOS.includes(tempo) ? TEMPOS.indexOf(tempo) : TEMPOS.indexOf(1);
  return TEMPOS[Math.max(0, Math.min(TEMPOS.length - 1, at + dir))];
}

/** Simulated time for a step count, as m:ss (h:mm:ss past an hour). 40 steps are a second. */
export function clockText(tick: number) {
  const total = Math.floor(tick / 40);
  const h = Math.floor(total / 3600), m = Math.floor(total / 60) % 60, sec = String(total % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}
