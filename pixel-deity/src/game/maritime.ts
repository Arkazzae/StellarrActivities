import type {
  Boat,
  BoatKind,
  Building,
  Kingdom,
  Unit,
  WorldState,
} from './types.ts';
import { depositToKingdomPool } from './economy.ts';
import { recordTradeDiplomacy } from './diplomacy.ts';
import { clearUnitPath, findTilePath, hasClearDirectLine } from './pathfinding.ts';
import { getWeatherProfile } from './weather.ts';
import { isWalkableLand, isWaterTile, type Rng } from './worldGen.ts';

export const SHIP_COSTS: Record<BoatKind, { wood: number; stone: number; gold: number }> = {
  fishing: { wood: 14, stone: 0, gold: 4 },
  trade: { wood: 18, stone: 0, gold: 10 },
  transport: { wood: 22, stone: 4, gold: 10 },
};

export const TRANSPORT_CAPACITY = 5;

export interface MaritimeHooks {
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
  pushEvent?: (world: WorldState, text: string, kind: 'kingdom' | 'war' | 'disaster' | 'peace') => void;
}

export function findAdjacentWater(
  world: WorldState,
  tx: number,
  ty: number,
  maxRadius = 2
): { wx: number; wy: number } | null {
  for (let r = 1; r <= maxRadius; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
        const nx = tx + dx;
        const ny = ty + dy;
        if (nx < 2 || nx >= world.width - 2 || ny < 2 || ny >= world.height - 2) continue;
        if (isWaterTile(world.tiles[ny * world.width + nx].type)) {
          return { wx: nx, wy: ny };
        }
      }
    }
  }
  return null;
}

export function findAdjacentWalkableShore(
  world: WorldState,
  wx: number,
  wy: number,
  maxRadius = 3
): { tx: number; ty: number } | null {
  const cx = Math.floor(wx);
  const cy = Math.floor(wy);
  for (let r = 1; r <= maxRadius; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 2 || nx >= world.width - 2 || ny < 2 || ny >= world.height - 2) continue;
        const t = world.tiles[ny * world.width + nx];
        if (isWalkableLand(t.type) && t.type !== 'hills') {
          return { tx: nx, ty: ny };
        }
      }
    }
  }
  return null;
}

/**
 * Finds a water tile right off the coastline near (goalX, goalY) where a transport ship can land troops.
 */
export function findCoastalLandingNear(
  world: WorldState,
  goalX: number,
  goalY: number,
  searchRadius = 22
): { wx: number; wy: number; shoreX: number; shoreY: number } | null {
  let best: { wx: number; wy: number; shoreX: number; shoreY: number } | null = null;
  let bestDist = Infinity;

  const minX = Math.max(3, Math.floor(goalX - searchRadius));
  const maxX = Math.min(world.width - 4, Math.ceil(goalX + searchRadius));
  const minY = Math.max(3, Math.floor(goalY - searchRadius));
  const maxY = Math.min(world.height - 4, Math.ceil(goalY + searchRadius));

  for (let ty = minY; ty <= maxY; ty++) {
    for (let tx = minX; tx <= maxX; tx++) {
      const tile = world.tiles[ty * world.width + tx];
      if (!isWaterTile(tile.type)) continue;

      // Must be directly adjacent to walkable land so troops can step straight onto the beach
      const shore = findAdjacentWalkableShore(world, tx, ty, 1);
      if (!shore) continue;

      const d = Math.hypot(shore.tx - goalX, shore.ty - goalY);
      if (d < bestDist) {
        bestDist = d;
        best = { wx: tx + 0.5, wy: ty + 0.5, shoreX: shore.tx + 0.5, shoreY: shore.ty + 0.5 };
      }
    }
  }

  return best;
}

export function spawnShipFromPort(
  world: WorldState,
  kingdom: Kingdom,
  port: Building,
  kind: BoatKind
): Boat | null {
  if (world.boats.length >= 36) return null;
  const water = findAdjacentWater(world, port.tx, port.ty, 2);
  if (!water) return null;

  const boat: Boat = {
    id: world.nextId++,
    kingdomId: kingdom.id,
    race: kingdom.race,
    kind,
    state: 'docked',
    x: water.wx + 0.5,
    y: water.wy + 0.5,
    vx: 0,
    vy: 0,
    angle: 0,
    hp: kind === 'transport' ? 180 : kind === 'trade' ? 140 : 100,
    homePortX: water.wx + 0.5,
    homePortY: water.wy + 0.5,
    targetX: water.wx + 0.5,
    targetY: water.wy + 0.5,
    targetKingdomId: 0,
    passengerIds: [],
    cargoAmount: 0,
    stateTimer: 1.5,
  };
  world.boats.push(boat);
  return boat;
}

