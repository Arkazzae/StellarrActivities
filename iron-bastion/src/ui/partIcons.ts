/**
 * Pixel-art icons for the workshop, the power-up crates and the salvage on
 * the map, drawn in the same hand-placed style as the tank sprites: an inked
 * silhouette, a lit top-left edge and a shaded bottom-right.
 *
 * Every icon is recorded once as a list of rectangles, so the same art feeds
 * the dock and the HUD as crisp-edged SVG and the arena as baked canvases.
 * Nothing here loads from the network.
 */

import type { FrameId, PartId, SlotId } from "../game/parts.ts";
import type { PowerUpType } from "../game/types.ts";
import {
  drawTankHull,
  drawTankTurret,
  type HullVariant,
  type TurretVariant,
} from "../render/tankArt.ts";

/** One filled rectangle: x, y, width, height, CSS colour. */
export type PixelRect = readonly [number, number, number, number, string];

export interface PixelArt {
  width: number;
  height: number;
  rects: PixelRect[];
}

// ------------------------------------------------------------- palette ---

const K = "#090b0f";
const G = "#1e293b";
const Z = "#334155";
const S = "#475569";
const M = "#64748b";
const L = "#94a3b8";
const H = "#cbd5e1";
const W = "#f1f5f9";
const BD = "#92400e";
const B = "#d97706";
const BL = "#fbbf24";
const BH = "#fde68a";
const RD = "#7f1d1d";
const R = "#dc2626";
const RL = "#f87171";
const OD = "#9a3412";
const O = "#f97316";
const OL = "#fdba74";
const Y = "#fde047";
const CD = "#0e7490";
const C = "#38bdf8";
const CL = "#bae6fd";
const GR = "#22c55e";
const GL = "#86efac";
const TD = "#0f766e";
const T = "#2dd4bf";
const TL = "#99f6e4";
const VD = "#5b21b6";
const V = "#a78bfa";
const VL = "#ddd6fe";
const ED = "#3f4a1e";
const E = "#65733a";
const EL = "#a3b35c";

function parseHex(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1, 7), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mix(a: string, b: string, t: number): string {
  const [ar, ag, ab] = parseHex(a);
  const [br, bg, bb] = parseHex(b);
  const ch = (x: number, y: number) => Math.round(x + (y - x) * t).toString(16).padStart(2, "0");
  return `#${ch(ar, br)}${ch(ag, bg)}${ch(ab, bb)}`;
}

// ------------------------------------------------------------ recorder ---

class Pen {
  readonly rects: PixelRect[] = [];
  r(x: number, y: number, w: number, h: number, c: string): void {
    if (w > 0 && h > 0) this.rects.push([x, y, w, h, c]);
  }
  d(x: number, y: number, c: string): void {
    this.r(x, y, 1, 1, c);
  }
  /** A block with its corner pixels left out. */
  ch(x: number, y: number, w: number, h: number, c: string): void {
    this.r(x + 1, y, w - 2, h, c);
    this.r(x, y + 1, w, h - 2, c);
  }
  /** A filled disc of pixels whose index lies within `radius` of (cx, cy). */
  disc(cx: number, cy: number, radius: number, c: string): void {
    for (let y = Math.floor(cy - radius); y <= Math.ceil(cy + radius); y++) {
      for (let x = Math.floor(cx - radius); x <= Math.ceil(cx + radius); x++) {
        if (Math.hypot(x - cx, y - cy) <= radius) this.d(x, y, c);
      }
    }
  }
  art(width: number, height: number): PixelArt {
    return { width, height, rects: this.rects };
  }
}

type TubeSpec = [x: number, y: number, len: number, rows: string[]];

/** Several tubes as one welded piece: every rim first, then every fill. */
function tubes(p: Pen, specs: TubeSpec[]): void {
  for (const [x, y, len, rows] of specs) p.r(x - 1, y - 1, len + 2, rows.length + 2, K);
  for (const [x, y, len, rows] of specs) rows.forEach((c, i) => p.r(x, y + i, len, 1, c));
}

