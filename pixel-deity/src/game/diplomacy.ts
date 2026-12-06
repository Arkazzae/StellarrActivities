import { claimCityTerritory } from './borders.ts';
import { isTreeFlora } from './ecosystem.ts';
import { areSameLandmass, getLandmassId } from './pathfinding.ts';
import { buildSmartRoadBetween } from './roads.ts';
import { initKingdomTech } from './tech.ts';
import type {
  Alliance,
  City,
  DiplomacyTrait,
  DiplomaticFactor,
  DiplomaticRelation,
  Kingdom,
  RaceType,
  RelationStatus,
  Unit,
  WarKind,
  WarRecord,
  WorldState,
} from './types.ts';
import { createRng, isWalkableLand, isWaterTile, type Rng } from './worldGen.ts';

export interface DiplomacyHooks {
  claimTerritory?: (
    world: WorldState,
    kingdomId: number,
    cx: number,
    cy: number,
    radius: number
  ) => void;
  spawnCitizen?: (
    world: WorldState,
    kingdom: Kingdom,
    x: number,
    y: number,
    rng: Rng
  ) => Unit | null;
  pushEvent?: (
    world: WorldState,
    text: string,
    kind: 'kingdom' | 'war' | 'disaster' | 'peace'
  ) => void;
  emitParticle?: (
    x: number,
    y: number,
    vx: number,
    vy: number,
    color: string,
    size: number,
    life: number
  ) => void;
  onSound?: (kind: 'war' | 'peace' | 'build' | 'kingdom') => void;
}

export const DIPLOMACY_TRAIT_LABELS: Record<DiplomacyTrait, string> = {
  peaceful: 'Pokojowy',
  expansionist: 'Ekspansywny',
  militarist: 'Militarysta',
  mercantile: 'Kupiecki',
  diplomatic: 'Dyplomata',
};

export const RELATION_STATUS_LABELS: Record<RelationStatus, string> = {
  war: 'Wojna',
  hostile: 'Wrogi',
  neutral: 'Neutralny',
  friendly: 'Przyjazny',
  allied: 'Sojusznik',
  truce: 'Rozejm',
};

export const WAR_KIND_LABELS: Record<WarKind, string> = {
  conquest: 'Wojna o wpływy',
  coalition: 'Wojna koalicyjna',
  civil_war: 'Wojna domowa',
};

const CITY_NAMES: Record<RaceType, string[]> = {
  humans: [
    'Białogród',
    'Solport',
    'Nowy Gród',
    'Złotoryja',
    'Brzeg',
    'Ostroga',
    'Lipowiec',
    'Kamienica',
    'Koronów',
    'Przystań',
  ],
  elves: [
    'Sylvaria',
    'Srebrny Gaj',
    'Liściogród',
    'Lunaria',
    'Świetlisko',
    'Brzozów',
    'Gwiezdny Łuk',
    'Zielony Świt',
  ],
  dwarves: [
    'Kowadłogród',
    'Żelazna Skała',
    'Młotów',
    'Głębina',
    'Rudogóra',
    'Tarcza',
    'Kuźnica',
    'Granitów',
  ],
  orcs: [
    'Krwawy Obóz',
    'Kościan',
    'Grzmot',
    'Żelazny Kieł',
    'Czacha',
    'Wargów',
    'Popielisko',
    'Gromogród',
  ],
};

const REBEL_PREFIXES: Record<RaceType, string[]> = {
  humans: ['Wolne', 'Zbuntowane', 'Nowe', 'Księstwo'],
  elves: ['Wolny', 'Cienisty', 'Srebrny', 'Rozłam'],
  dwarves: ['Wolny', 'Żelazny', 'Buntowniczy', 'Nowy'],
  orcs: ['Krwawe', 'Dzika', 'Wolna', 'Mroczna'],
};

const REBEL_PALETTES = [
  { fill: 'rgba(244, 63, 94, 0.30)', border: '#fb7185' },
  { fill: 'rgba(168, 85, 247, 0.30)', border: '#c084fc' },
  { fill: 'rgba(20, 184, 166, 0.30)', border: '#2dd4bf' },
  { fill: 'rgba(249, 115, 22, 0.30)', border: '#fb923c' },
  { fill: 'rgba(132, 204, 22, 0.30)', border: '#a3e635' },
  { fill: 'rgba(14, 165, 233, 0.30)', border: '#38bdf8' },
];

const ALLIANCE_NAMES: Array<{ name: string; motto: string; color: string }> = [
  { name: 'Pakt Północy', motto: 'Jedna tarcza przeciw burzy', color: '#38bdf8' },
  { name: 'Liga Złotego Słońca', motto: 'Handel i pokój ponad murami', color: '#facc15' },
  { name: 'Przymierze Stali', motto: 'Wierni bracia w boju i chwale', color: '#a78bfa' },
  { name: 'Związek Wolnych Miast', motto: 'Wolność, rzemiosło i wspólna straż', color: '#34d399' },
  { name: 'Unia Gwiazd', motto: 'Światło mądrości łączy narody', color: '#fb923c' },
  { name: 'Pakt Żelaznej Korony', motto: 'Zjednoczeni nie upadną nigdy', color: '#f472b6' },
];

const RACE_BASE_AFFINITY: Record<RaceType, Record<RaceType, number>> = {
  humans: { humans: 20, elves: 8, dwarves: 12, orcs: -20 },
  elves: { humans: 8, elves: 22, dwarves: -6, orcs: -26 },
  dwarves: { humans: 12, elves: -6, dwarves: 22, orcs: -22 },
  orcs: { humans: -20, elves: -26, dwarves: -22, orcs: 10 },
};

const diplomacyAccumMap = new WeakMap<WorldState, number>();
const diplomacyRngMap = new WeakMap<WorldState, Rng>();

function getDiplomacyRng(world: WorldState): Rng {
  let r = diplomacyRngMap.get(world);
  if (!r) {
    r = createRng((world.seed ^ 0x51a7b3) >>> 0);
    diplomacyRngMap.set(world, r);
  }
  return r;
}

export function pickDiplomacyTrait(race: RaceType, rng: Rng): DiplomacyTrait {
  const r = rng();
  if (race === 'orcs') {
    if (r < 0.48) return 'militarist';
    if (r < 0.82) return 'expansionist';
    return 'mercantile';
  }
  if (race === 'elves') {
    if (r < 0.38) return 'diplomatic';
    if (r < 0.72) return 'peaceful';
    if (r < 0.88) return 'mercantile';
    return 'expansionist';
  }
  if (race === 'dwarves') {
    if (r < 0.4) return 'mercantile';
    if (r < 0.68) return 'militarist';
    if (r < 0.85) return 'diplomatic';
    return 'expansionist';
  }
  // humans
  if (r < 0.25) return 'diplomatic';
  if (r < 0.48) return 'mercantile';
  if (r < 0.72) return 'expansionist';
  if (r < 0.88) return 'peaceful';
  return 'militarist';
}

function pickUniqueCityName(world: WorldState, race: RaceType, rng: Rng): string {
  const existing = new Set((world.cities ?? []).map((c) => c.name));
  const pool = CITY_NAMES[race];
  for (let i = 0; i < pool.length * 2; i++) {
    const candidate = pool[Math.floor(rng() * pool.length)];
    if (!existing.has(candidate)) return candidate;
  }
  const base = pool[Math.floor(rng() * pool.length)];
  return `Nowy ${base}`;
}

