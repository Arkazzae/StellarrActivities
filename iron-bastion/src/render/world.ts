/**
 * The Zorza world pass: one frame of the arena assembled from GPU sprites.
 *
 * Terrain, walls, canopies, fog, bases, turrets, props, tanks, projectiles
 * and every particle ride the scene as textured quads; the vector flourishes
 * (arcs, rings, dashes, text) live on the overlay canvas instead, so this
 * pass never rasterises anything per frame — it only writes transforms.
 */

import type { Engine2D, Scene2D, SpriteOptions2D } from "zorzajs/2d";

import type { GameEngine } from "../game/engine.ts";
import { hullLookFor } from "../game/parts.ts";
import type { RenderParticleSystem } from "../game/vfx.ts";
import {
  ALL_FACTIONS,
  FACTION_META,
  TILE_SIZE,
  TileType,
  VIEW_HEIGHT,
  VIEW_WIDTH,
} from "../game/types.ts";
import type { EnemyArchetype, Faction, TankPaintId, UnitTank } from "../game/types.ts";
import { linearRgb, WHITE, type LinearRgba } from "./colors.ts";
import type { ArenaArt, UnitFaction } from "./extras.ts";
import {
  FACTION_UNIT_PALETTES,
  PLAYER_PAINT_PALETTES,
  type TankPalette,
} from "../game/textures.ts";
import {
  createWhiteTexture,
  tintOf,
  uploadCanvas,
  type StaticTexture,
  TankSpriteCache,
} from "./sprites.ts";
import type { BarrelGlow, HullVariant, TurretEmblem, TurretVariant } from "./tankArt.ts";

/** Stable sprite-cache ids for every palette in the game. */
function paletteId(paint: TankPaintId): string {
  return `p:${paint}`;
}

function factionPaletteId(faction: UnitFaction, archetype: EnemyArchetype): string {
  return `f:${faction}:${archetype}`;
}

/** Draw order: higher layers land on top, insertion order breaks ties. */
export const LAYER = {
  ground: 0,
  pad: 1,
  decal: 2,
  wall: 3,
  base: 4,
  turret: 5,
  prop: 6,
  tank: 7,
  projectile: 8,
  particle: 9,
  canopy: 10,
  fog: 11,
} as const;

const FOG_COLOR = linearRgb("#070a11");
const FOG_DOT = linearRgb("#1e293b", 0.3);
const SHADOW = linearRgb("#000000");
const BACKGROUND = linearRgb("#07090d");
const WATER_EDGE = linearRgb("#040c14", 0.45);
const BRICK_LIP = linearRgb("#ffe0c2", 0.14);
const PART_DROP_BODY = linearRgb("#3f4650");
const PART_DROP_EDGE = linearRgb("#fbbf24");
const FIRE_CORE = linearRgb("#fde047", 0.9);
const FIRE_EDGE = linearRgb("#f97316", 0.85);

function withAlpha(base: LinearRgba, alpha: number): LinearRgba {
  return { r: base.r, g: base.g, b: base.b, a: base.a * alpha };
}

export class ZorzaWorld {
  readonly camera;
  readonly scene: Scene2D;
  private readonly tex = new Map<string, StaticTexture>();
  private readonly white: StaticTexture;
  private readonly tankCache: TankSpriteCache;
  private readonly handles: number[] = [];

  constructor(engine: Engine2D, art: ArenaArt) {
    this.camera = engine.createCamera({ pixelSnap: true });
    this.scene = engine.createScene({
      spriteCapacity: 8192,
      lineCapacity: 1024,
      clearColor: [BACKGROUND.r, BACKGROUND.g, BACKGROUND.b],
    });
    this.white = createWhiteTexture(engine);

    const put = (key: string, canvas: HTMLCanvasElement) => {
      this.tex.set(key, uploadCanvas(engine, canvas));
    };
    put("ground", art.ground);
    put("road", art.road);
    put("roadH", art.roadMarkH);
    put("roadV", art.roadMarkV);
    put("brick", art.brick);
    put("brickDamaged", art.brickDamaged);
    put("steel", art.steel);
    art.water.forEach((frame, i) => put(`water${i}`, frame));
    put("forest", art.forest);
    put("hqBunker", art.hqBunker);
    put("hqBunkerFlash", art.hqBunkerFlash);
    put("turretBase", art.turretBase);
    put("turretBaseFlash", art.turretBaseFlash);
    for (const faction of Object.keys(art.turretHeads) as UnitFaction[]) {
      put(`head:${faction}`, art.turretHeads[faction]);
      put(`headFlash:${faction}`, art.turretHeadsFlash[faction]);
    }
    put("poiPad", art.poiPad);
    put("fuelBarrel", art.fuelBarrel);
    for (const [type, canvas] of Object.entries(art.supplyCrates)) {
      put(`crate:${type}`, canvas);
    }
    put("decalTread", art.decalTread);
    put("decalScorch", art.decalScorch);
    put("decalDebris", art.decalDebris);
    put("dashFlame", art.dashFlame);
    put("softDisc", art.softDisc);

    this.tankCache = new TankSpriteCache(engine);
  }

