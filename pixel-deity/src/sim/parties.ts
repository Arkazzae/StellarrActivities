/**
 * Parties: armies, raiders, settlers, refugees, packs and hordes.
 *
 * A party has an anchor that walks a flow field towards its goal; its members
 * hold a place in the column around it and fight whatever comes near. Armies
 * gather, march, lay siege and either take the city or run for home. Parties
 * bound for another shore board ships at their quay (fleet.ts).
 */

import type { City, Kingdom, Party, PartyKind, RaceType, Unit } from '../game/types.ts';
import { record } from './chronicle.ts';
import { foundCity, hurtBuilding, layHighway, nearestCity, razeCity, siteScore, transferCity } from './cities.ts';
import { burst, ring } from './effects.ts';
import { boardWhenReady, embark, quayOf } from './fleet.ts';
import { downhill, fieldKey, fieldTo, findPath, follow, goTo, halt, walk } from './nav.ts';
import { foundRealm, onCityLost } from './realms.ts';
import { TICK, eachNear, isPerson, nearestFoe, refreshRegions, setFire, tileAt, type Sim } from './sim.ts';
import { emote, engage, enlist } from './units.ts';
import { onCityTaken } from './wars.ts';

/** Tiles a second the head of a column covers. */
const PACE: Readonly<Record<PartyKind, number>> = {
  army: 2.2, raid: 2.7, settlers: 2.2, refugees: 1.9, horde: 2.1, pack: 2.9, undead: 1.6, demons: 2.3, bandits: 2.5,
};
/** Distance to a city centre at which a siege begins. */
const SIEGE_RADIUS = 8.5;

export function isCivil(party: Party): boolean {
  return party.kind === 'settlers' || party.kind === 'refugees';
}

export interface PartyOptions {
  kind: PartyKind;
  members: Unit[];
  kingdomId?: number;
  side: number;
  home?: City | null;
  goalCity?: City | null;
  goalTile?: number;
  /** Seconds to gather before setting out. */
  muster?: number;
}

export function formParty(sim: Sim, options: PartyOptions): Party | null {
  const { members } = options;
  if (members.length === 0) return null;
  const { world } = sim;
  let captain = members[0];
  for (const u of members) if (rank(u) > rank(captain)) captain = u;
  const goal = options.goalCity ? options.goalCity.ty * sim.w + options.goalCity.tx : options.goalTile ?? tileAt(sim, captain.x, captain.y);
  const start = options.home && options.kind !== 'refugees' ? { x: options.home.tx + 0.5, y: options.home.ty + 1.5 } : { x: captain.x, y: captain.y };
  const party: Party = {
    id: world.nextId++,
    kind: options.kind,
    state: options.muster ? 'muster' : 'march',
    name: captain.name,
    kingdomId: options.kingdomId ?? 0,
    side: options.side,
    captainId: captain.id,
    x: start.x,
    y: start.y,
    px: start.x,
    py: start.y,
    dirX: 1,
    dirY: 0,
    homeCityId: options.home?.id ?? 0,
    goalCityId: options.goalCity?.id ?? 0,
    goalX: (goal % sim.w) + 0.5,
    goalY: Math.floor(goal / sim.w) + 0.5,
    fieldKey: fieldKey(goal),
    size: members.length,
    strength: members.length,
    morale: 100,
    timer: options.muster ?? 0,
    age: 0,
    thinkAt: sim.tick + 4,
  };
  world.parties.push(party);
  sim.parties.set(party.id, party);
  sim.members.set(party.id, members.slice());
  for (let n = 0; n < members.length; n++) {
    const u = members[n];
    u.partyId = party.id;
    u.taskX = n;
    u.task = 'march';
    u.workTimer = 0;
    u.carryType = null;
    u.carryAmount = 0;
    halt(u);
  }
  fieldTo(sim, goal);
  return party;
}

function rank(u: Unit): number {
  return (u.role === 'king' ? 50 : 0) + (u.hero ? 30 : 0) + u.kills + u.damage * 0.1;
}

/** Send everyone home and strike the banner. */
export function disband(sim: Sim, party: Party): void {
  for (const u of sim.members.get(party.id) ?? []) {
    if (u.partyId !== party.id) continue;
    u.partyId = 0;
    u.task = 'idle';
    u.thinkAt = sim.tick + 2;
    halt(u);
  }
  const at = sim.world.parties.indexOf(party);
  if (at >= 0) sim.world.parties.splice(at, 1);
  sim.parties.delete(party.id);
  sim.members.delete(party.id);
}

