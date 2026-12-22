/**
 * The sky: weather, clouds and omens.
 *
 * Weather turns every half a minute or so. Omens are rarer and larger: for a
 * minute or two a sign hangs over the whole world and bends its rules, for
 * better or worse. They come one at a time with quiet between them.
 */

import type { GlobalWeatherState, OmenId, WeatherType } from '../game/types.ts';
import { isWaterTile } from '../game/worldGen.ts';
import { record } from './chronicle.ts';
import { flash, shake, spark } from './effects.ts';
import { TICK, eachNear, isTree, setFire, tileAt, touch, type Sim } from './sim.ts';
import { hurt } from './units.ts';

interface WeatherProfile {
  crops: number;
  /** Speed of ships and swimmers. */
  sea: number;
  /** How fast fires die. */
  quench: number;
  intensity: number;
  wind: number;
  lasts: readonly [number, number];
}

export const WEATHER: Readonly<Record<WeatherType, WeatherProfile>> = {
  clear: { crops: 1, sea: 1, quench: 1, intensity: 0, wind: 0.35, lasts: [45, 80] },
  rainy: { crops: 1.35, sea: 0.85, quench: 3, intensity: 0.62, wind: 1.35, lasts: [22, 38] },
  stormy: { crops: 0.75, sea: 0.5, quench: 3.5, intensity: 1, wind: 2.75, lasts: [14, 26] },
};

const CYCLE: readonly WeatherType[] = ['clear', 'rainy', 'stormy'];

export interface OmenProfile {
  id: OmenId;
  seconds: number;
  crops: number;
  /** Tint of the light over the world and how strong it gets. */
  light: string;
  shade: number;
  /** Bad signs are not sent to a world already on its knees. */
  grim: boolean;
}

export const OMENS: readonly OmenProfile[] = [
  { id: 'comet', seconds: 75, crops: 1, light: '#7c2d12', shade: 0.14, grim: true },
  { id: 'long_winter', seconds: 85, crops: 0.45, light: '#c7dcf5', shade: 0.24, grim: true },
  { id: 'golden_harvest', seconds: 70, crops: 1.7, light: '#facc15', shade: 0.13, grim: false },
  { id: 'black_sun', seconds: 60, crops: 0.8, light: '#0b0618', shade: 0.46, grim: true },
  { id: 'aurora', seconds: 70, crops: 1.1, light: '#10b981', shade: 0.15, grim: false },
  { id: 'red_moon', seconds: 65, crops: 1, light: '#7f1d1d', shade: 0.28, grim: true },
  { id: 'great_drought', seconds: 75, crops: 0.55, light: '#f59e0b', shade: 0.17, grim: true },
  { id: 'starfall', seconds: 50, crops: 1, light: '#1e1b4b', shade: 0.26, grim: true },
];

export function omenProfile(id: OmenId | null): OmenProfile | null {
  return id ? OMENS.find((omen) => omen.id === id) ?? null : null;
}

export function omenIs(sim: Sim, id: OmenId): boolean {
  return sim.world.omen.id === id;
}

/** How well the fields do under this sky. */
export function cropFactor(sim: Sim): number {
  return WEATHER[sim.world.weather.state].crops * (omenProfile(sim.world.omen.id)?.crops ?? 1);
}

export function seaFactor(sim: Sim): number {
  return WEATHER[sim.world.weather.state].sea;
}

export function setWeather(sim: Sim, state: WeatherType): GlobalWeatherState {
  const { weather } = sim.world;
  const [low, high] = WEATHER[state].lasts;
  weather.state = state;
  weather.duration = low + sim.rand() * (high - low);
  weather.timer = weather.duration;
  weather.lightningCooldown = 2 + sim.rand() * 3;
  return weather;
}

/** Clear, rain, storm and round again: the weather button. */
export function cycleWeather(sim: Sim): GlobalWeatherState {
  return setWeather(sim, CYCLE[(CYCLE.indexOf(sim.world.weather.state) + 1) % CYCLE.length]);
}

export function beginOmen(sim: Sim, id: OmenId): void {
  const profile = OMENS.find((omen) => omen.id === id);
  if (!profile) return;
  const { omen } = sim.world;
  omen.id = id;
  omen.last = id;
  omen.duration = profile.seconds;
  omen.timer = profile.seconds;
  record(sim, `omen_${id}`, 'omen', 3);
  sim.sound({ kind: 'omen' });
  if (id === 'great_drought') setWeather(sim, 'clear');
}

function stepOmen(sim: Sim): void {
  const { omen } = sim.world;
  omen.timer -= TICK;
  const goal = omen.id && omen.timer > 5 ? 1 : 0;
  omen.strength += (goal - omen.strength) * Math.min(1, TICK * 0.7);
  if (omen.timer > 0) return;
  if (omen.id) {
    omen.id = null;
    omen.timer = 70 + sim.rand() * 80;
    return;
  }
  const grimNow = sim.world.story.tension > 62;
  const choices = OMENS.filter((o) => o.id !== omen.last && !(grimNow && o.grim));
  beginOmen(sim, choices[Math.floor(sim.rand() * choices.length)].id);
}

