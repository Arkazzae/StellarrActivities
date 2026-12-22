/**
 * Relations between realms: opinions, treaties, wars and the armies that
 * settle them. Every war has a reason, a town it is about and an end; a power
 * that outgrows the rest finds all of them on the other side.
 */

import type { Alliance, City, DiplomaticFactor, DiplomaticRelation, Kingdom, Unit, WarKind, WarRecord } from '../game/types.ts';
import { record } from './chronicle.ts';
import { nearestCity } from './cities.ts';
import { ring } from './effects.ts';
import { canSail, findLanding } from './fleet.ts';
import { leagueName } from './names.ts';
import { formParty, retreat } from './parties.ts';
import { pick, refreshHostility, refreshRegions, type Sim } from './sim.ts';
import { omenIs } from './sky.ts';
import { knows } from './tech.ts';
import { citiesOf } from './realms.ts';

const LEAGUE_COLORS = ['#fde047', '#7dd3fc', '#f9a8d4', '#86efac', '#fdba74', '#c4b5fd'];

// -------------------------------------------------------------- opinion ---

export function relationOf(kingdom: Kingdom, otherId: number): DiplomaticRelation {
  return (kingdom.relations[otherId] ??= { opinion: 0, status: 'neutral', truceUntilYear: 0, tradeCount: 0, factors: [] });
}

/** Leave a mark, good or bad, that fades over the years. */
export function remember(sim: Sim, a: Kingdom, b: Kingdom, delta: number): void {
  for (const [from, to] of [[a, b], [b, a]] as const) {
    const relation = relationOf(from, to.id);
    const old = relation.factors.find((f) => f.label === 'memory');
    if (old) old.delta = Math.max(-80, Math.min(60, old.delta + delta));
    else relation.factors.push({ label: 'memory', delta });
    judge(sim, from, to);
  }
}

/** Work out what one realm thinks of another. Factor labels are vocabulary keys. */
function judge(sim: Sim, a: Kingdom, b: Kingdom): void {
  const relation = relationOf(a, b.id);
  const memory = relation.factors.find((f) => f.label === 'memory')?.delta ?? 0;
  const factors: DiplomaticFactor[] = [];
  const add = (label: string, delta: number): void => {
    if (Math.abs(delta) >= 1) factors.push({ label, delta: Math.round(delta) });
  };
  add('kin', a.race === b.race ? 14 : a.race === 'orcs' || b.race === 'orcs' ? -16 : -5);
  const gap = distanceBetween(sim, a, b);
  if (gap < 48) add('border', -(48 - gap) * 0.55);
  add('trade', Math.min(26, relation.tradeCount * 3));
  if (a.allianceId !== null && a.allianceId === b.allianceId) add('league', 42);
  if (a.wars.some((id) => b.wars.includes(id))) add('common_foe', 24);
  if (a.wars.includes(b.id)) add('at_war', -60);
  if (a.diplomacyTrait === 'peaceful' || a.diplomacyTrait === 'diplomatic') add('temper', 9);
  if (a.diplomacyTrait === 'militarist') add('temper', -11);
  const total = sim.world.kingdoms.reduce((sum, k) => sum + k.population, 0);
  if (sim.world.kingdoms.length > 2 && b.population > total * 0.4) add('hegemon', -28);
  if (omenIs(sim, 'comet')) add('omen', -14);
  if (Math.abs(memory) >= 0.5) factors.push({ label: 'memory', delta: memory });
  relation.factors = factors;
  relation.opinion = Math.max(-100, Math.min(100, Math.round(factors.reduce((sum, f) => sum + f.delta, 0))));
  relation.status = a.wars.includes(b.id)
    ? 'war'
    : a.allianceId !== null && a.allianceId === b.allianceId
      ? 'allied'
      : relation.truceUntilYear > sim.world.year
        ? 'truce'
        : relation.opinion >= 32
          ? 'friendly'
          : relation.opinion <= -32
            ? 'hostile'
            : 'neutral';
}

/** Every relation, judged anew; the dialog asks for it before it draws. */
export function judgeAll(sim: Sim): void {
  for (const a of sim.world.kingdoms) for (const b of sim.world.kingdoms) if (a.id !== b.id) judge(sim, a, b);
}

