import { PageEditor } from "../editor/editor.js";
import { ago, plural, t } from "../i18n.js";
import { cleanBody, filesOf } from "../model/blocks.js";
import { toMarkdown } from "../model/markdown.js";
import { plain } from "../model/runs.js";
import { FileUrls } from "../store/files.js";
import { templates } from "../templates.js";
import { avatar, copyToClipboard, download, formatBytes, h, modKey, MOD } from "./dom.js";
import { icon, pageIcon } from "./icons.js";
import { closeFloating, confirmPopover, floatingOpen, menu, popover } from "./menu.js";

const fold = (text) => String(text ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ł/g, "l");
const MAX_BODY = 64 * 1024;
const byteSize = (value) => new TextEncoder().encode(JSON.stringify(value)).length;

/**
 * The whole activity: sidebar with the channel's and one's own pages, and the
 * open page. `scopes` maps "channel" / "mine" to a started Scope.
 */
export class App {
  constructor(root, { session, scopes, presence, prefs }) {
    this.root = root;
    this.session = session;
    this.scopes = scopes;
    this.presence = presence;
    this.prefs = prefs;
    this.me = session.context.me.id;
    this.urls = new Map(Object.entries(scopes).map(([name, scope]) => [name, new FileUrls(scope.files)]));
    this.view = { kind: "home" };
    this.editor = null;
    this.expanded = new Set(prefs.get().open ?? []);
    /** Where the home page's templates put a new page, when there is a choice. */
    this.homeScope = scopes.channel ? "channel" : "mine";
    this.readOnly = new Set();
    this.searchIndex = new Map();
    this.build();
    this.renderSidebar();
    const last = prefs.get().last;
    if (last && this.scopes[last.s]?.meta(last.p) && !this.scopes[last.s].inTrash(last.p)) this.open(last.s, last.p);
    else this.showHome();
  }

  /* ---------- frame ---------- */

  build() {
    this.tree = h("nav", { class: "tree", "aria-label": t("Strony") });
    this.searchButton = h("button", { type: "button", class: "side-row", onclick: () => this.search() },
      icon("search", { size: 17 }), h("span", {}, t("Szukaj")), h("kbd", {}, MOD + "+K"));
    this.homeButton = h("button", { type: "button", class: "side-row", onclick: () => this.showHome() },
      icon("clock", { size: 17 }), h("span", {}, t("Ostatnie")));
    this.trashButton = h("button", { type: "button", class: "side-row", onclick: () => this.showTrash() },
      icon("trash", { size: 17 }), h("span", {}, t("Kosz")));
    const place = t("Dokumenty i notatki");
    this.sidebar = h("aside", { class: "sidebar", "aria-label": t("Nawigacja") },
      h("div", { class: "brand" },
        h("span", { class: "brand-mark", "aria-hidden": "true" }, h("span", {}, "F")),
        h("span", { class: "brand-text" }, h("strong", {}, "Folio"), h("small", {}, place)),
        h("button", { type: "button", class: "icon-button only-narrow", "aria-label": t("Zamknij panel"), onclick: () => this.toggleSidebar(false) }, icon("close"))),
      h("div", { class: "side-actions" }, this.searchButton, this.homeButton),
      this.tree,
      h("div", { class: "side-foot" }, this.trashButton));
    this.crumbs = h("div", { class: "crumbs" });
    this.peopleBar = h("div", { class: "people-bar" });
    this.status = h("span", { class: "status", "aria-live": "polite" });
    this.pageMenuButton = h("button", { type: "button", class: "icon-button", "aria-label": t("Więcej"), onclick: (event) => this.pageMenu(event.currentTarget) }, icon("more"));
    this.topbar = h("header", { class: "topbar" },
      h("button", { type: "button", class: "icon-button only-narrow", "aria-label": t("Pokaż strony"), onclick: () => this.toggleSidebar(true) }, icon("menu")),
      this.crumbs, h("div", { class: "topbar-end" }, this.status, this.peopleBar, this.pageMenuButton));
    this.banner = h("div", { class: "banner", hidden: true, role: "status" });
    this.content = h("div", { class: "content" });
    this.scroll = h("div", { class: "main-scroll" }, this.banner, this.content);
    this.main = h("main", { class: "main" }, this.topbar, this.scroll);
    this.toasts = h("div", { class: "toasts", role: "status", "aria-live": "polite" });
    this.shade = h("div", { class: "shade", onclick: () => this.toggleSidebar(false) });
    this.root.replaceChildren(h("div", { class: "app" }, this.sidebar, this.shade, this.main), this.toasts, h("div", { id: "layer" }));
    document.addEventListener("keydown", (event) => this.globalKey(event));
  }

  toggleSidebar(open) {
    this.root.querySelector(".app").classList.toggle("is-side-open", open);
  }

