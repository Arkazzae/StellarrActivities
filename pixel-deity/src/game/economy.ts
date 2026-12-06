import type {
  Building,
  BuildingKind,
  Kingdom,
  ResourceType,
  TileData,
  Unit,
  WorldState,
} from './types.ts';
import { isTreeFlora } from './ecosystem.ts';
import { getWeatherProfile } from './weather.ts';
import { connectBuildingToRoadNetwork, connectKingdomRoadNetwork } from './roads.ts';
import { getMaxGearTier, hasTech, isBuildingUnlocked } from './tech.ts';
import { getLandmassId } from './pathfinding.ts';
import { isWalkableLand, isWaterTile, type Rng } from './worldGen.ts';

export interface ResourceCost {
  wood: number;
  stone: number;
  gold: number;
}

export const BUILDING_COSTS: Record<BuildingKind, ResourceCost> = {
  campfire: { wood: 0, stone: 0, gold: 0 },
  tent: { wood: 10, stone: 0, gold: 0 },
  house: { wood: 14, stone: 6, gold: 0 },
  hall: { wood: 22, stone: 14, gold: 8 },
  tower: { wood: 12, stone: 14, gold: 6 },
  port: { wood: 18, stone: 6, gold: 4 },
  windmill: { wood: 14, stone: 6, gold: 0 },
  mine: { wood: 14, stone: 8, gold: 0 },
  armory: { wood: 16, stone: 12, gold: 10 },
  market: { wood: 14, stone: 6, gold: 8 },
  pasture: { wood: 14, stone: 4, gold: 0 },
  academy: { wood: 18, stone: 18, gold: 16 },
  citadel: { wood: 26, stone: 28, gold: 24 },
};

export const FARM_TILE_COST: ResourceCost = { wood: 5, stone: 0, gold: 0 };
export const UPGRADE_COST: ResourceCost = { wood: 10, stone: 10, gold: 6 };
export const RECRUIT_COST: ResourceCost = { wood: 4, stone: 3, gold: 6 };
export const FORGE_GEAR_COST: ResourceCost = { wood: 4, stone: 8, gold: 8 };
export const BIRTH_FOOD_COST = 16;

export const RESOURCE_CAPS = {
  wood: 300,
  stone: 300,
  food: 300,
  gold: 300,
} as const;

export interface EconomyHooks {
  emitParticle?: (
    x: number,
    y: number,
    vx: number,
    vy: number,
    color: string,
    size: number,
    life: number
  ) => void;
  claimTerritory?: (world: WorldState, kingdomId: number, cx: number, cy: number, radius: number) => void;
  spawnCitizen?: (world: WorldState, kingdom: Kingdom, x: number, y: number, rng: Rng) => void;
  launchShip?: (
    world: WorldState,
    kingdom: Kingdom,
    port: Building,
    kind: 'fishing' | 'trade' | 'transport'
  ) => boolean;
  onBuild?: () => void;
}

export function canAfford(kingdom: Kingdom, cost: ResourceCost): boolean {
  return kingdom.wood >= cost.wood && kingdom.stone >= cost.stone && kingdom.gold >= cost.gold;
}

export function spendResources(kingdom: Kingdom, cost: ResourceCost): void {
  kingdom.wood = Math.max(0, kingdom.wood - cost.wood);
  kingdom.stone = Math.max(0, kingdom.stone - cost.stone);
  kingdom.gold = Math.max(0, kingdom.gold - cost.gold);
}

export function depositToKingdomPool(
  kingdom: Kingdom,
  type: ResourceType,
  amount: number,
  capMultiplier = 1
): void {
  if (amount <= 0) return;
  const maxCap = Math.round(RESOURCE_CAPS[type] * capMultiplier);
  if (type === 'wood') kingdom.wood = Math.min(maxCap, kingdom.wood + amount);
  else if (type === 'stone') kingdom.stone = Math.min(maxCap, kingdom.stone + amount);
  else if (type === 'food') kingdom.food = Math.min(maxCap, kingdom.food + amount);
  else if (type === 'gold') kingdom.gold = Math.min(maxCap, kingdom.gold + amount);
}

export function getResourceYield(
  tile: TileData,
  race: Kingdom['race']
): { type: ResourceType; amount: number; consumesFlora: boolean; leaveSapling?: boolean; particleColor: string } | null {
  if (tile.fire > 0) return null;

  if (isTreeFlora(tile.flora)) {
    // Elves harvest sustainably (leaving a sapling behind); Orcs & Humans chop hearty timber
    return {
      type: 'wood',
      amount: race === 'elves' ? 7 : 9,
      consumesFlora: true,
      leaveSapling: race === 'elves',
      particleColor: '#a16207',
    };
  }
  if (tile.flora === 'bush') {
    return {
      type: 'food',
      amount: race === 'elves' ? 12 : 10,
      consumesFlora: true,
      particleColor: '#ef4444',
    };
  }
  if (tile.flora === 'farm') {
    return {
      type: 'food',
      amount: race === 'humans' ? 11 : 9,
      consumesFlora: false,
      particleColor: '#facc15',
    };
  }
  if (tile.flora === 'stone_ore') {
    return {
      type: 'stone',
      amount: race === 'dwarves' ? 15 : 10,
      consumesFlora: true,
      particleColor: '#94a3b8',
    };
  }
  if (tile.flora === 'gold_ore') {
    return {
      type: 'gold',
      amount: race === 'dwarves' ? 16 : 12,
      consumesFlora: true,
      particleColor: '#fde047',
    };
  }
  if (tile.type === 'hills' && tile.flora === 'none') {
    // Surface stone quarrying when no ore deposits remain nearby
    return {
      type: 'stone',
      amount: race === 'dwarves' ? 7 : 5,
      consumesFlora: false,
      particleColor: '#cbd5e1',
    };
  }

  return null;
}

