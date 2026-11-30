// One long-run check per demo scene: each scene keeps showing the thing it
// is about, not just surviving. The horizons are short enough for the suite;
// the five-minute numbers live in the pull request.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world.ts';
import { M, materials, type Material } from '../src/materials.ts';
import { loadScene, scenes, type Scene } from '../src/scenes.ts';
import { WORLD_HEIGHT, WORLD_WIDTH } from '../src/viewport.ts';

const phase = materials.map(m => m.phase);
const W = WORLD_WIDTH;
function chamber(scene: Scene) {
  const w = new World(WORLD_WIDTH, WORLD_HEIGHT);
  loadScene(w, scene);
  return w;
}
const advance = (w: World, ticks: number, each?: () => void) => { for (let n = 0; n < ticks; n++) { w.step(); each?.(); } };
const count = (w: World, ...kinds: Material[]) => w.kind.reduce((n, k) => n + Number(kinds.includes(k as Material)), 0);
const cells = (w: World, k: Material) => {
  const out: [number, number][] = [];
  w.kind.forEach((v, i) => { if (v === k) out.push([i % W, (i / W) | 0]); });
  return out;
};
const meanY = (w: World, k: Material) => { const c = cells(w, k); return c.reduce((a, [, y]) => a + y, 0) / c.length; };
const hottest = (w: World, k: Material) => w.kind.reduce((m, v, i) => v === k ? Math.max(m, w.temp[i]) : m, -Infinity);
const WATER_FAMILY = [M.water, M.ice, M.steam, M.rime, M.fog, M.snow, M.brine, M.distilled, M.soda];

test('every scene but the empty chamber is listed once and builds something', () => {
  assert.equal(new Set(scenes.map(([id]) => id)).size, scenes.length);
  for (const [id] of scenes) {
    if (id === 'empty') continue;
    const w = chamber(id);
    assert.ok(w.count > 100, `${id} builds a chamber`);
  }
});

test('volcano: the crater lake stays molten and the rain on it flashes to steam', () => {
  const w = chamber('section');
  const lava = count(w, M.lava);
  let steam = 0;
  advance(w, 240, () => { steam = Math.max(steam, count(w, M.steam)); });
  const crater = cells(w, M.lava).filter(([x, y]) => y < 112 && x > 150 && x < 200);
  assert.ok(crater.length > 100, `the crater still holds a lava lake (${crater.length} cells)`);
  assert.ok(Math.abs(count(w, M.lava) - lava) < lava * .05, 'the sink keeps the lake from crusting over or overflowing');
  assert.ok(steam > 0, 'raindrops landing on the lava boil into steam');
});

test('density tower: the falling mixture sorts itself into layers inside the tank', () => {
  const w = chamber('density');
  advance(w, 400);
  for (const k of [M.sand, M.gravel, M.magnesium, M.sawdust]) assert.ok(count(w, k) > 10, `${materials[k].name} keeps falling in`);
  assert.ok(meanY(w, M.sawdust) < meanY(w, M.oil), 'sawdust floats on the oil');
  assert.ok(meanY(w, M.oil) < meanY(w, M.magnesium), 'magnesium sinks through the oil');
  assert.ok(meanY(w, M.magnesium) < meanY(w, M.sand), 'and stops on the water, far above the sand');
  assert.ok(meanY(w, M.sand) < meanY(w, M.gravel), 'gravel sinks under the sand');
  let spilled = 0;
  w.kind.forEach((k, i) => { if (k && phase[k] !== 'solid' && (i % W < 160 || i % W > 310)) spilled++; });
  assert.equal(spilled, 0, 'nothing spills out of the tank');
});

test('water cycle: the sea simmers into steam and not a drop is gained or lost', () => {
  const w = chamber('cycle');
  const water = () => WATER_FAMILY.reduce((n, k) => n + count(w, k), 0);
  const before = water();
  // Rain: drops of water in the air over the sea, well above its surface.
  const drops = () => cells(w, M.water).filter(([x, y]) => x < 204 && y < 160).length;
  let steam = 0, rained = 0;
  advance(w, 400, () => {
    steam = Math.max(steam, count(w, M.steam));
    if (drops() > 0) rained++;
  });
  assert.equal(water(), before);
  assert.ok(steam > 10, `steam rises from the warm sea (${steam})`);
  assert.ok(rained > 25, `and condenses back into falling drops (${rained} steps with rain)`);
  assert.ok(hottest(w, M.heater) < 600, 'the thermistor keeps the heater in check');
});