  globalKey(event) {
    const mod = modKey(event);
    const key = event.key.toLowerCase();
    // Mod+K inside text makes a link, so there it takes Mod+P or Mod+Shift+K to search.
    if (mod && (key === "p" || (key === "k" && !event.target.closest?.(".text"))) && !event.shiftKey) {
      event.preventDefault();
      this.search();
    } else if (mod && key === "k" && event.shiftKey) {
      event.preventDefault();
      this.search();
    } else if (event.altKey && (key === "n" || event.code === "KeyN")) {
      event.preventDefault();
      void this.newPage(this.defaultScope());
    } else if (mod && key === "\\") {
      event.preventDefault();
      this.root.querySelector(".app").classList.toggle("is-side-hidden");
    }
  }

  defaultScope() {
    if (this.view.kind === "page") return this.view.scope;
    // Elsewhere a new page goes where the home page's switch points.
    return this.scopes[this.homeScope] ? this.homeScope : Object.keys(this.scopes)[0];
  }

  toast(text, { action, run } = {}) {
    const item = h("div", { class: "toast" }, h("span", {}, text));
    if (action) {
      const button = h("button", { type: "button", class: "toast-action" }, action);
      button.addEventListener("click", () => {
        item.remove();
        run();
      });
      item.append(button);
    }
    this.toasts.append(item);
    setTimeout(() => item.classList.add("is-leaving"), action ? 6000 : 3500);
    setTimeout(() => item.remove(), action ? 6400 : 3900);
  }

  /* ---------- sidebar ---------- */

  renderSidebarSoon() {
    if (this.sidebarFrame) return;
    this.sidebarFrame = requestAnimationFrame(() => {
      this.sidebarFrame = null;
      this.renderSidebar();
    });
  }

  renderSidebar() {
    const sections = [];
    const viewing = this.presence?.pages() ?? new Map();
    for (const name of ["channel", "mine"]) {
      const scope = this.scopes[name];
      if (!scope) continue;
      const label = name === "channel" ? t("Wspólne") : t("Prywatne");
      const add = h("button", { type: "button", class: "icon-button is-small", "aria-label": name === "channel" ? t("Nowa wspólna strona") : t("Nowa prywatna strona"), title: t("Nowa strona") }, icon("plus", { size: 16 }));
      add.addEventListener("click", () => void this.newPage(name));
      const list = h("div", { class: "tree-list", role: "tree", "aria-label": label });
      const roots = scope.children(null);
      for (const page of roots) list.append(this.treeItem(scope, page, 0, name === "channel" ? viewing : new Map()));
      if (!roots.length) {
        list.append(h("button", { type: "button", class: "tree-empty", onclick: () => void this.newPage(name) },
          scope.loaded ? (name === "channel" ? t("Dodaj pierwszą wspólną stronę") : t("Dodaj stronę tylko dla siebie")) : t("Wczytywanie…")));
      }
      sections.push(h("section", { class: "tree-section", "data-scope": name },
        h("header", { class: "tree-head" }, icon(name === "channel" ? "voice" : "lock", { size: 14 }), h("span", {}, label), add), list));
    }
    this.tree.replaceChildren(...sections);
  }

  treeItem(scope, page, level, viewing) {
    const children = scope.children(page.id);
    const key = scope.name + ":" + page.id;
    const open = this.expanded.has(key);
    const current = this.view.kind === "page" && this.view.scope === scope.name && this.view.id === page.id;
    const twisty = h("button", { type: "button", class: "twisty" + (children.length ? "" : " is-leaf"), "aria-label": open ? t("Zwiń") : t("Rozwiń"), tabindex: "-1" }, icon("chevron", { size: 14 }));
    twisty.addEventListener("click", (event) => {
      event.stopPropagation();
      if (open) this.expanded.delete(key);
      else this.expanded.add(key);
      this.savePrefs();
      this.renderSidebar();
    });
    const link = h("button", { type: "button", class: "tree-link", "aria-current": current ? "page" : null },
      pageIcon(page.meta.icon, { size: 17 }), h("span", { class: "tree-title" }, page.meta.title || t("Bez tytułu")));
    link.addEventListener("click", () => {
      this.open(scope.name, page.id);
      this.toggleSidebar(false);
    });
    link.addEventListener("pointerdown", (event) => this.treeDrag(event, scope, page));
    const people = viewing.get(page.id) ?? [];
    const add = h("button", { type: "button", class: "icon-button is-small", title: t("Nowa podstrona"), "aria-label": t("Nowa podstrona") }, icon("plus", { size: 15 }));
    add.addEventListener("click", (event) => {
      event.stopPropagation();
      this.expanded.add(key);
      void this.newPage(scope.name, { parent: page.id });
    });
    const more = h("button", { type: "button", class: "icon-button is-small", title: t("Więcej"), "aria-label": t("Więcej") }, icon("more", { size: 15 }));
    more.addEventListener("click", (event) => {
      event.stopPropagation();
      this.pageActions(scope.name, page.id, more);
    });
    const row = h("div", {
      class: "tree-row" + (current ? " is-current" : ""),
      style: { "--level": String(level) },
      "data-scope": scope.name,
      "data-id": page.id,
    }, twisty, link,
    people.length ? h("span", { class: "tree-people" }, ...people.slice(0, 3).map((person) => avatar(person, 16))) : null,
    h("span", { class: "tree-actions" }, add, more));
    const item = h("div", { class: "tree-item", role: "treeitem", "aria-expanded": children.length ? String(open) : null, "aria-selected": String(current) }, row);
    if (open && children.length) {
      const group = h("div", { role: "group" });
      for (const child of children) group.append(this.treeItem(scope, child, level + 1, viewing));
      item.append(group);
    }
    return item;
  }

