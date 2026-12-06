import type {
  CreatureKind,
  FriendSnapshot,
  GeneId,
  GenealogyNodeSnapshot,
  GenomeModifiers,
  Kingdom,
  LineageRecord,
  RaceType,
  Unit,
  UnitGene,
  UnitSex,
  WorldState,
} from './types.ts';
import type { Rng } from './worldGen.ts';

export interface GeneDefinition {
  id: GeneId;
  name: string;
  shortDesc: string;
  category: 'physical' | 'vitality' | 'mental' | 'social' | 'recessive';
  accent: string;
  negative?: boolean;
  /** Per-potency-tier deltas (multiplied by 1 / 1.55 / 2.1 for tiers I / II / III) */
  effects: Partial<{
    hpPct: number;
    dmgPct: number;
    speedPct: number;
    armorBonus: number;
    lifespanYears: number;
    fertilityPct: number;
    researchPct: number;
    hungerPct: number; // negative = slower hunger drain
    socialPct: number;
    scalePct: number;
  }>;
}

export const GENE_CATALOG: Record<GeneId, GeneDefinition> = {
  titan_blood: {
    id: 'titan_blood',
    name: 'Krew Tytana',
    shortDesc: 'Potężna budowa, większe zdrowie i siła ciosu',
    category: 'physical',
    accent: '#f97316',
    effects: { hpPct: 0.22, dmgPct: 0.16, scalePct: 0.06 },
  },
  swift_legs: {
    id: 'swift_legs',
    name: 'Szybkie Nogi',
    shortDesc: 'Zwinny chód i wyższa prędkość marszu',
    category: 'physical',
    accent: '#38bdf8',
    effects: { speedPct: 0.16 },
  },
  iron_skin: {
    id: 'iron_skin',
    name: 'Żelazna Skóra',
    shortDesc: 'Twarda skóra redukująca otrzymywane obrażenia',
    category: 'vitality',
    accent: '#cbd5e1',
    effects: { armorBonus: 0.08, hpPct: 0.08 },
  },
  keen_eye: {
    id: 'keen_eye',
    name: 'Sokole Oko',
    shortDesc: 'Precyzyjne trafienia w walce i łowiectwie',
    category: 'physical',
    accent: '#facc15',
    effects: { dmgPct: 0.18 },
  },
  fertile: {
    id: 'fertile',
    name: 'Płodność',
    shortDesc: 'Szybsze zakładanie licznych rodzin',
    category: 'vitality',
    accent: '#f472b6',
    effects: { fertilityPct: 0.38 },
  },
  longevity: {
    id: 'longevity',
    name: 'Długowieczność',
    shortDesc: 'Znacznie wydłużona długość życia',
    category: 'vitality',
    accent: '#4ade80',
    effects: { lifespanYears: 24, hpPct: 0.06 },
  },
  genius_mind: {
    id: 'genius_mind',
    name: 'Genialny Umysł',
    shortDesc: 'Przyspiesza badania i rozwój technologiczny królestwa',
    category: 'mental',
    accent: '#60a5fa',
    effects: { researchPct: 0.35 },
  },
  berserker_fury: {
    id: 'berserker_fury',
    name: 'Furia Berserkera',
    shortDesc: 'Niszczycielski atak kosztem słabszej obrony',
    category: 'physical',
    accent: '#ef4444',
    effects: { dmgPct: 0.26, armorBonus: -0.05 },
  },
  hardy_lungs: {
    id: 'hardy_lungs',
    name: 'Wytrzymałość',
    shortDesc: 'Większa witalność i odporność na zmęczenie',
    category: 'vitality',
    accent: '#34d399',
    effects: { hpPct: 0.14, hungerPct: -0.12 },
  },
  silver_tongue: {
    id: 'silver_tongue',
    name: 'Złoty Język',
    shortDesc: 'Łatwiej nawiązuje głębokie przyjaźnie i związki',
    category: 'social',
    accent: '#e879f9',
    effects: { socialPct: 0.35 },
  },
  slow_metabolism: {
    id: 'slow_metabolism',
    name: 'Oszczędny Metabolizm',
    shortDesc: 'Znacznie wolniej odczuwa głód',
    category: 'vitality',
    accent: '#a3e635',
    effects: { hungerPct: -0.22 },
  },
  fragile_bones: {
    id: 'fragile_bones',
    name: 'Kruche Kości',
    shortDesc: 'Recesywna cecha obniżająca maksymalne zdrowie',
    category: 'recessive',
    accent: '#94a3b8',
    negative: true,
    effects: { hpPct: -0.15, scalePct: -0.03 },
  },
};

export const ALL_GENE_IDS = Object.keys(GENE_CATALOG) as GeneId[];

export const GENE_SOURCE_LABELS: Record<UnitGene['source'], string> = {
  ancestral: 'Przodkowie',
  mother: 'Po matce',
  father: 'Po ojcu',
  both: 'Obaj rodzice',
  mutation: 'Mutacja',
};

