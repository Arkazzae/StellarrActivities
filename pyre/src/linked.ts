// Linked chambers: everyone simulates their own chamber, and the side edges
// of neighbouring chambers touch. Twenty times a second each chamber tells
// each neighbour what crosses their shared edge: the particles that left
// through it, which rows can take arrivals, and the air column along it.
// No lockstep: the chambers run at their own pace, the edge is the contract.
import type { EdgeAir } from './air.ts';
import type { Traveller, World } from './world.ts';

/**
 * One edge's report to the neighbour across it. `side` is the sender's
 * edge. Messages are best effort, so particles ride in numbered batches:
 * `seq` numbers this message's batch (0: no particles), `ack` is the last
 * batch from the neighbour received without a gap, and `epoch` names the
 * sender's run, so a neighbour that reloads and counts from 1 again is not
 * taken for a stream of duplicates.
 */
export interface EdgeMessage {
  side: 0 | 1;
  paused: boolean;
  mask: Uint8Array;
  air: EdgeAir;
  travellers: Traveller[];
  seq?: number;
  ack?: number;
  epoch?: number;
  /** Which run of the neighbour `ack` counts batches of. */
  ackEpoch?: number;
}

const MAGIC = [0x4f, 0x53, 0x4c, 0x4b]; // "OSLK"
const VERSION = 2;
const HEAD = 32;
const PER_TRAVELLER = 28;
/** At most this many particles per message: 42 KB, well inside 64 KiB. */
export const MAX_TRAVELLERS = 1500;
const align4 = (n: number) => (n + 3) & ~3;

export function encodeEdge(m: EdgeMessage): Uint8Array {
  const rows = m.mask.length, airRows = m.air.pressure.length, count = Math.min(MAX_TRAVELLERS, m.travellers.length);
  const maskBytes = align4(Math.ceil(rows / 8));
  const out = new Uint8Array(HEAD + maskBytes + airRows * 8 + count * PER_TRAVELLER);
  const view = new DataView(out.buffer);
  out.set(MAGIC);
  out[4] = VERSION;
  out[5] = m.side;
  out[6] = m.paused ? 1 : 0;
  view.setUint16(8, rows, true);
  view.setUint16(10, airRows, true);
  view.setUint16(12, count, true);
  view.setUint32(16, m.seq ?? 0, true);
  view.setUint32(20, m.ack ?? 0, true);
  view.setUint32(24, m.epoch ?? 0, true);
  view.setUint32(28, m.ackEpoch ?? 0, true);
  for (let y = 0; y < rows; y++) if (m.mask[y]) out[HEAD + (y >> 3)] |= 1 << (y & 7);
  let off = HEAD + maskBytes;
  for (let y = 0; y < airRows; y++, off += 4) view.setFloat32(off, m.air.pressure[y], true);
  for (let y = 0; y < airRows; y++, off += 4) view.setFloat32(off, m.air.heat[y], true);
  for (let n = 0; n < count; n++, off += PER_TRAVELLER) {
    const t = m.travellers[n];
    view.setUint16(off, Math.max(0, Math.min(65535, Math.round(t.y))), true);
    out[off + 2] = t.kind;
    out[off + 3] = t.shade;
    view.setUint16(off + 4, t.life, true);
    out[off + 6] = t.meltProduct;
    out[off + 7] = t.content;
    view.setFloat32(off + 8, t.temp, true);
    view.setFloat32(off + 12, t.fall, true);
    view.setFloat32(off + 16, t.drift, true);
    view.setFloat32(off + 20, t.latent, true);
    view.setUint32(off + 24, t.decor >>> 0, true);
  }
  return out;
}