/**
 * Decides which resource the kingdom needs most right now so villagers naturally
 * balance woodcutting, foraging/farming, stone mining, and gold mining.
 */
export function pickDesiredResourceOrder(kingdom: Kingdom, hasHall: boolean): ResourceType[] {
  const needsFood = kingdom.food < Math.max(24, kingdom.population * 2.5);
  const needsWood = kingdom.wood < 28;
  const needsStone = kingdom.stone < (hasHall ? 20 : 18);
  const needsGold = kingdom.gold < 18;

  const scores: Array<{ type: ResourceType; score: number }> = [
    { type: 'food', score: (needsFood ? 100 : 30) - kingdom.food * 0.6 },
    { type: 'wood', score: (needsWood ? 92 : 34) - kingdom.wood * 0.55 },
    { type: 'stone', score: (needsStone ? 76 : 26) - kingdom.stone * 0.5 },
    { type: 'gold', score: (needsGold ? 64 : 22) - kingdom.gold * 0.45 },
  ];

  // Race affinities: Dwarves love mining stone/gold, Elves love berries/timber, Humans love farming
  if (kingdom.race === 'dwarves') {
    scores[2].score += 14;
    scores[3].score += 14;
  } else if (kingdom.race === 'elves') {
    scores[0].score += 8;
    scores[1].score += 8;
  }

  scores.sort((a, b) => b.score - a.score);
  return scores.map((s) => s.type);
}

function tileMatchesResource(tile: TileData, want: ResourceType, allowHillQuarry: boolean): boolean {
  if (tile.fire > 0) return false;
  if (want === 'wood') return isTreeFlora(tile.flora);
  if (want === 'food') return tile.flora === 'bush' || tile.flora === 'farm';
  if (want === 'stone') return tile.flora === 'stone_ore' || (allowHillQuarry && tile.type === 'hills' && tile.flora === 'none');
  if (want === 'gold') return tile.flora === 'gold_ore';
  return false;
}

/**
 * Finds the nearest reachable harvestable resource tile around the villager & kingdom.
 */
export function findResourceNode(
  world: WorldState,
  unit: Unit,
  kingdom: Kingdom,
  desiredOrder: ResourceType[],
  maxRadius = 18
): { tx: number; ty: number; type: ResourceType } | null {
  const cx = Math.floor(unit.x);
  const cy = Math.floor(unit.y);
  const { width, height, tiles } = world;
  const unitRegion = getLandmassId(world, unit.x, unit.y);

  // Prefer nodes inside or close to the kingdom's island/territory
  const minX = Math.max(2, cx - maxRadius);
  const maxX = Math.min(width - 3, cx + maxRadius);
  const minY = Math.max(2, cy - maxRadius);
  const maxY = Math.min(height - 3, cy + maxRadius);

  // Track tiles already targeted by other villagers of this kingdom so citizens fan out cleanly across trees, bushes & ores!
  const claimedKeys = new Set<number>();
  for (let i = 0; i < world.units.length; i++) {
    const other = world.units[i];
    if (other.id === unit.id || other.koTimer > 0 || other.kingdomId !== kingdom.id) continue;
    const ox = other.gatherTx ?? -1;
    const oy = other.gatherTy ?? -1;
    if (ox >= 0 && oy >= 0) claimedKeys.add(oy * width + ox);
  }

  // First pass: look for actual flora/ore nodes (trees, bushes, farms, stone_ore, gold_ore)
  for (let p = 0; p < desiredOrder.length; p++) {
    const want = desiredOrder[p];
    let bestTx = -1;
    let bestTy = -1;
    let bestScore = Infinity;

    for (let ty = minY; ty <= maxY; ty++) {
      const rowOff = ty * width;
      for (let tx = minX; tx <= maxX; tx++) {
        const idx = rowOff + tx;
        const tile = tiles[idx];
        if (!tileMatchesResource(tile, want, false)) continue;
        // Skip nodes separated by deep ocean or mountain walls
        if (unitRegion > 0 && getLandmassId(world, tx + 0.5, ty + 0.5) !== unitRegion) continue;
        // Stay within reasonable range of capital so villagers don't wander too far
        const capDist = Math.hypot(tx - kingdom.capitalX, ty - kingdom.capitalY);
        if (capDist > maxRadius + 6) continue;

        // Avoid double-booking a single-harvest node when another villager is already heading there
        if (tile.flora !== 'farm' && claimedKeys.has(idx)) continue;

        const d = Math.hypot(tx + 0.5 - unit.x, ty + 0.5 - unit.y);
        // Slightly prefer nodes inside own territory
        const score = d + (tile.kingdomId === kingdom.id ? 0 : 2.5);
        if (score < bestScore) {
          bestScore = score;
          bestTx = tx;
          bestTy = ty;
        }
      }
    }

    if (bestTx !== -1) {
      return { tx: bestTx, ty: bestTy, type: want };
    }
  }

  // Allow villagers seeking food to tend stocked kingdom pastures (milk/wool/meat without slaughtering herd!)
  if (desiredOrder[0] === 'food' || desiredOrder[1] === 'food') {
    const myPastures = world.buildings.filter((b) => b.kingdomId === kingdom.id && b.kind === 'pasture');
    for (const pen of myPastures) {
      if (unitRegion > 0 && getLandmassId(world, pen.tx + 0.5, pen.ty + 0.5) !== unitRegion) continue;
      const hasAnimals = world.units.some((u) => u.koTimer <= 0 && u.pastureId === pen.id);
      if (!hasAnimals) continue;
      const d = Math.hypot(pen.tx + 0.5 - unit.x, pen.ty + 0.5 - unit.y);
      if (d <= maxRadius + 6) {
        return { tx: pen.tx, ty: pen.ty, type: 'food' };
      }
    }
  }

  // Also allow villagers seeking stone or gold to work their kingdom's deep mine shafts!
  const myMines = world.buildings.filter((b) => b.kingdomId === kingdom.id && b.kind === 'mine');
  if (myMines.length > 0 && (desiredOrder[0] === 'stone' || desiredOrder[0] === 'gold' || desiredOrder[1] === 'stone' || desiredOrder[1] === 'gold')) {
    let bestMine: Building | null = null;
    let bestDist = Infinity;
    for (const m of myMines) {
      if (unitRegion > 0 && getLandmassId(world, m.tx + 0.5, m.ty + 0.5) !== unitRegion) continue;
      const d = Math.hypot(m.tx + 0.5 - unit.x, m.ty + 0.5 - unit.y);
      if (d < bestDist && d <= maxRadius + 6) {
        bestDist = d;
        bestMine = m;
      }
    }
    if (bestMine) {
      const wantType: ResourceType =
        kingdom.gold < kingdom.stone ? 'gold' : 'stone';
      return { tx: bestMine.tx, ty: bestMine.ty, type: wantType };
    }
  }

  // Fallback pass: allow quarrying surface hills if kingdom needs stone and no stone_ore exists nearby
  if (desiredOrder.includes('stone')) {
    let bestTx = -1;
    let bestTy = -1;
    let bestD = Infinity;
    for (let ty = minY; ty <= maxY; ty++) {
      const rowOff = ty * width;
      for (let tx = minX; tx <= maxX; tx++) {
        const tile = tiles[rowOff + tx];
        if (!tileMatchesResource(tile, 'stone', true)) continue;
        if (unitRegion > 0 && getLandmassId(world, tx + 0.5, ty + 0.5) !== unitRegion) continue;
        const capDist = Math.hypot(tx - kingdom.capitalX, ty - kingdom.capitalY);
        if (capDist > maxRadius + 4) continue;
        const d = Math.hypot(tx + 0.5 - unit.x, ty + 0.5 - unit.y);
        if (d < bestD) {
          bestD = d;
          bestTx = tx;
          bestTy = ty;
        }
      }
    }
    if (bestTx !== -1) {
      return { tx: bestTx, ty: bestTy, type: 'stone' };
    }
  }

  return null;
}

