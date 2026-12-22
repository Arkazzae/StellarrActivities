/**
 * Passing marks: water shimmer and foam, projectiles, sparks and shockwaves,
 * smoke and motes, health bars, gulls, clouds, storms, the light and the signs
 * of an omen, the brush and the rain.
 *
 * Each kind fills its own stream on its own layer, and nearly every mark is a
 * tinted white texel, so a frame costs position writes and little else. Nothing
 * here walks the map: the terrain layer keeps lists of the tiles that move.
 */

import type { BuildingKind, OmenId, Unit, WorldEventKind } from "../../game/types.ts";
import { unitGait, unitScale } from "../../game/unitVisuals.ts";
import { omenProfile } from "../../sim/sky.ts";
import { WHITE, linearColor, type LinearRgb } from "../colors.ts";
import type { PassHost } from "../context.ts";
import { LAYER } from "../lanes.ts";
import { ENTITY_SCALE, atLeast, blend, inView, realmColor } from "./common.ts";

export function drawFxPasses(host: PassHost): void {
  drawWater(host);
  drawProjectiles(host);
  drawParticles(host);
  drawShockwaves(host);
  drawPings(host);
  drawBuildingAir(host);
  drawVolcanoes(host);
  drawMotes(host);
  drawUnitHud(host);
  drawGulls(host);
  drawClouds(host);
  drawStorm(host);
  drawOmen(host);
  drawBrush(host);
  drawRain(host);
}

// ------------------------------------------------- water & shoreline ---

const WAVE: readonly (readonly [LinearRgb, number])[] = [
  [linearColor("#6aafff"), 0.36],
  [linearColor("#9bdeff"), 0.45],
  [WHITE, 0.58],
];
const LAVA = linearColor("#ffe854");
const FISH = linearColor("#0d345c");

function drawWater(host: PassHost): void {
  const { view, terrain, sim, world, pools } = host;
  const { points } = terrain;
  const px = atLeast(view, 1.5, 0.2);
  // A quarter of the marks show at a time, so the sea shimmers instead of blinking.
  const phase = Math.floor(view.time * 2.5) & 3;
  const near = view.lod !== "strategic";
  for (let n = 0; n < points.waves.length; n++) {
    const shown = ((n + phase) & 3) === 0;
    if (!shown && !(near && n % 3 === 0)) continue;
    const tx = points.waves[n] % sim.w;
    const ty = (points.waves[n] / sim.w) | 0;
    if (tx < view.minTx || tx > view.maxTx || ty < view.minTy || ty > view.maxTy) continue;
    const kind = points.waveKinds[n];
    if (shown) {
      const [color, alpha] = WAVE[kind];
      pools.water.draw(host.white, tx + px + Math.sin(view.time * 2 + n) * 0.16, ty + px * 1.6, px * 2.6, px * 0.75, color, alpha);
    }
    if (near && kind > 0 && n % 3 === 0) {
      const pulse = Math.sin(view.time * 3.8 + n * 2.1);
      if (pulse <= 0.55) continue;
      const glint = atLeast(view, 1.5, 0.13);
      const alpha = Math.min(1, (pulse - 0.55) * 1.9);
      pools.glints.draw(host.white, tx + 0.5 - glint * 1.5, ty + 0.5 - glint * 0.5, glint * 3, glint, WHITE, alpha);
      pools.glints.draw(host.white, tx + 0.5 - glint * 0.5, ty + 0.5 - glint * 1.5, glint, glint * 3, WHITE, alpha);
    }
  }
  if (near) {
    const alpha = 0.22 + (Math.sin(view.time * 3.2) * 0.5 + 0.5) * 0.36;
    for (let n = phase === 0 ? 0 : 4 - phase; n < points.foam.length; n += 4) {
      const tx = points.foam[n] % sim.w;
      const ty = (points.foam[n] / sim.w) | 0;
      if (tx < view.minTx || tx > view.maxTx || ty < view.minTy || ty > view.maxTy) continue;
      const edge = points.foamEdges[n];
      const flat = edge <= 1;
      pools.water.draw(host.white, tx + (edge === 2 ? 0 : edge === 3 ? 0.72 : 0.15), ty + (edge === 0 ? 0 : edge === 1 ? 0.78 : 0.25),
        flat ? 0.68 : 0.22, flat ? 0.18 : 0.55, WHITE, alpha);
    }
  }
  for (let n = phase === 0 ? 0 : 4 - phase; n < points.lava.length; n += 4) {
    const tx = points.lava[n] % sim.w;
    const ty = (points.lava[n] / sim.w) | 0;
    if (tx < view.minTx || tx > view.maxTx || ty < view.minTy || ty > view.maxTy) continue;
    pools.water.draw(host.white, tx + px, ty + px, px * 1.9, px * 1.4, LAVA, 1);
  }
  if (view.closeup <= 0.25) return;
  const fish = atLeast(view, 1.5, 0.125);
  for (let i = 0; i < 12; i++) {
    const x = ((i * 37 + 14) % (sim.w - 16)) + 8 + Math.sin(view.time * 0.9 + i * 1.7) * 2.6;
    const y = ((i * 23 + 11) % (sim.h - 14)) + 7 + Math.cos(view.time * 0.7 + i * 2.3) * 1.8;
    if (!inView(view, x, y, 0)) continue;
    const { type } = world.tiles[Math.floor(y) * sim.w + Math.floor(x)];
    if (type !== "shallow_water" && type !== "close_ocean") continue;
    pools.glints.draw(host.white, x, y, fish * 2.4, fish * 1.1, FISH, 0.27 * view.closeup);
    pools.glints.draw(host.white, x - fish * 0.8, y + fish * 0.2, fish, fish * 0.7, FISH, 0.27 * view.closeup);
  }
}