export function ensureDiplomacyContainers(world: WorldState, rng?: Rng): void {
  if (!world.cities) world.cities = [];
  if (!world.alliances) world.alliances = [];
  if (!world.activeWars) world.activeWars = [];

  const fallbackRng: Rng = rng ?? (() => 0.37);

  for (let i = 0; i < world.kingdoms.length; i++) {
    const k = world.kingdoms[i];
    if (!k.diplomacyTrait) {
      k.diplomacyTrait = pickDiplomacyTrait(k.race, fallbackRng);
    }
    if (!k.relations) k.relations = {};
    if (k.allianceId === undefined) k.allianceId = null;
    if (k.warExhaustion === undefined) k.warExhaustion = 0;
    if (k.rebellionCooldown === undefined) k.rebellionCooldown = 14;
    if (k.colonizeCooldown === undefined) k.colonizeCooldown = 18;

    const hasCapital = world.cities.some((c) => c.kingdomId === k.id);
    if (!hasCapital) {
      registerCapitalCity(world, k, fallbackRng);
    }
  }
}

export function registerCapitalCity(world: WorldState, kingdom: Kingdom, rng: Rng): City {
  if (!world.cities) world.cities = [];
  const city: City = {
    id: world.nextId++,
    name: pickUniqueCityName(world, kingdom.race, rng),
    kingdomId: kingdom.id,
    race: kingdom.race,
    tx: kingdom.capitalX,
    ty: kingdom.capitalY,
    isCapital: true,
    loyalty: 100,
    unrestTimer: 0,
    foundedYear: world.year,
    population: kingdom.population,
    tileCount: kingdom.tileCount,
  };
  world.cities.push(city);

  for (const b of world.buildings) {
    if (b.kingdomId === kingdom.id && b.cityId === undefined) {
      b.cityId = city.id;
    }
  }
  for (const u of world.units) {
    if (u.kingdomId === kingdom.id && u.cityId === undefined) {
      u.cityId = city.id;
    }
  }
  return city;
}

export function getKingdomAlliance(world: WorldState, kingdomId: number): Alliance | null {
  const alliances = world.alliances ?? [];
  return alliances.find((a) => a.memberIds.includes(kingdomId)) ?? null;
}

export function areKingdomsAllied(world: WorldState, idA: number, idB: number): boolean {
  if (idA === idB) return true;
  const a = getKingdomAlliance(world, idA);
  return a !== null && a.memberIds.includes(idB);
}

export function getRelation(
  kingdomA: Kingdom,
  otherId: number
): DiplomaticRelation {
  if (!kingdomA.relations) kingdomA.relations = {};
  let rel = kingdomA.relations[otherId];
  if (!rel) {
    rel = {
      opinion: 0,
      status: 'neutral',
      truceUntilYear: 0,
      tradeCount: 0,
      factors: [],
    };
    kingdomA.relations[otherId] = rel;
  }
  return rel;
}

export function recordTradeDiplomacy(
  world: WorldState,
  kingdomAId: number,
  kingdomBId: number
): void {
  if (kingdomAId === kingdomBId) return;
  const kA = world.kingdoms.find((k) => k.id === kingdomAId);
  const kB = world.kingdoms.find((k) => k.id === kingdomBId);
  if (!kA || !kB) return;

  const relAB = getRelation(kA, kB.id);
  const relBA = getRelation(kB, kA.id);
  relAB.tradeCount = Math.min(20, (relAB.tradeCount ?? 0) + 1);
  relBA.tradeCount = Math.min(20, (relBA.tradeCount ?? 0) + 1);
}

export function recordWarCasualty(
  world: WorldState,
  victimKingdomId: number,
  attackerKingdomId: number
): void {
  if (!victimKingdomId || !attackerKingdomId || victimKingdomId === attackerKingdomId) return;
  const wars = world.activeWars ?? [];
  for (let i = 0; i < wars.length; i++) {
    const war = wars[i];
    const victimIsAttacker = war.attackers.includes(victimKingdomId);
    const victimIsDefender = war.defenders.includes(victimKingdomId);
    if (!victimIsAttacker && !victimIsDefender) continue;

    if (victimIsAttacker) {
      war.attackerCasualties++;
    } else {
      war.defenderCasualties++;
    }
    war.warExhaustion = Math.min(100, war.warExhaustion + 3.2);

    const vk = world.kingdoms.find((k) => k.id === victimKingdomId);
    if (vk) {
      vk.warExhaustion = Math.min(100, (vk.warExhaustion ?? 0) + 4.5);
    }
    break;
  }
}

/**
 * Recomputes rich bilateral opinion (-100..+100), status, and human-readable Polish factors
 * for every pair of active kingdoms.
 */
export function recomputeDiplomaticRelations(world: WorldState): void {
  ensureDiplomacyContainers(world);

  const kingdoms = world.kingdoms;
  const armyCounts = new Map<number, number>();
  for (const u of world.units) {
    if (u.koTimer > 0 || !u.kingdomId) continue;
    if (u.role === 'soldier' || u.role === 'archer') {
      armyCounts.set(u.kingdomId, (armyCounts.get(u.kingdomId) ?? 0) + 1);
    }
  }

  for (let i = 0; i < kingdoms.length; i++) {
    const kA = kingdoms[i];
    if (!kA.relations) kA.relations = {};

    // Remove dead kingdoms from relations map
    for (const key of Object.keys(kA.relations)) {
      const oid = Number(key);
      if (!kingdoms.some((k) => k.id === oid)) {
        delete kA.relations[oid];
      }
    }

    for (let j = 0; j < kingdoms.length; j++) {
      if (i === j) continue;
      const kB = kingdoms[j];
      const rel = getRelation(kA, kB.id);
      const factors: DiplomaticFactor[] = [];
      let score = 0;

      // 1. Race affinity
      const raceDelta = RACE_BASE_AFFINITY[kA.race][kB.race];
      if (raceDelta !== 0) {
        factors.push({
          label: kA.race === kB.race ? 'Wspólna rasa' : raceDelta > 0 ? 'Pokrewne ludy' : 'Odmienna rasa',
          delta: raceDelta,
        });
        score += raceDelta;
      }

      // 2. Ruler diplomatic personality
      const traitA = kA.diplomacyTrait ?? 'diplomatic';
      const traitB = kB.diplomacyTrait ?? 'diplomatic';
      let traitDelta = 0;
      if (traitA === 'diplomatic' || traitA === 'peaceful') traitDelta += 10;
      if (traitB === 'diplomatic' || traitB === 'peaceful') traitDelta += 6;
      if (traitA === 'militarist') traitDelta -= 14;
      if (traitA === 'expansionist') traitDelta -= 8;
      if (traitA === 'mercantile' && traitB === 'mercantile') traitDelta += 12;
      if (traitDelta !== 0) {
        factors.push({
          label: traitDelta > 0 ? 'Dyplomatyczny dwór' : 'Agresywna polityka',
          delta: traitDelta,
        });
        score += traitDelta;
      }

      // 3. Active Alliance
      const allied = areKingdomsAllied(world, kA.id, kB.id);
      if (allied) {
        factors.push({ label: 'Wspólny sojusz', delta: 38 });
        score += 38;
      }

      // 4. Shared enemies
      let sharedEnemies = 0;
      for (const enemyId of kA.wars) {
        if (kB.wars.includes(enemyId)) sharedEnemies++;
      }
      if (sharedEnemies > 0) {
        const delta = Math.min(30, sharedEnemies * 18);
        factors.push({ label: 'Wspólny wróg', delta });
        score += delta;
      }

      // 5. Maritime Trade
      const trades = rel.tradeCount ?? 0;
      if (trades > 0) {
        const tradeDelta = Math.min(28, trades * 6);
        factors.push({ label: 'Handel morski', delta: tradeDelta });
        score += tradeDelta;
      }

      // 6. Border proximity / shared landmass friction
      const dist = Math.hypot(kA.capitalX - kB.capitalX, kA.capitalY - kB.capitalY);
      const sameIsland = areSameLandmass(world, kA.capitalX, kA.capitalY, kB.capitalX, kB.capitalY);
      if (sameIsland && dist < 34 && !allied) {
        const friction = traitA === 'expansionist' || traitA === 'militarist' ? -18 : -9;
        factors.push({ label: 'Spory graniczne', delta: friction });
        score += friction;
      }

      // 7. Rebel breakaway resentment
      if (kA.parentKingdomId === kB.id || kB.parentKingdomId === kA.id) {
        factors.push({ label: 'Rozłam i bunt', delta: -32 });
        score -= 32;
      }

      // 8. Military power rivalry
      const armyA = armyCounts.get(kA.id) ?? 0;
      const armyB = armyCounts.get(kB.id) ?? 0;
      if (armyB >= armyA + 5 && !allied) {
        factors.push({ label: 'Obawa przed armią', delta: -8 });
        score -= 8;
      }

      // 9. Active War penalty
      const atWar = kA.wars.includes(kB.id);
      if (atWar) {
        factors.push({ label: 'Stan wojny', delta: -60 });
        score -= 60;
      } else if (rel.truceUntilYear > world.year) {
        factors.push({ label: `Rozejm do roku ${rel.truceUntilYear}`, delta: 8 });
        score += 8;
      }

      rel.opinion = Math.max(-100, Math.min(100, Math.round(score)));
      rel.factors = factors;

      if (atWar) {
        rel.status = 'war';
      } else if (allied) {
        rel.status = 'allied';
      } else if (rel.truceUntilYear > world.year) {
        rel.status = 'truce';
      } else if (rel.opinion >= 25) {
        rel.status = 'friendly';
      } else if (rel.opinion <= -18) {
        rel.status = 'hostile';
      } else {
        rel.status = 'neutral';
      }
    }
  }
}