/** A gun's breech block: lit top, shaded base, a dark seam. */
function breech(p: Pen, x: number, y: number, w: number, h: number): void {
  p.ch(x, y, w, h, K);
  p.r(x + 1, y + 1, w - 2, h - 2, S);
  p.r(x + 1, y + 1, w - 2, 1, L);
  p.r(x + 1, y + 1, 1, h - 3, M);
  p.r(x + 1, y + h - 2, w - 2, 1, G);
  p.r(x + w - 2, y + 2, 1, h - 4, Z);
  p.d(x + 2, y + 3, K);
}

/** A round standing upright: nose, driving band, brass case and rim. */
function shell(p: Pen, x: number, tip: [string, string, string], band?: string): void {
  p.r(x + 1, 1, 2, 1, K);
  p.r(x, 2, 4, 1, K);
  p.r(x - 1, 3, 6, 12, K);
  p.r(x + 1, 2, 2, 1, tip[0]);
  p.r(x, 3, 4, 4, tip[1]);
  p.r(x, 3, 1, 4, tip[0]);
  p.r(x + 3, 3, 1, 4, tip[2]);
  if (band) p.r(x, 5, 4, 1, band);
  p.r(x, 7, 4, 1, BD);
  p.d(x, 7, B);
  p.r(x, 8, 4, 5, B);
  p.r(x, 8, 1, 5, BL);
  p.d(x + 1, 8, BH);
  p.r(x + 3, 8, 1, 5, BD);
  p.r(x, 13, 4, 1, BD);
}

/** Fill a shape given as [y, x0, x1] spans, with an ink rim one pixel out. */
function shape(p: Pen, spans: Array<[number, number, number]>, fill: string): void {
  for (const [y, x0, x1] of spans) p.r(x0 - 1, y - 1, x1 - x0 + 3, 3, K);
  for (const [y, x0, x1] of spans) p.r(x0, y, x1 - x0 + 1, 1, fill);
}

// --------------------------------------------------------------- parts ---

