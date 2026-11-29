import { World } from './world.ts';
import { loadScene, type Scene } from './scenes.ts';
import { pasteRegion, unpackWorld } from './snapshot.ts';
import type { BrushShape, Material, Tool } from './materials.ts';
import type { SimSettings } from './settings.ts';
import type { Label } from './world.ts';

// Every edit of the chamber is a plain-data command. The UI only submits
// them; the session applies them right before the next simulation step, and
// every frame while paused. Solo applies them with no delay. A shared chamber
// will send the very same commands over the network, stamped with a step.
export type Command =
  | { type: 'brush', x: number, y: number, radius: number, tool: Tool, erase: boolean, material: Material, dx: number, dy: number, shape: BrushShape, strength?: number, replace?: Material }
  | { type: 'line', x0: number, y0: number, x1: number, y1: number, radius: number, tool: Tool, erase: boolean, material: Material, dx: number, dy: number, shape: BrushShape, strength?: number, replace?: Material }
  | { type: 'rect', x0: number, y0: number, x1: number, y1: number, erase: boolean, material: Material, filled: boolean, replace?: Material }
  | { type: 'paste', region: Uint8Array, x: number, y: number, rotation: number, flip: boolean }
  | { type: 'fill', x: number, y: number, material: Material }
  | { type: 'scene', scene: Scene }
  | { type: 'load', snapshot: Uint8Array }
  | { type: 'settings', settings: Partial<SimSettings> }
  | { type: 'component', x: number, y: number, temp?: number, state?: 0 | 1 }
  | { type: 'decor', x: number, y: number, radius: number, shape: BrushShape, color: number }
  | { type: 'decor-clear' }
  | { type: 'label', label: Label }
  | { type: 'step' };

export class Session {
  world: World;
  // Told when a command swaps in another World (a loaded snapshot can have a
  // different size), so the renderer and the view can follow.
  onReplace: (world: World) => void = () => {};
  private readonly queue: Command[] = [];

  constructor(world: World) {
    this.world = world;
  }

  get pending() {
    return this.queue.length;
  }

  submit(command: Command) {
    this.queue.push(command);
  }

  flush() {
    if (!this.queue.length) return false;
    for (const command of this.queue) {
      const next = applyCommand(this.world, command);
      if (next !== this.world) {
        this.world = next;
        this.onReplace(next);
      }
    }
    this.queue.length = 0;
    return true;
  }
}

export function applyCommand(world: World, c: Command): World {
  switch (c.type) {
    case 'brush':
      world.brush(c.x, c.y, c.radius, c.erase ? 'erase' : c.tool, c.material, c.dx, c.dy, c.shape, c.strength, c.replace);
      return world;
    case 'line':
      lineCells(c.x0, c.y0, c.x1, c.y1, (x, y) =>
        world.brush(x, y, c.radius, c.erase ? 'erase' : c.tool, c.material, c.dx, c.dy, c.shape, c.strength, c.replace));
      return world;
    case 'rect':
      world.rect(c.x0, c.y0, c.x1, c.y1, c.erase, c.material, c.filled, c.replace);
      return world;
    case 'paste':
      pasteRegion(world, c.region, c.x, c.y, c.rotation, c.flip);
      return world;
    case 'fill':
      world.fill(c.x, c.y, c.material);
      return world;
    case 'scene':
      loadScene(world, c.scene);
      return world;
    case 'load':
      return unpackWorld(c.snapshot, world);
    case 'settings':
      world.configure(c.settings);
      return world;
    case 'component':
      world.component(c.x, c.y, { temp: c.temp, state: c.state });
      return world;
    case 'decor':
      world.decorate(c.x, c.y, c.radius, c.shape, c.color);
      return world;
    case 'decor-clear':
      world.decor.fill(0);
      return world;
    case 'label':
      world.writeLabel(c.label);
      return world;
    case 'step':
      world.step();
      return world;
  }
}

// Continuous Bresenham segment, every cell visited once, ends included.
export function lineCells(x0: number, y0: number, x1: number, y1: number, visit: (x: number, y: number) => void) {
  const dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0);
  const stepX = x0 < x1 ? 1 : -1, stepY = y0 < y1 ? 1 : -1;
  let err = dx - dy;
  for (;;) {
    visit(x0, y0);
    if (x0 === x1 && y0 === y1) break;
    const twice = err * 2;
    if (twice > -dy) { err -= dy; x0 += stepX; }
    if (twice < dx) { err += dx; y0 += stepY; }
  }
}