export function formOrJoinAlliance(
  world: WorldState,
  kA: Kingdom,
  kB: Kingdom,
  rng: Rng,
  hooks?: DiplomacyHooks
): Alliance | null {
  ensureDiplomacyContainers(world, rng);
  if (kA.id === kB.id) return null;
  if (kA.wars.includes(kB.id) || kB.wars.includes(kA.id)) return null;

  const existingA = getKingdomAlliance(world, kA.id);
  const existingB = getKingdomAlliance(world, kB.id);

  if (existingA && existingB && existingA.id === existingB.id) {
    return existingA;
  }

  // Cannot join an alliance whose other member is actively at war with the joiner
  if (existingA && !existingB) {
    if (existingA.memberIds.some((mid) => kB.wars.includes(mid))) return null;
    if (existingA.memberIds.length >= 4) return null;
    existingA.memberIds.push(kB.id);
    kB.allianceId = existingA.id;
    hooks?.pushEvent?.(world, `${kB.name} dołącza do sojuszu: ${existingA.name}!`, 'peace');
    hooks?.onSound?.('peace');
    recomputeDiplomaticRelations(world);
    return existingA;
  }

  if (existingB && !existingA) {
    if (existingB.memberIds.some((mid) => kA.wars.includes(mid))) return null;
    if (existingB.memberIds.length >= 4) return null;
    existingB.memberIds.push(kA.id);
    kA.allianceId = existingB.id;
    hooks?.pushEvent?.(world, `${kA.name} dołącza do sojuszu: ${existingB.name}!`, 'peace');
    hooks?.onSound?.('peace');
    recomputeDiplomaticRelations(world);
    return existingB;
  }

  if (existingA && existingB) {
    // Merge smaller alliance into larger if compatible
    const target = existingA.memberIds.length >= existingB.memberIds.length ? existingA : existingB;
    const other = target === existingA ? existingB : existingA;
    if (target.memberIds.length + other.memberIds.length > 4) return null;
    for (const mid of other.memberIds) {
      const mk = world.kingdoms.find((k) => k.id === mid);
      if (mk && target.memberIds.some((tid) => mk.wars.includes(tid))) return null;
    }
    for (const mid of other.memberIds) {
      if (!target.memberIds.includes(mid)) target.memberIds.push(mid);
      const mk = world.kingdoms.find((k) => k.id === mid);
      if (mk) mk.allianceId = target.id;
    }
    world.alliances = (world.alliances ?? []).filter((a) => a.id !== other.id);
    hooks?.pushEvent?.(world, `Sojusze połączyły się w ${target.name}!`, 'peace');
    hooks?.onSound?.('peace');
    recomputeDiplomaticRelations(world);
    return target;
  }

  // Create a brand new Alliance!
  const usedNames = new Set((world.alliances ?? []).map((a) => a.name));
  const template =
    ALLIANCE_NAMES.find((t) => !usedNames.has(t.name)) ??
    ALLIANCE_NAMES[Math.floor(rng() * ALLIANCE_NAMES.length)];

  const alliance: Alliance = {
    id: world.nextId++,
    name: template.name,
    motto: template.motto,
    color: template.color,
    founderId: kA.id,
    memberIds: [kA.id, kB.id],
    foundedYear: world.year,
  };
  world.alliances!.push(alliance);
  kA.allianceId = alliance.id;
  kB.allianceId = alliance.id;

  for (let p = 0; p < 12; p++) {
    const ang = (Math.PI * 2 * p) / 12;
    hooks?.emitParticle?.(
      kA.capitalX + 0.5,
      kA.capitalY,
      Math.cos(ang) * 9,
      Math.sin(ang) * 9 - 2,
      alliance.color,
      2.1,
      0.6
    );
    hooks?.emitParticle?.(
      kB.capitalX + 0.5,
      kB.capitalY,
      Math.cos(ang) * 9,
      Math.sin(ang) * 9 - 2,
      alliance.color,
      2.1,
      0.6
    );
  }

  hooks?.pushEvent?.(
    world,
    `Nowy sojusz: ${alliance.name} (${kA.name} i ${kB.name})!`,
    'peace'
  );
  hooks?.onSound?.('peace');
  recomputeDiplomaticRelations(world);
  return alliance;
}

export function leaveAlliance(
  world: WorldState,
  kingdom: Kingdom,
  hooks?: DiplomacyHooks
): boolean {
  const alliance = getKingdomAlliance(world, kingdom.id);
  if (!alliance) return false;

  alliance.memberIds = alliance.memberIds.filter((id) => id !== kingdom.id);
  kingdom.allianceId = null;

  if (alliance.memberIds.length < 2) {
    // Dissolve alliance when fewer than 2 members remain
    for (const remId of alliance.memberIds) {
      const rk = world.kingdoms.find((k) => k.id === remId);
      if (rk) rk.allianceId = null;
    }
    world.alliances = (world.alliances ?? []).filter((a) => a.id !== alliance.id);
    hooks?.pushEvent?.(world, `Sojusz ${alliance.name} został rozwiązany.`, 'kingdom');
  } else {
    hooks?.pushEvent?.(world, `${kingdom.name} opuszcza sojusz ${alliance.name}.`, 'kingdom');
  }

  recomputeDiplomaticRelations(world);
  return true;
}

function addSymmetricWar(kA: Kingdom, kB: Kingdom): void {
  if (kA.id === kB.id) return;
  if (!kA.wars.includes(kB.id)) kA.wars.push(kB.id);
  if (!kB.wars.includes(kA.id)) kB.wars.push(kA.id);
  // Clear active truces when war breaks out
  getRelation(kA, kB.id).truceUntilYear = 0;
  getRelation(kB, kA.id).truceUntilYear = 0;
}

/**
 * Declares war between attacker and defender, automatically pulling in allies
 * of BOTH sides into a Joint Coalition War (wspólna wojna sojusznicza)!
 */
