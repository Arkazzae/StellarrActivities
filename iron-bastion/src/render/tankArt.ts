/**
 * The 16px tank sprite baker. Hull and turret are rasterised separately in
 * their canonical +x facing so the Zorza scene can spin each part at its own
 * angle; every combination is baked lazily and packed into atlas pages, so a
 * fresh paint job costs one tiny bake the first time it rolls into view.
 */

import type { TankPalette } from "../game/textures.ts";

export type HullVariant = "std" | "reactive" | "lightweight";
export type TurretVariant = "std" | "twin" | "rail" | "howitzer" | "mortar";
export type TurretEmblem = "star" | "chevron" | "stripe" | "cross" | "plain";
export type BarrelGlow = "none" | "piercer" | "ammo";

export const HULL_SIZE = 28;
export const HULL_CENTER = 14;
export const TURRET_SIZE = 34;
export const TURRET_CENTER = 17;

/**
 * Treads, hull plate, glacis highlight and ERA blocks — the lower half of
 * the old `renderTankSprite16px`, centred on (cx, cy) and facing +x.
 */
export function drawTankHull(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  palette: TankPalette,
  variant: HullVariant,
  treadPhase: number,
  hitFlash: boolean,
): void {
  const isReactive = variant === "reactive";
  const isLightweight = variant === "lightweight";

  // Contact shadow.
  ctx.fillStyle = "rgba(0, 0, 0, 0.48)";
  ctx.fillRect(cx - 6, cy - 5, 14, 13);

  // Treads.
  ctx.fillStyle = "#090b0f";
  ctx.fillRect(cx - 7, cy - 7, 14, 4);
  ctx.fillRect(cx - 7, cy + 3, 14, 4);
  ctx.fillStyle = hitFlash ? "#ffffff" : palette.treadDark;
  ctx.fillRect(cx - 6, cy - 6, 12, 3);
  ctx.fillRect(cx - 6, cy + 3, 12, 3);

  if (!hitFlash) {
    ctx.fillStyle = palette.treadLink;
    for (let tx = -6 + treadPhase; tx < 6; tx += 3) {
      ctx.fillRect(cx + tx, cy - 6, 1, 2);
      ctx.fillRect(cx + tx, cy + 4, 1, 2);
    }
  }

  // Armored hull.
  const hw = isReactive ? 13 : isLightweight ? 10 : 11;
  const hh = isReactive ? 10 : isLightweight ? 7 : 8;
  const hx = cx - Math.floor(hw / 2);
  const hy = cy - Math.floor(hh / 2);

  ctx.fillStyle = "#090b0f";
  ctx.fillRect(hx - 1, hy - 1, hw + 2, hh + 2);
  ctx.fillStyle = hitFlash ? "#ffffff" : palette.bodyDark;
  ctx.fillRect(hx, hy, hw, hh);
  ctx.fillStyle = hitFlash ? "#ffffff" : palette.bodyMid;
  ctx.fillRect(hx + 1, hy + 1, hw - 2, hh - 2);

  if (!hitFlash) {
    // Glacis highlight & headlights.
    ctx.fillStyle = palette.bodyLight;
    ctx.fillRect(hx + hw - 3, hy + 1, 2, hh - 2);
    ctx.fillStyle = palette.accent;
    ctx.fillRect(hx + hw - 1, hy + 1, 1, 1);
    ctx.fillRect(hx + hw - 1, hy + hh - 2, 1, 1);
    // Engine grill.
    ctx.fillStyle = "#090b0f";
    ctx.fillRect(hx + 1, cy - 2, 2, 4);

    // Reactive ERA side blocks.
    if (isReactive) {
      ctx.fillStyle = palette.bodyLight;
      ctx.fillRect(cx - 4, hy, 2, 1);
      ctx.fillRect(cx, hy, 2, 1);
      ctx.fillRect(cx - 4, hy + hh - 1, 2, 1);
      ctx.fillRect(cx, hy + hh - 1, 2, 1);
    }
    // Lightweight angled nose trim.
    if (isLightweight) {
      ctx.fillStyle = palette.accent;
      ctx.fillRect(hx + hw - 2, cy - 1, 2, 2);
    }
  }
}

/**
 * Barrel, turret cap, emblem decal and upgrade attachments — the upper half
 * of the old sprite pass. Recoil is *not* baked: the scene slides the whole
 * turret a couple of pixels back along its own angle instead.
 */
