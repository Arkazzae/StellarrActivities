/**
 * Sprite and line slot lanes over one Zorza 2D scene.
 *
 * Every drawn entity owns a stable slot keyed by its identity (`unit:17`,
 * `flora:812`, …). A frame walks the visible entities, updates their slots and
 * sweeps the untouched ones, so slots survive across frames and only real
 * changes reach the GPU buffers. Writes are compared against the last state:
 * a static tree costs nothing after its first frame, and `setLayer` — the one
 * call that re-sorts the scene — only fires when an entity actually crosses a
 * depth bucket.
 *
 * Depth ordering rides on integer layers: `entityLayer()` packs the quantized
 * sortY, the category tie order and an attachment slot into one integer, so
 * Zorza's own painter order (higher layer later, insertion order within a
 * layer) reproduces the old unified Y-sort without per-frame churn.
 */

import type { Region2D, Scene2D, Texture2D } from "zorzajs/2d";
import type { AtlasRegion } from "./atlas.ts";
import type { LinearRgba } from "./colors.ts";

/**
 * Fixed painter bands. Ground overlays live at the bottom, the Y-sorted
 * entity band spans 10 000–50 223 (1/8-tile buckets × 32), and the overhead
 * passes stack above it. Higher layers draw later.
 */
export const LAYER = {
  terrain: 0,
  water: 10,
  borders: 20,
  glints: 25,
  floraShadows: 30,
  groundFx: 100, // dynamic shadows, firelight, glows, dust — floor(sortY*8) added
  emotes: 58_000,
  atmosphere: 59_000,
  hud: 60_000,
  projectiles: 60_100,
  dragons: 60_200,
  particles: 60_300,
  shockwaves: 60_400,
  gulls: 60_500,
  clouds: 60_600,
  storm: 60_700,
  brush: 60_800,
  rain: 61_000,
} as const;

/**
 * The quantized depth layer for a standing entity: 1/8-tile buckets, the
 * category tie order inside a bucket, and `attach` (0 base sprite, 1 hit
 * flash, 2 gear or carried overlays, 3 the waterline foam) drawn right above
 * its entity.
 */
export function entityLayer(sortY: number, tieOrder: number, attach = 0): number {
  const bucket = Math.floor(sortY * 8);
  return 10_000 + bucket * 32 + tieOrder * 4 + attach;
}

/** The ground band layer for a flat shadow or glow under `y`. */
export function groundLayer(y: number): number {
  return LAYER.groundFx + Math.floor(y * 8);
}

export interface SpriteDraw {
  x: number;
  y: number;
  width: number;
  height: number;
  angle?: number;
  tint: LinearRgba;
  layer: number;
}

interface SpriteSlot extends SpriteDraw {
  handle: number;
  texture: Texture2D;
  region: Region2D;
  pivotX: number;
  pivotY: number;
  stamp: number;
}

/**
 * A pool of sprite slots sharing one pivot convention (the pivot is fixed at
 * add time, so feet-anchored units and center-anchored projectiles live in
 * separate lanes).
 */
export class SpriteLane {
  private readonly slots = new Map<string, SpriteSlot>();
  private stamp = 0;
  private readonly scene: Scene2D;
  readonly pivotX: number;
  readonly pivotY: number;

  constructor(scene: Scene2D, pivotX: number, pivotY: number) {
    this.scene = scene;
    this.pivotX = pivotX;
    this.pivotY = pivotY;
  }

  beginFrame(): void {
    this.stamp++;
  }

