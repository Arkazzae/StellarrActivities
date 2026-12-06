/**
 * Procedural 16px pixel art: every tile, prop and sprite the arena needs,
 * rasterised once at boot onto offscreen canvases with a seeded RNG so the
 * city looks the same on every machine. No image files, no network — just
 * deterministic fillRect craft in the game's 16-bit palette.
 */

import { FACTION_META, type PowerUpType } from "../game/types.ts";
import type { UnitFaction } from "./palettes.ts";

export interface ProceduralArt {
  ground: HTMLCanvasElement;
  road: HTMLCanvasElement;
  roadMarkH: HTMLCanvasElement;
  roadMarkV: HTMLCanvasElement;
  brick: HTMLCanvasElement;
  brickDamaged: HTMLCanvasElement;
  steel: HTMLCanvasElement;
  /** Four animation frames; the arena cycles them for water shimmer. */
  water: HTMLCanvasElement[];
  forest: HTMLCanvasElement;
  hqBunker: HTMLCanvasElement;
  hqBunkerFlash: HTMLCanvasElement;
  turretBase: HTMLCanvasElement;
  turretBaseFlash: HTMLCanvasElement;
  turretHeads: Record<UnitFaction, HTMLCanvasElement>;
  turretHeadsFlash: Record<UnitFaction, HTMLCanvasElement>;
  poiPad: HTMLCanvasElement;
  fuelBarrel: HTMLCanvasElement;
  supplyCrates: Record<PowerUpType, HTMLCanvasElement>;
  decalTread: HTMLCanvasElement;
  decalScorch: HTMLCanvasElement;
  decalDebris: HTMLCanvasElement;
  dashFlame: HTMLCanvasElement;
  /** Turret spotlight wedge: apex at the left edge, opening toward +x. */
  cone: HTMLCanvasElement;
  /** Soft white radial disc, tinted per use. */
  softDisc: HTMLCanvasElement;
}

function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

function ctx2d(c: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("2d context unavailable");
  ctx.imageSmoothingEnabled = false;
  return ctx;
}

