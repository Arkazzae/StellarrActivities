import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initials, successor, type Person } from '../src/multiplayer.ts';

const person = (id: string, connected = true): Person => ({ id, name: 'Gracz ' + id, avatar: null, connected });

test('a hidden host hands over to a visible, seated, connected player — lowest id first', () => {
  const people = [person('d'), person('b'), person('c', false), person('a')];
  const seats = ['a', 'b', 'c', 'd'];
  assert.equal(successor(people, new Map(), seats, 'a'), 'b', 'unknown visibility counts as visible');
  assert.equal(successor(people, new Map([['b', false]]), seats, 'a'), 'd', 'a hidden tab is skipped, a disconnected one too');
  assert.equal(successor(people, new Map([['b', false], ['d', false]]), seats, 'a'), null, 'nobody watching: the chamber waits');
  assert.equal(successor(people, new Map(), ['a', 'd'], 'a'), 'd', 'spectators without a seat never become host');
  assert.equal(initials('Ada Lovelace'), 'AL');
  assert.equal(initials('Ilya'), 'IL');
});
