/**
 * The storyteller. It feels how tense the world is and every half a minute or
 * so sends something its way: trouble to a sleepy one, relief to one on its
 * knees. Beats only set things in motion; what comes of them is up to the
 * people who live there.
 */

import type { City, CreatureKind, Kingdom, Party, PartyKind, RaceType, Unit } from '../game/types.ts';
import { dropMeteor, openCrater, quake } from './blasts.ts';
import { record } from './chronicle.ts';
import { nearestCity } from './cities.ts';
import { halo, ring, shake } from './effects.ts';
import { findLanding, seaIsOpen, setSail } from './fleet.ts';
import { formParty } from './parties.ts';
import { enlighten } from './realms.ts';
import { SIDE, eachNear, isGround, isTree, pick, refreshRegions, setFire, tileAt, touch, type Sim } from './sim.ts';
import { omenIs } from './sky.ts';
import { ADULT_AGE, crownHero, die, emote, setRole, spawn } from './units.ts';
import { declareWar, formOrJoinAlliance, relationOf, remember } from './wars.ts';
import { erupt, wildSpot } from './wilds.ts';

type Mood = 'trouble' | 'relief' | 'change';

interface Beat {
  id: string;
  mood: Mood;
  weight: number;
  /** World seconds before it may come again. */
  rest: number;
  /** Earliest moment, in world seconds. */
  after?: number;
  /** How much it stirs the world. */
  stir: number;
  /** Do it. False when the world has no place for it now. */
  tell: (sim: Sim) => boolean;
}

const RACES: readonly RaceType[] = ['humans', 'elves', 'dwarves', 'orcs'];

const BEATS: readonly Beat[] = [
  { id: 'wolves', mood: 'trouble', weight: 3, rest: 90, stir: 8, tell: wolves },
  { id: 'bandits', mood: 'trouble', weight: 3, rest: 110, after: 50, stir: 14, tell: bandits },
  { id: 'undead', mood: 'trouble', weight: 2.2, rest: 170, after: 100, stir: 20, tell: undead },
  { id: 'horde', mood: 'trouble', weight: 2.4, rest: 230, after: 170, stir: 28, tell: seaHorde },
  { id: 'plague', mood: 'trouble', weight: 1.8, rest: 220, after: 130, stir: 18, tell: plague },
  { id: 'wildfire', mood: 'trouble', weight: 1.8, rest: 120, after: 30, stir: 10, tell: wildfire },
  { id: 'dragon', mood: 'trouble', weight: 1.7, rest: 340, after: 200, stir: 30, tell: dragon },
  { id: 'rift', mood: 'trouble', weight: 1.3, rest: 320, after: 240, stir: 28, tell: rift },
  { id: 'eruption', mood: 'trouble', weight: 1.4, rest: 210, after: 90, stir: 16, tell: eruption },
  { id: 'earthquake', mood: 'trouble', weight: 0.9, rest: 280, after: 140, stir: 16, tell: earthquake },
  { id: 'unrest', mood: 'trouble', weight: 1.6, rest: 150, after: 120, stir: 12, tell: unrest },
  { id: 'assassin', mood: 'trouble', weight: 1.3, rest: 260, after: 150, stir: 24, tell: assassin },
  { id: 'cult', mood: 'trouble', weight: 0.9, rest: 280, after: 160, stir: 12, tell: cult },

  { id: 'meteor', mood: 'change', weight: 1.5, rest: 170, after: 60, stir: 12, tell: meteor },
  { id: 'wanderers', mood: 'change', weight: 2.4, rest: 110, after: 20, stir: 2, tell: wanderers },
  { id: 'relic', mood: 'change', weight: 1.6, rest: 150, after: 60, stir: 2, tell: relic },

  { id: 'gold_rush', mood: 'relief', weight: 2, rest: 130, stir: -4, tell: goldRush },
  { id: 'festival', mood: 'relief', weight: 2, rest: 100, after: 40, stir: -8, tell: festival },
  { id: 'wedding', mood: 'relief', weight: 1.8, rest: 160, after: 80, stir: -10, tell: wedding },
  { id: 'sage', mood: 'relief', weight: 1.6, rest: 140, after: 40, stir: -4, tell: sage },
  { id: 'herds', mood: 'relief', weight: 1.6, rest: 110, stir: -4, tell: herds },
];

