import { TILE_SIZE } from './types.ts';
import type { VfxEvent } from './types.ts';

export type RenderParticleKind = 'smoke' | 'spark' | 'ember' | 'debris';

export interface RenderParticle {
  active: boolean;
  kind: RenderParticleKind;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  size: number;
  maxSize: number;
  life: number;
  maxLife: number;
  color: string;
  coreColor: string;
  drag: number;
  alpha: number;
}

export interface CameraShakeOffset {
  x: number;
  y: number;
  trauma: number;
}

/**
 * Distance-attenuated quadratic-trauma Camera Shake controller owned by ArenaRenderer.
 * Produces crisp, weighty camera jolts for large-unit explosions and artillery impacts
 * while keeping normal gunfire steady and capping maximum displacement cleanly.
 */
export class CameraShakeController {
  public trauma = 0;
  private phase = 0;
  private readonly maxOffsetPx: number;
  private readonly decayRate: number;
  private offsetX = 0;
  private offsetY = 0;

  constructor(maxOffsetPx = 4.8, decayRate = 2.15) {
    this.maxOffsetPx = maxOffsetPx;
    this.decayRate = decayRate;
  }

  public reset(): void {
    this.trauma = 0;
    this.offsetX = 0;
    this.offsetY = 0;
  }

  /**
   * Adds a camera shake impulse, optionally attenuated by distance from camera center.
   */
  public addImpulse(
    intensity: number,
    worldX?: number,
    worldY?: number,
    listenerX?: number,
    listenerY?: number,
  ): void {
    let atten = 1.0;
    if (
      worldX !== undefined &&
      worldY !== undefined &&
      listenerX !== undefined &&
      listenerY !== undefined
    ) {
      const distTiles = Math.hypot(worldX - listenerX, worldY - listenerY) / TILE_SIZE;
      // Full punch within 8 tiles, smooth falloff out to 24 tiles
      if (distTiles >= 24) return;
      if (distTiles > 8) {
        atten = 1 - (distTiles - 8) / 16;
        atten = atten * atten;
      }
    }
    const added = Math.max(0, intensity) * atten;
    if (added <= 0.005) return;
    this.trauma = Math.min(1, this.trauma + added);
  }

  public step(dt: number, simTime: number): CameraShakeOffset {
    const safeDt = Math.max(0, Math.min(0.05, dt));
    this.phase = simTime;

    if (this.trauma > 0.001) {
      const shake = this.trauma * this.trauma;
      const mag = shake * this.maxOffsetPx;
      // Dual-frequency organic oscillation so impulses feel weighty, not robotic
      const nx =
        Math.sin(this.phase * 47.0) * 0.65 + Math.cos(this.phase * 83.0 + 1.1) * 0.35;
      const ny =
        Math.cos(this.phase * 53.0 + 0.6) * 0.65 + Math.sin(this.phase * 79.0 + 2.3) * 0.35;
      this.offsetX = Math.round(nx * mag);
      this.offsetY = Math.round(ny * mag);
      this.trauma = Math.max(0, this.trauma - safeDt * this.decayRate);
    } else {
      this.trauma = 0;
      this.offsetX = 0;
      this.offsetY = 0;
    }

    return {
      x: this.offsetX,
      y: this.offsetY,
      trauma: this.trauma,
    };
  }

  public getOffset(): CameraShakeOffset {
    return {
      x: this.offsetX,
      y: this.offsetY,
      trauma: this.trauma,
    };
  }
}

const MAX_RENDER_PARTICLES = 340;

/**
 * Zero-GC pooled particle system owned by ArenaRenderer.
 * Generates rising dark smoke & embers for damaged tanks and directional metallic sparks
 * for armor hits, plus layered blast clouds for artillery strikes and heavy explosions.
 */
export class RenderParticleSystem {
  public readonly pool: RenderParticle[];
  private cursor = 0;
  private rngState = 133791;

