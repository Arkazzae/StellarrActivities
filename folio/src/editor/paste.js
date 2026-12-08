import { newBlock } from "../model/blocks.js";
import { fromMarkdown } from "../model/markdown.js";
import { normalize, safeHref } from "../model/runs.js";

/*
 * Pasted HTML becomes blocks. Only text, our marks and safe links survive:
 * no attributes, styles, scripts or images travel (pictures come as files).
 * The parser works on any DOM-like tree, so tests can feed it plain objects.
 */
const INLINE_MARKS = { B: "b", STRONG: "b", I: "i", EM: "i", U: "u", S: "s", STRIKE: "s", DEL: "s", CODE: "c", KBD: "c", SAMP: "c" };
const SKIP = new Set(["SCRIPT", "STYLE", "TEMPLATE", "NOSCRIPT", "IFRAME", "OBJECT", "EMBED", "SVG", "CANVAS", "HEAD", "TITLE", "META", "LINK", "BUTTON", "SELECT", "INPUT", "TEXTAREA"]);
const BLOCKS = {
  P: "p", DIV: "p", SECTION: "p", ARTICLE: "p", HEADER: "p", FOOTER: "p", MAIN: "p", ASIDE: "p", FIGCAPTION: "p", DD: "p", DT: "p",
  H1: "h1", H2: "h2", H3: "h3", H4: "h3", H5: "h3", H6: "h3", BLOCKQUOTE: "quote", PRE: "code", LI: "li", TR: "p",
};

const styleMarks = (node) => {
  const style = node.getAttribute?.("style") ?? "";
  let marks = "";
  if (/font-weight\s*:\s*(bold|[6-9]00)/i.test(style)) marks += "b";
  if (/font-style\s*:\s*italic/i.test(style)) marks += "i";
  if (/text-decoration[^;]*underline/i.test(style)) marks += "u";
  if (/text-decoration[^;]*line-through/i.test(style)) marks += "s";
  return marks;
};

export const htmlToBlocks = (root) => {
  const blocks = [];
  let current = null;
  const start = (type, fields = {}) => {
    current = { type, runs: [], fields };
    blocks.push(current);
    return current;
  };
  const text = (value, marks, href) => {
    if (!value) return;
    if (!current) start("p");
    current.runs.push({ t: value, m: marks, a: href });
  };
  const close = () => {
    current = null;
  };
  const walk = (node, marks, href, list, depth, pre) => {
    for (const child of node.childNodes ?? []) {
      if (child.nodeType === 3) {
        let value = child.data ?? child.nodeValue ?? "";
        if (!pre) value = value.replace(/[\t\n\r ]+/g, " ");
        if (!pre && (!current || current.runs.length === 0)) value = value.replace(/^ /, "");
        text(value.replace(/ /g, " "), marks, href);
        continue;
      }
      if (child.nodeType !== 1) continue;
      const tag = String(child.tagName ?? child.nodeName).toUpperCase();
      if (SKIP.has(tag)) continue;
      if (tag === "BR") {
        text("\n", marks, href);
        continue;
      }
      if (tag === "HR") {
        close();
        blocks.push({ type: "hr", runs: [], fields: {} });
        continue;
      }
      if (tag === "IMG") continue;
      if (tag === "UL" || tag === "OL") {
        close();
        walk(child, marks, href, tag === "OL" ? "ol" : "ul", list ? depth + 1 : depth, pre);
        close();
        continue;
      }
      if (tag === "INPUT") continue;
      const blockType = BLOCKS[tag];
      if (blockType) {
        close();
        if (blockType === "li") {
          const box = child.querySelector?.('input[type="checkbox"]');
          const todo = box || /^\s*\[[ xX]\]\s/.test(child.textContent ?? "");
          const block = start(todo ? "todo" : list ?? "ul", depth ? { depth: Math.min(depth, 6) } : {});
          if (todo) block.fields.checked = box ? box.hasAttribute?.("checked") : /^\s*\[[xX]\]/.test(child.textContent ?? "");
        } else if (blockType !== "p") start(blockType);
        walk(child, marks, href, null, depth + (blockType === "li" ? 1 : 0), pre || blockType === "code");
        close();
        continue;
      }
      let nextMarks = marks + (INLINE_MARKS[tag] ?? "") + styleMarks(child);
      let nextHref = href;
      if (tag === "A") nextHref = safeHref(child.getAttribute?.("href")) ?? href;
      if (tag === "SPAN" && child.getAttribute?.("data-href")) nextHref = safeHref(child.getAttribute("data-href")) ?? href;
      if (pre) nextMarks = marks;
      walk(child, nextMarks, nextHref, list, depth, pre);
    }
  };
  walk(root, "", "", null, 0, false);
  return blocks
    .map(({ type, runs, fields }) => {
      if (type === "hr") return newBlock("hr");
      let clean = normalize(runs.map((run) => ({ ...run, m: type === "code" ? "" : run.m })));
      // Trim the edges of the block.
      if (clean.length) {
        clean[0] = { ...clean[0], t: clean[0].t.replace(/^[ \n]+/, "") };
        const last = clean.length - 1;
        clean[last] = { ...clean[last], t: clean[last].t.replace(/[ \n]+$/, "") };
        clean = normalize(clean);
      }
      if (!clean.length && type !== "todo") return null;
      if (type === "todo" && clean.length) clean = normalize([{ ...clean[0], t: clean[0].t.replace(/^\[[ xX]\]\s/, "") }, ...clean.slice(1)]);
      return newBlock(type, { text: clean, ...fields });
    })
    .filter(Boolean);
};

/** What a paste should insert: blocks, or inline runs when it is one plain paragraph. */
export const pastedContent = ({ html, text }, parseHtml) => {
  if (html && parseHtml) {
    const blocks = htmlToBlocks(parseHtml(html));
    if (blocks.length) return blocks;
  }
  const source = String(text ?? "");
  if (!source) return [];
  return fromMarkdown(source);
};
