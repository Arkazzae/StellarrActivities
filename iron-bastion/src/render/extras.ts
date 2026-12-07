/**
 * Arena art assembly: the 16px texture atlas (terrain from chroma-keyed JPGs,
 * walls and props hand-drawn in propArt.ts) plus the small pieces the atlas
 * never contained — faction turret heads, hit-flash silhouettes, water animation
 * * frames, road markings, supply-crate pips, the soft
 * disc, exhaust flame and battle decals.
 */

import { FACTION_META, type PowerUpType } from "../game/types.ts";
import { loadPixelTextureAtlas, type PixelTextureAtlas } from "../game/textures.ts";
import type { SlotId } from "../game/parts.ts";
import { paintPixelArt, partDropArt, POWER_ACCENTS, supplyCrateArt, type PixelArt } from "../ui/partIcons.ts";
import { drawArtilleryBase, drawArtilleryHead, drawHqBunker, drawTurretBase, drawTurretHead, paintCanvas } from "./propArt.ts";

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
  artilleryBase: HTMLCanvasElement;
  artilleryBaseFlash: HTMLCanvasElement;
  artilleryHeads: Record<UnitFaction, HTMLCanvasElement>;
  artilleryHeadsFlash: Record<UnitFaction, HTMLCanvasElement>;
  poiPad: HTMLCanvasElement;
  fuelBarrel: HTMLCanvasElement;
  supplyCrates: Record<PowerUpType, HTMLCanvasElement>;
  /** Wreck salvage, one crate per workshop slot. */
  partDrops: Record<SlotId, HTMLCanvasElement>;
  decalTread: HTMLCanvasElement;
  decalScorch: HTMLCanvasElement;
  decalDebris: HTMLCanvasElement;
  dashFlame: HTMLCanvasElement;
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

/** Bake recorded pixel art (crates, salvage) into its own canvas. */
function bakePixelArt(art: PixelArt): HTMLCanvasElement {
  const c = makeCanvas(art.width, art.height);
  paintPixelArt(ctx2d(c), art);
  return c;
}

const POWER_UP_TYPES = Object.keys(POWER_ACCENTS) as PowerUpType[];
const SLOTS: SlotId[] = ["gun", "ammo", "armor", "drive", "elec"];

/**
 * Rotating twin-cannon head, baked facing +x with the turret centred at
 * (8, 8). `flash` whitens only the lit parts, exactly like the old renderer.
 */
function bakeTurretHead(faction: UnitFaction, flash: boolean): HTMLCanvasElement {
  return paintCanvas(16, (ctx) => drawTurretHead(ctx, FACTION_META[faction], flash));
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
  const artilleryHeads = {} as Record<UnitFaction, HTMLCanvasElement>;
  const artilleryHeadsFlash = {} as Record<UnitFaction, HTMLCanvasElement>;
  for (const faction of ["blue", "red", "green", "violet"] as const) {
    turretHeads[faction] = bakeTurretHead(faction, false);
    turretHeadsFlash[faction] = bakeTurretHead(faction, true);
    artilleryHeads[faction] = paintCanvas(24, (ctx) => drawArtilleryHead(ctx, FACTION_META[faction], false));
    artilleryHeadsFlash[faction] = paintCanvas(24, (ctx) => drawArtilleryHead(ctx, FACTION_META[faction], true));
  }
  const supplyCrates = {} as Record<PowerUpType, HTMLCanvasElement>;
  for (const type of POWER_UP_TYPES) supplyCrates[type] = bakePixelArt(supplyCrateArt(type));
  const partDrops = {} as Record<SlotId, HTMLCanvasElement>;
  for (const slot of SLOTS) partDrops[slot] = bakePixelArt(partDropArt(slot));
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
    hqBunkerFlash: paintCanvas(32, (ctx) => drawHqBunker(ctx, true)),
    turretBase: atlas.defenseTurret,
    turretBaseFlash: paintCanvas(16, (ctx) => drawTurretBase(ctx, true)),
    turretHeads,
    turretHeadsFlash,
    artilleryBase: paintCanvas(20, (ctx) => drawArtilleryBase(ctx, false)),
    artilleryBaseFlash: paintCanvas(20, (ctx) => drawArtilleryBase(ctx, true)),
    artilleryHeads,
    artilleryHeadsFlash,
    poiPad: atlas.poiPad,
    fuelBarrel: atlas.fuelBarrel,
    supplyCrates,
    partDrops,
    decalTread: decals.tread,
    decalScorch: decals.scorch,
    decalDebris: decals.debris,
    dashFlame: bakeDashFlame(),
    softDisc: bakeSoftDisc(),
  };
}