/** A message from the wire, or null when it is not one (or cut short). */
export function decodeEdge(bytes: Uint8Array): EdgeMessage | null {
  if (!(bytes instanceof Uint8Array) || bytes.length < HEAD || MAGIC.some((b, i) => bytes[i] !== b) || bytes[4] !== VERSION) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const side = bytes[5] === 1 ? 1 : 0;
  const rows = view.getUint16(8, true), airRows = view.getUint16(10, true), count = view.getUint16(12, true);
  const maskBytes = align4(Math.ceil(rows / 8));
  if (count > MAX_TRAVELLERS || bytes.length !== HEAD + maskBytes + airRows * 8 + count * PER_TRAVELLER) return null;
  const mask = new Uint8Array(rows);
  for (let y = 0; y < rows; y++) mask[y] = (bytes[HEAD + (y >> 3)] >> (y & 7)) & 1;
  let off = HEAD + maskBytes;
  const pressure = new Float32Array(airRows), heat = new Float32Array(airRows);
  for (let y = 0; y < airRows; y++, off += 4) pressure[y] = view.getFloat32(off, true);
  for (let y = 0; y < airRows; y++, off += 4) heat[y] = view.getFloat32(off, true);
  const travellers: Traveller[] = [];
  for (let n = 0; n < count; n++, off += PER_TRAVELLER) {
    travellers.push({
      side, y: view.getUint16(off, true), kind: bytes[off + 2], shade: bytes[off + 3], life: view.getUint16(off + 4, true),
      meltProduct: bytes[off + 6], content: bytes[off + 7], temp: view.getFloat32(off + 8, true),
      fall: view.getFloat32(off + 12, true), drift: view.getFloat32(off + 16, true), latent: view.getFloat32(off + 20, true),
      decor: view.getUint32(off + 24, true),
    });
  }
  return { side, paused: bytes[6] === 1, mask, air: { pressure, heat }, travellers,
    seq: view.getUint32(16, true), ack: view.getUint32(20, true), epoch: view.getUint32(24, true),
    ackEpoch: view.getUint32(28, true) };
}

/**
 * Who is beside me: the seated, connected players in join order make a ring;
 * my left edge meets the previous chamber's right edge. With two players the
 * other one is on both sides (the two chambers make a cylinder); alone, both
 * edges stay walls.
 */
export function ring(order: readonly string[], me: string): { left: string | null, right: string | null } {
  const at = order.indexOf(me), n = order.length;
  if (at < 0 || n < 2) return { left: null, right: null };
  return { left: order[(at - 1 + n) % n], right: order[(at + 1) % n] };
}

/**
 * The ring order everyone agrees on: the seated, connected players by sorted
 * id — seats when anyone holds one, otherwise everyone connected. Sorting (not
 * join order) keeps the ring identical on every client no matter who hears
 * about a participant first; `receive()` drops messages from unexpected ids.
 */
export function linkOrder(seats: readonly string[], connected: readonly string[]): string[] {
  const pool = seats.length ? seats : connected;
  return [...new Set(pool.filter(id => connected.includes(id)))].sort();
}

/** The most common material among arrivals newer than `windowMs`, or 0. */
export function incomingKind(arrivals: readonly { kind: number, at: number }[], now: number, windowMs: number): number {
  const counts = new Map<number, number>();
  let best = 0, bestN = 0;
  for (const a of arrivals) {
    if (now - a.at > windowMs) continue;
    const n = (counts.get(a.kind) ?? 0) + 1;
    counts.set(a.kind, n);
    if (n > bestN) { best = a.kind; bestN = n; }
  }
  return best;
}

export interface LinkTransport { send(data: Uint8Array, to: string): boolean }

/** An edge falls silent after this long without a message; it is a wall then. */
export const SILENCE_MS = 1500;
/** A batch nobody acknowledged within this long goes out again. */
export const RESEND_MS = 250;
/** At most this many old batches go out again per report and edge. */
const MAX_RESENDS = 2;
/** How often each edge reports to its neighbour. */
export const REPORT_MS = 50;

export type EdgeState = 'none' | 'waiting' | 'open' | 'paused' | 'silent';

// One of my edges towards one neighbour: my numbered batches it has not
// acknowledged yet, and what I received from it, per run (epoch) of it. A
// link outlives the neighbour moving in the ring for a moment, so a flicker
// in the presence list neither drops nor copies particles in flight.
interface Link {
  unacked: Map<number, { travellers: Traveller[], sentAt: number }>;
  nextSeq: number;
  streams: Map<number, { got: number, early: Set<number> }>;
  /** The neighbour's newest run; a run seen for the first time is a restart. */
  peerEpoch: number;
  usedAt: number;
}
/** A link to someone no longer beside me is forgotten after this long. */
const LINK_TTL_MS = 10_000;

