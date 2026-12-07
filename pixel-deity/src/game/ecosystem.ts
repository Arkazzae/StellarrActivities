import type { BiomeType, CreatureKind, FloraType, WorldState } from './types.ts';
import { getWeatherProfile } from './weather.ts';
import { isWalkableLand, pickTreeForBiome, type Rng } from './worldGen.ts';

export interface BiomeEcoProfile {
  /** Max mature trees + saplings allowed in a 5x5 neighborhood (25 tiles) */
  maxWoody5x5: number;
  /** Max mature trees + saplings allowed in immediate 3x3 neighborhood (9 tiles) */
  maxWoody3x3: number;
  /** Max berry bushes allowed in a 5x5 neighborhood */
  maxBushes5x5: number;
  /** Probability per tile evaluation that a valid seed-adjacent tile sprouts a sapling */
  saplingSpreadRate: number;
  /** Probability per tile evaluation that an existing sapling matures into a tree */
  saplingMatureRate: number;
  /** Probability per tile evaluation that an open meadow edge grows a berry bush */
  bushRate: number;
  /** Rare natural senescence chance so forests breathe and form glades over decades */
  senescenceRate: number;
}

export const BIOME_ECO_PROFILES: Record<BiomeType, BiomeEcoProfile> = {
  grassland: {
    maxWoody5x5: 5,
    maxWoody3x3: 2,
    maxBushes5x5: 2,
    saplingSpreadRate: 0.024,
    saplingMatureRate: 0.28,
    bushRate: 0.008,
    senescenceRate: 0.002,
  },
  jungle: {
    maxWoody5x5: 8,
    maxWoody3x3: 3,
    maxBushes5x5: 3,
    saplingSpreadRate: 0.03,
    saplingMatureRate: 0.3,
    bushRate: 0.012,
    senescenceRate: 0.0018,
  },
  savanna: {
    maxWoody5x5: 3,
    maxWoody3x3: 1,
    maxBushes5x5: 2,
    saplingSpreadRate: 0.016,
    saplingMatureRate: 0.24,
    bushRate: 0.006,
    senescenceRate: 0.0022,
  },
  snow: {
    maxWoody5x5: 4,
    maxWoody3x3: 1,
    maxBushes5x5: 0,
    saplingSpreadRate: 0.016,
    saplingMatureRate: 0.22,
    bushRate: 0,
    senescenceRate: 0.0018,
  },
  corrupted: {
    maxWoody5x5: 4,
    maxWoody3x3: 2,
    maxBushes5x5: 1,
    saplingSpreadRate: 0.014,
    saplingMatureRate: 0.12,
    bushRate: 0.004,
    senescenceRate: 0.003,
  },
  infernal: {
    maxWoody5x5: 3,
    maxWoody3x3: 1,
    maxBushes5x5: 0,
    saplingSpreadRate: 0.009,
    saplingMatureRate: 0.1,
    bushRate: 0,
    senescenceRate: 0.004,
  },
  none: {
    // Sand beaches: sparse coastal palms only
    maxWoody5x5: 2,
    maxWoody3x3: 1,
    maxBushes5x5: 0,
    saplingSpreadRate: 0.007,
    saplingMatureRate: 0.11,
    bushRate: 0,
    senescenceRate: 0.0025,
  },
};

export const WILDLIFE_CAPS = {
  sheep: 16,
  wolf: 5,
  bear: 3,
} as const;

export function isTreeFlora(flora: FloraType): boolean {
  return (
    flora === 'oak' ||
    flora === 'pine' ||
    flora === 'snow_pine' ||
    flora === 'palm' ||
    flora === 'acacia' ||
    flora === 'corrupted_tree' ||
    flora === 'infernal_tree'
  );
}

export function isWoodyFlora(flora: FloraType): boolean {
  return flora === 'sapling' || isTreeFlora(flora);
}

