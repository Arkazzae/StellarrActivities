const ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyz";

/** A random id of `length` lowercase letters and digits (about 52 bits at 10). */
export const newId = (length = 10) => {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let id = "";
  for (const byte of bytes) id += ALPHABET[byte % 36];
  return id;
};

/*
 * Order keys: strings that sort in the order pages sit among their siblings.
 * `between(a, b)` makes a key strictly between two others (null is the open
 * end), so a move rewrites one meta record and never its siblings.
 */
const DIGITS = "0123456789abcdefghijklmnopqrstuvwxyz";
const BASE = DIGITS.length;
const digit = (key, at) => (at < key.length ? DIGITS.indexOf(key[at]) : 0);

export const between = (a, b) => {
  const low = a ?? "";
  const high = b ?? null;
  if (high !== null && low >= high) throw new Error("Order keys out of order: " + low + " ≥ " + high);
  let key = "";
  for (let at = 0; ; at += 1) {
    const lo = digit(low, at);
    const hi = high === null ? BASE : at < high.length ? DIGITS.indexOf(high[at]) : BASE;
    if (hi - lo > 1) {
      key += DIGITS[(lo + hi) >> 1];
      return key;
    }
    key += DIGITS[lo];
    // Once the prefix is below `high`, anything after it is too.
    if (hi > lo) return key + between(low.slice(at + 1), null);
  }
};

/** Keys for `count` items in a row after `a` and before `b`. */
export const spread = (a, b, count) => {
  const keys = [];
  let previous = a;
  for (let index = 0; index < count; index += 1) {
    previous = between(previous, b);
    keys.push(previous);
  }
  return keys;
};
