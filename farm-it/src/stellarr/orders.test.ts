import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyDelivery,
  canReroll,
  createOrder,
  DONE_KEPT,
  orderProgress,
  payoutFor,
  remaining,
  rerollOrder,
  type OrderBook,
} from './orders.ts';

test('an early order asks for hay and wood, sized to the islands on the channel', () => {
  const two = createOrder(1, [0, 1], 'a');
  assert.deepEqual(two.lines.map(line => line.item), ['Hay', 'Wood']);
  const four = createOrder(1, [0, 1, 0, 1], 'b');
  assert.ok(four.lines[0].need > two.lines[0].need, 'more islands, bigger order');
  for (const line of four.lines) assert.equal(line.need % 5, 0);
});

test('the order follows the median island, so the strongest player cannot price everyone out', () => {
  const order = createOrder(1, [0, 1, 12], 'a');
  assert.deepEqual(order.lines.map(line => line.item), ['Hay', 'Wood']);
  const pumpkins = createOrder(1, [5, 6], 'b');
  assert.deepEqual(pumpkins.lines.map(line => line.item), ['Hay', 'Carrot', 'Pumpkin']);
  // Every third order keeps one advanced line only.
  assert.deepEqual(createOrder(3, [5, 6], 'c').lines.map(line => line.item), ['Hay', 'Pumpkin']);
});

test('a delivery takes only what the line still needs and records who gave it', () => {
  const book: OrderBook = { order: createOrder(1, [0, 0], 'o1'), done: [] };
  const need = book.order!.lines[0].need;
  const first = applyDelivery(book, 'o1', 'ania', 'Hay', 7.8, [0, 0], 'o2');
  assert.equal(first.accepted, 7);
  assert.equal(remaining(first.book.order, 'Hay'), need - 7);
  const over = applyDelivery(first.book, 'o1', 'bartek', 'Hay', need * 3, [0, 0], 'o2');
  assert.equal(over.accepted, need - 7);
  assert.deepEqual(over.book.order!.by, { ania: { Hay: 7 }, bartek: { Hay: need - 7 } });
  assert.equal(remaining(over.book.order, 'Hay'), 0);
});

test('a stale order id, an item the order does not ask for, or nothing to give is refused', () => {
  const book: OrderBook = { order: createOrder(1, [0, 0], 'o1'), done: [] };
  assert.equal(applyDelivery(book, 'old', 'ania', 'Hay', 5, [0, 0], 'x').accepted, 0);
  assert.equal(applyDelivery(book, 'o1', 'ania', 'Cactus', 5, [0, 0], 'x').accepted, 0);
  assert.equal(applyDelivery(book, 'o1', 'ania', 'Hay', 0.4, [0, 0], 'x').book, book);
});

test('the last crop completes the order, opens the next one and keeps a short done list', () => {
  let book: OrderBook = { order: createOrder(1, [0, 0], 'o1'), done: [] };
  for (let n = 1; n <= DONE_KEPT + 2; n++) {
    const order = book.order!;
    let completed = null;
    for (const line of order.lines) {
      const result = applyDelivery(book, order.id, n % 2 ? 'ania' : 'bartek', line.item, line.need, [0, 0], `o${n + 1}`);
      book = result.book;
      completed = result.completed;
    }
    assert.equal(completed?.id, `o${n}`);
    assert.equal(book.order?.n, n + 1);
    assert.equal(orderProgress(book.order!), 0);
  }
  assert.equal(book.done.length, DONE_KEPT);
  assert.equal(book.done.at(-1)?.id, `o${DONE_KEPT + 2}`);
});

test('a completed order pays each contributor what they gave plus half, rounded up', () => {
  const done = { id: 'o1', n: 1, by: { ania: { Hay: 15, Wood: 3 }, bartek: { Wood: 1 } } };
  assert.deepEqual(payoutFor(done, 'ania'), { Hay: 23, Wood: 5 });
  assert.deepEqual(payoutFor(done, 'bartek'), { Wood: 2 });
  assert.deepEqual(payoutFor(done, 'celina'), {});
  const invalid = { ...done, by: { ania: { Hay: 4, Maize: 10, Wood: Infinity } } };
  assert.deepEqual(payoutFor(invalid, 'ania'), { Hay: 6 });
});

test('an order can be swapped only while nobody has delivered to it', () => {
  const book: OrderBook = { order: createOrder(1, [0, 0], 'o1'), done: [] };
  assert.equal(canReroll(book.order), true);
  const after = applyDelivery(book, 'o1', 'ania', 'Hay', 1, [0, 0], 'x').book;
  assert.equal(canReroll(after.order), false);
  assert.equal(canReroll(null), false);
});

test('reroll changes the requested quantities while keeping the median crops and total', () => {
  for (const steps of [[0, 0], [2, 10], [5, 6], [10, 12]]) {
    const first = createOrder(1, steps, 'o');
    let order = first;
    for (const roll of [0, 0, 0.5, 0.9999, 0.9999]) {
      const next = rerollOrder(order, steps, 'next', roll);
      assert.notDeepEqual(next.lines, order.lines);
      assert.deepEqual(next.lines.map(line => line.item), first.lines.map(line => line.item));
      assert.equal(next.lines.reduce((sum, line) => sum + line.need, 0),
        first.lines.reduce((sum, line) => sum + line.need, 0));
      assert.ok(next.lines.every(line => line.need > 0 && line.need % 5 === 0));
      order = next;
    }
  }
});
