/**
 * Everything that stands in the world and sorts against everything else:
 * buildings, fires, boats, caravans, tornadoes, units with what they carry,
 * and the dragons above them. Plants keep their own sprites (flora.ts).
 *
 * Depth rides on painter layers (`entityLayer`), so nothing is sorted here.
 * Positions are blended between the last two ticks: the simulation runs twenty
 * times a second, the picture as fast as the screen.
 */

import {
  DEPTH_TIE_ORDER, getBoatSortY, getBuildingSortY, getCaravanSortY, getFireSortY, getTornadoSortY, getUnitSortY,
} from "../../game/depthSort.ts";
import type { Boat, Building, BuildingKind, Party, Unit } from "../../game/types.ts";
import { unitGait, unitScale } from "../../game/unitVisuals.ts";
import type { Art } from "../atlas.ts";
import { WHITE, linearColor } from "../colors.ts";
import type { PassHost } from "../context.ts";
import { LAYER, entityLayer } from "../lanes.ts";
import { ENTITY_SCALE, atLeast, blend, inView, realmColor } from "./common.ts";

const SHADOW = linearColor("#0a0e0a");
const FIRELIGHT = linearColor("#fb923c");
const EMBER = linearColor("#f97316");
const SPARKLE = linearColor("#fef08a");
const FOAM = linearColor("#e0f2fe");
const SICKLY = linearColor("#b7d99a");

export function drawWorldEntities(host: PassHost): void {
  drawBuildings(host);
  drawFires(host);
  drawBoats(host);
  drawCaravans(host);
  drawTornadoes(host);
  drawUnits(host);
  drawBanners(host);
}

// ---------------------------------------------------------- buildings ---

/** Kinds with a hearth: colour, strength and reach of the light on the ground. */
const HEARTH: Partial<Record<BuildingKind, readonly [ReturnType<typeof linearColor>, number, number]>> = {
  campfire: [FIRELIGHT, 0.24, 1.1],
  armory: [FIRELIGHT, 0.24, 1.1],
  house: [FIRELIGHT, 0.12, 1.1],
  mine: [FIRELIGHT, 0.12, 1.1],
  hall: [FIRELIGHT, 0.12, 1.45],
  academy: [linearColor("#38bdf8"), 0.2, 1.5],
  citadel: [linearColor("#facc15"), 0.22, 1.75],
};

function drawBuildings(host: PassHost): void {
  const { book, view, world, pools } = host;
  // From far away flags stay still: nobody could see them wave.
  const beat = view.lod === "strategic" ? 0 : view.beat;
  for (const b of world.buildings) {
    if (!inView(view, b.tx, b.ty, 3)) continue;
    const era = host.sim.kingdoms.get(b.kingdomId)?.era ?? 1;
    const art = book.building(b.kind, b.race, realmColor(host, b.kingdomId), beat, b.id, era);
    const width = art.width * ENTITY_SCALE;
    const height = art.height * ENTITY_SCALE;
    const x = b.tx + 0.5 - width * 0.5;
    const foot = b.ty + 0.95;
    const tie = b.kind === "port" ? DEPTH_TIE_ORDER.port : DEPTH_TIE_ORDER.building;
    const layer = entityLayer(getBuildingSortY(b.ty, b.kind), tie);
    if (b.progress < 1) {
      drawSite(host, b, art, x, foot, width, height, layer);
      continue;
    }
    const hearth = view.closeup > 0.05 ? HEARTH[b.kind] : undefined;
    if (hearth) {
      const [color, strength, reach] = hearth;
      pools.glows.draw(book.glow, b.tx + 0.5 - reach, b.ty + 0.5 - reach, reach * 2, reach * 2, color, strength * view.closeup);
    }
    if (b.kind !== "port") pools.shadows.draw(book.glow, b.tx + 0.5 - width * 0.44, b.ty + 0.57, width * 0.88, 0.56, SHADOW, 0.32);
    pools.bodies.draw(b.id * 4, art, x, foot - height, width, height, WHITE, 1, layer);
    if (b.hitFlash > 0) {
      pools.bodies.draw(b.id * 4 + 1, book.bank.flash(art), x, foot - height, width, height, WHITE, Math.min(0.82, b.hitFlash * 4.2), layer + 1);
    }
  }
}

