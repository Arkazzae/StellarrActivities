/**
 * Ships and caravans: fishing boats, merchantmen, the transports that carry
 * settlers and armies over the sea, and pack animals on the roads between
 * towns. Ships follow flow fields over water the way walkers do over land.
 */

import type { Boat, BoatKind, Caravan, City, Kingdom, Party, RaceType, Unit } from '../game/types.ts';
import { record } from './chronicle.ts';
import { burst, spark } from './effects.ts';
import { downhill, fieldTo, halt } from './nav.ts';
import { disband } from './parties.ts';
import { TICK, isGround, isPerson, nearestFoe, refreshRegions, tileAt, type Sim } from './sim.ts';
import { omenIs, seaFactor } from './sky.ts';
import { knows } from './tech.ts';
import { die, hurt } from './units.ts';
import { relationOf } from './wars.ts';

/** People one transport carries. */
const BERTHS = 12;

const HULLS: Readonly<Record<BoatKind, { hp: number; speed: number }>> = {
  fishing: { hp: 60, speed: 2.4 },
  trade: { hp: 90, speed: 3 },
  transport: { hp: 170, speed: 3.6 },
};

export function canSail(sim: Sim, kingdom: Kingdom, city: City): boolean {
  if (city.quay < 0 || city.quaySea < 0 || !knows(kingdom, 'navigation')) return false;
  return (sim.cityInfo.get(city.id)?.counts.port ?? 0) > 0;
}

export interface Landing {
  /** Dry ground to step onto, and the water in front of it. */
  ground: number;
  sea: number;
}

const landings = new WeakMap<Sim, { version: number; known: Map<number, Landing | null> }>();

/** The beach closest to a goal that ships of a given sea can reach, or null. */
export function findLanding(sim: Sim, goal: number, seaRegion: number): Landing | null {
  refreshRegions(sim);
  let cache = landings.get(sim);
  if (!cache || cache.version !== sim.navVersion) landings.set(sim, (cache = { version: sim.navVersion, known: new Map() }));
  const key = goal * 512 + (seaRegion % 512);
  const known = cache.known.get(key);
  if (known !== undefined) return known;
  const gx = goal % sim.w;
  const gy = (goal - gx) / sim.w;
  const home = sim.region[goal];
  const reach = 46;
  let best: Landing | null = null;
  let bestD = Infinity;
  for (let y = Math.max(2, gy - reach); y <= Math.min(sim.h - 3, gy + reach); y++) {
    for (let x = Math.max(2, gx - reach); x <= Math.min(sim.w - 3, gx + reach); x++) {
      const d = (x - gx) ** 2 + (y - gy) ** 2;
      if (d >= bestD) continue;
      const i = y * sim.w + x;
      if (sim.region[i] !== home || !isGround(sim, i) || sim.site[i] !== 0) continue;
      for (const j of [i - 1, i + 1, i - sim.w, i + sim.w]) {
        if (sim.sail[j] === 0 || sim.seaRegion[j] !== seaRegion) continue;
        best = { ground: i, sea: j };
        bestD = d;
        break;
      }
    }
  }
  cache.known.set(key, best);
  return best;
}

function launchBoat(sim: Sim, kind: BoatKind, tile: number, owner: { kingdomId: number; race: RaceType; cityId: number }): Boat {
  const x = (tile % sim.w) + 0.5;
  const y = Math.floor(tile / sim.w) + 0.5;
  const boat: Boat = {
    id: sim.world.nextId++,
    kingdomId: owner.kingdomId,
    race: owner.race,
    kind,
    state: 'docked',
    x,
    y,
    px: x,
    py: y,
    vx: 0,
    vy: 0,
    hp: HULLS[kind].hp,
    cityId: owner.cityId,
    targetCityId: 0,
    partyId: 0,
    goalX: x,
    goalY: y,
    fieldKey: 0,
    passengerIds: [],
    cargo: 0,
    timer: 0,
  };
  sim.world.boats.push(boat);
  sim.boats.set(boat.id, boat);
  return boat;
}

// ------------------------------------------------------------ transports ---

/** Turn a party that has to cross water towards its quay. False when it cannot sail. */
export function embark(sim: Sim, party: Party): boolean {
  const home = sim.cities.get(party.homeCityId);
  const kingdom = sim.kingdoms.get(party.kingdomId);
  if (!home || !kingdom || !canSail(sim, kingdom, home)) return false;
  const goal = tileAt(sim, party.goalX, party.goalY);
  if (!findLanding(sim, goal, sim.seaRegion[home.quaySea])) return false;
  party.state = 'embark';
  party.timer = 0;
  party.age = 0;
  fieldTo(sim, home.quay);
  return true;
}