  /** Dragging a page in the sidebar: before, after or into another page of the same place. */
  treeDrag(event, scope, page) {
    if (event.button !== 0 || this.readOnly.has(scope.name)) return;
    const startY = event.clientY;
    let dragging = false;
    let target = null;
    const marker = h("div", { class: "tree-drop", hidden: true });
    const move = (moveEvent) => {
      if (!dragging && Math.abs(moveEvent.clientY - startY) < 5) return;
      if (!dragging) {
        dragging = true;
        this.tree.append(marker);
        this.tree.classList.add("is-dragging");
      }
      const row = document.elementFromPoint(moveEvent.clientX, moveEvent.clientY)?.closest?.(".tree-row");
      if (!row || row.dataset.scope !== scope.name || row.dataset.id === page.id) {
        target = null;
        marker.hidden = true;
        return;
      }
      const box = row.getBoundingClientRect();
      const offset = (moveEvent.clientY - box.top) / box.height;
      const where = offset < 0.28 ? "before" : offset > 0.72 ? "after" : "inside";
      target = { id: row.dataset.id, where };
      const treeBox = this.tree.getBoundingClientRect();
      marker.hidden = false;
      marker.className = "tree-drop is-" + where;
      marker.style.top = Math.round((where === "after" ? box.bottom : box.top) - treeBox.top + this.tree.scrollTop) + "px";
      marker.style.height = where === "inside" ? box.height + "px" : "";
    };
    const up = () => {
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", up);
      marker.remove();
      this.tree.classList.remove("is-dragging");
      if (!dragging || !target) return;
      const suppress = (clickEvent) => {
        clickEvent.stopPropagation();
        clickEvent.preventDefault();
      };
      window.addEventListener("click", suppress, { capture: true, once: true });
      setTimeout(() => window.removeEventListener("click", suppress, { capture: true }), 0);
      const other = scope.meta(target.id);
      if (!other) return;
      let moved;
      if (target.where === "inside") {
        moved = scope.move(page.id, target.id, null);
        this.expanded.add(scope.name + ":" + target.id);
      } else {
        const siblings = scope.children(other.parent).filter((item) => item.id !== page.id);
        const at = siblings.findIndex((item) => item.id === target.id);
        const before = target.where === "before" ? target.id : siblings[at + 1]?.id ?? null;
        moved = scope.move(page.id, other.parent, before);
      }
      if (!moved) this.toast(t("Strony nie można przenieść do jej własnej podstrony."));
      this.renderSidebar();
      this.renderCrumbs();
    };
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", up);
  }

  savePrefs() {
    this.prefs.set({ open: [...this.expanded].slice(-300) });
  }

  /* ---------- pages ---------- */

  async newPage(scopeName, { parent = null, template = null, focusTitle = true } = {}) {
    const scope = this.scopes[scopeName];
    if (!scope) return null;
    // The page opens once the server has it; until then keystrokes must not land in the page still on screen.
    if (focusTitle && this.root.contains(document.activeElement)) document.activeElement.blur();
    try {
      const id = await scope.create({
        parent,
        title: template?.title ?? "",
        icon: template?.icon ?? "",
        blocks: template ? template.blocks() : null,
      });
      if (parent) this.expanded.add(scopeName + ":" + parent);
      this.open(scopeName, id, { focusTitle });
      return id;
    } catch (error) {
      this.storageError(scopeName, error?.code);
      return null;
    }
  }

  async open(scopeName, id, { focusTitle = false } = {}) {
    const scope = this.scopes[scopeName];
    if (!scope?.meta(id)) return;
    this.closeEditor();
    this.view = { kind: "page", scope: scopeName, id };
    this.prefs.set({ last: { s: scopeName, p: id } });
    // Show the way down to it in the sidebar.
    for (let parent = scope.meta(id).parent; parent; parent = scope.meta(parent)?.parent) this.expanded.add(scopeName + ":" + parent);
    this.renderSidebar();
    this.renderCrumbs();
    this.content.replaceChildren(h("div", { class: "page-loading" }, t("Wczytywanie strony…")));
    this.pageMenuButton.hidden = false;
    let record;
    try {
      record = await scope.open(id);
    } catch (error) {
      this.content.replaceChildren(h("div", { class: "empty" }, h("p", {}, t("Nie udało się wczytać strony."))));
      this.storageError(scopeName, error?.code);
      return;
    }
    if (this.view.kind !== "page" || this.view.id !== id) return;
    this.content.replaceChildren();
    this.editor = new PageEditor(this.content, {
      record,
      meta: () => scope.meta(id),
      readOnly: this.readOnly.has(scopeName),
      files: scope.files,
      urls: this.urls.get(scopeName),
      pageMeta: (page) => scope.meta(page),
      onTitle: (title) => {
        scope.editMeta(id, (meta) => ({ ...meta, title }));
        this.renderCrumbs();
      },
      onIcon: (value) => {
        scope.editMeta(id, (meta) => ({ ...meta, icon: value }));
        this.editor?.refreshMeta();
      },
      onOpen: (page, options) => this.open(scopeName, page, options),
      onNewSubpage: async () => {
        const created = await scope.create({ parent: id });
        this.expanded.add(scopeName + ":" + id);
        return created;
      },
      onFocusBlock: (block) => this.presence?.set(scopeName === "channel" ? id : null, scopeName === "channel" ? block : null),
      onChange: () => this.updateStatus(),
      toast: (text) => this.toast(text),
    });
    this.presence?.set(scopeName === "channel" ? id : null, null);
    this.updateBanner();
    this.updatePeople();
    this.updateStatus();
    this.scroll.scrollTop = 0;
    if (focusTitle) this.editor.titleEl.focus();
    scope.forget(new Set([id]));
  }