function getNearestDropoff(world: WorldState, unit: Unit, kingdom: Kingdom): { x: number; y: number } {
  const unitRegion = getLandmassId(world, unit.x, unit.y);
  let bestX = kingdom.capitalX + 0.5;
  let bestY = kingdom.capitalY + 0.5;
  let bestD =
    unitRegion > 0 && getLandmassId(world, bestX, bestY) !== unitRegion
      ? Infinity
      : Math.hypot(bestX - unit.x, bestY - unit.y);

  for (let i = 0; i < world.buildings.length; i++) {
    const b = world.buildings[i];
    if (b.kingdomId !== kingdom.id) continue;
    if (b.kind !== 'hall' && b.kind !== 'campfire' && b.kind !== 'house' && b.kind !== 'market' && b.kind !== 'windmill') {
      continue;
    }
    if (unitRegion > 0 && getLandmassId(world, b.tx + 0.5, b.ty + 0.5) !== unitRegion) continue;
    const d = Math.hypot(b.tx + 0.5 - unit.x, b.ty + 0.5 - unit.y);
    // Prefer hall/campfire/market/windmill over ordinary houses
    const weighted = b.kind === 'house' ? d + 3 : d;
    if (weighted < bestD) {
      bestD = weighted;
      bestX = b.tx + 0.5;
      bestY = b.ty + 0.5;
    }
  }

  return { x: bestX, y: bestY };
}

/**
 * Drives a peaceful villager's real resource-gathering loop:
 * 1. If carrying resources -> walk back to Hall/Campfire and deposit into Kingdom Pool!
 * 2. If assigned a resource tile -> walk to it, swing axe/pickaxe (`workTimer`), harvest the tile, pick up bundle!
 * 3. Otherwise -> scan nearby trees, bushes, farms, stone ore, gold ore (or hills) based on kingdom demand!
 *
 * Returns true if this villager is actively controlled by a gathering/delivery task.
 */