  constructor(capacity = MAX_RENDER_PARTICLES) {
    this.pool = Array.from({ length: capacity }, () => ({
      active: false,
      kind: 'smoke',
      x: 0,
      y: 0,
      prevX: 0,
      prevY: 0,
      vx: 0,
      vy: 0,
      size: 2,
      maxSize: 4,
      life: 0,
      maxLife: 1,
      color: '#475569',
      coreColor: '#ffffff',
      drag: 1,
      alpha: 1,
    }));
  }

  private rand(): number {
    this.rngState = (this.rngState * 1664525 + 1013904223) >>> 0;
    return this.rngState / 4294967296;
  }

  public clear(): void {
    for (const p of this.pool) {
      p.active = false;
    }
    this.cursor = 0;
  }

  public getActiveCount(kind?: RenderParticleKind): number {
    let count = 0;
    for (const p of this.pool) {
      if (!p.active) continue;
      if (!kind || p.kind === kind) count++;
    }
    return count;
  }

  private alloc(): RenderParticle {
    const p = this.pool[this.cursor];
    this.cursor = (this.cursor + 1) % this.pool.length;
    p.active = true;
    return p;
  }

  /**
   * Emits high-velocity directional metallic sparks bursting off tank armor / steel on impact.
   */
  public emitArmorSparks(
    x: number,
    y: number,
    normalAngle: number,
    count = 9,
    shieldDeflect = false,
  ): void {
    const spread = shieldDeflect ? 1.5 : 1.05;
    for (let i = 0; i < count; i++) {
      const p = this.alloc();
      const ang = normalAngle + (this.rand() - 0.5) * spread * 2;
      const speed = (shieldDeflect ? 58 : 70) + this.rand() * 95;
      p.kind = 'spark';
      p.x = x + (this.rand() - 0.5) * 2;
      p.y = y + (this.rand() - 0.5) * 2;
      p.prevX = p.x;
      p.prevY = p.y;
      p.vx = Math.cos(ang) * speed;
      p.vy = Math.sin(ang) * speed;
      p.size = 1;
      p.maxSize = 1;
      p.maxLife = 0.14 + this.rand() * 0.18;
      p.life = p.maxLife;
      p.drag = 4.2 + this.rand() * 2.0;
      p.alpha = 0.95;
      if (shieldDeflect) {
        p.color = this.rand() < 0.5 ? '#38bdf8' : '#2dd4bf';
        p.coreColor = '#e0f2fe';
      } else {
        p.color = this.rand() < 0.45 ? '#f97316' : '#fbbf24';
        p.coreColor = '#ffffff';
      }
    }
  }

  /**
   * Emits a rising pixel-art smoke puff (and occasional ember when heavily damaged).
   */
  public emitDamageSmoke(
    x: number,
    y: number,
    damageRatio: number,
    heavyFire = false,
  ): void {
    const p = this.alloc();
    const dark = damageRatio >= 0.55 || heavyFire;
    p.kind = 'smoke';
    p.x = x + (this.rand() - 0.5) * 4;
    p.y = y + (this.rand() - 0.5) * 3;
    p.prevX = p.x;
    p.prevY = p.y;
    p.vx = (this.rand() - 0.35) * 7.5; // gentle rightward breeze drift
    p.vy = -(9 + this.rand() * 10); // rising smoke column
    p.size = 2.0 + this.rand() * 1.2;
    p.maxSize = p.size + 3.2 + damageRatio * 2.2;
    p.maxLife = 0.55 + this.rand() * 0.45;
    p.life = p.maxLife;
    p.drag = 1.1;
    p.alpha = dark ? 0.84 : 0.68;
    p.color = dark
      ? this.rand() < 0.5
        ? '#475569'
        : '#64748b'
      : this.rand() < 0.5
        ? '#64748b'
        : '#94a3b8';
    p.coreColor = dark ? '#1e293b' : '#334155';

    // Critically damaged tanks also spit rising orange fire embers
    if (damageRatio >= 0.5 || heavyFire) {
      if (this.rand() < (heavyFire ? 0.75 : 0.45)) {
        const e = this.alloc();
        e.kind = 'ember';
        e.x = x + (this.rand() - 0.5) * 4;
        e.y = y + (this.rand() - 0.5) * 3;
        e.prevX = e.x;
        e.prevY = e.y;
        e.vx = (this.rand() - 0.5) * 16;
        e.vy = -(16 + this.rand() * 18);
        e.size = 1.5;
        e.maxSize = 1;
        e.maxLife = 0.28 + this.rand() * 0.26;
        e.life = e.maxLife;
        e.drag = 1.8;
        e.alpha = 0.95;
        e.color = this.rand() < 0.5 ? '#fb923c' : '#fde047';
        e.coreColor = '#ffffff';
      }
    }
  }

