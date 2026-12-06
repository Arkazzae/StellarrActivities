import { MIN_TEMPERATURE, celsius, clampTemperature } from './temperature.ts';
import { M, materials, type Material } from './materials.ts';
import { BRINE_FREEZING, EXPLOSIVE, FIRE_IONIZATION, FLAME, FLAMMABLE, KINDLE_DEFLAGRATE, KINDLE_DUST_FLASH, KINDLE_HYDROGEN, LAVA_LIGHTS, LATENT_CHARGING, LATENT_IDLE, heatInert, waterLike, WATER_BOIL, WATER_MELT, WATER_SUBLIME, ACID_TRIGGER, acidVuln, capacity, conducts, meltingPoint, poreLimit, porous } from './properties.ts';
import type { World } from './world.ts';

// Additional substances use the same particle storage, heat, air and clock as
// the basic materials. Every contact lookup is bounded by the world edges.
type Rule = (w: World, i: number, t: number, p: number) => void;
const rules: Partial<Record<Material, Rule>> = {};

function find(w: World, i: number, a: number, b = -1) {
  const first = (w.tick + w.shade[i]) & 3;
  for (let n = 0; n < 4; n++) {
    const j = w.neighbour(i, (first + n) & 3);
    if (j >= 0 && (w.kind[j] === a || w.kind[j] === b)) return j;
  }
  return -1;
}

// The first neighbour (same rotating order as find) whose kind is in `kinds`.
function findIn(w: World, i: number, kinds: ReadonlySet<number>) {
  const first = (w.tick + w.shade[i]) & 3;
  for (let n = 0; n < 4; n++) {
    const j = w.neighbour(i, (first + n) & 3);
    if (j >= 0 && kinds.has(w.kind[j])) return j;
  }
  return -1;
}

// ---- Ignition -----------------------------------------------------------
// One rule for every fuel. A flame, plasma, lava or a spark at its side
// always lights it (coal excepted: molten rock smelts it, see coal). Heat alone lights it only with air at its side (an
// empty cell, oxygen or a flame), or past 1200 °C; a fuel that carries its
// own oxidiser (gunpowder, fuse powder, fireworks, magnesium) needs no air.
// Lookup tables, not Sets: every fuel cell asks every tick.
const AIR = Uint8Array.from(materials, (_, k) => FLAME[k] && k !== M.lava || k === M.empty || k === M.oxygen || k === M.liquidOxygen ? 1 : 0);
function touches(w: World, i: number, table: Uint8Array) {
  const W = w.width, kind = w.kind, x = i % W;
  return (i >= W && table[kind[i - W]] === 1) || (x + 1 < W && table[kind[i + 1]] === 1) ||
    (i + W < kind.length && table[kind[i + W]] === 1) || (x > 0 && table[kind[i - 1]] === 1);
}
// Lava lights a fuel only while it is hot. Every melt but lithium is well
// past this anyway; molten lithium at 200 °C is a liquid metal, not magma.
const lights = (w: World, j: number) => FLAME[w.kind[j]] === 1 && (w.kind[j] !== M.lava || w.temp[j] > LAVA_LIGHTS);
function touchesFlame(w: World, i: number) {
  const W = w.width, x = i % W;
  return (i >= W && lights(w, i - W)) || (x + 1 < W && lights(w, i + 1)) ||
    (i + W < w.kind.length && lights(w, i + W)) || (x > 0 && lights(w, i - 1));
}
const aired = (w: World, i: number) => touches(w, i, AIR);
function kindles(w: World, i: number, t: number, ignition: number, ownOxidiser = false) {
  // TPT rolls Flammable (plus a pressure bonus of pv·10) out of 1000 for
  // anything flammable within two cells of a flame; matter TPT never lists as
  // flammable keeps its old touch at one cell. The per-step mask keeps the
  // radius lookup O(1) here.
  if (w.nearFlame[i]) {
    const flam = FLAMMABLE[w.kind[i]];
    if (flam > 0) {
      const p = w.air.pressure[w.air.map[i]];
      if (w.random() * 1000 < flam + p * 10) return true;
    } else if (touchesFlame(w, i)) return true;
  }
  return t > ignition && (ownOxidiser || t > 1200 || aired(w, i));
}

// A fresh pulse can light a fuel at its side: TPT runs the fire rule for a
// spark, Flammable/1000 a frame over its four frames. Insulator is spared,
// as in TPT, and so is coal, which TPT never lists as flammable.
const PULSE_LIGHTS = Float32Array.from(materials, (_, k) =>
  k === M.wood || k === M.oil || k === M.plant || k === M.vine || k === M.sponge ? .08 :
  k === M.deadYeast ? .08 : k === M.yeast ? .06 :
  k === M.sawdust || k === M.dust ? .04 : k === M.meltedWax ? .02 : 0);
export function pulseLights(w: World, i: number) {
  for (let side = 0; side < 4; side++) {
    const j = w.neighbour(i, side);
    if (j < 0) continue;
    const chance = PULSE_LIGHTS[w.kind[j]];
    // A soaked sponge does not burn; every fuel needs air at its side.
    if (!chance || w.kind[j] === M.sponge && w.content[j] || !aired(w, j)) continue;
    if (w.random() < chance) w.ignite(j);
  }
}

function change(w: World, i: number, to: Material) {
  w.changeType(i, to, w.temp[i]);
}

function vent(w: World, i: number, impulse: number) {
  const a = w.air.map[i];
  w.air.push(a, impulse);
}

// TPT's second trigger for a high-pressure change: the Newtonian field's
// magnitude at the cell's block — gravtot = |forceX| + |forceY| in the
// source — over a quarter of the pressure threshold crushes the cell too.
// A strong stabiliser well squeezes matter the way deep pressure does. It
// reads the field only while the Newtonian enable rules; off, the field is
// zero and nothing crushes by gravity alone.
function fieldCrush(w: World, i: number, threshold: number) {
  const a = w.air.map[i];
  return Math.abs(w.gravity.gx[a]) + Math.abs(w.gravity.gy[a]) > threshold / 4;
}

const phase = materials.map(m => m.phase);
/** Water's boiling point under the local pressure (air plus liquid head). */
export const boilingAt = (pressure: number) => 100 + pressure * 1.5;

// A phase change of any non-water substance through World.payLatent. True
// while the debt is charging or once the change happened.
export function phaseChange(
  w: World,
  i: number,
  to: Material,
  threshold: number,
  cost: number,
  sign: 1 | -1,
  impulse = 0,
) {
  const surplus = w.payLatent(i, threshold, cost, sign, capacity[w.kind[i]]);
  if (surplus === LATENT_IDLE) return false;
  if (surplus !== LATENT_CHARGING) {
    w.changeType(i, to, threshold + (sign * surplus) / capacity[to]);
    if (impulse) vent(w, i, impulse);
  }
  return true;
}

// ---- The founding materials -------------------------------------------------

rules[M.water] = (w, i, _t, p) => {
  // Beside brine it freezes only at the brine point, so ice that brine
  // melted does not freeze straight back.
  if (w.waterLatent(i, M.ice, find(w, i, M.brine) >= 0 ? BRINE_FREEZING : 0, WATER_MELT, -1)) return;
  if (w.waterLatent(i, M.steam, boilingAt(p), WATER_BOIL, 1, .6)) return;
  // Running water wears the rock it rubs into sand or gravel (TPT WATR,
  // 1 in 1000 a step while it moves at half a cell a step or more).
  if (Math.abs(w.drift[i]) + Math.abs(w.fall[i]) < .5) return;
  const rock = find(w, i, M.rock);
  if (rock >= 0 && w.random() < 1 / 1000) change(w, rock, w.random() < 1 / 3 ? M.sand : M.gravel);
};
// Salt melts ice or snow at the brine point and goes into it (one grain a
// cell); brine beside it melts it into fresh water, keeping its own salt.
// TPT's ICEI and SNOW turn to brine beside salt or brine; Pyre keeps the
// salt counted.
function saltThaws(w: World, i: number) {
  const salt = find(w, i, M.salt);
  if (salt >= 0 && w.waterLatent(i, M.brine, BRINE_FREEZING, WATER_MELT, 1)) {
    if (w.kind[i] === M.brine) w.set(salt, M.empty);
    return true;
  }
  return find(w, i, M.brine) >= 0 && w.waterLatent(i, M.water, BRINE_FREEZING, WATER_MELT, 1);
}
// Ice made by freeze powder carries the frost on (TPT's freeze water and
// its ice): it keeps cooling, a degree a step down to −200 °C, and now and
// then (1 in 14) freezes the water at its side into frost ice one
// generation weaker, 200 °C colder than the water was, as TPT's FRZW does.
const FROST = 12;
function frost(w: World, i: number) {
  const left = w.content[i];
  if (w.kind[i] !== M.ice || !left) return;
  if (w.temp[i] > -200) w.temp[i] = Math.max(-200, w.temp[i] - 1);
  if (left < 2 || w.random() > 1 / 14) return;
  const j = findIn(w, i, waterLike);
  if (j < 0) return;
  w.waterPhase(j, M.ice, Math.max(-200, w.temp[j] - 200));
  w.content[j] = left - 1;
}
const thaw = (w: World, i: number) => {
  frost(w, i);
  if (saltThaws(w, i)) return;
  w.waterLatent(i, M.water, w.meltProduct[i] === M.brine ? BRINE_FREEZING : 0, WATER_MELT, 1);
};
rules[M.ice] = rules[M.snow] = thaw;
// PT's WTRV rides cool air without flashing back to water: heat only leaves
// through real contact. So the cloud clings until it touches a cold surface
// or droplet, and deep cold finally rains it out. Unlike fire it drives no
// updraft of its own — just buoyancy and the wind. Falling out of the cloud
// pays the vapour back: frost takes the full 18 units of latent heat, a rain
// drop the boiling 12.
rules[M.steam] = (w, i, t, p) => {
  const boiling = boilingAt(p);
  if (t < 0) {
    w.waterLatent(i, M.rime, 0, WATER_SUBLIME, -1, -.6);
  } else if (t < boiling - 6) {
    let rain = t < 45 || w.air.heat[w.air.map[i]] < 10;
    if (!rain) for (let side = 0; side < 4; side++) {
      const j = w.neighbour(i, side);
      if (j >= 0 && w.kind[j] && phase[w.kind[j]] !== 'gas' && w.temp[j] < boiling - 6) { rain = true; break; }
    }
    // Dew point: steam that has cooled to within a hair of sub-boiling air is
    // saturated and rains out on its own, the way TPT's temperature table
    // rains it without asking for a cold neighbour to touch.
    if (!rain && t < boiling - 6 && t - w.air.heat[w.air.map[i]] < 8) rain = true;
    // Rain gives back the pressure the boiling made.
    if (rain) w.waterLatent(i, M.water, boiling, WATER_BOIL, -1, -.6);
  }
};
rules[M.lava] = (w, i, _t, p) => {
  let product = w.meltProduct[i] as Material;
  // Geology after TPT's lava: plain or gravel melt pressed past 8 turns to
  // rock melt; rock melt in a deep vacuum (below −9) to gravel melt; under
  // the heaviest pressure (past 10) rock melt now and then grows an ore,
  // mostly quartz, sometimes gold. (TPT's thresholds 30, −9 and 25 sit on a
  // scale up to 256; Pyre's air stops at 12.)
  const air = w.air.pressure[w.air.map[i]];
  if ((!product || product === M.gravel) && air > 8) product = w.meltProduct[i] = M.rock;
  else if (product === M.rock) {
    if (air < -9) product = w.meltProduct[i] = M.gravel;
    else if (air > 10 && w.random() < 1 / 8000) {
      // TPT's whole ore table under the heaviest pressure: gold and quartz
      // first, then uranium, tungsten and iron where the source splits the
      // band (its titanium path has no Pyre counterpart, and its broken
      // metal does not either). The source's −200 platinum path sits far
      // below Pyre's −12 floor and stays out.
      const ore = w.random();
      product = w.meltProduct[i] =
        ore < 1 / 8 ? M.gold : ore < 2 / 8 ? M.quartz : ore < 3 / 8 ? M.uranium :
        ore < 4 / 8 ? M.tungsten : M.iron;
    }
  }
  // Lava painted on its own sets as gravel, TPT's stone.
  if (phaseChange(w, i, product || M.gravel, meltingPoint(product, p), 6, -1)) return;
  // Molten lithium is past lithium's ignition point: air sets it burning.
  if (product === M.lithium) {
    if (aired(w, i)) w.ignite(i);
    return;
  }
  reactMolten(w, i, product, p);
  if (i >= w.width && !w.kind[i - w.width]) {
    const a = w.air.map[i];
    // Hot rock stirs an updraft only where there is weight to rise against.
    if (!w.weightlessAt(i)) w.air.rise(a, -.035, -2, Infinity);
  }
};
rules[M.battery] = (w, i, t) => {
  if (t >= celsius(2273)) w.changeType(i, M.plasma, t);
};
// Hot wood sealed inside a beam or form, with no air to burn in, pyrolyses
// into charcoal instead.
rules[M.wood] = (w, i, t) => {
  if (kindles(w, i, t, 245)) w.ignite(i);
  else if (t > 380) w.changeType(i, M.coal, t);
};
// Oil boils off into oil vapour past 60 °C (TPT OIL → GAS at 333 K); like
// water, pressure lifts the point, so a sealed pot builds pressure instead.
const oilBoilsAt = (p: number) => 60 + p * 1.5;
rules[M.oil] = (w, i, t, p) => {
  if (kindles(w, i, t, 180)) { w.ignite(i); return; }
  phaseChange(w, i, M.oilVapour, oilBoilsAt(p), 8, 1, .4);
};
// The vapour (TPT GAS, Flammable 600) goes up as one fireball at a flame,
// and by itself past 300 °C with air; cooled below its boiling point or
// pressed past 3 it condenses back into oil.
rules[M.oilVapour] = (w, i, t, p) => {
  if (kindles(w, i, t, 300)) { w.kindle(i, KINDLE_DUST_FLASH); return; }
  // Pressed past 3, or squeezed past a quarter of it in a strong Newtonian
  // field (TPT GAS → OIL, the gravtot path), it condenses back into oil.
  if (p > 3 || fieldCrush(w, i, 3)) { w.changeType(i, M.oil, t); return; }
  phaseChange(w, i, M.oil, oilBoilsAt(p) - 5, 8, -1, -.4);
};
// TPT's diesel: the compression-ignition fuel. A flame barely touches it
// (Flammable 2 — the source's own near-nothing) and it lights twice over by
// itself: past 335 K — 61.85 °C — on its table row, or past the source's pv
// 5, mapped here to 2.5 like the other small triggers. Its Explosive is 0,
// so the fire it becomes carries no charge of pressure behind it.
rules[M.diesel] = (w, i, t) => {
  if (t > celsius(335) || w.air.pressure[w.air.map[i]] > 2.5) w.ignite(i);
};
rules[M.fire] = (w, i, t) => {
  if (t >= FIRE_IONIZATION) {
    w.changeFlamePhase(i, M.plasma);
    return;
  }
  if (t < 145) w.changeType(i, w.meltProduct[i] === M.hydrogen ? M.steam : M.smoke, t);
  else {
    const a = w.air.map[i];
    if (!w.weightlessAt(i)) w.air.rise(a, -.07, -3, Infinity);
  }
};
// Real smoke auto-ignition near 625 °C; a dying flame stays below it.
rules[M.smoke] = (w, i, t) => {
  if (t >= 625) w.changeType(i, M.fire, t);
};
// Salt dissolves into a touching drop; brine freezes, or boils off its water
// and leaves the salt behind.
const salted: Rule = (w, i, t, p) => {
  const type = w.kind[i];
  if (type === M.brine) {
    if (w.waterLatent(i, M.ice, BRINE_FREEZING, WATER_MELT, -1)) return;
    // Brine kills a plant or vine beside it (TPT SLTW kills PLNT, 1 in 40).
    const plant = find(w, i, M.plant, M.vine);
    if (plant >= 0 && w.random() < 1 / 40) change(w, plant, M.wood);
    // The salt slowly wanders into fresh or distilled water beside it (TPT
    // mixes SLTW into DSTW 1 in 2000 a step); the two cells trade places,
    // so no salt is made or lost.
    const fresh = find(w, i, M.water, M.distilled);
    if (fresh >= 0 && w.random() < 1 / 2000) {
      const other = w.kind[fresh] as Material, ti = w.temp[i];
      w.changeType(i, other, ti);
      w.changeType(fresh, M.brine, w.temp[fresh]);
      return;
    }
    // No early boiling gate: ventLatent below is the single threshold, so
    // heat spent charging is never stranded by a cooling tick.
  }
  const W = w.width, x = i % W, y = (i / W) | 0;
  const offsets = [x > 0 ? -1 : 0, x + 1 < W ? 1 : 0, y > 0 ? -W : 0, y + 1 < w.height ? W : 0];
  const first = Math.floor(w.random() * 4);
  let hole = -1;
  for (let n = 0; n < 4; n++) {
    const d = offsets[(first + n) % 4];
    if (!d) continue;
    const j = i + d;
    if (type === M.salt && (w.kind[j] === M.water || w.kind[j] === M.distilled)) {
      w.changeType(j, M.brine, (t + w.temp[j]) / 2);
      w.set(i, M.empty);
      return;
    }
    if (type === M.brine && !w.kind[j]) { hole = j; break; }
  }
  if (type === M.salt) {
    // A grain resting on a sieve is wetted through the open mesh by the
    // water just under it: the salt dissolves, the grain never falls through.
    const mesh = i + W, wet = i + 2 * W;
    if (wet < w.kind.length && w.kind[mesh] === M.grate && (w.kind[wet] === M.water || w.kind[wet] === M.distilled)) {
      w.changeType(wet, M.brine, (t + w.temp[wet]) / 2);
      w.set(i, M.empty);
    }
    return;
  }
  // Boiling deep in the pot: the vapour bubble lifts the brine above it. In
  // a vessel full to the lid there is no room for vapour at all, so the
  // brine presses on the walls instead, which lifts its boiling point.
  // TPT's SLTW boils at 383 K: salt lifts the point about 10 °C over water's.
  const boiling = boilingAt(p) + 9.85;
  const top = hole < 0 ? w.roomAbove(i) : -1;
  if (hole < 0 && top < 0) {
    if (t > boiling) vent(w, i, .05);
    return;
  }
  // The escaping vapour pays its boiling debt out of the cell's own
  // sensible heat; the salt is left behind chilled.
  if (!w.ventLatent(i, boiling, WATER_BOIL)) return;
  if (hole < 0) hole = w.openRoomAbove(i, top);
  w.set(hole, M.steam, t);
  w.meltProduct[hole] = M.distilled; // the salt stays behind: it condenses pure
  w.changeType(i, M.salt, w.temp[i]);
  w.air.push(w.air.map[i], .6);
};
rules[M.salt] = rules[M.brine] = salted;

