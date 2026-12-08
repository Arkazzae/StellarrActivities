import { plural, t } from "../i18n.js";
import {
  LIST_TYPES, MAX_DEPTH, TONES, hasText, hiddenBlocks, listNumber, newBlock, subtreeEnd, turnInto,
} from "../model/blocks.js";
import { equal, mergeBody } from "../model/merge.js";
import { inlineShortcut, shortcutFor, toMarkdown } from "../model/markdown.js";
import {
  addMark, attrsAt, concat, fromPlain, insert, length as runsLength, linkAt, normalize, plain, remove, safeHref, sameRuns, setLink, slice, toggleMark,
} from "../model/runs.js";
import { avatar, copyToClipboard, download, formatBytes, h, modKey, MOD } from "../ui/dom.js";
import { GLYPH_TONES, PAGE_GLYPHS, icon, pageIcon } from "../ui/icons.js";
import { closeFloating, floatingOpen, menu, popover } from "../ui/menu.js";
import { pastedContent } from "./paste.js";
import {
  caretAtX, caretLine, getSelectionOffsets, isCanonical, readRuns, setRuns, setSelectionOffsets, textLength,
} from "./text-dom.js";

const MAX_FILE = 16 * 1024 * 1024;
const IMAGE_TYPES = /^image\/(png|jpe?g|gif|webp|avif|bmp)$/;
const CONTINUING = new Set(["ul", "ol", "todo", "toggle"]);
const CLEARS_ON_EMPTY_ENTER = new Set(["ul", "ol", "todo", "toggle", "quote", "callout"]);

/** Block kinds people pick from the slash menu and "Turn into". */
export const blockKinds = () => [
  { type: "p", label: t("Tekst"), icon: "text", keys: "text tekst paragraph akapit zwykly" },
  { type: "h1", label: t("Nagłówek 1"), icon: "heading", hint: "#", keys: "h1 heading title naglowek nagłówek tytul" },
  { type: "h2", label: t("Nagłówek 2"), icon: "heading", hint: "##", keys: "h2 heading subtitle naglowek nagłówek" },
  { type: "h3", label: t("Nagłówek 3"), icon: "heading", hint: "###", keys: "h3 heading naglowek nagłówek" },
  { type: "ul", label: t("Lista punktowana"), icon: "bullets", hint: "-", keys: "bullet list lista punkty ul" },
  { type: "ol", label: t("Lista numerowana"), icon: "numbers", hint: "1.", keys: "numbered list lista numerowana ol" },
  { type: "todo", label: t("Lista zadań"), icon: "todo", hint: "[]", keys: "todo task checkbox zadanie zadania lista" },
  { type: "toggle", label: t("Rozwijana lista"), icon: "toggle", hint: "|>", keys: "toggle collapse rozwijana zwin" },
  { type: "quote", label: t("Cytat"), icon: "quote", hint: ">", keys: "quote cytat" },
  { type: "callout", label: t("Wyróżnienie"), icon: "callout", hint: "!", keys: "callout note uwaga wyroznienie wyróżnienie ramka" },
  { type: "code", label: t("Kod"), icon: "code", hint: "```", keys: "code kod snippet" },
  { type: "hr", label: t("Separator"), icon: "divider", hint: "---", keys: "divider line separator linia hr" },
  { type: "image", label: t("Obraz"), icon: "image", keys: "image picture photo obraz zdjecie zdjęcie grafika" },
  { type: "file", label: t("Plik"), icon: "file", keys: "file attachment upload plik zalacznik załącznik" },
  { type: "page", label: t("Podstrona"), icon: "page", keys: "page subpage strona podstrona" },
];

const fold = (text) => text.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ł/g, "l");

const placeholderFor = (type) => ({
  h1: t("Nagłówek 1"), h2: t("Nagłówek 2"), h3: t("Nagłówek 3"), ul: t("Lista"), ol: t("Lista"), todo: t("Zadanie"),
  toggle: t("Rozwijana lista"), quote: t("Cytat"), callout: t("Wyróżnienie"), code: "",
  p: t("Pisz albo wpisz „/”, by wstawić blok"),
}[type] ?? "");