const RACE_GENE_WEIGHTS: Record<RaceType, GeneId[]> = {
  humans: ['genius_mind', 'silver_tongue', 'fertile', 'swift_legs', 'hardy_lungs', 'keen_eye', 'slow_metabolism'],
  elves: ['longevity', 'keen_eye', 'swift_legs', 'genius_mind', 'silver_tongue', 'slow_metabolism'],
  dwarves: ['iron_skin', 'hardy_lungs', 'longevity', 'titan_blood', 'slow_metabolism', 'genius_mind'],
  orcs: ['titan_blood', 'berserker_fury', 'fertile', 'hardy_lungs', 'iron_skin', 'swift_legs'],
};

const RACE_FAMILY_NAMES: Record<RaceType, string[]> = {
  humans: ['Valen', 'Bursztyn', 'Korwin', 'Sokolski', 'Dąbrowa', 'Lisiecki', 'Złotoryja', 'Gryf', 'Kalin', 'Morski'],
  elves: ['Sylvan', 'Złotoliść', 'Gwiezdny', 'Rosny', 'Srebrnowiatr', 'Cienisty', 'Kwiatowy', 'Świtny'],
  dwarves: ['Żelazobrody', 'Granit', 'Młotowy', 'Głębin', 'Kowalski', 'Złotokop', 'Kamienny', 'Skalisty'],
  orcs: ['Krwawe Kły', 'Gromowład', 'Popielny', 'Żelaznoszczęki', 'Kościotłuk', 'Burzowy', 'Dziki Kieł'],
};

const MALE_NAMES: Record<RaceType, string[]> = {
  humans: ['Aldric', 'Marek', 'Borys', 'Roland', 'Henryk', 'Konrad', 'Tomasz', 'Wiktor', 'Oskar', 'Dawid'],
  elves: ['Theron', 'Faelar', 'Caelum', 'Oryn', 'Elandor', 'Luthien', 'Aelion', 'Soren'],
  dwarves: ['Borin', 'Thrain', 'Gimli', 'Durin', 'Krag', 'Orin', 'Balin', 'Torin'],
  orcs: ['Grom', 'Ugluk', 'Azog', 'Korg', 'Morg', 'Zug', 'Thrak', 'Durok'],
};

const FEMALE_NAMES: Record<RaceType, string[]> = {
  humans: ['Elara', 'Klara', 'Zofia', 'Helena', 'Maja', 'Aurelia', 'Irena', 'Wanda', 'Nadia', 'Lena'],
  elves: ['Lirael', 'Sylwia', 'Aerin', 'Nadia', 'Elowen', 'Miriel', 'Lyra', 'Thalia'],
  dwarves: ['Dagna', 'Helga', 'Brunhilda', 'Freya', 'Astrid', 'Ingrid', 'Sigrid', 'Greta'],
  orcs: ['Shara', 'Draka', 'Grasha', 'Morga', 'Zura', 'Kragga', 'Vex', 'Rukha'],
};

export const CHILD_ADULT_AGE = 14;
export const REPRO_MIN_AGE = 16;
export const COUPLE_BIRTH_FOOD_COST = 8;

const RACE_BASE_LIFESPAN: Record<RaceType, number> = {
  humans: 74,
  elves: 135,
  dwarves: 108,
  orcs: 62,
};

export function isSentientRaceKind(kind: CreatureKind): kind is RaceType {
  return kind === 'humans' || kind === 'elves' || kind === 'dwarves' || kind === 'orcs';
}

export function pickUnitSex(rng: Rng): UnitSex {
  return rng() < 0.5 ? 'M' : 'F';
}

export function pickFirstNameForRace(race: RaceType, sex: UnitSex, rng: Rng): string {
  const pool = sex === 'M' ? MALE_NAMES[race] : FEMALE_NAMES[race];
  return pool[Math.floor(rng() * pool.length)];
}

export function generateFamilyName(race: RaceType, rng: Rng): string {
  const pool = RACE_FAMILY_NAMES[race];
  return pool[Math.floor(rng() * pool.length)];
}

export function getBaseLifespan(race: RaceType): number {
  return RACE_BASE_LIFESPAN[race] ?? 75;
}

export function potencyScale(potency: 1 | 2 | 3): number {
  return potency === 3 ? 2.05 : potency === 2 ? 1.5 : 1.0;
}

export function generateStarterGenome(race: RaceType, rng: Rng): UnitGene[] {
  const weighted = RACE_GENE_WEIGHTS[race];
  const count = rng() < 0.25 ? 3 : rng() < 0.72 ? 2 : 1;
  const chosen = new Set<GeneId>();
  const genes: UnitGene[] = [];

  for (let i = 0; i < count; i++) {
    let pick: GeneId;
    if (rng() < 0.76) {
      pick = weighted[Math.floor(rng() * weighted.length)];
    } else {
      pick = ALL_GENE_IDS[Math.floor(rng() * ALL_GENE_IDS.length)];
    }
    if (chosen.has(pick)) continue;
    chosen.add(pick);
    const potency: 1 | 2 | 3 = rng() < 0.14 ? 2 : 1;
    genes.push({ id: pick, potency, source: 'ancestral' });
  }

  return genes;
}