// -------------------------------------------------------- projectiles ---

const TARGET = linearColor("#0f0a08");

function drawProjectiles(host: PassHost): void {
  const { book, view, world, pools } = host;
  for (const p of world.projectiles) {
    const y = p.y - p.altitude * 0.55;
    if (p.kind === "arrow") {
      if (!inView(view, p.x, p.y, 2)) continue;
      pools.shots.draw(book.arrow, p.x, y, atLeast(view, 4, 0.52) * 1.375, atLeast(view, 1.5, 0.12) * 2.5, WHITE, 1,
        Math.atan2(p.targetY - p.startY, p.targetX - p.startX));
      continue;
    }
    const rx = 0.45 + p.progress * 0.85;
    const ry = 0.24 + p.progress * 0.42;
    pools.shadows.draw(book.glow, p.targetX - rx, p.targetY - ry, rx * 2, ry * 2, TARGET, 0.36);
    const art = book.projectile(p.kind, view.beat);
    pools.shots.draw(art, p.x, y, art.width * ENTITY_SCALE, art.height * ENTITY_SCALE, WHITE, 1);
  }
}

// ----------------------------------------------- sparks & shockwaves ---

function drawParticles(host: PassHost): void {
  const { view, world, pools } = host;
  for (const p of world.particles) {
    if (!p.active || !inView(view, p.x, p.y, 1)) continue;
    const size = atLeast(view, 1.5, p.size / 10);
    pools.particles.draw(host.white, p.x - size * 0.5, p.y - p.z * 0.22 - size * 0.5, size, size, linearColor(p.color), Math.min(1, p.life / p.maxLife));
  }
}

function drawShockwaves(host: PassHost): void {
  for (const wave of host.world.shockwaves) {
    const segments = Math.min(48, Math.max(16, Math.ceil(wave.radius * 3)));
    host.pools.lines.ring(wave.x, wave.y, wave.radius, wave.radius, segments, Math.max(0.05, wave.lineWidth / 10),
      linearColor(wave.color), Math.max(0, wave.alpha), LAYER.shockwaves);
  }
}

/** How long an event keeps calling for attention on the map. */
export const PING_SECONDS = 3.2;
export const PING_COLOR: Readonly<Record<WorldEventKind, string>> = {
  kingdom: "#fde047",
  war: "#f87171",
  disaster: "#fb923c",
  peace: "#86efac",
  omen: "#c4b5fd",
};