/** Once a second: read the mood of the world and, when the time has come, act on it. */
export function stepDirector(sim: Sim): void {
  const { world } = sim;
  const { story } = world;
  story.tension += (pressure(sim) - story.tension) * 0.05;
  // Nobody to tell a story to: an empty canvas is left in peace.
  if (world.kingdoms.length === 0) {
    story.nextBeat = Math.max(story.nextBeat, 10);
    return;
  }
  story.nextBeat -= 1;
  if (story.nextBeat > 0) return;
  story.nextBeat = 15 + sim.rand() * 17 + story.tension * 0.12;

  const wanted: Mood | null = story.tension > 58 ? 'relief' : story.tension < 30 ? 'trouble' : null;
  const pool = BEATS.filter((b) => world.time >= (b.after ?? 0) && world.time - (story.told[b.id] ?? -9999) >= b.rest);
  for (let tries = 0; tries < 7 && pool.length > 0; tries++) {
    let total = 0;
    const weigh = (b: Beat): number => b.weight * (wanted === null || b.mood === 'change' ? 1 : b.mood === wanted ? 2.2 : 0.35);
    for (const b of pool) total += weigh(b);
    let roll = sim.rand() * total;
    let chosen = pool[0];
    for (const b of pool) {
      roll -= weigh(b);
      if (roll <= 0) {
        chosen = b;
        break;
      }
    }
    if (chosen.tell(sim)) {
      story.told[chosen.id] = world.time;
      story.tension = Math.max(0, Math.min(100, story.tension + chosen.stir));
      return;
    }
    pool.splice(pool.indexOf(chosen), 1);
  }
  story.nextBeat = 6;
}

/** Where the tension settles if nothing else happens. */
function pressure(sim: Sim): number {
  const { world } = sim;
  let sum = 0;
  for (const war of world.activeWars) sum += 11 + Math.min(16, (war.attackerCasualties + war.defenderCasualties) * 0.3);
  for (const city of world.cities) sum += (city.captureProgress > 0 ? 9 : 0) + (city.plague > 0 ? 9 : 0);
  sum += ((sim.census.zombie ?? 0) + (sim.census.skeleton ?? 0) + (sim.census.demon ?? 0) * 3) * 0.7;
  sum += (sim.census.dragon ?? 0) * 16 + Math.min(20, sim.fires.length * 0.1);
  for (const k of world.kingdoms) if (k.famine > 8) sum += 6;
  return Math.min(100, sum);
}

// --------------------------------------------------------------- helpers ---

function someCity(sim: Sim, least = 0, accept: (city: City) => boolean = () => true): City | null {
  const cities = sim.world.cities.filter((c) => c.population >= least && accept(c));
  return cities.length > 0 ? pick(sim, cities) : null;
}

/** Ground out of sight of a town but on the same land, 18 to 38 tiles away; -1 if there is none. */
function outskirts(sim: Sim, city: City, near = 18, far = 38): number {
  refreshRegions(sim);
  const home = sim.region[city.ty * sim.w + city.tx];
  let best = -1;
  let bestGap = 9;
  for (let t = 0; t < 50; t++) {
    const a = sim.rand() * Math.PI * 2;
    const d = near + sim.rand() * (far - near);
    const x = Math.round(city.tx + Math.cos(a) * d);
    const y = Math.round(city.ty + Math.sin(a) * d);
    if (x < 3 || y < 3 || x >= sim.w - 3 || y >= sim.h - 3) continue;
    const i = y * sim.w + x;
    if (!isGround(sim, i) || sim.region[i] !== home) continue;
    const town = nearestCity(sim, x, y);
    const gap = town ? Math.hypot(town.tx - x, town.ty - y) : 99;
    if (gap > bestGap) {
      bestGap = gap;
      best = i;
      if (gap > 20) break;
    }
  }
  return best;
}

/** A band of `count` creatures around a tile, marching on a town. */
function band(sim: Sim, kind: PartyKind, side: number, at: number, goal: City, count: number, creature: () => CreatureKind): Party | null {
  const members: Unit[] = [];
  for (let n = 0; n < count; n++) {
    const x = (at % sim.w) + 0.5 + (sim.rand() - 0.5) * 4;
    const y = Math.floor(at / sim.w) + 0.5 + (sim.rand() - 0.5) * 4;
    const dry = isGround(sim, tileAt(sim, x, y));
    const u = spawn(sim, creature(), dry ? x : (at % sim.w) + 0.5, dry ? y : Math.floor(at / sim.w) + 0.5, { quiet: true });
    if (u.role === 'villager') setRole(sim, u, sim.rand() < 0.35 ? 'archer' : 'soldier');
    u.side = side;
    members.push(u);
  }
  return formParty(sim, { kind, members, side, goalCity: goal, muster: 3 });
}

