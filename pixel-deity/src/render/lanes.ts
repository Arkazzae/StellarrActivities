/**
 * Pools of sprites and lines over one Zorza 2D scene.
 *
 * Two kinds of pool, for two kinds of things:
 *
 * - `SpriteLane` is for things with an identity (a unit, a house, a dragon).
 *   Each keeps its own sprite across frames under a numeric key, so a frame
 *   only writes what moved. Whatever was not drawn this frame is swept.
 * - `SpriteStream` and `LineLane` are for anonymous marks (rain, sparks,
 *   shadows, rings). They are filled in order every frame on one fixed layer
 *   and the unused tail is hidden, not removed.
 *
 * Painter order rides on integer layers: `entityLayer()` packs the depth of an
 * entity, its category and its attachment slot, so the scene never needs
 * sorting by hand.
 */

import type { Line2D, Region2D, Scene2D, Sprite2D, Texture2D } from "zorzajs/2d";
import type { AtlasRegion } from "./atlas.ts";
import type { LinearRgb } from "./colors.ts";

/**
 * Fixed painter bands. Ground overlays live at the bottom, the depth-sorted
 * entity band spans 10 000–50 223 (1/8-tile buckets × 32), and the overhead
 * passes stack above it. Higher layers draw later.
 */
export const LAYER = {
  terrain: 0,
  water: 10,
  borders: 20,
  glints: 25,
  floraShadows: 30,
  glows: 40,
  shadows: 50,
  ripples: 60,
  emotes: 58_000,
  atmosphere: 59_000,
  hud: 60_000,
  banners: 60_050,
  projectiles: 60_100,
  dragons: 60_200,
  particles: 60_300,
  shockwaves: 60_400,
  gulls: 60_500,
  clouds: 60_600,
  storm: 60_700,
  sky: 60_750,
  brush: 60_800,
  rain: 61_000,
} as const;

/**
 * The depth layer of a standing entity: buckets a little finer than 1/5 tile, so
 * the 260 rows of the largest map stay below the emotes, the category order
 * inside a bucket, and `attach` (0 the body, 1 its hit flash, 2 gear and
 * scaffolding, 3 the waterline foam) drawn right above it.
 */
export function entityLayer(sortY: number, tieOrder: number, attach = 0): number {
  return 10_000 + Math.floor(sortY * 5.5) * 32 + tieOrder * 4 + attach;
}

/** How many items the scene may still take; pools stop adding at zero instead of throwing. */
export interface Budget {
  left: number;
}

/** The smallest change of opacity worth a write. */
const ALPHA_STEP = 1 / 128;

function sameRegion(a: Region2D, b: Region2D): boolean {
  return a === b || (a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height);
}

interface Slot {
  sprite: Sprite2D;
  texture: Texture2D;
  region: Region2D;
  x: number;
  y: number;
  width: number;
  height: number;
  angle: number;
  color: LinearRgb;
  alpha: number;
  layer: number;
  stamp: number;
}

function addSlot(
  scene: Scene2D, anchorX: number, anchorY: number, art: AtlasRegion,
  x: number, y: number, width: number, height: number, color: LinearRgb, alpha: number, layer: number, angle: number, stamp: number,
): Slot {
  const sprite = scene.addSprite({
    texture: art.texture, region: art.region, x, y, width, height, rotation: angle, anchorX, anchorY, tint: color, alpha, layer,
  });
  return { sprite, texture: art.texture, region: art.region, x, y, width, height, angle, color, alpha, layer, stamp };
}

/** Bring a sprite up to date, writing only what differs. */
function updateSlot(
  slot: Slot, art: AtlasRegion,
  x: number, y: number, width: number, height: number, color: LinearRgb, alpha: number, layer: number, angle: number,
): void {
  const { sprite } = slot;
  if (slot.texture !== art.texture) {
    sprite.texture = art.texture;
    sprite.region = art.region;
    slot.texture = art.texture;
    slot.region = art.region;
  } else if (!sameRegion(slot.region, art.region)) {
    sprite.region = art.region;
    slot.region = art.region;
  }
  if (slot.x !== x) sprite.x = slot.x = x;
  if (slot.y !== y) sprite.y = slot.y = y;
  if (slot.width !== width) sprite.width = slot.width = width;
  if (slot.height !== height) sprite.height = slot.height = height;
  if (slot.angle !== angle) sprite.rotation = slot.angle = angle;
  if (slot.color !== color) {
    sprite.tint = color;
    slot.color = color;
  }
  if (slot.alpha !== alpha && Math.abs(slot.alpha - alpha) >= ALPHA_STEP) sprite.alpha = slot.alpha = alpha;
  if (slot.layer !== layer) sprite.layer = slot.layer = layer;
}

/** Sprites kept per identity. All of a lane share one anchor; keys are unique within the lane. */
export class SpriteLane {
  private readonly slots = new Map<number, Slot>();
  private stamp = 0;
  private readonly scene: Scene2D;
  private readonly budget: Budget;
  private readonly anchorX: number;
  private readonly anchorY: number;

  constructor(scene: Scene2D, budget: Budget, anchorX: number, anchorY: number) {
    this.scene = scene;
    this.budget = budget;
    this.anchorX = anchorX;
    this.anchorY = anchorY;
  }

  beginFrame(): void {
    this.stamp++;
  }

