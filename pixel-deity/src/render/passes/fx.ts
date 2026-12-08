/**
 * The FX and atmosphere passes: animated water shimmer, shoreline foam, lava
 * cracks, glints and fish shadows; projectiles, pooled particles and
 * shockwave rings; chimney smoke, campfire sparks, volcano plumes,
 * butterflies and field motes; unit micro-HUD; seagulls, clouds, storm
 * whitecaps and lightning; the brush cursor footprint; and the screen-space
 * rain that rides the camera.
 *
 * Every flat mark is a tinted quad of the atlas' 1×1 white texture, so the
 * whole pass costs transform writes — no rasterization, no allocation.
 */

import { projectileSprite } from "../art/projectiles.ts";
import { cloudSprite } from "../art/clouds.ts";
import { unitSpriteFacing } from "../art/units.ts";
import { buildingSprite } from "../art/buildings.ts";
import {
  arrowSprite,
  favoriteStarSprite,
  glowDiscSprite,
  gullSprite,
  veteranPipsSprite,
  bracketSprite,
} from "../art/fx.ts";
import { defSize } from "../atlas.ts";
import type { PassHost } from "../context.ts";
import { LAYER, groundLayer, strokeRing } from "../lanes.ts";
import { ENTITY_SCALE, WHITE, drawDef, quad } from "./common.ts";
import { getUnitRenderScale, getUnitWalkPose } from "../../game/unitVisuals.ts";
import type { LinearRgba } from "../colors.ts";

/** Draw every FX/atmosphere element for one frame. */
export function drawFxPasses(host: PassHost): void {
  drawWaterAnimation(host);
  drawGlintsAndFish(host);
  drawProjectiles(host);
  drawParticles(host);
  drawShockwaves(host);
  drawAtmosphere(host);
  drawUnitHud(host);
  drawGulls(host);
  drawClouds(host);
  drawStorm(host);
  drawBrush(host);
  drawRain(host);
}

// ------------------------------------------------- water & shoreline ---

function drawWaterAnimation(host: PassHost): void {
  const { view, terrain } = host;
  const subPx = Math.max(1.5 / view.zoom, 0.2);
  const wavePhase = view.wavePhase;
  const layer = LAYER.water;

  for (let i = 0; i < terrain.waterWavePoints.length; i++) {
    if (((i + wavePhase) & 3) !== 0) continue;
    const wp = terrain.waterWavePoints[i];
    if (wp.tx < view.minTx || wp.tx > view.maxTx || wp.ty < view.minTy || wp.ty > view.maxTy) continue;
    const drift = Math.sin(view.time * 2 + i) * 0.16;
    const color =
      wp.kind === "shallow" ? "#ffffff" : wp.kind === "close" ? "#9bdeff" : "#6aafff";
    const alpha = wp.kind === "shallow" ? 0.58 : wp.kind === "close" ? 0.45 : 0.36;
    quad(host, host.lanes.flat, `wave:${i}`, wp.tx + subPx + drift, wp.ty + subPx * 1.6,
      subPx * 2.6, subPx * 0.75, host.tint(color, alpha), layer);
  }

  if (view.lod !== "strategic") {
    const foamWave = Math.sin(view.time * 3.2) * 0.5 + 0.5;
    const alpha = 0.22 + foamWave * 0.36;
    for (let i = 0; i < terrain.shoreFoamPoints.length; i++) {
      if (((i + wavePhase) & 3) !== 0) continue;
      const sp = terrain.shoreFoamPoints[i];
      if (sp.tx < view.minTx || sp.tx > view.maxTx || sp.ty < view.minTy || sp.ty > view.maxTy) continue;
      const fx = sp.tx + (sp.edge === 2 ? 0 : sp.edge === 3 ? 0.72 : 0.15);
      const fy = sp.ty + (sp.edge === 0 ? 0 : sp.edge === 1 ? 0.78 : 0.25);
      const fw = sp.edge <= 1 ? 0.68 : 0.22;
      const fh = sp.edge <= 1 ? 0.18 : 0.55;
      quad(host, host.lanes.flat, `foam:${i}`, fx, fy, fw, fh, host.tint(WHITE, alpha), layer);
    }
  }

  for (let i = 0; i < terrain.lavaPoints.length; i++) {
    if (((i + wavePhase) & 3) !== 0) continue;
    const lp = terrain.lavaPoints[i];
    if (lp.tx < view.minTx || lp.tx > view.maxTx || lp.ty < view.minTy || lp.ty > view.maxTy) continue;
    quad(host, host.lanes.flat, `lava:${i}`, lp.tx + subPx, lp.ty + subPx,
      subPx * 1.9, subPx * 1.4, host.tint("#ffe854", 1), layer);
  }
}

