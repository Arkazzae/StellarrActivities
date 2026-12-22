/**
 * Procedural effect sprite art: the small rect-recipe drawings the old canvas
 * renderer painted with fillRect calls (trade caravans, emote bubbles, carried
 * resource bundles, gear glints, slash arcs, arrows, seagulls, target brackets
 * and HUD marks). Each recipe keeps the original grid proportions, snapped to
 * whole pixels, so the atlas can bake them once.
 *
 * Everything else animated — smoke, motes, embers, glows, rain, shadows — is a
 * flat quad: the renderer draws the bank's white texel tinted and scaled per
 * frame, so it needs no baked art here.
 */

import { defineRectSprite, defineSprite, type RectSpec, type SpriteDef } from "../atlas.ts";
import { shadeHex } from "../colors.ts";

/** 13×10 grid, origin (-6,-10) in caravan pixels (cp); bounce and flag excluded. */
export function caravanBodySprite(): SpriteDef {
  const rects: RectSpec[] = [
    { x: 1, y: 5, w: 8, h: 4, color: "#1b1410" }, // dark chassis outline
    { x: 1, y: 6, w: 7, h: 3, color: "#7c4a21" }, // wooden cart bed
    { x: 2, y: 4, w: 6, h: 3, color: "#f5eedc" }, // canvas merchant canopy
    { x: 2, y: 6, w: 6, h: 1, color: "#e7dec8" }, // canopy lower band
    { x: 6, y: 5, w: 2, h: 2, color: "#eab308" }, // gold cargo chest
    { x: 7, y: 5, w: 1, h: 1, color: "#fef08a" }, // chest gleam
    { x: 9, y: 6, w: 3, h: 2, color: "#5c4033" }, // pack mule body
    { x: 11, y: 6, w: 1, h: 2, color: "#3e2723" }, // mule head
    { x: 9, y: 8, w: 1, h: 2, color: "#3e2723" }, // mule fore leg
    { x: 11, y: 8, w: 1, h: 2, color: "#3e2723" }, // mule hind leg
    { x: 5, y: 1, w: 1, h: 3, color: "#1b1410" }, // pennant pole
  ];
  return defineRectSprite("fx_caravan_body", 13, 10, rects);
}

/** 13×4 grid, origin (-6,-3) in cp; wheels stay planted while the body bounces. */
export function caravanWheelsSprite(): SpriteDef {
  const rects: RectSpec[] = [
    { x: 2, y: 1, w: 2, h: 2, color: "#291d14" },
    { x: 6, y: 1, w: 2, h: 2, color: "#291d14" },
    { x: 3, y: 2, w: 1, h: 1, color: "#b08952" },
    { x: 7, y: 2, w: 1, h: 1, color: "#b08952" },
  ];
  return defineRectSprite("fx_caravan_wheels", 13, 4, rects);
}

const BUBBLE_BG: Record<string, string> = {
  settle_idea: "#fef9c3",
  birth: "#fef9c3",
  courtship: "#fce7f3",
  rest: "#e0f2fe",
};