/** Rings spreading from where something noteworthy just happened. */
function drawPings(host: PassHost): void {
  const { view, pools } = host;
  if (view.lod === "closeup") return;
  for (const ping of host.pings) {
    const age = (view.time - ping.bornAt) / PING_SECONDS;
    if (age < 0 || age >= 1) continue;
    for (let n = 0; n < 2; n++) {
      const phase = (age * 2.4 + n * 0.5) % 1;
      const radius = atLeast(view, 8 + phase * 30, 1 + phase * 3);
      pools.lines.ring(ping.x, ping.y, radius, radius * 0.72, 28, atLeast(view, 2, 0.12), linearColor(ping.color), (1 - phase) * (1 - age) * 0.95, LAYER.shockwaves);
    }
  }
}

// ------------------------------------------------- smoke & motes ---

const SMOKY: ReadonlySet<BuildingKind> = new Set(["house", "hall", "campfire", "armory", "academy", "citadel"]);
const SMOKE = linearColor("#f1f5f9");
const SOOT = linearColor("#94a3b8");
const GOLD = linearColor("#fef08a");
const ORANGE = linearColor("#fb923c");
const STUDY = [linearColor("#7dd3fc"), linearColor("#fde047"), linearColor("#7dd3fc")] as const;

function drawBuildingAir(host: PassHost): void {
  const { view, world, pools } = host;
  if (view.closeup <= 0.1) return;
  for (const b of world.buildings) {
    if (!SMOKY.has(b.kind) || b.progress < 1 || !inView(view, b.tx, b.ty, 3)) continue;
    const art = host.book.building(b.kind, b.race, realmColor(host, b.kingdomId), 0, b.id, host.sim.kingdoms.get(b.kingdomId)?.era ?? 1);
    const height = art.height * ENTITY_SCALE;
    const x = b.tx + (b.kind === "campfire" || b.kind === "citadel" ? 0.5 : b.kind === "armory" ? 0.78 : (b.id & 1) === 0 ? 0.66 : 0.34);
    const y = b.ty + 0.95 - height * (b.kind === "campfire" ? 0.85 : 0.92);
    if (b.kind === "academy") {
      const px = atLeast(view, 1.5, 0.11);
      for (let m = 0; m < 3; m++) {
        const phase = (view.time * 0.9 + b.id * 0.41 + m * 0.333) % 1;
        pools.air.draw(host.white, x + Math.sin(view.time * 3.5 + b.id + m * 2.2) * 0.32, y + height * 0.12 - phase * 1.1, px, px, STUDY[m], (1 - phase) * 0.85 * view.closeup);
      }
      continue;
    }
    const color = b.kind === "armory" ? SOOT : b.kind === "citadel" ? GOLD : SMOKE;
    for (let puff = 0; puff < 3; puff++) {
      const phase = (view.time * 0.95 + b.id * 0.73 + puff * 0.333) % 1;
      const size = atLeast(view, 2, 0.14 + phase * 0.18);
      pools.air.draw(host.white, x + phase * 0.42 + Math.sin(view.time * 2.4 + b.id + puff * 2.1) * 0.14 - size * 0.5, y - phase * 1.25 - size * 0.5,
        size, size, color, 0.56 * (1 - phase) * view.closeup);
    }
    if (b.kind === "house" || b.kind === "hall") continue;
    const px = atLeast(view, 1.5, 0.11);
    for (let s = 0; s < 2; s++) {
      const phase = (view.time * 1.7 + b.id * 0.5 + s * 0.5) % 1;
      pools.air.draw(host.white, x + Math.sin(view.time * 6 + b.id + s * 3) * 0.22, y - phase * 0.95, px, px, s === 0 ? GOLD : ORANGE, (1 - phase) * view.closeup);
    }
  }
}

const CRATER = linearColor("#ff6e1c");
const ASH = linearColor("#302a2e");

function drawVolcanoes(host: PassHost): void {
  const { book, sim, view, world, pools } = host;
  for (const i of sim.volcanoes) {
    const tx = i % sim.w;
    const ty = Math.floor(i / sim.w);
    if (world.tiles[i].flora !== "volcano" || !inView(view, tx, ty, 4)) continue;
    const x = tx + 0.5;
    const y = ty - 1.05;
    const px = atLeast(view, 1.8, 0.145);
    pools.air.draw(book.glow, x - 1.25, y - 1.25, 2.5, 2.5, CRATER, 0.24 + Math.sin(view.time * 4.5 + i) * 0.08);
    for (let p = 0; p < 4; p++) {
      const drift = (view.time * 0.65 + i * 0.4 + p * 0.25) % 1;
      const size = px * (1.2 + drift * 1.8);
      pools.air.draw(host.white, x + drift * 0.9 + Math.sin(view.time * 2.1 + p * 2.3) * 0.25 - size * 0.5, y - drift * 2.5 - size * 0.5, size, size, ASH, (1 - drift) * 0.58);
      const spark = (view.time * 1.35 + i * 0.7 + p * 0.25) % 1;
      pools.air.draw(host.white, x + Math.sin(view.time * 5 + p * 3.1) * 0.55, y - spark * 1.85, px, px, p % 2 === 0 ? GOLD : ORANGE, 1 - spark);
    }
  }
}