function drawGlintsAndFish(host: PassHost): void {
  const { view, world, terrain } = host;
  if (view.lod !== "strategic") {
    const glintPx = Math.max(1.5 / view.zoom, 0.13);
    const points = terrain.waterWavePoints;
    for (let i = 0; i < points.length; i += 3) {
      const wp = points[i];
      if (wp.kind === "deep") continue;
      if (wp.tx < view.minTx || wp.tx > view.maxTx || wp.ty < view.minTy || wp.ty > view.maxTy) continue;
      const pulse = Math.sin(view.time * 3.8 + i * 2.1);
      if (pulse <= 0.55) continue;
      const gx = wp.tx + 0.5;
      const gy = wp.ty + 0.5;
      const tint = host.tint(WHITE, Math.min(1, (pulse - 0.55) * 1.9));
      quad(host, host.lanes.flat, `glint:${i}:a`, gx - glintPx * 1.5, gy - glintPx * 0.5,
        glintPx * 3, glintPx, tint, LAYER.glints);
      quad(host, host.lanes.flat, `glint:${i}:b`, gx - glintPx * 0.5, gy - glintPx * 1.5,
        glintPx, glintPx * 3, tint, LAYER.glints);
    }
  }

  if (view.closeupAlpha > 0.25) {
    const fishPx = Math.max(1.5 / view.zoom, 0.125);
    const tint = host.tint("#0d345c", 0.27 * view.closeupAlpha);
    for (let i = 0; i < 12; i++) {
      const fx = ((i * 37 + 14) % (world.width - 16)) + 8 + Math.sin(view.time * 0.9 + i * 1.7) * 2.6;
      const fy = ((i * 23 + 11) % (world.height - 14)) + 7 + Math.cos(view.time * 0.7 + i * 2.3) * 1.8;
      const ftx = Math.floor(fx);
      const fty = Math.floor(fy);
      if (ftx < view.minTx || ftx > view.maxTx || fty < view.minTy || fty > view.maxTy) continue;
      const ft = world.tiles[fty * world.width + ftx];
      if (!ft || (ft.type !== "shallow_water" && ft.type !== "close_ocean")) continue;
      quad(host, host.lanes.flat, `fish:${i}:a`, fx, fy, fishPx * 2.4, fishPx * 1.1, tint, LAYER.glints);
      quad(host, host.lanes.flat, `fish:${i}:b`, fx - fishPx * 0.8, fy + fishPx * 0.2,
        fishPx, fishPx * 0.7, tint, LAYER.glints);
    }
  }
}

// -------------------------------------------------------- projectiles ---

function drawProjectiles(host: PassHost): void {
  const { view, world } = host;
  for (const p of world.projectiles) {
    const alt = p.altitude * 0.55;
    if (p.kind !== "arrow") {
      const rx = 0.45 + p.progress * 0.85;
      const ry = 0.24 + p.progress * 0.42;
      drawDef(host, host.lanes.flat, `projshadow:${p.id}`, glowDiscSprite(),
        p.targetX - rx, p.targetY - ry, rx * 2, ry * 2,
        host.tint("#0f0a08", 0.36), groundLayer(p.targetY));
    }
    if (p.kind === "arrow") {
      const angle = Math.atan2(p.targetY - p.startY, p.targetX - p.startX);
      const len = Math.max(4 / view.zoom, 0.52);
      const thick = Math.max(1.5 / view.zoom, 0.12);
      const w = len * 1.375;
      const h = thick * 2.5;
      // Centre-pivoted so the shaft turns about its middle: pass the centre.
      drawDef(host, host.lanes.centered, `arrow:${p.id}`, arrowSprite(),
        p.x, p.y - alt, w, h, host.tint(WHITE, 1), LAYER.projectiles, angle);
    } else {
      const def = projectileSprite(p.kind, view.flameFrame);
      if (!def) continue;
      const { width, height } = defSize(def);
      drawDef(host, host.lanes.flat, `proj:${p.id}`, def,
        p.x - width * ENTITY_SCALE * 0.5, p.y - alt - height * ENTITY_SCALE * 0.5,
        width * ENTITY_SCALE, height * ENTITY_SCALE, host.tint(WHITE, 1), LAYER.projectiles);
    }
  }
}

