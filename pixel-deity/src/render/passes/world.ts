/**
 * The entity depth passes: everything that stands in the world and sorts
 * against everything else — flora, tile fires, buildings, boats, caravans,
 * tornados, ground units with their carried gear and glints, and the soaring
 * dragons.
 *
 * Depth rides on quantized painter layers (`entityLayer`), so the old unified
 * Y-sort is reproduced without per-frame sorting: each entity writes its
 * transform, tint and layer only when they changed, and the lane sweeps slots
 * that stopped being drawn. Ground shadows and glows lie in the flat
 * `groundFx` band beneath every standing object, exactly like the old
 * canvas renderer's shadow pass.
 */

import {
  DEPTH_TIE_ORDER,
  getBoatSortY,
  getBuildingSortY,
  getCaravanSortY,
  getFireSortY,
  getTornadoSortY,
  getUnitSortY,
} from "../../game/depthSort.ts";
import { getUnitRenderScale, getUnitWalkPose } from "../../game/unitVisuals.ts";
import { boatSprite } from "../art/boats.ts";
import { buildingSprite } from "../art/buildings.ts";
import { flameSprite } from "../art/flames.ts";
import { floraSprite } from "../art/flora.ts";
import {
  bladeGlintSprite,
  bracketSprite,
  carryBundleSprite,
  caravanBodySprite,
  caravanWheelsSprite,
  emoteBubbleSprite,
  glowDiscSprite,
  pauldronGlintSprite,
  slashArcSprite,
} from "../art/fx.ts";
import { unitSpriteFacing } from "../art/units.ts";
import { defSize, flippedSprite, type AtlasRegion } from "../atlas.ts";
import type { PassHost } from "../context.ts";
import { LAYER, entityLayer, groundLayer, strokeRing } from "../lanes.ts";
import { ENTITY_SCALE, FLORA_SCALE, WHITE, drawDef, quad } from "./common.ts";

/** Share of a swimmer's sprite above the waterline (the original clipped 38%). */
const SWIM_KEEP = 0.62;

/**
 * Place an attachment around a unit's feet. `px`/`py` are offsets in unit
 * space (up is negative, hop already folded in); the KO angle applies before
 * the facing mirror, other rotations inside it — the old canvas transform
 * order, resolved into one placement.
 */
/** The top `keep` share of an atlas region: what shows above a waterline. */
function cropTop(r: AtlasRegion, keep: number): AtlasRegion {
  const height = Math.max(1, Math.round(r.region.height * keep));
  return { texture: r.texture, region: { x: r.region.x, y: r.region.y, width: r.region.width, height } };
}

function unitPlacement(
  ux: number,
  uy: number,
  facing: number,
  koAngle: number,
  theta: number,
  lunge: number,
  px: number,
  py: number,
  width: number,
): { x: number; y: number; angle: number } {
  // A left-facing unit mirrors its attachments: the quad's left edge sits
  // where the right edge would be on a right-facing unit.
  if (facing < 0) px += width;
  if (koAngle !== 0) {
    const c = Math.cos(koAngle);
    const s = Math.sin(koAngle);
    return {
      x: ux + facing * px * c - py * s,
      y: uy + facing * px * s + py * c,
      angle: koAngle,
    };
  }
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  return {
    x: ux + facing * (lunge + px * c - py * s),
    y: uy + px * s + py * c,
    angle: facing * theta,
  };
}

/** Draw every standing entity for one frame. */
export function drawWorldEntities(host: PassHost): void {
  drawFlora(host);
  drawBuildings(host);
  drawFires(host);
  drawBoats(host);
  drawCaravans(host);
  drawTornadoes(host);
  drawUnits(host);
  drawDragons(host);
}

// ------------------------------------------------------------- flora ---

function drawFlora(host: PassHost): void {
  const { view, world } = host;
  const minX = view.minTx - 2;
  const maxX = view.maxTx + 2;
  const minY = view.minTy - 2;
  const maxY = view.maxTy + 4; // tall canopies below the viewport bottom still show
  const white = host.tint(WHITE, 1);
  for (const entry of host.terrain.floraEntries) {
    if (entry.tx < minX || entry.tx > maxX || entry.ty < minY || entry.ty > maxY) continue;
    const def = floraSprite(entry.flora, entry.variant);
    if (!def) continue;
    const { width, height } = defSize(def);
    const sw = width * FLORA_SCALE;
    const sh = height * FLORA_SCALE;
    drawDef(
      host, host.lanes.flat, `flora:${entry.ty * world.width + entry.tx}`, def,
      entry.tx + 0.5 - sw * 0.5, entry.ty + 0.94 - sh, sw, sh, white,
      entityLayer(entry.sortY, DEPTH_TIE_ORDER.flora),
    );
  }
}

