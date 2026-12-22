/**
 * Realms: how a crown is made, handed on, kept and lost.
 *
 * Each realm holds a council once a second (`stepRealm`): it studies, feeds
 * its people, watches the loyalty of far-off towns and sends settlers out.
 * Wars and treaties are the business of wars.ts.
 */

import type { City, DiplomacyTrait, Kingdom, RaceType, TechId, Unit } from '../game/types.ts';
import { record } from './chronicle.ts';
import { findTownSite, foundCity, infoOf, layHighway, nearestCity, razeCity, siteScore, storage, transferCity } from './cities.ts';
import { burst, halo, ring } from './effects.ts';
import { canSail, findLanding } from './fleet.ts';
import { houseName, realmName } from './names.ts';
import { formParty } from './parties.ts';
import { MAX_KINGDOMS, eachNear, isPerson, pick, refreshHostility, refreshRegions, tileAt, type Sim } from './sim.ts';
import { omenIs } from './sky.ts';
import { TECH_MAP, canAfford, eraOf, knows, openTechs, pay, type TechDefinition } from './tech.ts';
import { ADULT_AGE, emote, enlist, setRole } from './units.ts';
import { endWarsOf, leaveAlliance, openWar, remember } from './wars.ts';

/** Banner colours. Neighbouring entries differ in hue, so two young realms never look alike. */
const COLORS: readonly string[] = [
  '#60a5fa', '#f87171', '#4ade80', '#fbbf24', '#c084fc', '#2dd4bf', '#fb7185', '#a3e635',
  '#38bdf8', '#fb923c', '#818cf8', '#34d399', '#e879f9', '#facc15', '#f0abfc', '#22d3ee',
  '#fda4af', '#bef264', '#a78bfa', '#fdba74', '#67e8f9', '#d9f99d', '#f9a8d4', '#cbd5e1',
];

const TRAITS: Readonly<Record<RaceType, readonly DiplomacyTrait[]>> = {
  humans: ['mercantile', 'expansionist', 'diplomatic', 'militarist'],
  elves: ['peaceful', 'diplomatic', 'mercantile', 'expansionist'],
  dwarves: ['mercantile', 'peaceful', 'militarist', 'diplomatic'],
  orcs: ['militarist', 'expansionist', 'militarist', 'peaceful'],
};

export interface FoundingOptions {
  /** Who plants the banner; the strongest follower otherwise. */
  founder?: Unit;
  /** Rally homeless kin standing around. */
  band?: boolean;
  /** Everyone who comes along. */
  followers?: Unit[];
  /** Take over this city instead of founding one. */
  conquest?: City;
  parent?: Kingdom;
  silent?: boolean;
}