  /**
   * Emits a multi-layered heavy unit explosion: dark rising smoke column, bright armor sparks,
   * glowing embers, and tumbling steel debris.
   */
  public emitLargeExplosion(x: number, y: number, scale = 1.0): void {
    const smokeCount = Math.round(7 * scale);
    for (let i = 0; i < smokeCount; i++) {
      const ang = this.rand() * Math.PI * 2;
      const dist = this.rand() * 6 * scale;
      this.emitDamageSmoke(
        x + Math.cos(ang) * dist,
        y + Math.sin(ang) * dist,
        0.85,
        true,
      );
    }

    const sparkCount = Math.round(14 * scale);
    for (let i = 0; i < sparkCount; i++) {
      const p = this.alloc();
      const ang = this.rand() * Math.PI * 2;
      const speed = (55 + this.rand() * 105) * Math.min(1.4, scale);
      p.kind = 'spark';
      p.x = x;
      p.y = y;
      p.prevX = x;
      p.prevY = y;
      p.vx = Math.cos(ang) * speed;
      p.vy = Math.sin(ang) * speed;
      p.size = 1;
      p.maxSize = 1;
      p.maxLife = 0.18 + this.rand() * 0.22;
      p.life = p.maxLife;
      p.drag = 3.8;
      p.alpha = 1;
      p.color = this.rand() < 0.5 ? '#f97316' : '#fde047';
      p.coreColor = '#ffffff';
    }

    const debrisCount = Math.round(6 * scale);
    for (let i = 0; i < debrisCount; i++) {
      const d = this.alloc();
      const ang = this.rand() * Math.PI * 2;
      const speed = (28 + this.rand() * 58) * Math.min(1.3, scale);
      d.kind = 'debris';
      d.x = x;
      d.y = y;
      d.prevX = x;
      d.prevY = y;
      d.vx = Math.cos(ang) * speed;
      d.vy = Math.sin(ang) * speed;
      d.size = 2 + (this.rand() < 0.4 ? 1 : 0);
      d.maxSize = d.size;
      d.maxLife = 0.34 + this.rand() * 0.28;
      d.life = d.maxLife;
      d.drag = 4.6;
      d.alpha = 0.9;
      d.color = this.rand() < 0.5 ? '#334155' : '#1e293b';
      d.coreColor = '#64748b';
    }
  }

  /**
   * Emits an artillery / mortar shell impact burst with dark crater smoke, radial shrapnel sparks,
   * and flying scorched debris.
   */
  public emitArtilleryImpact(x: number, y: number, radius: number): void {
    const scale = Math.max(0.85, Math.min(1.6, radius / 22));
    this.emitLargeExplosion(x, y, scale);
  }

  public applyEvent(
    ev: VfxEvent,
    shake: CameraShakeController,
    listenerX: number,
    listenerY: number,
  ): void {
    switch (ev.kind) {
      case 'camera_shake':
        shake.addImpulse(ev.intensity, ev.x, ev.y, listenerX, listenerY);
        break;
      case 'armor_sparks':
        this.emitArmorSparks(ev.x, ev.y, ev.normalAngle, ev.count, ev.shield);
        break;
      case 'large_explosion':
        this.emitLargeExplosion(ev.x, ev.y, ev.scale);
        break;
      case 'artillery_impact':
        this.emitArtilleryImpact(ev.x, ev.y, ev.radius);
        break;
    }
  }