/** Twice a second: who still marches with whom. */
export function musterRolls(sim: Sim): void {
  for (const list of sim.members.values()) list.length = 0;
  for (const u of sim.world.units) {
    if (u.partyId === 0 || u.hp <= 0) continue;
    if (!sim.parties.has(u.partyId)) {
      u.partyId = 0;
      continue;
    }
    let list = sim.members.get(u.partyId);
    if (!list) sim.members.set(u.partyId, (list = []));
    // On the march `taskX` is the place in the column.
    u.taskX = list.length;
    list.push(u);
  }
}

export function setGoal(sim: Sim, party: Party, tile: number, cityId: number): void {
  party.goalCityId = cityId;
  party.goalX = (tile % sim.w) + 0.5;
  party.goalY = Math.floor(tile / sim.w) + 0.5;
  party.fieldKey = fieldKey(tile);
  fieldTo(sim, tile);
}

// ---------------------------------------------------------- the column ---

/** Advance the anchors of all parties by a tick and let each decide now and then. */
export function stepParties(sim: Sim): void {
  const { parties } = sim.world;
  for (let n = parties.length - 1; n >= 0; n--) {
    const party = parties[n];
    if (!party) continue;
    party.px = party.x;
    party.py = party.y;
    party.age += TICK;
    if (party.state === 'march' || party.state === 'retreat') march(sim, party, tileAt(sim, party.goalX, party.goalY));
    else if (party.state === 'embark') {
      const quay = quayOf(sim, party);
      if (quay >= 0) march(sim, party, quay);
    }
    if (sim.tick >= party.thinkAt) {
      party.thinkAt = sim.tick + 10;
      partyCouncil(sim, party);
    }
  }
}

function march(sim: Sim, party: Party, goal: number): void {
  const field = fieldTo(sim, goal);
  if (!field || party.timer > 0) {
    party.timer -= TICK;
    return;
  }
  const here = tileAt(sim, party.x, party.y);
  const next = downhill(sim, field, here);
  if (next < 0) return;
  const tx = (next % sim.w) + 0.5;
  const ty = Math.floor(next / sim.w) + 0.5;
  const dx = tx - party.x;
  const dy = ty - party.y;
  const d = Math.hypot(dx, dy) || 1;
  const cost = Math.max(6, sim.walk[here] || 10);
  const step = Math.min(d, PACE[party.kind] * TICK * Math.min(1.35, 10 / cost + 0.15));
  party.x += (dx / d) * step;
  party.y += (dy / d) * step;
  // The heading turns gently, so the column bends around corners.
  party.dirX += (dx / d - party.dirX) * 0.08;
  party.dirY += (dy / d - party.dirY) * 0.08;
  const len = Math.hypot(party.dirX, party.dirY) || 1;
  party.dirX /= len;
  party.dirY /= len;
}

/** The place of member `n` around the anchor. */
function place(party: Party, n: number, out: { x: number; y: number }): void {
  if (party.state === 'siege' || party.state === 'camp' || party.state === 'muster') {
    const ringNo = Math.floor(Math.sqrt(n));
    const a = n * 2.4;
    const r = 1 + ringNo * 0.75;
    out.x = party.x + Math.cos(a) * r;
    out.y = party.y + Math.sin(a) * r * 0.8;
    return;
  }
  const files = party.kind === 'army' || party.kind === 'horde' ? 4 : 3;
  const row = Math.floor(n / files);
  const file = (n % files) - (files - 1) / 2;
  out.x = party.x - party.dirX * row * 0.85 - party.dirY * file * 0.8;
  out.y = party.y - party.dirY * row * 0.85 + party.dirX * file * 0.8;
}

const spot = { x: 0, y: 0 };