/** A building going up: the finished part from the ground, scaffolding to full height. */
function drawSite(host: PassHost, b: Building, art: Art, x: number, foot: number, width: number, height: number, layer: number): void {
  const { book, pools } = host;
  const raised = book.rising(art, b.progress);
  const part = raised.region.height * ENTITY_SCALE;
  pools.shadows.draw(book.glow, b.tx + 0.5 - width * 0.44, b.ty + 0.57, width * 0.88, 0.56, SHADOW, 0.24);
  pools.bodies.draw(b.id * 4, raised, x, foot - part, width, part, WHITE, 1, layer);
  pools.bodies.draw(b.id * 4 + 2, book.scaffold, x - 0.08, foot - height * 0.92, width + 0.16, height * 0.92, WHITE, 1, layer + 2);
}

// -------------------------------------------------------------- fires ---

function drawFires(host: PassHost): void {
  const { book, sim, view, world, pools } = host;
  for (const i of sim.fires) {
    const tx = i % sim.w;
    const ty = Math.floor(i / sim.w);
    if (world.tiles[i].fire <= 0 || !inView(view, tx, ty, 1)) continue;
    if (view.closeup > 0.1) pools.glows.draw(book.glow, tx - 0.4, ty - 0.3, 1.8, 1.8, FIRELIGHT, 0.22 * view.closeup);
    const art = book.flames[(view.beat + tx + ty) % 3];
    const width = art.width * ENTITY_SCALE;
    const height = art.height * ENTITY_SCALE;
    // Fires share the lane with buildings; negative keys keep the two apart.
    pools.bodies.draw(-1 - i, art, tx + 0.5 - width * 0.5, ty + 0.92 - height, width, height, WHITE, 1,
      entityLayer(getFireSortY(ty), DEPTH_TIE_ORDER.fire));
  }
}

// -------------------------------------------------------------- boats ---

const WAKE = linearColor("#d8f6ff");
const DEEP_SHADE = linearColor("#0f2346");
const DECK = linearColor("#18110c");

function drawBoats(host: PassHost): void {
  const { book, view, world, pools } = host;
  for (const boat of world.boats) {
    const x = blend(boat.px, boat.x, view.blend);
    const y = blend(boat.py, boat.y, view.blend);
    if (!inView(view, x, y, 3)) continue;
    const art = book.boat(realmColor(host, boat.kingdomId), view.beat, boat.kind, boat.passengerIds.length > 0);
    const width = art.width * ENTITY_SCALE;
    const height = art.height * ENTITY_SCALE;
    const layer = entityLayer(getBoatSortY(y), DEPTH_TIE_ORDER.boat);
    if (view.lod !== "strategic") {
      pools.lines.ring(x, y + 0.12, width * 0.55, 0.28, 12, atLeast(view, 1, 0.08), WAKE, 0.5, LAYER.ripples);
    }
    pools.shadows.draw(host.white, x - width * 0.35, y + 0.15, width * 0.7, 0.24, DEEP_SHADE, 0.32);
    const top = y - height * 0.75 + Math.sin(view.time * 4 + boat.id) * 0.08;
    pools.bodies.draw(boat.id * 4, art, x - width * 0.5, top, width, height, WHITE, 1, layer);
    if (boat.passengerIds.length > 0 && view.lod !== "strategic") drawPassengers(host, boat, x, top, layer);
  }
}

