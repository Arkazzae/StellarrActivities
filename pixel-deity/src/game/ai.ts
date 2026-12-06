import { stepVillagerGathering } from './economy.ts';
import { stepUnitBoarding } from './maritime.ts';
import {
  SpatialUnitGrid,
  areSameLandmass,
  clearUnitPath,
  ensureNavRegions,
  findNearestWalkableTile,
  getLandmassId,
  hasSolidBarrierBetween,
  pickSafeEscapeTarget,
  stepUnitLocomotion,
} from './pathfinding.ts';
import {
  CHILD_ADULT_AGE,
  markUnitLineageDeath,
} from './genetics.ts';
import {
  isLivestockKind,
  stepCitizenNeedsAndSocial,
  stepDomesticatedLivestock,
} from './society.ts';
import type {
  Building,
  CreatureKind,
  Kingdom,
  RaceType,
  Unit,
  WorldState,
} from './types.ts';
import type { SoundCue } from './simulation.ts';
import { isWalkableLand, isWaterTile, type Rng } from './worldGen.ts';

export interface AiHooks {
  damageUnit: (
    world: WorldState,
    u: Unit,
    amount: number,
    knockX?: number,
    knockY?: number,
    attacker?: Unit
  ) => void;
  spawnUnit: (
    world: WorldState,
    kind: CreatureKind,
    x: number,
    y: number,
    rng: Rng,
    forcedKingdomId?: number
  ) => Unit | null;
  spawnParticle: (
    world: WorldState,
    x: number,
    y: number,
    vx: number,
    vy: number,
    color: string,
    size: number,
    life: number
  ) => void;
  onSound?: (cue: SoundCue) => void;
  foundNomadSettlement?: (world: WorldState, nomad: Unit, rng: Rng) => void;
  scoreSettlementSite?: (world: WorldState, tx: number, ty: number, race: RaceType) => number;
}

const spatialGridCache = new WeakMap<WorldState, SpatialUnitGrid>();
// Per-unit short-term blacklist for genuinely unreachable targets (e.g. enemy sealed behind mountains)
// Key: positive = enemy unit ID, negative = -building.id; Value: world.time expiry
const unreachableTargetMap = new WeakMap<Unit, Map<number, number>>();

export function markTargetUnreachable(unit: Unit, targetKey: number, now: number, duration = 5.5): void {
  let map = unreachableTargetMap.get(unit);
  if (!map) {
    map = new Map<number, number>();
    unreachableTargetMap.set(unit, map);
  }
  map.set(targetKey, now + duration);
  if (map.size > 16) {
    for (const [k, exp] of map) {
      if (exp <= now) map.delete(k);
    }
  }
}

export function isTargetBlacklisted(unit: Unit, targetKey: number, now: number): boolean {
  const map = unreachableTargetMap.get(unit);
  if (!map) return false;
  const exp = map.get(targetKey);
  if (exp === undefined) return false;
  if (exp <= now) {
    map.delete(targetKey);
    return false;
  }
  return true;
}

export function getSpatialUnitGrid(world: WorldState): SpatialUnitGrid {
  let grid = spatialGridCache.get(world);
  if (!grid) {
    grid = new SpatialUnitGrid(world.width, world.height, 8);
    spatialGridCache.set(world, grid);
  }
  return grid;
}

function isSentientRace(kind: CreatureKind): boolean {
  return kind === 'humans' || kind === 'elves' || kind === 'dwarves' || kind === 'orcs';
}