  /** Reset the scene for a fresh frame; every handle from last frame dies. */
  beginFrame(): void {
    for (const handle of this.handles) this.scene.remove(handle);
    this.handles.length = 0;
  }

  private spr(options: SpriteOptions2D & { layer: number }): number {
    const handle = this.scene.addSprite(options);
    this.handles.push(handle);
    return handle;
  }

  /** A tinted quad of the white texture, centred on (x, y). */
  private quad(
    layer: number,
    color: LinearRgba,
    x: number,
    y: number,
    w: number,
    h: number,
    angle = 0,
  ): void {
    this.spr({
      texture: this.white.texture,
      x,
      y,
      width: w,
      height: h,
      angle,
      pivotX: 0.5,
      pivotY: 0.5,
      tint: tintOf(color),
      layer,
    });
  }

  private sprite(key: string, layer: number, x: number, y: number, alpha = 1, angle = 0): void {
    const entry = this.tex.get(key);
    if (!entry) return;
    this.spr({
      texture: entry.texture,
      x,
      y,
      width: entry.width,
      height: entry.height,
      angle,
      pivotX: 0.5,
      pivotY: 0.5,
      tint: alpha >= 1 ? undefined : tintOf({ ...WHITE, a: alpha }),
      layer,
    });
  }

  private line(
    layer: number,
    color: LinearRgba,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    width = 1,
  ): void {
    const handle = this.scene.addLine({
      x0,
      y0,
      x1,
      y1,
      width,
      color: tintOf(color),
      layer,
    });
    this.handles.push(handle);
  }

  // ------------------------------------------------------------- frame ---

  frame(engine: GameEngine, vfx: RenderParticleSystem, camX: number, camY: number): void {
    const minCol = Math.max(0, Math.floor(camX / TILE_SIZE) - 1);
    const maxCol = Math.min(engine.gridCols - 1, Math.ceil((camX + VIEW_WIDTH) / TILE_SIZE) + 1);
    const minRow = Math.max(0, Math.floor(camY / TILE_SIZE) - 1);
    const maxRow = Math.min(engine.gridRows - 1, Math.ceil((camY + VIEW_HEIGHT) / TILE_SIZE) + 1);

    this.drawFloorAndWater(engine, minCol, maxCol, minRow, maxRow);
    this.drawPois(engine);
    this.drawDecals(engine, camX, camY);
    this.drawWalls(engine, minCol, maxCol, minRow, maxRow);
    for (const f of ALL_FACTIONS) this.drawFactionBase(engine, f);
    this.drawBaseTurrets(engine);
    this.drawBarrels(engine);
    this.drawPickups(engine);
    this.drawPartDrops(engine);
    this.drawUnits(engine);
    this.drawPlayer(engine);
    this.drawProjectiles(engine);
    this.drawParticles(engine, vfx);
    this.drawForestCanopy(engine, minCol, maxCol, minRow, maxRow);
    this.drawFogOfWar(engine, minCol, maxCol, minRow, maxRow);
  }

  // ------------------------------------------------------------ terrain ---

  private drawFloorAndWater(
    engine: GameEngine,
    minCol: number,
    maxCol: number,
    minRow: number,
    maxRow: number,
  ): void {
    const waterFrame = `water${Math.floor(engine.simTime * 6) % 4}`;
    for (let r = minRow; r <= maxRow; r++) {
      for (let c = minCol; c <= maxCol; c++) {
        if (engine.getFogOpacity(c, r) >= 0.935) continue;
        const cell = engine.getTile(c, r);
        if (!cell) continue;
        const x = c * TILE_SIZE + TILE_SIZE / 2;
        const y = r * TILE_SIZE + TILE_SIZE / 2;
        if (cell.type === TileType.Water) {
          this.sprite(waterFrame, LAYER.ground, x, y);
          // Waterline shade along the top and left edges, as the old pass.
          this.quad(LAYER.ground, WATER_EDGE, x, r * TILE_SIZE + 0.5, TILE_SIZE, 1);
          this.quad(LAYER.ground, WATER_EDGE, c * TILE_SIZE + 0.5, y, 1, TILE_SIZE);
        } else if (cell.type === TileType.Road) {
          const isCenterRow = r === 5 || r === 13 || r === 21 || r === 28 || r === 36;
          const isCenterCol = c === 5 || c === 17 || c === 28 || c === 38 || c === 50;
          let key = "road";
          if (isCenterRow && !isCenterCol && c % 2 === 0) key = "roadH";
          else if (isCenterCol && !isCenterRow && r % 2 === 0) key = "roadV";
          this.sprite(key, LAYER.ground, x, y);
        } else {
          this.sprite("ground", LAYER.ground, x, y);
        }
      }
    }
  }