/** One pip a head above the deck. */
function drawPassengers(host: PassHost, boat: Boat, x: number, top: number, layer: number): void {
  const { view, pools } = host;
  const count = Math.min(12, boat.passengerIds.length);
  const pip = ENTITY_SCALE * 1.1;
  const step = pip * 1.35;
  const width = count * step + pip * 0.35;
  const y = top - pip * 1.7;
  pools.bodies.draw(boat.id * 4 + 1, host.white, x - width * 0.5, y - pip * 0.35, width, pip * 1.7, DECK, 0.9, layer + 1);
  for (let p = 0; p < count; p++) {
    pools.hud.draw(host.white, x - width * 0.5 + pip * 0.35 + p * step, y, pip, pip, p % 2 === 0 ? SPARKLE : WHITE, view.lod === "closeup" ? 1 : 0.85);
  }
}

// ----------------------------------------------------------- caravans ---

function drawCaravans(host: PassHost): void {
  const { book, view, world, pools } = host;
  const px = atLeast(view, 1.2, 0.125);
  for (const van of world.caravans) {
    const x = blend(van.px, van.x, view.blend);
    const y = blend(van.py, van.y, view.blend);
    if (!inView(view, x, y, 2)) continue;
    const mirrored = van.facing > 0 ? 0 : 1;
    const bounce = Math.abs(Math.sin(van.walkPhase)) * px * 0.6;
    const layer = entityLayer(getCaravanSortY(y), DEPTH_TIE_ORDER.caravan);
    const left = x - (mirrored ? 7 : 6) * px;
    pools.shadows.draw(book.glow, x - 0.62, y - 0.14, 1.24, 0.44, SHADOW, 0.3);
    pools.bodies.draw(van.id * 4, book.wheels[mirrored], left, y - 3 * px, 13 * px, 4 * px, WHITE, 1, layer);
    pools.bodies.draw(van.id * 4 + 1, book.cart[mirrored], left, y - 10 * px - bounce, 13 * px, 10 * px, WHITE, 1, layer + 1);
    pools.bodies.draw(van.id * 4 + 2, host.white, mirrored ? x - 2.1 * px : x - 0.5 * px, y - 9.2 * px - bounce,
      2.6 * px, 1.6 * px, linearColor(realmColor(host, van.kingdomId)), 1, layer + 2);
  }
}

// ---------------------------------------------------------- tornadoes ---

const FUNNEL_LIGHT = linearColor("#e2e8f0");
const FUNNEL_DARK = linearColor("#94a3b8");
const FUNNEL_SHADE = linearColor("#475569");
const DEBRIS = [linearColor("#5c3a21"), linearColor("#4ea832")] as const;

function drawTornadoes(host: PassHost): void {
  const { book, view, world, pools } = host;
  for (const t of world.tornados) {
    if (!inView(view, t.x, t.y, 5)) continue;
    const layer = entityLayer(getTornadoSortY(t.y), DEPTH_TIE_ORDER.tornado);
    pools.shadows.draw(book.glow, t.x - 1.4, t.y - 0.35, 2.8, 1.1, SHADOW, 0.28);
    // Up to 31 pieces each: keys far below those of the fires.
    const key = -1_000_000 - t.id * 32;
    for (let band = 0; band < 9; band++) {
      const width = 0.55 + band * 0.36;
      const x = t.x + Math.sin(t.angle * 1.4 + band * 0.75) * (0.14 + band * 0.1) - width * 0.5;
      const y = t.y - band * 0.44;
      pools.bodies.draw(key - band * 3, host.white, x, y, width, 0.38, band % 2 === 0 ? FUNNEL_LIGHT : FUNNEL_DARK, 0.82, layer);
      pools.bodies.draw(key - band * 3 - 1, host.white, x, y, width * 0.26, 0.25, WHITE, 0.45, layer + 1);
      pools.bodies.draw(key - band * 3 - 2, host.white, x + width * 0.72, y + 0.08, width * 0.28, 0.3, FUNNEL_SHADE, 0.55, layer + 1);
    }
    const px = atLeast(view, 1.5, 0.145) * 1.3;
    for (let d = 0; d < 4; d++) {
      const a = t.angle * 2.2 + d * 1.57;
      const r = 1.1 + d * 0.42;
      pools.bodies.draw(key - 27 - d, host.white, t.x + Math.cos(a) * r, t.y - 0.8 - d * 0.85 + Math.sin(a) * 0.28, px, px, DEBRIS[d % 2], 1, layer + 3);
    }
  }
}

