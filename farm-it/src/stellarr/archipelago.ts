// The voice room as an archipelago. Every player farms their own island in their own tab, on their
// own campaign save, so nobody runs anybody else's script and nothing is lost when the room ends.
// The room shares three things:
//   - island cards: each player writes `isle:<id>` (mode, size, campaign step, script running);
//   - the order book: one shared order, filled by deliveries through functional state updates,
//     paid out to every contributor when it completes;
//   - visits: a visitor pings the island's owner, who streams compact farm snapshots back to that
//     visitor alone a few times a second.

import type { JsonValue, Participant } from '@stellarr/sdk';
import type { DroneActionEvent, FarmState, ItemType } from '../game/types.ts';
import { decodeFarm, type FarmSnapshot } from './codec.ts';
import {
  applyDelivery,
  canReroll,
  createOrder,
  MIN_ISLANDS,
  payoutFor,
  rerollOrder,
  type Amounts,
  type DoneOrder,
  type IsleCard,
  type OrderBook,
} from './orders.ts';
import type { RoomState } from './sdk.ts';

const CARD_MIN_GAP_MS = 1000;
const CARD_REFRESH_MS = 15_000;
const ENSURE_GAP_MS = 3000;
const VISIT_PING_MS = 1000;
const VISITOR_STALE_MS = 3500;
const STREAM_GAP_MS = 250;
const VISIT_EVENT_CAP = 240;
/** No stream for this long: the owner's tab is probably in the background. */
const VISIT_STALE_MS = 5000;

/** The slice of the Stellarr session the archipelago uses; the SDK session and the test hub both fit. */
export interface ArchipelagoSession {
  context: { me: { id: string } };
  now(): number;
  participants: { get(): Participant[]; subscribe(listener: (value: Participant[]) => void): () => void };
  state: {
    get(): RoomState;
    subscribe(listener: (state: RoomState, revision: number) => void): () => void;
    set(patch: Partial<RoomState>): Promise<number>;
    set(change: (current: RoomState) => Partial<RoomState> | void): Promise<number | undefined>;
  };
  send(kind: string, data: JsonValue, options?: { to?: string; latest?: boolean }): boolean;
  on(kind: string, listener: (data: JsonValue | Uint8Array, meta: { from: string }) => void): () => void;
}

export interface ArchipelagoHooks {
  /** This player's island as the others should see it. */
  card(): Omit<IsleCard, 'at'>;
  /** This player's farm with the events since the last call, for visitors. */
  snapshot(): FarmSnapshot;
  /** A completed order pays this player. Called once per order the hooks have not claimed. */
  payout(done: DoneOrder, items: Amounts): void;
  claimed(orderId: string): boolean;
  /** Cards, the order or the visitors changed: redraw. */
  changed(): void;
  /** The island being visited closed its farm or left the channel. */
  visitEnded(name: string): void;
}

export interface IslandView {
  id: string;
  name: string;
  me: boolean;
  connected: boolean;
  /** Null until the player's tab writes its first card. */
  card: IsleCard | null;
}

function isleKey(id: string): `isle:${string}` {
  return `isle:${id}`;
}

function bookOf(state: RoomState): OrderBook {
  return { order: state.order ?? null, done: Array.isArray(state.done) ? state.done : [] };
}

export class Archipelago {
  private readonly visitors = new Map<string, number>();
  /** Pings and streams that arrived since the last frame. A tab in the background still gets
      messages but runs no frames, so they are stamped with the next frame's clock, not a stale one. */
  private readonly pingedSinceFrame = new Set<string>();
  private isleSinceFrame = false;
  private visitingId: string | null = null;
  private visitFarm: FarmState | null = null;
  private visitEvents: DroneActionEvent[] = [];
  private visitStartedAt = 0;
  private lastIsleAt = 0;
  private clock = 0;
  private lastPing = -Infinity;
  private lastStream = -Infinity;
  private lastCardKey = '';
  private lastCardWrite = -Infinity;
  private lastEnsure = -Infinity;
  private disposed = false;
  private readonly unsubs: (() => void)[] = [];

  private readonly sess: ArchipelagoSession;
  private readonly hooks: ArchipelagoHooks;
  private readonly random: () => number;

  constructor(sess: ArchipelagoSession, hooks: ArchipelagoHooks, random: () => number = Math.random) {
    this.sess = sess;
    this.hooks = hooks;
    this.random = random;
    this.unsubs.push(sess.state.subscribe(state => this.onState(state)));
    this.unsubs.push(sess.participants.subscribe(() => this.hooks.changed()));
    this.unsubs.push(sess.on('visit', (data, meta) => this.onVisitPing(data, meta.from)));
    this.unsubs.push(sess.on('isle', (data, meta) => this.onIsle(data, meta.from)));
  }

  get me(): string {
    return this.sess.context.me.id;
  }