export function stepVillagerGathering(
  world: WorldState,
  unit: Unit,
  kingdom: Kingdom,
  dt: number,
  rng: Rng,
  hooks?: EconomyHooks
): boolean {
  if (unit.role !== 'villager' && unit.role !== 'king') return false;
  // Kings occasionally help forage/build when village is tiny (< 5 pop), otherwise focus on ruling
  if (unit.role === 'king' && kingdom.population >= 5) return false;

  const carryType = unit.carryType ?? null;
  const carryAmount = unit.carryAmount ?? 0;

  // 1. Carrying resources -> return to Hall / Campfire / Market and deposit into Kingdom Pool
  if (carryType && carryAmount > 0) {
    const drop = getNearestDropoff(world, unit, kingdom);
    unit.targetX = drop.x;
    unit.targetY = drop.y;
    const dist = Math.hypot(drop.x - unit.x, drop.y - unit.y);
    if (dist <= 1.85) {
      const hasMarket = world.buildings.some((b) => b.kingdomId === kingdom.id && b.kind === 'market');
      depositToKingdomPool(kingdom, carryType, carryAmount, hasMarket ? 1.65 : 1);
      const glintColor =
        carryType === 'gold'
          ? '#fde047'
          : carryType === 'wood'
            ? '#d97706'
            : carryType === 'stone'
              ? '#cbd5e1'
              : '#4ade80';
      hooks?.emitParticle?.(drop.x, drop.y - 0.5, (rng() - 0.5) * 1.8, -4.2, glintColor, 2.0, 0.55);
      unit.carryType = null;
      unit.carryAmount = 0;
      unit.gatherTx = -1;
      unit.gatherTy = -1;
      unit.aiTimer = 0.25;
    }
    return true;
  }

  // 2. Active gathering assignment -> walk up to node (or deep mine shaft!) & harvest it
  const gtx = unit.gatherTx ?? -1;
  const gty = unit.gatherTy ?? -1;
  if (gtx >= 0 && gtx < world.width && gty >= 0 && gty < world.height) {
    const tile = world.tiles[gty * world.width + gtx];
    const mineHere = world.buildings.find(
      (b) => b.kingdomId === kingdom.id && b.kind === 'mine' && b.tx === gtx && b.ty === gty
    );
    const pastureHere = world.buildings.find(
      (b) => b.kingdomId === kingdom.id && b.kind === 'pasture' && b.tx === gtx && b.ty === gty
    );
    const hasWindmill = world.buildings.some((b) => b.kingdomId === kingdom.id && b.kind === 'windmill');

    const info = mineHere
      ? {
          type: (kingdom.gold < kingdom.stone ? 'gold' : 'stone') as ResourceType,
          amount:
            kingdom.gold < kingdom.stone
              ? kingdom.race === 'dwarves'
                ? 14
                : 10
              : kingdom.race === 'dwarves'
                ? 16
                : 12,
          consumesFlora: false,
          particleColor: kingdom.gold < kingdom.stone ? '#fde047' : '#cbd5e1',
        }
      : pastureHere
        ? {
            type: 'food' as ResourceType,
            amount: 14,
            consumesFlora: false,
            particleColor: '#fef3c7',
          }
        : getResourceYield(tile, kingdom.race);

    if (!info) {
      // Someone else harvested or burned it first — pivot immediately to the next node
      unit.gatherTx = -1;
      unit.gatherTy = -1;
      unit.workTimer = 0;
      unit.aiTimer = 0;
      return false;
    }

    const txCenter = gtx + 0.5;
    const tyCenter = gty + 0.5;
    const dist = Math.hypot(txCenter - unit.x, tyCenter - unit.y);

    if (dist > 1.55) {
      unit.targetX = txCenter;
      unit.targetY = tyCenter;
      unit.workTimer = 0;
      return true;
    }

    // Arrived at resource node: brake cleanly to a halt and actively chop/mine/forage!
    unit.targetX = unit.x;
    unit.targetY = unit.y;
    unit.vx = 0;
    unit.vy = 0;
    unit.facing = txCenter >= unit.x ? 1 : -1;

    const currentWork = (unit.workTimer ?? 0) + dt;
    unit.workTimer = currentWork;

    // Emit crisp woodchips / ore sparks / berry leaves while harvesting
    if (rng() < dt * 4.5) {
      hooks?.emitParticle?.(
        txCenter,
        tyCenter - 0.2,
        (rng() - 0.5) * 4.5,
        -3.5 - rng() * 2.5,
        info.particleColor,
        1.7,
        0.38
      );
    }

    const weather = getWeatherProfile(world);
    const baseHarvestDuration = info.type === 'gold' || info.type === 'stone' ? 1.05 : 0.8;
    const harvestDuration =
      tile.flora === 'farm'
        ? baseHarvestDuration / Math.max(0.4, weather.cropGrowthMult)
        : baseHarvestDuration;
    if (currentWork >= harvestDuration) {
      // Consume flora node (trees, bushes, ore veins) — farms, mines & hill quarries remain reusable
      if (info.consumesFlora) {
        const reseedTree = info.leaveSapling || (info.type === 'wood' && rng() < 0.55);
        tile.flora = reseedTree ? 'sapling' : 'none';
        world.floraDirty = true;
      }
      // Bonus stone chip when mining gold ore; bonus wool/leather gold when tending a pasture!
      if (tile.flora === 'none' && info.type === 'gold') {
        depositToKingdomPool(kingdom, 'stone', 3);
      } else if (pastureHere) {
        depositToKingdomPool(kingdom, 'gold', 4);
      }

      // Windmill, Royal Granaries tech, and Global Weather shape farm & pasture harvest output!
      let finalAmount =
        tile.flora === 'farm' && hasWindmill ? info.amount + 4 : info.amount;
      if ((tile.flora === 'farm' || pastureHere) && hasTech(kingdom, 'grand_granaries')) {
        finalAmount = Math.round(finalAmount * 1.4);
      }
      if (tile.flora === 'farm') {
        finalAmount = Math.max(3, Math.round(finalAmount * weather.cropYieldMult));
      }

      // Pick up bundle to carry back to village pool
      unit.carryType = info.type;
      unit.carryAmount = finalAmount;
      unit.gatherTx = -1;
      unit.gatherTy = -1;
      unit.workTimer = 0;

      // Harvest burst particles
      for (let p = 0; p < 3; p++) {
        hooks?.emitParticle?.(
          txCenter,
          tyCenter - 0.15,
          (rng() - 0.5) * 6,
          -4 - rng() * 3,
          info.particleColor,
          1.9,
          0.45
        );
      }
    }
    return true;
  }

  // 3. Idle villager -> pick a needed resource node on the map
  if (unit.aiTimer <= 0) {
    const hasHall = world.buildings.some((b) => b.kingdomId === kingdom.id && b.kind === 'hall');
    const desired = pickDesiredResourceOrder(kingdom, hasHall);
    // Slight variety so not every single villager chases the identical resource type at once
    if (rng() < 0.35 && desired.length >= 2) {
      const tmp = desired[0];
      desired[0] = desired[1];
      desired[1] = tmp;
    }

    const node = findResourceNode(world, unit, kingdom, desired, 18);
    if (node) {
      unit.gatherTx = node.tx;
      unit.gatherTy = node.ty;
      unit.targetX = node.tx + 0.5;
      unit.targetY = node.ty + 0.5;
      unit.aiTimer = 3.0 + rng() * 2.0;
      return true;
    }
  }

  return false;
}