// -------------------------------------------------------------- units ---

/** Seconds a body takes to topple, and the part of the strike cooldown spent swinging. */
const FALL = 0.38;
const SWING_FROM = 0.56;
const SWING_SECONDS = 0.29;

/** Slots a unit's belongings take in the gear lane. */
const GEAR = { flash: 0, bundle: 1, spark: 2, pauldron: 3, blade: 4, arc: 5, ember: 6, blessing: 9, halo: 12, mad: 13, foam: 15 } as const;

/** Where an attachment ended up; reused, so read it before placing the next one. */
const spot = { x: 0, y: 0, angle: 0 };

/** The stance `place` puts attachments in: set once per unit. */
const stance = { x: 0, y: 0, facing: 1, fall: 0, lean: 0, lunge: 0 };

/**
 * Place an attachment around a unit's feet. Offsets are in tiles, up is
 * negative; a falling body turns everything with it before the facing mirrors
 * it, a swing turns it after.
 */
function place(dx: number, dy: number, width: number): void {
  const { facing, fall, lean, lunge } = stance;
  // Mirrored attachments hang by their right edge.
  if (facing < 0) dx += width;
  const angle = fall !== 0 ? fall : lean;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  if (fall !== 0) {
    spot.x = stance.x + facing * dx * c - dy * s;
    spot.y = stance.y + facing * dx * s + dy * c;
    spot.angle = fall;
  } else {
    spot.x = stance.x + facing * (lunge + dx * c - dy * s);
    spot.y = stance.y + dx * s + dy * c;
    spot.angle = facing * lean;
  }
}