// ---- Later substances -------------------------------------------------------

// TPT's WAX melts at 46 °C and its melt sets at 45 °C; hot molten wax
// catches from 400 °C.
rules[M.wax] = (w, i) => {
  phaseChange(w, i, M.meltedWax, 46, 20, 1);
};
rules[M.meltedWax] = (w, i, t) => {
  if (kindles(w, i, t, 400)) w.ignite(i);
  else phaseChange(w, i, M.wax, 45, 20, -1);
};
rules[M.sawdust] = (w, i, t) => {
  if (kindles(w, i, t, 210)) w.ignite(i);
};
rules[M.solidNitrogen] = (w, i) => {
  phaseChange(w, i, M.liquidNitrogen, -210, 10, 1);
};
rules[M.liquidNitrogen] = (w, i, t, p) => {
  if (!phaseChange(w, i, M.solidNitrogen, -210, 10, -1)) phaseChange(w, i, M.nitrogen, -196 + p, 38, 1, .35);
};
rules[M.nitrogen] = (w, i, t, p) => {
  phaseChange(w, i, M.liquidNitrogen, -196 + p, 38, -1, -.35);
};
// A flame within two cells: TPT's fire reaches that far for what burns.
// Two cells away it must see through: the cell between is not a solid, so
// a flame outside a one-cell vessel wall does not reach in.
function flameNear(w: World, i: number) {
  const W = w.width, H = w.height, x = i % W, y = (i - x) / W;
  for (let dy = -2; dy <= 2; dy++) {
    if (y + dy < 0 || y + dy >= H) continue;
    for (let dx = -2; dx <= 2; dx++) {
      if (!(dx || dy) || x + dx < 0 || x + dx >= W || !lights(w, i + dy * W + dx)) continue;
      const between = i + Math.trunc(dy / 2) * W + Math.trunc(dx / 2);
      if (between === i || phase[w.kind[between]] !== 'solid') return true;
    }
  }
  return false;
}
rules[M.liquidOxygen] = (w, i, t, p) => {
  // TPT's LO2 (Flammable 5000) goes up when a flame comes within two cells,
  // instead of waiting to boil, so a sloshing pool still burns as one front.
  if (flameNear(w, i)) { w.ignite(i); return; }
  phaseChange(w, i, M.oxygen, -183 + p, 35, 1, 0.35);
};
rules[M.oxygen] = (w, i, t, p) => {
  if (phaseChange(w, i, M.liquidOxygen, -183 + p, 35, -1, -.35)) return;
  const flame = find(w, i, M.fire);
  if (flame >= 0) {
    w.life[flame] = Math.min(200, w.life[flame] + 8);
    w.ignite(i);
  }
};
rules[M.dryIce] = (w, i, t, p) => {
  phaseChange(w, i, M.co2, -78.5 + p, 52, 1, 0.45);
};
rules[M.co2] = (w, i, t, p) => {
  if (phaseChange(w, i, M.dryIce, -78.5 + p, 52, -1, -.45)) return;
  const fire = find(w, i, M.fire);
  if (fire >= 0) {
    w.changeType(fire, M.smoke, Math.min(90, w.temp[fire]));
    return;
  }
  if (t > 65 || w.random() >= (p > 0.4 ? 0.42 : 0.055)) return;
  const water = find(w, i, M.water, M.distilled);
  if (water >= 0) {
    w.changeType(water, M.soda, (w.temp[water] * capacity[M.water] + t) / (capacity[M.water] + 1));
    w.set(i, M.empty);
    vent(w, i, -.22); // what the soda gives back when it degasses
  }
};
const POWDER = Uint8Array.from(materials, m => m.phase === 'powder' ? 1 : 0);
rules[M.soda] = (w, i, t, p) => {
  if (w.waterLatent(i, M.ice, 0, WATER_MELT, -1)) return;
  // It boils like water (TPT CBNW → WTRV), even where it cannot degas.
  if (w.waterLatent(i, M.steam, boilingAt(p), WATER_BOIL, 1, .6)) return;
  // A grain at its side (TPT: any powder, 1 in 83 a step) starts a fizz
  // that runs on through the touching soda like a Mentos geyser: each cell
  // counts down a few steps, then gives up its CO₂.
  let fizz = w.content[i];
  if (!fizz && touches(w, i, POWDER) && w.random() < 1 / 83) fizz = w.content[i] = 1 + Math.floor(w.random() * 24);
  if (fizz) {
    for (let side = 0; side < 4; side++) {
      const j = w.neighbour(i, side);
      if (j >= 0 && w.kind[j] === M.soda && !w.content[j]) w.content[j] = Math.min(255, fizz + 1);
    }
    if (--w.content[i]) return;
    if (w.random() < .25) return; // a quarter of the cells keep their gas
  } else if (p > 2 || (t < 65 && p > -0.35 && w.random() > 0.001)) return;
  let j = find(w, i, M.empty);
  if (j < 0) {
    // A bubble deep in the glass lifts the water above it.
    const top = w.roomAbove(i);
    if (top >= 0) j = w.openRoomAbove(i, top);
  }
  if (j >= 0) {
    w.set(j, M.co2, t);
    w.changeType(i, M.water, t);
    vent(w, i, 0.22);
  }
};
rules[M.distilled] = (w, i, _t, p) => {
  if (w.waterLatent(i, M.ice, find(w, i, M.brine) >= 0 ? BRINE_FREEZING : 0, WATER_MELT, -1)) return;
  if (w.waterLatent(i, M.steam, boilingAt(p), WATER_BOIL, 1, 0.6)) return;
  // Tap water beside it spoils it (TPT: DSTW + WATR → WATR, 1 in 100).
  if (find(w, i, M.water) >= 0 && w.random() < 1 / 100) change(w, i, M.water);
};
rules[M.clay] = (w, i, t, p) => {
  const j = find(w, i, M.water, M.distilled);
  if (j >= 0) {
    w.changeType(i, p > 0.65 ? M.pressedPaste : M.paste, (t + w.temp[j] * 2.4) / 3.4);
    w.set(j, M.empty);
  }
};
const paste: Rule = (w, i, t, p) => {
  if (t > 470) {
    let j = find(w, i, M.empty);
    if (j < 0) {
      const top = w.roomAbove(i);
      if (top >= 0) j = w.openRoomAbove(i, top);
    }
    // The driven-off water pays its 12-unit boiling debt from the kiln heat.
    // Inside a fired crust there is no cell for it, but brick is porous: the
    // vapour seeps out as pressure and the core still fires.
    if (j >= 0) w.set(j, M.steam, t - 35);
    w.changeType(i, M.brick, t - (35 + WATER_BOIL));
    vent(w, i, j >= 0 ? 0.35 : 0.6);
  } else if (w.kind[i] === M.paste && p > 0.65) change(w, i, M.pressedPaste);
  else if (w.kind[i] === M.pressedPaste && p < 0.32) change(w, i, M.paste);
};
rules[M.paste] = rules[M.pressedPaste] = paste;
rules[M.brick] = (w, i, t, p) => {
  // TPT BRCK → STNE: crushed past 4.5 pressure, or past a quarter of it in a
  // strong Newtonian field (the gravtot path).
  if (p > 4.5 || fieldCrush(w, i, 4.5)) change(w, i, M.gravel);
};
rules[M.ceramic] = (w, i, t, p) => {
  if (p < -3.2) change(w, i, M.clay);
};

function addWater(w: World, i: number, amount: number, temperature: number) {
  const current = w.capacityAt(i),
    incoming = amount * capacity[M.water];
  w.temp[i] += (temperature - w.temp[i]) * (incoming / (current + incoming));
  w.content[i] += amount;
}

const absorb: Rule = (w, i, t, p) => {
  const stored = w.content[i],
    limit = poreLimit(w.kind[i]);
  // A dry sponge or humus catches from a flame at its side at any heat.
  if (!stored && w.kind[i] !== M.gel && kindles(w, i, t, w.kind[i] === M.sponge ? 265 : 320)) {
    w.ignite(i);
    return;
  }
  // TPT's sponge drinks only while |pv| stays under 3 and the heat under
  // 374 K; past either it gives back what it holds.
  if (t > 101 || Math.abs(p) > 3) {
    if (stored) {
      let hole = find(w, i, M.empty);
      if (hole < 0) {
        const top = w.roomAbove(i);
        if (top >= 0) hole = w.openRoomAbove(i, top);
        // Packed in all round: the vapour can only press on its prison.
        else if (t > boilingAt(p)) vent(w, i, .05);
      }
      if (hole >= 0) {
        const vapour = t > 101;
        w.content[i]--;
        if (vapour) {
          // The escaping vapour pays its 12-unit boiling debt off the sponge.
          w.temp[i] -= WATER_BOIL / w.capacityAt(i);
          vent(w, i, .6);
        }
        w.set(hole, vapour ? M.steam : M.water, t);
      }
    }
    return;
  }
  const first = (w.tick + w.shade[i]) & 3;
  for (let n = 0; n < 4; n++) {
    const j = w.neighbour(i, (first + n) & 3);
    if (j < 0) continue;
    const k = w.kind[j];
    if (porous(k)) {
      const amount = Math.floor((stored - w.content[j]) / 2);
      const flow = Math.min(amount, poreLimit(k) - w.content[j]);
      if (flow > 0) {
        w.content[i] -= flow;
        addWater(w, j, flow, t);
        return;
      }
    } else if (stored < limit) {
      let residue: Material;
      switch (k) {
        case M.water:
        case M.distilled:
          residue = M.empty;
          break;
        case M.brine:
          residue = M.salt;
          break;
        case M.soda:
          residue = M.co2;
          break;
        case M.paste:
          residue = M.clay;
          break;
        default:
          continue;
      }
      addWater(w, i, 1, w.temp[j]);
      change(w, j, residue);
      return;
    }
  }
};
rules[M.sponge] = absorb;
// TPT's gel is sticky: its velocity pulls toward the neighbours' gel, scaled
// by how dry the gel still is (TPT scales by 1 - tmp/100 over a saturation of
// 100 and damps liquids by a tenth). Pyre's saturation is the pore count, so
// the same shape reads the content against the gel's pore limit.
function stick(w: World, i: number) {
  const k = .1 * (1 - w.content[i] / poreLimit(M.gel));
  if (k <= 0) return;
  for (let side = 0; side < 4; side++) {
    const j = w.neighbour(i, side);
    if (j < 0 || w.kind[j] !== M.gel) continue;
    w.drift[i] += (w.drift[j] - w.drift[i]) * k;
    w.fall[i] += (w.fall[j] - w.fall[i]) * k;
  }
}
rules[M.gel] = (w, i, t, p) => { absorb(w, i, t, p); stick(w, i); };
// Damp humus besides drinks like a sponge, and freezes: the frost presses an
// ice crystal out of the pores and pays back a little latent heat. Thawed,
// the soil simply drinks the melt back. Dry humus over 320 °C smoulders away
// in the absorb branch above; roasted past 983 °C it fuses into gravel.
rules[M.soil] = (w, i, t, p) => {
  absorb(w, i, t, p);
  if (w.temp[i] < -1 && w.kind[i] === M.soil && w.content[i]) {
    const hole = find(w, i, M.empty);
    if (hole >= 0) {
      w.content[i]--;
      w.temp[i] += WATER_MELT / w.capacityAt(i);
      w.set(hole, M.ice, w.temp[i]);
    }
  }
};

rules[M.fog] = (w, i, t) => {
  if (t >= 100) {
    w.waterPhase(i, M.steam);
    return;
  }
  if (w.life[i]) return;
  for (let side = 0; side < 4; side++) {
    const j = w.neighbour(i, side);
    if (j >= 0 && materials[w.kind[j]].phase === 'solid' && w.temp[j] < -2 && w.random() < 0.28) {
      // Deposition hands the full 18 units of vapour heat back as it frost forms.
      w.waterLatent(i, M.rime, 0, WATER_SUBLIME, -1);
      return;
    }
  }
};
rules[M.rime] = (w, i) => {
  // Hoarfrost melts like ice, paying the melting debt.
  if (w.waterLatent(i, M.water, 0, WATER_MELT, 1)) return;
  for (let side = 0; side < 4; side++) {
    const j = w.neighbour(i, side);
    if (j < 0) continue;
    if (w.chargeUntil[j] > w.tick + 11) {
      w.disperseRime(i);
      return;
    }
    if (w.kind[j] === M.fog && w.life[j] > 0) {
      w.disperseRime(i, w.life[j]);
      return;
    }
  }
};
// White-hot tungsten (past 2400 K) beside oxygen flash-melts, as TPT's TUNG.
const tungsten: Rule = (w, i, t) => {
  if (t <= celsius(2400) || find(w, i, M.oxygen) < 0) return;
  w.changeType(i, M.lava, meltingPoint(M.tungsten, 0) + 200 + w.random() * 600);
  w.meltProduct[i] = M.tungsten;
  vent(w, i, .6);
};
rules[M.tungsten] = rules[M.tungstenGrit] = tungsten;
// Iron rusts as TPT's IRON does: at once in liquid oxygen, fast beside salt
// or brine, sooner in oxygen (1 in 250 a frame) than in water (1 in 1200).
// Fresh rust carries a strength (TPT BMTL's tmp, 20–29) in content.
function corrode(w: World, i: number, strength: number) {
  change(w, i, M.rust);
  w.content[i] = strength;
}
rules[M.iron] = (w, i) => {
  if (find(w, i, M.liquidOxygen) >= 0) { corrode(w, i, 20 + Math.floor(w.random() * 10)); return; }
  const chance = find(w, i, M.brine, M.salt) >= 0 ? .032 : find(w, i, M.oxygen) >= 0 ? .006 : find(w, i, M.water) >= 0 ? .002 : 0;
  if (chance && w.random() < chance) corrode(w, i, 20 + Math.floor(w.random() * 10));
};
// While its strength lasts, fresh rust creeps into the iron it touches,
// each cell weaker than the last; spent rust (strength 1) slowly crumbles
// into filings (TPT BMTL: 1 in 100 for each of 8 neighbours a frame, then
// 1 in 1000 a frame).
// Painted rust (strength 0) does neither.
rules[M.rust] = (w, i, t, p) => {
  if (find(w, i, M.gold) >= 0) { change(w, i, M.iron); return; }
  if (p > 1.6) { change(w, i, M.filings); return; }
  const strength = w.content[i];
  if (strength > 1) {
    w.content[i] = strength - 1;
    for (let side = 0; side < 4; side++) {
      const j = w.neighbour(i, side);
      if (j >= 0 && w.kind[j] === M.iron && w.random() < 1 / 30)
        corrode(w, j, strength <= 7 ? 1 : strength - Math.floor(w.random() * 5));
    }
  } else if (strength === 1 && w.random() < 1 / 700) change(w, i, M.filings);
};
const crystal: Rule = (w, i, t) => {
  if (!w.content[i]) {
    const feed = find(w, i, M.brine);
    if (feed < 0 || w.random() > 0.12) return;
    change(w, feed, M.water);
    w.content[i] = 1;
  }
  let tip = find(w, i, M.empty);
  if (tip < 0) {
    // Under brine the crystal grows upwards, lifting the liquid over it.
    const top = w.roomAbove(i);
    if (top >= 0) tip = w.openRoomAbove(i, top);
  }
  if (tip >= 0) {
    w.content[i]--;
    w.set(tip, M.quartz, t, w.shade[i]);
    if (w.kind[i] === M.quartzDust) change(w, i, M.quartz);
  }
};
rules[M.quartz] = rules[M.quartzDust] = crystal;
// Like PT's SEED, the grain demands its bed under its feet — sand, sponge or
// humus — and open air overhead for the sprout. A sponge or soil bed holding
// stored water (content > 0) sprouts the seed without a free droplet nearby.
// A seed after TPT's SEED: it drinks the water around it (distilled only a
// little, brine costs it water and leaves the salt, a damp bed gives up its
// pores), stored in content. With more than three drinks, its bed of sand,
// sponge or soil under it and air over it, it waits 120 calm steps (latent
// counts them; drinking restarts the wait) and sprouts into a growing tree.
rules[M.seed] = (w, i, t) => {
  if (kindles(w, i, t, 245)) {
    w.ignite(i);
    return;
  }
  if (t < 5 || t > 70) { w.content[i] = 0; w.latent[i] = 0; return; }
  const W = w.width, H = w.height, x = i % W, y = (i - x) / W;
  let water = w.content[i];
  for (let dy = -1; dy <= 1; dy++) {
    if (y + dy < 0 || y + dy >= H) continue;
    for (let dx = -1; dx <= 1; dx++) {
      if (!(dx || dy) || x + dx < 0 || x + dx >= W) continue;
      const j = i + dy * W + dx, k = w.kind[j];
      if (k === M.water && water < 31 || k === M.distilled && water < 3) { w.set(j, M.empty); water++; w.latent[i] = 0; }
      else if (k === M.brine && water > 0) { change(w, j, M.salt); water--; w.latent[i] = 0; }
      else if ((k === M.sponge || k === M.soil) && w.content[j] > 0 && water < 15) { w.content[j]--; water++; w.latent[i] = 0; }
    }
  }
  w.content[i] = water;
  const bed = y + 1 < H ? w.kind[i + W] : 0;
  if (water > 3 && (bed === M.sand || bed === M.sponge || bed === M.soil) && y > 0 && !w.kind[i - W]) {
    if (++w.latent[i] > 120) {
      w.changeType(i, M.plant, t);
      sprout(w, i, 0, water, 2 + (water >> 1));
    }
  } else w.latent[i] = 0;
};

