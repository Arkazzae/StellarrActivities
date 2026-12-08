import { fromTokens, normalize, toTokens } from "./runs.js";

/*
 * Three-way merges. `base` is what this client last read from the server,
 * `local` is base with this client's edits, `remote` is what the server holds
 * now. The result keeps everybody's changes; where two people changed the
 * same spot, `local` wins, which is the write that reaches the server last.
 */

export const equal = (x, y) => {
  if (x === y) return true;
  if (typeof x !== typeof y || x === null || y === null || typeof x !== "object") return false;
  if (Array.isArray(x) !== Array.isArray(y)) return false;
  if (Array.isArray(x)) return x.length === y.length && x.every((item, index) => equal(item, y[index]));
  const keys = Object.keys(x).filter((key) => x[key] !== undefined);
  const other = Object.keys(y).filter((key) => y[key] !== undefined);
  return keys.length === other.length && keys.every((key) => equal(x[key], y[key]));
};

/** The part of `base` a single edit replaced: [start, end) in base, and what stands there now. */
const region = (base, next) => {
  let start = 0;
  const shortest = Math.min(base.length, next.length);
  while (start < shortest && base[start] === next[start]) start += 1;
  let tail = 0;
  while (tail < shortest - start && base[base.length - 1 - tail] === next[next.length - 1 - tail]) tail += 1;
  return { start, end: base.length - tail, insert: next.slice(start, next.length - tail) };
};

/** Merges two edits of one sequence; each is seen as one replaced stretch. */
export const mergeSequence = (base, local, remote) => {
  if (sameList(local, base)) return remote.slice();
  if (sameList(remote, base) || sameList(local, remote)) return local.slice();
  const mine = region(base, local);
  const theirs = region(base, remote);
  if (mine.end <= theirs.start || theirs.end <= mine.start) {
    // Apart, or touching: both stay. At one spot an insert goes first, and
    // of two inserts the remote one.
    const point = (edit) => edit.start === edit.end;
    const theirsFirst = theirs.start < mine.start ||
      (theirs.start === mine.start && (point(theirs) || !point(mine)) && !(point(mine) && !point(theirs)));
    const [first, second] = theirsFirst ? [theirs, mine] : [mine, theirs];
    return [...base.slice(0, first.start), ...first.insert, ...base.slice(first.end, second.start), ...second.insert, ...base.slice(second.end)];
  }
  // Overlapping changes: local wins over the stretch both touched.
  const start = Math.min(mine.start, theirs.start);
  const end = Math.max(mine.end, theirs.end);
  const tail = base.length - end;
  return [...base.slice(0, start), ...local.slice(start, local.length - tail), ...base.slice(end)];
};

const sameList = (x, y) => x.length === y.length && x.every((item, index) => item === y[index]);

export const mergeText = (base, local, remote) =>
  mergeSequence([...(base ?? "")], [...(local ?? "")], [...(remote ?? "")]).join("");

export const mergeRuns = (base, local, remote) =>
  fromTokens(mergeSequence(toTokens(base), toTokens(local), toTokens(remote)));

/** Field by field; `text` merges as rich text, anything else local wins. */
const mergeBlock = (base, local, remote) => {
  const out = { ...remote };
  const keys = new Set([...Object.keys(base), ...Object.keys(local)]);
  for (const key of keys) {
    if (equal(local[key], base[key])) continue;
    if (key === "text" && !equal(remote.text, base.text)) out.text = mergeRuns(base.text ?? [], local.text ?? [], remote.text ?? []);
    else if (local[key] === undefined) delete out[key];
    else out[key] = local[key];
  }
  return out;
};

