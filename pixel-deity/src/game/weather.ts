import type { GlobalWeatherState, WeatherType, WorldState } from './types.ts';
import { createRng, isWaterTile, type Rng } from './worldGen.ts';

export interface WeatherProfile {
  state: WeatherType;
  label: string;
  shortLabel: string;
  description: string;
  /** Multiplier for farm crop maturation, tilling eagerness, and harvest speed (>1 faster, <1 slower) */
  cropGrowthMult: number;
  /** Multiplier for harvested crop food output (>1 bountiful, <1 storm-damaged) */
  cropYieldMult: number;
  /** Multiplier for ship sailing speed over water (1.0 clear, 0.85 rainy, 0.50 stormy) */
  seaSpeedMult: number;
  /** Multiplier for unit swimming speed in water */
  swimSpeedMult: number;
  /** Multiplier for fishing boat catch efficiency */
  fishingCatchMult: number;
  /** Multiplier for ambient cloud drift speed */
  cloudSpeedMult: number;
  /** Multiplier for fire suppression speed */
  fireDecayMult: number;
  /** Target visual atmospheric intensity (0 clear, 0.65 rainy, 1.0 stormy) */
  targetIntensity: number;
  /** Horizontal wind velocity for rain slant and sea spray */
  targetWindX: number;
  minDuration: number;
  maxDuration: number;
}

export const WEATHER_PROFILES: Record<WeatherType, WeatherProfile> = {
  clear: {
    state: 'clear',
    label: 'Słonecznie',
    shortLabel: 'Pogoda',
    description: 'Czyste niebo — stabilne plony i pełna sprawność żeglugi',
    cropGrowthMult: 1.0,
    cropYieldMult: 1.0,
    seaSpeedMult: 1.0,
    swimSpeedMult: 1.0,
    fishingCatchMult: 1.0,
    cloudSpeedMult: 1.0,
    fireDecayMult: 1.0,
    targetIntensity: 0,
    targetWindX: 0.35,
    minDuration: 38,
    maxDuration: 58,
  },
  rainy: {
    state: 'rainy',
    label: 'Deszcz',
    shortLabel: 'Deszcz',
    description: 'Obfity deszcz — szybszy wzrost plonów (+35%), trudniejsza żegluga (-15%)',
    cropGrowthMult: 1.45,
    cropYieldMult: 1.35,
    seaSpeedMult: 0.85,
    swimSpeedMult: 0.9,
    fishingCatchMult: 0.9,
    cloudSpeedMult: 1.55,
    fireDecayMult: 2.8,
    targetIntensity: 0.62,
    targetWindX: 1.35,
    minDuration: 26,
    maxDuration: 42,
  },
  stormy: {
    state: 'stormy',
    label: 'Burza',
    shortLabel: 'Burza',
    description: 'Gwałtowna nawałnica — słabsze plony (-25%) i sztorm na morzu (-50% żeglugi)',
    cropGrowthMult: 0.72,
    cropYieldMult: 0.75,
    seaSpeedMult: 0.5,
    swimSpeedMult: 0.65,
    fishingCatchMult: 0.6,
    cloudSpeedMult: 2.45,
    fireDecayMult: 3.5,
    targetIntensity: 1.0,
    targetWindX: 2.75,
    minDuration: 18,
    maxDuration: 30,
  },
};

export const WEATHER_CYCLE_ORDER: readonly WeatherType[] = ['clear', 'rainy', 'stormy'];

export interface WeatherStepHooks {
  emitParticle?: (
    x: number,
    y: number,
    vx: number,
    vy: number,
    color: string,
    size: number,
    life: number
  ) => void;
  pushEvent?: (world: WorldState, text: string, kind: 'kingdom' | 'war' | 'disaster' | 'peace') => void;
  onThunder?: () => void;
}

// Isolated per-world RNG so weather transitions never perturb existing ecosystem/economy deterministic RNG streams
const weatherRngCache = new WeakMap<WorldState, Rng>();

function getWeatherRng(world: WorldState): Rng {
  let rng = weatherRngCache.get(world);
  if (!rng) {
    rng = createRng((world.seed ^ 0x57e47a) >>> 0);
    weatherRngCache.set(world, rng);
  }
  return rng;
}

export function createInitialWeather(initialState: WeatherType = 'clear'): GlobalWeatherState {
  const profile = WEATHER_PROFILES[initialState];
  const duration = (profile.minDuration + profile.maxDuration) * 0.5;
  return {
    state: initialState,
    timer: duration,
    duration,
    intensity: profile.targetIntensity,
    windX: profile.targetWindX,
    lightningCooldown: 3.5,
    boltAlpha: 0,
  };
}

export function ensureWeatherState(world: WorldState): GlobalWeatherState {
  if (!world.weather) {
    world.weather = createInitialWeather('clear');
  }
  return world.weather;
}

export function getWeatherProfile(world: WorldState): WeatherProfile {
  const state: WeatherType = world.weather?.state ?? 'clear';
  return WEATHER_PROFILES[state] ?? WEATHER_PROFILES.clear;
}

/**
 * Explicitly switches global weather to the target state, resetting its phase timer
 * and optionally logging a world chronicle announcement.
 */