/** Think for a member: look for enemies, or fall back into line. */
export function memberThink(sim: Sim, u: Unit, party: Party): void {
  u.thinkAt = sim.tick + 7 + (u.id % 5);
  if (u.satiety < 100) u.satiety = Math.min(100, u.satiety + 1);
  if (isCivil(party) || party.state === 'retreat') {
    const foe = nearestFoe(sim, u.x, u.y, u.side, isCivil(party) ? 4 : 2);
    if (foe) u.foeId = foe.id;
    return;
  }
  const sight = party.state === 'siege' ? 9 : party.kind === 'pack' ? 9 : 7;
  const foe = nearestFoe(sim, u.x, u.y, u.side, sight);
  if (foe) {
    u.foeId = foe.id;
    return;
  }
  if (party.state !== 'siege') return;
  // Nobody left at the walls: tear them down.
  const city = sim.cities.get(party.goalCityId);
  if (!city || (party.kind === 'army' && u.id % 3 !== 0)) return;
  let target = 0;
  let best = 110;
  for (const b of sim.cityInfo.get(city.id)?.buildings ?? []) {
    if (b.hp <= 0 || b.kind === 'campfire') continue;
    const d = (b.tx + 0.5 - u.x) ** 2 + (b.ty + 0.5 - u.y) ** 2 - (b.kind === 'tower' || b.kind === 'citadel' ? 30 : 0);
    if (d < best) {
      best = d;
      target = b.id;
    }
  }
  u.taskRef = target;
  if (target) {
    const b = sim.buildings.get(target)!;
    if (goTo(sim, u, b.tx + 0.5 + ((u.id % 5) - 2) * 0.3, b.ty + 1.1)) u.task = 'fight';
  }
}

export function memberMove(sim: Sim, u: Unit, party: Party): void {
  if (u.foeId !== 0 && engage(sim, u, party.state === 'siege' ? 16 : 11)) return;
  if (u.task === 'fight' && u.taskRef !== 0 && party.state === 'siege') {
    const b = sim.buildings.get(u.taskRef);
    if (b && b.hp > 0) {
      if (Math.hypot(b.tx + 0.5 - u.x, b.ty + 0.6 - u.y) < 1.8) {
        u.move = 0;
        u.vx = u.vy = 0;
        u.facing = b.tx + 0.5 > u.x ? 1 : -1;
        if (u.attackCooldown <= 0) {
          u.attackCooldown = 0.9;
          hurtBuilding(sim, b, u.damage * 0.45);
          if (party.kind !== 'army' && sim.rand() < 0.05) setFire(sim, b.ty * sim.w + b.tx, 5);
        }
        return;
      }
      if (u.move !== 0) {
        walk(sim, u, u.speed);
        return;
      }
    }
    u.taskRef = 0;
  }
  u.task = 'march';
  place(party, u.taskX, spot);
  if (sim.walk[tileAt(sim, spot.x, spot.y)] === 0) {
    spot.x = party.x;
    spot.y = party.y;
  }
  const dx = spot.x - u.x;
  const dy = spot.y - u.y;
  const d2 = dx * dx + dy * dy;
  if (d2 < 0.09) {
    halt(u);
    u.vx = u.vy = 0;
    return;
  }
  // Hurry when behind, stroll when in place.
  const speed = Math.min(u.speed * 1.25, d2 > 6 ? u.speed * 1.25 : PACE[party.kind] * (0.55 + Math.sqrt(d2)));
  if (u.stuck >= 99 || (u.move === 0 && d2 > 90)) {
    u.stuck = 0;
    // Far behind or caught on something: take the road the column took, or search around the corner.
    const path = d2 < 700 ? findPath(sim, u.x, u.y, party.x, party.y) : null;
    if (path && path.length > 0) {
      u.path = path;
      u.pathAt = 0;
      u.goalX = party.x;
      u.goalY = party.y;
      u.move = 2;
    } else follow(sim, u, tileAt(sim, party.goalX, party.goalY));
  }
  if (u.move < 2 || d2 < 9) {
    u.move = 1;
    u.goalX = spot.x;
    u.goalY = spot.y;
  }
  walk(sim, u, speed);
}

// ------------------------------------------------------------ decisions ---