// ---------------------------------------------------------- particles ---

function drawParticles(host: PassHost): void {
  const { view, world } = host;
  for (let i = 0; i < world.particles.length; i++) {
    const p = world.particles[i];
    if (!p.active) continue;
    const alpha = Math.min(1, p.life / p.maxLife);
    const sz = Math.max(1.5 / view.zoom, p.size / 10);
    quad(host, host.lanes.flat, `part:${i}`, p.x - sz * 0.5, p.y - p.z * 0.22 - sz * 0.5,
      sz, sz, host.tint(p.color, alpha), LAYER.particles);
  }
}

// --------------------------------------------------------- shockwaves ---

function drawShockwaves(host: PassHost): void {
  for (const sw of host.world.shockwaves) {
    strokeRing(host.lanes.lines, (n) => host.lineSlots(n), sw.x, sw.y,
      sw.radius, sw.radius, Math.min(48, Math.max(16, Math.ceil(sw.radius * 3))), Math.max(0.05, sw.lineWidth / 10),
      host.tint(sw.color, Math.max(0, sw.alpha)), LAYER.shockwaves);
  }
}

// --------------------------------------------------------- atmosphere ---

const SMOKE_KINDS = new Set(["house", "hall", "campfire", "armory", "academy", "citadel"]);

function drawAtmosphere(host: PassHost): void {
  const { view, world } = host;
  const layer = LAYER.atmosphere;
  const ca = view.closeupAlpha;

  if (ca > 0.1) {
    for (const b of world.buildings) {
      if (!SMOKE_KINDS.has(b.kind)) continue;
      if (b.tx < view.minTx - 3 || b.tx > view.maxTx + 3 || b.ty < view.minTy - 3 || b.ty > view.maxTy + 4) continue;
      const art = buildingSprite(b.kind, b.race, host.kingdomColor(b.kingdomId), view.flameFrame, b.id, host.kingdomEra(b.kingdomId));
      const bh = art ? defSize(art).height * ENTITY_SCALE : 12 * ENTITY_SCALE;
      const dy = b.ty + 0.95 - bh;
      const ox =
        (b.tx +
          (b.kind === "campfire" || b.kind === "citadel"
            ? 0.5
            : b.kind === "armory"
            ? 0.78
            : (b.id & 1) === 0
            ? 0.66
            : 0.34));
      const oy = b.kind === "campfire" ? dy + bh * 0.15 : dy + bh * 0.08;

      if (b.kind === "academy") {
        const motePx = Math.max(1.5 / view.zoom, 0.11);
        for (let m = 0; m < 3; m++) {
          const mc = (view.time * 0.9 + b.id * 0.41 + m * 0.333) % 1;
          const mx = ox + Math.sin(view.time * 3.5 + b.id + m * 2.2) * 0.32;
          const my = oy + bh * 0.12 - mc * 1.1;
          quad(host, host.lanes.flat, `amote:${b.id}:${m}`, mx - motePx * 0.5, my - motePx * 0.5,
            motePx, motePx, host.tint(m === 1 ? "#fde047" : "#7dd3fc", (1 - mc) * 0.85 * ca), layer);
        }
        continue;
      }

      for (let puff = 0; puff < 3; puff++) {
        const cycle = (view.time * 0.95 + b.id * 0.73 + puff * 0.333) % 1;
        const sx = ox + cycle * 0.42 + Math.sin(view.time * 2.4 + b.id + puff * 2.1) * 0.14;
        const sy = oy - cycle * 1.25;
        const sz = Math.max(2 / view.zoom, 0.14 + cycle * 0.18);
        const color =
          b.kind === "armory" ? "#94a3b8" : b.kind === "citadel" ? "#fef08a" : "#f1f5f9";
        const alpha =
          (b.kind === "armory" ? 0.62 : b.kind === "citadel" ? 0.45 : 0.56) * (1 - cycle) * ca;
        quad(host, host.lanes.flat, `smoke:${b.id}:${puff}`, sx - sz * 0.5, sy - sz * 0.5,
          sz, sz, host.tint(color, alpha), layer);
      }
      if (b.kind === "campfire" || b.kind === "armory" || b.kind === "citadel") {
        const sparkPx = Math.max(1.5 / view.zoom, 0.11);
        for (let sp = 0; sp < 2; sp++) {
          const sc = (view.time * 1.7 + b.id * 0.5 + sp * 0.5) % 1;
          const ex = ox + Math.sin(view.time * 6 + b.id + sp * 3) * 0.22;
          const ey = oy - sc * 0.95;
          quad(host, host.lanes.flat, `spark:${b.id}:${sp}`, ex, ey, sparkPx, sparkPx,
            host.tint(sp === 0 ? "#fef08a" : "#fb923c", (1 - sc) * ca), layer);
        }
      }
    }
  }

  // Volcano plumes and crater glow.
  const volcanoes = terrainVolcanoes(host);
  if (volcanoes.length > 0) {
    const emPx = Math.max(1.8 / view.zoom, 0.145);
    for (let i = 0; i < volcanoes.length; i++) {
      const vp = volcanoes[i];
      if (vp.tx < view.minTx - 3 || vp.tx > view.maxTx + 3 || vp.ty < view.minTy - 4 || vp.ty > view.maxTy + 3) continue;
      const cx = vp.tx + 0.5;
      const cy = vp.ty - 1.05;
      const glowPulse = 0.24 + Math.sin(view.time * 4.5 + i) * 0.08;
      drawDef(host, host.lanes.flat, `volcglow:${i}`, glowDiscSprite(),
        cx - 1.25, cy - 1.25, 2.5, 2.5, host.tint("#ff6e1c", glowPulse), layer);
      for (let p = 0; p < 4; p++) {
        const ph = (view.time * 0.65 + i * 0.4 + p * 0.25) % 1;
        const ax = cx + ph * 0.9 + Math.sin(view.time * 2.1 + p * 2.3) * 0.25;
        const ay = cy - ph * 2.5;
        const sz = emPx * (1.2 + ph * 1.8);
        quad(host, host.lanes.flat, `volcash:${i}:${p}`, ax - sz * 0.5, ay - sz * 0.5, sz, sz,
          host.tint("#302a2e", (1 - ph) * 0.58), layer);
        const ep = (view.time * 1.35 + i * 0.7 + p * 0.25) % 1;
        const ex = cx + Math.sin(view.time * 5 + p * 3.1) * 0.55;
        const ey = cy - ep * 1.85;
        quad(host, host.lanes.flat, `volcemb:${i}:${p}`, ex, ey, emPx, emPx,
          host.tint(p % 2 === 0 ? "#fef08a" : "#fb923c", 1 - ep), layer);
      }
    }
  }

  if (ca > 0.25) {
    // Butterflies over grassland and jungle.
    const bfPx = Math.max(2 / view.zoom, 0.11);
    for (let i = 0; i < 14; i++) {
      const bx = ((i * 29 + 17) % (world.width - 20)) + 10 + Math.sin(view.time * 1.3 + i * 2.7) * 2.2;
      const by = ((i * 19 + 13) % (world.height - 16)) + 8 + Math.cos(view.time * 1.7 + i * 1.9) * 1.6;
      const tx = Math.floor(bx);
      const ty = Math.floor(by);
      if (tx < view.minTx || tx > view.maxTx || ty < view.minTy || ty > view.maxTy) continue;
      const t = world.tiles[ty * world.width + tx];
      if (!t || t.type !== "grass" || (t.biome !== "grassland" && t.biome !== "jungle")) continue;
      const flap = (Math.floor(view.time * 10 + i) & 1) === 0 ? bfPx : bfPx * 0.45;
      const tint = host.tint(i % 3 === 0 ? "#fef08a" : i % 3 === 1 ? "#f9a8d4" : WHITE, 0.85 * ca);
      quad(host, host.lanes.flat, `bfly:${i}:a`, bx - flap, by, flap, bfPx, tint, layer);
      quad(host, host.lanes.flat, `bfly:${i}:b`, bx + bfPx * 0.4, by, flap, bfPx, tint, layer);
    }

    // Field, canopy and frost motes over the visible tiles.
    const motePx = Math.max(1.5 / view.zoom, 0.125);
    for (let ty = view.minTy; ty <= view.maxTy; ty++) {
      for (let tx = view.minTx; tx <= view.maxTx; tx++) {
        const t = world.tiles[ty * world.width + tx];
        if (t.flora === "farm") {
          const sway = Math.sin(view.time * 2.8 + tx * 0.7 + ty * 0.4) * 0.1;
          const tint = host.tint("#fef08a", 0.55 * ca);
          quad(host, host.lanes.flat, `fmote:${ty * world.width + tx}:a`,
            tx + 0.25 + sway, ty + 0.2, motePx * 1.4, motePx, tint, layer);
          quad(host, host.lanes.flat, `fmote:${ty * world.width + tx}:b`,
            tx + 0.65 - sway * 0.6, ty + 0.68, motePx * 1.3, motePx, tint, layer);
        } else if (
          (t.flora === "oak" || t.flora === "pine" || t.flora === "acacia") &&
          ((tx * 11 + ty * 17) & 31) === 0
        ) {
          const cycle = (view.time * 0.42 + (tx * 0.37 + ty * 0.61)) % 1;
          const lx = tx + 0.4 + Math.sin(view.time * 2.2 + tx) * 0.35 + cycle * 0.45;
          const ly = ty - 0.5 + cycle * 1.3;
          quad(host, host.lanes.flat, `tmote:${ty * world.width + tx}`, lx, ly, motePx, motePx,
            host.tint(t.flora === "acacia" ? "#d6de52" : "#7ad442", Math.sin(cycle * Math.PI) * 0.72 * ca), layer);
        } else if (
          (t.type === "snow_peak" || (t.type === "grass" && t.biome === "snow")) &&
          ((tx * 13 + ty * 19) & 15) === 0
        ) {
          const sc = (view.time * 0.55 + tx * 0.29 + ty * 0.41) % 1;
          const sx = tx + 0.2 + Math.sin(view.time * 1.8 + ty) * 0.4 + sc * 0.35;
          const sy = ty - 0.6 + sc * 1.5;
          quad(host, host.lanes.flat, `smote:${ty * world.width + tx}`, sx, sy, motePx, motePx,
            host.tint(WHITE, Math.sin(sc * Math.PI) * 0.8 * ca), layer);
        }
      }
    }
  }
}