/** Tiles between the closest towns of two realms. */
function distanceBetween(sim: Sim, a: Kingdom, b: Kingdom): number {
  let best = 999;
  for (const c of sim.world.cities) {
    if (c.kingdomId !== a.id) continue;
    for (const d of sim.world.cities) {
      if (d.kingdomId === b.id) best = Math.min(best, Math.hypot(c.tx - d.tx, c.ty - d.ty));
    }
  }
  return best;
}

/** Fighting weight: soldiers in their gear, and the people behind them. */
export function might(kingdom: Kingdom): number {
  const gear = knows(kingdom, 'mithril_forging') ? 2.1 : knows(kingdom, 'iron_smithing') ? 1.6 : knows(kingdom, 'bronze_working') ? 1.25 : 1;
  return (kingdom.soldiers + 2) * gear + kingdom.population * 0.12;
}

// -------------------------------------------------------------- war room ---

/** Start a war if the two are not at it already. Allies are called in by `declareWar`. */
export function openWar(sim: Sim, attacker: Kingdom, defender: Kingdom, kind: WarKind, goal: City | null): WarRecord | null {
  if (attacker.id === defender.id || attacker.wars.includes(defender.id)) return null;
  const { world } = sim;
  const war: WarRecord = {
    id: world.nextId++,
    name: `${attacker.name} – ${defender.name}`,
    kind,
    startedYear: world.year,
    startedAt: world.time,
    lastBlowAt: world.time,
    attackers: [attacker.id],
    defenders: [defender.id],
    attackerCasualties: 0,
    defenderCasualties: 0,
    goalCityId: goal?.id ?? 0,
    attackerScore: 0,
    defenderScore: 0,
    warExhaustion: 0,
  };
  world.activeWars.push(war);
  recountWars(sim);
  return war;
}

/** The herald reads it out: a war with a reason, and the friends of both sides are asked to come. */
export function declareWar(sim: Sim, attacker: Kingdom, defender: Kingdom, kind: WarKind): WarRecord | null {
  if (attacker.allianceId !== null && attacker.allianceId === defender.allianceId) {
    leaveAlliance(sim, attacker);
    record(sim, 'betrayal', 'war', 3, { realm: attacker.name, enemy: defender.name }, attacker.capitalX, attacker.capitalY);
  }
  const goal = warGoal(sim, attacker, defender);
  const war = openWar(sim, attacker, defender, kind, goal);
  if (!war) return null;
  remember(sim, attacker, defender, -22);
  record(sim, `war_${kind}`, 'war', 3, { realm: attacker.name, enemy: defender.name, city: goal?.name ?? '' }, defender.capitalX, defender.capitalY);
  ring(sim.world, attacker.capitalX + 0.5, attacker.capitalY + 0.5, 12, '#dc2626');
  sim.sound({ kind: 'war', x: attacker.capitalX, y: attacker.capitalY });
  for (const ally of sim.world.kingdoms) {
    if (ally.id === attacker.id || ally.id === defender.id) continue;
    const helpsDefender = defender.allianceId !== null && ally.allianceId === defender.allianceId && ally.allianceId !== attacker.allianceId;
    const helpsAttacker = attacker.allianceId !== null && ally.allianceId === attacker.allianceId && ally.warExhaustion < 45 && sim.rand() < 0.6;
    if (helpsDefender) joinWar(sim, war, ally, 'defenders');
    else if (helpsAttacker) joinWar(sim, war, ally, 'attackers');
  }
  attacker.warCooldown = 70 + sim.rand() * 60;
  return war;
}

function joinWar(sim: Sim, war: WarRecord, kingdom: Kingdom, side: 'attackers' | 'defenders'): void {
  if (war.attackers.includes(kingdom.id) || war.defenders.includes(kingdom.id)) return;
  war[side].push(kingdom.id);
  recountWars(sim);
  const lead = sim.kingdoms.get(war[side][0]);
  record(sim, 'joins_war', 'war', 1, { realm: kingdom.name, ally: lead?.name ?? '' }, kingdom.capitalX, kingdom.capitalY);
}

