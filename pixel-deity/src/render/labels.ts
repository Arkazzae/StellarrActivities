/**
 * Kingdom and city name plaques.
 *
 * Zorza's 2D layer draws sprites and lines — no text — and world labels are
 * interface, so they live in the DOM: one absolutely positioned plaque per
 * kingdom capital and city, placed each frame through the engine's
 * `worldToScreen`. The pixel crest, crossed-swords war marker, unrest bang and
 * roof pip are crisp-edged SVG rectangles, the era strip and alliance
 * underline are thin divs, matching the old canvas plaques.
 */

import type { City, EpochLevel, WorldState } from "../game/types.ts";
import { simOf } from "../sim/sim.ts";
import type { LodTier } from "./lod.ts";

/** Numeral and crest colour of each era. */
const ERA: Readonly<Record<EpochLevel, { roman: string; accent: string }>> = {
  1: { roman: "I", accent: "#d6b48c" },
  2: { roman: "II", accent: "#f59e0b" },
  3: { roman: "III", accent: "#cbd5e1" },
  4: { roman: "IV", accent: "#fde047" },
};

const SVG_NS = "http://www.w3.org/2000/svg";

interface Plaque {
  root: HTMLDivElement;
  box: HTMLDivElement;
  name: HTMLSpanElement;
  /** The name part, in the pixel face. */
  label: HTMLSpanElement;
  /** The population count, in the reading face: pixel digits misread. */
  count: HTMLSpanElement;
  war: SVGElement;
  alliance: HTMLDivElement | null;
  siege: HTMLDivElement;
  siegeFill: HTMLDivElement;
  crestBase: SVGRectElement | null;
  crestAccents: SVGRectElement[];
  unrest: SVGElement | null;
  unrestBody: SVGRectElement | null;
  lastText: string;
  lastColor: string;
  lastAccent: string;
  lastAlliance: string;
  lastWar: boolean;
  lastSiege: number;
  lastInvader: string;
  shown: boolean;
  lastPlace: string;
  lastSize: number;
  lastFade: string;
}

function setPlaqueText(plaque: Plaque, label: string, population: number): void {
  plaque.label.textContent = `${label} `;
  plaque.count.textContent = `(${population})`;
  plaque.lastText = `${label}|${population}`;
}

function svgRect(x: number, y: number, w: number, h: number, fill: string): SVGRectElement {
  const rect = document.createElementNS(SVG_NS, "rect");
  rect.setAttribute("x", String(x));
  rect.setAttribute("y", String(y));
  rect.setAttribute("width", String(w));
  rect.setAttribute("height", String(h));
  rect.setAttribute("fill", fill);
  return rect;
}

function makeSvg(width: number, height: number, className: string): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("width", String(width));
  svg.setAttribute("height", String(height));
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  svg.setAttribute("shape-rendering", "crispEdges");
  svg.setAttribute("class", className);
  return svg;
}

/** The mini pixel crest on a kingdom plaque: border-colored base, era-accent crown. */
function kingdomCrest(): { svg: SVGSVGElement; base: SVGRectElement; accents: SVGRectElement[] } {
  const svg = makeSvg(8, 8, "pd-crest");
  const base = svgRect(0, 0, 8, 8, "#000000");
  svg.appendChild(base);
  const accents = [
    svgRect(1, 2, 2, 2, "#000000"),
    svgRect(3, 1, 2, 3, "#000000"),
    svgRect(5, 2, 2, 2, "#000000"),
    svgRect(1, 4, 6, 2, "#000000"),
  ];
  for (const rect of accents) svg.appendChild(rect);
  return { svg, base, accents };
}

/** The red crossed-swords war marker with golden pommels. */
function warMarker(): SVGSVGElement {
  const svg = makeSvg(10, 10, "pd-war");
  svg.appendChild(svgRect(0, 0, 10, 10, "#7f1d1d"));
  for (const [x, y] of [[2, 2], [4, 4], [6, 6], [6, 2], [2, 6]] as const) {
    svg.appendChild(svgRect(x, y, 2, 2, "#fca5a5"));
  }
  svg.appendChild(svgRect(1, 7, 2, 2, "#facc15"));
  svg.appendChild(svgRect(7, 7, 2, 2, "#facc15"));
  return svg;
}

/** The tiny settlement roof pip on a city plaque. */
function roofPip(): { svg: SVGSVGElement; base: SVGRectElement } {
  const svg = makeSvg(6, 6, "pd-crest");
  const base = svgRect(0, 2, 5, 4, "#000000");
  svg.appendChild(base);
  svg.appendChild(svgRect(1, 0, 3, 2, "#fde68a"));
  return { svg, base };
}

/** The unrest '!' warning marker beside a disloyal city. */
function unrestMarker(): { svg: SVGSVGElement; body: SVGRectElement } {
  const svg = makeSvg(6, 8, "pd-unrest");
  const body = svgRect(0, 0, 6, 8, "#ea580c");
  svg.appendChild(body);
  svg.appendChild(svgRect(2, 1, 2, 4, "#fef08a"));
  svg.appendChild(svgRect(2, 6, 2, 1, "#fef08a"));
  return { svg, body };
}

