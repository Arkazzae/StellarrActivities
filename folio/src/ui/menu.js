import { h } from "./dom.js";
import { icon } from "./icons.js";

/*
 * Floating layers: menus and popovers. One is open at a time; a click
 * outside or Escape closes it. Menus can be driven from outside (the slash
 * menu keeps the caret in the text and forwards keys).
 */
let open = null;

export const closeFloating = () => {
  const current = open;
  open = null;
  current?.close();
};

export const floatingOpen = () => open !== null;

const layer = () => document.getElementById("layer") ?? document.body;

const place = (el, anchor, { align = "start", gap = 6, side = "below" } = {}) => {
  const rect = anchor instanceof Element ? anchor.getBoundingClientRect() : anchor;
  el.style.left = "0px";
  el.style.top = "0px";
  const box = el.getBoundingClientRect();
  const width = innerWidth;
  const height = innerHeight;
  let left = align === "end" ? rect.right - box.width : align === "center" ? rect.left + rect.width / 2 - box.width / 2 : rect.left;
  left = Math.max(8, Math.min(left, width - box.width - 8));
  let top = side === "above" ? rect.top - gap - box.height : rect.bottom + gap;
  if (side !== "above" && top + box.height > height - 8 && rect.top - gap - box.height > 8) top = rect.top - gap - box.height;
  if (side === "above" && top < 8) top = rect.bottom + gap;
  top = Math.max(8, Math.min(top, height - box.height - 8));
  el.style.left = Math.round(left) + "px";
  el.style.top = Math.round(top) + "px";
};

/** A popover holding `content`; returns { el, close }. */
export const popover = (anchor, content, { onClose, className = "", align, side, focus = true, label } = {}) => {
  closeFloating();
  const el = h("div", { class: "floating popover " + className, role: "dialog", "aria-label": label ?? null }, content);
  layer().append(el);
  place(el, anchor, { align, side });
  const outside = (event) => {
    if (!el.contains(event.target) && !(anchor instanceof Element && anchor.contains(event.target))) closeFloating();
  };
  const key = (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeFloating();
    }
  };
  setTimeout(() => document.addEventListener("pointerdown", outside, true), 0);
  el.addEventListener("keydown", key);
  const controller = {
    el,
    reposition: (next = anchor) => place(el, next, { align, side }),
    close() {
      document.removeEventListener("pointerdown", outside, true);
      el.remove();
      if (open === controller) open = null;
      onClose?.();
    },
  };
  open = controller;
  if (focus) queueMicrotask(() => el.querySelector("input, button, [tabindex]")?.focus({ preventScroll: true }));
  return controller;
};

/**
 * A menu of items: { label, icon, hint, run, danger, active, section }.
 * `driven: true` keeps focus where it is; call `key(event)` to steer it.
 */
export const menu = (anchor, items, { onClose, className = "", align, side, driven = false, label, empty } = {}) => {
  closeFloating();
  const list = h("div", { class: "menu-items", role: "menu", "aria-label": label ?? null });
  const el = h("div", { class: "floating menu " + className }, list);
  layer().append(el);
  let shown = [];
  let active = 0;
  const highlight = () => {
    shown.forEach((entry, index) => {
      entry.el.classList.toggle("is-active", index === active);
      entry.el.setAttribute("aria-selected", String(index === active));
    });
    shown[active]?.el.scrollIntoView({ block: "nearest" });
  };
  const choose = (entry) => {
    closeFloating();
    entry.item.run?.();
  };
  const render = (subset) => {
    list.replaceChildren();
    shown = [];
    let section = null;
    for (const item of subset) {
      if (item.section && item.section !== section) {
        section = item.section;
        list.append(h("div", { class: "menu-section" }, section));
      }
      const button = h("button", {
        type: "button",
        class: "menu-item" + (item.danger ? " is-danger" : "") + (item.active ? " is-on" : ""),
        role: "menuitem",
        tabindex: driven ? "-1" : "0",
      },
      item.icon ? (item.icon instanceof Node ? item.icon : icon(item.icon)) : h("span", { class: "menu-gap" }),
      h("span", { class: "menu-label" }, item.label, item.detail ? h("small", {}, item.detail) : null),
      item.hint ? h("kbd", {}, item.hint) : null);
      const entry = { item, el: button };
      button.addEventListener("pointerdown", (event) => event.preventDefault());
      button.addEventListener("click", () => choose(entry));
      button.addEventListener("pointermove", () => {
        const index = shown.indexOf(entry);
        if (index !== active) {
          active = index;
          highlight();
        }
      });
      shown.push(entry);
      list.append(button);
    }
    if (!shown.length && empty) list.append(h("div", { class: "menu-empty" }, empty));
    active = Math.min(active, Math.max(0, shown.length - 1));
    highlight();
  };
  render(items);
  place(el, anchor, { align, side });

  const key = (event) => {
    if (event.key === "ArrowDown" || (event.key === "Tab" && !event.shiftKey)) {
      active = shown.length ? (active + 1) % shown.length : 0;
      highlight();
    } else if (event.key === "ArrowUp" || (event.key === "Tab" && event.shiftKey)) {
      active = shown.length ? (active - 1 + shown.length) % shown.length : 0;
      highlight();
    } else if (event.key === "Enter") {
      if (!shown[active]) return false;
      choose(shown[active]);
    } else if (event.key === "Escape") closeFloating();
    else return false;
    event.preventDefault();
    event.stopPropagation();
    return true;
  };
  const outside = (event) => {
    if (!el.contains(event.target)) closeFloating();
  };
  setTimeout(() => document.addEventListener("pointerdown", outside, true), 0);
  if (!driven) el.addEventListener("keydown", key);
  const controller = {
    el,
    key,
    get count() {
      return shown.length;
    },
    filter(subset) {
      active = 0;
      render(subset);
      place(el, anchor, { align, side });
    },
    reposition: (next) => place(el, next ?? anchor, { align, side }),
    close() {
      document.removeEventListener("pointerdown", outside, true);
      el.remove();
      if (open === controller) open = null;
      onClose?.();
    },
  };
  open = controller;
  if (!driven) queueMicrotask(() => shown[0]?.el.focus({ preventScroll: true }));
  return controller;
};

/** A small confirmation popover; resolves true when confirmed. */
export const confirmPopover = (anchor, { text, confirm, danger = true }) => new Promise((resolve) => {
  let answered = false;
  const finish = (value) => {
    if (answered) return;
    answered = true;
    resolve(value);
    closeFloating();
  };
  const yes = h("button", { type: "button", class: "button " + (danger ? "is-danger" : "is-primary"), onclick: () => finish(true) }, confirm);
  popover(anchor, h("div", { class: "confirm" }, h("p", {}, text), h("div", { class: "row-end" }, yes)), {
    onClose: () => finish(false),
    className: "is-confirm",
    align: "end",
  });
});