/**
 * Pure genetic modifier computation from an array of UnitGenes.
 */
export function computeGenomeModifiers(genes: UnitGene[] | undefined): GenomeModifiers {
  let hpPct = 0;
  let dmgPct = 0;
  let speedPct = 0;
  let armorBonus = 0;
  let lifespanBonus = 0;
  let fertilityPct = 0;
  let researchPct = 0;
  let hungerPct = 0;
  let socialPct = 0;
  let scalePct = 0;

  if (genes && genes.length > 0) {
    for (let i = 0; i < genes.length; i++) {
      const g = genes[i];
      const def = GENE_CATALOG[g.id];
      if (!def) continue;
      const mult = potencyScale(g.potency);
      const eff = def.effects;
      if (eff.hpPct) hpPct += eff.hpPct * mult;
      if (eff.dmgPct) dmgPct += eff.dmgPct * mult;
      if (eff.speedPct) speedPct += eff.speedPct * mult;
      if (eff.armorBonus) armorBonus += eff.armorBonus * mult;
      if (eff.lifespanYears) lifespanBonus += eff.lifespanYears * mult;
      if (eff.fertilityPct) fertilityPct += eff.fertilityPct * mult;
      if (eff.researchPct) researchPct += eff.researchPct * mult;
      if (eff.hungerPct) hungerPct += eff.hungerPct * mult;
      if (eff.socialPct) socialPct += eff.socialPct * mult;
      if (eff.scalePct) scalePct += eff.scalePct * mult;
    }
  }

  return {
    hpMult: Math.max(0.7, Math.min(1.8, 1 + hpPct)),
    dmgMult: Math.max(0.75, Math.min(1.75, 1 + dmgPct)),
    speedMult: Math.max(0.8, Math.min(1.48, 1 + speedPct)),
    armorBonus: Math.max(-0.12, Math.min(0.32, armorBonus)),
    lifespanBonus: Math.round(Math.max(-15, Math.min(70, lifespanBonus))),
    fertilityMult: Math.max(0.65, Math.min(2.0, 1 + fertilityPct)),
    researchMult: Math.max(0.85, Math.min(1.9, 1 + researchPct)),
    hungerMult: Math.max(0.55, Math.min(1.2, 1 + hungerPct)),
    socialMult: Math.max(0.8, Math.min(1.9, 1 + socialPct)),
    scaleMult: Math.max(0.92, Math.min(1.16, 1 + scalePct)),
  };
}

/**
 * Mendelian-inspired genetic crossover between two parents:
 * - Shared genes always inherit with upgraded potency (homozygous amplification up to tier III!)
 * - Single-parent genes inherit probabilistically (higher chance for higher potency)
 * - Small chance of a spontaneous mutation introducing a novel gene (or boosting potency)
 */
export function inheritGenome(
  motherGenes: UnitGene[] | undefined,
  fatherGenes: UnitGene[] | undefined,
  race: RaceType,
  rng: Rng
): UnitGene[] {
  const mMap = new Map<GeneId, UnitGene>();
  const fMap = new Map<GeneId, UnitGene>();
  for (const g of motherGenes ?? []) mMap.set(g.id, g);
  for (const g of fatherGenes ?? []) fMap.set(g.id, g);

  const combinedIds = new Set<GeneId>([...mMap.keys(), ...fMap.keys()]);
  const result: UnitGene[] = [];

  for (const id of combinedIds) {
    const mg = mMap.get(id);
    const fg = fMap.get(id);
    if (mg && fg) {
      // Both parents carry this gene -> guaranteed inheritance + homozygous potency upgrade!
      const nextPotency = Math.min(3, Math.max(mg.potency, fg.potency) + 1) as 1 | 2 | 3;
      result.push({ id, potency: nextPotency, source: 'both' });
    } else if (mg) {
      const chance = mg.potency >= 2 ? 0.68 : 0.54;
      if (rng() < chance) {
        const inheritedPotency = (mg.potency === 3 && rng() < 0.45 ? 2 : mg.potency) as 1 | 2 | 3;
        result.push({ id, potency: inheritedPotency, source: 'mother' });
      }
    } else if (fg) {
      const chance = fg.potency >= 2 ? 0.68 : 0.54;
      if (rng() < chance) {
        const inheritedPotency = (fg.potency === 3 && rng() < 0.45 ? 2 : fg.potency) as 1 | 2 | 3;
        result.push({ id, potency: inheritedPotency, source: 'father' });
      }
    }
  }

  // Ensure every newborn has at least 1 gene from a parent if parents had genes
  if (result.length === 0 && combinedIds.size > 0) {
    const ids = [...combinedIds];
    const pick = ids[Math.floor(rng() * ids.length)];
    const fromMother = mMap.get(pick);
    const fromFather = fMap.get(pick);
    result.push({
      id: pick,
      potency: (fromMother?.potency ?? fromFather?.potency ?? 1) as 1 | 2 | 3,
      source: fromMother ? 'mother' : 'father',
    });
  }

  // Spontaneous genetic mutation (~16% chance)
  if (rng() < 0.16 && result.length < 4) {
    const weighted = RACE_GENE_WEIGHTS[race];
    const pool = rng() < 0.55 ? weighted : ALL_GENE_IDS;
    const candidate = pool[Math.floor(rng() * pool.length)];
    const existing = result.find((g) => g.id === candidate);
    if (existing) {
      if (existing.potency < 3) {
        existing.potency = (existing.potency + 1) as 1 | 2 | 3;
      }
    } else {
      result.push({ id: candidate, potency: 1, source: 'mutation' });
    }
  }

  // Cap genome size to 4 strongest/most notable genes for clear readability
  if (result.length > 4) {
    result.sort((a, b) => {
      const score = (g: UnitGene) => (g.source === 'both' ? 10 : g.source === 'mutation' ? 7 : 4) + g.potency * 2;
      return score(b) - score(a);
    });
    result.length = 4;
  }

  return result;
}