export function declareWar(
  world: WorldState,
  attacker: Kingdom,
  defender: Kingdom,
  kind: WarKind = 'conquest',
  rng?: Rng,
  hooks?: DiplomacyHooks
): WarRecord | null {
  ensureDiplomacyContainers(world, rng);
  if (attacker.id === defender.id) return null;

  // If attacker and defender were in the same alliance, attacker breaks out first!
  if (areKingdomsAllied(world, attacker.id, defender.id)) {
    leaveAlliance(world, attacker, hooks);
  }

  const attackerBloc = new Set<number>([attacker.id]);
  const defenderBloc = new Set<number>([defender.id]);

  // Call allies of attacker (except civil wars where rebels stand alone initially)
  if (kind !== 'civil_war') {
    const atkAlliance = getKingdomAlliance(world, attacker.id);
    if (atkAlliance) {
      for (const allyId of atkAlliance.memberIds) {
        if (allyId !== defender.id && world.kingdoms.some((k) => k.id === allyId)) {
          attackerBloc.add(allyId);
        }
      }
    }
    // Call allies of defender (defensive pact!)
    const defAlliance = getKingdomAlliance(world, defender.id);
    if (defAlliance) {
      for (const allyId of defAlliance.memberIds) {
        if (!attackerBloc.has(allyId) && world.kingdoms.some((k) => k.id === allyId)) {
          defenderBloc.add(allyId);
        }
      }
    }
  }

  // Sync symmetric wars across every attacker <-> defender pair
  const attackersArr = Array.from(attackerBloc);
  const defendersArr = Array.from(defenderBloc);
  for (const aId of attackersArr) {
    const kA = world.kingdoms.find((k) => k.id === aId);
    if (!kA) continue;
    for (const dId of defendersArr) {
      const kD = world.kingdoms.find((k) => k.id === dId);
      if (!kD) continue;
      addSymmetricWar(kA, kD);
    }
  }

  const finalKind: WarKind =
    kind === 'civil_war'
      ? 'civil_war'
      : attackersArr.length > 1 || defendersArr.length > 1
        ? 'coalition'
        : 'conquest';

  // Check if an existing war already tracks this exact pair
  const existing = (world.activeWars ?? []).find(
    (w) =>
      (w.attackers.includes(attacker.id) && w.defenders.includes(defender.id)) ||
      (w.attackers.includes(defender.id) && w.defenders.includes(attacker.id))
  );
  if (existing) {
    for (const aId of attackersArr) {
      if (!existing.attackers.includes(aId) && !existing.defenders.includes(aId)) {
        existing.attackers.push(aId);
      }
    }
    for (const dId of defendersArr) {
      if (!existing.defenders.includes(dId) && !existing.attackers.includes(dId)) {
        existing.defenders.push(dId);
      }
    }
    if (existing.attackers.length > 1 || existing.defenders.length > 1) {
      existing.kind = existing.kind === 'civil_war' ? 'civil_war' : 'coalition';
    }
    recomputeDiplomaticRelations(world);
    return existing;
  }

  const warName =
    finalKind === 'civil_war'
      ? `Wojna domowa: ${attacker.name}`
      : finalKind === 'coalition'
        ? `Wielka Wojna (${attacker.name} vs ${defender.name})`
        : `Wojna ${attacker.name} – ${defender.name}`;

  const war: WarRecord = {
    id: world.nextId++,
    name: warName,
    kind: finalKind,
    startedYear: world.year,
    attackers: attackersArr,
    defenders: defendersArr,
    attackerCasualties: 0,
    defenderCasualties: 0,
    warExhaustion: 0,
  };
  world.activeWars!.push(war);

  if (finalKind === 'civil_war') {
    hooks?.pushEvent?.(
      world,
      `Wojna domowa! ${attacker.name} zbuntowało się przeciwko ${defender.name}!`,
      'war'
    );
  } else if (finalKind === 'coalition') {
    hooks?.pushEvent?.(
      world,
      `Wspólna wojna sojuszy! ${attacker.name} i sojusznicy uderzają na ${defender.name}!`,
      'war'
    );
  } else {
    hooks?.pushEvent?.(
      world,
      `${attacker.name} wypowiada wojnę ${defender.name}!`,
      'war'
    );
  }

  hooks?.onSound?.('war');
  recomputeDiplomaticRelations(world);
  return war;
}

export function makePeaceBetween(
  world: WorldState,
  kA: Kingdom,
  kB: Kingdom,
  hooks?: DiplomacyHooks,
  truceYears = 10
): boolean {
  ensureDiplomacyContainers(world);
  const wereAtWar = kA.wars.includes(kB.id) || kB.wars.includes(kA.id);
  if (!wereAtWar) return false;

  kA.wars = kA.wars.filter((id) => id !== kB.id);
  kB.wars = kB.wars.filter((id) => id !== kA.id);
  kA.warExhaustion = Math.max(0, (kA.warExhaustion ?? 0) * 0.4);
  kB.warExhaustion = Math.max(0, (kB.warExhaustion ?? 0) * 0.4);

  const truceUntil = world.year + truceYears;
  getRelation(kA, kB.id).truceUntilYear = truceUntil;
  getRelation(kB, kA.id).truceUntilYear = truceUntil;

  // Prune matching activeWars if no warring pairs remain in that conflict
  const activeWars = world.activeWars ?? [];
  for (let i = activeWars.length - 1; i >= 0; i--) {
    const w = activeWars[i];
    const hasPair = w.attackers.some((aId) => {
      const ka = world.kingdoms.find((k) => k.id === aId);
      if (!ka) return false;
      return w.defenders.some((dId) => ka.wars.includes(dId));
    });
    if (!hasPair) {
      activeWars.splice(i, 1);
    }
  }

  hooks?.pushEvent?.(
    world,
    `Traktat pokojowy: ${kA.name} i ${kB.name} ogłaszają pokój (rozejm ${truceYears} lat).`,
    'peace'
  );
  hooks?.onSound?.('peace');
  recomputeDiplomaticRelations(world);
  return true;
}

export function makePeaceForWar(
  world: WorldState,
  warId: number,
  hooks?: DiplomacyHooks,
  truceYears = 10
): boolean {
  ensureDiplomacyContainers(world);
  const idx = (world.activeWars ?? []).findIndex((w) => w.id === warId);
  if (idx === -1) return false;

  const war = world.activeWars![idx];
  const truceUntil = world.year + truceYears;

  for (const aId of war.attackers) {
    const kA = world.kingdoms.find((k) => k.id === aId);
    if (!kA) continue;
    kA.warExhaustion = Math.max(0, (kA.warExhaustion ?? 0) * 0.3);
    for (const dId of war.defenders) {
      const kD = world.kingdoms.find((k) => k.id === dId);
      if (!kD) continue;
      kA.wars = kA.wars.filter((id) => id !== dId);
      kD.wars = kD.wars.filter((id) => id !== aId);
      kD.warExhaustion = Math.max(0, (kD.warExhaustion ?? 0) * 0.3);
      getRelation(kA, dId).truceUntilYear = truceUntil;
      getRelation(kD, aId).truceUntilYear = truceUntil;
    }
  }

  world.activeWars!.splice(idx, 1);
  hooks?.pushEvent?.(world, `Pokój! Zakończono konflikt: ${war.name}.`, 'peace');
  hooks?.onSound?.('peace');
  recomputeDiplomaticRelations(world);
  return true;
}

export function makeUniversalPeaceForKingdom(
  world: WorldState,
  kingdom: Kingdom,
  hooks?: DiplomacyHooks
): boolean {
  if (kingdom.wars.length === 0) return false;
  const enemies = [...kingdom.wars];
  for (const eid of enemies) {
    const enemy = world.kingdoms.find((k) => k.id === eid);
    if (enemy) {
      makePeaceBetween(world, kingdom, enemy, hooks);
    }
  }
  kingdom.wars = [];
  recomputeDiplomaticRelations(world);
  return true;
}

/**
 * Scores a candidate tile (tx, ty) for founding a new settlement/city:
 * evaluates flat fertile land cluster, natural resources (trees/bushes/stone/gold ore),
 * harbor/coastal proximity bonus, racial biome affinity, and hazard avoidance.
 * Returns -Infinity if unbuildable or too small.
 */
