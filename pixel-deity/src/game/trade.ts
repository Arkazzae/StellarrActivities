import { recordTradeDiplomacy } from './diplomacy.ts';
import { depositToKingdomPool } from './economy.ts';
import { areSameLandmass, findTilePath } from './pathfinding.ts';
import { ROAD_DIRT, setRoadTile } from './roads.ts';
import type { Caravan, City, Kingdom, ResourceType, WorldState } from './types.ts';
import { createRng, isWalkableLand, type Rng } from './worldGen.ts';

export interface TradeHooks {
  emitParticle?: (
    x: number,
    y: number,
    vx: number,
    vy: number,
    color: string,
    size: number,
    life: number
  ) => void;
  pushEvent?: (world: WorldState, text: string, kind: 'kingdom' | 'war' | 'disaster' | 'peace') => void;
}

const tradeSpawnAccumMap = new WeakMap<WorldState, number>();
const tradeRngMap = new WeakMap<WorldState, Rng>();

function getTradeRng(world: WorldState): Rng {
  let r = tradeRngMap.get(world);
  if (!r) {
    r = createRng((world.seed ^ 0x4c9e37) >>> 0);
    tradeRngMap.set(world, r);
  }
  return r;
}

function pickCargoType(kingdom: Kingdom, rng: Rng): ResourceType {
  if (kingdom.race === 'dwarves' && rng() < 0.55) return 'stone';
  if (kingdom.race === 'elves' && rng() < 0.55) return 'wood';
  if (kingdom.race === 'humans' && rng() < 0.45) return 'food';
  return 'gold';
}

/**
 * Spawns a visible overland trade caravan between two cities on the same landmass
 * (either peaceful international trade or domestic supply between sister cities).
 */
export function dispatchTradeCaravan(
  world: WorldState,
  homeKingdom: Kingdom,
  homeCity: City,
  targetCity: City,
  rng: Rng,
  hooks?: TradeHooks
): Caravan | null {
  if (!world.caravans) world.caravans = [];
  if (world.caravans.length >= 16) return null;

  const startX = homeCity.tx + 0.5;
  const startY = homeCity.ty + 0.5;
  const goalX = targetCity.tx + 0.5;
  const goalY = targetCity.ty + 0.5;

  const pathRes = findTilePath(world, startX, startY, goalX, goalY, {
    domain: 'land',
    maxExpansions: 2400,
    smooth: true,
  });
  if (!pathRes.reachable || pathRes.path.length === 0) return null;

  const isForeign = targetCity.kingdomId !== homeKingdom.id;
  const cargoResource = pickCargoType(homeKingdom, rng);

  const caravan: Caravan = {
    id: world.nextId++,
    kingdomId: homeKingdom.id,
    race: homeKingdom.race,
    originCityId: homeCity.id,
    targetKingdomId: targetCity.kingdomId,
    targetCityId: targetCity.id,
    originX: startX,
    originY: startY,
    targetX: goalX,
    targetY: goalY,
    x: startX,
    y: startY,
    vx: 0,
    vy: 0,
    facing: goalX >= startX ? 1 : -1,
    walkPhase: rng() * Math.PI * 2,
    state: 'outbound',
    cargoGold: isForeign ? 14 : 8,
    cargoResource,
    cargoAmount: isForeign ? 10 : 8,
    hp: 95,
    path: pathRes.path,
    pathRepathTimer: 2.0,
    age: 0,
  };

  world.caravans.push(caravan);
  hooks?.emitParticle?.(startX, startY - 0.3, 0, -3.5, '#fde047', 1.8, 0.45);
  return caravan;
}

function findCaravanTradePair(
  world: WorldState,
  kingdom: Kingdom,
  rng: Rng
): { homeCity: City; targetCity: City } | null {
  const cities = world.cities ?? [];
  const myCities = cities.filter((c) => c.kingdomId === kingdom.id);
  if (myCities.length === 0) return null;

  const homeCity = myCities[Math.floor(rng() * myCities.length)];
  const candidates: Array<{ city: City; score: number }> = [];

  for (let i = 0; i < cities.length; i++) {
    const c = cities[i];
    if (c.id === homeCity.id) continue;
    const dist = Math.hypot(c.tx - homeCity.tx, c.ty - homeCity.ty);
    if (dist < 10 || dist > 140) continue;
    if (!areSameLandmass(world, homeCity.tx + 0.5, homeCity.ty + 0.5, c.tx + 0.5, c.ty + 0.5)) {
      continue;
    }

    const isForeign = c.kingdomId !== kingdom.id;
    if (isForeign) {
      if (kingdom.wars.includes(c.kingdomId)) continue;
      // Foreign trade is especially lucrative!
      candidates.push({ city: c, score: 40 - dist * 0.22 + rng() * 12 });
    } else {
      // Domestic caravan between sister cities
      candidates.push({ city: c, score: 26 - dist * 0.18 + rng() * 10 });
    }
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.score - a.score);
  return { homeCity, targetCity: candidates[0].city };
}