/** The quay a boarding party walks to, -1 when it is gone. */
export function quayOf(sim: Sim, party: Party): number {
  return sim.cities.get(party.homeCityId)?.quay ?? -1;
}

/** Once most of the party stands on the quay, everyone near goes aboard. */
export function boardWhenReady(sim: Sim, party: Party, members: Unit[]): void {
  const home = sim.cities.get(party.homeCityId);
  if (!home || home.quaySea < 0 || party.age > 60) return disband(sim, party);
  const qx = (home.quay % sim.w) + 0.5;
  const qy = Math.floor(home.quay / sim.w) + 0.5;
  const near = members.filter((u) => Math.hypot(u.x - qx, u.y - qy) < 7);
  if (near.length < members.length * 0.75 && party.age < 34) return;
  if (near.length < 3) return disband(sim, party);
  for (const u of members) {
    if (near.includes(u)) continue;
    u.partyId = 0;
    halt(u);
  }
  const landing = findLanding(sim, tileAt(sim, party.goalX, party.goalY), sim.seaRegion[home.quaySea]);
  if (!landing) return disband(sim, party);
  setSail(sim, party, near, home.quaySea, landing, { kingdomId: party.kingdomId, race: home.race, cityId: home.id });
}

/** Put a party on ships. Also how raiders from beyond the horizon begin. */
export function setSail(sim: Sim, party: Party, crew: Unit[], from: number, landing: Landing, owner: { kingdomId: number; race: RaceType; cityId: number }): void {
  fieldTo(sim, landing.sea, true);
  for (let n = 0; n < crew.length; n += BERTHS) {
    const boat = launchBoat(sim, 'transport', from, owner);
    boat.partyId = party.id;
    boat.state = 'sailing';
    boat.goalX = (landing.sea % sim.w) + 0.5;
    boat.goalY = Math.floor(landing.sea / sim.w) + 0.5;
    // Ships leave one after another, so a fleet trails instead of stacking up.
    boat.timer = (n / BERTHS) * 0.9;
    for (const u of crew.slice(n, n + BERTHS)) {
      boat.passengerIds.push(u.id);
      u.onBoat = true;
      u.boatId = boat.id;
      u.task = 'sail';
      u.foeId = 0;
      halt(u);
      u.x = boat.x;
      u.y = boat.y;
    }
  }
  party.state = 'sail';
  party.size = crew.length;
  party.strength = crew.length;
  party.age = 0;
}

function disembark(sim: Sim, boat: Boat): void {
  const party = sim.parties.get(boat.partyId);
  const goal = party ? tileAt(sim, party.goalX, party.goalY) : tileAt(sim, boat.goalX, boat.goalY);
  const landing = party ? findLanding(sim, goal, sim.seaRegion[tileAt(sim, boat.x, boat.y)]) : null;
  const base = landing?.ground ?? nearestGround(sim, boat.x, boat.y);
  const bx = (base % sim.w) + 0.5;
  const by = Math.floor(base / sim.w) + 0.5;
  for (const id of boat.passengerIds) {
    const u = sim.units.get(id);
    if (!u) continue;
    u.onBoat = false;
    u.boatId = 0;
    const x = bx + (sim.rand() - 0.5) * 2;
    const y = by + (sim.rand() - 0.5) * 2;
    const dry = isGround(sim, tileAt(sim, x, y));
    u.x = u.px = dry ? x : bx;
    u.y = u.py = dry ? y : by;
    u.task = party ? 'march' : 'idle';
    u.thinkAt = sim.tick + 1;
  }
  boat.passengerIds.length = 0;
  sink(sim, boat);
  burst(sim.world, bx, by, 8, 4, ['#e0f2fe', '#ffffff'], 2, 0.5);
  if (!party || sim.world.boats.some((b) => b.partyId === party.id)) return;
  party.x = party.px = bx;
  party.y = party.py = by;
  party.state = 'march';
  party.age = 0;
  party.timer = 1.5;
  if (party.kind === 'army' || party.kind === 'raid' || party.kind === 'horde') {
    record(sim, party.kind === 'horde' ? 'horde_lands' : 'army_lands', 'war', party.kind === 'horde' ? 3 : 1, {
      city: sim.cities.get(party.goalCityId)?.name ?? '', realm: sim.kingdoms.get(party.kingdomId)?.name ?? '', size: party.size,
    }, bx, by);
  }
}

function nearestGround(sim: Sim, x: number, y: number): number {
  const here = tileAt(sim, x, y);
  for (let r = 1; r < 14; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const i = tileAt(sim, x + dx, y + dy);
        if (isGround(sim, i)) return i;
      }
    }
  }
  return here;
}

