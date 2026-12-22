/**
 * What the renderer hands to its draw passes: the world and its runtime, the
 * view of this frame, the art and the pools to draw into. A pass never touches
 * the engine itself.
 */

import type { WorldState } from "../game/types.ts";
import type { Sim } from "../sim/sim.ts";
import type { ArtBook } from "./artbook.ts";
import type { AtlasRegion } from "./atlas.ts";
import type { LineLane, SpriteLane, SpriteStream } from "./lanes.ts";
import type { LodTier } from "./lod.ts";
import type { TerrainLayer } from "./terrain.ts";

/** World tile at the centre of the screen, and CSS pixels per tile. */
export interface CameraState {
  x: number;
  y: number;
  zoom: number;
}

/** What the interface asks the renderer to show. */
export interface RenderOptions {
  showBorders: boolean;
  showClouds: boolean;
  showEmotes: boolean;
  hoverTile: { tx: number; ty: number } | null;
  brushRadius: number;
  showBrush: boolean;
  inspectedUnitId: number | null;
}

/** Everything derived from the camera and the clock for one frame. */
export interface ViewInfo {
  zoom: number;
  lod: LodTier;
  /** 0 until the closeup zoom, 1 at maximum detail. */
  closeup: number;
  /** World seconds, smooth between two ticks of the simulation. */
  time: number;
  /** Share of the current tick already elapsed: positions blend from the last one by it. */
  blend: number;
  /** Beat of flames and banners. */
  beat: number;
  /** Visible tiles, with a margin. */
  minTx: number;
  maxTx: number;
  minTy: number;
  maxTy: number;
  /** Viewport in world tiles, without the shake of the camera. */
  left: number;
  top: number;
  width: number;
  height: number;
}

/** The pools, one per anchor for things with an identity and one per layer for passing marks. */
export interface Pools {
  /** Placed by the top left corner: buildings, boats, carts, fires. */
  bodies: SpriteLane;
  /** Placed by the feet and leaning around them: units. */
  units: SpriteLane;
  /** What units carry, wear and give off. */
  gear: SpriteLane;
  water: SpriteStream;
  glints: SpriteStream;
  glows: SpriteStream;
  shadows: SpriteStream;
  emotes: SpriteStream;
  air: SpriteStream;
  hud: SpriteStream;
  banners: SpriteStream;
  shots: SpriteStream;
  dragons: SpriteStream;
  particles: SpriteStream;
  gulls: SpriteStream;
  clouds: SpriteStream;
  storm: SpriteStream;
  sky: SpriteStream;
  brush: SpriteStream;
  rain: SpriteStream;
  lines: LineLane;
}

/** An event worth a glance: rings spread from where it happened. */
export interface Ping {
  x: number;
  y: number;
  color: string;
  bornAt: number;
}

export interface PassHost {
  readonly book: ArtBook;
  /** White texel every flat mark is cut from. */
  readonly white: AtlasRegion;
  readonly world: WorldState;
  readonly sim: Sim;
  readonly options: RenderOptions;
  readonly view: ViewInfo;
  readonly pools: Pools;
  readonly terrain: TerrainLayer;
  readonly pings: readonly Ping[];
}
