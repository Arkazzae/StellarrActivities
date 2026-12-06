import type {
  Building,
  CreatureKind,
  InteractionKind,
  Kingdom,
  Unit,
  WorldState,
} from './types.ts';
import { depositToKingdomPool } from './economy.ts';
import {
  CHILD_ADULT_AGE,
  adjustRelationship,
  bondPartners,
  canUnitsBondAsPartners,
  computeGenomeModifiers,
} from './genetics.ts';
import { getLandmassId, hasSolidBarrierBetween } from './pathfinding.ts';
import { isWalkableLand, type Rng } from './worldGen.ts';

export const MAX_ANIMALS_PER_PASTURE = 3;

export interface SocietyHooks {
  emitParticle?: (
    x: number,
    y: number,
    vx: number,
    vy: number,
    color: string,
    size: number,
    life: number
  ) => void;
  spawnLivestock?: (
    world: WorldState,
    kind: 'sheep' | 'cow' | 'pig',
    x: number,
    y: number,
    kingdomId: number,
    pastureId: number,
    rng: Rng
  ) => Unit | null;
}

export function isLivestockKind(kind: CreatureKind): kind is 'sheep' | 'cow' | 'pig' {
  return kind === 'sheep' || kind === 'cow' || kind === 'pig';
}

export function pickPastureLivestockKind(race: Kingdom['race'], rng: Rng): 'sheep' | 'cow' | 'pig' {
  const r = rng();
  if (race === 'humans') return r < 0.45 ? 'cow' : r < 0.8 ? 'sheep' : 'pig';
  if (race === 'elves') return r < 0.72 ? 'sheep' : 'cow';
  if (race === 'dwarves') return r < 0.55 ? 'pig' : 'sheep';
  // orcs
  return r < 0.58 ? 'pig' : 'cow';
}

export function initCitizenNeeds(unit: Unit, rng: Rng): void {
  unit.satiety = Math.round(74 + rng() * 24);
  unit.energy = Math.round(76 + rng() * 22);
  unit.mood = Math.round(70 + rng() * 24);
  unit.social = Math.round(64 + rng() * 28);
  unit.friendsCount = 0;
  unit.interactionKind = null;
  unit.interactionTimer = 0;
  unit.interactionCooldown = 2.5 + rng() * 5.0;
  unit.interactionPartnerId = null;
  unit.activityLabel = unit.role === 'king' ? 'Rządzi królestwem' : 'Spokojny obchód';
}

/**
 * Livestock Husbandry inside Kingdom Pastures (Zagrody):
 * - Adopts nearby stray sheep/cows/pigs into open pens
 * - Breeds domesticated livestock up to MAX_ANIMALS_PER_PASTURE per pen
 * - Yields renewable wool/milk/food to the kingdom when tended by villagers
 */
export function stepPastureHusbandry(
  world: WorldState,
  kingdom: Kingdom,
  dt: number,
  rng: Rng,
  hooks?: SocietyHooks
): void {
  const pastures = world.buildings.filter(
    (b) => b.kingdomId === kingdom.id && b.kind === 'pasture'
  );
  if (pastures.length === 0) return;

  for (let i = 0; i < pastures.length; i++) {
    const pen = pastures[i];
    const penAnimals = world.units.filter(
      (u) => u.koTimer <= 0 && isLivestockKind(u.kind) && u.pastureId === pen.id
    );

    // 1. Gently adopt any nearby wild livestock wandering right next to the open pasture gate
    if (penAnimals.length < MAX_ANIMALS_PER_PASTURE) {
      for (let uIdx = 0; uIdx < world.units.length; uIdx++) {
        const stray = world.units[uIdx];
        if (stray.koTimer > 0 || !isLivestockKind(stray.kind) || stray.pastureId) continue;
        if (Math.hypot(stray.x - (pen.tx + 0.5), stray.y - (pen.ty + 0.5)) <= 4.2) {
          stray.pastureId = pen.id;
          stray.kingdomId = kingdom.id;
          penAnimals.push(stray);
          hooks?.emitParticle?.(stray.x, stray.y - 0.3, 0, -3.5, '#f472b6', 1.8, 0.5);
          if (penAnimals.length >= MAX_ANIMALS_PER_PASTURE) break;
        }
      }
    }

    // 2. Natural husbandry breeding when pen has room & total unit count is healthy
    if (
      penAnimals.length < MAX_ANIMALS_PER_PASTURE &&
      world.units.length < 230 &&
      rng() < dt * (penAnimals.length === 0 ? 0.18 : 0.065)
    ) {
      const kind =
        penAnimals.length > 0 && isLivestockKind(penAnimals[0].kind)
          ? penAnimals[0].kind
          : pickPastureLivestockKind(kingdom.race, rng);
      const sx = pen.tx + 0.5 + (rng() - 0.5) * 1.4;
      const sy = pen.ty + 0.5 + (rng() - 0.5) * 1.4;
      const newborn = hooks?.spawnLivestock?.(world, kind, sx, sy, kingdom.id, pen.id, rng);
      if (newborn) {
        hooks?.emitParticle?.(sx, sy - 0.35, (rng() - 0.5) * 2, -4, '#f472b6', 2.0, 0.55);
      }
    }
  }
}

