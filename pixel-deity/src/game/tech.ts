import type {
  BuildingKind,
  EpochLevel,
  Kingdom,
  ResourceType,
  TechBranch,
  TechId,
  WorldState,
} from './types.ts';
import { computeGenomeModifiers } from './genetics.ts';
import { isWaterTile, type Rng } from './worldGen.ts';

export interface EpochDefinition {
  level: EpochLevel;
  roman: 'I' | 'II' | 'III' | 'IV';
  name: string;
  shortName: string;
  accent: string;
  description: string;
  gearSummary: string;
  architectureSummary: string;
}

export const EPOCHS: Record<EpochLevel, EpochDefinition> = {
  1: {
    level: 1,
    roman: 'I',
    name: 'Epoka Kamienia',
    shortName: 'Kamień',
    accent: '#d6b48c',
    description: 'Drewniane szałasy, ogniska i proste narzędzia z drewna oraz kamienia.',
    gearSummary: 'Maczugi i skórzane tuniki',
    architectureSummary: 'Szałasy, palisady i polne ścieżki',
  },
  2: {
    level: 2,
    roman: 'II',
    name: 'Epoka Brązu',
    shortName: 'Brąz',
    accent: '#f59e0b',
    description: 'Uprawy zbóż, zagrody hodowlane, kamieniarstwo i pierwsze brązowe ostrza.',
    gearSummary: 'Brązowe miecze i tarcze',
    architectureSummary: 'Chaty z muru pruskiego, wiatraki i zagrody',
  },
  3: {
    level: 3,
    roman: 'III',
    name: 'Epoka Żelaza',
    shortName: 'Żelazo',
    accent: '#cbd5e1',
    description: 'Murowane grody, kuźnie zbrojmistrzów, wieże strażnicze i okręty desantowe.',
    gearSummary: 'Żelazne miecze i stalowe kolczugi',
    architectureSummary: 'Kamienne ratusze, brukowane trakty, zbrojownie i wieże',
  },
  4: {
    level: 4,
    roman: 'IV',
    name: 'Epoka Złota',
    shortName: 'Złoto',
    accent: '#fde047',
    description: 'Marmurowe akademie, potężne cytadele imperialne oraz oręż z mithrilu.',
    gearSummary: 'Mithrilowe ostrza i cesarskie płyty',
    architectureSummary: 'Złocony marmur, Akademie i Cytadele',
  },
};

export interface TechDefinition {
  id: TechId;
  name: string;
  branch: TechBranch;
  era: EpochLevel;
  cost: number;
  prereqs: TechId[];
  requiredResources?: Partial<Record<ResourceType, number>>;
  requiresCoast?: boolean;
  unlocksBuildings?: BuildingKind[];
  unlocksMaxGearTier?: number;
  summary: string;
}

export const TECH_BRANCHES: Array<{ id: TechBranch; label: string; accent: string }> = [
  { id: 'economy', label: 'Gospodarka', accent: '#4ade80' },
  { id: 'architecture', label: 'Budownictwo', accent: '#60a5fa' },
  { id: 'warfare', label: 'Wojna i Kowalstwo', accent: '#f87171' },
];

