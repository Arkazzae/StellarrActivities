import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MemorySaveStore, arrange, metaLine, newId, peopleText, sinceSaved, sizeText, whenSaved, type SaveRecord } from '../src/saves.ts';

const record = (over: Partial<SaveRecord>): SaveRecord => ({
  id: newId(), kind: 'save', name: 'Komora', created: 0, updated: 0, thumbnail: null,
  width: 448, height: 252, version: 2, bytes: 1000, origin: 'Przekrój geologiczny',
  mode: 'solo', players: 1, data: new Uint8Array([1, 2, 3]), ...over,
});

test('the memory store lists metadata without bytes and keeps kinds apart', async () => {
  const store = new MemorySaveStore();
  assert.equal(store.durable, false);
  const a = record({ name: 'A' }), stamp = record({ kind: 'stamp', name: 'S' });
  await store.put(a);
  await store.put(stamp);
  const saves = await store.list('save');
  assert.deepEqual(saves.map(s => s.name), ['A']);
  assert.ok(!('data' in saves[0]), 'listing never carries the snapshot bytes');
  assert.deepEqual((await store.get(a.id))?.data, a.data);
  await store.rename(a.id, 'Nowa nazwa');
  assert.equal((await store.get(a.id))?.name, 'Nowa nazwa');
  await store.remove(a.id);
  assert.equal(await store.get(a.id), undefined);
  assert.equal((await store.list('stamp')).length, 1);
});

test('dates, sizes and people read naturally in Polish', () => {
  const now = new Date(2026, 10, 28, 18, 0).getTime();
  assert.equal(whenSaved(new Date(2026, 10, 28, 17, 42).getTime(), now), 'dziś, 17:42');
  assert.equal(whenSaved(new Date(2026, 10, 27, 9, 5).getTime(), now), 'wczoraj, 9:05');
  assert.equal(whenSaved(new Date(2026, 10, 24, 12, 0).getTime(), now), '24 lis');
  assert.match(whenSaved(new Date(2025, 2, 3).getTime(), now), /^3 mar 2025/);
  assert.equal(sinceSaved(now - 20_000, now), 'przed chwilą');
  assert.equal(sinceSaved(now - 3 * 60_000, now), '3 min temu');
  assert.equal(sinceSaved(now - 2 * 3_600_000, now), '2 godz. temu');
  assert.equal(sizeText(38 * 1024), '38 KB');
  assert.equal(sizeText(3.1 * 1024 * 1024), '3,1 MB');
  assert.equal(peopleText(1), '1 osoba');
  assert.equal(peopleText(3), '3 osoby');
  assert.equal(peopleText(5), '5 osób');
  assert.equal(peopleText(22), '22 osoby');
  const line = metaLine(record({ updated: new Date(2026, 10, 28, 17, 42).getTime(), bytes: 38 * 1024 }), now);
  assert.equal(line, 'Solo · Przekrój geologiczny · dziś, 17:42 · 38 KB');
  assert.match(metaLine(record({ mode: 'shared', players: 3 }), now), /^Wspólna komora · 3 osoby · /);
});

test('the library filters by name or origin without accents and sorts three ways', () => {
  const list = [
    record({ name: 'Żółw', updated: 1, bytes: 10 }),
    record({ name: 'Alfa', updated: 3, bytes: 30, origin: 'Obieg wody' }),
    record({ name: 'Łódka', updated: 2, bytes: 20 }),
  ];
  assert.deepEqual(arrange(list, '', 'updated').map(r => r.name), ['Alfa', 'Łódka', 'Żółw']);
  assert.deepEqual(arrange(list, '', 'name').map(r => r.name), ['Alfa', 'Łódka', 'Żółw']);
  assert.deepEqual(arrange(list, '', 'size').map(r => r.name), ['Alfa', 'Łódka', 'Żółw']);
  assert.deepEqual(arrange(list, 'zolw', 'updated').map(r => r.name), ['Żółw']);
  assert.deepEqual(arrange(list, 'lodka', 'updated').map(r => r.name), ['Łódka']);
  assert.deepEqual(arrange(list, 'obieg', 'updated').map(r => r.name), ['Alfa'], 'the origin matches too');
  assert.match(newId(), /^[0-9a-f]{24}$/);
});