export function isTreeCompatibleWithBiome(flora: FloraType, biome: BiomeType, tileType: string): boolean {
  if (!isTreeFlora(flora)) return true;
  if (tileType === 'sand') return flora === 'palm';
  switch (biome) {
    case 'snow':
      return flora === 'snow_pine';
    case 'savanna':
      return flora === 'acacia';
    case 'corrupted':
      return flora === 'corrupted_tree';
    case 'infernal':
      return flora === 'infernal_tree';
    case 'jungle':
      return flora === 'palm' || flora === 'oak';
    case 'grassland':
      return flora === 'oak' || flora === 'pine';
    default:
      return true;
  }
}

export interface LocalFloraStats {
  woody3x3: number;
  woody5x5: number;
  mature5x5: number;
  bushes5x5: number;
  hasParentTree: boolean;
  adjacentGrassBiome: BiomeType | null;
}

export function scanLocalFlora(world: WorldState, tx: number, ty: number): LocalFloraStats {
  const { width, height, tiles } = world;
  let woody3x3 = 0;
  let woody5x5 = 0;
  let mature5x5 = 0;
  let bushes5x5 = 0;
  let hasParentTree = false;
  let adjacentGrassBiome: BiomeType | null = null;

  for (let dy = -2; dy <= 2; dy++) {
    const ny = ty + dy;
    if (ny < 0 || ny >= height) continue;
    const rowOff = ny * width;
    for (let dx = -2; dx <= 2; dx++) {
      if (dx === 0 && dy === 0) continue;
      const nx = tx + dx;
      if (nx < 0 || nx >= width) continue;
      const nt = tiles[rowOff + nx];
      const cheb = Math.max(Math.abs(dx), Math.abs(dy));

      if (isWoodyFlora(nt.flora)) {
        woody5x5++;
        if (cheb <= 1) woody3x3++;
        if (isTreeFlora(nt.flora)) {
          mature5x5++;
          hasParentTree = true;
        }
      } else if (nt.flora === 'bush') {
        bushes5x5++;
      }

      if (cheb === 1 && nt.type === 'grass' && nt.biome !== 'none' && adjacentGrassBiome === null) {
        adjacentGrassBiome = nt.biome;
      }
    }
  }

  return { woody3x3, woody5x5, mature5x5, bushes5x5, hasParentTree, adjacentGrassBiome };
}

export function hasNearbyBuilding(world: WorldState, tx: number, ty: number, radius = 2.35): boolean {
  const r2 = radius * radius;
  for (let i = 0; i < world.buildings.length; i++) {
    const b = world.buildings[i];
    const dx = b.tx - tx;
    const dy = b.ty - ty;
    if (dx * dx + dy * dy <= r2) return true;
  }
  return false;
}

/**
 * Checks whether a tile can accept a new tree or sapling without violating
 * biome carrying capacity, minimum canopy spacing, or village clearance.
 */
export function canPlantWoodyAt(
  world: WorldState,
  tx: number,
  ty: number,
  mode: 'natural' | 'brush' = 'natural'
): boolean {
  if (tx < 1 || tx >= world.width - 1 || ty < 1 || ty >= world.height - 1) return false;
  const tile = world.tiles[ty * world.width + tx];
  if (!tile || tile.flora !== 'none' || tile.fire > 0) return false;
  if (tile.type !== 'grass' && tile.type !== 'sand') return false;

  // Never block buildings, farms, or immediate village plazas
  if (hasNearbyBuilding(world, tx, ty, mode === 'brush' ? 1.8 : 2.5)) return false;

  const profile = BIOME_ECO_PROFILES[tile.type === 'sand' ? 'none' : tile.biome] ?? BIOME_ECO_PROFILES.grassland;
  const stats = scanLocalFlora(world, tx, ty);

  if (mode === 'brush') {
    // Player Seeds brush allows slightly fuller groves, still prevents solid trunk walls
    return stats.woody3x3 <= profile.maxWoody3x3 && stats.woody5x5 < profile.maxWoody5x5 + 2;
  }

  return stats.woody3x3 < profile.maxWoody3x3 && stats.woody5x5 < profile.maxWoody5x5;
}