function terrainVolcanoes(host: PassHost): readonly { tx: number; ty: number }[] {
  return host.terrain.volcanoPoints;
}

// ------------------------------------------------------- unit micro-HUD ---

function drawUnitHud(host: PassHost): void {
  const { view, world, options } = host;
  if (view.unitLodAlpha <= 0.04 || (view.closeupAlpha <= 0.15 && options.inspectedUnitId === null)) return;
  const layer = LAYER.hud;
  for (const u of world.units) {
    if (u.kind === "dragon" || u.onBoat || u.koTimer > 0) continue;
    if (u.x < view.minTx - 2 || u.x > view.maxTx + 2 || u.y < view.minTy - 2 || u.y > view.maxTy + 3) continue;
    const tunic = u.kingdomId ? host.kingdomColor(u.kingdomId) : "#94a3b8";
    const pose = getUnitWalkPose(u, view.zoom);
    const scale = getUnitRenderScale(u.kind, u.role, u.traits, u.age, u.genes, view.zoom) / view.zoom;
    // The HUD sizes its marks off the unit's sprite box — the same memoized
    // art the units pass draws.
    const def = unitSpriteFacing(u.kind, u.role, tunic, pose.pose, u.id, u.facing);
    if (!def) continue;
    const { width: dw, height: dh } = defSize(def);
    const uw = dw * scale;
    const uh = dh * scale;
    const hop = pose.hopPx / view.zoom;
    const ux = u.x;
    const uy = u.y;
    const topY = uy - uh - hop;

    if (options.inspectedUnitId === u.id) {
      const pad = Math.max(2 / view.zoom, 0.14);
      drawDef(host, host.lanes.flat, `bracket:${u.id}`, bracketSprite(),
        ux - uw * 0.5 - pad, topY - pad, uw + pad * 2, uy + pad * 0.6 - topY + pad,
        host.tint(WHITE, 1), layer);
    }

    if (view.closeupAlpha <= 0.15) continue;
    if (u.hp < u.maxHp) {
      const barW = Math.max(10 / view.zoom, 0.8);
      const barH = Math.max(2 / view.zoom, 0.12);
      const bx = ux - barW * 0.5;
      const by = topY - barH - 3 / view.zoom;
      const pct = Math.max(0, u.hp / Math.max(1, u.maxHp));
      quad(host, host.lanes.flat, `hpbg:${u.id}`, bx - 1 / view.zoom, by - 1 / view.zoom,
        barW + 2 / view.zoom, barH + 2 / view.zoom, host.tint("#120c08", 0.82 * view.closeupAlpha), layer);
      quad(host, host.lanes.flat, `hpfill:${u.id}`, bx, by, barW * pct, barH,
        host.tint(pct > 0.45 ? "#4ade80" : pct > 0.2 ? "#facc15" : "#ef4444", view.closeupAlpha), layer);
    } else if (u.favorite) {
      const st = Math.max(2 / view.zoom, 0.12);
      const sy = topY - st * 3.2;
      drawDef(host, host.lanes.flat, `favstar:${u.id}`, favoriteStarSprite(),
        ux - st * 2.5, sy - st * 2.5, st * 5, st * 5, host.tint(WHITE, 0.95 * view.closeupAlpha), layer);
    } else if (u.role === "king") {
      const st = Math.max(2 / view.zoom, 0.13);
      quad(host, host.lanes.flat, `kingpip:${u.id}`, ux - st * 0.5, topY - st - 3 / view.zoom,
        st, st, host.tint("#fef08a", 0.92 * view.closeupAlpha), layer);
    } else if (u.kills >= 3) {
      const vp = Math.max(1.5 / view.zoom, 0.095);
      drawDef(host, host.lanes.flat, `veteran:${u.id}`, veteranPipsSprite(),
        ux - vp * 1.5, topY - vp * 3 - 2 / view.zoom, vp * 5, vp * 3,
        host.tint(WHITE, 0.9 * view.closeupAlpha), layer);
    }
  }
}

