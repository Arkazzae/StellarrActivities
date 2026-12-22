/** Things that fly, fall, spin and explode: arrows, bombs, meteors and tornados. */

import type { Projectile } from '../game/types.ts';
import { isWaterTile, recomputeWaterDepthArea } from '../game/worldGen.ts';
import { record } from './chronicle.ts';
import { hurtBuilding } from './cities.ts';
import { burst, flash, ring, shake, spark } from './effects.ts';
import { TICK, eachNear, isGround, setFire, setOwner, tileAt, touch, type Sim } from './sim.ts';
import { hurt } from './units.ts';

export type BlastKind = 'fireball' | 'grenade' | 'tnt' | 'meteor' | 'nuke' | 'tsar' | 'volcano';

/** Blow a hole in the world. Craters near the sea fill with water. */
export function explode(sim: Sim, cx: number, cy: number, radius: number, kind: BlastKind): void {
  const { world, rand } = sim;
  world.totalExplosions++;
  const huge = kind === 'nuke' || kind === 'tsar';
  const crater = radius * (huge ? 0.3 : 0.36);
  const x0 = Math.max(1, Math.floor(cx - radius));
  const y0 = Math.max(1, Math.floor(cy - radius));
  const x1 = Math.min(sim.w - 2, Math.ceil(cx + radius));
  const y1 = Math.min(sim.h - 2, Math.ceil(cy + radius));
  let flooded = false;
  const charges: number[] = [];
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      if (d > radius) continue;
      const i = y * sim.w + x;
      const tile = world.tiles[i];
      if (tile.flora === 'tnt') charges.push(i);
      if (isWaterTile(tile.type)) continue;
      const deep = d < crater;
      if (deep && kind !== 'fireball' && kind !== 'volcano') {
        const shore = [i - 1, i + 1, i - sim.w, i + sim.w].some((j) => isWaterTile(world.tiles[j].type));
        if (huge || shore) {
          tile.type = 'shallow_water';
          tile.biome = 'none';
          tile.road = 0;
          setOwner(sim, i, 0, 0);
          flooded = true;
        } else {
          tile.type = tile.type === 'mountain' || tile.type === 'snow_peak' ? 'hills' : 'scorched';
          tile.road = 0;
        }
        if (tile.flora !== 'volcano') tile.flora = 'none';
        touch(sim, i);
      } else if (rand() < (kind === 'fireball' ? 0.35 : 0.8)) {
        if (tile.flora !== 'none' && tile.flora !== 'volcano' && tile.flora !== 'tnt') tile.flora = 'none';
        if (tile.type !== 'mountain' && tile.type !== 'snow_peak' && tile.type !== 'lava' && tile.type !== 'hills' && kind !== 'fireball') tile.type = 'scorched';
        if (rand() < (huge ? 0.4 : 0.25)) setFire(sim, i, 3 + rand() * 4);
        touch(sim, i);
      }
    }
  }
  if (flooded) reshapeWater(sim, x0, y0, x1, y1);

  const power = kind === 'tsar' ? 2600 : kind === 'nuke' ? 1500 : kind === 'meteor' ? 420 : kind === 'fireball' ? 34 : 170;
  eachNear(sim, cx, cy, radius, (u, d2) => {
    hurt(sim, u, power * (1 - (Math.sqrt(d2) / radius) * 0.75), { fire: kind === 'fireball' });
  });
  for (let b = world.buildings.length - 1; b >= 0; b--) {
    const building = world.buildings[b];
    if (!building) continue;
    const d = Math.hypot(building.tx + 0.5 - cx, building.ty + 0.5 - cy);
    if (d <= radius) hurtBuilding(sim, building, power * (1 - (d / radius) * 0.7) * 0.8, true);
  }
  for (let b = world.boats.length - 1; b >= 0; b--) {
    const boat = world.boats[b];
    if (Math.hypot(boat.x - cx, boat.y - cy) <= radius) boat.hp -= power;
  }

  ring(world, cx, cy, radius * 1.5, huge ? '#fef3c7' : '#fdba74', huge ? 6 : 3);
  if (huge) ring(world, cx, cy, radius * 2.1, '#fb923c', 4);
  burst(world, cx, cy, huge ? 90 : Math.round(8 + radius * 3), 5 + radius * 0.9, ['#fef08a', '#fb923c', '#dc2626', '#78716c'], huge ? 4 : 2.6, huge ? 1.3 : 0.7);
  if (huge) {
    for (let n = 0; n < 60; n++) {
      spark(world, cx + (rand() - 0.5) * radius * 0.8, cy, (rand() - 0.5) * 6, -8 - rand() * 14, n % 3 === 0 ? '#57534e' : '#d6d3d1', 5, 1.6);
    }
    flash(world, 1, '#fff7ed');
  }
  shake(world, huge ? 1 : Math.min(0.6, radius * 0.06));
  sim.sound({ kind: huge ? 'nuke' : 'explosion', intensity: Math.min(1, radius / 10), x: cx, y: cy });
  for (const i of charges) {
    // An earlier charge of the chain may have set this one off already.
    if (world.tiles[i].flora !== 'tnt') continue;
    world.tiles[i].flora = 'none';
    touch(sim, i);
    explode(sim, (i % sim.w) + 0.5, Math.floor(i / sim.w) + 0.5, 5, 'tnt');
  }
}