  closeEditor() {
    this.editor?.destroy();
    this.editor = null;
    this.banner.hidden = true;
    this.peopleBar.replaceChildren();
    this.status.textContent = "";
  }

  renderCrumbs() {
    if (this.view.kind !== "page") {
      this.crumbs.replaceChildren(h("span", { class: "crumb is-current" }, this.view.kind === "trash" ? t("Kosz") : t("Ostatnie")));
      return;
    }
    const scope = this.scopes[this.view.scope];
    const chain = [];
    for (let at = this.view.id, guard = 0; at && guard < 20; at = scope.meta(at)?.parent, guard += 1) chain.unshift(at);
    const parts = [h("span", { class: "crumb is-place" }, icon(this.view.scope === "channel" ? "voice" : "lock", { size: 14 }), this.view.scope === "channel" ? t("Wspólne") : t("Prywatne"))];
    chain.forEach((id, index) => {
      const meta = scope.meta(id);
      const last = index === chain.length - 1;
      const crumb = h(last ? "span" : "button", { type: last ? null : "button", class: "crumb" + (last ? " is-current" : "") }, pageIcon(meta?.icon ?? "", { size: 15 }), h("span", {}, meta?.title || t("Bez tytułu")));
      if (!last) crumb.addEventListener("click", () => this.open(this.view.scope, id));
      parts.push(h("span", { class: "crumb-sep", "aria-hidden": "true" }, "/"), crumb);
    });
    this.crumbs.replaceChildren(...parts);
  }

  updateStatus() {
    if (this.view.kind !== "page" || !this.editor) return;
    const scope = this.scopes[this.view.scope];
    const body = scope.bodies.get(this.view.id);
    const meta = scope.metas.get(this.view.id);
    const records = [body, meta].filter(Boolean);
    const error = records.find((record) => record.error)?.error;
    const size = body?.local ? byteSize(body.local) : 0;
    let text;
    let tone = "";
    if (this.readOnly.has(this.view.scope)) text = t("Tylko do odczytu");
    else if (error === "tooLarge") {
      text = t("Strona jest za duża, by ją zapisać");
      tone = "is-error";
    } else if (error) {
      text = t("Nie zapisano");
      tone = "is-error";
    } else if (records.some((record) => record.dirty || record.saving)) text = t("Zapisywanie…");
    else text = t("Zapisano");
    if (!error && size > MAX_BODY * 0.85) {
      text += " · " + t("strona zajmuje {n}% miejsca", { n: Math.round((size / MAX_BODY) * 100) });
      tone = "is-warning";
    }
    this.status.textContent = text;
    this.status.className = "status " + tone;
    this.status.title = body?.updatedAt ? t("Ostatnia zmiana: {when}", { when: ago(body.updatedAt) }) : "";
  }

  updateBanner() {
    if (this.view.kind !== "page") return;
    const scope = this.scopes[this.view.scope];
    const parts = [];
    if (scope.inTrash(this.view.id)) {
      const restore = h("button", { type: "button", class: "button is-quiet" }, t("Przywróć"));
      restore.addEventListener("click", () => {
        let id = this.view.id;
        while (scope.meta(id) && !scope.meta(id).trashed && scope.meta(id).parent) id = scope.meta(id).parent;
        scope.restore(id);
        this.updateBanner();
        this.renderSidebar();
      });
      parts.push(icon("trash", { size: 16 }), h("span", {}, t("Ta strona jest w koszu.")), restore);
    } else if (this.readOnly.has(this.view.scope)) {
      parts.push(icon("lock", { size: 16 }), h("span", {}, t("Możesz czytać, ale nie zmieniać stron tego kanału.")));
    }
    this.banner.hidden = !parts.length;
    this.banner.replaceChildren(...parts);
  }