// ------------------------------------------------------------- gulls ---

function drawGulls(host: PassHost): void {
  const { view, world } = host;
  const birdPx = Math.max(1.4 / view.zoom, 0.13);
  const layer = LAYER.gulls;
  for (let i = 0; i < 8; i++) {
    const angle = view.time * (0.18 + (i % 3) * 0.04) + i * 0.85;
    const cx = ((i * 23 + 22) % (world.width - 28)) + 14;
    const cy = ((i * 17 + 16) % (world.height - 20)) + 10;
    const bx = cx + Math.cos(angle) * (8 + (i % 4) * 3);
    const by = cy + Math.sin(angle * 0.8) * (5 + (i % 3) * 2.5);
    if (bx < view.minTx - 2 || bx > view.maxTx + 2 || by < view.minTy - 2 || by > view.maxTy + 2) continue;
    const flapUp = (Math.floor(view.time * 6 + i * 1.7) & 1) === 0;
    quad(host, host.lanes.flat, `gullshadow:${i}`, bx + 0.55, by + 0.9,
      birdPx * 2.2, birdPx * 0.9, host.tint("#0c182a", 0.18), layer);
    drawDef(host, host.lanes.flat, `gull:${i}`, gullSprite(flapUp),
      bx - birdPx * 2, by - birdPx * 2, birdPx * 5, birdPx * 4, host.tint(WHITE, 1), layer);
  }
}