/** Where a caret goes after an offset when text changed around it. */
const shiftOffset = (before, after, offset) => {
  let start = 0;
  const shortest = Math.min(before.length, after.length);
  while (start < shortest && before[start] === after[start]) start += 1;
  let tail = 0;
  while (tail < shortest - start && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail += 1;
  const endBefore = before.length - tail;
  if (offset <= start) return offset;
  if (offset >= endBefore) return offset + (after.length - before.length);
  return start + (after.length - tail - start);
};

export class PageEditor {
  /**
   * @param host     element to mount into
   * @param options  {
   *   record      SyncedRecord of the page body
   *   meta()      the page's meta; title and icon
   *   readOnly    boolean
   *   files       the scope's StoredFiles; urls  FileUrls of the scope
   *   pageMeta(id) meta of another page of the scope (sub-page chips)
   *   onTitle(text), onIcon(value), onOpen(id), onNewSubpage() → Promise<id>
   *   onFocusBlock(id|null), toast(text)
   * }
   */
  constructor(host, options) {
    this.host = host;
    this.options = options;
    this.record = options.record;
    this.readOnly = Boolean(options.readOnly);
    this.elements = new Map();
    this.undoStack = [];
    this.redoStack = [];
    this.selected = [];
    this.anchor = null;
    this.composing = false;
    this.slash = null;
    this.pendingMarks = null;
    this.lastCaret = null;
    this.focusedBlock = null;
    this.people = new Map();
    this.fileUses = new Set();
    this.disposers = [];
    this.build();
    this.render();
  }

  /* ---------- structure ---------- */

  build() {
    this.titleEl = h("h1", {
      class: "page-title",
      contenteditable: this.readOnly ? "false" : "true",
      spellcheck: "true",
      "data-placeholder": t("Bez tytułu"),
      role: "textbox",
      "aria-label": t("Tytuł strony"),
    });
    this.iconButton = h("button", { type: "button", class: "page-icon-button", "aria-label": t("Ikona strony") });
    this.head = h("header", { class: "page-head" }, this.iconButton, this.titleEl);
    this.blocksEl = h("div", { class: "blocks", tabindex: "-1", role: "group", "aria-label": t("Treść strony") });
    this.tail = h("div", { class: "page-tail", "aria-hidden": "true" });
    this.plusButton = h("button", { type: "button", class: "handle-button", "aria-label": t("Dodaj blok poniżej"), title: t("Dodaj blok") }, icon("plus", { size: 16 }));
    this.gripButton = h("button", { type: "button", class: "handle-button grip", "aria-label": t("Przeciągnij albo otwórz menu bloku"), title: t("Przeciągnij, by przenieść · kliknij, by otworzyć menu") }, icon("grip", { size: 16 }));
    this.handles = h("div", { class: "handles", hidden: true }, this.plusButton, this.gripButton);
    this.dropLine = h("div", { class: "drop-line", hidden: true });
    this.el = h("article", { class: "page" }, this.head, this.blocksEl, this.tail, this.handles, this.dropLine);
    this.host.append(this.el);
    this.refreshMeta();

    const on = (target, type, handler, options) => {
      target.addEventListener(type, handler, options);
      this.disposers.push(() => target.removeEventListener(type, handler, options));
    };
    on(this.titleEl, "input", () => this.titleInput());
    on(this.titleEl, "keydown", (event) => this.titleKey(event));
    on(this.titleEl, "paste", (event) => this.titlePaste(event));
    on(this.iconButton, "click", () => this.pickIcon());
    on(this.blocksEl, "beforeinput", (event) => this.beforeInput(event));
    on(this.blocksEl, "input", (event) => this.input(event));
    on(this.blocksEl, "keydown", (event) => this.keyDown(event));
    on(this.blocksEl, "compositionstart", () => (this.composing = true));
    on(this.blocksEl, "compositionend", (event) => {
      this.composing = false;
      this.input(event);
    });
    on(this.blocksEl, "paste", (event) => this.paste(event));
    on(this.blocksEl, "copy", (event) => this.copy(event, false));
    on(this.blocksEl, "cut", (event) => this.copy(event, true));
    on(this.blocksEl, "click", (event) => this.click(event));
    on(this.blocksEl, "focusin", (event) => this.focusIn(event));
    on(this.blocksEl, "focusout", () => setTimeout(() => this.focusOut(), 0));
    on(this.blocksEl, "pointerdown", (event) => this.pointerDown(event));
    on(this.el, "pointermove", (event) => this.hover(event));
    on(this.el, "pointerleave", () => {
      if (!this.dragging && !this.narrow()) this.handles.hidden = true;
    });
    on(this.el, "dragover", (event) => this.dragOver(event));
    on(this.el, "drop", (event) => this.drop(event));
    on(this.tail, "click", () => this.clickTail());
    on(this.plusButton, "click", () => this.plusClicked());
    on(this.gripButton, "pointerdown", (event) => this.gripDown(event));
    on(document, "selectionchange", () => this.selectionChanged());
  }

  get blocks() {
    return this.record.local?.blocks ?? [];
  }

  block(id) {
    return this.blocks.find((block) => block.id === id) ?? null;
  }

  indexOf(id) {
    return this.blocks.findIndex((block) => block.id === id);
  }

  textEl(id) {
    return this.elements.get(id)?.querySelector(".text") ?? null;
  }

  idOf(node) {
    return node?.closest?.(".block")?.dataset.id ?? null;
  }

  /* ---------- rendering ---------- */

  refreshMeta() {
    const meta = this.options.meta() ?? {};
    if (document.activeElement !== this.titleEl && this.titleEl.textContent !== meta.title) this.titleEl.textContent = meta.title ?? "";
    else if (document.activeElement === this.titleEl && this.titleEl.textContent !== meta.title) {
      const offsets = getSelectionOffsets(this.titleEl);
      const before = this.titleEl.textContent;
      this.titleEl.textContent = meta.title ?? "";
      if (offsets) setSelectionOffsets(this.titleEl, Math.min(shiftOffset(before, meta.title ?? "", offsets.start), textLength(this.titleEl)));
    }
    this.titleEl.classList.toggle("is-empty", !this.titleEl.textContent);
    this.iconButton.replaceChildren(pageIcon(meta.icon, { size: 30 }));
    this.iconButton.classList.toggle("is-unset", !meta.icon);
    this.el.classList.toggle("is-wide", meta.wide === true);
    // Sub-page chips show the titles of their pages.
    for (const [id, el] of this.elements) {
      const block = this.block(id);
      if (block?.type === "page") this.fillPage(el, block);
    }
  }

  render() {
    const blocks = this.blocks;
    const hidden = hiddenBlocks(blocks);
    const seen = new Set();
    let previous = null;
    blocks.forEach((block, index) => {
      let el = this.elements.get(block.id);
      if (!el || el.dataset.type !== block.type) {
        const fresh = this.createBlock(block);
        const focused = el?.contains(document.activeElement);
        const offsets = focused ? getSelectionOffsets(el.querySelector(".text") ?? el) : null;
        if (el) {
          this.releaseBlock(el);
          el.replaceWith(fresh);
        }
        el = fresh;
        this.elements.set(block.id, el);
        if (focused && hasText(block)) queueMicrotask(() => this.placeCaret({ id: block.id, start: offsets?.start ?? 0 }));
      }
      this.updateBlock(el, block, index, blocks, hidden.has(index));
      const expected = previous ? previous.nextSibling : this.blocksEl.firstChild;
      if (expected !== el) this.blocksEl.insertBefore(el, expected);
      previous = el;
      seen.add(block.id);
    });
    for (const [id, el] of this.elements) {
      if (seen.has(id)) continue;
      this.releaseBlock(el);
      el.remove();
      this.elements.delete(id);
    }
    this.selected = this.selected.filter((id) => seen.has(id));
    this.paintSelection();
    this.paintPresence();
    this.el.classList.toggle("is-empty-page", blocks.length === 1 && hasText(blocks[0]) && !runsLength(blocks[0].text));
    this.followCaret();
  }

  createBlock(block) {
    const el = h("div", { class: "block", "data-id": block.id, "data-type": block.type });
    const editable = this.readOnly ? "false" : "true";
    const text = () => h(block.type === "code" ? "pre" : "div", {
      class: "text",
      contenteditable: editable,
      spellcheck: block.type === "code" ? "false" : "true",
      "data-placeholder": placeholderFor(block.type),
      role: "textbox",
      "aria-multiline": "true",
      "aria-label": blockKinds().find((kind) => kind.type === block.type)?.label ?? t("Tekst"),
    });
    switch (block.type) {
      case "ul":
        el.append(h("span", { class: "marker bullet", "aria-hidden": "true" }), text());
        break;
      case "ol":
        el.append(h("span", { class: "marker number", "aria-hidden": "true" }), text());
        break;
      case "todo":
        el.append(h("button", { type: "button", class: "check", role: "checkbox", "aria-label": t("Zrobione"), disabled: this.readOnly }, icon("check", { size: 14 })), text());
        break;
      case "toggle":
        el.append(h("button", { type: "button", class: "caret", "aria-label": t("Rozwiń") }, icon("chevron", { size: 16 })), text());
        break;
      case "callout":
        el.append(h("button", { type: "button", class: "callout-mark", "aria-label": t("Kolor wyróżnienia"), disabled: this.readOnly }, icon("info", { size: 18 })), text());
        break;
      case "code": {
        const lang = h("input", { class: "code-lang", type: "text", placeholder: t("język"), "aria-label": t("Język kodu"), maxlength: "24", spellcheck: "false", readonly: this.readOnly });
        lang.addEventListener("change", () => this.commit((blocks) => this.update(blocks, block.id, (b) => ({ ...b, lang: lang.value.trim().slice(0, 24) }))));
        const copy = h("button", { type: "button", class: "code-copy", title: t("Kopiuj kod") }, icon("copy", { size: 15 }));
        copy.addEventListener("click", () => {
          if (copyToClipboard(plain(this.block(block.id)?.text ?? []))) this.options.toast(t("Skopiowano kod"));
        });
        el.append(h("div", { class: "code-head", contenteditable: "false" }, lang, copy), text());
        break;
      }
      case "hr":
        el.append(h("div", { class: "divider", tabindex: "-1" }, h("hr")));
        break;
      case "image":
        el.append(h("figure", { class: "image", tabindex: "-1" }, h("img", { alt: "", draggable: "false" })));
        break;
      case "file":
        el.append(h("button", { type: "button", class: "file-chip" }, icon("file", { size: 20 }), h("span", { class: "file-name" }), h("span", { class: "file-size" }), icon("download", { size: 16 })));
        break;
      case "page":
        el.append(h("button", { type: "button", class: "page-chip" }, h("span", { class: "chip-icon" }), h("span", { class: "chip-title" })));
        break;
      default:
        el.append(text());
    }
    return el;
  }

  updateBlock(el, block, index, blocks, hidden) {
    el.hidden = hidden;
    el.style.setProperty("--depth", String(block.depth ?? 0));
    if (block.type === "ol") el.querySelector(".marker").textContent = listNumber(blocks, index) + ".";
    if (equal(el._block, block)) return;
    const previous = el._block;
    el._block = block;
    const text = el.querySelector(".text");
    if (text && !(this.composing && text.contains(document.activeElement))) {
      const focused = text === document.activeElement || text.contains(document.activeElement);
      const offsets = focused ? getSelectionOffsets(text) : null;
      if (setRuns(text, block.text) && offsets) {
        const before = plain(previous?.text ?? []);
        const after = plain(block.text);
        setSelectionOffsets(text, shiftOffset(before, after, offsets.start), shiftOffset(before, after, offsets.end));
      }
      text.classList.toggle("is-empty", runsLength(block.text) === 0);
    }
    switch (block.type) {
      case "todo":
        el.classList.toggle("is-checked", block.checked === true);
        el.querySelector(".check").setAttribute("aria-checked", String(block.checked === true));
        break;
      case "toggle":
        el.classList.toggle("is-open", block.open === true);
        el.querySelector(".caret").setAttribute("aria-expanded", String(block.open === true));
        break;
      case "callout":
        el.dataset.tone = TONES.includes(block.tone) ? block.tone : TONES[0];
        break;
      case "code": {
        const lang = el.querySelector(".code-lang");
        if (document.activeElement !== lang) lang.value = block.lang ?? "";
        break;
      }
      case "image":
        this.fillImage(el, block, previous);
        break;
      case "file":
        el.querySelector(".file-name").textContent = block.file?.name ?? t("Plik");
        el.querySelector(".file-size").textContent = block.file?.size ? formatBytes(block.file.size) : "";
        break;
      case "page":
        this.fillPage(el, block);
        break;
      default:
    }
  }

  fillImage(el, block, previous) {
    const img = el.querySelector("img");
    const file = block.file ?? {};
    if (file.w && file.h) img.style.aspectRatio = file.w + " / " + file.h;
    img.alt = file.name ?? "";
    if (previous?.file?.id === file.id && img.src) return;
    if (previous?.file?.id) this.dropFile(previous.file.id);
    if (!file.id) return;
    this.fileUses.add(file.id);
    el.classList.add("is-loading");
    this.options.urls.use(file.id).then((url) => {
      if (this.block(block.id)?.file?.id !== file.id) return;
      img.src = url;
      el.classList.remove("is-loading");
    }, () => {
      el.classList.remove("is-loading");
      el.classList.add("is-missing");
    });
  }

  fillPage(el, block) {
    const meta = this.options.pageMeta(block.page);
    el.querySelector(".chip-icon").replaceChildren(pageIcon(meta?.icon ?? "", { size: 18 }));
    el.querySelector(".chip-title").textContent = meta ? meta.title || t("Bez tytułu") : t("Strona usunięta");
    el.classList.toggle("is-missing", !meta || Boolean(meta.trashed));
  }

  dropFile(id) {
    if (!this.fileUses.has(id)) return;
    this.fileUses.delete(id);
    this.options.urls.drop(id);
  }

  releaseBlock(el) {
    const id = el._block?.file?.id;
    if (id && el.dataset.type === "image") this.dropFile(id);
  }

  /* ---------- model changes ---------- */

  update(blocks, id, change) {
    return blocks.map((block) => (block.id === id ? change({ ...block }) : block));
  }

  caret() {
    const active = document.activeElement;
    const text = active?.closest?.(".text");
    if (!text || !this.blocksEl.contains(text)) return null;
    const offsets = getSelectionOffsets(text);
    return offsets ? { id: this.idOf(text), start: offsets.start, end: offsets.end } : null;
  }

  /**
   * Changes the blocks and records it for undo. `change(blocks) → blocks`.
   * `group` joins quick edits (typing in one block) into one undo step.
   */
  commit(change, { group = null, caret = null, render = true, before = this.lastCaret ?? this.caret() } = {}) {
    if (this.readOnly) return false;
    const old = this.record.local;
    let next = null;
    this.record.edit((body) => {
      const blocks = change(body.blocks.slice());
      if (!blocks) return undefined;
      next = { ...body, blocks: blocks.length ? blocks : [newBlock("p")] };
      return next;
    });
    if (!next || this.record.local === old) return false;
    const entry = this.undoStack[this.undoStack.length - 1];
    const now = Date.now();
    if (group && entry?.group === group && now - entry.time < 1500) {
      entry.after = this.record.local;
      entry.caretAfter = caret ?? this.caret();
      entry.time = now;
    } else {
      this.undoStack.push({ before: old, after: this.record.local, caretBefore: before, caretAfter: caret, group, time: now });
      if (this.undoStack.length > 200) this.undoStack.shift();
    }
    this.redoStack = [];
    if (render) this.render();
    if (caret) this.placeCaret(caret);
    this.options.onChange?.();
    return true;
  }

  undo() {
    const entry = this.undoStack.pop();
    if (!entry) return;
    const reverted = mergeBody(entry.after, entry.before, this.record.local);
    this.record.edit(() => reverted);
    this.redoStack.push(entry);
    this.render();
    if (entry.caretBefore) this.placeCaret(entry.caretBefore);
  }

  redo() {
    const entry = this.redoStack.pop();
    if (!entry) return;
    const redone = mergeBody(entry.before, entry.after, this.record.local);
    this.record.edit(() => redone);
    this.undoStack.push({ ...entry, time: 0 });
    this.render();
    if (entry.caretAfter) this.placeCaret(entry.caretAfter);
  }

  /** Someone else's change arrived: redraw what changed. */
  refresh() {
    this.render();
  }

  placeCaret({ id, start = 0, end = start, atEnd = false }) {
    const block = this.block(id);
    if (!block) return;
    if (!hasText(block)) {
      this.selectBlocks([id]);
      return;
    }
    const text = this.textEl(id);
    if (!text) return;
    this.clearSelection();
    if (document.activeElement !== text) text.focus({ preventScroll: true });
    const size = textLength(text);
    const from = atEnd ? size : Math.min(start, size);
    setSelectionOffsets(text, from, atEnd ? size : Math.min(end, size));
    this.scrollIntoView(text);
  }

  scrollIntoView(el) {
    const scroller = this.host.closest(".main-scroll") ?? this.host;
    const box = el.getBoundingClientRect();
    const view = scroller.getBoundingClientRect();
    if (box.bottom > view.bottom - 40) scroller.scrollTop += box.bottom - view.bottom + 80;
    else if (box.top < view.top + 40) scroller.scrollTop -= view.top - box.top + 80;
  }

  focusStart() {
    const first = this.blocks.find((block) => hasText(block));
    if (!(this.options.meta()?.title)) {
      this.titleEl.focus();
      return;
    }
    if (first) this.placeCaret({ id: first.id, start: 0 });
  }

  /* ---------- title ---------- */

  titleInput() {
    const text = this.titleEl.textContent.replace(/\n/g, " ");
    this.titleEl.classList.toggle("is-empty", !text);
    this.options.onTitle(text);
  }

  titleKey(event) {
    if (event.key === "Enter" || (event.key === "ArrowDown" && caretLine(this.titleEl).last)) {
      event.preventDefault();
      const first = this.blocks[0];
      if (event.key === "Enter" && first && !(hasText(first) && runsLength(first.text) === 0)) {
        const fresh = newBlock("p");
        this.commit((blocks) => [fresh, ...blocks], { caret: { id: fresh.id, start: 0 } });
      } else if (first) this.placeCaret({ id: first.id, start: 0 });
    }
  }

  titlePaste(event) {
    event.preventDefault();
    const text = (event.clipboardData?.getData("text/plain") ?? "").replace(/\s+/g, " ").trim();
    const selection = document.getSelection();
    if (!selection?.rangeCount) return;
    const range = selection.getRangeAt(0);
    range.deleteContents();
    const node = document.createTextNode(text);
    range.insertNode(node);
    range.setStartAfter(node);
    range.collapse(true);
    selection.removeAllRanges();
    selection.addRange(range);
    this.titleInput();
  }

  pickIcon() {
    if (this.readOnly) return;
    const current = this.options.meta()?.icon ?? "";
    const [glyph, tone] = current.split(":");
    let chosenTone = tone || "ink";
    const grid = h("div", { class: "glyph-grid", role: "listbox", "aria-label": t("Ikona") });
    const tones = h("div", { class: "tone-row", role: "radiogroup", "aria-label": t("Kolor") });
    const paint = () => {
      grid.replaceChildren(...Object.keys(PAGE_GLYPHS).map((name) => {
        const button = h("button", { type: "button", class: "glyph" + (name === glyph ? " is-on" : ""), "aria-label": name, role: "option" }, pageIcon(name + ":" + chosenTone, { size: 20 }));
        button.addEventListener("click", () => {
          this.options.onIcon(name + ":" + chosenTone);
          closeFloating();
        });
        return button;
      }));
      tones.replaceChildren(...GLYPH_TONES.map((name) => {
        const button = h("button", { type: "button", class: "tone-dot" + (name === chosenTone ? " is-on" : ""), "data-tone": name, role: "radio", "aria-checked": String(name === chosenTone), "aria-label": name });
        button.addEventListener("click", () => {
          chosenTone = name;
          if (glyph) this.options.onIcon(glyph + ":" + name);
          paint();
        });
        return button;
      }));
    };
    paint();
    const clear = h("button", { type: "button", class: "button is-quiet" }, t("Bez ikony"));
    clear.addEventListener("click", () => {
      this.options.onIcon("");
      closeFloating();
    });
    popover(this.iconButton, h("div", { class: "icon-picker" }, tones, grid, h("div", { class: "row-end" }, clear)), { label: t("Ikona strony") });
  }

  /* ---------- typing ---------- */

  focusIn(event) {
    const id = this.idOf(event.target);
    if (event.target.closest?.(".text")) this.clearSelection();
    if (id !== this.focusedBlock) {
      this.focusedBlock = id;
      this.options.onFocusBlock?.(id);
    }
    this.followCaret();
  }

  focusOut() {
    if (this.blocksEl.contains(document.activeElement)) return;
    if (this.focusedBlock !== null) {
      this.focusedBlock = null;
      this.options.onFocusBlock?.(null);
    }
    if (this.narrow() && !floatingOpen() && !this.dragging) this.handles.hidden = true;
  }

  selectionChanged() {
    const caret = this.caret();
    if (caret) this.lastCaret = caret;
    // Marks chosen for the next keystroke apply only where they were chosen.
    if (this.pendingMarks !== null && (!caret || caret.id !== this.pendingAt?.id || caret.start !== this.pendingAt?.start)) this.pendingMarks = null;
    if (this.slash) this.updateSlash();
    this.toolbarSoon();
  }

  beforeInput(event) {
    const text = event.target.closest?.(".text");
    if (!text) return;
    if (this.readOnly) {
      event.preventDefault();
      return;
    }
    const id = this.idOf(text);
    const block = this.block(id);
    if (!block) return;
    const offsets = getSelectionOffsets(text) ?? { start: 0, end: 0, collapsed: true };
    switch (event.inputType) {
      case "insertParagraph":
        event.preventDefault();
        if (block.type === "code") this.insertText(id, "\n", offsets);
        else this.enter(id, offsets);
        break;
      case "insertLineBreak":
        event.preventDefault();
        this.insertText(id, "\n", offsets);
        break;
      case "deleteContentBackward":
        if (offsets.collapsed && offsets.start === 0) {
          event.preventDefault();
          this.backspaceAtStart(id);
        }
        break;
      case "deleteContentForward":
        if (offsets.collapsed && offsets.start === runsLength(block.text)) {
          event.preventDefault();
          this.deleteAtEnd(id);
        }
        break;
      case "formatBold": event.preventDefault(); this.format("b"); break;
      case "formatItalic": event.preventDefault(); this.format("i"); break;
      case "formatUnderline": event.preventDefault(); this.format("u"); break;
      case "formatStrikeThrough": event.preventDefault(); this.format("s"); break;
      case "historyUndo": event.preventDefault(); this.undo(); break;
      case "historyRedo": event.preventDefault(); this.redo(); break;
      case "insertText":
        if (this.pendingMarks !== null && event.data) {
          event.preventDefault();
          const marks = this.pendingMarks;
          this.pendingMarks = null;
          this.insertText(id, event.data, offsets, { m: marks, a: "" });
        }
        break;
      default:
    }
  }

  input(event) {
    if (this.composing) return;
    const text = event.target.closest?.(".text");
    if (!text || this.readOnly) return;
    const id = this.idOf(text);
    const block = this.block(id);
    if (!block) return;
    const runs = readRuns(text);
    const offsets = getSelectionOffsets(text);
    text.classList.toggle("is-empty", runsLength(runs) === 0);
    if (sameRuns(runs, block.text)) {
      if (!isCanonical(text, block.text)) {
        setRuns(text, block.text);
        if (offsets) setSelectionOffsets(text, offsets.start, offsets.end);
      }
      return;
    }
    const updated = { ...block, text: runs };
    this.commit((blocks) => this.update(blocks, id, () => updated), { group: "type:" + id, render: false, caret: offsets ? { id, ...offsets } : null });
    const el = this.elements.get(id);
    if (el) el._block = this.block(id);
    if (!isCanonical(text, runs)) {
      setRuns(text, runs);
      if (offsets) setSelectionOffsets(text, offsets.start, offsets.end);
    }
    if (offsets) this.afterTyping(id, runs, offsets);
    // selectionchange is not always delivered (an unfocused frame, some input methods): follow the query here too.
    if (this.slash) this.updateSlash();
  }

  /** Markdown shortcuts and the slash menu, after a keystroke. */
  afterTyping(id, runs, offsets) {
    const block = this.block(id);
    const textValue = plain(runs);
    if (block.type !== "code" && offsets.collapsed) {
      const prefix = textValue.slice(0, offsets.start);
      if (block.type === "p" && textValue === "---") {
        const after = newBlock("p", block.depth ? { depth: block.depth } : {});
        this.commit((blocks) => {
          const index = blocks.findIndex((item) => item.id === id);
          blocks.splice(index, 1, { id, type: "hr", ...(block.depth ? { depth: block.depth } : {}) }, after);
          return blocks;
        }, { caret: { id: after.id, start: 0 } });
        return;
      }
      const shortcut = offsets.start <= 4 ? shortcutFor(prefix) : null;
      if (shortcut && shortcut.type !== block.type) {
        const rest = slice(runs, prefix.length);
        this.commit((blocks) => this.update(blocks, id, (b) => ({ ...turnInto(b, shortcut.type), ...shortcut.fields, text: rest })), { caret: { id, start: 0 } });
        return;
      }
    }
    if (offsets.collapsed && block.type !== "code" && /[*_`~]/.test(textValue[offsets.start - 1] ?? "")) {
      const found = inlineShortcut(textValue.slice(0, offsets.start));
      if (found) {
        let next = remove(runs, found.end - found.size, found.end);
        next = remove(next, found.start, found.start + found.size);
        const innerEnd = found.start + found.inner.length;
        next = addMark(next, found.start, innerEnd, found.mark);
        this.commit((blocks) => this.update(blocks, id, (b) => ({ ...b, text: next })), { caret: { id, start: innerEnd } });
        this.pendingMarks = attrsAt(next, innerEnd).m.replace(found.mark, "");
        this.pendingAt = { id, start: innerEnd };
        return;
      }
    }
    if (!this.slash && offsets.collapsed && block.type !== "code") {
      const before = textValue[offsets.start - 1];
      const ahead = textValue[offsets.start - 2];
      if (before === "/" && (ahead === undefined || /\s/.test(ahead))) this.openSlash(id, offsets.start - 1);
    }
  }

  insertText(id, value, offsets, attrs) {
    const block = this.block(id);
    const start = offsets.start;
    const base = remove(block.text, offsets.start, offsets.end);
    const runs = insert(base, start, value, attrs ?? attrsAt(base, start));
    this.commit((blocks) => this.update(blocks, id, (b) => ({ ...b, text: runs })), {
      group: "type:" + id,
      caret: { id, start: start + value.length },
    });
  }

  enter(id, offsets) {
    if (this.slash) return;
    const index = this.indexOf(id);
    const block = this.blocks[index];
    const depth = block.depth ?? 0;
    const textValue = plain(block.text);
    if (!textValue && CLEARS_ON_EMPTY_ENTER.has(block.type)) {
      if (depth > 0 && LIST_TYPES.has(block.type)) this.indent(id, -1);
      else this.commit((blocks) => this.update(blocks, id, (b) => turnInto(b, "p")), { caret: { id, start: 0 } });
      return;
    }
    const type = CONTINUING.has(block.type) ? block.type : "p";
    if (offsets.start === 0 && offsets.end === 0 && textValue) {
      const fresh = newBlock(type, depth ? { depth } : {});
      this.commit((blocks) => {
        blocks.splice(index, 0, fresh);
        return blocks;
      }, { caret: { id, start: 0 } });
      return;
    }
    const left = slice(block.text, 0, offsets.start);
    const right = slice(block.text, offsets.end);
    const nested = block.type === "toggle" && block.open;
    const fresh = newBlock(nested ? "p" : type, nested ? { depth: depth + 1, text: right } : { text: right, ...(depth ? { depth } : {}) });
    if (fresh.type === "todo") fresh.checked = false;
    this.commit((blocks) => {
      const at = blocks.findIndex((item) => item.id === id);
      blocks[at] = { ...blocks[at], text: left };
      blocks.splice(at + 1, 0, fresh);
      return blocks;
    }, { caret: { id: fresh.id, start: 0 } });
  }

  previousVisible(index) {
    const hidden = hiddenBlocks(this.blocks);
    for (let at = index - 1; at >= 0; at -= 1) if (!hidden.has(at)) return this.blocks[at];
    return null;
  }

  nextVisible(index) {
    const hidden = hiddenBlocks(this.blocks);
    for (let at = index + 1; at < this.blocks.length; at += 1) if (!hidden.has(at)) return this.blocks[at];
    return null;
  }

  backspaceAtStart(id) {
    const index = this.indexOf(id);
    const block = this.blocks[index];
    if (block.type !== "p") {
      this.commit((blocks) => this.update(blocks, id, (b) => turnInto(b, "p")), { caret: { id, start: 0 } });
      return;
    }
    if ((block.depth ?? 0) > 0) {
      this.indent(id, -1);
      return;
    }
    const previous = this.previousVisible(index);
    if (!previous) return;
    if (!hasText(previous)) {
      if (!runsLength(block.text)) {
        this.commit((blocks) => blocks.filter((item) => item.id !== id));
      }
      this.selectBlocks([previous.id]);
      return;
    }
    const at = runsLength(previous.text);
    const joined = previous.type === "code" ? fromPlain(plain(previous.text) + plain(block.text)) : concat(previous.text, block.text);
    this.commit((blocks) => this.update(blocks, previous.id, (b) => ({ ...b, text: joined })).filter((item) => item.id !== id), {
      caret: { id: previous.id, start: at },
    });
  }

  deleteAtEnd(id) {
    const index = this.indexOf(id);
    const block = this.blocks[index];
    const next = this.nextVisible(index);
    if (!next) return;
    if (!hasText(next)) {
      this.selectBlocks([next.id]);
      return;
    }
    const at = runsLength(block.text);
    this.commit((blocks) => this.update(blocks, id, (b) => ({ ...b, text: concat(b.text, next.text) })).filter((item) => item.id !== next.id), {
      caret: { id, start: at },
    });
  }

  /** Moves a block (and what is nested under it) a level in or out. */
  indent(id, direction, { caret = true } = {}) {
    const position = this.caret();
    return this.indentMany([id], direction, caret && position?.id === id ? position : { id, start: 0 });
  }

  indentMany(ids, direction, caret = null) {
    return this.commit((blocks) => {
      let changed = false;
      for (const id of ids) {
        const index = blocks.findIndex((item) => item.id === id);
        if (index < 0) continue;
        const depth = blocks[index].depth ?? 0;
        const previousDepth = index > 0 ? blocks[index - 1].depth ?? 0 : -1;
        const target = Math.max(0, Math.min(depth + direction, previousDepth + 1, MAX_DEPTH));
        const delta = target - depth;
        if (!delta) continue;
        const end = subtreeEnd(blocks, index);
        for (let at = index; at < end; at += 1) {
          const next = Math.max(0, Math.min((blocks[at].depth ?? 0) + delta, MAX_DEPTH));
          const { depth: _, ...rest } = blocks[at];
          blocks[at] = next ? { ...rest, depth: next } : rest;
        }
        changed = true;
      }
      return changed ? blocks : null;
    }, { caret });
  }

  /** Moves blocks (with what is nested under them) up or down past the neighbour. */
  shift(ids, direction) {
    const caret = this.caret();
    this.commit((blocks) => {
      const first = blocks.findIndex((item) => ids.includes(item.id));
      if (first < 0) return null;
      let last = first;
      for (let at = first; at < blocks.length; at += 1) if (ids.includes(blocks[at].id)) last = at;
      const end = subtreeEnd(blocks, last);
      const group = blocks.splice(first, end - first);
      let target;
      if (direction < 0) {
        if (first === 0) return null;
        let at = first - 1;
        const depth = group[0].depth ?? 0;
        while (at > 0 && (blocks[at].depth ?? 0) > depth) at -= 1;
        target = at;
      } else {
        if (first >= blocks.length) return null;
        target = subtreeEnd(blocks, first);
      }
      blocks.splice(target, 0, ...group);
      return blocks;
    }, { caret });
    if (!caret && this.selected.length) this.paintSelection();
  }

  duplicate(ids) {
    const copies = [];
    this.commit((blocks) => {
      const indexes = ids.map((id) => blocks.findIndex((item) => item.id === id)).filter((at) => at >= 0).sort((x, y) => x - y);
      if (!indexes.length) return null;
      const last = indexes[indexes.length - 1];
      for (const at of indexes) {
        const { id: _, ...rest } = blocks[at];
        copies.push(newBlock(rest.type, rest));
      }
      blocks.splice(last + 1, 0, ...copies);
      return blocks;
    });
    if (copies.length) this.selectBlocks(copies.map((block) => block.id));
  }

  removeBlocks(ids) {
    const index = Math.min(...ids.map((id) => this.indexOf(id)).filter((at) => at >= 0));
    let focus = null;
    this.commit((blocks) => {
      const next = blocks.filter((item) => !ids.includes(item.id));
      if (!next.length) {
        const fresh = newBlock("p");
        focus = { id: fresh.id, start: 0 };
        return [fresh];
      }
      const target = next[Math.max(0, index - 1)];
      focus = hasText(target) ? { id: target.id, atEnd: true } : null;
      return next;
    });
    this.clearSelection();
    if (focus) this.placeCaret(focus);
  }

  turnBlocks(ids, type) {
    const kind = type;
    if (["image", "file", "page", "hr"].includes(kind)) return;
    this.commit((blocks) => blocks.map((block) => (ids.includes(block.id) && hasText(block) ? turnInto(block, kind) : block)), {
      caret: ids.length === 1 ? { id: ids[0], atEnd: true } : null,
    });
  }

  format(mark) {
    const caret = this.caret();
    if (!caret) return;
    const block = this.block(caret.id);
    if (!block || block.type === "code") return;
    if (caret.start === caret.end) {
      const current = this.pendingMarks ?? attrsAt(block.text, caret.start).m;
      this.pendingMarks = current.includes(mark) ? current.replace(mark, "") : current + mark;
      this.pendingAt = { id: caret.id, start: caret.start };
      return;
    }
    const runs = toggleMark(block.text, caret.start, caret.end, mark);
    this.commit((blocks) => this.update(blocks, caret.id, (b) => ({ ...b, text: runs })), { caret });
    this.toolbarSoon();
  }

  /* ---------- keys ---------- */

  keyDown(event) {
    if (this.slash?.menu && this.slash.menu.key(event)) return;
    if (this.selected.length && !event.target.closest?.(".text, input")) {
      this.selectionKey(event);
      return;
    }
    const text = event.target.closest?.(".text");
    if (!text) return;
    const id = this.idOf(text);
    const block = this.block(id);
    if (!block) return;
    const mod = modKey(event);
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    const stop = () => {
      event.preventDefault();
      event.stopPropagation();
    };
    if (mod && !event.altKey) {
      if (key === "z" && !event.shiftKey) return stop(), this.undo();
      if ((key === "z" && event.shiftKey) || key === "y") return stop(), this.redo();
      if (key === "b") return stop(), this.format("b");
      if (key === "i") return stop(), this.format("i");
      if (key === "u") return stop(), this.format("u");
      if (key === "e") return stop(), this.format("c");
      if ((key === "s" || key === "x") && event.shiftKey) return stop(), this.format("s");
      if (key === "k" && !event.shiftKey) return stop(), this.editLink();
      if (key === "d") return stop(), this.duplicate([id]);
      if (key === "Enter") {
        stop();
        if (block.type === "todo") this.toggleCheck(id);
        else if (block.type === "toggle") this.toggleOpen(id);
        else this.exitBlock(id);
        return;
      }
      if (event.shiftKey && (key === "ArrowUp" || key === "ArrowDown")) return stop(), this.shift([id], key === "ArrowUp" ? -1 : 1);
      if (key === "a") {
        const offsets = getSelectionOffsets(text);
        if (offsets && offsets.start === 0 && offsets.end === textLength(text) && this.blocks.length > 1) {
          stop();
          this.selectBlocks(this.blocks.map((item) => item.id));
        }
        return;
      }
    }
    if (key === "Tab") {
      stop();
      if (block.type === "code" && !event.shiftKey) {
        this.insertText(id, "  ", getSelectionOffsets(text));
        return;
      }
      this.indent(id, event.shiftKey ? -1 : 1);
      return;
    }
    if (key === "Escape") {
      stop();
      if (this.toolbar) this.hideToolbar();
      else this.selectBlocks([id]);
      return;
    }
    if ((key === "ArrowUp" || key === "ArrowDown") && !event.altKey && !mod) {
      const offsets = getSelectionOffsets(text);
      const line = caretLine(text);
      const up = key === "ArrowUp";
      if ((up && line.first) || (!up && line.last)) {
        if (event.shiftKey) {
          if (offsets && ((up && offsets.start === 0) || (!up && offsets.end === textLength(text)))) {
            stop();
            this.selectBlocks([id]);
            this.anchor = id;
          }
          return;
        }
        const index = this.indexOf(id);
        let target = up ? this.previousVisible(index) : this.nextVisible(index);
        while (target && !hasText(target)) target = up ? this.previousVisible(this.indexOf(target.id)) : this.nextVisible(this.indexOf(target.id));
        if (!target) {
          if (up) {
            stop();
            this.titleEl.focus();
            setSelectionOffsets(this.titleEl, textLength(this.titleEl));
          }
          return;
        }
        stop();
        const targetEl = this.textEl(target.id);
        targetEl.focus({ preventScroll: true });
        if (line.x !== undefined) caretAtX(targetEl, line.x, up ? "last" : "first");
        else setSelectionOffsets(targetEl, up ? textLength(targetEl) : 0);
        this.scrollIntoView(targetEl);
      }
      return;
    }
    if ((key === "ArrowLeft" || key === "ArrowRight") && !event.shiftKey && !mod && !event.altKey) {
      const offsets = getSelectionOffsets(text);
      if (!offsets?.collapsed) return;
      const index = this.indexOf(id);
      if (key === "ArrowLeft" && offsets.start === 0) {
        let target = this.previousVisible(index);
        while (target && !hasText(target)) target = this.previousVisible(this.indexOf(target.id));
        if (target) {
          stop();
          this.placeCaret({ id: target.id, atEnd: true });
        }
      } else if (key === "ArrowRight" && offsets.end === textLength(text)) {
        let target = this.nextVisible(index);
        while (target && !hasText(target)) target = this.nextVisible(this.indexOf(target.id));
        if (target) {
          stop();
          this.placeCaret({ id: target.id, start: 0 });
        }
      }
    }
  }

  exitBlock(id) {
    const index = this.indexOf(id);
    const block = this.blocks[index];
    const fresh = newBlock("p", block.depth ? { depth: block.depth } : {});
    this.commit((blocks) => {
      blocks.splice(subtreeEnd(blocks, index), 0, fresh);
      return blocks;
    }, { caret: { id: fresh.id, start: 0 } });
  }

  toggleCheck(id) {
    const caret = this.caret();
    this.commit((blocks) => this.update(blocks, id, (b) => ({ ...b, checked: !b.checked })), { caret });
  }

  toggleOpen(id) {
    const block = this.block(id);
    if (!block) return;
    const caret = this.caret();
    // Opening a toggle is a view change of everyone's page, as in a shared document.
    this.commit((blocks) => this.update(blocks, id, (b) => {
      const next = { ...b };
      if (b.open) delete next.open;
      else next.open = true;
      return next;
    }), { caret });
    if (!block.open && this.readOnly) this.render();
  }

  /* ---------- block selection ---------- */

  selectBlocks(ids, { anchor = ids[0] } = {}) {
    this.selected = ids.filter((id) => this.block(id));
    this.anchor = anchor;
    this.hideToolbar();
    if (!this.selected.length) return;
    document.getSelection()?.removeAllRanges();
    this.blocksEl.focus({ preventScroll: true });
    this.paintSelection();
    const el = this.elements.get(this.selected[this.selected.length - 1]);
    if (el) this.scrollIntoView(el);
  }

  clearSelection() {
    if (!this.selected.length) return;
    this.selected = [];
    this.paintSelection();
  }

  paintSelection() {
    const chosen = new Set(this.selected);
    for (const [id, el] of this.elements) el.classList.toggle("is-selected", chosen.has(id));
    this.el.classList.toggle("has-selection", chosen.size > 0);
  }

  /** Selected blocks with what is nested under them, in order. */
  selectedWithChildren() {
    const blocks = this.blocks;
    const out = new Set();
    for (const id of this.selected) {
      const index = blocks.findIndex((block) => block.id === id);
      if (index < 0) continue;
      for (let at = index; at < subtreeEnd(blocks, index); at += 1) out.add(blocks[at].id);
    }
    return blocks.filter((block) => out.has(block.id));
  }

  selectionKey(event) {
    const mod = modKey(event);
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    const stop = () => {
      event.preventDefault();
      event.stopPropagation();
    };
    const visible = this.blocks.filter((_, index) => !hiddenBlocks(this.blocks).has(index)).map((block) => block.id);
    if (key === "Escape") return stop(), this.clearSelection(), this.blocksEl.blur();
    if (this.readOnly && !(mod && (key === "c" || key === "a")) && !key.startsWith("Arrow")) return;
    if (key === "Backspace" || key === "Delete") return stop(), this.removeBlocks(this.selectedWithChildren().map((block) => block.id));
    if (key === "Enter") {
      stop();
      const last = this.block(this.selected[this.selected.length - 1]);
      if (last && hasText(last)) this.placeCaret({ id: last.id, atEnd: true });
      else if (last?.type === "page") this.options.onOpen(last.page);
      return;
    }
    if (key === "Tab") return stop(), this.indentMany(this.selected, event.shiftKey ? -1 : 1), this.paintSelection();
    if (mod && key === "a") return stop(), this.selectBlocks(visible);
    if (mod && key === "d") return stop(), this.duplicate(this.selected);
    if (mod && key === "z") return stop(), event.shiftKey ? this.redo() : this.undo();
    if (mod && event.shiftKey && (key === "ArrowUp" || key === "ArrowDown")) return stop(), this.shift(this.selected, key === "ArrowUp" ? -1 : 1);
    if (key === "ArrowUp" || key === "ArrowDown") {
      stop();
      const edge = key === "ArrowUp" ? this.selected[0] : this.selected[this.selected.length - 1];
      const at = visible.indexOf(edge) + (key === "ArrowUp" ? -1 : 1);
      if (at < 0 || at >= visible.length) return;
      if (event.shiftKey) {
        const from = visible.indexOf(this.anchor ?? edge);
        const [low, high] = from <= at ? [from, at] : [at, from];
        this.selectBlocks(visible.slice(low, high + 1), { anchor: this.anchor });
      } else this.selectBlocks([visible[at]]);
    }
  }

  /* ---------- clipboard ---------- */

  copy(event, cut) {
    if (!this.selected.length || event.target.closest?.(".text, input")) return;
    const blocks = this.selectedWithChildren();
    const markdown = toMarkdown({ title: "", blocks }, { pageTitle: (id) => this.options.pageMeta(id)?.title ?? "" });
    event.clipboardData?.setData("text/plain", markdown);
    event.preventDefault();
    if (cut && !this.readOnly) this.removeBlocks(blocks.map((block) => block.id));
  }

  paste(event) {
    if (this.readOnly) {
      event.preventDefault();
      return;
    }
    const data = event.clipboardData;
    if (!data) return;
    const text = event.target.closest?.(".text");
    const files = [...(data.files ?? [])];
    const caret = this.caret();
    const anchorId = caret?.id ?? this.selected[this.selected.length - 1] ?? this.blocks[this.blocks.length - 1]?.id;
    if (files.length) {
      event.preventDefault();
      void this.upload(files, anchorId);
      return;
    }
    const plainText = data.getData("text/plain");
    const html = data.getData("text/html");
    if (!text && this.selected.length) {
      event.preventDefault();
      const blocks = pastedContent({ html, text: plainText }, (source) => new DOMParser().parseFromString(source, "text/html").body);
      if (blocks.length) this.insertBlocksAfter(anchorId, blocks);
      return;
    }
    if (!text || !caret) return;
    event.preventDefault();
    const block = this.block(caret.id);
    if (block.type === "code") {
      this.insertText(caret.id, plainText.replace(/\r\n?/g, "\n"), caret, { m: "", a: "" });
      return;
    }
    const href = safeHref(plainText.trim());
    if (href && caret.start !== caret.end && !/\s/.test(plainText.trim()) && /^(https?:|mailto:)/i.test(plainText.trim())) {
      this.commit((blocks) => this.update(blocks, caret.id, (b) => ({ ...b, text: setLink(b.text, caret.start, caret.end, href) })), { caret });
      return;
    }
    const blocks = pastedContent({ html, text: plainText }, (source) => new DOMParser().parseFromString(source, "text/html").body);
    if (!blocks.length) return;
    const single = blocks.length === 1 && blocks[0].type === "p";
    if (single) {
      const runs = blocks[0].text;
      const base = remove(block.text, caret.start, caret.end);
      const next = concat(slice(base, 0, caret.start), runs, slice(base, caret.start));
      this.commit((list) => this.update(list, caret.id, (b) => ({ ...b, text: next })), { caret: { id: caret.id, start: caret.start + runsLength(runs) } });
      return;
    }
    this.insertBlocksAt(caret, blocks);
  }

  /** Splits the block at the caret and puts blocks between the halves. */
  insertBlocksAt(caret, pasted) {
    const block = this.block(caret.id);
    const left = slice(block.text, 0, caret.start);
    const right = slice(block.text, caret.end);
    const depth = block.depth ?? 0;
    const items = pasted.map((item) => (depth ? { ...item, depth: Math.min((item.depth ?? 0) + depth, MAX_DEPTH) } : item));
    const last = items[items.length - 1];
    let caretAfter = null;
    this.commit((blocks) => {
      const index = blocks.findIndex((item) => item.id === caret.id);
      const replaceSelf = runsLength(left) === 0 && block.type === "p";
      const tail = runsLength(right) ? [newBlock(block.type === "p" ? "p" : block.type, { text: right, ...(depth ? { depth } : {}) })] : [];
      if (replaceSelf) blocks.splice(index, 1, ...items, ...tail);
      else {
        blocks[index] = { ...blocks[index], text: left };
        blocks.splice(index + 1, 0, ...items, ...tail);
      }
      caretAfter = hasText(last) ? { id: last.id, atEnd: true } : null;
      return blocks;
    }, { caret: null });
    if (caretAfter) this.placeCaret(caretAfter);
  }

  insertBlocksAfter(id, pasted) {
    this.commit((blocks) => {
      const index = blocks.findIndex((item) => item.id === id);
      blocks.splice(index < 0 ? blocks.length : subtreeEnd(blocks, index), 0, ...pasted);
      return blocks;
    });
    this.selectBlocks(pasted.map((block) => block.id));
  }

  /* ---------- links and the inline toolbar ---------- */

  toolbarSoon() {
    clearTimeout(this.toolbarTimer);
    this.toolbarTimer = setTimeout(() => this.showToolbar(), 120);
  }

  showToolbar() {
    const caret = this.caret();
    const block = caret ? this.block(caret.id) : null;
    if (!caret || caret.start === caret.end || !block || block.type === "code" || this.readOnly) {
      this.hideToolbar();
      return;
    }
    const range = document.getSelection()?.getRangeAt(0);
    const rect = range?.getBoundingClientRect();
    if (!rect || (!rect.width && !rect.height)) return;
    const buttons = [
      ["b", t("Pogrubienie"), MOD + "+B", h("b", {}, "B")],
      ["i", t("Kursywa"), MOD + "+I", h("i", {}, "I")],
      ["u", t("Podkreślenie"), MOD + "+U", h("u", {}, "U")],
      ["s", t("Przekreślenie"), MOD + "+Shift+S", h("s", {}, "S")],
      ["c", t("Kod w tekście"), MOD + "+E", icon("code", { size: 16 })],
    ];
    if (!this.toolbar) {
      this.toolbar = h("div", { class: "floating inline-toolbar", role: "toolbar", "aria-label": t("Formatowanie") });
      this.toolbar.addEventListener("pointerdown", (event) => event.preventDefault());
      (document.getElementById("layer") ?? document.body).append(this.toolbar);
    }
    const marks = (mark) => slice(block.text, caret.start, caret.end).every((run) => (run.m ?? "").includes(mark));
    const link = h("button", { type: "button", class: "tool", title: t("Link") + " (" + MOD + "+K)" }, icon("link", { size: 16 }));
    link.addEventListener("click", () => this.editLink());
    const turn = h("button", { type: "button", class: "tool is-wide", title: t("Zamień na") }, blockKinds().find((kind) => kind.type === block.type)?.label ?? t("Tekst"), icon("chevron", { size: 12 }));
    turn.addEventListener("click", () => this.turnMenu([caret.id], turn));
    this.toolbar.replaceChildren(turn, h("span", { class: "tool-gap" }), ...buttons.map(([mark, label, hint, glyph]) => {
      const button = h("button", { type: "button", class: "tool" + (marks(mark) ? " is-on" : ""), title: label + " (" + hint + ")", "aria-pressed": String(marks(mark)) }, glyph);
      button.addEventListener("click", () => this.format(mark));
      return button;
    }), link);
    const box = this.toolbar.getBoundingClientRect();
    const left = Math.max(8, Math.min(rect.left + rect.width / 2 - box.width / 2, innerWidth - box.width - 8));
    const top = rect.top - box.height - 8 < 8 ? rect.bottom + 8 : rect.top - box.height - 8;
    this.toolbar.style.left = Math.round(left) + "px";
    this.toolbar.style.top = Math.round(top) + "px";
  }

  hideToolbar() {
    this.toolbar?.remove();
    this.toolbar = null;
  }

  editLink() {
    const caret = this.caret() ?? this.lastCaret;
    if (!caret) return;
    const block = this.block(caret.id);
    if (!block || block.type === "code") return;
    let { start, end } = caret;
    const existing = linkAt(block.text, start);
    if (start === end && existing) ({ start, end } = existing);
    if (start === end) {
      this.options.toast(t("Zaznacz tekst, który ma być linkiem."));
      return;
    }
    const range = document.getSelection()?.rangeCount ? document.getSelection().getRangeAt(0) : null;
    const rect = range?.getBoundingClientRect() ?? this.textEl(caret.id).getBoundingClientRect();
    this.hideToolbar();
    const field = h("input", { type: "url", class: "field", placeholder: "https://", value: existing?.href ?? "", "aria-label": t("Adres linku"), spellcheck: "false" });
    const apply = () => {
      const value = field.value.trim();
      const href = value ? safeHref(value) : null;
      if (value && !href) {
        field.setCustomValidity(t("Dozwolone są adresy http(s), mailto: i tel:"));
        field.reportValidity();
        return;
      }
      closeFloating();
      this.commit((blocks) => this.update(blocks, caret.id, (b) => ({ ...b, text: setLink(b.text, start, end, href) })), { caret: { id: caret.id, start: end } });
    };
    field.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        apply();
      }
    });
    field.addEventListener("input", () => field.setCustomValidity(""));
    const save = h("button", { type: "button", class: "button is-primary" }, t("Zapisz"));
    save.addEventListener("click", apply);
    const unlink = existing ? h("button", { type: "button", class: "button is-quiet" }, t("Usuń link")) : null;
    unlink?.addEventListener("click", () => {
      closeFloating();
      this.commit((blocks) => this.update(blocks, caret.id, (b) => ({ ...b, text: setLink(b.text, start, end, null) })), { caret });
    });
    popover(rect, h("div", { class: "link-editor" }, field, h("div", { class: "row-end" }, unlink, save)), { label: t("Link"), onClose: () => this.textEl(caret.id)?.focus({ preventScroll: true }) });
  }

  /** A click on a link shows where it leads; the frame cannot open it. */
  showLink(span) {
    const href = span.dataset.href;
    const id = this.idOf(span);
    const copy = h("button", { type: "button", class: "button is-primary" }, icon("copy", { size: 15 }), t("Kopiuj adres"));
    copy.addEventListener("click", () => {
      if (copyToClipboard(href)) this.options.toast(t("Skopiowano adres"));
      closeFloating();
    });
    const edit = this.readOnly ? null : h("button", { type: "button", class: "button is-quiet" }, t("Edytuj"));
    edit?.addEventListener("click", () => {
      closeFloating();
      const block = this.block(id);
      const text = this.textEl(id);
      const offset = text ? getSelectionOffsets(text)?.start ?? 0 : 0;
      const found = linkAt(block.text, offset);
      if (found && text) {
        text.focus();
        setSelectionOffsets(text, found.start, found.end);
        this.lastCaret = { id, start: found.start, end: found.end };
      }
      this.editLink();
    });
    popover(span, h("div", { class: "link-preview" },
      h("span", { class: "link-address" }, href),
      h("p", { class: "hint" }, t("Aktywność nie otwiera stron. Skopiuj adres i wklej go w przeglądarce.")),
      h("div", { class: "row-end" }, edit, copy)), { focus: false, label: t("Link") });
  }

  /* ---------- the slash menu ---------- */

  openSlash(id, start) {
    const text = this.textEl(id);
    const range = document.getSelection()?.getRangeAt(0);
    const rect = range?.getBoundingClientRect();
    const anchor = rect && (rect.width || rect.height) ? rect : text.getBoundingClientRect();
    const slash = { id, start, query: "" };
    this.slash = slash;
    const controller = menu(anchor, this.slashItems("", slash), {
      driven: true,
      className: "slash-menu",
      label: t("Wstaw blok"),
      empty: t("Nic nie pasuje"),
      onClose: () => {
        if (this.slash === slash) this.slash = null;
      },
    });
    slash.menu = controller;
  }

  slashItems(query, slash) {
    const folded = fold(query.trim());
    const kinds = blockKinds().filter((kind) => !folded || fold(kind.label).includes(folded) || fold(kind.keys).includes(folded));
    return kinds.map((kind) => ({
      label: kind.label,
      icon: kind.icon,
      hint: kind.hint,
      run: () => this.applySlash(kind.type, slash),
    }));
  }

  updateSlash() {
    const slash = this.slash;
    if (!slash) return;
    const caret = this.caret();
    const block = this.block(slash.id);
    if (!caret || caret.id !== slash.id || !block || caret.start <= slash.start) {
      closeFloating();
      return;
    }
    const value = plain(block.text);
    if (value[slash.start] !== "/") {
      closeFloating();
      return;
    }
    const query = value.slice(slash.start + 1, caret.start);
    if (query.length > 24 || /\s{2}/.test(query) || query.startsWith(" ")) {
      closeFloating();
      return;
    }
    if (query === slash.query) return;
    slash.query = query;
    const items = this.slashItems(query, slash);
    if (!items.length && query.length > 3) {
      closeFloating();
      return;
    }
    slash.menu.filter(items);
  }

  applySlash(type, slash) {
    if (this.slash === slash) this.slash = null;
    if (!slash) return;
    const block = this.block(slash.id);
    if (!block) return;
    const end = slash.start + 1 + (slash.query?.length ?? 0);
    const rest = remove(block.text, slash.start, end);
    const empty = runsLength(rest) === 0;
    if (hasText({ type })) {
      this.commit((blocks) => this.update(blocks, slash.id, (b) => ({ ...turnInto({ ...b, text: rest }, type), text: rest })), {
        caret: { id: slash.id, start: slash.start },
      });
      return;
    }
    // Images, files, sub-pages and dividers come after the block (or take its place when empty).
    // The "/query" goes now, so a cancelled file chooser leaves nothing behind.
    const id = slash.id;
    this.commit((blocks) => this.update(blocks, id, (b) => ({ ...b, text: rest })), { caret: { id, start: slash.start } });
    if (type === "hr") {
      const divider = newBlock("hr", block.depth ? { depth: block.depth } : {});
      const after = newBlock("p", block.depth ? { depth: block.depth } : {});
      this.commit((blocks) => {
        const index = blocks.findIndex((item) => item.id === id);
        if (empty) blocks.splice(index, 1, divider, after);
        else blocks.splice(index + 1, 0, divider, after);
        return blocks;
      }, { caret: { id: after.id, start: 0 } });
      return;
    }
    if (type === "image" || type === "file") {
      const picker = h("input", { type: "file", accept: type === "image" ? "image/*" : "", multiple: true, hidden: true });
      picker.addEventListener("change", () => {
        const files = [...(picker.files ?? [])];
        picker.remove();
        if (files.length) void this.upload(files, id, { replaceEmpty: empty });
      });
      document.body.append(picker);
      picker.click();
      return;
    }
    if (type === "page") void this.newSubpage(id, empty);
  }

  async newSubpage(afterId, replace) {
    let pageId;
    try {
      pageId = await this.options.onNewSubpage();
    } catch {
      return;
    }
    if (!pageId) return;
    const chip = newBlock("page", { page: pageId });
    this.commit((blocks) => {
      const index = blocks.findIndex((item) => item.id === afterId);
      if (index < 0) blocks.push(chip);
      else if (replace && hasText(blocks[index]) && !runsLength(blocks[index].text)) blocks.splice(index, 1, chip);
      else blocks.splice(index + 1, 0, chip);
      return blocks;
    });
    this.options.onOpen(pageId, { focusTitle: true });
  }

  /* ---------- files ---------- */

  async upload(files, afterId, { replaceEmpty = false } = {}) {
    let anchor = afterId;
    let replace = replaceEmpty;
    for (const file of files) {
      if (file.size > MAX_FILE) {
        this.options.toast(t("„{name}” ma więcej niż 16 MB.", { name: file.name }));
        continue;
      }
      const holder = h("div", { class: "block upload", "aria-live": "polite" },
        h("span", { class: "upload-name" }, file.name), h("span", { class: "upload-bar" }, h("span", { class: "upload-fill" })));
      const anchorEl = this.elements.get(anchor);
      if (anchorEl) anchorEl.after(holder);
      else this.blocksEl.append(holder);
      const fill = holder.querySelector(".upload-fill");
      try {
        const image = IMAGE_TYPES.test(file.type);
        let size = {};
        if (image) {
          try {
            const bitmap = await createImageBitmap(file);
            size = { w: bitmap.width, h: bitmap.height };
            bitmap.close();
          } catch {
            size = {};
          }
        }
        const stored = await this.options.files.put(file, {
          name: (file.name || (image ? "obraz.png" : "plik")).slice(0, 200),
          onProgress: ({ loaded, total }) => {
            fill.style.width = Math.round((loaded / Math.max(total, 1)) * 100) + "%";
          },
        });
        const block = newBlock(image ? "image" : "file", {
          file: { id: stored.id, name: stored.name, type: stored.type, size: stored.size, ...size },
        });
        const target = anchor;
        const swap = replace;
        this.commit((blocks) => {
          const index = blocks.findIndex((item) => item.id === target);
          // Take the empty block's place, unless someone has written in it meanwhile.
          const vacant = swap && index >= 0 && hasText(blocks[index]) && !runsLength(blocks[index].text);
          if (index < 0) blocks.push(block);
          else if (vacant) blocks.splice(index, 1, block);
          else blocks.splice(index + 1, 0, block);
          return blocks;
        });
        anchor = block.id;
        replace = false;
      } catch (error) {
        const messages = {
          quota: t("Brak miejsca na pliki w tej aktywności."),
          tooLarge: t("Plik jest za duży (do 16 MB)."),
          rateLimited: t("Za dużo plików naraz. Spróbuj za chwilę."),
          unavailable: t("Ten Stellarr nie przechowuje plików aktywności."),
          permission: t("Nie możesz tu dodawać plików."),
          readOnly: t("Nie możesz tu dodawać plików."),
        };
        this.options.toast(messages[error?.code] ?? t("Nie udało się wysłać „{name}”.", { name: file.name }));
      } finally {
        holder.remove();
      }
    }
  }

  async downloadFile(block) {
    if (!block.file?.id) return;
    try {
      const blob = await this.options.files.get(block.file.id);
      download(blob, block.file.name || "plik");
    } catch (error) {
      this.options.toast(error?.code === "notFound" ? t("Tego pliku już nie ma.") : t("Nie udało się pobrać pliku."));
    }
  }

  dragOver(event) {
    if (this.readOnly || !event.dataTransfer?.types?.includes("Files")) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    const target = this.dropTarget(event.clientY);
    this.showDropLine(target);
    clearTimeout(this.dropTimer);
    this.dropTimer = setTimeout(() => (this.dropLine.hidden = true), 300);
  }

  drop(event) {
    const files = [...(event.dataTransfer?.files ?? [])];
    if (!files.length || this.readOnly) return;
    event.preventDefault();
    this.dropLine.hidden = true;
    const { index } = this.dropTarget(event.clientY);
    const blocks = this.blocks;
    const after = index > 0 ? blocks[index - 1].id : null;
    if (after) void this.upload(files, after);
    else {
      const fresh = newBlock("p");
      this.commit((list) => [fresh, ...list]);
      void this.upload(files, fresh.id, { replaceEmpty: true });
    }
  }

  /* ---------- pointer: clicks, hover handles, dragging ---------- */

  click(event) {
    const target = event.target;
    const id = this.idOf(target);
    const block = id ? this.block(id) : null;
    if (!block) return;
    if (target.closest(".check")) {
      if (!this.readOnly) this.toggleCheck(id);
      return;
    }
    if (target.closest(".caret")) {
      this.toggleOpen(id);
      return;
    }
    if (target.closest(".callout-mark") && !this.readOnly) {
      const button = target.closest(".callout-mark");
      menu(button, TONES.map((tone) => ({
        label: { sand: t("Piasek"), sky: t("Niebo"), moss: t("Mech"), rose: t("Róża"), plum: t("Śliwka") }[tone],
        icon: h("span", { class: "tone-swatch", "data-tone": tone }),
        active: block.tone === tone,
        run: () => this.commit((blocks) => this.update(blocks, id, (b) => ({ ...b, tone }))),
      })), { label: t("Kolor wyróżnienia") });
      return;
    }
    if (target.closest(".file-chip")) {
      void this.downloadFile(block);
      return;
    }
    if (target.closest(".page-chip")) {
      if (block.page && this.options.pageMeta(block.page)) this.options.onOpen(block.page);
      return;
    }
    if (target.closest(".image, .divider")) {
      this.selectBlocks([id]);
      return;
    }
    const link = target.closest(".link");
    if (link && (this.readOnly || modKey(event) || document.getSelection()?.isCollapsed)) this.showLink(link);
  }

  clickTail() {
    if (this.readOnly) return;
    const blocks = this.blocks;
    const last = blocks[blocks.length - 1];
    if (last && last.type === "p" && !runsLength(last.text) && !(last.depth ?? 0)) {
      this.placeCaret({ id: last.id, start: 0 });
      return;
    }
    const fresh = newBlock("p");
    this.commit((list) => [...list, fresh], { caret: { id: fresh.id, start: 0 } });
  }

  /** Narrow screens have no hover: the grip follows the block being edited instead. */
  narrow() {
    return Boolean(globalThis.matchMedia?.("(max-width: 760px)").matches);
  }

  hover(event) {
    if (this.dragging || this.readOnly || this.narrow()) return;
    const el = event.target.closest?.(".block");
    if (!el || !this.blocksEl.contains(el) || el.classList.contains("upload")) {
      if (!event.target.closest?.(".handles")) this.handles.hidden = true;
      return;
    }
    this.showHandles(el);
  }

  showHandles(el) {
    this.hovered = el.dataset.id;
    const box = el.getBoundingClientRect();
    const page = this.el.getBoundingClientRect();
    const text = el.querySelector(".text, .divider, .image, .file-chip, .page-chip") ?? el;
    const line = parseFloat(getComputedStyle(text).lineHeight) || 24;
    const textBox = text.getBoundingClientRect();
    const reach = this.narrow() ? 26 : 54;
    this.handles.hidden = false;
    this.handles.style.top = Math.round(textBox.top - page.top + Math.min(line, textBox.height) / 2 - 13) + "px";
    this.handles.style.left = Math.round(box.left - page.left - reach + parseFloat(getComputedStyle(el).paddingLeft || "0")) + "px";
  }

  /** On narrow screens, put the grip beside the block that holds the caret. */
  followCaret() {
    if (!this.narrow() || this.readOnly || this.dragging) return;
    // In block selection the focus sits on the list itself: keep the grip on the selected block it was on.
    const id = this.focusedBlock ?? (this.selected.includes(this.hovered) ? this.hovered : null);
    const el = id ? this.elements.get(id) : null;
    if (el?.isConnected && !el.hidden) this.showHandles(el);
    else this.handles.hidden = true;
  }

  plusClicked() {
    const id = this.hovered;
    const block = this.block(id);
    if (!block) return;
    if (block.type === "p" && !runsLength(block.text)) {
      this.placeCaret({ id, start: 0 });
      this.insertText(id, "/", { start: 0, end: 0 });
      this.openSlash(id, 0);
      return;
    }
    const index = this.indexOf(id);
    const fresh = newBlock("p", block.depth ? { depth: block.depth } : {});
    fresh.text = [{ t: "/" }];
    this.commit((blocks) => {
      blocks.splice(subtreeEnd(blocks, index), 0, fresh);
      return blocks;
    }, { caret: { id: fresh.id, start: 1 } });
    this.openSlash(fresh.id, 0);
  }

  pointerDown(event) {
    if (event.button !== 0) return;
    const text = event.target.closest?.(".text");
    if (text) {
      const startId = this.idOf(text);
      const move = (moveEvent) => {
        if (!(moveEvent.buttons & 1)) return;
        const over = document.elementFromPoint(moveEvent.clientX, moveEvent.clientY)?.closest?.(".block");
        const overId = over?.dataset.id;
        if (!overId || overId === startId || !this.blocksEl.contains(over)) {
          if (this.selected.length && overId === startId) {
            this.clearSelection();
            text.focus();
          }
          return;
        }
        const ids = this.blocks.map((block) => block.id);
        const from = ids.indexOf(startId);
        const to = ids.indexOf(overId);
        const [low, high] = from <= to ? [from, to] : [to, from];
        const hidden = hiddenBlocks(this.blocks);
        this.selectBlocks(ids.slice(low, high + 1).filter((_, index) => !hidden.has(low + index)), { anchor: startId });
      };
      const up = () => {
        document.removeEventListener("pointermove", move);
        document.removeEventListener("pointerup", up);
      };
      document.addEventListener("pointermove", move);
      document.addEventListener("pointerup", up);
      return;
    }
    if (!event.target.closest?.(".block") && this.selected.length) this.clearSelection();
  }

  dropTarget(y) {
    const blocks = this.blocks;
    const hidden = hiddenBlocks(blocks);
    let index = blocks.length;
    for (let at = 0; at < blocks.length; at += 1) {
      if (hidden.has(at)) continue;
      const el = this.elements.get(blocks[at].id);
      if (!el) continue;
      const box = el.getBoundingClientRect();
      if (y < box.top + box.height / 2) {
        index = at;
        break;
      }
    }
    return { index };
  }

  showDropLine({ index }) {
    const blocks = this.blocks;
    const page = this.el.getBoundingClientRect();
    const reference = blocks[index] ? this.elements.get(blocks[index].id) : this.elements.get(blocks[blocks.length - 1]?.id);
    if (!reference) return;
    const box = reference.getBoundingClientRect();
    const y = blocks[index] ? box.top : box.bottom;
    this.dropLine.hidden = false;
    this.dropLine.style.top = Math.round(y - page.top - 1) + "px";
  }

  gripDown(event) {
    if (event.button !== 0 || this.readOnly) return;
    event.preventDefault();
    const id = this.hovered;
    if (!this.block(id)) return;
    const startY = event.clientY;
    let moved = false;
    const ids = this.selected.includes(id) ? this.selected.slice() : [id];
    const move = (moveEvent) => {
      if (!moved && Math.abs(moveEvent.clientY - startY) < 4) return;
      if (!moved) {
        moved = true;
        this.dragging = true;
        this.selectBlocks(ids);
        this.el.classList.add("is-dragging");
      }
      this.showDropLine(this.dropTarget(moveEvent.clientY));
      const scroller = this.host.closest(".main-scroll");
      if (scroller) {
        const view = scroller.getBoundingClientRect();
        if (moveEvent.clientY < view.top + 40) scroller.scrollTop -= 12;
        if (moveEvent.clientY > view.bottom - 40) scroller.scrollTop += 12;
      }
    };
    const up = (upEvent) => {
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", up);
      this.dropLine.hidden = true;
      this.el.classList.remove("is-dragging");
      this.dragging = false;
      if (!moved) {
        this.blockMenu(id, this.gripButton);
        return;
      }
      const { index } = this.dropTarget(upEvent.clientY);
      this.moveTo(ids, index);
    };
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", up);
  }

  /** Moves blocks (with their nested blocks) to stand before the block at `index`. */
  moveTo(ids, index) {
    const blocks = this.blocks;
    const before = blocks[index]?.id ?? null;
    const moving = new Set();
    for (const id of ids) {
      const at = blocks.findIndex((block) => block.id === id);
      for (let item = at; item >= 0 && item < subtreeEnd(blocks, at); item += 1) moving.add(blocks[item].id);
    }
    if (before && moving.has(before)) return;
    this.commit((list) => {
      const group = list.filter((block) => moving.has(block.id));
      const rest = list.filter((block) => !moving.has(block.id));
      const at = before ? rest.findIndex((block) => block.id === before) : rest.length;
      const previous = rest[at - 1];
      const maxDepth = previous ? (previous.depth ?? 0) + 1 : 0;
      const shiftBy = Math.min(0, maxDepth - (group[0].depth ?? 0));
      const placed = shiftBy ? group.map((block) => {
        const depth = Math.max(0, (block.depth ?? 0) + shiftBy);
        const { depth: _, ...plainBlock } = block;
        return depth ? { ...plainBlock, depth } : plainBlock;
      }) : group;
      rest.splice(at, 0, ...placed);
      return rest;
    });
    this.selectBlocks(ids);
  }

  blockMenu(id, anchor) {
    const block = this.block(id);
    if (!block) return;
    const ids = this.selected.includes(id) ? this.selected.slice() : [id];
    this.selectBlocks(ids);
    const items = [];
    if (hasText(block)) items.push({ label: t("Zamień na"), icon: "text", detail: blockKinds().find((kind) => kind.type === block.type)?.label, run: () => this.turnMenu(ids, anchor) });
    if (block.type === "file" || block.type === "image") items.push({ label: t("Pobierz"), icon: "download", run: () => this.downloadFile(block) });
    if (block.type === "page") items.push({ label: t("Otwórz stronę"), icon: "page", run: () => this.options.onOpen(block.page) });
    items.push(
      { label: t("Duplikuj"), icon: "duplicate", hint: MOD + "+D", run: () => this.duplicate(ids) },
      { label: t("Przenieś wyżej"), icon: "up", hint: MOD + "+Shift+↑", run: () => this.shift(ids, -1) },
      { label: t("Przenieś niżej"), icon: "down", hint: MOD + "+Shift+↓", run: () => this.shift(ids, 1) },
      { label: t("Kopiuj jako Markdown"), icon: "markdown", run: () => {
        const markdown = toMarkdown({ title: "", blocks: this.selectedWithChildren() }, { pageTitle: (page) => this.options.pageMeta(page)?.title ?? "" });
        if (copyToClipboard(markdown)) this.options.toast(t("Skopiowano"));
      } },
      { label: ids.length > 1 ? plural(ids.length, "Usuń {n} blok", "Usuń {n} bloki", "Usuń {n} bloków") : t("Usuń"), icon: "trash", hint: "Del", danger: true, run: () => this.removeBlocks(this.selectedWithChildren().map((item) => item.id)) },
    );
    menu(anchor, items, { label: t("Menu bloku"), onClose: () => {
      if (this.selected.length) this.blocksEl.focus({ preventScroll: true });
    } });
  }

  turnMenu(ids, anchor) {
    const block = this.block(ids[0]);
    menu(anchor, blockKinds().filter((kind) => hasText({ type: kind.type })).map((kind) => ({
      label: kind.label,
      icon: kind.icon,
      active: block?.type === kind.type,
      run: () => this.turnBlocks(ids, kind.type),
    })), { label: t("Zamień na") });
  }

  /* ---------- presence ---------- */

  /** People on this page: [{ person, block }]. */
  setPeople(list) {
    this.people = new Map();
    for (const { person, block } of list) {
      if (!block) continue;
      if (!this.people.has(block)) this.people.set(block, []);
      this.people.get(block).push(person);
    }
    this.paintPresence();
  }

  paintPresence() {
    for (const [id, el] of this.elements) {
      const people = this.people.get(id) ?? [];
      let marks = el.querySelector(":scope > .block-people");
      if (!people.length) {
        marks?.remove();
        el.classList.remove("has-people");
        el.style.removeProperty("--person");
        continue;
      }
      if (!marks) {
        marks = h("span", { class: "block-people", "aria-hidden": "true" });
        el.append(marks);
      }
      marks.replaceChildren(...people.slice(0, 3).map((person) => avatar(person, 18)));
      el.classList.add("has-people");
      el.style.setProperty("--person", marks.firstChild.style.getPropertyValue("--hue"));
    }
  }

  setReadOnly(readOnly) {
    if (this.readOnly === readOnly) return;
    this.readOnly = readOnly;
    this.titleEl.contentEditable = readOnly ? "false" : "true";
    for (const el of this.elements.values()) el.remove();
    this.elements.clear();
    this.handles.hidden = true;
    this.render();
  }

  destroy() {
    closeFloating();
    this.hideToolbar();
    clearTimeout(this.toolbarTimer);
    for (const dispose of this.disposers) dispose();
    for (const id of this.fileUses) this.options.urls.drop(id);
    this.fileUses.clear();
    this.el.remove();
  }
}