const BUTTERFLY = [GOLD, linearColor("#f9a8d4"), WHITE] as const;
const LEAF = linearColor("#7ad442");
const DRY_LEAF = linearColor("#d6de52");

/** The small life of the closeup view: butterflies, swaying wheat, falling leaves, frost. */
function drawMotes(host: PassHost): void {
  const { sim, view, world, terrain, pools } = host;
  if (view.closeup <= 0.25) return;
  const { points } = terrain;
  const wing = atLeast(view, 2, 0.11);
  for (let i = 0; i < 14; i++) {
    const x = ((i * 29 + 17) % (sim.w - 20)) + 10 + Math.sin(view.time * 1.3 + i * 2.7) * 2.2;
    const y = ((i * 19 + 13) % (sim.h - 16)) + 8 + Math.cos(view.time * 1.7 + i * 1.9) * 1.6;
    if (!inView(view, x, y, 0)) continue;
    const tile = world.tiles[Math.floor(y) * sim.w + Math.floor(x)];
    if (tile.type !== "grass" || (tile.biome !== "grassland" && tile.biome !== "jungle")) continue;
    const flap = (Math.floor(view.time * 10 + i) & 1) === 0 ? wing : wing * 0.45;
    pools.air.draw(host.white, x - flap, y, flap, wing, BUTTERFLY[i % 3], 0.85 * view.closeup);
    pools.air.draw(host.white, x + wing * 0.4, y, flap, wing, BUTTERFLY[i % 3], 0.85 * view.closeup);
  }
  const px = atLeast(view, 1.5, 0.125);
  const each = (tiles: readonly number[], draw: (tx: number, ty: number, i: number) => void): void => {
    for (const i of tiles) {
      const tx = i % sim.w;
      const ty = (i / sim.w) | 0;
      if (tx >= view.minTx && tx <= view.maxTx && ty >= view.minTy && ty <= view.maxTy) draw(tx, ty, i);
    }
  };
  each(points.farms, (tx, ty) => {
    const sway = Math.sin(view.time * 2.8 + tx * 0.7 + ty * 0.4) * 0.1;
    pools.air.draw(host.white, tx + 0.25 + sway, ty + 0.2, px * 1.4, px, GOLD, 0.55 * view.closeup);
    pools.air.draw(host.white, tx + 0.65 - sway * 0.6, ty + 0.68, px * 1.3, px, GOLD, 0.55 * view.closeup);
  });
  each(points.leaves, (tx, ty, i) => {
    const phase = (view.time * 0.42 + tx * 0.37 + ty * 0.61) % 1;
    pools.air.draw(host.white, tx + 0.4 + Math.sin(view.time * 2.2 + tx) * 0.35 + phase * 0.45, ty - 0.5 + phase * 1.3, px, px,
      world.tiles[i].flora === "acacia" ? DRY_LEAF : LEAF, Math.sin(phase * Math.PI) * 0.72 * view.closeup);
  });
  each(points.frost, (tx, ty) => {
    const phase = (view.time * 0.55 + tx * 0.29 + ty * 0.41) % 1;
    pools.air.draw(host.white, tx + 0.2 + Math.sin(view.time * 1.8 + ty) * 0.4 + phase * 0.35, ty - 0.6 + phase * 1.5, px, px, WHITE, Math.sin(phase * Math.PI) * 0.8 * view.closeup);
  });
}

// ----------------------------------------------- marks over the units ---

const BAR_FRAME = linearColor("#120c08");
const HEALTH = [linearColor("#ef4444"), linearColor("#facc15"), linearColor("#4ade80")] as const;

