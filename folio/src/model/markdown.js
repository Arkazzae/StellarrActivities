import { listNumber, newBlock } from "./blocks.js";
import { normalize, safeHref } from "./runs.js";

/* Markdown out (export, copy) and in (paste of plain text). */

const escapeInline = (text) => text.replace(/([\\`*_~[\]])/g, "\\$1");

export const runsToMarkdown = (runs) => normalize(runs).map((run) => {
  const marks = run.m ?? "";
  if (marks.includes("c")) {
    const fence = run.t.includes("`") ? "``" : "`";
    let text = fence + run.t + fence;
    if (run.a) text = "[" + text + "](" + run.a + ")";
    return text;
  }
  let text = escapeInline(run.t);
  const lead = text.match(/^\s*/)[0];
  const trail = text.slice(lead.length).match(/\s*$/)[0];
  let core = text.slice(lead.length, text.length - trail.length);
  if (core) {
    if (marks.includes("s")) core = "~~" + core + "~~";
    if (marks.includes("i")) core = "_" + core + "_";
    if (marks.includes("b")) core = "**" + core + "**";
    if (marks.includes("u")) core = "<u>" + core + "</u>";
    if (run.a) core = "[" + core + "](" + run.a + ")";
  }
  return lead + core + trail;
}).join("");

const plainText = (runs) => normalize(runs).map((run) => run.t).join("");

/**
 * A page as Markdown. `title` goes first as a heading; `fileName(block)` names
 * an image or file (they stay in Stellarr, so only their names travel).
 */
export const toMarkdown = ({ title, blocks }, { pageTitle = (id) => id } = {}) => {
  const lines = [];
  if (title) lines.push("# " + escapeInline(title), "");
  let previousList = false;
  blocks.forEach((block, index) => {
    const indent = "  ".repeat(block.depth ?? 0);
    const text = block.text ? runsToMarkdown(block.text).replace(/\n/g, "  \n" + indent) : "";
    const isList = ["ul", "ol", "todo", "toggle"].includes(block.type);
    if (lines.length && !(isList && previousList) && lines[lines.length - 1] !== "") lines.push("");
    previousList = isList;
    switch (block.type) {
      case "h1": lines.push("## " + text); break;
      case "h2": lines.push("### " + text); break;
      case "h3": lines.push("#### " + text); break;
      case "ul": case "toggle": lines.push(indent + "- " + text); break;
      case "ol": lines.push(indent + listNumber(blocks, index) + ". " + text); break;
      case "todo": lines.push(indent + (block.checked ? "- [x] " : "- [ ] ") + text); break;
      case "quote": lines.push(...plainLines(text).map((line) => "> " + line)); break;
      case "callout": lines.push(...plainLines(text).map((line) => "> " + line)); break;
      case "code": {
        const body = plainText(block.text);
        const fence = body.includes("```") ? "~~~" : "```";
        lines.push(fence + (block.lang ?? ""), ...body.split("\n"), fence);
        break;
      }
      case "hr": lines.push("---"); break;
      case "image": lines.push("![" + escapeInline(block.file?.name ?? "") + "]()"); break;
      case "file": lines.push("[" + escapeInline(block.file?.name ?? "") + "]()"); break;
      case "page": lines.push("[" + escapeInline(pageTitle(block.page)) + "]()"); break;
      default: lines.push(indent + text);
    }
  });
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
};

const plainLines = (text) => text.split("  \n");

/** Inline Markdown: **bold**, *italic* or _italic_, ~~strike~~, `code`, [text](url), <u>underline</u>. */
export const parseInline = (source) => {
  const runs = [];
  const push = (t, m = "", a = "") => {
    if (t) runs.push({ t, m, a });
  };
  const walk = (text, marks, href) => {
    let buffer = "";
    let at = 0;
    const flush = () => {
      push(buffer, marks, href);
      buffer = "";
    };
    while (at < text.length) {
      const rest = text.slice(at);
      if (rest[0] === "\\" && rest.length > 1 && /[\\`*_~[\]<>]/.test(rest[1])) {
        buffer += rest[1];
        at += 2;
        continue;
      }
      let match = rest.match(/^(`+)([\s\S]+?)\1/);
      if (match) {
        flush();
        push(match[2], marks + "c", href);
        at += match[0].length;
        continue;
      }
      match = rest.match(/^\[([^\]]+)\]\(([^)\s]+)\)/);
      if (match && safeHref(match[2])) {
        flush();
        walk(match[1], marks, safeHref(match[2]));
        at += match[0].length;
        continue;
      }
      match = rest.match(/^(\*\*|__)(?=\S)([\s\S]*?\S)\1/) ?? null;
      if (match) {
        flush();
        walk(match[2], marks + "b", href);
        at += match[0].length;
        continue;
      }
      match = rest.match(/^~~(?=\S)([\s\S]*?\S)~~/);
      if (match) {
        flush();
        walk(match[1], marks + "s", href);
        at += match[0].length;
        continue;
      }
      match = rest.match(/^<u>([\s\S]+?)<\/u>/);
      if (match) {
        flush();
        walk(match[1], marks + "u", href);
        at += match[0].length;
        continue;
      }
      match = rest.match(/^([*_])(?=\S)([\s\S]*?\S)\1(?![*_\w])/);
      if (match && !(match[1] === "_" && /\w/.test(text[at - 1] ?? ""))) {
        flush();
        walk(match[2], marks + "i", href);
        at += match[0].length;
        continue;
      }
      const bare = rest.match(/^https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"]/);
      if (bare && !href && !/\w/.test(text[at - 1] ?? "")) {
        flush();
        push(bare[0], marks, bare[0]);
        at += bare[0].length;
        continue;
      }
      buffer += rest[0];
      at += 1;
    }
    flush();
  };
  walk(source, "", "");
  return normalize(runs);
};

/** Blocks from Markdown or plain text: one block per paragraph or list item. */
export const fromMarkdown = (source) => {
  const lines = String(source ?? "").replace(/\r\n?/g, "\n").split("\n");
  const blocks = [];
  let paragraph = null;
  const endParagraph = () => {
    paragraph = null;
  };
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const fence = line.match(/^\s*(```|~~~)\s*([\w+#.-]*)\s*$/);
    if (fence) {
      endParagraph();
      const body = [];
      index += 1;
      while (index < lines.length && !lines[index].trim().startsWith(fence[1])) body.push(lines[index++]);
      blocks.push(newBlock("code", { text: [{ t: body.join("\n") }], lang: fence[2] ?? "" }));
      continue;
    }
    if (!line.trim()) {
      endParagraph();
      continue;
    }
    const indent = line.match(/^[ \t]*/)[0].replace(/\t/g, "  ").length;
    const depth = Math.min(Math.floor(indent / 2), 6);
    const body = line.trim();
    let match;
    const add = (type, text, fields = {}) => {
      endParagraph();
      blocks.push(newBlock(type, { text: parseInline(text), ...(depth ? { depth } : {}), ...fields }));
    };
    if ((match = body.match(/^(#{1,6})\s+(.*)$/))) {
      endParagraph();
      const level = match[1].length;
      blocks.push(newBlock(level === 1 ? "h1" : level === 2 ? "h2" : "h3", { text: parseInline(match[2].replace(/\s+#+\s*$/, "")) }));
    } else if (/^(-{3,}|\*{3,}|_{3,})$/.test(body.replace(/\s/g, ""))) {
      endParagraph();
      blocks.push(newBlock("hr"));
    } else if ((match = body.match(/^[-*+]\s+\[([ xX])\]\s+(.*)$/))) add("todo", match[2], { checked: match[1] !== " " });
    else if ((match = body.match(/^[-*+•]\s+(.*)$/))) add("ul", match[1]);
    else if ((match = body.match(/^\d{1,9}[.)]\s+(.*)$/))) add("ol", match[1]);
    else if ((match = body.match(/^>\s?(.*)$/))) {
      const last = blocks[blocks.length - 1];
      if (paragraph === "quote" && last?.type === "quote") last.text = normalize([...last.text, { t: "\n" }, ...parseInline(match[1])]);
      else {
        add("quote", match[1]);
        paragraph = "quote";
      }
    } else if (paragraph === "p") {
      const last = blocks[blocks.length - 1];
      last.text = normalize([...last.text, { t: "\n" }, ...parseInline(body)]);
    } else {
      add("p", body);
      paragraph = "p";
    }
  }
  return blocks;
};

/** Shortcuts typed at the start of a block: "# " makes a heading and so on. */
export const SHORTCUTS = [
  [/^#\s$/, "h1"], [/^##\s$/, "h2"], [/^###\s$/, "h3"],
  [/^[-*+]\s$/, "ul"], [/^1[.)]\s$/, "ol"], [/^\[\s?\]\s$/, "todo"], [/^\[[xX]\]\s$/, "todo", { checked: true }],
  [/^>\s$/, "quote"], [/^"\s$/, "quote"], [/^```$/, "code"], [/^!\s$/, "callout"], [/^\|>\s$/, "toggle"],
];
export const shortcutFor = (prefix) => {
  for (const [pattern, type, fields] of SHORTCUTS) if (pattern.test(prefix)) return { type, fields: fields ?? {} };
  return null;
};

/*
 * Marks typed around a word: "**word**" turns bold once the closing pair is
 * typed. Returns { start, end, inner, mark } for the text before the caret.
 */
const INLINE_SHORTCUTS = [
  [/(^|[^*\\])\*\*([^*\s](?:[^*]*[^*\s])?)\*\*$/, "b", 2],
  [/(^|[^~\\])~~([^~\s](?:[^~]*[^~\s])?)~~$/, "s", 2],
  [/(^|[^`\\])`([^`]+)`$/, "c", 1],
  [/(^|[^*\\])\*([^*\s](?:[^*]*[^*\s])?)\*$/, "i", 1],
  [/(^|[^_\w\\])_([^_\s](?:[^_]*[^_\s])?)_$/, "i", 1],
];
export const inlineShortcut = (before) => {
  for (const [pattern, mark, size] of INLINE_SHORTCUTS) {
    const match = before.match(pattern);
    if (!match) continue;
    const start = match.index + match[1].length;
    return { start, end: before.length, inner: match[2], mark, size };
  }
  return null;
};