/** `wars` on every realm follows from the list of wars. */
function recountWars(sim: Sim): void {
  for (const k of sim.world.kingdoms) {
    const foes = new Set<number>();
    for (const war of sim.world.activeWars) {
      const against = war.attackers.includes(k.id) ? war.defenders : war.defenders.includes(k.id) ? war.attackers : null;
      for (const id of against ?? []) if (id !== k.id && sim.kingdoms.has(id)) foes.add(id);
    }
    k.wars = [...foes];
  }
  refreshHostility(sim);
}

/** The town a war is about: close to home, and not the best guarded one. */
function warGoal(sim: Sim, attacker: Kingdom, defender: Kingdom): City | null {
  let best: City | null = null;
  let bestScore = Infinity;
  for (const city of sim.world.cities) {
    if (city.kingdomId !== defender.id) continue;
    let d = 999;
    for (const own of sim.world.cities) if (own.kingdomId === attacker.id) d = Math.min(d, Math.hypot(own.tx - city.tx, own.ty - city.ty));
    const guards = sim.cityInfo.get(city.id)?.garrison ?? 0;
    const score = d + guards * 1.4 + (city.isCapital ? 14 : 0) - (city.race === attacker.race ? 10 : 0);
    if (score < bestScore) {
      bestScore = score;
      best = city;
    }
  }
  return best;
}

export function onCityTaken(sim: Sim, city: City, winner: Kingdom, loser: Kingdom): void {
  for (const war of sim.world.activeWars) {
    const attacked = war.attackers.includes(winner.id) && war.defenders.includes(loser.id);
    const defended = war.defenders.includes(winner.id) && war.attackers.includes(loser.id);
    if (!attacked && !defended) continue;
    if (attacked) war.attackerScore++;
    else war.defenderScore++;
    if (war.goalCityId === city.id) war.goalCityId = 0;
    loser.warExhaustion = Math.min(100, loser.warExhaustion + 20);
    return;
  }
}

// ---------------------------------------------------------------- peace ---

/** End a war with terms that follow from how it went. */
export function makePeaceForWar(sim: Sim, war: WarRecord, quiet = false): void {
  const { world } = sim;
  const at = world.activeWars.indexOf(war);
  if (at < 0) return;
  world.activeWars.splice(at, 1);
  const attacker = sim.kingdoms.get(war.attackers[0]);
  const defender = sim.kingdoms.get(war.defenders[0]);
  recountWars(sim);
  for (const party of [...world.parties]) {
    if (party.kingdomId === 0 || (party.kind !== 'army' && party.kind !== 'raid')) continue;
    const goal = sim.cities.get(party.goalCityId);
    const realm = sim.kingdoms.get(party.kingdomId);
    if (realm && goal && goal.kingdomId !== realm.id && !realm.wars.includes(goal.kingdomId) && party.state !== 'sail') retreat(sim, party);
  }
  for (const a of war.attackers) {
    for (const b of war.defenders) {
      const ka = sim.kingdoms.get(a);
      const kb = sim.kingdoms.get(b);
      if (!ka || !kb) continue;
      relationOf(ka, b).truceUntilYear = world.year + 7;
      relationOf(kb, a).truceUntilYear = world.year + 7;
      ka.warCooldown = Math.max(ka.warCooldown, 30 + sim.rand() * 30);
      kb.warCooldown = Math.max(kb.warCooldown, 30 + sim.rand() * 30);
    }
  }
  if (!attacker || !defender || quiet) return;
  const swing = (war.attackerScore - war.defenderScore) * 20 + war.defenderCasualties - war.attackerCasualties;
  if (Math.abs(swing) < 10) {
    record(sim, 'peace_white', 'peace', 2, { realm: attacker.name, enemy: defender.name }, attacker.capitalX, attacker.capitalY);
  } else {
    const [winner, loser] = swing > 0 ? [attacker, defender] : [defender, attacker];
    const tribute = Math.round(loser.gold * 0.5);
    loser.gold -= tribute;
    winner.gold += tribute;
    for (const city of citiesOf(sim, winner)) city.festival = Math.max(city.festival, 12);
    record(sim, 'peace_victory', 'peace', 2, { realm: winner.name, enemy: loser.name, gold: tribute }, winner.capitalX, winner.capitalY);
  }
  sim.sound({ kind: 'peace', x: attacker.capitalX, y: attacker.capitalY });
}

