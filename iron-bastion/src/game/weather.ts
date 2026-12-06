import type { WeatherHudState, WeatherType } from './types.ts';

export interface WeatherSpec {
  id: WeatherType;
  name: string;
  shortLabel: string;
  bannerText: string;
  /** Multiplier applied to Fog of War vision radii (0..1) */
  visionMult: number;
  /** Multiplier applied to Radar/Sonar max range & reveal radius (0..1) */
  radarRangeMult: number;
  /** Multiplier applied to how long sonar pings stay locked on enemies */
  sonarRevealMult: number;
  /** Explored-but-not-visible fog darkness (higher in fog/storm) */
  exploredFogAlpha: number;
  /** Visual rain density 0..1 */
  rainIntensity: number;
  /** Visual drifting mist density 0..1 */
  fogIntensity: number;
  /** Visual storm darkness & lightning probability 0..1 */
  stormIntensity: number;
  /** Min/max duration in seconds before switching to a new weather front */
  minDuration: number;
  maxDuration: number;
  accentColor: string;
}

export const WEATHER_LIST: WeatherType[] = ['clear', 'light_rain', 'dense_fog', 'storm'];

export const WEATHER_SPECS: Record<WeatherType, WeatherSpec> = {
  clear: {
    id: 'clear',
    name: 'Bezchmurnie',
    shortLabel: 'Czysto',
    bannerText: 'ROZPOGODZENIE · PEŁNA WIDOCZNOŚĆ',
    visionMult: 1.0,
    radarRangeMult: 1.0,
    sonarRevealMult: 1.0,
    exploredFogAlpha: 0.54,
    rainIntensity: 0,
    fogIntensity: 0,
    stormIntensity: 0,
    minDuration: 24,
    maxDuration: 34,
    accentColor: '#fbbf24',
  },
  light_rain: {
    id: 'light_rain',
    name: 'Lekki deszcz',
    shortLabel: 'Deszcz',
    bannerText: 'ZMIANA POGODY · LEKKI DESZCZ',
    visionMult: 0.85,
    radarRangeMult: 0.86,
    sonarRevealMult: 0.9,
    exploredFogAlpha: 0.58,
    rainIntensity: 0.55,
    fogIntensity: 0.16,
    stormIntensity: 0,
    minDuration: 24,
    maxDuration: 36,
    accentColor: '#38bdf8',
  },
  dense_fog: {
    id: 'dense_fog',
    name: 'Gęsta mgła',
    shortLabel: 'Mgła',
    bannerText: 'NADCIĄGA GĘSTA MGŁA · SŁABA WIDOCZNOŚĆ',
    visionMult: 0.66,
    radarRangeMult: 0.72,
    sonarRevealMult: 0.78,
    exploredFogAlpha: 0.66,
    rainIntensity: 0,
    fogIntensity: 0.92,
    stormIntensity: 0,
    minDuration: 22,
    maxDuration: 32,
    accentColor: '#cbd5e1',
  },
  storm: {
    id: 'storm',
    name: 'Burza',
    shortLabel: 'Burza',
    bannerText: 'BURZA · ZAKŁÓCENIA RADARU I MGŁY WOJNY',
    visionMult: 0.72,
    radarRangeMult: 0.65,
    sonarRevealMult: 0.7,
    exploredFogAlpha: 0.64,
    rainIntensity: 1.0,
    fogIntensity: 0.42,
    stormIntensity: 1.0,
    minDuration: 20,
    maxDuration: 30,
    accentColor: '#818cf8',
  },
};

export interface WeatherState {
  current: WeatherType;
  previous: WeatherType;
  /** 0 -> 1 smooth transition blend between previous and current */
  transition: number;
  transitionDuration: number;
  /** Seconds remaining until the next weather shift */
  phaseTimer: number;
  /** Smoothly interpolated gameplay & visual channels */
  visionMult: number;
  radarRangeMult: number;
  sonarRevealMult: number;
  exploredFogAlpha: number;
  rainIntensity: number;
  fogIntensity: number;
  stormIntensity: number;
  /** Subtle brief lightning flash pulse during storms (0..1) */
  lightningAlpha: number;
  lightningCooldown: number;
}

export interface WeatherStepEvents {
  changedTo: WeatherType | null;
  thunderTriggered: boolean;
}