// ---------------------------------------------------------- buildings ---

const GLOW_KINDS = new Set(["campfire", "house", "hall", "armory", "mine", "academy", "citadel"]);

function drawBuildings(host: PassHost): void {
  const { view, world } = host;
  const white = host.tint(WHITE, 1);
  for (const b of world.buildings) {
    if (b.tx < view.minTx - 3 || b.tx > view.maxTx + 3 || b.ty < view.minTy - 3 || b.ty > view.maxTy + 4) continue;
    const banner = host.kingdomColor(b.kingdomId);
    const era = host.kingdomEra(b.kingdomId);
    const def = buildingSprite(b.kind, b.race, banner, view.flameFrame, b.id, era);
    if (!def) continue;
    const { width, height } = defSize(def);
    const bw = width * ENTITY_SCALE;
    const bh = height * ENTITY_SCALE;
    const x = b.tx + 0.5 - bw * 0.5;
    const y = b.ty + 0.95 - bh;
    const sortY = getBuildingSortY(b.ty, b.kind);
    const layer = entityLayer(sortY, b.kind === "port" ? DEPTH_TIE_ORDER.port : DEPTH_TIE_ORDER.building);

    if (view.closeupAlpha > 0.05 && GLOW_KINDS.has(b.kind)) {
      let color: string;
      let alpha: number;
      let radius: number;
      if (b.kind === "academy") {
        color = "#38bdf8"; alpha = 0.2 * view.closeupAlpha; radius = 1.5;
      } else if (b.kind === "citadel") {
        color = "#facc15"; alpha = 0.22 * view.closeupAlpha; radius = 1.75;
      } else {
        color = "#fb923c";
        alpha = (b.kind === "campfire" || b.kind === "armory" ? 0.24 : 0.12) * view.closeupAlpha;
        radius = b.kind === "hall" ? 1.45 : 1.1;
      }
      drawDef(host, host.lanes.flat, `bldglow:${b.id}`, glowDiscSprite(),
        b.tx + 0.5 - radius, b.ty + 0.5 - radius, radius * 2, radius * 2,
        host.tint(color, alpha), groundLayer(sortY));
    }

    if (b.kind !== "port") {
      drawDef(host, host.lanes.flat, `bldshadow:${b.id}`, glowDiscSprite(),
        b.tx + 0.5 - bw * 0.44, b.ty + 0.57, bw * 0.88, 0.56,
        host.tint("#0c100c", 0.32), groundLayer(sortY));
    }

    drawDef(host, host.lanes.flat, `bld:${b.id}`, def, x, y, bw, bh, white, layer);
    if (b.hitFlash > 0) {
      const flash = host.bank.flashRegionFor(def);
      if (flash) {
        host.lanes.flat.draw(`bldflash:${b.id}`, flash, {
          x, y, width: bw, height: bh,
          tint: host.tint(WHITE, Math.min(0.82, b.hitFlash * 4.2)),
          layer: entityLayer(sortY, b.kind === "port" ? DEPTH_TIE_ORDER.port : DEPTH_TIE_ORDER.building, 1),
        });
      }
    }
  }
}

// -------------------------------------------------------------- fires ---

function drawFires(host: PassHost): void {
  const { view, world } = host;
  const white = host.tint(WHITE, 1);
  for (let ty = view.minTy; ty <= view.maxTy; ty++) {
    for (let tx = view.minTx; tx <= view.maxTx; tx++) {
      if (world.tiles[ty * world.width + tx].fire <= 0) continue;
      const sortY = getFireSortY(ty);
      if (view.closeupAlpha > 0.1) {
        drawDef(host, host.lanes.flat, `fireglow:${ty * world.width + tx}`, glowDiscSprite(),
          tx + 0.5 - 0.9, ty + 0.6 - 0.9, 1.8, 1.8,
          host.tint("#fb923c", 0.22 * view.closeupAlpha), groundLayer(sortY));
      }
      const def = flameSprite(view.flameFrame + tx + ty);
      if (!def) continue;
      const { width, height } = defSize(def);
      const fw = width * ENTITY_SCALE;
      const fh = height * ENTITY_SCALE;
      drawDef(host, host.lanes.flat, `fire:${ty * world.width + tx}`, def,
        tx + 0.5 - fw * 0.5, ty + 0.92 - fh, fw, fh, white,
        entityLayer(sortY, DEPTH_TIE_ORDER.fire));
    }
  }
}

