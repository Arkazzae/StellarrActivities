/**
 * The overlay pass: every vector flourish the Zorza scene cannot rasterise —
 * capture arcs, dashed dock rims, auras, telegraph lines, sonar rings,
 * floating battle text, the weather, the threat indicators, the compass, the
 * tactical minimap and the reticle — drawn on a transparent 2D canvas stacked
 * over the GPU world at the same pixel scale.
 */

import { BASE_DOCK_RADIUS_TILES } from "../game/evolution.ts";
import { FRAME_SPECS } from "../game/parts.ts";
import type { GameEngine } from "../game/engine.ts";
import { computeOffScreenEnemyIndicators } from "../game/indicators.ts";
import { pixelCircle, pixelDisk } from "./effects.ts";
import {
  ALL_FACTIONS,
  ENEMY_FACTIONS,
  FACTION_META,
  FogState,
  TILE_SIZE,
  TileType,
  VIEW_HEIGHT,
  VIEW_WIDTH,
} from "../game/types.ts";
import type { InputState, PoiPoint } from "../game/types.ts";

export interface OverlayStrings {
  /** Stencil under the Blue HQ while the player stands inside the dock. */
  dockLabel: string;
  /** Stencil under the Blue HQ while the player is away. */
  dockAwayLabel: string;
}

export interface OverlayFrameOptions {
  camX: number;
  camY: number;
  input: InputState;
  strings: OverlayStrings;
}

export class OverlayRenderer {
  private mistVignette: HTMLCanvasElement | null = null;
  private readonly ctx: CanvasRenderingContext2D;

  constructor(ctx: CanvasRenderingContext2D) {
    this.ctx = ctx;
  }