/** Bands grow with the world, so they matter in the tenth year as in the hundredth. */
function scale(sim: Sim, base: number, cap: number): number {
  return Math.round(Math.min(cap, base + sim.people * 0.022));
}

// --------------------------------------------------------------- trouble ---

function wolves(sim: Sim): boolean {
  if (sim.world.wildlife === false) return false;
  const city = someCity(sim, 8);
  const at = city ? outskirts(sim, city) : -1;
  if (!city || at < 0) return false;
  if (!band(sim, 'pack', SIDE.predator, at, city, scale(sim, 5, 14), () => 'wolf')) return false;
  record(sim, 'wolf_pack', 'disaster', 1, { city: city.name }, at % sim.w, at / sim.w);
  return true;
}

function bandits(sim: Sim): boolean {
  const city = someCity(sim, 14);
  const at = city ? outskirts(sim, city) : -1;
  if (!city || at < 0) return false;
  const race = pick(sim, RACES);
  const party = band(sim, 'bandits', SIDE.raider, at, city, scale(sim, 7, 28), () => race);
  if (!party) return false;
  record(sim, 'bandits', 'disaster', 2, { city: city.name, captain: party.name, size: party.size }, party.x, party.y);
  return true;
}

function undead(sim: Sim): boolean {
  const city = someCity(sim, 12);
  if (!city) return false;
  refreshRegions(sim);
  const home = sim.region[city.ty * sim.w + city.tx];
  const grave = sim.graves.find((g) => sim.region[g] === home && Math.hypot((g % sim.w) - city.tx, g / sim.w - city.ty) > 12);
  const at = grave ?? outskirts(sim, city);
  if (at < 0) return false;
  const party = band(sim, 'undead', SIDE.dark, at, city, scale(sim, 9, 34) + (omenIs(sim, 'black_sun') ? 8 : 0), () => (sim.rand() < 0.4 ? 'skeleton' : 'zombie'));
  if (!party) return false;
  record(sim, 'undead_rise', 'disaster', 3, { city: city.name, size: party.size }, party.x, party.y);
  ring(sim.world, party.x, party.y, 9, '#84cc16');
  return true;
}

/** Sails on the horizon: raiders from beyond the map, looking for a home. */
function seaHorde(sim: Sim): boolean {
  if (!seaIsOpen(sim)) return false;
  refreshRegions(sim);
  const sea = edgeOfSea(sim);
  if (sea < 0) return false;
  const seaRegion = sim.seaRegion[sea];
  const city = someCity(sim, 12, (c) => findLanding(sim, c.ty * sim.w + c.tx, seaRegion) !== null);
  if (!city) return false;
  const landing = findLanding(sim, city.ty * sim.w + city.tx, seaRegion);
  if (!landing) return false;
  const race = pick(sim, RACES);
  const crew: Unit[] = [];
  const count = scale(sim, 16, 60);
  for (let n = 0; n < count; n++) {
    const u = spawn(sim, race, (sea % sim.w) + 0.5, Math.floor(sea / sim.w) + 0.5, { quiet: true, role: n === 0 ? 'king' : sim.rand() < 0.3 ? 'archer' : 'soldier' });
    u.weaponTier = sim.world.year > 40 ? 2 : 1;
    u.side = SIDE.raider;
    crew.push(u);
  }
  const party = formParty(sim, { kind: 'horde', members: crew, side: SIDE.raider, goalCity: city });
  if (!party) return false;
  setSail(sim, party, crew, sea, landing, { kingdomId: 0, race, cityId: 0 });
  record(sim, 'horde_sighted', 'war', 3, { captain: party.name, size: count, city: city.name }, sea % sim.w, sea / sim.w);
  sim.sound({ kind: 'war', x: sea % sim.w, y: sea / sim.w });
  return true;
}

