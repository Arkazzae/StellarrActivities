/**
 * Canvas pointer and wheel input: painting with the active power, dragging the
 * camera, hovering tiles and clicking to inspect. Tile coordinates come from
 * the renderer's screen-to-world projection, so camera shake and zoom stay in
 * sync with what the player sees.
 */

import type { WorldRenderer } from "../render/renderer.ts";

export type InputMode = "paint" | "pan" | "inspect";

export interface TilePoint {
  tx: number;
  ty: number;
}

export interface InputHandlers {
  mode(): InputMode;
  onHover(tile: TilePoint | null): void;
  onPress(tile: TilePoint, button: number): void;
  onDrag(tile: TilePoint | null): void;
  onPanDelta(dx: number, dy: number): void;
  onRelease(): void;
  onWheel(delta: number): void;
}

export class CanvasInput {
  private pressed = false;
  private panAnchor: { x: number; y: number } | null = null;
  private lastTile: TilePoint | null = null;

  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: WorldRenderer;
  private readonly handlers: InputHandlers;

  constructor(
    canvas: HTMLCanvasElement,
    renderer: WorldRenderer,
    handlers: InputHandlers,
  ) {
    this.canvas = canvas;
    this.renderer = renderer;
    this.handlers = handlers;
    this.canvas.addEventListener("pointerdown", (event) => this.down(event));
    window.addEventListener("pointermove", (event) => this.move(event));
    window.addEventListener("pointerup", (event) => this.up(event));
    window.addEventListener("pointercancel", () => this.release());
    this.canvas.addEventListener("wheel", (event) => this.wheel(event), { passive: false });
    this.canvas.addEventListener("contextmenu", (event) => event.preventDefault());
  }

  private tileOf(event: PointerEvent | WheelEvent): TilePoint | null {
    const world = this.renderer.clientToWorld(event.clientX, event.clientY);
    if (!world) return null;
    const tx = Math.floor(world.x);
    const ty = Math.floor(world.y);
    return { tx, ty };
  }

  private down(event: PointerEvent): void {
    if (event.button !== 0) return;
    this.pressed = true;
    this.panAnchor = { x: event.clientX, y: event.clientY };
    const tile = this.tileOf(event);
    this.lastTile = tile;
    if (tile) this.handlers.onPress(tile, event.button);
    this.canvas.setPointerCapture?.(event.pointerId);
  }

  private move(event: PointerEvent): void {
    if (!this.pressed) {
      this.handlers.onHover(this.tileOf(event));
      return;
    }
    if (this.handlers.mode() === "pan" && this.panAnchor) {
      const dx = event.clientX - this.panAnchor.x;
      const dy = event.clientY - this.panAnchor.y;
      this.panAnchor = { x: event.clientX, y: event.clientY };
      this.handlers.onPanDelta(dx, dy);
      return;
    }
    const tile = this.tileOf(event);
    if (tile && (!this.lastTile || tile.tx !== this.lastTile.tx || tile.ty !== this.lastTile.ty)) {
      this.lastTile = tile;
      this.handlers.onDrag(tile);
    }
  }

  private up(event: PointerEvent): void {
    if (!this.pressed || event.button !== 0) return;
    this.release();
  }

  private release(): void {
    if (!this.pressed) return;
    this.pressed = false;
    this.panAnchor = null;
    this.lastTile = null;
    this.handlers.onRelease();
  }

  private wheel(event: WheelEvent): void {
    event.preventDefault();
    this.handlers.onWheel(event.deltaY);
  }
}