const PART_ART: Record<PartId, (p: Pen) => void> = {
  gun_57: (p) => {
    breech(p, 1, 4, 6, 8);
    tubes(p, [
      [7, 7, 7, [L, M]],
      [9, 6, 2, [H, L, M, Z]],
      [13, 6, 2, [H, L, M, Z]],
    ]);
    p.d(14, 7, K);
    p.d(14, 8, K);
  },
  gun_40: (p) => {
    breech(p, 1, 6, 5, 7);
    tubes(p, [
      [6, 9, 8, [L]],
      [13, 8, 2, [H, M, Z]],
    ]);
    p.d(14, 9, K);
    p.ch(2, 1, 5, 6, K);
    p.r(3, 2, 3, 4, B);
    p.r(3, 2, 1, 4, BL);
    p.r(3, 2, 3, 1, BH);
    p.r(5, 3, 1, 3, BD);
    for (let x = 8; x <= 12; x += 2) p.d(x, 9, H);
  },
  gun_60_rail: (p) => {
    breech(p, 0, 4, 5, 8);
    p.r(4, 5, 12, 6, K);
    p.r(5, 6, 10, 1, H);
    p.r(5, 9, 10, 1, M);
    p.r(5, 7, 10, 2, CD);
    for (let x = 5; x < 15; x += 2) {
      p.d(x, 7, C);
      p.d(x + 1, 8, C);
    }
    for (const x of [7, 10, 13]) {
      p.r(x, 4, 1, 8, K);
      p.d(x, 5, C);
      p.d(x, 10, C);
      p.d(x, 7, CL);
      p.d(x, 8, W);
    }
  },
  gun_105: (p) => {
    breech(p, 0, 3, 6, 10);
    tubes(p, [
      [6, 6, 6, [H, L, M, Z]],
      [8, 5, 2, [H, L, M, M, M, Z]],
      [12, 4, 3, [H, L, M, M, M, M, M, Z]],
    ]);
    p.r(6, 6, 1, 4, O);
    p.d(6, 6, OL);
    p.r(13, 4, 1, 2, K);
    p.r(13, 10, 1, 2, K);
    p.d(14, 7, K);
    p.d(14, 8, K);
  },
  gun_90: (p) => {
    breech(p, 0, 4, 6, 8);
    tubes(p, [
      [6, 6, 7, [H, L, Z]],
      [10, 5, 2, [H, L, M, M, Z]],
      [13, 5, 2, [H, L, M, M, Z]],
    ]);
    p.r(8, 6, 1, 3, R);
    p.d(8, 6, RL);
    p.d(14, 7, K);
  },
  gun_twin37: (p) => {
    breech(p, 1, 3, 5, 10);
    tubes(p, [
      [6, 5, 8, [L, M]],
      [6, 9, 8, [L, M]],
      [13, 4, 1, [H, L, M, Z]],
      [13, 8, 1, [H, L, M, Z]],
    ]);
    p.d(9, 5, H);
    p.d(9, 9, H);
  },
  gun_mortar120: (p) => {
    p.r(1, 12, 14, 3, K);
    p.r(2, 13, 12, 1, M);
    p.d(2, 13, L);
    p.r(11, 8, 1, 4, K);
    p.r(12, 9, 1, 3, K);
    p.d(11, 9, S);
    for (let i = 0; i <= 6; i++) p.r(2 + i, 7 - i, 4, 4, K);
    for (let i = 0; i <= 6; i++) {
      p.r(3 + i, 8 - i, 2, 2, M);
      p.d(3 + i, 8 - i, L);
      p.d(4 + i, 9 - i, Z);
    }
    p.r(4, 8, 2, 1, O);
    p.d(10, 1, H);
    p.d(10, 2, K);
    p.d(9, 2, L);
  },
  ammo_ap: (p) => {
    shell(p, 3, [H, L, M]);
    shell(p, 10, [H, L, M]);
  },
  ammo_he: (p) => {
    shell(p, 3, [OL, O, OD], Y);
    shell(p, 10, [OL, O, OD], Y);
  },
  ammo_tungsten: (p) => {
    shell(p, 3, [W, C, CD]);
    shell(p, 10, [W, C, CD]);
    p.d(5, 4, CL);
    p.d(12, 4, CL);
  },
  ammo_tracer: (p) => {
    shell(p, 3, [RL, R, RD]);
    shell(p, 10, [RL, R, RD]);
    p.d(4, 15, RL);
    p.d(11, 15, RL);
  },
  ammo_thermite: (p) => {
    shell(p, 4, [OL, O, OD], RD);
    p.r(10, 3, 5, 9, K);
    p.r(11, 7, 3, 4, O);
    p.r(11, 5, 2, 2, O);
    p.d(12, 4, Y);
    p.r(12, 8, 1, 3, Y);
    p.d(13, 6, OL);
    p.d(11, 10, OD);
  },
  armor_factory: (p) => {
    p.ch(2, 3, 12, 10, K);
    p.r(3, 4, 10, 8, M);
    p.r(3, 4, 10, 1, L);
    p.r(3, 5, 1, 6, L);
    p.r(3, 11, 10, 1, Z);
    p.r(12, 5, 1, 6, S);
    for (const [x, y] of [[5, 6], [10, 6], [5, 9], [10, 9]] as const) {
      p.d(x, y, G);
      p.d(x - 1, y - 1, H);
    }
  },
  armor_mesh: (p) => {
    p.ch(1, 2, 14, 12, K);
    p.r(2, 3, 12, 10, G);
    for (let x = 2; x < 14; x += 3) p.r(x, 3, 1, 10, M);
    for (let y = 3; y < 13; y += 3) p.r(2, y, 12, 1, L);
    for (let x = 2; x < 14; x += 3) for (let y = 3; y < 13; y += 3) p.d(x, y, H);
    p.r(2, 12, 12, 1, Z);
  },
  armor_plates: (p) => {
    p.ch(5, 1, 10, 9, K);
    p.r(6, 2, 8, 7, S);
    p.r(6, 2, 8, 1, M);
    p.ch(1, 5, 11, 10, K);
    p.r(2, 6, 9, 8, M);
    p.r(2, 6, 9, 1, H);
    p.r(2, 7, 1, 6, L);
    p.r(2, 13, 9, 1, Z);
    p.r(10, 7, 1, 6, S);
    for (const [x, y] of [[4, 8], [8, 8], [4, 11], [8, 11]] as const) p.d(x, y, G);
    p.d(12, 3, G);
  },
  armor_era: (p) => {
    p.ch(0, 1, 16, 14, K);
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) {
        const x = 1 + i * 5;
        const y = 2 + j * 4;
        p.r(x, y, 4, 3, E);
        p.r(x, y, 4, 1, EL);
        p.r(x + 3, y + 1, 1, 2, ED);
        p.d(x + 1, y + 1, (i + j) % 2 === 0 ? R : ED);
      }
    }
  },
  armor_composite: (p) => {
    p.ch(1, 2, 14, 12, K);
    const rows = [H, L, M, M, "#e7e5e4", "#d6d3d1", "#a8a29e", S, S, G];
    rows.forEach((c, i) => p.r(2, 3 + i, 12, 1, c));
    p.r(13, 3, 1, 10, Z);
    p.d(13, 2, K);
    p.d(12, 3, K);
    p.d(13, 3, K);
    p.d(13, 4, K);
    p.d(3, 7, W);
  },
  drive_diesel: (p) => {
    for (const x of [2, 6, 10]) {
      p.ch(x, 2, 4, 4, K);
      p.r(x + 1, 3, 2, 2, L);
      p.d(x + 1, 3, H);
    }
    p.ch(1, 5, 13, 9, K);
    p.r(2, 6, 11, 7, S);
    p.r(2, 6, 11, 1, M);
    p.r(2, 12, 11, 1, G);
    for (let y = 8; y < 12; y += 2) p.r(3, y, 9, 1, Z);
    p.r(13, 7, 3, 3, K);
    p.r(14, 8, 2, 1, M);
    p.d(4, 7, H);
  },
  drive_turbodiesel: (p) => {
    for (const x of [1, 5]) {
      p.ch(x, 3, 4, 4, K);
      p.r(x + 1, 4, 2, 2, L);
    }
    p.ch(0, 6, 11, 8, K);
    p.r(1, 7, 9, 6, S);
    p.r(1, 7, 9, 1, M);
    p.r(1, 12, 9, 1, G);
    p.r(2, 9, 7, 1, Z);
    p.disc(11.5, 5.5, 4, K);
    p.disc(11.5, 5.5, 3, O);
    p.disc(11, 5, 1.6, OL);
    p.d(11, 5, K);
    p.d(12, 6, OD);
    p.r(10, 9, 2, 3, K);
    p.d(10, 10, M);
  },
  drive_turbine: (p) => {
    p.disc(7.5, 7.5, 7.4, K);
    p.disc(7.5, 7.5, 6.2, Z);
    for (let y = 1; y < 15; y++) {
      for (let x = 1; x < 15; x++) {
        const dx = x - 7.5;
        const dy = y - 7.5;
        const r = Math.hypot(dx, dy);
        if (r > 6.2 || r < 2.2) continue;
        const a = (Math.atan2(dy, dx) + Math.PI) / (Math.PI * 2);
        const blade = Math.floor(a * 10 + r * 0.35) % 2 === 0;
        if (blade) p.d(x, y, r < 4 ? L : M);
      }
    }
    p.disc(7.5, 7.5, 2.1, K);
    p.r(7, 7, 2, 2, C);
    p.d(7, 7, CL);
    p.r(2, 4, 1, 2, H);
    p.r(3, 3, 1, 1, H);
  },
  elec_radar: (p) => {
    // Dish seen from the side, open to the sky, feed horn above it.
    shape(p, [[3, 1, 14], [4, 2, 13], [5, 3, 12], [6, 5, 10]], M);
    p.r(1, 3, 14, 1, H);
    p.r(2, 4, 12, 1, L);
    p.r(5, 6, 6, 1, S);
    p.r(1, 3, 2, 1, W);
    p.r(7, 0, 2, 3, K);
    p.d(7, 1, C);
    p.d(8, 1, CL);
    p.r(6, 7, 4, 5, K);
    p.r(7, 7, 2, 4, M);
    p.d(7, 8, L);
    p.ch(3, 11, 10, 4, K);
    p.r(4, 12, 8, 2, S);
    p.r(4, 12, 8, 1, L);
    p.d(13, 1, C);
    p.d(14, 0, CD);
  },
  elec_shield: (p) => {
    const spans: Array<[number, number, number]> = [
      [2, 3, 12], [3, 3, 12], [4, 3, 12], [5, 3, 12], [6, 3, 12], [7, 3, 12],
      [8, 4, 11], [9, 4, 11], [10, 5, 10], [11, 6, 9], [12, 7, 8],
    ];
    shape(p, spans, T);
    p.r(4, 3, 1, 5, TL);
    p.r(4, 3, 7, 1, TL);
    p.r(11, 4, 1, 4, TD);
    p.r(10, 8, 1, 2, TD);
    p.r(9, 10, 1, 1, TD);
    p.r(7, 4, 2, 6, W);
    p.r(5, 6, 6, 2, W);
  },
  elec_injector: (p) => {
    p.r(6, 0, 4, 2, K);
    p.r(7, 0, 2, 1, Y);
    p.r(7, 1, 2, 2, K);
    p.r(5, 2, 6, 2, K);
    p.r(6, 2, 4, 1, M);
    p.ch(4, 3, 8, 12, K);
    p.r(5, 4, 6, 10, C);
    p.r(5, 4, 1, 10, CL);
    p.r(10, 5, 1, 9, CD);
    p.r(5, 8, 6, 2, W);
    p.r(6, 8, 1, 2, Y);
    p.r(8, 8, 1, 2, Y);
    p.r(5, 13, 6, 1, CD);
  },
  elec_repair: (p) => {
    for (let i = 0; i <= 7; i++) p.r(2 + i, 11 - i, 3, 3, K);
    for (let i = 0; i <= 7; i++) {
      p.d(3 + i, 12 - i, L);
      p.d(4 + i, 12 - i, M);
    }
    p.ch(9, 1, 6, 6, K);
    p.r(10, 2, 4, 4, L);
    p.r(11, 1, 2, 3, K);
    p.d(10, 2, H);
    p.ch(1, 1, 7, 7, K);
    p.r(3, 2, 3, 5, GR);
    p.r(2, 3, 5, 3, GR);
    p.r(4, 2, 1, 5, GL);
    p.r(2, 4, 5, 1, GL);
    p.d(4, 4, W);
  },
  elec_jammer: (p) => {
    p.r(3, 0, 2, 7, K);
    p.r(3, 1, 1, 5, L);
    p.d(3, 0, V);
    p.ch(1, 6, 11, 9, K);
    p.r(2, 7, 9, 7, S);
    p.r(2, 7, 9, 1, M);
    p.r(2, 13, 9, 1, G);
    p.r(3, 9, 7, 3, K);
    p.r(4, 10, 1, 1, V);
    p.r(5, 9, 1, 1, V);
    p.r(6, 10, 1, 1, V);
    p.r(7, 11, 1, 1, V);
    p.r(8, 10, 1, 1, V);
    p.r(12, 3, 1, 3, VD);
    p.r(13, 2, 1, 5, V);
    p.r(15, 1, 1, 7, VL);
  },
  elec_link: (p) => {
    p.r(7, 3, 2, 10, K);
    p.r(7, 4, 1, 8, L);
    p.r(6, 1, 4, 3, K);
    p.r(7, 2, 2, 1, C);
    p.d(7, 2, CL);
    p.ch(3, 12, 10, 4, K);
    p.r(4, 13, 8, 2, S);
    p.r(4, 13, 8, 1, L);
    for (const side of [-1, 1]) {
      const x1 = side < 0 ? 4 : 11;
      const x2 = side < 0 ? 1 : 14;
      p.r(x1, 1, 1, 5, C);
      p.r(x2, 0, 1, 7, CD);
      p.d(x1, 1, CL);
    }
  },
};