function edgeOfSea(sim: Sim): number {
  for (let t = 0; t < 60; t++) {
    const side = Math.floor(sim.rand() * 4);
    const x = side === 0 ? 3 : side === 1 ? sim.w - 4 : 3 + Math.floor(sim.rand() * (sim.w - 6));
    const y = side === 2 ? 3 : side === 3 ? sim.h - 4 : 3 + Math.floor(sim.rand() * (sim.h - 6));
    const i = y * sim.w + x;
    if (sim.sail[i] !== 0 && sim.regionSize[sim.seaRegion[i]] > 600) return i;
  }
  return -1;
}

function plague(sim: Sim): boolean {
  const city = someCity(sim, 20, (c) => c.plague === 0);
  if (!city) return false;
  city.plague = 20;
  let sick = 0;
  for (const u of sim.world.units) {
    if (u.cityId !== city.id || u.sick !== 0 || u.hp <= 0 || u.onBoat) continue;
    u.sick = 22 + sim.rand() * 10;
    if (++sick >= 4) break;
  }
  record(sim, 'plague', 'disaster', 3, { city: city.name }, city.tx, city.ty);
  return sick > 0;
}

function wildfire(sim: Sim): boolean {
  if (sim.world.weather.state !== 'clear') return false;
  for (let t = 0; t < 80; t++) {
    const i = Math.floor(sim.rand() * sim.n);
    if (!isTree(sim.world.tiles[i].flora)) continue;
    const x = i % sim.w;
    const y = Math.floor(i / sim.w);
    const town = nearestCity(sim, x, y);
    if (!town || Math.hypot(town.tx - x, town.ty - y) > 26) continue;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const j = tileAt(sim, x + dx, y + dy);
      if (isTree(sim.world.tiles[j].flora)) setFire(sim, j, 5 + sim.rand() * 4);
    }
    record(sim, 'wildfire', 'disaster', 2, { city: town.name }, x, y);
    return true;
  }
  return false;
}

function dragon(sim: Sim): boolean {
  if ((sim.census.dragon ?? 0) >= (sim.people > 700 ? 2 : 1) || sim.people < 70) return false;
  let at = -1;
  for (let t = 0; t < 120 && at < 0; t++) {
    const i = Math.floor(sim.rand() * sim.n);
    const type = sim.world.tiles[i].type;
    if (type === 'mountain' || type === 'snow_peak') at = i;
  }
  if (at < 0) at = wildSpot(sim, 24);
  if (at < 0) return false;
  spawn(sim, 'dragon', (at % sim.w) + 0.5, Math.floor(at / sim.w) + 0.5);
  record(sim, 'dragon_wakes', 'disaster', 3, {}, at % sim.w, at / sim.w);
  shake(sim.world, 0.3);
  sim.sound({ kind: 'war', x: at % sim.w, y: at / sim.w });
  return true;
}

function rift(sim: Sim): boolean {
  const city = someCity(sim, 16);
  const at = city ? outskirts(sim, city, 16, 30) : -1;
  if (!city || at < 0) return false;
  const cx = at % sim.w;
  const cy = Math.floor(at / sim.w);
  for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
    const i = tileAt(sim, cx + dx, cy + dy);
    if (dx * dx + dy * dy > 16 || !isGround(sim, i) || sim.site[i] !== 0) continue;
    const tile = sim.world.tiles[i];
    tile.type = 'grass';
    tile.biome = 'infernal';
    if (tile.flora !== 'none') tile.flora = 'none';
    touch(sim, i);
  }
  const party = band(sim, 'demons', SIDE.dark, at, city, scale(sim, 5, 16), () => 'demon');
  if (!party) return false;
  record(sim, 'infernal_rift', 'disaster', 3, { city: city.name }, cx, cy);
  ring(sim.world, cx + 0.5, cy + 0.5, 12, '#dc2626', 4);
  shake(sim.world, 0.4);
  sim.sound({ kind: 'explosion', intensity: 0.7, x: cx, y: cy });
  return true;
}

function eruption(sim: Sim): boolean {
  let crater = sim.volcanoes.length > 0 ? pick(sim, sim.volcanoes) : -1;
  if (crater < 0) {
    // An old mountain remembers what it was.
    for (let t = 0; t < 200 && crater < 0; t++) {
      const i = Math.floor(sim.rand() * sim.n);
      if (sim.world.tiles[i].type === 'mountain') crater = i;
    }
    if (crater < 0) return false;
    openCrater(sim, crater % sim.w, Math.floor(crater / sim.w));
  }
  erupt(sim, crater, 1);
  record(sim, 'eruption', 'disaster', 3, {}, crater % sim.w, crater / sim.w);
  return true;
}