/**
 * Keeps domesticated sheep, cows, and pigs happily grazing inside/around their fenced pasture.
 * Returns true if this unit's movement target was managed by pasture herding.
 */
export function stepDomesticatedLivestock(
  world: WorldState,
  unit: Unit,
  rng: Rng
): boolean {
  if (!isLivestockKind(unit.kind) || !unit.pastureId) return false;

  const pen = world.buildings.find((b) => b.id === unit.pastureId && b.kind === 'pasture');
  if (!pen) {
    // Pasture was destroyed — animal becomes free-roaming again
    unit.pastureId = null;
    unit.kingdomId = 0;
    return false;
  }

  const cx = pen.tx + 0.5;
  const cy = pen.ty + 0.5;
  const dist = Math.hypot(unit.x - cx, unit.y - cy);

  if (dist > 2.2) {
    unit.targetX = cx + (rng() - 0.5) * 1.2;
    unit.targetY = cy + (rng() - 0.5) * 1.2;
    unit.aiTimer = 1.4;
    return true;
  }

  if (unit.aiTimer <= 0) {
    unit.aiTimer = 2.0 + rng() * 3.0;
    const gx = cx + (rng() - 0.5) * 2.2;
    const gy = cy + (rng() - 0.5) * 2.2;
    const tile = world.tiles[Math.floor(gy) * world.width + Math.floor(gx)];
    if (tile && isWalkableLand(tile.type)) {
      unit.targetX = gx;
      unit.targetY = gy;
    }
    // Well-tended livestock slowly heal inside their pasture
    unit.hp = Math.min(unit.maxHp, unit.hp + 2);
  }
  return true;
}

function findNearestBuildingOfKinds(
  world: WorldState,
  kingdomId: number,
  x: number,
  y: number,
  kinds: Building['kind'][],
  maxDist = Infinity
): Building | null {
  const myRegion = getLandmassId(world, x, y);
  let best: Building | null = null;
  let bestD = maxDist;
  for (let i = 0; i < world.buildings.length; i++) {
    const b = world.buildings[i];
    if (b.kingdomId !== kingdomId || !kinds.includes(b.kind)) continue;
    if (myRegion > 0 && getLandmassId(world, b.tx + 0.5, b.ty + 0.5) !== myRegion) continue;
    const d = Math.hypot(b.tx + 0.5 - x, b.ty + 0.5 - y);
    if (d < bestD) {
      bestD = d;
      best = b;
    }
  }
  return best;
}

/**
 * Updates citizen biological & social needs (satiety, energy, mood, social) and
 * orchestrates organic villager-to-villager interactions (chat, trade, cheer, spar, gift).
 *
 * Returns true when an active need (eating/resting) or social interaction is
 * temporarily guiding this citizen's movement/pause.
 */