// A growing tree after TPT's PLNT tree code. A growing tip is a plant cell
// with meltProduct = its direction + 1 (TPT's dir3x3: 0 up, then counter-
// clockwise), latent = its budget and content = the cells left in its
// segment. Now and then it steps forward and leaves wood behind; at the end
// of a segment it forks at ±45° (and sometimes straight on) with two thirds
// of its budget, half that for a branch pointing down; a spent or blocked
// tip leafs out into a crown. Tree leaves (meltProduct TREE_LEAF) drink from
// the tree and never wither.
const TREE_DX = [0, -1, -1, -1, 0, 1, 1, 1], TREE_DY = [-1, -1, 0, 1, 1, 1, 0, -1];
const TREE_LEAF = 9;
function treeStep(w: World, i: number, d: number) {
  const W = w.width, x = i % W + TREE_DX[d], y = ((i / W) | 0) + TREE_DY[d];
  return x < 0 || y < 0 || x >= W || y >= w.height ? -1 : y * W + x;
}
function sprout(w: World, j: number, dir: number, budget: number, segment: number) {
  w.meltProduct[j] = dir + 1;
  w.latent[j] = budget;
  w.content[j] = Math.min(255, segment);
}
function leafOut(w: World, i: number) {
  w.meltProduct[i] = TREE_LEAF;
  w.latent[i] = 0;
  w.content[i] = 0;
  for (let d = 0; d < 8; d++) {
    const j = treeStep(w, i, d);
    if (j < 0 || w.kind[j] || w.random() > .55) continue;
    w.set(j, M.plant, w.temp[i]);
    w.meltProduct[j] = TREE_LEAF;
  }
}
function growTree(w: World, i: number, t: number, dir: number) {
  if (t > 100 || t < -50) { w.meltProduct[i] = TREE_LEAF; return; }
  if (t < 5 || t > 70 || w.random() > .1) return;
  const budget = w.latent[i], segment = w.content[i];
  if (segment > 0) {
    const f = treeStep(w, i, dir);
    if (f < 0 || w.kind[f]) { leafOut(w, i); return; }
    w.set(f, M.plant, t);
    sprout(w, f, dir, budget, segment - 1);
    w.changeType(i, M.wood, t);
    return;
  }
  if (budget < 3) { leafOut(w, i); return; }
  const next = Math.floor(budget * 2 / 3);
  let grown = 0;
  for (const turn of [1, 7, 0]) {
    if (turn === 0 && w.random() < .5) continue;
    const d = (dir + turn) & 7;
    const f = treeStep(w, i, d);
    if (f < 0 || w.kind[f]) continue;
    const b = d >= 3 && d <= 5 ? next >> 1 : next;
    w.set(f, M.plant, t);
    sprout(w, f, d, b, Math.max(1, Math.round(b * (d & 1 ? .35 : .5))));
    grown++;
  }
  if (grown) w.changeType(i, M.wood, t);
  else leafOut(w, i);
}

// A plant cut off from water and CO₂ dries out in about six seconds of
// sandbox time: content counts the thirsty ticks and the parched stem
// lignifies into wood — which is also how a trimmed hedge turns into fuel.
rules[M.plant] = (w, i, t) => {
  if (kindles(w, i, t, 245)) {
    w.ignite(i);
    return;
  }
  const tree = w.meltProduct[i];
  if (tree >= 1 && tree <= 8) { growTree(w, i, t, tree - 1); return; }
  if (t < 5 || t > 55) return;
  const gas = find(w, i, M.co2, M.smoke);
  const water = find(w, i, M.water, M.distilled);
  if (gas < 0 && water < 0) {
    // A tree's leaves drink from the tree.
    if (tree === TREE_LEAF) return;
    // Plants pass water on: a plant's thirst is at most one more than its
    // best-watered neighbour's, so a chain rooted in water lives on.
    let thirst = w.content[i];
    for (let side = 0; side < 4; side++) {
      const j = w.neighbour(i, side);
      if (j >= 0 && w.kind[j] === M.plant) thirst = Math.min(thirst, w.content[j]);
    }
    if (thirst >= 240) change(w, i, M.wood);
    else w.content[i] = thirst + 1;
    return;
  }
  w.content[i] = 0;
  if (w.random() > 0.055) return;
  if (gas >= 0) change(w, gas, M.oxygen);
  else change(w, water, M.plant);
};
// Vine climbs its wooden trellis one cell at a time (PT's VINE) and drinks
// water the way a plant does; like a plant it trades CO₂ for oxygen.
rules[M.vine] = (w, i, t) => {
  if (kindles(w, i, t, 245)) {
    w.ignite(i);
    return;
  }
  if (t < 5 || t > 55 || w.random() > 0.055) return;
  const gas = find(w, i, M.co2, M.smoke);
  if (gas >= 0) {
    change(w, gas, M.oxygen);
    return;
  }
  const water = find(w, i, M.water, M.distilled);
  if (water >= 0) {
    change(w, water, M.vine);
    return;
  }
  // It climbs into an open cell with wood anywhere around it, diagonals
  // included, so it follows a dotted or slanted trellis.
  const W = w.width, H = w.height;
  for (let side = 0; side < 4; side++) {
    const cell = w.neighbour(i, side);
    if (cell < 0 || w.kind[cell]) continue;
    const cx = cell % W, cy = (cell - cx) / W;
    for (let dy = -1; dy <= 1; dy++) {
      if (cy + dy < 0 || cy + dy >= H) continue;
      for (let dx = -1; dx <= 1; dx++) {
        if ((dx || dy) && cx + dx >= 0 && cx + dx < W && w.kind[cell + dy * W + dx] === M.wood) {
          change(w, cell, M.vine);
          return;
        }
      }
    }
  }
};
// Compost: ash or dead yeast settling onto wet sand turns into humus.
const toSoil = (w: World, i: number, t: number) => {
  if (t < 5 || t > 55 || w.random() > 0.02) return;
  if (find(w, i, M.sand) < 0) return;
  if (find(w, i, M.water, M.distilled) < 0) return;
  change(w, i, M.soil);
};
rules[M.ash] = toSoil;
// Dead yeast (TPT DYST) burns at a flame and bakes into dust above 200 °C.
rules[M.deadYeast] = (w, i, t) => {
  if (t > 200) { change(w, i, M.dust); return; }
  if (touchesFlame(w, i)) { w.ignite(i); return; }
  toSoil(w, i, t);
};
// Insulator (TPT INSL, Flammable 7) burns, but slowly: a flame at its side
// takes about a hundred steps to catch it.
rules[M.insulator] = (w, i) => {
  if (touchesFlame(w, i) && aired(w, i) && w.random() < .01) w.ignite(i);
};

// Plasma does not fall back into fire as it cools: with no fuel behind it,
// it fades at the end of its life (noble-gas plasma back into the gas).
// Its pressure comes from the heat it gives the air (PV), like a flame's.
rules[M.plasma] = () => {};

rules[M.platinum] = (w, i, t) => {
  // Catalysis after TPT's PTNM. Unpowered, it joins hydrogen and oxygen at
  // its sides into distilled water.
  if (w.chargeUntil[i] <= w.tick) {
    const h = find(w, i, M.hydrogen), o = h >= 0 ? find(w, i, M.oxygen) : -1;
    if (o >= 0) {
      w.changeType(h, M.distilled, w.temp[h] + 5);
      w.changeType(o, M.distilled, w.temp[o] + 5);
      vent(w, i, -.3); // two cells of gas gone, what electrolysis gave
      return;
    }
  }
  // Steam and crushed coal at its sides, both past 200 °C and pressed past
  // 7, give oil.
  const steam = find(w, i, M.steam), coal = steam >= 0 ? find(w, i, M.crushedCoal) : -1;
  if (coal >= 0 && w.temp[steam] > 200 && w.temp[coal] > 200 && w.air.pressure[w.air.map[coal]] > 7) {
    change(w, coal, M.oil);
    w.set(steam, M.empty);
    return;
  }
  const smoke = find(w, i, M.smoke);
  if (smoke < 0) return;
  const activity = Math.min(1, (t + 273.15) / 1773.15);
  if (w.random() < activity * activity) change(w, smoke, M.co2);
};

// H2 + oxidiser: the Knallgas reaction consumes the oxygen and leaves
// superheated steam behind. Without an oxidiser the hydrogen just burns.
export function burnHydrogen(w: World, i: number) {
  const oxidiser = find(w, i, M.oxygen, M.liquidOxygen);
  if (oxidiser >= 0) {
    w.set(oxidiser, M.empty);
    w.changeType(i, M.steam, Math.max(w.temp[i], 1450));
    vent(w, i, 3.2);
    // The bang heats the hydrogen around it past its ignition point, so a
    // mixture goes up as one chain instead of a single popping cell.
    for (let side = 0; side < 4; side++) {
      const j = w.neighbour(i, side);
      if (j >= 0 && w.kind[j] === M.hydrogen && w.temp[j] < 600) w.temp[j] = 600;
    }
  } else {
    w.changeType(i, M.fire, Math.max(w.temp[i], 1100));
    w.meltProduct[i] = M.hydrogen; // the flame dies into water vapour
    vent(w, i, 1.4);
  }
}
rules[M.hydrogen] = (w, i, t) => {
  // Fusion after TPT's H2: past 2000 °C under heavy pressure (past 8, of
  // Pyre's 12; TPT asks 50 of 256) it fuses into noble gas with a flash of
  // heat and a bang.
  // While those hold it only waits to fuse; it does not burn instead.
  if (t > 2000 && w.air.pressure[w.air.map[i]] > 8) {
    if (w.random() < .3) {
      w.changeType(i, M.nobleGas, t + 750 + w.random() * 500);
      vent(w, i, 4);
    }
    return;
  }
  if (kindles(w, i, t, 560)) w.kindle(i, KINDLE_HYDROGEN);
};

// Deflagration: mostly flash fire, a quarter hot smoke, plus a sharp pulse
// that hurls the neighbouring grains along ballistic arcs.
export function deflagrate(w: World, i: number) {
  // The smoke is born below its own re-ignition point, or it would flash
  // straight back into fire on the next step.
  const flame = w.random() < 0.75;
  w.changeType(i, flame ? M.fire : M.smoke, flame ? Math.max(w.temp[i], 1250) : 400);
  vent(w, i, 2.6);
}
rules[M.gunpowder] = (w, i, t) => {
  if (kindles(w, i, t, 320, true)) w.kindle(i, KINDLE_DEFLAGRATE);
};

/**
 * A queued ignition coming due at the end of the step (World.kindle). An
 * explosive runs ahead of ordinary fire: its front reaches touching charge
 * up to three cells further within the same step, so a heap of gunpowder,
 * a knallgas mixture or a dust cloud goes off as one blast. The low four
 * bits are the action, the rest how far the front has come.
 */
export function kindleNow(w: World, i: number, code: number) {
  const action = code & 15, hops = code >> 4;
  const fuel = w.kind[i];
  if (action === KINDLE_DEFLAGRATE) deflagrate(w, i);
  else if (action === KINDLE_HYDROGEN) burnHydrogen(w, i);
  else if (action === KINDLE_DUST_FLASH) {
    w.changeType(i, M.fire, Math.max(w.temp[i], 1250));
    vent(w, i, 1.2);
  } else { w.flameUp(i); return; }
  if (hops >= 3) return;
  for (let side = 0; side < 4; side++) {
    const j = w.neighbour(i, side);
    if (j >= 0 && w.kind[j] === fuel) w.chainKindle(j, action | ((hops + 1) << 4));
  }
}

// Aluminothermy carries its own oxygen, so it runs even fully submerged:
// the cell becomes molten iron and scatters sparks and heat outward.
rules[M.thermite] = (w, i, t) => {
  const plasma = find(w, i, M.plasma);
  const lava = find(w, i, M.lava);
  if (t <= 850 && plasma < 0 && !(lava >= 0 && w.temp[lava] > 900)) return;
  w.changeType(i, M.lava, Math.max(t, 2450));
  w.meltProduct[i] = M.iron;
  vent(w, i, 0.8);
  for (let side = 0; side < 4; side++) {
    const j = w.neighbour(i, side);
    if (j < 0) continue;
    if (w.kind[j]) {
      // Walls and instrument shells take no heat from the burn.
      if (!heatInert[w.kind[j]]) w.temp[j] = clampTemperature(w.temp[j] + 340);
      continue;
    }
    // A ballistic spark into the empty neighbour.
    w.set(j, M.fire, Math.max(w.temp[j], 1800));
    w.fall[j] -= 2.4;
    w.drift[j] += w.random() * 3.2 - 1.6;
  }
};

// Coal (TPT COAL/BCOL) starts glowing from a flame, plasma or spark, or from
// heat past 700 °C where air reaches it. Molten rock and iron do not light
// it: they smelt it (reactMolten). A glowing lump throws fire into a random
// neighbour, diagonals included, nearly every step until the glow runs out.
const CARBON_FLAME = Uint8Array.from(materials, (_, k) => k === M.fire || k === M.plasma || k === M.spark ? 1 : 0);
const coal: Rule = (w, i, t, p) => {
  if (w.kind[i] === M.coal) {
    if (!w.content[i] && p > 4.3) w.content[i] = 40;
    if (w.content[i] && --w.content[i] === 0) {
      const remaining = w.life[i];
      change(w, i, M.crushedCoal);
      w.life[i] = remaining;
    }
  }
  if (!w.life[i]) {
    // TPT's COAL reads pv: past 4.3 the pressure suppresses the burn, so a
    // coal bed under a heavy head of air sits out the flame.
    if (p <= 4.3 && (touches(w, i, CARBON_FLAME) || t > 700 && aired(w, i))) w.life[i] = 99;
    return;
  }
  const W = w.width, x = i % W, y = (i - x) / W;
  const dx = Math.floor(w.random() * 3) - 1, dy = Math.floor(w.random() * 3) - 1;
  if (!(dx || dy) || x + dx < 0 || x + dx >= W || y + dy < 0 || y + dy >= w.height) return;
  const gap = i + dy * W + dx;
  if (!w.kind[gap]) w.set(gap, M.fire, Math.max(t, materials[M.fire].temperature));
};
rules[M.coal] = rules[M.crushedCoal] = coal;

// ---- Powders after The Powder Toy (DUST, CNCT, LITH, ANAR, URAN, FSEP,
// FIRW, YEST, FRZZ) plus magnesium and ash, built on Pyre's own mechanisms.
function openSides(w: World, i: number) {
  let open = 0;
  for (let side = 0; side < 4; side++) {
    const j = w.neighbour(i, side);
    if (j >= 0 && !w.kind[j]) open++;
  }
  return open;
}

// Dust: a grain in a cloud (three open sides) flashes like gunpowder, only
// softer; dust lying in a heap just burns.
rules[M.dust] = (w, i, t) => {
  if (!kindles(w, i, t, 180)) return;
  if (openSides(w, i) >= 3) w.kindle(i, KINDLE_DUST_FLASH);
  else w.ignite(i);
};
// Cement takes up a neighbouring drop of water and sets about 5 s later (the
// life clock runs in World.age and turns it into concrete).
rules[M.cement] = (w, i) => {
  if (w.life[i]) return;
  const water = find(w, i, M.water, M.distilled);
  if (water < 0) return;
  w.set(water, M.empty);
  w.content[i] = 1;
  w.life[i] = 200;
};
// Lithium splits the water beside it into hydrogen and heats up; past 180 °C
// it catches fire, and the fresh hydrogen goes up with it.
const wet = (w: World, i: number) => {
  for (let side = 0; side < 4; side++) {
    const j = w.neighbour(i, side);
    if (j >= 0 && waterLike.has(w.kind[j])) return true;
  }
  return false;
};
rules[M.lithium] = (w, i, t, p) => {
  // Hot lithium takes its oxygen from the water it splits, as in TPT.
  if (kindles(w, i, t, 180, wet(w, i))) { w.ignite(i); return; }
  // Dry and sealed away from air it melts instead (TPT LITH → LAVA at
  // 180.5 °C).
  if (phaseChange(w, i, M.lava, meltingPoint(M.lithium, p), 6, 1)) {
    if (w.kind[i] === M.lava) w.meltProduct[i] = M.lithium;
    return;
  }
  // Like TPT's LITH it works on every drop at its sides at once; each one
  // it splits warms it, so it fizzes a few times, faster than the water can
  // cool it, before the heat that builds up sets it alight. Ten drops coat
  // the lump in hydroxide and it stops reacting (TPT's hydrogenation factor).
  let split = false;
  for (let side = 0; side < 4 && w.content[i] < 10; side++) {
    const j = w.neighbour(i, side);
    if (j < 0 || !waterLike.has(w.kind[j]) || w.random() > .5) continue;
    w.changeType(j, M.hydrogen, Math.max(w.temp[j], 60));
    w.content[i]++;
    w.temp[i] = clampTemperature(w.temp[i] + 60);
    vent(w, i, .4);
    split = true;
  }
  // Heated by the splitting itself past 440 K, it lights on the spot, as
  // TPT's LITH does.
  if (split && w.temp[i] > celsius(440)) w.ignite(i);
};
// Magnesium: once lit it burns in place at about 2800 °C for 4 s, throwing
// white light in three directions and lighting what is next to it; water
// does not put it out but turns to hydrogen. It leaves ash.
const RAYS: [number, number][] = [[1, 0], [1, -1], [0, -1], [-1, -1], [-1, 0], [-1, 1], [0, 1], [1, 1]];
rules[M.magnesium] = (w, i, t) => {
  if (!w.content[i]) {
    if (!kindles(w, i, t, 650, true)) return;
    w.content[i] = 1;
    w.life[i] = 160;
  }
  w.temp[i] = Math.max(t, 2800);
  if (w.tick % 4 === 0) {
    const x = i % w.width, y = (i - x) / w.width;
    for (let n = 0; n < 3; n++) {
      const [dx, dy] = RAYS[Math.floor(w.random() * RAYS.length)];
      // Rays start just outside the opaque metal, like the lamp's, or they
      // would die in the cell that throws them.
      w.light.emit(x + .5 + dx * .501, y + .5 + dy * .501, dx, dy, 7);
    }
  }
  const water = find(w, i, M.water, M.distilled);
  if (water >= 0 && w.random() < .3) w.changeType(water, M.hydrogen, 400);
  const gap = find(w, i, M.empty);
  if (gap >= 0 && w.random() < .15) w.set(gap, M.fire, 1800);
};
// Antipowder: a flame next to it cools it by 200 °C and dies down to smoke.
rules[M.antiPowder] = (w, i, t) => {
  const fire = find(w, i, M.fire);
  if (fire < 0) return;
  w.temp[i] = clampTemperature(t - 200);
  w.changeType(fire, M.smoke, Math.min(w.temp[fire], 200));
};
// Uranium warms in proportion to the positive air pressure on its block.
rules[M.uranium] = (w, i, t) => {
  const p = w.air.pressure[w.air.map[i]];
  if (p > 0) w.temp[i] = clampTemperature(t + p * 1.5);
};
// Fuse powder smoulders for 12 steps (World.age passes it on, then flares up).
rules[M.fusePowder] = (w, i, t) => {
  if (!w.life[i] && kindles(w, i, t, 300, true)) w.lightFuse(i);
};
// A lit firework shoots up for 20 steps, then World.age bursts it.
rules[M.firework] = (w, i, t) => {
  if (w.content[i] || !kindles(w, i, t, 400, true)) return;
  w.content[i] = 1;
  w.life[i] = 20;
  w.fall[i] = -5;
  w.drift[i] = w.random() - .5;
};
// A spark is a flying ember (TPT EMBR): it lights a fuel it touches like any
// flame, and goes out a step after it hits anything that is not a gas, so
// every neighbour still sees it once.
const settles = Uint8Array.from(materials, (m, k) => k && k !== M.spark && m.phase !== 'gas' ? 1 : 0);
rules[M.spark] = (w, i) => {
  if (w.life[i] <= 1) return;
  const W = w.width, x = i % W, y = (i - x) / W, H = w.height;
  for (let dy = -1; dy <= 1; dy++) {
    if (y + dy < 0 || y + dy >= H) continue;
    for (let dx = -1; dx <= 1; dx++) {
      if ((dx || dy) && x + dx >= 0 && x + dx < W && settles[w.kind[i + dy * W + dx]]) { w.life[i] = 1; return; }
    }
  }
};
// Yeast grows into neighbouring water between 30 and 45 °C and dies above 60.
rules[M.yeast] = (w, i, t) => {
  // TPT's YEST burns at a flame and dies beside dead yeast (1 in 6 a step).
  if (touchesFlame(w, i)) { w.ignite(i); return; }
  if (t > 60 || find(w, i, M.deadYeast) >= 0 && w.random() < 1 / 6) { change(w, i, M.deadYeast); return; }
  if (t < 30 || t > 45 || w.random() > .01) return;
  const water = find(w, i, M.water, M.distilled);
  if (water >= 0) w.changeType(water, M.yeast, w.temp[water]);
};
// Freezing powder turns neighbouring water or brine into −40 °C ice until its
// cold (eight cells' worth) is spent; then it is just snow.
// After TPT's FRZZ: warmed past 0 °C the powder loses its cold a cell's
// worth a step, and pressed past 1.8 it crushes into snow.
rules[M.freezePowder] = (w, i, t) => {
  // Pressed past 1.8, or squeezed past a quarter of it in a strong Newtonian
  // field (TPT FRZZ → SNOW, the gravtot path), it crushes into snow.
  if (w.air.pressure[w.air.map[i]] > 1.8 || fieldCrush(w, i, 1.8)) { change(w, i, M.snow); return; }
  if (t > 0) {
    if (--w.content[i] <= 0) change(w, i, M.snow);
    return;
  }
  // Any water: the ice remembers what it froze from, so brine thaws back
  // into brine and distilled water into distilled water. The ice carries
  // the frost on (content, see frost).
  const j = findIn(w, i, waterLike);
  if (j < 0) return;
  w.waterPhase(j, M.ice, -40);
  w.content[j] = FROST;
  if (--w.content[i] <= 0) change(w, i, M.snow);
};