function drawUnits(host: PassHost): void {
  const { book, view, world, options, pools } = host;
  const far = view.lod === "strategic";
  // From far away people are drawn a little larger, so a crowd still reads as one.
  const boost = view.zoom < 6 ? Math.min(1.6, 6 / view.zoom) : 1;
  for (const u of world.units) {
    if (u.onBoat) continue;
    const x = blend(u.px, u.x, view.blend);
    const y = blend(u.py, u.y, view.blend);
    if (u.kind === "dragon") {
      drawDragon(host, u, x, y);
      continue;
    }
    if (!inView(view, x, y, 2)) continue;
    const gait = unitGait(u);
    const art = book.unit(u.kind, u.role, u.kingdomId !== 0 ? realmColor(host, u.kingdomId) : "#94a3b8", gait.pose, u.id, u.facing);
    const scale = unitScale(u) * boost;
    const width = art.width * scale;
    const height = art.height * scale;
    const falling = u.koTimer > 0;
    const alpha = falling ? Math.max(0, u.koTimer / FALL) : 1;
    const swing = !falling && u.role !== "archer" && u.attackCooldown > SWING_FROM ? (u.attackCooldown - SWING_FROM) / SWING_SECONDS : 0;
    const working = !falling && u.workTimer > 0;
    const effort = working ? Math.sin(view.time * 15 + u.id * 1.7) : 0;
    stance.x = x;
    stance.y = y;
    stance.facing = u.facing;
    stance.fall = falling ? (1 - u.koTimer / FALL) * 1.4 * u.facing : 0;
    stance.lunge = swing > 0 ? Math.sin(swing * Math.PI) * 0.2 : 0;
    stance.lean = falling ? 0 : swing > 0 ? stance.lunge * 0.7 : working ? effort * 0.12 : gait.tilt;

    const swimming = u.isSwimming && !falling;
    const layer = entityLayer(getUnitSortY(far ? Math.floor(y * 2) / 2 : y), DEPTH_TIE_ORDER.unit);
    if (!far) {
      if (swimming) drawRipples(host, u, x, y, width);
      else {
        const shrink = 1 - gait.hop * 1.7;
        pools.shadows.draw(book.glow, x - width * 0.38 * shrink, y - 1.3 * scale, width * 0.76 * shrink, 2.6 * scale, SHADOW, 0.36 * alpha);
      }
    }
    const body = swimming ? book.afloat(art) : art;
    const bodyHeight = swimming ? body.region.height * scale : height;
    const hop = swimming ? -Math.sin(view.time * 6.5 + u.id) * 0.06 : gait.hop;
    pools.units.draw(u.id, body, x + (falling ? 0 : u.facing * stance.lunge), y - hop, width, bodyHeight,
      u.sick > 0 ? SICKLY : WHITE, alpha, layer, falling ? stance.fall : u.facing * stance.lean);
    if (far) continue;

    const key = u.id * 16;
    if (u.hitFlash > 0 && !swimming) {
      place(-width * 0.5, -height - hop, width);
      pools.gear.draw(key + GEAR.flash, book.bank.flash(art), spot.x, spot.y, width, height, WHITE, alpha * Math.min(0.88, u.hitFlash * 6.2), layer + 1, spot.angle);
    }
    if (!falling) {
      if (u.carryType && u.carryAmount > 0) {
        const px = atLeast(view, 1.2, scale);
        place(width * 0.18, -height * 0.56 - hop, 5 * px);
        pools.gear.draw(key + GEAR.bundle, book.bundle(u.carryType, u.facing), spot.x, spot.y, 5 * px, 4 * px, WHITE, 1, layer + 2, spot.angle);
      } else if (working && effort > 0.35 && view.closeup > 0.05) {
        const px = atLeast(view, 1.2, scale) * 1.4;
        place(width * 0.42, -height * 0.62 - hop, px);
        pools.gear.draw(key + GEAR.spark, host.white, spot.x, spot.y, px, px, WHITE, 1, layer + 2);
      }
      if (view.closeup > 0.05) drawGear(host, u, width, height, hop, scale, swing, layer);
      if (u.kind === "demon" || u.traits.length > 0) drawAuras(host, u, width, height, hop, scale, layer);
    }
    if (swimming) {
      const foam = atLeast(view, 1.2, scale * 0.9);
      pools.gear.draw(key + GEAR.foam, host.white, x - width * 0.44, y - foam * 0.5, width * 0.88, foam, FOAM, 0.85, layer + 3);
    }
    if (options.showEmotes && view.zoom >= 9 && !falling && u.interactionKind && u.interactionTimer > 0) {
      const px = atLeast(view, 1.4, 0.105);
      const top = y - height - hop - px * 7.7 + Math.sin(view.time * 6 + u.id) * px * 0.8;
      pools.emotes.draw(book.emote(u.interactionKind), x - px * 3.5, top, px * 7, px * 6, WHITE, 1);
    }
  }
}

const RIPPLE = linearColor("#bae6fd");

function drawRipples(host: PassHost, u: Unit, x: number, y: number, width: number): void {
  const { view, pools } = host;
  const phase = (view.time * 2.2 + u.id * 0.37) % 1;
  const other = (phase + 0.5) % 1;
  const line = atLeast(view, 1, 0.09);
  const near = width * (0.42 + phase * 0.45);
  const wide = width * (0.28 + other * 0.38);
  pools.lines.ring(x, y + 0.02, near, near * 0.42, 10, line, FOAM, (1 - phase) * 0.72, LAYER.ripples);
  pools.lines.ring(x, y + 0.02, wide, wide * 0.42, 10, line, RIPPLE, (1 - other) * 0.55, LAYER.ripples);
}