// -------------------------------------------------------------- boats ---

function drawBoats(host: PassHost): void {
  const { view, world } = host;
  const white = host.tint(WHITE, 1);
  for (const boat of world.boats) {
    if (boat.x < view.minTx - 3 || boat.x > view.maxTx + 3 || boat.y < view.minTy - 3 || boat.y > view.maxTy + 3) continue;
    const banner = host.kingdomColor(boat.kingdomId);
    const def = boatSprite(banner, view.flameFrame, boat.kind, boat.passengerIds.length > 0);
    if (!def) continue;
    const { width, height } = defSize(def);
    const bw = width * ENTITY_SCALE;
    const bh = height * ENTITY_SCALE;
    const sortY = getBoatSortY(boat.y);
    const layer = entityLayer(sortY, DEPTH_TIE_ORDER.boat);

    if (view.lod !== "strategic") {
      strokeRing(host.lanes.lines, (n) => host.lineSlots(n), boat.x, boat.y + 0.12,
        bw * 0.55, 0.28, 12, Math.max(1 / view.zoom, 0.08),
        host.tint("#d8f6ff", 0.5), groundLayer(sortY));
    }
    quad(host, host.lanes.flat, `boatshadow:${boat.id}`, boat.x - bw * 0.35, boat.y + 0.15,
      bw * 0.7, 0.24, host.tint("#0f2346", 0.32), groundLayer(sortY));

    const bob = Math.sin(view.time * 4 + boat.id) * 0.08;
    const by = boat.y - bh * 0.75 + bob;
    drawDef(host, host.lanes.flat, `boat:${boat.id}`, def, boat.x - bw * 0.5, by, bw, bh, white, layer);

    const passengers = boat.passengerIds.length;
    if (passengers > 0 && view.lod !== "strategic") {
      const pip = ENTITY_SCALE * 1.4;
      const gap = 1.5 / view.zoom;
      const totalW = passengers * (pip + gap);
      const startX = boat.x - totalW * 0.5;
      const pipY = by - pip - 2 / view.zoom;
      quad(host, host.lanes.flat, `boatpips:${boat.id}`, startX - 1.5 / view.zoom, pipY - 1.5 / view.zoom,
        totalW + 3 / view.zoom, pip + 3 / view.zoom, host.tint("#18110c", 1), entityLayer(sortY, DEPTH_TIE_ORDER.boat, 2));
      for (let p = 0; p < passengers; p++) {
        quad(host, host.lanes.flat, `boatpip:${boat.id}:${p}`, startX + p * (pip + gap), pipY,
          pip, pip, host.tint(p % 2 === 0 ? "#fde047" : "#f8fafc", 1), entityLayer(sortY, DEPTH_TIE_ORDER.boat, 2));
      }
    }
  }
}

// ----------------------------------------------------------- caravans ---

function drawCaravans(host: PassHost): void {
  const { view, world } = host;
  const caravans = world.caravans ?? [];
  const wheels = caravanWheelsSprite();
  const body = caravanBodySprite();
  for (const car of caravans) {
    if (car.x < view.minTx - 2 || car.x > view.maxTx + 2 || car.y < view.minTy - 2 || car.y > view.maxTy + 3) continue;
    const cp = Math.max(1.2 / view.zoom, 0.125);
    const bounce = Math.abs(Math.sin(car.walkPhase)) * cp * 0.6;
    const sortY = getCaravanSortY(car.y);
    const layer = entityLayer(sortY, DEPTH_TIE_ORDER.caravan);
    const banner = host.kingdomColor(car.kingdomId) || "#facc15";

    quad(host, host.lanes.flat, `carshadow:${car.id}`, car.x - 0.62, car.y - 0.14,
      1.24, 0.44, host.tint("#0a0e0a", 0.3), groundLayer(sortY));

    const left = car.x - (car.facing > 0 ? 6 : 7) * cp;
    drawDef(host, host.lanes.flat, `carwheels:${car.id}`, car.facing > 0 ? wheels : flippedSprite(wheels), left, car.y - 3 * cp, 13 * cp, 4 * cp,
      host.tint(WHITE, 1), layer);
    drawDef(host, host.lanes.flat, `carbody:${car.id}`, car.facing > 0 ? body : flippedSprite(body), left, car.y - 10 * cp - bounce,
      13 * cp, 10 * cp, host.tint(WHITE, 1), entityLayer(sortY, DEPTH_TIE_ORDER.caravan, 1));
    const flagX = car.facing > 0 ? car.x - 0.5 * cp : car.x - 2.1 * cp;
    quad(host, host.lanes.flat, `carflag:${car.id}`, flagX, car.y - 9.2 * cp - bounce,
      2.6 * cp, 1.6 * cp, host.tint(banner, 1), entityLayer(sortY, DEPTH_TIE_ORDER.caravan, 2));
  }
}

