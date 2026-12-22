/**
 * The clock of the world. One tick is a twentieth of a second and always does
 * the same kind of work: bodies move every tick, minds and councils take turns,
 * so the cost is spread evenly instead of piling up on the full second.
 */

import type { RaceType, Unit, WorldState } from '../game/types.ts';
import { createRng } from '../game/worldGen.ts';
import { dropMeteor, stepProjectiles, stepTornados } from './blasts.ts';
import { raise, rollCall, siteScore, stepCity, stepRoadworks } from './cities.ts';
import { stepDirector } from './director.ts';
import { stepBoats, stepCaravans, stepCommerce } from './fleet.ts';
import { ail, folkMove, folkThink } from './folk.ts';
import { buildFields } from './nav.ts';
import { memberMove, memberThink, musterRolls, stepParties } from './parties.ts';
import { foundRealm, shelter, stepRealm } from './realms.ts';
import {
  PLAIN, TICK, YEAR_SECONDS, isGround, isPerson, pick, rebuildHash, refreshRegions, setFire, simOf, takeCensus, tileAt, touch, type Sim, type SoundCue,
} from './sim.ts';
import { omenIs, stepSky } from './sky.ts';
import { ADULT_AGE, applyStats, die, reap, spawn } from './units.ts';
import { checkBalance, stepPolicy, stepWars } from './wars.ts';
import { repopulate, scald, stepFires, stepLand, stepVolcanoes, wildMove, wildSpot, wildThink } from './wilds.ts';

const TICKS_PER_SECOND = Math.round(1 / TICK);
/** Nodes the short searches of one tick may open altogether. */
const PATH_BUDGET = 5000;

export function tickWorld(sim: Sim): void {
  const { world } = sim;
  const tick = ++sim.tick;
  world.time += TICK;
  calendar(sim);

  sim.pathBudget = PATH_BUDGET;
  buildFields(sim);
  rebuildHash(sim);

  // The second is cut into twenty slots; each kind of council sits in its own.
  const slot = tick % TICKS_PER_SECOND;
  if (slot === 1) takeCensus(sim);
  else if (slot === 2) rollCall(sim);
  else if (slot === 3) shelter(sim);
  else if (slot === 4) stepWars(sim);
  else if (slot === 5) stepDirector(sim);
  else if (slot === 6) stepRoadworks(sim);
  else if (slot === 7) stepVolcanoes(sim);
  else if (slot === 8) refreshRegions(sim);
  else if (slot === 9) omenDeeds(sim);
  if (tick % (TICKS_PER_SECOND * 3) === 10) stepCommerce(sim);
  if (tick % (TICKS_PER_SECOND * 4) === 11) repopulate(sim);
  if (tick % (TICKS_PER_SECOND * 6) === 12) checkBalance(sim);
  if (tick % 10 === 0) musterRolls(sim);

  const { cities, kingdoms } = world;
  for (let n = cities.length - 1; n >= 0; n--) if (cities[n] && (tick + cities[n].id) % TICKS_PER_SECOND === 0) stepCity(sim, cities[n]);
  for (let n = kingdoms.length - 1; n >= 0; n--) {
    const k = kingdoms[n];
    if (!k) continue;
    if ((tick + k.id * 3) % TICKS_PER_SECOND === 0) stepRealm(sim, k);
    else if ((tick + k.id * 3) % TICKS_PER_SECOND === 10) stepPolicy(sim, k);
  }

  stepParties(sim);
  stepBoats(sim);
  stepCaravans(sim);
  stepUnits(sim);
  for (const b of world.buildings) if (b.hitFlash > 0) b.hitFlash -= TICK;
  stepProjectiles(sim);
  stepTornados(sim);
  stepSky(sim);
  stepLand(sim);
  if (tick % 4 === 0) stepFires(sim, TICK * 4);
  reap(sim);
}

function calendar(sim: Sim): void {
  const { world } = sim;
  const months = (world.time / YEAR_SECONDS) * 12;
  world.year = 1 + Math.floor(months / 12);
  world.month = 1 + (Math.floor(months) % 12);
}

