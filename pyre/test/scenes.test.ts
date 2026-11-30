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

const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;

test('antipowder: it runs up the hourglass neck, and the warm stabiliser throws it out', () => {
  const w = chamber('antipowder');
  let rising = 0;
  advance(w, 300, () => { if (cells(w, M.antiPowder).some(([x, y]) => x >= 166 && x <= 174 && y > 50 && y < 120)) rising++; });
  assert.ok(rising > 250, `a stream of antipowder climbs through the neck (${rising} of 300 steps)`);
  const hanging = cells(w, M.antiPowder).filter(([x, y]) => x > 132 && x < 208 && y < 60).length;
  const heap = cells(w, M.sand).filter(([x, y]) => x > 26 && x < 102 && y > 190).length;
  assert.ok(hanging > 200, `it hangs from the top of its hourglass (${hanging})`);
  assert.ok(heap > 400, `while the sand piles at the bottom of the other (${heap})`);
  const r = ([x, y]: [number, number]) => Math.hypot(x - 332, y - 126);
  const inCage = ([x, y]: [number, number]) => x > 278 && x < 386 && y > 72 && y < 180;
  const sand = cells(w, M.sand).filter(inCage).map(r), anti = cells(w, M.antiPowder).filter(inCage).map(r);
  assert.ok(mean(sand) < 15, `the sand gathers round the core (${mean(sand).toFixed(1)})`);
  assert.ok(mean(anti) > 40 && Math.min(...anti) > 20, `the antipowder is thrown out to the walls (${mean(anti).toFixed(1)})`);
});

test('fireworks: the fuse burns as one slow front and the mortars keep bursting', () => {
  const w = chamber('fireworks');
  const fuse = count(w, M.fusePowder);
  let bursts = 0, sparks = 0, front = 0, stray = 0;
  advance(w, 300, () => {
    const now = count(w, M.spark);
    if (now > sparks + 10) bursts++;
    sparks = now;
    let glowing = 0;
    w.kind.forEach((k, i) => {
      if (k === M.fusePowder && w.life[i]) glowing++;
      if (k === M.fire && i % W > 152) stray++;
    });
    front = Math.max(front, glowing);
  });
  const burnt = fuse - count(w, M.fusePowder);
  assert.ok(burnt > 15 && burnt < 45, `about a cell every eleven steps (${burnt} in 300)`);
  assert.ok(front <= 2, `the glow is one front, never runs ahead (${front} cells glowing at once)`);
  assert.ok(bursts >= 5, `shells keep bursting over the columns (${bursts})`);
  assert.equal(stray, 0, 'no flame reaches the stage');
});

test('crystal grotto: the stalagmites grow towards the drips and the water does not pile up', () => {
  const w = chamber('crystals');
  const tops = () => [78, 126, 164, 284, 322, 370].map(x => Math.min(...cells(w, M.quartz).filter(([cx]) => Math.abs(cx - x) <= 12).map(([, y]) => y)));
  const before = tops(), quartz = count(w, M.quartz);
  advance(w, 300);
  const after = tops();
  assert.ok(count(w, M.quartz) > quartz + 150, `the drops become quartz (${quartz} → ${count(w, M.quartz)})`);
  assert.ok(after.every((y, k) => y < before[k]), `every stalagmite grew taller (${before} → ${after})`);
  const needles = Math.min(...cells(w, M.quartz).filter(([x]) => x > 186 && x < 262).map(([, y]) => y));
  assert.ok(needles <= 216, `the needles in the pool reach its surface (row ${needles})`);
  assert.ok(count(w, M.water) < 400, `the drains take the fresh water (${count(w, M.water)})`);
});

test('foundry: the shortest fuse casts the first ingot and the other charges wait their turn', () => {
  const w = chamber('foundry');
  const station = (k: Material, cx: number, below = false) =>
    cells(w, k).filter(([x, y]) => Math.abs(x - cx) <= 22 && (!below || y > 166)).length;
  const charges = () => [63, 170, 277, 384].map(cx => station(M.thermite, cx));
  const ceramic = count(w, M.ceramic), fuse = count(w, M.fusePowder);
  assert.deepEqual(charges(), [363, 363, 363, 363]);
  advance(w, 560);
  assert.deepEqual(charges(), [0, 363, 363, 363], 'the first charge burned, the rest still wait for their fuses');
  const cast = station(M.lava, 63, true) + station(M.iron, 63, true);
  assert.ok(cast > 60, `its iron runs through the grate into the mould (${cast} cells)`);
  assert.equal(count(w, M.ceramic), ceramic, 'the crucibles and moulds stand whole');
  assert.ok(count(w, M.fusePowder) < fuse - 100, 'the other fuses keep burning');
});

test('freezing lake: every flake grows its own ice and the warm spring stays open', () => {
  const w = chamber('lake');
  const lake = count(w, M.water) + count(w, M.ice);
  advance(w, 200);
  const ice = cells(w, M.ice);
  assert.ok(ice.length > 40, `the first flakes froze the water round them (${ice.length} cells of ice)`);
  assert.ok(Math.min(...ice.map(([x, y]) => w.temp[y * W + x])) < -5, 'and their ice keeps cooling');
  assert.equal(ice.filter(([x]) => x > 360).length, 0, 'no ice over the warm spring');
  const spring = Math.max(...cells(w, M.water).filter(([x, y]) => x > 366 && y > 130).map(([x, y]) => w.temp[y * W + x]));
  assert.ok(spring > 40 && spring < 95, `the spring is warm but far from boiling (${spring.toFixed(0)} °C)`);
  assert.ok(count(w, M.water) + count(w, M.ice) >= lake && count(w, M.steam) === 0, 'no water boils away: it only turns into ice');
});

test('garden: seeds on the damp bed grow into trees and the vine climbs its tower', () => {
  const w = chamber('garden');
  const vine = count(w, M.vine), wood = count(w, M.wood);
  advance(w, 400);
  const crown = (x: number) => cells(w, M.plant).filter(([cx, cy]) => Math.abs(cx - x) <= 14 && cy > 150 && cy < 212).length;
  assert.ok(crown(84) > 20 && crown(364) > 20, `the two seeds on the bed grew crowns (${crown(84)}, ${crown(364)})`);
  assert.ok(count(w, M.wood) > wood + 20, 'with wooden trunks and branches');
  assert.ok(count(w, M.vine) > vine + 60, `the vine spreads over the lattice (${vine} → ${count(w, M.vine)})`);
  assert.equal(cells(w, M.vine).filter(([, y]) => y < 118).length, 0, 'and has not reached the arch yet: that takes minutes');
});