export function drawTankTurret(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  palette: TankPalette,
  variant: TurretVariant,
  emblem: TurretEmblem,
  glow: BarrelGlow,
  hitFlash: boolean,
  wideCap: boolean,
  shieldNode: boolean,
): void {
  const barrelGlow =
    glow === "piercer" ? "#38bdf8" : glow === "ammo" ? "#fb923c" : palette.bodyLight;

  if (variant === "mortar") {
    ctx.fillStyle = "#090b0f";
    ctx.fillRect(cx + 1, cy - 3, 7, 6);
    ctx.fillStyle = hitFlash ? "#ffffff" : palette.bodyLight;
    ctx.fillRect(cx + 2, cy - 2, 5, 4);
    ctx.fillStyle = "#090b0f";
    ctx.fillRect(cx + 6, cy - 1, 2, 2);
  } else if (variant === "twin") {
    ctx.fillStyle = "#090b0f";
    ctx.fillRect(cx + 2, cy - 4, 10, 3);
    ctx.fillRect(cx + 2, cy + 1, 10, 3);
    ctx.fillStyle = hitFlash ? "#ffffff" : barrelGlow;
    ctx.fillRect(cx + 2, cy - 3, 9, 1);
    ctx.fillRect(cx + 2, cy + 2, 9, 1);
  } else if (variant === "rail") {
    ctx.fillStyle = "#090b0f";
    ctx.fillRect(cx + 2, cy - 2, 13, 4);
    ctx.fillStyle = hitFlash ? "#ffffff" : barrelGlow;
    ctx.fillRect(cx + 2, cy - 1, 12, 2);
    ctx.fillStyle = "#38bdf8";
    ctx.fillRect(cx + 6, cy - 2, 2, 4);
    ctx.fillRect(cx + 11, cy - 2, 2, 4);
  } else if (variant === "howitzer") {
    ctx.fillStyle = "#090b0f";
    ctx.fillRect(cx + 2, cy - 3, 10, 6);
    ctx.fillStyle = hitFlash ? "#ffffff" : barrelGlow;
    ctx.fillRect(cx + 2, cy - 2, 9, 4);
    ctx.fillStyle = glow === "piercer" ? "#e0f2fe" : palette.accent;
    ctx.fillRect(cx + 9, cy - 3, 3, 6);
  } else {
    ctx.fillStyle = "#090b0f";
    ctx.fillRect(cx + 2, cy - 2, 10, 4);
    ctx.fillStyle = hitFlash ? "#ffffff" : barrelGlow;
    ctx.fillRect(cx + 2, cy - 1, 9, 2);
    ctx.fillStyle = glow === "piercer" ? "#e0f2fe" : palette.accent;
    ctx.fillRect(cx + 10, cy - 2, 2, 4);
  }

  // Turret cap.
  const tsz = wideCap ? 9 : 8;
  const thalf = Math.floor(tsz / 2);
  ctx.fillStyle = "#090b0f";
  ctx.fillRect(cx - thalf, cy - thalf, tsz, tsz);
  ctx.fillStyle = hitFlash ? "#ffffff" : palette.turretTop;
  ctx.fillRect(cx - thalf + 1, cy - thalf + 1, tsz - 2, tsz - 2);

  if (!hitFlash) {
    ctx.fillStyle = palette.bodyLight;
    ctx.fillRect(cx - thalf + 2, cy - thalf + 1, tsz - 4, 1);

    // Custom pixel emblem decal on the turret roof.
    if (emblem === "star") {
      ctx.fillStyle = palette.accent;
      ctx.fillRect(cx - 1, cy - 1, 2, 2);
      ctx.fillRect(cx - 2, cy, 4, 1);
      ctx.fillRect(cx, cy - 2, 1, 4);
    } else if (emblem === "chevron") {
      ctx.fillStyle = palette.accent;
      ctx.fillRect(cx - 1, cy - 2, 1, 1);
      ctx.fillRect(cx, cy - 1, 1, 1);
      ctx.fillRect(cx + 1, cy, 1, 1);
      ctx.fillRect(cx, cy + 1, 1, 1);
      ctx.fillRect(cx - 1, cy + 2, 1, 1);
    } else if (emblem === "stripe") {
      ctx.fillStyle = palette.accent;
      ctx.fillRect(cx - 2, cy - 2, 1, 5);
      ctx.fillRect(cx, cy - 2, 1, 5);
    } else if (emblem === "cross") {
      ctx.fillStyle = palette.accent;
      ctx.fillRect(cx - 2, cy, 5, 1);
      ctx.fillRect(cx, cy - 2, 1, 5);
    } else {
      ctx.fillStyle = palette.bodyDark;
      ctx.fillRect(cx - 2, cy - 1, 2, 2);
    }

    // Visual upgrade attachments.
    if (shieldNode) {
      ctx.fillStyle = "#2dd4bf";
      ctx.fillRect(cx - thalf + 1, cy + thalf - 2, 2, 1);
    }
  }
}
