/**
 * The arena renderer: a Zorza world pass (WebGPU, falling back to WebGL 2) plus a transparent 2D overlay
 * for the vector flourishes, driven by one frame loop.
 *
 * Camera shake and the pooled VFX particles live here exactly where they
 * lived in the original canvas renderer — the simulation only emits events,
 * this class turns them into weight — and hands the composed frame to the
 * engine and the overlay in the same tick.
 */

import { createEngine2D } from "zorzajs/2d";
import type { Engine2D } from "zorzajs/2d";

import { loadArenaArt } from "./extras.ts";
import type { GameEngine } from "../game/engine.ts";
import { ALL_FACTIONS, VIEW_HEIGHT, VIEW_WIDTH } from "../game/types.ts";
import type { InputState } from "../game/types.ts";
import { CameraShakeController, RenderParticleSystem } from "../game/vfx.ts";
import type { OverlayStrings } from "./overlay.ts";
import { OverlayRenderer } from "./overlay.ts";
import { ZorzaWorld } from "./world.ts";

export interface RendererCanvases {
  /** The world canvas, on whichever Zorza backend started. */
  world: HTMLCanvasElement;
  /** The transparent overlay stacked above it. */
  overlay: HTMLCanvasElement;
}

export class ArenaRenderer {
  public readonly cameraShake = new CameraShakeController(4.8, 2.15);
  public readonly particleSystem = new RenderParticleSystem(340);

  private readonly engine2d: Engine2D;
  private readonly world: ZorzaWorld;
  private readonly overlay: OverlayRenderer;
  private readonly overlayCtx: CanvasRenderingContext2D;
  private readonly overlayCanvas: HTMLCanvasElement;
  private lastSimTime = -1;
  private lastSectorIndex = -1;
  private smokeTickAccum = 0;
  /** Rounds seen last frame: new ids get a muzzle flash, vanished ones an impact puff. */
  private liveShells = new Map<number, { x: number; y: number; heavy: boolean }>();
  private nextShells = new Map<number, { x: number; y: number; heavy: boolean }>();
  private cssWidth = 384;

  private constructor(
    engine2d: Engine2D,
    world: ZorzaWorld,
    overlay: OverlayRenderer,
    overlayCtx: CanvasRenderingContext2D,
    overlayCanvas: HTMLCanvasElement,
  ) {
    this.engine2d = engine2d;
    this.world = world;
    this.overlay = overlay;
    this.overlayCtx = overlayCtx;
    this.overlayCanvas = overlayCanvas;
  }

  static async create(canvases: RendererCanvases): Promise<ArenaRenderer> {
    const engine2d = await createEngine2D(canvases.world);
    const overlayCtx = canvases.overlay.getContext("2d");
    if (!overlayCtx) throw new Error("overlay 2d context unavailable");
    const art = await loadArenaArt();
    const world = new ZorzaWorld(engine2d, art);
    return new ArenaRenderer(engine2d, world, new OverlayRenderer(overlayCtx), overlayCtx, canvases.overlay);
  }

  /**
   * Size both canvases to the same CSS box; the caller keeps the 384:240
   * aspect via layout, and pixel snap keeps the art on whole texels.
   */
  resize(cssWidth: number, cssHeight: number, dpr: number): void {
    this.cssWidth = cssWidth;
    this.engine2d.resize(cssWidth, cssHeight, dpr);
    this.overlayCanvas.width = Math.max(1, Math.round(cssWidth * dpr));
    this.overlayCanvas.height = Math.max(1, Math.round(cssHeight * dpr));
  }

  private syncVfxFromEngine(engine: GameEngine): { shakeX: number; shakeY: number } {
    const resetDetected =
      this.lastSimTime < 0 ||
      engine.simTime < this.lastSimTime ||
      engine.sectorIndex !== this.lastSectorIndex;
    if (resetDetected) {
      this.cameraShake.reset();
      this.particleSystem.clear();
      this.smokeTickAccum = 0;
      this.lastSectorIndex = engine.sectorIndex;
      this.liveShells.clear();
    }

    const dt =
      this.lastSimTime < 0 ? 0.016 : Math.max(0, Math.min(0.05, engine.simTime - this.lastSimTime));
    this.lastSimTime = engine.simTime;

    const listenerX = engine.camX + VIEW_WIDTH / 2;
    const listenerY = engine.camY + VIEW_HEIGHT / 2;

    const events = engine.drainVfxEvents();
    for (const ev of events) {
      this.particleSystem.applyEvent(ev, this.cameraShake, listenerX, listenerY);
    }

    if (engine.phase === "playing" && dt > 0) {
      this.trackShells(engine);
      this.emitDamagedEntitiesSmoke(engine, dt);
      const shake = this.cameraShake.step(dt, engine.simTime);
      this.particleSystem.update(dt);
      return { shakeX: shake.x, shakeY: shake.y };
    }

    const currentShake = this.cameraShake.getOffset();
    return { shakeX: currentShake.x, shakeY: currentShake.y };
  }