export const TECH_TREE: TechDefinition[] = [
  // Era 1 — Foundation
  {
    id: 'gathering',
    name: 'Zbieractwo i Ognisko',
    branch: 'economy',
    era: 1,
    cost: 0,
    prereqs: [],
    unlocksBuildings: ['campfire', 'tent'],
    unlocksMaxGearTier: 0,
    summary: 'Podstawy przetrwania: ogniska, szałasy i zbieranie jagód oraz drewna.',
  },

  // Era 2 — Bronze Age (resource-driven!)
  {
    id: 'agriculture',
    name: 'Rolnictwo',
    branch: 'economy',
    era: 2,
    cost: 24,
    prereqs: ['gathering'],
    requiredResources: { wood: 8, food: 8 },
    unlocksBuildings: ['windmill'],
    summary: 'Odblokowuje pola zbóż oraz wiatraki zwiększające plony osady.',
  },
  {
    id: 'masonry',
    name: 'Kamieniarstwo',
    branch: 'architecture',
    era: 2,
    cost: 28,
    prereqs: ['gathering'],
    requiredResources: { wood: 8, stone: 6 },
    unlocksBuildings: ['house', 'hall', 'mine'],
    summary: 'Odblokowuje solidne domy, ratusze, kopalnie oraz brukowane drogi.',
  },
  {
    id: 'bronze_working',
    name: 'Obróbka Brązu',
    branch: 'warfare',
    era: 2,
    cost: 28,
    prereqs: ['gathering'],
    requiredResources: { wood: 6, stone: 6 },
    unlocksMaxGearTier: 1,
    summary: 'Wyposaża wojowników w brązowe miecze i tarcze (+siła i wytrzymałość).',
  },
  {
    id: 'husbandry',
    name: 'Hodowla Zwierząt',
    branch: 'economy',
    era: 2,
    cost: 30,
    prereqs: ['agriculture'],
    requiredResources: { wood: 10, food: 10 },
    unlocksBuildings: ['pasture'],
    summary: 'Odblokowuje ogrodzone zagrody z owcami, krowami i świniami.',
  },

  // Era 3 — Iron Age
  {
    id: 'trade_guilds',
    name: 'Gildie Kupieckie',
    branch: 'economy',
    era: 3,
    cost: 42,
    prereqs: ['agriculture'],
    requiredResources: { wood: 10, gold: 6 },
    unlocksBuildings: ['market'],
    summary: 'Odblokowuje targowiska, statki handlowe i większe spichlerze.',
  },
  {
    id: 'navigation',
    name: 'Żegluga i Stocznie',
    branch: 'architecture',
    era: 3,
    cost: 40,
    prereqs: ['masonry'],
    requiredResources: { wood: 14 },
    requiresCoast: true,
    unlocksBuildings: ['port'],
    summary: 'Odblokowuje stocznie, kutry rybackie oraz transport morski.',
  },
  {
    id: 'fortification',
    name: 'Fortyfikacje',
    branch: 'architecture',
    era: 3,
    cost: 46,
    prereqs: ['masonry'],
    requiredResources: { stone: 10, gold: 4 },
    unlocksBuildings: ['tower'],
    summary: 'Odblokowuje kamienne wieże strażnicze i wzmacnia mury budynków.',
  },
  {
    id: 'iron_smithing',
    name: 'Kowalstwo Żelaza',
    branch: 'warfare',
    era: 3,
    cost: 46,
    prereqs: ['bronze_working', 'masonry'],
    requiredResources: { stone: 10, gold: 6 },
    unlocksBuildings: ['armory'],
    unlocksMaxGearTier: 2,
    summary: 'Odblokowuje Zbrojownie oraz żelazne i stalowe uzbrojenie wojsk.',
  },
  {
    id: 'naval_warfare',
    name: 'Flota Desantowa',
    branch: 'warfare',
    era: 3,
    cost: 52,
    prereqs: ['navigation', 'iron_smithing'],
    requiredResources: { wood: 16, gold: 8 },
    requiresCoast: true,
    summary: 'Wzmocnione okręty wojenne i szybsze morskie desanty na wyspy wroga.',
  },

  // Era 4 — Golden Age / Empire
  {
    id: 'grand_granaries',
    name: 'Królewskie Spichlerze',
    branch: 'economy',
    era: 4,
    cost: 66,
    prereqs: ['trade_guilds', 'husbandry'],
    requiredResources: { food: 18, gold: 10 },
    summary: '+40% plonów z pól i zagród oraz znacznie szybszy przyrost ludności.',
  },
  {
    id: 'grand_architecture',
    name: 'Wielka Architektura',
    branch: 'architecture',
    era: 4,
    cost: 72,
    prereqs: ['fortification', 'trade_guilds'],
    requiredResources: { stone: 14, gold: 12 },
    unlocksBuildings: ['academy', 'citadel'],
    summary: 'Odblokowuje Marmurowe Akademie i imperialne Cytadele ze złotymi dachami.',
  },
  {
    id: 'mithril_forging',
    name: 'Kowalstwo Mithrilowe',
    branch: 'warfare',
    era: 4,
    cost: 78,
    prereqs: ['iron_smithing', 'grand_architecture'],
    requiredResources: { stone: 14, gold: 16 },
    unlocksMaxGearTier: 3,
    summary: 'Odblokowuje legendarny oręż z mithrilu i złocone zbroje płytowe.',
  },
];