// ----------------------------------------------------------- tornadoes ---

function drawTornadoes(host: PassHost): void {
  const { view, world } = host;
  for (const tor of world.tornados) {
    if (tor.x < view.minTx - 4 || tor.x > view.maxTx + 4 || tor.y < view.minTy - 4 || tor.y > view.maxTy + 6) continue;
    const sortY = getTornadoSortY(tor.y);
    const layer = entityLayer(sortY, DEPTH_TIE_ORDER.tornado);
    quad(host, host.lanes.flat, `torshadow:${tor.id}`, tor.x - 1.4, tor.y + 0.2 - 0.55,
      2.8, 1.1, host.tint("#1e293b", 0.28), groundLayer(sortY));
    for (let band = 0; band < 9; band++) {
      const wobble = Math.sin(tor.angle * 1.4 + band * 0.75) * (0.14 + band * 0.1);
      const w = 0.55 + band * 0.36;
      const h = 0.38;
      const lx = tor.x + wobble - w * 0.5;
      const ly = tor.y - band * 0.44;
      quad(host, host.lanes.flat, `tor:${tor.id}:b${band}`, lx, ly, w, h,
        host.tint(band % 2 === 0 ? "#e2e8f0" : "#94a3b8", band % 2 === 0 ? 0.82 : 0.8), layer);
      quad(host, host.lanes.flat, `tor:${tor.id}:b${band}:hi`, lx, ly, w * 0.26, h * 0.65,
        host.tint(WHITE, 0.45), layer);
      quad(host, host.lanes.flat, `tor:${tor.id}:b${band}:sh`, lx + w * 0.72, ly + h * 0.2, w * 0.28, h * 0.8,
        host.tint("#475569", 0.55), layer);
    }
    const pxUnit = Math.max(1.5 / view.zoom, 0.145);
    for (let d = 0; d < 4; d++) {
      const a = tor.angle * 2.2 + d * 1.57;
      const r = 1.1 + d * 0.42;
      const dx = tor.x + Math.cos(a) * r;
      const dy = tor.y - (0.8 + d * 0.85) + Math.sin(a) * 0.28;
      quad(host, host.lanes.flat, `tor:${tor.id}:d${d}`, dx, dy, pxUnit * 1.3, pxUnit * 1.3,
        host.tint(d % 2 === 0 ? "#5c3a21" : "#4ea832", 1), entityLayer(sortY, DEPTH_TIE_ORDER.tornado, 3));
    }
  }
}

// -------------------------------------------------------------- units ---