// ------------------------------------------------------------- clouds ---

function drawClouds(host: PassHost): void {
  const { view, world, options } = host;
  if (!options.showClouds) return;
  const weather = world.weather;
  const intensity = weather?.intensity ?? 0;
  const layer = LAYER.clouds;
  const fade = view.zoom > 20 ? Math.max(0.18, 1 - (view.zoom - 20) / 16) : 1;
  for (const c of world.clouds) {
    const effectiveKind = c.kind === "normal" && intensity > 0.32 ? "rain" : c.kind;
    const def = cloudSprite(effectiveKind, c.id);
    if (!def) continue;
    const { width, height } = defSize(def);
    const cw = c.radius * 2.25;
    const ch = cw * (height / Math.max(1, width));
    drawDef(host, host.lanes.flat, `cloudshadow:${c.id}`, glowDiscSprite(),
      c.x + 0.65 - cw * 0.4, c.y + ch * 0.72 - ch * 0.26, cw * 0.8, ch * 0.52,
      host.tint("#0c1830", (0.12 + intensity * 0.1) * fade), layer);
    drawDef(host, host.lanes.flat, `cloud:${c.id}`, def,
      c.x - cw * 0.5, c.y - ch * 0.5, cw, ch,
      host.tint(WHITE, (effectiveKind === "normal" ? 0.8 : 0.92) * fade), layer);
  }
}

// -------------------------------------------------------------- storm ---