export function computeHousingCapacity(buildings: Building[]): number {
  let cap = 4;
  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    if (b.kind === 'tent') cap += 3;
    else if (b.kind === 'house') cap += 3 + b.level;
    else if (b.kind === 'hall') cap += 6 + b.level;
    else if (b.kind === 'tower') cap += 1;
    else if (b.kind === 'academy') cap += 2;
    else if (b.kind === 'citadel') cap += 8 + b.level;
  }
  return Math.min(54, cap);
}

function countKingdomFarms(world: WorldState, kingdom: Kingdom): number {
  const minX = Math.max(1, kingdom.capitalX - 12);
  const maxX = Math.min(world.width - 2, kingdom.capitalX + 12);
  const minY = Math.max(1, kingdom.capitalY - 12);
  const maxY = Math.min(world.height - 2, kingdom.capitalY + 12);
  let count = 0;
  for (let ty = minY; ty <= maxY; ty++) {
    const rowOff = ty * world.width;
    for (let tx = minX; tx <= maxX; tx++) {
      if (world.tiles[rowOff + tx].flora === 'farm') count++;
    }
  }
  return count;
}

function tillFarmsAround(
  world: WorldState,
  kingdom: Kingdom,
  cx: number,
  cy: number,
  maxPlots: number,
  hooks?: EconomyHooks
): number {
  let planted = 0;
  for (let dy = -2; dy <= 2 && planted < maxPlots; dy++) {
    for (let dx = -2; dx <= 2 && planted < maxPlots; dx++) {
      if (Math.abs(dx) <= 1 && Math.abs(dy) <= 1 && (dx === 0 || dy === 0)) continue;
      const fx = cx + dx;
      const fy = cy + dy;
      if (fx < 3 || fx >= world.width - 3 || fy < 3 || fy >= world.height - 3) continue;
      const tile = world.tiles[fy * world.width + fx];
      if (tile.type !== 'grass' || tile.flora !== 'none') continue;
      if (tile.biome === 'snow' || tile.biome === 'infernal' || tile.biome === 'corrupted') continue;
      if (world.buildings.some((b) => Math.hypot(b.tx - fx, b.ty - fy) < 1.35)) continue;
      tile.flora = 'farm';
      tile.kingdomId = kingdom.id;
      world.terrainDirty = true;
      hooks?.emitParticle?.(fx + 0.5, fy + 0.5, 0, -3.2, '#facc15', 1.8, 0.45);
      planted++;
    }
  }
  return planted;
}

function tryPlantKingdomFarm(
  world: WorldState,
  kingdom: Kingdom,
  rng: Rng,
  hooks?: EconomyHooks
): boolean {
  if (kingdom.researchedTechs && !hasTech(kingdom, 'agriculture')) return false;
  if (!canAfford(kingdom, FARM_TILE_COST)) return false;

  // Prefer expanding neatly around an existing windmill if the kingdom has one
  const windmill = world.buildings.find((b) => b.kingdomId === kingdom.id && b.kind === 'windmill');
  const originX = windmill ? windmill.tx : kingdom.capitalX;
  const originY = windmill ? windmill.ty : kingdom.capitalY;

  for (let attempt = 0; attempt < 22; attempt++) {
    const rad = windmill ? 1.5 + rng() * 3.5 : 2 + rng() * 7;
    const ang = rng() * Math.PI * 2;
    const fx = Math.round(originX + Math.cos(ang) * rad);
    const fy = Math.round(originY + Math.sin(ang) * rad);
    if (fx < 3 || fx >= world.width - 3 || fy < 3 || fy >= world.height - 3) continue;

    const tile = world.tiles[fy * world.width + fx];
    if (tile.type !== 'grass' || tile.flora !== 'none') continue;
    if (tile.biome === 'snow' || tile.biome === 'infernal' || tile.biome === 'corrupted') continue;
    const occupied = world.buildings.some((b) => Math.hypot(b.tx - fx, b.ty - fy) < 1.5);
    if (occupied) continue;

    spendResources(kingdom, FARM_TILE_COST);
    tile.flora = 'farm';
    tile.kingdomId = kingdom.id;
    world.terrainDirty = true;
    hooks?.emitParticle?.(fx + 0.5, fy + 0.5, 0, -3.5, '#facc15', 2.0, 0.5);
    return true;
  }

  return false;
}

