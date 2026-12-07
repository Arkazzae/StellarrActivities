import { TILE_SIZE } from './types.ts';
import type { VfxEvent } from './types.ts';

export type RenderParticleKind =
  | 'smoke'
  | 'spark'
  | 'ember'
  | 'debris'
  | 'flash'
  | 'fire'
  | 'ring'
  | 'muzzle'
  | 'dust';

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
  /** Facing for directional effects (muzzle flames), spin for debris. */
  angle: number;
  /** Stable per-particle noise so pixel shapes don't shimmer frame to frame. */
  seed: number;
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

const MAX_RENDER_PARTICLES = 520;

/** Fireball colour ramp, hottest first: white core → yellow → orange → red → soot. */
export const FIRE_RAMP = ['#fffbeb', '#fde047', '#fb923c', '#ea580c', '#b91c1c', '#44403c'] as const;

/**
 * Zero-GC pooled particle system owned by ArenaRenderer.
 *
 * Every effect is built from a few hand-tuned layers drawn at native pixel
 * resolution: a white-hot flash, a fireball that cools through `FIRE_RAMP`,
 * a pixel shock ring, soot smoke that swells and drifts, tumbling debris,
 * streaking sparks and slow embers. Damaged tanks smoke, armour throws
 * sparks, shots leave a muzzle flash and every round that stops leaves a puff.
 */
export class RenderParticleSystem {
  public readonly pool: RenderParticle[];
  private cursor = 0;
  private rngState = 133791;