/** Deterministic small RNG so every texture bakes identically everywhere. */
function rng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function jitterColor(hex: string, amount: number, rand: () => number): string {
  const value = Number.parseInt(hex.slice(1), 16);
  const j = () => Math.round((rand() - 0.5) * 2 * amount);
  const clamp = (n: number) => Math.max(0, Math.min(255, n));
  const r = clamp(((value >> 16) & 255) + j());
  const g = clamp(((value >> 8) & 255) + j());
  const b = clamp((value & 255) + j());
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, "0")}`;
}

// ------------------------------------------------------------ terrain ---

function bakeGround(): HTMLCanvasElement {
  const c = makeCanvas(16, 16);
  const ctx = ctx2d(c);
  const rand = rng(0x9e3779b1);
  ctx.fillStyle = "#293241";
  ctx.fillRect(0, 0, 16, 16);
  // Weathered asphalt: speckle, patches, one hairline crack.
  for (let i = 0; i < 26; i++) {
    ctx.fillStyle = jitterColor(rand() < 0.5 ? "#232b38" : "#2f3a4b", 6, rand);
    ctx.fillRect(Math.floor(rand() * 16), Math.floor(rand() * 16), 1 + (rand() < 0.3 ? 1 : 0), 1);
  }
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = "#242d3b";
    ctx.fillRect(Math.floor(rand() * 12), Math.floor(rand() * 12), 3 + Math.floor(rand() * 2), 2);
  }
  ctx.fillStyle = "#202835";
  let cx = Math.floor(rand() * 16);
  for (let cy = 0; cy < 16; cy++) {
    ctx.fillRect(cx, cy, 1, 1);
    if (rand() < 0.35) cx = (cx + 1) % 16;
  }
  return c;
}

function bakeRoad(withMark: "none" | "h" | "v"): HTMLCanvasElement {
  const c = makeCanvas(16, 16);
  const ctx = ctx2d(c);
  const rand = rng(0x4f1bbc);
  ctx.fillStyle = "#232b3a";
  ctx.fillRect(0, 0, 16, 16);
  for (let i = 0; i < 18; i++) {
    ctx.fillStyle = jitterColor(rand() < 0.5 ? "#1e2532" : "#293243", 5, rand);
    ctx.fillRect(Math.floor(rand() * 16), Math.floor(rand() * 16), 1, 1);
  }
  // Faint tyre polish down the middle of the lane.
  ctx.fillStyle = "#262f3f";
  if (withMark === "h") ctx.fillRect(0, 5, 16, 6);
  if (withMark === "v") ctx.fillRect(5, 0, 6, 16);
  if (withMark !== "none") {
    // Worn centre-line dash, matching the old 14%-slate road marking.
    ctx.fillStyle = "#3b4354";
    if (withMark === "h") ctx.fillRect(4, 7, 8, 2);
    if (withMark === "v") ctx.fillRect(7, 4, 2, 8);
  }
  return c;
}

function bakeBrick(damaged: boolean): HTMLCanvasElement {
  const c = makeCanvas(16, 16);
  const ctx = ctx2d(c);
  const rand = rng(damaged ? 0xd4a7c2 : 0xb1c715);
  // Mortar bed, then four courses of running-bond brick.
  ctx.fillStyle = "#5e291d";
  ctx.fillRect(0, 0, 16, 16);
  for (let row = 0; row < 4; row++) {
    const y = row * 4;
    const offset = row % 2 === 0 ? 0 : -4;
    for (let bx = offset; bx < 16; bx += 8) {
      const w = Math.min(7, 16 - bx) - Math.max(0, -bx);
      const x = Math.max(0, bx);
      if (w <= 0) continue;
      ctx.fillStyle = jitterColor("#b84a32", 10, rand);
      ctx.fillRect(x, y, w, 3);
      // Sunlit top edge and shaded footing on every brick.
      ctx.fillStyle = "#cf6247";
      ctx.fillRect(x, y, w, 1);
      ctx.fillStyle = "#8f3a26";
      ctx.fillRect(x, y + 2, w, 1);
      // Pits and speckle keep the wall from reading flat.
      if (rand() < 0.5) {
        ctx.fillStyle = "#9c4029";
        ctx.fillRect(x + 1 + Math.floor(rand() * (w - 2)), y + 1, 1, 1);
      }
    }
  }
  if (damaged) {
    // Cracked under fire: dark fissures, chipped corners, exposed mortar.
    ctx.fillStyle = "#2a0f08";
    let px = 3;
    let py = 1;
    for (let i = 0; i < 9; i++) {
      ctx.fillRect(px, py, 1, 1);
      px += rand() < 0.5 ? 1 : 0;
      py += 1;
      if (py > 14) break;
    }
    ctx.fillRect(9, 6, 1, 1);
    ctx.fillRect(10, 7, 1, 1);
    ctx.fillRect(10, 8, 2, 1);
    ctx.fillStyle = "#1c0a06";
    ctx.fillRect(11, 11, 3, 2);
    ctx.fillRect(2, 12, 2, 2);
    ctx.fillStyle = "#c9755c";
    ctx.fillRect(11, 10, 3, 1);
    ctx.fillRect(2, 11, 2, 1);
  }
  return c;
}

function bakeSteel(): HTMLCanvasElement {
  const c = makeCanvas(16, 16);
  const ctx = ctx2d(c);
  const rand = rng(0x57312b);
  ctx.fillStyle = "#748396";
  ctx.fillRect(0, 0, 16, 16);
  // Brushed horizontal grain.
  for (let y = 0; y < 16; y++) {
    if (rand() < 0.4) {
      ctx.fillStyle = rand() < 0.5 ? "#6d7c8f" : "#7b8a9d";
      ctx.fillRect(Math.floor(rand() * 8), y, 4 + Math.floor(rand() * 8), 1);
    }
  }
  // Two welded plates with seam grooves.
  ctx.fillStyle = "#46536a";
  ctx.fillRect(0, 7, 16, 1);
  ctx.fillRect(7, 8, 1, 8);
  ctx.fillStyle = "#8494a8";
  ctx.fillRect(0, 8, 16, 1);
  // Rivets at the plate corners.
  for (const [rx, ry] of [
    [2, 2],
    [13, 2],
    [2, 12],
    [13, 12],
    [2, 5],
    [13, 5],
    [2, 10],
    [13, 10],
  ] as const) {
    ctx.fillStyle = "#39445a";
    ctx.fillRect(rx, ry, 2, 2);
    ctx.fillStyle = "#9dadbf";
    ctx.fillRect(rx, ry, 1, 1);
  }
  // Worn bright edge along the top.
  ctx.fillStyle = "#8b99ac";
  ctx.fillRect(0, 0, 16, 1);
  return c;
}

function bakeWaterFrame(frame: number): HTMLCanvasElement {
  const c = makeCanvas(16, 16);
  const ctx = ctx2d(c);
  ctx.fillStyle = "#1d6b87";
  ctx.fillRect(0, 0, 16, 16);
  // Depth banding.
  ctx.fillStyle = "#1a5f79";
  ctx.fillRect(0, 10, 16, 6);
  // Drifting shimmer streaks; the frame offset slides them one texel-step.
  const shift = frame * 4;
  for (let k = 0; k < 4; k++) {
    const rowY = [3, 7, 11, 14][k];
    const x = (((k * 5 + 2 - shift) % 16) + 16) % 16;
    const w = 3 + (k % 2) * 2;
    ctx.fillStyle = "#2e86a6";
    ctx.fillRect(x, rowY, w, 1);
    if (x + w > 16) ctx.fillRect(0, rowY, x + w - 16, 1);
    ctx.fillStyle = "#4fa3c2";
    ctx.fillRect((x + 1) % 16, rowY, 1, 1);
  }
  // Dark waterline shade on the top and left edges (the old 45% overlay).
  ctx.fillStyle = "#124053";
  ctx.fillRect(0, 0, 16, 1);
  ctx.fillRect(0, 0, 1, 16);
  return c;
}

function bakeForest(): HTMLCanvasElement {
  const c = makeCanvas(16, 16);
  const ctx = ctx2d(c);
  const rand = rng(822515);
  // Dark undergrowth showing through the canopy.
  ctx.fillStyle = "#12351c";
  ctx.fillRect(0, 0, 16, 16);
  // Overlapping crown blobs with a lit top-left and a shaded belly.
  const blobs: Array<[number, number, number]> = [
    [4, 4, 4],
    [11, 5, 4],
    [5, 11, 4],
    [12, 11, 3],
    [8, 8, 3],
  ];
  for (const [bx, by, br] of blobs) {
    ctx.fillStyle = jitterColor("#2c6b3f", 8, rand);
    ctx.fillRect(bx - br + 1, by - br + 2, br * 2 - 2, br * 2 - 3);
    ctx.fillRect(bx - br + 2, by - br + 1, br * 2 - 4, br * 2 - 1);
    ctx.fillStyle = "#3d8a55";
    ctx.fillRect(bx - br + 2, by - br + 1, br - 1, 1);
    ctx.fillRect(bx - br + 1, by - br + 2, 1, br - 2);
    ctx.fillStyle = "#1a4a29";
    ctx.fillRect(bx - br + 2, by + br - 2, br * 2 - 4, 1);
  }
  // A few bright leaf glints.
  ctx.fillStyle = "#54a468";
  for (let i = 0; i < 5; i++) {
    ctx.fillRect(1 + Math.floor(rand() * 14), 1 + Math.floor(rand() * 14), 1, 1);
  }
  return c;
}

// ------------------------------------------------------------- props ---

function bakeHqBunker(flash: boolean): HTMLCanvasElement {
  const c = makeCanvas(32, 32);
  const ctx = ctx2d(c);
  const rand = rng(515001);
  const base = flash ? "#ffffff" : "#4c5a6e";
  const plate = flash ? "#e2e8f0" : "#3a4657";
  const seam = flash ? "#cbd5e1" : "#2c3646";
  const outline = flash ? "#f8fafc" : "#10151d";
  // Fortified concrete block with a chamfered silhouette.
  ctx.fillStyle = outline;
  ctx.fillRect(1, 0, 30, 32);
  ctx.fillRect(0, 1, 32, 30);
  ctx.fillStyle = base;
  ctx.fillRect(2, 1, 28, 30);
  ctx.fillRect(1, 2, 30, 28);
  // Plate grid: three courses of armour panels with jittered tone.
  for (let py = 2; py < 30; py += 9) {
    for (let px = 2; px < 30; px += 9) {
      const w = Math.min(8, 30 - px);
      const h = Math.min(8, 30 - py);
      ctx.fillStyle = jitterColor(plate, 5, rand);
      ctx.fillRect(px, py, w, h);
      ctx.fillStyle = flash ? "#f1f5f9" : "#5d6d84";
      ctx.fillRect(px, py, w, 1);
    }
  }
  ctx.fillStyle = seam;
  for (let y = 10; y < 30; y += 9) ctx.fillRect(2, y, 28, 1);
  for (let x = 10; x < 30; x += 9) ctx.fillRect(x, 2, 1, 28);
  // Corner beacon mounts (faction colours ride on top at runtime).
  ctx.fillStyle = flash ? "#e2e8f0" : "#2a3444";
  ctx.fillRect(1, 1, 5, 5);
  ctx.fillRect(26, 1, 5, 5);
  ctx.fillRect(1, 26, 5, 5);
  ctx.fillRect(26, 26, 5, 5);
  // Command core well: the pulsing core and radar bar draw over this.
  ctx.fillStyle = outline;
  ctx.fillRect(10, 10, 12, 12);
  ctx.fillStyle = flash ? "#ffffff" : "#1a222e";
  ctx.fillRect(11, 11, 10, 10);
  // Vent slats flanking the core.
  ctx.fillStyle = flash ? "#cbd5e1" : "#232c3a";
  for (let i = 0; i < 3; i++) {
    ctx.fillRect(4, 12 + i * 3, 4, 2);
    ctx.fillRect(24, 12 + i * 3, 4, 2);
  }
  return c;
}

function bakeTurretBase(flash: boolean): HTMLCanvasElement {
  const c = makeCanvas(16, 16);
  const ctx = ctx2d(c);
  const outline = flash ? "#f8fafc" : "#0a0e14";
  const base = flash ? "#ffffff" : "#374151";
  const top = flash ? "#e2e8f0" : "#4b5563";
  // Armoured pedestal ring with corner bolts.
  ctx.fillStyle = outline;
  ctx.fillRect(2, 3, 12, 11);
  ctx.fillRect(3, 2, 10, 13);
  ctx.fillStyle = base;
  ctx.fillRect(3, 4, 10, 9);
  ctx.fillRect(4, 3, 8, 11);
  ctx.fillStyle = top;
  ctx.fillRect(5, 5, 6, 6);
  ctx.fillStyle = flash ? "#f1f5f9" : "#6b7a90";
  ctx.fillRect(3, 3, 2, 1);
  ctx.fillRect(11, 3, 2, 1);
  ctx.fillRect(3, 12, 2, 1);
  ctx.fillRect(11, 12, 2, 1);
  return c;
}

/**
 * Rotating twin-cannon head, baked facing +x with the turret centred at
 * (8, 8). `flash` whitens only the lit parts, exactly like the old renderer.
 */
function bakeTurretHead(faction: UnitFaction, flash: boolean): HTMLCanvasElement {
  const c = makeCanvas(16, 16);
  const ctx = ctx2d(c);
  const meta = FACTION_META[faction];
  const outline = "#090b0f";
  const light = flash ? "#ffffff" : meta.light;
  const core = flash ? "#ffffff" : meta.color;
  // Barrel shroud and twin barrels.
  ctx.fillStyle = outline;
  ctx.fillRect(10, 5, 8, 6);
  ctx.fillStyle = light;
  ctx.fillRect(10, 6, 7, 1);
  ctx.fillRect(10, 9, 7, 1);
  // Traversing mantlet.
  ctx.fillStyle = outline;
  ctx.fillRect(5, 5, 6, 6);
  ctx.fillStyle = core;
  ctx.fillRect(6, 6, 4, 4);
  return c;
}

function bakePoiPad(): HTMLCanvasElement {
  const c = makeCanvas(48, 48);
  const ctx = ctx2d(c);
  const rand = rng(771002);
  // Neutral capture plaza: the owner tint and brackets ride on top.
  ctx.fillStyle = "#1a212e";
  ctx.fillRect(0, 0, 48, 48);
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = jitterColor(rand() < 0.5 ? "#171d29" : "#1e2634", 4, rand);
    ctx.fillRect(Math.floor(rand() * 48), Math.floor(rand() * 48), 1, 1);
  }
  ctx.fillStyle = "#334155";
  ctx.fillRect(0, 0, 48, 1);
  ctx.fillRect(0, 47, 48, 1);
  ctx.fillRect(0, 0, 1, 48);
  ctx.fillRect(47, 0, 1, 48);
  // Hazard notches in the corners.
  ctx.fillStyle = "#3f4c61";
  for (const [nx, ny, dx, dy] of [
    [2, 2, 1, 1],
    [46, 2, -1, 1],
    [2, 46, 1, -1],
    [46, 46, -1, -1],
  ] as const) {
    ctx.fillRect(Math.min(nx, nx + dx * 5), Math.min(ny, ny), 6, 2);
    ctx.fillRect(Math.min(nx, nx), Math.min(ny, ny + dy * 5), 2, 6);
  }
  // Faint capture ring guide and centre dot grid.
  ctx.fillStyle = "#232c3b";
  for (let gx = 8; gx < 48; gx += 8) {
    for (let gy = 8; gy < 48; gy += 8) {
      ctx.fillRect(gx, gy, 1, 1);
    }
  }
  ctx.fillStyle = "#202938";
  for (let a = 0; a < 64; a++) {
    const ang = (a / 64) * Math.PI * 2;
    ctx.fillRect(Math.round(24 + Math.cos(ang) * 15), Math.round(24 + Math.sin(ang) * 15), 1, 1);
  }
  return c;
}

function bakeFuelBarrel(): HTMLCanvasElement {
  const c = makeCanvas(12, 12);
  const ctx = ctx2d(c);
  // Explosive drum: red body, dark bands, hazard stripe.
  ctx.fillStyle = "#450a0a";
  ctx.fillRect(1, 0, 10, 12);
  ctx.fillStyle = "#b91c1c";
  ctx.fillRect(2, 1, 8, 10);
  ctx.fillStyle = "#dc2626";
  ctx.fillRect(3, 1, 2, 10);
  ctx.fillStyle = "#7f1d1d";
  ctx.fillRect(2, 2, 8, 2);
  ctx.fillRect(2, 8, 8, 2);
  ctx.fillStyle = "#fbbf24";
  ctx.fillRect(2, 5, 8, 2);
  ctx.fillStyle = "#450a0a";
  ctx.fillRect(4, 5, 1, 2);
  ctx.fillRect(7, 5, 1, 2);
  ctx.fillStyle = "#991b1b";
  ctx.fillRect(9, 1, 1, 10);
  return c;
}

const PICKUP_ACCENTS: Record<PowerUpType, string> = {
  overdrive: "#fde047",
  piercer: "#38bdf8",
  repair: "#34d399",
  shield: "#2dd4bf",
  artillery: "#fb923c",
  turbo: "#facc15",
  aim_optics: "#fb7185",
  enemy_tracker: "#34d399",
  emp: "#a78bfa",
};

/** Pip glyphs exactly as the old crate badges drew them, shifted into sprite space. */
const PICKUP_GLYPHS: Record<PowerUpType, Array<[number, number, number, number]>> = {
  overdrive: [
    [4, 4, 1, 4],
    [7, 4, 1, 4],
  ],
  piercer: [
    [5, 4, 2, 4],
    [4, 5, 4, 1],
  ],
  repair: [
    [5, 4, 2, 4],
    [4, 5, 4, 2],
  ],
  shield: [
    [4, 4, 4, 1],
    [4, 5, 1, 2],
    [7, 5, 1, 2],
    [5, 7, 2, 1],
  ],
  artillery: [
    [4, 4, 4, 4],
    [5, 5, 2, 2],
  ],
  turbo: [
    [4, 5, 3, 1],
    [5, 7, 3, 1],
  ],
  aim_optics: [
    [4, 6, 5, 1],
    [6, 4, 1, 5],
    [6, 6, 1, 1],
  ],
  enemy_tracker: [
    [4, 4, 2, 1],
    [5, 5, 2, 1],
    [6, 6, 2, 1],
    [5, 7, 2, 1],
    [4, 8, 2, 1],
  ],
  emp: [
    [6, 4, 2, 2],
    [4, 6, 4, 1],
    [4, 7, 2, 2],
  ],
};

function bakeSupplyCrate(type: PowerUpType): HTMLCanvasElement {
  const c = makeCanvas(12, 12);
  const ctx = ctx2d(c);
  // Strapped supply crate with a dark badge and a coloured type pip.
  ctx.fillStyle = "#1c1917";
  ctx.fillRect(0, 0, 12, 12);
  ctx.fillStyle = "#57534e";
  ctx.fillRect(1, 1, 10, 10);
  ctx.fillStyle = "#78716c";
  ctx.fillRect(1, 1, 10, 2);
  ctx.fillStyle = "#44403c";
  ctx.fillRect(1, 5, 10, 1);
  ctx.fillRect(5, 1, 1, 10);
  ctx.fillStyle = "#292524";
  ctx.fillRect(2, 2, 1, 1);
  ctx.fillRect(9, 2, 1, 1);
  ctx.fillRect(2, 9, 1, 1);
  ctx.fillRect(9, 9, 1, 1);
  ctx.fillStyle = "#090b0f";
  ctx.fillRect(3, 3, 6, 6);
  const accent = PICKUP_ACCENTS[type];
  ctx.fillStyle = accent;
  for (const [gx, gy, gw, gh] of PICKUP_GLYPHS[type]) {
    ctx.fillRect(gx, gy, gw, gh);
  }
  if (type === "artillery") {
    ctx.fillStyle = "#fef08a";
    ctx.fillRect(5, 5, 2, 2);
  }
  if (type === "aim_optics") {
    ctx.fillStyle = "#fef08a";
    ctx.fillRect(6, 6, 1, 1);
  }
  return c;
}

function bakeDecals(): {
  tread: HTMLCanvasElement;
  scorch: HTMLCanvasElement;
  debris: HTMLCanvasElement;
} {
  const tread = makeCanvas(4, 12);
  const tctx = ctx2d(tread);
  tctx.fillStyle = "#07090d";
  tctx.fillRect(1, 1, 2, 2);
  tctx.fillRect(1, 9, 2, 2);

  const scorch = makeCanvas(16, 16);
  const sctx = ctx2d(scorch);
  sctx.fillStyle = "#090b0f";
  sctx.fillRect(4, 5, 8, 6);
  sctx.fillRect(5, 4, 6, 8);
  sctx.fillRect(3, 6, 10, 4);
  sctx.fillRect(6, 3, 4, 10);

  const debris = makeCanvas(12, 12);
  const dctx = ctx2d(debris);
  dctx.fillStyle = "#6b2e1e";
  dctx.fillRect(3, 4, 3, 2);
  dctx.fillRect(7, 6, 2, 2);
  dctx.fillRect(4, 8, 3, 2);
  return { tread, scorch, debris };
}

function bakeDashFlame(): HTMLCanvasElement {
  const c = makeCanvas(16, 16);
  const ctx = ctx2d(c);
  // Pivot at (12, 8) = tank centre; flame trails behind at x -10..-6.
  ctx.fillStyle = "#f97316";
  ctx.fillRect(2, 4, 4, 2);
  ctx.fillRect(2, 10, 4, 2);
  ctx.fillStyle = "#fef08a";
  ctx.fillRect(4, 4, 2, 2);
  ctx.fillRect(4, 10, 2, 2);
  return c;
}

function bakeCone(): HTMLCanvasElement {
  const c = makeCanvas(72, 60);
  const ctx = ctx2d(c);
  // Apex at (4, 30), wedge half-angle 0.44 rad, radius 64.
  const grad = ctx.createRadialGradient(4, 30, 2, 4, 30, 64);
  grad.addColorStop(0, "rgba(254, 243, 199, 0.16)");
  grad.addColorStop(0.6, "rgba(254, 243, 199, 0.06)");
  grad.addColorStop(1, "rgba(254, 243, 199, 0)");
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(4, 30);
  ctx.arc(4, 30, 64, -0.44, 0.44);
  ctx.closePath();
  ctx.clip();
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 72, 60);
  ctx.restore();
  return c;
}

function bakeSoftDisc(): HTMLCanvasElement {
  const c = makeCanvas(64, 64);
  const ctx = ctx2d(c);
  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, "rgba(255, 255, 255, 1)");
  grad.addColorStop(0.55, "rgba(255, 255, 255, 0.72)");
  grad.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  return c;
}

export function createProceduralArt(): ProceduralArt {
  const turretHeads = {} as Record<UnitFaction, HTMLCanvasElement>;
  const turretHeadsFlash = {} as Record<UnitFaction, HTMLCanvasElement>;
  for (const faction of ["blue", "red", "green", "violet"] as const) {
    turretHeads[faction] = bakeTurretHead(faction, false);
    turretHeadsFlash[faction] = bakeTurretHead(faction, true);
  }
  const supplyCrates = {} as Record<PowerUpType, HTMLCanvasElement>;
  for (const type of Object.keys(PICKUP_GLYPHS) as PowerUpType[]) {
    supplyCrates[type] = bakeSupplyCrate(type);
  }
  const decals = bakeDecals();
  return {
    ground: bakeGround(),
    road: bakeRoad("none"),
    roadMarkH: bakeRoad("h"),
    roadMarkV: bakeRoad("v"),
    brick: bakeBrick(false),
    brickDamaged: bakeBrick(true),
    steel: bakeSteel(),
    water: [0, 1, 2, 3].map(bakeWaterFrame),
    forest: bakeForest(),
    hqBunker: bakeHqBunker(false),
    hqBunkerFlash: bakeHqBunker(true),
    turretBase: bakeTurretBase(false),
    turretBaseFlash: bakeTurretBase(true),
    turretHeads,
    turretHeadsFlash,
    poiPad: bakePoiPad(),
    fuelBarrel: bakeFuelBarrel(),
    supplyCrates,
    decalTread: decals.tread,
    decalScorch: decals.scorch,
    decalDebris: decals.debris,
    dashFlame: bakeDashFlame(),
    cone: bakeCone(),
    softDisc: bakeSoftDisc(),
  };
}