  updatePeople() {
    if (this.view.kind !== "page" || this.view.scope !== "channel" || !this.presence) {
      this.peopleBar.replaceChildren();
      this.editor?.setPeople([]);
      return;
    }
    const people = this.presence.on(this.view.id);
    this.peopleBar.replaceChildren(...people.slice(0, 5).map(({ person }) => avatar(person, 26)));
    if (people.length > 5) this.peopleBar.append(h("span", { class: "people-more" }, "+" + (people.length - 5)));
    this.editor?.setPeople(people);
  }

  presenceChanged() {
    this.updatePeople();
    this.renderSidebarSoon();
  }

  /* ---------- storage events ---------- */

  /** From a Scope: something changed on the server or locally. */
  changed(what, { scope, id, kind, record }) {
    const open = this.view.kind === "page" && this.view.scope === scope?.name;
    if (what === "tree" || what === "meta") {
      this.renderSidebarSoon();
      if (open) {
        this.renderCrumbs();
        this.editor?.refreshMeta();
        this.updateBanner();
      }
      if (what === "meta" && kind === "deleted" && open && this.view.id === id) this.pageGone();
    }
    if (what === "body" && open && this.view.id === id) {
      if (kind === "local") this.editor?.refresh();
      if (kind === "deleted") this.pageGone(record);
    }
    if ((what === "body" || what === "meta") && kind === "error") this.storageError(scope.name, record.error);
    if (open) this.updateStatus();
    if (what === "body" && scope) this.searchIndex.delete(scope.name);
  }

  pageGone(record) {
    const scopeName = this.view.scope;
    const local = record?.local ?? this.editor?.record.local;
    const meta = this.scopes[scopeName]?.metas.get(this.view.id)?.local;
    this.closeEditor();
    this.showHome();
    if (local && plain((local.blocks ?? []).flatMap((block) => block.text ?? [])).trim()) {
      this.toast(t("Ktoś usunął otwartą stronę."), {
        action: t("Zachowaj kopię"),
        run: () => void this.newPage(scopeName, { template: { title: meta?.title ?? "", icon: meta?.icon ?? "", blocks: () => local.blocks } }),
      });
    } else this.toast(t("Ta strona została usunięta."));
  }

  storageError(scopeName, code) {
    if (code === "readOnly" || code === "permission") {
      if (!this.readOnly.has(scopeName)) {
        this.readOnly.add(scopeName);
        this.toast(code === "permission" ? t("Ta aktywność nie ma zgody na zapisywanie danych.") : t("Możesz tylko czytać strony tego kanału."));
        this.editor?.setReadOnly(this.view.scope === scopeName);
        this.updateBanner();
      }
      return;
    }
    const messages = {
      tooLarge: t("Strona przekracza 64 KB i nie zapisze się. Przenieś część treści na podstronę."),
      quota: t("Brak miejsca: osiągnięto limit stron tej aktywności."),
      unavailable: t("Ten Stellarr nie przechowuje danych aktywności."),
      failed: t("Nie udało się zapisać. Sprawdź połączenie."),
      rateLimited: t("Za dużo zmian naraz. Spróbuję ponownie."),
    };
    const now = Date.now();
    if (this.lastError?.code === code && now - this.lastError.at < 8000) return;
    this.lastError = { code, at: now };
    this.toast(messages[code] ?? messages.failed);
  }

  /* ---------- page actions ---------- */

  pageMenu(anchor) {
    if (this.view.kind !== "page") return;
    this.pageActions(this.view.scope, this.view.id, anchor, { inPage: true });
  }

  pageActions(scopeName, id, anchor, { inPage = false } = {}) {
    const scope = this.scopes[scopeName];
    const meta = scope.meta(id);
    if (!meta) return;
    const other = scopeName === "channel" ? "mine" : "channel";
    const writable = !this.readOnly.has(scopeName);
    const items = [];
    if (writable) items.push({ label: t("Nowa podstrona"), icon: "plus", run: () => void this.newPage(scopeName, { parent: id }) });
    if (this.scopes[other] && !this.readOnly.has(other)) {
      items.push({
        label: other === "channel" ? t("Kopiuj do wspólnych") : t("Kopiuj do prywatnych"),
        detail: other === "channel" ? t("zobaczą ją wszyscy w kanale") : t("tylko dla ciebie"),
        icon: other === "channel" ? "share" : "lock",
        run: () => void this.copyPage(scopeName, id, other),
      });
    }
    if (writable) items.push({ label: t("Duplikuj"), icon: "duplicate", run: () => void this.duplicatePage(scopeName, id) });
    if (inPage && writable) items.push({ label: meta.wide ? t("Zwykła szerokość") : t("Pełna szerokość"), icon: meta.wide ? "narrow" : "wide", run: () => {
      scope.editMeta(id, (value) => ({ ...value, wide: !value.wide }));
      this.editor?.refreshMeta();
    } });
    items.push(
      { label: t("Pobierz jako Markdown"), icon: "download", run: () => void this.exportPage(scopeName, id, "file") },
      { label: t("Kopiuj jako Markdown"), icon: "markdown", run: () => void this.exportPage(scopeName, id, "copy") },
    );
    if (writable) items.push({ label: t("Przenieś do kosza"), icon: "trash", danger: true, run: () => this.trashPage(scopeName, id) });
    menu(anchor, items, { align: inPage ? "end" : "start", label: t("Strona") });
  }