const FRAME_LOOK: Record<FrameId, { hull: HullVariant; turret: TurretVariant; node: boolean }> = {
  field: { hull: "std", turret: "std", node: false },
  ram: { hull: "reactive", turret: "howitzer", node: false },
  node: { hull: "std", turret: "std", node: true },
  shade: { hull: "lightweight", turret: "std", node: false },
  fortress: { hull: "reactive", turret: "howitzer", node: true },
  wraith: { hull: "lightweight", turret: "rail", node: true },
  charge: { hull: "std", turret: "twin", node: false },
};

/** Records the tank art's fillRect calls instead of painting them. */
function recordTank(accent: string, frame: FrameId): PixelArt {
  const rects: PixelRect[] = [];
  const recorder = {
    fillStyle: "#000000" as string,
    fillRect(x: number, y: number, w: number, h: number) {
      rects.push([x, y, w, h, this.fillStyle]);
    },
    clearRect() {},
  };
  const ctx = recorder as unknown as CanvasRenderingContext2D;
  const palette = {
    bodyDark: mix(accent, K, 0.55),
    bodyMid: mix(accent, K, 0.25),
    bodyLight: mix(accent, "#ffffff", 0.35),
    turretTop: mix(accent, K, 0.1),
    accent: mix(accent, "#ffffff", 0.7),
    treadDark: "#18181b",
    treadLink: "#52525b",
  };
  const look = FRAME_LOOK[frame];
  drawTankHull(ctx, 10, 8, palette, look.hull, 0, false);
  drawTankTurret(ctx, 10, 8, palette, look.turret, "plain", "none", false, look.hull === "reactive", look.node);
  return { width: 26, height: 16, rects };
}