/** Recompute the depth bands after the coast moved, and tell everyone who sails or walks there. */
export function reshapeWater(sim: Sim, x0: number, y0: number, x1: number, y1: number): void {
  recomputeWaterDepthArea(sim.world.tiles, sim.w, sim.h, x0, y0, x1, y1);
  const pad = 8;
  for (let y = Math.max(0, y0 - pad); y <= Math.min(sim.h - 1, y1 + pad); y++) {
    for (let x = Math.max(0, x0 - pad); x <= Math.min(sim.w - 1, x1 + pad); x++) {
      const i = y * sim.w + x;
      if (isWaterTile(sim.world.tiles[i].type) || sim.sail[i] !== 0) touch(sim, i);
    }
  }
}

export function launch(sim: Sim, kind: Projectile['kind'], tx: number, ty: number, seconds: number, damage = 0, fromX = tx, fromY = ty - 22, side = 0): void {
  const { world } = sim;
  world.projectiles.push({
    id: world.nextId++,
    kind,
    x: fromX,
    y: fromY,
    startX: fromX,
    startY: fromY,
    targetX: tx,
    targetY: ty,
    progress: 0,
    duration: seconds,
    ownerSide: side,
    ownerId: 0,
    targetId: 0,
    damage,
    altitude: kind === 'fireball' ? 0 : 24,
  });
}

/** Meteors fall from the upper left, trailing fire. One with star metal in it leaves ore behind. */
export function dropMeteor(sim: Sim, tx: number, ty: number, ore = false): void {
  launch(sim, 'meteor', tx, ty, 0.75, ore ? 1 : 0, tx - 24, ty - 30);
}