function drawUnits(host: PassHost): void {
  const { view, world, options } = host;
  for (const u of world.units) {
    if (u.kind === "dragon" || u.onBoat) continue;
    if (u.x < view.minTx - 2 || u.x > view.maxTx + 2 || u.y < view.minTy - 2 || u.y > view.maxTy + 3) continue;
    const tunic = u.kingdomId ? host.kingdomColor(u.kingdomId) : "#94a3b8";
    const pose = getUnitWalkPose(u, view.zoom);
    const def = unitSpriteFacing(u.kind, u.role, tunic, pose.pose, u.id, u.facing);
    if (!def) continue;
    const region = host.bank.regionFor(def);
    if (!region) continue;
    const { width: dw, height: dh } = defSize(def);
    const scale = getUnitRenderScale(u.kind, u.role, u.traits, u.age, u.genes, view.zoom) / view.zoom;
    const uw = dw * scale;
    const uh = dh * scale;
    const hop = pose.hopPx / view.zoom;
    const ux = u.x;
    const uy = u.y;
    const unitAlpha = view.unitLodAlpha * (u.koTimer > 0 ? Math.max(0, u.koTimer / 0.38) : 1);
    if (unitAlpha <= 0.02) continue;
    const whiteTint = host.tint(WHITE, unitAlpha);

    const meleeSwingT =
      u.koTimer <= 0 && u.role !== "archer" && u.attackCooldown > 0.56
        ? (u.attackCooldown - 0.56) / 0.29
        : 0;
    const isWorking = u.koTimer <= 0 && (u.workTimer ?? 0) > 0;
    const workCycle = isWorking ? Math.sin(view.time * 15 + u.id * 1.7) : 0;
    let koAngle = 0;
    let theta = 0;
    let lunge = 0;
    if (u.koTimer > 0) {
      koAngle = (1 - u.koTimer / 0.38) * 1.4 * u.facing;
    } else if (meleeSwingT > 0) {
      lunge = Math.sin(meleeSwingT * Math.PI) * 0.2;
      theta = Math.sin(meleeSwingT * Math.PI) * 0.14;
    } else if (isWorking) {
      theta = workCycle * 0.12;
    } else {
      theta = pose.tiltRad;
    }

    const isSwimming = Boolean(u.isSwimming) && u.koTimer <= 0;
    const swimBob = isSwimming ? Math.sin(view.time * 6.5 + u.id) * 0.06 : 0;
    const hopNorm = pose.isWalking ? Math.abs(Math.sin(u.walkPhase)) : 0;
    const shadowAlpha = unitAlpha;

    // Ground shadow or swimming ripples.
    if (isSwimming) {
      const ripplePhase = (view.time * 2.2 + u.id * 0.37) % 1;
      const r1 = uw * (0.42 + ripplePhase * 0.45);
      const r2 = uw * (0.28 + ((ripplePhase + 0.5) % 1) * 0.38);
      const ringWidth = Math.max(1 / view.zoom, 0.09);
      strokeRing(host.lanes.lines, (n) => host.lineSlots(n), ux, uy + 0.02, r1, r1 * 0.42, 12, ringWidth,
        host.tint("#e0f2fe", (1 - ripplePhase) * 0.72 * shadowAlpha), groundLayer(uy));
      strokeRing(host.lanes.lines, (n) => host.lineSlots(n), ux, uy + 0.02, r2, r2 * 0.42, 12, ringWidth,
        host.tint("#bae6fd", (1 - ((ripplePhase + 0.5) % 1)) * 0.55 * shadowAlpha), groundLayer(uy));
    } else {
      const shrink = 1 - hopNorm * 0.09;
      const shW = uw * 0.68 * shrink;
      const shH = Math.max(1.6 / view.zoom, 1.45 * scale * shrink);
      const shadowTint = host.tint("#0a0e0a", 0.34 * shadowAlpha);
      const groundY = groundLayer(uy);
      quad(host, host.lanes.flat, `ushadow:${u.id}:a`, ux - shW * 0.5, uy - shH * 0.25, shW, shH, shadowTint, groundY);
      quad(host, host.lanes.flat, `ushadow:${u.id}:b`, ux - shW * 0.36, uy - shH * 0.65, shW * 0.72, shH * 1.8, shadowTint, groundY);
      if (
        view.closeupAlpha > 0.25 && pose.isWalking && hopNorm < 0.22 &&
        (u.traits.includes("swift") || u.role === "soldier" || u.kind === "wolf")
      ) {
        const dustPx = Math.max(1.5 / view.zoom, 0.115 * 1.05);
        quad(host, host.lanes.flat, `usdust:${u.id}`, ux - u.facing * uw * 0.4, uy - dustPx * 1.1,
          dustPx, dustPx, host.tint("#e2d6bc", 0.42 * view.closeupAlpha * shadowAlpha), groundY);
      }
    }

    // The unit itself, feet-anchored. A swimmer shows only what rides above
    // the waterline: the atlas region is cropped instead of clipped.
    const bodyRegion = isSwimming ? cropTop(region, SWIM_KEEP) : region;
    const bodyH = uh * (bodyRegion.region.height / region.region.height);
    const feetY = isSwimming ? uy + swimBob : uy - hop;
    host.lanes.units.draw(`unit:${u.id}`, bodyRegion, {
      x: ux + (koAngle === 0 ? u.facing * lunge : 0),
      y: feetY,
      width: uw,
      height: bodyH,
      angle: koAngle !== 0 ? koAngle : u.facing * theta,
      tint: whiteTint,
      layer: entityLayer(getUnitSortY(u.y), DEPTH_TIE_ORDER.unit),
    });

    if (unitAlpha < 0.05) continue;
    const unitLayer = entityLayer(getUnitSortY(u.y), DEPTH_TIE_ORDER.unit);
    const place = (px: number, py: number, width: number) =>
      unitPlacement(ux, uy, u.facing, koAngle, theta, lunge, px, py, width);
    const mirror = (sprite: ReturnType<typeof flippedSprite>) => (u.facing > 0 ? sprite : flippedSprite(sprite));

    // Hit flash silhouette.
    if (u.hitFlash > 0) {
      const fullFlash = host.bank.flashRegionFor(def);
      if (fullFlash) {
        const flash = isSwimming ? cropTop(fullFlash, SWIM_KEEP) : fullFlash;
        const py = isSwimming ? -bodyH + swimBob : -uh - hop;
        const p = place(-uw * 0.5, py, uw);
        host.lanes.unitFx.draw(`unitflash:${u.id}`, flash, {
          x: p.x, y: p.y, width: uw, height: bodyH, angle: p.angle,
          tint: host.tint(WHITE, unitAlpha * Math.min(0.88, u.hitFlash * 6.2)),
          layer: unitLayer + 1,
        });
      }
    }

    if (u.koTimer <= 0) {
      // Carried resource bundle.
      if (u.carryType && (u.carryAmount ?? 0) > 0) {
        const bp = Math.max(1.2 / view.zoom, scale);
        const bundle = carryBundleSprite(u.carryType);
        const p = place(uw * 0.18, -uh * 0.56 - hop, 5 * bp);
        drawDef(host, host.lanes.unitFx, `ubundle:${u.id}`, mirror(bundle),
          p.x, p.y, 5 * bp, 4 * bp, whiteTint, unitLayer + 2, p.angle);
      } else if (isWorking && workCycle > 0.35 && view.closeupAlpha > 0.05) {
        // Tool-swing spark.
        const tp = Math.max(1.2 / view.zoom, scale);
        const p = place(uw * 0.42, -uh * 0.62 - hop, tp * 1.4);
        quad(host, host.lanes.unitFx, `uspark:${u.id}`, p.x, p.y, tp * 1.4, tp * 1.4,
          host.tint("#f8fafc", unitAlpha), unitLayer + 2);
      }

      // Epoch gear glints on armed units.
      const wTier = u.weaponTier ?? 0;
      const aTier = u.armorTier ?? 0;
      const armed = u.role === "soldier" || u.role === "archer" || u.role === "king";
      if ((wTier > 0 || aTier > 0) && view.closeupAlpha > 0.1) {
        const gp = Math.max(1 / view.zoom, scale * 0.85);
        if (aTier >= 1) {
          const p = place(-uw * 0.33, -uh * 0.56 - hop, gp * 1.9);
          drawDef(host, host.lanes.unitFx, `upauldron:${u.id}`, mirror(pauldronGlintSprite(aTier)),
            p.x, p.y, gp * 1.9, gp * 1.8, whiteTint, unitLayer + 2, p.angle);
        }
        if (wTier >= 1 && armed) {
          const p = place(uw * 0.28, -uh * 0.72 - hop, gp * 1.4);
          drawDef(host, host.lanes.unitFx, `ublade:${u.id}`, mirror(bladeGlintSprite(wTier)),
            p.x, p.y, gp * 1.4, gp * 2.8, whiteTint, unitLayer + 2, p.angle);
        }
      }

      // Melee slash / claw arc.
      if (meleeSwingT > 0.15 && view.closeupAlpha > 0.05) {
        const sPx = Math.max(1.5 / view.zoom, scale * 1.15);
        const arc = slashArcSprite(u.kind === "wolf" || u.kind === "bear", u.kind === "demon");
        const p = place(uw * 0.38, -uh * 0.58 - hop, sPx * 4);
        drawDef(host, host.lanes.unitFx, `uarc:${u.id}`, mirror(arc), p.x, p.y, sPx * 4, sPx * 5,
          whiteTint, unitLayer + 2, p.angle);
      }

      // Trait auras.
      const ep = Math.max(1.5 / view.zoom, scale * 1.05);
      if (u.kind === "demon") {
        for (let e = 0; e < 3; e++) {
          const ph = (view.time * 1.75 + u.id * 0.47 + e * 0.333) % 1;
          const ex = (e - 1) * uw * 0.34 + Math.sin(view.time * 5 + e * 2.1) * ep;
          const ey = -uh * 0.25 - ph * uh * 0.95 - hop;
          const p = place(ex - ep * 0.5, ey - ep * 0.5, ep);
          quad(host, host.lanes.unitFx, `uember:${u.id}:${e}`, p.x, p.y, ep, ep,
            host.tint(e === 1 ? "#fef08a" : "#f97316", unitAlpha), unitLayer + 2);
        }
      }
      if (u.traits.includes("blessed")) {
        const spPx = Math.max(1.5 / view.zoom, 0.11);
        for (let s = 0; s < 3; s++) {
          const ph = (view.time * 1.4 + u.id * 0.31 + s * 0.333) % 1;
          const sx = (s - 1) * uw * 0.36 + Math.sin(view.time * 4 + s * 2) * spPx;
          const sy = -uh * 0.25 - ph * uh * 1.05 - hop;
          const p = place(sx - spPx * 0.5, sy - spPx * 0.5, spPx);
          quad(host, host.lanes.unitFx, `ubless:${u.id}:${s}`, p.x, p.y, spPx, spPx,
            host.tint(s === 1 ? WHITE : "#fef08a", unitAlpha), unitLayer + 2);
        }
      }
      if (u.traits.includes("immortal")) {
        const ip = Math.max(1.4 / view.zoom, 0.1);
        const pulse = 0.55 + Math.sin(view.time * 4.5 + u.id) * 0.35;
        const p = place(-ip * 1.5, -uh - hop - ip * 1.8, ip * 3);
        quad(host, host.lanes.unitFx, `uimmortal:${u.id}`, p.x, p.y, ip * 3, ip * 0.9,
          host.tint("#7dd3fc", pulse * unitAlpha), unitLayer + 2);
      }
      if (u.traits.includes("mad")) {
        const mp = Math.max(1.5 / view.zoom, 0.11);
        const blink = Math.floor(view.time * 6 + u.id) & 1;
        const madTint = host.tint(blink === 0 ? "#ef4444" : "#fca5a5", unitAlpha);
        let p = place(-uw * 0.28, -uh - hop - mp * 2.1, mp);
        quad(host, host.lanes.unitFx, `umad:${u.id}:a`, p.x, p.y, mp, mp, madTint, unitLayer + 2);
        p = place(uw * 0.18, -uh - hop - mp * 2.6, mp);
        quad(host, host.lanes.unitFx, `umad:${u.id}:b`, p.x, p.y, mp, mp, madTint, unitLayer + 2);
      }
    }

    // Swimming waterline: a foam crest where the cropped body meets the water.
    if (isSwimming) {
      const foamH = Math.max(1.2 / view.zoom, scale * 0.9);
      quad(host, host.lanes.flat, `ufoam:${u.id}`, ux - uw * 0.44, uy - foamH * 0.5, uw * 0.88, foamH,
        host.tint("#e0f2fe", 0.85 * shadowAlpha), unitLayer + 3);
    }

    // Social emote bubble, upright above the head.
    if (
      options.showEmotes !== false && view.lod !== "strategic" &&
      u.koTimer <= 0 && u.interactionKind && (u.interactionTimer ?? 0) > 0
    ) {
      const epW = Math.max(1.4 / view.zoom, 0.105);
      const floatY = Math.sin(view.time * 6 + u.id) * epW * 0.8;
      const bubble = emoteBubbleSprite(u.interactionKind);
      drawDef(host, host.lanes.flat, `uemote:${u.id}`, bubble,
        ux - epW * 3.5, uy - uh - hop - epW * 7.7 + floatY, epW * 7, epW * 6,
        host.tint(WHITE, 1), LAYER.emotes);
    }
  }
}