/** Take a boat off the water; whoever is aboard goes down with it. */
function sink(sim: Sim, boat: Boat): void {
  for (const id of boat.passengerIds) {
    const u = sim.units.get(id);
    if (!u) continue;
    u.onBoat = false;
    if (u.hp > 0) die(sim, u);
  }
  const at = sim.world.boats.indexOf(boat);
  if (at >= 0) sim.world.boats.splice(at, 1);
  sim.boats.delete(boat.id);
}

// -------------------------------------------------------------- at sea ---

/** Every tick: move the ships and let them do what they went out for. */
export function stepBoats(sim: Sim): void {
  const { boats } = sim.world;
  const pace = seaFactor(sim);
  for (let n = boats.length - 1; n >= 0; n--) {
    const boat = boats[n];
    if (!boat) continue;
    boat.px = boat.x;
    boat.py = boat.y;
    if (boat.hp <= 0 || sim.sail[tileAt(sim, boat.x, boat.y)] === 0) {
      burst(sim.world, boat.x, boat.y, 16, 5, ['#78716c', '#e0f2fe', '#a16207'], 2.6, 0.8);
      if (boat.passengerIds.length > 0) record(sim, 'ship_lost', 'disaster', 1, { count: boat.passengerIds.length, realm: sim.kingdoms.get(boat.kingdomId)?.name ?? '' }, boat.x, boat.y);
      sink(sim, boat);
      continue;
    }
    if (boat.timer > 0) {
      boat.timer -= TICK;
      boat.vx = boat.vy = 0;
    } else sail(sim, boat, HULLS[boat.kind].speed * pace);
    for (const id of boat.passengerIds) {
      const u = sim.units.get(id);
      if (!u) continue;
      u.x = u.px = boat.x;
      u.y = u.py = boat.y;
    }
    if (boat.kind === 'transport' && (sim.tick + boat.id) % 20 === 0) seaFight(sim, boat);
  }
}

function sail(sim: Sim, boat: Boat, speed: number): void {
  const goal = tileAt(sim, boat.goalX, boat.goalY);
  const here = tileAt(sim, boat.x, boat.y);
  const direct = Math.hypot(boat.goalX - boat.x, boat.goalY - boat.y);
  if (direct < 0.7 || here === goal) return arrive(sim, boat);
  let tx = boat.goalX;
  let ty = boat.goalY;
  // Short hops go straight; long ones ask the field, and wait at the quay until it is ready.
  if (boat.kind !== 'fishing' || !openWater(sim, boat.x, boat.y, tx, ty)) {
    const field = fieldTo(sim, goal, true);
    if (!field) {
      boat.vx = boat.vy = 0;
      return;
    }
    const next = downhill(sim, field, here);
    if (next < 0) return arrive(sim, boat);
    const lean = ((boat.id % 5) - 2) * 0.16;
    tx = (next % sim.w) + 0.5 + lean;
    ty = Math.floor(next / sim.w) + 0.5 - lean;
  }
  const dx = tx - boat.x;
  const dy = ty - boat.y;
  const d = Math.hypot(dx, dy) || 1;
  const step = Math.min(d, speed * TICK);
  const nx = boat.x + (dx / d) * step;
  const ny = boat.y + (dy / d) * step;
  const clear = sim.sail[tileAt(sim, nx, ny)] !== 0;
  boat.vx = clear ? (dx / d) * speed : 0;
  boat.vy = clear ? (dy / d) * speed : 0;
  if (clear) {
    boat.x = nx;
    boat.y = ny;
  } else {
    // Cut a corner over the middle of the tile it stands on.
    boat.x += ((here % sim.w) + 0.5 - boat.x) * 0.2;
    boat.y += (Math.floor(here / sim.w) + 0.5 - boat.y) * 0.2;
  }
  if ((sim.tick + boat.id) % 9 === 0) spark(sim.world, boat.x - (dx / d) * 0.6, boat.y + 0.2, 0, 0, '#e0f2fe', 1.8, 0.7);
}

function openWater(sim: Sim, x0: number, y0: number, x1: number, y1: number): boolean {
  const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2);
  for (let s = 1; s < steps; s++) if (sim.sail[tileAt(sim, x0 + ((x1 - x0) * s) / steps, y0 + ((y1 - y0) * s) / steps)] === 0) return false;
  return true;
}

