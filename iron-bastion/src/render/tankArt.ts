/**
 * The 16px tank sprite baker. Hull and turret are rasterised separately in
 * their canonical +x facing so the Zorza scene can spin each part at its own
 * angle; every combination is baked lazily and packed into atlas pages, so a
 * fresh paint job costs one tiny bake the first time it rolls into view.
 *
 * Everything is hand-placed pixels on a ~16×14 footprint: tracks with moving
 * links, fenders with headlights, a bevelled deck, engine louvres and
 * exhausts, an octagonal turret with a hatch and antenna, and a gun with a
 * mantlet, fume extractor and muzzle brake. A hit flash keeps the silhouette
 * and its outline but paints every surface white.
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

const INK = "#090b0f";
const STEEL = "#3f3f46";
const STEEL_LIGHT = "#71717a";

function parseHex(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1, 7), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Blend two #rrggbb colours; t = 0 keeps `a`, t = 1 gives `b`. */
function mix(a: string, b: string, t: number): string {
  const [ar, ag, ab] = parseHex(a);
  const [br, bg, bb] = parseHex(b);
  const ch = (x: number, y: number) => Math.round(x + (y - x) * t).toString(16).padStart(2, "0");
  return `#${ch(ar, br)}${ch(ag, bg)}${ch(ab, bb)}`;
}

/** Pixel pen relative to the sprite centre; surfaces turn white on a hit flash. */
function pen(ctx: CanvasRenderingContext2D, cx: number, cy: number, hitFlash: boolean) {
  const rect = (x: number, y: number, w: number, h: number, color: string) => {
    ctx.fillStyle = color === INK || !hitFlash ? color : "#ffffff";
    ctx.fillRect(cx + x, cy + y, w, h);
  };
  const dot = (x: number, y: number, color: string) => rect(x, y, 1, 1, color);
  /** A block with its four corner pixels left out: never erases what lies below. */
  const chamfer = (x: number, y: number, w: number, h: number, color: string) => {
    rect(x + 1, y, w - 2, h, color);
    rect(x, y + 1, w, h - 2, color);
  };
  return { rect, dot, chamfer };
}