  // ======================== READ ========================

  /** Every player on the channel with their island card, this player first. */
  islands(): IslandView[] {
    const state = this.sess.state.get();
    const views = this.sess.participants.get().map((person): IslandView => ({
      id: person.id,
      name: person.name,
      me: person.id === this.me,
      connected: person.connected,
      card: state[isleKey(person.id)] ?? null,
    }));
    return views.sort((a, b) => Number(b.me) - Number(a.me) || a.name.localeCompare(b.name, 'pl'));
  }

  book(): OrderBook {
    return bookOf(this.sess.state.get());
  }

  /** Campaign steps of the connected campaign islands: who an order is sized for. */
  private stepsIn(state: RoomState): number[] {
    const steps: number[] = [];
    for (const person of this.sess.participants.get()) {
      const card = state[isleKey(person.id)];
      if (person.connected && card?.mode === 'campaign') steps.push(card.step);
    }
    return steps;
  }

  /** Orders run while at least two campaign islands are on the channel. */
  ordersOpen(): boolean {
    return this.stepsIn(this.sess.state.get()).length >= MIN_ISLANDS;
  }

  /** Names of the players looking at this player's island right now. */
  visitorNames(): string[] {
    const names = new Map(this.sess.participants.get().map(person => [person.id, person.name]));
    return [...this.visitors.keys()].map(id => names.get(id) ?? 'Gość');
  }

  get visiting(): string | null {
    return this.visitingId;
  }

  /** The visited island's first snapshot has arrived. */
  get visitReady(): boolean {
    return this.visitFarm !== null;
  }

  /** The visited island stopped streaming (or never started) a while ago. */
  get visitStale(): boolean {
    return this.visitingId !== null && this.clock - Math.max(this.lastIsleAt, this.visitStartedAt) > VISIT_STALE_MS;
  }

  get hasVisitors(): boolean {
    return this.visitors.size > 0;
  }

  // ======================== ORDERS ========================

  private newId(n: number): string {
    return `${n}-${Math.floor(this.random() * 36 ** 6).toString(36)}`;
  }

  /** Delivers up to `amount` of an item to the current order. Resolves to what the order took:
      0 when it needed none, closed in the meantime, or the write failed. */
  async deliver(item: ItemType, amount: number): Promise<number> {
    const orderId = this.book().order?.id;
    if (!orderId || amount <= 0) return 0;
    let accepted = 0;
    try {
      const revision = await this.sess.state.set(current => {
        const book = bookOf(current);
        const next = this.newId((book.order?.n ?? 0) + 1);
        const result = applyDelivery(book, orderId, this.me, item, amount, this.stepsIn(current), next);
        accepted = result.accepted;
        if (result.accepted === 0) return undefined;
        return { order: result.book.order, done: result.book.done };
      });
      return revision === undefined ? 0 : accepted;
    } catch (error) {
      console.warn('Farm It could not deliver to the order.', error);
      return 0;
    }
  }

  /** Swaps an order nobody has delivered to yet for a fresh one. */
  async reroll(): Promise<void> {
    const current = this.book().order;
    if (!current || !canReroll(current) || this.hooks.card().mode !== 'campaign') return;
    const id = this.newId(current.n);
    const roll = this.random();
    await this.sess.state.set(state => {
      const order = state.order ?? null;
      if (!order || order.id !== current.id || !canReroll(order)) return undefined;
      return { order: rerollOrder(order, this.stepsIn(state), id, roll) };
    }).catch((error: unknown) => console.warn('Farm It could not swap the order.', error));
  }

  private ensureOrder(): void {
    if (this.clock - this.lastEnsure < ENSURE_GAP_MS) return;
    const state = this.sess.state.get();
    if (state.order || state[isleKey(this.me)]?.mode !== 'campaign') return;
    if (this.stepsIn(state).length < MIN_ISLANDS) return;
    this.lastEnsure = this.clock;
    void this.sess.state.set(current => {
      if (current.order) return undefined;
      const steps = this.stepsIn(current);
      if (steps.length < MIN_ISLANDS) return undefined;
      const n = Math.max(0, ...bookOf(current).done.map(done => done.n)) + 1;
      return { order: createOrder(n, steps, this.newId(n)) };
    }).catch((error: unknown) => console.warn('Farm It could not open an order.', error));
  }

  private onState(state: RoomState): void {
    if (this.disposed) return;
    for (const done of bookOf(state).done) {
      if (!done.by[this.me] || this.hooks.claimed(done.id)) continue;
      this.hooks.payout(done, payoutFor(done, this.me));
    }
    this.hooks.changed();
  }

  // ======================== VISITS ========================