export function ensureGenealogy(world: WorldState): Record<number, LineageRecord> {
  if (!world.genealogy) {
    world.genealogy = {};
  }
  return world.genealogy;
}

export function registerUnitLineage(world: WorldState, unit: Unit): LineageRecord | null {
  if (!isSentientRaceKind(unit.kind)) return null;
  const reg = ensureGenealogy(world);
  const existing = reg[unit.id];
  if (existing) {
    existing.name = unit.name;
    existing.familyName = unit.familyName ?? existing.familyName;
    existing.sex = unit.sex ?? existing.sex;
    existing.role = unit.role;
    existing.kingdomId = unit.kingdomId;
    existing.generation = unit.generation ?? existing.generation;
    existing.motherId = unit.motherId ?? existing.motherId;
    existing.fatherId = unit.fatherId ?? existing.fatherId;
    existing.partnerId = unit.partnerId ?? existing.partnerId;
    existing.childrenIds = [...(unit.childrenIds ?? existing.childrenIds)];
    existing.friendIds = [...(unit.friendIds ?? existing.friendIds)];
    existing.genes = (unit.genes ?? existing.genes).map((g) => ({ ...g }));
    existing.alive = unit.koTimer <= 0 && unit.hp > 0;
    if (unit.age < 1) {
      existing.bornYear = Math.max(1, Math.floor(world.year));
    }
    return existing;
  }

  const record: LineageRecord = {
    id: unit.id,
    name: unit.name,
    familyName: unit.familyName ?? 'Bezrodu',
    kind: unit.kind,
    role: unit.role,
    sex: unit.sex ?? 'M',
    kingdomId: unit.kingdomId,
    bornYear: Math.max(1, Math.floor(world.year - Math.floor(unit.age))),
    alive: true,
    generation: unit.generation ?? 1,
    motherId: unit.motherId,
    fatherId: unit.fatherId,
    partnerId: unit.partnerId,
    childrenIds: [...(unit.childrenIds ?? [])],
    friendIds: [...(unit.friendIds ?? [])],
    genes: (unit.genes ?? []).map((g) => ({ ...g })),
  };
  reg[unit.id] = record;

  // Periodic bounded GC only if genealogy exceeds 3500 entries (keep all living + parents/grandparents of living)
  const keys = Object.keys(reg);
  if (keys.length > 3500) {
    const keep = new Set<number>();
    for (const u of world.units) {
      if (u.koTimer > 0) continue;
      keep.add(u.id);
      const r = reg[u.id];
      if (!r) continue;
      for (const pid of [r.motherId, r.fatherId, r.partnerId, ...r.childrenIds]) {
        if (!pid) continue;
        keep.add(pid);
        const pr = reg[pid];
        if (pr) {
          if (pr.motherId) keep.add(pr.motherId);
          if (pr.fatherId) keep.add(pr.fatherId);
        }
      }
    }
    for (const k of keys) {
      const id = Number(k);
      if (!keep.has(id) && !reg[id].alive) {
        delete reg[id];
      }
    }
  }

  return record;
}

export function markUnitLineageDeath(world: WorldState, unit: Unit): void {
  if (!world.genealogy) return;
  const rec = world.genealogy[unit.id];
  if (!rec) return;
  rec.alive = false;
  rec.diedYear = Math.floor(world.year);
  rec.role = unit.role;
}

/**
 * Updates symmetric social affinity between two sentient units.
 * When affinity crosses 45, they become mutual friends!
 */