  constructor(capacity = MAX_RENDER_PARTICLES) {
    this.pool = Array.from({ length: capacity }, () => ({
      active: false,
      kind: 'smoke' as RenderParticleKind,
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
      angle: 0,
      seed: 0,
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

  private alloc(kind: RenderParticleKind, x: number, y: number): RenderParticle {
    const p = this.pool[this.cursor];
    this.cursor = (this.cursor + 1) % this.pool.length;
    p.active = true;
    p.kind = kind;
    p.x = x;
    p.y = y;
    p.prevX = x;
    p.prevY = y;
    p.vx = 0;
    p.vy = 0;
    p.angle = 0;
    p.drag = 1;
    p.alpha = 1;
    p.seed = Math.floor(this.rand() * 1024);
    return p;
  }

  private spark(x: number, y: number, ang: number, speed: number, life: number, hot: boolean): RenderParticle {
    const p = this.alloc('spark', x, y);
    p.vx = Math.cos(ang) * speed;
    p.vy = Math.sin(ang) * speed;
    p.size = 1;
    p.maxSize = 1;
    p.maxLife = life;
    p.life = life;
    p.drag = 3.8 + this.rand() * 2.2;
    p.alpha = 1;
    p.color = hot ? (this.rand() < 0.5 ? '#fde047' : '#fb923c') : this.rand() < 0.45 ? '#f97316' : '#fbbf24';
    p.coreColor = '#ffffff';
    return p;
  }

  private flash(x: number, y: number, size: number, life: number, color = '#fde047'): void {
    const p = this.alloc('flash', x, y);
    p.size = size;
    p.maxSize = size;
    p.maxLife = life;
    p.life = life;
    p.color = color;
    p.coreColor = '#ffffff';
  }

  private ring(x: number, y: number, radius: number, life: number, color: string): void {
    const p = this.alloc('ring', x, y);
    p.size = 1;
    p.maxSize = radius;
    p.maxLife = life;
    p.life = life;
    p.color = color;
    p.coreColor = color;
    p.alpha = 0.85;
  }

  private ember(x: number, y: number, spread: number, rise: number): void {
    const e = this.alloc('ember', x + (this.rand() - 0.5) * spread, y + (this.rand() - 0.5) * spread);
    e.vx = (this.rand() - 0.5) * 22;
    e.vy = -(rise + this.rand() * rise);
    e.size = 1;
    e.maxSize = 1;
    e.maxLife = 0.45 + this.rand() * 0.5;
    e.life = e.maxLife;
    e.drag = 1.6;
    e.alpha = 1;
    e.color = this.rand() < 0.5 ? '#fb923c' : '#fde047';
    e.coreColor = '#fffbeb';
  }

  /**
   * Directional sparks bursting off armour or steel, a pinpoint impact flash,
   * and on a shield deflect a cyan ripple instead of hot metal.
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
      const ang = normalAngle + (this.rand() - 0.5) * spread * 2;
      const speed = (shieldDeflect ? 58 : 70) + this.rand() * 95;
      const p = this.spark(
        x + (this.rand() - 0.5) * 2,
        y + (this.rand() - 0.5) * 2,
        ang,
        speed,
        0.14 + this.rand() * 0.18,
        false,
      );
      p.drag = 4.2 + this.rand() * 2.0;
      p.alpha = 0.95;
      if (shieldDeflect) {
        p.color = this.rand() < 0.5 ? '#38bdf8' : '#2dd4bf';
        p.coreColor = '#e0f2fe';
      }
    }
    if (shieldDeflect) {
      this.flash(x, y, 3, 0.08, '#67e8f9');
      this.ring(x, y, 7, 0.24, '#2dd4bf');
    } else {
      this.flash(x, y, 3, 0.06);
    }
  }

  /**
   * A rising soot puff from a damaged hull (and the odd ember when it burns).
   */
  public emitDamageSmoke(
    x: number,
    y: number,
    damageRatio: number,
    heavyFire = false,
  ): void {
    const dark = damageRatio >= 0.55 || heavyFire;
    const p = this.alloc('smoke', x + (this.rand() - 0.5) * 4, y + (this.rand() - 0.5) * 3);
    p.vx = (this.rand() - 0.35) * 7.5; // gentle rightward breeze drift
    p.vy = -(9 + this.rand() * 10); // rising smoke column
    p.size = 2 + Math.floor(this.rand() * 2);
    p.maxSize = p.size + 3 + Math.round(damageRatio * 3);
    p.maxLife = 0.6 + this.rand() * 0.5;
    p.life = p.maxLife;
    p.drag = 1.1;
    p.alpha = dark ? 0.82 : 0.62;
    p.color = dark ? (this.rand() < 0.5 ? '#3f3f46' : '#52525b') : this.rand() < 0.5 ? '#71717a' : '#a1a1aa';
    p.coreColor = dark ? '#18181b' : '#3f3f46';

    // Critically damaged hulls also spit rising embers.
    if ((damageRatio >= 0.5 || heavyFire) && this.rand() < (heavyFire ? 0.75 : 0.45)) {
      this.ember(x, y, 4, 16);
    }
  }

  /**
   * A layered blast: a white-hot flash, a fireball cooling through
   * `FIRE_RAMP`, a pixel shock ring, sparks, tumbling debris, lingering
   * embers and a soot column that swells and drifts off.
   */
  public emitLargeExplosion(x: number, y: number, scale = 1.0): void {
    const s = Math.max(0.6, Math.min(2, scale));

    this.flash(x, y, Math.round(5 + 4 * s), 0.09 + 0.03 * s, '#fef9c3');
    this.ring(x, y, Math.round(9 + 8 * s), 0.26 + 0.06 * s, '#fde68a');

    const fireCount = Math.round(6 * s);
    for (let i = 0; i < fireCount; i++) {
      const ang = this.rand() * Math.PI * 2;
      const dist = this.rand() * 4 * s;
      const f = this.alloc('fire', x + Math.cos(ang) * dist, y + Math.sin(ang) * dist);
      const speed = 8 + this.rand() * 26 * s;
      f.vx = Math.cos(ang) * speed;
      f.vy = Math.sin(ang) * speed - 4;
      f.size = Math.round(2 + this.rand() * 2 * s);
      f.maxSize = Math.round(f.size + 2 + this.rand() * 3 * s);
      f.maxLife = 0.32 + this.rand() * 0.22 + 0.06 * s;
      f.life = f.maxLife;
      f.drag = 3.4;
      f.alpha = 1;
      f.color = FIRE_RAMP[1];
      f.coreColor = FIRE_RAMP[0];
    }

    // Soot: overlapping puffs that billow out of the fireball and drift.
    const smokeCount = Math.round(10 * s);
    for (let i = 0; i < smokeCount; i++) {
      const ang = this.rand() * Math.PI * 2;
      const dist = 1 + this.rand() * 5 * s;
      const p = this.alloc('smoke', x + Math.cos(ang) * dist, y + Math.sin(ang) * dist);
      const speed = 5 + this.rand() * 12 * s;
      p.vx = Math.cos(ang) * speed + 2;
      p.vy = Math.sin(ang) * speed - (6 + this.rand() * 8);
      p.size = 3 + Math.floor(this.rand() * 2);
      p.maxSize = Math.round(p.size + 4 + this.rand() * 4 * s);
      p.maxLife = 0.9 + this.rand() * 0.65;
      p.life = p.maxLife;
      p.drag = 1.8;
      p.alpha = 0.6;
      p.color = this.rand() < 0.5 ? '#52525b' : '#3f3f46';
      p.coreColor = '#27272a';
    }

    const sparkCount = Math.round(14 * s);
    for (let i = 0; i < sparkCount; i++) {
      const ang = this.rand() * Math.PI * 2;
      const speed = (55 + this.rand() * 105) * Math.min(1.4, s);
      this.spark(x, y, ang, speed, 0.18 + this.rand() * 0.22, true);
    }

    const debrisCount = Math.round(6 * s);
    for (let i = 0; i < debrisCount; i++) {
      const d = this.alloc('debris', x, y);
      const ang = this.rand() * Math.PI * 2;
      const speed = (28 + this.rand() * 58) * Math.min(1.3, s);
      d.vx = Math.cos(ang) * speed;
      d.vy = Math.sin(ang) * speed;
      d.size = 2 + (this.rand() < 0.4 ? 1 : 0);
      d.maxSize = d.size;
      d.maxLife = 0.42 + this.rand() * 0.3;
      d.life = d.maxLife;
      d.drag = 4.2;
      d.alpha = 1;
      d.angle = this.rand() * Math.PI;
      d.color = this.rand() < 0.5 ? '#3f3f46' : '#27272a';
      d.coreColor = this.rand() < 0.5 ? '#a1a1aa' : '#f97316';
    }

    const emberCount = Math.round(4 * s);
    for (let i = 0; i < emberCount; i++) this.ember(x, y, 6 * s, 10);
  }

  /**
   * A shell landing from above: the blast plus a ring of thrown dirt.
   */
  public emitArtilleryImpact(x: number, y: number, radius: number): void {
    const scale = Math.max(0.85, Math.min(1.6, radius / 22));
    this.emitLargeExplosion(x, y, scale);
    const clods = Math.round(6 * scale);
    for (let i = 0; i < clods; i++) {
      const ang = (i / clods) * Math.PI * 2 + this.rand() * 0.5;
      const d = this.alloc('dust', x + Math.cos(ang) * 3, y + Math.sin(ang) * 3);
      const speed = 30 + this.rand() * 30 * scale;
      d.vx = Math.cos(ang) * speed;
      d.vy = Math.sin(ang) * speed;
      d.size = 2;
      d.maxSize = 4;
      d.maxLife = 0.5 + this.rand() * 0.3;
      d.life = d.maxLife;
      d.drag = 5;
      d.alpha = 0.7;
      d.color = '#57534e';
      d.coreColor = '#78716c';
    }
  }

  /**
   * The flame at a gun's mouth: a short forward tongue with side jets and a
   * curl of grey smoke. `heavy` widens it for big guns.
   */
  public emitMuzzleFlash(x: number, y: number, angle: number, heavy = false): void {
    const f = this.alloc('muzzle', x, y);
    f.angle = angle;
    f.size = heavy ? 6 : 4;
    f.maxSize = f.size;
    f.maxLife = heavy ? 0.09 : 0.07;
    f.life = f.maxLife;
    f.color = '#fb923c';
    f.coreColor = '#fef9c3';
    const puffs = heavy ? 3 : 2;
    for (let i = 0; i < puffs; i++) {
      const p = this.alloc('smoke', x + Math.cos(angle) * 2, y + Math.sin(angle) * 2);
      const spd = 14 + this.rand() * 18;
      const a = angle + (this.rand() - 0.5) * 0.9;
      p.vx = Math.cos(a) * spd;
      p.vy = Math.sin(a) * spd - 3;
      p.size = 1 + Math.floor(this.rand() * 2);
      p.maxSize = p.size + 2;
      p.maxLife = 0.28 + this.rand() * 0.2;
      p.life = p.maxLife;
      p.drag = 4;
      p.alpha = 0.5;
      p.color = '#a1a1aa';
      p.coreColor = '#71717a';
    }
  }

  /** Where a round stops: a pinpoint flash and a small kick of dust. */
  public emitImpactPuff(x: number, y: number, heavy = false): void {
    this.flash(x, y, heavy ? 4 : 3, 0.06, '#fde68a');
    const n = heavy ? 3 : 2;
    for (let i = 0; i < n; i++) {
      const ang = this.rand() * Math.PI * 2;
      const d = this.alloc('dust', x, y);
      d.vx = Math.cos(ang) * (8 + this.rand() * 14);
      d.vy = Math.sin(ang) * (8 + this.rand() * 14) - 4;
      d.size = 1;
      d.maxSize = heavy ? 4 : 3;
      d.maxLife = 0.3 + this.rand() * 0.2;
      d.life = d.maxLife;
      d.drag = 4;
      d.alpha = 0.55;
      d.color = '#78716c';
      d.coreColor = '#a8a29e';
    }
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

      if (p.kind === 'smoke' || p.kind === 'fire') {
        // Buoyancy keeps smoke and flame curling upward after drag settles.
        p.vy -= (p.kind === 'fire' ? 9 : 4.5) * safeDt;
        p.vx += 2.2 * safeDt;
      } else if (p.kind === 'debris') {
        p.angle += safeDt * 14;
      }
    }
  }
}

/** Colour of a fireball particle at `t` (1 = just born, 0 = gone). */
export function fireColorAt(t: number): string {
  const age = 1 - Math.max(0, Math.min(1, t));
  const idx = Math.min(FIRE_RAMP.length - 1, 1 + Math.floor(age * (FIRE_RAMP.length - 1)));
  return FIRE_RAMP[idx];
}