const BUBBLE_ICONS: Record<string, RectSpec[]> = {
  // Golden idea bulb over a dark base.
  settle_idea: [
    { x: 2, y: 1, w: 2, h: 2, color: "#eab308" },
    { x: 2, y: 1, w: 1, h: 1, color: "#fef08a" },
    { x: 2, y: 3, w: 2, h: 1, color: "#b45309" },
  ],
  // Romantic pink heart.
  courtship: [
    { x: 1, y: 1, w: 1, h: 1, color: "#ec4899" },
    { x: 3, y: 1, w: 1, h: 1, color: "#ec4899" },
    { x: 2, y: 2, w: 2, h: 1, color: "#ec4899" },
    { x: 2, y: 3, w: 1, h: 1, color: "#ec4899" },
    { x: 2, y: 1, w: 1, h: 1, color: "#fbcfe8" },
  ],
  // Golden heart-star for a birth.
  birth: [
    { x: 1, y: 1, w: 1, h: 1, color: "#f59e0b" },
    { x: 3, y: 1, w: 1, h: 1, color: "#f59e0b" },
    { x: 2, y: 2, w: 2, h: 1, color: "#f59e0b" },
    { x: 2, y: 3, w: 1, h: 1, color: "#f59e0b" },
    { x: 2, y: 1, w: 1, h: 1, color: "#fef08a" },
  ],
  // Three chat dots.
  chat: [
    { x: 1, y: 2, w: 1, h: 1, color: "#475569" },
    { x: 2, y: 2, w: 1, h: 1, color: "#475569" },
    { x: 4, y: 2, w: 1, h: 1, color: "#475569" },
  ],
  // Gold trade coin.
  trade: [
    { x: 2, y: 1, w: 2, h: 2, color: "#eab308" },
    { x: 2, y: 1, w: 1, h: 1, color: "#fef08a" },
  ],
  // Cheer heart.
  cheer: [
    { x: 2, y: 1, w: 1, h: 1, color: "#f43f5e" },
    { x: 3, y: 1, w: 1, h: 1, color: "#f43f5e" },
    { x: 2, y: 2, w: 2, h: 1, color: "#f43f5e" },
    { x: 2, y: 3, w: 1, h: 1, color: "#f43f5e" },
  ],
  // Crossed training swords with a warm grip.
  spar: [
    { x: 2, y: 1, w: 3, h: 1, color: "#64748b" },
    { x: 2, y: 2, w: 3, h: 1, color: "#64748b" },
    { x: 3, y: 2, w: 1, h: 1, color: "#f97316" },
  ],
  // Shared meal plate.
  eat: [
    { x: 2, y: 1, w: 3, h: 2, color: "#d97706" },
    { x: 2, y: 1, w: 2, h: 1, color: "#fde047" },
  ],
  gift: [
    { x: 2, y: 1, w: 3, h: 2, color: "#d97706" },
    { x: 2, y: 1, w: 2, h: 1, color: "#fde047" },
  ],
  // Sleeping bed with a pillow.
  rest: [
    { x: 2, y: 1, w: 2, h: 1, color: "#0284c7" },
    { x: 2, y: 2, w: 1, h: 1, color: "#0284c7" },
    { x: 2, y: 3, w: 2, h: 1, color: "#0284c7" },
  ],
};

/**
 * The 7×6 emote bubble (grid origin (-3,-2) in ep pixels): dark frame, light
 * interior tinted per interaction kind and the pixel icon inside.
 */
export function emoteBubbleSprite(kind: string): SpriteDef {
  const key = `fx_bubble_${kind}`;
  const bg = BUBBLE_BG[kind] ?? "#fffdf5";
  const icons = BUBBLE_ICONS[kind] ?? BUBBLE_ICONS.chat!;
  const rects: RectSpec[] = [
    { x: 0, y: 0, w: 7, h: 5, color: "#1b1410" }, // speech frame outline
    { x: 2, y: 5, w: 2, h: 1, color: "#1b1410" }, // bottom tail
    { x: 1, y: 1, w: 5, h: 3, color: bg }, // interior card
    ...icons,
  ];
  return defineRectSprite(key, 7, 6, rects);
}

const BUNDLE_RECTS: Record<string, RectSpec[]> = {
  wood: [
    { x: 1, y: 1, w: 3, h: 2, color: "#8b5a2b" },
    { x: 3, y: 1, w: 1, h: 2, color: "#d4a373" },
    { x: 1, y: 2, w: 2, h: 1, color: "#654321" },
  ],
  stone: [
    { x: 1, y: 1, w: 3, h: 2, color: "#94a3b8" },
    { x: 1, y: 1, w: 2, h: 1, color: "#e2e8f0" },
    { x: 2, y: 2, w: 2, h: 1, color: "#64748b" },
  ],
  gold: [
    { x: 1, y: 1, w: 3, h: 2, color: "#eab308" },
    { x: 1, y: 1, w: 2, h: 1, color: "#fef08a" },
    { x: 2, y: 2, w: 2, h: 1, color: "#ca8a04" },
  ],
  food: [
    { x: 1, y: 2, w: 3, h: 1, color: "#ca8a04" },
    { x: 1, y: 1, w: 1, h: 1, color: "#ef4444" },
    { x: 2, y: 1, w: 2, h: 1, color: "#facc15" },
  ],
};

/** The 5×4 resource bundle carried by returning villagers (grid origin (-1,-1) in bp). */
export function carryBundleSprite(carryType: string): SpriteDef {
  const rects: RectSpec[] = [
    { x: 0, y: 0, w: 5, h: 4, color: "#1b1410" }, // crisp dark outline
    ...(BUNDLE_RECTS[carryType] ?? BUNDLE_RECTS.wood!),
  ];
  return defineRectSprite(`fx_bundle_${carryType}`, 5, 4, rects);
}

const PAULDRON_COLORS: Record<number, [string, string]> = {
  1: ["#d97706", "#fcd34d"],
  2: ["#e2e8f0", "#ffffff"],
  3: ["#fde047", "#7dd3fc"],
};

const BLADE_COLORS: Record<number, [string, string]> = {
  1: ["#b45309", "#fbbf24"],
  2: ["#cbd5e1", "#ffffff"],
  3: ["#38bdf8", "#e0f2fe"],
};