export function adjustRelationship(
  world: WorldState,
  a: Unit,
  b: Unit,
  rawDelta: number
): number {
  if (a.id === b.id) return 0;
  const modA = computeGenomeModifiers(a.genes);
  const modB = computeGenomeModifiers(b.genes);
  const socialBoost = rawDelta > 0 ? (modA.socialMult + modB.socialMult) * 0.5 : 1;
  const delta = Math.round(rawDelta * socialBoost);

  if (!a.relationships) a.relationships = {};
  if (!b.relationships) b.relationships = {};

  const prev = a.relationships[b.id] ?? 0;
  const next = Math.max(-100, Math.min(100, prev + delta));
  a.relationships[b.id] = next;
  b.relationships[a.id] = next;

  if (!a.friendIds) a.friendIds = [];
  if (!b.friendIds) b.friendIds = [];

  if (next >= 42) {
    if (!a.friendIds.includes(b.id)) a.friendIds.push(b.id);
    if (!b.friendIds.includes(a.id)) b.friendIds.push(a.id);
    // Keep top 8 closest friends
    if (a.friendIds.length > 8) {
      a.friendIds.sort((id1, id2) => (a.relationships?.[id2] ?? 0) - (a.relationships?.[id1] ?? 0));
      a.friendIds.length = 8;
    }
    if (b.friendIds.length > 8) {
      b.friendIds.sort((id1, id2) => (b.relationships?.[id2] ?? 0) - (b.relationships?.[id1] ?? 0));
      b.friendIds.length = 8;
    }
  } else if (next <= 10) {
    a.friendIds = a.friendIds.filter((id) => id !== b.id);
    b.friendIds = b.friendIds.filter((id) => id !== a.id);
  }

  a.friendsCount = a.friendIds.length;
  b.friendsCount = b.friendIds.length;
  registerUnitLineage(world, a);
  registerUnitLineage(world, b);
  return next;
}

export function areCloseRelatives(world: WorldState, a: Unit, b: Unit): boolean {
  if (a.id === b.id) return true;
  if (a.motherId === b.id || a.fatherId === b.id) return true;
  if (b.motherId === a.id || b.fatherId === a.id) return true;
  // Siblings share a known parent
  if (a.motherId && a.motherId === b.motherId) return true;
  if (a.fatherId && a.fatherId === b.fatherId) return true;
  // Grandparent check via genealogy
  const reg = world.genealogy;
  if (reg) {
    const aParents = [a.motherId, a.fatherId].filter(Boolean) as number[];
    const bParents = [b.motherId, b.fatherId].filter(Boolean) as number[];
    for (const pid of aParents) {
      const p = reg[pid];
      if (p && (p.motherId === b.id || p.fatherId === b.id)) return true;
    }
    for (const pid of bParents) {
      const p = reg[pid];
      if (p && (p.motherId === a.id || p.fatherId === a.id)) return true;
    }
  }
  return false;
}

export function hasLivingPartner(world: WorldState, unit: Unit): boolean {
  if (!unit.partnerId) return false;
  return world.units.some((u) => u.id === unit.partnerId && u.koTimer <= 0 && u.hp > 0);
}

export function canUnitsBondAsPartners(world: WorldState, a: Unit, b: Unit): boolean {
  if (a.id === b.id || a.koTimer > 0 || b.koTimer > 0) return false;
  if (!isSentientRaceKind(a.kind) || a.kind !== b.kind) return false;
  if (a.kingdomId === 0 || a.kingdomId !== b.kingdomId) return false;
  if (!a.sex || !b.sex || a.sex === b.sex) return false;
  if (a.age < REPRO_MIN_AGE || b.age < REPRO_MIN_AGE) return false;
  if (hasLivingPartner(world, a) || hasLivingPartner(world, b)) return false;
  if (areCloseRelatives(world, a, b)) return false;
  return true;
}

export function bondPartners(world: WorldState, a: Unit, b: Unit): boolean {
  if (!canUnitsBondAsPartners(world, a, b)) return false;
  a.partnerId = b.id;
  b.partnerId = a.id;
  // Unify family surname (prefer existing named family or father's surname)
  const sharedFamily =
    (a.sex === 'M' ? a.familyName : b.familyName) ?? a.familyName ?? b.familyName ?? 'Rodowy';
  a.familyName = sharedFamily;
  b.familyName = sharedFamily;

  adjustRelationship(world, a, b, 30);
  a.reproCooldown = Math.min(a.reproCooldown ?? 10, 8);
  b.reproCooldown = Math.min(b.reproCooldown ?? 10, 8);
  registerUnitLineage(world, a);
  registerUnitLineage(world, b);
  return true;
}

export function canCoupleReproduce(
  mother: Unit,
  father: Unit,
  kingdomPop: number,
  maxPop: number,
  kingdomFood: number
): boolean {
  if (mother.koTimer > 0 || father.koTimer > 0 || mother.onBoat || father.onBoat) return false;
  if (mother.kingdomId === 0 || mother.kingdomId !== father.kingdomId) return false;
  if (mother.kind !== father.kind || !isSentientRaceKind(mother.kind)) return false;
  if (mother.sex === father.sex) return false;
  if (mother.partnerId !== father.id || father.partnerId !== mother.id) return false;
  if (kingdomPop >= maxPop || kingdomFood < COUPLE_BIRTH_FOOD_COST) return false;

  const mMods = computeGenomeModifiers(mother.genes);
  const fMods = computeGenomeModifiers(father.genes);
  const maxReproAgeM = 56 + Math.max(0, mMods.lifespanBonus * 0.55);
  const maxReproAgeF = 62 + Math.max(0, fMods.lifespanBonus * 0.55);

  if (mother.age < REPRO_MIN_AGE || father.age < REPRO_MIN_AGE) return false;
  if (mother.age > maxReproAgeM || father.age > maxReproAgeF) return false;
  if ((mother.reproCooldown ?? 0) > 0 || (father.reproCooldown ?? 0) > 0) return false;
  if ((mother.satiety ?? 80) < 35 || (father.satiety ?? 80) < 35) return false;
  if ((mother.childrenIds?.length ?? 0) >= 6) return false;

  return true;
}

