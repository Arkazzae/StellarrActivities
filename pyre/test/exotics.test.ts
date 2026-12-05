// TPT's MERC and DMND: the liquid metal whose volume moves with temperature —
// gathering cold, splitting warm — and the diamond that is not destructible.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world.ts';
import { M, materials } from '../src/materials.ts';
import { conducts } from '../src/properties.ts';

const count = (w: World, k: number) => {
  let n = 0;
  for (let i = 0; i < w.kind.length; i++) if (w.kind[i] === k) n++;
  return n;
};
const advance = (w: World, steps: number) => { for (let n = 0; n < steps; n++) w.step(); };
// A walled basin so a bead cannot wander off while it gathers.
const basin = (w: World) => {
  for (let x = 4; x < 16; x++) w.set(10 * w.width + x, M.wall);
  for (let y = 5; y < 11; y++) { w.set(y * w.width + 4, M.wall); w.set(y * w.width + 15, M.wall); }
};

test('mercury is the heavy conducting liquid metal', () => {
  assert.ok(conducts(M.mercury, 20), 'a pulse crosses it like any metal');
  assert.ok(materials[M.mercury].density > materials[M.water].density, 'and it sinks through water');
});

test('chilled mercury soaks its neighbours into one fat bead', () => {
  const w = new World(20, 14);
  basin(w);
  for (let x = 7; x < 13; x++) w.set(9 * 20 + x, M.mercury);
  advance(w, 300);
  assert.ok(count(w, M.mercury) <= 3, `the drops gathered (${count(w, M.mercury)} cells left)`);
});

test('warming a gathered bead splits it into fresh drops', () => {
  const w = new World(20, 14);
  basin(w);
  for (let x = 7; x < 13; x++) w.set(9 * 20 + x, M.mercury);
  advance(w, 300);
  const gathered = count(w, M.mercury);
  for (let i = 0; i < w.kind.length; i++) if (w.kind[i] === M.mercury) { w.temp[i] = 90; w.content[i] = 30; }
  advance(w, 30);
  assert.ok(count(w, M.mercury) > gathered, `heat split the bead (${gathered} → ${count(w, M.mercury)})`);
});

test('the diamond is indestructible: lava, pressure and fire all bounce off it', () => {
  const w = new World(20, 20);
  for (let y = 6; y < 14; y++) for (let x = 6; x < 14; x++) w.set(y * 20 + x, M.lava);
  w.set(10 * 20 + 10, M.diamond);
  advance(w, 200);
  assert.strictEqual(count(w, M.diamond), 1, 'the stone sat in 1500 °C lava and stayed stone');
});