export function forgeEquipmentAtArmory(
  world: WorldState,
  kingdom: Kingdom,
  armory: Building,
  rng: Rng,
  hooks?: EconomyHooks
): Unit | null {
  if (!canAfford(kingdom, FORGE_GEAR_COST)) return null;
  const maxTier = getMaxGearTier(kingdom, true);
  if (maxTier <= 0) return null;

  // Pick a soldier, archer, or king with lowest combined gear tier below the kingdom's tech cap
  const candidates = world.units
    .filter(
      (u) =>
        u.koTimer <= 0 &&
        u.kingdomId === kingdom.id &&
        (u.role === 'soldier' || u.role === 'archer' || u.role === 'king') &&
        ((u.weaponTier ?? 0) < maxTier || (u.armorTier ?? 0) < maxTier)
    )
    .sort(
      (a, b) =>
        (a.weaponTier ?? 0) + (a.armorTier ?? 0) - ((b.weaponTier ?? 0) + (b.armorTier ?? 0))
    );

  if (candidates.length === 0) return null;
  const recipient = candidates[0];
  spendResources(kingdom, FORGE_GEAR_COST);

  const wTier = recipient.weaponTier ?? 0;
  const aTier = recipient.armorTier ?? 0;

  // Alternate forging weapon & armor upgrades up to the kingdom's researched Epoch cap!
  if (wTier <= aTier && wTier < maxTier) {
    recipient.weaponTier = wTier + 1;
    recipient.damage += 7;
  } else if (aTier < maxTier) {
    recipient.armorTier = aTier + 1;
    recipient.maxHp += 28;
    recipient.hp = Math.min(recipient.maxHp, recipient.hp + 28);
  }

  // Forge sparks at the Armory anvil + metallic glint on the newly geared warrior!
  for (let p = 0; p < 5; p++) {
    hooks?.emitParticle?.(
      armory.tx + 0.5,
      armory.ty + 0.3,
      (rng() - 0.5) * 6,
      -4.5 - rng() * 3,
      p % 2 === 0 ? '#f97316' : '#fef08a',
      1.9,
      0.45
    );
  }
  hooks?.emitParticle?.(
    recipient.x,
    recipient.y - 0.4,
    0,
    -4.5,
    maxTier >= 3 ? '#7dd3fc' : maxTier === 2 ? '#e2e8f0' : '#f59e0b',
    2.1,
    0.55
  );
  return recipient;
}

function tryUpgradeKingdomBuilding(
  kingdom: Kingdom,
  myBuildings: Building[],
  rng: Rng,
  hooks?: EconomyHooks
): boolean {
  if (!canAfford(kingdom, UPGRADE_COST)) return false;

  const canBuildHouse = isBuildingUnlocked(kingdom, 'house');
  // Upgrade tents into proper houses (once Masonry is researched), or level up houses/halls up to level 3
  const candidates = myBuildings.filter(
    (b) =>
      (b.kind === 'tent' && canBuildHouse) ||
      ((b.kind === 'house' || b.kind === 'hall' || b.kind === 'citadel') && b.level < 3)
  );
  if (candidates.length === 0) return false;

  const target = candidates[Math.floor(rng() * candidates.length)];
  spendResources(kingdom, UPGRADE_COST);
  if (target.kind === 'tent') {
    target.kind = 'house';
    target.level = 1;
    target.maxHp = 150;
    target.hp = target.maxHp;
  } else {
    target.level += 1;
    target.maxHp += 50;
    target.hp = target.maxHp;
  }
  hooks?.onBuild?.();
  for (let p = 0; p < 5; p++) {
    hooks?.emitParticle?.(
      target.tx + 0.5,
      target.ty + 0.2,
      (rng() - 0.5) * 6,
      -5 - rng() * 3,
      '#fde047',
      2.0,
      0.55
    );
  }
  return true;
}

function chooseNextBuildingKind(
  kingdom: Kingdom,
  existing: Building[],
  rng: Rng
): BuildingKind | null {
  const hasHall = existing.some((b) => b.kind === 'hall');
  const hasPort = existing.some((b) => b.kind === 'port');
  const hasWindmill = existing.some((b) => b.kind === 'windmill');
  const hasMine = existing.some((b) => b.kind === 'mine');
  const hasArmory = existing.some((b) => b.kind === 'armory');
  const hasMarket = existing.some((b) => b.kind === 'market');
  const hasAcademy = existing.some((b) => b.kind === 'academy');
  const hasCitadel = existing.some((b) => b.kind === 'citadel');
  const pastureCount = existing.filter((b) => b.kind === 'pasture').length;
  const houseCount = existing.filter((b) => b.kind === 'house' || b.kind === 'tent').length;
  const towerCount = existing.filter((b) => b.kind === 'tower').length;

  const priority: BuildingKind[] = [];
  if (!hasCitadel && hasHall) priority.push('citadel');
  if (!hasAcademy && hasHall) priority.push('academy');
  if (!hasHall && existing.length >= 2) priority.push('hall');
  if (houseCount < 2) priority.push('house', 'tent');
  if (!hasWindmill && existing.length >= 2) priority.push('windmill');
  if (pastureCount < 1 && existing.length >= 2) priority.push('pasture');
  if (!hasMine && existing.length >= 2) priority.push('mine');
  if (!hasPort && existing.length >= 3) priority.push('port');
  if (!hasArmory && hasHall) priority.push('armory');
  if (!hasMarket && hasHall) priority.push('market');
  if (pastureCount < 2 && hasHall && rng() < 0.25) priority.push('pasture');
  if (towerCount < 2 && hasHall && rng() < 0.38) priority.push('tower');
  priority.push('house', 'tent');

  for (const kind of priority) {
    if (!isBuildingUnlocked(kingdom, kind)) continue;
    if (canAfford(kingdom, BUILDING_COSTS[kind])) {
      return kind;
    }
  }
  return null;
}