function drawUnitHud(host: PassHost): void {
  const { sim, view, world, options } = host;
  const inspected = options.inspectedUnitId === null ? undefined : sim.units.get(options.inspectedUnitId);
  if (inspected && inspected.kind !== "dragon" && !inspected.onBoat && inspected.koTimer <= 0) drawMarks(host, inspected, true);
  if (view.closeup <= 0.15) return;
  for (const u of world.units) {
    if (u === inspected || u.kind === "dragon" || u.onBoat || u.koTimer > 0) continue;
    if (u.hp >= u.maxHp && !u.favorite && !u.hero && u.role !== "king" && u.kills < 3) continue;
    drawMarks(host, u, false);
  }
}

function drawMarks(host: PassHost, u: Unit, inspected: boolean): void {
  const { book, view, pools } = host;
  const x = blend(u.px, u.x, view.blend);
  const y = blend(u.py, u.y, view.blend);
  if (!inView(view, x, y, 2)) return;
  const gait = unitGait(u);
  const art = book.unit(u.kind, u.role, u.kingdomId !== 0 ? realmColor(host, u.kingdomId) : "#94a3b8", gait.pose, u.id, u.facing);
  const scale = unitScale(u) * (view.zoom < 6 ? Math.min(1.6, 6 / view.zoom) : 1);
  const width = art.width * scale;
  const top = y - art.height * scale - gait.hop;
  if (inspected) {
    const pad = atLeast(view, 2, 0.14);
    pools.hud.draw(book.bracket, x - width * 0.5 - pad, top - pad, width + pad * 2, y - top + pad * 1.6, WHITE, 1);
  }
  const alpha = inspected ? 1 : view.closeup;
  const line = 1 / view.zoom;
  if (u.hp < u.maxHp) {
    const bar = atLeast(view, 10, 0.8);
    const thick = atLeast(view, 2, 0.12);
    const share = Math.max(0, u.hp / u.maxHp);
    pools.hud.draw(host.white, x - bar * 0.5 - line, top - thick - line * 4, bar + line * 2, thick + line * 2, BAR_FRAME, 0.82 * alpha);
    pools.hud.draw(host.white, x - bar * 0.5, top - thick - line * 3, bar * share, thick, HEALTH[share > 0.45 ? 2 : share > 0.2 ? 1 : 0], alpha);
  } else if (u.favorite || u.hero) {
    const px = atLeast(view, 2, 0.12);
    pools.hud.draw(book.star, x - px * 2.5, top - px * 5.7, px * 5, px * 5, WHITE, 0.95 * alpha);
  } else if (u.role === "king") {
    const px = atLeast(view, 2, 0.13);
    pools.hud.draw(host.white, x - px * 0.5, top - px - line * 3, px, px, GOLD, 0.92 * alpha);
  } else if (u.kills >= 3) {
    const px = atLeast(view, 1.5, 0.095);
    pools.hud.draw(book.pips, x - px * 1.5, top - px * 3 - line * 2, px * 5, px * 3, WHITE, 0.9 * alpha);
  }
}

// ------------------------------------------------------ gulls & clouds ---

const FAINT = linearColor("#0c182a");

function drawGulls(host: PassHost): void {
  const { book, sim, view, pools } = host;
  const px = atLeast(view, 1.4, 0.13);
  for (let i = 0; i < 8; i++) {
    const angle = view.time * (0.18 + (i % 3) * 0.04) + i * 0.85;
    const x = ((i * 23 + 22) % (sim.w - 28)) + 14 + Math.cos(angle) * (8 + (i % 4) * 3);
    const y = ((i * 17 + 16) % (sim.h - 20)) + 10 + Math.sin(angle * 0.8) * (5 + (i % 3) * 2.5);
    if (!inView(view, x, y, 2)) continue;
    pools.shadows.draw(host.white, x + 0.55, y + 0.9, px * 2.2, px * 0.9, FAINT, 0.18);
    pools.gulls.draw(book.gulls[Math.floor(view.time * 6 + i * 1.7) & 1], x - px * 2, y - px * 2, px * 5, px * 4, WHITE, 1);
  }
}