function stepUnits(sim: Sim): void {
  const { units } = sim.world;
  const { tick } = sim;
  // Units born during the loop wait for the next tick.
  const count = units.length;
  for (let n = 0; n < count; n++) {
    const u = units[n];
    u.px = u.x;
    u.py = u.y;
    if (u.hp <= 0 || u.onBoat) continue;
    if (u.attackCooldown > 0) u.attackCooldown -= TICK;
    if (u.hitFlash > 0) u.hitFlash -= TICK;
    if (u.interactionTimer > 0) {
      u.interactionTimer -= TICK;
      if (u.interactionTimer <= 0) u.interactionKind = null;
    }
    // Once a second, each unit on its own beat: age, illness, fire underfoot.
    if ((tick + u.id) % TICKS_PER_SECOND === 0) {
      ageing(sim, u);
      if (u.hp <= 0) continue;
      if (u.sick !== 0) ail(sim, u);
      scald(sim, u);
      if (u.hp <= 0) continue;
    }
    const party = u.partyId !== 0 ? sim.parties.get(u.partyId) : undefined;
    if (tick >= u.thinkAt) {
      if (party) memberThink(sim, u, party);
      else if (u.kingdomId !== 0) folkThink(sim, u);
      else wildThink(sim, u);
      if (u.hp <= 0) continue;
    }
    // The mind may have changed sides just now, so ask again whose rules apply.
    if (u.partyId !== 0 && party) memberMove(sim, u, party);
    else if (u.kingdomId !== 0) folkMove(sim, u);
    else wildMove(sim, u);
    const type = sim.world.tiles[tileAt(sim, u.x, u.y)].type;
    u.isSwimming = u.altitude === 0 && (type === 'shallow_water' || type === 'close_ocean' || type === 'deep_ocean');
  }
  if (tick % 3 === 0) elbowRoom(sim);
}

function ageing(sim: Sim, u: Unit): void {
  const before = u.age;
  u.age += 1 / YEAR_SECONDS;
  if (isPerson(u) && before < ADULT_AGE + 1 && Math.floor(before) !== Math.floor(u.age)) applyStats(u);
  if (u.age > u.lifespan && !u.traits.includes('immortal') && sim.rand() < 0.08) die(sim, u);
}

/** Nudge apart those who stand on each other's feet. */
function elbowRoom(sim: Sim): void {
  const { units } = sim.world;
  for (let cell = 0; cell < sim.cellStart.length - 1; cell++) {
    const from = sim.cellStart[cell];
    const to = sim.cellStart[cell + 1];
    for (let i = from; i < to; i++) {
      const a = units[sim.cellUnits[i]];
      if (!a || a.hp <= 0 || a.altitude > 0) continue;
      for (let j = i + 1; j < Math.min(to, i + 12); j++) {
        const b = units[sim.cellUnits[j]];
        if (!b || b.hp <= 0 || b.altitude > 0) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d2 = dx * dx + dy * dy;
        if (d2 > 0.2 || d2 === 0) continue;
        const push = (0.45 - Math.sqrt(d2)) * 0.12;
        nudge(sim, a, -dx * push, -dy * push);
        nudge(sim, b, dx * push, dy * push);
      }
    }
  }
}

function nudge(sim: Sim, u: Unit, dx: number, dy: number): void {
  if (sim.walk[tileAt(sim, u.x + dx, u.y + dy)] === 0) return;
  u.x += dx;
  u.y += dy;
}

/** What the sign in the sky does by itself, once a second. */
function omenDeeds(sim: Sim): void {
  const { rand } = sim;
  if (sim.world.kingdoms.length === 0) return;
  if (omenIs(sim, 'starfall') && rand() < 0.16) {
    const at = wildSpot(sim, 10);
    if (at >= 0) dropMeteor(sim, at % sim.w, Math.floor(at / sim.w), true);
  } else if (omenIs(sim, 'black_sun') && rand() < 0.3 && (sim.census.skeleton ?? 0) < 40 && sim.graves.length > 0) {
    const grave = pick(sim, sim.graves);
    if (isGround(sim, grave)) spawn(sim, 'skeleton', (grave % sim.w) + 0.5, Math.floor(grave / sim.w) + 0.5);
  } else if (omenIs(sim, 'great_drought') && rand() < 0.05) {
    const i = Math.floor(rand() * sim.n);
    if (sim.world.tiles[i].flora !== 'none' && sim.walk[i] > PLAIN) setFire(sim, i, 5);
  }
}

// ----------------------------------------------------------- real time ---

/** Milliseconds of simulation one frame may cost before the world runs a little slower instead. */
const FRAME_BUDGET = 9;
/** Real seconds of debt worth catching up on. */
const MAX_BACKLOG = 0.25;

/**
 * Run the world for `dt` real seconds at the given speed. Sets `sim.alpha`, the
 * share of the next tick already elapsed, for the renderer to blend with.
 */
