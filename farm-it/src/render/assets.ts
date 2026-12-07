// Floating-island and drifting-debris models: the selection table by farm size, the per-size
// island scaling and the cached GLB decoding. Zorza reads these raw streams; nothing here
// renders, and the only mesh each asset holds is validated by the reader itself.

import { islandDimensions } from '../scene/floatingIsland.ts';
import { DEBRIS_KINDS } from '../scene/spaceDebris.ts';
import { readGlb, type GlbAsset } from './glb.ts';

const ISLANDS = [
  [3, 'moonlet', 0.79], [5, 'red-canyon', 1.21], [8, 'frost-cobalt', 1.05], [10, 'basalt', 1],
  [12, 'amethyst', 1.15], [15, 'verdant', 0.91], [20, 'gold-geode', 0.92], [30, 'obsidian', 1],
] as const;
const urls = import.meta.glob<string>('../scene/spaceAssets/*.glb', { eager: true, query: '?url', import: 'default' });

export interface SpaceModel {
  name: string;
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array | null;
  indices: Uint32Array;
  material: GlbAsset['material'];
  image: GlbAsset['image'];
}

export function islandModelForSize(size: number) {
  return ISLANDS.filter(([minimum]) => size >= minimum).at(-1) ?? ISLANDS[0];
}

/** Scale the island streams to the farm size and lift the shelf onto the turf plane. Normals
    follow the inverse per-axis scale and renormalise, exactly as geometry.scale() did. */
export function scaledIslandModel(asset: SpaceModel, size: number): SpaceModel {
  const { halfWidth, depth } = islandDimensions(size);
  const [, , depthScale] = islandModelForSize(size);
  const positions = new Float32Array(asset.positions.length);
  const normals = new Float32Array(asset.normals.length);
  for (let i = 0; i < asset.positions.length; i += 3) {
    positions[i] = asset.positions[i] * halfWidth;
    positions[i + 1] = asset.positions[i + 1] * depth * depthScale + 0.025;
    positions[i + 2] = asset.positions[i + 2] * halfWidth;
    const nx = asset.normals[i] / halfWidth;
    const ny = asset.normals[i + 1] / (depth * depthScale);
    const nz = asset.normals[i + 2] / halfWidth;
    const length = Math.hypot(nx, ny, nz) || 1;
    normals[i] = nx / length;
    normals[i + 1] = ny / length;
    normals[i + 2] = nz / length;
  }
  return { ...asset, positions, normals };
}

/** The neighbour islands of a voice room all wear the smallest island, scaled by their farm. */
export const ISLET_MODEL = 'moonlet';
export const ISLET_SIZE = 3;

/** Cache the decoded sources while the scene is active: the current island, the debris and the
    islet the archipelago's neighbours share. */
export class SpaceIslandAssets {
  private readonly models = new Map<string, Promise<SpaceModel | undefined>>();

  async forSize(size: number): Promise<SpaceModel[]> {
    const [, island] = islandModelForSize(size);
    const islandId = urls[`../scene/spaceAssets/${island}.glb`] ? island : 'basalt';
    const assets = await Promise.all([
      this.load(islandId, 'island'),
      this.load(ISLET_MODEL, 'islet'),
      ...DEBRIS_KINDS.map(kind => this.load(kind, `space.${kind}`)),
    ]);
    return assets.filter(model => model !== undefined);
  }

  /** One decode per file; the same file may serve under two names (the 3×3 island and the islet). */
  private load(id: string, name: string): Promise<SpaceModel | undefined> {
    return this.decode(id).then(model => model && { ...model, name });
  }

  private decode(id: string): Promise<SpaceModel | undefined> {
    const cached = this.models.get(id);
    if (cached) return cached;
    const url = urls[`../scene/spaceAssets/${id}.glb`];
    if (!url) return Promise.resolve(undefined);
    const task = readGlb(url).then(({ streams, material, image }): SpaceModel => ({
      name: id,
      positions: streams.positions,
      normals: streams.normals,
      uvs: streams.uvs,
      indices: streams.indices,
      material,
      image,
    })).catch((error: unknown) => {
      console.warn(`Farm It could not load space asset ${id}.`, error);
      return undefined;
    });
    this.models.set(id, task);
    return task;
  }

  dispose(): void {
    // The decoded streams are plain typed arrays; the encoders own the ImageBitmaps they make.
    this.models.clear();
  }
}