function isWaterCoord(world: WorldState, x: number, y: number): boolean {
  const tx = Math.floor(x);
  const ty = Math.floor(y);
  if (tx < 2 || tx >= world.width - 2 || ty < 2 || ty >= world.height - 2) return false;
  return isWaterTile(world.tiles[ty * world.width + tx].type);
}

/**
 * Steers a boat smoothly across water toward (targetX, targetY) using Water A*
 * pathfinding to navigate cleanly around islands and peninsulas.
 */
function steerBoatOverWater(
  world: WorldState,
  boat: Boat,
  targetX: number,
  targetY: number,
  speed: number,
  dt: number,
  rng: Rng,
  hooks?: MaritimeHooks
): void {
  const dxGoal = targetX - boat.x;
  const dyGoal = targetY - boat.y;
  const distGoal = Math.hypot(dxGoal, dyGoal);
  if (distGoal < 0.45) {
    boat.vx *= 0.6;
    boat.vy *= 0.6;
    boat.path = undefined;
    return;
  }

  boat.pathRepathTimer = Math.max(0, (boat.pathRepathTimer ?? 0) - dt);

  let steerX = targetX;
  let steerY = targetY;

  // Fast-path: direct unobstructed open water doesn't need A* waypoints
  if (distGoal <= 5 || hasClearDirectLine(world, boat.x, boat.y, targetX, targetY, 'water', false, 2.2)) {
    boat.path = undefined;
  } else {
    const goalShifted =
      boat.pathGoalX === undefined ||
      boat.pathGoalY === undefined ||
      Math.hypot(targetX - boat.pathGoalX, targetY - boat.pathGoalY) > 2.2;

    if (!boat.path || boat.path.length === 0 || (goalShifted && boat.pathRepathTimer <= 0)) {
      const res = findTilePath(world, boat.x, boat.y, targetX, targetY, {
        domain: 'water',
        maxExpansions: 2800,
        smooth: true,
      });
      boat.path = res.path.length > 0 ? res.path : undefined;
      boat.pathGoalX = targetX;
      boat.pathGoalY = targetY;
      boat.pathRepathTimer = res.reachable ? 1.4 : 2.2;
    }

    if (boat.path && boat.path.length > 0) {
      while (boat.path.length > 0) {
        const wp = boat.path[0];
        if (Math.hypot(wp.x - boat.x, wp.y - boat.y) <= 0.72) {
          boat.path.shift();
        } else {
          break;
        }
      }
      if (boat.path.length > 0) {
        // If current waypoint is somehow obscured by a peninsula corner, repath immediately
        if (
          boat.pathRepathTimer <= 0 &&
          !hasClearDirectLine(world, boat.x, boat.y, boat.path[0].x, boat.path[0].y, 'water', false, 2.2)
        ) {
          const res = findTilePath(world, boat.x, boat.y, targetX, targetY, {
            domain: 'water',
            maxExpansions: 2800,
            smooth: true,
          });
          boat.path = res.path.length > 0 ? res.path : undefined;
          boat.pathGoalX = targetX;
          boat.pathGoalY = targetY;
          boat.pathRepathTimer = 0.8;
        }
        if (boat.path && boat.path.length > 0) {
          steerX = boat.path[0].x;
          steerY = boat.path[0].y;
        }
      }
    }
  }

  const dx = steerX - boat.x;
  const dy = steerY - boat.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 0.2) {
    boat.vx *= 0.6;
    boat.vy *= 0.6;
    return;
  }

  const desiredAngle = Math.atan2(dy, dx);
  const probeAngles = [0, 0.42, -0.42, 0.9, -0.9, 1.45, -1.45, 2.15, -2.15, Math.PI];
  const probeDist = Math.min(dist, Math.min(1.6, Math.max(0.85, speed * dt * 1.6)));

  let chosenAngle = desiredAngle;
  let foundWater = false;

  for (let i = 0; i < probeAngles.length; i++) {
    const candidate = desiredAngle + probeAngles[i];
    const px = boat.x + Math.cos(candidate) * probeDist;
    const py = boat.y + Math.sin(candidate) * probeDist;
    if (isWaterCoord(world, px, py)) {
      chosenAngle = candidate;
      foundWater = true;
      break;
    }
  }

  if (!foundWater) {
    boat.vx *= -0.4;
    boat.vy *= -0.4;
    boat.path = undefined;
    boat.pathRepathTimer = 0;
    return;
  }

  const weather = getWeatherProfile(world);
  const effectiveSpeed = speed * weather.seaSpeedMult;
  const tvx = Math.cos(chosenAngle) * effectiveSpeed;
  const tvy = Math.sin(chosenAngle) * effectiveSpeed;
  boat.vx += (tvx - boat.vx) * Math.min(1, dt * 6);
  boat.vy += (tvy - boat.vy) * Math.min(1, dt * 6);
  boat.angle = Math.atan2(boat.vy, boat.vx);

  const nx = boat.x + boat.vx * dt;
  const ny = boat.y + boat.vy * dt;
  if (isWaterCoord(world, nx, ny)) {
    boat.x = nx;
    boat.y = ny;
    if (rng() < dt * (weather.state === 'stormy' ? 12 : 7)) {
      hooks?.emitParticle?.(
        boat.x - Math.cos(boat.angle) * 0.6,
        boat.y - Math.sin(boat.angle) * 0.6,
        -boat.vx * 0.25 + (weather.state === 'stormy' ? weather.targetWindX * 0.5 : 0),
        -boat.vy * 0.25 - (weather.state === 'stormy' ? 1.5 : 0),
        weather.state === 'stormy' ? '#e0f2fe' : '#bae6fd',
        weather.state === 'stormy' ? 1.8 : 1.4,
        0.45
      );
    }
  } else {
    // Slide tangentially along shoreline if straight step hits sand, and force a fresh A* route
    if (isWaterCoord(world, nx, boat.y)) {
      boat.x = nx;
    } else if (isWaterCoord(world, boat.x, ny)) {
      boat.y = ny;
    }
    boat.path = undefined;
    boat.pathRepathTimer = 0;
  }
}