  frame(engine: GameEngine, opts: OverlayFrameOptions): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);

    // === WORLD SPACE PASS (camera-translated, under nothing but itself) ===
    ctx.save();
    ctx.translate(-opts.camX, -opts.camY);
    this.drawMortarTargets(engine);
    this.drawPoiRingsAndPlates(engine);
    this.drawBaseEvolutionDock(engine, opts.strings);
    this.drawUnitTelegraphs(engine);
    this.drawUnitBadges(engine);
    this.drawPlayerRings(engine);
    this.drawSonarAndPings(engine);
    this.drawEngineParticleRings(engine);
    this.drawFloatingTexts(engine);
    ctx.restore();

    // === SCREEN SPACE PASS ===
    this.drawWeatherOverlay(engine, opts.camX, opts.camY);
    if (engine.phase === "playing" && engine.player.enemyTrackerTimer > 0) {
      this.drawOffScreenEnemyIndicators(engine, opts.camX, opts.camY);
      this.drawObjectiveCompass(engine, opts.camX, opts.camY);
    }
    if (engine.phase === "playing" || engine.phase === "paused") {
      this.drawTacticalMinimap(engine);
    }
    if (engine.screenFlashAlpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = engine.screenFlashAlpha;
      ctx.fillStyle = engine.screenFlashColor;
      ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
      ctx.restore();
    }
    if (engine.phase === "playing" && engine.player.hp === 1 && engine.player.respawnTimer <= 0) {
      const pulse = 0.2 + Math.sin(engine.simTime * 6) * 0.07;
      ctx.save();
      ctx.strokeStyle = `rgba(239, 68, 68, ${pulse.toFixed(2)})`;
      ctx.lineWidth = 5;
      ctx.strokeRect(2.5, 2.5, VIEW_WIDTH - 5, VIEW_HEIGHT - 5);
      ctx.restore();
    }
    ctx.restore();
  }

  private ownerColor(owner: PoiPoint["owner"]): string {
    if (owner === "neutral") return "#cbd5e1";
    return FACTION_META[owner].color;
  }

  // ------------------------------------------------------ world space ---

  /** Whole-pixel fill on the overlay grid, CSS colour and alpha. */
  private pixel = (color: string, x: number, y: number, w: number, h: number): void => {
    this.ctx.fillStyle = color;
    this.ctx.fillRect(x, y, w, h);
  };

  /**
   * Incoming mortar rounds: a shaded danger disk with a marching dashed rim,
   * a closing ring that times the drop, corner brackets on the aim point,
   * and the shell itself falling in with its shadow swelling under it.
   */
  private drawMortarTargets(engine: GameEngine): void {
    const ctx = this.ctx;
    const pen = this.pixel;
    for (const m of engine.mortars) {
      const progress = 1 - Math.max(0, m.timer / m.maxTimer);
      const x = Math.round(m.x);
      const y = Math.round(m.y);
      const r = Math.round(m.radius);
      const col = FACTION_META[m.faction].color;
      const urgent = progress > 0.72;
      const blink = urgent && Math.floor(engine.simTime * 16) % 2 === 0;

      ctx.save();
      ctx.globalAlpha = 0.1 + progress * 0.2;
      pixelDisk(pen, blink ? "#fbbf24" : "#ef4444", x, y, r);
      ctx.globalAlpha = 0.9;
      pixelCircle(pen, col, x, y, r, 2, Math.floor(engine.simTime * 14));

      const innerR = Math.max(1, Math.round(r * (1 - progress)));
      ctx.globalAlpha = 1;
      pixelCircle(pen, urgent ? "#fef08a" : "#fde68a", x, y, innerR);

      // Corner brackets around the aim point.
      const g = 4;
      for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
        const cx = x + sx * g;
        const cy = y + sy * g;
        pen(col, sx < 0 ? cx : cx - 1, cy, 2, 1);
        pen(col, cx, sy < 0 ? cy : cy - 1, 1, 2);
      }
      pen("#fef08a", x, y, 1, 1);

      // The round dropping in from up-screen, its shadow swelling below.
      const shadow = Math.max(1, Math.round(1 + progress * 4));
      ctx.globalAlpha = 0.25 + progress * 0.45;
      pen("#090b0f", x - shadow, y, shadow * 2 + 1, 1);
      if (shadow >= 2) {
        pen("#090b0f", x - shadow + 1, y - 1, shadow * 2 - 1, 1);
        pen("#090b0f", x - shadow + 1, y + 1, shadow * 2 - 1, 1);
      }
      ctx.globalAlpha = Math.min(1, progress * 3);
      const fall = Math.round((1 - progress) * 34);
      const sx = x + Math.round((1 - progress) * 6);
      const sy = y - fall;
      pen("#090b0f", sx - 1, sy - 2, 3, 5);
      pen("#a1a1aa", sx, sy - 1, 1, 3);
      pen(col, sx, sy - 2, 1, 1);
      pen("#fef08a", sx, sy + 1, 1, 1);
      if (fall > 3) {
        ctx.globalAlpha *= 0.4;
        pen("#e4e4e7", sx, sy - 6, 1, 3);
      }
      ctx.restore();
    }
  }

  private drawPoiRingsAndPlates(engine: GameEngine): void {
    const ctx = this.ctx;
    for (const poi of engine.pois) {
      const fog = engine.getFogOpacity(poi.col, poi.row);
      const x = Math.round(poi.x);
      const y = Math.round(poi.y);
      const r = Math.round(poi.radius);
      const color = this.ownerColor(poi.owner);

      if (fog < 0.92) {
        // Capture radius guide and the progress arc around it.
        ctx.save();
        ctx.beginPath();
        ctx.arc(x, y, r - 2, 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(148, 163, 184, 0.35)";
        ctx.lineWidth = 1;
        ctx.stroke();

        const progRatio = Math.max(0, Math.min(1, poi.progress / 100));
        if (progRatio > 0.02) {
          const progressColor =
            poi.owner !== "neutral"
              ? FACTION_META[poi.owner].color
              : poi.capturingFaction
                ? FACTION_META[poi.capturingFaction].color
                : "#cbd5e1";
          ctx.beginPath();
          ctx.arc(x, y, r - 2, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progRatio);
          ctx.strokeStyle = progressColor;
          ctx.lineWidth = 2;
          ctx.stroke();
        }
        ctx.restore();
      }

      // Label plate stays readable over the fog, exactly like the old pass.
      if (fog >= 0.35) {
        ctx.save();
        ctx.font = '700 6px "JetBrains Mono", monospace';
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "rgba(9, 12, 18, 0.88)";
        ctx.fillRect(x - 8, y - 6, 16, 12);
        ctx.strokeStyle = color;
        ctx.lineWidth = 1;
        ctx.strokeRect(x - 7.5, y - 5.5, 15, 11);
        ctx.fillStyle = FACTION_META[poi.homeFaction].color;
        ctx.fillRect(x + 5, y - 5, 2, 2);
        ctx.fillStyle = color;
        ctx.fillText(poi.label, x, y + 0.5);
        ctx.restore();
      }
    }
  }

  private drawBaseEvolutionDock(engine: GameEngine, strings: OverlayStrings): void {
    const base = engine.bases.blue;
    if (!base || base.destroyed) return;
    const ctx = this.ctx;
    const dockRadius = BASE_DOCK_RADIUS_TILES * TILE_SIZE;
    const docked = engine.player.inBaseZone && engine.player.respawnTimer <= 0;
    const pulse = 0.45 + Math.sin(engine.simTime * 4.5) * 0.2;

    ctx.save();
    ctx.beginPath();
    ctx.arc(Math.round(base.x), Math.round(base.y), dockRadius, 0, Math.PI * 2);
    ctx.fillStyle = docked ? "rgba(16, 185, 129, 0.09)" : "rgba(56, 189, 248, 0.045)";
    ctx.fill();
    ctx.strokeStyle = docked
      ? `rgba(52, 211, 153, ${pulse.toFixed(2)})`
      : "rgba(56, 189, 248, 0.26)";
    ctx.lineWidth = docked ? 1.5 : 1;
    ctx.setLineDash([5, 4]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Compact ground stencil beneath the Blue HQ.
    const labelX = Math.round(base.x);
    const labelY = Math.round(base.y + 24);
    ctx.font = '700 7px "JetBrains Mono", monospace';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "rgba(7, 10, 16, 0.88)";
    ctx.fillRect(labelX - 22, labelY - 5, 44, 10);
    ctx.fillStyle = docked ? "#6ee7b7" : "#7dd3fc";
    ctx.fillText(docked ? strings.dockLabel : strings.dockAwayLabel, labelX, labelY + 0.5);
    ctx.restore();
  }

  private drawUnitTelegraphs(engine: GameEngine): void {
    const ctx = this.ctx;
    const showAimLines = engine.player.aimOpticsTimer > 0;
    for (const u of engine.units) {
      if (u.aiState !== "telegraph" || u.faction === "blue") continue;
      if (!engine.isUnitVisible(u)) continue;
      const ratio = 1 - Math.max(0, u.stateTimer / Math.max(0.01, u.telegraphDuration));
      const color = FACTION_META[u.faction].color;

      if (showAimLines && u.archetype !== "mortar") {
        const len = u.archetype === "bruiser" ? 84 : u.archetype === "vanguard" ? 76 : 48;
        const ex = u.x + Math.cos(u.turretAngle) * len;
        const ey = u.y + Math.sin(u.turretAngle) * len;

        ctx.save();
        ctx.strokeStyle = color;
        ctx.globalAlpha = 0.34 + ratio * 0.56;
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 2]);
        ctx.beginPath();
        ctx.moveTo(Math.round(u.x), Math.round(u.y));
        ctx.lineTo(Math.round(ex), Math.round(ey));
        ctx.stroke();
        ctx.restore();
      }

      const mx = Math.round(u.x + Math.cos(u.turretAngle) * (u.radius + 3));
      const my = Math.round(u.y + Math.sin(u.turretAngle) * (u.radius + 3));
      const sz = Math.round(1 + ratio * 2);
      ctx.fillStyle = "#fef08a";
      ctx.fillRect(mx - sz, my, sz * 2 + 1, 1);
      ctx.fillRect(mx, my - sz, 1, sz * 2 + 1);
    }
  }

  private drawUnitBadges(engine: GameEngine): void {
    const ctx = this.ctx;
    const empFrozen = engine.empTimer > 0;
    for (const u of engine.units) {
      if (u.aiState === "ko") continue;

      if (empFrozen && u.faction !== "blue" && engine.isPointVisible(u.x, u.y)) {
        ctx.save();
        ctx.strokeStyle = "#38bdf8";
        ctx.lineWidth = 1;
        ctx.strokeRect(Math.round(u.x) - 7, Math.round(u.y) - 7, 14, 14);
        ctx.restore();
      }

      if (u.maxHp > 1 && u.hp < u.maxHp) {
        if (u.faction !== "blue" && !engine.isPointVisible(u.x, u.y)) continue;
        const meta = FACTION_META[u.faction];
        const bx = Math.round(u.x - (u.maxHp * 3) / 2);
        const by = Math.round(u.y - u.radius - (u.faction === "blue" ? 7 : 4));
        for (let i = 0; i < u.maxHp; i++) {
          ctx.fillStyle = "#090b0f";
          ctx.fillRect(bx + i * 3 - 1, by - 1, 3, 3);
          ctx.fillStyle = i < u.hp ? meta.color : "#334155";
          ctx.fillRect(bx + i * 3, by, 2, 1);
        }
      }
    }
  }

  private drawPlayerRings(engine: GameEngine): void {
    const p = engine.player;
    if (p.hp <= 0) return;
    const ctx = this.ctx;

    if (p.respawnTimer > 0) {
      // Rebuild progress ring at the wreck site.
      const base = engine.bases.blue;
      if (!base || base.destroyed) return;
      const rx = Math.round(p.x);
      const ry = Math.round(p.y);
      const ratio =
        p.respawnDuration > 0 ? Math.max(0, Math.min(1, 1 - p.respawnTimer / p.respawnDuration)) : 0;

      ctx.save();
      ctx.beginPath();
      ctx.arc(rx, ry, 10, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(14, 165, 233, 0.16)";
      ctx.fill();
      ctx.strokeStyle = "rgba(56, 189, 248, 0.35)";
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(rx, ry, 10, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio);
      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.font = '700 7px "JetBrains Mono", monospace';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#07090d";
      ctx.fillText(`${p.respawnTimer.toFixed(1)}s`, rx + 1, ry + 1);
      ctx.fillStyle = "#e0f2fe";
      ctx.fillText(`${p.respawnTimer.toFixed(1)}s`, rx, ry);
      ctx.restore();
      return;
    }

    // Frame tier aura in the frame's accent.
    const frame = FRAME_SPECS[p.frame];
    if (frame.tier >= 2) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(
        Math.round(p.x),
        Math.round(p.y),
        p.radius + (frame.tier === 3 ? 4.8 : 4.0),
        0,
        Math.PI * 2,
      );
      ctx.strokeStyle = frame.accentHex;
      ctx.globalAlpha = frame.tier === 3 ? 0.55 : 0.35;
      ctx.lineWidth = frame.tier === 3 ? 1.4 : 1;
      ctx.stroke();
      ctx.restore();
    }

    // Dash cooldown arc.
    if (p.dashCooldown > 0) {
      const pct = 1 - p.dashCooldown / p.dashMaxCooldown;
      ctx.save();
      ctx.beginPath();
      ctx.arc(
        Math.round(p.x),
        Math.round(p.y),
        p.radius + 3.5,
        -Math.PI / 2,
        -Math.PI / 2 + Math.PI * 2 * pct,
      );
      ctx.strokeStyle = "rgba(251, 191, 36, 0.65)";
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
    }

    // Shield bubble.
    if (p.shieldHp > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(Math.round(p.x), Math.round(p.y), p.radius + 2.6, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(45, 212, 191, 0.9)";
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawSonarAndPings(engine: GameEngine): void {
    const ctx = this.ctx;
    if (engine.sonarWave.active) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(
        Math.round(engine.sonarWave.x),
        Math.round(engine.sonarWave.y),
        Math.round(engine.sonarWave.radius),
        0,
        Math.PI * 2,
      );
      ctx.strokeStyle = `rgba(52, 211, 153, ${(engine.sonarWave.alpha * 0.9).toFixed(2)})`;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }

    // Sonar ghosts of hidden enemies.
    for (const u of engine.units) {
      if (u.faction === "blue" || u.aiState === "ko") continue;
      if (!engine.isPointVisible(u.x, u.y) && u.sonarRevealTimer > 0) {
        const ex = Math.round(u.x);
        const ey = Math.round(u.y);
        ctx.save();
        ctx.globalAlpha = 0.55;
        ctx.strokeStyle = "#34d399";
        ctx.lineWidth = 1;
        ctx.strokeRect(ex - 6, ey - 6, 12, 12);
        ctx.fillStyle = FACTION_META[u.faction].color;
        ctx.fillRect(ex - 3, ey - 3, 6, 6);
        ctx.restore();
      }
    }

    for (const rp of engine.radarPings) {
      if (!rp.active) continue;
      const t = rp.life / rp.maxLife;
      const radius = 3 + (1 - t) * 12;
      ctx.save();
      ctx.globalAlpha = t;
      ctx.strokeStyle = rp.color;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(Math.round(rp.x), Math.round(rp.y), Math.round(radius), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawEngineParticleRings(engine: GameEngine): void {
    const ctx = this.ctx;
    for (const p of engine.particles) {
      if (!p.active || p.shape !== "ring") continue;
      const t = Math.max(0, p.life / p.maxLife);
      const radius = p.size * (1 - t * 0.65);
      ctx.save();
      ctx.globalAlpha = t;
      // Crisp pixel ring that breaks into dashes as it fades.
      pixelCircle(this.pixel, p.color, p.x, p.y, Math.max(1, radius), t < 0.5 ? 2 : 0);
      ctx.restore();
    }
  }

  private drawFloatingTexts(engine: GameEngine): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = '700 7px "JetBrains Mono", monospace';
    for (const ft of engine.floatingTexts) {
      if (!ft.active) continue;
      const alpha = Math.min(1, (ft.life / ft.maxLife) * 1.5);
      const px = Math.round(ft.x);
      const py = Math.round(ft.y);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = "#07090d";
      ctx.fillText(ft.text, px + 1, py + 1);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, px, py);
    }
    ctx.restore();
  }

  // ----------------------------------------------------- screen space ---

  private getMistVignette(): HTMLCanvasElement | null {
    if (this.mistVignette) return this.mistVignette;
    if (typeof document === "undefined") return null;
    const c = document.createElement("canvas");
    c.width = VIEW_WIDTH;
    c.height = VIEW_HEIGHT;
    const g = c.getContext("2d");
    if (!g) return null;
    const cx = VIEW_WIDTH / 2;
    const cy = VIEW_HEIGHT / 2;
    const grad = g.createRadialGradient(cx, cy, VIEW_HEIGHT * 0.24, cx, cy, VIEW_WIDTH * 0.62);
    grad.addColorStop(0, "rgba(148, 163, 184, 0)");
    grad.addColorStop(0.65, "rgba(148, 163, 184, 0.08)");
    grad.addColorStop(1, "rgba(148, 163, 184, 0.24)");
    g.fillStyle = grad;
    g.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
    this.mistVignette = c;
    return c;
  }

  private drawWeatherOverlay(engine: GameEngine, camX: number, camY: number): void {
    const ctx = this.ctx;
    const w = engine.weather;
    if (
      w.rainIntensity <= 0.01 &&
      w.fogIntensity <= 0.01 &&
      w.stormIntensity <= 0.01 &&
      w.lightningAlpha <= 0.01
    ) {
      return;
    }

    const t = engine.simTime;
    ctx.save();

    // 1. Subtle cool overcast / storm atmospheric veil.
    const veilAlpha = w.rainIntensity * 0.07 + w.stormIntensity * 0.09;
    if (veilAlpha > 0.005) {
      ctx.fillStyle = `rgba(12, 22, 38, ${veilAlpha.toFixed(3)})`;
      ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
    }

    // 2. Layered pixel-art drifting mist banks (world-parallaxed, no seams).
    if (w.fogIntensity > 0.02) {
      const f = w.fogIntensity;
      ctx.fillStyle = `rgba(148, 163, 184, ${(f * 0.09).toFixed(3)})`;
      ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);

      const bandCount = Math.round(14 + f * 16);
      for (let i = 0; i < bandCount; i++) {
        const layer = i % 2;
        const speed = layer === 0 ? 7.5 : 13.5;
        const parallax = layer === 0 ? 0.35 : 0.65;
        const wispW = 48 + ((i * 29) % 56);
        const wispH = layer === 0 ? 12 + ((i * 5) % 6) : 8 + ((i * 3) % 6);
        const wrapW = VIEW_WIDTH + wispW + 48;
        const rawX = ((i * 89 + t * speed - camX * parallax) % wrapW + wrapW) % wrapW;
        const rawY =
          (((i * 47 + Math.sin(t * 0.4 + i) * 5 - camY * parallax) % (VIEW_HEIGHT + 28)) +
            (VIEW_HEIGHT + 28)) %
            (VIEW_HEIGHT + 28) -
          14;
        const px = Math.round(rawX - wispW - 24);
        const py = Math.round(rawY);
        const outerAlpha = f * (layer === 0 ? 0.055 : 0.075);
        const coreAlpha = f * (layer === 0 ? 0.065 : 0.085);
        const inset1 = Math.round(wispW * 0.16);
        const inset2 = Math.round(wispW * 0.3);

        // Stepped cloud silhouette: tapered top/bottom, wider middle belly.
        ctx.fillStyle =
          layer === 0
            ? `rgba(186, 200, 218, ${outerAlpha.toFixed(3)})`
            : `rgba(203, 213, 225, ${outerAlpha.toFixed(3)})`;
        ctx.fillRect(px + inset1, py, Math.max(8, wispW - inset1 * 2), 2);
        ctx.fillRect(px, py + 2, wispW, Math.max(3, wispH - 4));
        ctx.fillRect(px + inset1 + 3, py + wispH - 2, Math.max(6, wispW - inset1 * 2 - 4), 2);

        ctx.fillStyle = `rgba(226, 232, 240, ${coreAlpha.toFixed(3)})`;
        ctx.fillRect(px + inset2, py + 3, Math.max(6, wispW - inset2 * 2), Math.max(2, wispH - 6));
      }

      const mistVig = this.getMistVignette();
      if (mistVig) {
        const prevAlpha = ctx.globalAlpha;
        ctx.globalAlpha = f;
        ctx.drawImage(mistVig, 0, 0);
        ctx.globalAlpha = prevAlpha;
      }
    }

    // 3. Crisp slanted raindrops & street splashes.
    if (w.rainIntensity > 0.02) {
      const r = w.rainIntensity;
      const dropCount = Math.round(28 + r * 48);
      const speedY = 165 + w.stormIntensity * 75;
      const windX = -(32 + w.stormIntensity * 34);
      const streakLen = w.stormIntensity > 0.4 ? 6 : 4;
      const slantX = w.stormIntensity > 0.4 ? -2 : -1;

      for (let i = 0; i < dropCount; i++) {
        const seedX = (i * 73.17) % (VIEW_WIDTH + 48);
        const seedY = (i * 41.31) % (VIEW_HEIGHT + 32);
        const rx =
          (((seedX + t * windX - camX * 0.5) % (VIEW_WIDTH + 48)) + (VIEW_WIDTH + 48)) %
            (VIEW_WIDTH + 48) -
          24;
        const ry =
          (((seedY + t * speedY - camY * 0.5) % (VIEW_HEIGHT + 32)) + (VIEW_HEIGHT + 32)) %
            (VIEW_HEIGHT + 32) -
          16;
        const px = Math.round(rx);
        const py = Math.round(ry);
        const bright = i % 3 === 0;
        const dropAlpha = r * (bright ? 0.58 : 0.36);

        ctx.fillStyle = bright
          ? `rgba(186, 230, 253, ${dropAlpha.toFixed(2)})`
          : `rgba(147, 197, 253, ${dropAlpha.toFixed(2)})`;
        ctx.fillRect(px, py, 1, Math.ceil(streakLen * 0.55));
        ctx.fillRect(px + slantX, py + Math.floor(streakLen * 0.5), 1, Math.ceil(streakLen * 0.55));
      }

      const splashCount = Math.round(6 + r * 10);
      const splashStep = Math.floor(t * 7);
      ctx.fillStyle = `rgba(186, 230, 253, ${(r * 0.38).toFixed(2)})`;
      for (let i = 0; i < splashCount; i++) {
        const h = (i * 197 + splashStep * 53) & 0xffff;
        const sx = (h % (VIEW_WIDTH - 24)) + 12;
        const sy = (((h >> 5) * 31) % (VIEW_HEIGHT - 24)) + 12;
        ctx.fillRect(sx, sy, 2, 1);
        if ((h & 1) === 0) {
          ctx.fillRect(sx - 1, sy + 1, 1, 1);
          ctx.fillRect(sx + 2, sy + 1, 1, 1);
        }
      }
    }

    // 4. Distant storm lightning glow (capped so the screen never strobes).
    if (w.lightningAlpha > 0.02) {
      ctx.fillStyle = `rgba(191, 219, 254, ${(w.lightningAlpha * 0.16).toFixed(3)})`;
      ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
    }

    ctx.restore();
  }

  private drawOffScreenEnemyIndicators(engine: GameEngine, camX: number, camY: number): void {
    const ctx = this.ctx;
    const indicators = computeOffScreenEnemyIndicators({
      units: engine.units,
      playerX: engine.player.x,
      playerY: engine.player.y,
      camX,
      camY,
      maxIndicators: 5,
    });
    if (indicators.length === 0) return;

    const pulse = 0.72 + Math.sin(engine.simTime * 8) * 0.25;

    ctx.save();
    ctx.font = '700 6px "JetBrains Mono", monospace';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    for (const ind of indicators) {
      const sz = ind.urgent ? 5.5 : 4.2;

      // Directional chevron arrow.
      ctx.save();
      ctx.translate(ind.x, ind.y);
      ctx.rotate(ind.angle);
      ctx.globalAlpha = ind.urgent ? pulse : 0.84;

      ctx.fillStyle = "#07090d";
      ctx.beginPath();
      ctx.moveTo(sz + 2, 0);
      ctx.lineTo(-sz + 1, -sz);
      ctx.lineTo(-sz + 2.5, 0);
      ctx.lineTo(-sz + 1, sz);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = ind.sonarPinged ? "#34d399" : ind.color;
      ctx.beginPath();
      ctx.moveTo(sz, 0);
      ctx.lineTo(-sz + 2, -(sz - 1.5));
      ctx.lineTo(-sz + 3.2, 0);
      ctx.lineTo(-sz + 2, sz - 1.5);
      ctx.closePath();
      ctx.fill();

      if (ind.urgent) {
        ctx.fillStyle = "#fef08a";
        ctx.fillRect(-1, -1, 2, 2);
      }
      ctx.restore();

      // Compact distance readout with a dark pixel tag.
      const inwardX = Math.round(ind.x - Math.cos(ind.angle) * 12);
      const inwardY = Math.round(ind.y - Math.sin(ind.angle) * 10);
      const distLabel = `${Math.round(ind.distanceTiles)}`;
      const tagW = distLabel.length * 4 + 4;
      ctx.globalAlpha = ind.urgent ? 0.94 : 0.82;
      ctx.fillStyle = "rgba(7, 10, 16, 0.85)";
      ctx.fillRect(inwardX - Math.floor(tagW / 2), inwardY - 4, tagW, 7);
      ctx.fillStyle = ind.urgent ? "#fef08a" : ind.color;
      ctx.fillText(distLabel, inwardX, inwardY);
    }

    ctx.restore();
  }

  private drawObjectiveCompass(engine: GameEngine, camX: number, camY: number): void {
    const ctx = this.ctx;
    let targetX: number | null = null;
    let targetY: number | null = null;
    let targetColor = "#fbbf24";

    let bestDist = Infinity;
    // 1. Prioritize any exposed enemy HQ whose defensive POIs all fell.
    for (const f of ENEMY_FACTIONS) {
      const b = engine.bases[f];
      if (b.destroyed || b.shielded) continue;
      const d = Math.hypot(b.x - engine.player.x, b.y - engine.player.y);
      if (d < bestDist) {
        bestDist = d;
        targetX = b.x;
        targetY = b.y;
        targetColor = FACTION_META[f].color;
      }
    }

    // 2. Otherwise point toward the nearest enemy-held POI.
    if (targetX === null) {
      for (const poi of engine.pois) {
        if (poi.owner === "blue") continue;
        const d = Math.hypot(poi.x - engine.player.x, poi.y - engine.player.y);
        if (d < bestDist) {
          bestDist = d;
          targetX = poi.x;
          targetY = poi.y;
          targetColor = this.ownerColor(poi.owner);
        }
      }
    }

    if (targetX === null || targetY === null) return;

    const screenX = targetX - camX;
    const screenY = targetY - camY;
    if (screenX > 16 && screenX < VIEW_WIDTH - 16 && screenY > 16 && screenY < VIEW_HEIGHT - 16) {
      return;
    }

    const angle = Math.atan2(targetY - engine.player.y, targetX - engine.player.x);
    const cx = VIEW_WIDTH / 2;
    const cy = VIEW_HEIGHT / 2;
    const edgeX = Math.max(16, Math.min(VIEW_WIDTH - 16, cx + Math.cos(angle) * (VIEW_WIDTH * 0.42)));
    const edgeY = Math.max(16, Math.min(VIEW_HEIGHT - 16, cy + Math.sin(angle) * (VIEW_HEIGHT * 0.4)));

    if (edgeX > VIEW_WIDTH - 96 && edgeY > VIEW_HEIGHT - 76) return;

    ctx.save();
    ctx.translate(Math.round(edgeX), Math.round(edgeY));
    ctx.fillStyle = "#07090d";
    ctx.fillRect(-4, -4, 8, 8);
    ctx.strokeStyle = targetColor;
    ctx.lineWidth = 1;
    ctx.strokeRect(-3.5, -3.5, 7, 7);
    ctx.fillStyle = "#fef08a";
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }

  private drawTacticalMinimap(engine: GameEngine): void {
    const ctx = this.ctx;
    const scale = 1.25;
    const mapW = Math.round(engine.gridCols * scale);
    const mapH = Math.round(engine.gridRows * scale);
    const ox = VIEW_WIDTH - mapW - 5;
    const oy = VIEW_HEIGHT - mapH - 5;

    ctx.save();
    ctx.fillStyle = "rgba(7, 10, 16, 0.92)";
    ctx.fillRect(ox - 2, oy - 2, mapW + 4, mapH + 4);
    ctx.strokeStyle = "#334155";
    ctx.lineWidth = 1;
    ctx.strokeRect(ox - 1.5, oy - 1.5, mapW + 3, mapH + 3);

    for (let r = 0; r < engine.gridRows; r++) {
      for (let c = 0; c < engine.gridCols; c++) {
        const fog = engine.getFog(c, r);
        if (fog === FogState.Unexplored) continue;
        const cell = engine.getTile(c, r);
        if (!cell) continue;

        let color = fog === FogState.Visible ? "#293241" : "#181e29";
        if (cell.type === TileType.Road) {
          color = fog === FogState.Visible ? "#394559" : "#212938";
        } else if (cell.type === TileType.Brick) {
          color = fog === FogState.Visible ? "#b84a32" : "#5e291d";
        } else if (cell.type === TileType.Steel) {
          color = fog === FogState.Visible ? "#748396" : "#3a4350";
        } else if (cell.type === TileType.Water) {
          color = fog === FogState.Visible ? "#1d6b87" : "#103b4a";
        } else if (cell.type === TileType.Forest) {
          color = fog === FogState.Visible ? "#2c6b3f" : "#183b23";
        }
        ctx.fillStyle = color;
        ctx.fillRect(
          ox + Math.floor(c * scale),
          oy + Math.floor(r * scale),
          Math.ceil(scale),
          Math.ceil(scale),
        );
      }
    }

    const blink = Math.floor(engine.simTime * 5) % 2 === 0;
    for (const f of ALL_FACTIONS) {
      const b = engine.bases[f];
      if (b.destroyed) continue;
      const bx = ox + Math.round(b.col * scale);
      const by = oy + Math.round(b.row * scale);
      if (!b.shielded && f !== "blue") {
        ctx.fillStyle = blink ? "#fef08a" : "#f59e0b";
        ctx.fillRect(bx - 1, by - 1, 6, 6);
      }
      ctx.fillStyle = FACTION_META[f].color;
      ctx.fillRect(bx, by, 4, 4);
    }

    for (const poi of engine.pois) {
      const rx = ox + Math.round(poi.col * scale);
      const ry = oy + Math.round(poi.row * scale);
      ctx.fillStyle = "#07090d";
      ctx.fillRect(rx - 2, ry - 2, 4, 4);
      ctx.fillStyle = poi.contested && blink ? "#fde047" : this.ownerColor(poi.owner);
      ctx.fillRect(rx - 1, ry - 1, 2, 2);
    }

    for (const u of engine.units) {
      if (u.aiState === "ko") continue;
      if (!engine.isUnitVisible(u)) continue;
      const ux = ox + Math.round((u.x / TILE_SIZE) * scale);
      const uy = oy + Math.round((u.y / TILE_SIZE) * scale);
      ctx.fillStyle =
        u.faction !== "blue" && u.sonarRevealTimer > 0 && !engine.isPointVisible(u.x, u.y)
          ? "#34d399"
          : FACTION_META[u.faction].color;
      ctx.fillRect(ux - 1, uy - 1, 2, 2);
    }

    if (engine.player.hp > 0 && engine.player.respawnTimer <= 0) {
      const px = ox + Math.round((engine.player.x / TILE_SIZE) * scale);
      const py = oy + Math.round((engine.player.y / TILE_SIZE) * scale);
      ctx.strokeStyle = "rgba(251, 191, 36, 0.75)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(
        Math.round(px + Math.cos(engine.player.turretAngle) * 7),
        Math.round(py + Math.sin(engine.player.turretAngle) * 7),
      );
      ctx.stroke();

      ctx.fillStyle = "#fef08a";
      ctx.fillRect(px - 1, py - 1, 3, 3);
    }
    ctx.restore();
  }

}
