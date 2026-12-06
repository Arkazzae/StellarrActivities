/**
 * Tiny DOM helpers and the pixel-icon renderer.
 *
 * The interface is built from plain elements — no framework, no virtual DOM —
 * with `el()` covering the handful of property shapes the UI needs, and
 * `iconNode()` turning a pixel-row matrix from `art/icons.ts` into a
 * crisp-edged SVG badge for the toolbar and buttons.
 */

import { ICONS } from "../render/art/icons.ts";

type PropValue =
  | string
  | number
  | boolean
  | null
  | undefined
  | ((event: Event) => void)
  | { [key: string]: string };

type Props = Record<string, PropValue>;

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Props | null,
  ...children: Array<Node | string | null | undefined>
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (props) {
    for (const [key, value] of Object.entries(props)) {
      if (value == null || value === false) continue;
      if (key === "class") {
        node.className = String(value);
      } else if (key === "dataset") {
        Object.assign(node.dataset, value as Record<string, string>);
      } else if (key.startsWith("on") && typeof value === "function") {
        node.addEventListener(key.slice(2).toLowerCase(), value as EventListener);
      } else if (value === true) {
        node.setAttribute(key, "");
      } else {
        node.setAttribute(key, String(value));
      }
    }
  }
  appendChildren(node, children);
  return node;
}

export function appendChildren(
  parent: Element,
  children: Array<Node | string | null | undefined>,
): void {
  for (const child of children) {
    if (child != null) parent.append(child);
  }
}

export function clearChildren(node: Element): void {
  node.replaceChildren();
}

const svgCache = new Map<string, string>();

/** Crisp-edged SVG markup for a pixel-row icon, cached per id and size. */
export function iconSvg(id: string, size: number): string {
  const key = `${id}|${size}`;
  const cached = svgCache.get(key);
  if (cached) return cached;
  const def = ICONS[id];
  if (!def) return "";
  const width = def.rows[0]?.length ?? 0;
  const height = def.rows.length;
  const rects: string[] = [];
  for (let y = 0; y < height; y++) {
    const row = def.rows[y];
    for (let x = 0; x < width; x++) {
      const char = row[x];
      if (char === "." || char === " ") continue;
      const fill = def.palette[char];
      if (!fill) continue;
      rects.push(`<rect x="${x}" y="${y}" width="1" height="1" fill="${fill}"/>`);
    }
  }
  const svg =
    `<svg viewBox="0 0 ${width} ${height}" width="${size}" height="${size}" ` +
    `shape-rendering="crispEdges" aria-hidden="true">${rects.join("")}</svg>`;
  svgCache.set(key, svg);
  return svg;
}

/** A badge element holding the icon markup. */
export function iconNode(id: string, size: number, className = ""): HTMLElement {
  const holder = document.createElement("span");
  holder.className = className ? `pd-icon ${className}` : "pd-icon";
  holder.innerHTML = iconSvg(id, size);
  return holder;
}