export function isHostilePair(
  self: Unit,
  other: Unit,
  kingdomMap: Map<number, Kingdom>
): boolean {
  if (other.id === self.id || other.koTimer > 0 || other.onBoat) return false;
  if (other.kind === 'dragon' && self.role !== 'archer' && self.kind !== 'skeleton') return false;

  if (self.traits.includes('mad') || other.traits.includes('mad')) {
    return true;
  }
  if (self.role === 'monster') {
    return other.role !== 'monster' || other.kind !== self.kind;
  }
  if (isLivestockKind(self.kind)) {
    return other.kind === 'wolf' || other.kind === 'bear' || other.role === 'monster';
  }
  if (self.kind === 'wolf' || self.kind === 'bear') {
    return isLivestockKind(other.kind) || isSentientRace(other.kind);
  }
  if (isSentientRace(self.kind)) {
    if (other.role === 'monster' || other.kind === 'wolf' || other.kind === 'bear') {
      return true;
    }
    if (
      other.kingdomId !== 0 &&
      other.kingdomId !== self.kingdomId &&
      !isLivestockKind(other.kind)
    ) {
      const selfKingdom = self.kingdomId ? kingdomMap.get(self.kingdomId) : undefined;
      if (selfKingdom?.wars.includes(other.kingdomId)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Spatial-grid powered target evaluator:
 * - Filters out unreachable overseas melee targets (prevents futile shoreline bouncing!)
 * - Allows archers/skeletons to shoot across narrow straits if within bow range
 * - Scores proximity, low-HP finish bonus, and home-defense priority
 */
export function findBestHostileTarget(
  world: WorldState,
  self: Unit,
  range: number,
  grid: SpatialUnitGrid,
  kingdomMap: Map<number, Kingdom>
): Unit | null {
  const isRanged = self.role === 'archer' || self.kind === 'skeleton';
  const selfRegion = getLandmassId(world, self.x, self.y);
  const selfKingdom = self.kingdomId ? kingdomMap.get(self.kingdomId) ?? null : null;

  let best: Unit | null = null;
  let bestScore = Infinity;

  grid.forEachInRadius(self.x, self.y, range, (other) => {
    if (!isHostilePair(self, other, kingdomMap)) return;
    if (isTargetBlacklisted(self, other.id, world.time)) return;

    const d = Math.hypot(other.x - self.x, other.y - self.y);
    if (d > range) return;

    // Melee soldiers/archers can engage swimming enemies or cross narrow straits (<= 16 tiles)
    const canSwimEngage =
      self.role === 'soldier' || self.role === 'archer' || self.role === 'monster';
    const otherRegion = getLandmassId(world, other.x, other.y);
    const sameLand = selfRegion > 0 && otherRegion > 0 && selfRegion === otherRegion;

    if (!isRanged && self.kind !== 'dragon' && selfRegion > 0) {
      if (otherRegion > 0 && otherRegion !== selfRegion) {
        if (!canSwimEngage || d > 16) return;
      }
    } else if (isRanged && d > 11.5 && selfRegion > 0) {
      if (otherRegion > 0 && otherRegion !== selfRegion) {
        if (!canSwimEngage || d > 16) return;
      }
    }

    // Utility score (lower = higher priority)
    let score = d;
    // Strongly prefer enemies without a solid mountain ridge directly between us so soldiers
    // engage reachable foes on their own side first instead of obsessing over enemies across cliffs!
    if (
      self.kind !== 'dragon' &&
      (!isRanged || d > 11.5) &&
      hasSolidBarrierBetween(world, self.x, self.y, other.x, other.y)
    ) {
      score += sameLand ? 10.0 : 18.0;
    }
    // Focus-fire wounded enemies slightly
    if (other.hp < other.maxHp * 0.45) score -= 1.4;
    // Prioritize enemies encroaching on our capital
    if (selfKingdom && Math.hypot(other.x - selfKingdom.capitalX, other.y - selfKingdom.capitalY) < 12) {
      score -= 3.0;
    }
    // Wolves prefer livestock over armed soldiers
    if ((self.kind === 'wolf' || self.kind === 'bear') && isLivestockKind(other.kind)) {
      score -= 2.8;
    }

    if (score < bestScore) {
      bestScore = score;
      best = other;
    }
  });

  return best;
}

function findNearestEnemyBuildingOnLandmass(
  world: WorldState,
  unit: Unit,
  kingdom: Kingdom | null,
  maxRange: number
): Building | null {
  const myRegion = getLandmassId(world, unit.x, unit.y);
  let best: Building | null = null;
  let bestDist = maxRange;

  for (let i = 0; i < world.buildings.length; i++) {
    const b = world.buildings[i];
    if (b.hp <= 0) continue;
    if (isTargetBlacklisted(unit, -b.id, world.time)) continue;

    let isTarget = false;
    if (unit.role === 'monster') {
      isTarget = b.kingdomId !== 0;
    } else if (kingdom && kingdom.wars.includes(b.kingdomId)) {
      isTarget = true;
    }
    if (!isTarget) continue;

    const bx = b.tx + 0.5;
    const by = b.ty + 0.5;
    const d = Math.hypot(bx - unit.x, by - unit.y);
    if (d > bestDist) continue;

    if (myRegion > 0) {
      const bRegion = getLandmassId(world, bx, by);
      if (bRegion > 0 && bRegion !== myRegion) continue;
    }

    bestDist = d;
    best = b;
  }

  return best;
}

function tryEscapeHazard(
  world: WorldState,
  unit: Unit,
  rng: Rng
): boolean {
  if (unit.traits.includes('fireproof') || unit.kind === 'dragon') return false;
  const tx = Math.max(0, Math.min(world.width - 1, Math.floor(unit.x)));
  const ty = Math.max(0, Math.min(world.height - 1, Math.floor(unit.y)));
  const cur = world.tiles[ty * world.width + tx];

  let threatX = -1;
  let threatY = -1;
  if (cur.type === 'lava' || cur.fire > 0) {
    threatX = tx + 0.5;
    threatY = ty + 0.5;
  } else {
    // Check immediate 4 neighbors for spreading wildfire/lava
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    for (let i = 0; i < 4; i++) {
      const nx = tx + dirs[i][0];
      const ny = ty + dirs[i][1];
      if (nx < 0 || nx >= world.width || ny < 0 || ny >= world.height) continue;
      const nt = world.tiles[ny * world.width + nx];
      if (nt.type === 'lava' || nt.fire > 0.5) {
        threatX = nx + 0.5;
        threatY = ny + 0.5;
        break;
      }
    }
  }

  if (threatX < 0) return false;

  const escape = pickSafeEscapeTarget(world, unit.x, unit.y, threatX, threatY, 6.5, rng);
  if (escape) {
    unit.targetX = escape.x;
    unit.targetY = escape.y;
    unit.workTimer = 0;
    unit.aiState = 'flee';
    unit.activityLabel = 'Ucieka przed ogniem';
    unit.aiTimer = 0.8;
    return true;
  }
  return false;
}

function stepDragonAi(
  world: WorldState,
  u: Unit,
  dt: number,
  rng: Rng,
  grid: SpatialUnitGrid,
  kingdomMap: Map<number, Kingdom>,
  hooks: AiHooks
): void {
  u.aiTimer -= dt;
  u.breathTimer -= dt;

  if (u.aiTimer <= 0) {
    u.aiTimer = 2.0 + rng() * 1.8;
    const prey = findBestHostileTarget(world, u, 38, grid, kingdomMap);
    if (prey) {
      u.targetX = prey.x;
      u.targetY = prey.y;
      u.aiState = 'attack_unit';
      u.activityLabel = 'Poluje z przestworzy';
    } else {
      // Sweep toward a populated kingdom or wide archipelago patrol
      const activeK = world.kingdoms.find((k) => k.population > 0);
      if (activeK && rng() < 0.65) {
        u.targetX = activeK.capitalX + (rng() - 0.5) * 14;
        u.targetY = activeK.capitalY + (rng() - 0.5) * 14;
      } else {
        u.targetX = 12 + rng() * (world.width - 24);
        u.targetY = 12 + rng() * (world.height - 24);
      }
      u.aiState = 'patrol';
      u.activityLabel = 'Krąży nad krainą';
    }
  }

  const dx = u.targetX - u.x;
  const dy = u.targetY - u.y;
  const d = Math.hypot(dx, dy) || 1;
  const desiredVx = (dx / d) * u.speed;
  const desiredVy = (dy / d) * u.speed;
  u.vx += (desiredVx - u.vx) * Math.min(1, dt * 4.5);
  u.vy += (desiredVy - u.vy) * Math.min(1, dt * 4.5);
  u.x = Math.max(4, Math.min(world.width - 5, u.x + u.vx * dt));
  u.y = Math.max(4, Math.min(world.height - 5, u.y + u.vy * dt));
  if (Math.abs(u.vx) > 0.2) u.facing = u.vx >= 0 ? 1 : -1;
  u.walkPhase += dt * 9;

  if (u.breathTimer <= 0 && d < 16) {
    u.breathTimer = 2.5;
    world.projectiles.push({
      id: world.nextId++,
      kind: 'fireball',
      x: u.x,
      y: u.y,
      startX: u.x,
      startY: u.y,
      targetX: u.x + (dx / d) * Math.min(d, 10),
      targetY: u.y + (dy / d) * Math.min(d, 10),
      progress: 0,
      duration: 0.42,
      ownerKingdomId: 0,
      damage: u.damage,
      altitude: 7,
    });
    for (let k = 0; k < 8; k++) {
      hooks.spawnParticle(
        world,
        u.x,
        u.y - 4,
        (dx / d) * 18 + (rng() - 0.5) * 6,
        (dy / d) * 18 + (rng() - 0.5) * 6,
        k % 2 === 0 ? '#fde047' : '#f97316',
        2.4,
        0.35
      );
    }
  }
}

function stepCombatDecision(
  world: WorldState,
  u: Unit,
  enemy: Unit,
  kingdom: Kingdom | null,
  rng: Rng,
  hooks: AiHooks
): void {
  u.workTimer = 0;
  u.siegeBuildingId = null;
  const dx = enemy.x - u.x;
  const dy = enemy.y - u.y;
  const dist = Math.hypot(dx, dy) || 1;
  const tx = Math.max(0, Math.min(world.width - 1, Math.floor(u.x)));
  const ty = Math.max(0, Math.min(world.height - 1, Math.floor(u.y)));
  const currentTile = world.tiles[ty * world.width + tx];

  // 1. Peaceful livestock always flee predators/monsters on walkable land
  if (isLivestockKind(u.kind) && !u.traits.includes('mad')) {
    const safe = pickSafeEscapeTarget(world, u.x, u.y, enemy.x, enemy.y, 7.5, rng);
    if (safe) {
      u.targetX = safe.x;
      u.targetY = safe.y;
    }
    u.aiState = 'flee';
    u.activityLabel = 'Ucieka przed drapieżnikiem';
    return;
  }

  // 2. Wounded villagers (or villagers facing terrifying monsters/armies) flee cleanly on land
  const isVillagerOutmatched =
    u.role === 'villager' &&
    !u.traits.includes('mad') &&
    (u.hp < u.maxHp * 0.65 || enemy.role === 'monster' || enemy.role === 'soldier');
  if (isVillagerOutmatched) {
    const safe = pickSafeEscapeTarget(world, u.x, u.y, enemy.x, enemy.y, 8.0, rng);
    if (safe) {
      u.targetX = safe.x;
      u.targetY = safe.y;
    } else if (kingdom) {
      u.targetX = kingdom.capitalX;
      u.targetY = kingdom.capitalY;
    }
    u.aiState = 'flee';
    u.activityLabel = 'Ucieka przed zagrożeniem';
    return;
  }

  // 3. Critically wounded kings retreat toward the royal hall/citadel if enemy isn't point-blank
  if (u.role === 'king' && !u.traits.includes('mad') && u.hp < u.maxHp * 0.28 && kingdom && dist > 2.5) {
    u.targetX = kingdom.capitalX;
    u.targetY = kingdom.capitalY;
    u.aiState = 'flee';
    u.activityLabel = 'Wycofuje się do twierdzy';
    return;
  }

  // 4. Ranged tactical kiting & bow volleys (Archers & Skeletons)
  if (u.role === 'archer' || u.kind === 'skeleton') {
    if (dist < 4.5) {
      const kiteSpot = pickSafeEscapeTarget(world, u.x, u.y, enemy.x, enemy.y, 5.2, rng);
      if (kiteSpot) {
        u.targetX = kiteSpot.x;
        u.targetY = kiteSpot.y;
      } else {
        u.targetX = u.x;
        u.targetY = u.y;
      }
      u.aiState = 'kite';
      u.activityLabel = 'Utrzymuje dystans i ostrzeliwuje';
    } else if (dist <= 11.5) {
      u.targetX = u.x;
      u.targetY = u.y;
      clearUnitPath(u);
      u.facing = dx >= 0 ? 1 : -1;
      u.aiState = 'attack_unit';
      u.activityLabel = 'Ostrzeliwuje wroga z łuku';
    } else {
      u.targetX = enemy.x;
      u.targetY = enemy.y;
      u.aiState = 'attack_unit';
      u.activityLabel = 'Zbliża się na zasięg strzału';
    }

    if (dist <= 11.5 && u.attackCooldown <= 0) {
      u.attackCooldown = 1.3;
      u.facing = dx >= 0 ? 1 : -1;
      world.projectiles.push({
        id: world.nextId++,
        kind: 'arrow',
        x: u.x,
        y: u.y,
        startX: u.x,
        startY: u.y,
        targetX: enemy.x,
        targetY: enemy.y,
        progress: 0,
        duration: 0.28,
        ownerKingdomId: u.kingdomId,
        damage: u.damage,
        altitude: 2,
      });
    }
    return;
  }

  // 5. Melee tactical pursuit & strike (allow swimming across straits/water to chase enemy)
  u.targetX = enemy.x;
  u.targetY = enemy.y;
  const enemyAcrossWater =
    Boolean(enemy.isSwimming) || !areSameLandmass(world, u.x, u.y, enemy.x, enemy.y);
  u.allowSwimPath =
    enemyAcrossWater &&
    (u.role === 'soldier' || u.role === 'monster' || u.role === 'king');
  u.aiState = u.isSwimming
    ? 'swim'
    : u.kind === 'wolf' || u.kind === 'bear'
      ? 'hunt'
      : 'attack_unit';
  u.activityLabel = u.isSwimming
    ? 'Płynie w pościgu za wrogiem'
    : u.kind === 'wolf' || u.kind === 'bear'
      ? 'Poluje na zwierzynę'
      : u.role === 'monster'
        ? 'Atakuje ofiarę'
        : 'Walczy z wrogiem';

  if (dist <= 1.85 && u.attackCooldown <= 0 && !hasSolidBarrierBetween(world, u.x, u.y, enemy.x, enemy.y)) {
    u.attackCooldown = 0.85;
    u.facing = dx >= 0 ? 1 : -1;
    hooks.damageUnit(world, enemy, u.damage, dx, dy, u);
    if (u.kind === 'demon' && !isWaterTile(currentTile.type)) {
      currentTile.fire = Math.max(currentTile.fire, 2.5);
    }
    if (u.kind === 'zombie' && enemy.hp <= 0 && isSentientRace(enemy.kind)) {
      hooks.spawnUnit(world, 'zombie', enemy.x, enemy.y, rng);
    }
    hooks.onSound?.({ kind: 'hit' });
  }
}

function pickPatrolWaypoint(
  world: WorldState,
  unit: Unit,
  kingdom: Kingdom,
  rng: Rng
): { x: number; y: number } {
  const myRegion = getLandmassId(world, unit.x, unit.y);
  const kBuildings = world.buildings.filter((b) => {
    if (b.kingdomId !== kingdom.id) return false;
    if (myRegion > 0 && getLandmassId(world, b.tx + 0.5, b.ty + 0.5) !== myRegion) return false;
    return true;
  });

  // Patrol meaningfully between landmarks (snapping strictly to walkable tiles on the same landmass!)
  if (kBuildings.length > 0 && rng() < 0.72) {
    const landmark = kBuildings[Math.floor(rng() * kBuildings.length)];
    const rawX = Math.max(2, Math.min(world.width - 3, landmark.tx + 0.5 + (rng() - 0.5) * 3.2));
    const rawY = Math.max(2, Math.min(world.height - 3, landmark.ty + 0.5 + (rng() - 0.5) * 3.2));
    const snap = findNearestWalkableTile(world, rawX, rawY, 'land', 3);
    if (snap && (myRegion === 0 || getLandmassId(world, snap.tx + 0.5, snap.ty + 0.5) === myRegion)) {
      return { x: snap.tx + 0.5, y: snap.ty + 0.5 };
    }
    return { x: landmark.tx + 0.5, y: landmark.ty + 0.5 };
  }

  // Fallback: pick a walkable tile near capital on the same landmass
  const cx = myRegion === getLandmassId(world, kingdom.capitalX, kingdom.capitalY) ? kingdom.capitalX : unit.x;
  const cy = myRegion === getLandmassId(world, kingdom.capitalX, kingdom.capitalY) ? kingdom.capitalY : unit.y;
  for (let attempt = 0; attempt < 8; attempt++) {
    const rx = Math.max(2, Math.min(world.width - 3, cx + (rng() - 0.5) * 14));
    const ry = Math.max(2, Math.min(world.height - 3, cy + (rng() - 0.5) * 14));
    const tile = world.tiles[Math.floor(ry) * world.width + Math.floor(rx)];
    if (tile && isWalkableLand(tile.type) && tile.fire <= 0) {
      if (myRegion === 0 || getLandmassId(world, rx, ry) === myRegion) {
        return { x: rx, y: ry };
      }
    }
  }
  return { x: unit.x, y: unit.y };
}

/**
 * Rewritten Master AI & Navigation Tick for all units in the world:
 * 1. Updates landmass connectivity cache & spatial unit grid once per tick
 * 2. Evaluates each unit's utility/state-machine brain (hazards -> combat -> siege -> boarding -> needs/social -> gathering -> war march / patrol / wild roam)
 * 3. Drives every ground unit through A* waypoint pathfinding + crowd-separation + wall-sliding locomotion
 */
export function stepAllUnitsAiAndNavigation(
  world: WorldState,
  dt: number,
  rng: Rng,
  hooks: AiHooks
): void {
  // Pre-build landmass regions & spatial hash once per simulation tick
  ensureNavRegions(world);
  const grid = getSpatialUnitGrid(world);
  grid.rebuild(world.units);

  const kingdomMap = new Map<number, Kingdom>();
  for (let i = 0; i < world.kingdoms.length; i++) {
    kingdomMap.set(world.kingdoms[i].id, world.kingdoms[i]);
  }

  for (let i = world.units.length - 1; i >= 0; i--) {
    const u = world.units[i];
    if (u.hitFlash > 0) u.hitFlash = Math.max(0, u.hitFlash - dt);

    // KO topple & removal
    if (u.koTimer > 0) {
      u.koTimer -= dt;
      u.x += u.vx * dt * 0.4;
      u.y += u.vy * dt * 0.4;
      u.vx *= 0.88;
      u.vy *= 0.88;
      if (u.koTimer <= 0) {
        markUnitLineageDeath(world, u);
        world.units.splice(i, 1);
      }
      continue;
    }

    u.age += dt * 0.14;
    if (u.attackCooldown > 0) u.attackCooldown = Math.max(0, u.attackCooldown - dt);

    // Natural old-age mortality for sentient non-immortal elders (extended by longevity gene!)
    if (
      isSentientRace(u.kind) &&
      !u.traits.includes('immortal') &&
      u.maxAge &&
      u.age >= u.maxAge &&
      rng() < dt * 0.08
    ) {
      u.hp = 0;
      u.koTimer = 0.38;
      world.totalDeaths += 1;
      markUnitLineageDeath(world, u);
      continue;
    }

    // Units sailing aboard a transport ship are moved & disembarked by stepMaritimeFleet
    if (u.onBoat) continue;

    const tx = Math.max(0, Math.min(world.width - 1, Math.floor(u.x)));
    const ty = Math.max(0, Math.min(world.height - 1, Math.floor(u.y)));
    const currentTile = world.tiles[ty * world.width + tx];

    // Environmental hazard damage (fire, lava)
    if (u.kind !== 'dragon' && !u.traits.includes('fireproof')) {
      if (currentTile.type === 'lava') {
        hooks.damageUnit(world, u, 55 * dt);
      } else if (currentTile.fire > 0) {
        hooks.damageUnit(world, u, 16 * dt);
      }
    }

    // Aerial dragon AI
    if (u.kind === 'dragon') {
      stepDragonAi(world, u, dt, rng, grid, kingdomMap, hooks);
      continue;
    }

    u.aiTimer -= dt;
    const kingdom = u.kingdomId ? kingdomMap.get(u.kingdomId) ?? null : null;
    const sentient = isSentientRace(u.kind);

    // Priority 1: Hazard avoidance (fire / lava)
    const escapingFire = tryEscapeHazard(world, u, rng);

    // Priority 2: Combat perception & tactical engagement (young children flee instead of fighting)
    let handled = escapingFire;
    let activeEnemyId: number | null = null;
    const isYoungChild = sentient && u.age < CHILD_ADULT_AGE;
    if (!handled) {
      const scanRange =
        u.role === 'soldier' || u.role === 'archer' || u.role === 'monster'
          ? 20
          : u.kind === 'wolf' || u.kind === 'bear'
            ? 14
            : isYoungChild
              ? 7
              : 10;
      const enemy = findBestHostileTarget(world, u, scanRange, grid, kingdomMap);
      if (enemy) {
        activeEnemyId = enemy.id;
        if (isYoungChild) {
          const esc = pickSafeEscapeTarget(world, u.x, u.y, enemy.x, enemy.y, 7, rng);
          if (esc) {
            u.targetX = esc.x;
            u.targetY = esc.y;
            u.aiState = 'flee';
            u.activityLabel = 'Ucieka do bezpiecznego domu';
          }
        } else {
          stepCombatDecision(world, u, enemy, kingdom, rng, hooks);
        }
        handled = true;
      }
    }

    // Priority 3: Siege enemy buildings when invading an enemy island or raiding as monsters
    if (!handled && (u.role === 'soldier' || u.role === 'archer' || u.role === 'monster')) {
      const atWar = kingdom !== null && kingdom.wars.length > 0;
      if (atWar || u.role === 'monster') {
        const siegeTarget = findNearestEnemyBuildingOnLandmass(
          world,
          u,
          kingdom,
          u.role === 'monster' ? 16 : 26
        );
        if (siegeTarget) {
          const bx = siegeTarget.tx + 0.5;
          const by = siegeTarget.ty + 0.5;
          const bd = Math.hypot(bx - u.x, by - u.y);
          u.siegeBuildingId = siegeTarget.id;
          u.aiState = 'siege_building';
          u.activityLabel = 'Oblega wrogi budynek';

          const attackRange = u.role === 'archer' || u.kind === 'skeleton' ? 8.5 : 1.95;
          if (bd <= attackRange) {
            u.targetX = u.x;
            u.targetY = u.y;
            clearUnitPath(u);
            u.facing = bx >= u.x ? 1 : -1;
            if (u.attackCooldown <= 0) {
              u.attackCooldown = u.role === 'archer' || u.kind === 'skeleton' ? 1.35 : 0.95;
              siegeTarget.hp -= u.damage;
              siegeTarget.hitFlash = 0.16;
              hooks.spawnParticle(world, bx, by - 0.3, (rng() - 0.5) * 6, -4.5, '#fb923c', 2.0, 0.4);
              hooks.onSound?.({ kind: 'hit' });
              if (siegeTarget.hp <= 0) {
                const idx = world.buildings.indexOf(siegeTarget);
                if (idx !== -1) world.buildings.splice(idx, 1);
                // Razing a city's building advances clean whole-city siege progress instead of carving ragged tile holes!
                if (kingdom) {
                  const targetCity = (world.cities ?? []).find(
                    (c) =>
                      c.kingdomId === siegeTarget.kingdomId &&
                      (c.id === siegeTarget.cityId || Math.hypot(c.tx - siegeTarget.tx, c.ty - siegeTarget.ty) <= 12)
                  );
                  if (targetCity) {
                    const prev =
                      targetCity.capturingKingdomId === kingdom.id ? (targetCity.captureProgress ?? 0) : 0;
                    targetCity.capturingKingdomId = kingdom.id;
                    targetCity.captureProgress = Math.min(100, prev + (siegeTarget.kind === 'hall' || siegeTarget.kind === 'campfire' ? 35 : 18));
                  }
                }
                u.siegeBuildingId = null;
                for (let p = 0; p < 7; p++) {
                  hooks.spawnParticle(
                    world,
                    bx,
                    by,
                    (rng() - 0.5) * 9,
                    -5 - rng() * 5,
                    p % 2 === 0 ? '#a8a29e' : '#f97316',
                    2.2,
                    0.55
                  );
                }
              }
            }
          } else {
            u.targetX = bx;
            u.targetY = by;
          }
          handled = true;
        }
      }
    }

    // Priority 4: Transport boarding, domesticated livestock herding, citizen needs/social, resource gathering
    if (!handled) {
      const boarding = stepUnitBoarding(world, u, {
        emitParticle: (px, py, pvx, pvy, pcol, psz, plife) => {
          hooks.spawnParticle(world, px, py, pvx, pvy, pcol, psz, plife);
        },
      });
      if (boarding) {
        u.aiState = 'board_ship';
        u.activityLabel = 'Wchodzi na statek desantowy';
        handled = true;
      }
    }

    if (!handled && stepDomesticatedLivestock(world, u, rng)) {
      u.aiState = 'wander';
      handled = true;
    }

    if (
      !handled &&
      kingdom !== null &&
      sentient &&
      stepCitizenNeedsAndSocial(world, u, kingdom, dt, rng, {
        emitParticle: (px, py, pvx, pvy, pcol, psz, plife) => {
          hooks.spawnParticle(world, px, py, pvx, pvy, pcol, psz, plife);
        },
      })
    ) {
      u.aiState =
        u.interactionKind === 'eat'
          ? 'need_eat'
          : u.interactionKind === 'rest'
            ? 'need_rest'
            : 'social';
      handled = true;
    }

    if (
      !handled &&
      kingdom !== null &&
      stepVillagerGathering(world, u, kingdom, dt, rng, {
        emitParticle: (px, py, pvx, pvy, pcol, psz, plife) => {
          hooks.spawnParticle(world, px, py, pvx, pvy, pcol, psz, plife);
        },
      })
    ) {
      u.aiState = u.carryType ? 'deliver' : 'gather';
      handled = true;
    }

    // Priority 4.5: Free Sentient Nomads (wander, gather courage & get a settling thought before founding from scratch!)
    if (!handled && sentient && kingdom === null) {
      if (u.interactionTimer && u.interactionTimer > 0) {
        u.interactionTimer = Math.max(0, u.interactionTimer - dt);
        if (u.interactionTimer <= 0 && (u.settleThoughtTimer ?? 0) <= 0) {
          u.interactionKind = null;
        }
      }

      // If a same-race kingdom expanded right next to this nomad, optionally join it
      const currentTileOwned =
        currentTile.kingdomId !== 0 ? kingdomMap.get(currentTile.kingdomId) ?? null : null;
      if (currentTileOwned && currentTileOwned.race === u.kind) {
        u.kingdomId = currentTileOwned.id;
        u.cityId = currentTile.cityId || undefined;
        u.settleTimer = undefined;
        u.settleThoughtTimer = undefined;
        u.interactionKind = null;
        u.activityLabel = `Dołącza do ${currentTileOwned.name}`;
      } else if ((u.settleThoughtTimer ?? 0) > 0) {
        // Currently having the "Let's found a village!" thought bubble!
        u.settleThoughtTimer = Math.max(0, (u.settleThoughtTimer ?? 0) - dt);
        u.interactionKind = 'settle_idea';
        u.interactionTimer = Math.max(u.interactionTimer ?? 0, 0.4);
        u.aiState = 'nomad_settle';
        u.activityLabel = 'Myśli o założeniu osady!';
        u.targetX = u.x;
        u.targetY = u.y;
        clearUnitPath(u);
        if (rng() < dt * 2.4) {
          hooks.spawnParticle(world, u.x, u.y - 0.7, (rng() - 0.5) * 2.5, -3.5, '#fde047', 1.7, 0.45);
        }
        if ((u.settleThoughtTimer ?? 0) <= 0) {
          u.interactionKind = null;
          u.interactionTimer = 0;
          if (
            hooks.foundNomadSettlement &&
            !isWaterTile(currentTile.type) &&
            currentTile.type !== 'lava' &&
            currentTile.kingdomId === 0
          ) {
            hooks.foundNomadSettlement(world, u, rng);
          } else {
            // Re-try after wandering slightly further
            u.settleTimer = 4 + rng() * 5;
          }
        }
        handled = true;
      } else {
        // Wander & contemplate founding a settlement
        if (u.settleTimer === undefined) {
          u.settleTimer = 6 + rng() * 11;
        }

        // Nearby same-race nomads inspire settling faster!
        let nearbyKin: Unit | null = null;
        let kinCount = 0;
        grid.forEachInRadius(u.x, u.y, 12, (other) => {
          if (other.id !== u.id && other.koTimer <= 0 && other.kingdomId === 0 && other.kind === u.kind) {
            kinCount++;
            if (!nearbyKin) nearbyKin = other;
          }
        });

        const siteScore =
          hooks.scoreSettlementSite && !isWaterTile(currentTile.type)
            ? hooks.scoreSettlementSite(world, tx, ty, u.kind as RaceType)
            : isWalkableLand(currentTile.type)
              ? 30
              : 0;

        const pace =
          (siteScore >= 32 ? 1.65 : siteScore >= 20 ? 1.1 : 0.45) *
          (1 + Math.min(2, kinCount) * 0.45);
        u.settleTimer = Math.max(0, u.settleTimer - dt * pace);

        if (u.settleTimer <= 0) {
          const tooCloseToCity = (world.cities ?? []).some(
            (c) => Math.hypot(c.tx - tx, c.ty - ty) < 12
          );
          if (
            !tooCloseToCity &&
            !isWaterTile(currentTile.type) &&
            currentTile.type !== 'hills' &&
            currentTile.kingdomId === 0 &&
            siteScore >= 22
          ) {
            u.settleThoughtTimer = 2.4;
            u.interactionKind = 'settle_idea';
            u.interactionTimer = 2.6;
            u.aiState = 'nomad_settle';
            u.activityLabel = 'Myśli o założeniu osady!';
            u.targetX = u.x;
            u.targetY = u.y;
            clearUnitPath(u);
            for (let p = 0; p < 5; p++) {
              hooks.spawnParticle(
                world,
                u.x,
                u.y - 0.6,
                (rng() - 0.5) * 4,
                -4.5,
                '#fde047',
                1.8,
                0.5
              );
            }
          } else {
            // Keep exploring for a better fertile spot
            u.settleTimer = 2.5 + rng() * 3.5;
          }
        }

        if ((u.settleThoughtTimer ?? 0) <= 0 && u.aiTimer <= 0) {
          u.aiTimer = 2.0 + rng() * 2.2;
          u.aiState = 'wander';
          u.activityLabel = 'Wędruje szukając ziemi';
          u.allowSwimPath = false;

          // Gently drift toward nearby same-race nomads to form a band
          if (nearbyKin && Math.hypot((nearbyKin as Unit).x - u.x, (nearbyKin as Unit).y - u.y) > 4.5 && rng() < 0.45) {
            u.targetX = Math.max(2, Math.min(world.width - 3, (nearbyKin as Unit).x + (rng() - 0.5) * 3));
            u.targetY = Math.max(2, Math.min(world.height - 3, (nearbyKin as Unit).y + (rng() - 0.5) * 3));
          } else {
            // Scout the highest-scoring walkable tile nearby
            let bestX = u.x;
            let bestY = u.y;
            let bestSpot = -999;
            for (let attempt = 0; attempt < 10; attempt++) {
              const rx = Math.max(4, Math.min(world.width - 5, u.x + (rng() - 0.5) * 20));
              const ry = Math.max(4, Math.min(world.height - 5, u.y + (rng() - 0.5) * 20));
              const tile = world.tiles[Math.floor(ry) * world.width + Math.floor(rx)];
              if (tile && isWalkableLand(tile.type) && tile.fire <= 0) {
                const sc = hooks.scoreSettlementSite
                  ? hooks.scoreSettlementSite(world, Math.floor(rx), Math.floor(ry), u.kind as RaceType)
                  : tile.type === 'grass'
                    ? 20
                    : 10;
                if (sc > bestSpot) {
                  bestSpot = sc;
                  bestX = rx;
                  bestY = ry;
                }
              }
            }
            if (bestSpot > -900) {
              u.targetX = bestX;
              u.targetY = bestY;
              if (!areSameLandmass(world, u.x, u.y, bestX, bestY)) {
                u.allowSwimPath = true;
              }
            }
          }
        }
        handled = true;
      }
    }

    // Priority 5: Strategic War March / Overseas Swim or Desant / Peacetime Patrol / Wild Roam
    if (!handled && u.aiTimer <= 0) {
      u.aiTimer = 1.8 + rng() * 2.4;
      u.allowSwimPath = false;

      if (kingdom && (u.role === 'soldier' || u.role === 'archer') && kingdom.wars.length > 0) {
        const enemyKingdom = kingdomMap.get(kingdom.wars[0]) ?? null;
        if (enemyKingdom) {
          // Pick closest enemy city (or capital) as campaign objective
          const enemyCities = (world.cities ?? []).filter((c) => c.kingdomId === enemyKingdom.id);
          let goalX = enemyKingdom.capitalX;
          let goalY = enemyKingdom.capitalY;
          if (enemyCities.length > 0) {
            let bestD = Infinity;
            for (const ec of enemyCities) {
              const d = Math.hypot(ec.tx - u.x, ec.ty - u.y);
              if (d < bestD) {
                bestD = d;
                goalX = ec.tx;
                goalY = ec.ty;
              }
            }
          }

          if (areSameLandmass(world, u.x, u.y, goalX, goalY)) {
            // Land campaign: snap march objective to a walkable tile and preserve active detour path!
            const alreadyHeadingThere =
              u.aiState === 'march_war' &&
              u.path &&
              u.path.length > 0 &&
              Math.hypot(u.targetX - goalX, u.targetY - goalY) < 6;
            if (!alreadyHeadingThere) {
              const rawX = Math.max(2, Math.min(world.width - 3, goalX + (rng() - 0.5) * 3.5));
              const rawY = Math.max(2, Math.min(world.height - 3, goalY + (rng() - 0.5) * 3.5));
              const snap = findNearestWalkableTile(world, rawX, rawY, 'land', 4);
              u.targetX = snap ? snap.tx + 0.5 : goalX;
              u.targetY = snap ? snap.ty + 0.5 : goalY;
            }
            u.allowSwimPath = false;
            u.aiState = 'march_war';
            u.activityLabel = `Maszeruje na ${enemyKingdom.name}`;
          } else {
            // Overseas war: prefer transport ship if port + transport exist AND enemy is far;
            // otherwise swim cleanly across water using Amphibious A* (NEVER stuck on beach!)
            const myRegion = getLandmassId(world, u.x, u.y);
            const distToEnemy = Math.hypot(goalX - u.x, goalY - u.y);
            const port = world.buildings.find(
              (b) =>
                b.kingdomId === kingdom.id &&
                b.kind === 'port' &&
                (myRegion === 0 || getLandmassId(world, b.tx + 0.5, b.ty + 0.5) === myRegion)
            );
            const hasReadyTransport =
              port !== undefined &&
              world.boats.some(
                (bt) =>
                  bt.kingdomId === kingdom.id &&
                  bt.kind === 'transport' &&
                  (bt.state === 'docked' || bt.state === 'boarding')
              );

            if (port && hasReadyTransport && distToEnemy > 14) {
              const snapPort = findNearestWalkableTile(world, port.tx + 0.5, port.ty + 0.5, 'land', 3);
              u.targetX = snapPort ? snapPort.tx + 0.5 : port.tx + 0.5;
              u.targetY = snapPort ? snapPort.ty + 0.5 : port.ty + 0.5;
              u.allowSwimPath = false;
              u.aiState = 'march_war';
              u.activityLabel = 'Czeka w porcie na desant';
            } else {
              // Amphibious assault: swim directly across strait/ocean via Amphibious A*!
              const alreadySwimmingThere =
                u.aiState === 'swim' &&
                u.path &&
                u.path.length > 0 &&
                Math.hypot(u.targetX - goalX, u.targetY - goalY) < 6;
              if (!alreadySwimmingThere) {
                const snapGoal = findNearestWalkableTile(world, goalX, goalY, 'amphibious', 4);
                u.targetX = snapGoal ? snapGoal.tx + 0.5 : goalX;
                u.targetY = snapGoal ? snapGoal.ty + 0.5 : goalY;
              }
              u.allowSwimPath = true;
              u.aiState = 'swim';
              u.activityLabel = `Płynie na podbój ${enemyKingdom.name}`;
              u.aiTimer = 3.6 + rng() * 1.8;
            }
          }
        }
      } else if (kingdom) {
        const wp = pickPatrolWaypoint(world, u, kingdom, rng);
        u.targetX = wp.x;
        u.targetY = wp.y;
        u.aiState = u.role === 'soldier' || u.role === 'archer' ? 'patrol' : 'wander';
        if (u.role === 'soldier' || u.role === 'archer') {
          u.activityLabel = 'Patroluje osadę';
        } else if (u.role === 'king') {
          u.activityLabel = 'Wizytuje królestwo';
        }
      } else {
        // Free-roaming wildlife & monsters: pick a valid dry-land point on their own island
        const myRegion = getLandmassId(world, u.x, u.y);
        for (let attempt = 0; attempt < 8; attempt++) {
          const rx = Math.max(2, Math.min(world.width - 3, u.x + (rng() - 0.5) * 14));
          const ry = Math.max(2, Math.min(world.height - 3, u.y + (rng() - 0.5) * 14));
          const tile = world.tiles[Math.floor(ry) * world.width + Math.floor(rx)];
          if (tile && isWalkableLand(tile.type) && tile.fire <= 0) {
            if (myRegion === 0 || getLandmassId(world, rx, ry) === myRegion) {
              u.targetX = rx;
              u.targetY = ry;
              break;
            }
          }
        }
        u.aiState = 'wander';
      }
    }

    // Priority 6: Unified A* Path Following (Land + Amphibious Swim) + Crowd Separation + Wall-Sliding Locomotion
    const loco = stepUnitLocomotion(world, u, dt, grid, sentient);
    if (u.isSwimming) {
      u.aiState = 'swim';
    }
    if (loco.unreachable) {
      // Blacklist unreachable combat/siege target so unit NEVER stands staring across a mountain wall!
      if (activeEnemyId !== null) {
        markTargetUnreachable(u, activeEnemyId, world.time, 6.0);
      } else if (u.siegeBuildingId) {
        markTargetUnreachable(u, -u.siegeBuildingId, world.time, 6.0);
        u.siegeBuildingId = null;
      }
      u.gatherTx = -1;
      u.gatherTy = -1;
      u.aiTimer = 0;
    } else if (loco.blocked) {
      u.aiTimer = Math.min(u.aiTimer, 0.35);
    }
  }
}
