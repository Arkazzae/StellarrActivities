import {
  type BiomeType,
  type Building,
  type BuildingKind,
  type CreatureKind,
  type HudSnapshot,
  type Kingdom,
  type PowerId,
  type RaceType,
  type TraitId,
  type Unit,
  type WorldEventLog,
  type WorldState,
} from './types.ts';
import {
  createRng,
  isWalkableLand,
  isWaterTile,
  recomputeWaterDepthArea,
  type Rng,
} from './worldGen.ts';
import {
  canGrowBushAt,
  canPlantWoodyAt,
  stepEcosystemTiles,
  stepWildlifeEcosystem,
} from './ecosystem.ts';
import {
  stepKingdomEconomy,
} from './economy.ts';
import {
  getWeatherProfile,
  stepGlobalWeather,
} from './weather.ts';
import {
  findAdjacentWater,
  spawnShipFromPort,
  stepMaritimeFleet,
} from './maritime.ts';
import {
  ROAD_COBBLE,
  connectKingdomRoadNetwork,
  setRoadTile,
} from './roads.ts';
import {
  EPOCHS,
  TECH_MAP,
  enlightenKingdom,
  initKingdomTech,
  kingdomHasCoastalAccess,
  kingdomHasOreAccess,
  stepKingdomResearch,
} from './tech.ts';
import {
  feedAndHealUnit,
  initCitizenNeeds,
  inspireUnit,
  isLivestockKind,
  pickPastureLivestockKind,
  stepPastureHusbandry,
} from './society.ts';
import { stepAllUnitsAiAndNavigation } from './ai.ts';
import { ensureNavRegions } from './pathfinding.ts';
import { claimCityTerritory, stepDynamicBorders } from './borders.ts';
import {
  declareWar,
  ensureDiplomacyContainers,
  findColonySite,
  formOrJoinAlliance,
  foundNewCity,
  getKingdomAlliance,
  getRelation,
  makeUniversalPeaceForKingdom,
  pickDiplomacyTrait,
  recomputeDiplomaticRelations,
  recordWarCasualty,
  registerCapitalCity,
  scoreSettlementSite,
  stepDiplomacy,
  triggerCityRebellion,
  type DiplomacyHooks,
} from './diplomacy.ts';
import { stepTradeCaravans } from './trade.ts';
import { computeHousingCapacity } from './economy.ts';
import {
  CHILD_ADULT_AGE,
  buildUnitFamilyTreeSnapshot,
  buildUnitFriendsSnapshot,
  computeGenomeModifiers,
  generateFamilyName,
  generateStarterGenome,
  getBaseLifespan,
  markUnitLineageDeath,
  pickFirstNameForRace,
  pickUnitSex,
  registerUnitLineage,
  seedStarterVillageRelationships,
  stepKingdomFamiliesAndReproduction,
  wireChildLineageAndGenes,
} from './genetics.ts';

export interface SoundCue {
  kind:
    | 'brush'
    | 'splash'
    | 'spawn'
    | 'bless'
    | 'lightning'
    | 'explosion'
    | 'nuke'
    | 'war'
    | 'peace'
    | 'build'
    | 'hit';
  intensity?: number;
}

const KINGDOM_PALETTES: Array<{ fill: string; border: string }> = [
  { fill: 'rgba(59, 130, 246, 0.25)', border: '#60a5fa' },
  { fill: 'rgba(239, 68, 68, 0.25)', border: '#f87171' },
  { fill: 'rgba(34, 197, 94, 0.25)', border: '#4ade80' },
  { fill: 'rgba(245, 158, 11, 0.26)', border: '#fbbf24' },
  { fill: 'rgba(168, 85, 247, 0.26)', border: '#c084fc' },
  { fill: 'rgba(20, 184, 166, 0.25)', border: '#2dd4bf' },
  { fill: 'rgba(244, 63, 94, 0.25)', border: '#fb7185' },
  { fill: 'rgba(132, 204, 22, 0.25)', border: '#a3e635' },
];

const KINGDOM_PREFIXES: Record<RaceType, string[]> = {
  humans: ['Królestwo', 'Księstwo', 'Imperium', 'Korona'],
  elves: ['Gaj', 'Krąg', 'Przymierze', 'Dom'],
  dwarves: ['Twierdza', 'Kuźnia', 'Klan', 'Bastion'],
  orcs: ['Horda', 'Szczep', 'Kły', 'Wataha'],
};

const KINGDOM_ROOTS: Record<RaceType, string[]> = {
  humans: ['Valoru', 'Aurelii', 'Północy', 'Bursztynu', 'Słońca', 'Gryfa'],
  elves: ['Sylvanii', 'Liścia', 'Gwiazd', 'Szmaragdu', 'Wiatru', 'Rosy'],
  dwarves: ['Żelaza', 'Granitu', 'Młota', 'Głębin', 'Kowadła', 'Złota'],
  orcs: ['Krwi', 'Gromu', 'Popiołu', 'Kości', 'Ognia', 'Kła'],
};

const UNIT_NAMES: Record<RaceType, string[]> = {
  humans: ['Aldric', 'Marek', 'Elara', 'Borys', 'Klara', 'Roland', 'Zofia', 'Henryk'],
  elves: ['Lirael', 'Theron', 'Sylwia', 'Faelar', 'Aerin', 'Caelum', 'Nadia', 'Oryn'],
  dwarves: ['Borin', 'Thrain', 'Gimli', 'Dagna', 'Durin', 'Helga', 'Krag', 'Orin'],
  orcs: ['Grom', 'Ugluk', 'Azog', 'Shara', 'Korg', 'Draka', 'Morg', 'Zug'],
};

const MONSTER_NAMES: Record<Exclude<CreatureKind, RaceType>, string> = {
  sheep: 'Owca',
  cow: 'Krowa',
  pig: 'Świnia',
  wolf: 'Wilk',
  bear: 'Niedźwiedź',
  dragon: 'Smok Ognisty',
  demon: 'Demon Otchłani',
  skeleton: 'Szkielet',
  zombie: 'Zombie',
};

export function isSentientRace(kind: CreatureKind): kind is RaceType {
  return kind === 'humans' || kind === 'elves' || kind === 'dwarves' || kind === 'orcs';
}

export function spawnParticle(
  world: WorldState,
  x: number,
  y: number,
  vx: number,
  vy: number,
  color: string,
  size: number,
  maxLife: number,
  z = 0,
  vz = 0,
  gravity = 0
): void {
  const pool = world.particles;
  const p = pool[world.particleCursor];
  world.particleCursor = (world.particleCursor + 1) % pool.length;
  p.active = true;
  p.x = x;
  p.y = y;
  p.vx = vx;
  p.vy = vy;
  p.z = z;
  p.vz = vz;
  p.size = size;
  p.color = color;
  p.life = maxLife;
  p.maxLife = maxLife;
  p.gravity = gravity;
}

export function pushWorldEvent(
  world: WorldState,
  text: string,
  kind: WorldEventLog['kind']
): void {
  world.events.unshift({
    id: world.nextId++,
    year: world.year,
    text,
    kind,
  });
  if (world.events.length > 24) {
    world.events.length = 24;
  }
}

export function claimTerritory(
  world: WorldState,
  kingdomId: number,
  cx: number,
  cy: number,
  radius: number,
  cityId = 0
): void {
  let resolvedCityId = cityId;
  if (!resolvedCityId && world.cities && world.cities.length > 0) {
    let bestD = Infinity;
    for (const c of world.cities) {
      if (c.kingdomId !== kingdomId) continue;
      const d = Math.hypot(c.tx - cx, c.ty - cy);
      if (d < bestD) {
        bestD = d;
        resolvedCityId = c.id;
      }
    }
  }
  claimCityTerritory(world, kingdomId, resolvedCityId, cx, cy, radius);
}

export function createKingdom(
  world: WorldState,
  race: RaceType,
  tx: number,
  ty: number,
  rng: Rng,
  options?: { fromScratch?: boolean }
): Kingdom {
  const fromScratch = Boolean(options?.fromScratch);
  const id = world.nextId++;
  const pal = KINGDOM_PALETTES[world.kingdoms.length % KINGDOM_PALETTES.length];
  const prefixes = KINGDOM_PREFIXES[race];
  const roots = KINGDOM_ROOTS[race];
  const name = `${prefixes[Math.floor(rng() * prefixes.length)]} ${roots[Math.floor(rng() * roots.length)]}`;

  const localDiploRng = createRng((id * 2654435761) ^ (tx * 97) ^ (ty * 31));
  const kingdom: Kingdom = {
    id,
    name,
    race,
    color: pal.fill,
    borderColor: pal.border,
    capitalX: tx,
    capitalY: ty,
    kingId: null,
    food: fromScratch ? 8 : 24,
    wood: fromScratch ? 6 : 18,
    stone: fromScratch ? 0 : 8,
    gold: fromScratch ? 0 : 6,
    population: 0,
    tileCount: 0,
    wars: [],
    foundedYear: world.year,
    bannerSeed: Math.floor(rng() * 1000),
    buildCooldown: fromScratch ? 4.5 : 2.5,
    spawnCooldown: fromScratch ? 6.0 : 4.5,
    allianceId: null,
    diplomacyTrait: pickDiplomacyTrait(race, localDiploRng),
    relations: {},
    warExhaustion: 0,
    rebellionCooldown: 16,
    colonizeCooldown: 20,
  };
  initKingdomTech(kingdom, ['gathering']);
  world.kingdoms.push(kingdom);

  // Place founding campfire
  const campTile = world.tiles[ty * world.width + tx];
  if (campTile) {
    campTile.flora = 'none';
    campTile.fire = 0;
  }
  const capitalCity = registerCapitalCity(world, kingdom, localDiploRng);
  world.buildings.push({
    id: world.nextId++,
    kind: 'campfire',
    race,
    kingdomId: id,
    cityId: capitalCity.id,
    tx,
    ty,
    hp: 120,
    maxHp: 120,
    level: 1,
    hitFlash: 0,
  });

  const initRadius = fromScratch ? 5 : 7;
  const claimed = claimCityTerritory(world, id, capitalCity.id, tx, ty, initRadius);
  capitalCity.tileCount = claimed;
  kingdom.tileCount = claimed;
  world.bordersDirty = true;
  pushWorldEvent(
    world,
    fromScratch ? `Nowa osada od podstaw: ${name}` : `Nowe królestwo: ${name}`,
    'kingdom'
  );
  return kingdom;
}

/**
 * Called when a free roaming nomad finishes their "settling thought" on fertile ground:
 * founds a humble Era I village from scratch (campfire + minimal starting supplies) and
 * rallies nearby free same-race nomads into the new settlement!
 */