function drawClouds(host: PassHost): void {
  const { book, view, world, options, pools } = host;
  if (!options.showClouds) return;
  const { intensity } = world.weather;
  const fade = view.zoom > 20 ? Math.max(0.18, 1 - (view.zoom - 20) / 16) : 1;
  for (const c of world.clouds) {
    const kind = c.kind === "normal" && intensity > 0.32 ? "rain" : c.kind;
    const art = book.cloud(kind, c.id);
    const width = c.radius * 2.25;
    const height = (width * art.height) / art.width;
    if (!inView(view, c.x, c.y, width)) continue;
    pools.clouds.draw(book.glow, c.x + 0.65 - width * 0.4, c.y + height * 0.46, width * 0.8, height * 0.52, FAINT, (0.12 + intensity * 0.1) * fade);
    pools.clouds.draw(art, c.x - width * 0.5, c.y - height * 0.5, width, height, WHITE, (kind === "normal" ? 0.8 : 0.92) * fade);
  }
}

// -------------------------------------------------------------- storm ---

const CREST = linearColor("#e0f2fe");
const RAIN = linearColor("#bae6fd");
const BOLT_GLOW = linearColor("#93c5fd");
const BOLT_CORE = linearColor("#fef9c3");
const WASH = linearColor("#0f2342");

function drawStorm(host: PassHost): void {
  const { sim, view, world, pools } = host;
  const { weather } = world;
  if (weather.intensity > 0.02) {
    // The gloom of a wet sky, laid over the world but under the interface.
    pools.sky.draw(host.white, view.left - 2, view.top - 2, view.width + 4, view.height + 4, WASH, Math.min(0.3, weather.intensity * 0.27));
  }
  if (weather.intensity > 0.25) {
    const stormy = weather.intensity > 0.75;
    const step = stormy ? 7 : 10;
    const phase = view.time * (stormy ? 5 : 3);
    const length = atLeast(view, 3, stormy ? 0.9 : 0.65);
    const thick = atLeast(view, 1.2, 0.16);
    for (let ty = Math.max(1, Math.floor(view.minTy / step) * step); ty <= view.maxTy; ty += step) {
      for (let tx = Math.max(1, Math.floor(view.minTx / step) * step); tx <= view.maxTx; tx += step) {
        const tile = world.tiles[ty * sim.w + tx];
        if (tile.type !== "deep_ocean" && tile.type !== "close_ocean") continue;
        if (Math.sin(phase + tx * 0.73 + ty * 1.19 + tile.variant * 0.1) < (stormy ? 0.35 : 0.6)) continue;
        pools.storm.draw(host.white, tx + 0.5 + Math.sin(phase * 0.7 + tile.variant) * 0.35 - length * 0.5, ty + 0.5, length, thick, CREST, Math.min(0.65, weather.intensity * 0.6));
      }
    }
  }
  const alpha = Math.min(1, weather.boltAlpha ?? 0);
  if (alpha <= 0.02 || weather.lastBoltX === undefined || weather.lastBoltY === undefined) return;
  const x = weather.lastBoltX;
  const y = weather.lastBoltY;
  const top = y - Math.max(180 / view.zoom, 24);
  const glow = atLeast(view, 4, 0.42);
  const core = atLeast(view, 1.8, 0.16);
  const joints = 7;
  let fromX = x + 1.4;
  let fromY = top;
  for (let s = 1; s <= joints; s++) {
    const t = s / joints;
    const toX = s === joints ? x : x + (1 - t) * 1.4 + Math.sin(s * 3.7 + x) * 1.3;
    const toY = top + (y - top) * t;
    pools.lines.draw(fromX, fromY, toX, toY, glow, BOLT_GLOW, 0.85 * alpha, LAYER.storm);
    pools.lines.draw(fromX, fromY, toX, toY, core, BOLT_CORE, alpha, LAYER.storm);
    if (s === 3) {
      pools.lines.draw(toX, toY, toX + 1.8, toY + 3.2, core * 0.7, BOLT_CORE, alpha, LAYER.storm);
      pools.lines.draw(toX + 1.8, toY + 3.2, toX + 1.1, toY + 5.8, core * 0.7, BOLT_CORE, alpha, LAYER.storm);
    }
    fromX = toX;
    fromY = toY;
  }
}

// --------------------------------------------------------------- omen ---

const AURORA = [linearColor("#34d399"), linearColor("#22d3ee"), linearColor("#a78bfa")] as const;
const COMET = linearColor("#fde68a");
const COMET_TAIL = linearColor("#fb923c");