// ----------------------------------------------------------- power-ups ---

/** 6×6 masks, row strings, '#' filled: the crate badges and the HUD glyphs. */
const POWER_GLYPHS: Record<PowerUpType, string[]> = {
  overdrive: [".#..#.", ".#..#.", ".#..#.", ".#..#.", "######", "######"],
  piercer: ["..##..", ".####.", "######", "..##..", "..##..", "..##.."],
  repair: ["..##..", "..##..", "######", "######", "..##..", "..##.."],
  shield: ["######", "######", "######", ".####.", ".####.", "..##.."],
  artillery: ["..##..", ".####.", ".####.", ".####.", "######", "#.##.#"],
  turbo: ["#..#..", ".#..#.", "..#..#", "..#..#", ".#..#.", "#..#.."],
  aim_optics: [".####.", "#....#", "#.##.#", "#.##.#", "#....#", ".####."],
  enemy_tracker: ["##....", ".###..", ".#####", ".#####", ".###..", "##...."],
  emp: ["...##.", "..##..", ".####.", "..##..", ".##...", ".#...."],
};

export const POWER_ACCENTS: Record<PowerUpType, string> = {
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

const SLOT_GLYPHS: Record<SlotId, string[]> = {
  gun: ["......", "##....", "######", "######", "##....", "......"],
  ammo: ["..##..", ".####.", ".####.", ".####.", ".####.", "######"],
  armor: ["######", "#.##.#", "######", "######", "#.##.#", "######"],
  drive: ["..##..", ".####.", "##..##", "##..##", ".####.", "..##.."],
  elec: [".#..#.", "######", "##..##", "##..##", "######", ".#..#."],
};

function glyphCells(mask: string[]): Array<[number, number]> {
  const cells: Array<[number, number]> = [];
  mask.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) if (row[x] === "#") cells.push([x, y]);
  });
  return cells;
}