export function foundNomadSettlement(
  world: WorldState,
  nomad: Unit,
  rng: Rng
): Kingdom | null {
  if (!isSentientRace(nomad.kind) || nomad.kingdomId !== 0) return null;
  const tx = Math.max(4, Math.min(world.width - 5, Math.floor(nomad.x)));
  const ty = Math.max(4, Math.min(world.height - 5, Math.floor(nomad.y)));
  const tile = world.tiles[ty * world.width + tx];
  if (!tile || !isWalkableLand(tile.type) || tile.type === 'hills' || tile.kingdomId !== 0) {
    return null;
  }

  const kingdom = createKingdom(world, nomad.kind, tx, ty, rng, { fromScratch: true });
  const capCity = (world.cities ?? []).find((c) => c.kingdomId === kingdom.id && c.isCapital);

  nomad.kingdomId = kingdom.id;
  nomad.cityId = capCity?.id;
  nomad.role = 'king';
  nomad.maxHp = Math.round(nomad.maxHp * 1.25);
  nomad.hp = nomad.maxHp;
  if (!nomad.traits.includes('wise')) nomad.traits.push('wise');
  nomad.settleTimer = undefined;
  nomad.settleThoughtTimer = undefined;
  nomad.interactionKind = null;
  nomad.interactionTimer = 0;
  nomad.activityLabel = `Założył osadę ${kingdom.name}!`;
  kingdom.kingId = nomad.id;

  // Recruit nearby free same-race nomads within 15 tiles into the founding village!
  let joined = 1;
  for (const other of world.units) {
    if (other.id === nomad.id || other.koTimer > 0) continue;
    if (other.kingdomId !== 0 || other.kind !== nomad.kind) continue;
    if (Math.hypot(other.x - nomad.x, other.y - nomad.y) <= 15) {
      other.kingdomId = kingdom.id;
      other.cityId = capCity?.id;
      other.role = 'villager';
      other.settleTimer = undefined;
      other.settleThoughtTimer = undefined;
      other.interactionKind = null;
      other.interactionTimer = 0;
      other.targetX = tx + 0.5 + (rng() - 0.5) * 3;
      other.targetY = ty + 0.5 + (rng() - 0.5) * 3;
      other.activityLabel = `Dołącza do ${kingdom.name}`;
      joined++;
    }
  }
  kingdom.population = joined;
  if (capCity) capCity.population = joined;

  for (let p = 0; p < 12; p++) {
    const a = (Math.PI * 2 * p) / 12;
    spawnParticle(
      world,
      tx + 0.5,
      ty + 0.5,
      Math.cos(a) * 8,
      Math.sin(a) * 8 - 3,
      '#fde047',
      2.1,
      0.6
    );
  }
  return kingdom;
}

export function spawnUnit(
  world: WorldState,
  kind: CreatureKind,
  x: number,
  y: number,
  rng: Rng,
  preferredKingdomId?: number
): Unit | null {
  const tx = Math.max(1, Math.min(world.width - 2, Math.floor(x)));
  const ty = Math.max(1, Math.min(world.height - 2, Math.floor(y)));
  const tile = world.tiles[ty * world.width + tx];

  if (kind !== 'dragon' && (isWaterTile(tile.type) || tile.type === 'lava' || tile.type === 'mountain' || tile.type === 'snow_peak')) {
    return null;
  }

  let kingdomId = 0;
  let role: Unit['role'] = 'wild';
  let name = '';
  let maxHp = 80;
  let damage = 8;
  let speed = 5.5;
  const traits: TraitId[] = [];

  let settleTimer: number | undefined;

  if (isSentientRace(kind)) {
    // Check if explicitly assigned, inside own race's territory, or right beside an existing same-race city
    if (preferredKingdomId) {
      kingdomId = preferredKingdomId;
    } else if (tile.kingdomId !== 0) {
      const k = world.kingdoms.find((kg) => kg.id === tile.kingdomId && kg.race === kind);
      if (k) kingdomId = k.id;
    }

    if (kingdomId === 0) {
      // Join an existing same-race city only if spawned right next to it (<= 10 tiles)
      let nearest: Kingdom | null = null;
      let bestDist = 10.5;
      for (const c of world.cities ?? []) {
        if (c.race !== kind) continue;
        const d = Math.hypot(c.tx - tx, c.ty - ty);
        if (d < bestDist) {
          const k = world.kingdoms.find((kg) => kg.id === c.kingdomId);
          if (k) {
            bestDist = d;
            nearest = k;
          }
        }
      }
      if (nearest) {
        kingdomId = nearest.id;
      } else {
        // Spawn as a FREE NOMAD — does NOT instantly build a village!
        // Must wander, evaluate terrain, get the settling thought, and found from scratch!
        kingdomId = 0;
        settleTimer = 6.5 + rng() * 11.5;
      }
    }

    const names = UNIT_NAMES[kind];
    name = names[Math.floor(rng() * names.length)];

    if (kind === 'humans') {
      maxHp = 100;
      damage = 11;
      speed = 5.8;
    } else if (kind === 'elves') {
      maxHp = 88;
      damage = 12;
      speed = 6.9;
    } else if (kind === 'dwarves') {
      maxHp = 135;
      damage = 14;
      speed = 4.9;
    } else {
      // orcs
      maxHp = 125;
      damage = 16;
      speed = 6.0;
    }

    const kingdom = kingdomId ? world.kingdoms.find((k) => k.id === kingdomId) : undefined;
    if (kingdom && kingdom.kingId === null) {
      role = 'king';
      maxHp = Math.round(maxHp * 1.45);
      damage = Math.round(damage * 1.3);
      traits.push('wise');
    } else if (!kingdom) {
      role = 'villager';
    } else {
      const roll = rng();
      if (kind === 'elves' && roll < 0.22) {
        role = 'archer';
      } else if (roll < 0.18) {
        role = 'soldier';
        maxHp = Math.round(maxHp * 1.2);
        damage = Math.round(damage * 1.25);
      } else {
        role = 'villager';
      }
    }

    const traitRoll = rng();
    if (traitRoll < 0.14) {
      traits.push('strong');
      damage = Math.round(damage * 1.3);
    } else if (traitRoll < 0.25) {
      traits.push('swift');
      speed *= 1.28;
    } else if (traitRoll < 0.32) {
      traits.push('giant');
      maxHp = Math.round(maxHp * 1.45);
    }
  } else {
    name = MONSTER_NAMES[kind];
    if (kind === 'sheep') {
      role = 'wild';
      maxHp = 45;
      damage = 2;
      speed = 4.2;
    } else if (kind === 'cow') {
      role = 'wild';
      maxHp = 75;
      damage = 4;
      speed = 3.5;
    } else if (kind === 'pig') {
      role = 'wild';
      maxHp = 55;
      damage = 3;
      speed = 4.5;
    } else if (kind === 'wolf') {
      role = 'wild';
      maxHp = 75;
      damage = 14;
      speed = 7.4;
    } else if (kind === 'bear') {
      role = 'wild';
      maxHp = 160;
      damage = 22;
      speed = 5.4;
    } else if (kind === 'dragon') {
      role = 'monster';
      maxHp = 650;
      damage = 38;
      speed = 11.5;
      traits.push('fireproof', 'giant');
    } else if (kind === 'demon') {
      role = 'monster';
      maxHp = 210;
      damage = 26;
      speed = 6.2;
      traits.push('fireproof', 'strong');
    } else if (kind === 'skeleton') {
      role = 'monster';
      maxHp = 85;
      damage = 15;
      speed = 5.6;
    } else if (kind === 'zombie') {
      role = 'monster';
      maxHp = 110;
      damage = 16;
      speed = 4.5;
    }
  }

  const sex = isSentientRace(kind) ? pickUnitSex(rng) : undefined;
  const familyName = isSentientRace(kind) ? generateFamilyName(kind, rng) : undefined;
  const genes = isSentientRace(kind) ? generateStarterGenome(kind, rng) : undefined;
  const gMods = genes ? computeGenomeModifiers(genes) : null;

  if (isSentientRace(kind) && sex) {
    name = pickFirstNameForRace(kind, sex, rng);
  }
  if (gMods) {
    maxHp = Math.max(35, Math.round(maxHp * gMods.hpMult));
    damage = Math.max(4, Math.round(damage * gMods.dmgMult));
    speed = Number((speed * gMods.speedMult).toFixed(2));
  }
  const maxAge = isSentientRace(kind)
    ? Math.max(40, getBaseLifespan(kind) + (gMods?.lifespanBonus ?? 0))
    : undefined;

  const unit: Unit = {
    id: world.nextId++,
    name,
    kind,
    role,
    kingdomId,
    x: tx + 0.5 + (rng() - 0.5) * 0.4,
    y: ty + 0.5 + (rng() - 0.5) * 0.4,
    vx: 0,
    vy: 0,
    hp: maxHp,
    maxHp,
    damage,
    speed,
    age: 16 + Math.floor(rng() * 14),
    kills: 0,
    traits,
    facing: rng() < 0.5 ? -1 : 1,
    walkPhase: rng() * Math.PI * 2,
    attackCooldown: 0,
    hitFlash: 0,
    koTimer: 0,
    targetX: tx + 0.5,
    targetY: ty + 0.5,
    aiTimer: rng() * 1.2,
    favorite: false,
    onBoat: false,
    boatId: null,
    boardingBoatId: null,
    altitude: kind === 'dragon' ? 9 : 0,
    breathTimer: 1.5,
    carryType: null,
    carryAmount: 0,
    gatherTx: -1,
    gatherTy: -1,
    workTimer: 0,
    weaponTier: 0,
    armorTier: 0,
    pastureId: null,
    settleTimer,
    activityLabel: kingdomId === 0 && isSentientRace(kind) ? 'Wędruje szukając ziemi' : undefined,
    sex,
    familyName,
    generation: isSentientRace(kind) ? 1 : undefined,
    childrenIds: isSentientRace(kind) ? [] : undefined,
    friendIds: isSentientRace(kind) ? [] : undefined,
    relationships: isSentientRace(kind) ? {} : undefined,
    reproCooldown: isSentientRace(kind) ? 6 + rng() * 10 : undefined,
    genes,
    maxAge,
  };

  if (isSentientRace(kind)) {
    initCitizenNeeds(unit, rng);
    registerUnitLineage(world, unit);
  } else if (isLivestockKind(kind) && preferredKingdomId) {
    unit.kingdomId = preferredKingdomId;
  }

  world.units.push(unit);
  if (role === 'king' && kingdomId !== 0) {
    const kingdom = world.kingdoms.find((k) => k.id === kingdomId);
    if (kingdom) kingdom.kingId = unit.id;
  }

  for (let i = 0; i < 6; i++) {
    const a = (Math.PI * 2 * i) / 6;
    spawnParticle(
      world,
      unit.x,
      unit.y,
      Math.cos(a) * 5,
      Math.sin(a) * 5,
      '#fff6d6',
      2,
      0.4
    );
  }
  return unit;
}

export function spawnChildUnit(
  world: WorldState,
  mother: Unit,
  father: Unit,
  x: number,
  y: number,
  rng: Rng
): Unit | null {
  if (!isSentientRace(mother.kind)) return null;
  const child = spawnUnit(world, mother.kind, x, y, rng, mother.kingdomId);
  if (!child) return null;
  // Reset race baseline before applying inherited genome so starter genes don't double-stack
  const race = mother.kind;
  child.maxHp = race === 'humans' ? 100 : race === 'elves' ? 88 : race === 'dwarves' ? 135 : 125;
  child.damage = race === 'humans' ? 11 : race === 'elves' ? 12 : race === 'dwarves' ? 14 : 16;
  child.speed = race === 'humans' ? 5.8 : race === 'elves' ? 6.9 : race === 'dwarves' ? 4.9 : 6.0;
  child.cityId = mother.cityId ?? father.cityId;
  wireChildLineageAndGenes(world, child, mother, father, rng);
  return child;
}

export const STARTER_RACES: readonly RaceType[] = ['humans', 'elves', 'dwarves', 'orcs'];

/**
 * Found a starter village for each chosen race and, with wildlife on, scatter
 * grazing sheep. Races keep the classic order, so the full set seeds exactly
 * the world it always has.
 */
