/**
 * World creation settings: map sizes, the creator's templates and the one
 * function that turns a full setting set into a ready world. The creator
 * screen edits a `WorldConfig`; a template is a named starting point for it.
 */

import { seedStarterCivilizations, STARTER_RACES } from './simulation.ts';
import {
  DEFAULT_TERRAIN,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  type RaceType,
  type TerrainOptions,
  type WorldPreset,
  type WorldState,
} from './types.ts';
import { generateWorld } from './worldGen.ts';

export type WorldSize = 'small' | 'medium' | 'large' | 'huge';

/** Every size keeps the classic 20:13 aspect the noise scales are tuned to. */
export const WORLD_SIZES: Readonly<Record<WorldSize, { width: number; height: number }>> = {
  small: { width: 160, height: 104 },
  medium: { width: WORLD_WIDTH, height: WORLD_HEIGHT },
  large: { width: 320, height: 208 },
  huge: { width: 400, height: 260 },
};

export const SIZE_ORDER: readonly WorldSize[] = ['small', 'medium', 'large', 'huge'];
export const PRESET_ORDER: readonly WorldPreset[] = ['random', 'archipelago', 'continent', 'ring', 'blank'];

export interface WorldConfig {
  preset: WorldPreset;
  size: WorldSize;
  seed: number;
  terrain: TerrainOptions;
  /** Races that found a starter village; empty leaves the world uninhabited. */
  races: RaceType[];
  /** Wild sheep at the start, and flocks and wolves appearing on their own. */
  wildlife: boolean;
}

export type TemplateId = 'classic' | 'islands' | 'wilderness' | 'canvas' | 'frontier' | 'drylands';

/** A template fixes everything but the seed. */
export type TemplateSettings = Omit<WorldConfig, 'seed'>;

export const TEMPLATES: Readonly<Record<TemplateId, TemplateSettings>> = {
  classic: {
    preset: 'random',
    size: 'medium',
    terrain: { ...DEFAULT_TERRAIN },
    races: [...STARTER_RACES],
    wildlife: true,
  },
  islands: {
    preset: 'archipelago',
    size: 'large',
    terrain: { sea: 'normal', climate: 'warm', forests: 'normal' },
    races: [...STARTER_RACES],
    wildlife: true,
  },
  wilderness: {
    preset: 'continent',
    size: 'large',
    terrain: { sea: 'low', climate: 'temperate', forests: 'lush' },
    races: [],
    wildlife: true,
  },
  canvas: {
    preset: 'blank',
    size: 'medium',
    terrain: { ...DEFAULT_TERRAIN },
    races: [],
    wildlife: false,
  },
  frontier: {
    preset: 'random',
    size: 'medium',
    terrain: { sea: 'normal', climate: 'cold', forests: 'normal' },
    races: ['humans', 'dwarves'],
    wildlife: true,
  },
  drylands: {
    preset: 'continent',
    size: 'medium',
    terrain: { sea: 'low', climate: 'warm', forests: 'sparse' },
    races: ['humans', 'orcs'],
    wildlife: true,
  },
};

export const TEMPLATE_ORDER: readonly TemplateId[] = ['classic', 'islands', 'wilderness', 'canvas', 'frontier', 'drylands'];

export function randomSeed(): number {
  return Math.floor(Math.random() * 899999) + 100000;
}

export function configFromTemplate(id: TemplateId, seed: number): WorldConfig {
  const template = TEMPLATES[id];
  return {
    ...template,
    seed,
    terrain: { ...template.terrain },
    races: [...template.races],
  };
}

/** The template a config still matches exactly, or null once it was customized. */
export function matchingTemplate(config: WorldConfig): TemplateId | null {
  for (const id of TEMPLATE_ORDER) {
    const t = TEMPLATES[id];
    if (
      t.preset === config.preset &&
      t.size === config.size &&
      t.wildlife === config.wildlife &&
      t.terrain.sea === config.terrain.sea &&
      t.terrain.climate === config.terrain.climate &&
      t.terrain.forests === config.terrain.forests &&
      t.races.length === config.races.length &&
      t.races.every((race) => config.races.includes(race))
    ) {
      return id;
    }
  }
  return null;
}

/** Generate and populate a world from a full setting set. */
export function createWorld(config: WorldConfig): WorldState {
  const { width, height } = WORLD_SIZES[config.size];
  const world = generateWorld(config.preset, config.seed, width, height, config.terrain);
  seedStarterCivilizations(world, config.races, config.wildlife);
  return world;
}