/** A mask at one pixel per cell, lit where nothing sits above it. */
function smallGlyph(p: Pen, mask: string[], ox: number, oy: number, color: string): void {
  const light = mix(color, "#ffffff", 0.55);
  const filled = (x: number, y: number) => mask[y]?.[x] === "#";
  for (const [x, y] of glyphCells(mask)) p.d(ox + x, oy + y, filled(x, y - 1) ? color : light);
}

/** A mask blown up two to one with an ink rim and a lit top: the HUD glyph. */
function bigGlyph(mask: string[], color: string): PixelArt {
  const p = new Pen();
  const light = mix(color, "#ffffff", 0.5);
  const dark = mix(color, K, 0.4);
  const cells = glyphCells(mask);
  const filled = (x: number, y: number) => mask[y]?.[x] === "#";
  for (const [x, y] of cells) p.r(2 + x * 2, 2 + y * 2, 4, 4, K);
  for (const [x, y] of cells) {
    p.r(3 + x * 2, 3 + y * 2, 2, 2, color);
    if (!filled(x, y - 1)) p.r(3 + x * 2, 3 + y * 2, 2, 1, light);
    if (!filled(x, y + 1)) p.r(3 + x * 2, 4 + y * 2, 2, 1, dark);
  }
  return p.art(16, 16);
}