function partyCouncil(sim: Sim, party: Party): void {
  const members = sim.members.get(party.id) ?? [];
  party.size = members.length;
  if (members.length === 0) return disband(sim, party);
  const captain = sim.units.get(party.captainId);
  if (!captain || captain.hp <= 0 || captain.partyId !== party.id) {
    let next = members[0];
    for (const u of members) if (rank(u) > rank(next)) next = u;
    party.captainId = next.id;
    party.name = next.name;
    party.morale -= 16;
  }
  const standing = members.length / Math.max(1, party.strength);
  party.morale = Math.min(party.morale, standing * 100 - 4);

  switch (party.state) {
    case 'muster':
      party.timer -= 0.5;
      if (party.timer <= 0) setOut(sim, party);
      return;
    case 'march':
      return onTheMarch(sim, party, members);
    case 'embark':
      return boardWhenReady(sim, party, members);
    case 'siege':
      return besiege(sim, party, members);
    case 'camp':
      party.timer -= 0.5;
      if (party.timer <= 0) party.state = 'march';
      return;
    case 'retreat': {
      const home = sim.cities.get(party.homeCityId);
      if (!home || Math.hypot(home.tx - party.x, home.ty - party.y) < 6 || party.age > 400) disband(sim, party);
      return;
    }
    default:
      return;
  }
}

/** Leave town: on foot if the road leads there, by ship if it does not. */
export function setOut(sim: Sim, party: Party): void {
  refreshRegions(sim);
  const goal = tileAt(sim, party.goalX, party.goalY);
  const here = tileAt(sim, party.x, party.y);
  if (sim.region[here] !== sim.region[goal]) {
    if (!embark(sim, party)) disband(sim, party);
    return;
  }
  party.state = 'march';
  party.timer = 0;
}

function onTheMarch(sim: Sim, party: Party, members: Unit[]): void {
  if (party.age > 420) return giveUp(sim, party);
  // The head of the column waits for the tail, and stops when it runs into a fight.
  let near = 0;
  let fighting = 0;
  let cx = 0;
  let cy = 0;
  for (const u of members) {
    if ((u.x - party.x) ** 2 + (u.y - party.y) ** 2 < 64) near++;
    if (u.foeId !== 0) fighting++;
    cx += u.x;
    cy += u.y;
  }
  if (fighting > members.length * 0.3) {
    party.timer = 0.8;
    party.x += (cx / members.length - party.x) * 0.15;
    party.y += (cy / members.length - party.y) * 0.15;
    if (sim.walk[tileAt(sim, party.x, party.y)] === 0) {
      party.x = members[0].x;
      party.y = members[0].y;
    }
  } else if (near < members.length * 0.55) party.timer = 0.6;

  if (party.morale < 30 && !isCivil(party) && party.kingdomId !== 0) return retreat(sim, party);

  const toGoal = Math.hypot(party.goalX - party.x, party.goalY - party.y);
  if (party.kind === 'settlers') {
    if (toGoal < 2) settle(sim, party, members);
    return;
  }
  if (party.kind === 'refugees') {
    if (toGoal < 5) arrive(sim, party, members);
    return;
  }
  const city = sim.cities.get(party.goalCityId);
  if (!city) return giveUp(sim, party);
  if (party.kind === 'army' && city.kingdomId === party.kingdomId) {
    // A relief force stands guard until the danger has passed.
    if (toGoal < SIEGE_RADIUS) {
      party.timer = 1;
      if (sim.world.time - city.alarmAt > 14) disband(sim, party);
    }
    return;
  }
  if (toGoal < SIEGE_RADIUS) {
    party.state = 'siege';
    party.timer = 0;
    if (party.kind !== 'pack') {
      record(sim, party.kingdomId ? 'siege' : `siege_${party.kind}`, 'war', party.kingdomId ? 2 : 1, {
        city: city.name, realm: sim.kingdoms.get(party.kingdomId)?.name ?? '', captain: party.name, size: members.length,
      }, city.tx, city.ty);
    }
    sim.sound({ kind: 'war', x: city.tx, y: city.ty });
  }
}

/** Nobody to fight any more: go home, look for another victim, or melt away. */
function giveUp(sim: Sim, party: Party): void {
  if (party.kingdomId !== 0) return retreat(sim, party);
  const here = sim.region[tileAt(sim, party.x, party.y)];
  const next = party.age < 300 ? nearestCity(sim, party.x, party.y, (c) => c.id !== party.goalCityId && sim.region[c.ty * sim.w + c.tx] === here) : null;
  if (next) {
    setGoal(sim, party, next.ty * sim.w + next.tx, next.id);
    party.state = 'march';
    party.age = Math.max(party.age, 120);
  } else disband(sim, party);
}