export function reactMolten(w: World, i: number, product: Material, pressure: number) {
  if (product === M.iron || product === M.gravel || product === M.empty) {
    const carbon = find(w, i, M.coal, M.crushedCoal);
    if (carbon >= 0 && w.random() < (product === M.iron ? 1 / 100 : 1 / 60)) {
      w.meltProduct[i] = product === M.iron ? M.metal : M.silicon;
      w.set(carbon, M.empty);
    }
    return;
  }
  if (product !== M.quartz && product !== M.silicon) return;
  if (product === M.quartz && w.temp[i] < meltingPoint(M.ceramic, pressure) + 50) return;
  for (let side = 0; side < 4; side++) {
    const j = w.neighbour(i, side);
    if (j < 0) continue;
    if (product === M.silicon && w.kind[j] === M.oxygen) {
      const mineral = Math.floor(w.random() * 3);
      const silicate = w.temp[i] >= celsius(3 * 2573.15) ? M.quartzDust : M.clay;
      w.meltProduct[i] = mineral === 0 ? M.sand : mineral === 1 ? silicate : M.gravel;
      w.set(j, M.empty);
      return;
    }
    if (w.kind[j] !== M.lava) continue;
    if (product === M.quartz && w.meltProduct[j] === M.clay) {
      w.meltProduct[i] = w.meltProduct[j] = M.ceramic;
      w.latent[j] = 0;
      return;
    }
    // Molten salt gives molten silicon its lithium (TPT: 1 in 1000 a frame).
    if (product === M.silicon && w.meltProduct[j] === M.salt && w.random() < 1 / 600) {
      w.meltProduct[i] = M.lithium;
      w.set(j, M.empty);
      return;
    }
    if (product === M.silicon && w.meltProduct[j] === M.metal) {
      w.meltProduct[i] = M.nSilicon;
      w.meltProduct[j] = M.pSilicon;
      w.latent[j] = 0;
      return;
    }
  }
}

// ---- Charges after The Powder Toy (BANG, BOMB, GBMB, DMG) -------------------
// TPT's four charges lean on machinery Pyre already has: the air-pressure
// field takes their impulses, drift and fall carry their shrapnel, and a
// flood fill chains them. The whitelist each charge refuses to touch is the
// same idea as TPT's indestructible set: the instruments, and the sparks or
// sister charges that set them off.

const TNT_CONTACT = Uint8Array.from(materials, (_, k) => k === M.fire || k === M.plasma || k === M.spark ? 1 : 0);

/** True when an eight-neighbour (diagonals included) is not on `safe`. */
function touches8(w: World, i: number, safe: Uint8Array) {
  const W = w.width, x = i % W, y = (i - x) / W;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if ((!dx && !dy) || x + dx < 0 || y + dy < 0 || x + dx >= W || y + dy >= w.height) continue;
      const k = w.kind[i + dy * W + dx];
      if (k && !safe[k]) return true;
    }
  }
  return false;
}

// TPT BANG: TNT ignites past 400 °C or from a flame, plasma or spark, and
// flood_prop chains the whole connected heap before any of it goes off. The
// heap takes its pressure impulse per cell; a third becomes fire, a fifteenth
// of the rest a carried spark, the remainder smoke.
rules[M.tnt] = (w, i, t) => {
  if (t < 400 && !touches(w, i, TNT_CONTACT)) return;
  const heap = [i];
  const seen = new Set<number>(heap);
  for (let n = 0; n < heap.length; n++) {
    for (let side = 0; side < 4; side++) {
      const j = w.neighbour(heap[n], side);
      if (j >= 0 && w.kind[j] === M.tnt && !seen.has(j)) { seen.add(j); heap.push(j); }
    }
  }
  for (const j of heap) {
    vent(w, j, .5);
    const roll = w.random();
    if (roll < 1 / 3) w.changeType(j, M.fire, Math.max(w.temp[j], 1250));
    else if (roll < 1 / 3 + 1 / 15) {
      w.changeType(j, M.spark, Math.max(w.temp[j], 900));
      w.life[j] = 50;
      w.fall[j] = (w.random() - .5) * 2 - .6;
      w.drift[j] = (w.random() - .5) * 2;
    } else {
      w.changeType(j, M.smoke, Math.max(w.temp[j], 300));
      w.life[j] = 500 + w.random() * 50;
    }
  }
};

// Nitroglycerin and C-4 carry TPT's Explosive&2 — the engine's generic rule
// that lights any pressure-sensitive charge the moment the air block around
// it passes 2.5 of the source's ±256, turning it to fire with a quarter of
// pressure added. Pyre's air stops at ±12 and the mapped trigger is 1.25: a
// hard blast or a hot pump's head, never the ambient. Both also burn past
// 400 °C (the source's 673 K) on their own table row and take any flame at
// a Flammable of 1000 — a certain roll.
const PRESSURE_TRIGGER = 1.25;
rules[M.nitro] = (w, i, t) => {
  // The clay recipe first: TPT's CLST turns clay and nitro into two bangs
  // on contact, with no roll and no heat asked for.
  const j = find(w, i, M.clay);
  if (j >= 0) { w.changeType(i, M.tnt, t); w.changeType(j, M.tnt, t); return; }
  if (w.air.pressure[w.air.map[i]] > PRESSURE_TRIGGER || kindles(w, i, t, 400, true)) w.ignite(i);
};
rules[M.c4] = (w, i, t) => {
  if (w.air.pressure[w.air.map[i]] > PRESSURE_TRIGGER || kindles(w, i, t, 400, true)) w.ignite(i);
};

// TPT's C-5, the cold charge: anything colder than 100 K — −173 °C — within
// radius two, or any calm flame at all, gives it one step in six to turn.
// Both cells fall to absolute zero, the charge becomes a sub-zero flame with
// the source's born span, and the block takes 1.5 of pressure — Pyre's 0.75
// at the mapped ratio. The cold then travels by conduction, which is the
// whole trick; the photonic emission the source wires to C-5's ctype has no
// Pyre counterpart, and neutrons pass through for free.
rules[M.c5] = (w, i) => {
  const W = w.width, H = w.height, x = i % W, y = (i - x) / W;
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const j = ny * W + nx;
      const k = w.kind[j];
      if (!k || k === M.c5) continue;
      const cold = k === M.calmFlame || (w.temp[j] < celsius(100) && !heatInert[k]);
      if (!cold || w.random() >= 1 / 6) continue;
      w.temp[j] = MIN_TEMPERATURE;
      w.changeType(i, M.calmFlame, MIN_TEMPERATURE);
      w.air.push(w.air.map[i], .75);
      return;
    }
  }
};

// TPT's shield family: four tiers of insulating wall that grow around
// sparks. A mature shield (life 0) touched by a spark may lift a tier —
// 11/40, 1/8, 3/500, and never for the top — and always seeds tier-one
// shields into the empty cells around the spark; the young (life seven
// after every lift, counting down) sprout seeds of their own, and the
// strong tiers raise the weak ones beside them while mature. Tiers one and
// two are lifted by the strong next door on a roll instead — 2/5 from the
// tier above's neighbour. Tiers three and four also very rarely fall a
// tier, seeding a shield as they do. Each tier bursts past its mapped
// pressure — the source's 7/15/25/40 halved for Pyre's ±12 — and is erased
// outright, as PT_NONE does; the top two tiers sit above the ceiling and
// are blast-proof by construction, which is the faithful tiering.
const SHIELD_BURST = [3.5, 7.5, 12.5, 20];
const SHIELD_LIFT = [11 / 40, 1 / 8, 3 / 500, 0];
// The tier a lifted shield becomes — ids, not tier numbers.
const SHIELD_NEXT = [M.shield2, M.shield3, M.shield4];
const shieldStep = (w: World, i: number, tier: number) => {
  if (w.air.pressure[w.air.map[i]] > SHIELD_BURST[tier - 1]) { w.set(i, M.empty); return; }
  const W = w.width, H = w.height, x = i % W, y = (i - x) / W;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const j = ny * W + nx;
      const k = w.kind[j];
      const life = w.life[i];
      if (!k) {
        // The empty neighbour: tier two sprouts while young; tiers three
        // and four almost never, and pay for the sprout by falling a tier.
        if (tier === 2 && life > 0) w.set(j, M.shield1);
        else if ((tier === 3 && w.random() < 1 / 2500) || (tier === 4 && w.random() < 1 / 5500)) {
          w.set(j, M.shield1);
          w.life[j] = 7;
          w.changeType(i, M.shield2, w.temp[i]);
          return;
        }
        continue;
      }
      if (k === M.spark) {
        if (life !== 0) continue;
        const lift = SHIELD_LIFT[tier - 1];
        if (lift && w.random() < lift) {
          w.changeType(i, SHIELD_NEXT[tier - 1], w.temp[i]);
          w.life[i] = 7;
        }
        // The seeding: fresh shields in the empty cells around the spark.
        for (let ddy = -1; ddy <= 1; ddy++) {
          for (let ddx = -1; ddx <= 1; ddx++) {
            const ex = nx + ddx, ey = ny + ddy;
            if (ex < 0 || ey < 0 || ex >= W || ey >= H) continue;
            const e = ey * W + ex;
            if (!w.kind[e]) { w.set(e, M.shield1); if (tier >= 2) w.life[e] = 7; }
          }
        }
        continue;
      }
      // The strong next door: a tier-one beside a tier-three lifts itself
      // on two fifths, a tier-two beside a tier-four on two fifths; a
      // mature tier-three or four raises the weak shields beside it
      // outright.
      if (tier === 1 && k === M.shield3 && w.random() < 2 / 5) {
        w.changeType(i, M.shield2, w.temp[i]);
        w.life[i] = 7;
      } else if (tier === 2 && k === M.shield4 && w.random() < 2 / 5) {
        w.changeType(i, M.shield3, w.temp[i]);
        w.life[i] = 7;
      } else if (tier === 3 && k === M.shield1 && life > 3) {
        w.changeType(j, M.shield2, w.temp[j]);
        w.life[j] = 7;
      } else if (tier === 4 && k === M.shield2 && life > 3) {
        w.changeType(j, M.shield3, w.temp[j]);
        w.life[j] = 7;
      }
    }
  }
};
rules[M.shield1] = (w, i) => { shieldStep(w, i, 1); };
rules[M.shield2] = (w, i) => { shieldStep(w, i, 2); };
rules[M.shield3] = (w, i) => { shieldStep(w, i, 3); };
rules[M.shield4] = (w, i) => { shieldStep(w, i, 4); };

// TPT's pressure oddities: the goo that deforms away under load, the
// vibranium that drinks heat and pressure, and the singularity that eats
// matter. GOO lies still like a stone until its cell's pressure passes
// 0.5 — the source's 1.0, halved like every small trigger — and then a
// 300 to 379 step countdown starts (TPT's own between) while the wind of
// the block carries it one cell a step, until it kills away with no
// residue. The source's advection accumulates momentum in the goo; Pyre's
// air has no per-particle velocity to ride, so the hop is the whole carry.
rules[M.goo] = (w, i) => {
  const a = w.air.map[i];
  if (!w.life[i]) {
    if (w.air.pressure[a] > .5) w.life[i] = 300 + w.random() * 79;
    return;
  }
  const W = w.width, H = w.height, x = i % W, y = (i - x) / W;
  const u = w.air.u[a], v = w.air.v[a];
  let dx = 0, dy = 0;
  if (Math.abs(u) >= Math.abs(v)) { if (Math.abs(u) >= .05) dx = u > 0 ? 1 : -1; }
  else if (Math.abs(v) >= .05) dy = v > 0 ? 1 : -1;
  if (!dx && !dy) return;
  const nx = x + dx, ny = y + dy;
  if (nx < 0 || ny < 0 || nx >= W || ny >= H) return;
  const j = ny * W + nx;
  if (w.kind[j]) return;
  const life = w.life[i];
  w.set(j, M.goo, w.temp[i]);
  w.life[j] = life; // set() spends the countdown; the goo keeps its clock
  w.set(i, M.empty);
};

// VIBR is a solid battery at zero degrees. While its countdown rests
// (life 0) it drinks its own temperature towards 1.5 °C — one charge a
// step while warm and three degrees colder, the same in reverse below
// −1.5 — and it drinks the block's pressure: past 1.25 (the source's 2.5)
// it takes seven a step and gives half a bar back, below −1.25 it sheds
// two and takes half a bar back. Above 1000 charge the 750-step
// countdown begins and the case in age() fires the burst; while it runs
// the stored heat pours into one neighbour within radius three as the
// source dumps tmp times three, and sparks fly off one conductor a step.
// The source's four-step spark is Pyre's own born span, and the burst's
// plasma stands in for ELEC, PHOT and BREC.
rules[M.vibr] = (w, i) => {
  const a = w.air.map[i];
  if (!w.life[i]) {
    const t = w.temp[i];
    if (t > 1.5) { w.latent[i] += 1; w.temp[i] = clampTemperature(t - 3); }
    else if (t < -1.5) { w.latent[i] -= 1; w.temp[i] = clampTemperature(t + 3); }
    const pv = w.air.pressure[a];
    if (pv > 1.25) { w.latent[i] += 7; w.air.push(a, -.5); }
    else if (pv < -1.25) { w.latent[i] -= 2; w.air.push(a, .5); }
    if (w.latent[i] > 1000) w.life[i] = 750;
    return;
  }
  const W = w.width, H = w.height, x = i % W, y = (i - x) / W;
  // The heat dump: all of it, into one cell, or none of it.
  if (w.life[i] < 500) {
    const dx = Math.floor(w.random() * 7) - 3, dy = Math.floor(w.random() * 7) - 3;
    const nx = x + dx, ny = y + dy;
    if (nx >= 0 && ny >= 0 && nx < W && ny < H) {
      const j = ny * W + nx;
      const k = w.kind[j];
      if (k && k !== M.vibr && !heatInert[k]) {
        w.temp[j] = clampTemperature(w.temp[j] + w.latent[i] * 3);
        w.latent[i] = 0;
      }
    }
  }
  // The spark shower: one conductor a step turns into a spark.
  if (w.life[i] < 300) {
    const dx = Math.floor(w.random() * 3) - 1, dy = Math.floor(w.random() * 3) - 1;
    if (dx || dy) {
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < W && ny < H) {
        const j = ny * W + nx;
        const k = w.kind[j];
        if (k && k !== M.spark && !w.life[j] && conducts(k, w.temp[j])) w.set(j, M.spark);
      }
    }
  }
};

// SING is a powder with an appetite. Every step it pulls the pressure of
// the nine blocks around it down towards its hunger — the source pulls
// towards −life at a tenth of the gap, and its floor is Pyre's −12 — and
// it swallows its eight neighbours one chance in three, diamond excepted
// exactly as the source exempts PT_DMND. A bite adds three to its life
// (capped at 255) and one to the belly tally in meltProduct; a bigger
// singularity beside it (life over ten) is absorbed whole instead, the
// temperature merging either way. When no more meals come, the countdown
// wins and the case in age() pops it. The source's overflow spawn — a
// one-in-a-thousand chance to seed a fresh singularity when the belly is
// full — has no meaning here and is left out.
rules[M.sing] = (w, i) => {
  const W = w.width, H = w.height, x = i % W, y = (i - x) / W;
  const pull = Math.max(-12, -w.life[i]);
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      w.air.relax(w.air.map[ny * W + nx], pull, .1);
    }
  }
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const j = ny * W + nx;
      const k = w.kind[j];
      if (!k || k === M.diamond || w.random() >= 1 / 3) continue;
      if (k === M.sing) {
        if (w.life[j] > 10 && w.life[i] + w.life[j] <= 255) w.life[i] += w.life[j];
        else continue;
      } else {
        if (w.life[i] + 3 > 255) continue;
        w.life[i] += 3;
        if (w.meltProduct[i] < 255) w.meltProduct[i]++;
      }
      w.temp[i] = clampTemperature(w.temp[i] + w.temp[j]);
      w.set(j, M.empty);
    }
  }
};

// TPT's strikers and traders. THDR falls at 9000 °C and dies on first
// contact: a conductor within radius two — waters excepted, exactly as the
// source exempts WATR and SLTW — becomes a spark, and anything that is not
// a clone, the strike itself, a spark, diamond or fire takes the block's
// pressure to the ceiling (the source's +100, clamped) and kills the bolt;
// one step in two hundred it leaves fire behind instead, the source's
// legacy-mode mercy. WARP is the black mist that trades places: five random
// tries a step, one swap at most, never with itself, diamond or the clones,
// and every trade feeds four steps to its own 70-to-164 clock. The source's
// overloaded-warp branch (tmp2 past 2000) has no counter feeding it in
// master and is left out. BCLN learns and clones: with nothing learned it
// takes the last valid neighbour's type in scan order — no clones among
// them — then spits one copy a step into a random cell of the 3×3; pressure
// past 2 (TPT's 4) starts its 80-to-119 break, and the wind carries the
// breaking clone along the goo's hop. FSEP is the loose fuse: born with a
// counter of fifty that the age clock never spends, lit by a spark within
// radius two or its own 400 °C on one step in fifteen, burning thirty-nine
// steps while sprinkling plasma one chance in ten, and turning to plasma
// itself at the end.
rules[M.thdr] = (w, i) => {
  const W = w.width, H = w.height, x = i % W, y = (i - x) / W;
  let kill = false;
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const j = ny * W + nx;
      const k = w.kind[j];
      if (!k) continue;
      if (conducts(k, w.temp[j]) && !w.life[j] && !waterLike.has(k)) {
        w.set(j, M.spark);
        kill = true;
      } else if (k !== M.cloner && k !== M.thdr && k !== M.spark && k !== M.diamond && k !== M.fire) {
        w.air.push(w.air.map[i], 12);
        if (w.random() < 1 / 200) {
          w.changeType(i, M.fire, w.temp[i]);
          w.life[i] = 120 + Math.floor(w.random() * 50);
        } else kill = true;
      }
    }
  }
  if (kill) w.set(i, M.empty);
};