/** Transports of realms at war trade volleys when they pass each other. */
function seaFight(sim: Sim, boat: Boat): void {
  const mine = sim.kingdoms.get(boat.kingdomId);
  if (!mine) return;
  for (const other of sim.world.boats) {
    if (other.id === boat.id || other.kingdomId === boat.kingdomId || Math.hypot(other.x - boat.x, other.y - boat.y) > 8) continue;
    const theirs = sim.kingdoms.get(other.kingdomId);
    if (theirs && !mine.wars.includes(theirs.id)) continue;
    other.hp -= 9 + (knows(mine, 'naval_warfare') ? 16 : 0);
    burst(sim.world, other.x, other.y - 0.4, 4, 4, ['#fde68a', '#fb923c'], 1.8, 0.35);
    return;
  }
  const foe = nearestFoe(sim, boat.x, boat.y, mine.slot, 6);
  if (foe && knows(mine, 'naval_warfare')) hurt(sim, foe, 14, { side: mine.slot });
}

function arrive(sim: Sim, boat: Boat): void {
  boat.vx = boat.vy = 0;
  const home = sim.cities.get(boat.cityId);
  if (boat.kind === 'transport') return disembark(sim, boat);
  if (boat.kind === 'fishing') {
    if (boat.state === 'sailing') {
      boat.state = 'fishing';
      boat.timer = 5 + sim.rand() * 4;
      return;
    }
    if (boat.state === 'fishing') {
      boat.state = 'returning';
      boat.cargo = 7;
      return aim(sim, boat, home?.quaySea ?? -1);
    }
    const realm = sim.kingdoms.get(boat.kingdomId);
    if (realm) realm.food += boat.cargo;
    boat.cargo = 0;
    boat.state = 'docked';
    boat.timer = 2 + sim.rand() * 3;
    return cast(sim, boat);
  }
  const target = sim.cities.get(boat.targetCityId);
  if (boat.state === 'sailing' && target && home) {
    trade(sim, home, target, 7);
    boat.state = 'returning';
    boat.timer = 2.5;
    return aim(sim, boat, home.quaySea);
  }
  sink(sim, boat);
}

function aim(sim: Sim, boat: Boat, tile: number): void {
  if (tile < 0) {
    boat.hp = 0;
    return;
  }
  boat.goalX = (tile % sim.w) + 0.5;
  boat.goalY = Math.floor(tile / sim.w) + 0.5;
}

/** Look for a good shoal within sight of the harbour. */
function cast(sim: Sim, boat: Boat): void {
  for (let t = 0; t < 14; t++) {
    const a = sim.rand() * Math.PI * 2;
    const d = 4 + sim.rand() * 9;
    const x = boat.x + Math.cos(a) * d;
    const y = boat.y + Math.sin(a) * d;
    if (x < 2 || y < 2 || x >= sim.w - 2 || y >= sim.h - 2) continue;
    if (sim.sail[tileAt(sim, x, y)] === 0 || !openWater(sim, boat.x, boat.y, x, y)) continue;
    boat.goalX = x;
    boat.goalY = y;
    boat.state = 'sailing';
    return;
  }
}

// --------------------------------------------------------------- trade ---

function trade(sim: Sim, from: City, to: City, worth: number): void {
  const a = sim.kingdoms.get(from.kingdomId);
  const b = sim.kingdoms.get(to.kingdomId);
  if (!a || !b) return;
  a.gold += worth;
  b.gold += worth * 0.7;
  if (a.id === b.id) return;
  relationOf(a, b.id).tradeCount++;
  relationOf(b, a.id).tradeCount++;
}

/** Every few seconds: harbours man their boats and markets send out caravans. */
export function stepCommerce(sim: Sim): void {
  const { world } = sim;
  refreshRegions(sim);
  for (const city of world.cities) {
    const info = sim.cityInfo.get(city.id);
    const kingdom = sim.kingdoms.get(city.kingdomId);
    if (!info || !kingdom || city.captureProgress > 0) continue;
    const owner = { kingdomId: kingdom.id, race: city.race, cityId: city.id };
    if (info.counts.port && city.quaySea >= 0 && sim.sail[city.quaySea] !== 0) {
      const fleet = world.boats.filter((b) => b.cityId === city.id);
      if (fleet.filter((b) => b.kind === 'fishing').length < Math.min(3, 1 + Math.floor(city.population / 22))) cast(sim, launchBoat(sim, 'fishing', city.quaySea, owner));
      if (!fleet.some((b) => b.kind === 'trade') && sim.rand() < 0.3) {
        const port = partner(sim, city, kingdom, (c) => c.quaySea >= 0 && sim.seaRegion[c.quaySea] === sim.seaRegion[city.quaySea] && (sim.cityInfo.get(c.id)?.counts.port ?? 0) > 0);
        if (port) {
          const ship = launchBoat(sim, 'trade', city.quaySea, owner);
          ship.targetCityId = port.id;
          ship.state = 'sailing';
          aim(sim, ship, port.quaySea);
        }
      }
    }
    if (info.counts.market && world.caravans.filter((c) => c.originCityId === city.id).length < 1 + Math.floor(city.population / 40) && sim.rand() < 0.4) {
      const here = sim.region[city.ty * sim.w + city.tx];
      const town = partner(sim, city, kingdom, (c) => sim.region[c.ty * sim.w + c.tx] === here && Math.hypot(c.tx - city.tx, c.ty - city.ty) < 80);
      if (town) sendCaravan(sim, city, town);
    }
  }
}

