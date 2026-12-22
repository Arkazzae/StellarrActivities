/**
 * An adaptive range coder for save data.
 *
 * Every bit is coded against a running estimate of its odds, kept apart for
 * each context, so a layer that rarely changes or a column of near-equal
 * numbers costs a fraction of a bit per value. Writer and reader share one
 * interface: a format is described once, by a function that passes each value
 * through, and the same function reads it back.
 */

const TOP = 2 ** 24;
const WRAP = 2 ** 32;
/** Odds are 11-bit fractions; the shift sets how fast they follow the data. */
const ODDS_BITS = 11;
const ADAPT = 4;

/** Odds of a zero for each context. */
export type Odds = Uint16Array;

export const freshOdds = (contexts: number): Odds => new Uint16Array(contexts).fill(1 << (ODDS_BITS - 1));

export interface Coder {
  /** True when values are being stored, false when they are read back. */
  readonly writing: boolean;
  /** Pass one bit through; the reader ignores `bit` and returns the stored one. */
  bit(odds: Odds, context: number, bit: number): number;
}

export class CoderWriter implements Coder {
  readonly writing = true;
  private low = 0;
  private range = WRAP - 1;
  private held = 0;
  private heldCount = 1;
  private readonly out: number[] = [];

  bit(odds: Odds, context: number, bit: number): number {
    const p = odds[context];
    const bound = (this.range >>> ODDS_BITS) * p;
    if (bit === 0) {
      this.range = bound;
      odds[context] = p + (((1 << ODDS_BITS) - p) >> ADAPT);
    } else {
      this.low += bound;
      this.range -= bound;
      odds[context] = p - (p >> ADAPT);
    }
    while (this.range < TOP) {
      this.range *= 256;
      this.shift();
    }
    return bit;
  }

  /** Move the top byte out, holding back a run of 255s that a carry could still ripple through. */
  private shift(): void {
    if (this.low < 0xff000000 || this.low >= WRAP) {
      const carry = this.low >= WRAP ? 1 : 0;
      for (let byte = this.held; this.heldCount > 0; this.heldCount--, byte = 0xff) this.out.push((byte + carry) & 0xff);
      this.held = Math.floor(this.low / TOP) & 0xff;
    }
    this.heldCount++;
    this.low = (this.low % TOP) * 256;
  }

  finish(): Uint8Array {
    for (let i = 0; i < 5; i++) this.shift();
    return Uint8Array.from(this.out);
  }
}

export class CoderReader implements Coder {
  readonly writing = false;
  private readonly bytes: Uint8Array;
  private at = 1;
  private range = WRAP - 1;
  private code = 0;

  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
    for (let i = 0; i < 4; i++) this.code = this.code * 256 + this.next();
  }

  private next(): number {
    if (this.at > this.bytes.length + 4) throw new RangeError("save data ends early");
    return this.bytes[this.at++] ?? 0;
  }

  bit(odds: Odds, context: number): number {
    const p = odds[context];
    const bound = (this.range >>> ODDS_BITS) * p;
    let bit = 0;
    if (this.code < bound) {
      this.range = bound;
      odds[context] = p + (((1 << ODDS_BITS) - p) >> ADAPT);
    } else {
      this.code -= bound;
      this.range -= bound;
      odds[context] = p - (p >> ADAPT);
      bit = 1;
    }
    while (this.range < TOP) {
      this.range *= 256;
      this.code = this.code * 256 + this.next();
    }
    return bit;
  }
}

/** Pass `bits` bits of `value` through, highest first, each judged by the ones before it. */
export function codeBits(coder: Coder, odds: Odds, base: number, bits: number, value: number): number {
  let prefix = 1;
  for (let i = bits - 1; i >= 0; i--) prefix = (prefix << 1) | coder.bit(odds, base + prefix, (value >> i) & 1);
  return prefix - (1 << bits);
}

const LENGTH_BITS = 5;
/** Leading digits worth learning; the rest of a large number is noise. */
const LEARNT = 3;

/** Whole numbers of any size up to 2^30, small ones cheapest. Negative ones interleave with positive. */
export class NumberModel {
  private readonly length = freshOdds(1 << LENGTH_BITS);
  private readonly lead = freshOdds(32 << LEARNT);
  private readonly tail = freshOdds(32);

  code(coder: Coder, value: number): number {
    const folded = value >= 0 ? value * 2 : -value * 2 - 1;
    const length = codeBits(coder, this.length, 0, LENGTH_BITS, 32 - Math.clz32(folded));
    if (length === 0) return 0;
    // The highest digit is always one, so it is not stored.
    let out = 1;
    for (let i = length - 2; i >= 0; i--) {
      const digit = (folded >> i) & 1;
      // While `out` is short it names its own context.
      const learnt = out < 1 << LEARNT;
      out = (out << 1) | (learnt ? coder.bit(this.lead, (length << LEARNT) + out, digit) : coder.bit(this.tail, i, digit));
    }
    return out % 2 === 0 ? out / 2 : -(out + 1) / 2;
  }
}
