import test from 'node:test';
import assert from 'node:assert/strict';
import { codeBits, CoderReader, CoderWriter, freshOdds, NumberModel } from './coder.ts';

function throughNumbers(values: readonly number[]): { back: number[]; bytes: number } {
  const writer = new CoderWriter();
  const model = new NumberModel();
  for (const value of values) model.code(writer, value);
  const bytes = writer.finish();
  const reader = new CoderReader(bytes);
  const again = new NumberModel();
  return { back: values.map(() => again.code(reader, 0)), bytes: bytes.length };
}

test('numbers of any size and sign come back as they went in', () => {
  const values = [0, 1, -1, 2, -2, 7, 8, 255, -256, 65535, 1_000_000, -123_456_789, 2 ** 29, 0, 0, 3];
  assert.deepEqual(throughNumbers(values).back, values);
  let seed = 9;
  const noise = Array.from({ length: 4000 }, () => {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
    return (seed >>> 8) % (1 << (seed % 21)) - (seed % 5) * 40;
  });
  assert.deepEqual(throughNumbers(noise).back, noise);
});

test('a steady column costs next to nothing', () => {
  const { back, bytes } = throughNumbers(new Array<number>(5000).fill(3));
  assert.ok(back.every((value) => value === 3));
  assert.ok(bytes < 120, `${bytes} bytes`);
});

test('long runs of rare and certain bits survive the carry', () => {
  const bits = Array.from({ length: 30_000 }, (_, i) => (i % 977 === 0 ? 1 : 0));
  const writer = new CoderWriter();
  const odds = freshOdds(1);
  for (const bit of bits) writer.bit(odds, 0, bit);
  const reader = new CoderReader(writer.finish());
  const again = freshOdds(1);
  assert.deepEqual(bits.map(() => reader.bit(again, 0)), bits);
});

test('small fields keep their width', () => {
  const writer = new CoderWriter();
  const odds = freshOdds(16);
  for (let value = 0; value < 16; value++) codeBits(writer, odds, 0, 4, value);
  const reader = new CoderReader(writer.finish());
  const again = freshOdds(16);
  for (let value = 0; value < 16; value++) assert.equal(codeBits(reader, again, 0, 4, 0), value);
});

test('a cut record is noticed instead of read on forever', () => {
  const reader = new CoderReader(new Uint8Array([0, 1, 2]));
  const model = new NumberModel();
  assert.throws(() => {
    for (let i = 0; i < 10_000; i++) model.code(reader, 0);
  }, RangeError);
});
