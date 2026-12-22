import {
  DEFAULT_TERRAIN,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  type BiomeType,
  type Cloud,
  type FloraType,
  type Particle,
  type TileData,
  type TerrainOptions,
  type TileType,
  type WorldPreset,
  type WorldState,
} from './types.ts';

export type Rng = () => number;

export function createRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2D(ix: number, iy: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}

function valueNoise2D(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = smoothstep(x - ix);
  const fy = smoothstep(y - iy);

  const v00 = hash2D(ix, iy, seed);
  const v10 = hash2D(ix + 1, iy, seed);
  const v01 = hash2D(ix, iy + 1, seed);
  const v11 = hash2D(ix + 1, iy + 1, seed);

  const nx0 = v00 + (v10 - v00) * fx;
  const nx1 = v01 + (v11 - v01) * fx;
  return nx0 + (nx1 - nx0) * fy;
}

function fbm2D(x: number, y: number, seed: number, octaves = 4): number {
  let value = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    value += amp * valueNoise2D(x * freq, y * freq, seed + i * 97);
    norm += amp;
    amp *= 0.5;
    freq *= 2.02;
  }
  return value / norm;
}

export function isWaterTile(type: TileType): boolean {
  return type === 'deep_ocean' || type === 'close_ocean' || type === 'shallow_water';
}

export function isWalkableLand(type: TileType): boolean {
  return (
    type === 'sand' ||
    type === 'soil' ||
    type === 'grass' ||
    type === 'hills' ||
    type === 'scorched'
  );
}

export function pickTreeForBiome(biome: BiomeType, rng: Rng): FloraType {
  switch (biome) {
    case 'snow':
      return 'snow_pine';
    case 'jungle':
      return rng() < 0.65 ? 'palm' : 'oak';
    case 'savanna':
      return 'acacia';
    case 'corrupted':
      return 'corrupted_tree';
    case 'infernal':
      return 'infernal_tree';
    default:
      return rng() < 0.35 ? 'pine' : 'oak';
  }
}

export function createParticlePool(capacity = 1200): Particle[] {
  const pool: Particle[] = new Array(capacity);
  for (let i = 0; i < capacity; i++) {
    pool[i] = {
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      z: 0,
      vz: 0,
      size: 2,
      color: '#ffffff',
      life: 0,
      maxLife: 1,
      gravity: 0,
    };
  }
  return pool;
}

/**
 * Recomputes concentric water depth bands (shallow -> close -> deep)
 * around land tiles within a bounding rectangle.
 */
export function recomputeWaterDepthArea(
  tiles: TileData[],
  width: number,
  height: number,
  minX = 0,
  minY = 0,
  maxX = width - 1,
  maxY = height - 1
): void {
  const pad = 7;
  const x0 = Math.max(0, minX - pad);
  const y0 = Math.max(0, minY - pad);
  const x1 = Math.min(width - 1, maxX + pad);
  const y1 = Math.min(height - 1, maxY + pad);

  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const tile = tiles[y * width + x];
      if (!isWaterTile(tile.type)) continue;

      let minDistSq = 999;
      for (let dy = -6; dy <= 6; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= height) continue;
        for (let dx = -6; dx <= 6; dx++) {
          const nx = x + dx;
          if (nx < 0 || nx >= width) continue;
          const d2 = dx * dx + dy * dy;
          if (d2 >= minDistSq) continue;
          const nt = tiles[ny * width + nx];
          if (!isWaterTile(nt.type)) {
            minDistSq = d2;
          }
        }
      }

      if (minDistSq <= 6) {
        tile.type = 'shallow_water';
        tile.height = 0.28;
      } else if (minDistSq <= 25) {
        tile.type = 'close_ocean';
        tile.height = 0.16;
      } else {
        tile.type = 'deep_ocean';
        tile.height = 0.05;
      }
      tile.biome = 'none';
      tile.flora = 'none';
      tile.fire = 0;
      tile.kingdomId = 0;
    }
  }
}