export function stepCitizenNeedsAndSocial(
  world: WorldState,
  unit: Unit,
  kingdom: Kingdom,
  dt: number,
  rng: Rng,
  hooks?: SocietyHooks
): boolean {
  // Initialize lazily if a unit came from an external test/factory
  if (unit.satiety === undefined) initCitizenNeeds(unit, rng);

  const isWorkingOrCarrying = (unit.workTimer ?? 0) > 0 || Boolean(unit.carryType);
  const drainScale = isWorkingOrCarrying ? 1.25 : 0.85;
  const gMods = computeGenomeModifiers(unit.genes);

  unit.satiety = Math.max(0, (unit.satiety ?? 80) - 0.95 * drainScale * gMods.hungerMult * dt);
  unit.energy = Math.max(0, (unit.energy ?? 80) - 0.72 * drainScale * Math.min(1.05, gMods.hungerMult) * dt);
  unit.social = Math.max(0, (unit.social ?? 75) - 0.58 * dt);

  if ((unit.interactionCooldown ?? 0) > 0) {
    unit.interactionCooldown = Math.max(0, (unit.interactionCooldown ?? 0) - dt);
  }

  // Smoothly derive mood from needs + peace/blessing state
  const warPenalty = kingdom.wars.length > 0 ? -8 : 6;
  const blessBonus = unit.traits.includes('blessed') ? 14 : 0;
  const targetMood = Math.max(
    5,
    Math.min(
      100,
      ((unit.satiety ?? 80) * 0.42 + (unit.energy ?? 80) * 0.3 + (unit.social ?? 75) * 0.28) +
        warPenalty +
        blessBonus
    )
  );
  unit.mood = Math.max(
    0,
    Math.min(100, (unit.mood ?? 75) + (targetMood - (unit.mood ?? 75)) * Math.min(1, dt * 0.8))
  );

  // Starvation gradually saps vitality; well-fed rested citizens gently regenerate HP
  if ((unit.satiety ?? 80) <= 4) {
    unit.hp = Math.max(5, unit.hp - 1.2 * dt);
  } else if ((unit.satiety ?? 80) > 65 && (unit.energy ?? 80) > 50 && unit.hp < unit.maxHp) {
    unit.hp = Math.min(unit.maxHp, unit.hp + 1.4 * dt);
  }

  // 1. Active interaction/eat/rest hold animation
  if ((unit.interactionTimer ?? 0) > 0) {
    unit.interactionTimer = Math.max(0, (unit.interactionTimer ?? 0) - dt);
    unit.vx = 0;
    unit.vy = 0;
    unit.targetX = unit.x;
    unit.targetY = unit.y;

    if (unit.interactionKind === 'rest') {
      unit.energy = Math.min(100, (unit.energy ?? 50) + 26 * dt);
      unit.hp = Math.min(unit.maxHp, unit.hp + 4 * dt);
    }

    if (unit.interactionTimer <= 0) {
      unit.interactionKind = null;
      unit.interactionPartnerId = null;
    }
    return true;
  }

  // Never interrupt a villager actively delivering a heavy resource bundle
  if (unit.carryType && (unit.carryAmount ?? 0) > 0) {
    unit.activityLabel = 'Dostarcza surowce do osady';
    return false;
  }

  const isSoldierOnCampaign =
    kingdom.wars.length > 0 && (unit.role === 'soldier' || unit.role === 'archer');
  const myRegion = getLandmassId(world, unit.x, unit.y);
  const capitalSameLand =
    myRegion === 0 || getLandmassId(world, kingdom.capitalX, kingdom.capitalY) === myRegion;

  // 2. HUNGER NEED: when hungry (< 36), visit reachable village food hub on same landmass & eat!
  if ((unit.satiety ?? 80) < 36) {
    const diningHub = findNearestBuildingOfKinds(
      world,
      kingdom.id,
      unit.x,
      unit.y,
      ['market', 'windmill', 'hall', 'house', 'campfire', 'pasture'],
      isSoldierOnCampaign ? 18 : Infinity
    );
    if (diningHub || (!isSoldierOnCampaign && capitalSameLand)) {
      const targetX = diningHub ? diningHub.tx + 0.5 : kingdom.capitalX + 0.5;
      const targetY = diningHub ? diningHub.ty + 0.5 : kingdom.capitalY + 0.5;
      const dist = Math.hypot(targetX - unit.x, targetY - unit.y);

      if (dist <= 2.3) {
        if (kingdom.food >= 1) {
          kingdom.food = Math.max(0, kingdom.food - 1);
          unit.satiety = Math.min(100, (unit.satiety ?? 30) + 58);
          unit.hp = Math.min(unit.maxHp, unit.hp + 12);
          unit.mood = Math.min(100, (unit.mood ?? 60) + 8);
          unit.interactionKind = 'eat';
          unit.interactionTimer = 1.5;
          unit.activityLabel = 'Posila się w osadzie';
          unit.gatherTx = -1;
          unit.gatherTy = -1;
          unit.workTimer = 0;
          hooks?.emitParticle?.(unit.x, unit.y - 0.35, 0, -3.2, '#fde047', 1.8, 0.45);
          return true;
        }
        // If kingdom has 0 food, let villager go forage berries/farms!
        unit.activityLabel = 'Szuka pożywienia';
        return false;
      }

      if (kingdom.food >= 1) {
        unit.targetX = targetX;
        unit.targetY = targetY;
        unit.gatherTx = -1;
        unit.gatherTy = -1;
        unit.workTimer = 0;
        unit.activityLabel = 'Idzie na posiłek';
        return true;
      }
    }
  }

  // 3. ENERGY / REST NEED: when tired (< 26), rest at a reachable house/tent/hall on same landmass!
  if ((unit.energy ?? 80) < 26) {
    const home = findNearestBuildingOfKinds(
      world,
      kingdom.id,
      unit.x,
      unit.y,
      ['house', 'tent', 'hall', 'campfire'],
      isSoldierOnCampaign ? 18 : Infinity
    );
    if (home || (!isSoldierOnCampaign && capitalSameLand)) {
      const targetX = home ? home.tx + 0.5 : kingdom.capitalX + 0.5;
      const targetY = home ? home.ty + 0.5 : kingdom.capitalY + 0.5;
      const dist = Math.hypot(targetX - unit.x, targetY - unit.y);

      if (dist <= 2.3) {
        unit.interactionKind = 'rest';
        unit.interactionTimer = 2.4;
        unit.activityLabel = 'Odpoczywa w domu';
        unit.gatherTx = -1;
        unit.gatherTy = -1;
        unit.workTimer = 0;
        hooks?.emitParticle?.(unit.x, unit.y - 0.4, 0, -2.5, '#93c5fd', 1.6, 0.55);
        return true;
      }

      unit.targetX = targetX;
      unit.targetY = targetY;
      unit.gatherTx = -1;
      unit.gatherTy = -1;
      unit.workTimer = 0;
      unit.activityLabel = 'Wraca odpocząć';
      return true;
    }
  }

  // 4. CITIZEN-TO-CITIZEN SOCIAL INTERACTIONS (skip active wartime soldiers so marching armies never freeze staring at each other!)
  if (
    !isSoldierOnCampaign &&
    !unit.isSwimming &&
    (unit.interactionCooldown ?? 0) <= 0 &&
    !unit.boardingBoatId &&
    (unit.workTimer ?? 0) <= 0
  ) {
    let partner: Unit | null = null;
    let bestD = 2.6;

    for (let i = 0; i < world.units.length; i++) {
      const other = world.units[i];
      if (
        other.id === unit.id ||
        other.koTimer > 0 ||
        other.onBoat ||
        other.isSwimming ||
        other.kingdomId === 0 ||
        (other.interactionTimer ?? 0) > 0 ||
        (other.interactionCooldown ?? 0) > 0 ||
        other.role === 'wild' ||
        other.role === 'monster'
      ) {
        continue;
      }
      // Don't pull wartime soldiers out of their march for idle chat!
      if (kingdom.wars.length > 0 && (other.role === 'soldier' || other.role === 'archer')) {
        continue;
      }
      // Must be same kingdom OR peaceful neighboring kingdom!
      const isSameKingdom = other.kingdomId === unit.kingdomId;
      const isPeacefulNeighbor = !isSameKingdom && !kingdom.wars.includes(other.kingdomId);
      if (!isSameKingdom && !isPeacefulNeighbor) continue;

      const d = Math.hypot(other.x - unit.x, other.y - unit.y);
      if (d < bestD && !hasSolidBarrierBetween(world, unit.x, unit.y, other.x, other.y)) {
        bestD = d;
        partner = other;
      }
    }

    if (partner) {
      const nearMarket = world.buildings.some(
        (b) => b.kind === 'market' && Math.hypot(b.tx + 0.5 - unit.x, b.ty + 0.5 - unit.y) <= 5.5
      );
      const bothWarriors =
        (unit.role === 'soldier' || unit.role === 'archer') &&
        (partner.role === 'soldier' || partner.role === 'archer');

      let kind: InteractionKind = 'chat';
      let label = 'Rozmawia z sąsiadem';
      let particleColor = '#e0f2fe';

      if ((unit.satiety ?? 80) > 65 && (partner.satiety ?? 80) < 48) {
        kind = 'gift';
        label = 'Dzieli się jedzeniem';
        particleColor = '#4ade80';
        partner.satiety = Math.min(100, (partner.satiety ?? 40) + 28);
        unit.satiety = Math.max(40, (unit.satiety ?? 80) - 8);
      } else if (bothWarriors && rng() < 0.65) {
        kind = 'spar';
        label = 'Trenuje walkę';
        particleColor = '#fca5a5';
        unit.energy = Math.max(20, (unit.energy ?? 75) - 6);
        partner.energy = Math.max(20, (partner.energy ?? 75) - 6);
      } else if (nearMarket || (unit.kingdomId !== partner.kingdomId && rng() < 0.7)) {
        kind = 'trade';
        label = 'Handluje na targu';
        particleColor = '#fde047';
        depositToKingdomPool(kingdom, 'gold', 2, 1.65);
      } else if ((unit.mood ?? 75) > 74 && (partner.mood ?? 75) > 74 && rng() < 0.5) {
        kind = 'cheer';
        label = 'Świętuje z przyjaciółmi';
        particleColor = '#f472b6';
      }

      // Grow genuine mutual friendship & relationship affinity!
      const baseAffinityGain = kind === 'gift' || kind === 'cheer' ? 22 : 16;
      const newAffinity = adjustRelationship(world, unit, partner, baseAffinityGain);

      // Compatible unpartnered adults with high affinity or close chemistry can fall in love & bond!
      if (
        canUnitsBondAsPartners(world, unit, partner) &&
        (newAffinity >= 52 || (newAffinity >= 36 && rng() < 0.38))
      ) {
        bondPartners(world, unit, partner);
        kind = 'courtship';
        label = `Związek z ${partner.name}`;
        particleColor = '#f43f5e';
      }

      const duration = 2.0;
      const cooldown = 9.5 + rng() * 8.5;

      unit.facing = partner.x >= unit.x ? 1 : -1;
      partner.facing = unit.x >= partner.x ? 1 : -1;

      unit.interactionKind = kind;
      unit.interactionTimer = duration;
      unit.interactionCooldown = cooldown;
      unit.interactionPartnerId = partner.id;
      unit.social = Math.min(100, (unit.social ?? 70) + 32);
      unit.mood = Math.min(100, (unit.mood ?? 70) + (kind === 'courtship' ? 24 : 12));
      unit.friendsCount = Math.max(
        unit.friendIds?.length ?? 0,
        Object.keys(unit.relationships ?? {}).length,
        (unit.friendsCount ?? 0) + 1
      );
      unit.activityLabel = kind === 'courtship' ? `Związek z ${partner.name}` : label;

      partner.interactionKind = kind;
      partner.interactionTimer = duration;
      partner.interactionCooldown = cooldown;
      partner.interactionPartnerId = unit.id;
      partner.social = Math.min(100, (partner.social ?? 70) + 32);
      partner.mood = Math.min(100, (partner.mood ?? 70) + (kind === 'courtship' ? 24 : 12));
      partner.friendsCount = Math.max(
        partner.friendIds?.length ?? 0,
        Object.keys(partner.relationships ?? {}).length,
        (partner.friendsCount ?? 0) + 1
      );
      partner.activityLabel = kind === 'courtship' ? `Związek z ${unit.name}` : label;

      const midX = (unit.x + partner.x) * 0.5;
      const midY = (unit.y + partner.y) * 0.5;
      hooks?.emitParticle?.(midX, midY - 0.5, 0, -3.8, particleColor, 1.9, 0.55);
      return true;
    }
  }

  // Update passive descriptive activity label
  if (unit.age < CHILD_ADULT_AGE) {
    unit.activityLabel = `Dorasta (${Math.floor(unit.age)} lat)`;
  } else if (unit.boardingBoatId) {
    unit.activityLabel = 'Wsiada na okręt desantowy';
  } else if ((unit.workTimer ?? 0) > 0) {
    unit.activityLabel = 'Pracuje dla królestwa';
  } else if (unit.role === 'soldier' || unit.role === 'archer') {
    unit.activityLabel = kingdom.wars.length > 0 ? 'Maszeruje na wojnę' : 'Patroluje granice';
  } else if (unit.role === 'king') {
    unit.activityLabel = 'Rządzi królestwem';
  } else {
    unit.activityLabel = 'Spokojny obchód';
  }

  return false;
}

/**
 * God Power / Inspector Action: Feast & Inspire!
 * Feeds, energizes, heals, and sparks joyful social cheers across an area or single unit.
 */
export function feedAndHealUnit(unit: Unit): void {
  unit.hp = unit.maxHp;
  unit.satiety = 100;
  unit.energy = 100;
  unit.mood = Math.min(100, (unit.mood ?? 75) + 25);
  unit.interactionKind = 'eat';
  unit.interactionTimer = 1.4;
  unit.activityLabel = 'Biesiaduje (dar Boga)';
}

export function inspireUnit(unit: Unit): void {
  unit.mood = 100;
  unit.social = 100;
  unit.energy = Math.min(100, (unit.energy ?? 70) + 35);
  unit.interactionKind = 'cheer';
  unit.interactionTimer = 1.8;
  unit.activityLabel = 'Zainspirowany';
}