function drawStorm(host: PassHost): void {
  const { view, world } = host;
  const weather = world.weather;
  const intensity = weather?.intensity ?? 0;
  const layer = LAYER.storm;

  if (intensity > 0.25) {
    const stormy = intensity > 0.75;
    const chopStep = stormy ? 7 : 10;
    const wavePhase = view.time * (stormy ? 5.0 : 3.0);
    const startX = Math.max(1, Math.floor(view.minTx / chopStep) * chopStep);
    const startY = Math.max(1, Math.floor(view.minTy / chopStep) * chopStep);
    const wLen = Math.max(3 / view.zoom, stormy ? 0.9 : 0.65);
    const wH = Math.max(1.2 / view.zoom, 0.16);
    const tint = host.tint(stormy ? "#e0f2fe" : "#bae6fd", Math.min(0.65, intensity * 0.6));
    for (let ty = startY; ty <= view.maxTy; ty += chopStep) {
      for (let tx = startX; tx <= view.maxTx; tx += chopStep) {
        const tile = world.tiles[ty * world.width + tx];
        if (tile.type !== "deep_ocean" && tile.type !== "close_ocean") continue;
        const crest = Math.sin(wavePhase + tx * 0.73 + ty * 1.19 + tile.variant * 0.1);
        if (crest < (stormy ? 0.35 : 0.6)) continue;
        const drift = Math.sin(wavePhase * 0.7 + tile.variant) * 0.35;
        quad(host, host.lanes.flat, `cap:${ty * world.width + tx}`,
          tx + 0.5 + drift - wLen * 0.5, ty + 0.5, wLen, wH, tint, layer);
      }
    }
  }

  if (!weather) return;
  const ba = weather.boltAlpha ?? 0;
  if (ba <= 0.02 || weather.lastBoltX === undefined || weather.lastBoltY === undefined) return;
  const bx = weather.lastBoltX;
  const by = weather.lastBoltY;
  const boltTop = by - Math.max(180 / view.zoom, 24);
  const segments = 7;
  const alpha = Math.min(1, ba);
  const pts: Array<{ x: number; y: number }> = [{ x: bx + 1.4, y: boltTop }];
  for (let s = 1; s <= segments; s++) {
    const t = s / segments;
    const nx = s === segments ? bx : bx + (1 - t) * 1.4 + Math.sin(s * 3.7 + weather.lastBoltX) * 1.3;
    const ny = boltTop + (by - boltTop) * t;
    pts.push({ x: nx, y: ny });
  }
  const glowTint = host.tint("#93c5fd", 0.85 * alpha);
  const coreTint = host.tint("#fef9c3", alpha);
  const glowWidth = Math.max(4 / view.zoom, 0.42);
  const coreWidth = Math.max(1.8 / view.zoom, 0.16);
  for (let s = 0; s < pts.length - 1; s++) {
    host.lanes.lines.set(host.lineSlot(), pts[s].x, pts[s].y, pts[s + 1].x, pts[s + 1].y,
      glowWidth, glowTint, layer);
    host.lanes.lines.set(host.lineSlot(), pts[s].x, pts[s].y, pts[s + 1].x, pts[s + 1].y,
      coreWidth, coreTint, layer);
  }
  const mid = pts[Math.floor(pts.length / 2)];
  const branchWidth = Math.max(1.2 / view.zoom, 0.1);
  host.lanes.lines.set(host.lineSlot(), mid.x, mid.y, mid.x + 1.8, mid.y + 3.2, branchWidth, coreTint, layer);
  host.lanes.lines.set(host.lineSlot(), mid.x + 1.8, mid.y + 3.2, mid.x + 1.1, mid.y + 5.8, branchWidth, coreTint, layer);
}

// -------------------------------------------------------------- brush ---