// The edges of my chamber in linked mode. It owns no world: it sets the
// current one up before each step (worlds are replaced on undo and loads).
export class LinkedEdges {
  neighbours: [string | null, string | null] = [null, null];
  private heard: [number, number] = [-Infinity, -Infinity];
  private ever: [boolean, boolean] = [false, false];
  private peerPaused: [boolean, boolean] = [false, false];
  private masks: [Uint8Array | null, Uint8Array | null] = [null, null];
  private airs: [EdgeAir | null, EdgeAir | null] = [null, null];
  private reportedAt = -Infinity;
  private readonly epoch = (Math.random() * 0xffffffff) >>> 0 || 1;
  private readonly links = new Map<string, Link>();
  /** Particles that came in, per edge, for the "Nadpływa…" signal. */
  onArrive: ((side: 0 | 1, from: string, travellers: Traveller[]) => void) | null = null;
  private readonly transport: LinkTransport;

  constructor(transport: LinkTransport) {
    this.transport = transport;
  }

  private link(peer: string, side: 0 | 1, now: number) {
    const key = peer + ':' + side;
    let link = this.links.get(key);
    if (!link) {
      link = { unacked: new Map(), nextSeq: 1, streams: new Map(), peerEpoch: 0, usedAt: now };
      this.links.set(key, link);
    }
    return link;
  }

  setNeighbours(left: string | null, right: string | null) {
    const next: [string | null, string | null] = [left, right];
    for (const side of [0, 1] as const) {
      if (this.neighbours[side] === next[side]) continue;
      this.heard[side] = -Infinity;
      this.ever[side] = false;
      this.masks[side] = this.airs[side] = null;
      this.peerPaused[side] = false;
    }
    this.neighbours = next;
  }

  /** Particles sent and not yet acknowledged (for tests and status). */
  get inFlight() {
    let n = 0;
    for (const link of this.links.values()) for (const batch of link.unacked.values()) n += batch.travellers.length;
    return n;
  }

  state(side: 0 | 1, now: number): EdgeState {
    if (!this.neighbours[side]) return 'none';
    if (!this.ever[side]) return 'waiting';
    if (now - this.heard[side] > SILENCE_MS) return 'silent';
    return this.peerPaused[side] ? 'paused' : 'open';
  }

  private open(side: 0 | 1, now: number) {
    return this.state(side, now) === 'open';
  }

  receive(bytes: Uint8Array, from: string, world: World, now: number) {
    const m = decodeEdge(bytes);
    if (!m) return;
    // The sender's right edge is my left one, and the other way round.
    const side = (1 - m.side) as 0 | 1;
    const beside = this.neighbours[side] === from;
    // Someone who was beside me a moment ago may still ack or deliver.
    if (!beside && !this.links.has(from + ':' + side)) return;
    const link = this.link(from, side, now);
    link.usedAt = now;
    if (beside) {
      this.heard[side] = now;
      this.ever[side] = true;
      this.peerPaused[side] = m.paused;
      this.masks[side] = m.mask.length === world.height ? m.mask : null;
      this.airs[side] = m.air.pressure.length === world.air.rows ? m.air : null;
    }
    const epoch = m.epoch ?? 0;
    let stream = link.streams.get(epoch);
    if (!stream) {
      // A run of the neighbour I never heard: it started afresh. What I sent
      // its previous run is in its chamber already or lost with it, and
      // sending it again could only copy it; my numbering starts over.
      if (link.peerEpoch) { link.unacked.clear(); link.nextSeq = 1; }
      link.peerEpoch = epoch;
      stream = { got: 0, early: new Set() };
      link.streams.set(epoch, stream);
      // Remember a few runs only; the oldest are long gone.
      if (link.streams.size > 4) link.streams.delete(link.streams.keys().next().value!);
    }
    // The neighbour's acks retire my batches, if they count this run of mine.
    if (m.ackEpoch === this.epoch)
      for (const seq of link.unacked.keys()) if (seq <= (m.ack ?? 0)) link.unacked.delete(seq);
    const seq = m.seq ?? 0;
    if (!seq || seq <= stream.got || stream.early.has(seq)) return; // nothing new: a repeat
    stream.early.add(seq);
    while (stream.early.delete(stream.got + 1)) stream.got++;
    if (m.travellers.length) {
      const list = m.travellers.map(t => ({ ...t, side }));
      world.inject(list);
      this.onArrive?.(side, from, list);
    }
  }