/**
 * Steps all overland trade caravans:
 * - Periodically dispatches caravans from kingdoms with markets, halls, or multiple cities
 * - Follows road-preferred A* paths smoothly across land
 * - Gradually wears dirt trade trails along busy commercial corridors
 * - Aborts if war breaks out, risks ambush by hostile soldiers, and boosts diplomacy + gold on delivery!
 */
export function stepTradeCaravans(
  world: WorldState,
  dt: number,
  hooks?: TradeHooks
): void {
  if (!world.caravans) world.caravans = [];
  const rng = getTradeRng(world);

  const kingdomMap = new Map<number, Kingdom>();
  for (let i = 0; i < world.kingdoms.length; i++) {
    kingdomMap.set(world.kingdoms[i].id, world.kingdoms[i]);
  }

  // 1. Periodic caravan dispatch check
  const prevAccum = tradeSpawnAccumMap.get(world) ?? 0;
  const nextAccum = prevAccum + dt;
  if (nextAccum >= 3.2) {
    tradeSpawnAccumMap.set(world, 0);

    for (let i = 0; i < world.kingdoms.length; i++) {
      const k = world.kingdoms[i];
      if (k.population < 5) continue;

      const activeForK = world.caravans.filter((c) => c.kingdomId === k.id).length;
      const myCitiesCount = (world.cities ?? []).filter((c) => c.kingdomId === k.id).length;
      const maxForK = myCitiesCount >= 3 ? 2 : 1;
      if (activeForK >= maxForK) continue;

      const hasCommercialHub =
        myCitiesCount >= 2 ||
        world.buildings.some(
          (b) => b.kingdomId === k.id && (b.kind === 'market' || b.kind === 'hall')
        );
      if (!hasCommercialHub) continue;

      if (rng() < 0.42) {
        const pair = findCaravanTradePair(world, k, rng);
        if (pair) {
          dispatchTradeCaravan(world, k, pair.homeCity, pair.targetCity, rng, hooks);
        }
      }
    }
  } else {
    tradeSpawnAccumMap.set(world, nextAccum);
  }

  // 2. Step each active caravan along its road-preferred A* path
  for (let i = world.caravans.length - 1; i >= 0; i--) {
    const c = world.caravans[i];
    const homeKingdom = kingdomMap.get(c.kingdomId);
    c.age += dt;
    c.pathRepathTimer = Math.max(0, (c.pathRepathTimer ?? 0) - dt);

    if (!homeKingdom || c.hp <= 0 || c.age >= 95) {
      world.caravans.splice(i, 1);
      continue;
    }

    // If war broke out with partner mid-route, immediately turn back home!
    if (
      c.state === 'outbound' &&
      c.targetKingdomId !== homeKingdom.id &&
      homeKingdom.wars.includes(c.targetKingdomId)
    ) {
      c.state = 'returning';
      c.path = undefined;
      c.pathRepathTimer = 0;
    }

    // Check if an enemy warband raids this caravan
    if (homeKingdom.wars.length > 0) {
      for (let uIdx = 0; uIdx < world.units.length; uIdx++) {
        const u = world.units[uIdx];
        if (u.koTimer > 0 || u.onBoat || !u.kingdomId) continue;
        if (u.role !== 'soldier' && u.role !== 'archer') continue;
        if (!homeKingdom.wars.includes(u.kingdomId)) continue;
        if (Math.hypot(u.x - c.x, u.y - c.y) <= 1.9) {
          c.hp -= u.damage * dt * 1.4;
          if (c.hp <= 0) {
            const raiderK = kingdomMap.get(u.kingdomId);
            if (raiderK) {
              depositToKingdomPool(raiderK, 'gold', Math.max(8, c.cargoGold));
            }
            for (let p = 0; p < 6; p++) {
              hooks?.emitParticle?.(
                c.x,
                c.y - 0.2,
                (rng() - 0.5) * 8,
                -4 - rng() * 3,
                '#facc15',
                2.0,
                0.55
              );
            }
            break;
          }
        }
      }
      if (c.hp <= 0) {
        world.caravans.splice(i, 1);
        continue;
      }
    }

    const goalX = c.state === 'outbound' ? c.targetX : c.originX;
    const goalY = c.state === 'outbound' ? c.targetY : c.originY;
    const distGoal = Math.hypot(goalX - c.x, goalY - c.y);

    if (distGoal <= 2.4) {
      if (c.state === 'outbound') {
        const partner = kingdomMap.get(c.targetKingdomId);
        if (partner && partner.id !== homeKingdom.id && !homeKingdom.wars.includes(partner.id)) {
          depositToKingdomPool(partner, 'gold', 10);
          depositToKingdomPool(partner, c.cargoResource, c.cargoAmount);
          recordTradeDiplomacy(world, homeKingdom.id, partner.id);
          c.cargoGold = 16;
        } else {
          // Domestic trade delivery boosts prosperity
          depositToKingdomPool(homeKingdom, 'gold', 6);
          c.cargoGold = 10;
        }
        c.state = 'returning';
        c.path = undefined;
        c.pathRepathTimer = 0;
        hooks?.emitParticle?.(c.x, c.y - 0.4, 0, -4.2, '#fde047', 2.0, 0.55);
      } else {
        // Returned safely home with gold!
        depositToKingdomPool(homeKingdom, 'gold', c.cargoGold);
        depositToKingdomPool(homeKingdom, 'food', 4);
        for (let p = 0; p < 5; p++) {
          hooks?.emitParticle?.(
            c.x,
            c.y - 0.4,
            (rng() - 0.5) * 6,
            -4 - rng() * 2,
            '#fde047',
            2.0,
            0.55
          );
        }
        world.caravans.splice(i, 1);
      }
      continue;
    }

    // Recompute road-preferred A* path if needed
    if ((!c.path || c.path.length === 0) && (c.pathRepathTimer ?? 0) <= 0) {
      const res = findTilePath(world, c.x, c.y, goalX, goalY, {
        domain: 'land',
        maxExpansions: 2200,
        smooth: true,
      });
      c.path = res.path.length > 0 ? res.path : undefined;
      c.pathRepathTimer = res.reachable ? 2.5 : 4.0;
      if (!res.reachable && c.state === 'outbound') {
        c.state = 'returning';
        continue;
      }
    }

    let steerX = goalX;
    let steerY = goalY;
    if (c.path && c.path.length > 0) {
      while (c.path.length > 0) {
        if (Math.hypot(c.path[0].x - c.x, c.path[0].y - c.y) <= 0.65) {
          c.path.shift();
        } else {
          break;
        }
      }
      if (c.path.length > 0) {
        steerX = c.path[0].x;
        steerY = c.path[0].y;
      }
    }

    const dx = steerX - c.x;
    const dy = steerY - c.y;
    const d = Math.hypot(dx, dy) || 1;
    const curTx = Math.max(0, Math.min(world.width - 1, Math.floor(c.x)));
    const curTy = Math.max(0, Math.min(world.height - 1, Math.floor(c.y)));
    const curTile = world.tiles[curTy * world.width + curTx];
    const roadLv = curTile?.road ?? 0;
    const roadBoost = roadLv >= 2 ? 1.42 : roadLv >= 1 ? 1.24 : 1.0;
    const spd = 4.6 * roadBoost;

    c.vx = (dx / d) * spd;
    c.vy = (dy / d) * spd;
    if (Math.abs(c.vx) > 0.15) c.facing = c.vx >= 0 ? 1 : -1;
    c.walkPhase += dt * spd * 1.9;

    const nx = Math.max(2, Math.min(world.width - 3, c.x + c.vx * dt));
    const ny = Math.max(2, Math.min(world.height - 3, c.y + c.vy * dt));
    const nt = world.tiles[Math.floor(ny) * world.width + Math.floor(nx)];
    if (nt && isWalkableLand(nt.type) && nt.fire <= 0) {
      c.x = nx;
      c.y = ny;

      // Caravans naturally pack light dirt trade roads when passing over open plains!
      if (
        (nt.road ?? 0) === 0 &&
        nt.flora === 'none' &&
        (nt.type === 'grass' || nt.type === 'soil' || nt.type === 'sand') &&
        rng() < dt * 0.45
      ) {
        setRoadTile(world, Math.floor(nx), Math.floor(ny), ROAD_DIRT);
      }

      if (rng() < dt * 2.5) {
        hooks?.emitParticle?.(c.x, c.y + 0.1, -c.vx * 0.15, -1.2, '#e7e5e4', 1.2, 0.35);
      }
    } else {
      c.path = undefined;
      c.pathRepathTimer = 0;
    }
  }
}
