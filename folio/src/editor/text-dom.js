import { normalize } from "../model/runs.js";

/*
 * Rich text in the DOM. Everything stored is put in with textContent: tags
 * come only from our marks, and a link keeps its address in a data attribute
 * (the frame cannot open links, and an <a href> would navigate it away).
 */
const WRAP = [["c", "code"], ["s", "s"], ["u", "u"], ["i", "em"], ["b", "strong"]];

export const renderRuns = (runs, doc = document) => {
  const fragment = doc.createDocumentFragment();
  const list = normalize(runs);
  for (const run of list) {
    let node = doc.createTextNode(run.t);
    for (const [mark, tag] of WRAP) {
      if (!(run.m ?? "").includes(mark)) continue;
      const wrap = doc.createElement(tag);
      wrap.append(node);
      node = wrap;
    }
    if (run.a) {
      const link = doc.createElement("span");
      link.className = "link";
      link.dataset.href = run.a;
      link.append(node);
      node = link;
    }
    fragment.append(node);
  }
  // A line break at the very end needs something after it to show.
  if (list.length && list[list.length - 1].t.endsWith("\n")) {
    const tail = doc.createElement("br");
    tail.dataset.tail = "";
    fragment.append(tail);
  }
  return fragment;
};

/** Puts runs into an element; returns whether anything changed. */
export const setRuns = (element, runs) => {
  const scratch = element.ownerDocument.createElement("div");
  scratch.append(renderRuns(runs, element.ownerDocument));
  if (scratch.innerHTML === element.innerHTML) return false;
  element.replaceChildren(...scratch.childNodes);
  return true;
};

const TAG_MARKS = { STRONG: "b", B: "b", EM: "i", I: "i", U: "u", S: "s", STRIKE: "s", DEL: "s", CODE: "c" };

const marksOfElement = (element) => {
  let marks = TAG_MARKS[element.tagName] ?? "";
  const style = element.style;
  if (style) {
    const weight = style.fontWeight;
    if (weight === "bold" || Number(weight) >= 600) marks += "b";
    if (style.fontStyle === "italic") marks += "i";
    const decoration = style.textDecorationLine || style.textDecoration || "";
    if (decoration.includes("underline")) marks += "u";
    if (decoration.includes("line-through")) marks += "s";
  }
  return marks;
};

/** Reads the runs an editable element shows, whatever the browser put in it. */
export const readRuns = (element) => {
  const runs = [];
  const walk = (node, marks, href) => {
    for (const child of node.childNodes) {
      if (child.nodeType === 3) {
        if (child.data) runs.push({ t: child.data.replace(/ /g, " "), m: marks, a: href });
      } else if (child.nodeType === 1) {
        if (child.tagName === "BR") {
          if (!("tail" in child.dataset) && !(child === element.lastChild)) runs.push({ t: "\n", m: marks, a: href });
          continue;
        }
        if (child.tagName === "DIV" || child.tagName === "P") {
          // Some browsers wrap a new line in a block element.
          if (runs.length && !runs[runs.length - 1].t.endsWith("\n")) runs.push({ t: "\n" });
        }
        const nextHref = child.dataset?.href ?? href;
        walk(child, marks + marksOfElement(child), nextHref);
      }
    }
  };
  walk(element, "", "");
  return normalize(runs);
};

/** Whether the element holds anything our own rendering would not. */
export const isCanonical = (element, runs) => {
  const scratch = element.ownerDocument.createElement("div");
  scratch.append(renderRuns(runs, element.ownerDocument));
  return scratch.innerHTML === element.innerHTML;
};

/* Caret and selection as character offsets inside one editable element. */

const lengthOf = (node) => {
  if (node.nodeType === 3) return node.data.length;
  if (node.nodeName === "BR") return "tail" in node.dataset ? 0 : 1;
  let total = 0;
  for (const child of node.childNodes) total += lengthOf(child);
  return total;
};