  // Before a step: passages, blocked rows and the neighbours' air.
  prepare(world: World, now: number) {
    for (const side of [0, 1] as const) {
      const open = this.open(side, now);
      if (side === 0) world.portals.left = open; else world.portals.right = open;
      const blocked = side === 0 ? world.blockedLeft : world.blockedRight;
      const mask = this.masks[side];
      if (mask) blocked.set(mask); else blocked.fill(0);
      const air = open ? this.airs[side] : null;
      if (side === 0) world.air.ghostLeft = air; else world.air.ghostRight = air;
    }
  }

  /**
   * Every REPORT_MS: tell each neighbour about my edge and send what crossed.
   * Particles bound for an edge that closed meanwhile come back in.
   */
  report(world: World, paused: boolean, now: number, force = false) {
    if (!force && now - this.reportedAt < REPORT_MS) return;
    this.reportedAt = now;
    const out: [Traveller[], Traveller[]] = [[], []];
    for (const t of world.outbox.splice(0)) out[t.side].push(t);
    const back: Traveller[] = [];
    for (const side of [0, 1] as const) {
      const to = this.neighbours[side];
      const list = out[side];
      if (!to) { back.push(...list); continue; }
      const link = this.link(to, side, now);
      link.usedAt = now;
      // A closed edge still reports, without particles: the report is what
      // opens (or reopens) the passage on the other side.
      const open = this.open(side, now);
      const now1 = open ? list.slice(0, MAX_TRAVELLERS) : [];
      if (open) world.outbox.push(...list.slice(MAX_TRAVELLERS));
      else back.push(...list);
      const mask = world.edgeMask(side, paused), air = world.air.edgeColumn(side);
      const heard = link.streams.get(link.peerEpoch);
      const send = (travellers: Traveller[], seq: number) => this.transport.send(encodeEdge({
        side, paused, mask, air, travellers, seq, ack: heard?.got ?? 0, epoch: this.epoch, ackEpoch: link.peerEpoch,
      }), to);
      // Batches nobody acknowledged in time go out again, same number, a
      // few per report. Over a closed edge they wait: the neighbour may have
      // them already and only its ack got lost, so taking them back could
      // copy them.
      let resent = 0;
      if (open) for (const [seq, batch] of link.unacked) {
        if (resent === MAX_RESENDS) break;
        if (now - batch.sentAt < RESEND_MS) continue;
        if (send(batch.travellers, seq)) { batch.sentAt = now; resent++; }
      }
      // With two players both my edges face the same chamber; each message
      // names its edge, so the receiver knows which one it is. A number is
      // spent only on a batch that went out.
      const seq = now1.length ? link.nextSeq : 0;
      const ok = send(now1, seq);
      if (!ok) { back.push(...now1); continue; }
      if (seq) { link.nextSeq++; link.unacked.set(seq, { travellers: now1, sentAt: now }); }
    }
    // Links to someone no longer beside me end after a while; what is still
    // unacknowledged there most likely arrived.
    for (const [key, link] of this.links) if (now - link.usedAt > LINK_TTL_MS) this.links.delete(key);
    if (back.length) world.inject(back);
  }

  /**
   * Leaving the mode: every edge is a wall again. Particles still waiting for
   * an ack stay with the neighbour that most likely has them.
   */
  close(world: World) {
    world.portals.left = world.portals.right = false;
    world.air.ghostLeft = world.air.ghostRight = null;
    world.blockedLeft.fill(0);
    world.blockedRight.fill(0);
    if (world.outbox.length) world.inject(world.outbox.splice(0));
    this.setNeighbours(null, null);
    this.links.clear();
  }
}