export function scoreSettlementSite(
  world: WorldState,
  tx: number,
  ty: number,
  race: RaceType
): number {
  const { width, height, tiles } = world;
  if (tx < 5 || tx >= width - 5 || ty < 5 || ty >= height - 5) return -Infinity;
  const center = tiles[ty * width + tx];
  if (!center || !isWalkableLand(center.type) || center.type === 'hills' || center.fire > 0) {
    return -Infinity;
  }
  if (center.flora === 'volcano') return -Infinity;

  let walkableFlat = 0;
  let grassCount = 0;
  let trees = 0;
  let bushes = 0;
  let ores = 0;
  let hills = 0;
  let nearbyWater = 0;
  let hazards = 0;
  let biomeMatch = 0;

  for (let dy = -5; dy <= 5; dy++) {
    for (let dx = -5; dx <= 5; dx++) {
      const dist2 = dx * dx + dy * dy;
      if (dist2 > 28) continue;
      const nx = tx + dx;
      const ny = ty + dy;
      if (nx < 1 || nx >= width - 1 || ny < 1 || ny >= height - 1) continue;
      const t = tiles[ny * width + nx];

      if (t.type === 'lava' || t.fire > 0 || t.flora === 'volcano') {
        hazards++;
        continue;
      }
      if (isWaterTile(t.type)) {
        if (dist2 >= 9 && dist2 <= 28) nearbyWater++;
        continue;
      }

      if (isWalkableLand(t.type)) {
        if (dist2 <= 9 && t.type !== 'hills') walkableFlat++;
        if (t.type === 'grass') grassCount++;
        if (t.type === 'hills') hills++;
      }

      if (isTreeFlora(t.flora)) {
        trees++;
      } else if (t.flora === 'bush') {
        bushes++;
      } else if (t.flora === 'stone_ore' || t.flora === 'gold_ore') {
        ores++;
      }

      if (race === 'elves' && (t.biome === 'jungle' || t.biome === 'grassland')) biomeMatch++;
      else if (race === 'dwarves' && (t.type === 'hills' || t.biome === 'snow' || t.biome === 'grassland')) biomeMatch++;
      else if (race === 'orcs' && (t.biome === 'savanna' || t.biome === 'infernal' || t.biome === 'grassland')) biomeMatch++;
      else if (race === 'humans' && (t.biome === 'grassland' || t.biome === 'savanna' || t.biome === 'jungle')) biomeMatch++;
    }
  }

  // Reject tiny sandbars or volcano ledges
  if (walkableFlat < 14 || hazards > 0) return -Infinity;

  let score = walkableFlat * 1.4 + grassCount * 0.65;
  score += Math.min(10, trees) * 1.3;
  score += Math.min(5, bushes) * 2.2;
  score += Math.min(4, ores) * (race === 'dwarves' ? 5.2 : 3.2);
  score += Math.min(6, hills) * (race === 'dwarves' ? 2.4 : 0.7);
  // Harbor/coastal trade & fishing access bonus (sweet spot: nearby coast without drowning the plaza)
  if (nearbyWater >= 3 && nearbyWater <= 24) {
    score += 9.5;
  }
  score += Math.min(18, biomeMatch) * 0.45;
  if (center.type === 'grass') score += 5;

  return score;
}

/**
 * Scouts the highest-scoring fertile, unclaimed, walkable spot to found a new colonial city —
 * either overland on the same landmass (16..42 tiles away) or overseas on an open island/continent
 * across the 2x world!
 */
