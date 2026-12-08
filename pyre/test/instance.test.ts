// The instance library's label rules, without a room or a browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { instanceName } from '../src/instance.ts';

test('the label carries the chamber and its author', () => {
  assert.equal(instanceName('Volcano cross-section', 'Arkazzae'), 'Volcano cross-section — Arkazzae');
  assert.equal(instanceName('  Pusty komorę  ', 'Ala'), 'Pusty komorę — Ala');
});

test('the label stays inside the 256-byte file name limit', () => {
  const polish = instanceName('Wulkano 🔥'.repeat(60), 'Zażółć gęślą jaźń'.repeat(10));
  assert.ok(new TextEncoder().encode(polish).length <= 256);
  assert.ok(polish.length < ('Wulkano 🔥'.repeat(60)).length);
});