  private drawWalls(
    engine: GameEngine,
    minCol: number,
    maxCol: number,
    minRow: number,
    maxRow: number,
  ): void {
    for (let r = minRow; r <= maxRow; r++) {
      for (let c = minCol; c <= maxCol; c++) {
        if (engine.getFogOpacity(c, r) >= 0.935) continue;
        const cell = engine.getTile(c, r);
        if (!cell) continue;
        const x = c * TILE_SIZE;
        const y = r * TILE_SIZE;
        if (cell.type === TileType.Brick) {
          this.quad(LAYER.wall, withAlpha(SHADOW, 0.42), x + 9, y + 10, TILE_SIZE, TILE_SIZE);
          this.sprite(cell.hp < cell.maxHp ? "brickDamaged" : "brick", LAYER.wall, x + 8, y + 8);
          // Sunlit lip along the top edge of every brick course.
          this.quad(LAYER.wall, BRICK_LIP, x + 8, y + 0.5, TILE_SIZE, 1);
        } else if (cell.type === TileType.Steel) {
          this.quad(LAYER.wall, withAlpha(SHADOW, 0.48), x + 9, y + 10, TILE_SIZE, TILE_SIZE);
          this.sprite("steel", LAYER.wall, x + 8, y + 8);
        }
      }
    }
  }

  private drawForestCanopy(
    engine: GameEngine,
    minCol: number,
    maxCol: number,
    minRow: number,
    maxRow: number,
  ): void {
    const pCol = Math.floor(engine.player.x / TILE_SIZE);
    const pRow = Math.floor(engine.player.y / TILE_SIZE);
    const burning = new Map<number, number>();
    for (const b of engine.burningTiles) burning.set(b.row * engine.gridCols + b.col, b.timer);
    const flicker = Math.floor(engine.simTime * 12);
    for (let r = minRow; r <= maxRow; r++) {
      for (let c = minCol; c <= maxCol; c++) {
        if (engine.getFogOpacity(c, r) >= 0.92) continue;
        const cell = engine.getTile(c, r);
        if (!cell || cell.type !== TileType.Forest) continue;
        const playerNear = Math.abs(c - pCol) <= 1 && Math.abs(r - pRow) <= 1;
        const cx = c * TILE_SIZE + TILE_SIZE / 2;
        const cy = r * TILE_SIZE + TILE_SIZE / 2;
        const burnLeft = burning.get(r * engine.gridCols + c);
        if (burnLeft === undefined) {
          this.sprite("forest", LAYER.canopy, cx, cy, playerNear ? 0.45 : 0.94);
          continue;
        }
        // Thermite fire: the canopy thins as it burns and flames lick through it.
        this.sprite("forest", LAYER.canopy, cx, cy, Math.max(0.15, Math.min(0.8, burnLeft / 6)));
        for (let k = 0; k < 4; k++) {
          const seed = (c * 7 + r * 13 + k * 5 + flicker) % 11;
          const fx = cx - 5 + ((seed * 3) % 10);
          const fy = cy - 4 + ((seed * 5) % 9);
          this.quad(LAYER.canopy, seed % 3 === 0 ? FIRE_CORE : FIRE_EDGE, fx, fy, 2, 3);
        }
      }
    }
  }

  private drawFogOfWar(
    engine: GameEngine,
    minCol: number,
    maxCol: number,
    minRow: number,
    maxRow: number,
  ): void {
    for (let r = minRow; r <= maxRow; r++) {
      for (let c = minCol; c <= maxCol; c++) {
        const alpha = engine.getFogOpacity(c, r);
        if (alpha <= 0.02) continue;
        const x = c * TILE_SIZE + TILE_SIZE / 2;
        const y = r * TILE_SIZE + TILE_SIZE / 2;
        if (alpha >= 0.92) {
          this.quad(LAYER.fog, FOG_COLOR, x, y, TILE_SIZE, TILE_SIZE);
          if ((c + r) % 2 === 0) {
            this.quad(LAYER.fog, FOG_DOT, c * TILE_SIZE + 8, r * TILE_SIZE + 8, 2, 2);
          }
        } else {
          const bucket = Math.max(1, Math.min(31, Math.round(alpha * 32)));
          this.quad(LAYER.fog, withAlpha(FOG_COLOR, bucket / 32), x, y, TILE_SIZE, TILE_SIZE);
        }
      }
    }
  }