rules[M.warp] = (w, i) => {
  const W = w.width, H = w.height, x = i % W, y = (i - x) / W;
  for (let attempt = 0; attempt < 5; attempt++) {
    const dx = Math.floor(w.random() * 3) - 1, dy = Math.floor(w.random() * 3) - 1;
    if (!dx && !dy) continue;
    const nx = x + dx, ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
    const j = ny * W + nx;
    const k = w.kind[j];
    if (!k || k === M.warp || k === M.diamond || k === M.cloner || k === M.bcln) continue;
    w.swapParticles(i, j);
    w.life[j] += 4; // the trade feeds the warper's own clock
    return;
  }
};

rules[M.bcln] = (w, i) => {
  const W = w.width, H = w.height, x = i % W, y = (i - x) / W;
  if (!w.life[i] && w.air.pressure[w.air.map[i]] > 2) w.life[i] = 80 + Math.floor(w.random() * 40);
  if (w.life[i]) {
    // The breaking clone rides the wind, one cell a step, the goo's hop.
    const a = w.air.map[i];
    const u = w.air.u[a], v = w.air.v[a];
    let dx = 0, dy = 0;
    if (Math.abs(u) >= Math.abs(v)) { if (Math.abs(u) >= .05) dx = u > 0 ? 1 : -1; }
    else if (Math.abs(v) >= .05) dy = v > 0 ? 1 : -1;
    if (dx || dy) {
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < W && ny < H) {
        const j = ny * W + nx;
        if (!w.kind[j]) {
          const life = w.life[i], learned = w.meltProduct[i];
          w.set(j, M.bcln, w.temp[i]);
          w.life[j] = life;
          w.meltProduct[j] = learned;
          w.set(i, M.empty);
          return;
        }
      }
    }
  }
  if (!w.meltProduct[i]) {
    // The eavesdrop: the last valid neighbour in scan order wins, as the
    // source's loop overwrites without breaking.
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const j = ny * W + nx;
        const k = w.kind[j];
        if (!k || k === M.cloner || k === M.bcln) continue;
        w.meltProduct[i] = k;
      }
    }
    return;
  }
  // The clone: one copy a step into a random cell of the 3×3, empty only.
  const nx = x + Math.floor(w.random() * 3) - 1, ny = y + Math.floor(w.random() * 3) - 1;
  if (nx < 0 || ny < 0 || nx >= W || ny >= H) return;
  const j = ny * W + nx;
  if (!w.kind[j]) w.set(j, w.meltProduct[i] as Material);
};

rules[M.fsep] = (w, i) => {
  const W = w.width, H = w.height, x = i % W, y = (i - x) / W;
  const life = w.life[i];
  if (life <= 0) { w.changeType(i, M.plasma, w.temp[i]); return; }
  if (life < 40) {
    // The slow burn: the counter runs by hand, one chance in ten a step
    // sprinkles plasma into a random cell of the 3×3.
    w.life[i] = life - 1;
    if (w.random() < 1 / 10) {
      const nx = x + Math.floor(w.random() * 3) - 1, ny = y + Math.floor(w.random() * 3) - 1;
      if (nx >= 0 && ny >= 0 && nx < W && ny < H) {
        const j = ny * W + nx;
        if (!w.kind[j]) w.set(j, M.plasma, w.temp[i]);
      }
    }
    return;
  }
  // The ignition scan, radius two: a spark beside it, or its own 400 °C,
  // rolls one step in fifteen per neighbour, as the source's loop does.
  const hot = w.temp[i] >= 400;
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const k = w.kind[ny * W + nx];
      if (!k) continue;
      if ((k === M.spark || hot) && w.random() < 1 / 15) { w.life[i] = 39; return; }
    }
  }
};

// TPT's tesla coil: PROP_CONDUCTS, so a pulse flows into it like any wire
// load, and while the pulse holds it rains lightning through its open
// neighbours — the source's LIGH, two cells beyond an empty cell at
// distance one, on one chance in tmp²/20+6 where tmp is the voltage painted
// into the coil. Pyre's brush carries no value, so the coil runs at a fixed
// one in twenty-five, and its bolts are THDR, which fall at 9000 °C and die
// on contact, as THDR does.
rules[M.tesc] = (w, i) => {
  if (w.chargeUntil[i] <= w.tick) return;
  const W = w.width, H = w.height, x = i % W, y = (i - x) / W;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      if (w.kind[ny * W + nx]) continue; // only through an open neighbour
      if (w.random() >= 1 / 25) continue;
      const ex = x + dx * 2, ey = y + dy * 2;
      if (ex < 0 || ey < 0 || ex >= W || ey >= H) continue;
      const e = ey * W + ex;
      if (!w.kind[e]) w.set(e, M.thdr);
    }
  }
};

// TPT's liquid crystal and its accelerator. LCRY is the charge-state
// machine: state in meltProduct (0 dark, 1 discharging, 2 charging, 3
// full), the charge itself in life — the source's own field, climbed and
// drained by hand at two a step, excluded from the age clock. A live krzem
// P beside it starts a dark crystal charging; a live krzem N pulls a full
// one into discharging — the source reads these from its travelling PSCN
// and NSCN sparks at |offset| < 2, Pyre reads the silicon itself at the
// same reach, without the spark in between. The state machine runs with
// the source's C fallthrough: charging and full both turn dark neighbours
// into charging (the wave that lights the field), discharging and dark
// both pull full neighbours into discharging (the wave that calms it).
// The source's tmp2 — the render copy of the charge — is Pyre's shade:
// dark at zero, bright at ten, so the crystal shows its charge exactly as
// LCRY's graphics do.
rules[M.lcrv] = (w, i) => {
  const W = w.width, H = w.height, x = i % W, y = (i - x) / W;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const j = ny * W + nx;
      const k = w.kind[j];
      if (k !== M.pSilicon && k !== M.nSilicon) continue;
      if (w.chargeUntil[j] <= w.tick) continue;
      if (k === M.pSilicon && w.meltProduct[i] === 0) w.meltProduct[i] = 2;
      else if (k === M.nSilicon && w.meltProduct[i] === 3) w.meltProduct[i] = 1;
    }
  }
  let charge = w.life[i];
  let state = w.meltProduct[i];
  let check: number, setto: number;
  if (state === 1) {
    if (charge <= 0) state = 0;
    else { charge = Math.max(0, charge - 2); w.life[i] = charge; }
    check = 3; setto = 1;
  } else if (state === 2) {
    if (charge >= 10) state = 3;
    else { charge = Math.min(10, charge + 2); w.life[i] = charge; }
    check = 0; setto = 2;
  } else if (state === 3) {
    check = 0; setto = 2;
  } else {
    check = 3; setto = 1;
  }
  w.meltProduct[i] = state;
  w.shade[i] = 8 + charge * 24;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const j = ny * W + nx;
      if (w.kind[j] === M.lcrv && w.meltProduct[j] === check) w.meltProduct[j] = setto;
    }
  }
};

// TPT's accelerator: a solid that multiplies the velocity of everything
// unstuck beside it — the four orthogonal neighbours, powders, liquids and
// gases, by one and a tenth each step. The source's life-scaled path (up
// to elevenfold) has nothing feeding it life, so the constant is the whole
// truth; Pyre's momentum lives in drift and fall, and the movement pass
// clamps both every step, so the rule only multiplies and the source's
// MAX_VELOCITY rescue is Pyre's own clamp.
const ACEL_DIRECTIONS = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
rules[M.acel] = (w, i) => {
  const W = w.width, H = w.height, x = i % W, y = (i - x) / W;
  for (const [dx, dy] of ACEL_DIRECTIONS) {
    const nx = x + dx, ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
    const j = ny * W + nx;
    const k = w.kind[j];
    if (!k || phase[k] === 'solid') continue;
    w.drift[j] *= 1.1;
    w.fall[j] *= 1.1;
  }
};

// TPT's soap, the last big material of the master diff: a liquid that
// foams under pressure and floats. Plain soap stirred past |pv| 0.25 — the
// source's 0.5, halved like every small trigger — becomes a bubble with
// the source's born counter of ten; the age clock spends it like any other
// life field. A bubble rises while it is warmer than the source's freezing
// point, 248.15 K — −25 °C — trading places with the empty or gaseous cell
// above, a cell a step: the source's steady buoyant vy of −0.1 is Pyre's
// full hop, because a liquid that falls one cell a step cannot float at a
// tenth of one. The source's mate chains, relinking and spring forces live
// in float positions Pyre's grid does not have; the grid's reading of them
// is the foam's cohesion — a bubble with no bubble beside it, once its
// counter has run out, is alone, and alone it is no bubble: it settles
// back into plain soap, exactly as the source's one-sided chains burst.
// Pressure re-foams it at once, and the oscillation is the source's own.
// With oil within radius two the soap shares its momentum, the source's
// foam averaged against the gravity field; Pyre averages drift and fall,
// which is its momentum. The deco-colour wash and the virus cure have no
// Pyre counterparts — the soap washes nothing but the air.
rules[M.soap] = (w, i) => {
  const W = w.width, H = w.height, x = i % W, y = (i - x) / W;
  if (w.content[i]) {
    // The bubble: up it goes, through empty or gaseous air only.
    if (w.temp[i] > -25 && y > 0) {
      const above = i - W;
      const k = w.kind[above];
      if (!k || phase[k] === 'gas') { w.swapParticles(i, above); return; }
    }
    // The alone rule, in grid form: counter spent, no bubble beside —
    // the foam collapses back into liquid.
    if (w.life[i] === 0) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
          const j = ny * W + nx;
          if (w.kind[j] === M.soap && w.content[j]) return; // a mate: the foam stands
        }
      }
      w.content[i] = 0;
    }
    return;
  }
  // Plain soap: pressure stirs the foam into being.
  const pv = w.air.pressure[w.air.map[i]];
  if (pv > .25 || pv < -.25) { w.content[i] = 1; w.life[i] = 10; return; }
  // The oil foam: momentum shared within radius two, both ways.
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const j = ny * W + nx;
      if (w.kind[j] === M.oil) {
        const md = (w.drift[i] + w.drift[j]) * .5, mf = (w.fall[i] + w.fall[j]) * .5;
        w.drift[i] = w.drift[j] = md;
        w.fall[i] = w.fall[j] = mf;
      }
    }
  }
};

// TPT's decelerator: the accelerator's mirror, multiplying the four
// orthogonal unstuck neighbours by one over one and a tenth each step. The
// life-scaled path — down to a full stop at life 100 — has nothing feeding
// it life, as in the source, so the constant is the whole truth.
rules[M.dcel] = (w, i) => {
  const W = w.width, H = w.height, x = i % W, y = (i - x) / W;
  for (const [dx, dy] of ACEL_DIRECTIONS) {
    const nx = x + dx, ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
    const j = ny * W + nx;
    const k = w.kind[j];
    if (!k || phase[k] === 'solid') continue;
    w.drift[j] /= 1.1;
    w.fall[j] /= 1.1;
  }
};

// TPT's ignition cord: a solid that burns like a slow fuse. Fire, plasma,
// a spark or a thunderbolt within radius one lights it; the source's
// PROP_LIFE_KILL counter of three is then spent by hand, one a step, while
// two steps in three spit an ember — Pyre's spark, 400 degrees hotter than
// the cord — into a random cell of the 3×3, and the third spits fire. At
// life one the cord lights the next cord of the line, which is how a chain
// of them burns the length of the map, and at zero it is gone without a
// trace. The age clock stands down for it, as for the fuse powder.
rules[M.ignt] = (w, i) => {
  const W = w.width, H = w.height, x = i % W, y = (i - x) / W;
  if (!w.meltProduct[i]) {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const j = ny * W + nx;
        const k = w.kind[j];
        if (!k) continue;
        if (k === M.fire || k === M.plasma || k === M.spark || k === M.thdr ||
            (k === M.ignt && w.life[j] === 1)) { w.meltProduct[i] = 1; return; }
      }
    }
    return;
  }
  if (w.life[i] > 0) {
    const nx = x + Math.floor(w.random() * 3) - 1, ny = y + Math.floor(w.random() * 3) - 1;
    if (nx >= 0 && ny >= 0 && nx < W && ny < H) {
      const j = ny * W + nx;
      if (!w.kind[j]) {
        if (w.random() < 2 / 3) w.set(j, M.spark, w.temp[i] + 400);
        else w.set(j, M.fire);
      }
    }
    w.life[i]--;
    return;
  }
  w.set(i, M.empty); // PROP_LIFE_KILL: burned out
};

// TPT's rubidium pair and the water flash both of them share: water warmer
// than 12 °C — the source's gate for its modern builds — beside the metal
// turns to fire on one step in a hundred, a four-step flash, while the
// metal itself is untouched. The source runs this from WATR's update; the
// effect is the same read from the metal's side.
const rubidiumWater = (w: World, i: number) => {
  const W = w.width, H = w.height, x = i % W, y = (i - x) / W;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const j = ny * W + nx;
      if (w.kind[j] !== M.water || w.temp[j] <= 12) continue;
      if (w.random() >= 1 / 100) continue;
      w.changeType(j, M.fire, w.temp[j]);
      w.life[j] = 4;
    }
  }
};

// Solid rubidium melts into liquid rubidium at 312 K — 38.85 °C — through
// its own rule, because the melting table would take it to lava and the
// source's transition takes it to its own liquid. The liquid freezes back
// at 311 K, 37.85 °C, and burns at 961 K, 687.85 °C; the hysteresis between
// the two points is the source's own. Flammable 1000 is in the table, so
// any flame family within two cells lights them at once, and both are in
// the explosive list as the source's Explosive 1 says.
rules[M.rubidium] = (w, i, t) => {
  if (t >= 38.85) { w.changeType(i, M.liquidRubidium, t); return; }
  rubidiumWater(w, i);
};
rules[M.liquidRubidium] = (w, i, t) => {
  if (t <= 37.85) { w.changeType(i, M.rubidium, t); return; }
  if (t >= 687.85) { w.changeType(i, M.fire, t); return; }
  rubidiumWater(w, i);
};

// TPT's polonium: the radioactive powder that warms itself to its birth
// temperature of 115 °C and decays. The source's spontaneous decay wants
// tmp at zero — one neutron ever, the later ones photonic — and the road
// to plutonium wants protons it never receives in a Pyre world; Pyre keeps
// the shape and lets the spontaneous decay run to the source's own limit
// of five, each decay a neutron in an empty neighbour, a fifteen-step
// cooldown, and the temperature mixed like (t + 600)/2 against the new
// neutron's twenty. The melt into lava at 253.8 °C rides the melting table.
rules[M.polo] = (w, i) => {
  if (w.temp[i] < 115) { w.temp[i] = clampTemperature(w.temp[i] + .2); }
  const decays = w.meltProduct[i];
  if (decays >= 5 || w.life[i]) return;
  if (w.random() >= 1 / 10000) return;
  const W = w.width, H = w.height, x = i % W, y = (i - x) / W;
  const hot = clampTemperature((w.temp[i] + 20 + 600) / 2);
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const j = ny * W + nx;
      if (w.kind[j]) continue;
      w.temp[i] = hot;
      w.set(j, M.neutron, hot);
      w.life[i] = 15;
      w.meltProduct[i] = decays + 1;
      return;
    }
  }
};

// TPT's anti-air: the dust that defies gravity — Pyre's lightest gas,
// density 0.05, with the source's zero diffusion, so it floats straight up
// instead of spreading. It burns cold instead of hot: a calm flame within
// radius one turns it, on one step in four, into a calm flame at absolute
// zero, its neighbour chilled to absolute zero too, and the chamber loses
// half a bar's worth — Pyre's 0.25 at the mapped ratio.
rules[M.anar] = (w, i) => {
  const W = w.width, H = w.height, x = i % W, y = (i - x) / W;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const j = ny * W + nx;
      if (w.kind[j] !== M.calmFlame || w.random() >= 1 / 4) continue;
      w.changeType(i, M.calmFlame, MIN_TEMPERATURE);
      w.temp[j] = MIN_TEMPERATURE;
      w.air.push(w.air.map[i], -.25);
      return;
    }
  }
};

// TPT's gas: the quick-spreading flammable at the oil vapour's own 600,
// which liquefies into oil under pressure — the source's 6.0 halved to 3.0
// like every pressure threshold — and burns at its 573 K, 299.85 °C,
// transition. The kindle roll and the transition are one call: the flame
// family's two-cell roll rides the flammable table, and the temperature
// past 299.85 lights it the way the source's transition does.
rules[M.gas] = (w, i, t, p) => {
  if (kindles(w, i, t, 299.85)) { w.ignite(i); return; }
  if (p >= 3) { w.changeType(i, M.oil, t); }
};

// TPT's glow: the liquid that gives water its nucleus. One step in four
// hundred, a water neighbour turns into deuterium with the source's born
// concentration of ten, and the glow is spent doing it. Gel turns the glow
// into resist — that half is in now that resist is — and the glow itself,
// the source's ctype of pressure times sixteen feeding its graphics, has no
// ambient-emission hook in Pyre's ray-based light, so the liquid is ported
// for its chemistry and left dark.
rules[M.glow] = (w, i) => {
  const W = w.width, H = w.height, x = i % W, y = (i - x) / W;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const j = ny * W + nx;
      if (w.kind[j] === M.gel) { w.changeType(j, M.rsst, w.temp[j]); w.set(i, M.empty); return; }
      if (w.kind[j] !== M.water || w.random() >= 1 / 400) continue;
      w.changeType(j, M.deuterium, w.temp[j]);
      w.life[j] = 10;
      w.set(i, M.empty);
      return;
    }
  }
};