export function seedStarterCivilizations(
  world: WorldState,
  chosen: readonly RaceType[] = STARTER_RACES,
  wildlife = true
): void {
  const rng = createRng(world.seed + 5555);
  const races = STARTER_RACES.filter((race) => chosen.includes(race));
  world.wildlife = wildlife;
  const chosenCenters: Array<{ x: number; y: number }> = [];
  const minSep = Math.max(20, Math.min(46, Math.floor(Math.min(world.width, world.height) * 0.28)));

  for (const race of races) {
    let foundX = -1;
    let foundY = -1;
    let bestScore = -Infinity;

    // Sample candidate regions dynamically across the entire procedural world (zero hardcoded template spots!)
    for (let attempt = 0; attempt < 220; attempt++) {
      const cx = 8 + Math.floor(rng() * (world.width - 16));
      const cy = 8 + Math.floor(rng() * (world.height - 16));

      let tooClose = false;
      const reqSep = attempt < 150 ? minSep : Math.floor(minSep * 0.65);
      for (const prev of chosenCenters) {
        if (Math.hypot(prev.x - cx, prev.y - cy) < reqSep) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;

      const sc = scoreSettlementSite(world, cx, cy, race);
      if (sc > bestScore) {
        bestScore = sc;
        foundX = cx;
        foundY = cy;
      }
    }

    // Fallback scan if a tiny test world had scarce land
    if (foundX === -1) {
      for (let ty = 6; ty < world.height - 6 && foundX === -1; ty += 3) {
        for (let tx = 6; tx < world.width - 6 && foundX === -1; tx += 3) {
          const t = world.tiles[ty * world.width + tx];
          if (t.type === 'grass' && t.flora !== 'volcano') {
            if (!chosenCenters.some((p) => Math.hypot(p.x - tx, p.y - ty) < 12)) {
              foundX = tx;
              foundY = ty;
            }
          }
        }
      }
    }

    if (foundX !== -1) {
      chosenCenters.push({ x: foundX, y: foundY });
      const spot = { race };
      // Clear a cozy village plaza around the starter capital so buildings & roads breathe
      for (let cy = -2; cy <= 2; cy++) {
        for (let cx = -2; cx <= 2; cx++) {
          if (cx * cx + cy * cy > 6) continue;
          const pt = world.tiles[(foundY + cy) * world.width + (foundX + cx)];
          if (pt && pt.flora !== 'volcano' && pt.flora !== 'gold_ore' && pt.flora !== 'stone_ore') {
            pt.flora = 'none';
          }
        }
      }
      const k = createKingdom(world, spot.race, foundX, foundY, rng);
      // Give starter kingdoms distinct early-epoch foundations so players immediately see Stone & Bronze eras evolving!
      if (spot.race === 'humans') {
        initKingdomTech(k, ['gathering', 'agriculture', 'masonry']);
      } else if (spot.race === 'elves') {
        initKingdomTech(k, ['gathering', 'agriculture', 'husbandry']);
      } else if (spot.race === 'dwarves') {
        initKingdomTech(k, ['gathering', 'masonry']);
      } else {
        initKingdomTech(k, ['gathering', 'bronze_working']);
      }
      // Pre-build 2 starter cottages & hall/tent so world looks instantly rich like WorldBox!
      const offsets = [
        { dx: 2, dy: 0, kind: (k.era && k.era >= 2 ? 'house' : 'tent') as BuildingKind },
        { dx: -2, dy: 1, kind: 'tent' as BuildingKind },
        { dx: 0, dy: 2, kind: 'hall' as BuildingKind },
      ];
      for (const off of offsets) {
        const bx = foundX + off.dx;
        const by = foundY + off.dy;
        const bt = world.tiles[by * world.width + bx];
        if (bt && isWalkableLand(bt.type) && bt.type !== 'hills') {
          bt.flora = 'none';
          world.buildings.push({
            id: world.nextId++,
            kind: off.kind,
            race: spot.race,
            kingdomId: k.id,
            tx: bx,
            ty: by,
            hp: 150,
            maxHp: 150,
            level: off.kind === 'hall' ? 2 : 1,
            hitFlash: 0,
          });
        }
      }
      // Paint a small farm patch beside village + place a Windmill & starter coastal Shipyard (Port)
      for (let fy = -1; fy <= 1; fy++) {
        for (let fx = 3; fx <= 4; fx++) {
          const ft = world.tiles[(foundY + fy) * world.width + (foundX + fx)];
          if (ft && ft.type === 'grass') {
            ft.flora = 'farm';
          }
        }
      }
      const wmTile = world.tiles[foundY * world.width + (foundX + 5)];
      if (wmTile && isWalkableLand(wmTile.type) && wmTile.type !== 'hills') {
        wmTile.flora = 'none';
        world.buildings.push({
          id: world.nextId++,
          kind: 'windmill',
          race: spot.race,
          kingdomId: k.id,
          tx: foundX + 5,
          ty: foundY,
          hp: 160,
          maxHp: 160,
          level: 1,
          hitFlash: 0,
        });
      }
      // Find closest coastal tile within 16 tiles to place a starter Shipyard & launch a boat!
      let portPlaced = false;
      for (let r = 3; r <= 16 && !portPlaced; r++) {
        for (let dy = -r; dy <= r && !portPlaced; dy++) {
          for (let dx = -r; dx <= r && !portPlaced; dx++) {
            if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
            const px = foundX + dx;
            const py = foundY + dy;
            if (px < 4 || px >= world.width - 4 || py < 4 || py >= world.height - 4) continue;
            const pt = world.tiles[py * world.width + px];
            if (!pt || !isWalkableLand(pt.type) || pt.type === 'hills') continue;
            if (world.buildings.some((b) => Math.hypot(b.tx - px, b.ty - py) < 2.5)) continue;
            if (findAdjacentWater(world, px, py, 1)) {
              pt.flora = 'none';
              const portBld: Building = {
                id: world.nextId++,
                kind: 'port',
                race: spot.race,
                kingdomId: k.id,
                tx: px,
                ty: py,
                hp: 140,
                maxHp: 140,
                level: 1,
                hitFlash: 0,
              };
              world.buildings.push(portBld);
              claimTerritory(world, k.id, px, py, 5);
              spawnShipFromPort(world, k, portBld, 'fishing');
              portPlaced = true;
            }
          }
        }
      }
      // Place a starter fenced Pasture (Zagroda) with 2 domesticated livestock nearby!
      let starterPasture: Building | null = null;
      const penSpots = [
        { dx: -3, dy: -2 },
        { dx: -4, dy: 0 },
        { dx: 1, dy: -3 },
        { dx: -2, dy: 4 },
      ];
      for (const ps of penSpots) {
        const px = foundX + ps.dx;
        const py = foundY + ps.dy;
        if (px < 4 || px >= world.width - 4 || py < 4 || py >= world.height - 4) continue;
        const pt = world.tiles[py * world.width + px];
        if (!pt || pt.type !== 'grass' || pt.flora === 'farm' || pt.flora === 'volcano') continue;
        if (world.buildings.some((b) => Math.hypot(b.tx - px, b.ty - py) < 2.1)) continue;
        pt.flora = 'none';
        starterPasture = {
          id: world.nextId++,
          kind: 'pasture',
          race: spot.race,
          kingdomId: k.id,
          tx: px,
          ty: py,
          hp: 150,
          maxHp: 150,
          level: 1,
          hitFlash: 0,
        };
        world.buildings.push(starterPasture);
        for (let a = 0; a < 2; a++) {
          const animalKind = pickPastureLivestockKind(spot.race, rng);
          const animal = spawnUnit(
            world,
            animalKind,
            px + (rng() - 0.5) * 1.1,
            py + (rng() - 0.5) * 1.1,
            rng,
            k.id
          );
          if (animal) {
            animal.pastureId = starterPasture.id;
            animal.kingdomId = k.id;
          }
        }
        break;
      }

      // Connect all starter village buildings (hall, houses, windmill, pasture, shipyard) with smart roads!
      connectKingdomRoadNetwork(world, k);

      for (let i = 0; i < 6; i++) {
        spawnUnit(world, spot.race, foundX + (rng() - 0.5) * 4, foundY + (rng() - 0.5) * 4, rng, k.id);
      }
      seedStarterVillageRelationships(world, k.id, rng);
    }
  }

  // Add a few sheep grazing across grasslands
  if (!wildlife) return;
  for (let i = 0; i < 12; i++) {
    const sx = 12 + Math.floor(rng() * (world.width - 24));
    const sy = 12 + Math.floor(rng() * (world.height - 24));
    if (world.tiles[sy * world.width + sx].type === 'grass') {
      spawnUnit(world, 'sheep', sx, sy, rng);
    }
  }
}

export function triggerExplosion(
  world: WorldState,
  cx: number,
  cy: number,
  radius: number,
  power: 'grenade' | 'tnt' | 'meteor' | 'nuke' | 'tsar',
  rng: Rng,
  onSound?: (cue: SoundCue) => void
): void {
  world.totalExplosions += 1;
  const r2 = radius * radius;
  const x0 = Math.max(0, Math.floor(cx - radius - 2));
  const y0 = Math.max(0, Math.floor(cy - radius - 2));
  const x1 = Math.min(world.width - 1, Math.ceil(cx + radius + 2));
  const y1 = Math.min(world.height - 1, Math.ceil(cy + radius + 2));

  const chainTnt: Array<{ x: number; y: number }> = [];

  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const d2 = dx * dx + dy * dy;
      if (d2 > r2) continue;

      const distNorm = Math.sqrt(d2) / Math.max(1, radius);
      const tile = world.tiles[y * world.width + x];

      if (tile.flora === 'tnt' && (x !== Math.floor(cx) || y !== Math.floor(cy))) {
        tile.flora = 'none';
        chainTnt.push({ x, y });
      } else {
        tile.flora = 'none';
      }

      if (power === 'tsar' || (power === 'nuke' && distNorm < 0.58)) {
        tile.type = distNorm < 0.45 ? 'shallow_water' : 'scorched';
        tile.biome = 'none';
        tile.kingdomId = 0;
        tile.fire = distNorm >= 0.45 ? 5 + rng() * 5 : 0;
      } else if (power === 'meteor' || power === 'nuke') {
        if (!isWaterTile(tile.type)) {
          tile.type = distNorm < 0.32 ? 'lava' : 'scorched';
          tile.biome = 'none';
          tile.fire = 4 + rng() * 5;
          if (distNorm < 0.7) tile.kingdomId = 0;
        }
      } else {
        if (!isWaterTile(tile.type)) {
          tile.type = distNorm < 0.5 ? 'scorched' : 'soil';
          tile.fire = rng() < 0.65 ? 3 + rng() * 3 : 0;
        }
      }
    }
  }

  recomputeWaterDepthArea(world.tiles, world.width, world.height, x0, y0, x1, y1);
  world.terrainDirty = true;
  world.bordersDirty = true;

  // Damage units & knockback
  const blastDamage =
    power === 'tsar' ? 900 : power === 'nuke' ? 420 : power === 'meteor' ? 260 : 120;
  for (const u of world.units) {
    if (u.koTimer > 0) continue;
    const dx = u.x - cx;
    const dy = u.y - cy;
    const d = Math.hypot(dx, dy);
    if (d <= radius * 1.4) {
      const falloff = 1 - d / (radius * 1.5);
      damageUnit(world, u, blastDamage * falloff, dx, dy);
    }
  }

  // Destroy buildings in radius
  for (let i = world.buildings.length - 1; i >= 0; i--) {
    const b = world.buildings[i];
    const d = Math.hypot(b.tx - cx, b.ty - cy);
    if (d <= radius * 1.15) {
      b.hp -= blastDamage * (1 - d / (radius * 1.3));
      b.hitFlash = 0.2;
      if (b.hp <= 0) {
        world.buildings.splice(i, 1);
      }
    }
  }

  // Shockwave + screen flash + camera trauma + hitstop
  world.shockwaves.push({
    x: cx,
    y: cy,
    radius: 0.6,
    maxRadius: radius * (power === 'tsar' ? 2.4 : power === 'nuke' ? 2.0 : 1.5),
    color: power === 'tsar' ? '#ff6b35' : power === 'nuke' ? '#fef08a' : '#fdba74',
    alpha: 0.95,
    lineWidth: power === 'tsar' ? 5 : power === 'nuke' ? 4 : 2.5,
  });

  if (power === 'tsar' || power === 'nuke') {
    world.screenFlash = power === 'tsar' ? 0.95 : 0.72;
    world.screenFlashColor = '#fff9db';
    world.trauma = Math.min(1, world.trauma + (power === 'tsar' ? 1.0 : 0.78));
    world.hitstop = power === 'tsar' ? 0.075 : 0.055;
    onSound?.({ kind: 'nuke', intensity: power === 'tsar' ? 1.3 : 1.0 });
  } else {
    world.screenFlash = Math.max(world.screenFlash, 0.28);
    world.screenFlashColor = '#ffedd5';
    world.trauma = Math.min(1, world.trauma + (power === 'meteor' ? 0.6 : 0.35));
    world.hitstop = Math.max(world.hitstop, power === 'meteor' ? 0.04 : 0.02);
    onSound?.({ kind: 'explosion', intensity: power === 'meteor' ? 1.0 : 0.7 });
  }

  // Mushroom cloud & fire burst particles
  const burstCount = power === 'tsar' ? 95 : power === 'nuke' ? 68 : power === 'meteor' ? 42 : 24;
  for (let i = 0; i < burstCount; i++) {
    const a = rng() * Math.PI * 2;
    const spd = (0.4 + rng() * 1.2) * radius * 2.2;
    const colors =
      power === 'tsar' || power === 'nuke'
        ? ['#fff7ed', '#fde047', '#f97316', '#dc2626', '#57534e']
        : ['#fde047', '#fb923c', '#ef4444', '#44403c'];
    const c = colors[Math.floor(rng() * colors.length)];
    spawnParticle(
      world,
      cx + (rng() - 0.5) * 2,
      cy + (rng() - 0.5) * 2,
      Math.cos(a) * spd,
      Math.sin(a) * spd - (power === 'nuke' || power === 'tsar' ? 12 : 4),
      c,
      power === 'tsar' ? 4.5 : power === 'nuke' ? 3.8 : 2.6,
      0.7 + rng() * 1.3,
      1,
      power === 'nuke' || power === 'tsar' ? 14 + rng() * 14 : 6 + rng() * 6,
      12
    );
  }

  // Chain-detonate nearby TNT (capped recursion depth via remaining flora)
  for (const t of chainTnt) {
    triggerExplosion(world, t.x, t.y, 4.5, 'tnt', rng, onSound);
  }
}