export const TECH_MAP: Record<TechId, TechDefinition> = Object.fromEntries(
  TECH_TREE.map((t) => [t.id, t])
) as Record<TechId, TechDefinition>;

export const BUILDING_REQUIRED_TECH: Partial<Record<BuildingKind, TechId>> = {
  windmill: 'agriculture',
  pasture: 'husbandry',
  house: 'masonry',
  hall: 'masonry',
  mine: 'masonry',
  market: 'trade_guilds',
  port: 'navigation',
  tower: 'fortification',
  armory: 'iron_smithing',
  academy: 'grand_architecture',
  citadel: 'grand_architecture',
};

export interface TechHooks {
  onTechCompleted?: (kingdom: Kingdom, tech: TechDefinition, eraUpgraded: boolean) => void;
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

export function initKingdomTech(kingdom: Kingdom, initialTechs: TechId[] = ['gathering']): void {
  const unique = Array.from(new Set<TechId>(['gathering', ...initialTechs]));
  kingdom.researchedTechs = unique;
  kingdom.era = computeKingdomEra(unique);
  kingdom.activeTech = null;
  kingdom.researchProgress = 0;
  kingdom.priorityTech = null;
  kingdom.researchRate = 0;
}

export function hasTech(kingdom: Kingdom, techId: TechId): boolean {
  if (!kingdom.researchedTechs) return techId === 'gathering';
  return kingdom.researchedTechs.includes(techId);
}

/**
 * Computes the kingdom's historical epoch (1..4) from its unlocked technologies:
 * - Era 1 (Kamień): starting epoch
 * - Era 2 (Brąz): at least 2 Era-2 techs unlocked (e.g. Rolnictwo + Kamieniarstwo / Obróbka Brązu)
 * - Era 3 (Żelazo): at least 2 Era-3 techs unlocked (e.g. Kowalstwo Żelaza + Gildie/Fortyfikacje/Żegluga)
 * - Era 4 (Złoto): at least 1 Era-4 landmark tech unlocked (Wielka Architektura / Spichlerze / Mithril)
 */
export function computeKingdomEra(researchedTechs: TechId[]): EpochLevel {
  let era2Count = 0;
  let era3Count = 0;
  let era4Count = 0;

  for (let i = 0; i < researchedTechs.length; i++) {
    const def = TECH_MAP[researchedTechs[i]];
    if (!def) continue;
    if (def.era === 2) era2Count++;
    else if (def.era === 3) era3Count++;
    else if (def.era === 4) era4Count++;
  }

  if (era4Count >= 1) return 4;
  if (era3Count >= 2) return 3;
  if (era2Count >= 2) return 2;
  return 1;
}

export function isBuildingUnlocked(kingdom: Kingdom, kind: BuildingKind): boolean {
  const req = BUILDING_REQUIRED_TECH[kind];
  if (!req) return true;
  if (!kingdom.researchedTechs) return true; // Backwards-compatible fallback for minimal test fixtures
  return kingdom.researchedTechs.includes(req);
}

export function getMaxGearTier(kingdom: Kingdom, hasArmory = false): number {
  if (!kingdom.researchedTechs) return hasArmory ? 3 : 1;
  if (hasTech(kingdom, 'mithril_forging')) return 3;
  if (hasTech(kingdom, 'iron_smithing')) return 2;
  if (hasTech(kingdom, 'bronze_working')) return 1;
  // If a test fixture placed an armory manually, still allow tier 1 forging
  return hasArmory ? 1 : 0;
}

export function getGearTierLabels(weaponTier: number, armorTier: number): {
  weapon: string;
  armor: string;
  eraAccent: string;
} {
  const weapons = ['Maczuga / Kamień', 'Brązowy miecz', 'Stalowy miecz', 'Mithrilowe ostrze'];
  const armors = ['Lniana tunika', 'Brązowa tarcza', 'Żelazna kolczuga', 'Cesarska płyta'];
  const accents = ['#d6b48c', '#f59e0b', '#cbd5e1', '#7dd3fc'];
  const w = Math.max(0, Math.min(3, weaponTier));
  const a = Math.max(0, Math.min(3, armorTier));
  return {
    weapon: weapons[w],
    armor: armors[a],
    eraAccent: accents[Math.max(w, a)],
  };
}

export function kingdomHasCoastalAccess(world: WorldState, kingdom: Kingdom, radius = 16): boolean {
  const minX = Math.max(1, kingdom.capitalX - radius);
  const maxX = Math.min(world.width - 2, kingdom.capitalX + radius);
  const minY = Math.max(1, kingdom.capitalY - radius);
  const maxY = Math.min(world.height - 2, kingdom.capitalY + radius);
  for (let ty = minY; ty <= maxY; ty += 2) {
    const rowOff = ty * world.width;
    for (let tx = minX; tx <= maxX; tx += 2) {
      if (isWaterTile(world.tiles[rowOff + tx].type)) return true;
    }
  }
  return false;
}

export function kingdomHasOreAccess(world: WorldState, kingdom: Kingdom, radius = 18): boolean {
  if (kingdom.stone >= 6 || kingdom.gold >= 6) return true;
  if (world.buildings.some((b) => b.kingdomId === kingdom.id && b.kind === 'mine')) return true;
  const minX = Math.max(1, kingdom.capitalX - radius);
  const maxX = Math.min(world.width - 2, kingdom.capitalX + radius);
  const minY = Math.max(1, kingdom.capitalY - radius);
  const maxY = Math.min(world.height - 2, kingdom.capitalY + radius);
  for (let ty = minY; ty <= maxY; ty += 2) {
    const rowOff = ty * world.width;
    for (let tx = minX; tx <= maxX; tx += 2) {
      const tile = world.tiles[rowOff + tx];
      if (tile.flora === 'stone_ore' || tile.flora === 'gold_ore' || tile.type === 'hills') {
        return true;
      }
    }
  }
  return false;
}

export interface TechAvailability {
  canResearch: boolean;
  alreadyResearched: boolean;
  missingPrereqs: TechId[];
  missingResources: ResourceType[];
  missingCoast: boolean;
}

/**
 * Evaluates whether a kingdom satisfies all prerequisite techs AND real resource / coastal
 * availability gates to start researching `techId`.
 */
export function evaluateTechAvailability(
  world: WorldState,
  kingdom: Kingdom,
  techId: TechId
): TechAvailability {
  const def = TECH_MAP[techId];
  const researched = kingdom.researchedTechs ?? ['gathering'];

  if (researched.includes(techId)) {
    return {
      canResearch: false,
      alreadyResearched: true,
      missingPrereqs: [],
      missingResources: [],
      missingCoast: false,
    };
  }

  const missingPrereqs = def.prereqs.filter((p) => !researched.includes(p));
  const missingResources: ResourceType[] = [];

  if (def.requiredResources) {
    const req = def.requiredResources;
    // Resource access check: kingdom either holds at least half the required amount in its pool
    // (or full amount for gold/stone) OR has active infrastructure producing it!
    const hasMine = world.buildings.some((b) => b.kingdomId === kingdom.id && b.kind === 'mine');
    const hasMarket = world.buildings.some((b) => b.kingdomId === kingdom.id && b.kind === 'market');
    if (req.wood && kingdom.wood < req.wood) missingResources.push('wood');
    if (req.food && kingdom.food < req.food) missingResources.push('food');
    if (req.stone && kingdom.stone < req.stone && !hasMine) missingResources.push('stone');
    if (req.gold && kingdom.gold < req.gold && !hasMarket) missingResources.push('gold');
  }

  const missingCoast = Boolean(def.requiresCoast && !kingdomHasCoastalAccess(world, kingdom));

  return {
    canResearch: missingPrereqs.length === 0 && missingResources.length === 0 && !missingCoast,
    alreadyResearched: false,
    missingPrereqs,
    missingResources,
    missingCoast,
  };
}

/**
 * Computes live knowledge generation rate (research points / second) based on
 * population, scholarly buildings (Hall, Market, Academy, Citadel), wise citizens,
 * and resource prosperity.
 */
export function computeResearchRate(world: WorldState, kingdom: Kingdom): number {
  if (kingdom.population <= 0) return 0;

  let rate = 0.55 + Math.min(2.2, kingdom.population * 0.14);

  let halls = 0;
  let markets = 0;
  let academies = 0;
  let citadels = 0;
  for (let i = 0; i < world.buildings.length; i++) {
    const b = world.buildings[i];
    if (b.kingdomId !== kingdom.id) continue;
    if (b.kind === 'hall') halls++;
    else if (b.kind === 'market') markets++;
    else if (b.kind === 'academy') academies++;
    else if (b.kind === 'citadel') citadels++;
  }

  rate += halls * 0.85;
  rate += markets * 0.55;
  rate += academies * 3.4;
  rate += citadels * 1.8;

  // Wise units, kings, and genius_mind gene carriers accelerate kingdom research!
  for (let i = 0; i < world.units.length; i++) {
    const u = world.units[i];
    if (u.koTimer > 0 || u.kingdomId !== kingdom.id) continue;
    if (u.traits.includes('wise')) rate += 0.45;
    if (u.role === 'king') rate += 0.3;
    if (u.genes && u.genes.length > 0) {
      const gMods = computeGenomeModifiers(u.genes);
      if (gMods.researchMult > 1) {
        rate += (gMods.researchMult - 1) * 0.9;
      }
    }
  }

  // Abundant stockpiles give a prosperity research boost
  if (kingdom.food >= 20 && kingdom.wood >= 15) rate *= 1.15;
  if (kingdom.gold >= 15 && kingdom.stone >= 12) rate *= 1.15;

  // Race flavor: Elves & Dwarves have slight scholarly/engineering edge
  if (kingdom.race === 'elves' || kingdom.race === 'dwarves') {
    rate *= 1.08;
  }

  return Number(rate.toFixed(2));
}

function chooseNextTech(world: WorldState, kingdom: Kingdom, rng: Rng): TechId | null {
  if (kingdom.priorityTech) {
    const avail = evaluateTechAvailability(world, kingdom, kingdom.priorityTech);
    if (avail.canResearch) return kingdom.priorityTech;
  }

  const candidates: Array<{ def: TechDefinition; score: number }> = [];
  for (let i = 0; i < TECH_TREE.length; i++) {
    const def = TECH_TREE[i];
    const avail = evaluateTechAvailability(world, kingdom, def.id);
    if (!avail.canResearch) continue;

    // Prefer lower-era foundation techs first, then race affinities
    let score = (5 - def.era) * 20 + rng() * 6;
    if (kingdom.race === 'dwarves' && (def.id === 'masonry' || def.id === 'iron_smithing' || def.id === 'mithril_forging')) {
      score += 12;
    } else if (kingdom.race === 'humans' && (def.id === 'agriculture' || def.id === 'trade_guilds' || def.id === 'grand_architecture')) {
      score += 10;
    } else if (kingdom.race === 'elves' && (def.id === 'husbandry' || def.id === 'navigation' || def.id === 'grand_granaries')) {
      score += 10;
    } else if (kingdom.race === 'orcs' && (def.id === 'bronze_working' || def.id === 'iron_smithing' || def.id === 'naval_warfare')) {
      score += 14;
    }

    candidates.push({ def, score });
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.score - a.score);
  return candidates[0].def.id;
}

/**
 * Equips existing military units & king with at least the kingdom's newly unlocked epoch baseline gear!
 */
export function upgradeKingdomUnitsForTech(
  world: WorldState,
  kingdom: Kingdom,
  targetTier: number,
  hooks?: TechHooks
): void {
  if (targetTier <= 0) return;
  for (let i = 0; i < world.units.length; i++) {
    const u = world.units[i];
    if (u.koTimer > 0 || u.kingdomId !== kingdom.id) continue;
    if (u.role !== 'soldier' && u.role !== 'archer' && u.role !== 'king') continue;
    let upgraded = false;
    if ((u.weaponTier ?? 0) < targetTier) {
      const diff = targetTier - (u.weaponTier ?? 0);
      u.weaponTier = targetTier;
      u.damage += diff * 6;
      upgraded = true;
    }
    if ((u.armorTier ?? 0) < targetTier) {
      const diff = targetTier - (u.armorTier ?? 0);
      u.armorTier = targetTier;
      u.maxHp += diff * 22;
      u.hp = Math.min(u.maxHp, u.hp + diff * 22);
      upgraded = true;
    }
    if (upgraded) {
      hooks?.emitParticle?.(u.x, u.y - 0.4, 0, -4.5, '#fde047', 2.0, 0.5);
    }
  }
}

export function completeActiveTech(
  world: WorldState,
  kingdom: Kingdom,
  techId: TechId,
  hooks?: TechHooks
): boolean {
  if (!kingdom.researchedTechs) initKingdomTech(kingdom);
  if (kingdom.researchedTechs!.includes(techId)) return false;

  const def = TECH_MAP[techId];
  kingdom.researchedTechs!.push(techId);
  kingdom.activeTech = null;
  kingdom.researchProgress = 0;
  if (kingdom.priorityTech === techId) {
    kingdom.priorityTech = null;
  }

  const prevEra = kingdom.era ?? 1;
  const nextEra = computeKingdomEra(kingdom.researchedTechs!);
  const eraUpgraded = nextEra > prevEra;
  kingdom.era = nextEra;

  // Apply gear tier upgrades immediately when warfare techs finish!
  if (def.unlocksMaxGearTier && def.unlocksMaxGearTier > 0) {
    upgradeKingdomUnitsForTech(world, kingdom, def.unlocksMaxGearTier, hooks);
  }

  // Upgrade building maxHP when Fortification or Grand Architecture unlocks!
  if (techId === 'fortification' || techId === 'grand_architecture') {
    for (let i = 0; i < world.buildings.length; i++) {
      const b = world.buildings[i];
      if (b.kingdomId !== kingdom.id) continue;
      b.maxHp += techId === 'grand_architecture' ? 60 : 35;
      b.hp = Math.min(b.maxHp, b.hp + 45);
    }
  }

  // Celebration particles around capital
  for (let p = 0; p < (eraUpgraded ? 12 : 6); p++) {
    const ang = (p / (eraUpgraded ? 12 : 6)) * Math.PI * 2;
    hooks?.emitParticle?.(
      kingdom.capitalX + 0.5,
      kingdom.capitalY + 0.3,
      Math.cos(ang) * 5.5,
      -4.5 - Math.abs(Math.sin(ang)) * 3.5,
      eraUpgraded ? '#fde047' : '#38bdf8',
      2.2,
      0.7
    );
  }

  hooks?.onTechCompleted?.(kingdom, def, eraUpgraded);
  return true;
}

/**
 * Advances a kingdom's technology research loop each simulation tick.
 */
export function stepKingdomResearch(
  world: WorldState,
  kingdom: Kingdom,
  dt: number,
  rng: Rng,
  hooks?: TechHooks
): void {
  if (kingdom.population <= 0) return;
  if (!kingdom.researchedTechs) initKingdomTech(kingdom);

  const rate = computeResearchRate(world, kingdom);
  kingdom.researchRate = rate;

  // Select a new tech if idle (or switch if player explicitly set a valid priorityTech!)
  if (!kingdom.activeTech) {
    kingdom.activeTech = chooseNextTech(world, kingdom, rng);
    kingdom.researchProgress = 0;
  } else if (
    kingdom.priorityTech &&
    kingdom.priorityTech !== kingdom.activeTech &&
    evaluateTechAvailability(world, kingdom, kingdom.priorityTech).canResearch
  ) {
    kingdom.activeTech = kingdom.priorityTech;
    kingdom.researchProgress = 0;
  }

  if (!kingdom.activeTech) return;

  const def = TECH_MAP[kingdom.activeTech];
  if (!def) {
    kingdom.activeTech = null;
    return;
  }

  kingdom.researchProgress = (kingdom.researchProgress ?? 0) + rate * dt;
  if (kingdom.researchProgress >= def.cost) {
    completeActiveTech(world, kingdom, def.id, hooks);
  }
}

/**
 * God Power / Tech Tree Action ("Oświecenie"):
 * Pours divine inspiration into a kingdom, granting immediate research progress
 * (and picking a next tech automatically if none was active).
 */
export function enlightenKingdom(
  world: WorldState,
  kingdom: Kingdom,
  bonusPoints: number,
  rng: Rng,
  hooks?: TechHooks
): { completedTech: TechDefinition | null; activeTech: TechId | null } {
  if (!kingdom.researchedTechs) initKingdomTech(kingdom);

  // If no tech is active, pick an available one — or if blocked only by missing resources, grant a small spark of materials!
  if (!kingdom.activeTech) {
    kingdom.activeTech = chooseNextTech(world, kingdom, rng);
    if (!kingdom.activeTech) {
      // Find first unresearched tech whose prereqs are met and nudge resource pool so divine inspiration can unlock it
      const nextByPrereq = TECH_TREE.find(
        (t) =>
          !kingdom.researchedTechs!.includes(t.id) &&
          t.prereqs.every((p) => kingdom.researchedTechs!.includes(p)) &&
          (!t.requiresCoast || kingdomHasCoastalAccess(world, kingdom))
      );
      if (nextByPrereq) {
        if (nextByPrereq.requiredResources?.wood) {
          kingdom.wood = Math.max(kingdom.wood, nextByPrereq.requiredResources.wood);
        }
        if (nextByPrereq.requiredResources?.food) {
          kingdom.food = Math.max(kingdom.food, nextByPrereq.requiredResources.food);
        }
        if (nextByPrereq.requiredResources?.stone) {
          kingdom.stone = Math.max(kingdom.stone, nextByPrereq.requiredResources.stone);
        }
        if (nextByPrereq.requiredResources?.gold) {
          kingdom.gold = Math.max(kingdom.gold, nextByPrereq.requiredResources.gold);
        }
        kingdom.activeTech = nextByPrereq.id;
      }
    }
  }

  if (!kingdom.activeTech) {
    return { completedTech: null, activeTech: null };
  }

  const targetId = kingdom.activeTech;
  const def = TECH_MAP[targetId];
  kingdom.researchProgress = (kingdom.researchProgress ?? 0) + bonusPoints;

  if (kingdom.researchProgress >= def.cost) {
    completeActiveTech(world, kingdom, targetId, hooks);
    kingdom.activeTech = chooseNextTech(world, kingdom, rng);
    kingdom.researchProgress = 0;
    return { completedTech: def, activeTech: kingdom.activeTech ?? null };
  }

  return { completedTech: null, activeTech: targetId };
}

export function setKingdomPriorityTech(
  world: WorldState,
  kingdom: Kingdom,
  techId: TechId
): boolean {
  if (!kingdom.researchedTechs) initKingdomTech(kingdom);
  if (kingdom.researchedTechs!.includes(techId)) return false;
  kingdom.priorityTech = techId;
  if (evaluateTechAvailability(world, kingdom, techId).canResearch) {
    if (kingdom.activeTech !== techId) {
      kingdom.activeTech = techId;
      kingdom.researchProgress = 0;
    }
  }
  return true;
}