  draw(
    key: number, art: AtlasRegion,
    x: number, y: number, width: number, height: number, color: LinearRgb, alpha: number, layer: number, angle = 0,
  ): void {
    if (alpha <= 0.004 || width <= 0 || height <= 0) return;
    const slot = this.slots.get(key);
    if (slot) {
      updateSlot(slot, art, x, y, width, height, color, alpha, layer, angle);
      slot.stamp = this.stamp;
      return;
    }
    if (this.budget.left <= 0) return;
    this.budget.left--;
    this.slots.set(key, addSlot(this.scene, this.anchorX, this.anchorY, art, x, y, width, height, color, alpha, layer, angle, this.stamp));
  }

  /** Remove what was not drawn since `beginFrame`. */
  endFrame(): void {
    for (const [key, slot] of this.slots) {
      if (slot.stamp === this.stamp) continue;
      slot.sprite.remove();
      this.slots.delete(key);
      this.budget.left++;
    }
  }

  get live(): number {
    return this.slots.size;
  }

  clear(): void {
    for (const slot of this.slots.values()) slot.sprite.remove();
    this.budget.left += this.slots.size;
    this.slots.clear();
  }
}

/** Anonymous marks on one layer, drawn in the order they come. */
export class SpriteStream {
  private readonly slots: Slot[] = [];
  private count = 0;
  private shown = 0;
  private readonly scene: Scene2D;
  private readonly budget: Budget;
  private readonly layer: number;
  private readonly anchor: number;

  /** `anchor` 0 places marks by their top left corner, 0.5 by their middle. */
  constructor(scene: Scene2D, budget: Budget, layer: number, anchor = 0) {
    this.scene = scene;
    this.budget = budget;
    this.layer = layer;
    this.anchor = anchor;
  }

  beginFrame(): void {
    this.count = 0;
  }

  draw(art: AtlasRegion, x: number, y: number, width: number, height: number, color: LinearRgb, alpha: number, angle = 0): void {
    if (alpha <= 0.004 || width <= 0 || height <= 0) return;
    const slot = this.slots[this.count];
    if (!slot) {
      if (this.budget.left <= 0) return;
      this.budget.left--;
      this.slots.push(addSlot(this.scene, this.anchor, this.anchor, art, x, y, width, height, color, alpha, this.layer, angle, 0));
      this.shown = ++this.count;
      return;
    }
    updateSlot(slot, art, x, y, width, height, color, alpha, this.layer, angle);
    if (this.count >= this.shown) {
      slot.sprite.visible = true;
      this.shown = this.count + 1;
    }
    this.count++;
  }

  /** Hide the tail left over from a busier frame. */
  endFrame(): void {
    for (let i = this.count; i < this.shown; i++) this.slots[i].sprite.visible = false;
    this.shown = this.count;
  }

  get live(): number {
    return this.shown;
  }

  clear(): void {
    for (const slot of this.slots) slot.sprite.remove();
    this.budget.left += this.slots.length;
    this.slots.length = 0;
    this.count = 0;
    this.shown = 0;
  }
}

interface LineSlot {
  line: Line2D;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  width: number;
  color: LinearRgb;
  alpha: number;
  layer: number;
}

/** Line segments for rings, wakes and lightning, reused by index. */
export class LineLane {
  private readonly slots: LineSlot[] = [];
  private count = 0;
  private readonly scene: Scene2D;
  private readonly capacity: number;

  constructor(scene: Scene2D, capacity: number) {
    this.scene = scene;
    this.capacity = capacity;
  }

  beginFrame(): void {
    this.count = 0;
  }

  draw(x0: number, y0: number, x1: number, y1: number, width: number, color: LinearRgb, alpha: number, layer: number): void {
    if (alpha <= 0.004 || width <= 0) return;
    const slot = this.slots[this.count];
    if (!slot) {
      if (this.count >= this.capacity) return;
      const line = this.scene.addLine({ x0, y0, x1, y1, width, tint: color, alpha, layer });
      this.slots.push({ line, x0, y0, x1, y1, width, color, alpha, layer });
      this.count++;
      return;
    }
    this.count++;
    if (slot.width !== width) slot.line.width = slot.width = width;
    if (slot.x0 !== x0 || slot.y0 !== y0 || slot.x1 !== x1 || slot.y1 !== y1) {
      slot.line.set(x0, y0, x1, y1);
      slot.x0 = x0;
      slot.y0 = y0;
      slot.x1 = x1;
      slot.y1 = y1;
    }
    if (slot.color !== color) {
      slot.line.tint = color;
      slot.color = color;
    }
    if (slot.alpha !== alpha && Math.abs(slot.alpha - alpha) >= ALPHA_STEP) slot.line.alpha = slot.alpha = alpha;
    if (slot.layer !== layer) slot.line.layer = slot.layer = layer;
  }

  /** A closed ellipse drawn as a polyline: shockwaves, wakes and ripples. */
  ring(cx: number, cy: number, rx: number, ry: number, segments: number, width: number, color: LinearRgb, alpha: number, layer: number): void {
    let previousX = cx + rx;
    let previousY = cy;
    for (let i = 1; i <= segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      const x = cx + Math.cos(a) * rx;
      const y = cy + Math.sin(a) * ry;
      this.draw(previousX, previousY, x, y, width, color, alpha, layer);
      previousX = x;
      previousY = y;
    }
  }

  endFrame(): void {
    while (this.slots.length > this.count) this.slots.pop()!.line.remove();
  }

  clear(): void {
    this.count = 0;
    this.endFrame();
  }
}