  public update(dt: number): void {
    const safeDt = Math.max(0, Math.min(0.05, dt));
    if (safeDt <= 0) return;

    for (const p of this.pool) {
      if (!p.active) continue;
      p.life -= safeDt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }

      p.prevX = p.x;
      p.prevY = p.y;
      p.x += p.vx * safeDt;
      p.y += p.vy * safeDt;

      const damp = Math.max(0, 1 - p.drag * safeDt);
      p.vx *= damp;
      p.vy *= damp;

      if (p.kind === 'smoke') {
        // Buoyancy keeps smoke curling slowly upward even after drag settles
        p.vy -= 4.5 * safeDt;
        p.vx += 2.2 * safeDt;
      }
    }
  }

  public render(
    ctx: CanvasRenderingContext2D,
    isPointVisible: (x: number, y: number) => boolean,
  ): void {
    ctx.save();

    // Pass 1: Rising dark smoke puffs & debris chunks (underneath bright sparks)
    for (const p of this.pool) {
      if (!p.active) continue;
      if (p.kind !== 'smoke' && p.kind !== 'debris') continue;
      if (!isPointVisible(p.x, p.y)) continue;

      const t = Math.max(0, p.life / p.maxLife);
      const age = 1 - t;

      if (p.kind === 'smoke') {
        const sz = Math.max(2, Math.round(p.size + (p.maxSize - p.size) * age));
        const half = Math.floor(sz / 2);
        const rx = Math.round(p.x);
        const ry = Math.round(p.y);
        ctx.globalAlpha = p.alpha * t * (0.45 + 0.55 * Math.min(1, age * 4));
        ctx.fillStyle = p.color;
        ctx.fillRect(rx - half, ry - half, sz, sz);
        // Subtle darker pixel core for crisp 16px volume
        if (sz >= 4) {
          ctx.fillStyle = p.coreColor;
          ctx.fillRect(rx - half + 1, ry - half + 1, sz - 2, sz - 2);
        }
      } else {
        const sz = Math.max(1, Math.round(p.size));
        ctx.globalAlpha = p.alpha * Math.min(1, t * 1.4);
        ctx.fillStyle = p.color;
        ctx.fillRect(Math.round(p.x - sz / 2), Math.round(p.y - sz / 2), sz, sz);
        ctx.fillStyle = p.coreColor;
        ctx.fillRect(Math.round(p.x), Math.round(p.y), 1, 1);
      }
    }

    // Pass 2: Bright metallic armor sparks & glowing fire embers on top
    for (const p of this.pool) {
      if (!p.active) continue;
      if (p.kind !== 'spark' && p.kind !== 'ember') continue;
      if (!isPointVisible(p.x, p.y)) continue;

      const t = Math.max(0, p.life / p.maxLife);
      const rx = Math.round(p.x);
      const ry = Math.round(p.y);

      if (p.kind === 'spark') {
        const tailX = Math.round(p.x - p.vx * 0.032);
        const tailY = Math.round(p.y - p.vy * 0.032);
        ctx.globalAlpha = p.alpha * t;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(tailX, tailY);
        ctx.lineTo(rx, ry);
        ctx.stroke();

        // White-hot pixel spark tip
        ctx.fillStyle = p.coreColor;
        ctx.fillRect(rx, ry, 1, 1);
      } else {
        ctx.globalAlpha = p.alpha * t;
        ctx.fillStyle = p.color;
        ctx.fillRect(rx, ry, 2, 2);
        ctx.fillStyle = p.coreColor;
        ctx.fillRect(rx, ry, 1, 1);
      }
    }

    ctx.restore();
  }
}
