/**
 * Tiny DOM helpers. The interface is plain elements — no framework, no
 * virtual DOM — with `el()` covering the handful of property shapes the UI
 * needs and `svg()` inlining crisp markup strings.
 */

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
      } else if (key === "style" && typeof value === "object") {
        Object.assign(node.style, value as Record<string, string>);
      } else if (key.startsWith("on") && typeof value === "function") {
        node.addEventListener(key.slice(2).toLowerCase(), value as EventListener);
      } else if (value === true) {
        node.setAttribute(key, "");
      } else {
        node.setAttribute(key, String(value));
      }
    }
  }
  for (const child of children) {
    if (child != null) node.append(child);
  }
  return node;
}

export function clearChildren(node: Element): void {
  node.replaceChildren();
}

/** Inline an SVG markup string as a single node. */
export function svg(markup: string): HTMLElement {
  const holder = document.createElement("span");
  holder.className = "ib-svg";
  holder.innerHTML = markup;
  return holder;
}

/** Format an integer with thin spaces like the PL locale, dots for EN. */
export function formatNumber(value: number, lang: string): string {
  return value.toLocaleString(lang === "pl" ? "pl-PL" : "en-US");
}