  // --------------------------------------------------------- structures ---

  private ownerColor(owner: string): LinearRgba {
    if (owner === "neutral") return linearRgb("#cbd5e1");
    return linearRgb(FACTION_META[owner as UnitFaction].color);
  }

  private drawPois(engine: GameEngine): void {
    for (const poi of engine.pois) {
      if (engine.getFogOpacity(poi.col, poi.row) >= 0.92) continue;
      const x = Math.round(poi.x);
      const y = Math.round(poi.y);
      const half = 24;
      const color = this.ownerColor(poi.owner);
      this.sprite("poiPad", LAYER.pad, x, y);
      this.quad(LAYER.pad, withAlpha(color, 0.18), x, y, half * 2, half * 2);

      // Corner brackets blink yellow while the point is contested.
      const blink = poi.contested && Math.floor(engine.simTime * 7) % 2 === 0;
      const bracket = blink ? linearRgb("#fde047") : color;
      const bLen = 6;
      this.quad(LAYER.pad, bracket, x - half + bLen / 2, y - half + 1, bLen, 2);
      this.quad(LAYER.pad, bracket, x - half + 1, y - half + bLen / 2, 2, bLen);
      this.quad(LAYER.pad, bracket, x + half - bLen / 2, y - half + 1, bLen, 2);
      this.quad(LAYER.pad, bracket, x + half - 1, y - half + bLen / 2, 2, bLen);
      this.quad(LAYER.pad, bracket, x - half + bLen / 2, y + half - 1, bLen, 2);
      this.quad(LAYER.pad, bracket, x - half + 1, y + half - bLen / 2, 2, bLen);
      this.quad(LAYER.pad, bracket, x + half - bLen / 2, y + half - 1, bLen, 2);
      this.quad(LAYER.pad, bracket, x + half - 1, y + half - bLen / 2, 2, bLen);

      // Home-faction link marker on the top-left corner.
      this.quad(LAYER.pad, linearRgb("#090b0f"), x - half + 6, y - half + 6, 6, 6);
      this.quad(
        LAYER.pad,
        linearRgb(FACTION_META[poi.homeFaction].color),
        x - half + 6,
        y - half + 6,
        4,
        4,
      );
    }
  }

  private drawDecals(engine: GameEngine, camX: number, camY: number): void {
    for (const d of engine.decals) {
      if (!d.active) continue;
      if (
        d.x < camX - 16 ||
        d.x > camX + VIEW_WIDTH + 16 ||
        d.y < camY - 16 ||
        d.y > camY + VIEW_HEIGHT + 16
      ) {
        continue;
      }
      const col = Math.floor(d.x / TILE_SIZE);
      const row = Math.floor(d.y / TILE_SIZE);
      if (engine.getFogOpacity(col, row) >= 0.92) continue;
      const key = d.kind === "tread" ? "decalTread" : d.kind === "scorch" ? "decalScorch" : "decalDebris";
      const entry = this.tex.get(key);
      if (!entry) continue;
      // Scorches scale with the blast; treads and debris stay 1:1.
      const scale = d.kind === "scorch" ? Math.max(3, Math.round(d.size * 0.45)) * 2 / 16 : 1;
      this.spr({
        texture: entry.texture,
        x: Math.round(d.x),
        y: Math.round(d.y),
        width: entry.width * scale,
        height: entry.height * scale,
        angle: d.angle,
        pivotX: 0.5,
        pivotY: 0.5,
        tint: tintOf({ ...WHITE, a: d.alpha }),
        layer: LAYER.decal,
      });
    }
  }