// ------------------------------------------------------------- crates ---

/**
 * A steel supply crate, 14×14: inked casing, lit lid, brass corner guards and
 * a dark badge plate carrying the power-up's glyph in its accent.
 */
export function supplyCrateArt(type: PowerUpType): PixelArt {
  const p = new Pen();
  const accent = POWER_ACCENTS[type];
  p.ch(0, 0, 14, 14, K);
  p.r(1, 1, 12, 12, S);
  p.r(1, 1, 12, 1, L);
  p.r(1, 2, 1, 10, M);
  p.r(1, 12, 12, 1, G);
  p.r(12, 2, 1, 10, Z);
  for (const [x, y] of [[1, 1], [11, 1], [1, 11], [11, 11]] as const) {
    p.r(x, y, 2, 2, B);
    p.d(x, y, BL);
  }
  p.d(12, 12, BD);
  p.r(3, 3, 8, 8, K);
  p.r(4, 4, 6, 6, "#0d1118");
  smallGlyph(p, POWER_GLYPHS[type], 4, 4, accent);
  p.r(3, 0, 8, 1, mix(accent, K, 0.2));
  p.r(3, 13, 8, 1, mix(accent, K, 0.45));
  return p.art(14, 14);
}

/** Salvage from a wreck, 12×12: scorched steel, rust, an amber strap and the slot's glyph. */
export function partDropArt(slot: SlotId): PixelArt {
  const p = new Pen();
  p.ch(0, 0, 12, 12, K);
  p.r(1, 1, 10, 10, "#3f4650");
  p.r(1, 1, 10, 1, "#6b7280");
  p.r(1, 10, 10, 1, "#1f2329");
  p.r(10, 2, 1, 8, "#2b3038");
  p.d(2, 9, "#7c2d12");
  p.d(9, 2, "#7c2d12");
  p.d(8, 9, "#9a3412");
  p.r(0, 5, 1, 2, BL);
  p.r(11, 5, 1, 2, BD);
  p.r(5, 0, 2, 1, BL);
  p.r(5, 11, 2, 1, BD);
  smallGlyph(p, SLOT_GLYPHS[slot], 3, 3, BL);
  return p.art(12, 12);
}

// ---------------------------------------------------------- rendering ---

/** Paint recorded art onto a canvas at (ox, oy). */
export function paintPixelArt(ctx: CanvasRenderingContext2D, art: PixelArt, ox = 0, oy = 0): void {
  for (const [x, y, w, h, c] of art.rects) {
    ctx.fillStyle = c;
    ctx.fillRect(ox + x, oy + y, w, h);
  }
}

function toSvg(art: PixelArt, cls: string): string {
  const body = art.rects
    .map(([x, y, w, h, c]) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}"/>`)
    .join("");
  return `<svg viewBox="0 0 ${art.width} ${art.height}" class="${cls}" shape-rendering="crispEdges" aria-hidden="true">${body}</svg>`;
}

const svgCache = new Map<string, string>();

function cached(key: string, make: () => string): string {
  let hit = svgCache.get(key);
  if (!hit) {
    hit = make();
    svgCache.set(key, hit);
  }
  return hit;
}

/** A part's 16×16 pixel icon as SVG markup. */
export function partIconSvg(id: PartId): string {
  return cached(`part:${id}`, () => {
    const p = new Pen();
    PART_ART[id](p);
    return toSvg(p.art(16, 16), "ib-px ib-px-part");
  });
}

/** A frame as a small top-down tank in its accent, 26×16. */
export function frameIconSvg(id: FrameId, accentHex: string): string {
  return cached(`frame:${id}`, () => toSvg(recordTank(accentHex, id), "ib-px ib-px-frame"));
}

/** The HUD's power-up glyph, the crate badge drawn large. */
export function powerUpPixelSvg(type: PowerUpType): string {
  return cached(`pu:${type}`, () => toSvg(bigGlyph(POWER_GLYPHS[type], POWER_ACCENTS[type]), "ib-icon ib-px"));
}