export function boardUnitOntoBoat(
  boat: Boat,
  unit: Unit,
  hooks?: MaritimeHooks
): boolean {
  if (boat.passengerIds.length >= TRANSPORT_CAPACITY) return false;
  if (unit.onBoat || unit.koTimer > 0) return false;

  unit.onBoat = true;
  unit.boatId = boat.id;
  unit.boardingBoatId = null;
  unit.x = boat.x;
  unit.y = boat.y;
  unit.vx = 0;
  unit.vy = 0;
  unit.workTimer = 0;
  unit.gatherTx = -1;
  unit.gatherTy = -1;
  clearUnitPath(unit);
  boat.passengerIds.push(unit.id);

  hooks?.emitParticle?.(boat.x, boat.y - 0.3, 0, -3.5, '#e0f2fe', 1.8, 0.45);
  return true;
}

export function disembarkBoatPassengers(
  world: WorldState,
  boat: Boat,
  kingdom: Kingdom | null,
  rng: Rng,
  hooks?: MaritimeHooks
): number {
  const shore = findAdjacentWalkableShore(world, boat.x, boat.y, 4);
  if (!shore) return 0;

  let landed = 0;
  const enemyKingdom =
    boat.targetKingdomId !== 0
      ? world.kingdoms.find((k) => k.id === boat.targetKingdomId) ?? null
      : null;

  for (let i = 0; i < boat.passengerIds.length; i++) {
    const uid = boat.passengerIds[i];
    const u = world.units.find((unit) => unit.id === uid);
    if (!u || u.koTimer > 0) continue;

    // Spread disembarking units onto walkable beach/grass tiles around the landing point
    let landX = shore.tx + 0.5;
    let landY = shore.ty + 0.5;
    for (let attempt = 0; attempt < 8; attempt++) {
      const cx = shore.tx + Math.round((rng() - 0.5) * 3);
      const cy = shore.ty + Math.round((rng() - 0.5) * 3);
      if (cx > 2 && cx < world.width - 2 && cy > 2 && cy < world.height - 2) {
        const t = world.tiles[cy * world.width + cx];
        if (isWalkableLand(t.type) && t.type !== 'hills') {
          landX = cx + 0.5;
          landY = cy + 0.5;
          break;
        }
      }
    }

    u.onBoat = false;
    u.boatId = null;
    u.boardingBoatId = null;
    u.x = landX;
    u.y = landY;
    u.vx = 0;
    u.vy = 0;
    clearUnitPath(u);

    if (enemyKingdom) {
      u.targetX = enemyKingdom.capitalX + (rng() - 0.5) * 4;
      u.targetY = enemyKingdom.capitalY + (rng() - 0.5) * 4;
      u.aiTimer = 3.5;
    } else {
      u.targetX = landX + (rng() - 0.5) * 5;
      u.targetY = landY + (rng() - 0.5) * 5;
      u.aiTimer = 2.0;
    }

    hooks?.emitParticle?.(landX, landY - 0.2, (rng() - 0.5) * 4, -4, '#bae6fd', 2.0, 0.5);
    landed++;
  }

  boat.passengerIds = [];

  if (landed > 0 && kingdom) {
    if (enemyKingdom && kingdom.wars.includes(enemyKingdom.id)) {
      hooks?.pushEvent?.(
        world,
        `Desant! Flota ${kingdom.name} wylądowała u brzegów ${enemyKingdom.name} (${landed} woj.)`,
        'war'
      );
    } else {
      // Peaceful beachhead expedition claims new island coast!
      hooks?.claimTerritory?.(world, kingdom.id, shore.tx, shore.ty, 5);
    }
  }

  return landed;
}