/** The light an omen casts over the world, and the sign itself. */
function drawOmen(host: PassHost): void {
  const { book, view, world, pools } = host;
  const { omen } = world;
  const id: OmenId | null = omen.id ?? omen.last;
  const profile = omenProfile(id);
  const s = omen.strength;
  if (!profile || s <= 0.02) return;
  const { left, top, width, height, time } = view;
  const px = 1 / view.zoom;
  pools.sky.draw(host.white, left - 2, top - 2, width + 4, height + 4, linearColor(profile.light), profile.shade * s);
  /** Marks that keep falling through the view, each on its own path. */
  const fall = (count: number, speed: number, drift: number, draw: (x: number, y: number, n: number) => void): void => {
    for (let n = 0; n < count; n++) {
      const u = (((n * 7919 + 13) % 1009) / 1009 + time * drift * (0.7 + (n % 5) * 0.12)) % 1;
      const v = (((n * 6271 + 57) % 1013) / 1013 + time * speed * (0.8 + (n % 7) * 0.07)) % 1;
      draw(left + u * width, top + v * height, n);
    }
  };
  switch (id) {
    case "long_winter":
      fall(150, 0.11, 0.02, (x, y, n) => {
        const size = (n % 3 === 0 ? 3 : 2) * px;
        pools.rain.draw(host.white, x + Math.sin(time * 1.4 + n) * 6 * px, y, size, size, WHITE, 0.85 * s);
      });
      return;
    case "golden_harvest":
      fall(46, 0.02, 0.03, (x, y, n) => {
        pools.rain.draw(host.white, x, y + Math.sin(time * 1.7 + n) * 9 * px, 2.5 * px, 2.5 * px, GOLD, (0.4 + Math.sin(time * 2.4 + n * 1.3) * 0.4) * s);
      });
      return;
    case "starfall":
      fall(12, 0.34, -0.12, (x, y, n) => {
        const length = (34 + (n % 4) * 12) * px;
        pools.lines.draw(x, y, x + length * 0.45, y - length, 2.2 * px, n % 3 === 0 ? COMET : WHITE, 0.8 * s, LAYER.rain);
      });
      return;
    case "aurora":
      // Two curtains of narrow folds: bright along the hem, fading upwards in steps.
      for (let curtain = 0; curtain < 2; curtain++) {
        const step = 12 * px;
        const folds = Math.ceil(width / step);
        for (let c = 0; c < folds; c++) {
          const along = c * 0.09 + curtain * 2.6;
          const hem = top + height * (0.3 + curtain * 0.2) + Math.round((Math.sin(along + time * 0.22) * 46 + Math.sin(along * 2.7 - time * 0.35) * 20) / 6) * 6 * px;
          const tall = (110 + Math.sin(along * 3.1 + time * 0.6) * 34) * px;
          const glow = (0.55 + 0.45 * Math.sin(along * 1.9 - time * 0.8)) * s;
          const color = AURORA[(Math.floor(along * 0.8 + time * 0.05) + curtain) % AURORA.length];
          pools.rain.draw(host.white, left + c * step, hem - tall * 0.16, step, tall * 0.16, color, 0.3 * glow);
          pools.rain.draw(host.white, left + c * step, hem - tall * 0.5, step, tall * 0.34, color, 0.17 * glow);
          pools.rain.draw(host.white, left + c * step, hem - tall, step, tall * 0.5, color, 0.07 * glow);
        }
      }
      return;
    case "comet": {
      const progress = omen.duration > 0 ? 1 - omen.timer / omen.duration : 0;
      const x = left + width * (1.05 - progress * 1.1);
      const y = top + height * (0.1 + 0.08 * Math.sin(progress * Math.PI));
      for (let n = 0; n < 9; n++) {
        const size = (16 - n * 1.5) * px;
        pools.rain.draw(host.white, x + n * 15 * px, y - n * 3.2 * px + Math.sin(time * 9 + n) * px - size * 0.5, 17 * px, size, n < 3 ? COMET : COMET_TAIL, (0.8 - n * 0.085) * s);
      }
      pools.rain.draw(book.glow, x - 14 * px, y - 14 * px, 28 * px, 28 * px, COMET, 0.45 * s);
      pools.rain.draw(book.glow, x - 8 * px, y - 8 * px, 16 * px, 16 * px, WHITE, s);
      return;
    }
    default:
  }
}