export function damageUnit(
  world: WorldState,
  u: Unit,
  amount: number,
  knockX = 0,
  knockY = 0,
  attacker?: Unit
): void {
  if (u.koTimer > 0) return;
  if (u.traits.includes('immortal') && amount < 500) {
    amount *= 0.25;
  }
  const armorTier = u.armorTier ?? 0;
  const geneArmor = u.genes && u.genes.length > 0 ? computeGenomeModifiers(u.genes).armorBonus : 0;
  if ((armorTier > 0 || geneArmor !== 0) && amount < 400) {
    const totalReduction = Math.max(-0.15, Math.min(0.62, armorTier * 0.14 + geneArmor));
    amount *= 1 - totalReduction;
  }
  u.hp -= amount;
  u.hitFlash = 0.14;
  const dist = Math.hypot(knockX, knockY) || 1;
  u.vx += (knockX / dist) * 14;
  u.vy += (knockY / dist) * 14;

  for (let i = 0; i < 4; i++) {
    spawnParticle(
      world,
      u.x,
      u.y,
      (Math.random() - 0.5) * 12,
      (Math.random() - 0.5) * 12,
      u.kind === 'skeleton' ? '#e2e8f0' : u.kind === 'zombie' ? '#84cc16' : '#ef4444',
      1.8,
      0.35
    );
  }

  if (u.hp <= 0) {
    u.hp = 0;
    u.koTimer = 0.38;
    world.totalDeaths += 1;
    markUnitLineageDeath(world, u);
    if (attacker) {
      attacker.kills += 1;
      if (u.kingdomId !== 0 && attacker.kingdomId !== 0 && u.kingdomId !== attacker.kingdomId) {
        recordWarCasualty(world, u.kingdomId, attacker.kingdomId);
      }
    }
  }
}