function drawBrush(host: PassHost): void {
  const { view, options, world } = host;
  if (!options.hoverTile || !options.showBrush) return;
  const { tx, ty } = options.hoverTile;
  const r = Math.max(0, Math.round(options.brushRadius));
  const layer = LAYER.brush;
  const pulse = 0.85 + Math.sin(view.time * 6) * 0.12;
  const inBrush = (ox: number, oy: number): boolean => {
    if (r <= 1) return ox === 0 && oy === 0;
    return ox * ox + oy * oy <= r * r + 0.25;
  };
  const range = r <= 1 ? 0 : r;
  const fillTint = host.tint("#fffae0", 0.15);
  for (let oy = -range; oy <= range; oy++) {
    for (let ox = -range; ox <= range; ox++) {
      if (!inBrush(ox, oy)) continue;
      const bx = tx + ox;
      const by = ty + oy;
      if (bx < 0 || by < 0 || bx >= world.width || by >= world.height) continue;
      quad(host, host.lanes.flat, `brush:f:${bx},${by}`, bx, by, 1, 1, fillTint, layer);
    }
  }
  const borderW = Math.max(1.5 / view.zoom, Math.min(3.5 / view.zoom, 0.14));
  const passes: Array<[string, number, LinearRgba]> = [
    ["d", borderW + 2 / view.zoom, host.tint("#1b0f08", 0.82)],
    ["l", borderW, host.tint("#fff8dc", pulse)],
  ];
  for (const [tag, t, tint] of passes) {
    const half = t * 0.5;
    for (let oy = -range; oy <= range; oy++) {
      for (let ox = -range; ox <= range; ox++) {
        if (!inBrush(ox, oy)) continue;
        const bx = tx + ox;
        const by = ty + oy;
        if (bx < 0 || by < 0 || bx >= world.width || by >= world.height) continue;
        if (!inBrush(ox, oy - 1)) quad(host, host.lanes.flat, `brush:${tag}:${bx},${by}:n`, bx - half, by - half, 1 + t, t, tint, layer);
        if (!inBrush(ox, oy + 1)) quad(host, host.lanes.flat, `brush:${tag}:${bx},${by}:s`, bx - half, by + 1 - half, 1 + t, t, tint, layer);
        if (!inBrush(ox - 1, oy)) quad(host, host.lanes.flat, `brush:${tag}:${bx},${by}:w`, bx - half, by - half, t, 1 + t, tint, layer);
        if (!inBrush(ox + 1, oy)) quad(host, host.lanes.flat, `brush:${tag}:${bx},${by}:e`, bx + 1 - half, by - half, t, 1 + t, tint, layer);
      }
    }
  }
}

// --------------------------------------------------------------- rain ---

function drawRain(host: PassHost): void {
  const { view, world } = host;
  const weather = world.weather;
  const intensity = weather?.intensity ?? 0;
  if (intensity <= 0.02) return;
  const windX = weather?.windX ?? 0.35;
  const stormy = intensity > 0.72;
  const layer = LAYER.rain;
  const dropCount = Math.round(intensity * 125);
  const fallSpeed = 480 + intensity * 320;
  const windShift = windX * 28;
  const segW = (stormy ? 2 : 1.6) / view.zoom;
  const segH = (stormy ? 7 : 5.5) / view.zoom;
  const stepDx = (stormy ? -3.2 : -1.8) / view.zoom;
  const tint = host.tint(stormy ? "#d6ecff" : "#bae6fd", stormy ? 0.72 : 0.62);
  const spanX = view.viewportW + 160;
  const spanY = view.viewportH + 80;
  for (let i = 0; i < dropCount; i++) {
    const seedX = ((i * 7919 + 104729) % 10007) / 10007;
    const seedY = ((i * 6271 + 49157) % 10007) / 10007;
    const spdVar = 0.84 + ((i * 31) % 10) * 0.035;
    const t = view.time * spdVar;
    const rx = ((((seedX * spanX - t * windShift) % spanX) + spanX) % spanX) - 80;
    const ry = ((((seedY * spanY + t * fallSpeed) % spanY) + spanY) % spanY) - 40;
    const x = view.viewLeft + rx / view.zoom;
    const y = view.viewTop + ry / view.zoom;
    quad(host, host.lanes.flat, `rain:${i}:a`, x, y, segW, segH, tint, layer);
    quad(host, host.lanes.flat, `rain:${i}:b`, x + stepDx, y + segH, segW, segH, tint, layer);
    if (stormy) {
      quad(host, host.lanes.flat, `rain:${i}:c`, x + stepDx * 2, y + segH * 2, segW, segH * 0.85, tint, layer);
    }
  }

  const splashCount = Math.round(intensity * 20);
  const splashTint = host.tint("#e0f2fe", 0.42);
  for (let i = 0; i < splashCount; i++) {
    const phase = (view.time * 2.6 + i * 0.37) % 1;
    const stepSeed = Math.floor(view.time * 2.6 + i * 0.37);
    const sx = (((i * 9973 + stepSeed * 3571) % 997) / 997) * view.viewportW;
    const sy = (((i * 5381 + stepSeed * 2311) % 997) / 997) * view.viewportH;
    const r = 1.8 + phase * 5.0;
    quad(host, host.lanes.flat, `splash:${i}`,
      view.viewLeft + (sx - r) / view.zoom, view.viewTop + sy / view.zoom,
      (r * 2) / view.zoom, 1.4 / view.zoom, splashTint, layer);
  }
}