/** Raise a new banner. Null when the world has no room for another realm. */
export function foundRealm(sim: Sim, race: RaceType, tile: number, options: FoundingOptions = {}): Kingdom | null {
  const { world } = sim;
  let slot = 0;
  for (let s = 1; s <= MAX_KINGDOMS && slot === 0; s++) if (!sim.slots[s]) slot = s;
  if (slot === 0) return null;
  const { conquest } = options;
  if (!conquest && siteScore(sim, tile, race, 9) <= 0) return null;

  const followers = options.followers?.filter((u) => u.hp > 0) ?? [];
  if (options.band) {
    eachNear(sim, (tile % sim.w) + 0.5, Math.floor(tile / sim.w) + 0.5, 10, (u) => {
      if (u.kind === race && u.kingdomId === 0 && !u.traits.includes('mad')) followers.push(u);
    });
  }
  const founder = options.founder ?? leader(followers);
  const color = freeColor(sim);
  const kingdom: Kingdom = {
    id: world.nextId++,
    name: realmName(sim, race),
    race,
    color: wash(color),
    borderColor: color,
    slot,
    capitalX: tile % sim.w,
    capitalY: Math.floor(tile / sim.w),
    capitalCityId: 0,
    kingId: 0,
    house: founder?.house || houseName(sim, race),
    reign: 0,
    crownedAt: world.time,
    food: 45,
    wood: 34,
    stone: 14,
    gold: 8,
    population: followers.length,
    soldiers: 0,
    tileCount: 0,
    wars: [],
    foundedYear: world.year,
    bannerSeed: Math.floor(sim.rand() * 65536),
    era: 1,
    researchedTechs: ['gathering'],
    activeTech: null,
    researchProgress: 0,
    priorityTech: null,
    researchRate: 0.3,
    allianceId: null,
    diplomacyTrait: pick(sim, TRAITS[race]),
    relations: {},
    warExhaustion: 0,
    warCooldown: 45 + sim.rand() * 45,
    colonyCooldown: 35 + sim.rand() * 30,
    musterAt: 0,
    famine: 0,
    parentKingdomId: options.parent?.id ?? 0,
  };
  if (options.parent) {
    // A daughter realm keeps what the mother has learnt.
    kingdom.researchedTechs = [...options.parent.researchedTechs];
    kingdom.era = eraOf(kingdom.researchedTechs);
  }
  world.kingdoms.push(kingdom);
  sim.kingdoms.set(kingdom.id, kingdom);
  sim.slots[slot] = kingdom;
  refreshHostility(sim);

  let city: City;
  if (conquest) {
    transferCity(sim, conquest, kingdom, 90);
    conquest.isCapital = true;
    kingdom.capitalCityId = conquest.id;
    kingdom.capitalX = conquest.tx;
    kingdom.capitalY = conquest.ty;
    city = conquest;
  } else city = foundCity(sim, kingdom, tile, true);
  for (const u of followers) enlist(sim, u, kingdom.id, city.id);
  if (founder && founder.hp > 0) {
    enlist(sim, founder, kingdom.id, city.id);
    crown(sim, kingdom, founder, true);
  }
  if (!options.silent) {
    record(sim, 'realm_founded', 'kingdom', 2, { realm: kingdom.name, city: city.name, name: founder?.name ?? '' }, city.tx, city.ty);
    ring(world, city.tx + 0.5, city.ty + 0.5, 9, color);
    sim.sound({ kind: 'build', x: city.tx, y: city.ty });
  }
  return kingdom;
}

function freeColor(sim: Sim): string {
  const taken = new Set(sim.world.kingdoms.map((k) => k.borderColor));
  return COLORS.find((c) => !taken.has(c)) ?? COLORS[sim.world.kingdoms.length % COLORS.length];
}