export function applyPower(
  world: WorldState,
  power: PowerId,
  tx: number,
  ty: number,
  brushRadius: number,
  rng: Rng,
  onSound?: (cue: SoundCue) => void
): void {
  if (tx < 0 || tx >= world.width || ty < 0 || ty >= world.height) return;

  // One-shot world spawns / disasters
  if (power === 'spawn_humans') {
    if (spawnUnit(world, 'humans', tx, ty, rng)) onSound?.({ kind: 'spawn' });
    return;
  }
  if (power === 'spawn_elves') {
    if (spawnUnit(world, 'elves', tx, ty, rng)) onSound?.({ kind: 'spawn' });
    return;
  }
  if (power === 'spawn_dwarves') {
    if (spawnUnit(world, 'dwarves', tx, ty, rng)) onSound?.({ kind: 'spawn' });
    return;
  }
  if (power === 'spawn_orcs') {
    if (spawnUnit(world, 'orcs', tx, ty, rng)) onSound?.({ kind: 'spawn' });
    return;
  }
  if (power === 'spawn_sheep') {
    if (spawnUnit(world, 'sheep', tx, ty, rng)) onSound?.({ kind: 'spawn' });
    return;
  }
  if (power === 'spawn_cow') {
    if (spawnUnit(world, 'cow', tx, ty, rng)) onSound?.({ kind: 'spawn' });
    return;
  }
  if (power === 'spawn_pig') {
    if (spawnUnit(world, 'pig', tx, ty, rng)) onSound?.({ kind: 'spawn' });
    return;
  }
  if (power === 'spawn_wolf') {
    if (spawnUnit(world, 'wolf', tx, ty, rng)) onSound?.({ kind: 'spawn' });
    return;
  }
  if (power === 'spawn_bear') {
    if (spawnUnit(world, 'bear', tx, ty, rng)) onSound?.({ kind: 'spawn' });
    return;
  }
  if (power === 'spawn_dragon') {
    if (spawnUnit(world, 'dragon', tx, ty, rng)) onSound?.({ kind: 'war' });
    return;
  }
  if (power === 'spawn_demon') {
    if (spawnUnit(world, 'demon', tx, ty, rng)) onSound?.({ kind: 'spawn' });
    return;
  }
  if (power === 'spawn_skeleton') {
    if (spawnUnit(world, 'skeleton', tx, ty, rng)) onSound?.({ kind: 'spawn' });
    return;
  }
  if (power === 'spawn_zombie') {
    if (spawnUnit(world, 'zombie', tx, ty, rng)) onSound?.({ kind: 'spawn' });
    return;
  }

  if (power === 'rain_cloud' || power === 'snow_cloud' || power === 'acid_cloud') {
    world.clouds.push({
      id: world.nextId++,
      kind: power === 'rain_cloud' ? 'rain' : power === 'snow_cloud' ? 'snow' : 'acid',
      x: tx,
      y: ty,
      radius: 7 + rng() * 3,
      speed: 2.2 + rng() * 1.1,
      life: 24,
      maxLife: 24,
      dropTimer: 0,
    });
    onSound?.({ kind: 'splash' });
    return;
  }

  if (power === 'volcano') {
    const x0 = Math.max(0, tx - 2);
    const y0 = Math.max(0, ty - 2);
    const x1 = Math.min(world.width - 1, tx + 2);
    const y1 = Math.min(world.height - 1, ty + 2);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const d = Math.hypot(x - tx, y - ty);
        if (d <= 2.3) {
          const tile = world.tiles[y * world.width + x];
          tile.type = d <= 1.2 ? 'mountain' : 'hills';
          tile.biome = 'infernal';
          tile.flora = 'none';
        }
      }
    }
    world.tiles[ty * world.width + tx].flora = 'volcano';
    recomputeWaterDepthArea(world.tiles, world.width, world.height, x0, y0, x1, y1);
    world.terrainDirty = true;
    world.trauma = Math.min(1, world.trauma + 0.35);
    onSound?.({ kind: 'explosion', intensity: 0.7 });
    return;
  }

  if (power === 'lightning') {
    world.screenFlash = 0.72;
    world.screenFlashColor = '#fef9c3';
    world.trauma = Math.min(1, world.trauma + 0.55);
    world.hitstop = 0.035;
    onSound?.({ kind: 'lightning' });
    world.shockwaves.push({
      x: tx,
      y: ty,
      radius: 0.5,
      maxRadius: 8,
      color: '#fef08a',
      alpha: 0.95,
      lineWidth: 3,
    });
    for (let dy = -3; dy <= 3; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        const nx = tx + dx;
        const ny = ty + dy;
        if (nx < 0 || nx >= world.width || ny < 0 || ny >= world.height) continue;
        if (dx * dx + dy * dy > 9) continue;
        const tile = world.tiles[ny * world.width + nx];
        if (tile.flora === 'tnt') {
          tile.flora = 'none';
          triggerExplosion(world, nx, ny, 5, 'tnt', rng, onSound);
          continue;
        }
        if (!isWaterTile(tile.type)) {
          tile.type = 'scorched';
          tile.flora = 'none';
          tile.fire = 4 + rng() * 3;
        }
      }
    }
    for (const u of world.units) {
      const d = Math.hypot(u.x - tx, u.y - ty);
      if (d < 5.5) {
        damageUnit(world, u, 95, u.x - tx, u.y - ty);
        if (u.hp > 0 && rng() < 0.25 && !u.traits.includes('immortal')) {
          u.traits.push('immortal');
        }
      }
    }
    for (let i = 0; i < 24; i++) {
      spawnParticle(
        world,
        tx + (rng() - 0.5) * 1.6,
        ty - rng() * 14,
        (rng() - 0.5) * 14,
        (rng() - 0.5) * 10,
        i % 2 === 0 ? '#fef08a' : '#ffffff',
        2.6,
        0.35 + rng() * 0.2
      );
    }
    world.terrainDirty = true;
    return;
  }

  if (power === 'tornado') {
    const a = rng() * Math.PI * 2;
    world.tornados.push({
      id: world.nextId++,
      x: tx,
      y: ty,
      vx: Math.cos(a) * 6,
      vy: Math.sin(a) * 6,
      life: 16,
      angle: 0,
    });
    pushWorldEvent(world, 'Tornado uderzyło w krainę!', 'disaster');
    onSound?.({ kind: 'war' });
    return;
  }

  if (power === 'earthquake') {
    let qx = tx;
    let qy = ty;
    let angle = rng() * Math.PI * 2;
    const minX = Math.max(0, tx - 26);
    const maxX = Math.min(world.width - 1, tx + 26);
    const minY = Math.max(0, ty - 26);
    const maxY = Math.min(world.height - 1, ty + 26);
    for (let step = 0; step < 34; step++) {
      angle += (rng() - 0.5) * 0.7;
      qx += Math.cos(angle) * 1.1;
      qy += Math.sin(angle) * 1.1;
      const ix = Math.round(qx);
      const iy = Math.round(qy);
      if (ix < 1 || ix >= world.width - 1 || iy < 1 || iy >= world.height - 1) break;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const tile = world.tiles[(iy + dy) * world.width + (ix + dx)];
          tile.flora = 'none';
          if (dx === 0 && dy === 0) {
            tile.type = rng() < 0.5 ? 'mountain' : 'hills';
          } else if (!isWaterTile(tile.type)) {
            tile.type = 'soil';
          }
        }
      }
      spawnParticle(world, ix, iy, (rng() - 0.5) * 10, -8 - rng() * 8, '#a8a29e', 2.4, 0.7, 0, 5, 16);
    }
    recomputeWaterDepthArea(world.tiles, world.width, world.height, minX, minY, maxX, maxY);
    world.terrainDirty = true;
    world.trauma = Math.min(1, world.trauma + 0.75);
    pushWorldEvent(world, 'Trzęsienie ziemi rozdarło ląd!', 'disaster');
    onSound?.({ kind: 'explosion', intensity: 1.0 });
    return;
  }

  if (power === 'grenade' || power === 'meteor' || power === 'nuke' || power === 'tsar') {
    const startOffsetX = power === 'meteor' ? -24 : 0;
    const startOffsetY = power === 'meteor' ? -30 : -22;
    world.projectiles.push({
      id: world.nextId++,
      kind:
        power === 'meteor'
          ? 'meteor'
          : power === 'nuke'
          ? 'nuke_bomb'
          : power === 'tsar'
          ? 'tsar_bomb'
          : 'grenade',
      x: tx + startOffsetX,
      y: ty + startOffsetY,
      startX: tx + startOffsetX,
      startY: ty + startOffsetY,
      targetX: tx,
      targetY: ty,
      progress: 0,
      duration: power === 'grenade' ? 0.35 : power === 'meteor' ? 0.65 : 0.75,
      ownerKingdomId: 0,
      damage: 0,
      altitude: 24,
    });
    if (power === 'nuke' || power === 'tsar') {
      pushWorldEvent(
        world,
        power === 'tsar' ? 'Car Bomba spadła na świat!' : 'Bomba atomowa uderzyła w świat!',
        'disaster'
      );
    }
    onSound?.({ kind: 'brush' });
    return;
  }

  if (
    power === 'spite' ||
    power === 'peace' ||
    power === 'alliance' ||
    power === 'rebellion' ||
    power === 'found_city'
  ) {
    ensureDiplomacyContainers(world, rng);
    const diploHooks: DiplomacyHooks = {
      claimTerritory,
      spawnCitizen: (w, kg, sx, sy, r) => spawnUnit(w, kg.race, sx, sy, r, kg.id),
      pushEvent: pushWorldEvent,
      emitParticle: (px, py, pvx, pvy, pcol, psz, plife) => {
        spawnParticle(world, px, py, pvx, pvy, pcol, psz, plife);
      },
      onSound: (kind) => {
        if (kind === 'war') onSound?.({ kind: 'war' });
        else if (kind === 'peace' || kind === 'kingdom') onSound?.({ kind: 'peace' });
        else onSound?.({ kind: 'build' });
      },
    };

    if (power === 'found_city') {
      const targetK = findNearestKingdom(world, tx, ty, Math.max(world.width, world.height));
      if (targetK) {
        let city = foundNewCity(world, targetK, tx, ty, rng, diploHooks, {
          free: true,
          spawnSettlers: 3,
        });
        if (!city) {
          const site = findColonySite(world, targetK, rng);
          if (site) {
            city = foundNewCity(world, targetK, site.tx, site.ty, rng, diploHooks, {
              free: true,
              spawnSettlers: 3,
            });
          }
        }
        if (city) {
          onSound?.({ kind: 'build' });
        }
      }
      return;
    }

    // Find kingdom under or near cursor
    const targetK = findNearestKingdom(world, tx, ty, brushRadius + 14);
    if (targetK) {
      let particleColor = '#93c5fd';
      if (power === 'spite') {
        particleColor = '#ef4444';
        recomputeDiplomaticRelations(world);
        const candidates = world.kingdoms
          .filter((k) => k.id !== targetK.id && !targetK.wars.includes(k.id))
          .sort(
            (a, b) =>
              getRelation(targetK, a.id).opinion - getRelation(targetK, b.id).opinion
          );
        const other = candidates[0];
        if (other) {
          declareWar(world, targetK, other, 'conquest', rng, diploHooks);
        }
      } else if (power === 'peace') {
        particleColor = '#93c5fd';
        makeUniversalPeaceForKingdom(world, targetK, diploHooks);
      } else if (power === 'alliance') {
        particleColor = '#fde047';
        recomputeDiplomaticRelations(world);
        const candidates = world.kingdoms
          .filter(
            (k) =>
              k.id !== targetK.id &&
              !targetK.wars.includes(k.id) &&
              (targetK.allianceId == null || k.allianceId !== targetK.allianceId)
          )
          .sort(
            (a, b) =>
              getRelation(targetK, b.id).opinion - getRelation(targetK, a.id).opinion
          );
        const partner = candidates[0];
        if (partner) {
          formOrJoinAlliance(world, targetK, partner, rng, diploHooks);
        }
      } else if (power === 'rebellion') {
        particleColor = '#f97316';
        const cities = (world.cities ?? []).filter((c) => c.kingdomId === targetK.id);
        const nonCapitals = cities.filter((c) => !c.isCapital);
        let chosen = cities[0] ?? null;
        if (nonCapitals.length > 0) {
          chosen = nonCapitals.reduce((best, c) =>
            Math.hypot(c.tx - tx, c.ty - ty) < Math.hypot(best.tx - tx, best.ty - ty) ? c : best
          );
        }
        if (chosen) {
          triggerCityRebellion(world, chosen, rng, diploHooks);
        }
      }

      for (let i = 0; i < 18; i++) {
        const a = (Math.PI * 2 * i) / 18;
        spawnParticle(
          world,
          tx,
          ty,
          Math.cos(a) * 14,
          Math.sin(a) * 14,
          particleColor,
          2.5,
          0.65
        );
      }
    }
    return;
  }

  // Brush-based powers
  const r = Math.max(1, brushRadius);
  const r2 = r * r;
  const x0 = Math.max(0, Math.floor(tx - r));
  const y0 = Math.max(0, Math.floor(ty - r));
  const x1 = Math.min(world.width - 1, Math.ceil(tx + r));
  const y1 = Math.min(world.height - 1, Math.ceil(ty + r));

  if (
    power === 'blessing' ||
    power === 'enlighten' ||
    power === 'madness' ||
    power === 'life_eraser' ||
    power === 'feast' ||
    power === 'prosperity'
  ) {
    if (power === 'enlighten') {
      const targetK = findNearestKingdom(world, tx, ty, r + 10);
      if (targetK) {
        enlightenKingdom(world, targetK, 38, rng, {
          emitParticle: (px, py, pvx, pvy, pcol, psz, plife) => {
            spawnParticle(world, px, py, pvx, pvy, pcol, psz, plife);
          },
          onTechCompleted: (kg, tech, eraUp) => {
            pushWorldEvent(world, `${kg.name} odkryło: ${tech.name}!`, 'kingdom');
            if (eraUp && kg.era) {
              pushWorldEvent(world, `${kg.name} wkracza w ${EPOCHS[kg.era].name}!`, 'kingdom');
            }
            if (tech.id === 'masonry') {
              connectKingdomRoadNetwork(world, kg);
            }
          },
        });
      }
      for (let i = 0; i < 20; i++) {
        const a = (Math.PI * 2 * i) / 20;
        spawnParticle(
          world,
          tx,
          ty,
          Math.cos(a) * 11,
          Math.sin(a) * 11 - 4,
          i % 2 === 0 ? '#38bdf8' : '#fde047',
          2.4,
          0.7
        );
      }
      onSound?.({ kind: 'bless' });
      return;
    }

    if (power === 'prosperity') {
      const targetK = findNearestKingdom(world, tx, ty, r + 10);
      if (targetK) {
        targetK.wood = Math.min(480, targetK.wood + 45);
        targetK.stone = Math.min(480, targetK.stone + 35);
        targetK.food = Math.min(480, targetK.food + 45);
        targetK.gold = Math.min(480, targetK.gold + 35);
        connectKingdomRoadNetwork(world, targetK);
        pushWorldEvent(world, `Złoty wiek dostatku zstąpił na ${targetK.name}!`, 'kingdom');
      }
      for (let i = 0; i < 18; i++) {
        const a = (Math.PI * 2 * i) / 18;
        spawnParticle(world, tx, ty, Math.cos(a) * 12, Math.sin(a) * 12 - 3, i % 2 === 0 ? '#34d399' : '#fde047', 2.4, 0.65);
      }
      onSound?.({ kind: 'bless' });
      return;
    }

    for (let i = world.units.length - 1; i >= 0; i--) {
      const u = world.units[i];
      if (Math.hypot(u.x - tx, u.y - ty) > r + 1.5) continue;
      if (power === 'blessing') {
        u.hp = u.maxHp;
        if (!u.traits.includes('blessed')) {
          u.traits.push('blessed');
          u.maxHp = Math.round(u.maxHp * 1.35);
          u.hp = u.maxHp;
          u.damage = Math.round(u.damage * 1.35);
        }
        u.traits = u.traits.filter((t) => t !== 'mad');
      } else if (power === 'feast') {
        feedAndHealUnit(u);
        inspireUnit(u);
      } else if (power === 'madness') {
        if (!u.traits.includes('mad')) u.traits.push('mad');
      } else if (power === 'life_eraser') {
        damageUnit(world, u, 9999);
      }
    }
    if (power === 'feast') {
      const targetK = findNearestKingdom(world, tx, ty, r + 8);
      if (targetK) {
        targetK.food = Math.min(480, targetK.food + 25);
        pushWorldEvent(world, `Wielka uczta rozweseliła lud ${targetK.name}!`, 'peace');
      }
    }
    for (let i = 0; i < 12; i++) {
      spawnParticle(
        world,
        tx + (rng() - 0.5) * r * 1.8,
        ty + (rng() - 0.5) * r * 1.8,
        (rng() - 0.5) * 6,
        -6 - rng() * 6,
        power === 'blessing'
          ? '#fde047'
          : power === 'feast'
            ? i % 2 === 0
              ? '#fb923c'
              : '#f472b6'
            : power === 'madness'
              ? '#d946ef'
              : '#f472b6',
        2.4,
        0.55
      );
    }
    onSound?.({ kind: power === 'blessing' || power === 'feast' ? 'bless' : 'hit' });
    return;
  }

  let modifiedTerrain = false;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = x - tx;
      const dy = y - ty;
      if (dx * dx + dy * dy > r2) continue;
      const tile = world.tiles[y * world.width + x];

      switch (power) {
        case 'deep_ocean':
          tile.type = 'deep_ocean';
          tile.biome = 'none';
          tile.flora = 'none';
          tile.road = 0;
          tile.roadWear = 0;
          tile.fire = 0;
          tile.kingdomId = 0;
          modifiedTerrain = true;
          break;
        case 'shallow_water':
          if (tile.type === 'lava') {
            tile.type = 'hills';
            spawnParticle(world, x, y, 0, -6, '#e2e8f0', 2.4, 0.7);
          } else {
            tile.type = 'shallow_water';
            tile.biome = 'none';
            tile.flora = 'none';
            tile.road = 0;
            tile.roadWear = 0;
            tile.fire = 0;
            tile.kingdomId = 0;
          }
          modifiedTerrain = true;
          break;
        case 'sand':
          tile.type = 'sand';
          tile.biome = 'none';
          tile.flora = 'none';
          tile.fire = 0;
          modifiedTerrain = true;
          break;
        case 'grassland':
        case 'savanna':
        case 'jungle':
        case 'snow':
        case 'corrupted':
        case 'infernal': {
          const targetBiome: BiomeType = power;
          tile.type = 'grass';
          tile.biome = targetBiome;
          tile.fire = 0;
          if (tile.flora === 'none' && rng() < 0.045 && canPlantWoodyAt(world, x, y, 'natural')) {
            tile.flora = 'sapling';
          }
          modifiedTerrain = true;
          break;
        }
        case 'hills':
          tile.type = 'hills';
          tile.flora = 'none';
          modifiedTerrain = true;
          break;
        case 'mountain':
          tile.type = dx * dx + dy * dy < r2 * 0.28 && r >= 3 ? 'snow_peak' : 'mountain';
          tile.flora = 'none';
          tile.kingdomId = 0;
          modifiedTerrain = true;
          break;
        case 'trees':
          if (tile.type === 'grass' || tile.type === 'soil' || tile.type === 'sand') {
            if (tile.type === 'soil') {
              tile.type = 'grass';
              tile.biome = 'grassland';
            }
            if (tile.flora === 'none' && rng() < 0.22 && canPlantWoodyAt(world, x, y, 'brush')) {
              tile.flora = 'sapling';
              modifiedTerrain = true;
            } else if (tile.flora === 'none' && rng() < 0.06 && canGrowBushAt(world, x, y)) {
              tile.flora = 'bush';
              modifiedTerrain = true;
            }
          }
          break;
        case 'ore':
          if (isWalkableLand(tile.type) && tile.flora === 'none' && rng() < 0.18) {
            tile.flora = rng() < 0.42 ? 'gold_ore' : 'stone_ore';
            modifiedTerrain = true;
          }
          break;
        case 'road':
          if (setRoadTile(world, x, y, ROAD_COBBLE, true)) {
            modifiedTerrain = true;
          }
          break;
        case 'rain':
          tile.fire = 0;
          tile.watered = 1;
          if (tile.type === 'lava') {
            tile.type = 'hills';
            spawnParticle(world, x, y, (rng() - 0.5) * 4, -8, '#e2e8f0', 2.2, 0.6);
            modifiedTerrain = true;
          } else if (tile.type === 'scorched' || tile.type === 'soil') {
            tile.type = 'grass';
            tile.biome = 'grassland';
            modifiedTerrain = true;
          } else if (tile.type === 'grass' && tile.flora === 'none' && rng() < 0.015 && canPlantWoodyAt(world, x, y, 'natural')) {
            tile.flora = 'sapling';
            modifiedTerrain = true;
          }
          if (rng() < 0.18) {
            spawnParticle(world, x, y - 3, -1.5, 14, '#7dd3fc', 1.6, 0.25);
          }
          break;
        case 'lava':
          if (isWaterTile(tile.type)) {
            // Iconic WorldBox lava + water = stone & steam!
            tile.type = 'hills';
            tile.flora = 'none';
            spawnParticle(world, x, y, (rng() - 0.5) * 5, -9, '#e2e8f0', 2.5, 0.7);
          } else {
            tile.type = 'lava';
            tile.flora = 'none';
            tile.kingdomId = 0;
            if (rng() < 0.12) {
              spawnParticle(world, x, y, (rng() - 0.5) * 4, -6, '#fb923c', 2, 0.45);
            }
          }
          modifiedTerrain = true;
          break;
        case 'fire':
          if (tile.flora === 'tnt') {
            tile.flora = 'none';
            triggerExplosion(world, x, y, 5, 'tnt', rng, onSound);
          } else if (!isWaterTile(tile.type)) {
            tile.fire = Math.max(tile.fire, 5 + rng() * 4);
            if (rng() < 0.22) {
              spawnParticle(world, x, y, (rng() - 0.5) * 4, -9, '#fb923c', 2.2, 0.4);
            }
          }
          break;
        case 'tnt':
          if (!isWaterTile(tile.type) && tile.type !== 'lava') {
            tile.flora = 'tnt';
            modifiedTerrain = true;
          }
          break;
        default:
          break;
      }
    }
  }

  if (modifiedTerrain) {
    if (
      power === 'deep_ocean' ||
      power === 'shallow_water' ||
      power === 'sand' ||
      power === 'grassland' ||
      power === 'savanna' ||
      power === 'jungle' ||
      power === 'snow' ||
      power === 'corrupted' ||
      power === 'infernal' ||
      power === 'hills' ||
      power === 'mountain' ||
      power === 'lava'
    ) {
      recomputeWaterDepthArea(world.tiles, world.width, world.height, x0, y0, x1, y1);
      // Remove buildings now submerged in water, lava, or raised mountains/peaks
      for (let i = world.buildings.length - 1; i >= 0; i--) {
        const b = world.buildings[i];
        const bt = world.tiles[b.ty * world.width + b.tx];
        if (isWaterTile(bt.type) || bt.type === 'lava' || bt.type === 'mountain' || bt.type === 'snow_peak') {
          world.buildings.splice(i, 1);
        }
      }
    }
    world.terrainDirty = true;
    world.bordersDirty = true;
    onSound?.({
      kind: power === 'deep_ocean' || power === 'shallow_water' || power === 'rain' ? 'splash' : 'brush',
    });
  }
}

