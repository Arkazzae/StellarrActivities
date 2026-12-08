/**
 * Shared types between the world renderer and its draw passes.
 *
 * A pass receives a `PassHost` — the scene, the atlas bank, the live world,
 * the computed view (zoom, LOD, alpha ramps, visible tile rect) and the sprite
 * lanes — and never touches the engine directly. That keeps every pass a pure
 * function of the frame state and the atlas the renderer owns.
 */

import type { Texture2D } from "zorzajs/2d";
import type { WorldState } from "../game/types.ts";
import type { AtlasBank } from "./atlas.ts";
import type { LinearRgba } from "./colors.ts";
import type { LineLane, SpriteLane } from "./lanes.ts";
import type { LodTier } from "./lod.ts";
import type { TerrainLayer } from "./terrain.ts";

/** Camera in the old renderer's terms: world-tile center and pixels per tile. */
export interface CameraState {
  x: number;
  y: number;
  zoom: number;
}

/** Per-frame interface toggles, mirroring the old canvas renderer options. */
export interface RenderOptions {
  showBorders: boolean;
  showClouds: boolean;
  showEmotes?: boolean;
  hoverTile: { tx: number; ty: number } | null;
  brushRadius: number;
  showBrush: boolean;
  inspectedUnitId: number | null;
}

/** Everything derived from the camera and world time for one frame. */
export interface ViewInfo {
  zoom: number;
  lod: LodTier;
  /** 0 at the strategic minimum zoom, 1 once units are full size. */
  unitLodAlpha: number;
  /** 0 until the closeup diorama zoom, 1 at maximum detail. */
  closeupAlpha: number;
  time: number;
  /** Quantized shimmer phase, `floor(time * 2.5)`. */
  wavePhase: number;
  /** Flame/banner animation frame, `floor(time * 7)`. */
  flameFrame: number;
  minTx: number;
  maxTx: number;
  minTy: number;
  maxTy: number;
  /** Viewport corners in world tiles, unshaken — anchors screen-space passes. */
  viewLeft: number;
  viewTop: number;
  viewRight: number;
  viewBottom: number;
  /** Viewport size in CSS pixels, for screen-space weather math. */
  viewportW: number;
  viewportH: number;
}

/**
 * The sprite lanes, grouped by pivot convention (a Zorza pivot is fixed at
 * add time). Keys inside a lane are globally unique with a type prefix
 * (`flora:`, `bld:`, `unit:` …).
 */
export interface Lanes {
  /** Top-left anchored quads: terrain art, shadows, decorations, weather. */
  flat: SpriteLane;
  /** Center anchored quads: particles, projectiles, dragons, glow discs. */
  centered: SpriteLane;
  /** Feet anchored (pivot 0.5, 1): ground units, rotated around their feet. */
  units: SpriteLane;
  /** Top-left attachments rotated around the unit's feet by the renderer. */
  unitFx: SpriteLane;
  lines: LineLane;
}

export interface PassHost {
  readonly bank: AtlasBank;
  readonly world: WorldState;
  readonly options: RenderOptions;
  readonly view: ViewInfo;
  readonly lanes: Lanes;
  /** The terrain layer: animated water points, foam, lava and flora entries. */
  readonly terrain: TerrainLayer;
  /** Cached linear tint for `#hex` or `rgba()` colors at the given alpha. */
  tint(color: string, alpha?: number): LinearRgba;
  /** The 1×1 white texture every flat quad tints from. */
  white(): Texture2D;
  kingdomColor(kingdomId: number): string;
  kingdomEra(kingdomId: number): number;
  /** Next free line-segment index in this frame's shared stream. */
  lineSlot(): number;
  /** Reserve `count` consecutive line slots; returns the first index. */
  lineSlots(count: number): number;
}