/**
 * Tracks, fenders, deck, engine bay and armour kit, centred on (cx, cy) and
 * facing +x. The footprint stays inside the old 16px tile so collision and
 * readability are unchanged.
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
  const { rect, dot, chamfer } = pen(ctx, cx, cy, hitFlash);
  const isReactive = variant === "reactive";
  const isLightweight = variant === "lightweight";

  // Outline box: rear/front columns and top/bottom rows (bottom = -top - 1).
  const rear = isLightweight ? -7 : -8;
  const front = isLightweight ? 6 : 7;
  const top = isReactive ? -8 : isLightweight ? -6 : -7;
  const bottom = -top - 1;
  const len = front - rear + 1;

  const deep = mix(palette.bodyDark, INK, 0.45);
  const bevel = mix(palette.bodyMid, palette.bodyLight, 0.55);
  const linkLight = mix(palette.treadLink, "#ffffff", 0.3);

  // Contact shadow.
  ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
  ctx.fillRect(cx + rear + 1, cy + top + 2, len, bottom - top + 1);

  // Silhouette: one inked block with the track ends rounded off.
  chamfer(rear, top, len, bottom - top + 1, INK);

  // Tracks: two rows each side, links rolling with the hull's travel.
  for (const row of [top + 1, bottom - 2]) {
    rect(rear + 1, row, len - 2, 2, palette.treadDark);
    if (!hitFlash) {
      for (let tx = rear + 1 + treadPhase; tx < front; tx += 3) {
        rect(tx, row, 1, 2, palette.treadLink);
        dot(tx, row === top + 1 ? row : row + 1, linkLight);
      }
      // Drive sprocket and idler hubs at the track ends.
      dot(front - 1, row === top + 1 ? row + 1 : row, linkLight);
      dot(rear + 1, row === top + 1 ? row + 1 : row, palette.treadLink);
    }
  }

  // Fenders over the inner track edge, the deck between them.
  const fenderTop = top + 3;
  const fenderBottom = bottom - 3;
  rect(rear + 1, fenderTop, len - 2, 1, palette.bodyDark);
  rect(rear + 1, fenderBottom, len - 2, 1, palette.bodyDark);
  const deckTop = fenderTop + 1;
  const deckRows = fenderBottom - deckTop;
  rect(rear + 1, deckTop, len - 2, deckRows, palette.bodyMid);

  if (hitFlash) return;

  // Bevel: lit upper edge, shaded lower edge.
  rect(rear + 2, deckTop, len - 4, 1, bevel);
  rect(rear + 2, fenderBottom - 1, len - 4, 1, mix(palette.bodyMid, palette.bodyDark, 0.6));

  // Glacis plate: bright front edge with a weld seam behind it.
  rect(front - 1, deckTop, 1, deckRows, palette.bodyLight);
  rect(front - 2, deckTop + 1, 1, deckRows - 2, mix(palette.bodyMid, palette.bodyDark, 0.35));
  // Headlights on the fender tips.
  dot(front - 1, fenderTop, palette.accent);
  dot(front - 1, fenderBottom, palette.accent);

  // Engine deck: louvre slats across the rear, exhausts poking out the back.
  for (let y = deckTop + 1; y < fenderBottom - 1; y += 1) {
    const slat = (y - deckTop) % 2 === 1;
    rect(rear + 1, y, 2, 1, slat ? deep : palette.bodyDark);
  }
  dot(rear + 3, deckTop + 1, mix(palette.bodyMid, palette.bodyDark, 0.5));
  dot(rear + 3, fenderBottom - 2, mix(palette.bodyMid, palette.bodyDark, 0.5));
  dot(rear, deckTop, STEEL);
  dot(rear, fenderBottom - 1, STEEL);
  dot(rear - 1, deckTop, INK);
  dot(rear - 1, fenderBottom - 1, INK);

  // Stowage on the fenders: a tool box aft and a spare track link fore.
  rect(rear + 3, fenderTop, 2, 1, mix(palette.bodyDark, palette.bodyLight, 0.35));
  rect(front - 4, fenderBottom, 2, 1, palette.treadLink);

  // Rivets along the fenders.
  for (let x = rear + 6; x < front - 3; x += 3) {
    dot(x, fenderTop, deep);
    dot(x, fenderBottom, deep);
  }

  if (isReactive) {
    // Explosive reactive armour bricks over both fenders and the glacis.
    const brick = mix(palette.bodyLight, palette.bodyMid, 0.35);
    for (let x = rear + 2; x < front - 1; x += 3) {
      rect(x, fenderTop, 2, 1, brick);
      rect(x, fenderBottom, 2, 1, brick);
      dot(x, fenderTop, palette.bodyLight);
      dot(x, fenderBottom, palette.bodyLight);
    }
    rect(front, deckTop, 1, deckRows, palette.bodyDark);
    for (let y = deckTop; y < fenderBottom; y += 2) dot(front, y, brick);
    dot(front - 1, fenderTop, palette.accent);
    dot(front - 1, fenderBottom, palette.accent);
  }

  if (isLightweight) {
    // Sloped nose and a racing stripe down both fenders.
    dot(front - 1, fenderTop, INK);
    dot(front - 1, fenderBottom, INK);
    rect(rear + 3, fenderTop, front - rear - 6, 1, palette.accent);
    rect(rear + 3, fenderBottom, front - rear - 6, 1, palette.accent);
    rect(front - 2, deckTop, 2, deckRows, palette.accent);
    dot(front - 2, deckTop + 1, palette.bodyLight);
  }
}

/**
 * Gun, turret, emblem decal and upgrade attachments. Recoil is *not* baked:
 * the scene slides the whole turret a couple of pixels back along its own
 * angle instead.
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
  const { rect, dot, chamfer } = pen(ctx, cx, cy, hitFlash);
  const tube =
    glow === "piercer" ? "#38bdf8" : glow === "ammo" ? "#fb923c" : palette.bodyLight;
  const tubeShade = mix(tube, palette.bodyDark, 0.45);
  const tip = glow === "piercer" ? "#e0f2fe" : palette.accent;
  const tipShade = mix(tip, palette.bodyDark, 0.4);
  const mantlet = mix(palette.turretTop, palette.bodyDark, 0.45);

  // ---- gun -------------------------------------------------------------
  if (variant === "mortar") {
    // Squat tube seen from above: rim, bore and a lifting band.
    chamfer(3, -3, 6, 6, INK);
    rect(4, -2, 4, 4, tube);
    rect(4, 1, 4, 1, tubeShade);
    rect(7, -2, 1, 4, tubeShade);
    dot(4, -2, tip);
    rect(5, -1, 2, 2, INK);
    if (!hitFlash) dot(5, -1, mix(tube, INK, 0.7));
    rect(4, -3, 1, 6, INK);
    if (!hitFlash) rect(4, -2, 1, 4, palette.accent);
  } else if (variant === "twin") {
    rect(4, -4, 2, 8, INK);
    rect(4, -3, 1, 6, mantlet);
    for (const y of [-3, 1]) {
      rect(5, y - 1, 8, 4, INK);
      rect(5, y, 7, 1, tube);
      rect(5, y + 1, 7, 1, tubeShade);
      rect(8, y - 1, 1, 4, INK);
      rect(8, y, 1, 2, palette.bodyMid);
      rect(11, y, 1, 2, tip);
    }
    dot(5, -1, INK);
    dot(5, 0, INK);
  } else if (variant === "rail") {
    // Twin rails with a charged channel and three accelerator coils.
    rect(3, -3, 2, 6, INK);
    rect(3, -2, 1, 4, mantlet);
    rect(4, -2, 12, 4, INK);
    rect(4, -2, 11, 1, tube);
    rect(4, 1, 11, 1, tubeShade);
    rect(4, -1, 11, 2, INK);
    if (!hitFlash) {
      for (let x = 5; x < 15; x += 2) dot(x, -1, "#0e7490");
      for (let x = 6; x < 15; x += 2) dot(x, 0, "#0e7490");
    }
    for (const x of [6, 10, 14]) {
      rect(x, -3, 1, 6, INK);
      dot(x, -2, "#38bdf8");
      dot(x, 1, "#38bdf8");
      if (!hitFlash) {
        dot(x, -1, "#e0f2fe");
        dot(x, 0, "#38bdf8");
      }
    }
  } else if (variant === "howitzer") {
    // Thick tube, fume extractor, slotted muzzle brake.
    rect(3, -4, 3, 8, INK);
    rect(4, -3, 1, 6, mantlet);
    rect(5, -2, 7, 4, INK);
    rect(5, -2, 6, 1, tube);
    rect(5, -1, 6, 1, mix(tube, palette.bodyMid, 0.4));
    rect(5, 0, 6, 1, palette.bodyMid);
    rect(5, 1, 6, 1, tubeShade);
    rect(7, -3, 2, 6, INK);
    rect(7, -2, 2, 4, palette.bodyMid);
    rect(7, -2, 2, 1, tube);
    rect(10, -3, 4, 6, INK);
    rect(10, -2, 3, 4, tip);
    rect(10, 1, 3, 1, tipShade);
    rect(11, -3, 1, 6, INK);
    dot(13, -1, INK);
    dot(13, 0, INK);
  } else {
    // Main gun: mantlet, tube, fume extractor, muzzle brake.
    rect(3, -3, 3, 6, INK);
    rect(4, -2, 1, 4, mantlet);
    rect(5, -2, 7, 4, INK);
    rect(5, -1, 6, 1, tube);
    rect(5, 0, 6, 1, tubeShade);
    rect(7, -2, 2, 4, INK);
    rect(7, -1, 2, 1, tube);
    rect(7, 0, 2, 1, palette.bodyMid);
    rect(11, -2, 2, 4, INK);
    rect(11, -1, 2, 1, tip);
    rect(11, 0, 2, 1, tipShade);
    rect(12, -2, 1, 4, INK);
    dot(12, -1, tip);
    dot(12, 0, tipShade);
    dot(11, -2, tipShade);
    dot(11, 1, tipShade);
  }

  // ---- turret ----------------------------------------------------------
  const size = wideCap ? 9 : 8;
  const x0 = -Math.floor(size / 2);
  const y0 = -Math.floor(size / 2);
  const x1 = x0 + size - 1;
  const y1 = y0 + size - 1;
  const top = palette.turretTop;

  // Octagonal casting: inked ring, chamfered corners.
  chamfer(x0, y0, size, size, INK);
  rect(x0 + 1, y0 + 1, size - 2, size - 2, top);
  dot(x0 + 1, y0 + 1, INK);
  dot(x1 - 1, y0 + 1, INK);
  dot(x0 + 1, y1 - 1, INK);
  dot(x1 - 1, y1 - 1, INK);

  if (hitFlash) return;

  // Lit top face, shaded underside and rear.
  rect(x0 + 2, y0 + 1, size - 4, 1, palette.bodyLight);
  rect(x0 + 1, y0 + 2, 1, size - 4, mix(top, palette.bodyLight, 0.4));
  rect(x0 + 2, y1 - 1, size - 4, 1, mix(top, palette.bodyDark, 0.55));
  rect(x1 - 1, y0 + 2, 1, size - 4, mix(top, palette.bodyDark, 0.3));

  // Antenna whip trailing back over the engine deck from its roof mount.
  dot(x0 + 1, y1 - 2, INK);
  dot(x0, y1 - 1, STEEL_LIGHT);
  dot(x0 - 1, y1 - 1, STEEL_LIGHT);
  dot(x0 - 2, y1 - 1, STEEL);

  // Gunner's periscope on the front edge.
  dot(x1 - 1, y0 + 1, mix(palette.accent, "#ffffff", 0.3));

  // Custom pixel emblem decal on the turret roof; "plain" shows the hatch.
  if (emblem === "star") {
    rect(-1, -1, 2, 2, palette.accent);
    rect(-2, 0, 4, 1, palette.accent);
    rect(0, -2, 1, 4, palette.accent);
  } else if (emblem === "chevron") {
    dot(-1, -2, palette.accent);
    dot(0, -1, palette.accent);
    dot(1, 0, palette.accent);
    dot(0, 1, palette.accent);
    dot(-1, 2, palette.accent);
  } else if (emblem === "stripe") {
    rect(-2, -2, 1, 5, palette.accent);
    rect(0, -2, 1, 5, palette.accent);
  } else if (emblem === "cross") {
    rect(-2, 0, 5, 1, palette.accent);
    rect(0, -2, 1, 5, palette.accent);
  } else {
    // Commander's cupola: a ring with the hatch slightly ajar.
    rect(-2, -2, 3, 3, mix(top, palette.bodyDark, 0.55));
    dot(-2, -2, palette.bodyLight);
    dot(-1, -2, palette.bodyLight);
    dot(-1, -1, INK);
    dot(0, -1, mix(top, palette.bodyDark, 0.8));
  }
  // Loader's hatch behind the decal.
  dot(x0 + 2, 1, mix(top, palette.bodyDark, 0.6));
  dot(x0 + 2, 2, mix(top, palette.bodyDark, 0.6));

  // Visual upgrade attachments.
  if (shieldNode) {
    rect(x0 + 1, y1 - 2, 2, 1, "#2dd4bf");
    dot(x0 + 1, y1 - 2, "#ccfbf1");
    dot(x0, y1 - 2, "#0f766e");
  }
}