export interface ReproductionHooks {
  spawnChild: (
    world: WorldState,
    mother: Unit,
    father: Unit,
    x: number,
    y: number,
    rng: Rng
  ) => Unit | null;
  emitParticle?: (
    x: number,
    y: number,
    vx: number,
    vy: number,
    color: string,
    size: number,
    life: number
  ) => void;
}

/**
 * Seeds initial family ties & friendships inside newly seeded starter villages so
 * the world immediately has living couples, friends, and lineages ready to branch!
 */
export function seedStarterVillageRelationships(world: WorldState, kingdomId: number, rng: Rng): void {
  const citizens = world.units.filter(
    (u) => u.koTimer <= 0 && u.kingdomId === kingdomId && isSentientRaceKind(u.kind)
  );
  if (citizens.length < 2) return;

  // Ensure a healthy mix of males and females in starter villages
  const males = citizens.filter((u) => u.sex === 'M');
  const females = citizens.filter((u) => u.sex === 'F');
  if (males.length === 0 && citizens.length >= 2) {
    citizens[0].sex = 'M';
    citizens[0].name = pickFirstNameForRace(citizens[0].kind as RaceType, 'M', rng);
  } else if (females.length === 0 && citizens.length >= 2) {
    citizens[citizens.length - 1].sex = 'F';
    citizens[citizens.length - 1].name = pickFirstNameForRace(
      citizens[citizens.length - 1].kind as RaceType,
      'F',
      rng
    );
  }

  // Pair 1-2 starter couples so births begin naturally within the first years
  const availM = citizens.filter((u) => u.sex === 'M' && !u.partnerId);
  const availF = citizens.filter((u) => u.sex === 'F' && !u.partnerId);
  const pairCount = Math.min(2, availM.length, availF.length);
  for (let i = 0; i < pairCount; i++) {
    bondPartners(world, availM[i], availF[i]);
    availM[i].reproCooldown = 4 + rng() * 6;
    availF[i].reproCooldown = 4 + rng() * 6;
  }

  // Establish a few starter neighbor friendships
  for (let i = 0; i < citizens.length - 1; i++) {
    if (rng() < 0.55) {
      adjustRelationship(world, citizens[i], citizens[i + 1], 48 + Math.floor(rng() * 18));
    }
  }
}

/**
 * Drives biological couple courtship (pairing unpartnered adults who know each other)
 * and couple reproduction inside a kingdom.
 */