function partner(sim: Sim, city: City, kingdom: Kingdom, fits: (city: City) => boolean): City | null {
  const towns = sim.world.cities.filter((c) => c.id !== city.id && !kingdom.wars.includes(c.kingdomId) && c.captureProgress === 0 && fits(c));
  if (towns.length === 0) return null;
  // Foreign markets pay better than one's own.
  const foreign = towns.filter((c) => c.kingdomId !== city.kingdomId);
  const pool = foreign.length > 0 && sim.rand() < 0.7 ? foreign : towns;
  return pool[Math.floor(sim.rand() * pool.length)];
}

function sendCaravan(sim: Sim, from: City, to: City): void {
  const x = from.tx + 0.5;
  const y = from.ty + 1.2;
  sim.world.caravans.push({
    id: sim.world.nextId++, kingdomId: from.kingdomId, race: from.race, originCityId: from.id, targetCityId: to.id,
    x, y, px: x, py: y, facing: 1, walkPhase: 0, returning: false, gold: 0, hp: 60, age: 0, stuck: 0,
  });
  fieldTo(sim, to.ty * sim.w + to.tx);
}

export function stepCaravans(sim: Sim): void {
  const { caravans } = sim.world;
  for (let n = caravans.length - 1; n >= 0; n--) {
    const van = caravans[n];
    van.px = van.x;
    van.py = van.y;
    van.age += TICK;
    const town = sim.cities.get(van.returning ? van.originCityId : van.targetCityId);
    const home = sim.kingdoms.get(van.kingdomId);
    if (!town || !home || van.hp <= 0 || van.age > 260 || home.wars.includes(town.kingdomId)) {
      caravans.splice(n, 1);
      continue;
    }
    if ((sim.tick + van.id) % 10 === 0) ambush(sim, van, home);
    const field = fieldTo(sim, town.ty * sim.w + town.tx);
    if (!field) continue;
    const here = tileAt(sim, van.x, van.y);
    const next = downhill(sim, field, here);
    if (next < 0 || Math.hypot(town.tx + 0.5 - van.x, town.ty + 0.5 - van.y) < 1.6) {
      if (field.dist[here] > 60) {
        caravans.splice(n, 1);
        continue;
      }
      if (van.returning) {
        caravans.splice(n, 1);
        continue;
      }
      const origin = sim.cities.get(van.originCityId);
      if (origin) trade(sim, origin, town, 6);
      van.returning = true;
      continue;
    }
    const lean = ((van.id % 5) - 2) * 0.12;
    const dx = (next % sim.w) + 0.5 + lean - van.x;
    const dy = Math.floor(next / sim.w) + 0.5 - lean - van.y;
    const d = Math.hypot(dx, dy) || 1;
    const cost = sim.walk[here] || 10;
    const step = Math.min(d, 2 * TICK * (cost <= 6 ? 1.45 : cost <= 8 ? 1.25 : cost > 14 ? 0.75 : 1));
    van.x += (dx / d) * step;
    van.y += (dy / d) * step;
    if (Math.abs(dx) > 0.1) van.facing = dx > 0 ? 1 : -1;
    van.walkPhase += step * 4.4;
  }
}

/** Wolves, bandits and enemy patrols take what the road offers. */
function ambush(sim: Sim, van: Caravan, home: Kingdom): void {
  const foe = nearestFoe(sim, van.x, van.y, home.slot, 2.4);
  if (!foe) return;
  van.hp -= foe.damage;
  if (van.hp > 0) return;
  burst(sim.world, van.x, van.y, 9, 4, ['#d6b48c', '#fde047'], 2, 0.6);
  const thief = isPerson(foe) ? sim.kingdoms.get(foe.kingdomId) : undefined;
  if (thief) thief.gold += 5;
}

/** Whether pirates would dare to sail now; a frozen sea keeps them home. */
export function seaIsOpen(sim: Sim): boolean {
  return !omenIs(sim, 'long_winter');
}