  private drawFactionBase(engine: GameEngine, faction: Faction): void {
    const base = engine.bases[faction];
    if (base.destroyed) return;
    if (
      base.faction !== "blue" &&
      engine.getFogOpacity(base.col, base.row) >= 0.92 &&
      engine.getFogOpacity(base.col + 1, base.row + 1) >= 0.92
    ) {
      return;
    }

    const x = base.col * TILE_SIZE;
    const y = base.row * TILE_SIZE;
    const meta = FACTION_META[base.faction];
    const flash = base.hitFlashTimer > 0;
    const metaColor = linearRgb(meta.color);
    const metaLight = linearRgb(meta.light);

    this.quad(LAYER.base, withAlpha(SHADOW, 0.55), x + 18, y + 19, 32, 32);
    this.sprite(flash ? "hqBunkerFlash" : "hqBunker", LAYER.base, x + 16, y + 16);

    // Faction corner beacons.
    this.quad(LAYER.base, metaColor, x + 3.5, y + 3.5, 3, 3);
    this.quad(LAYER.base, metaColor, x + 28.5, y + 3.5, 3, 3);
    this.quad(LAYER.base, metaColor, x + 3.5, y + 28.5, 3, 3);
    this.quad(LAYER.base, metaColor, x + 28.5, y + 28.5, 3, 3);

    // Command core pulse.
    const pulse = Math.floor(engine.simTime * 4) % 2 === 0;
    this.quad(LAYER.base, flash ? linearRgb("#ffffff") : pulse ? metaColor : metaLight, x + 16, y + 16, 8, 8);
    this.quad(LAYER.base, linearRgb("#fef08a"), x + 16, y + 16, 4, 4);

    // Spinning command radar bar.
    this.quad(
      LAYER.base,
      metaLight,
      x + 16,
      y + 16,
      14,
      2,
      engine.simTime * (base.faction === "blue" ? 1.8 : -2.2),
    );

    // Energy shield dome fill (the dashed rim rides the overlay).
    if (base.shielded) {
      const pingBoost = base.shieldPingTimer > 0 ? 0.32 : 0;
      const disc = this.tex.get("softDisc");
      if (disc) {
        this.spr({
          texture: disc.texture,
          x: x + 16,
          y: y + 16,
          width: 44,
          height: 44,
          pivotX: 0.5,
          pivotY: 0.5,
          tint: tintOf(linearRgb("#38bdf8", 0.08 + pingBoost * 0.5)),
          layer: LAYER.base,
        });
      }
    }

    // HP bar above the HQ.
    this.quad(LAYER.base, linearRgb("#090b0f"), x + 16, y - 4, 30, 4);
    const hpW = Math.round((base.hp / base.maxHp) * 28);
    if (hpW > 0) {
      this.quad(
        LAYER.base,
        base.shielded ? linearRgb("#7dd3fc") : metaColor,
        x + 2 + hpW / 2,
        y - 4,
        hpW,
        2,
      );
    }
  }

  private drawBaseTurrets(engine: GameEngine): void {
    for (const t of engine.turrets) {
      if (t.destroyed) continue;
      if (t.faction !== "blue" && engine.getFogOpacity(t.col, t.row) >= 0.9) continue;

      const x = Math.round(t.x);
      const y = Math.round(t.y);
      const meta = FACTION_META[t.faction];
      const flash = t.hitFlashTimer > 0;

      this.quad(LAYER.turret, withAlpha(SHADOW, 0.48), x + 0.5, y + 1.5, 15, 15);
      this.sprite(flash ? "turretBaseFlash" : "turretBase", LAYER.turret, x, y);

      // Rotating twin-cannon head, knocked back by recoil along its aim.
      const rec = Math.round(t.recoil);
      const hx = x - Math.cos(t.angle) * rec;
      const hy = y - Math.sin(t.angle) * rec;
      const headKey = flash ? `headFlash:${t.faction}` : `head:${t.faction}`;
      const head = this.tex.get(headKey);
      if (head) {
        this.spr({
          texture: head.texture,
          x: hx,
          y: hy,
          width: 16,
          height: 16,
          angle: t.angle,
          pivotX: 0.5,
          pivotY: 0.5,
          layer: LAYER.turret,
        });
      }

      if (t.hp < t.maxHp) {
        this.quad(LAYER.turret, linearRgb("#090b0f"), x, y - 8.5, 12, 3);
        const w = Math.round((t.hp / t.maxHp) * 10);
        if (w > 0) {
          this.quad(LAYER.turret, linearRgb(meta.color), x - 5 + w / 2, y - 8.5, w, 1);
        }
      }
    }
  }

  private drawBarrels(engine: GameEngine): void {
    for (const b of engine.barrels) {
      if (b.exploded) continue;
      if (engine.getFogOpacity(b.col, b.row) >= 0.92) continue;
      const x = Math.round(b.x);
      const y = Math.round(b.y);
      this.quad(LAYER.prop, withAlpha(SHADOW, 0.45), x + 1, y + 2, 10, 10);
      this.sprite("fuelBarrel", LAYER.prop, x, y);
    }
  }