export function tryConstructFromPool(
  world: WorldState,
  kingdom: Kingdom,
  existing: Building[],
  rng: Rng,
  hooks?: EconomyHooks
): Building | null {
  const desiredKind = chooseNextBuildingKind(kingdom, existing, rng);
  if (!desiredKind) return null;

  const cost = BUILDING_COSTS[desiredKind];

  // Pick a construction anchor city (capital or secondary city with fewer buildings!)
  const myCities = (world.cities ?? []).filter((c) => c.kingdomId === kingdom.id);
  let anchorX = kingdom.capitalX;
  let anchorY = kingdom.capitalY;
  let anchorCityId: number | undefined;
  if (myCities.length > 0) {
    let chosenCity = myCities[0];
    if (myCities.length > 1 && desiredKind !== 'citadel' && desiredKind !== 'academy') {
      // Favor growing secondary cities that have fewer buildings around them
      const sorted = [...myCities].sort((a, b) => {
        const ca = existing.filter((eb) => eb.cityId === a.id).length;
        const cb = existing.filter((eb) => eb.cityId === b.id).length;
        return ca - cb;
      });
      chosenCity = rng() < 0.65 ? sorted[0] : myCities[Math.floor(rng() * myCities.length)];
    }
    anchorX = chosenCity.tx;
    anchorY = chosenCity.ty;
    anchorCityId = chosenCity.id;
  }

  for (let attempt = 0; attempt < 34; attempt++) {
    const maxRad = desiredKind === 'port' || desiredKind === 'mine' ? 14 : 10;
    const rad = 2 + rng() * maxRad;
    const ang = rng() * Math.PI * 2;
    const bx = Math.round(anchorX + Math.cos(ang) * rad);
    const by = Math.round(anchorY + Math.sin(ang) * rad);
    if (bx < 3 || bx >= world.width - 3 || by < 3 || by >= world.height - 3) continue;

    const tile = world.tiles[by * world.width + bx];

    if (desiredKind === 'mine') {
      // Mines build right on rocky hills or grass adjacent to hills/ore!
      const isHillOrOre =
        tile.type === 'hills' ||
        (tile.type === 'grass' && (tile.flora === 'stone_ore' || tile.flora === 'gold_ore'));
      if (!isHillOrOre) {
        if (attempt < 24 || !isWalkableLand(tile.type)) continue;
      }
    } else {
      if (!isWalkableLand(tile.type) || tile.type === 'hills') continue;
    }

    if (desiredKind === 'port') {
      let waterNeighbor = false;
      for (let dy = -1; dy <= 1 && !waterNeighbor; dy++) {
        for (let dx = -1; dx <= 1 && !waterNeighbor; dx++) {
          const nt = world.tiles[(by + dy) * world.width + (bx + dx)];
          if (nt && isWaterTile(nt.type)) waterNeighbor = true;
        }
      }
      if (!waterNeighbor) continue;
    }

    const occupied = world.buildings.some((b) => Math.hypot(b.tx - bx, b.ty - by) < 2.2);
    if (occupied) continue;

    spendResources(kingdom, cost);
    tile.flora = 'none';
    tile.road = 0;
    world.floraDirty = true;

    const maxHp =
      desiredKind === 'citadel'
        ? 420
        : desiredKind === 'academy'
          ? 260
          : desiredKind === 'hall'
            ? 240
            : desiredKind === 'tower' || desiredKind === 'armory'
              ? 190
              : desiredKind === 'mine' || desiredKind === 'market' || desiredKind === 'windmill'
                ? 160
                : desiredKind === 'house' || desiredKind === 'pasture'
                  ? 150
                  : 115;

    const building: Building = {
      id: world.nextId++,
      kind: desiredKind,
      race: kingdom.race,
      kingdomId: kingdom.id,
      cityId: anchorCityId,
      tx: bx,
      ty: by,
      hp: maxHp,
      maxHp,
      level: desiredKind === 'citadel' ? 3 : desiredKind === 'hall' || desiredKind === 'academy' ? 2 : 1,
      hitFlash: 0,
    };
    world.buildings.push(building);

    // Connect the new building into the kingdom's organic pathfinding road network!
    connectBuildingToRoadNetwork(world, kingdom, building, existing);

    // Special instant economic setup for Windmills & Shipyards!
    if (desiredKind === 'windmill') {
      tillFarmsAround(world, kingdom, bx, by, 4, hooks);
    } else if (desiredKind === 'port') {
      hooks?.launchShip?.(world, kingdom, building, 'fishing');
    }

    return building;
  }

  return null;
}

/**
 * Pool-driven Kingdom Development Step:
 * Kingdoms build crops/windmills, deep mines, armories, markets, shipyards & fleets,
 * upgrade homes, forge weapon/armor tiers, grow pop, and recruit troops strictly from their pool!
 */