function earthquake(sim: Sim): boolean {
  const city = someCity(sim, 10);
  const at = city ? outskirts(sim, city, 9, 22) : -1;
  if (at < 0) return false;
  quake(sim, at % sim.w, Math.floor(at / sim.w), 20);
  return true;
}

function unrest(sim: Sim): boolean {
  const city = someCity(sim, 14, (c) => !c.isCapital && c.loyalty < 88);
  if (!city) return false;
  city.unrest = 45;
  city.loyalty = Math.max(0, city.loyalty - 20);
  record(sim, 'unrest', 'kingdom', 2, { city: city.name, realm: sim.kingdoms.get(city.kingdomId)?.name ?? '' }, city.tx, city.ty);
  return true;
}

/** A blade in the dark, and somebody to blame for it. */
function assassin(sim: Sim): boolean {
  const { kingdoms } = sim.world;
  const victims = kingdoms.filter((k) => k.population >= 24 && k.wars.length === 0 && (sim.units.get(k.kingId)?.hp ?? 0) > 0);
  if (victims.length === 0 || kingdoms.length < 2) return false;
  const victim = pick(sim, victims);
  const king = sim.units.get(victim.kingId)!;
  const suspects = kingdoms.filter((k) => k.id !== victim.id && k.population >= 16).sort((a, b) => relationOf(victim, a.id).opinion - relationOf(victim, b.id).opinion);
  const suspect = suspects[0];
  if (!suspect) return false;
  record(sim, 'assassination', 'war', 3, { name: king.name, realm: victim.name, enemy: suspect.name }, king.x, king.y);
  king.traits = king.traits.filter((t) => t !== 'immortal');
  die(sim, king);
  remember(sim, victim, suspect, -48);
  if (sim.rand() < 0.6) declareWar(sim, victim, suspect, 'revenge');
  return true;
}

function cult(sim: Sim): boolean {
  const city = someCity(sim, 24);
  if (!city) return false;
  let mad = 0;
  for (const u of sim.world.units) {
    if (u.cityId !== city.id || u.role !== 'villager' || u.age < ADULT_AGE || u.hp <= 0 || u.partyId !== 0 || u.onBoat) continue;
    u.traits.push('mad');
    u.side = SIDE.mad;
    u.foeId = 0;
    if (++mad >= 4 + sim.rand() * 3) break;
  }
  record(sim, 'cult', 'disaster', 2, { city: city.name }, city.tx, city.ty);
  return mad > 0;
}

// ---------------------------------------------------------------- change ---

function meteor(sim: Sim): boolean {
  const at = wildSpot(sim, 9);
  if (at < 0) return false;
  dropMeteor(sim, at % sim.w, Math.floor(at / sim.w), true);
  record(sim, 'meteor', 'disaster', 2, {}, at % sim.w, at / sim.w);
  return true;
}

/** A tribe without a flag. It joins its kin or plants a banner of its own. */
function wanderers(sim: Sim): boolean {
  if (sim.people >= sim.peopleCap) return false;
  const at = wildSpot(sim, 18);
  if (at < 0) return false;
  const present = new Set(sim.world.kingdoms.map((k) => k.race));
  const missing = RACES.filter((r) => !present.has(r));
  const race = missing.length > 0 && sim.rand() < 0.7 ? pick(sim, missing) : pick(sim, RACES);
  for (let n = 0; n < 11; n++) {
    const u = spawn(sim, race, (at % sim.w) + 0.5 + (sim.rand() - 0.5) * 3, Math.floor(at / sim.w) + 0.5 + (sim.rand() - 0.5) * 3, { quiet: true });
    u.social = n === 0 ? 46 : 100;
  }
  record(sim, 'wanderers', 'kingdom', 1, { race }, at % sim.w, at / sim.w);
  return true;
}