/** The glint of armour and blades, and the arc of a blow. */
function drawGear(host: PassHost, u: Unit, width: number, height: number, hop: number, scale: number, swing: number, layer: number): void {
  const { book, view, pools } = host;
  const key = u.id * 16;
  const px = atLeast(view, 1, scale * 0.85);
  if (u.armorTier > 0) {
    place(-width * 0.33, -height * 0.56 - hop, px * 1.9);
    pools.gear.draw(key + GEAR.pauldron, book.pauldron(u.armorTier, u.facing), spot.x, spot.y, px * 1.9, px * 1.8, WHITE, 1, layer + 2, spot.angle);
  }
  if (u.weaponTier > 0 && (u.role === "soldier" || u.role === "archer" || u.role === "king")) {
    place(width * 0.28, -height * 0.72 - hop, px * 1.4);
    pools.gear.draw(key + GEAR.blade, book.blade(u.weaponTier, u.facing), spot.x, spot.y, px * 1.4, px * 2.8, WHITE, 1, layer + 2, spot.angle);
  }
  if (swing > 0.15) {
    const arc = atLeast(view, 1.5, scale * 1.15);
    place(width * 0.38, -height * 0.58 - hop, arc * 4);
    pools.gear.draw(key + GEAR.arc, book.slash(u.kind === "wolf" || u.kind === "bear", u.kind === "demon", u.facing),
      spot.x, spot.y, arc * 4, arc * 5, WHITE, 1, layer + 2, spot.angle);
  }
}

const HALO = linearColor("#7dd3fc");
const MAD = [linearColor("#ef4444"), linearColor("#fca5a5")] as const;

/** Embers of demons and the marks of the blessed, the immortal and the mad. */
function drawAuras(host: PassHost, u: Unit, width: number, height: number, hop: number, scale: number, layer: number): void {
  const { view, pools } = host;
  const key = u.id * 16;
  const rise = (slot: number, speed: number, size: number, spread: number, reach: number, inner: typeof WHITE, outer: typeof WHITE): void => {
    for (let n = 0; n < 3; n++) {
      const phase = (view.time * speed + u.id * 0.41 + n * 0.333) % 1;
      place((n - 1) * width * spread + Math.sin(view.time * 4.5 + n * 2) * size - size * 0.5, -height * 0.25 - phase * height * reach - hop, size);
      pools.gear.draw(key + slot + n, host.white, spot.x, spot.y, size, size, n === 1 ? inner : outer, 1, layer + 2);
    }
  };
  if (u.kind === "demon") rise(GEAR.ember, 1.75, atLeast(view, 1.5, scale * 1.05), 0.34, 0.95, SPARKLE, EMBER);
  if (u.traits.includes("blessed")) rise(GEAR.blessing, 1.4, atLeast(view, 1.5, 0.11), 0.36, 1.05, WHITE, SPARKLE);
  if (u.traits.includes("immortal")) {
    const px = atLeast(view, 1.4, 0.1);
    place(-px * 1.5, -height - hop - px * 1.8, px * 3);
    pools.gear.draw(key + GEAR.halo, host.white, spot.x, spot.y, px * 3, px * 0.9, HALO, 0.55 + Math.sin(view.time * 4.5 + u.id) * 0.35, layer + 2);
  }
  if (u.traits.includes("mad")) {
    const px = atLeast(view, 1.5, 0.11);
    const color = MAD[Math.floor(view.time * 6 + u.id) & 1];
    place(-width * 0.28, -height - hop - px * 2.1, px);
    pools.gear.draw(key + GEAR.mad, host.white, spot.x, spot.y, px, px, color, 1, layer + 2);
    place(width * 0.18, -height - hop - px * 2.6, px);
    pools.gear.draw(key + GEAR.mad + 1, host.white, spot.x, spot.y, px, px, color, 1, layer + 2);
  }
}

// ------------------------------------------------------------ dragons ---

const BREATH = [linearColor("#fef08a"), linearColor("#fb923c"), linearColor("#dc2626")] as const;
const BAR_FRAME = linearColor("#140806");
const BAR_FILL = linearColor("#ef4444");