function findNearestKingdom(world: WorldState, tx: number, ty: number, maxDist: number): Kingdom | null {
  const tile = world.tiles[ty * world.width + tx];
  if (tile && tile.kingdomId !== 0) {
    const exact = world.kingdoms.find((k) => k.id === tile.kingdomId);
    if (exact) return exact;
  }
  let best: Kingdom | null = null;
  let bestD = maxDist;
  for (const k of world.kingdoms) {
    const d = Math.hypot(k.capitalX - tx, k.capitalY - ty);
    if (d < bestD) {
      bestD = d;
      best = k;
    }
  }
  return best;
}

export function findUnitAt(world: WorldState, wx: number, wy: number, radius = 3.2): Unit | null {
  let best: Unit | null = null;
  let bestD = radius;
  for (const u of world.units) {
    if (u.koTimer > 0) continue;
    const d = Math.hypot(u.x - wx, u.y - wy);
    if (d < bestD) {
      bestD = d;
      best = u;
    }
  }
  return best;
}

export function stepWorld(
  world: WorldState,
  dt: number,
  rng: Rng,
  onSound?: (cue: SoundCue) => void
): void {
  // Revalidate the landmass grid once per tick, before any system reads it,
  // so terrain painted between ticks (or while paused) is seen at once.
  ensureNavRegions(world);
  // Always decay screen flash, trauma, and shockwaves in real time
  if (world.screenFlash > 0) {
    world.screenFlash = Math.max(0, world.screenFlash - dt * 1.9);
  }
  if (world.trauma > 0) {
    world.trauma = Math.max(0, world.trauma - dt * 1.5);
  }

  // Hitstop freeze for heavy explosions
  if (world.hitstop > 0) {
    world.hitstop = Math.max(0, world.hitstop - dt);
    return;
  }

  world.time += dt;
  const totalMonths = Math.floor(world.time * 0.75);
  world.year = 1 + Math.floor(totalMonths / 12);
  world.month = 1 + (totalMonths % 12);

  // 0. Global weather cycle (clear / rainy / stormy), rain hydration, and storm lightning
  stepGlobalWeather(world, dt, {
    emitParticle: (px, py, pvx, pvy, pcol, psz, plife) => {
      spawnParticle(world, px, py, pvx, pvy, pcol, psz, plife);
    },
    pushEvent: pushWorldEvent,
    onThunder: () => onSound?.({ kind: 'lightning' }),
  });
  const activeWeather = getWeatherProfile(world);

  // 1. Update shockwaves
  for (let i = world.shockwaves.length - 1; i >= 0; i--) {
    const sw = world.shockwaves[i];
    sw.radius += (sw.maxRadius - sw.radius) * Math.min(1, dt * 6.5) + dt * 5;
    sw.alpha -= dt * 1.4;
    if (sw.alpha <= 0 || sw.radius >= sw.maxRadius) {
      world.shockwaves.splice(i, 1);
    }
  }

  // 2. Update pooled particles
  for (let i = 0; i < world.particles.length; i++) {
    const p = world.particles[i];
    if (!p.active) continue;
    p.life -= dt;
    if (p.life <= 0) {
      p.active = false;
      continue;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vz -= p.gravity * dt;
    p.z = Math.max(0, p.z + p.vz * dt);
    p.vx *= 0.96;
    p.vy *= 0.96;
  }

  // 3. Update projectiles (meteors, bombs, arrows, fireballs)
  for (let i = world.projectiles.length - 1; i >= 0; i--) {
    const proj = world.projectiles[i];
    proj.progress += dt / proj.duration;
    const t = Math.min(1, proj.progress);
    proj.x = proj.startX + (proj.targetX - proj.startX) * t;
    proj.y = proj.startY + (proj.targetY - proj.startY) * t;
    proj.altitude =
      proj.kind === 'arrow'
        ? Math.sin(t * Math.PI) * 3.5
        : (1 - t) * 26;

    if (proj.kind === 'meteor' || proj.kind === 'fireball') {
      if (rng() < 0.75) {
        spawnParticle(world, proj.x, proj.y - proj.altitude * 0.4, (rng() - 0.5) * 4, -4, '#fb923c', 2.4, 0.35);
      }
    }

    if (proj.progress >= 1) {
      if (proj.kind === 'meteor') {
        triggerExplosion(world, proj.targetX, proj.targetY, 7, 'meteor', rng, onSound);
      } else if (proj.kind === 'nuke_bomb') {
        triggerExplosion(world, proj.targetX, proj.targetY, 12, 'nuke', rng, onSound);
      } else if (proj.kind === 'tsar_bomb') {
        triggerExplosion(world, proj.targetX, proj.targetY, 20, 'tsar', rng, onSound);
      } else if (proj.kind === 'grenade') {
        triggerExplosion(world, proj.targetX, proj.targetY, 4.5, 'grenade', rng, onSound);
      } else if (proj.kind === 'arrow' || proj.kind === 'fireball') {
        for (const u of world.units) {
          if (u.koTimer > 0) continue;
          if (proj.ownerKingdomId !== 0 && u.kingdomId === proj.ownerKingdomId) continue;
          if (Math.hypot(u.x - proj.targetX, u.y - proj.targetY) < 2.2) {
            damageUnit(world, u, proj.damage, proj.targetX - proj.startX, proj.targetY - proj.startY);
            break;
          }
        }
        if (proj.kind === 'fireball') {
          const itx = Math.floor(proj.targetX);
          const ity = Math.floor(proj.targetY);
          const tile = world.tiles[ity * world.width + itx];
          if (tile && !isWaterTile(tile.type)) {
            tile.fire = 4;
          }
        }
      }
      world.projectiles.splice(i, 1);
    }
  }

  // 4. Update clouds (drift + rain/snow/acid)
  for (let i = world.clouds.length - 1; i >= 0; i--) {
    const c = world.clouds[i];
    c.x += c.speed * activeWeather.cloudSpeedMult * dt;
    if (c.kind === 'normal') {
      if (c.x > world.width + c.radius + 4) {
        c.x = -c.radius - 4;
        c.y = 8 + rng() * (world.height - 16);
      }
    } else {
      c.life -= dt;
      c.dropTimer -= dt;
      if (c.dropTimer <= 0) {
        c.dropTimer = 0.22;
        const rx = Math.round(c.x + (rng() - 0.5) * c.radius * 1.4);
        const ry = Math.round(c.y + (rng() - 0.5) * c.radius * 1.1);
        if (rx >= 0 && rx < world.width && ry >= 0 && ry < world.height) {
          const tile = world.tiles[ry * world.width + rx];
          if (c.kind === 'rain') {
            tile.fire = 0;
            tile.watered = 1;
            if (tile.type === 'scorched' || tile.type === 'soil') {
              tile.type = 'grass';
              tile.biome = 'grassland';
              world.terrainDirty = true;
            }
            spawnParticle(world, rx, ry - 4, -1, 14, '#7dd3fc', 1.6, 0.3);
          } else if (c.kind === 'snow') {
            tile.fire = 0;
            if (tile.type === 'grass' || tile.type === 'soil') {
              tile.type = 'grass';
              tile.biome = 'snow';
              if (tile.flora === 'oak' || tile.flora === 'pine') tile.flora = 'snow_pine';
              world.terrainDirty = true;
            }
            spawnParticle(world, rx, ry - 4, 1, 9, '#f8fafc', 1.8, 0.45);
          } else if (c.kind === 'acid') {
            tile.flora = 'none';
            if (!isWaterTile(tile.type)) {
              tile.type = 'scorched';
              world.terrainDirty = true;
            }
            for (const u of world.units) {
              if (Math.hypot(u.x - rx, u.y - ry) < 3.2) {
                damageUnit(world, u, 16);
              }
            }
            spawnParticle(world, rx, ry - 4, 0, 13, '#a3e635', 1.8, 0.35);
          }
        }
      }
      if (c.life <= 0 || c.x > world.width + 16) {
        world.clouds.splice(i, 1);
      }
    }
  }

  // 5. Update tornados
  for (let i = world.tornados.length - 1; i >= 0; i--) {
    const tor = world.tornados[i];
    tor.life -= dt;
    tor.angle += dt * 14;
    tor.vx += (rng() - 0.5) * 14 * dt;
    tor.vy += (rng() - 0.5) * 14 * dt;
    const spd = Math.hypot(tor.vx, tor.vy) || 1;
    if (spd > 9) {
      tor.vx = (tor.vx / spd) * 9;
      tor.vy = (tor.vy / spd) * 9;
    }
    tor.x = Math.max(3, Math.min(world.width - 4, tor.x + tor.vx * dt));
    tor.y = Math.max(3, Math.min(world.height - 4, tor.y + tor.vy * dt));

    const ix = Math.floor(tor.x);
    const iy = Math.floor(tor.y);
    const tile = world.tiles[iy * world.width + ix];
    if (tile && !isWaterTile(tile.type)) {
      tile.flora = 'none';
      if (tile.type === 'grass') {
        tile.type = 'soil';
        world.terrainDirty = true;
      }
    }
    for (const u of world.units) {
      const dx = tor.x - u.x;
      const dy = tor.y - u.y;
      const d = Math.hypot(dx, dy);
      if (d < 8) {
        u.vx += (dx * 2 - dy * 4) * dt * 6;
        u.vy += (dy * 2 + dx * 4) * dt * 6;
        if (d < 2.2) damageUnit(world, u, 35 * dt);
      }
    }
    if (rng() < 0.7) {
      spawnParticle(
        world,
        tor.x + Math.cos(tor.angle) * 2.5,
        tor.y + Math.sin(tor.angle) * 2.5,
        Math.cos(tor.angle + 1.5) * 8,
        -6,
        '#cbd5e1',
        2.2,
        0.4
      );
    }
    if (tor.life <= 0) {
      world.tornados.splice(i, 1);
    }
  }

  // 6. dt-scaled Hazard Simulation (fire spread, volcano eruptions, lava cooling) + Rebuilt Ecosystem Engine!
  const hazardBudget = world.width * world.height * 0.22 * dt;
  const sampleCount = Math.floor(hazardBudget) + (rng() < hazardBudget - Math.floor(hazardBudget) ? 1 : 0);
  for (let s = 0; s < sampleCount; s++) {
    const rx = Math.floor(rng() * world.width);
    const ry = Math.floor(rng() * world.height);
    const tile = world.tiles[ry * world.width + rx];

    if (tile.fire > 0) {
      tile.fire = Math.max(0, tile.fire - 0.85 * activeWeather.fireDecayMult);
      if (tile.flora === 'tnt') {
        tile.flora = 'none';
        triggerExplosion(world, rx, ry, 5, 'tnt', rng, onSound);
        continue;
      }
      if (tile.flora !== 'none' && tile.flora !== 'volcano' && rng() < 0.28) {
        tile.flora = 'none';
        tile.type = 'scorched';
        world.terrainDirty = true;
      }
      if (rng() < 0.5) {
        spawnParticle(world, rx + 0.5, ry + 0.5, (rng() - 0.5) * 3, -7, rng() < 0.5 ? '#f97316' : '#fde047', 2, 0.45);
      }
      // Spread fire to adjacent trees/grass
      if (rng() < 0.16) {
        const nx = rx + Math.floor(rng() * 3) - 1;
        const ny = ry + Math.floor(rng() * 3) - 1;
        if (nx >= 0 && nx < world.width && ny >= 0 && ny < world.height) {
          const nt = world.tiles[ny * world.width + nx];
          if (!isWaterTile(nt.type) && (nt.flora !== 'none' || nt.type === 'grass') && nt.biome !== 'snow') {
            nt.fire = Math.max(nt.fire, 3.5 + rng() * 3);
          }
        }
      }
    }

    if (tile.flora === 'volcano' && rng() < 0.45) {
      // Volcano spits lava blobs!
      const angle = rng() * Math.PI * 2;
      const dist = 1 + rng() * 3.5;
      const lx = Math.round(rx + Math.cos(angle) * dist);
      const ly = Math.round(ry + Math.sin(angle) * dist);
      if (lx > 0 && lx < world.width - 1 && ly > 0 && ly < world.height - 1) {
        const lt = world.tiles[ly * world.width + lx];
        if (isWaterTile(lt.type)) {
          lt.type = 'hills';
          spawnParticle(world, lx, ly, 0, -7, '#e2e8f0', 2.4, 0.6);
        } else if (lt.flora !== 'volcano') {
          lt.type = 'lava';
          lt.flora = 'none';
        }
        world.terrainDirty = true;
      }
      spawnParticle(world, rx + 0.5, ry + 0.5, (rng() - 0.5) * 6, -12, '#ff6b35', 2.6, 0.7);
    }

    // Lava slowly cools on outer edges when touching water
    if (tile.type === 'lava' && rng() < 0.08) {
      let touchesWater = false;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = rx + dx;
          const ny = ry + dy;
          if (nx >= 0 && nx < world.width && ny >= 0 && ny < world.height) {
            if (isWaterTile(world.tiles[ny * world.width + nx].type)) {
              touchesWater = true;
            }
          }
        }
      }
      if (touchesWater) {
        tile.type = 'hills';
        world.terrainDirty = true;
        spawnParticle(world, rx, ry, 0, -6, '#e2e8f0', 2.2, 0.6);
      }
    }
  }

  // 6b. Rebuilt Ecosystem Engine (biome carrying capacity, saplings, organic groves, settlement forestry & wildlife food-web!)
  stepEcosystemTiles(world, dt, rng, (x, y, vx, vy, color, size, life) => {
    spawnParticle(world, x, y, vx, vy, color, size, life);
  });
  stepWildlifeEcosystem(
    world,
    dt,
    rng,
    (x, y, vx, vy, color, size, life) => {
      spawnParticle(world, x, y, vx, vy, color, size, life);
    },
    (kind, x, y) => {
      spawnUnit(world, kind, x, y, rng);
    }
  );

  // 7. Update kingdoms (population count, growth, building construction, diplomacy)
  const popByKingdom = new Map<number, number>();
  for (const u of world.units) {
    if (u.koTimer <= 0 && u.kingdomId !== 0) {
      popByKingdom.set(u.kingdomId, (popByKingdom.get(u.kingdomId) ?? 0) + 1);
    }
  }

  for (let i = world.kingdoms.length - 1; i >= 0; i--) {
    const k = world.kingdoms[i];
    k.population = popByKingdom.get(k.id) ?? 0;

    // Remove extinct kingdoms
    if (k.population === 0) {
      const kBuildings = world.buildings.filter((b) => b.kingdomId === k.id);
      if (kBuildings.length === 0) {
        for (let idx = 0; idx < world.tiles.length; idx++) {
          if (world.tiles[idx].kingdomId === k.id) world.tiles[idx].kingdomId = 0;
        }
        world.kingdoms.splice(i, 1);
        world.bordersDirty = true;
        continue;
      }
    }

    // Crown a new king if needed
    const hasKing = world.units.some((u) => u.id === k.kingId && u.koTimer <= 0);
    if (!hasKing && k.population > 0) {
      const candidate = world.units.find((u) => u.kingdomId === k.id && u.koTimer <= 0);
      if (candidate) {
        candidate.role = 'king';
        k.kingId = candidate.id;
      }
    }

    // Real pool-driven kingdom economy: crops/windmills, pastures, mines, armory forging, markets, shipyards & fleets!
    stepKingdomEconomy(world, k, dt, rng, {
      emitParticle: (px, py, pvx, pvy, pcol, psz, plife) => {
        spawnParticle(world, px, py, pvx, pvy, pcol, psz, plife);
      },
      claimTerritory,
      spawnCitizen: (w, kg, sx, sy, r) => {
        // Prefer birthing through an existing bonded couple so new citizens belong to real families & inherit genes!
        const mom = w.units.find(
          (u) =>
            u.koTimer <= 0 &&
            u.kingdomId === kg.id &&
            u.sex === 'F' &&
            u.partnerId &&
            u.age >= 16 &&
            w.units.some((f) => f.id === u.partnerId && f.koTimer <= 0 && f.kingdomId === kg.id)
        );
        if (mom && mom.partnerId) {
          const dad = w.units.find((f) => f.id === mom.partnerId && f.koTimer <= 0);
          if (dad) {
            spawnChildUnit(w, mom, dad, mom.x, mom.y, r);
            return;
          }
        }
        spawnUnit(w, kg.race, sx, sy, r, kg.id);
      },
      launchShip: (w, kg, port, kind) => spawnShipFromPort(w, kg, port, kind) !== null,
      onBuild: () => {
        onSound?.({ kind: 'build' });
      },
    });

    // Organic courtship, family bonding & biological reproduction with genetic inheritance!
    const myHousingCap = computeHousingCapacity(world.buildings.filter((b) => b.kingdomId === k.id));
    stepKingdomFamiliesAndReproduction(world, k, myHousingCap, dt, rng, {
      spawnChild: spawnChildUnit,
      emitParticle: (px, py, pvx, pvy, pcol, psz, plife) => {
        spawnParticle(world, px, py, pvx, pvy, pcol, psz, plife);
      },
    });

    // Livestock husbandry inside fenced kingdom pastures!
    stepPastureHusbandry(world, k, dt, rng, {
      emitParticle: (px, py, pvx, pvy, pcol, psz, plife) => {
        spawnParticle(world, px, py, pvx, pvy, pcol, psz, plife);
      },
      spawnLivestock: (w, animalKind, sx, sy, kid, pastureId, r) => {
        const newborn = spawnUnit(w, animalKind, sx, sy, r, kid);
        if (newborn) {
          newborn.pastureId = pastureId;
          newborn.kingdomId = kid;
        }
        return newborn;
      },
    });

    // Technology Tree & 4-Epoch Research Engine (driven by development, buildings & resource access!)
    stepKingdomResearch(world, k, dt, rng, {
      emitParticle: (px, py, pvx, pvy, pcol, psz, plife) => {
        spawnParticle(world, px, py, pvx, pvy, pcol, psz, plife);
      },
      onTechCompleted: (kg, tech, eraUp) => {
        pushWorldEvent(world, `${kg.name} odkryło: ${tech.name}!`, 'kingdom');
        if (eraUp && kg.era) {
          pushWorldEvent(world, `${kg.name} wkracza w ${EPOCHS[kg.era].name}!`, 'kingdom');
          onSound?.({ kind: 'peace' });
        }
        if (tech.id === 'masonry') {
          connectKingdomRoadNetwork(world, kg);
        }
      },
    });

  }

  // 7b. Autonomous Diplomacy, Alliances, Joint Coalition Wars, Peace Treaties, City Founding & Civil Wars!
  stepDiplomacy(world, dt, rng, {
    claimTerritory,
    spawnCitizen: (w, kg, sx, sy, r) => spawnUnit(w, kg.race, sx, sy, r, kg.id),
    pushEvent: pushWorldEvent,
    emitParticle: (px, py, pvx, pvy, pcol, psz, plife) => {
      spawnParticle(world, px, py, pvx, pvy, pcol, psz, plife);
    },
    onSound: (kind) => {
      if (kind === 'war') onSound?.({ kind: 'war' });
      else if (kind === 'peace' || kind === 'kingdom') onSound?.({ kind: 'peace' });
      else onSound?.({ kind: 'build' });
    },
  });

  // 7c. Dynamic City Borders (organic walkable frontier growth, wartime conquest & dead-tile cleanup)
  stepDynamicBorders(world, dt);

  // 8. Maritime fleet simulation: fishing boats, trade ships, troop boarding & amphibious landings (desant)!
  stepMaritimeFleet(world, dt, rng, {
    emitParticle: (px, py, pvx, pvy, pcol, psz, plife) => {
      spawnParticle(world, px, py, pvx, pvy, pcol, psz, plife);
    },
    claimTerritory,
    pushEvent: pushWorldEvent,
  });

  // 8b. Overland Trade Caravans (road-preferred A* international & domestic trade!)
  stepTradeCaravans(world, dt, {
    emitParticle: (px, py, pvx, pvy, pcol, psz, plife) => {
      spawnParticle(world, px, py, pvx, pvy, pcol, psz, plife);
    },
    pushEvent: pushWorldEvent,
  });

  // 9. Update buildings hitFlash
  for (const b of world.buildings) {
    if (b.hitFlash > 0) b.hitFlash = Math.max(0, b.hitFlash - dt);
  }

  // 10. Update Units AI, A* pathfinding (land + amphibious swim), nomad settling, steering, combat, sieges, KO dissolve
  stepAllUnitsAiAndNavigation(world, dt, rng, {
    damageUnit,
    spawnUnit,
    spawnParticle,
    onSound,
    foundNomadSettlement,
    scoreSettlementSite,
  });
}