/** The translucent wash a realm lays over its land. */
function wash(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, 0.25)`;
}

function leader(people: readonly Unit[]): Unit | undefined {
  let best: Unit | undefined;
  for (const u of people) {
    if (u.age < ADULT_AGE) continue;
    if (!best || Number(u.hero) - Number(best.hero) || u.maxHp + u.kills * 5 > best.maxHp + best.kills * 5) best = u;
  }
  return best ?? people[0];
}

// ----------------------------------------------------------- the throne ---

export function crown(sim: Sim, kingdom: Kingdom, heir: Unit, silent = false): void {
  heir.partyId = 0;
  kingdom.kingId = heir.id;
  kingdom.reign++;
  kingdom.crownedAt = sim.world.time;
  if (kingdom.capitalCityId) heir.cityId = kingdom.capitalCityId;
  setRole(sim, heir, 'king');
  heir.hp = heir.maxHp;
  emote(heir, 'cheer', 3);
  if (silent) return;
  halo(sim.world, heir.x, heir.y - 0.5, 14, 8, ['#fde047', '#ffffff']);
}

/** The ruler is gone: an heir of the blood, else whoever can take it, and sometimes nobody agrees. */
function succession(sim: Sim, kingdom: Kingdom): void {
  let heir: Unit | null = null;
  let champion: Unit | null = null;
  for (const u of sim.world.units) {
    if (u.kingdomId !== kingdom.id || u.hp <= 0 || u.age < ADULT_AGE || u.onBoat || u.traits.includes('mad')) continue;
    if (u.house === kingdom.house && (!heir || u.age > heir.age)) heir = u;
    const claim = (u.hero ? 400 : 0) + u.kills * 12 + u.maxHp + u.age;
    if (!champion || claim > (champion.hero ? 400 : 0) + champion.kills * 12 + champion.maxHp + champion.age) champion = u;
  }
  const next = heir ?? champion;
  if (!next) return;
  const old = kingdom.house;
  const disputed = heir === null && kingdom.reign > 0;
  if (heir === null) kingdom.house = next.house;
  crown(sim, kingdom, next);
  const seat = sim.cities.get(kingdom.capitalCityId);
  const at = { x: seat?.tx ?? next.x, y: seat?.ty ?? next.y };
  if (disputed) {
    record(sim, 'new_dynasty', 'kingdom', 2, { realm: kingdom.name, name: next.name, house: next.house, old }, at.x, at.y);
    for (const city of citiesOf(sim, kingdom)) if (!city.isCapital) city.loyalty = Math.max(0, city.loyalty - 16 - sim.rand() * 16);
    const rebels = citiesOf(sim, kingdom).filter((c) => !c.isCapital && c.population >= 10);
    if (rebels.length >= 2 && sim.rand() < 0.45) secede(sim, rebels.sort((a, b) => a.loyalty - b.loyalty)[0], 'civil_war');
  } else {
    record(sim, 'king_crowned', 'kingdom', kingdom.population > 60 ? 2 : 1, { realm: kingdom.name, name: next.name, house: kingdom.house, reign: kingdom.reign }, at.x, at.y);
  }
}

// ----------------------------------------------------------- the council ---

export function citiesOf(sim: Sim, kingdom: Kingdom): City[] {
  return sim.world.cities.filter((c) => c.kingdomId === kingdom.id);
}

/** One second in the life of a realm. */
export function stepRealm(sim: Sim, kingdom: Kingdom): void {
  const cities = citiesOf(sim, kingdom);
  if (cities.length === 0) {
    const marching = sim.world.parties.some((p) => p.kingdomId === kingdom.id && p.kind === 'settlers');
    if (!marching || kingdom.population === 0) fall(sim, kingdom);
    return;
  }
  if (!sim.cities.has(kingdom.capitalCityId) || sim.cities.get(kingdom.capitalCityId)?.kingdomId !== kingdom.id) moveCapital(sim, kingdom, cities);
  // A handful of survivors is not a realm; they pack up and look for kin.
  if (kingdom.population < 4 && sim.world.time - kingdom.crownedAt > 25 && sim.rand() < 0.08) {
    for (const city of cities) razeCity(sim, city, false);
    return fall(sim, kingdom);
  }
  // A town emptied by war or plague is given up after a while.
  for (const city of cities) {
    if (city.population > 0 || sim.world.year - city.foundedYear < 2) continue;
    abandon(sim, kingdom, city);
    return;
  }

  const king = sim.units.get(kingdom.kingId);
  // The throne stands empty for a few seconds while the elders argue.
  if ((!king || king.hp <= 0 || king.kingdomId !== kingdom.id) && sim.rand() < 0.16) succession(sim, kingdom);

  const cap = storage(kingdom, cities.length);
  kingdom.wood = Math.max(0, Math.min(cap, kingdom.wood));
  kingdom.stone = Math.max(0, Math.min(cap, kingdom.stone));
  kingdom.gold = Math.max(0, Math.min(cap, kingdom.gold));
  kingdom.food = Math.max(0, Math.min(cap, kingdom.food));
  if (kingdom.food <= 1) {
    kingdom.famine++;
    const told = (): boolean => sim.world.events.some((e) => e.key === 'famine' && e.args.realm === kingdom.name && sim.world.year - e.year < 6);
    if (kingdom.famine === 14 && !told()) record(sim, 'famine', 'disaster', 2, { realm: kingdom.name }, kingdom.capitalX, kingdom.capitalY);
  } else kingdom.famine = Math.max(0, kingdom.famine - 2);

  kingdom.warCooldown = Math.max(0, kingdom.warCooldown - 1);
  kingdom.colonyCooldown = Math.max(0, kingdom.colonyCooldown - 1);
  kingdom.warExhaustion = Math.max(0, kingdom.warExhaustion - (kingdom.wars.length > 0 ? 0.04 : 0.6));

  study(sim, kingdom, cities);
  for (const city of cities) {
    if (!sim.cities.has(city.id) || city.kingdomId !== kingdom.id) continue;
    tendLoyalty(sim, kingdom, city, cities);
  }
  if (kingdom.colonyCooldown <= 0) colonise(sim, kingdom, cities);
  if (cities.length > 1 && sim.rand() < 0.2) resettle(sim, kingdom);
}

/** Families move from the crowded town to the one with empty houses. */
function resettle(sim: Sim, kingdom: Kingdom): void {
  let empty: City | null = null;
  let full: City | null = null;
  const room = (c: City): number => c.housing - c.population;
  for (const c of citiesOf(sim, kingdom)) {
    if (c.captureProgress > 0 || c.plague > 0) continue;
    if (!empty || room(c) > room(empty)) empty = c;
    if (!full || c.population / Math.max(1, c.housing) > full.population / Math.max(1, full.housing)) full = c;
  }
  if (!empty || !full || empty.id === full.id || room(empty) < 12 || full.population < 12 || full.population < empty.population) return;
  if (sim.region[empty.ty * sim.w + empty.tx] !== sim.region[full.ty * sim.w + full.tx]) return;
  let moved = 0;
  for (const u of sim.world.units) {
    if (u.cityId !== full.id || u.partyId !== 0 || u.role === 'king' || u.hp <= 0 || u.onBoat || u.carryType) continue;
    u.cityId = empty.id;
    if (++moved >= 4) return;
  }
}

function moveCapital(sim: Sim, kingdom: Kingdom, cities: City[]): void {
  const seat = cities.reduce((best, c) => (c.population > best.population ? c : best));
  seat.isCapital = true;
  seat.loyalty = Math.max(seat.loyalty, 80);
  kingdom.capitalCityId = seat.id;
  kingdom.capitalX = seat.tx;
  kingdom.capitalY = seat.ty;
  const king = sim.units.get(kingdom.kingId);
  if (king && king.hp > 0) king.cityId = seat.id;
}

function abandon(sim: Sim, kingdom: Kingdom, city: City): void {
  record(sim, 'city_abandoned', 'kingdom', 1, { city: city.name, realm: kingdom.name }, city.tx, city.ty);
  razeCity(sim, city, false);
  onCityLost(sim, kingdom);
}

// ---------------------------------------------------------------- study ---

function study(sim: Sim, kingdom: Kingdom, cities: City[]): void {
  const seat = sim.cities.get(kingdom.capitalCityId);
  const king = sim.units.get(kingdom.kingId);
  let rate = 0.12 * Math.sqrt(Math.max(1, kingdom.population));
  if (seat && (infoOf(sim, seat).counts.academy ?? 0) > 0) rate *= 1.5;
  if (king?.traits.includes('wise')) rate *= 1.35;
  if (omenIs(sim, 'aurora')) rate *= 1.8;
  if (kingdom.famine > 6) rate *= 0.4;
  kingdom.researchRate = rate;
  const coastal = cities.some((c) => c.quay >= 0);
  if (!kingdom.activeTech) {
    const next = chooseTech(sim, kingdom, coastal);
    if (!next) return;
    pay(kingdom, next.requiredResources);
    kingdom.activeTech = next.id;
    kingdom.researchProgress = 0;
  }
  kingdom.researchProgress += rate;
  if (kingdom.activeTech && kingdom.researchProgress >= TECH_MAP[kingdom.activeTech].cost) discover(sim, kingdom, kingdom.activeTech);
}

function chooseTech(sim: Sim, kingdom: Kingdom, coastal: boolean): TechDefinition | null {
  const open = openTechs(kingdom, coastal);
  if (open.length === 0) return null;
  if (kingdom.priorityTech) {
    // Head for the wish of the player: the thing itself or whatever leads to it.
    const wanted = open.find((t) => t.id === kingdom.priorityTech) ?? open.find((t) => leadsTo(t.id, kingdom.priorityTech!));
    if (wanted) return canAfford(kingdom, wanted.requiredResources) ? wanted : null;
  }
  const warlike = kingdom.diplomacyTrait === 'militarist' || kingdom.wars.length > 0;
  let best: TechDefinition | null = null;
  let bestScore = -Infinity;
  for (const tech of open) {
    if (!canAfford(kingdom, tech.requiredResources)) continue;
    let score = -tech.cost * 0.05 + sim.rand() * 3;
    if (tech.id === 'agriculture' || tech.id === 'masonry') score += 6;
    if (tech.branch === 'warfare') score += warlike ? 4 : 0;
    if (tech.id === 'navigation') score += 3;
    if (score > bestScore) {
      bestScore = score;
      best = tech;
    }
  }
  return best;
}

function leadsTo(id: TechId, goal: TechId): boolean {
  return TECH_MAP[goal].prereqs.some((p) => p === id || leadsTo(id, p));
}

export function discover(sim: Sim, kingdom: Kingdom, id: TechId): void {
  if (!knows(kingdom, id)) kingdom.researchedTechs.push(id);
  if (kingdom.activeTech === id) {
    kingdom.activeTech = null;
    kingdom.researchProgress = 0;
  }
  if (kingdom.priorityTech === id) kingdom.priorityTech = null;
  const { capitalX: x, capitalY: y } = kingdom;
  const era = eraOf(kingdom.researchedTechs);
  halo(sim.world, x + 0.5, y, 12, 8, ['#38bdf8', '#fde047']);
  if (era > kingdom.era) {
    kingdom.era = era;
    record(sim, 'new_era', 'kingdom', era >= 3 ? 3 : 2, { realm: kingdom.name, era, tech: id }, x, y);
    for (const city of citiesOf(sim, kingdom)) city.festival = Math.max(city.festival, 16);
    ring(sim.world, x + 0.5, y + 0.5, 12, '#fde047');
    sim.sound({ kind: 'bless', x, y });
  } else record(sim, 'discovery', 'kingdom', 1, { realm: kingdom.name, tech: id }, x, y);
  if (id === 'masonry') connectTowns(sim, kingdom);
}

/** Push the current work forward by a share of its cost (the gift of insight). */
export function enlighten(sim: Sim, kingdom: Kingdom): void {
  if (!kingdom.activeTech) {
    const open = openTechs(kingdom, true);
    kingdom.activeTech = (open.find((t) => t.id === kingdom.priorityTech) ?? open[0])?.id ?? null;
    kingdom.researchProgress = 0;
  }
  if (!kingdom.activeTech) return;
  kingdom.researchProgress += Math.max(38, TECH_MAP[kingdom.activeTech].cost * 0.5);
  if (kingdom.researchProgress >= TECH_MAP[kingdom.activeTech].cost) discover(sim, kingdom, kingdom.activeTech);
}

/** Roads from the capital to every town it can reach on foot. */
export function connectTowns(sim: Sim, kingdom: Kingdom): void {
  const seat = sim.cities.get(kingdom.capitalCityId);
  if (!seat) return;
  for (const city of citiesOf(sim, kingdom)) {
    if (city.id !== seat.id && sim.region[city.ty * sim.w + city.tx] === sim.region[seat.ty * sim.w + seat.tx]) layHighway(sim, city, seat);
  }
}

// -------------------------------------------------------------- loyalty ---

function tendLoyalty(sim: Sim, kingdom: Kingdom, city: City, cities: City[]): void {
  if (city.isCapital) {
    city.loyalty = Math.min(100, city.loyalty + 0.5);
    return;
  }
  let goal = 82;
  goal -= Math.min(34, Math.hypot(city.tx - kingdom.capitalX, city.ty - kingdom.capitalY) * 0.3);
  goal -= Math.max(0, cities.length - 3) * 4.5;
  goal -= kingdom.warExhaustion * 0.35;
  goal -= Math.min(26, kingdom.famine * 1.2);
  if (city.race !== kingdom.race) goal -= 14;
  if (city.unrest > 0) goal -= 45;
  if (city.festival > 0) goal += 25;
  if (city.plague > 0) goal -= 12;
  if (omenIs(sim, 'comet')) goal -= 18;
  if (sim.world.time - kingdom.crownedAt < 20) goal -= 8;
  const drift = Math.max(-1.1, Math.min(0.8, (goal - city.loyalty) * 0.06));
  city.loyalty = Math.max(0, Math.min(100, city.loyalty + drift));
  if (city.loyalty >= 32 || city.population < 9 || city.captureProgress > 0) return;
  // Grumbling towns may rise one day; furious ones will.
  if (sim.rand() > (city.loyalty < 14 ? 0.12 : 0.012)) return;
  // Kin across the border are the easier way out.
  const kin = nearestCity(sim, city.tx, city.ty, (c) => {
    const owner = sim.kingdoms.get(c.kingdomId);
    return owner !== undefined && owner.id !== kingdom.id && owner.race === city.race && kingdom.race !== city.race && Math.hypot(c.tx - city.tx, c.ty - city.ty) < 50;
  });
  if (kin && sim.rand() < 0.6) defect(sim, city, kingdom, sim.kingdoms.get(kin.kingdomId)!);
  else secede(sim, city, 'independence');
}

/** The town opens its gates to another crown. */
function defect(sim: Sim, city: City, from: Kingdom, to: Kingdom): void {
  const folk = sim.world.units.filter((u) => u.cityId === city.id && u.hp > 0 && u.role !== 'king');
  transferCity(sim, city, to, 74);
  for (const u of folk) enlist(sim, u, to.id, city.id);
  remember(sim, from, to, -30);
  record(sim, 'city_defects', 'kingdom', 2, { city: city.name, realm: to.name, old: from.name }, city.tx, city.ty);
  onCityLost(sim, from);
}

/** A town breaks away, perhaps taking its neighbours along, and has to fight for it. */
export function secede(sim: Sim, city: City, kind: 'independence' | 'civil_war'): Kingdom | null {
  const mother = sim.kingdoms.get(city.kingdomId);
  if (!mother) return null;
  const others = citiesOf(sim, mother).filter((c) => c.id !== city.id);
  const joined = others.filter((c) => !c.isCapital && (c.loyalty < 30 || (kind === 'civil_war' && sim.rand() < 0.45))).slice(0, 3);
  const folkOf = (c: City): Unit[] => sim.world.units.filter((u) => u.cityId === c.id && u.hp > 0 && u.partyId === 0 && u.id !== mother.kingId);
  const rebel = foundRealm(sim, city.race, city.ty * sim.w + city.tx, { conquest: city, followers: folkOf(city), parent: mother, silent: true });
  if (!rebel) return null;
  for (const c of joined) {
    const folk = folkOf(c);
    transferCity(sim, c, rebel, 80);
    for (const u of folk) enlist(sim, u, rebel.id, c.id);
  }
  // They leave with their share of the granary.
  const share = Math.min(0.5, rebel.population / Math.max(1, mother.population));
  for (const what of ['food', 'wood', 'stone', 'gold'] as const) {
    rebel[what] += mother[what] * share;
    mother[what] -= mother[what] * share;
  }
  // Half the townsmen take up arms at once.
  let armed = 0;
  for (const u of sim.world.units) {
    if (u.kingdomId !== rebel.id || u.role !== 'villager' || u.age < ADULT_AGE || armed > rebel.population * 0.4) continue;
    setRole(sim, u, sim.rand() < 0.35 ? 'archer' : 'soldier');
    armed++;
  }
  record(sim, kind, 'war', 3, { city: city.name, realm: rebel.name, old: mother.name, count: joined.length + 1 }, city.tx, city.ty);
  burst(sim.world, city.tx + 0.5, city.ty, 26, 9, ['#f97316', '#fde047', rebel.borderColor], 2.6, 0.9);
  ring(sim.world, city.tx + 0.5, city.ty + 0.5, 12, '#f97316');
  sim.sound({ kind: 'war', x: city.tx, y: city.ty });
  remember(sim, mother, rebel, -45);
  openWar(sim, mother, rebel, kind, city);
  onCityLost(sim, mother);
  return rebel;
}

// ------------------------------------------------------------- colonies ---

/** Send settlers where there is free land, on foot or over the sea. */
function colonise(sim: Sim, kingdom: Kingdom, cities: City[]): void {
  const eager = kingdom.diplomacyTrait === 'expansionist' ? 1.5 : 1;
  kingdom.colonyCooldown = (26 + cities.length * 9 + sim.rand() * 22) / eager;
  const limit = 3 + kingdom.era * 2 + (eager > 1 ? 2 : 0);
  if (cities.length >= limit || sim.world.cities.length >= 34 || kingdom.food < 25) return;
  refreshRegions(sim);
  const mothers = cities.filter((c) => c.population >= 19 && c.captureProgress === 0).sort((a, b) => b.population - a.population);
  for (const mother of mothers.slice(0, 3)) {
    const from = mother.ty * sim.w + mother.tx;
    let site = findTownSite(sim, from, kingdom.race, 16, 42, sim.region[from], 70);
    if (site < 0 && canSail(sim, kingdom, mother)) {
      const shore = findTownSite(sim, from, kingdom.race, 24, 130, 0, 160);
      if (shore >= 0 && sim.region[shore] !== sim.region[from] && findLanding(sim, shore, sim.seaRegion[mother.quaySea])) site = shore;
    }
    if (site < 0) continue;
    const band: Unit[] = [];
    let guards = 0;
    for (const u of sim.world.units) {
      if (u.cityId !== mother.id || u.partyId !== 0 || u.hp <= 0 || u.age < ADULT_AGE || u.role === 'king' || u.sick > 0) continue;
      if (u.role !== 'villager' && ++guards > 2) continue;
      band.push(u);
      if (band.length >= (mother.population > 70 ? 14 : 8)) break;
    }
    if (band.length < 5) continue;
    const party = formParty(sim, { kind: 'settlers', members: band, kingdomId: kingdom.id, side: kingdom.slot, home: mother, goalTile: site, muster: 3 });
    if (!party) return;
    kingdom.food -= 15;
    for (const u of band) emote(u, 'settle_idea', 2.5);
    record(sim, 'settlers_leave', 'kingdom', 1, { city: mother.name, realm: kingdom.name }, mother.tx, mother.ty);
    return;
  }
}

// ------------------------------------------------------------- downfall ---

/** After a town is gone: a new seat for the crown, or the end of it. */
export function onCityLost(sim: Sim, kingdom: Kingdom): void {
  const cities = citiesOf(sim, kingdom);
  if (cities.length === 0) return fall(sim, kingdom);
  if (!sim.cities.has(kingdom.capitalCityId) || sim.cities.get(kingdom.capitalCityId)?.kingdomId !== kingdom.id) {
    moveCapital(sim, kingdom, cities);
    record(sim, 'capital_moved', 'kingdom', 1, { realm: kingdom.name, city: sim.cities.get(kingdom.capitalCityId)?.name ?? '' }, kingdom.capitalX, kingdom.capitalY);
  }
}

/** Strike a realm from the map. Its people wander off and may found another one day. */
export function fall(sim: Sim, kingdom: Kingdom): void {
  const { world } = sim;
  if (!sim.kingdoms.has(kingdom.id)) return;
  record(sim, 'realm_fell', 'war', 3, { realm: kingdom.name, house: kingdom.house, years: world.year - kingdom.foundedYear }, kingdom.capitalX, kingdom.capitalY);
  endWarsOf(sim, kingdom);
  leaveAlliance(sim, kingdom, true);
  sim.kingdoms.delete(kingdom.id);
  sim.slots[kingdom.slot] = null;
  const at = world.kingdoms.indexOf(kingdom);
  if (at >= 0) world.kingdoms.splice(at, 1);
  for (const other of world.kingdoms) delete other.relations[kingdom.id];
  for (const u of world.units) {
    if (u.kingdomId !== kingdom.id) continue;
    enlist(sim, u, 0, 0);
    if (u.role === 'king') setRole(sim, u, 'soldier');
    u.social = 100;
  }
  for (const party of world.parties) {
    if (party.kingdomId !== kingdom.id) continue;
    party.kingdomId = 0;
    party.side = 0;
    party.kind = 'refugees';
  }
  world.boats = world.boats.filter((b) => b.kingdomId !== kingdom.id || b.passengerIds.length > 0);
  world.caravans = world.caravans.filter((c) => c.kingdomId !== kingdom.id);
  sim.boats.clear();
  for (const b of world.boats) sim.boats.set(b.id, b);
  refreshHostility(sim);
}

/** Once a second: subjects without a roof are sent to the nearest town of their crown. */
export function shelter(sim: Sim): void {
  for (const u of sim.world.units) {
    if (u.kingdomId === 0 || u.hp <= 0 || u.partyId !== 0 || u.onBoat || sim.cities.has(u.cityId)) continue;
    const here = sim.region[tileAt(sim, u.x, u.y)];
    const town =
      nearestCity(sim, u.x, u.y, (c) => c.kingdomId === u.kingdomId && sim.region[c.ty * sim.w + c.tx] === here) ??
      nearestCity(sim, u.x, u.y, (c) => c.race === u.kind && sim.region[c.ty * sim.w + c.tx] === here);
    if (town) enlist(sim, u, town.kingdomId, town.id);
    else if (isPerson(u) && !sim.world.cities.some((c) => c.kingdomId === u.kingdomId)) enlist(sim, u, 0, 0);
  }
}