export function canGrowBushAt(world: WorldState, tx: number, ty: number): boolean {
  if (tx < 1 || tx >= world.width - 1 || ty < 1 || ty >= world.height - 1) return false;
  const tile = world.tiles[ty * world.width + tx];
  if (!tile || tile.type !== 'grass' || tile.flora !== 'none' || tile.fire > 0) return false;
  const profile = BIOME_ECO_PROFILES[tile.biome] ?? BIOME_ECO_PROFILES.grassland;
  if (profile.maxBushes5x5 <= 0) return false;
  if (hasNearbyBuilding(world, tx, ty, 2.0)) return false;

  const stats = scanLocalFlora(world, tx, ty);
  return stats.bushes5x5 < profile.maxBushes5x5 && stats.woody3x3 <= 2;
}

export interface EcosystemParticleHook {
  (x: number, y: number, vx: number, vy: number, color: string, size: number, life: number): void;
}

export interface EcosystemSpawnUnitHook {
  (kind: CreatureKind, x: number, y: number): void;
}

/**
 * Core dt-scaled Ecological Tile Simulation (rebuilt from scratch).
 * Runs proportional to simulation time `dt` (completely FPS-independent!),
 * enforces per-biome carrying capacity, sapling -> tree lifecycle,
 * natural overcrowding thinning, settlement forestry, and organic soil/biome succession.
 */
