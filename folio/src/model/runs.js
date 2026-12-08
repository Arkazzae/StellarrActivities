/*
 * Rich text is a list of runs: { t: text, m?: marks, a?: link }.
 * Marks are letters in a fixed order: b bold, i italic, u underline,
 * s strikethrough, c code. Offsets count UTF-16 code units, as the DOM does.
 */
export const MARKS = "biusc";

const sortMarks = (marks) => [...new Set(marks ?? "")].filter((mark) => MARKS.includes(mark))
  .sort((x, y) => MARKS.indexOf(x) - MARKS.indexOf(y)).join("");

const sameAttrs = (x, y) => (x.m ?? "") === (y.m ?? "") && (x.a ?? "") === (y.a ?? "");

const make = (t, m, a) => {
  const run = { t };
  if (m) run.m = m;
  if (a) run.a = a;
  return run;
};

/** Drops empty runs, joins neighbours that look the same and orders marks. */
export const normalize = (runs) => {
  const out = [];
  for (const run of runs ?? []) {
    if (!run || typeof run.t !== "string" || run.t === "") continue;
    const next = make(run.t, sortMarks(run.m), typeof run.a === "string" ? run.a : "");
    const last = out[out.length - 1];
    if (last && sameAttrs(last, next)) last.t += next.t;
    else out.push(next);
  }
  return out;
};

export const plain = (runs) => (runs ?? []).map((run) => run.t).join("");
export const length = (runs) => (runs ?? []).reduce((sum, run) => sum + run.t.length, 0);
export const fromPlain = (text) => normalize([{ t: String(text ?? "") }]);
export const isEmpty = (runs) => length(runs) === 0;

export const sameRuns = (x, y) => {
  const a = normalize(x);
  const b = normalize(y);
  return a.length === b.length && a.every((run, index) => run.t === b[index].t && sameAttrs(run, b[index]));
};

/** The runs between two offsets. */
export const slice = (runs, start, end = Infinity) => {
  const out = [];
  let at = 0;
  for (const run of runs ?? []) {
    const from = Math.max(start, at);
    const to = Math.min(end, at + run.t.length);
    if (to > from) out.push(make(run.t.slice(from - at, to - at), run.m, run.a));
    at += run.t.length;
    if (at >= end) break;
  }
  return normalize(out);
};

export const concat = (...parts) => normalize(parts.flat());

/**
 * Marks and link a character typed at `offset` takes: those of the character
 * before it (the first one at the start). Typing at the end of a link does
 * not lengthen it.
 */
export const attrsAt = (runs, offset) => {
  const list = normalize(runs);
  let at = 0;
  for (let index = 0; index < list.length; index += 1) {
    const run = list[index];
    const end = at + run.t.length;
    if (offset === 0) return { m: run.m ?? "", a: "" };
    if (offset > at && offset <= end) {
      const next = offset === end ? list[index + 1] : run;
      return { m: run.m ?? "", a: run.a && next?.a === run.a ? run.a : "" };
    }
    at = end;
  }
  return { m: "", a: "" };
};

export const insert = (runs, offset, text, attrs = attrsAt(runs, offset)) =>
  concat(slice(runs, 0, offset), [make(text, attrs.m, attrs.a)], slice(runs, offset));

export const remove = (runs, start, end) => concat(slice(runs, 0, start), slice(runs, end));

/** Applies `change(run) → run` to the characters between two offsets. */
const mapRange = (runs, start, end, change) =>
  concat(slice(runs, 0, start), slice(runs, start, end).map(change), slice(runs, end));

/** Whether every character between the offsets carries the mark. */
export const hasMark = (runs, start, end, mark) => {
  const part = slice(runs, start, end);
  return part.length > 0 && part.every((run) => (run.m ?? "").includes(mark));
};

/** Adds the mark to the range, or takes it off when the whole range has it. */
export const toggleMark = (runs, start, end, mark) => {
  if (!MARKS.includes(mark) || end <= start) return normalize(runs);
  const on = !hasMark(runs, start, end, mark);
  return mapRange(runs, start, end, (run) =>
    make(run.t, sortMarks(on ? (run.m ?? "") + mark : (run.m ?? "").replace(mark, "")), run.a));
};

/** Adds the mark to the range whether or not part of it has it. */
export const addMark = (runs, start, end, mark) =>
  MARKS.includes(mark) ? mapRange(runs, start, end, (run) => make(run.t, sortMarks((run.m ?? "") + mark), run.a)) : normalize(runs);

export const setLink = (runs, start, end, href) =>
  mapRange(runs, start, end, (run) => make(run.t, run.m, href || ""));

/** The link under an offset with the offsets it spans, or null. */
export const linkAt = (runs, offset) => {
  const list = normalize(runs);
  const starts = [];
  let at = 0;
  for (const run of list) {
    starts.push(at);
    at += run.t.length;
  }
  for (let index = 0; index < list.length; index += 1) {
    const run = list[index];
    const end = starts[index] + run.t.length;
    if (!run.a || offset < starts[index] || offset > end) continue;
    let first = index;
    let last = index;
    while (first > 0 && list[first - 1].a === run.a) first -= 1;
    while (last + 1 < list.length && list[last + 1].a === run.a) last += 1;
    return { href: run.a, start: starts[first], end: starts[last] + list[last].t.length };
  }
  return null;
};

/** Links people may keep: web, mail and phone addresses, nothing that runs code. */
export const safeHref = (value) => {
  const text = String(value ?? "").trim();
  if (!text || text.length > 2048 || /[\u0000-\u001f\s]/.test(text)) return null;
  if (/^(https?:\/\/|mailto:|tel:)/i.test(text)) {
    try {
      const url = new URL(text);
      return ["http:", "https:", "mailto:", "tel:"].includes(url.protocol) ? text : null;
    } catch {
      return null;
    }
  }
  if (/^[\w.-]+\.[a-z]{2,}(\/\S*)?$/i.test(text)) return "https://" + text;
  return null;
};

/*
 * Tokens let the text merge treat each character with its marks as one item:
 * two people formatting and typing in one paragraph merge like plain text.
 */
const SEP = "\u0000";
export const toTokens = (runs) => {
  const tokens = [];
  for (const run of runs ?? []) {
    const tail = SEP + (run.m ?? "") + SEP + (run.a ?? "");
    for (const char of run.t) tokens.push(char + tail);
  }
  return tokens;
};

export const fromTokens = (tokens) => normalize(tokens.map((token) => {
  const [t, m, a] = token.split(SEP);
  return make(t, m, a);
}));

/** Keeps runs within `max` characters, cutting at the end. */
export const clip = (runs, max) => (length(runs) > max ? slice(runs, 0, max) : normalize(runs));