  /**
   * Shells are engine state with no fire/impact events of their own: a round
   * seen for the first time flashes at its muzzle, a round that vanished
   * kicks up a puff where it stopped.
   */
  private trackShells(engine: GameEngine): void {
    const next = this.nextShells;
    next.clear();
    for (const proj of engine.projectiles) {
      const heavy = proj.radius >= 2.2 || proj.explosiveRadius > 0 || proj.damage >= 2;
      if (!this.liveShells.has(proj.id) && engine.isPointVisible(proj.trailX, proj.trailY)) {
        this.particleSystem.emitMuzzleFlash(proj.trailX, proj.trailY, Math.atan2(proj.vy, proj.vx), heavy);
      }
      next.set(proj.id, { x: proj.x, y: proj.y, heavy });
    }
    for (const [id, last] of this.liveShells) {
      if (!next.has(id) && engine.isPointVisible(last.x, last.y)) {
        this.particleSystem.emitImpactPuff(last.x, last.y, last.heavy);
      }
    }
    this.nextShells = this.liveShells;
    this.liveShells = next;
  }

  private emitDamagedEntitiesSmoke(engine: GameEngine, dt: number): void {
    this.smokeTickAccum += dt;
    const stepInterval = 0.095;
    if (this.smokeTickAccum < stepInterval) return;
    this.smokeTickAccum -= stepInterval;

    // 1. The damaged player tank coughs rear-deck smoke and embers.
    const p = engine.player;
    if (p.hp > 0 && p.hp < p.maxHp) {
      const ratio = 1 - p.hp / Math.max(1, p.maxHp);
      const emitChance = 0.35 + ratio * 0.65;
      if (Math.random() < emitChance) {
        const rearX = p.x - Math.cos(p.hullAngle) * 3.5;
        const rearY = p.y - Math.sin(p.hullAngle) * 3.5;
        this.particleSystem.emitDamageSmoke(rearX, rearY, ratio, ratio >= 0.65);
      }
    }

    // 2. Damaged allies and enemies rise with battle smoke.
    for (const u of engine.units) {
      if (u.hp >= u.maxHp && u.aiState !== "ko") continue;
      // A crew waiting for its new hull has no wreck left to smoke.
      if (u.aiState === "ko" && u.koTimer <= 0) continue;
      if (u.faction !== "blue" && !engine.isPointVisible(u.x, u.y)) continue;
      const ratio = u.aiState === "ko" ? 1.0 : 1 - u.hp / Math.max(1, u.maxHp);
      const emitChance = u.aiState === "ko" ? 0.9 : 0.28 + ratio * 0.6;
      if (Math.random() < emitChance) {
        this.particleSystem.emitDamageSmoke(
          u.x,
          u.y - 1,
          ratio,
          u.aiState === "ko" || ratio >= 0.6,
        );
      }
    }

    // 3. Hurt turrets and HQ bunkers leak darker wisps.
    for (const t of engine.turrets) {
      if (t.destroyed || t.hp >= t.maxHp) continue;
      if (!engine.isPointVisible(t.x, t.y)) continue;
      const ratio = 1 - t.hp / Math.max(1, t.maxHp);
      if (Math.random() < 0.25 + ratio * 0.45) {
        this.particleSystem.emitDamageSmoke(t.x, t.y - 2, ratio, ratio >= 0.65);
      }
    }

    for (const f of ALL_FACTIONS) {
      const b = engine.bases[f];
      if (b.destroyed || b.hp >= b.maxHp) continue;
      if (!engine.isPointVisible(b.x, b.y)) continue;
      const ratio = 1 - b.hp / Math.max(1, b.maxHp);
      if (Math.random() < 0.3 + ratio * 0.55) {
        this.particleSystem.emitDamageSmoke(
          b.x + (Math.random() - 0.5) * 14,
          b.y + (Math.random() - 0.5) * 10,
          ratio,
          ratio >= 0.55,
        );
      }
    }
  }

  render(engine: GameEngine, input: InputState, strings: OverlayStrings): void {
    const { shakeX, shakeY } = this.syncVfxFromEngine(engine);
    const camX = Math.round(engine.camX) + shakeX;
    const camY = Math.round(engine.camY) + shakeY;

    this.world.beginFrame();
    this.world.frame(engine, this.particleSystem, camX, camY);
    this.world.camera.setView(camX + VIEW_WIDTH / 2, camY + VIEW_HEIGHT / 2, this.cssWidth / VIEW_WIDTH);
    this.engine2d.render(this.world.scene, this.world.camera);

    const scale = this.overlayCanvas.width / 384;
    this.overlayCtx.setTransform(scale, 0, 0, scale, 0, 0);
    this.overlay.frame(engine, { camX, camY, input, strings });
  }

  destroy(): void {
    this.world.scene.destroy();
    this.engine2d.destroy();
  }
}
