import { M } from './materials.ts';

// Poisson gravity solver on the coarse 4x4 lattice (the same lattice the Air
// grid uses), with zero dependencies. Everything it produces lives in one
// struct of preallocated arrays: `zeroG` marks every pixel a sealed loop of
// M.gravWall hides from the outside world (TPT's WL_GRAV, done properly —
// one-pixel exact), while `potential` and its gradient `gx`/`gy` carry the
// screened field of every switched-on M.gravPump. While the board holds
// neither component, step() stays O(1) and every buffer remains zero, so a
// plain sandbox runs at full speed.
const CELL = 4;
const OMEGA = 1.45;
// 0.244 < 1 / 4 keeps the weighted update a contraction, so the field stays
// bounded even though a lone Neumann-shielded source has no zero average.
const RELAX = OMEGA * .244;
const SWEEPS = 14;
const FIELD_LIMIT = 1.8;
const clampField = (v: number) => v < -FIELD_LIMIT ? -FIELD_LIMIT : v > FIELD_LIMIT ? FIELD_LIMIT : v;

// A hot running stabiliser is a source (attraction), a cold one a sink
// (repulsion / stabilising levitation); near 0 °C it does nothing at all.
export const pumpStrength = (t: number) =>
  t >= 2 ? Math.min(14, t * .045) : t <= -2 ? Math.max(-14, t * .06) : 0;

