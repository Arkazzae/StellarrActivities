/**
 * Arena art assembly: the AI-baked 16px texture atlas (chroma-keyed JPGs via
 * the game's own loader) plus the small vector pieces the JPGs never
 * contained — faction turret heads, hit-flash squares, water animation
 * frames, road markings, supply-crate pips, the spotlight cone, the soft
 * disc, exhaust flame and battle decals.
 */

import { FACTION_META, type PowerUpType } from "../game/types.ts";
import { loadPixelTextureAtlas, type PixelTextureAtlas } from "../game/textures.ts";

export type UnitFaction = "blue" | "red" | "green" | "violet";

export interface ArenaArt {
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

/** Load the baked atlas and dress it with the vector extras. */
export async function loadArenaArt(): Promise<ArenaArt> {
  const atlas = await loadPixelTextureAtlas();
  return bakeExtras(atlas);
}

/** A solid white square of the given size — the old full-area hit flash. */
function whiteSquare(size: number): HTMLCanvasElement {
  const c = makeCanvas(size, size);
  const ctx = ctx2d(c);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, size, size);
  return c;
}

/** Slide a 16px tile horizontally by `shift` px, wrapping, for shimmer. */
function shiftedFrame(tile: HTMLCanvasElement, shift: number): HTMLCanvasElement {
  const c = makeCanvas(tile.width, tile.height);
  const ctx = ctx2d(c);
  const s = ((shift % tile.width) + tile.width) % tile.width;
  ctx.drawImage(tile, -s, 0);
  ctx.drawImage(tile, tile.width - s, 0);
  return c;
}

/** The road texture with a worn centre-line dash baked in one direction. */
function roadMarking(road: HTMLCanvasElement, axis: "h" | "v"): HTMLCanvasElement {
  const c = makeCanvas(road.width, road.height);
  const ctx = ctx2d(c);
  ctx.drawImage(road, 0, 0);
  ctx.fillStyle = "#3b4354";
  if (axis === "h") ctx.fillRect(4, 7, 8, 2);
  else ctx.fillRect(7, 4, 2, 8);
  return c;
}

/** Supply crate art with the dark badge and the coloured type pip on top. */
function crateWithPip(crate: HTMLCanvasElement, type: PowerUpType): HTMLCanvasElement {
  const c = makeCanvas(12, 12);
  const ctx = ctx2d(c);
  ctx.drawImage(crate, 0, 0, 12, 12);
  ctx.fillStyle = "#090b0f";
  ctx.fillRect(3, 3, 6, 6);
  ctx.fillStyle = PICKUP_ACCENTS[type];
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

/** Pip glyphs exactly as the old crate badges drew them, in sprite space. */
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

/**
 * Rotating twin-cannon head, baked facing +x with the turret centred at
 * (8, 8). `flash` whitens only the lit parts, exactly like the old renderer.
 */
function bakeTurretHead(faction: UnitFaction, flash: boolean): HTMLCanvasElement {
  const c = makeCanvas(16, 16);
  const ctx = ctx2d(c);
  const meta = FACTION_META[faction];
  const light = flash ? "#ffffff" : meta.light;
  const core = flash ? "#ffffff" : meta.color;
  ctx.fillStyle = "#090b0f";
  ctx.fillRect(10, 5, 8, 6);
  ctx.fillStyle = light;
  ctx.fillRect(10, 6, 7, 1);
  ctx.fillRect(10, 9, 7, 1);
  ctx.fillStyle = "#090b0f";
  ctx.fillRect(5, 5, 6, 6);
  ctx.fillStyle = core;
  ctx.fillRect(6, 6, 4, 4);
  return c;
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

function bakeExtras(atlas: PixelTextureAtlas): ArenaArt {
  const turretHeads = {} as Record<UnitFaction, HTMLCanvasElement>;
  const turretHeadsFlash = {} as Record<UnitFaction, HTMLCanvasElement>;
  for (const faction of ["blue", "red", "green", "violet"] as const) {
    turretHeads[faction] = bakeTurretHead(faction, false);
    turretHeadsFlash[faction] = bakeTurretHead(faction, true);
  }
  const supplyCrates = {} as Record<PowerUpType, HTMLCanvasElement>;
  for (const type of Object.keys(PICKUP_GLYPHS) as PowerUpType[]) {
    supplyCrates[type] = crateWithPip(atlas.supplyCrate, type);
  }
  const decals = bakeDecals();
  return {
    ground: atlas.ground,
    road: atlas.road,
    roadMarkH: roadMarking(atlas.road, "h"),
    roadMarkV: roadMarking(atlas.road, "v"),
    brick: atlas.brick,
    brickDamaged: atlas.brickDamaged,
    steel: atlas.steel,
    water: [0, 1, 2, 3].map((frame) => shiftedFrame(atlas.water, frame * 4)),
    forest: atlas.forest,
    hqBunker: atlas.hqBunker,
    hqBunkerFlash: whiteSquare(32),
    turretBase: atlas.defenseTurret,
    turretBaseFlash: whiteSquare(12),
    turretHeads,
    turretHeadsFlash,
    poiPad: atlas.poiPad,
    fuelBarrel: atlas.fuelBarrel,
    supplyCrates,
    decalTread: decals.tread,
    decalScorch: decals.scorch,
    decalDebris: decals.debris,
    dashFlame: bakeDashFlame(),
    cone: bakeCone(),
    softDisc: bakeSoftDisc(),
  };
}