export interface LabelView {
  showBorders: boolean;
  zoom: number;
  lod: LodTier;
  /** Viewport size in CSS pixels, for off-screen culling. */
  width: number;
  height: number;
}

export class LabelLayer {
  private readonly root: HTMLDivElement;
  private readonly plaques = new Map<string, Plaque>();
  private readonly live = new Set<string>();
  /** Screen boxes of the plaques placed this frame. */
  private readonly taken: { x: number; y: number; w: number; h: number }[] = [];

  constructor(host: HTMLElement) {
    this.root = document.createElement("div");
    this.root.className = "pd-labels";
    host.appendChild(this.root);
  }

  /**
   * Place, restyle and cull every plaque for this frame. `project` maps world
   * tiles to CSS pixels inside the canvas.
   */
  update(world: WorldState, view: LabelView, project: (x: number, y: number) => { x: number; y: number }): void {
    this.live.clear();
    this.taken.length = 0;
    if (!view.showBorders || view.zoom >= 30) {
      for (const plaque of this.plaques.values()) {
        plaque.root.style.display = "none";
        plaque.shown = false;
      }
      return;
    }
    const sim = simOf(world);
    const strategic = view.lod === "strategic";
    const fontSize = strategic ? 14 : Math.max(11, Math.min(16, Math.round(view.zoom * 1.05)));
    const opacity = view.zoom > 22 ? Math.max(0, 1 - (view.zoom - 22) / 8) : 1;
    const invaderOf = (city: City | undefined): string => sim.kingdoms.get(city?.capturingKingdomId ?? 0)?.borderColor ?? "#ef4444";

    // The largest realms claim their place on the map first, then the towns fit in between.
    const realms = world.kingdoms.filter((k) => k.population > 0).sort((a, b) => b.population - a.population);
    for (const k of realms) {
      const plaque = this.kingdomPlaque(k.id);
      this.live.add(`k:${k.id}`);
      const era = ERA[k.era];
      const text = `${k.name} [${era.roman}]`;
      if (plaque.lastText !== `${text}|${k.population}`) setPlaqueText(plaque, text, k.population);
      this.position(plaque, project(k.capitalX, k.capitalY - (strategic ? 1.8 : 2.6)), opacity, fontSize, view, true);
      if (plaque.lastColor !== k.borderColor) {
        plaque.box.style.borderColor = k.borderColor;
        plaque.crestBase?.setAttribute("fill", k.borderColor);
        plaque.lastColor = k.borderColor;
      }
      if (plaque.lastAccent !== era.accent) {
        for (const rect of plaque.crestAccents) rect.setAttribute("fill", era.accent);
        plaque.lastAccent = era.accent;
      }
      const atWar = k.wars.length > 0;
      if (plaque.lastWar !== atWar) {
        plaque.war.style.display = atWar ? "" : "none";
        plaque.lastWar = atWar;
      }
      const league = k.allianceId === null ? undefined : world.alliances.find((a) => a.id === k.allianceId);
      const leagueColor = league?.color ?? "";
      if (plaque.lastAlliance !== leagueColor && plaque.alliance) {
        plaque.alliance.style.display = league ? "" : "none";
        plaque.alliance.style.background = leagueColor;
        plaque.lastAlliance = leagueColor;
      }
      const capital = sim.cities.get(k.capitalCityId);
      this.updateSiege(plaque, capital?.captureProgress ?? 0, invaderOf(capital));
    }

    for (const city of world.cities) {
      if (city.isCapital) continue;
      const k = sim.kingdoms.get(city.kingdomId);
      if (!k) continue;
      const plaque = this.cityPlaque(city.id);
      this.live.add(`c:${city.id}`);
      if (plaque.lastText !== `${city.name}|${city.population}`) setPlaqueText(plaque, city.name, city.population);
      // A town in trouble shows its plaque even in a crowd.
      const troubled = city.captureProgress > 2 || city.loyalty < 32;
      this.position(plaque, project(city.tx, city.ty - (strategic ? 1.5 : 2.1)), opacity, Math.max(10, Math.round(fontSize * 0.82)), view, troubled);
      const unrest = city.loyalty < 45;
      const borderColor = unrest ? "#f97316" : k.borderColor;
      if (plaque.lastColor !== borderColor) {
        plaque.box.style.borderColor = borderColor;
        plaque.crestBase?.setAttribute("fill", k.borderColor);
        plaque.lastColor = borderColor;
      }
      if (plaque.unrest) {
        plaque.unrest.style.display = unrest ? "" : "none";
        if (unrest) plaque.unrestBody?.setAttribute("fill", city.loyalty < 25 ? "#dc2626" : "#ea580c");
      }
      this.updateSiege(plaque, city.captureProgress, invaderOf(city));
    }

    for (const [key, plaque] of this.plaques) {
      if (this.live.has(key)) continue;
      // Ids are never used again, so a fallen realm or a razed town is gone for good.
      plaque.root.remove();
      this.plaques.delete(key);
    }
  }

  destroy(): void {
    this.root.remove();
    this.plaques.clear();
  }