export function makePeaceBetween(sim: Sim, a: Kingdom, b: Kingdom): void {
  for (const war of [...sim.world.activeWars]) {
    const met =
      (war.attackers.includes(a.id) && war.defenders.includes(b.id)) || (war.defenders.includes(a.id) && war.attackers.includes(b.id));
    if (met) makePeaceForWar(sim, war);
  }
}

/** Peace on every front of one realm; true when there was a war to end. */
export function endAllWars(sim: Sim, kingdom: Kingdom): boolean {
  const wars = sim.world.activeWars.filter((w) => w.attackers.includes(kingdom.id) || w.defenders.includes(kingdom.id));
  for (const war of wars) makePeaceForWar(sim, war);
  return wars.length > 0;
}

/** Take a fallen realm out of its wars; those left without an enemy end. */
export function endWarsOf(sim: Sim, kingdom: Kingdom): void {
  for (const war of [...sim.world.activeWars]) {
    war.attackers = war.attackers.filter((id) => id !== kingdom.id);
    war.defenders = war.defenders.filter((id) => id !== kingdom.id);
    if (war.attackers.length === 0 || war.defenders.length === 0) makePeaceForWar(sim, war, true);
  }
  recountWars(sim);
}

// -------------------------------------------------------------- leagues ---

export function allianceOf(sim: Sim, kingdom: Kingdom): Alliance | null {
  return sim.world.alliances.find((a) => a.id === kingdom.allianceId) ?? null;
}

export function formOrJoinAlliance(sim: Sim, a: Kingdom, b: Kingdom): Alliance | null {
  if (a.id === b.id || a.wars.includes(b.id)) return null;
  let league = allianceOf(sim, a);
  const other = allianceOf(sim, b);
  if (league && other && league.id === other.id) return league;
  if (league && other) leaveAlliance(sim, b, true);
  const joining = league ? b : other ? a : null;
  league ??= other;
  if (league && joining) {
    joining.allianceId = league.id;
    league.memberIds.push(joining.id);
    record(sim, 'league_joined', 'peace', 1, { realm: joining.name, league: league.name }, joining.capitalX, joining.capitalY);
  } else {
    league = {
      id: sim.world.nextId++,
      name: leagueName(sim),
      color: LEAGUE_COLORS[sim.world.alliances.length % LEAGUE_COLORS.length],
      founderId: a.id,
      memberIds: [a.id, b.id],
      foundedYear: sim.world.year,
    };
    sim.world.alliances.push(league);
    a.allianceId = league.id;
    b.allianceId = league.id;
    record(sim, 'league_founded', 'peace', 2, { realm: a.name, ally: b.name, league: league.name }, a.capitalX, a.capitalY);
  }
  sim.sound({ kind: 'peace', x: a.capitalX, y: a.capitalY });
  remember(sim, a, b, 12);
  return league;
}

export function leaveAlliance(sim: Sim, kingdom: Kingdom, quiet = false): void {
  const league = allianceOf(sim, kingdom);
  kingdom.allianceId = null;
  if (!league) return;
  league.memberIds = league.memberIds.filter((id) => id !== kingdom.id);
  if (!quiet) record(sim, 'league_left', 'kingdom', 1, { realm: kingdom.name, league: league.name }, kingdom.capitalX, kingdom.capitalY);
  if (league.memberIds.length >= 2) return;
  for (const k of sim.world.kingdoms) if (k.allianceId === league.id) k.allianceId = null;
  sim.world.alliances.splice(sim.world.alliances.indexOf(league), 1);
}

// --------------------------------------------------------- foreign policy ---

/** One second at the foreign office of one realm. */
export function stepPolicy(sim: Sim, kingdom: Kingdom): void {
  const { world } = sim;
  for (const other of world.kingdoms) {
    if (other.id === kingdom.id) continue;
    const memory = relationOf(kingdom, other.id).factors.find((f) => f.label === 'memory');
    if (memory) memory.delta *= 0.988;
    judge(sim, kingdom, other);
  }
  if (kingdom.wars.length > 0) command(sim, kingdom);
  else consider(sim, kingdom);
}