test('heater and thermistor: the pot simmers, keeps its water and the heater stays bounded', () => {
  const w = chamber('circuit');
  const water = count(w, M.water) + count(w, M.steam);
  // Drips: water in the air between the lid and the surface.
  const drops = () => cells(w, M.water).filter(([x, y]) => x > 172 && x < 276 && y > 103 && y < 128).length;
  let steam = 0, dripped = 0;
  advance(w, 300, () => {
    steam = Math.max(steam, count(w, M.steam));
    if (drops() > 0) dripped++;
  });
  assert.ok(steam > 5, 'the water boils');
  assert.ok(dripped > 20, `the steam condenses on the lid and drips back (${dripped} steps with drops)`);
  assert.ok(hottest(w, M.water) > 90, 'the pot is near boiling');
  assert.ok(hottest(w, M.heater) < 600, `the PTC thermistor caps the heater (${hottest(w, M.heater).toFixed(0)} °C)`);
  assert.equal(count(w, M.water) + count(w, M.steam), water, 'the lid sends every drop back');
});

test('ring of light: the pulses keep chasing round the ring and light the neon', () => {
  const w = chamber('optics');
  const glass = count(w, M.glass);
  const plates = [[344, 56], [348, 192], [104, 196], [100, 60]].map(([x, y]) => y * W + x);
  advance(w, 300);
  const lit = new Set<number>();
  let neon = 0;
  advance(w, 300, () => {
    for (const i of plates) if (w.chargeUntil[i] > w.tick) lit.add(i);
    if (w.kind.includes(M.plasma)) neon++;
  });
  assert.equal(lit.size, 4, 'after 15 s every photocell plate still fires');
  assert.ok(neon > 100, `the neon tube glows (${neon} of 300 steps)`);
  assert.equal(count(w, M.glass), glass, 'no tube or tank cracks');
});

test('electrolysis: two hydrogen to one oxygen, gathered in the bells', () => {
  const w = chamber('electrolysis');
  advance(w, 400);
  const h = count(w, M.hydrogen), o = count(w, M.oxygen);
  assert.ok(o > 20, `the plates split the water (${h} H₂, ${o} O₂)`);
  assert.ok(Math.abs(h - 2 * o) <= 6, `H₂ : O₂ stays 2 : 1 (${h} : ${o})`);
  const bells = (k: Material) => cells(w, k).filter(([x, y]) => y >= 105 && y <= 196 && (Math.abs(x - 168) < 9 || Math.abs(x - 280) < 9)).length;
  assert.ok(bells(M.hydrogen) + bells(M.oxygen) > (h + o) * .9, 'the bubbles collect under the bells');
  assert.equal(count(w, M.fire), 0, 'nothing ignites the gas');
});

test('little planet: the grains drift to the core of the weightless cage and pile up there', () => {
  const w = chamber('stabilizer');
  advance(w, 500);
  const inside: number[] = [];
  w.kind.forEach((k, i) => {
    if ((k === M.sand || k === M.water || k === M.gravel) && w.gravity.zeroG[i])
      inside.push(Math.hypot(i % W - 224, ((i / W) | 0) - 126));
  });
  assert.ok(inside.length > 100, `the feeds keep releasing grains (${inside.length})`);
  const near = inside.filter(d => d < 30).length;
  assert.ok(near > inside.length * .6, `most of them gathered into the planet (${near}/${inside.length})`);
  const heap = cells(w, M.sand).filter(([x, y]) => x < 120 && y > 150).length;
  assert.ok(heap > 15, 'outside, under weight, the sand piles in its cup');
});

test('compressor: every cylinder keeps cycling on its pressure sensors alone', () => {
  const w = chamber('piston');
  const co2 = count(w, M.co2), frame = count(w, M.frame);
  const rams = [159, 203, 247, 291].map(x => 96 * W + x), flips = [0, 0, 0, 0], last = rams.map(i => w.content[i]);
  advance(w, 500, () => rams.forEach((i, k) => { if (w.content[i] !== last[k]) { flips[k]++; last[k] = w.content[i]; } }));
  for (const n of flips) assert.ok(n >= 3, `each ram has turned round at least three times (${flips})`);
  assert.equal(count(w, M.co2), co2, 'not a breath of gas escapes a cylinder');
  assert.equal(count(w, M.frame), frame, 'the beams stay whole');
});