export function retreat(sim: Sim, party: Party): void {
  const home = sim.cities.get(party.homeCityId) ?? nearestCity(sim, party.x, party.y, (c) => c.kingdomId === party.kingdomId);
  // A beaten army needs time to lick its wounds before the next one marches.
  const realm = sim.kingdoms.get(party.kingdomId);
  if (realm && party.kind === 'army') realm.musterAt = Math.max(realm.musterAt, sim.world.time + 30 + sim.rand() * 25);
  if (!home || sim.region[home.ty * sim.w + home.tx] !== sim.region[tileAt(sim, party.x, party.y)]) return disband(sim, party);
  party.homeCityId = home.id;
  setGoal(sim, party, home.ty * sim.w + home.tx, home.id);
  party.state = 'retreat';
  party.timer = 0;
}

function besiege(sim: Sim, party: Party, members: Unit[]): void {
  const city = sim.cities.get(party.goalCityId);
  if (!city) return giveUp(sim, party);
  const mine = party.kingdomId !== 0 && city.kingdomId === party.kingdomId;
  const realm = sim.kingdoms.get(city.kingdomId);
  const atWar = party.kingdomId === 0 || (realm?.wars.includes(party.kingdomId) ?? false);
  if (mine || !atWar) return retreat(sim, party);
  if (party.morale < 34 && party.kind !== 'undead' && party.kind !== 'demons') {
    if (party.kingdomId !== 0) {
      record(sim, 'siege_broken', 'war', 2, { city: city.name, realm: realm?.name ?? '', enemy: sim.kingdoms.get(party.kingdomId)?.name ?? '' }, city.tx, city.ty);
      return retreat(sim, party);
    }
    return disband(sim, party);
  }
  // Close in on the hearth; whoever outnumbers the other side there takes the town.
  party.x += (city.tx + 0.5 - party.x) * 0.06;
  party.y += (city.ty + 1.5 - party.y) * 0.06;
  let attackers = 0;
  let defenders = 0;
  eachNear(sim, city.tx + 0.5, city.ty + 0.5, 9, (u) => {
    if (u.partyId === party.id) attackers += u.hero ? 3 : 1;
    else if (u.kingdomId === city.kingdomId && u.role !== 'villager') defenders += u.role === 'king' || u.hero ? 3 : 1;
  });
  city.alarmAt = sim.world.time;
  if (attackers > defenders) {
    city.captureProgress = Math.min(100, city.captureProgress + Math.min(5, 1.4 + (attackers - defenders) * 0.3));
    city.capturingKingdomId = party.kingdomId;
  } else city.captureProgress = Math.max(0, city.captureProgress - 1.5);
  if (city.captureProgress >= 100) takeCity(sim, party, city, members);
  else if (party.kind === 'pack' && party.age > 60) disband(sim, party);
}

function takeCity(sim: Sim, party: Party, city: City, members: Unit[]): void {
  const loser = sim.kingdoms.get(city.kingdomId) ?? null;
  const winner = sim.kingdoms.get(party.kingdomId) ?? null;
  city.captureProgress = 0;
  burst(sim.world, city.tx + 0.5, city.ty, 26, 9, ['#fde047', '#ffffff', winner?.borderColor ?? '#dc2626'], 2.8, 0.9);
  ring(sim.world, city.tx + 0.5, city.ty + 0.5, 11, winner?.borderColor ?? '#dc2626');
  for (const u of members) emote(u, 'cheer', 2.4);
  sim.sound({ kind: 'war', x: city.tx, y: city.ty });

  if (winner && party.kind === 'army') {
    record(sim, 'city_captured', 'war', 3, { city: city.name, realm: winner.name, enemy: loser?.name ?? '', captain: party.name }, city.tx, city.ty);
    changeHands(sim, city, winner, loser);
    // The victors stay as the new garrison.
    for (const u of members) enlist(sim, u, winner.id, city.id);
    disband(sim, party);
  } else if (winner) {
    plunder(sim, city, loser, winner);
    record(sim, 'city_raided', 'war', 2, { city: city.name, realm: winner.name, enemy: loser?.name ?? '' }, city.tx, city.ty);
    retreat(sim, party);
  } else if (party.kind === 'horde') {
    // Invaders from the sea came to stay: the town becomes the seat of a new realm.
    const race = members.find(isPerson)?.kind as RaceType | undefined;
    const realm = race ? foundRealm(sim, race, city.ty * sim.w + city.tx, { conquest: city, followers: members }) : null;
    if (realm) {
      record(sim, 'horde_settles', 'war', 3, { city: city.name, realm: realm.name, enemy: loser?.name ?? '' }, city.tx, city.ty);
      if (loser) onCityLost(sim, loser);
    }
    disband(sim, party);
  } else {
    plunder(sim, city, loser, null);
    if (party.kind === 'bandits' || party.kind === 'pack') {
      record(sim, 'city_raided_bandits', 'disaster', 2, { city: city.name, realm: loser?.name ?? '' }, city.tx, city.ty);
      disband(sim, party);
      return;
    }
    record(sim, 'city_destroyed', 'disaster', 3, { city: city.name, realm: loser?.name ?? '' }, city.tx, city.ty);
    razeCity(sim, city);
    if (loser) onCityLost(sim, loser);
    giveUp(sim, party);
  }
}