export function advance(world: WorldState, dt: number, speed: number, sound?: (cue: SoundCue) => void): void {
  const sim = simOf(world);
  if (sound) sim.sound = sound;
  if (speed <= 0) return;
  sim.backlog = Math.min(sim.backlog + dt * speed, MAX_BACKLOG * speed);
  const started = performance.now();
  while (sim.backlog >= TICK) {
    tickWorld(sim);
    sim.backlog -= TICK;
    if (performance.now() - started > FRAME_BUDGET) {
      // Too much for one frame: let the calendar lag rather than the picture.
      sim.backlog = Math.min(sim.backlog, TICK);
      break;
    }
  }
  sim.alpha = Math.min(1, sim.backlog / TICK);
}

// --------------------------------------------------------- first people ---

export const STARTER_RACES: readonly RaceType[] = ['humans', 'elves', 'dwarves', 'orcs'];

/** Settle a village for each chosen race and, with wildlife on, fill the meadows. */
export function seedStarterCivilizations(world: WorldState, chosen: readonly RaceType[] = STARTER_RACES, wildlife = true): void {
  world.wildlife = wildlife;
  const sim = simOf(world);
  const dice = createRng(world.seed + 5555);
  const races = STARTER_RACES.filter((race) => chosen.includes(race));
  const spacing = Math.max(20, Math.min(46, Math.floor(Math.min(sim.w, sim.h) * 0.28)));
  const homes: number[] = [];
  for (const race of races) {
    let best = -1;
    let bestScore = 0;
    for (let attempt = 0; attempt < 420; attempt++) {
      const x = 8 + Math.floor(dice() * (sim.w - 16));
      const y = 8 + Math.floor(dice() * (sim.h - 16));
      const gap = attempt < 280 ? spacing : spacing * 0.6;
      if (homes.some((h) => Math.hypot((h % sim.w) - x, Math.floor(h / sim.w) - y) < gap)) continue;
      const i = y * sim.w + x;
      // A village needs room to become a realm: small islets come last.
      const score = siteScore(sim, i, race) * Math.min(1, 0.25 + (sim.regionSize[sim.region[i]] ?? 0) / 1400);
      if (score > bestScore) {
        bestScore = score;
        best = i;
      }
    }
    if (best >= 0) {
      homes.push(best);
      settleVillage(sim, race, best);
    }
  }
  if (wildlife) {
    for (let n = 0; n < Math.round(sim.landTiles / 900); n++) {
      const at = wildSpot(sim, 9);
      if (at < 0) break;
      const kind = pick(sim, ['sheep', 'sheep', 'cow', 'pig', 'wolf', 'bear'] as const);
      const size = kind === 'bear' ? 1 : kind === 'wolf' ? 2 : 4;
      for (let k = 0; k < size; k++) {
        const x = (at % sim.w) + 0.5 + (sim.rand() - 0.5) * 3;
        const y = Math.floor(at / sim.w) + 0.5 + (sim.rand() - 0.5) * 3;
        if (isGround(sim, tileAt(sim, x, y))) spawn(sim, kind, x, y, { quiet: true });
      }
    }
  }
  takeCensus(sim);
  world.story.nextBeat = 14;
}

function settleVillage(sim: Sim, race: RaceType, tile: number): void {
  const cx = tile % sim.w;
  const cy = Math.floor(tile / sim.w);
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      const i = tile + dy * sim.w + dx;
      const flora = sim.world.tiles[i].flora;
      if (dx * dx + dy * dy > 6 || flora === 'none' || flora === 'volcano' || flora === 'gold_ore' || flora === 'stone_ore') continue;
      sim.world.tiles[i].flora = 'none';
      touch(sim, i);
    }
  }
  const people: Unit[] = [];
  for (let n = 0; n < 12; n++) {
    people.push(spawn(sim, race, cx + 0.5 + (sim.rand() - 0.5) * 4, cy + 0.9 + (sim.rand() - 0.5) * 3, { quiet: true, age: n < 9 ? 17 + sim.rand() * 14 : 6 + sim.rand() * 6 }));
  }
  const realm = foundRealm(sim, race, tile, { followers: people, silent: true });
  if (!realm) return;
  const city = sim.cities.get(realm.capitalCityId);
  if (!city) return;
  for (const [dx, dy] of [[2, 0], [-2, 1], [1, 2]] as const) {
    const i = tile + dy * sim.w + dx;
    if (isGround(sim, i) && sim.site[i] === 0) raise(sim, city, 'tent', i, true);
  }
}
