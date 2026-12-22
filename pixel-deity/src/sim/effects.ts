/**
 * What is there only to be seen: particles, rings and the flash and shake of
 * the screen. They run on the clock of the picture, not of the simulation, and
 * nothing in the world depends on them, so they use their own dice.
 */

import type { WorldState } from '../game/types.ts';

const dice = Math.random;

export function spark(
  world: WorldState,
  x: number,
  y: number,
  vx: number,
  vy: number,
  color: string,
  size: number,
  life: number,
  z = 0,
  vz = 0,
  gravity = 0,
): void {
  const p = world.particles[world.particleCursor];
  world.particleCursor = (world.particleCursor + 1) % world.particles.length;
  p.active = true;
  p.x = x;
  p.y = y;
  p.vx = vx;
  p.vy = vy;
  p.z = z;
  p.vz = vz;
  p.size = size;
  p.color = color;
  p.life = life;
  p.maxLife = life;
  p.gravity = gravity;
}

/** A burst of `count` sparks in alternating colours. */
export function burst(world: WorldState, x: number, y: number, count: number, power: number, colors: readonly string[], size = 2.2, life = 0.55): void {
  for (let i = 0; i < count; i++) {
    const a = dice() * Math.PI * 2;
    const v = power * (0.35 + dice() * 0.65);
    spark(world, x, y, Math.cos(a) * v, Math.sin(a) * v - power * 0.25, colors[i % colors.length], size, life * (0.7 + dice() * 0.6));
  }
}

/** An even ring of sparks, for blessings and proclamations. */
export function halo(world: WorldState, x: number, y: number, count: number, power: number, colors: readonly string[]): void {
  for (let i = 0; i < count; i++) {
    const a = (Math.PI * 2 * i) / count;
    spark(world, x, y, Math.cos(a) * power, Math.sin(a) * power - 3, colors[i % colors.length], 2.4, 0.7);
  }
}

export function ring(world: WorldState, x: number, y: number, maxRadius: number, color: string, lineWidth = 3): void {
  world.shockwaves.push({ x, y, radius: 0.5, maxRadius, color, alpha: 0.9, lineWidth });
}

export function shake(world: WorldState, amount: number): void {
  world.trauma = Math.min(1, world.trauma + amount);
}

export function flash(world: WorldState, amount: number, color: string): void {
  if (amount < world.screenFlash) return;
  world.screenFlash = amount;
  world.screenFlashColor = color;
}

/** Advance the show by a frame. Paused worlds keep only the flash and shake settling. */
export function stepEffects(world: WorldState, dt: number, frozen: boolean): void {
  world.screenFlash = Math.max(0, world.screenFlash - dt * 2.2);
  world.trauma = Math.max(0, world.trauma - dt * 1.7);
  if (frozen) return;
  for (const p of world.particles) {
    if (!p.active) continue;
    p.life -= dt;
    if (p.life <= 0) {
      p.active = false;
      continue;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.gravity !== 0) {
      p.vz -= p.gravity * dt;
      p.z += p.vz * dt;
      if (p.z < 0) {
        p.z = 0;
        p.vz *= -0.35;
      }
    }
  }
  const waves = world.shockwaves;
  for (let i = waves.length - 1; i >= 0; i--) {
    const wave = waves[i];
    wave.radius += (wave.maxRadius * 1.15 - wave.radius) * Math.min(1, dt * 4.5) + dt * 2;
    wave.alpha -= dt * 1.5;
    if (wave.alpha <= 0 || wave.radius >= wave.maxRadius) {
      waves[i] = waves[waves.length - 1];
      waves.pop();
    }
  }
  const bolt = world.weather.boltAlpha ?? 0;
  if (bolt > 0) world.weather.boltAlpha = Math.max(0, bolt - dt * 3.4);
}