// -------------------------------------------------------------- brush ---

const BRUSH_FILL = linearColor("#fffae0");
const BRUSH_DARK = linearColor("#1b0f08");
const BRUSH_LIGHT = linearColor("#fff8dc");

function drawBrush(host: PassHost): void {
  const { view, options, sim, pools } = host;
  if (!options.hoverTile || !options.showBrush) return;
  const { tx, ty } = options.hoverTile;
  const r = Math.round(options.brushRadius) <= 1 ? 0 : Math.round(options.brushRadius);
  const covers = (ox: number, oy: number): boolean => ox * ox + oy * oy <= r * r + (r > 0 ? 0.25 : 0);
  const light = atLeast(view, 1.5, Math.min(3.5 / view.zoom, 0.14));
  // Three rounds, so the outline lies over every filled tile: fill, dark edge, light edge.
  for (let round = 0; round < 3; round++) {
    const line = round === 1 ? light + 2 / view.zoom : light;
    const color = round === 1 ? BRUSH_DARK : BRUSH_LIGHT;
    const alpha = round === 1 ? 0.82 : 0.85 + Math.sin(performance.now() * 0.006) * 0.12;
    for (let oy = -r; oy <= r; oy++) {
      for (let ox = -r; ox <= r; ox++) {
        const x = tx + ox;
        const y = ty + oy;
        if (!covers(ox, oy) || x < 0 || y < 0 || x >= sim.w || y >= sim.h) continue;
        if (round === 0) {
          pools.brush.draw(host.white, x, y, 1, 1, BRUSH_FILL, 0.15);
          continue;
        }
        const half = line * 0.5;
        if (!covers(ox, oy - 1)) pools.brush.draw(host.white, x - half, y - half, 1 + line, line, color, alpha);
        if (!covers(ox, oy + 1)) pools.brush.draw(host.white, x - half, y + 1 - half, 1 + line, line, color, alpha);
        if (!covers(ox - 1, oy)) pools.brush.draw(host.white, x - half, y - half, line, 1 + line, color, alpha);
        if (!covers(ox + 1, oy)) pools.brush.draw(host.white, x + 1 - half, y - half, line, 1 + line, color, alpha);
      }
    }
  }
}

// --------------------------------------------------------------- rain ---

/** Rain belongs to the screen, not to the ground: drops are laid out in pixels. */
function drawRain(host: PassHost): void {
  const { view, world, pools } = host;
  const { intensity, windX } = world.weather;
  if (intensity <= 0.02) return;
  const stormy = intensity > 0.72;
  const px = 1 / view.zoom;
  const width = view.width * view.zoom;
  const height = view.height * view.zoom;
  const spanX = width + 160;
  const spanY = height + 80;
  const speed = 480 + intensity * 320;
  const color = stormy ? CREST : RAIN;
  const long = (stormy ? 19 : 11) * px;
  const thick = (stormy ? 2 : 1.6) * px;
  const lean = Math.atan2(windX * 28 * 4, speed);
  for (let n = 0; n < Math.round(intensity * 150); n++) {
    const time = view.time * (0.84 + (n % 10) * 0.035);
    const x = ((((((n * 7919 + 104729) % 10007) / 10007) * spanX - time * windX * 28) % spanX) + spanX) % spanX;
    const y = ((((n * 6271 + 49157) % 10007) / 10007) * spanY + time * speed) % spanY;
    pools.rain.draw(host.white, view.left + (x - 80) * px, view.top + (y - 40) * px, thick, long, color, stormy ? 0.6 : 0.5, lean);
  }
  for (let n = 0; n < Math.round(intensity * 20); n++) {
    const step = Math.floor(view.time * 2.6 + n * 0.37);
    const r = 1.8 + ((view.time * 2.6 + n * 0.37) % 1) * 5;
    const x = (((n * 9973 + step * 3571) % 997) / 997) * width;
    const y = (((n * 5381 + step * 2311) % 997) / 997) * height;
    pools.rain.draw(host.white, view.left + (x - r) * px, view.top + y * px, r * 2 * px, 1.4 * px, CREST, 0.42);
  }
}