/** Longest common subsequence of two id lists, as a set. */
const commonOrder = (x, y) => {
  const rows = x.length + 1;
  const cols = y.length + 1;
  const table = new Uint16Array(rows * cols);
  for (let i = x.length - 1; i >= 0; i -= 1)
    for (let j = y.length - 1; j >= 0; j -= 1)
      table[i * cols + j] = x[i] === y[j] ? table[(i + 1) * cols + j + 1] + 1 : Math.max(table[(i + 1) * cols + j], table[i * cols + j + 1]);
  const keep = new Set();
  for (let i = 0, j = 0; i < x.length && j < y.length;) {
    if (x[i] === y[j]) {
      keep.add(x[i]);
      i += 1;
      j += 1;
    } else if (table[(i + 1) * cols + j] >= table[i * cols + j + 1]) i += 1;
    else j += 1;
  }
  return keep;
};

/**
 * Merges block lists by id: local deletes, edits, inserts and moves land on
 * the remote list. A block one side edited and the other deleted stays,
 * edited, so no typing is lost.
 */
export const mergeBlocks = (base, local, remote) => {
  if (equal(local, base)) return remote.map((block) => ({ ...block }));
  if (equal(remote, base)) return local.map((block) => ({ ...block }));
  const baseById = new Map(base.map((block) => [block.id, block]));
  const localById = new Map(local.map((block) => [block.id, block]));
  const result = remote.map((block) => ({ ...block }));
  const indexOf = (id) => result.findIndex((block) => block.id === id);

  // Deleted here: gone, unless the other side changed it meanwhile.
  for (const block of base) {
    if (localById.has(block.id)) continue;
    const at = indexOf(block.id);
    if (at >= 0 && equal(result[at], block)) result.splice(at, 1);
  }
  // Edited here.
  for (const block of local) {
    const before = baseById.get(block.id);
    if (!before || equal(before, block)) continue;
    const at = indexOf(block.id);
    if (at >= 0) result[at] = mergeBlock(before, block, result[at]);
  }
  // Placed here: new blocks, moved blocks, and edited blocks the other side deleted.
  const kept = local.filter((block) => baseById.has(block.id)).map((block) => block.id);
  const stayed = commonOrder(base.filter((block) => localById.has(block.id)).map((block) => block.id), kept);
  const place = (block, index) => {
    const existing = indexOf(block.id);
    const value = existing >= 0 ? result[existing] : { ...block };
    if (existing >= 0) result.splice(existing, 1);
    // After the nearest block before it here that the result has.
    for (let back = index - 1; back >= 0; back -= 1) {
      const anchor = indexOf(local[back].id);
      if (anchor >= 0) {
        result.splice(anchor + 1, 0, value);
        return;
      }
    }
    // Else before the nearest block after it.
    for (let ahead = index + 1; ahead < local.length; ahead += 1) {
      const anchor = indexOf(local[ahead].id);
      if (anchor >= 0) {
        result.splice(anchor, 0, value);
        return;
      }
    }
    result.push(value);
  };
  local.forEach((block, index) => {
    const before = baseById.get(block.id);
    const present = indexOf(block.id) >= 0;
    if (!before) place(block, index);
    else if (!present && !equal(before, block)) place(block, index);
    else if (present && !stayed.has(block.id)) place(block, index);
  });
  return result;
};

export const mergeBody = (base, local, remote) => {
  if (!remote) return local;
  if (!base) return remote;
  return { ...remote, v: 1, blocks: mergeBlocks(base.blocks ?? [], local.blocks ?? [], remote.blocks ?? []) };
};

/** Page meta: the title merges as text, every other field local wins. */
export const mergeMeta = (base, local, remote) => {
  if (!remote) return local;
  if (!base) return remote;
  const out = { ...remote };
  for (const key of new Set([...Object.keys(base), ...Object.keys(local)])) {
    if (equal(local[key], base[key])) continue;
    if (key === "title" && typeof remote.title === "string" && remote.title !== base.title)
      out.title = mergeText(base.title ?? "", local.title ?? "", remote.title);
    else if (local[key] === undefined) delete out[key];
    else out[key] = local[key];
  }
  return out;
};

export { normalize };