  trashPage(scopeName, id) {
    const scope = this.scopes[scopeName];
    scope.trash(id);
    if (this.view.kind === "page" && this.view.scope === scopeName && (this.view.id === id || scope.inTrash(this.view.id))) {
      this.closeEditor();
      this.showHome();
    }
    this.renderSidebar();
    this.toast(t("Przeniesiono do kosza."), { action: t("Cofnij"), run: () => {
      scope.restore(id);
      this.renderSidebar();
    } });
  }

  async bodyOf(scope, id) {
    const record = await scope.open(id);
    return record.local ?? cleanBody(null);
  }

  async exportPage(scopeName, id, how) {
    const scope = this.scopes[scopeName];
    const meta = scope.meta(id);
    const body = await this.bodyOf(scope, id);
    const markdown = toMarkdown({ title: meta.title || t("Bez tytułu"), blocks: body.blocks }, { pageTitle: (page) => scope.meta(page)?.title ?? "" });
    if (how === "copy") {
      if (copyToClipboard(markdown)) this.toast(t("Skopiowano Markdown"));
      return;
    }
    const name = (meta.title || t("Bez tytułu")).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").trim().slice(0, 80) || "folio";
    download(new Blob([markdown], { type: "text/markdown;charset=utf-8" }), name + ".md");
  }

  async duplicatePage(scopeName, id) {
    const scope = this.scopes[scopeName];
    const meta = scope.meta(id);
    const body = await this.bodyOf(scope, id);
    const created = await scope.create({ parent: meta.parent, after: id, title: (meta.title || t("Bez tytułu")) + " " + t("(kopia)"), icon: meta.icon, blocks: body.blocks.map((block) => ({ ...block })) }).catch((error) => {
      this.storageError(scopeName, error?.code);
      return null;
    });
    if (created) this.open(scopeName, created);
  }

  /** Copies a page to the other place; files go along as new files there. */
  async copyPage(fromName, id, toName) {
    const from = this.scopes[fromName];
    const to = this.scopes[toName];
    const meta = from.meta(id);
    const body = await this.bodyOf(from, id);
    const files = filesOf(body);
    const moved = new Map();
    if (files.length) this.toast(plural(files.length, "Kopiuję {n} plik…", "Kopiuję {n} pliki…", "Kopiuję {n} plików…"));
    for (const fileId of files) {
      try {
        const info = await from.files.info(fileId);
        const blob = await from.files.get(fileId);
        const stored = await to.files.put(blob, { name: info?.name ?? "plik", type: info?.type });
        moved.set(fileId, stored.id);
      } catch {
        // A file that cannot be copied stays behind; its block shows it is missing.
      }
    }
    const blocks = body.blocks.flatMap((block) => {
      if (block.type === "page") {
        const title = from.meta(block.page)?.title || t("Bez tytułu");
        return [{ id: block.id, type: "p", text: [{ t: "→ " + title }] }];
      }
      if (block.file?.id) return [{ ...block, file: { ...block.file, id: moved.get(block.file.id) ?? "" } }];
      return [block];
    });
    try {
      const created = await to.create({ title: meta.title, icon: meta.icon, blocks });
      this.toast(toName === "channel" ? t("Skopiowano do wspólnych.") : t("Skopiowano do prywatnych."), { action: t("Otwórz"), run: () => this.open(toName, created) });
      this.renderSidebar();
    } catch (error) {
      this.storageError(toName, error?.code);
    }
  }

  /* ---------- home, trash, search ---------- */