export function stepKingdomFamiliesAndReproduction(
  world: WorldState,
  kingdom: Kingdom,
  maxPop: number,
  dt: number,
  rng: Rng,
  hooks: ReproductionHooks
): boolean {
  const citizens = world.units.filter(
    (u) => u.koTimer <= 0 && !u.onBoat && u.kingdomId === kingdom.id && isSentientRaceKind(u.kind)
  );
  if (citizens.length < 2) return false;

  // Tick down reproduction cooldowns (accelerated by Fertile gene)
  for (let i = 0; i < citizens.length; i++) {
    const u = citizens[i];
    if ((u.reproCooldown ?? 0) > 0) {
      const mods = computeGenomeModifiers(u.genes);
      u.reproCooldown = Math.max(0, (u.reproCooldown ?? 0) - dt * mods.fertilityMult);
    }
  }

  // 1. Organic matchmaking for unpartnered friends / neighbors in the same settlement
  if (rng() < dt * 0.45) {
    for (let i = 0; i < citizens.length; i++) {
      const a = citizens[i];
      if (a.age < REPRO_MIN_AGE || hasLivingPartner(world, a)) continue;
      let bestMatch: Unit | null = null;
      let bestScore = -Infinity;
      for (let j = i + 1; j < citizens.length; j++) {
        const b = citizens[j];
        if (!canUnitsBondAsPartners(world, a, b)) continue;
        const aff = a.relationships?.[b.id] ?? 0;
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        if (aff < 36 && dist > 10) continue;
        const score = aff - dist * 1.6;
        if (score > bestScore) {
          bestScore = score;
          bestMatch = b;
        }
      }
      if (bestMatch && bestScore >= 24) {
        bondPartners(world, a, bestMatch);
        a.interactionKind = 'courtship';
        a.interactionTimer = 2.0;
        a.activityLabel = `W związku z ${bestMatch.name}`;
        bestMatch.interactionKind = 'courtship';
        bestMatch.interactionTimer = 2.0;
        bestMatch.activityLabel = `W związku z ${a.name}`;
        const mx = (a.x + bestMatch.x) * 0.5;
        const my = (a.y + bestMatch.y) * 0.5;
        hooks.emitParticle?.(mx, my - 0.5, 0, -4, '#f43f5e', 2.2, 0.7);
        break;
      }
    }
  }

  // 2. Coupled Reproduction — bonded couples conceive & raise children who inherit genes!
  if (world.units.length >= 230 || kingdom.population >= maxPop || kingdom.food < COUPLE_BIRTH_FOOD_COST) {
    return false;
  }

  const byId = new Map<number, Unit>();
  for (const c of citizens) byId.set(c.id, c);

  for (let i = 0; i < citizens.length; i++) {
    const a = citizens[i];
    if (a.sex !== 'F' || !a.partnerId) continue;
    const b = byId.get(a.partnerId);
    if (!b) continue;
    if (!canCoupleReproduce(a, b, kingdom.population, maxPop, kingdom.food)) continue;

    // Prefer couples reasonably close (same village/settlement, <= 22 tiles)
    const dist = Math.hypot(a.x - b.x, a.y - b.y);
    if (dist > 24) continue;

    const avgFertility =
      (computeGenomeModifiers(a.genes).fertilityMult + computeGenomeModifiers(b.genes).fertilityMult) * 0.5;
    if (rng() > dt * 0.22 * avgFertility) continue;

    kingdom.food = Math.max(0, kingdom.food - COUPLE_BIRTH_FOOD_COST);
    const sx = a.x + (rng() - 0.5) * 1.2;
    const sy = a.y + (rng() - 0.5) * 1.2;
    const child = hooks.spawnChild(world, a, b, sx, sy, rng);
    if (child) {
      const baseCooldown = 26 / avgFertility;
      a.reproCooldown = baseCooldown;
      b.reproCooldown = baseCooldown;
      a.interactionKind = 'birth';
      a.interactionTimer = 2.0;
      a.activityLabel = `Powitała dziecko: ${child.name}`;
      b.interactionKind = 'birth';
      b.interactionTimer = 2.0;
      b.activityLabel = `Powitał dziecko: ${child.name}`;
      a.mood = Math.min(100, (a.mood ?? 75) + 20);
      b.mood = Math.min(100, (b.mood ?? 75) + 20);

      for (let p = 0; p < 5; p++) {
        hooks.emitParticle?.(
          child.x + (rng() - 0.5) * 0.8,
          child.y - 0.3,
          (rng() - 0.5) * 3.5,
          -4.5 - rng() * 2,
          p % 2 === 0 ? '#f472b6' : '#fde047',
          2.0,
          0.65
        );
      }
      return true;
    }
  }

  return false;
}

/**
 * Configures a newly spawned child unit with parents' lineage, inherited & mutated genes,
 * and updates both parents' childrenIds + persistent world genealogy.
 */
export function wireChildLineageAndGenes(
  world: WorldState,
  child: Unit,
  mother: Unit,
  father: Unit,
  rng: Rng
): void {
  const race = child.kind as RaceType;
  child.sex = pickUnitSex(rng);
  child.name = pickFirstNameForRace(race, child.sex, rng);
  child.familyName = father.familyName ?? mother.familyName ?? generateFamilyName(race, rng);
  child.age = 0;
  child.role = 'villager';
  child.generation = Math.max(mother.generation ?? 1, father.generation ?? 1) + 1;
  child.motherId = mother.id;
  child.fatherId = father.id;
  child.childrenIds = [];
  child.friendIds = [mother.id, father.id];
  child.friendsCount = 2;
  child.relationships = { [mother.id]: 85, [father.id]: 85 };
  child.reproCooldown = 24;
  child.genes = inheritGenome(mother.genes, father.genes, race, rng);
  child.activityLabel = `Dziecko rodu ${child.familyName}`;

  // Apply inherited gene modifiers onto fresh race baseline stats
  const mods = computeGenomeModifiers(child.genes);
  child.maxHp = Math.max(35, Math.round(child.maxHp * mods.hpMult));
  child.hp = child.maxHp;
  child.damage = Math.max(4, Math.round(child.damage * mods.dmgMult));
  child.speed = Number((child.speed * mods.speedMult).toFixed(2));
  child.maxAge = Math.max(40, getBaseLifespan(race) + mods.lifespanBonus);

  if (!mother.childrenIds) mother.childrenIds = [];
  if (!father.childrenIds) father.childrenIds = [];
  if (!mother.childrenIds.includes(child.id)) mother.childrenIds.push(child.id);
  if (!father.childrenIds.includes(child.id)) father.childrenIds.push(child.id);

  registerUnitLineage(world, mother);
  registerUnitLineage(world, father);
  registerUnitLineage(world, child);
}

