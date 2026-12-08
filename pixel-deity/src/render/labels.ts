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

import { EPOCHS } from "../game/tech.ts";
import type { WorldState } from "../game/types.ts";
import type { LodTier } from "./lod.ts";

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
    if (!view.showBorders || view.zoom >= 30) {
      for (const plaque of this.plaques.values()) plaque.root.style.display = "none";
      return;
    }
    const fontSize = view.lod === "strategic" ? 14 : Math.max(11, Math.min(16, Math.round(view.zoom * 1.05)));
    const bannerAlpha = view.zoom > 22 ? Math.max(0, 1 - (view.zoom - 22) / 8) : 1;
    const alliances = world.alliances ?? [];
    const cities = world.cities ?? [];

    for (const k of world.kingdoms) {
      if (k.population <= 0) continue;
      const anchor = project(k.capitalX, k.capitalY - (view.lod === "strategic" ? 1.8 : 2.6));
      const plaque = this.kingdomPlaque(k.id);
      this.live.add(`k:${k.id}`);
      this.position(plaque, anchor, bannerAlpha, fontSize, view);
      const eraDef = EPOCHS[k.era ?? 1] ?? EPOCHS[1];
      const text = `${k.name} [${eraDef.roman}]`;
      if (plaque.lastText !== `${text}|${k.population}`) {
        setPlaqueText(plaque, text, k.population);
      }
      if (plaque.lastColor !== k.borderColor) {
        plaque.box.style.borderColor = k.borderColor;
        plaque.crestBase?.setAttribute("fill", k.borderColor);
        plaque.lastColor = k.borderColor;
      }
      if (plaque.lastAccent !== eraDef.accent) {
        for (const rect of plaque.crestAccents) rect.setAttribute("fill", eraDef.accent);
        plaque.lastAccent = eraDef.accent;
      }
      const atWar = k.wars.length > 0;
      if (plaque.lastWar !== atWar) {
        plaque.war.style.display = atWar ? "" : "none";
        plaque.lastWar = atWar;
      }
      const alliance = alliances.find((a) => a.memberIds.includes(k.id)) ?? null;
      const allianceColor = alliance?.color ?? "";
      if (plaque.lastAlliance !== allianceColor) {
        if (plaque.alliance) {
          plaque.alliance.style.display = alliance ? "" : "none";
          if (alliance) plaque.alliance.style.background = alliance.color;
        }
        plaque.lastAlliance = allianceColor;
      }
      const capCity = cities.find((c) => c.kingdomId === k.id && c.isCapital);
      const siege = capCity?.captureProgress ?? 0;
      const invader = siege > 2
        ? world.kingdoms.find((ik) => ik.id === capCity?.capturingKingdomId)?.borderColor ?? "#ef4444"
        : "";
      this.updateSiege(plaque, siege, invader);
    }

    for (const city of cities) {
      if (city.isCapital) continue;
      const k = world.kingdoms.find((kg) => kg.id === city.kingdomId);
      if (!k) continue;
      const anchor = project(city.tx, city.ty - (view.lod === "strategic" ? 1.5 : 2.1));
      const plaque = this.cityPlaque(city.id);
      this.live.add(`c:${city.id}`);
      this.position(plaque, anchor, bannerAlpha, Math.max(10, Math.round(fontSize * 0.82)), view);
      const unrest = city.loyalty < 45;
      if (plaque.lastText !== `${city.name}|${city.population}`) {
        setPlaqueText(plaque, city.name, city.population);
      }
      const borderColor = unrest ? "#f97316" : k.borderColor;
      if (plaque.lastColor !== borderColor) {
        plaque.box.style.borderColor = borderColor;
        plaque.crestBase?.setAttribute("fill", k.borderColor);
        plaque.lastColor = borderColor;
      }
      if (plaque.unrest) {
        plaque.unrest.style.display = unrest ? "" : "none";
        if (unrest && plaque.unrestBody) {
          plaque.unrestBody.setAttribute("fill", city.loyalty < 25 ? "#dc2626" : "#ea580c");
        }
      }
      const siege = city.captureProgress ?? 0;
      const invader = siege > 2
        ? world.kingdoms.find((ik) => ik.id === city.capturingKingdomId)?.borderColor ?? "#ef4444"
        : "";
      this.updateSiege(plaque, siege, invader);
    }

    for (const [key, plaque] of this.plaques) {
      if (!this.live.has(key)) plaque.root.style.display = "none";
    }
  }

  destroy(): void {
    this.root.remove();
    this.plaques.clear();
  }

  private position(
    plaque: Plaque,
    anchor: { x: number; y: number },
    alpha: number,
    fontSize: number,
    view: LabelView,
  ): void {
    const onScreen =
      anchor.x > -160 && anchor.x < view.width + 160 && anchor.y > -80 && anchor.y < view.height + 80;
    plaque.root.style.display = onScreen ? "" : "none";
    if (!onScreen) return;
    plaque.root.style.opacity = String(alpha.toFixed(2));
    plaque.root.style.fontSize = `${fontSize}px`;
    plaque.root.style.transform = `translate(${Math.round(anchor.x)}px, ${Math.round(anchor.y)}px) translate(-50%, -50%)`;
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
      lastSiege: -1, lastInvader: "",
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
      lastSiege: -1, lastInvader: "",
    };
    this.plaques.set(key, plaque);
    return plaque;
  }
}