function drawDragon(host: PassHost, u: Unit, x: number, y: number): void {
  const { book, view, options, pools } = host;
  if (!inView(view, x, y, 5)) return;
  const art = book.unit("dragon", u.role, "#dc2626", (view.beat + u.id) % 3, u.id, u.facing);
  const width = art.width * ENTITY_SCALE;
  const height = art.height * ENTITY_SCALE;
  const air = y - 1.65 + Math.sin(view.time * 7 + u.id) * 0.24;
  const left = x - width * 0.5;
  const top = air - height * 0.5;
  pools.shadows.draw(book.glow, x + 0.85 - width * 0.36, y + 1.45 - height * 0.22, width * 0.72, height * 0.44, SHADOW, 0.26);
  if (options.inspectedUnitId === u.id) {
    const pad = atLeast(view, 3, 0.18);
    pools.dragons.draw(book.bracket, left - pad, top - pad, width + pad * 2, height + pad * 2, WHITE, 1);
  }
  const ember = atLeast(view, 1.8, ENTITY_SCALE * 1.15);
  for (let e = 0; e < 4; e++) {
    const phase = (view.time * 1.9 + u.id * 0.37 + e * 0.25) % 1;
    pools.dragons.draw(host.white, x + Math.sin(view.time * 5 + e * 1.9) * width * 0.24 - u.facing * phase * 1.2 - ember * 0.5,
      air + height * 0.22 + phase * 0.95 - ember * 0.5, ember, ember, e % 2 === 0 ? SPARKLE : FIRELIGHT, (1 - phase) * 0.88);
  }
  if (u.breathTimer > 1.85) {
    const surge = Math.min(1, ((u.breathTimer - 1.85) / 0.75) * 1.6);
    const px = atLeast(view, 2, ENTITY_SCALE * 1.45);
    for (let b = 0; b < 6; b++) {
      const size = px * (1 + b * 0.26) * surge;
      pools.dragons.draw(host.white, x + u.facing * b * px * 1.15 - size * 0.5,
        air - height * 0.42 - b * px * 0.72 + Math.sin(view.time * 28 + b * 2.3) * px * 0.8 - size * 0.5, size, size, BREATH[b >> 1], 1);
    }
  }
  pools.dragons.draw(art, left, top, width, height, WHITE, 1);
  if (u.hitFlash > 0) pools.dragons.draw(book.bank.flash(art), left, top, width, height, WHITE, Math.min(0.85, u.hitFlash * 6));
  if (u.hp < u.maxHp) {
    const line = 1 / view.zoom;
    const bar = atLeast(view, 18, 1.5);
    const thick = atLeast(view, 3, 0.16);
    const barY = top - thick - 4 * line;
    pools.dragons.draw(host.white, x - bar * 0.5 - line, barY - line, bar + line * 2, thick + line * 2, BAR_FRAME, 0.88);
    pools.dragons.draw(host.white, x - bar * 0.5, barY, bar * Math.max(0, u.hp / u.maxHp), thick, BAR_FILL, 1);
  }
}

// ------------------------------------------------------------ banners ---

/** Colours of those who march for no crown. */
const PARTY_COLOR: Partial<Record<Party["kind"], string>> = {
  bandits: "#52525b",
  undead: "#6d7f9c",
  demons: "#c2410c",
  horde: "#991b1b",
};

/** A standard over every marching column: from far away wars are read by them. */
function drawBanners(host: PassHost): void {
  const { book, sim, view, world, pools } = host;
  for (const party of world.parties) {
    if (party.kind === "pack" || party.size === 0) continue;
    const boat = party.state === "sail" ? world.boats.find((b) => b.partyId === party.id) : undefined;
    const from = boat ?? party;
    const x = blend(from.px, from.x, view.blend);
    const y = blend(from.py, from.y, view.blend);
    if (!inView(view, x, y, 3)) continue;
    const color = PARTY_COLOR[party.kind] ?? sim.kingdoms.get(party.kingdomId)?.borderColor;
    if (!color) continue;
    const art = book.banner(color, Math.floor(view.beat / 2) + party.id);
    // Larger columns carry a taller standard; from afar it keeps a readable size.
    const height = Math.max((16 + Math.min(10, party.size * 0.3)) / view.zoom, 1.7);
    const width = (height * art.width) / art.height;
    pools.banners.draw(art, x - width * 0.22, y - height - (view.lod === "strategic" ? 0.4 : 1.1), width, height, WHITE, view.lod === "closeup" ? 0.9 : 1);
  }
}
