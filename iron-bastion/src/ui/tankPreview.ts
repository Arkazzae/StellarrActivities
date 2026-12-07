/**
 * The dock turntable: a zoomed 64×44 canvas spinning the exact in-game 16px
 * tank, hull and turret baked through the same sprite art as the arena. It
 * shows the paint, the emblem and the mounted parts (gun, armour, drive,
 * shield node), and the turret follows the mouse.
 */

import { defaultLoadout, deriveMods, hullLookFor, type TankMods } from "../game/parts.ts";
import { drawTankHull, drawTankTurret, type HullVariant, type TurretVariant } from "../render/tankArt.ts";
import { PLAYER_PAINT_PALETTES } from "../game/textures.ts";
import type { TankClassId, TankCustomization } from "../game/types.ts";
import { el } from "./dom.ts";
import { fmt, T } from "./i18n.ts";

export class TankPreview {
  private readonly canvas: HTMLCanvasElement;
  private readonly caption: HTMLElement;
  private readonly host: HTMLElement;
  private rafId = 0;
  private pointerAngle: number | null = null;
  private tankClass: TankClassId = "assault";
  private customization: TankCustomization;
  private mods: TankMods = deriveMods(defaultLoadout());
  private turretAngle = -Math.PI / 4;
  private time = 0;
  private last = performance.now();
  private step = 0.016;

  constructor(host: HTMLElement, customization: TankCustomization, tankClass: TankClassId, mods?: TankMods) {
    this.host = host;
    this.customization = customization;
    this.tankClass = tankClass;
    if (mods) this.mods = mods;
    this.canvas = el("canvas", {
      width: 64,
      height: 44,
      dataset: { testid: "tank-preview-canvas" },
      class: "ib-preview-canvas",
      onmousemove: (event: Event) => {
        const e = event as MouseEvent;
        const rect = this.canvas.getBoundingClientRect();
        const mx = e.clientX - rect.left - rect.width / 2;
        const my = e.clientY - rect.top - rect.height / 2;
        this.pointerAngle = Math.atan2(my, mx);
      },
      onmouseleave: () => {
        this.pointerAngle = null;
      },
    });
    this.caption = el("div", { class: "ib-preview-caption" });
    host.append(this.canvas, this.caption);
    this.refreshCaption();
    this.loop = this.loop.bind(this);
    this.rafId = requestAnimationFrame(this.loop);
  }

  setOptions(tankClass: TankClassId, customization: TankCustomization, mods?: TankMods): void {
    this.tankClass = tankClass;
    this.customization = customization;
    if (mods) this.mods = mods;
    this.refreshCaption();
  }

  refreshLang(): void {
    this.refreshCaption();
  }

  private refreshCaption(): void {
    const t = T();
    const spec = t.classes[this.tankClass];
    this.caption.replaceChildren(
      el("span", {}, spec.name),
      el("span", { class: "ib-preview-hint" }, t.hangar.previewHint),
    );
    this.canvas.setAttribute("aria-label", fmt(t.hangar.previewLabel, spec.name));
  }

  private loop(now: number): void {
    const dt = Math.min((now - this.last) / 1000, 0.05);
    this.last = now;
    this.time += dt;
    this.step = dt;

    const ctx = this.canvas.getContext("2d");
    if (ctx) {
      this.draw(ctx);
    }
    this.rafId = requestAnimationFrame(this.loop);
  }

  private draw(ctx: CanvasRenderingContext2D): void {
    const t = this.time;
    const cust = this.customization;
    const cls = this.tankClass;
    const palette = PLAYER_PAINT_PALETTES[cust.paint] ?? PLAYER_PAINT_PALETTES.desert;

    const targetAngle =
      this.pointerAngle !== null ? this.pointerAngle : -Math.PI / 5 + Math.sin(t * 0.9) * 0.55;
    const diff = ((targetAngle - this.turretAngle + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    this.turretAngle += diff * Math.min(1, this.step * 8);

    const w = this.canvas.width;
    const h = this.canvas.height;
    const cx = Math.floor(w / 2);
    const cy = Math.floor(h / 2);

    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = "#0d121b";
    ctx.fillRect(0, 0, w, h);

    // Industrial turntable grid.
    ctx.fillStyle = "#151c29";
    for (let gx = 0; gx < w; gx += 8) ctx.fillRect(gx, 0, 1, h);
    for (let gy = 0; gy < h; gy += 8) ctx.fillRect(0, gy, w, 1);

    // Octagonal platform bay with hazard corner brackets.
    ctx.fillStyle = "#1b2434";
    ctx.fillRect(cx - 17, cy - 13, 34, 26);
    ctx.strokeStyle = "#334155";
    ctx.lineWidth = 1;
    ctx.strokeRect(cx - 16.5, cy - 12.5, 33, 25);
    ctx.fillStyle = "#f59e0b";
    ctx.fillRect(cx - 17, cy - 13, 4, 1);
    ctx.fillRect(cx - 17, cy - 13, 1, 4);
    ctx.fillRect(cx + 13, cy - 13, 4, 1);
    ctx.fillRect(cx + 16, cy - 13, 1, 4);
    ctx.fillRect(cx - 17, cy + 12, 4, 1);
    ctx.fillRect(cx - 17, cy + 9, 1, 4);
    ctx.fillRect(cx + 13, cy + 12, 4, 1);
    ctx.fillRect(cx + 16, cy + 9, 1, 4);

    const mods = this.mods;
    // Shield generator halo.
    if (mods.shieldNode) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, 11, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(45, 212, 191, 0.7)";
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 2]);
      ctx.stroke();
      ctx.restore();
    }

    const hullVariant: HullVariant = hullLookFor(mods, cls === "heavy");
    const isReactive = hullVariant === "reactive";
    const turretVariant: TurretVariant = mods.turret === "std" && cls === "heavy" ? "howitzer" : mods.turret;
    const glow = mods.glow;
    const dashing = hullVariant === "lightweight" && Math.sin(t * 4) > 0.25;
    const treadPhase = Math.floor(t * 8 * 0.7) % 3;

    if (dashing) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-Math.PI / 8);
      ctx.fillStyle = "#f97316";
      ctx.fillRect(-10, -4, 4, 2);
      ctx.fillRect(-10, 2, 4, 2);
      ctx.fillStyle = "#fef08a";
      ctx.fillRect(-8, -4, 2, 2);
      ctx.fillRect(-8, 2, 2, 2);
      ctx.restore();
    }

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-Math.PI / 8);
    drawTankHull(ctx, 0, 0, palette, hullVariant, treadPhase, false);
    ctx.restore();

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(this.turretAngle);
    drawTankTurret(
      ctx,
      0,
      0,
      palette,
      turretVariant,
      cust.emblem,
      glow,
      false,
      isReactive,
      mods.shieldNode,
    );
    if (cls === "recon" || mods.radarLevel >= 1) {
      const spin = t * 6;
      ctx.fillStyle = "#38bdf8";
      ctx.fillRect(-2, -2, 1, 1);
      ctx.fillRect(-2 + Math.round(Math.cos(spin) * 2), -2 + Math.round(Math.sin(spin) * 2), 1, 1);
    }
    ctx.restore();
  }

  destroy(): void {
    cancelAnimationFrame(this.rafId);
    this.host.replaceChildren();
  }
}