// ------------------------------------------------------------ dragons ---

function drawDragons(host: PassHost): void {
  const { view, world, options } = host;
  const wingFrame = Math.floor(view.time * 7);
  for (const u of world.units) {
    if (u.kind !== "dragon") continue;
    const def = unitSpriteFacing("dragon", u.role, "#dc2626", wingFrame + u.id, u.id, u.facing);
    if (!def) continue;
    const { width, height } = defSize(def);
    const dw = width * ENTITY_SCALE;
    const dh = height * ENTITY_SCALE;
    const dx = u.x;
    const bob = Math.sin(view.time * 7 + u.id) * 0.24;
    const airY = u.y - 1.65 + bob;

    // Ground shadow far below the soaring body.
    drawDef(host, host.lanes.flat, `dragonshadow:${u.id}`, glowDiscSprite(),
      dx + 0.85 - dw * 0.36, u.y + 1.45 - dh * 0.22, dw * 0.72, dh * 0.44,
      host.tint("#0a0f14", 0.26), groundLayer(u.y));

    // Ember trail.
    const embPx = Math.max(1.8 / view.zoom, ENTITY_SCALE * 1.15);
    for (let e = 0; e < 4; e++) {
      const ph = (view.time * 1.9 + u.id * 0.37 + e * 0.25) % 1;
      const ex = dx + Math.sin(view.time * 5 + e * 1.9) * dw * 0.24 - u.facing * ph * 1.2;
      const ey = airY + dh * 0.22 + ph * 0.95;
      quad(host, host.lanes.flat, `dragonember:${u.id}:${e}`, ex - embPx * 0.5, ey - embPx * 0.5,
        embPx, embPx, host.tint(e % 2 === 0 ? "#fef08a" : "#fb923c", (1 - ph) * 0.88), LAYER.dragons);
    }

    // Fire breath stream.
    if (u.breathTimer > 1.85) {
      const bt = (u.breathTimer - 1.85) / 0.75;
      const fPx = Math.max(2 / view.zoom, ENTITY_SCALE * 1.45);
      for (let b = 0; b < 6; b++) {
        const jitter = Math.sin(view.time * 28 + b * 2.3) * fPx * 0.8;
        const bx = dx + u.facing * (b * fPx * 1.15);
        const by = airY - dh * 0.42 - b * fPx * 0.72 + jitter;
        const sz = fPx * (1 + b * 0.26) * Math.min(1, bt * 1.6);
        quad(host, host.lanes.flat, `dragonbreath:${u.id}:${b}`, bx - sz * 0.5, by - sz * 0.5, sz, sz,
          host.tint(b < 2 ? "#fef08a" : b < 4 ? "#fb923c" : "#dc2626", 1), LAYER.dragons);
      }
    }

    // The dragon itself.
    drawDef(host, host.lanes.flat, `dragon:${u.id}`, def, dx - dw * 0.5, airY - dh * 0.5,
      dw, dh, host.tint(WHITE, 1), LAYER.dragons);
    if (u.hitFlash > 0) {
      const flash = host.bank.flashRegionFor(def);
      if (flash) {
        host.lanes.flat.draw(`dragonflash:${u.id}`, flash, {
          x: dx - dw * 0.5, y: airY - dh * 0.5, width: dw, height: dh,
          tint: host.tint(WHITE, Math.min(0.85, u.hitFlash * 6)),
          layer: LAYER.dragons,
        });
      }
    }

    // Inspection brackets.
    if (options.inspectedUnitId === u.id) {
      const pad = Math.max(3 / view.zoom, 0.18);
      drawDef(host, host.lanes.flat, `dragonbracket:${u.id}`, bracketSprite(),
        dx - dw * 0.5 - pad, airY - dh * 0.5 - pad, dw + pad * 2, dh + pad * 2,
        host.tint(WHITE, 1), LAYER.dragons - 1);
    }

    // Boss health bar.
    if (u.hp < u.maxHp) {
      const barW = Math.max(18 / view.zoom, 1.5);
      const barH = Math.max(3 / view.zoom, 0.16);
      const bx = dx - barW * 0.5;
      const by = airY - dh * 0.5 - barH - 4 / view.zoom;
      const pct = Math.max(0, u.hp / Math.max(1, u.maxHp));
      quad(host, host.lanes.flat, `dragonbar:${u.id}:bg`, bx - 1 / view.zoom, by - 1 / view.zoom,
        barW + 2 / view.zoom, barH + 2 / view.zoom, host.tint("#140806", 0.88), LAYER.dragons + 1);
      quad(host, host.lanes.flat, `dragonbar:${u.id}:fill`, bx, by, barW * pct, barH,
        host.tint("#ef4444", 1), LAYER.dragons + 1);
      quad(host, host.lanes.flat, `dragonbar:${u.id}:hi`, bx, by, barW * pct, Math.max(1 / view.zoom, barH * 0.35),
        host.tint("#fca5a5", 1), LAYER.dragons + 1);
    }
  }
}