  private drawPickups(engine: GameEngine): void {
    for (const item of engine.pickups) {
      if (!engine.isPointVisible(item.x, item.y)) continue;
      if (item.life < 3 && Math.floor(engine.simTime * 10) % 2 === 0) continue;

      const x = Math.round(item.x);
      const y = Math.round(item.y + Math.sin(item.bobPhase) * 1.5);
      const accent = linearRgb(PICKUP_ACCENTS[item.type]);

      this.quad(LAYER.prop, withAlpha(SHADOW, 0.45), x + 0.5, y + 1.5, 11, 11);
      // Thin accent outline around the crate (the old strokeRect).
      this.quad(LAYER.prop, accent, x, y - 6, 13, 1);
      this.quad(LAYER.prop, accent, x, y + 6, 13, 1);
      this.quad(LAYER.prop, accent, x - 6, y, 1, 13);
      this.quad(LAYER.prop, accent, x + 6, y, 1, 13);
      this.sprite(`crate:${item.type}`, LAYER.prop, x, y);
    }
  }

  /** Parts a wreck left behind: a steel crate with an amber frame. */
  private drawPartDrops(engine: GameEngine): void {
    for (const d of engine.partDrops) {
      if (!engine.isPointVisible(d.x, d.y)) continue;
      if (d.life < 4 && Math.floor(engine.simTime * 10) % 2 === 0) continue;
      const x = Math.round(d.x);
      const y = Math.round(d.y + Math.sin(d.bobPhase) * 1.5);
      this.quad(LAYER.prop, withAlpha(SHADOW, 0.45), x + 0.5, y + 1.5, 10, 10);
      this.quad(LAYER.prop, PART_DROP_BODY, x, y, 9, 9);
      this.quad(LAYER.prop, PART_DROP_EDGE, x, y - 5, 11, 1);
      this.quad(LAYER.prop, PART_DROP_EDGE, x, y + 5, 11, 1);
      this.quad(LAYER.prop, PART_DROP_EDGE, x - 5, y, 1, 11);
      this.quad(LAYER.prop, PART_DROP_EDGE, x + 5, y, 1, 11);
      // A cog: four teeth around a hub.
      this.quad(LAYER.prop, PART_DROP_EDGE, x, y, 3, 3);
      this.quad(LAYER.prop, PART_DROP_EDGE, x, y - 3, 1, 1);
      this.quad(LAYER.prop, PART_DROP_EDGE, x, y + 3, 1, 1);
      this.quad(LAYER.prop, PART_DROP_EDGE, x - 3, y, 1, 1);
      this.quad(LAYER.prop, PART_DROP_EDGE, x + 3, y, 1, 1);
    }
  }

  // -------------------------------------------------------------- tanks ---

  private unitAppearance(engine: GameEngine, u: UnitTank): {
    paletteKey: string;
    palette: TankPalette;
    hullVariant: HullVariant;
    turretVariant: TurretVariant;
  } {
    const palette = u.paint
      ? PLAYER_PAINT_PALETTES[u.paint]
      : FACTION_UNIT_PALETTES[u.faction][u.archetype];
    const paletteKey = u.paint ? paletteId(u.paint) : factionPaletteId(u.faction, u.archetype);
    if (u.crew) {
      // A human-driven tank shows the parts its crew mounted.
      const mods = engine.crewMods(u.crew);
      return { paletteKey, palette, hullVariant: hullLookFor(mods, false), turretVariant: mods.turret };
    }
    return {
      paletteKey,
      palette,
      hullVariant: u.archetype === "bruiser" ? "reactive" : "std",
      turretVariant:
        u.archetype === "vanguard" ? "twin" : u.archetype === "mortar" ? "mortar" : "std",
    };
  }

