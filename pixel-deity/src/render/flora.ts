/**
 * Standing plants and rocks. They outnumber everything else and hardly ever
 * change, so each keeps a sprite of its own from the moment it appears and a
 * frame spends nothing on them; only reported tiles are looked at again.
 */

import type { Scene2D, Sprite2D } from "zorzajs/2d";
import { DEPTH_TIE_ORDER, getFloraSortY } from "../game/depthSort.ts";
import type { Sim } from "../sim/sim.ts";
import type { ArtBook } from "./artbook.ts";
import type { Art } from "./atlas.ts";
import { entityLayer, type Budget } from "./lanes.ts";

/** Art is drawn at eight pixels a tile, like the ground. */
const SCALE = 1 / 8;

interface Plant {
  sprite: Sprite2D;
  art: Art;
}

export class FloraLayer {
  private readonly plants = new Map<number, Plant>();
  private readonly scene: Scene2D;
  private readonly budget: Budget;
  private readonly book: ArtBook;

  constructor(scene: Scene2D, budget: Budget, book: ArtBook) {
    this.scene = scene;
    this.budget = budget;
    this.book = book;
  }

  get live(): number {
    return this.plants.size;
  }

  plantAll(sim: Sim): void {
    this.clear();
    for (let i = 0; i < sim.n; i++) if (sim.world.tiles[i].flora !== "none") this.plant(sim, i);
  }

  refresh(sim: Sim, changed: readonly number[]): void {
    for (const i of changed) this.plant(sim, i);
  }

  clear(): void {
    for (const plant of this.plants.values()) plant.sprite.remove();
    this.budget.left += this.plants.size;
    this.plants.clear();
  }

  private plant(sim: Sim, i: number): void {
    const tile = sim.world.tiles[i];
    const art = tile.flora === "none" ? null : this.book.plant(tile.flora, tile.variant);
    const standing = this.plants.get(i);
    if (standing?.art === art) return;
    if (standing) {
      standing.sprite.remove();
      this.plants.delete(i);
      this.budget.left++;
    }
    if (!art || this.budget.left <= 0) return;
    this.budget.left--;
    const x = i % sim.w;
    const y = Math.floor(i / sim.w);
    this.plants.set(i, {
      art,
      sprite: this.scene.addSprite({
        texture: art.texture,
        region: art.region,
        x: x + 0.5,
        y: y + 0.94,
        width: art.width * SCALE,
        height: art.height * SCALE,
        anchorX: 0.5,
        anchorY: 1,
        layer: entityLayer(getFloraSortY(y, tile.flora), DEPTH_TIE_ORDER.flora),
      }),
    });
  }
}