export function stepEcosystemTiles(
  world: WorldState,
  dt: number,
  rng: Rng,
  emitParticle?: EcosystemParticleHook
): void {
  if (dt <= 0) return;

  // Strictly dt-scaled sample budget (~0.042 * area tiles per simulated second)
  // For 160x104 = 16,640 tiles: ~700 tile evaluations per simulated second (~11 per 60fps frame).
  const expectedSamples = world.width * world.height * 0.042 * dt;
  const sampleCount = Math.floor(expectedSamples) + (rng() < expectedSamples - Math.floor(expectedSamples) ? 1 : 0);

  for (let s = 0; s < sampleCount; s++) {
    const rx = 1 + Math.floor(rng() * (world.width - 2));
    const ry = 1 + Math.floor(rng() * (world.height - 2));
    const tile = world.tiles[ry * world.width + rx];

    if (tile.fire > 0) continue;

    // 1. Moisture decay on watered tiles
    const isWatered = tile.watered > 0.05;
    if (tile.watered > 0) {
      tile.watered = Math.max(0, tile.watered - 0.22);
    }

    // 2. Natural land succession: scorched -> soil -> grass (driven by adjacent grass biome or rain!)
    if (tile.type === 'scorched') {
      if (rng() < (isWatered ? 0.45 : 0.14)) {
        tile.type = 'soil';
        world.terrainDirty = true;
      }
      continue;
    }

    if (tile.type === 'soil') {
      const stats = scanLocalFlora(world, rx, ry);
      if (isWatered || stats.adjacentGrassBiome) {
        if (rng() < (isWatered ? 0.5 : 0.22)) {
          tile.type = 'grass';
          tile.biome = stats.adjacentGrassBiome ?? 'grassland';
          world.terrainDirty = true;
        }
      }
      continue;
    }

    // 2b. Subtle geological ore outcrop emergence on empty rocky hills so long worlds remain mineable
    if (tile.type === 'hills' && tile.flora === 'none') {
      if (rng() < 0.0022) {
        let localOres = 0;
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            const nf = world.tiles[(ry + dy) * world.width + (rx + dx)]?.flora;
            if (nf === 'stone_ore' || nf === 'gold_ore') localOres++;
          }
        }
        if (localOres < 2) {
          tile.flora = rng() < 0.3 ? 'gold_ore' : 'stone_ore';
          world.floraDirty = true;
        }
      }
      continue;
    }

    if (tile.type !== 'grass' && tile.type !== 'sand') continue;
    const profile = BIOME_ECO_PROFILES[tile.type === 'sand' ? 'none' : tile.biome] ?? BIOME_ECO_PROFILES.grassland;

    // 3. Sapling maturation lifecycle -> mature biome tree (or cleared if a building was placed next to it)
    if (tile.flora === 'sapling') {
      if (hasNearbyBuilding(world, rx, ry, 2.0)) {
        tile.flora = 'none';
        world.floraDirty = true;
        continue;
      }
      const weather = getWeatherProfile(world);
      const matureChance = profile.saplingMatureRate * (isWatered ? 2.4 : 1) * weather.cropGrowthMult;
      if (rng() < matureChance) {
        tile.flora = tile.type === 'sand' ? 'palm' : pickTreeForBiome(tile.biome, rng);
        world.floraDirty = true;
        emitParticle?.(rx + 0.5, ry + 0.4, (rng() - 0.5) * 1.5, -2.8, '#86efac', 1.6, 0.45);
      }
      continue;
    }

    // 4. Existing mature trees: biome adaptation, settlement timber harvesting, overcrowding self-thinning & rare natural glades
    if (isTreeFlora(tile.flora)) {
      // Adapt mismatched tree (e.g. oak frozen by snow cloud -> snow_pine)
      if (!isTreeCompatibleWithBiome(tile.flora, tile.biome, tile.type)) {
        if (rng() < 0.25) {
          tile.flora = tile.type === 'sand' ? 'palm' : pickTreeForBiome(tile.biome, rng);
          world.floraDirty = true;
        }
        continue;
      }

      // NOTE: Mature trees near settlements are now physically chopped by villager woodcutters in economy.ts!

      // Self-balancing overcrowding thinning: if a grove exceeds biome carrying capacity, thin excess trunks
      const stats = scanLocalFlora(world, rx, ry);
      const crowdingExcess = Math.max(
        stats.woody5x5 - profile.maxWoody5x5,
        stats.woody3x3 - profile.maxWoody3x3
      );
      if (crowdingExcess > 1 && rng() < Math.min(0.45, 0.08 * crowdingExcess)) {
        tile.flora = 'none';
        world.floraDirty = true;
        continue;
      }

      // Rare natural aging opens tiny sunlit glades
      if (rng() < profile.senescenceRate) {
        tile.flora = 'none';
        world.floraDirty = true;
      }
      continue;
    }

    // 5. Empty fertile tile: organic grove propagation (near parent trees or rain) & meadow berry bushes
    if (tile.flora === 'none') {
      if (hasNearbyBuilding(world, rx, ry, 2.5)) continue;
      const stats = scanLocalFlora(world, rx, ry);

      // Strict carrying capacity gate: NEVER spam trees beyond biome ceiling!
      if (stats.woody3x3 < profile.maxWoody3x3 && stats.woody5x5 < profile.maxWoody5x5) {
        // Trees sprout organically near parent trees (seed drop), on rain-watered fertile soil,
        // or via very rare wind-blown seeds on empty deforested meadows so logged islands recover.
        const isEmptyMeadow = stats.woody5x5 === 0 && tile.type === 'grass';
        const hasSeedSource = stats.hasParentTree || isWatered || isEmptyMeadow;
        if (hasSeedSource) {
          const sourceFactor = stats.hasParentTree ? 1 : isWatered ? 0.55 : 0.24;
          const sproutChance = profile.saplingSpreadRate * (isWatered ? 2.4 : 1) * sourceFactor;
          if (rng() < sproutChance) {
            tile.flora = 'sapling';
            world.floraDirty = true;
            continue;
          }
        }
      }

      // Meadow berry bushes along forest edges & sunlit glades
      const bushWeatherMult = getWeatherProfile(world).cropGrowthMult;
      if (
        tile.type === 'grass' &&
        profile.maxBushes5x5 > 0 &&
        stats.bushes5x5 < profile.maxBushes5x5 &&
        stats.woody3x3 <= 2 &&
        rng() < profile.bushRate * (isWatered ? 2.0 : 1) * bushWeatherMult
      ) {
        tile.flora = 'bush';
        world.floraDirty = true;
      }
    }
  }
}

/**
 * Balanced Wildlife Food-Web & Carrying-Capacity Simulation:
 * - Sheep graze nearby berry bushes (healing HP & cycling bush flora)
 * - Wildlife flocks sustain healthy numbers within strict global caps (no runaway spam or dead worlds)
 */