/** The offset of (container, offset) counted from the start of `root`. */
export const offsetOf = (root, container, offset) => {
  if (!root.contains(container)) return container.compareDocumentPosition(root) & Node.DOCUMENT_POSITION_FOLLOWING ? 0 : lengthOf(root);
  let total = 0;
  const walk = (node) => {
    if (node === container) {
      if (node.nodeType === 3) total += offset;
      else for (let index = 0; index < offset && index < node.childNodes.length; index += 1) total += lengthOf(node.childNodes[index]);
      return true;
    }
    if (node.nodeType === 3) {
      total += node.data.length;
      return false;
    }
    if (node.nodeName === "BR") {
      total += lengthOf(node);
      return false;
    }
    for (const child of node.childNodes) if (walk(child)) return true;
    return false;
  };
  for (const child of root.childNodes) if (walk(child)) return total;
  return total;
};

export const getSelectionOffsets = (root) => {
  const selection = root.ownerDocument.getSelection();
  if (!selection || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  if (!root.contains(range.startContainer) && range.startContainer !== root) return null;
  const start = offsetOf(root, range.startContainer, range.startOffset);
  const end = range.collapsed ? start : offsetOf(root, range.endContainer, range.endOffset);
  return { start: Math.min(start, end), end: Math.max(start, end), collapsed: range.collapsed };
};

/** The DOM position of a character offset inside `root`. */
export const pointAt = (root, target) => {
  let left = target;
  const walk = (node) => {
    for (let index = 0; index < node.childNodes.length; index += 1) {
      const child = node.childNodes[index];
      if (child.nodeType === 3) {
        if (left <= child.data.length) return { node: child, offset: left };
        left -= child.data.length;
      } else if (child.nodeName === "BR") {
        const size = lengthOf(child);
        if (left < size || (size === 0 && left === 0)) return { node, offset: index };
        left -= size;
      } else {
        const found = walk(child);
        if (found) return found;
      }
    }
    return null;
  };
  return walk(root) ?? { node: root, offset: root.childNodes.length };
};

export const setSelectionOffsets = (root, start, end = start) => {
  const doc = root.ownerDocument;
  const selection = doc.getSelection();
  if (!selection) return;
  const range = doc.createRange();
  const from = pointAt(root, start);
  const to = end === start ? from : pointAt(root, end);
  range.setStart(from.node, from.offset);
  range.setEnd(to.node, to.offset);
  selection.removeAllRanges();
  selection.addRange(range);
};

/** Whether the caret sits on the first or last visual line of the element. */
export const caretLine = (root) => {
  const selection = root.ownerDocument.getSelection();
  if (!selection || selection.rangeCount === 0) return { first: true, last: true };
  const range = selection.getRangeAt(0).cloneRange();
  range.collapse(true);
  let rect = range.getClientRects()[0] ?? null;
  const box = root.getBoundingClientRect();
  if (!rect) {
    const offsets = getSelectionOffsets(root);
    const length = lengthOf(root);
    if (!offsets || length === 0) return { first: true, last: true };
    return { first: offsets.start === 0, last: offsets.end === length };
  }
  const style = getComputedStyle(root);
  const line = parseFloat(style.lineHeight) || rect.height || 20;
  const top = box.top + parseFloat(style.paddingTop || "0");
  const bottom = box.bottom - parseFloat(style.paddingBottom || "0");
  return { first: rect.top - top < line * 0.75, last: bottom - rect.bottom < line * 0.75, x: rect.left };
};

/** Puts the caret in `root` at the point nearest the given x on its first or last line. */
export const caretAtX = (root, x, line) => {
  const doc = root.ownerDocument;
  const box = root.getBoundingClientRect();
  const y = line === "first" ? box.top + 6 : box.bottom - 6;
  let range = null;
  if (doc.caretRangeFromPoint) range = doc.caretRangeFromPoint(x, y);
  else if (doc.caretPositionFromPoint) {
    const position = doc.caretPositionFromPoint(x, y);
    if (position) {
      range = doc.createRange();
      range.setStart(position.offsetNode, position.offset);
    }
  }
  if (range && root.contains(range.startContainer)) {
    const offset = offsetOf(root, range.startContainer, range.startOffset);
    setSelectionOffsets(root, offset);
    return true;
  }
  setSelectionOffsets(root, line === "first" ? 0 : lengthOf(root));
  return false;
};

export const textLength = lengthOf;
