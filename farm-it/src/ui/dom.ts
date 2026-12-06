/** Minimalne helpery DOM dla warstwy UI — zwięzłe, bez abstrakcji komponentowej. */

export type Child = Node | string | number | null | undefined | false;

export interface ElementProps {
  id?: string;
  className?: string;
  type?: string;
  text?: string;
  attrs?: Record<string, string | number | boolean | null | undefined>;
  dataset?: Record<string, string | number | boolean | null | undefined>;
  style?: string;
  listeners?: Record<string, EventListenerOrEventListenerObject>;
}

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: ElementProps = {},
  children: Child[] = [],
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (props.id !== undefined) node.id = props.id;
  if (props.className) node.className = props.className;
  if (props.type !== undefined) node.setAttribute('type', props.type);
  if (props.text !== undefined) node.textContent = props.text;
  if (props.style) node.setAttribute('style', props.style);
  if (props.attrs) setAttrs(node, props.attrs);
  if (props.dataset) {
    for (const [key, value] of Object.entries(props.dataset)) setDataset(node, key, value);
  }
  if (props.listeners) {
    for (const [type, listener] of Object.entries(props.listeners)) node.addEventListener(type, listener);
  }
  appendChildren(node, children);
  return node;
}

export function setAttr(node: Element, name: string, value: string | number | boolean | null | undefined): void {
  if (value === null || value === undefined || value === false) node.removeAttribute(name);
  else node.setAttribute(name, value === true ? '' : String(value));
}

export function setAttrs(node: Element, attrs: Record<string, string | number | boolean | null | undefined>): void {
  for (const [name, value] of Object.entries(attrs)) setAttr(node, name, value);
}

export function setDataset(
  node: HTMLElement,
  key: string,
  value: string | number | boolean | null | undefined,
): void {
  if (value === null || value === undefined) delete node.dataset[key];
  else node.dataset[key] = String(value);
}

export function on<T extends Event>(
  node: EventTarget,
  type: string,
  handler: (event: T) => void,
): () => void {
  const listener = (event: Event) => handler(event as T);
  node.addEventListener(type, listener);
  return () => node.removeEventListener(type, listener);
}

export function appendChildren(node: Element | DocumentFragment, children: Child[]): void {
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    node.append(typeof child === 'string' || typeof child === 'number' ? document.createTextNode(String(child)) : child);
  }
}

export function clear(node: Element): void {
  node.replaceChildren();
}

export function frag(children: Child[]): DocumentFragment {
  const fragment = document.createDocumentFragment();
  appendChildren(fragment, children);
  return fragment;
}