// TPT's graviton dust: the very light powder whose colour answers to
// velocity. The source animates each RGB channel from vx against a tick
// oscillation; Pyre has no per-cell colour animation, so the rule paints
// the shade instead — dark at rest, brighter the faster the grain moves —
// and the motion (speed squared past 0.1) rolls the source's 48-step life
// flag on one step in 512, as the source does. The powder settles like any
// other in Pyre; the source's weightless drift has no per-material gravity
// to ride.
rules[M.grav] = (w, i, t) => {
  // The source lists GRAV as flammable at 10 — a rare roll from the flame
  // family, with no temperature transition of its own.
  if (kindles(w, i, t, 1e9)) w.ignite(i);
  const vm2 = w.drift[i] * w.drift[i] + w.fall[i] * w.fall[i];
  if (vm2 >= .1) {
    if (!w.life[i] && w.random() < 1 / 512) w.life[i] = 48;
    w.shade[i] = Math.min(255, 20 + Math.floor(vm2 * 60));
  } else {
    w.shade[i] = 20;
  }
};

// TPT's converter: a solid that learns the last valid neighbour type in
// scan order — no clones, no converters among them, diamond learnable as
// in the source — and then turns every neighbour within radius one into
// that type, a step at a time, in place, keeping the temperature. Diamond
// stands exempt from the turning, exactly as PT_DMND does, and the
// converter never turns itself.
rules[M.conv] = (w, i) => {
  const W = w.width, H = w.height, x = i % W, y = (i - x) / W;
  if (!w.meltProduct[i]) {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const j = ny * W + nx;
        const k = w.kind[j];
        if (!k || k === M.cloner || k === M.bcln || k === M.conv) continue;
        w.meltProduct[i] = k;
      }
    }
    return;
  }
  const learned = w.meltProduct[i];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const j = ny * W + nx;
      const k = w.kind[j];
      if (!k || k === M.conv || k === M.diamond || k === learned) continue;
      w.changeType(j, learned as Material, w.temp[j]);
    }
  }
};

// TPT's storage: the solid that holds one particle. It catches the first
// unstuck guest within radius two — type into content, heat into latent,
// the guest erased — and a live krzem P within two lets the guest out into
// an empty cell of the 3×3, with the source's ten-step cooldown behind it.
// The source copies the guest's life and ctype into scratch fields the
// storage cell does not have, and passes guests on to pipes; Pyre's
// storage keeps the type and the heat, and the pipe never drinks a solid.
rules[M.stor] = (w, i) => {
  const W = w.width, H = w.height, x = i % W, y = (i - x) / W;
  if (w.content[i]) {
    let release = false;
    for (let dy = -2; dy <= 2 && !release; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (!dx && !dy) continue;
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const j = ny * W + nx;
        if (w.kind[j] === M.pSilicon && w.chargeUntil[j] > w.tick) { release = true; break; }
      }
    }
    if (!release) return;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const j = ny * W + nx;
        if (w.kind[j]) continue;
        w.set(j, w.content[i] as Material, w.latent[i]);
        w.content[i] = 0;
        w.latent[i] = 0;
        w.life[i] = 10;
        return;
      }
    }
    return;
  }
  if (w.life[i]) return; // the cooldown runs
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const j = ny * W + nx;
      const k = w.kind[j];
      if (!k || k === M.stor || phase[k] === 'solid') continue;
      w.content[i] = k;
      w.latent[i] = w.temp[j];
      w.set(j, M.empty);
      return;
    }
  }
};

// TPT's heat switch: a solid that conducts heat only when it is on. The
// state lives in content — a live krzem P within two turns the switch and
// its whole cluster on, a live krzem N turns it off — and the insulation
// itself is wired into conductivityAt, where TPT's IsHeatInsulator lists a
// life that is not 10 among the insulators. The source's drain state (life
// 9 counting down) and its FILT serialisation have no Pyre reading; off is
// off.
rules[M.hswc] = (w, i) => {
  const W = w.width, H = w.height, x = i % W, y = (i - x) / W;
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const j = ny * W + nx;
      const k = w.kind[j];
      if ((k === M.pSilicon || k === M.nSilicon) && w.chargeUntil[j] > w.tick) {
        w.content[i] = k === M.pSilicon ? 1 : 0;
        return;
      }
      if (k === M.hswc && w.content[j] === 1) w.content[i] = 1; // the cluster carries
    }
  }
};

// TPT's solid isotopZ: the frozen isotope that decays into light under
// suction — one step in two hundred times (−4·pv)/1000, the family's own
// consolidated roll — and Pyre has no photon particle, so, exactly as its
// liquid cousin already does, the flash is plasma. Warmed past 300 K,
// 26.85 °C, it melts back into isotopZ through its own rule, because the
// melting table would take it to lava and the source's transition does not.
rules[M.iszs] = (w, i, t) => {
  if (t >= 26.85) { w.changeType(i, M.isotopeZ, t); return; }
  const p = w.air.pressure[w.air.map[i]];
  if (p >= -0.05) return;
  if (w.random() < (1 / 200) * Math.min(1, -4 * p / 1000)) {
    w.changeType(i, M.plasma, Math.max(t, 1000));
  }
};

// TPT's powered void: the void that works only when activated. A live
// krzem P within two turns it and its cluster on, krzem N turns it off,
// and the active void eats every unstuck neighbour within radius one. The
// source eats the particles that fly into it, checked in eval_move; the
// grid eats whatever it touches, which is the honest reading. The silicon
// verdict and the cluster carry are collected, not returned on — the eat
// has to run in the same step that turns the void on.
rules[M.pvod] = (w, i) => {
  const W = w.width, H = w.height, x = i % W, y = (i - x) / W;
  let gate = -1, carried = false;
  for (let dy = -2; dy <= 2 && gate < 0; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const j = ny * W + nx;
      const k = w.kind[j];
      if ((k === M.pSilicon || k === M.nSilicon) && w.chargeUntil[j] > w.tick) {
        gate = k === M.pSilicon ? 1 : 0;
        break;
      }
      if (k === M.pvod && w.content[j] === 1) carried = true;
    }
  }
  if (gate >= 0) w.content[i] = gate;
  else if (carried) w.content[i] = 1;
  if (!w.content[i]) return;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const j = ny * W + nx;
      const k = w.kind[j];
      if (!k || phase[k] === 'solid') continue;
      w.set(j, M.empty);
    }
  }
};

// TPT's repeller: the temperature-driven field. Eleven random cells within
// radius ten, sampled a step, and every unstuck particle gains (temp)/10
// on each axis — pushed away when the field is warm, pulled in when cold,
// the sign of the offset doing the steering. The source's ctype filter is
// a painted value Pyre's brush does not carry, so the field pushes
// everything; the movement pass clamps what the kick leaves.
rules[M.rpel] = (w, i, t) => {
  const W = w.width, H = w.height, x = i % W, y = (i - x) / W;
  for (let n = 0; n < 11; n++) {
    const dx = Math.floor(w.random() * 21) - 10, dy = Math.floor(w.random() * 21) - 10;
    if (!dx && !dy) continue;
    const nx = x + dx, ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
    const j = ny * W + nx;
    const k = w.kind[j];
    if (!k || phase[k] === 'solid') continue;
    w.drift[j] += Math.sign(dx) * (t / 10);
    w.fall[j] += Math.sign(dy) * (t / 10);
  }
};

// TPT's resist: the conducting liquid that a spark destroys, as the source
// says of its electrons and sparks — Pyre has the sparks. The neutron does
// not destroy it; the neutron makes it, liquefying the solidified resist
// into it, and that half rides in the neutron's own rule. The photon
// solidification road waits for photons Pyre does not have.
rules[M.rsst] = (w, i) => {
  const W = w.width, H = w.height, x = i % W, y = (i - x) / W;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      if (w.kind[ny * W + nx] === M.spark) { w.set(i, M.empty); return; }
    }
  }
};

// TPT's WireWorld wire: Conway's automaton on a line of solids. The state
// lives in content — 0 wire, 1 head, 2 tail — and the source's cycle is
// kept whole: a live krzem P beside the wire lights a head, the head fades
// to a tail, the tail to wire, and a wire with one or two head neighbours
// lights by itself, so the spark runs along the wire. The source reads its
// neighbour counts from the previous generation held in tmp; Pyre's
// per-cell sweep means a neighbour may already have moved this step, so
// the count reads the head in content or in meltProduct — the generation
// before — and the spark propagates in every sweep direction. The source's
// NSCN discharge had no Pyre reading either, so the wire keeps its half of
// the deal. The head burns bright and the tail dims, as the graphics do.
rules[M.wwld] = (w, i) => {
  const W = w.width, H = w.height, x = i % W, y = (i - x) / W;
  const prev = w.content[i];
  let next = 0, triggered = false;
  for (let dy = -1; dy <= 1 && !triggered; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      if (w.kind[ny * W + nx] === M.pSilicon && w.chargeUntil[ny * W + nx] > w.tick) { triggered = true; break; }
    }
  }
  if (triggered) next = 1;
  else if (prev === 1) next = 2;
  else if (prev === 2) next = 0;
  else {
    let heads = 0;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const j = ny * W + nx;
        if (w.kind[j] === M.wwld && (w.content[j] === 1 || w.meltProduct[j] === 1)) heads++;
      }
    }
    if (heads === 1 || heads === 2) next = 1;
  }
  w.meltProduct[i] = w.content[i];
  w.content[i] = next;
  w.shade[i] = next === 1 ? 255 : next === 2 ? 80 : w.shade[i];
};

// TPT's electrode: the conductor that arcs with electricity. A pulse on a
// cooled electrode burns a plasma bridge to the nearest flammable thing —
// the source searches the whole map diagonal, and Pyre does too — sparks
// the target and counts twenty steps of cooldown. The source draws its
// line as plain plasma; Pyre's plasma is born hotter than the source's, so
// the bridge is capped at twelve cells and lit at the source's own arc
// temperature, 3227 °C — "use sparingly" became arithmetic.
rules[M.etrd] = (w, i) => {
  if (w.chargeUntil[i] <= w.tick || w.life[i] > 0) return;
  const W = w.width, H = w.height, x = i % W, y = (i - x) / W;
  let best = -1, bestD = Infinity;
  for (let j = 0; j < w.kind.length; j++) {
    const k = w.kind[j];
    if (!k || !FLAMMABLE[k]) continue;
    const dx = (j % W) - x, dy = ((j / W) | 0) - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = j; }
  }
  if (best < 0) return;
  const tx = best % W, ty = (best / W) | 0;
  const steps = Math.max(Math.abs(tx - x), Math.abs(ty - y));
  let drawn = 0;
  for (let s = 1; s < steps && drawn < 12; s++) {
    const lx = Math.round(x + (tx - x) * s / steps), ly = Math.round(y + (ty - y) * s / steps);
    if (lx === x && ly === y) continue;
    const j = ly * W + lx;
    if (!w.kind[j]) { w.set(j, M.plasma, 3227); drawn++; }
  }
  w.set(best, M.spark);
  w.life[i] = 20;
};

// TPT's virus: the plague in its three forms, one rule for all. The
// liquid form is born at 72 °C, the solid below 31.85 and the gas above
// 399.85, and the triangle's boundaries are the source's own transition
// temperatures — 305 K and 673 K. Infection is the source's one roll a
// step: when it passes, every eligible neighbour turns at once, in the
// form its own temperature calls, remembering its original type in
// content and inheriting the death counter in meltProduct; diamond and the
// plague's own family are exempt, as PT_DMND is everywhere. The cure:
// soap adds ten counted steps and may die doing it, a cured neighbour
// carries the cure along, and the countdown returns each cell to what it
// was — painted virus with nothing to return to dies cured, as the
// source's NONE transition says. Plasma burns the plague on (10 + pv)
// percent, the source's own roll. And the death: the born counter of 250,
// spent one step in eight, kills the plague by itself after some two
// thousand steps. The source's surround_space gate on the plasma branch
// and the stickman lethality have no Pyre reading.
const virusStep = (w: World, i: number, t: number) => {
  const W = w.width, H = w.height, x = i % W, y = (i - x) / W;
  if (w.latent[i] > 0) {
    if (w.random() < .5) {
      w.latent[i] -= 1;
      if (w.latent[i] <= 0) { w.changeType(i, w.content[i] as Material, t); return; }
    }
    return;
  }
  const roll = w.random() < 1 / 8;
  if (w.meltProduct[i] > 0 && roll) {
    w.meltProduct[i] -= 1;
    if (w.meltProduct[i] === 0) { w.set(i, M.empty); return; }
  }
  const kind = w.kind[i];
  if (kind === M.virs) {
    if (t < 31.85) { const timer = w.meltProduct[i]; w.changeType(i, M.vrss, t); w.meltProduct[i] = timer; return; }
    if (t > 399.85) { const timer = w.meltProduct[i]; w.changeType(i, M.vrsg, t); w.meltProduct[i] = timer; return; }
  } else if (kind === M.vrss) {
    if (t > 31.85) { const timer = w.meltProduct[i]; w.changeType(i, M.virs, t); w.meltProduct[i] = timer; return; }
  } else if (kind === M.vrsg) {
    if (t < 399.85) { const timer = w.meltProduct[i]; w.changeType(i, M.virs, t); w.meltProduct[i] = timer; return; }
  }
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const j = ny * W + nx;
      const k = w.kind[j];
      if (!k) continue;
      if (k === M.virs || k === M.vrss || k === M.vrsg) {
        if (w.latent[j] > 0) {
          w.latent[i] = w.latent[j] + 1 + Math.floor(w.random() * 3);
          return;
        }
        continue;
      }
      if (k === M.soap) {
        w.latent[i] += 10;
        if (w.random() < 1 / 4) w.set(j, M.empty);
        return;
      }
      if (k === M.plasma) {
        const pv = w.air.pressure[w.air.map[i]];
        if (w.random() < (10 + pv) / 100) { w.changeType(i, M.plasma, t); return; }
        continue;
      }
      if (k === M.diamond || !roll) continue;
      const original = k;
      const timer = w.meltProduct[i] > 0 ? w.meltProduct[i] + 1 : 0;
      const form = w.temp[j] < 31.85 ? M.vrss : w.temp[j] > 399.85 ? M.vrsg : M.virs;
      w.changeType(j, form, w.temp[j]);
      w.meltProduct[j] = timer;
      w.content[j] = original;
    }
  }
};
rules[M.virs] = virusStep;
rules[M.vrss] = virusStep;
rules[M.vrsg] = virusStep;

// TPT's portal-and-wireless trio, on temperature channels: a 100-degree
// band counted from the cell's own temperature, the source's
// (temp−73.15)/100+1 over kelvin written here in the degrees Pyre keeps.
// The source PRTI buffers its guests in portalp — 80 slots a direction a
// channel — and PRTO drains the buffer when a neighbour stands open;
// Pyre delivers them direct: the IN portal hands each guest to the nearest
// OUT portal of the same channel and drops it into an empty cell beside
// it, and the queue forms by itself, because every guest waits at the rim
// until the trip finds room. One guest a step, as the source's drain rate
// reads in play; the spark-into-eight-bursts and the STOR hand-off are the
// source's buffer quirks and stay behind with it.
const portalChannel = (t: number) => Math.max(0, Math.min(100, Math.floor((t + 200) / 100) + 1));
rules[M.prti] = (w, i, t) => {
  const W = w.width, H = w.height, x = i % W, y = (i - x) / W;
  // The first unstuck guest within radius one.
  let guest = -1, gk = 0, gt = 0;
  for (let dy = -1; dy <= 1 && guest < 0; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const j = ny * W + nx;
      const k = w.kind[j];
      if (!k || phase[k] === 'solid') continue;
      guest = j; gk = k; gt = w.temp[j];
      break;
    }
  }
  if (guest < 0) return;
  // The nearest OUT portal on the same channel.
  const chan = portalChannel(t);
  let out = -1, bestD = Infinity;
  for (let j = 0; j < w.kind.length; j++) {
    if (w.kind[j] !== M.prto || portalChannel(w.temp[j]) !== chan) continue;
    const dx = (j % W) - x, dy = ((j / W) | 0) - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; out = j; }
  }
  if (out < 0) return;
  // An empty cell beside it, or the trip does not happen and the guest waits.
  const ox = out % W, oy = (out / W) | 0;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = ox + dx, ny = oy + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const j = ny * W + nx;
      if (w.kind[j]) continue;
      w.set(j, gk as Material, gt);
      w.set(guest, M.empty);
      return;
    }
  }
};

// TPT's wifi: the wireless spark relay on temperature channels. A live
// krzem P beside a dome transmits on its channel; every other dome on the
// same channel receives and turns its own neighbours — krzem P, krzem N,
// insulated wire — into sparks with life 4's own span, as the source's
// receiver does. The source keeps the channel state in a global
// wireless[][] for the frame; Pyre reads it stateless, each dome asking
// the map whether a sender stands on its channel — the whole-map scan is
// the honest reading of "wireless". The sender's own neighbours are never
// sparked: in Pyre the sender IS the gate, and sparking it would eat the
// hand that feeds it.
rules[M.wifi] = (w, i, t) => {
  const W = w.width, H = w.height, x = i % W, y = (i - x) / W;
  const chan = portalChannel(t);
  const liveSender = (j: number) => {
    const sx = j % W, sy = (j / W) | 0;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = sx + dx, ny = sy + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const q = ny * W + nx;
        if (w.kind[q] === M.pSilicon && w.chargeUntil[q] > w.tick) return true;
      }
    }
    return false;
  };
  if (liveSender(i)) return; // this dome transmits; its gate must survive
  // Any sender on the channel lights this dome's neighbours.
  let heard = false;
  for (let j = 0; j < w.kind.length && !heard; j++) {
    if (w.kind[j] !== M.wifi || j === i) continue;
    if (portalChannel(w.temp[j]) !== chan) continue;
    heard = liveSender(j);
  }
  if (!heard) return;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const j = ny * W + nx;
      const k = w.kind[j];
      if ((k === M.pSilicon || k === M.nSilicon || k === M.wire) && !w.life[j]) w.set(j, M.spark);
    }
  }
};

// TPT's EMP: the solid that kills live electronics. A spark beside it arms
// it — the source's life 220, engine-spent, decor for the frame — and the
// armed EMP fires the master's global pass: every cell holding a pulse,
// every active switch and every spark on the map takes the temperature
// shock, the source's binomial spikes of up to three thousand degrees in
// both directions, and the circuits melt or freeze on the spot. The
// source's breakage half — metal into BMTL and BRMT, sparked semiconductors
// into BREC or NTCT — has no Pyre counterparts and stays behind; the
// spark's own life-3 freshness is not tracked either, Pyre's sparks being
// its sparks at any age. The shock is the whole truth of EMP here.
rules[M.emp] = (w, i) => {
  if (w.life[i] > 0) return; // the armed countdown is decor until it runs out
  const W = w.width, x = i % W, y = (i - x) / W;
  let sparked = false;
  for (let dy = -1; dy <= 1 && !sparked; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= w.height) continue;
      if (w.kind[ny * W + nx] === M.spark) { sparked = true; break; }
    }
  }
  if (!sparked) return;
  w.life[i] = 220;
  for (let j = 0; j < w.kind.length; j++) {
    const k = w.kind[j];
    if (!k) continue;
    const live = w.chargeUntil[j] > w.tick || (k === M.switch && w.content[j] === 1) || k === M.spark;
    if (!live) continue;
    w.temp[j] = clampTemperature(w.temp[j] + (w.random() - .5) * 6000);
  }
};