function relic(sim: Sim): boolean {
  const fighters = sim.world.units.filter((u) => u.kingdomId !== 0 && !u.hero && u.hp > 0 && !u.onBoat && (u.role === 'soldier' || u.role === 'archer'));
  if (fighters.length === 0) return false;
  const u = pick(sim, fighters);
  u.weaponTier = 3;
  crownHero(sim, u, true);
  halo(sim.world, u.x, u.y - 0.5, 16, 8, ['#fde047', '#7dd3fc']);
  record(sim, 'relic', 'kingdom', 2, { name: u.name, house: u.house, realm: sim.kingdoms.get(u.kingdomId)?.name ?? '' }, u.x, u.y);
  return true;
}

// ---------------------------------------------------------------- relief ---

function goldRush(sim: Sim): boolean {
  const city = someCity(sim, 6);
  if (!city) return false;
  let laid = 0;
  for (let t = 0; t < 60 && laid < 9; t++) {
    const a = sim.rand() * Math.PI * 2;
    const d = 5 + sim.rand() * 8;
    const i = tileAt(sim, city.tx + Math.cos(a) * d, city.ty + Math.sin(a) * d);
    const tile = sim.world.tiles[i];
    if (!isGround(sim, i) || sim.site[i] !== 0 || tile.road || tile.flora !== 'none') continue;
    tile.flora = sim.rand() < 0.65 ? 'gold_ore' : 'stone_ore';
    touch(sim, i);
    laid++;
  }
  if (laid < 3) return false;
  const info = sim.cityInfo.get(city.id);
  if (info) info.surveyedAt = -99;
  record(sim, 'gold_rush', 'kingdom', 2, { city: city.name }, city.tx, city.ty);
  return true;
}

function festival(sim: Sim): boolean {
  const city = someCity(sim, 14, (c) => c.festival <= 0 && c.captureProgress === 0 && c.plague === 0);
  if (!city) return false;
  city.festival = 32;
  city.unrest = 0;
  halo(sim.world, city.tx + 0.5, city.ty, 22, 10, ['#f472b6', '#fde047', '#7dd3fc']);
  record(sim, 'festival', 'peace', 1, { city: city.name }, city.tx, city.ty);
  return true;
}

function wedding(sim: Sim): boolean {
  const { kingdoms } = sim.world;
  const pairs: [Kingdom, Kingdom][] = [];
  for (const a of kingdoms) for (const b of kingdoms) {
    if (a.id < b.id && !a.wars.includes(b.id) && (a.allianceId === null || a.allianceId !== b.allianceId) && relationOf(a, b.id).opinion > -40) pairs.push([a, b]);
  }
  if (pairs.length === 0) return false;
  const [a, b] = pick(sim, pairs);
  remember(sim, a, b, 38);
  record(sim, 'royal_wedding', 'peace', 2, { realm: a.name, ally: b.name, house: a.house, other: b.house }, a.capitalX, a.capitalY);
  for (const k of [a, b]) {
    const seat = sim.cities.get(k.capitalCityId);
    if (seat) seat.festival = Math.max(seat.festival, 20);
  }
  if (sim.rand() < 0.5) formOrJoinAlliance(sim, a, b);
  return true;
}

function sage(sim: Sim): boolean {
  const { kingdoms } = sim.world;
  // The wise go where they are needed most.
  const realm = [...kingdoms].sort((a, b) => a.researchedTechs.length - b.researchedTechs.length)[0];
  if (!realm) return false;
  record(sim, 'sage', 'kingdom', 2, { realm: realm.name }, realm.capitalX, realm.capitalY);
  halo(sim.world, realm.capitalX + 0.5, realm.capitalY, 14, 8, ['#38bdf8', '#ffffff']);
  enlighten(sim, realm);
  return true;
}

function herds(sim: Sim): boolean {
  const city = someCity(sim, 6);
  const at = city ? outskirts(sim, city, 9, 18) : -1;
  if (!city || at < 0 || sim.world.wildlife === false) return false;
  const kind = pick(sim, ['sheep', 'cow', 'pig'] as const);
  for (let n = 0; n < 9; n++) spawn(sim, kind, (at % sim.w) + sim.rand() * 3 - 1, Math.floor(at / sim.w) + sim.rand() * 3 - 1, { quiet: true });
  const realm = sim.kingdoms.get(city.kingdomId);
  if (realm) realm.food += 30;
  eachNear(sim, city.tx, city.ty, 6, (u) => {
    if (u.cityId === city.id) emote(u, 'eat', 2);
  });
  record(sim, 'herds', 'kingdom', 1, { city: city.name }, at % sim.w, at / sim.w);
  return true;
}