  /** Put a plaque over its place. One that would cover another stays hidden unless it insists. */
  private position(
    plaque: Plaque,
    anchor: { x: number; y: number },
    opacity: number,
    fontSize: number,
    view: LabelView,
    insists: boolean,
  ): void {
    const x = Math.round(anchor.x);
    const y = Math.round(anchor.y);
    const halfWidth = plaque.lastText.length * fontSize * 0.3 + 16;
    const halfHeight = fontSize * 0.9 + 4;
    let shown = x > -160 && x < view.width + 160 && y > -80 && y < view.height + 80;
    if (shown && !insists) {
      shown = !this.taken.some((t) => Math.abs(t.x - x) < t.w + halfWidth && Math.abs(t.y - y) < t.h + halfHeight);
    }
    if (shown) this.taken.push({ x, y, w: halfWidth, h: halfHeight });
    const { style } = plaque.root;
    if (plaque.shown !== shown) {
      style.display = shown ? "" : "none";
      plaque.shown = shown;
    }
    if (!shown) return;
    const place = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
    if (plaque.lastPlace !== place) style.transform = plaque.lastPlace = place;
    if (plaque.lastSize !== fontSize) {
      style.fontSize = `${fontSize}px`;
      plaque.lastSize = fontSize;
    }
    const fade = opacity.toFixed(2);
    if (plaque.lastFade !== fade) style.opacity = plaque.lastFade = fade;
  }

  private updateSiege(plaque: Plaque, progress: number, invader: string): void {
    const bucket = progress > 2 ? Math.min(100, Math.round(progress)) : -1;
    if (plaque.lastSiege === bucket) {
      if (bucket >= 0 && invader && plaque.lastInvader !== invader) {
        plaque.siegeFill.style.background = invader;
        plaque.lastInvader = invader;
      }
      return;
    }
    plaque.siege.style.display = bucket >= 0 ? "" : "none";
    if (bucket >= 0) {
      plaque.siegeFill.style.width = `${bucket}%`;
      if (invader) {
        plaque.siegeFill.style.background = invader;
        plaque.lastInvader = invader;
      }
    }
    plaque.lastSiege = bucket;
  }

  private newPlaqueShell(key: string, className: string): Pick<Plaque, "root" | "box" | "name" | "label" | "count"> {
    const root = document.createElement("div");
    root.className = `pd-plaque ${className}`;
    root.dataset.key = key;
    const box = document.createElement("div");
    box.className = "pd-plaque-box";
    const name = document.createElement("span");
    name.className = "pd-plaque-name";
    const label = document.createElement("span");
    const count = document.createElement("span");
    count.className = "pd-plaque-count";
    name.append(label, count);
    root.appendChild(box);
    this.root.appendChild(root);
    return { root, box, name, label, count };
  }

  private newSiege(): { siege: HTMLDivElement; fill: HTMLDivElement } {
    const siege = document.createElement("div");
    siege.className = "pd-siege";
    siege.style.display = "none";
    const fill = document.createElement("div");
    fill.className = "pd-siege-fill";
    siege.appendChild(fill);
    return { siege, fill };
  }

  private kingdomPlaque(id: number): Plaque {
    const key = `k:${id}`;
    const existing = this.plaques.get(key);
    if (existing) return existing;
    const { root, box, name, label, count } = this.newPlaqueShell(key, "pd-plaque-kingdom");
    const crest = kingdomCrest();
    const war = warMarker();
    war.style.display = "none";
    const alliance = document.createElement("div");
    alliance.className = "pd-alliance";
    alliance.style.display = "none";
    box.append(crest.svg, name, war, alliance);
    const { siege, fill } = this.newSiege();
    root.appendChild(siege);
    const plaque: Plaque = {
      root, box, name, label, count, war, alliance, siege, siegeFill: fill,
      crestBase: crest.base, crestAccents: crest.accents, unrest: null, unrestBody: null,
      lastText: "", lastColor: "", lastAccent: "", lastAlliance: "", lastWar: false,
      lastSiege: -1, lastInvader: "", shown: true, lastPlace: "", lastSize: 0, lastFade: "",
    };
    this.plaques.set(key, plaque);
    return plaque;
  }

  private cityPlaque(id: number): Plaque {
    const key = `c:${id}`;
    const existing = this.plaques.get(key);
    if (existing) return existing;
    const { root, box, name, label, count } = this.newPlaqueShell(key, "pd-plaque-city");
    const pip = roofPip();
    const unrest = unrestMarker();
    unrest.svg.style.display = "none";
    box.append(pip.svg, name, unrest.svg);
    const { siege, fill } = this.newSiege();
    root.appendChild(siege);
    const plaque: Plaque = {
      root, box, name, label, count, war: unrest.svg, alliance: null, siege, siegeFill: fill,
      crestBase: pip.base, crestAccents: [], unrest: unrest.svg, unrestBody: unrest.body,
      lastText: "", lastColor: "", lastAccent: "", lastAlliance: "", lastWar: false,
      lastSiege: -1, lastInvader: "", shown: true, lastPlace: "", lastSize: 0, lastFade: "",
    };
    this.plaques.set(key, plaque);
    return plaque;
  }
}