// TPT's TRON: the smart particle that travels in straight lines, avoids
// obstacles and grows with time. Painted, it is a head — a random heading
// in meltProduct, the source's tail length of four in latent, its birth
// counter in life. A step at a time the head looks ahead as far as its
// tail is long — empty cells and dying tails are open road, anything else
// a wall — picks the best of straight, one random side and the back
// (straight before side before back, strictly better, as the source
// compares), and with a two-in-340 wander turns aside for no reason at
// all. It births a new head one cell ahead carrying the heading, the tail
// length and a counter two higher, marks itself spent so the sweep does
// not walk it twice, and becomes the tail: its count is the tail length,
// and the age clock spends it down to LIFE_KILL. The head's counter grows
// two a step against the clock's one, and at one hundred the tail length
// rises and the counter resets — the snake grows with time. Crashing into
// an occupied cell or the edge of the map is death.
const TRON_DX = [-1, 0, 1, 0];
const TRON_DY = [0, -1, 0, 1];
rules[M.tron] = (w, i) => {
  if (!w.content[i]) return; // the tail lets the age clock spend it
  const W = w.width, H = w.height, x = i % W, y = (i - x) / W;
  let tailLen = w.latent[i];
  let dir = w.meltProduct[i];
  if (w.random() < 2 / 340) dir = (dir + (w.random() < .5 ? 1 : 3)) % 4; // the wander
  const sight = (d: number) => {
    let s = 0;
    let nx = x + TRON_DX[d], ny = y + TRON_DY[d];
    while (nx >= 0 && ny >= 0 && nx < W && ny < H && s < tailLen) {
      const j = ny * W + nx;
      const k = w.kind[j];
      if (!k) { s++; nx += TRON_DX[d]; ny += TRON_DY[d]; continue; }
      if (k === M.tron && !w.content[j] && w.life[j] < tailLen) { s++; nx += TRON_DX[d]; ny += TRON_DY[d]; continue; }
      break;
    }
    return s;
  };
  const first = sight(dir);
  const side = (dir + (w.random() < .5 ? 1 : 3)) % 4;
  const back = (side + 2) % 4;
  const second = sight(side);
  const last = sight(back);
  let chosen = dir;
  if (second > first) chosen = side;
  if (last > second && last > first) chosen = back;
  const nx = x + TRON_DX[chosen], ny = y + TRON_DY[chosen];
  if (nx < 0 || ny < 0 || nx >= W || ny >= H || w.kind[ny * W + nx]) { w.set(i, M.empty); return; } // the crash
  let life = w.life[i];
  if (life >= 100) { tailLen++; life = 5; } // the growth
  const j = ny * W + nx;
  w.set(j, M.tron);
  w.meltProduct[j] = chosen;
  w.latent[j] = tailLen;
  w.life[j] = life + 2;
  w.updated[j] = w.tick; // the new head waits its frame, as the source's WAIT does
  w.content[i] = 0;
  w.latent[i] = tailLen;
  w.life[i] = tailLen;
};

// TPT's proton: the lightest charge, TYPE_ENERGY in the source and the
// lightest gas here — Weight −1 against everything, so it rises like the
// lightest thing Pyre knows. A step at a time it pulls its block by 0.003
// of pressure, heats every neighbour a quarter of the way to its own
// temperature (the source's cell-mate pull, read across the grid's rim),
// quenches the sparks that touch it, destroys the solidified resist by
// mutual ruin, flashes a charged crystal — life over five — into a plasma
// at one step in ten, and lights the hot explosives it touches as fire,
// the source's Flammable-times-five boost and its pressure kick included.
// The TNT family is left to its own rules: the proton's heat walks them
// past their own detonation temperatures, and Pyre's TNT detonates where
// the source's deflagrates — better, and Pyre's own TNT. Deuterium beside
// it collapses on the source's roll — the pressure and the stored
// concentration over two hundred — into the neutron storm Pyre's
// deuterium already knows. And two protons meeting head-on with more than
// ten of combined speed share the collision: the one struck absorbs the
// energy into latent and the striker dies, and the absorber climbs the
// source's accelerator ladder on its next turn — CO2 past fifty, oxygen
// past a hundred, plasma past two hundred and fifty, polonium past three
// hundred and ten, uranium past four hundred and twenty, plutonium past
// seven hundred, and past half a million the singularity itself, or
// anti-matter when tungsten stands beside it. Freshly created protons
// carry the create's two units of speed, which is below the ladder's
// threshold — like the source, the accelerator wants real work: ACEL's
// multiplied momentum is the honest way to feed it. Alone in the void the
// fuel of 680 burns down and the proton dies; beside matter, it lives.
// The source's EXOT marking, the seed gene-swapping and the spark-cycle
// life guard have no Pyre readings and stay behind.
rules[M.prot] = (w, i, t) => {
  const W = w.width, H = w.height, x = i % W, y = (i - x) / W;
  w.air.push(w.air.map[i], -.003);
  let alone = true;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const j = ny * W + nx;
      const k = w.kind[j];
      if (!k) continue;
      // The chamber's own walls are structure, not matter: a proton
      // leaning on the ceiling is alone in the void, as the source's
      // "not inside an element" means.
      if (k === M.wall || k === M.gravWall) continue;
      alone = false;
      if (k === M.spark) { w.set(j, M.empty); continue; } // the quench
      if (k === M.deuterium) {
        const pv = w.air.pressure[w.air.map[j]];
        if (w.random() < Math.max(0, (-(pv - 4) + w.life[j] / 100)) / 200) {
          deutExplosion(w, j);
          return;
        }
        continue;
      }
      if (k === M.lcrv && w.life[j] > 5 && w.random() < 1 / 10) {
        w.changeType(i, M.plasma, t); // the charged crystal's flash
        return;
      }
      if (k === M.wifi) {
        const shift = t < -100 ? -1000 : t < 0 ? -100 : t > 200 ? 1000 : t > 100 ? 100 : 0;
        if (shift) w.temp[j] = clampTemperature(w.temp[j] + shift);
        continue;
      }
      if (k === M.rsss) { w.set(j, M.empty); w.set(i, M.empty); return; } // the mutual ruin
      if (k === M.prot) {
        // The head-on collision: both moving towards each other, together
        // over the source's ten.
        const toward = w.drift[i] * dx + w.fall[i] * dy;
        const back = w.drift[j] * dx + w.fall[j] * dy;
        if (toward > 0 && back < 0) {
          const v = w.drift[i] ** 2 + w.fall[i] ** 2 + w.drift[j] ** 2 + w.fall[j] ** 2;
          if (v > 10) {
            w.latent[j] += v; // the absorber keeps the energy
            w.set(i, M.empty); // the striker dies
            return;
          }
        }
      }
      // The heat: a quarter of the gap, every step, as the source pulls.
      w.temp[j] = clampTemperature(w.temp[j] + (t - w.temp[j]) / 4);
      // The hot proton lights the flammables around it.
      if (t > 500 && (FLAMMABLE[k] > 0 || EXPLOSIVE[k])) {
        w.changeType(j, M.fire, w.temp[j] + FLAMMABLE[k] * 5);
        w.air.push(w.air.map[j], .5);
      }
    }
  }
  // The accelerator ladder comes first: absorbed energy climbs into
  // heavier matter, and the striker's death leaves the absorber alone —
  // the countdown must not swallow the transmutation.
  const energy = w.latent[i];
  if (energy > 0) {
    let element: Material;
    if (energy > 500000) {
      element = M.sing;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy;
          if (nx >= 0 && ny >= 0 && nx < W && ny < H && w.kind[ny * W + nx] === M.tungsten) element = M.antiMatter;
        }
      }
    } else if (energy > 700) element = M.plutonium;
    else if (energy > 420) element = M.uranium;
    else if (energy > 310) element = M.polo;
    else if (energy > 250) element = M.plasma;
    else if (energy > 100) element = M.oxygen;
    else if (energy > 50) element = M.co2;
    else element = M.nobleGas;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const j = ny * W + nx;
        if (w.kind[j]) continue;
        w.set(j, element, clampTemperature(100 * energy));
        w.set(i, M.empty);
        return;
      }
    }
    w.set(i, M.empty); // nowhere to land: the proton dies as the source's does
    return;
  }
  // Alone in the void, the fuel burns down.
  if (alone) {
    w.life[i] -= 1;
    if (w.life[i] <= 0) { w.set(i, M.empty); }
  }
};

// TPT's base: the corrosive alkaline liquor, its life the concentration —
// one to a hundred, born at the source's own seventy-six, and the age
// clock stands down for it as for the acids. Water dilutes it on one step
// in twenty — the water cell becomes base at half the concentration and
// pays the enthalpy of mixing in degrees — and the acid and the caustic
// both trade their lives for brine, the acid at fifty, the caustic dying
// outright. Past seventy the concentrated base saponifies oil into soap;
// past ten it rusts the solid conductors, the source's breakable metal
// becoming Pyre's rust, and slowly dissolves whatever the acid table says
// is softer than fifty, the roll running (50 − hardness) over a thousand.
// Molten rock under five of pressure yields mercury on one step in a
// thousand. The boiling runs above 120 degrees under five: the dilute end
// escapes as boyl on one step in twenty times one in concentration-plus-
// one, and what stays concentrates, paying the latent heat twenty over
// the new concentration. The freezing point sinks with concentration —
// below minus a quarter it is ice, and Pyre's ice thaws to water rather
// than back to base, the one honest loss of the port. The concentration
// diffuses between neighbouring base cells, two trades a step, half the
// gap or the whole of a single part.
rules[M.base] = (w, i, t) => {
  const W = w.width, H = w.height, x = i % W, y = (i - x) / W;
  let conc = w.life[i];
  if (conc < 1) conc = 1;
  if (conc > 100) conc = 100;
  w.life[i] = conc;
  const pv0 = w.air.pressure[w.air.map[i]];
  if (conc < 100 && pv0 < 5 && t > 120 && w.random() < 1 / 20) {
    if (w.random() < 1 / (conc + 1)) { w.changeType(i, M.boyl, t); return; }
    conc = Math.min(100, conc + 1);
    w.life[i] = conc;
    w.temp[i] = clampTemperature(w.temp[i] - 20 / conc);
  }
  if (t < -conc / 4) { w.changeType(i, M.ice, t); return; }
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const j = ny * W + nx;
      const k = w.kind[j];
      if (!k || k === M.base || k === M.salt || k === M.brine || k === M.boyl ||
          k === M.mercury || k === M.soap || k === M.cloner) continue;
      if (conc > 1 && (k === M.water || k === M.distilled || k === M.soda)) {
        if (w.random() < 1 / 20) {
          const saturh = Math.floor(conc / 2);
          w.changeType(j, M.base, w.temp[j] + saturh / 10);
          w.life[j] = saturh;
          conc -= saturh;
          w.life[i] = conc;
        }
        continue;
      }
      if (k === M.acid) {
        if (w.life[j] > 50 && conc > 0) { w.life[j]--; conc--; w.life[i] = conc; }
        if (w.life[j] <= 50) w.changeType(j, M.brine, w.temp[j]);
        if (conc <= 0) { w.changeType(i, M.brine, t); return; }
        continue;
      }
      if (k === M.caustic) {
        if (w.life[j] > 50 && conc > 0) { w.life[j]--; conc--; w.life[i] = conc; }
        if (w.life[j] <= 50) w.set(j, M.empty);
        if (conc <= 0) { w.changeType(i, M.brine, t); return; }
        continue;
      }
      if (conc >= 70 && k === M.oil) { w.changeType(i, M.soap, t); w.set(j, M.empty); return; }
      if (conc > 1 && k === M.goo) { w.changeType(j, M.gel, w.temp[j]); conc--; w.life[i] = conc; continue; }
      if (conc > 1 && k === M.crushedCoal) { w.changeType(j, M.gunpowder, w.temp[j]); conc--; w.life[i] = conc; continue; }
      if (k === M.lava && w.meltProduct[j] === M.rock && w.air.pressure[w.air.map[j]] >= 5 &&
          w.random() < 1 / 1000) {
        w.changeType(i, M.mercury, t); w.set(j, M.empty); return;
      }
      if (conc >= 10 && phase[k] === 'solid' && conducts(k, w.temp[j]) && w.random() < 1 / 10) {
        w.changeType(j, M.rust, w.temp[j]);
        conc--; w.life[i] = conc;
        continue;
      }
      const hard = acidVuln[k];
      if (hard > 0 && hard < 50 && conc >= 2 * hard && w.random() < (50 - hard) / 1000) {
        w.set(j, M.empty);
        conc = Math.max(1, conc - 2);
        w.life[i] = conc;
      }
    }
  }
  // The diffusion: two trades a step, half the gap or the whole of one part.
  for (let trade = 0; trade < 2; trade++) {
    const dx = Math.floor(w.random() * 3) - 1, dy = Math.floor(w.random() * 3) - 1;
    if (!dx && !dy) continue;
    const nx = x + dx, ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
    const j = ny * W + nx;
    if (w.kind[j] !== M.base) continue;
    const other = w.life[j];
    if (conc > other && conc > 1) {
      const gap = conc - other;
      const move = gap === 1 ? 1 : Math.floor(gap / 2);
      w.life[j] = other + move;
      w.life[i] = conc - move;
      conc -= move;
    }
  }
};

// TPT's boyle: the gas of Boyle's law. Its temperature is its pressure
// budget — the limit is the temperature over a hundred in kelvin — and
// every block it touches, its own and the eight around, is pushed up
// towards that limit at a thousandth of the gap a step, never pulled down:
// the gas grows as it warms and lets the room rise with it. Water beside
// it dissolves into fog on one step in thirty; oxygen joins on one in
// nine — the oxygen spent, the boyle turned to water and its block kicked
// up by two, the source's four on its wider scale.
rules[M.boyl] = (w, i, t) => {
  const W = w.width, H = w.height, x = i % W, y = (i - x) / W;
  const limit = (t + 273.15) / 100;
  const seen = new Set<number>();
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const a = w.air.map[ny * W + nx];
      if (seen.has(a)) continue;
      seen.add(a);
      if (w.air.pressure[a] < limit) w.air.relax(a, limit, .001);
    }
  }
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const j = ny * W + nx;
      const k = w.kind[j];
      if (!k) continue;
      if (k === M.water) {
        if (w.random() < 1 / 30) w.changeType(j, M.fog, w.temp[j]);
      } else if (k === M.oxygen && w.random() < 1 / 9) {
        w.set(j, M.empty);
        w.changeType(i, M.water, t);
        w.air.push(w.air.map[i], 2);
        return;
      }
    }
  }
};

// TPT's mercury: the liquid metal whose volume changes with temperature.
// Every drop carries a condensed-volume count; cold mercury holds more of it
// (the source's maxtmp = 10000/(T+1) − 1 over kelvin) and soaks its
// neighbours up on a third of the steps, while warm mercury holds less and
// splits the excess into fresh drops beside it — a pool gathers when chilled
// and spreads when heated. Pyre keeps the shape and drops the source's
// random dither on the cap; its fresh drops start at zero volume instead of
// ten, which only matters for mercury born above 720 °C.
rules[M.mercury] = (w, i, t) => {
  const max = Math.max(0, Math.floor(10000 / (t + 274.15)) - 1);
  const W = w.width, H = w.height, x = i % W, y = (i - x) / W;
  let held = w.content[i];
  if (held < max) {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if ((!dx && !dy) || x + dx < 0 || y + dy < 0 || x + dx >= W || y + dy >= H) continue;
        const j = (y + dy) * W + x + dx;
        if (w.kind[j] !== M.mercury) continue;
        if (held + w.content[j] + 1 > max || w.random() >= 1 / 3) continue;
        held += w.content[j] + 1;
        w.set(j, M.empty);
      }
    }
    w.content[i] = held;
  } else if (held > 0) {
    // The excess splits into fresh drops in the empty neighbours.
    for (let dy = -1; dy <= 1 && held > max; dy++) {
      for (let dx = -1; dx <= 1 && held > max; dx++) {
        if ((!dx && !dy) || x + dx < 0 || y + dy < 0 || x + dx >= W || y + dy >= H) continue;
        const j = (y + dy) * W + x + dx;
        if (w.kind[j]) continue;
        w.set(j, M.mercury, t, w.shade[i]);
        held--;
      }
    }
    w.content[i] = held;
  }
};

// TPT's acid and its caustic cousin: the source's Hardness is how eagerly a
// material dissolves, rolled out of 1000 against every neighbour within
// radius 2, with the acid paying (60 − Hardness)·7 degrees of heat per bite
// and spending one of its 75 lives. Glass, the noble metals, quartz and
// diamond roll never; the structural machines are the table's zeros, the way
// the source protects CLNE and PCLN. Acid that meets a charge it cannot hold
// — nitro, C-4, gunpowder — sets both cells alight; acid meeting steam turns
// caustic one two-hundred-fiftieth of the steps; lithium gives up its
// hydrogen instead of dying. Spent acid (life ≤ 50) dies on the first thing
// it cannot dissolve, and acid within two cells trades life with acid, so a
// pool keeps its young. Caustic is the same eater as a gas, minus the charge
// trigger and the lithium quirk, plus TPT's caustic's own diffusion.
const acidTouch = (w: World, i: number, t: number, caustic: boolean) => {
  if (!w.life[i]) w.life[i] = 75;
  const W = w.width, H = w.height, x = i % W, y = (i - x) / W;
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const j = ny * W + nx;
      const k = w.kind[j];
      if (!k || k === M.acid || k === M.caustic) continue;
      if (!caustic && ACID_TRIGGER.has(k)) {
        // The source's pair rule: both cells become fire. Pyre gives the
        // flash a real flame's life and a shove of air instead of its four.
        const hot = Math.max(t, 1000);
        w.changeType(j, M.fire, hot);
        w.life[j] = 40 + Math.floor(w.random() * 40);
        w.changeType(i, M.fire, hot);
        w.life[i] = 40 + Math.floor(w.random() * 40);
        vent(w, j, .5);
        vent(w, i, .5);
        return;
      }
      if (!caustic && k === M.steam && w.random() < 1 / 250) {
        // Acid meeting steam turns caustic, its life rolling 25 to 74.
        w.changeType(i, M.caustic, t);
        w.life[i] = 25 + Math.floor(w.random() * 50);
        w.set(j, M.empty);
        return;
      }
      if (caustic && k === M.oilVapour) {
        // Caustic's one special: oil vapour over pressure collapses with it
        // into refrigerant gas; under pressure the vapour is simply left
        // alone — the source's else-if skips it, no dissolve roll.
        if (w.air.pressure[w.air.map[j]] > REFRIG_TRIP) {
          w.changeType(i, M.refrigGas, t);
          w.changeType(j, M.refrigGas, t);
        }
        continue;
      }
      const vuln = acidVuln[k];
      if (vuln > 0 && w.life[i] > 50 && w.random() * 1000 < vuln) {
        w.temp[i] = clampTemperature(w.temp[i] + Math.max(0, (60 - vuln) * 7));
        w.life[i]--;
        if (!caustic && k === M.lithium) w.set(j, M.hydrogen, Math.max(w.temp[j], 60));
        else w.set(j, M.empty);
        continue;
      }
      if (w.life[i] <= 50) { w.set(i, M.empty); return; }
    }
  }
  // Two life trades a step with an acid within two cells: the young feed
  // the old, so a pool spends its budget as one body.
  for (let trade = 0; trade < 2; trade++) {
    const rx = Math.floor(w.random() * 5) - 2, ry = Math.floor(w.random() * 5) - 2;
    if (!rx && !ry) continue;
    const nx = x + rx, ny = y + ry;
    if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
    const j = ny * W + nx;
    if (w.kind[j] !== (caustic ? M.caustic : M.acid)) continue;
    if (w.life[i] <= w.life[j] || !w.life[i]) continue;
    const d = w.life[i] - w.life[j];
    if (d === 1) { w.life[j]++; w.life[i]--; }
    else { w.life[j] += d >> 1; w.life[i] -= d >> 1; }
  }
};
rules[M.acid] = (w, i, t) => { acidTouch(w, i, t, false); };
rules[M.caustic] = (w, i, t) => { acidTouch(w, i, t, true); };