function consider(sim: Sim, kingdom: Kingdom): void {
  const { world } = sim;
  if (world.kingdoms.length < 2) return;
  // Friendship first: a shared threat or a warm heart makes a league.
  if (kingdom.allianceId === null && kingdom.population > 14 && sim.rand() < (kingdom.diplomacyTrait === 'diplomatic' ? 0.05 : 0.02)) {
    const friends = world.kingdoms.filter((k) => k.id !== kingdom.id && !k.wars.includes(kingdom.id) && relationOf(kingdom, k.id).opinion >= 26 && relationOf(k, kingdom.id).opinion >= 16);
    if (friends.length > 0) {
      const friend = pick(sim, friends);
      const league = allianceOf(sim, friend);
      if (!league || league.memberIds.length < Math.max(2, Math.ceil(world.kingdoms.length * 0.45))) formOrJoinAlliance(sim, kingdom, friend);
      return;
    }
  }
  if (kingdom.warCooldown > 0 || kingdom.population < 26 || kingdom.soldiers < 5 || kingdom.warExhaustion > 25 || kingdom.famine > 4) return;
  const temper = { peaceful: 0.35, diplomatic: 0.55, mercantile: 0.7, expansionist: 1.15, militarist: 1.5 }[kingdom.diplomacyTrait];
  const zeal = omenIs(sim, 'comet') || omenIs(sim, 'red_moon') ? 1.6 : 1;
  if (sim.rand() > 0.07 * temper * zeal) return;
  const target = chooseVictim(sim, kingdom);
  if (!target) return;
  const grudge = relationOf(kingdom, target.id).factors.find((f) => f.label === 'memory')?.delta ?? 0;
  const kind: WarKind = grudge < -24 ? 'revenge' : kingdom.race === 'orcs' && sim.rand() < 0.55 ? 'raid' : 'conquest';
  declareWar(sim, kingdom, target, kind);
}

function chooseVictim(sim: Sim, kingdom: Kingdom): Kingdom | null {
  const own = might(kingdom);
  let best: Kingdom | null = null;
  let bestScore = 8;
  for (const other of sim.world.kingdoms) {
    if (other.id === kingdom.id || other.population < 6) continue;
    const relation = relationOf(kingdom, other.id);
    if (relation.truceUntilYear > sim.world.year || relation.status === 'allied' || relation.opinion > 30) continue;
    const gap = distanceBetween(sim, kingdom, other);
    if (gap > 120 || !canReach(sim, kingdom, other)) continue;
    let guard = might(other);
    const league = allianceOf(sim, other);
    for (const id of league?.memberIds ?? []) if (id !== other.id) guard += might(sim.kingdoms.get(id) ?? other) * 0.4;
    const score = -relation.opinion * 0.45 + (own / guard - 0.85) * 34 - gap * 0.14 + (other.wars.length > 0 ? 8 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = other;
    }
  }
  return best;
}

/** Whether any army of the realm could get to the other one, on foot or by ship. */
function canReach(sim: Sim, a: Kingdom, b: Kingdom): boolean {
  refreshRegions(sim);
  const theirs = citiesOf(sim, b);
  for (const own of citiesOf(sim, a)) {
    const from = sim.region[own.ty * sim.w + own.tx];
    if (theirs.some((c) => sim.region[c.ty * sim.w + c.tx] === from)) return true;
    if (canSail(sim, a, own) && theirs.some((c) => findLanding(sim, c.ty * sim.w + c.tx, sim.seaRegion[own.quaySea]) !== null)) return true;
  }
  return false;
}