  private drawUnits(engine: GameEngine): void {
    for (const u of engine.units) {
      if (u.faction !== "blue" && !engine.isPointVisible(u.x, u.y)) continue;
      if (u.aiState === "ko" && u.koTimer <= 0) continue;
      const look = this.unitAppearance(engine, u);
      const alpha = u.aiState === "ko" ? Math.max(0.15, u.koTimer / 0.3) : 1;
      const flash = u.hitFlashTimer > 0;
      const treadPhase = Math.floor(u.treadDist * 0.7) % 3;

      const hull = this.tankCache.hull(look.paletteKey, look.palette, look.hullVariant, treadPhase, flash);
      this.spr({
        texture: hull.texture,
        region: hull.region,
        x: u.x,
        y: u.y,
        width: hull.width,
        height: hull.height,
        angle: u.hullAngle,
        pivotX: 0.5,
        pivotY: 0.5,
        tint: alpha >= 1 ? undefined : tintOf({ ...WHITE, a: alpha }),
        layer: LAYER.tank,
      });

      const rec = Math.round(u.recoil);
      const turret = this.tankCache.turret(
        look.paletteKey,
        look.palette,
        look.turretVariant,
        "plain",
        "none",
        look.hullVariant === "reactive",
        false,
        flash,
      );
      this.spr({
        texture: turret.texture,
        region: turret.region,
        x: u.x - Math.cos(u.turretAngle) * rec,
        y: u.y - Math.sin(u.turretAngle) * rec,
        width: turret.width,
        height: turret.height,
        angle: u.turretAngle,
        pivotX: 0.5,
        pivotY: 0.5,
        tint: alpha >= 1 ? undefined : tintOf({ ...WHITE, a: alpha }),
        layer: LAYER.tank,
      });

      // Allied command marker above friendly AI tanks.
      if (u.faction === "blue" && u.aiState !== "ko") {
        const ux = Math.round(u.x);
        const uy = Math.round(u.y - u.radius - 4);
        this.quad(LAYER.tank, linearRgb("#090b0f"), ux, uy + 0.5, 6, 3);
        this.quad(LAYER.tank, linearRgb("#38bdf8"), ux, uy + 0.5, 4, 1);
        this.quad(LAYER.tank, linearRgb("#38bdf8"), ux, uy - 0.5, 2, 1);
      }

      // Elite dropper pulse.
      if (u.isEliteDropper && u.aiState !== "ko") {
        const pulseOn = Math.floor(engine.simTime * 8) % 2 === 0;
        this.quad(
          LAYER.tank,
          linearRgb(pulseOn ? "#fde047" : "#f59e0b"),
          Math.round(u.x),
          Math.round(u.y),
          2,
          2,
        );
      }
    }
  }

  private drawPlayer(engine: GameEngine): void {
    const p = engine.player;
    if (p.hp <= 0 || p.respawnTimer > 0) return;
    const mods = engine.playerMods;
    const palette = PLAYER_PAINT_PALETTES[p.customization.paint] ?? PLAYER_PAINT_PALETTES.desert;
    const key = paletteId(p.customization.paint);
    const blinkInvuln =
      p.invulnTimer > 0 && p.dashTimer <= 0 && Math.floor(engine.simTime * 16) % 2 === 0;
    const alpha = blinkInvuln ? 0.5 : 1;

    // Dash / turbo exhaust flame.
    if (p.dashTimer > 0 || p.turboTimer > 0) {
      const flame = this.tex.get("dashFlame");
      if (flame) {
        this.spr({
          texture: flame.texture,
          x: p.x,
          y: p.y,
          width: flame.width,
          height: flame.height,
          angle: p.hullAngle,
          pivotX: 12 / 16,
          pivotY: 8 / 16,
          layer: LAYER.tank,
        });
      }
    }

    const hullVariant: HullVariant = hullLookFor(mods, p.tankClass === "heavy");
    const isReactive = hullVariant === "reactive";
    const treadPhase = Math.floor(p.treadDist * 0.7) % 3;
    const flash = p.hitFlashTimer > 0;

    const hull = this.tankCache.hull(key, palette, hullVariant, treadPhase, flash);
    this.spr({
      texture: hull.texture,
      region: hull.region,
      x: p.x,
      y: p.y,
      width: hull.width,
      height: hull.height,
      angle: p.hullAngle,
      pivotX: 0.5,
      pivotY: 0.5,
      tint: tintOf({ ...WHITE, a: alpha }),
      layer: LAYER.tank,
    });

    // The turret follows the mounted gun; power-ups still take over for their spell.
    let turretVariant: TurretVariant = mods.turret;
    if (p.overdriveTimer > 0) turretVariant = "twin";
    else if (turretVariant === "std" && (p.tankClass === "heavy" || p.artilleryTimer > 0)) turretVariant = "howitzer";

    const glow: BarrelGlow = p.piercerTimer > 0 ? "piercer" : mods.glow;
    const shieldNode = mods.shieldNode;

    const rec = Math.round(p.recoil);
    const turret = this.tankCache.turret(
      key,
      palette,
      turretVariant,
      p.customization.emblem as TurretEmblem,
      glow,
      isReactive,
      shieldNode,
      flash,
    );
    this.spr({
      texture: turret.texture,
      region: turret.region,
      x: p.x - Math.cos(p.turretAngle) * rec,
      y: p.y - Math.sin(p.turretAngle) * rec,
      width: turret.width,
      height: turret.height,
      angle: p.turretAngle,
      pivotX: 0.5,
      pivotY: 0.5,
      tint: tintOf({ ...WHITE, a: alpha }),
      layer: LAYER.tank,
    });

    // Orbiting radar dish pixels for recon-grade sensors.
    if (mods.radarLevel >= 1 || mods.frameTier >= 2) {
      const spin = engine.simTime * 6;
      const dishColor = linearRgb("#38bdf8");
      const cos = Math.cos(p.turretAngle);
      const sin = Math.sin(p.turretAngle);
      const place = (lx: number, ly: number) => {
        this.quad(LAYER.tank, dishColor, p.x + lx * cos - ly * sin, p.y + lx * sin + ly * cos, 1, 1);
      };
      place(-2, -2);
      place(-2 + Math.round(Math.cos(spin) * 2), -2 + Math.round(Math.sin(spin) * 2));
    }
  }