  showHome() {
    this.closeEditor();
    this.view = { kind: "home" };
    this.pageMenuButton.hidden = true;
    this.presence?.set(null, null);
    this.renderCrumbs();
    this.renderSidebar();
    const recent = [];
    for (const [name, scope] of Object.entries(this.scopes)) {
      for (const page of scope.pages()) if (!scope.inTrash(page.id)) recent.push({ scope: name, ...page });
    }
    recent.sort((x, y) => (y.updatedAt || 0) - (x.updatedAt || 0));
    const both = Boolean(this.scopes.channel && this.scopes.mine);
    const primary = this.scopes[this.homeScope] ? this.homeScope : Object.keys(this.scopes)[0];
    const startButtons = templates().map((template) => {
      const button = h("button", { type: "button", class: "template" }, pageIcon(template.icon, { size: 22 }), h("span", {}, template.title));
      button.addEventListener("click", () => void this.newPage(primary, { template, focusTitle: false }));
      return button;
    });
    const blank = h("button", { type: "button", class: "template is-blank" }, icon("plus", { size: 22 }), h("span", {}, t("Pusta strona")));
    blank.addEventListener("click", () => void this.newPage(primary));
    const loading = Object.values(this.scopes).some((scope) => !scope.loaded);
    const intro = this.scopes.channel
      ? t("„Wspólne” strony piszecie razem ze wszystkimi na tym kanale. „Prywatne” widzisz tylko ty, na każdym kanale i solo.")
      : t("Twoje dokumenty i notatki widzisz tylko ty, solo i na każdym kanale. Na kanale głosowym dochodzą strony wspólne z innymi.");
    // With both places open, the templates ask where the new page goes.
    const where = both ? h("div", { class: "where", role: "radiogroup", "aria-label": t("Gdzie utworzyć stronę") },
      ...["channel", "mine"].map((name) => {
        const option = h("button", { type: "button", class: "where-option", role: "radio", "aria-checked": String(name === primary) },
          icon(name === "channel" ? "voice" : "lock", { size: 14 }), name === "channel" ? t("Wspólne") : t("Prywatne"));
        option.addEventListener("click", () => {
          this.homeScope = name;
          this.showHome();
        });
        return option;
      })) : null;
    const list = h("div", { class: "recent" });
    for (const page of recent.slice(0, 12)) {
      const button = h("button", { type: "button", class: "recent-item" },
        pageIcon(page.meta.icon, { size: 20 }),
        h("span", { class: "recent-title" }, page.meta.title || t("Bez tytułu")),
        h("span", { class: "recent-where" }, icon(page.scope === "channel" ? "voice" : "lock", { size: 13 }), page.updatedAt ? ago(page.updatedAt) : ""));
      button.addEventListener("click", () => this.open(page.scope, page.id));
      list.append(button);
    }
    this.content.replaceChildren(h("section", { class: "home" },
      h("h1", { class: "home-title" }, t("Dokumenty i notatki")),
      h("p", { class: "home-intro" }, intro),
      h("div", { class: "home-row" }, h("h2", { class: "home-label" }, t("Zacznij od")), where),
      h("div", { class: "templates" }, blank, ...startButtons),
      recent.length ? h("h2", { class: "home-label" }, t("Ostatnio zmieniane")) : null,
      recent.length ? list : h("p", { class: "home-empty" }, loading ? t("Wczytywanie stron…") : t("Jeszcze nie ma tu stron."))));
  }

  showTrash() {
    this.closeEditor();
    this.view = { kind: "trash" };
    this.pageMenuButton.hidden = true;
    this.presence?.set(null, null);
    this.renderCrumbs();
    this.renderSidebar();
    this.toggleSidebar(false);
    const sections = [];
    for (const [name, scope] of Object.entries(this.scopes)) {
      const trashed = scope.pages().filter((page) => page.meta.trashed && !(page.meta.parent && scope.inTrash(page.meta.parent)));
      trashed.sort((x, y) => y.meta.trashed - x.meta.trashed);
      const writable = !this.readOnly.has(name);
      const rows = trashed.map((page) => {
        const restore = h("button", { type: "button", class: "button is-quiet" }, icon("restore", { size: 15 }), t("Przywróć"));
        restore.addEventListener("click", () => {
          scope.restore(page.id);
          this.showTrash();
        });
        const destroy = h("button", { type: "button", class: "button is-quiet is-danger" }, t("Usuń na zawsze"));
        destroy.addEventListener("click", async () => {
          const count = scope.descendants(page.id).length;
          const ok = await confirmPopover(destroy, {
            text: count ? plural(count, "Usunąć stronę i {n} podstronę? Tego nie cofniesz.", "Usunąć stronę i {n} podstrony? Tego nie cofniesz.", "Usunąć stronę i {n} podstron? Tego nie cofniesz.") : t("Usunąć stronę na zawsze? Tego nie cofniesz."),
            confirm: t("Usuń na zawsze"),
          });
          if (!ok) return;
          await scope.destroy(page.id);
          this.showTrash();
        });
        const open = h("button", { type: "button", class: "trash-title" }, pageIcon(page.meta.icon, { size: 18 }), h("span", {}, page.meta.title || t("Bez tytułu")));
        open.addEventListener("click", () => this.open(name, page.id));
        return h("div", { class: "trash-row" }, open, h("span", { class: "trash-when" }, ago(page.meta.trashed)), writable ? restore : null, writable ? destroy : null);
      });
      const cleanup = h("button", { type: "button", class: "button is-quiet" }, t("Szukaj nieużywanych plików"));
      cleanup.addEventListener("click", () => void this.cleanFiles(name, cleanup));
      sections.push(h("section", { class: "trash-section" },
        h("h2", { class: "home-label" }, icon(name === "channel" ? "voice" : "lock", { size: 14 }), name === "channel" ? t("Wspólne") : t("Prywatne")),
        rows.length ? h("div", { class: "trash-list" }, ...rows) : h("p", { class: "home-empty" }, t("Kosz jest pusty.")),
        writable && Object.hasOwn(scope.files, "list") ? h("div", { class: "row-start" }, cleanup) : null));
    }
    this.content.replaceChildren(h("section", { class: "home" },
      h("h1", { class: "home-title" }, t("Kosz")),
      h("p", { class: "home-intro" }, t("Strony z kosza można przywrócić. Usunięte na zawsze znikają dla wszystkich.")),
      ...sections));
  }