/** Tear the ground open along a wandering line; what stands on it comes down. */
export function quake(sim: Sim, tx: number, ty: number, length = 34): void {
  const { world, rand } = sim;
  let qx = tx;
  let qy = ty;
  let angle = rand() * Math.PI * 2;
  for (let step = 0; step < length; step++) {
    angle += (rand() - 0.5) * 0.7;
    qx += Math.cos(angle) * 1.1;
    qy += Math.sin(angle) * 1.1;
    const ix = Math.round(qx);
    const iy = Math.round(qy);
    if (ix < 1 || ix >= sim.w - 1 || iy < 1 || iy >= sim.h - 1) break;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const i = (iy + dy) * sim.w + ix + dx;
        const tile = world.tiles[i];
        const house = sim.site[i] ? sim.buildings.get(sim.site[i]) : undefined;
        if (house) hurtBuilding(sim, house, dx === 0 && dy === 0 ? 9999 : 90);
        if (tile.flora !== 'volcano') tile.flora = 'none';
        tile.road = 0;
        if (dx === 0 && dy === 0) tile.type = rand() < 0.3 ? 'mountain' : 'hills';
        else if (!isWaterTile(tile.type)) tile.type = 'soil';
        touch(sim, i);
      }
    }
    spark(world, ix, iy, (rand() - 0.5) * 10, -8 - rand() * 8, '#a8a29e', 2.4, 0.7, 0, 5, 16);
  }
  reshapeWater(sim, Math.max(0, tx - 26), Math.max(0, ty - 26), Math.min(sim.w - 1, tx + 26), Math.min(sim.h - 1, ty + 26));
  eachNear(sim, tx, ty, length * 0.6, (u) => {
    if (u.altitude === 0 && rand() < 0.3) hurt(sim, u, 12 + rand() * 20);
  });
  shake(world, 0.75);
  record(sim, 'earthquake', 'disaster', 2, {}, tx, ty);
  sim.sound({ kind: 'explosion', intensity: 1, x: tx, y: ty });
}

/** Raise a cone with a crater on top. */
export function openCrater(sim: Sim, tx: number, ty: number): void {
  const x0 = Math.max(0, tx - 2);
  const y0 = Math.max(0, ty - 2);
  const x1 = Math.min(sim.w - 1, tx + 2);
  const y1 = Math.min(sim.h - 1, ty + 2);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const d = Math.hypot(x - tx, y - ty);
      if (d > 2.3) continue;
      const i = y * sim.w + x;
      const tile = sim.world.tiles[i];
      const house = sim.site[i] ? sim.buildings.get(sim.site[i]) : undefined;
      if (house) hurtBuilding(sim, house, 9999, true);
      tile.type = d <= 1.2 ? 'mountain' : 'hills';
      tile.biome = 'infernal';
      tile.flora = d < 0.5 ? 'volcano' : 'none';
      tile.road = 0;
      touch(sim, i);
    }
  }
  reshapeWater(sim, x0, y0, x1, y1);
  shake(sim.world, 0.35);
}

export function stepProjectiles(sim: Sim): void {
  const { world } = sim;
  const list = world.projectiles;
  for (let n = list.length - 1; n >= 0; n--) {
    const p = list[n];
    p.progress += TICK / p.duration;
    const t = Math.min(1, p.progress);
    if (p.kind === 'arrow') {
      p.x = p.startX + (p.targetX - p.startX) * t;
      p.y = p.startY + (p.targetY - p.startY) * t;
      p.altitude = Math.sin(t * Math.PI) * 1.6;
    } else {
      const fall = p.kind === 'fireball' ? t : t * t;
      p.x = p.startX + (p.targetX - p.startX) * fall;
      p.y = p.startY + (p.targetY - p.startY) * fall;
      p.altitude = p.kind === 'fireball' ? 0 : 24 * (1 - fall);
      if (p.kind === 'meteor') spark(world, p.x, p.y - p.altitude * 0.55, 2, -2, sim.rand() < 0.5 ? '#fb923c' : '#fef08a', 3, 0.4);
    }
    if (t < 1) continue;
    list[n] = list[list.length - 1];
    list.pop();
    land(sim, p);
  }
}

function land(sim: Sim, p: Projectile): void {
  switch (p.kind) {
    case 'arrow': {
      const target = sim.units.get(p.targetId);
      if (target && target.hp > 0 && Math.hypot(target.x - p.targetX, target.y - 0.4 - p.targetY) < 1.3) {
        hurt(sim, target, p.damage, { by: sim.units.get(p.ownerId) ?? null, side: p.ownerSide });
      }
      return;
    }
    case 'fireball':
      explode(sim, p.targetX, p.targetY, 2.6, 'fireball');
      return;
    case 'grenade':
      explode(sim, p.targetX + 0.5, p.targetY + 0.5, 4.5, 'grenade');
      return;
    case 'meteor':
      explode(sim, p.targetX + 0.5, p.targetY + 0.5, 6.5, 'meteor');
      if (p.damage > 0) starMetal(sim, p.targetX, p.targetY);
      return;
    case 'nuke_bomb':
      explode(sim, p.targetX + 0.5, p.targetY + 0.5, 17, 'nuke');
      return;
    case 'tsar_bomb':
      explode(sim, p.targetX + 0.5, p.targetY + 0.5, 30, 'tsar');
      return;
  }
}