function plunder(sim: Sim, city: City, from: Kingdom | null, to: Kingdom | null): void {
  if (!from) return;
  for (const what of ['food', 'gold', 'wood', 'stone'] as const) {
    const loot = from[what] * 0.4;
    from[what] -= loot;
    if (to) to[what] += loot;
  }
  city.loyalty = Math.max(0, city.loyalty - 18);
  const homes = (sim.cityInfo.get(city.id)?.buildings ?? []).filter((b) => b.kind === 'house' || b.kind === 'tent');
  for (let n = 0; n < Math.min(3, homes.length); n++) setFire(sim, homes[n].ty * sim.w + homes[n].tx, 6);
}

/** Conquest: some stay under the new flag, the rest take to the road. */
export function changeHands(sim: Sim, city: City, winner: Kingdom, loser: Kingdom | null): void {
  const exiles: Unit[] = [];
  for (const u of sim.world.units) {
    if (u.cityId !== city.id || u.hp <= 0 || u.partyId !== 0) continue;
    if (u.role === 'villager' && sim.rand() < 0.62) enlist(sim, u, winner.id, city.id);
    else if (u.role !== 'king') exiles.push(u);
  }
  transferCity(sim, city, winner, city.race === winner.race ? 52 : 34);
  const { x, y } = { x: city.tx, y: city.ty };
  const home = sim.region[y * sim.w + x];
  const refuge = loser ? nearestCity(sim, x, y, (c) => c.kingdomId === loser.id && sim.region[c.ty * sim.w + c.tx] === home) : null;
  if (refuge && exiles.length > 0) {
    for (const u of exiles) enlist(sim, u, loser!.id, refuge.id);
    formParty(sim, { kind: 'refugees', members: exiles, kingdomId: loser!.id, side: loser!.slot, goalCity: refuge });
  } else for (const u of exiles) enlist(sim, u, 0, 0);
  if (loser) {
    onCityTaken(sim, city, winner, loser);
    onCityLost(sim, loser);
  }
}

function settle(sim: Sim, party: Party, members: Unit[]): void {
  const kingdom = sim.kingdoms.get(party.kingdomId);
  const tile = tileAt(sim, party.goalX, party.goalY);
  if (!kingdom || siteScore(sim, tile, kingdom.race, 11) <= 0) return retreat(sim, party);
  const mother = sim.cities.get(party.homeCityId);
  const city = foundCity(sim, kingdom, tile, false);
  for (const u of members) enlist(sim, u, kingdom.id, city.id);
  record(sim, 'city_founded', 'kingdom', 2, { city: city.name, realm: kingdom.name }, city.tx, city.ty);
  burst(sim.world, city.tx + 0.5, city.ty, 14, 6, ['#fde68a', '#ffffff'], 2.2, 0.6);
  sim.sound({ kind: 'build', x: city.tx, y: city.ty });
  if (mother && kingdom.researchedTechs.includes('masonry')) layHighway(sim, mother, city);
  disband(sim, party);
}

function arrive(sim: Sim, party: Party, members: Unit[]): void {
  const city = sim.cities.get(party.goalCityId);
  if (city) for (const u of members) enlist(sim, u, city.kingdomId, city.id);
  disband(sim, party);
}