/** 3×3 shoulder pauldron glint (grid in gp pixels) by epoch armor tier. */
export function pauldronGlintSprite(tier: number): SpriteDef {
  const [primary, highlight] = PAULDRON_COLORS[Math.max(1, Math.min(3, tier))]!;
  return defineRectSprite(`fx_pauldron_${tier}`, 3, 3, [
    { x: 0, y: 0, w: 3, h: 3, color: "#1b1410" },
    { x: 0, y: 0, w: 2, h: 2, color: primary },
    { x: 0, y: 0, w: 1, h: 1, color: highlight },
  ]);
}

/** 2×4 weapon sheen (grid in gp pixels) by epoch weapon tier; tier 3 adds the radiant crossguard. */
export function bladeGlintSprite(tier: number): SpriteDef {
  const t = Math.max(1, Math.min(3, tier));
  const [outer, core] = BLADE_COLORS[t]!;
  const rects: RectSpec[] = [
    { x: 0, y: 0, w: 2, h: 3, color: "#1b1410" },
    { x: 0, y: 0, w: 1, h: 2, color: outer },
    { x: 0, y: 0, w: 1, h: 1, color: core },
  ];
  if (t >= 3) rects.push({ x: 0, y: 3, w: 2, h: 1, color: "#fde047" });
  return defineRectSprite(`fx_blade_${t}`, 2, t >= 3 ? 4 : 3, rects);
}

const ARC_COLORS: Record<string, [string, string]> = {
  steel: ["#cbd5e1", "#f8fafc"],
  beast: ["#ef4444", "#fca5a5"],
  fiery: ["#fef08a", "#fb923c"],
};

/** The 4×5 melee slash / claw swipe arc (grid in sPx pixels, anchor top-left). */
export function slashArcSprite(beast: boolean, fiery: boolean): SpriteDef {
  const kind = fiery ? "fiery" : beast ? "beast" : "steel";
  const [core, color] = ARC_COLORS[kind]!;
  return defineRectSprite(`fx_arc_${kind}`, 4, 5, [
    { x: 0, y: 0, w: 1, h: 1, color: core },
    { x: 1, y: 1, w: 1, h: 2, color: core },
    { x: 0, y: 3, w: 1, h: 1, color: core },
    { x: 1, y: 0, w: 1, h: 1, color },
    { x: 2, y: 2, w: 1, h: 1, color },
    { x: 1, y: 3, w: 1, h: 1, color },
  ]);
}

/** The 11×5 feathered arrow pointing along +x (grid origin (-5,-2) in px). */
export function arrowSprite(): SpriteDef {
  return defineRectSprite("fx_arrow", 11, 5, [
    { x: 1, y: 1, w: 6, h: 2, color: "#92400e" }, // shaft
    { x: 7, y: 1, w: 3, h: 2, color: "#e2e8f0" }, // steel head
    { x: 0, y: 0, w: 2, h: 4, color: "#ffffff" }, // feather fletching
  ]);
}

/** The 5×4 flapping seagull (grid origin (-2,-2) in birdPx). */
export function gullSprite(wingsUp: boolean): SpriteDef {
  const wingRow = wingsUp ? 1 : 3;
  const tipRow = wingsUp ? 0 : 3;
  return defineRectSprite(`fx_gull_${wingsUp ? "up" : "down"}`, 5, 4, [
    { x: 2, y: 2, w: 1, h: 1, color: "#ffffff" }, // body
    { x: 1, y: wingRow, w: 1, h: 1, color: "#ffffff" }, // left wing
    { x: 3, y: wingRow, w: 1, h: 1, color: "#ffffff" }, // right wing
    { x: 0, y: tipRow, w: 1, h: 1, color: "#cbd5e1" }, // left wingtip
    { x: 4, y: tipRow, w: 1, h: 1, color: "#cbd5e1" }, // right wingtip
  ]);
}