  async cleanFiles(scopeName, button) {
    const scope = this.scopes[scopeName];
    button.disabled = true;
    button.textContent = t("Szukam…");
    try {
      const unused = await scope.unusedFiles(this.me);
      if (!unused.length) {
        button.textContent = t("Nie ma nieużywanych plików");
        return;
      }
      const total = unused.reduce((sum, file) => sum + file.size, 0);
      button.disabled = false;
      button.textContent = plural(unused.length, "Usuń {n} nieużywany plik", "Usuń {n} nieużywane pliki", "Usuń {n} nieużywanych plików") + " (" + formatBytes(total) + ")";
      button.onclick = async () => {
        button.disabled = true;
        for (const file of unused) await scope.files.delete(file.id).catch(() => undefined);
        button.textContent = t("Usunięto");
      };
    } catch (error) {
      button.disabled = false;
      button.textContent = t("Szukaj nieużywanych plików");
      this.storageError(scopeName, error?.code);
    }
  }

  search() {
    if (floatingOpen()) closeFloating();
    const field = h("input", { type: "search", class: "field search-field", placeholder: t("Szukaj stron…"), "aria-label": t("Szukaj stron"), spellcheck: "false" });
    const results = h("div", { class: "search-results", role: "listbox" });
    const box = h("div", { class: "search" }, h("div", { class: "search-row" }, icon("search", { size: 18 }), field), results);
    let active = 0;
    let found = [];
    const pages = [];
    for (const [name, scope] of Object.entries(this.scopes)) {
      for (const page of scope.pages()) if (!scope.inTrash(page.id)) pages.push({ scope: name, ...page });
    }
    const choose = (entry) => {
      closeFloating();
      this.open(entry.scope, entry.id);
    };
    const paint = () => {
      results.replaceChildren(...found.slice(0, 30).map((entry, index) => {
        const button = h("button", { type: "button", class: "search-item" + (index === active ? " is-active" : ""), role: "option", "aria-selected": String(index === active) },
          pageIcon(entry.meta.icon, { size: 18 }),
          h("span", { class: "search-text" }, h("span", { class: "search-title" }, entry.meta.title || t("Bez tytułu")), entry.snippet ? h("small", {}, entry.snippet) : null),
          h("span", { class: "search-where" }, icon(entry.scope === "channel" ? "voice" : "lock", { size: 13 })));
        button.addEventListener("click", () => choose(entry));
        return button;
      }));
      if (!found.length) results.append(h("p", { class: "search-empty" }, field.value.trim() ? t("Nic nie znaleziono.") : t("Brak stron.")));
      results.querySelector(".is-active")?.scrollIntoView({ block: "nearest" });
    };
    const run = () => {
      const query = fold(field.value.trim());
      active = 0;
      if (!query) {
        found = pages.slice().sort((x, y) => (y.updatedAt || 0) - (x.updatedAt || 0));
        paint();
        return;
      }
      const titled = pages.filter((page) => fold(page.meta.title || t("Bez tytułu")).includes(query));
      const inText = [];
      for (const [name, index] of this.searchIndex) {
        if (!(index instanceof Map)) continue;
        for (const [id, text] of index) {
          if (titled.some((page) => page.id === id && page.scope === name)) continue;
          const at = fold(text).indexOf(query);
          if (at < 0) continue;
          const page = pages.find((item) => item.id === id && item.scope === name);
          if (page) inText.push({ ...page, snippet: (at > 30 ? "…" : "") + text.slice(Math.max(0, at - 30), at + 60).replace(/\s+/g, " ") });
        }
      }
      found = [...titled, ...inText];
      paint();
    };
    field.addEventListener("input", run);
    field.addEventListener("keydown", (event) => {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const count = Math.min(found.length, 30);
        if (!count) return;
        active = (active + (event.key === "ArrowDown" ? 1 : -1) + count) % count;
        paint();
      } else if (event.key === "Enter" && found[active]) {
        event.preventDefault();
        choose(found[active]);
      }
    });
    const anchor = { left: innerWidth / 2, right: innerWidth / 2, top: Math.min(120, innerHeight * 0.12), bottom: Math.min(120, innerHeight * 0.12), width: 0, height: 0 };
    popover(anchor, box, { className: "is-search", align: "center", label: t("Szukaj") });
    run();
    // Full-text: read page bodies once per place, then search them too.
    for (const [name, scope] of Object.entries(this.scopes)) {
      if (this.searchIndex.has(name)) continue;
      this.searchIndex.set(name, "loading");
      scope.allBodies().then((bodies) => {
        const index = new Map();
        for (const { id, body } of bodies) index.set(id, body.blocks.map((block) => plain(block.text ?? [])).join(" "));
        this.searchIndex.set(name, index);
        if (box.isConnected && field.value.trim()) run();
      }, () => this.searchIndex.delete(name));
    }
  }

  dispose() {
    this.closeEditor();
    for (const urls of this.urls.values()) urls.clear();
  }
}
