// The archipelago's shared order: a few lines of crops the islands on the channel fill together.
// Every rule here is pure, so the room applies it inside a functional state update (which the
// SDK may re-run on a conflict) and the tests drive it directly.

import type { ItemType } from '../game/types.ts';

/** Item → amount, JSON-safe (no undefined values). */
export type Amounts = { [item: string]: number };

export type IsleMode = 'menu' | 'campaign' | 'sandbox';

/** What one player's island shows the others. Each player writes only their own card. */
export type IsleCard = {
  mode: IsleMode;
  /** The field side, 3…30. */
  size: number;
  /** Campaign milestones bought (0…12); 0 outside a campaign. */
  step: number;
  harvested: number;
  /** The island's script is running. */
  running: boolean;
  /** Session clock of the write. */
  at: number;
};

export type OrderLine = { item: ItemType; need: number; got: number };

export type Order = {
  id: string;
  /** 1 for the session's first order, then +1 per order. */
  n: number;
  lines: OrderLine[];
  /** player id → what they delivered. */
  by: { [player: string]: Amounts };
};

export type DoneOrder = { id: string; n: number; by: { [player: string]: Amounts } };

export type OrderBook = { order: Order | null; done: DoneOrder[] };

/** A completed order pays every contributor back what they gave, plus half. */
export const PAYOUT_RATE = 1.5;
/** Completed orders the room remembers, so a late tab can still claim its payout. */
export const DONE_KEPT = 6;
/** Orders need at least this many campaign islands on the channel. */
export const MIN_ISLANDS = 2;

/** The campaign step from which an item can be grown, and so asked for. */
const ITEM_FROM_STEP: [ItemType, number][] = [
  ['Hay', 0], ['Wood', 0], ['Carrot', 2], ['Pumpkin', 5], ['Power', 7], ['Cactus', 10],
];
/** One island's share of a line at step 0, before the step scaling. */
const BASE_SHARE: Record<ItemType, number> = {
  Hay: 30, Wood: 24, Carrot: 20, Pumpkin: 16, Power: 8, Cactus: 12, Water: 0,
};

function roundTo5(value: number): number {
  return Math.max(5, Math.round(value / 5) * 5);
}

/** The lower median: an order the middle island can work on, not the strongest one. */
function medianStep(steps: readonly number[]): number {
  if (steps.length === 0) return 0;
  const sorted = [...steps].sort((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) / 2)];
}

/** Order n for islands at these campaign steps. One basic line everyone can fill, then up to two
    of the newest crops the median island grows. */
export function createOrder(n: number, steps: readonly number[], id: string): Order {
  const tier = medianStep(steps);
  const islands = Math.max(MIN_ISLANDS, steps.length);
  const grown = ITEM_FROM_STEP.filter(([, from]) => from <= tier).map(([item]) => item);
  const basic: ItemType = n % 2 === 1 ? 'Hay' : 'Wood';
  const advanced = grown.filter(item => item !== 'Hay' && item !== 'Wood').slice(-2);
  const items: ItemType[] = advanced.length > 0
    ? [basic, ...(n % 3 === 0 ? advanced.slice(-1) : advanced)]
    : ['Hay', 'Wood'];
  const scale = islands * (1 + tier * 0.25);
  return {
    id,
    n,
    lines: items.map(item => ({ item, need: roundTo5(BASE_SHARE[item] * scale), got: 0 })),
    by: {},
  };
}

/** Even the first tier has two crops. Shift one bundle between them, keeping the total
    and the median island's crop unlocks, and never repeat the order on screen. */
export function rerollOrder(current: Order, steps: readonly number[], id: string, roll: number): Order {
  const order = createOrder(current.n, steps, id);
  const [first, second] = order.lines;
  const shifts = [-5, 0, 5].filter(shift => first.need + shift !== current.lines[0].need);
  const shift = shifts[Math.floor(roll * shifts.length)];
  first.need += shift;
  second.need -= shift;
  return order;
}

export function orderComplete(order: Order): boolean {
  return order.lines.every(line => line.got >= line.need);
}

/** What is still missing of an item, 0 when the order does not ask for it. */
export function remaining(order: Order | null, item: ItemType): number {
  const line = order?.lines.find(entry => entry.item === item);
  return line ? Math.max(0, line.need - line.got) : 0;
}

/** Fraction of the whole order delivered, 0…1. */
export function orderProgress(order: Order): number {
  const need = order.lines.reduce((sum, line) => sum + line.need, 0);
  const got = order.lines.reduce((sum, line) => sum + Math.min(line.got, line.need), 0);
  return need === 0 ? 1 : got / need;
}

export interface DeliveryResult {
  book: OrderBook;
  accepted: number;
  /** The order this delivery completed, if any. */
  completed: DoneOrder | null;
}

/** The last crop pays everyone even if a contributor left. Opening a new order still
    requires at least two active campaign islands. */
export function applyDelivery(
  book: OrderBook,
  orderId: string,
  from: string,
  item: ItemType,
  amount: number,
  steps: readonly number[],
  nextId: string,
): DeliveryResult {
  const order = book.order;
  const line = order?.id === orderId ? order.lines.find(entry => entry.item === item) : undefined;
  const accepted = line ? Math.max(0, Math.min(Math.floor(amount), line.need - line.got)) : 0;
  if (!order || !line || accepted === 0) return { book, accepted: 0, completed: null };

  const lines = order.lines.map(entry => entry === line ? { ...entry, got: entry.got + accepted } : entry);
  const mine = { ...(order.by[from] ?? {}) };
  mine[item] = (mine[item] ?? 0) + accepted;
  const updated: Order = { ...order, lines, by: { ...order.by, [from]: mine } };
  if (!orderComplete(updated)) {
    return { book: { order: updated, done: book.done }, accepted, completed: null };
  }
  const completed: DoneOrder = { id: updated.id, n: updated.n, by: updated.by };
  return {
    book: {
      order: steps.length >= MIN_ISLANDS ? createOrder(updated.n + 1, steps, nextId) : null,
      done: [...book.done, completed].slice(-DONE_KEPT),
    },
    accepted,
    completed,
  };
}

/** A fresh order may replace the current one only while nobody has delivered to it. */
export function canReroll(order: Order | null): boolean {
  return order !== null && Object.keys(order.by).length === 0;
}

/** What a completed order pays this player, empty when they gave nothing. */
export function payoutFor(done: DoneOrder, player: string): Amounts {
  const given = done.by[player];
  const payout: Amounts = {};
  if (!given) return payout;
  for (const [item, amount] of Object.entries(given)) {
    if (!ITEM_FROM_STEP.some(([crop]) => crop === item) || !Number.isSafeInteger(amount) || amount <= 0) continue;
    payout[item] = Math.ceil(amount * PAYOUT_RATE);
  }
  return payout;
}