/** The 24×24 golden target brackets with the dark 1px border. */
export function bracketSprite(): SpriteDef {
  return defineRectSprite("fx_bracket", 24, 24, [
    { x: 0, y: 0, w: 10, h: 5, color: "#1b0f08" },
    { x: 0, y: 0, w: 5, h: 10, color: "#1b0f08" },
    { x: 14, y: 0, w: 10, h: 5, color: "#1b0f08" },
    { x: 19, y: 0, w: 5, h: 10, color: "#1b0f08" },
    { x: 0, y: 19, w: 10, h: 5, color: "#1b0f08" },
    { x: 0, y: 14, w: 5, h: 10, color: "#1b0f08" },
    { x: 14, y: 19, w: 10, h: 5, color: "#1b0f08" },
    { x: 19, y: 14, w: 5, h: 10, color: "#1b0f08" },
    { x: 1, y: 1, w: 8, h: 3, color: "#fde047" },
    { x: 1, y: 1, w: 3, h: 8, color: "#fde047" },
    { x: 15, y: 1, w: 8, h: 3, color: "#fde047" },
    { x: 20, y: 1, w: 3, h: 8, color: "#fde047" },
    { x: 1, y: 20, w: 8, h: 3, color: "#fde047" },
    { x: 1, y: 15, w: 3, h: 8, color: "#fde047" },
    { x: 15, y: 20, w: 8, h: 3, color: "#fde047" },
    { x: 20, y: 15, w: 3, h: 8, color: "#fde047" },
  ]);
}

/** The 5×5 favorite-unit star on its dark backing. */
export function favoriteStarSprite(): SpriteDef {
  return defineRectSprite("fx_star", 5, 5, [
    { x: 0, y: 2, w: 5, h: 1, color: "#180e06" },
    { x: 2, y: 0, w: 1, h: 5, color: "#180e06" },
    { x: 1, y: 2, w: 3, h: 1, color: "#fde047" },
    { x: 2, y: 1, w: 1, h: 3, color: "#fde047" },
  ]);
}

/** The 5×3 staggered veteran kill pips. */
export function veteranPipsSprite(): SpriteDef {
  return defineRectSprite("fx_veteran", 5, 3, [
    { x: 0, y: 2, w: 1, h: 1, color: "#fbbf24" },
    { x: 2, y: 1, w: 1, h: 1, color: "#fbbf24" },
    { x: 4, y: 2, w: 1, h: 1, color: "#fbbf24" },
  ]);
}

/** The 16×16 white glow disc, tinted and alpha-blended for firelight, glows and shadows. */
export function glowDiscSprite(): SpriteDef {
  const size = 16;
  const c = (size - 1) / 2;
  const r = size / 2 - 0.5;
  const rows: string[] = [];
  for (let y = 0; y < size; y++) {
    let row = "";
    for (let x = 0; x < size; x++) {
      const dx = x - c;
      const dy = y - c;
      row += dx * dx + dy * dy <= r * r ? "o" : ".";
    }
    rows.push(row);
  }
  return defineSprite("fx_glow_disc", rows, { o: "#ffffff" });
}

/** The 11×18 standard an army marches under, in its colour; the cloth waves in two frames. */
export function bannerSprite(color: string, frame: number): SpriteDef {
  const wave = frame & 1;
  return defineSprite(
    `fx_banner_${color}_${wave}`,
    [
      ".oo........",
      "oYYo.......",
      "oYYooooooo.",
      wave === 0 ? ".oPoLLLCCCo" : ".oPoLLCCCo.",
      wave === 0 ? ".oPoLCCCCo." : ".oPoLCCCCCo",
      wave === 0 ? ".oPoCCWCCCo" : ".oPoCWWCCo.",
      wave === 0 ? ".oPoCWWWCo." : ".oPoWWWWCCo",
      wave === 0 ? ".oPoCCWCCDo" : ".oPoCWWCDo.",
      wave === 0 ? ".oPoCCCDDo." : ".oPoCCCDDDo",
      wave === 0 ? ".oPoDDDooo." : ".oPoDDooo..",
      ".oPooooo...",
      ".oPo.......",
      ".oPo.......",
      ".oPo.......",
      ".oPo.......",
      ".oPo.......",
      ".oPo.......",
      "..o........",
    ],
    {
      o: "#18110c", Y: "#fde047", P: "#8a5a34", W: "#fdf6e3",
      L: shadeHex(color, 1.25), C: color, D: shadeHex(color, 0.7),
    },
  );
}

/** A 16×16 frame of poles and planks around a building going up, stretched to its size. */
export function scaffoldSprite(): SpriteDef {
  return defineSprite(
    "fx_scaffold",
    [
      "P..............P",
      "P..............P",
      "LLLLLLLLLLLLLLLL",
      "PddddddddddddddP",
      "P..........d...P",
      "P.........d....P",
      "P........d.....P",
      "P.......d......P",
      "LLLLLLLLLLLLLLLL",
      "PddddddddddddddP",
      "P...d..........P",
      "P....d.........P",
      "P.....d........P",
      "P......d.......P",
      "P.......d......P",
      "PP............PP",
    ],
    { P: "#7a4b2a", L: "#c48a54", d: "#5e3a1f" },
  );
}