export function findColonySite(
  world: WorldState,
  kingdom: Kingdom,
  rng: Rng
): { tx: number; ty: number; overseas: boolean } | null {
  ensureDiplomacyContainers(world, rng);
  const existingCities = world.cities ?? [];
  const myCities = existingCities.filter((c) => c.kingdomId === kingdom.id);
  const hasPort = world.buildings.some(
    (b) => b.kingdomId === kingdom.id && b.kind === 'port'
  );
  const capRegion = getLandmassId(world, kingdom.capitalX, kingdom.capitalY);

  let best: { tx: number; ty: number; overseas: boolean; score: number } | null = null;
  const minCitySep = Math.min(16, Math.max(12, Math.floor(Math.min(world.width, world.height) * 0.11)));

  for (let attempt = 0; attempt < 95; attempt++) {
    let cx: number;
    let cy: number;
    const tryOverseas = hasPort && attempt >= 52;

    if (tryOverseas) {
      cx = 6 + Math.floor(rng() * (world.width - 12));
      cy = 6 + Math.floor(rng() * (world.height - 12));
    } else {
      // Expand outward from ANY of the kingdom's existing cities so empires grow organically!
      const anchor =
        myCities.length > 0 ? myCities[Math.floor(rng() * myCities.length)] : { tx: kingdom.capitalX, ty: kingdom.capitalY };
      const ang = rng() * Math.PI * 2;
      const dist = minCitySep + rng() * 24;
      cx = Math.max(5, Math.min(world.width - 6, Math.round(anchor.tx + Math.cos(ang) * dist)));
      cy = Math.max(5, Math.min(world.height - 6, Math.round(anchor.ty + Math.sin(ang) * dist)));
    }

    const tile = world.tiles[cy * world.width + cx];
    if (!tile || tile.kingdomId !== 0) continue;

    const reg = getLandmassId(world, cx + 0.5, cy + 0.5);
    const overseas = capRegion > 0 && reg > 0 && reg !== capRegion;
    if (overseas && !hasPort) continue;

    // Must be cleanly separated from all existing cities
    let tooClose = false;
    for (const c of existingCities) {
      if (Math.hypot(c.tx - cx, c.ty - cy) < minCitySep) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;

    const baseScore = scoreSettlementSite(world, cx, cy, kingdom.race);
    if (!Number.isFinite(baseScore)) continue;

    const dCap = Math.hypot(cx - kingdom.capitalX, cy - kingdom.capitalY);
    const distBonus = overseas ? 4 : -Math.abs(dCap - 24) * 0.25;
    const score = baseScore + distBonus;
    if (!best || score > best.score) {
      best = { tx: cx, ty: cy, overseas, score };
    }
  }

  return best ? { tx: best.tx, ty: best.ty, overseas: best.overseas } : null;
}

/**
 * Founds a brand new city for a kingdom at (tx, ty): places campfire, claims a new municipal
 * zone, links overland cobblestone/dirt roads, relocates or spawns settlers, and registers the City.
 */
export function foundNewCity(
  world: WorldState,
  kingdom: Kingdom,
  tx: number,
  ty: number,
  rng: Rng,
  hooks?: DiplomacyHooks,
  options?: { free?: boolean; spawnSettlers?: number }
): City | null {
  ensureDiplomacyContainers(world, rng);

  const cx = Math.max(4, Math.min(world.width - 5, Math.floor(tx)));
  const cy = Math.max(4, Math.min(world.height - 5, Math.floor(ty)));
  const tile = world.tiles[cy * world.width + cx];
  if (!tile || !isWalkableLand(tile.type) || tile.fire > 0) return null;

  // Reject if right on top of another existing city center
  const tooClose = (world.cities ?? []).some((c) => Math.hypot(c.tx - cx, c.ty - cy) < 9);
  if (tooClose) return null;

  if (!options?.free) {
    if (kingdom.wood < 16 || kingdom.food < 16) return null;
    kingdom.wood -= 16;
    kingdom.food -= 16;
  }

  tile.flora = 'none';
  tile.fire = 0;

  const city: City = {
    id: world.nextId++,
    name: pickUniqueCityName(world, kingdom.race, rng),
    kingdomId: kingdom.id,
    race: kingdom.race,
    tx: cx,
    ty: cy,
    isCapital: false,
    loyalty: 82,
    unrestTimer: 0,
    foundedYear: world.year,
    population: 0,
    tileCount: 0,
  };
  world.cities!.push(city);

  world.buildings.push({
    id: world.nextId++,
    kind: 'campfire',
    race: kingdom.race,
    kingdomId: kingdom.id,
    cityId: city.id,
    tx: cx,
    ty: cy,
    hp: 120,
    maxHp: 120,
    level: 1,
    hitFlash: 0,
  });

  const claimedTiles = claimCityTerritory(world, kingdom.id, city.id, cx, cy, 6);
  city.tileCount = claimedTiles;
  if (claimedTiles === 0 && hooks?.claimTerritory) {
    hooks.claimTerritory(world, kingdom.id, cx, cy, 6);
  }

  // Connect overland road between nearest same-landmass friendly city and the newly founded city!
  const sameLandCities = (world.cities ?? []).filter(
    (c) =>
      c.kingdomId === kingdom.id &&
      c.id !== city.id &&
      areSameLandmass(world, c.tx, c.ty, cx, cy)
  );
  if (sameLandCities.length > 0) {
    sameLandCities.sort(
      (a, b) => Math.hypot(a.tx - cx, a.ty - cy) - Math.hypot(b.tx - cx, b.ty - cy)
    );
    const nearest = sameLandCities[0];
    const roadTier = (kingdom.era ?? 1) >= 2 ? 2 : 1;
    buildSmartRoadBetween(world, nearest.tx, nearest.ty, cx, cy, roadTier, 140);
  }

  // Assign or spawn settlers for the new city
  let settled = 0;
  const desiredSettlers = options?.spawnSettlers ?? 2;

  if (!options?.free) {
    // Reassign up to 2 idle villagers from the kingdom to migrate to the new colony
    for (const u of world.units) {
      if (settled >= desiredSettlers) break;
      if (u.koTimer > 0 || u.kingdomId !== kingdom.id || u.role !== 'villager' || u.onBoat) continue;
      u.cityId = city.id;
      if (areSameLandmass(world, u.x, u.y, cx, cy)) {
        u.targetX = cx + 0.5 + (rng() - 0.5) * 2;
        u.targetY = cy + 0.5 + (rng() - 0.5) * 2;
        u.aiTimer = 6;
      } else {
        // Overseas colony pioneer arrives via colonial expedition boat
        u.x = cx + 0.5 + (rng() - 0.5) * 2;
        u.y = cy + 0.5 + (rng() - 0.5) * 2;
        u.targetX = u.x;
        u.targetY = u.y;
      }
      settled++;
    }
  }

  while (settled < desiredSettlers && hooks?.spawnCitizen) {
    const sx = cx + 0.5 + (rng() - 0.5) * 2.4;
    const sy = cy + 0.5 + (rng() - 0.5) * 2.4;
    const citizen = hooks.spawnCitizen(world, kingdom, sx, sy, rng);
    if (citizen) {
      citizen.cityId = city.id;
      settled++;
    } else {
      break;
    }
  }

  city.population = settled;
  kingdom.colonizeCooldown = 48;

  for (let p = 0; p < 10; p++) {
    const a = (Math.PI * 2 * p) / 10;
    hooks?.emitParticle?.(cx + 0.5, cy + 0.5, Math.cos(a) * 8, Math.sin(a) * 8 - 3, '#fde047', 2.0, 0.55);
  }

  hooks?.pushEvent?.(world, `Nowe miasto: ${city.name} założone przez ${kingdom.name}!`, 'kingdom');
  hooks?.onSound?.('build');
  return city;
}

/**
 * Sparks a rebellion / civil war: splits a rebelling city (or an outer rebel faction of a
 * single-city kingdom when invoked by God power) into a brand new sovereign rebel kingdom
 * inheriting the parent's technology, immediately launching a Civil War!
 */
export function triggerCityRebellion(
  world: WorldState,
  city: City,
  rng: Rng,
  hooks?: DiplomacyHooks
): Kingdom | null {
  ensureDiplomacyContainers(world, rng);
  const parent = world.kingdoms.find((k) => k.id === city.kingdomId);
  if (!parent) return null;

  const parentCities = (world.cities ?? []).filter((c) => c.kingdomId === parent.id);
  const splitSingleCity = city.isCapital && parentCities.length <= 1;

  // If splitting a single-city empire via God Power, find a nearby dry spot or split right at edge
  let rebelTx = city.tx;
  let rebelTy = city.ty;
  if (splitSingleCity) {
    const site = findColonySite(world, parent, rng);
    if (site && !site.overseas) {
      rebelTx = site.tx;
      rebelTy = site.ty;
    } else {
      // Pick walkable tile 5–8 tiles away from capital
      for (let attempt = 0; attempt < 24; attempt++) {
        const ang = (Math.PI * 2 * attempt) / 24 + rng() * 0.2;
        const r = 6 + (attempt % 3) * 2;
        const nx = Math.max(4, Math.min(world.width - 5, Math.round(parent.capitalX + Math.cos(ang) * r)));
        const ny = Math.max(4, Math.min(world.height - 5, Math.round(parent.capitalY + Math.sin(ang) * r)));
        const t = world.tiles[ny * world.width + nx];
        if (t && isWalkableLand(t.type) && t.type !== 'hills') {
          rebelTx = nx;
          rebelTy = ny;
          break;
        }
      }
    }
  }

  const pal = REBEL_PALETTES[world.kingdoms.length % REBEL_PALETTES.length];
  const prefixes = REBEL_PREFIXES[parent.race];
  const prefix = prefixes[Math.floor(rng() * prefixes.length)];
  const rebelCityName = splitSingleCity ? pickUniqueCityName(world, parent.race, rng) : city.name;
  const rebelName = `${prefix} ${rebelCityName}`;

  const rebelKingdom: Kingdom = {
    id: world.nextId++,
    name: rebelName,
    race: parent.race,
    color: pal.fill,
    borderColor: pal.border,
    capitalX: rebelTx,
    capitalY: rebelTy,
    kingId: null,
    food: Math.max(24, Math.floor(parent.food * 0.4)),
    wood: Math.max(20, Math.floor(parent.wood * 0.4)),
    stone: Math.max(12, Math.floor(parent.stone * 0.4)),
    gold: Math.max(10, Math.floor(parent.gold * 0.4)),
    population: 0,
    tileCount: 0,
    wars: [],
    foundedYear: world.year,
    bannerSeed: Math.floor(rng() * 1000),
    buildCooldown: 3.0,
    spawnCooldown: 4.5,
    allianceId: null,
    diplomacyTrait: 'militarist',
    relations: {},
    warExhaustion: 0,
    rebellionCooldown: 35,
    colonizeCooldown: 35,
    parentKingdomId: parent.id,
  };

  // Rebels inherit parent's unlocked tech tree & historical era!
  initKingdomTech(rebelKingdom, [...(parent.researchedTechs ?? ['gathering'])]);
  world.kingdoms.push(rebelKingdom);

  // Deduct transferred stockpile slice from parent
  parent.food = Math.max(10, Math.floor(parent.food * 0.65));
  parent.wood = Math.max(10, Math.floor(parent.wood * 0.65));
  parent.stone = Math.max(4, Math.floor(parent.stone * 0.65));
  parent.gold = Math.max(4, Math.floor(parent.gold * 0.65));
  parent.rebellionCooldown = 36;

  let rebelCity: City;
  if (splitSingleCity) {
    rebelCity = {
      id: world.nextId++,
      name: rebelCityName,
      kingdomId: rebelKingdom.id,
      race: parent.race,
      tx: rebelTx,
      ty: rebelTy,
      isCapital: true,
      loyalty: 100,
      unrestTimer: 0,
      foundedYear: world.year,
      population: 0,
      tileCount: 0,
    };
    world.cities!.push(rebelCity);
    const t = world.tiles[rebelTy * world.width + rebelTx];
    if (t) {
      t.flora = 'none';
      t.fire = 0;
    }
    world.buildings.push({
      id: world.nextId++,
      kind: 'campfire',
      race: parent.race,
      kingdomId: rebelKingdom.id,
      cityId: rebelCity.id,
      tx: rebelTx,
      ty: rebelTy,
      hp: 120,
      maxHp: 120,
      level: 1,
      hitFlash: 0,
    });
  } else {
    rebelCity = city;
    rebelCity.kingdomId = rebelKingdom.id;
    rebelCity.isCapital = true;
    rebelCity.loyalty = 100;
    rebelCity.unrestTimer = 0;
  }

  // Transfer nearby territory tiles around the rebel city cleanly (also preserving cityId)
  const transferRadius = 9;
  for (let ty = Math.max(1, rebelTy - transferRadius); ty <= Math.min(world.height - 2, rebelTy + transferRadius); ty++) {
    for (let tx = Math.max(1, rebelTx - transferRadius); tx <= Math.min(world.width - 2, rebelTx + transferRadius); tx++) {
      const distRebel = Math.hypot(tx - rebelTx, ty - rebelTy);
      if (distRebel > transferRadius) continue;
      const tile = world.tiles[ty * world.width + tx];
      if (isWaterTile(tile.type) || tile.type === 'lava' || tile.type === 'mountain' || tile.type === 'snow_peak') continue;
      if (
        tile.cityId === rebelCity.id ||
        tile.kingdomId === parent.id ||
        (tile.kingdomId === 0 && distRebel <= 6)
      ) {
        const distParent = Math.hypot(tx - parent.capitalX, ty - parent.capitalY);
        if (!splitSingleCity || distRebel < distParent) {
          tile.kingdomId = rebelKingdom.id;
          tile.cityId = rebelCity.id;
        }
      }
    }
  }
  claimCityTerritory(world, rebelKingdom.id, rebelCity.id, rebelTx, rebelTy, 6);
  world.bordersDirty = true;

  // Transfer buildings belonging to the rebelling city (or closest to rebel hub)
  for (const b of world.buildings) {
    if (b.kingdomId !== parent.id) continue;
    const belongs =
      (!splitSingleCity && b.cityId === rebelCity.id) ||
      (Math.hypot(b.tx - rebelTx, b.ty - rebelTy) <= 8 &&
        Math.hypot(b.tx - rebelTx, b.ty - rebelTy) < Math.hypot(b.tx - parent.capitalX, b.ty - parent.capitalY));
    if (belongs) {
      b.kingdomId = rebelKingdom.id;
      b.cityId = rebelCity.id;
    }
  }

  // Transfer citizens/soldiers belonging to the rebelling city (or ~40% of single-city populace)
  const parentUnits = world.units.filter(
    (u) => u.koTimer <= 0 && u.kingdomId === parent.id && u.role !== 'king'
  );
  let rebelCount = 0;
  for (let i = 0; i < parentUnits.length; i++) {
    const u = parentUnits[i];
    const shouldJoin = !splitSingleCity
      ? u.cityId === rebelCity.id || Math.hypot(u.x - rebelTx, u.y - rebelTy) <= 9
      : i % 2 === 0 && rebelCount < Math.max(2, Math.floor(parentUnits.length * 0.45));
    if (shouldJoin) {
      u.kingdomId = rebelKingdom.id;
      u.cityId = rebelCity.id;
      if (splitSingleCity && Math.hypot(u.x - rebelTx, u.y - rebelTy) > 7) {
        u.x = rebelTx + 0.5 + (rng() - 0.5) * 2.5;
        u.y = rebelTy + 0.5 + (rng() - 0.5) * 2.5;
      }
      if (rebelCount === 0) {
        u.role = 'king';
        rebelKingdom.kingId = u.id;
      } else if (u.role === 'villager' && rebelCount <= 2) {
        // Arm initial rebel militia!
        u.role = 'soldier';
      }
      rebelCount++;
    }
  }

  // Ensure rebel uprising always has at least 3 fighters/citizens
  while (rebelCount < 3 && hooks?.spawnCitizen) {
    const spawned = hooks.spawnCitizen(
      world,
      rebelKingdom,
      rebelTx + 0.5 + (rng() - 0.5) * 2.4,
      rebelTy + 0.5 + (rng() - 0.5) * 2.4,
      rng
    );
    if (!spawned) break;
    spawned.cityId = rebelCity.id;
    if (rebelCount === 0) {
      spawned.role = 'king';
      rebelKingdom.kingId = spawned.id;
    } else {
      spawned.role = 'soldier';
    }
    rebelCount++;
  }

  rebelKingdom.population = rebelCount;
  rebelCity.population = rebelCount;

  // Fiery rebellion particle burst!
  for (let p = 0; p < 16; p++) {
    const a = (Math.PI * 2 * p) / 16;
    hooks?.emitParticle?.(
      rebelTx + 0.5,
      rebelTy + 0.5,
      Math.cos(a) * 12,
      Math.sin(a) * 12 - 3,
      p % 2 === 0 ? '#ef4444' : '#facc15',
      2.3,
      0.65
    );
  }

  // Launch official Civil War!
  declareWar(world, rebelKingdom, parent, 'civil_war', rng, hooks);
  return rebelKingdom;
}

/**
 * Syncs city population counts, cleans up destroyed cities/extinct kingdoms from alliances & wars,
 * and ensures every living kingdom keeps a valid capital.
 */
function syncCitiesAlliancesAndWars(world: WorldState, rng: Rng): void {
  const livingIds = new Set(world.kingdoms.map((k) => k.id));

  // Prune cities whose kingdom no longer exists or whose center was razed with 0 nearby buildings
  const cities = world.cities ?? [];
  for (let i = cities.length - 1; i >= 0; i--) {
    const c = cities[i];
    if (!livingIds.has(c.kingdomId)) {
      cities.splice(i, 1);
      continue;
    }
    c.population = 0;
  }

  // Assign units to nearest same-kingdom city if cityId missing/stale and count city populations
  for (const u of world.units) {
    if (u.koTimer > 0 || !u.kingdomId) continue;
    const kCities = cities.filter((c) => c.kingdomId === u.kingdomId);
    if (kCities.length === 0) continue;
    let home = kCities.find((c) => c.id === u.cityId);
    if (!home) {
      let best = kCities[0];
      let bestD = Math.hypot(best.tx - u.x, best.ty - u.y);
      for (let j = 1; j < kCities.length; j++) {
        const d = Math.hypot(kCities[j].tx - u.x, kCities[j].ty - u.y);
        if (d < bestD) {
          bestD = d;
          best = kCities[j];
        }
      }
      home = best;
      u.cityId = home.id;
    }
    home.population++;
  }

  // Ensure each living kingdom with buildings has a capital city
  for (const k of world.kingdoms) {
    const kCities = cities.filter((c) => c.kingdomId === k.id);
    if (kCities.length === 0) {
      const hasAnyBuilding = world.buildings.some((b) => b.kingdomId === k.id);
      if (hasAnyBuilding) {
        registerCapitalCity(world, k, rng);
      }
    } else if (!kCities.some((c) => c.isCapital)) {
      kCities[0].isCapital = true;
      k.capitalX = kCities[0].tx;
      k.capitalY = kCities[0].ty;
    }
  }

  // Prune extinct members from alliances
  const alliances = world.alliances ?? [];
  for (let i = alliances.length - 1; i >= 0; i--) {
    const a = alliances[i];
    a.memberIds = a.memberIds.filter((id) => livingIds.has(id));
    if (a.memberIds.length < 2) {
      for (const remId of a.memberIds) {
        const rk = world.kingdoms.find((k) => k.id === remId);
        if (rk) rk.allianceId = null;
      }
      alliances.splice(i, 1);
    } else {
      for (const mid of a.memberIds) {
        const mk = world.kingdoms.find((k) => k.id === mid);
        if (mk) mk.allianceId = a.id;
      }
    }
  }

  // Prune extinct belligerents from activeWars & keep k.wars clean
  for (const k of world.kingdoms) {
    k.wars = k.wars.filter((wid) => livingIds.has(wid) && wid !== k.id);
  }
  const activeWars = world.activeWars ?? [];
  for (let i = activeWars.length - 1; i >= 0; i--) {
    const w = activeWars[i];
    w.attackers = w.attackers.filter((id) => livingIds.has(id));
    w.defenders = w.defenders.filter((id) => livingIds.has(id));
    if (w.attackers.length === 0 || w.defenders.length === 0) {
      activeWars.splice(i, 1);
    }
  }
}

/**
 * Master autonomous Bot Diplomacy, New City Colonization, Alliance, Joint War,
 * Peace Treaty, and Civil War / Loyalty simulation tick.
 */
export function stepDiplomacy(
  world: WorldState,
  dt: number,
  _rng: Rng,
  hooks?: DiplomacyHooks
): void {
  const rng = getDiplomacyRng(world);
  ensureDiplomacyContainers(world, rng);

  const prevAccum = diplomacyAccumMap.get(world) ?? 0;
  const nextAccum = prevAccum + dt;
  if (nextAccum < 1.2) {
    diplomacyAccumMap.set(world, nextAccum);
    return;
  }
  const stepDt = nextAccum;
  diplomacyAccumMap.set(world, 0);

  syncCitiesAlliancesAndWars(world, rng);
  recomputeDiplomaticRelations(world);

  // 1. Advance active wars exhaustion & negotiate organic Peace Treaties
  const activeWars = world.activeWars ?? [];
  for (let i = activeWars.length - 1; i >= 0; i--) {
    const war = activeWars[i];
    const durationYears = Math.max(0, world.year - war.startedYear);
    war.warExhaustion = Math.min(100, war.warExhaustion + stepDt * 0.45);

    for (const id of [...war.attackers, ...war.defenders]) {
      const k = world.kingdoms.find((kg) => kg.id === id);
      if (k) {
        k.warExhaustion = Math.min(100, (k.warExhaustion ?? 0) + stepDt * 0.38);
      }
    }

    // Bots sign Peace Treaties when exhausted or after a long stalemated conflict
    const peaceReady =
      war.warExhaustion >= 68 ||
      (durationYears >= 8 && war.attackerCasualties + war.defenderCasualties >= 8) ||
      durationYears >= 16;

    if (peaceReady && rng() < 0.28) {
      makePeaceForWar(world, war.id, hooks, 10);
    }
  }

  // Decay war exhaustion in peacetime & decrement cooldowns
  for (const k of world.kingdoms) {
    if (k.wars.length === 0 && (k.warExhaustion ?? 0) > 0) {
      k.warExhaustion = Math.max(0, (k.warExhaustion ?? 0) - stepDt * 0.9);
    }
    k.colonizeCooldown = Math.max(0, (k.colonizeCooldown ?? 0) - stepDt);
    k.rebellionCooldown = Math.max(0, (k.rebellionCooldown ?? 0) - stepDt);
  }

  // 2. Organic Alliance formation & breakup
  const kingdoms = world.kingdoms;
  for (let i = 0; i < kingdoms.length; i++) {
    const kA = kingdoms[i];
    if (kA.population < 5) continue;

    // Check if an existing alliance member has soured badly -> leave alliance
    const myAlliance = getKingdomAlliance(world, kA.id);
    if (myAlliance) {
      const avgAllyOpinion =
        myAlliance.memberIds
          .filter((id) => id !== kA.id)
          .reduce((sum, id) => sum + getRelation(kA, id).opinion, 0) /
        Math.max(1, myAlliance.memberIds.length - 1);
      if (avgAllyOpinion <= -18 && rng() < 0.14) {
        leaveAlliance(world, kA, hooks);
        continue;
      }
    }

    // Consider forming or joining an alliance with a friendly partner
    if (kA.wars.length === 0 && rng() < 0.045) {
      let bestPartner: Kingdom | null = null;
      let bestOpinion = 26;
      for (let j = 0; j < kingdoms.length; j++) {
        const kB = kingdoms[j];
        if (kA.id === kB.id || kB.population < 5 || kB.wars.length > 0) continue;
        if (areKingdomsAllied(world, kA.id, kB.id)) continue;
        const rel = getRelation(kA, kB.id);
        if (rel.opinion > bestOpinion) {
          bestOpinion = rel.opinion;
          bestPartner = kB;
        }
      }
      if (bestPartner) {
        formOrJoinAlliance(world, kA, bestPartner, rng, hooks);
      }
    }
  }

  // 3. Organic War Declarations (which automatically trigger Joint Coalition Wars!)
  for (let i = 0; i < kingdoms.length; i++) {
    const kA = kingdoms[i];
    if (kA.wars.length > 0 || kA.population < 9 || (kA.warExhaustion ?? 0) > 25) continue;

    const trait = kA.diplomacyTrait ?? 'diplomatic';
    const warChance =
      trait === 'militarist'
        ? 0.055
        : trait === 'expansionist'
          ? 0.036
          : trait === 'peaceful'
            ? 0.008
            : 0.018;

    if (rng() >= warChance) continue;

    let worstEnemy: Kingdom | null = null;
    let lowestOpinion = -18;
    for (let j = 0; j < kingdoms.length; j++) {
      const kB = kingdoms[j];
      if (kA.id === kB.id || kB.population < 6) continue;
      if (areKingdomsAllied(world, kA.id, kB.id)) continue;
      const rel = getRelation(kA, kB.id);
      if (rel.truceUntilYear > world.year) continue;
      if (rel.opinion < lowestOpinion) {
        lowestOpinion = rel.opinion;
        worstEnemy = kB;
      }
    }

    if (worstEnemy) {
      declareWar(world, kA, worstEnemy, 'conquest', rng, hooks);
      break; // At most one new organic war per diplomacy heartbeat
    }
  }

  // 4. Unlimited Autonomous Founding of New Cities (overland & overseas colonization!)
  for (let i = 0; i < kingdoms.length; i++) {
    const k = kingdoms[i];
    if ((k.colonizeCooldown ?? 0) > 0) continue;
    if (k.population < 10 || k.wood < 18 || k.food < 18 || k.wars.length > 0) continue;

    // Unlimited cities — scaled organically by available land, resources & colonization cooldown
    const colChance = k.diplomacyTrait === 'expansionist' ? 0.14 : 0.065;
    if (rng() < colChance) {
      const site = findColonySite(world, k, rng);
      if (site) {
        foundNewCity(world, k, site.tx, site.ty, rng, hooks);
      } else {
        k.colonizeCooldown = 20;
      }
    }
  }

  // 5. City Loyalty drift & Organic Civil Wars (Rebellions)
  const citiesSnapshot = [...(world.cities ?? [])];
  for (let i = 0; i < citiesSnapshot.length; i++) {
    const city = citiesSnapshot[i];
    const k = world.kingdoms.find((kg) => kg.id === city.kingdomId);
    if (!k) continue;

    if (city.isCapital) {
      city.loyalty = 100;
      continue;
    }

    const kCitiesCount = (world.cities ?? []).filter((c) => c.kingdomId === k.id).length;
    const distFromCap = Math.hypot(city.tx - k.capitalX, city.ty - k.capitalY);
    const overseas = !areSameLandmass(world, city.tx, city.ty, k.capitalX, k.capitalY);

    let loyaltyDelta = 1.4; // Base loyalty stability
    if (distFromCap > 20) loyaltyDelta -= (distFromCap - 20) * 0.08;
    if (overseas) loyaltyDelta -= 1.3;
    if (kCitiesCount >= 3) loyaltyDelta -= 1.1;
    if ((k.warExhaustion ?? 0) > 30) loyaltyDelta -= ((k.warExhaustion ?? 0) - 30) * 0.06;
    if (k.food < 10) loyaltyDelta -= 2.2;
    if (k.diplomacyTrait === 'diplomatic' || k.diplomacyTrait === 'peaceful') loyaltyDelta += 0.9;
    if (k.wars.length > 0) loyaltyDelta -= 0.7;

    city.loyalty = Math.max(0, Math.min(100, city.loyalty + loyaltyDelta * (stepDt * 0.28)));

    if (
      city.loyalty <= 18 &&
      (k.rebellionCooldown ?? 0) <= 0 &&
      world.kingdoms.length < 10 &&
      rng() < 0.22
    ) {
      triggerCityRebellion(world, city, rng, hooks);
    }
  }
}