export function stepSky(sim: Sim): void {
  const { world } = sim;
  const { weather } = world;
  const profile = WEATHER[weather.state];
  const blend = Math.min(1, TICK * 1.4);
  weather.intensity += (profile.intensity - weather.intensity) * blend;
  weather.windX += (profile.wind - weather.windX) * blend;
  weather.timer -= TICK;
  if (weather.timer <= 0) {
    const roll = sim.rand();
    if (omenIs(sim, 'great_drought')) setWeather(sim, 'clear');
    else if (weather.state === 'clear') setWeather(sim, roll < 0.78 ? 'rainy' : 'stormy');
    else if (weather.state === 'rainy') setWeather(sim, roll < 0.32 ? 'stormy' : 'clear');
    else setWeather(sim, roll < 0.55 ? 'rainy' : 'clear');
  }
  if (weather.state === 'stormy') {
    weather.lightningCooldown -= TICK;
    if (weather.lightningCooldown <= 0) {
      weather.lightningCooldown = 4 + sim.rand() * 6;
      thunderbolt(sim);
    }
  }
  stepOmen(sim);
  stepClouds(sim);
}

/** A bolt of the storm: usually a show, now and then a burning tree. */
function thunderbolt(sim: Sim): void {
  const { world } = sim;
  const x = 6 + Math.floor(sim.rand() * (sim.w - 12));
  const y = 6 + Math.floor(sim.rand() * (sim.h - 12));
  world.weather.lastBoltX = x + 0.5;
  world.weather.lastBoltY = y + 0.5;
  world.weather.boltAlpha = 1;
  flash(world, 0.22, '#dbeafe');
  shake(world, 0.07);
  sim.sound({ kind: 'lightning', intensity: 0.4, x, y });
  const i = y * sim.w + x;
  if (isTree(world.tiles[i].flora)) setFire(sim, i, 4 + sim.rand() * 4);
}

function stepClouds(sim: Sim): void {
  const { world } = sim;
  const drift = 0.8 + world.weather.windX * 0.6;
  for (let c = world.clouds.length - 1; c >= 0; c--) {
    const cloud = world.clouds[c];
    cloud.x += cloud.speed * drift * TICK;
    if (cloud.kind === 'normal') {
      if (cloud.x > sim.w + 14) {
        cloud.x = -14;
        cloud.y = 8 + sim.rand() * (sim.h - 16);
      }
      continue;
    }
    cloud.life -= TICK;
    if (cloud.life <= 0 || cloud.x > sim.w + 14) {
      world.clouds.splice(c, 1);
      continue;
    }
    cloud.dropTimer -= TICK;
    if (cloud.dropTimer > 0) continue;
    cloud.dropTimer = 0.12;
    pourFrom(sim, cloud.kind, cloud.x, cloud.y, cloud.radius);
  }
}

function pourFrom(sim: Sim, kind: 'rain' | 'snow' | 'acid', cx: number, cy: number, radius: number): void {
  const { world, rand } = sim;
  for (let n = 0; n < 7; n++) {
    const a = rand() * Math.PI * 2;
    const d = Math.sqrt(rand()) * radius;
    const x = cx + Math.cos(a) * d;
    const y = cy + Math.sin(a) * d * 0.6;
    if (x < 1 || y < 1 || x >= sim.w - 1 || y >= sim.h - 1) continue;
    const i = tileAt(sim, x, y);
    const tile = world.tiles[i];
    if (kind === 'rain') {
      tile.fire = Math.max(0, tile.fire - 3);
      tile.watered = 1;
      if (tile.type === 'lava') {
        tile.type = 'hills';
        touch(sim, i);
      } else if (tile.type === 'scorched' && rand() < 0.4) {
        tile.type = 'soil';
        touch(sim, i);
      } else if (tile.type === 'soil' && rand() < 0.3) {
        tile.type = 'grass';
        if (tile.biome === 'none') tile.biome = 'grassland';
        touch(sim, i);
      }
      if (n < 3) spark(world, x, y - 3, -1.5, 14, '#7dd3fc', 1.6, 0.25);
    } else if (kind === 'snow') {
      tile.fire = 0;
      if (!isWaterTile(tile.type) && tile.type !== 'lava' && tile.type !== 'mountain' && tile.type !== 'snow_peak' && tile.type !== 'hills' && tile.biome !== 'snow') {
        tile.type = 'grass';
        tile.biome = 'snow';
        if (isTree(tile.flora)) tile.flora = 'snow_pine';
        touch(sim, i);
      }
      if (n < 3) spark(world, x, y - 3, -1, 6, '#ffffff', 1.8, 0.5);
    } else {
      if (tile.flora !== 'none' && tile.flora !== 'volcano' && tile.flora !== 'tnt' && rand() < 0.5) {
        tile.flora = 'none';
        touch(sim, i);
      }
      if (n < 3) spark(world, x, y - 3, -1.2, 11, '#a3e635', 1.8, 0.3);
    }
  }
  if (kind === 'acid') eachNear(sim, cx, cy, radius * 0.8, (u) => hurt(sim, u, 2.4));
}