/** The great power of the age, once it holds nearly half of all strength. */
export function checkBalance(sim: Sim): void {
  const { world } = sim;
  if (world.kingdoms.length < 4) return;
  let total = 0;
  let top: Kingdom | null = null;
  for (const k of world.kingdoms) {
    total += might(k);
    if (!top || might(k) > might(top)) top = k;
  }
  if (!top || might(top) < total * 0.44 || top.population < 90 || world.activeWars.some((w) => w.kind === 'coalition')) return;
  const hegemon = top;
  const allies = world.kingdoms.filter((k) => k.id !== hegemon.id && k.population >= 18 && relationOf(k, hegemon.id).truceUntilYear <= world.year && canReach(sim, k, hegemon));
  if (allies.length < 2) return;
  const lead = allies.reduce((best, k) => (might(k) > might(best) ? k : best));
  if (hegemon.allianceId !== null) leaveAlliance(sim, hegemon, true);
  // Old quarrels are put aside for the greater one.
  for (const a of allies) for (const b of allies) if (a.id < b.id) makePeaceBetween(sim, a, b);
  const war = openWar(sim, lead, hegemon, 'coalition', warGoal(sim, lead, hegemon));
  if (!war) return;
  for (const ally of allies) {
    if (ally.id !== lead.id) war.attackers.push(ally.id);
    ally.warCooldown = 60;
  }
  recountWars(sim);
  record(sim, 'war_coalition', 'war', 3, { realm: lead.name, enemy: hegemon.name, count: allies.length }, hegemon.capitalX, hegemon.capitalY);
  sim.sound({ kind: 'war', x: hegemon.capitalX, y: hegemon.capitalY });
}

// --------------------------------------------------------------- command ---

/** Raise armies while at war: relief for towns in need, then the offensive. */
function command(sim: Sim, kingdom: Kingdom): void {
  const { world } = sim;
  const cities = citiesOf(sim, kingdom);
  if (cities.length === 0) return;
  const armies = world.parties.filter((p) => p.kingdomId === kingdom.id && (p.kind === 'army' || p.kind === 'raid'));

  for (const city of cities) {
    if (city.captureProgress <= 0 && world.time - city.alarmAt > 3) continue;
    if (armies.some((p) => p.goalCityId === city.id && p.state !== 'retreat')) continue;
    const helper = cities
      .filter((c) => c.id !== city.id && (sim.cityInfo.get(c.id)?.garrison ?? 0) >= 6 && sameLand(sim, c, city) && Math.hypot(c.tx - city.tx, c.ty - city.ty) < 60)
      .sort((a, b) => Math.hypot(a.tx - city.tx, a.ty - city.ty) - Math.hypot(b.tx - city.tx, b.ty - city.ty))[0];
    if (helper) {
      const party = formParty(sim, { kind: 'army', members: soldiersOf(sim, helper, 0.6), kingdomId: kingdom.id, side: kingdom.slot, home: helper, goalCity: city, muster: 1 });
      if (party) return;
    }
  }

  // One great host at a time; only a wide realm can afford a second front.
  const offensives = armies.filter((p) => p.state !== 'retreat' && sim.cities.get(p.goalCityId)?.kingdomId !== kingdom.id);
  if (offensives.length >= (cities.length >= 5 ? 2 : 1) || world.time < kingdom.musterAt || kingdom.warExhaustion > 70) return;
  const war = world.activeWars.find((w) => w.attackers.includes(kingdom.id) || w.defenders.includes(kingdom.id));
  if (!war) return;
  const attacking = war.attackers.includes(kingdom.id);
  // A defender strikes back only when it has the numbers.
  const foes = (attacking ? war.defenders : war.attackers).map((id) => sim.kingdoms.get(id)).filter((k): k is Kingdom => k !== undefined);
  if (foes.length === 0) return;
  const foe = foes.reduce((best, k) => (distanceBetween(sim, kingdom, k) < distanceBetween(sim, kingdom, best) ? k : best));
  if (!attacking && might(kingdom) < might(foe) * 0.8) return;
  const wanted = sim.cities.get(war.goalCityId);
  const goal = wanted && wanted.kingdomId === foe.id ? wanted : warGoal(sim, kingdom, foe);
  if (!goal || offensives.some((p) => p.goalCityId === goal.id)) return;
  if (!attacking || !wanted) war.goalCityId = attacking ? goal.id : war.goalCityId;
  const guards = sim.cityInfo.get(goal.id)?.garrison ?? 0;

  // The town nearest to the goal gathers whoever the others can spare.
  const bases = cities
    .filter((c) => sameLand(sim, c, goal) || (canSail(sim, kingdom, c) && findLanding(sim, goal.ty * sim.w + goal.tx, sim.seaRegion[c.quaySea]) !== null))
    .sort((a, b) => Math.hypot(a.tx - goal.tx, a.ty - goal.ty) - Math.hypot(b.tx - goal.tx, b.ty - goal.ty));
  const base = bases[0];
  if (!base) return;
  const band = soldiersOf(sim, base, 0.85);
  for (const c of cities) {
    if (c.id === base.id || !sameLand(sim, c, base) || Math.hypot(c.tx - base.tx, c.ty - base.ty) > 55) continue;
    band.push(...soldiersOf(sim, c, 0.7));
  }
  const raid = war.kind === 'raid' && attacking;
  const need = raid ? 6 : Math.max(10, Math.min(kingdom.soldiers * 0.6, guards * 1.4));
  // The longer the armies stare at each other, the smaller the excuse to march.
  if (band.length < need * Math.max(0.6, 1 - (world.time - war.lastBlowAt) / 160)) return;
  const party = formParty(sim, { kind: raid ? 'raid' : 'army', members: band.slice(0, 90), kingdomId: kingdom.id, side: kingdom.slot, home: base, goalCity: goal, muster: 6 });
  if (!party) return;
  kingdom.musterAt = world.time + 24;
  const king = sim.units.get(kingdom.kingId);
  if (!raid) record(sim, 'army_marches', 'war', 1, { realm: kingdom.name, city: goal.name, size: party.size, captain: party.name || (king?.name ?? '') }, base.tx, base.ty);
}

