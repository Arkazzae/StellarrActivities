/**
 * Tiny DOM helpers and the pixel-icon renderer.
 *
 * The interface is built from plain elements — no framework, no virtual DOM —
 * with `el()` covering the handful of property shapes the UI needs, and
 * `iconNode()` turning a finished 16×16 icon from `art/icons.ts` into a
 * crisp-edged SVG for the toolbar and buttons.
 */

import { ICON_GRID, iconPixels } from "../render/art/icons.ts";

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

/**
 * Crisp-edged SVG markup for an icon, cached per id and size. Draw it at a
 * whole multiple of 16 px (32 in a slot, 48 in a card) so pixels stay square.
 */
export function iconSvg(id: string, size: number): string {
  const key = `${id}|${size}`;
  const cached = svgCache.get(key);
  if (cached) return cached;
  const pixels = iconPixels(id);
  if (!pixels) return "";
  const rects = pixels.map(([x, y, fill]) => `<rect x="${x}" y="${y}" width="1" height="1" fill="${fill}"/>`);
  const svg =
    `<svg viewBox="0 0 ${ICON_GRID} ${ICON_GRID}" width="${size}" height="${size}" ` +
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