function makeNodeSnapshot(
  world: WorldState,
  id: number,
  liveMap: Map<number, Unit>
): GenealogyNodeSnapshot | null {
  const live = liveMap.get(id);
  const rec = world.genealogy?.[id];
  if (!live && !rec) return null;

  const alive = Boolean(live && live.koTimer <= 0 && live.hp > 0);
  const ageOrYears = alive
    ? `${Math.floor(live!.age)} lat`
    : rec?.diedYear
      ? `† R.${rec.bornYear}–${rec.diedYear}`
      : '† Zmarły';

  return {
    id,
    name: live?.name ?? rec!.name,
    familyName: live?.familyName ?? rec!.familyName,
    sex: live?.sex ?? rec!.sex,
    alive,
    ageOrYears,
    generation: live?.generation ?? rec!.generation,
    role: live?.role ?? rec!.role,
    genesCount: (live?.genes ?? rec?.genes ?? []).length,
  };
}

export function buildUnitFamilyTreeSnapshot(
  world: WorldState,
  unit: Unit
): {
  grandparents: GenealogyNodeSnapshot[];
  parents: GenealogyNodeSnapshot[];
  siblings: GenealogyNodeSnapshot[];
  partner: GenealogyNodeSnapshot | null;
  children: GenealogyNodeSnapshot[];
  grandchildren: GenealogyNodeSnapshot[];
} {
  if (!isSentientRaceKind(unit.kind)) {
    return { grandparents: [], parents: [], siblings: [], partner: null, children: [], grandchildren: [] };
  }

  registerUnitLineage(world, unit);
  const reg = ensureGenealogy(world);
  const liveMap = new Map<number, Unit>();
  for (const u of world.units) {
    if (u.koTimer <= 0) liveMap.set(u.id, u);
  }

  const parentIds = [unit.motherId, unit.fatherId].filter((id): id is number => Boolean(id));
  const parents: GenealogyNodeSnapshot[] = [];
  const grandparentIdSet = new Set<number>();
  const siblingIdSet = new Set<number>();

  for (const pid of parentIds) {
    const snap = makeNodeSnapshot(world, pid, liveMap);
    if (snap) parents.push(snap);
    const pRec = reg[pid];
    if (pRec) {
      if (pRec.motherId) grandparentIdSet.add(pRec.motherId);
      if (pRec.fatherId) grandparentIdSet.add(pRec.fatherId);
      for (const cid of pRec.childrenIds) {
        if (cid !== unit.id) siblingIdSet.add(cid);
      }
    }
  }

  const grandparents: GenealogyNodeSnapshot[] = [];
  for (const gid of grandparentIdSet) {
    const snap = makeNodeSnapshot(world, gid, liveMap);
    if (snap) grandparents.push(snap);
  }

  const siblings: GenealogyNodeSnapshot[] = [];
  for (const sid of siblingIdSet) {
    const snap = makeNodeSnapshot(world, sid, liveMap);
    if (snap) siblings.push(snap);
  }

  const partner = unit.partnerId ? makeNodeSnapshot(world, unit.partnerId, liveMap) : null;

  const childIds = unit.childrenIds ?? reg[unit.id]?.childrenIds ?? [];
  const children: GenealogyNodeSnapshot[] = [];
  const grandchildIdSet = new Set<number>();
  for (const cid of childIds) {
    const snap = makeNodeSnapshot(world, cid, liveMap);
    if (snap) children.push(snap);
    const cRec = reg[cid];
    if (cRec) {
      for (const gcid of cRec.childrenIds) {
        grandchildIdSet.add(gcid);
      }
    }
  }

  const grandchildren: GenealogyNodeSnapshot[] = [];
  for (const gcid of grandchildIdSet) {
    const snap = makeNodeSnapshot(world, gcid, liveMap);
    if (snap) grandchildren.push(snap);
  }

  return { grandparents, parents, siblings, partner, children, grandchildren };
}

export function buildUnitFriendsSnapshot(world: WorldState, unit: Unit): FriendSnapshot[] {
  if (!isSentientRaceKind(unit.kind)) return [];
  const reg = ensureGenealogy(world);
  const liveMap = new Map<number, Unit>();
  for (const u of world.units) {
    if (u.koTimer <= 0) liveMap.set(u.id, u);
  }

  const rels = unit.relationships ?? {};
  const idSet = new Set<number>([...(unit.friendIds ?? [])]);
  for (const [k, score] of Object.entries(rels)) {
    if (score >= 42) idSet.add(Number(k));
  }
  if (unit.partnerId) idSet.add(unit.partnerId);

  const list: FriendSnapshot[] = [];
  for (const fid of idSet) {
    if (fid === unit.id) continue;
    const live = liveMap.get(fid);
    const rec = reg[fid];
    if (!live && !rec) continue;
    list.push({
      id: fid,
      name: live?.name ?? rec!.name,
      familyName: live?.familyName ?? rec!.familyName,
      affinity: Math.round(rels[fid] ?? (unit.partnerId === fid ? 85 : 50)),
      alive: Boolean(live && live.koTimer <= 0),
      isPartner: unit.partnerId === fid,
      role: live?.role ?? rec!.role,
    });
  }

  list.sort((a, b) => Number(b.isPartner) - Number(a.isPartner) || b.affinity - a.affinity);
  return list.slice(0, 8);
}