function sameLand(sim: Sim, a: City, b: City): boolean {
  return sim.region[a.ty * sim.w + a.tx] === sim.region[b.ty * sim.w + b.tx];
}

function soldiersOf(sim: Sim, city: City, share: number): Unit[] {
  const all = sim.world.units.filter((u) => u.cityId === city.id && u.hp > u.maxHp * 0.5 && u.partyId === 0 && !u.onBoat && (u.role === 'soldier' || u.role === 'archer'));
  return all.slice(0, Math.ceil(all.length * share));
}

// ----------------------------------------------------- watching the wars ---

/** Once a second: weariness, the end of wars, and battles worth a line in the chronicle. */
export function stepWars(sim: Sim): void {
  const { world } = sim;
  for (const war of [...world.activeWars]) {
    const sides = [war.attackers, war.defenders].map((ids) => ids.map((id) => sim.kingdoms.get(id)).filter((k): k is Kingdom => k !== undefined));
    if (sides[0].length === 0 || sides[1].length === 0) {
      makePeaceForWar(sim, war, true);
      continue;
    }
    const age = world.time - war.startedAt;
    const quiet = world.time - war.lastBlowAt;
    const tired = Math.max(sides[0][0].warExhaustion, sides[1][0].warExhaustion);
    war.warExhaustion = Math.min(100, tired + age * 0.12);
    const marching = world.parties.some((p) => (war.attackers.includes(p.kingdomId) || war.defenders.includes(p.kingdomId)) && (p.kind === 'army' || p.kind === 'raid') && p.state !== 'retreat');
    const besieging = world.parties.some((p) => p.state === 'siege' && (war.attackers.includes(p.kingdomId) || war.defenders.includes(p.kingdomId)));
    // Nobody signs anything while a town is about to fall.
    if (besieging && tired < 92) continue;
    const settled = war.attackerScore + war.defenderScore > 0 && !marching;
    if (
      (quiet > 80 && !marching) || quiet > 170 || war.warExhaustion >= 100 ||
      (tired > 62 && sim.rand() < 0.08) || (settled && age > 40 && sim.rand() < (war.kind === 'raid' ? 0.12 : 0.03)) ||
      (war.kind === 'raid' && age > 100 && sim.rand() < 0.05)
    ) makePeaceForWar(sim, war);
  }
  for (let n = sim.battles.length - 1; n >= 0; n--) {
    const battle = sim.battles[n];
    if (world.time - battle.lastAt < 8) continue;
    sim.battles.splice(n, 1);
    if (battle.dead < 12) continue;
    const [first, second] = [...battle.losses.entries()].sort((a, b) => b[1] - a[1]).map(([side]) => sim.slots[side] ?? null);
    const near = nearestCity(sim, battle.x, battle.y);
    record(sim, 'battle', 'war', battle.dead >= 30 ? 3 : 2, { city: near?.name ?? '', dead: battle.dead, realm: first?.name ?? '', enemy: second?.name ?? '' }, battle.x, battle.y);
  }
}