export function stepKingdomEconomy(
  world: WorldState,
  kingdom: Kingdom,
  dt: number,
  rng: Rng,
  hooks?: EconomyHooks
): void {
  if (kingdom.population <= 0) return;

  // Tiny emergency foraging floor ONLY if completely starving on barren land (< 6 food),
  // so 95%+ of resources strictly come from real citizen gathering & fishing!
  if (kingdom.food < 6) {
    kingdom.food = Math.min(6, kingdom.food + 0.15 * dt);
  }

  const myBuildings = world.buildings.filter((b) => b.kingdomId === kingdom.id);
  const myPort = myBuildings.find((b) => b.kind === 'port') ?? null;
  const myArmory = myBuildings.find((b) => b.kind === 'armory') ?? null;
  const hasMarket = myBuildings.some((b) => b.kind === 'market');

  // 1. Construction, Farm Tilling, Ship Commissioning & Armory Forging from the gathered resource pool
  kingdom.buildCooldown -= dt;
  if (kingdom.buildCooldown <= 0) {
    kingdom.buildCooldown = 4.0 + rng() * 3.2;

    const farmCount = countKingdomFarms(world, kingdom);
    const needsMoreFarms = farmCount < Math.min(10, Math.ceil(kingdom.population * 0.6));

    // Check if our shipyard should commission a new vessel (fishing -> transport -> trade)
    let commissionedShip = false;
    if (myPort && hooks?.launchShip) {
      const myBoats = world.boats.filter((b) => b.kingdomId === kingdom.id);
      const hasFishing = myBoats.some((b) => b.kind === 'fishing');
      const hasTransport = myBoats.some((b) => b.kind === 'transport');
      const hasTrade = myBoats.some((b) => b.kind === 'trade');

      const hasPeacefulPartner = world.kingdoms.some(
        (other) => other.id !== kingdom.id && !kingdom.wars.includes(other.id)
      );

      if (!hasTransport && kingdom.population >= 6 && canAfford(kingdom, { wood: 22, stone: 4, gold: 10 })) {
        if (hooks.launchShip(world, kingdom, myPort, 'transport')) {
          spendResources(kingdom, { wood: 22, stone: 4, gold: 10 });
          commissionedShip = true;
          hooks.onBuild?.();
        }
      } else if (
        !hasTrade &&
        (hasMarket || hasPeacefulPartner) &&
        canAfford(kingdom, { wood: 18, stone: 0, gold: 10 })
      ) {
        if (hooks.launchShip(world, kingdom, myPort, 'trade')) {
          spendResources(kingdom, { wood: 18, stone: 0, gold: 10 });
          commissionedShip = true;
          hooks.onBuild?.();
        }
      } else if (!hasFishing && canAfford(kingdom, { wood: 14, stone: 0, gold: 4 })) {
        if (hooks.launchShip(world, kingdom, myPort, 'fishing')) {
          spendResources(kingdom, { wood: 14, stone: 0, gold: 4 });
          commissionedShip = true;
          hooks.onBuild?.();
        }
      }
    }

    const myCityCount = Math.max(
      1,
      (world.cities ?? []).filter((c) => c.kingdomId === kingdom.id).length
    );
    const maxBuildings = 16 + myCityCount * 10;

    if (commissionedShip) {
      // Shipyard launched a new vessel from the pool!
    } else if (myArmory && rng() < 0.42 && forgeEquipmentAtArmory(world, kingdom, myArmory, rng, hooks)) {
      // Armory forged upgraded weapon or armor tier for a warrior!
    } else if (needsMoreFarms && kingdom.food < 36 && tryPlantKingdomFarm(world, kingdom, rng, hooks)) {
      // Planted a productive wheat field using gathered wood!
    } else if (myBuildings.length >= 5 && rng() < 0.25 && tryUpgradeKingdomBuilding(kingdom, myBuildings, rng, hooks)) {
      // Upgraded an existing tent/house using gathered wood + stone + gold!
    } else if (myBuildings.length < maxBuildings) {
      const built = tryConstructFromPool(world, kingdom, myBuildings, rng, hooks);
      if (built) {
        myBuildings.push(built);
        hooks?.claimTerritory?.(world, kingdom.id, built.tx, built.ty, 6);
        hooks?.onBuild?.();
      } else if (rng() < 0.3) {
        // Keep street network connected & upgraded when waiting on resources
        connectKingdomRoadNetwork(world, kingdom);
      }
    } else {
      // At max building count, invest surplus into forging gear or upgrading homes!
      if (!myArmory || !forgeEquipmentAtArmory(world, kingdom, myArmory, rng, hooks)) {
        tryUpgradeKingdomBuilding(kingdom, myBuildings, rng, hooks);
      }
    }
  }

  // 2. Population growth (from gathered food) & Army recruitment (from gathered gold + wood + stone)
  kingdom.spawnCooldown -= dt;
  if (kingdom.spawnCooldown <= 0 && world.units.length < 220) {
    kingdom.spawnCooldown = 6.5 + rng() * 4.5;
    const maxPop = computeHousingCapacity(myBuildings);

    if (kingdom.population < maxPop && kingdom.food >= BIRTH_FOOD_COST) {
      kingdom.food -= BIRTH_FOOD_COST;
      const myCities = (world.cities ?? []).filter((c) => c.kingdomId === kingdom.id);
      const spawnHub =
        myCities.length > 0 ? myCities[Math.floor(rng() * myCities.length)] : null;
      const sx = (spawnHub ? spawnHub.tx : kingdom.capitalX) + (rng() - 0.5) * 4;
      const sy = (spawnHub ? spawnHub.ty : kingdom.capitalY) + (rng() - 0.5) * 4;
      hooks?.spawnCitizen?.(world, kingdom, sx, sy, rng);
    }

    // Equip & promote a villager into a soldier or archer using gathered gold/wood/stone!
    if (canAfford(kingdom, RECRUIT_COST) && kingdom.population >= 5) {
      let soldiers = 0;
      let villagerCandidate: Unit | null = null;
      for (let i = 0; i < world.units.length; i++) {
        const u = world.units[i];
        if (u.kingdomId !== kingdom.id || u.koTimer > 0 || u.onBoat) continue;
        if (u.role === 'soldier' || u.role === 'archer') soldiers++;
        else if (u.role === 'villager' && u.age >= 14 && !u.carryType && !villagerCandidate) villagerCandidate = u;
      }

      const desiredRatio = kingdom.wars.length > 0 ? 0.52 : 0.3;
      if (villagerCandidate && soldiers < Math.floor(kingdom.population * desiredRatio)) {
        spendResources(kingdom, RECRUIT_COST);
        villagerCandidate.role = kingdom.race === 'elves' && rng() < 0.65 ? 'archer' : 'soldier';
        const baseGearTier = Math.min(2, getMaxGearTier(kingdom));
        villagerCandidate.weaponTier = Math.max(villagerCandidate.weaponTier ?? 0, baseGearTier);
        villagerCandidate.armorTier = Math.max(villagerCandidate.armorTier ?? 0, baseGearTier);
        villagerCandidate.maxHp += 35 + baseGearTier * 18;
        villagerCandidate.hp = villagerCandidate.maxHp;
        villagerCandidate.damage += 6 + baseGearTier * 5;
        villagerCandidate.gatherTx = -1;
        villagerCandidate.gatherTy = -1;
        villagerCandidate.workTimer = 0;
        hooks?.emitParticle?.(
          villagerCandidate.x,
          villagerCandidate.y - 0.3,
          0,
          -4.5,
          '#fde047',
          2.2,
          0.55
        );
      }
    }
  }
}