export function stepWildlifeEcosystem(
  world: WorldState,
  dt: number,
  rng: Rng,
  emitParticle?: EcosystemParticleHook,
  spawnWildUnit?: EcosystemSpawnUnitHook
): void {
  if (dt <= 0) return;

  let sheepCount = 0;
  let wolfCount = 0;
  let bearCount = 0;
  let sampleSheep: { x: number; y: number } | null = null;

  for (let i = 0; i < world.units.length; i++) {
    const u = world.units[i];
    if (u.koTimer > 0) continue;
    if (u.kind === 'sheep') {
      sheepCount++;
      if (!sampleSheep || rng() < 0.25) sampleSheep = { x: u.x, y: u.y };

      // Sheep graze bushes beneath or immediately next to them!
      if (rng() < 0.28 * dt) {
        const tx = Math.max(1, Math.min(world.width - 2, Math.floor(u.x)));
        const ty = Math.max(1, Math.min(world.height - 2, Math.floor(u.y)));
        let grazed = false;
        for (let dy = -1; dy <= 1 && !grazed; dy++) {
          for (let dx = -1; dx <= 1 && !grazed; dx++) {
            const t = world.tiles[(ty + dy) * world.width + (tx + dx)];
            if (t && t.flora === 'bush') {
              t.flora = 'none';
              world.floraDirty = true;
              u.hp = Math.min(u.maxHp, u.hp + 15);
              emitParticle?.(tx + dx + 0.5, ty + dy + 0.5, (rng() - 0.5) * 2, -3.5, '#86efac', 1.6, 0.45);
              grazed = true;
            }
          }
        }
      }
    } else if (u.kind === 'wolf') {
      wolfCount++;
    } else if (u.kind === 'bear') {
      bearCount++;
    }
  }

  if (!spawnWildUnit || world.units.length >= 210) return;

  // Gentle sheep flock reproduction when grazing meadows have room
  if (sheepCount >= 2 && sheepCount < WILDLIFE_CAPS.sheep && sampleSheep && rng() < 0.075 * dt) {
    const nx = Math.max(2, Math.min(world.width - 3, Math.round(sampleSheep.x + (rng() - 0.5) * 5)));
    const ny = Math.max(2, Math.min(world.height - 3, Math.round(sampleSheep.y + (rng() - 0.5) * 5)));
    const t = world.tiles[ny * world.width + nx];
    if (t && t.type === 'grass' && t.biome !== 'infernal' && t.biome !== 'corrupted' && t.fire <= 0) {
      spawnWildUnit('sheep', nx + 0.5, ny + 0.5);
    }
  } else if (world.wildlife !== false && sheepCount < 4 && rng() < 0.05 * dt) {
    // Repopulate a peaceful grassland meadow if flocks ever die out
    const rx = 6 + Math.floor(rng() * (world.width - 12));
    const ry = 6 + Math.floor(rng() * (world.height - 12));
    const t = world.tiles[ry * world.width + rx];
    if (t && t.type === 'grass' && t.biome === 'grassland' && t.kingdomId === 0 && t.fire <= 0) {
      spawnWildUnit('sheep', rx + 0.5, ry + 0.5);
    }
  }

  // Predator balance: rare wild wolf appears only in deep wilderness when prey is plentiful
  if (world.wildlife !== false && wolfCount < 2 && sheepCount >= 8 && rng() < 0.025 * dt) {
    const rx = 6 + Math.floor(rng() * (world.width - 12));
    const ry = 6 + Math.floor(rng() * (world.height - 12));
    const t = world.tiles[ry * world.width + rx];
    if (t && isWalkableLand(t.type) && t.type === 'grass' && t.kingdomId === 0 && !hasNearbyBuilding(world, rx, ry, 8)) {
      spawnWildUnit('wolf', rx + 0.5, ry + 0.5);
    }
  }

  // Keep unused counter read clean for future expansion
  void bearCount;
}