  /** Update (or create) the slot for `key` and draw it this frame. */
  draw(key: string, region: AtlasRegion, o: SpriteDraw): void {
    let slot = this.slots.get(key);
    if (
      slot &&
      (slot.texture !== region.texture ||
        slot.region.x !== region.region.x ||
        slot.region.y !== region.region.y ||
        slot.region.width !== region.region.width ||
        slot.region.height !== region.region.height)
    ) {
      // The atlas moved the sprite to another sheet: rebuild the slot.
      this.scene.remove(slot.handle);
      slot = undefined;
    }
    if (!slot) {
      const handle = this.scene.addSprite({
        texture: region.texture,
        region: region.region,
        x: o.x,
        y: o.y,
        width: o.width,
        height: o.height,
        angle: o.angle ?? 0,
        pivotX: this.pivotX,
        pivotY: this.pivotY,
        tint: o.tint,
        layer: o.layer,
      });
      slot = {
        handle,
        texture: region.texture,
        region: { ...region.region },
        pivotX: this.pivotX,
        pivotY: this.pivotY,
        ...o,
        angle: o.angle ?? 0,
        stamp: this.stamp,
      };
      this.slots.set(key, slot);
      return;
    }
    if (slot.x !== o.x || slot.y !== o.y || slot.width !== o.width || slot.height !== o.height || slot.angle !== (o.angle ?? 0)) {
      this.scene.setSpriteTransform(slot.handle, o.x, o.y, o.width, o.height, o.angle ?? 0);
      slot.x = o.x;
      slot.y = o.y;
      slot.width = o.width;
      slot.height = o.height;
      slot.angle = o.angle ?? 0;
    }
    if (
      slot.tint[0] !== o.tint[0] || slot.tint[1] !== o.tint[1] ||
      slot.tint[2] !== o.tint[2] || slot.tint[3] !== o.tint[3]
    ) {
      this.scene.setTint(slot.handle, o.tint[0], o.tint[1], o.tint[2], o.tint[3]);
      slot.tint = o.tint;
    }
    if (slot.layer !== o.layer) {
      this.scene.setLayer(slot.handle, o.layer);
      slot.layer = o.layer;
    }
    slot.stamp = this.stamp;
  }

  /** Drop slots not drawn this frame. */
  endFrame(): void {
    for (const [key, slot] of this.slots) {
      if (slot.stamp < this.stamp) {
        this.scene.remove(slot.handle);
        this.slots.delete(key);
      }
    }
  }

  get live(): number {
    return this.slots.size;
  }

  clear(): void {
    for (const slot of this.slots.values()) this.scene.remove(slot.handle);
    this.slots.clear();
  }
}

interface LineSlot {
  handle: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  width: number;
  color: LinearRgba;
  layer: number;
}

/**
 * A grow-and-shrink pool of line segments for rings, wakes, ripples and
 * lightning. Segments are reused by index; the tail beyond this frame's count
 * is removed.
 */
export class LineLane {
  private readonly slots: LineSlot[] = [];
  private readonly scene: Scene2D;

  constructor(scene: Scene2D) {
    this.scene = scene;
  }

  /** Write segment `index` of this frame's stream. */
  set(
    index: number,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    width: number,
    color: LinearRgba,
    layer: number,
  ): void {
    let slot = this.slots[index];
    if (!slot) {
      const handle = this.scene.addLine({ x0, y0, x1, y1, width, color, layer });
      slot = { handle, x0, y0, x1, y1, width, color, layer };
      this.slots[index] = slot;
      return;
    }
    if (slot.x0 !== x0 || slot.y0 !== y0 || slot.x1 !== x1 || slot.y1 !== y1 || slot.width !== width) {
      this.scene.setLine(slot.handle, x0, y0, x1, y1, width);
      slot.x0 = x0;
      slot.y0 = y0;
      slot.x1 = x1;
      slot.y1 = y1;
      slot.width = width;
    }
    if (
      slot.color[0] !== color[0] || slot.color[1] !== color[1] ||
      slot.color[2] !== color[2] || slot.color[3] !== color[3]
    ) {
      this.scene.setTint(slot.handle, color[0], color[1], color[2], color[3]);
      slot.color = color;
    }
    if (slot.layer !== layer) {
      this.scene.setLayer(slot.handle, layer);
      slot.layer = layer;
    }
  }

  /** Remove segments past this frame's stream length. */
  endFrame(count: number): void {
    while (this.slots.length > count) {
      const slot = this.slots.pop()!;
      this.scene.remove(slot.handle);
    }
  }

  clear(): void {
    for (const slot of this.slots) this.scene.remove(slot.handle);
    this.slots.length = 0;
  }
}

/** A closed ring approximated by a polyline, used for shockwaves and wakes. */
export function strokeRing(
  lane: LineLane,
  reserve: (count: number) => number,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  segments: number,
  width: number,
  color: LinearRgba,
  layer: number,
): void {
  let index = reserve(segments);
  let previousX = cx + rx;
  let previousY = cy;
  for (let i = 1; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    const x = cx + Math.cos(a) * rx;
    const y = cy + Math.sin(a) * ry;
    lane.set(index++, previousX, previousY, x, y, width, color, layer);
    previousX = x;
    previousY = y;
  }
}