/** Elevation shift per sea level: a low sea raises the land, a high one drowns it. */
const SEA_SHIFT = { low: 0.045, normal: 0, high: -0.05 } as const;
/** Temperature shift per climate, applied to the temperature noise. */
const CLIMATE_SHIFT = { cold: -0.18, temperate: 0, warm: 0.16 } as const;
/** Tree density multiplier per vegetation setting. */
const FOREST_SCALE = { sparse: 0.4, normal: 1, lush: 1.65 } as const;

/**
 * Generate a world. Shape and seed set the land; `terrain` shifts sea level,
 * climate and forest density. Maps wider than the classic size keep their
 * features at tile scale (more coastline, more groves, more islands) instead
 * of magnifying the classic map; at or below the classic width, and with the
 * default options, the world is exactly the one a seed has always produced.
 */
/** Hills carry snow in the far north, more widely in a cold climate and only at the cold pole in a warm one. */
function hillsAreSnowy(ny: number, temp: number, terrain: TerrainOptions): boolean {
  if (terrain.climate === 'cold') return ny < 0.24 || temp < 0.34;
  if (terrain.climate === 'warm') return ny < 0.24 && temp < 0.5;
  return ny < 0.24;
}

export function generateWorld(
  preset: WorldPreset = 'random',
  seed = 1337,
  width = WORLD_WIDTH,
  height = WORLD_HEIGHT,
  terrain: TerrainOptions = DEFAULT_TERRAIN
): WorldState {
  const rng = createRng(seed);
  const tiles: TileData[] = new Array(width * height);
  const cx = width * 0.5;
  const cy = height * 0.5;
  // Feature scale: fine noise follows the width ratio, mid-scale noise its root.
  const fs = Math.max(1, width / WORLD_WIDTH);
  const ms = Math.sqrt(fs);
  const seaShift = SEA_SHIFT[terrain.sea] ?? 0;
  const tempShift = CLIMATE_SHIFT[terrain.climate] ?? 0;
  const forestScale = FOREST_SCALE[terrain.forests] ?? 1;

  // Procedural tectonic landmasses for 'archipelago' (zero fixed predefined templates!)
  const archIslands: Array<{ x: number; y: number; rx: number; ry: number; rot: number }> = [];
  if (preset === 'archipelago') {
    const count = Math.round((6 + Math.floor(rng() * 4)) * fs);
    const shrink = 1 / ms;
    for (let i = 0; i < count; i++) {
      const marginX = width * 0.14;
      const marginY = height * 0.16;
      const ix = marginX + rng() * (width - marginX * 2);
      const iy = marginY + rng() * (height - marginY * 2);
      const rx = width * (0.1 + rng() * 0.12) * shrink;
      const ry = height * (0.11 + rng() * 0.14) * shrink;
      archIslands.push({ x: ix, y: iy, rx, ry, rot: rng() * Math.PI });
    }
  }

  // Procedural random tectonic flavor for pure 'random' worlds
  const randomStyle = rng(); // continuously blends continental, strait-divided, and island-sea worlds
  const warpScaleX = 2.6 + rng() * 1.4;
  const warpScaleY = 2.1 + rng() * 1.2;
  const continentScaleX = 2.3 + rng() * 1.5;
  const continentScaleY = 1.9 + rng() * 1.2;
  const offsetX = rng() * 19.3;
  const offsetY = rng() * 17.7;
  const seaBias = 0.02 + (randomStyle - 0.5) * 0.08; // gently shifts land/sea balance organically

  // Procedural river parameters for 'continent'
  const riverAngle = (rng() - 0.5) * 0.65;
  const riverShift = 0.42 + rng() * 0.16;

  let highestPeakIdx = -1;
  let highestPeakVal = -1;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const nx = x / width;
      const ny = y / height;

      // Domain warping produces natural bays, fjords, peninsulas, and organic straits
      const warpX = (fbm2D(nx * warpScaleX * ms + offsetX, ny * warpScaleY * ms + offsetY, seed + 131, 3) - 0.5) * 0.24;
      const warpY = (fbm2D(nx * warpScaleX * ms + offsetX + 5.7, ny * warpScaleY * ms + offsetY + 3.1, seed + 257, 3) - 0.5) * 0.24;
      const wx = nx + warpX;
      const wy = ny + warpY;

      const baseNoise = fbm2D(wx * 5.2 * ms + offsetX * 0.3, wy * 3.8 * ms + offsetY * 0.3, seed, 4);
      const detailNoise = fbm2D(nx * 14.5 * fs + offsetX, ny * 10.5 * fs + offsetY, seed + 701, 3);
      const ridgeRaw = fbm2D(wx * 6.8 * ms + 3.1, wy * 5.0 * ms + 1.7, seed + 503, 3);
      const ridgeCrest = Math.pow(Math.max(0, 1 - Math.abs(ridgeRaw * 2 - 1)), 1.7);
      const moisture = fbm2D(wx * 3.9 * ms + 7.3, wy * 3.1 * ms + 2.9, seed + 313, 3);
      const temp = fbm2D(wx * 2.8 + 1.4, wy * 2.4 + 9.2, seed + 997, 3) + tempShift;
      // The polar snow line: a straight band in the classic climate (kept so classic
      // seeds stay identical), a ragged one wherever a climate shift moves it into view.
      const lat =
        tempShift === 0 ? ny : ny + (fbm2D(nx * 9.0 * fs + 3.3, ny * 7.0 * fs + 8.1, seed + 433, 3) - 0.5) * 0.16;

      let elevation = 0;
      if (preset === 'random') {
        // Pure procedural world: warped macro continents + medium island clusters + alpine ridges
        const macro = fbm2D(wx * continentScaleX + offsetX, wy * continentScaleY + offsetY, seed + 41, 4);
        const meso = fbm2D(wx * 4.9 * ms + offsetX + 9.1, wy * 3.7 * ms + offsetY + 4.3, seed + 193, 3);
        const centerDx = (nx - 0.5) * 1.9;
        const centerDy = (ny - 0.5) * 1.9;
        const radialSoft = Math.max(0, 1 - Math.pow(centerDx * centerDx + centerDy * centerDy, 1.35));
        elevation =
          macro * 0.58 +
          meso * 0.28 +
          detailNoise * 0.14 +
          radialSoft * 0.18 -
          0.15 +
          seaBias;

        // Carve natural jagged alpine mountain chains along high ridges
        if (elevation > 0.57) {
          elevation += (ridgeCrest - 0.43) * 0.27;
        }
      } else if (preset === 'archipelago') {
        let mask = 0;
        for (const isl of archIslands) {
          const rdx = x - isl.x;
          const rdy = y - isl.y;
          const cosR = Math.cos(isl.rot);
          const sinR = Math.sin(isl.rot);
          const dx = (rdx * cosR - rdy * sinR) / isl.rx;
          const dy = (rdx * sinR + rdy * cosR) / isl.ry;
          const d = Math.sqrt(dx * dx + dy * dy);
          const m = Math.max(0, 1 - d * d);
          if (m > mask) mask = m;
        }
        elevation = mask * 0.58 + baseNoise * 0.43 + detailNoise * 0.13 - 0.18;
        if (elevation > 0.56) {
          elevation += (ridgeCrest - 0.44) * 0.28;
        }
      } else if (preset === 'continent') {
        const dx = (x - cx) / (width * 0.45);
        const dy = (y - cy) / (height * 0.45);
        const dist = Math.sqrt(dx * dx + dy * dy);
        const falloff = Math.max(0, 1 - Math.pow(dist, 2.2));
        const riverWave = Math.sin(wy * 7.2 + seed * 0.1) * 0.08 + (ny - 0.5) * riverAngle;
        const riverDist = Math.abs(nx - riverShift - riverWave);
        const riverCut = riverDist < 0.02 ? 0.34 : 0;
        elevation = falloff * 0.68 + baseNoise * 0.38 + detailNoise * 0.12 - 0.16 - riverCut;
        if (elevation > 0.56) {
          elevation += (ridgeCrest - 0.42) * 0.28;
        }
      } else if (preset === 'blank') {
        // An empty sea: a canvas for the player to raise land from
        elevation = 0;
      } else {
        // Volcanic ring atoll (domain-warped)
        const dx = (wx - 0.5) / 0.43;
        const dy = (wy - 0.5) / 0.43;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const ringMask = Math.exp(-Math.pow((dist - 0.66) / 0.23, 2));
        const centerVolcano = Math.exp(-Math.pow(dist / 0.2, 2)) * 1.05;
        elevation =
          Math.max(ringMask * 0.75, centerVolcano * 0.88) +
          baseNoise * 0.34 +
          detailNoise * 0.12 -
          0.18;
      }

      elevation += seaShift;

      // Soft ocean border margin around map perimeter
      const edgeDist = Math.min(x, y, width - 1 - x, height - 1 - y);
      if (edgeDist < 7) {
        elevation -= (7 - edgeDist) * 0.085;
      }

      let type: TileType = 'deep_ocean';
      let biome: BiomeType = 'none';
      let flora: FloraType = 'none';

      if (elevation < 0.365) {
        type = 'deep_ocean';
      } else if (elevation < 0.422) {
        type = 'sand';
        biome = 'none';
        const palmGrove = fbm2D(nx * 10.5 * fs + 2.1, ny * 8.2 * fs + 5.7, seed + 1607, 2);
        if (palmGrove > 0.62 && rng() < 0.042 && temp > 0.45) {
          flora = 'palm';
        }
      } else if (elevation < 0.685) {
        type = 'grass';
        if ((lat < 0.21 && temp < 0.56) || temp < 0.26) {
          biome = 'snow';
        } else if (temp > 0.64 && moisture < 0.46) {
          biome = 'savanna';
        } else if (moisture > 0.63 && temp > 0.48) {
          biome = 'jungle';
        } else {
          biome = 'grassland';
        }

        // Organic woodland grove mask: clusters scenic forests while preserving wide sunlit meadows!
        const groveNoise = fbm2D(nx * 7.8 * fs + 4.3, ny * 6.0 * fs + 1.9, seed + 1231, 3);
        const inGrove = groveNoise > (biome === 'jungle' ? 0.44 : biome === 'savanna' ? 0.57 : 0.49);
        const groveFactor = inGrove ? Math.min(1, 0.35 + (groveNoise - 0.44) * 2.8) : 0.12;
        const baseDensity =
          biome === 'jungle' ? 0.32 : biome === 'grassland' ? 0.24 : biome === 'snow' ? 0.19 : 0.15;
        const treeChance = baseDensity * groveFactor * forestScale;

        let adjacentTrees = 0;
        if (
          x > 0 &&
          tiles[idx - 1].flora !== 'none' &&
          tiles[idx - 1].flora !== 'bush' &&
          tiles[idx - 1].flora !== 'stone_ore' &&
          tiles[idx - 1].flora !== 'gold_ore'
        ) {
          adjacentTrees++;
        }
        if (y > 0) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx2 = x + dx;
            if (nx2 < 0 || nx2 >= width) continue;
            const nf = tiles[(y - 1) * width + nx2].flora;
            if (nf !== 'none' && nf !== 'bush' && nf !== 'stone_ore' && nf !== 'gold_ore') {
              adjacentTrees++;
            }
          }
        }
        const maxAdj = (biome === 'jungle' ? 2 : 1) + (terrain.forests === 'lush' ? 1 : 0);

        const r = rng();
        if (adjacentTrees < maxAdj && r < treeChance) {
          flora = rng() < 0.14 ? 'sapling' : pickTreeForBiome(biome, rng);
        } else if (r < treeChance + (inGrove ? 0.032 : 0.018) && biome !== 'snow') {
          flora = 'bush';
        } else if (r < treeChance + 0.04) {
          flora = rng() < 0.22 ? 'gold_ore' : 'stone_ore';
        }
      } else if (elevation < 0.77) {
        type = 'hills';
        biome = hillsAreSnowy(lat, temp, terrain) ? 'snow' : 'grassland';
        if (rng() < 0.095) {
          flora = rng() < 0.34 ? 'gold_ore' : 'stone_ore';
        }
      } else if (elevation < 0.875 || (ny > 0.36 && temp > 0.45)) {
        type = 'mountain';
      } else {
        type = 'snow_peak';
      }

      if (
        x > 10 &&
        x < width - 10 &&
        y > 10 &&
        y < height - 10 &&
        (type === 'mountain' || type === 'snow_peak' || type === 'hills') &&
        elevation > highestPeakVal
      ) {
        highestPeakVal = elevation;
        highestPeakIdx = idx;
      }

      tiles[idx] = {
        type,
        biome,
        flora,
        height: Math.max(0, Math.min(1, elevation)),
        fire: 0,
        kingdomId: 0,
        cityId: 0,
        variant: Math.floor(rng() * 256),
        watered: 0,
      };
    }
  }

  // Place a volcanic caldera on Ring center OR on the tallest procedural peak (for scenic drama)
  if (preset === 'ring') {
    const vx = Math.floor(cx);
    const vy = Math.floor(cy);
    for (let dy = -3; dy <= 3; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        const d = Math.hypot(dx, dy);
        if (d <= 3.2) {
          const t = tiles[(vy + dy) * width + (vx + dx)];
          t.type = d <= 1.2 ? 'lava' : 'mountain';
          t.biome = 'infernal';
          t.flora = 'none';
        }
      }
    }
    tiles[vy * width + vx].type = 'mountain';
    tiles[vy * width + vx].flora = 'volcano';
  } else if (highestPeakIdx !== -1 && (preset === 'random' || preset === 'archipelago')) {
    const vx = highestPeakIdx % width;
    const vy = (highestPeakIdx - vx) / width;
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const d = Math.hypot(dx, dy);
        if (d <= 2.3) {
          const t = tiles[(vy + dy) * width + (vx + dx)];
          if (!isWaterTile(t.type)) {
            t.type = d <= 1.2 ? 'hills' : 'grass';
            t.biome = 'infernal';
            t.flora = 'none';
          }
        }
      }
    }
    tiles[highestPeakIdx].type = 'mountain';
    tiles[highestPeakIdx].flora = 'volcano';
  }

  recomputeWaterDepthArea(tiles, width, height);

  // Ambient clouds scaled to map size
  const cloudCount = Math.max(7, Math.round((width * height) / 3400));
  const clouds: Cloud[] = [];
  for (let i = 0; i < cloudCount; i++) {
    clouds.push({
      id: i + 1,
      kind: 'normal',
      x: rng() * width,
      y: 8 + rng() * (height - 16),
      radius: 6 + rng() * 5,
      speed: 1.1 + rng() * 0.9,
      life: 9999,
      maxLife: 9999,
      dropTimer: 0,
    });
  }

  return {
    width,
    height,
    seed,
    preset,
    terrain: { ...terrain },
    wildlife: true,
    tiles,
    units: [],
    buildings: [],
    boats: [],
    caravans: [],
    parties: [],
    kingdoms: [],
    cities: [],
    alliances: [],
    activeWars: [],
    clouds,
    tornados: [],
    projectiles: [],
    shockwaves: [],
    particles: createParticlePool(1400),
    particleCursor: 0,
    nextId: 100,
    time: 0,
    year: 1,
    month: 1,
    totalDeaths: 0,
    totalExplosions: 0,
    screenFlash: 0,
    screenFlashColor: '#ffffff',
    trauma: 0,
    events: [],
    weather: { state: 'clear', timer: 40, duration: 40, intensity: 0, windX: 0.35, lightningCooldown: 3 },
    omen: { id: null, timer: 75, duration: 0, strength: 0, last: null },
    story: { tension: 0, nextBeat: 14, told: {} },
  };
}