/**
 * Guides units summoned to board a docked transport ship at their kingdom's shipyard.
 * Returns true if the unit is actively marching to board its transport ship.
 */
export function stepUnitBoarding(
  world: WorldState,
  unit: Unit,
  hooks?: MaritimeHooks
): boolean {
  if (!unit.boardingBoatId || unit.onBoat) return false;

  const boat = world.boats.find((b) => b.id === unit.boardingBoatId);
  if (!boat || boat.state !== 'boarding' || boat.passengerIds.length >= TRANSPORT_CAPACITY) {
    unit.boardingBoatId = null;
    return false;
  }

  const dist = Math.hypot(boat.x - unit.x, boat.y - unit.y);
  if (dist <= 2.65) {
    boardUnitOntoBoat(boat, unit, hooks);
    return true;
  }

  unit.targetX = boat.x;
  unit.targetY = boat.y;
  return true;
}

function findUnclaimedIslandShore(
  world: WorldState,
  kingdom: Kingdom,
  rng: Rng
): { wx: number; wy: number } | null {
  for (let attempt = 0; attempt < 24; attempt++) {
    const rx = 6 + Math.floor(rng() * (world.width - 12));
    const ry = 6 + Math.floor(rng() * (world.height - 12));
    const t = world.tiles[ry * world.width + rx];
    if (t.type !== 'grass' || t.kingdomId !== 0) continue;
    if (Math.hypot(rx - kingdom.capitalX, ry - kingdom.capitalY) < 26) continue;
    const landing = findCoastalLandingNear(world, rx, ry, 10);
    if (landing) return { wx: landing.wx, wy: landing.wy };
  }
  return null;
}

function summonPassengersForTransport(
  world: WorldState,
  boat: Boat,
  kingdom: Kingdom,
  warInvasion: boolean
): void {
  const alreadySummoned = world.units.filter(
    (u) =>
      u.koTimer <= 0 &&
      u.kingdomId === kingdom.id &&
      (u.boardingBoatId === boat.id || u.boatId === boat.id)
  ).length;

  let needed = TRANSPORT_CAPACITY - alreadySummoned;
  if (needed <= 0) return;

  // Prefer soldiers & archers for war desant; villagers/soldiers for peaceful island landing
  const candidates = world.units
    .filter((u) => {
      if (u.koTimer > 0 || u.kingdomId !== kingdom.id || u.onBoat || u.boardingBoatId) return false;
      if (u.role === 'king') return false;
      if (warInvasion) return u.role === 'soldier' || u.role === 'archer';
      return u.role === 'villager' || u.role === 'soldier';
    })
    .sort((a, b) => Math.hypot(a.x - boat.x, a.y - boat.y) - Math.hypot(b.x - boat.x, b.y - boat.y));

  for (let i = 0; i < candidates.length && needed > 0; i++) {
    const u = candidates[i];
    const distToShip = Math.hypot(u.x - boat.x, u.y - boat.y);
    if (distToShip > 14) continue;
    // Never pull troops who have already landed near the overseas destination back across water!
    if (
      warInvasion &&
      Math.hypot(u.x - boat.targetX, u.y - boat.targetY) < distToShip
    ) {
      continue;
    }
    u.boardingBoatId = boat.id;
    u.gatherTx = -1;
    u.gatherTy = -1;
    u.workTimer = 0;
    needed--;
  }
}