// TPT's refrigerant pair: the gas RFRG and its hidden liquid RFGL share one
// update — every step the particle's kelvin temperature rides the pressure,
// (p+257)/(p_old+257) over the source's ±256 where the floor is 0 bar — so
// compression heats and expansion cools, a heat pump with a phase change.
// The pair sits at equilibrium a touch above ambient: the source's pv 2,
// mapped to 1 at Pyre's ±12 the way the small triggers map — liquid boils
// away below it, gas condenses above. The source's gravity gate on the
// boiling (a strong field holds the liquid) has no Pyre counterpart:
// stabiliser fields move particles, not phases. Caustic gas meeting oil
// vapour over the source's pv 3 — Pyre's 1.5 — collapses both cells into
// refrigerant gas, the conversion the acid entry deferred for lack of the
// element. Pyre's phase change resets the pressure memory with the particle
// (set() zeroes every field), one step without scaling after each swap of
// state; the source's tmp rides through.
const REFRIG_BAR = 12;
const REFRIG_EQ = 1;
const REFRIG_TRIP = 1.5;
const refrigerantStep = (w: World, i: number) => {
  const p = w.air.pressure[w.air.map[i]];
  const old = w.latent[i];
  if (!old) { w.latent[i] = p; return; } // first sight: remember, don't scale
  w.temp[i] = clampTemperature((w.temp[i] + 273.15) * (p + REFRIG_BAR) / (old + REFRIG_BAR) - 273.15);
  w.latent[i] = p;
};
rules[M.refrigLiquid] = (w, i) => {
  refrigerantStep(w, i);
  if (w.air.pressure[w.air.map[i]] < REFRIG_EQ) w.changeType(i, M.refrigGas, w.temp[i]);
};
rules[M.refrigGas] = (w, i) => {
  refrigerantStep(w, i);
  if (w.air.pressure[w.air.map[i]] > REFRIG_EQ) w.changeType(i, M.refrigLiquid, w.temp[i]);
};

// TPT BOMB: any eight-neighbour it does not recognise dies and detonates it —
// a radius-8 kill core, every cell of it vented, and a radius-9 ring of spark
// shrapnel into whatever the core left empty. TPT keeps two whitelists here:
// bombs do not trigger each other, but the core does kill them; only the
// instruments and structural walls survive the blast.
const BOMB_TOUCH = Uint8Array.from(materials, (_, k) =>
  k === M.bomb || k === M.spark || k === M.cloner || k === M.drain ? 1 : 0);
const BOMB_KILL = Uint8Array.from(materials, (_, k) =>
  k === M.cloner || k === M.drain || k === M.wall || k === M.gravWall || k === M.frame ? 1 : 0);
rules[M.bomb] = (w, i) => {
  if (touches8(w, i, BOMB_TOUCH)) bombBlast(w, i);
};
function bombBlast(w: World, i: number) {
  const W = w.width, H = w.height, x = i % W, y = (i - x) / W;
  for (let dy = -8; dy <= 8; dy++) {
    for (let dx = -8; dx <= 8; dx++) {
      if (dx * dx + dy * dy > 64) continue;
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const j = ny * W + nx;
      if (w.kind[j] && !BOMB_KILL[w.kind[j]]) w.set(j, M.empty);
      vent(w, j, .1);
    }
  }
  for (let dy = -9; dy <= 9; dy++) {
    for (let dx = -9; dx <= 9; dx++) {
      if (dx * dx + dy * dy > 81) continue;
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const j = ny * W + nx;
      if (!w.kind[j]) {
        w.set(j, M.spark, Math.max(w.temp[j], 900));
        w.life[j] = 50;
        w.fall[j] = (w.random() - .5) * 2 - .8;
        w.drift[j] = (w.random() - .5) * 2;
      }
    }
  }
  w.set(i, M.empty);
}

// TPT GBMB: sticks to anything unrecognised, then pulls hard while its fuse
// burns through the first forty ticks and shoves harder for the last twenty.
// The gravity solver reads a switched-on pump, so the bomb borrows it: hot to
// attract, cold to repel, at TPT's 20-to-80 mass ratio.
const GBMB_SAFE = Uint8Array.from(materials, (_, k) =>
  k === M.bomb || k === M.gravityBomb || k === M.cloner || k === M.drain ? 1 : 0);
rules[M.gravityBomb] = (w, i) => {
  if (!w.life[i]) {
    if (touches8(w, i, GBMB_SAFE)) w.life[i] = 60;
    return;
  }
  // The gravity solver skips its sweep unless a pump counter is up, and the
  // counter only moves through set()/rebuild(): the fuse lights content
  // mid-step, so the rule raises it by hand and set() pays it back on death.
  if (!w.content[i]) { w.content[i] = 1; w.gravity.pumpCount++; }
  w.temp[i] = w.life[i] > 20 ? 25 : -80;
  if (--w.life[i] === 0) w.set(i, M.empty);
};

// TPT DMG: the demolition charge — a radius-25 blast that shoves particles
// and the air field outward and shatters what Pyre has a shattered form for.
const DMG_SAFE = Uint8Array.from(materials, (_, k) =>
  k === M.demolish || k === M.spark || k === M.cloner || k === M.drain ? 1 : 0);
rules[M.demolish] = (w, i) => {
  if (touches8(w, i, DMG_SAFE)) demolishBlast(w, i);
};
function demolishBlast(w: World, i: number) {
  const W = w.width, H = w.height, x = i % W, y = (i - x) / W;
  for (let dy = -25; dy <= 25; dy++) {
    for (let dx = -25; dx <= 25; dx++) {
      if (dx * dx + dy * dy > 625) continue;
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const j = ny * W + nx;
      vent(w, j, 1);
      const k = w.kind[j];
      if (!k) continue;
      // Shatter before the shove: changeType runs through set(), which zeroes
      // the velocity fields, so the push has to land last.
      if (k === M.glass) change(w, j, M.shards);
      else if (k === M.quartz) change(w, j, M.quartzDust);
      else if (k === M.wood) change(w, j, M.sawdust);
      else if (k === M.coal || k === M.crushedCoal) change(w, j, M.crushedCoal);
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      w.drift[j] = Math.max(-3, Math.min(3, w.drift[j] + dx / d * 1.4));
      w.fall[j] = Math.max(-3, Math.min(3, w.fall[j] + dy / d * 1.4));
      const a = w.air.map[j];
      w.air.u[a] = Math.max(-3, Math.min(3, w.air.u[a] + dx / d * 1.4));
      w.air.v[a] = Math.max(-3, Math.min(3, w.air.v[a] + dy / d * 1.4));
    }
  }
  w.set(i, M.empty);
}

// ---- Rays after The Powder Toy (ARAY, BRAY, CRAY, DRAY) ---------------------
// TPT's rays are static emitters that wake on a spark beside them and walk a
// beam away from the spark, cell by cell. Pyre has no second particle layer
// and no ctype on sparks, so the wake is a spark neighbour and the three modes
// TPT takes from the spark's ctype (destroy / nostop / make-sparks) stay out
// of this cluster; the beam itself is the shared walk below.

/** The eight-neighbour holding `k`, or -1. */
function find8(w: World, i: number, k: number) {
  const W = w.width, x = i % W, y = (i - x) / W;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if ((!dx && !dy) || x + dx < 0 || y + dy < 0 || x + dx >= W || y + dy >= w.height) continue;
      if (w.kind[i + dy * W + dx] === k) return i + dy * W + dx;
    }
  }
  return -1;
}

/** One cell along the beam, away from the wake spark; -1 at an edge. */
function rayStep(w: World, i: number, s: number) {
  const W = w.width, x = i % W, y = (i - x) / W;
  const sx = s % W, sy = (s - sx) / W;
  const dx = Math.sign(x - sx), dy = Math.sign(y - sy);
  if (!dx && !dy) return -1;
  const nx = x + dx, ny = y + dy;
  if (nx < 0 || ny < 0 || nx >= W || ny >= w.height) return -1;
  return ny * W + nx;
}

// TPT ARAY: empty cells catch a short-lived ray point, points re-light, and
// filters and fellow rays pass; anything else catches the spark and stops it.
rules[M.rayEmitter] = (w, i, t) => {
  const s = find8(w, i, M.spark);
  if (s < 0) return;
  for (let j = rayStep(w, i, s); j >= 0; j = rayStep(w, j, s)) {
    const k = w.kind[j];
    if (!k) { w.set(j, M.rayPoint, t); w.life[j] = 30; continue; }
    if (k === M.rayPoint) { w.life[j] = 30; continue; }
    if (k === M.filter || k === M.rayEmitter || k === M.particleRay || k === M.dupRay) continue;
    w.set(j, M.spark, Math.max(t, 900));
    break;
  }
};

// TPT CRAY: adopt the type of an ordinary neighbour when unset, then fire that
// matter along the beam until something stops it.
rules[M.particleRay] = (w, i, t) => {
  const s = find8(w, i, M.spark);
  if (s < 0) return;
  if (!w.meltProduct[i]) {
    for (let side = 0; side < 4; side++) {
      const j = w.neighbour(i, side);
      const k = j >= 0 ? w.kind[j] : 0;
      if (k && k !== M.spark && k !== M.rayEmitter && k !== M.rayPoint && k !== M.particleRay && k !== M.dupRay) {
        w.meltProduct[i] = k;
        break;
      }
    }
  }
  const ctype = w.meltProduct[i];
  if (!ctype) return;
  for (let j = rayStep(w, i, s); j >= 0; j = rayStep(w, j, s)) {
    const k = w.kind[j];
    if (!k) { w.set(j, ctype as Material, t); continue; }
    if (k === M.filter || k === M.rayEmitter || k === M.rayPoint || k === M.particleRay || k === M.dupRay) continue;
    break;
  }
};

// TPT DRAY: find the first matter ahead, then copy that run cell for cell two
// fields further along into whatever is free.
rules[M.dupRay] = (w, i, t) => {
  const s = find8(w, i, M.spark);
  if (s < 0) return;
  const W = w.width;
  const x = i % W, y = (i - x) / W;
  const dx = Math.sign(x - (s % W)), dy = Math.sign(y - (s - (s % W)) / W);
  if (!dx && !dy) return;
  let j = rayStep(w, i, s);
  while (j >= 0 && !w.kind[j]) j = rayStep(w, j, s);
  if (j < 0) return;
  const run = [j], kind = w.kind[j], temp = w.temp[j], life = w.life[j];
  for (let n = 1; n < 64; n++) {
    const k = rayStep(w, j, s);
    if (k < 0 || w.kind[k] !== kind) break;
    run.push(k);
    j = k;
  }
  for (const c of run) {
    const cx = c % W, cy = (c - cx) / W;
    const tx = cx + dx * 2, ty = cy + dy * 2;
    if (tx < 0 || ty < 0 || tx >= W || ty >= w.height) continue;
    const target = ty * W + tx;
    if (w.kind[target]) continue;
    w.set(target, kind as Material, temp);
    w.life[target] = life;
  }
};

// ---- Nuclear after The Powder Toy (NEUT, DEUT, AMTR, ISOZ, PLUT) ------------
// TPT's nuclear section leans on two particle kinds Pyre lacks — photons and
// heavy water — so the neutron's light flash becomes nothing extra and the
// water-moderation line drops out; isotope-Z's decay light becomes plasma.
// Everything else ports as written, the deuterium concentration included.

// TPT NEUT: a neutron flies on its own velocity until its long life runs out,
// touching matter in odd ways on the way. Pyre's gas feels the wind, so in a
// draught the neutron curves — documented deviation, still air is straight.
rules[M.neutron] = (w, i, t) => {
  if (!w.life[i]) {
    // create(): a random heading at one to two cells a step, life 480-960.
    const a = w.random() * Math.PI * 2;
    const r = 1 + w.random();
    w.drift[i] = Math.cos(a) * r;
    w.fall[i] = Math.sin(a) * r;
    w.life[i] = 480 + w.random() * 480;
    return;
  }
  const W = w.width, x = i % W, y = (i - x) / W;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if ((!dx && !dy) || x + dx < 0 || y + dy < 0 || x + dx >= W || y + dy >= w.height) continue;
      const j = i + dy * W + dx;
      const k = w.kind[j];
      if (!k) continue;
      if (k === M.deuterium) { deutExplosion(w, j); return; }
      if (k === M.plutonium) { fission(w, j); continue; }
      if (k === M.rsss) {
        // The neutron liquefies the solidified resist into its liquid and
        // is consumed doing it, as NEUT's own update says.
        w.changeType(j, M.rsst, w.temp[j]);
        w.set(i, M.empty);
        return;
      }
      if (k === M.yeast) change(w, j, M.deadYeast);
      else if (k === M.deadYeast) change(w, j, M.yeast);
      else if (k === M.dust) change(w, j, M.firework);
      else if (k === M.gunpowder) change(w, j, M.dust);
      else if (k === M.plant) change(w, j, M.wood);
    }
  }
};

// TPT's DeutExplosion: the stored concentration becomes neutrons at a fierce
// temperature, spread over free neighbours, with the pressure of the whole
// heap behind them.
function deutExplosion(w: World, j: number) {
  const n = Math.max(1, Math.min(340, Math.floor(w.life[j] / 50)));
  const temp = w.temp[j] + w.life[j] * 500;
  w.set(j, M.empty);
  vent(w, j, 12);
  for (let c = 0; c < n; c++) {
    let placed = -1;
    for (let side = 0; side < 4 && placed < 0; side++) {
      const k = w.neighbour(j, side);
      if (k >= 0 && !w.kind[k]) placed = k;
    }
    w.set(placed >= 0 ? placed : j, M.neutron, temp);
  }
}

// TPT's NEUT+PLUT: two thirds of the time the plutonium becomes lava or
// uranium at maximum temperature, a third of the time it splits again into a
// second neutron — that is the chain.
function fission(w: World, j: number) {
  vent(w, j, 12);
  w.changeType(j, w.random() < 2 / 3 ? M.lava : M.uranium, Math.max(w.temp[j], 1500));
  if (w.random() < .3) {
    for (let side = 0; side < 4; side++) {
      const k = w.neighbour(j, side);
      if (k >= 0 && !w.kind[k]) { w.set(k, M.neutron, 900); break; }
    }
  }
}

// TPT DEUT: the life field is concentration, not a countdown. Cold raises the
// ceiling (TPT's 10000/(temp+1)) and the pool absorbs neighbours into itself;
// over the ceiling it spills into free drops; touching drops even out.
rules[M.deuterium] = (w, i, t) => {
  if (!w.life[i]) w.life[i] = 10;
  const maxlife = Math.max(1, Math.floor(10000 / (t + 274)) - 1);
  if (w.life[i] < maxlife) {
    for (let side = 0; side < 4; side++) {
      const j = w.neighbour(i, side);
      if (j < 0 || w.kind[j] !== M.deuterium) continue;
      if (w.random() < 1 / 3 && w.life[j] <= maxlife - w.life[i] - 1) {
        w.life[i] += w.life[j] + 1;
        w.set(j, M.empty);
      }
    }
  } else {
    for (let side = 0; side < 4; side++) {
      const j = w.neighbour(i, side);
      if (j >= 0 && !w.kind[j] && w.life[i] >= 1) {
        w.set(j, M.deuterium, t);
        w.life[j] = 0;
        w.life[i]--;
      }
    }
  }
  for (let side = 0; side < 4; side++) {
    const j = w.neighbour(i, side);
    if (j < 0 || w.kind[j] !== M.deuterium) continue;
    const d = w.life[i] - w.life[j];
    if (d > 0) { w.life[i] -= Math.max(1, d >> 1); w.life[j] += Math.max(1, d >> 1); }
    else if (d < 0) { w.life[i] += Math.max(1, -d >> 1); w.life[j] -= Math.max(1, -d >> 1); }
  }
};

// TPT AMTR: four contacts with anything unrecognised and it is gone; every
// contact kills its neighbour (nine times in ten) and sits the pressure down.
const AMTR_SAFE = Uint8Array.from(materials, (_, k) =>
  k === M.antiMatter || k === M.cloner || k === M.drain ? 1 : 0);
rules[M.antiMatter] = (w, i, t) => {
  const W = w.width, x = i % W, y = (i - x) / W;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if ((!dx && !dy) || x + dx < 0 || y + dy < 0 || x + dx >= W || y + dy >= w.height) continue;
      const j = i + dy * W + dx;
      const k = w.kind[j];
      if (!k || AMTR_SAFE[k]) continue;
      w.life[i]++;
      vent(w, i, -2);
      if (w.random() < .9) w.set(j, M.empty);
      if (w.life[i] >= 4) { w.set(i, M.empty); vent(w, i, -2); return; }
    }
  }
};

// TPT ISOZ: radioactive liquid that decays into a flash under negative
// pressure. Pyre has no photon particle, so the flash becomes plasma.
rules[M.isotopeZ] = (w, i, t) => {
  const p = w.air.pressure[w.air.map[i]];
  if (p >= -0.05) return;
  if (w.random() < (1 / 200) * Math.min(1, -4 * p / 1000)) {
    w.changeType(i, M.plasma, Math.max(t, 1000));
  }
};

export function reactSubstance(w: World, i: number, k: Material, t: number, p: number) {
  rules[k]?.(w, i, t, p);
}