export interface EffectiveWeatherModifiers {
  visionMult: number;
  radarRangeMult: number;
  sonarRevealMult: number;
  exploredFogAlpha: number;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

export function isWeatherType(value: string | null | undefined): value is WeatherType {
  return value === 'clear' || value === 'light_rain' || value === 'dense_fog' || value === 'storm';
}

export function createWeatherState(initial: WeatherType = 'clear', rand = Math.random): WeatherState {
  const spec = WEATHER_SPECS[initial];
  const duration = spec.minDuration + rand() * (spec.maxDuration - spec.minDuration);
  return {
    current: initial,
    previous: initial,
    transition: 1,
    transitionDuration: 5.0,
    phaseTimer: duration,
    visionMult: spec.visionMult,
    radarRangeMult: spec.radarRangeMult,
    sonarRevealMult: spec.sonarRevealMult,
    exploredFogAlpha: spec.exploredFogAlpha,
    rainIntensity: spec.rainIntensity,
    fogIntensity: spec.fogIntensity,
    stormIntensity: spec.stormIntensity,
    lightningAlpha: 0,
    lightningCooldown: 4 + rand() * 5,
  };
}

export function setWeatherImmediate(
  state: WeatherState,
  type: WeatherType,
  rand = Math.random,
): void {
  const spec = WEATHER_SPECS[type];
  state.current = type;
  state.previous = type;
  state.transition = 1;
  state.phaseTimer = spec.minDuration + rand() * (spec.maxDuration - spec.minDuration);
  state.visionMult = spec.visionMult;
  state.radarRangeMult = spec.radarRangeMult;
  state.sonarRevealMult = spec.sonarRevealMult;
  state.exploredFogAlpha = spec.exploredFogAlpha;
  state.rainIntensity = spec.rainIntensity;
  state.fogIntensity = spec.fogIntensity;
  state.stormIntensity = spec.stormIntensity;
  state.lightningAlpha = 0;
  state.lightningCooldown = 3.5 + rand() * 4.5;
}

export function transitionWeatherTo(
  state: WeatherState,
  next: WeatherType,
  rand = Math.random,
  transitionDuration = 5.0,
): void {
  if (next === state.current) return;
  const spec = WEATHER_SPECS[next];
  state.previous = state.current;
  state.current = next;
  state.transition = 0;
  state.transitionDuration = Math.max(0.5, transitionDuration);
  state.phaseTimer = spec.minDuration + rand() * (spec.maxDuration - spec.minDuration);
}

/**
 * Picks a distinct atmospheric next weather front with natural progression:
 * e.g., clear -> rain/fog, rain -> fog/storm/clear, storm -> rain/clear.
 */
export function pickNextWeather(current: WeatherType, rand: () => number): WeatherType {
  const candidates: WeatherType[] =
    current === 'clear'
      ? ['light_rain', 'dense_fog', 'light_rain', 'storm']
      : current === 'light_rain'
        ? ['dense_fog', 'storm', 'clear']
        : current === 'dense_fog'
          ? ['light_rain', 'clear', 'storm']
          : ['light_rain', 'dense_fog', 'clear'];

  const idx = Math.floor(rand() * candidates.length) % candidates.length;
  return candidates[idx];
}

export function stepWeatherState(
  state: WeatherState,
  dt: number,
  rand: () => number,
): WeatherStepEvents {
  const events: WeatherStepEvents = {
    changedTo: null,
    thunderTriggered: false,
  };

  state.phaseTimer -= dt;
  if (state.phaseTimer <= 0) {
    const next = pickNextWeather(state.current, rand);
    transitionWeatherTo(state, next, rand, 5.0);
    events.changedTo = next;
  }

  if (state.transition < 1) {
    state.transition = Math.min(1, state.transition + dt / state.transitionDuration);
  }

  const blend = smoothstep(state.transition);
  const prevSpec = WEATHER_SPECS[state.previous];
  const currSpec = WEATHER_SPECS[state.current];

  state.visionMult = lerp(prevSpec.visionMult, currSpec.visionMult, blend);
  state.radarRangeMult = lerp(prevSpec.radarRangeMult, currSpec.radarRangeMult, blend);
  state.sonarRevealMult = lerp(prevSpec.sonarRevealMult, currSpec.sonarRevealMult, blend);
  state.exploredFogAlpha = lerp(prevSpec.exploredFogAlpha, currSpec.exploredFogAlpha, blend);
  state.rainIntensity = lerp(prevSpec.rainIntensity, currSpec.rainIntensity, blend);
  state.fogIntensity = lerp(prevSpec.fogIntensity, currSpec.fogIntensity, blend);
  state.stormIntensity = lerp(prevSpec.stormIntensity, currSpec.stormIntensity, blend);

  // Subtle distant storm lightning flash decay + rare trigger
  if (state.lightningAlpha > 0) {
    state.lightningAlpha = Math.max(0, state.lightningAlpha - dt * 2.8);
  }
  if (state.stormIntensity > 0.55) {
    state.lightningCooldown -= dt;
    if (state.lightningCooldown <= 0) {
      state.lightningAlpha = 0.85;
      state.lightningCooldown = 6.5 + rand() * 7.5;
      events.thunderTriggered = true;
    }
  }

  return events;
}

/**
 * Computes effective Fog of War & Radar multipliers.
 * Upgrading the tank's Radar ([4]) partially mitigates harsh weather interference
 * (12% penalty reduction per Radar level, up to 36% mitigation at Lv3).
 */
export function computeEffectiveWeatherModifiers(
  state: WeatherState,
  radarUpgradeLevel: number,
): EffectiveWeatherModifiers {
  const mitigation = Math.min(0.42, Math.max(0, radarUpgradeLevel) * 0.12);
  const visionPenalty = Math.max(0, 1 - state.visionMult);
  const radarPenalty = Math.max(0, 1 - state.radarRangeMult);
  const revealPenalty = Math.max(0, 1 - state.sonarRevealMult);

  return {
    visionMult: 1 - visionPenalty * (1 - mitigation),
    radarRangeMult: 1 - radarPenalty * (1 - mitigation),
    sonarRevealMult: 1 - revealPenalty * (1 - mitigation),
    exploredFogAlpha: state.exploredFogAlpha,
  };
}

export function buildWeatherHudState(
  state: WeatherState,
  radarUpgradeLevel: number,
): WeatherHudState {
  const eff = computeEffectiveWeatherModifiers(state, radarUpgradeLevel);
  const spec = WEATHER_SPECS[state.current];
  return {
    type: state.current,
    name: spec.name,
    shortLabel: spec.shortLabel,
    visionPct: Math.round(eff.visionMult * 100),
    radarPct: Math.round(eff.radarRangeMult * 100),
    transitioning: state.transition < 0.98,
  };
}