  /** Starts looking at another island, or comes home with null. */
  visit(id: string | null): void {
    const target = id === this.me ? null : id;
    if (target === this.visitingId) return;
    if (this.visitingId) this.sess.send('visit', { on: false }, { to: this.visitingId });
    this.visitingId = target;
    this.visitFarm = null;
    this.visitEvents = [];
    this.lastPing = -Infinity;
    this.visitStartedAt = this.clock;
    this.isleSinceFrame = false;
    if (target) this.ping();
    this.hooks.changed();
  }

  /** The visited island's newest farm and the events since the last frame; null until it arrives. */
  visitFrame(): { farm: FarmState; events: DroneActionEvent[] } | null {
    if (!this.visitingId || !this.visitFarm) return null;
    const events = this.visitEvents;
    this.visitEvents = [];
    return { farm: this.visitFarm, events };
  }

  private ping(): void {
    if (!this.visitingId) return;
    this.lastPing = this.clock;
    this.sess.send('visit', { on: true }, { to: this.visitingId });
  }

  private onVisitPing(data: JsonValue | Uint8Array, from: string): void {
    if (this.disposed || from === this.me || data instanceof Uint8Array) return;
    const on = typeof data === 'object' && data !== null && !Array.isArray(data) && data.on === true;
    const had = this.visitors.has(from);
    if (on) {
      this.visitors.set(from, this.clock);
      this.pingedSinceFrame.add(from);
    } else {
      this.visitors.delete(from);
      this.pingedSinceFrame.delete(from);
    }
    if (had !== on) {
      // A new visitor sees the island at once instead of waiting for the next stream slot.
      this.lastStream = -Infinity;
      this.hooks.changed();
    }
  }

  private onIsle(data: JsonValue | Uint8Array, from: string): void {
    if (this.disposed || from !== this.visitingId || data instanceof Uint8Array) return;
    if (typeof data !== 'object' || data === null || Array.isArray(data)) return;
    try {
      const snapshot = data as unknown as FarmSnapshot;
      this.visitFarm = decodeFarm(snapshot);
      this.isleSinceFrame = true;
      // Messages can be replaced in the queue, so the events append instead of overwriting.
      this.visitEvents.push(...this.visitFarm.events);
      if (this.visitEvents.length > VISIT_EVENT_CAP) this.visitEvents.splice(0, this.visitEvents.length - VISIT_EVENT_CAP);
    } catch (error) {
      console.warn('Farm It could not read a visited island.', error);
    }
  }

  // ======================== FRAME ========================

  /** Called every frame with a monotonic clock in ms: cards, orders, visitor streams, visit pings. */
  pump(now: number): void {
    if (this.disposed) return;
    this.clock = now;
    for (const id of this.pingedSinceFrame) if (this.visitors.has(id)) this.visitors.set(id, now);
    this.pingedSinceFrame.clear();
    if (this.isleSinceFrame) {
      this.isleSinceFrame = false;
      this.lastIsleAt = now;
    }
    const card = this.hooks.card();
    this.publishCard(card);
    if (card.mode === 'campaign') this.ensureOrder();

    let pruned = false;
    for (const [id, seen] of this.visitors) {
      // The room may still have the previous card while the menu update is queued.
      if (card.mode === 'menu' || now - seen > VISITOR_STALE_MS) {
        this.visitors.delete(id);
        pruned = true;
      }
    }
    if (pruned) this.hooks.changed();
    if (this.visitors.size > 0 && now - this.lastStream >= STREAM_GAP_MS) {
      this.lastStream = now;
      const snapshot = this.hooks.snapshot() as unknown as JsonValue;
      for (const id of this.visitors.keys()) this.sess.send('isle', snapshot, { to: id, latest: true });
    }

    if (this.visitingId) {
      const view = this.islands().find(island => island.id === this.visitingId);
      if (!view || !view.connected || !view.card || view.card.mode === 'menu') {
        const name = view?.name ?? 'Gracz';
        this.visit(null);
        this.hooks.visitEnded(name);
      } else if (now - this.lastPing >= VISIT_PING_MS) {
        this.ping();
      }
    }
  }

  private publishCard(card: Omit<IsleCard, 'at'>): void {
    // Harvest totals tick constantly; they ride along with the periodic refresh only.
    const key = `${card.mode}|${card.size}|${card.step}|${card.running}`;
    const since = this.clock - this.lastCardWrite;
    if ((key === this.lastCardKey || since < CARD_MIN_GAP_MS) && since < CARD_REFRESH_MS) return;
    this.lastCardKey = key;
    this.lastCardWrite = this.clock;
    void this.sess.state.set({ [isleKey(this.me)]: { ...card, at: this.sess.now() } } as Partial<RoomState>)
      .catch((error: unknown) => console.warn('Farm It could not publish its island.', error));
  }

  dispose(): void {
    if (this.visitingId) this.sess.send('visit', { on: false }, { to: this.visitingId });
    this.disposed = true;
    for (const unsub of this.unsubs) unsub();
    this.unsubs.length = 0;
  }
}
