import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world.ts';
import { WORLD_HEIGHT, WORLD_WIDTH } from '../src/viewport.ts';
import { M } from '../src/materials.ts';
import { Session, applyCommand, lineCells } from '../src/session.ts';
import { packWorld } from '../src/snapshot.ts';
import { particles, probe, probeLine } from '../src/probe.ts';
import { sampleCell } from '../src/cell-sample.ts';
import { deflate, inflate } from '../src/snapshot.ts';

test('commands wait in the queue until the session flushes them', () => {
  const world = new World(40, 30);
  const session = new Session(world);
  session.submit({ type: 'brush', x: 20, y: 15, radius: 2, tool: 'draw', erase: false, material: M.sand, dx: 0, dy: 0, shape: 'circle' });
  assert.equal(world.count, 0);
  assert.equal(session.pending, 1);
  assert.equal(session.flush(), true);
  assert.ok(world.count > 0);
  assert.equal(session.pending, 0);
});

test('a command stream gives the same chamber as direct calls', () => {
  const a = new World(40, 30), b = new World(40, 30);
  a.reset(7); b.reset(7);
  const session = new Session(a);
  session.submit({ type: 'fill', x: 0, y: 29, material: M.water });
  session.submit({ type: 'brush', x: 10, y: 5, radius: 3, tool: 'draw', erase: false, material: M.salt, dx: 1, dy: 0, shape: 'square' });
  session.submit({ type: 'step' });
  session.flush();
  b.fill(0, 29, M.water);
  b.brush(10, 5, 3, 'draw', M.salt, 1, 0, 'square');
  b.step();
  assert.deepEqual(packWorld(a), packWorld(b));
});

test('a line visits every cell between its ends exactly once', () => {
  const seen: string[] = [];
  lineCells(0, 0, 5, 2, (x, y) => seen.push(x + ',' + y));
  assert.equal(seen[0], '0,0');
  assert.equal(seen[seen.length - 1], '5,2');
  assert.equal(new Set(seen).size, seen.length);
  assert.equal(seen.length, 6);
});

test('loading a snapshot of another size swaps the world and tells the view', () => {
  const small = new World(16, 12);
  small.brush(8, 6, 2, 'draw', M.rock, 0, 0, 'square');
  const session = new Session(new World(40, 30));
  let told = 0;
  session.onReplace = () => told++;
  session.submit({ type: 'load', snapshot: packWorld(small) });
  session.flush();
  assert.equal(session.world.width, 16);
  assert.equal(told, 1);
  assert.equal(applyCommand(session.world, { type: 'step' }), session.world);
});

test('the probe reads air, components and the active view', () => {
  const world = new World(16, 12);
  const air = probe(sampleCell(world, 3, 3), 'heat');
  assert.equal(air.name, 'Powietrze');
  assert.equal(air.value, '20 °C');
  world.set(5 * 16 + 5, M.switch);
  assert.equal(probe(sampleCell(world, 5, 5), 'matter').detail, 'wył.');
  assert.match(probe(sampleCell(world, 3, 3), 'pressure').value, /j\.u\.$/);
  assert.equal(probeLine(air, 3, 3), 'Powietrze · 20 °C · x 3 · y 3');
});

test('particle counts use the right Polish form', () => {
  assert.equal(particles(1), '1 cząstka');
  assert.equal(particles(3), '3 cząstki');
  assert.equal(particles(13), '13 cząstek');
  assert.match(particles(1934), /^1\s?934 cząstki$/);
  assert.match(particles(44229), /^44\s229 cząstek$/);
});

test('deflated Undo entries round-trip and stay well under the raw size', async () => {
  const world = new World(WORLD_WIDTH, WORLD_HEIGHT);
  world.fill(0, 242, M.water);
  const raw = packWorld(world);
  const packed = await deflate(raw);
  assert.ok(packed.length < raw.length / 10);
  assert.deepEqual(await inflate(packed), raw);
});