export function setGlobalWeather(
  world: WorldState,
  nextState: WeatherType,
  options?: {
    announce?: boolean;
    instantVisual?: boolean;
    pushEvent?: WeatherStepHooks['pushEvent'];
  }
): GlobalWeatherState {
  const weather = ensureWeatherState(world);
  const rng = getWeatherRng(world);
  const profile = WEATHER_PROFILES[nextState];
  const duration = profile.minDuration + rng() * (profile.maxDuration - profile.minDuration);
  const changed = weather.state !== nextState;

  weather.state = nextState;
  weather.duration = duration;
  weather.timer = duration;
  weather.lightningCooldown = nextState === 'stormy' ? 2.2 + rng() * 3.0 : 4.0;
  if (options?.instantVisual) {
    weather.intensity = profile.targetIntensity;
    weather.windX = profile.targetWindX;
  }

  if (changed && options?.announce && options.pushEvent) {
    const msg =
      nextState === 'stormy'
        ? 'Nad światem rozpętała się gwałtowna burza! Statki zwalniają na wzburzonym morzu.'
        : nextState === 'rainy'
          ? 'Spadł ożywczy deszcz — uprawy na polach rosną znacznie szybciej.'
          : 'Niebo rozpogodziło się — żegluga i zbiory wracają do normy.';
    options.pushEvent(world, msg, nextState === 'stormy' ? 'disaster' : 'peace');
  }

  return weather;
}

/**
 * Cycles weather manually: clear -> rainy -> stormy -> clear.
 */
export function cycleGlobalWeather(
  world: WorldState,
  pushEvent?: WeatherStepHooks['pushEvent']
): GlobalWeatherState {
  const current = ensureWeatherState(world).state;
  const idx = WEATHER_CYCLE_ORDER.indexOf(current);
  const next = WEATHER_CYCLE_ORDER[(idx + 1) % WEATHER_CYCLE_ORDER.length];
  return setGlobalWeather(world, next, { announce: true, pushEvent });
}

/**
 * Chooses the next natural weather phase using realistic meteorological transitions:
 * - Clear usually shifts into Rainy (82%) or sudden squall Stormy (18%)
 * - Rainy either intensifies to Stormy (42%) or clears up to Clear (58%)
 * - Stormy eases back to Rainy (68%) or breaks straight to Clear (32%)
 */
export function pickNextWeatherState(current: WeatherType, rng: Rng): WeatherType {
  const roll = rng();
  if (current === 'clear') {
    return roll < 0.82 ? 'rainy' : 'stormy';
  }
  if (current === 'rainy') {
    return roll < 0.42 ? 'stormy' : 'clear';
  }
  return roll < 0.68 ? 'rainy' : 'clear';
}

/**
 * Advances global weather state, smooth visual blending, rain soil hydration,
 * fire suppression, and periodic storm lightning strikes.
 */
export function stepGlobalWeather(
  world: WorldState,
  dt: number,
  hooks?: WeatherStepHooks
): void {
  if (dt <= 0) return;
  const weather = ensureWeatherState(world);
  const rng = getWeatherRng(world);
  const profile = WEATHER_PROFILES[weather.state];

  // Smoothly interpolate visual intensity & wind vector for organic transitions
  const blend = Math.min(1, dt * 1.45);
  weather.intensity += (profile.targetIntensity - weather.intensity) * blend;
  weather.windX += (profile.targetWindX - weather.windX) * blend;

  if ((weather.boltAlpha ?? 0) > 0) {
    weather.boltAlpha = Math.max(0, (weather.boltAlpha ?? 0) - dt * 3.4);
  }

  // Automatic meteorological cycle countdown
  weather.timer -= dt;
  if (weather.timer <= 0) {
    const next = pickNextWeatherState(weather.state, rng);
    setGlobalWeather(world, next, { announce: true, pushEvent: hooks?.pushEvent });
  }

  // Active precipitation effects: hydrate land/farms & suppress wildfires!
  if (weather.state === 'rainy' || weather.state === 'stormy') {
    const sampleRate = weather.state === 'stormy' ? 0.032 : 0.022;
    const expected = world.width * world.height * sampleRate * dt;
    const samples = Math.floor(expected) + (rng() < expected - Math.floor(expected) ? 1 : 0);

    for (let i = 0; i < samples; i++) {
      const rx = 1 + Math.floor(rng() * (world.width - 2));
      const ry = 1 + Math.floor(rng() * (world.height - 2));
      const tile = world.tiles[ry * world.width + rx];
      if (tile.fire > 0) {
        tile.fire = Math.max(0, tile.fire - (weather.state === 'stormy' ? 2.4 : 1.7));
      }
      if (!isWaterTile(tile.type) && tile.type !== 'lava') {
        tile.watered = Math.min(1, Math.max(tile.watered, weather.state === 'stormy' ? 0.85 : 1.0));
        if (tile.type === 'scorched' && rng() < 0.12) {
          tile.type = 'soil';
          world.terrainDirty = true;
        }
      }
    }
  }

  // Storm atmospheric lightning flashes & rare dramatic thunderbolts
  if (weather.state === 'stormy') {
    weather.lightningCooldown -= dt;
    if (weather.lightningCooldown <= 0) {
      weather.lightningCooldown = 4.2 + rng() * 5.8;
      const lx = 6 + Math.floor(rng() * (world.width - 12));
      const ly = 6 + Math.floor(rng() * (world.height - 12));
      weather.lastBoltX = lx + 0.5;
      weather.lastBoltY = ly + 0.5;
      weather.boltAlpha = 1.0;

      // Subtle cool sky flash & distant rumble (lighter than God's Wrath lightning)
      world.screenFlash = Math.max(world.screenFlash, 0.24);
      world.screenFlashColor = '#dbeafe';
      world.trauma = Math.min(1, world.trauma + 0.09);
      hooks?.onThunder?.();

      // Splash sparks where bolt meets terrain/sea
      for (let p = 0; p < 7; p++) {
        hooks?.emitParticle?.(
          lx + 0.5,
          ly + 0.5,
          (rng() - 0.5) * 9,
          -4 - rng() * 5,
          p % 2 === 0 ? '#fef08a' : '#e0f2fe',
          1.9,
          0.35
        );
      }
    }
  }
}
