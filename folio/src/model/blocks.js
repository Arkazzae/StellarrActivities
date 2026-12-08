import { newId } from "./ids.js";
import { normalize } from "./runs.js";

/*
 * A page body is { v: 1, blocks: [...] }: a flat list in reading order.
 * Nesting is `depth` (0–6): list items, to-dos and the content of a toggle
 * sit deeper than the block they belong to.
 *
 * Block fields:
 *   id      stable across edits; merges match blocks by it
 *   type    see TYPES
 *   text    rich text runs (text types)
 *   depth   0–6
 *   checked to-do
 *   open    toggle shows its content (missing: closed)
 *   tone    callout tint
 *   lang    code block language label
 *   file    image / file: { id, name, type, size, w?, h? }
 *   page    sub-page link: the page id in the same scope
 */
export const TYPES = ["p", "h1", "h2", "h3", "ul", "ol", "todo", "toggle", "quote", "callout", "code", "hr", "image", "file", "page"];
export const TEXT_TYPES = new Set(["p", "h1", "h2", "h3", "ul", "ol", "todo", "toggle", "quote", "callout", "code"]);
export const LIST_TYPES = new Set(["ul", "ol", "todo", "toggle"]);
export const MAX_DEPTH = 6;
export const TONES = ["sand", "sky", "moss", "rose", "plum"];

export const hasText = (block) => TEXT_TYPES.has(block?.type);

export const newBlock = (type = "p", fields = {}) => {
  const block = { id: newId(), type, ...fields };
  if (hasText(block)) block.text = normalize(block.text ?? []);
  else delete block.text;
  if (!block.depth) delete block.depth;
  return block;
};

/** Turns a block into another text type, keeping its id, text and depth. */
export const turnInto = (block, type) => {
  const next = { id: block.id, type, text: hasText(block) ? block.text : [] };
  if (block.depth) next.depth = block.depth;
  if (type === "todo") next.checked = false;
  if (type === "callout") next.tone = block.tone ?? TONES[0];
  if (type === "code") next.lang = block.lang ?? "";
  return next;
};

export const emptyBody = () => ({ v: 1, blocks: [newBlock("p")] });

/** A body as read from storage, with anything unknown dropped. */
export const cleanBody = (value) => {
  const blocks = Array.isArray(value?.blocks) ? value.blocks : [];
  const seen = new Set();
  const out = [];
  for (const raw of blocks) {
    if (!raw || typeof raw.id !== "string" || seen.has(raw.id) || !TYPES.includes(raw.type)) continue;
    seen.add(raw.id);
    const block = { ...raw };
    if (hasText(block)) block.text = normalize(Array.isArray(block.text) ? block.text : []);
    const depth = Number.isInteger(block.depth) ? Math.min(Math.max(block.depth, 0), MAX_DEPTH) : 0;
    if (depth) block.depth = depth;
    else delete block.depth;
    out.push(block);
  }
  return { v: 1, blocks: out.length ? out : [newBlock("p")] };
};

/** The number an ordered-list item shows: its place among same-depth items in a row. */
export const listNumber = (blocks, index) => {
  const block = blocks[index];
  const depth = block.depth ?? 0;
  let number = 1;
  for (let at = index - 1; at >= 0; at -= 1) {
    const other = blocks[at];
    const otherDepth = other.depth ?? 0;
    if (otherDepth > depth) continue;
    if (otherDepth < depth || other.type !== "ol") break;
    number += 1;
  }
  return number;
};

/** Indexes of blocks hidden inside closed toggles. */
export const hiddenBlocks = (blocks) => {
  const hidden = new Set();
  let closedAt = null;
  blocks.forEach((block, index) => {
    const depth = block.depth ?? 0;
    if (closedAt !== null && depth > closedAt) {
      hidden.add(index);
      return;
    }
    closedAt = block.type === "toggle" && !block.open ? depth : null;
  });
  return hidden;
};

/** The index after the last block nested under the block at `index`. */
export const subtreeEnd = (blocks, index) => {
  const depth = blocks[index].depth ?? 0;
  let end = index + 1;
  while (end < blocks.length && (blocks[end].depth ?? 0) > depth) end += 1;
  return end;
};

/** File ids a body points at. */
export const filesOf = (body) => (body?.blocks ?? []).flatMap((block) => (block.file?.id ? [block.file.id] : []));