  // -------------------------------------------------------- projectiles ---

  private drawProjectiles(engine: GameEngine): void {
    for (const proj of engine.projectiles) {
      if (proj.faction !== "blue" && !engine.isPointVisible(proj.x, proj.y)) continue;
      // The last third of a shell's life fades so expiry reads as a dim-out.
      const fade = Math.min(1, proj.life / 0.3);
      const color = linearRgb(proj.color, fade);
      this.line(
        LAYER.projectile,
        withAlpha(color, 0.6 * fade),
        proj.trailX - proj.vx * 0.02,
        proj.trailY - proj.vy * 0.02,
        proj.x,
        proj.y,
        proj.piercing || proj.damage >= 2 ? 2 : 1,
      );
      const rx = Math.round(proj.x);
      const ry = Math.round(proj.y);
      this.quad(LAYER.projectile, color, rx, ry, 3, 3);
      this.quad(LAYER.projectile, withAlpha(WHITE, fade), rx, ry, 1, 1);
    }
  }

  // ---------------------------------------------------------- particles ---

  private drawParticles(engine: GameEngine, vfx: RenderParticleSystem): void {
    // Engine-owned pooled particles: squares ride the scene, rings go to the overlay.
    for (const p of engine.particles) {
      if (!p.active || p.shape === "ring") continue;
      if (!engine.isPointVisible(p.x, p.y)) continue;
      const t = Math.max(0, p.life / p.maxLife);
      const sz = Math.max(1, Math.round(p.size * (0.45 + 0.55 * t)));
      this.quad(LAYER.particle, linearRgb(p.color, t), p.x, p.y, sz, sz);
    }

    // Renderer-owned VFX pool: smoke, debris, sparks and embers.
    for (const p of vfx.pool) {
      if (!p.active) continue;
      if (!engine.isPointVisible(p.x, p.y)) continue;
      const t = Math.max(0, p.life / p.maxLife);
      const rx = Math.round(p.x);
      const ry = Math.round(p.y);
      if (p.kind === "smoke") {
        const age = 1 - t;
        const sz = Math.max(2, Math.round(p.size + (p.maxSize - p.size) * age));
        const alpha = p.alpha * t * (0.45 + 0.55 * Math.min(1, age * 4));
        this.quad(LAYER.particle, linearRgb(p.color, alpha), rx, ry, sz, sz);
        if (sz >= 4) {
          this.quad(
            LAYER.particle,
            linearRgb(p.coreColor, alpha),
            rx,
            ry,
            sz - 2,
            sz - 2,
          );
        }
      } else if (p.kind === "debris") {
        const sz = Math.max(1, Math.round(p.size));
        const alpha = p.alpha * Math.min(1, t * 1.4);
        this.quad(LAYER.particle, linearRgb(p.color, alpha), rx, ry, sz, sz);
        this.quad(LAYER.particle, linearRgb(p.coreColor, alpha), rx, ry, 1, 1);
      } else if (p.kind === "spark") {
        const alpha = p.alpha * t;
        this.line(
          LAYER.particle,
          linearRgb(p.color, alpha),
          rx - p.vx * 0.032,
          ry - p.vy * 0.032,
          rx,
          ry,
          1,
        );
        this.quad(LAYER.particle, linearRgb(p.coreColor, alpha), rx, ry, 1, 1);
      } else {
        const alpha = p.alpha * t;
        this.quad(LAYER.particle, linearRgb(p.color, alpha), rx, ry, 2, 2);
        this.quad(LAYER.particle, linearRgb(p.coreColor, alpha), rx, ry, 1, 1);
      }
    }
  }
}

const PICKUP_ACCENTS: Record<string, string> = {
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