/**
 * Steps all ships in the world: fishing boats, inter-kingdom trade ships, and troop transport desant warships.
 */
export function stepMaritimeFleet(
  world: WorldState,
  dt: number,
  rng: Rng,
  hooks?: MaritimeHooks
): void {
  for (let i = world.boats.length - 1; i >= 0; i--) {
    const boat = world.boats[i];
    const kingdom = world.kingdoms.find((k) => k.id === boat.kingdomId) ?? null;

    if (!kingdom || boat.hp <= 0) {
      // Safely release any passengers if boat was destroyed or kingdom fell
      if (boat.passengerIds.length > 0) {
        disembarkBoatPassengers(world, boat, kingdom, rng, hooks);
      }
      world.boats.splice(i, 1);
      continue;
    }

    const weather = getWeatherProfile(world);
    const timerRate =
      boat.state === 'sailing' || boat.state === 'returning'
        ? Math.max(0.5, weather.seaSpeedMult)
        : 1.0;
    boat.stateTimer -= dt * timerRate;

    // Keep boarded troops synced with the ship's deck
    if (boat.passengerIds.length > 0) {
      for (let p = boat.passengerIds.length - 1; p >= 0; p--) {
        const u = world.units.find((unit) => unit.id === boat.passengerIds[p]);
        if (!u || u.koTimer > 0) {
          boat.passengerIds.splice(p, 1);
          continue;
        }
        u.onBoat = true;
        u.boatId = boat.id;
        u.x = boat.x;
        u.y = boat.y;
        u.vx = 0;
        u.vy = 0;
      }
    }

    // --- 1. FISHING BOAT ---
    if (boat.kind === 'fishing') {
      if (boat.state === 'docked') {
        if (boat.stateTimer <= 0) {
          // Pick a nearby open-water fishing school
          for (let attempt = 0; attempt < 14; attempt++) {
            const a = rng() * Math.PI * 2;
            const r = 7 + rng() * 14;
            const fx = boat.homePortX + Math.cos(a) * r;
            const fy = boat.homePortY + Math.sin(a) * r;
            if (isWaterCoord(world, fx, fy)) {
              boat.targetX = fx;
              boat.targetY = fy;
              boat.state = 'sailing';
              boat.stateTimer = 14;
              break;
            }
          }
        }
      } else if (boat.state === 'sailing') {
        steerBoatOverWater(world, boat, boat.targetX, boat.targetY, 5.4, dt, rng, hooks);
        if (Math.hypot(boat.targetX - boat.x, boat.targetY - boat.y) <= 2.2 || boat.stateTimer <= 0) {
          // Cast fishing nets (stormy seas yield smaller catches)!
          boat.cargoAmount = Math.max(5, Math.round(14 * weather.fishingCatchMult));
          boat.state = 'returning';
          boat.stateTimer = 18;
          for (let sp = 0; sp < 4; sp++) {
            hooks?.emitParticle?.(boat.x, boat.y, (rng() - 0.5) * 4, -3.5, '#7dd3fc', 1.6, 0.45);
          }
        }
      } else {
        steerBoatOverWater(world, boat, boat.homePortX, boat.homePortY, 5.4, dt, rng, hooks);
        if (Math.hypot(boat.homePortX - boat.x, boat.homePortY - boat.y) <= 2.8 || boat.stateTimer <= 0) {
          depositToKingdomPool(kingdom, 'food', boat.cargoAmount || 12);
          boat.cargoAmount = 0;
          boat.state = 'docked';
          boat.stateTimer = 2.5 + rng() * 2;
          hooks?.emitParticle?.(boat.x, boat.y - 0.4, 0, -4, '#4ade80', 1.9, 0.5);
        }
      }
      continue;
    }

    // --- 2. TRADE SHIP ---
    if (boat.kind === 'trade') {
      if (boat.state === 'docked') {
        if (boat.stateTimer <= 0) {
          // Priority A: Peaceful foreign kingdom ports!
          const foreignPorts = world.buildings.filter(
            (b) => b.kind === 'port' && b.kingdomId !== kingdom.id && !kingdom.wars.includes(b.kingdomId)
          );
          if (foreignPorts.length > 0) {
            const targetPort = foreignPorts[Math.floor(rng() * foreignPorts.length)];
            const water = findAdjacentWater(world, targetPort.tx, targetPort.ty, 2);
            if (water) {
              boat.targetX = water.wx + 0.5;
              boat.targetY = water.wy + 0.5;
              boat.targetKingdomId = targetPort.kingdomId;
              boat.state = 'sailing';
              boat.stateTimer = 42;
              continue;
            }
          }

          // Priority B: Any peaceful foreign coastal city (even before they finish a port) or domestic overseas port/colony!
          const coastalCandidates: Array<{ wx: number; wy: number; kingdomId: number }> = [];
          const peacefulForeign = world.kingdoms.filter(
            (k) => k.id !== kingdom.id && !kingdom.wars.includes(k.id) && k.population > 0
          );
          for (const fk of peacefulForeign) {
            const landing = findCoastalLandingNear(world, fk.capitalX, fk.capitalY, 16);
            if (landing) {
              coastalCandidates.push({ wx: landing.wx, wy: landing.wy, kingdomId: fk.id });
            }
          }
          // Also allow trade with own distant colonies
          const ownColonies = (world.cities ?? []).filter(
            (c) => c.kingdomId === kingdom.id && Math.hypot(c.tx - boat.homePortX, c.ty - boat.homePortY) > 22
          );
          for (const col of ownColonies) {
            const landing = findCoastalLandingNear(world, col.tx, col.ty, 14);
            if (landing) {
              coastalCandidates.push({ wx: landing.wx, wy: landing.wy, kingdomId: kingdom.id });
            }
          }

          if (coastalCandidates.length > 0) {
            const pick = coastalCandidates[Math.floor(rng() * coastalCandidates.length)];
            boat.targetX = pick.wx;
            boat.targetY = pick.wy;
            boat.targetKingdomId = pick.kingdomId;
            boat.state = 'sailing';
            boat.stateTimer = 42;
            continue;
          }

          // Fallback: coastal merchant run if no reachable trade partner exists yet
          const a = rng() * Math.PI * 2;
          const fx = boat.homePortX + Math.cos(a) * 16;
          const fy = boat.homePortY + Math.sin(a) * 16;
          if (isWaterCoord(world, fx, fy)) {
            boat.targetX = fx;
            boat.targetY = fy;
            boat.targetKingdomId = 0;
            boat.state = 'sailing';
            boat.stateTimer = 18;
          }
        }
      } else if (boat.state === 'sailing') {
        steerBoatOverWater(world, boat, boat.targetX, boat.targetY, 6.4, dt, rng, hooks);
        if (Math.hypot(boat.targetX - boat.x, boat.targetY - boat.y) <= 3.4 || boat.stateTimer <= 0) {
          const partner =
            boat.targetKingdomId !== 0 && boat.targetKingdomId !== kingdom.id
              ? world.kingdoms.find((k) => k.id === boat.targetKingdomId)
              : null;
          if (partner && !kingdom.wars.includes(partner.id)) {
            depositToKingdomPool(partner, 'gold', 12);
            depositToKingdomPool(partner, 'food', 6);
            recordTradeDiplomacy(world, kingdom.id, partner.id);
            boat.cargoAmount = 20;
          } else {
            boat.cargoAmount = 11;
          }
          boat.state = 'returning';
          boat.stateTimer = 42;
          hooks?.emitParticle?.(boat.x, boat.y - 0.5, 0, -4, '#fde047', 2.0, 0.55);
        }
      } else {
        steerBoatOverWater(world, boat, boat.homePortX, boat.homePortY, 6.4, dt, rng, hooks);
        if (Math.hypot(boat.homePortX - boat.x, boat.homePortY - boat.y) <= 3.2 || boat.stateTimer <= 0) {
          depositToKingdomPool(kingdom, 'gold', boat.cargoAmount || 10);
          depositToKingdomPool(kingdom, 'wood', 4);
          boat.cargoAmount = 0;
          boat.targetKingdomId = 0;
          boat.state = 'docked';
          boat.stateTimer = 3.0 + rng() * 2;
          hooks?.emitParticle?.(boat.x, boat.y - 0.5, 0, -4.5, '#fde047', 2.1, 0.6);
        }
      }
      continue;
    }

    // --- 3. TRANSPORT / AMPHIBIOUS LANDING (DESANT) SHIP ---
    if (boat.state === 'docked') {
      if (boat.stateTimer <= 0) {
        // Priority A: War invasion across the sea!
        if (kingdom.wars.length > 0) {
          const enemy = world.kingdoms.find((k) => k.id === kingdom.wars[0]);
          if (enemy) {
            const landing = findCoastalLandingNear(world, enemy.capitalX, enemy.capitalY, 22);
            if (landing) {
              boat.targetX = landing.wx;
              boat.targetY = landing.wy;
              boat.targetKingdomId = enemy.id;
              boat.state = 'boarding';
              boat.stateTimer = 8.5;
              summonPassengersForTransport(world, boat, kingdom, true);
              continue;
            }
          }
        }
        // Priority B: Peaceful overseas expedition when kingdom is thriving
        if (kingdom.population >= 10 && rng() < 0.35) {
          const expedition = findUnclaimedIslandShore(world, kingdom, rng);
          if (expedition) {
            boat.targetX = expedition.wx;
            boat.targetY = expedition.wy;
            boat.targetKingdomId = 0;
            boat.state = 'boarding';
            boat.stateTimer = 7.5;
            summonPassengersForTransport(world, boat, kingdom, false);
            continue;
          }
        }
        boat.stateTimer = 3.0;
      }
    } else if (boat.state === 'boarding') {
      // Gently stay moored at home shipyard while waiting for troops to board
      steerBoatOverWater(world, boat, boat.homePortX, boat.homePortY, 2.8, dt, rng, hooks);
      summonPassengersForTransport(world, boat, kingdom, boat.targetKingdomId !== 0);

      const readyToSail =
        boat.passengerIds.length >= 3 ||
        (boat.stateTimer <= 2.5 && boat.passengerIds.length >= 1);

      if (readyToSail) {
        // Release any unboarded stragglers so they return to normal duty
        for (const u of world.units) {
          if (u.boardingBoatId === boat.id) u.boardingBoatId = null;
        }
        boat.state = 'sailing';
        boat.stateTimer = 28;
      } else if (boat.stateTimer <= 0) {
        for (const u of world.units) {
          if (u.boardingBoatId === boat.id) u.boardingBoatId = null;
        }
        boat.state = 'docked';
        boat.stateTimer = 4.0;
      }
    } else if (boat.state === 'sailing') {
      steerBoatOverWater(world, boat, boat.targetX, boat.targetY, 6.6, dt, rng, hooks);
      const dist = Math.hypot(boat.targetX - boat.x, boat.targetY - boat.y);
      const shoreInReach = findAdjacentWalkableShore(world, boat.x, boat.y, 3) !== null;
      const nearTargetShore = (dist <= 3.2 && shoreInReach) || (boat.stateTimer <= 4 && shoreInReach);
      if (nearTargetShore || boat.stateTimer <= 0) {
        boat.state = 'landing';
        boat.stateTimer = 4.0;
      }
    } else if (boat.state === 'landing') {
      const landed = disembarkBoatPassengers(world, boat, kingdom, rng, hooks);
      if (landed > 0 || boat.passengerIds.length === 0 || boat.stateTimer <= 0) {
        boat.state = 'returning';
        boat.stateTimer = 28;
      } else {
        // Nudge closer to shoreline if slightly offshore
        steerBoatOverWater(world, boat, boat.targetX, boat.targetY, 4.2, dt, rng, hooks);
      }
    } else {
      // returning home to shipyard
      steerBoatOverWater(world, boat, boat.homePortX, boat.homePortY, 6.2, dt, rng, hooks);
      if (Math.hypot(boat.homePortX - boat.x, boat.homePortY - boat.y) <= 3.0 || boat.stateTimer <= 0) {
        boat.state = 'docked';
        boat.targetKingdomId = 0;
        boat.stateTimer = 3.5;
      }
    }
  }
}