export class Gravity {
  readonly cols: number;
  readonly rows: number;
  /** 1 for every cell sealed inside an airtight M.gravWall loop, else 0. */
  readonly zeroG: Uint8Array;
  readonly potential: Float32Array;
  readonly gx: Float32Array;
  readonly gy: Float32Array;
  // Maintained by World.set(), the pump cluster flips and unpackWorld().
  wallCount = 0;
  pumpCount = 0;
  shieldDirty = true;
  // BFS queue over cells (reuses the visited marks in zeroG) and the coarse
  // working buffers of the solver. No step of the simulation allocates.
  private readonly queue: Int32Array;
  private readonly source: Float32Array;
  // Per block: bits 0..1 = shielding zone, 1 = exterior only, 2 = zeroG
  // interior only, 3 = a gravWall plate cuts the block down the middle with
  // open air on both sides (sealed on every face; its pumps relocate into the
  // neighbouring block on the side of their non-wall cells). Bit 2 = a
  // gravWall plate stands in the block, bits 3..6 = a plate touches the top,
  // right, bottom or left edge of the block. Two exterior blocks transmit
  // unless either contains a plate (an open partition keeps sealing its
  // crossed faces); two interior blocks transmit through every face the
  // plate does not physically touch, so a stabiliser glued to the inside of
  // the shield still fills the chamber with field.
  /**
   * Per air block: zone in the low two bits (1 outside every cage, 2 inside a
   * sealed gravWall cage, 3 both or a wall) plus wall-face flags.
   */
  readonly shielded: Uint8Array;
  // True while pumps drive the solver: solve() starts from the previous
  // potential, so snapshots carry both to resume the field exactly.
  solving = false;
  // TPT's EnableNewtonianGravity creates and destroys the solver itself, so
  // "off" is not a mode but the absence of the machinery: no sweep, no
  // field, and the cage mask — which lives in the air system — keeps
  // sealing. World.configure carries the setting here.
  enabled = true;
  private readonly width: number;
  private readonly height: number;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.cols = Math.ceil(width / CELL);
    this.rows = Math.ceil(height / CELL);
    const cells = width * height;
    const blocks = this.cols * this.rows;
    this.zeroG = new Uint8Array(cells);
    this.potential = new Float32Array(blocks);
    this.gx = new Float32Array(blocks);
    this.gy = new Float32Array(blocks);
    this.queue = new Int32Array(cells);
    this.source = new Float32Array(blocks);
    this.shielded = new Uint8Array(blocks);
  }

  reset() {
    this.zeroG.fill(0);
    this.potential.fill(0);
    this.gx.fill(0);
    this.gy.fill(0);
    this.source.fill(0);
    this.shielded.fill(0);
    this.wallCount = this.pumpCount = 0;
    this.shieldDirty = true;
    this.solving = false;
  }

  /**
   * Re-derive both counters from a freshly loaded grid, so Undo/Redo and
   * .osyp files repair the field bookkeeping without a format change.
   */
  rebuild(kind: Uint8Array, content: Uint8Array) {
    let walls = 0;
    let pumps = 0;
    for (let i = 0, n = kind.length; i < n; i++) {
      if (kind[i] === M.gravWall) walls++;
      else if ((kind[i] === M.gravPump || kind[i] === M.gravityBomb) && content[i] === 1) pumps++;
    }
    this.wallCount = walls;
    this.pumpCount = pumps;
    this.shieldDirty = true;
  }

  /**
   * TPT's EnableNewtonianGravity: off destroys the solver and rests the
   * field at zero at once (its gravOut = {}); on lets the next step() pick
   * the pumps back up. The cage mask is untouched — TPT's gravWall
   * shielding lives in the air system, not behind this switch.
   */
  setEnabled(on: boolean) {
    if (this.enabled === on) return;
    this.enabled = on;
    if (!on) this.quench();
  }

  /**
   * Bring the cage mask (zeroG, shielded) up to date with the grid. World
   * calls it before the air step, which reads the mask, so a world resumed
   * from a snapshot sees the same mask as one that never stopped.
   */
  refreshShield(kind: Uint8Array) {
    if (!this.shieldDirty) return;
    if (this.wallCount > 0) this.seal(kind);
    else {
      this.zeroG.fill(0);
      this.shielded.fill(0);
    }
    this.shieldDirty = false;
  }

  step(kind: Uint8Array, content: Uint8Array, temp: Float64Array) {
    this.refreshShield(kind);
    if (!this.enabled) {
      // The solver is gone: the field rests at zero and the cage keeps
      // sealing whatever it sealed. setEnabled() already quenched on the
      // flip; this guard covers a flag written by hand.
      if (this.solving) this.quench();
      return;
    }
    if (this.wallCount === 0 && this.pumpCount === 0) {
      // Fast path: not one shield cell, not one running pump.
      if (this.solving) this.quench();
      return;
    }
    if (this.pumpCount > 0) {
      this.solve(kind, content, temp);
      this.solving = true;
    } else if (this.solving) this.quench();
  }

  private quench() {
    this.potential.fill(0);
    this.gx.fill(0);
    this.gy.fill(0);
    this.solving = false;
  }

  // Flood the outside air inwards from all four map borders and stop dead on
  // M.gravWall. Whatever the flood never reached hides from gravity — with
  // pixel accuracy, one cell wide enough to seal the cage.
  private seal(kind: Uint8Array) {
    const { width: w, height: h, zeroG, queue, shielded } = this;
    zeroG.fill(0);
    let read = 0;
    let write = 0;
    for (let x = 0; x < w; x++) {
      const top = x;
      const bottom = (h - 1) * w + x;
      if (kind[top] !== M.gravWall && !zeroG[top]) { zeroG[top] = 2; queue[write++] = top; }
      if (kind[bottom] !== M.gravWall && !zeroG[bottom]) { zeroG[bottom] = 2; queue[write++] = bottom; }
    }
    for (let y = 0; y < h; y++) {
      const left = y * w;
      const right = left + w - 1;
      if (kind[left] !== M.gravWall && !zeroG[left]) { zeroG[left] = 2; queue[write++] = left; }
      if (kind[right] !== M.gravWall && !zeroG[right]) { zeroG[right] = 2; queue[write++] = right; }
    }
    while (read < write) {
      const i = queue[read++];
      const x = i % w;
      if (x > 0) {
        const j = i - 1;
        if (kind[j] !== M.gravWall && !zeroG[j]) { zeroG[j] = 2; queue[write++] = j; }
      }
      if (x + 1 < w) {
        const j = i + 1;
        if (kind[j] !== M.gravWall && !zeroG[j]) { zeroG[j] = 2; queue[write++] = j; }
      }
      if (i >= w) {
        const j = i - w;
        if (kind[j] !== M.gravWall && !zeroG[j]) { zeroG[j] = 2; queue[write++] = j; }
      }
      if (i + w < w * h) {
        const j = i + w;
        if (kind[j] !== M.gravWall && !zeroG[j]) { zeroG[j] = 2; queue[write++] = j; }
      }
    }
    for (let i = 0, n = w * h; i < n; i++) zeroG[i] = zeroG[i] || kind[i] === M.gravWall ? 0 : 1;
    // Bits: 1 = exterior air, 2 = zeroG interior, 4 = a wall plate stands in
    // the block, 8/16/32/64 = that plate touches the top/right/bottom/left
    // edge. A block whose non-wall cells see both zones is a plate cut clean
    // through the middle (mixed): it seals every face and its pumps relocate.
    shielded.fill(0);
    for (let y = 0; y < h; y++) {
      const row = (y >> 2) * this.cols;
      const fy = y & 3;
      for (let x = 0, i = y * w; x < w; x++, i++) {
        const b = row + (x >> 2);
        const lx = x & 3;
        if (kind[i] === M.gravWall)
          shielded[b] |= 4 | (fy === 0 ? 8 : 0) | (fy === 3 ? 32 : 0) |
            (lx === 0 ? 64 : 0) | (lx === 3 ? 16 : 0);
        else shielded[b] |= zeroG[i] ? 2 : 1;
      }
    }
    for (let b = 0, n = shielded.length; b < n; b++) {
      const s = shielded[b];
      const zone = (s & 2) && (s & 1) ? 3 : s & 2 ? 2 : s & 1 ? 1 : s & 4 ? 3 : 1;
      shielded[b] = zone | (s & 0b11100);
    }
  }

  // Does the Poisson stencil cross the face between two coarse blocks? Blocks
  // only talk across a face when both guard the same shielding zone, and a
  // gravWall plate never lets the stencil through a face it physically
  // touches. An exterior block that merely contains a plate (an open,
  // non-closing partition) keeps reflecting on all four faces.
  private open(a: number, b: number) {
    const s = this.shielded;
    const za = s[a] & 3;
    if (za !== (s[b] & 3) || za === 3) return false;
    if (za === 1) return ((s[a] | s[b]) & 4) === 0;
    const d = b - a;
    return d === 1 ? ((s[a] & 16) | (s[b] & 64)) === 0 :
      d === this.cols ? ((s[a] & 32) | (s[b] & 8)) === 0 :
      d === -1 ? ((s[a] & 64) | (s[b] & 16)) === 0 : ((s[a] & 8) | (s[b] & 32)) === 0;
  }

  // The block a pump's source is booked into. A pump sealed in a mixed block
  // — a shield plate cut that coarse block straight through — lends its
  // source to the neighbouring block its own non-wall cells look into.
  private pumpBlock(x: number, y: number, kind: Uint8Array) {
    const { cols, width: w, shielded, zeroG } = this;
    const b = (y >> 2) * cols + (x >> 2);
    if ((shielded[b] & 3) !== 3) return b;
    // The pump's own zeroG mark tells which side of the plate it stands on;
    // only a neighbouring block guarding that same zone may inherit the source.
    const want = zeroG[y * w + x] ? 2 : 1;
    for (let side = 0; side < 4; side++) {
      const nx = x + (side === 1 ? 1 : side === 3 ? -1 : 0);
      const ny = y + (side === 2 ? 1 : side === 0 ? -1 : 0);
      if (nx < 0 || nx >= w || ny < 0 || ny >= this.height) continue;
      if (kind[ny * w + nx] === M.gravWall) continue;
      const nb = (ny >> 2) * cols + (nx >> 2);
      if (nb !== b && (shielded[nb] & 3) === want) return nb;
    }
    return b;
  }

  private solve(kind: Uint8Array, content: Uint8Array, temp: Float64Array) {
    const { width: w, height: h, cols, rows, source, potential, gx, gy } = this;
    source.fill(0);
    for (let y = 0; y < h; y++) {
      for (let x = 0, i = y * w; x < w; x++, i++) {
        if ((kind[i] !== M.gravPump && kind[i] !== M.gravityBomb) || !content[i]) continue;
        const q = pumpStrength(temp[i]);
        if (q) source[this.pumpBlock(x, y, kind)] += q;
      }
    }
    // Gauss-Seidel with over-relaxation; the damped ω · 0.244 sum keeps the
    // update contractive even with all-Neumann boundaries.
    for (let sweep = 0; sweep < SWEEPS; sweep++) {
      for (let by = 0; by < rows; by++) {
        for (let bx = 0; bx < cols; bx++) {
          const b = by * cols + bx;
          const p = potential[b];
          let sum = 0;
          sum += bx > 0 && this.open(b - 1, b) ? potential[b - 1] : p;
          sum += bx + 1 < cols && this.open(b + 1, b) ? potential[b + 1] : p;
          sum += by > 0 && this.open(b - cols, b) ? potential[b - cols] : p;
          sum += by + 1 < rows && this.open(b + cols, b) ? potential[b + cols] : p;
          potential[b] = (1 - OMEGA) * p + RELAX * (sum + source[b]);
        }
      }
    }
    // The gradient points uphill: particles slide towards a higher potential,
    // so a positive (hot) pump pulls and a negative (cold) one pushes away.
    for (let by = 0; by < rows; by++) {
      for (let bx = 0; bx < cols; bx++) {
        const b = by * cols + bx;
        const p = potential[b];
        const l = bx > 0 && this.open(b - 1, b) ? potential[b - 1] : p;
        const r = bx + 1 < cols && this.open(b + 1, b) ? potential[b + 1] : p;
        const u = by > 0 && this.open(b - cols, b) ? potential[b - cols] : p;
        const d = by + 1 < rows && this.open(b + cols, b) ? potential[b + cols] : p;
        gx[b] = clampField((r - l) * .5);
        gy[b] = clampField((d - u) * .5);
      }
    }
  }
}