export function createHudSnapshot(world: WorldState, inspectedUnitId: number | null): HudSnapshot {
  let sentientPop = 0;
  let creatureCount = 0;
  for (const u of world.units) {
    if (u.koTimer > 0) continue;
    if (isSentientRace(u.kind)) sentientPop++;
    else creatureCount++;
  }

  const topKingdoms = [...world.kingdoms]
    .sort((a, b) => b.population - a.population)
    .slice(0, 4)
    .map((k) => ({
      id: k.id,
      name: k.name,
      race: k.race,
      color: k.borderColor,
      population: k.population,
      warsCount: k.wars.length,
      era: k.era ?? 1,
    }));

  const kingdomsTech = [...world.kingdoms]
    .sort((a, b) => b.population - a.population)
    .map((k) => {
      const activeId = k.activeTech ?? null;
      const activeDef = activeId ? TECH_MAP[activeId] : null;
      return {
        id: k.id,
        name: k.name,
        race: k.race,
        color: k.borderColor,
        era: k.era ?? 1,
        population: k.population,
        wood: Math.floor(k.wood),
        stone: Math.floor(k.stone),
        food: Math.floor(k.food),
        gold: Math.floor(k.gold),
        researchedTechs: [...(k.researchedTechs ?? ['gathering'])],
        activeTech: activeId,
        researchProgress: Math.floor(k.researchProgress ?? 0),
        researchCost: activeDef?.cost ?? 0,
        researchRate: k.researchRate ?? 0,
        priorityTech: k.priorityTech ?? null,
        hasCoastalAccess: kingdomHasCoastalAccess(world, k),
        hasOreAccess: kingdomHasOreAccess(world, k),
      };
    });

  let inspectedUnit: HudSnapshot['inspectedUnit'] = null;
  if (inspectedUnitId !== null) {
    const u = world.units.find((unit) => unit.id === inspectedUnitId && unit.koTimer <= 0);
    if (u) {
      const k = u.kingdomId ? world.kingdoms.find((kg) => kg.id === u.kingdomId) : null;
      let kBuildings: NonNullable<HudSnapshot['inspectedUnit']>['kingdomBuildings'] = null;
      if (k) {
        let mines = 0;
        let ports = 0;
        let armories = 0;
        let markets = 0;
        let pastures = 0;
        let towers = 0;
        let academies = 0;
        let citadels = 0;
        for (const b of world.buildings) {
          if (b.kingdomId !== k.id) continue;
          if (b.kind === 'mine') mines++;
          else if (b.kind === 'port') ports++;
          else if (b.kind === 'armory') armories++;
          else if (b.kind === 'market') markets++;
          else if (b.kind === 'pasture') pastures++;
          else if (b.kind === 'tower') towers++;
          else if (b.kind === 'academy') academies++;
          else if (b.kind === 'citadel') citadels++;
        }
        let farms = 0;
        const minX = Math.max(1, k.capitalX - 14);
        const maxX = Math.min(world.width - 2, k.capitalX + 14);
        const minY = Math.max(1, k.capitalY - 14);
        const maxY = Math.min(world.height - 2, k.capitalY + 14);
        for (let fy = minY; fy <= maxY; fy++) {
          const ro = fy * world.width;
          for (let fx = minX; fx <= maxX; fx++) {
            if (world.tiles[ro + fx].flora === 'farm') farms++;
          }
        }
        const livestock = world.units.filter(
          (an) => an.koTimer <= 0 && an.kingdomId === k.id && isLivestockKind(an.kind)
        ).length;
        const boats = world.boats.filter((bt) => bt.kingdomId === k.id).length;
        kBuildings = {
          farms,
          mines,
          ports,
          armories,
          markets,
          pastures,
          livestock,
          towers,
          academies,
          citadels,
          boats,
        };
      }
      const activeTechId = k?.activeTech ?? null;
      const activeTechDef = activeTechId ? TECH_MAP[activeTechId] : null;
      const activeTechPct =
        activeTechDef && activeTechDef.cost > 0
          ? Math.min(100, Math.round(((k?.researchProgress ?? 0) / activeTechDef.cost) * 100))
          : 0;
      inspectedUnit = {
        id: u.id,
        name: u.name,
        kind: u.kind,
        role: u.role,
        kingdomId: k?.id ?? 0,
        kingdomName: k?.name ?? null,
        kingdomColor: k?.borderColor ?? null,
        kingdomEra: k?.era ?? 1,
        activeTech: activeTechId,
        activeTechProgressPct: activeTechPct,
        hp: Math.round(u.hp),
        maxHp: Math.round(u.maxHp),
        damage: Math.round(u.damage),
        age: Math.floor(u.age),
        kills: u.kills,
        traits: [...u.traits],
        favorite: u.favorite,
        carryType: u.carryType ?? null,
        carryAmount: u.carryAmount ?? 0,
        isWorking: (u.workTimer ?? 0) > 0,
        onBoat: u.onBoat,
        weaponTier: u.weaponTier ?? 0,
        armorTier: u.armorTier ?? 0,
        satiety: Math.round(u.satiety ?? 100),
        energy: Math.round(u.energy ?? 100),
        mood: Math.round(u.mood ?? 80),
        social: Math.round(u.social ?? 80),
        friendsCount: u.friendsCount ?? 0,
        activityLabel: u.activityLabel ?? (isLivestockKind(u.kind) && u.pastureId ? 'Pasie się w zagrodzie' : 'Spokojny obchód'),
        interactionKind: u.interactionKind ?? null,
        sex: u.sex ?? 'M',
        familyName: u.familyName ?? '',
        generation: u.generation ?? 1,
        maxAge: u.maxAge ?? 80,
        isChild: isSentientRace(u.kind) && u.age < CHILD_ADULT_AGE,
        genes: (u.genes ?? []).map((g) => ({ ...g })),
        genomeModifiers: computeGenomeModifiers(u.genes),
        familyTree: buildUnitFamilyTreeSnapshot(world, u),
        friends: buildUnitFriendsSnapshot(world, u),
        kingdomResources: k
          ? {
              wood: Math.floor(k.wood),
              stone: Math.floor(k.stone),
              food: Math.floor(k.food),
              gold: Math.floor(k.gold),
            }
          : null,
        kingdomBuildings: kBuildings,
      };
    }
  }

  // Build rich diplomacy snapshot (lazy-init safe for freshly generated worlds)
  ensureDiplomacyContainers(world);
  if (
    world.kingdoms.length > 1 &&
    world.kingdoms.some((k) => !k.relations || Object.keys(k.relations).length < world.kingdoms.length - 1)
  ) {
    recomputeDiplomaticRelations(world);
  }

  const diplomacyKingdoms = [...world.kingdoms]
    .sort((a, b) => b.population - a.population)
    .map((k) => {
      const alliance = getKingdomAlliance(world, k.id);
      const armyCount = world.units.filter(
        (u) =>
          u.koTimer <= 0 &&
          u.kingdomId === k.id &&
          (u.role === 'soldier' || u.role === 'archer' || u.role === 'king')
      ).length;

      const cities = (world.cities ?? [])
        .filter((c) => c.kingdomId === k.id)
        .sort((a, b) => Number(b.isCapital) - Number(a.isCapital) || b.population - a.population)
        .map((c) => ({
          id: c.id,
          name: c.name,
          isCapital: c.isCapital,
          loyalty: Math.round(c.loyalty),
          population: c.population,
          tx: c.tx,
          ty: c.ty,
        }));

      const relations = world.kingdoms
        .filter((o) => o.id !== k.id)
        .map((other) => {
          const rel = getRelation(k, other.id);
          return {
            otherId: other.id,
            otherName: other.name,
            otherColor: other.borderColor,
            otherRace: other.race,
            opinion: rel.opinion,
            status: rel.status,
            truceUntilYear: rel.truceUntilYear,
            tradeCount: rel.tradeCount,
            factors: rel.factors.map((f) => ({ label: f.label, delta: f.delta })),
          };
        })
        .sort((a, b) => {
          const rank = (s: string) =>
            s === 'war' ? 0 : s === 'allied' ? 1 : s === 'hostile' ? 2 : s === 'friendly' ? 3 : 4;
          return rank(a.status) - rank(b.status) || b.opinion - a.opinion;
        });

      return {
        id: k.id,
        name: k.name,
        race: k.race,
        color: k.borderColor,
        era: k.era ?? 1,
        population: k.population,
        armyCount,
        diplomacyTrait: k.diplomacyTrait ?? 'diplomatic',
        allianceId: alliance?.id ?? null,
        allianceName: alliance?.name ?? null,
        allianceColor: alliance?.color ?? null,
        wars: [...k.wars],
        warExhaustion: Math.round(k.warExhaustion ?? 0),
        cities,
        relations,
      };
    });

  const diplomacy = {
    kingdoms: diplomacyKingdoms,
    alliances: (world.alliances ?? []).map((a) => ({
      id: a.id,
      name: a.name,
      motto: a.motto,
      color: a.color,
      foundedYear: a.foundedYear,
      memberIds: [...a.memberIds],
    })),
    activeWars: (world.activeWars ?? []).map((w) => ({
      id: w.id,
      name: w.name,
      kind: w.kind,
      startedYear: w.startedYear,
      attackers: [...w.attackers],
      defenders: [...w.defenders],
      attackerCasualties: w.attackerCasualties,
      defenderCasualties: w.defenderCasualties,
      warExhaustion: Math.round(w.warExhaustion),
    })),
    recentEvents: world.events.slice(0, 24).map((e) => ({ ...e })),
  };

  const weatherProfile = getWeatherProfile(world);

  return {
    year: world.year,
    month: world.month,
    population: sentientPop,
    creatureCount,
    kingdomCount: world.kingdoms.length,
    buildingCount: world.buildings.length,
    totalDeaths: world.totalDeaths,
    totalExplosions: world.totalExplosions,
    weather: {
      state: weatherProfile.state,
      label: weatherProfile.label,
      description: weatherProfile.description,
      cropGrowthPct: Math.round(weatherProfile.cropYieldMult * 100),
      seaTravelPct: Math.round(weatherProfile.seaSpeedMult * 100),
    },
    topKingdoms,
    kingdomsTech,
    diplomacy,
    latestEvent: world.events[0] ?? null,
    inspectedUnit,
  };
}