/** Ore in and around a fresh crater. */
function starMetal(sim: Sim, tx: number, ty: number): void {
  for (let n = 0; n < 12; n++) {
    const i = tileAt(sim, tx + (sim.rand() - 0.5) * 7, ty + (sim.rand() - 0.5) * 7);
    const tile = sim.world.tiles[i];
    if (!isGround(sim, i) || sim.site[i] !== 0 || tile.flora !== 'none') continue;
    tile.flora = sim.rand() < 0.6 ? 'gold_ore' : 'stone_ore';
    touch(sim, i);
  }
}

// ----------------------------------------------------------- tornados ---

export function spawnTornado(sim: Sim, x: number, y: number, seconds = 16): void {
  const a = sim.rand() * Math.PI * 2;
  sim.world.tornados.push({ id: sim.world.nextId++, x, y, vx: Math.cos(a) * 4, vy: Math.sin(a) * 4, life: seconds, angle: 0 });
  record(sim, 'tornado', 'disaster', 2, {}, x, y);
}

export function stepTornados(sim: Sim): void {
  const { world, rand } = sim;
  for (let n = world.tornados.length - 1; n >= 0; n--) {
    const tor = world.tornados[n];
    tor.life -= TICK;
    if (tor.life <= 0) {
      world.tornados.splice(n, 1);
      continue;
    }
    tor.angle += TICK * 9;
    tor.vx = Math.max(-5, Math.min(5, tor.vx + (rand() - 0.5) * 1.6));
    tor.vy = Math.max(-5, Math.min(5, tor.vy + (rand() - 0.5) * 1.6));
    tor.x += tor.vx * TICK;
    tor.y += tor.vy * TICK;
    if (tor.x < 3 || tor.x > sim.w - 3) tor.vx = -tor.vx;
    if (tor.y < 3 || tor.y > sim.h - 3) tor.vy = -tor.vy;
    tor.x = Math.max(2, Math.min(sim.w - 2, tor.x));
    tor.y = Math.max(2, Math.min(sim.h - 2, tor.y));
    const i = tileAt(sim, tor.x + (rand() - 0.5) * 3.4, tor.y + (rand() - 0.5) * 3.4);
    const tile = world.tiles[i];
    if (tile.flora !== 'none' && tile.flora !== 'volcano' && tile.flora !== 'stone_ore' && tile.flora !== 'gold_ore') {
      tile.flora = 'none';
      touch(sim, i);
      spark(world, tor.x, tor.y - 1, (rand() - 0.5) * 9, -6, '#4ea832', 2.2, 0.6);
    }
    const building = sim.site[i] ? sim.buildings.get(sim.site[i]) : undefined;
    if (building) hurtBuilding(sim, building, 26);
    eachNear(sim, tor.x, tor.y, 3, (u, d2) => {
      if (u.kind === 'dragon') return;
      const d = Math.sqrt(d2) + 0.2;
      const nx = u.x + (-(u.y - tor.y) / d) * 0.4 + (tor.x - u.x) * 0.06;
      const ny = u.y + ((u.x - tor.x) / d) * 0.4 + (tor.y - u.y) * 0.06;
      if (sim.walk[tileAt(sim, nx, ny)] !== 0) {
        u.x = nx;
        u.y = ny;
      }
      if (sim.rand() < 0.12) hurt(sim, u, 9);
    });
  }
}
