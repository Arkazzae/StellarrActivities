import { ALL_FACTIONS, TILE_SIZE } from './types.ts';
import type { AiTactic, EnemyArchetype, Faction, FactionBase, PoiPoint, UnitTank } from './types.ts';

export interface TacticEvaluationContext {
  faction: Faction;
  bases: Record<Faction, FactionBase>;
  pois: PoiPoint[];
  units: UnitTank[];
  rand: () => number;
}

/**
 * Evaluates battlefield state for a faction HQ and chooses one of 4 tactical doctrines:
 * - 'fortify': Emergency defense when <= 1 of own 3 home POIs remain OR HQ is taking heavy pressure
 * - 'siege': Artillery & heavy push whenever any rival HQ shield is down
 * - 'flank': Coordinated flanking sweeps (favored by Syndicate & Phantom)
 * - 'blitz': Concentrated front-line spearhead (favored by Crimson & Alliance)
 */
export function evaluateFactionTactic(ctx: TacticEvaluationContext): AiTactic {
  const { faction, bases, pois, rand } = ctx;
  const ownBase = bases[faction];
  if (!ownBase || ownBase.destroyed) return 'blitz';

  const homePois = pois.filter((p) => p.homeFaction === faction);
  const homePoisHeld = homePois.filter((p) => p.owner === faction).length;
  const homePoiUnderContest = homePois.some((p) => p.contested || p.owner !== faction);

  // 1. Emergency defense if HQ shield is threatened (<= 1 home POI held) or HQ damaged
  if (homePoisHeld <= 1 || (!ownBase.shielded && homePois.length > 0)) {
    return 'fortify';
  }
  if (ownBase.hp < ownBase.maxHp * 0.72 && homePoiUnderContest) {
    return 'fortify';
  }

  // 2. If any surviving rival HQ is exposed (all 3 of its home POIs captured), launch Siege or Blitz!
  const anyExposedRival = ALL_FACTIONS.some(
    (f) => f !== faction && !bases[f].destroyed && !bases[f].shielded,
  );
  if (anyExposedRival) {
    if (faction === 'violet' || faction === 'red') {
      return rand() < 0.78 ? 'siege' : 'blitz';
    }
    return rand() < 0.58 ? 'siege' : 'blitz';
  }

  // 3. Faction personality-weighted tactical doctrine rotation
  const r = rand();
  switch (faction) {
    case 'red': // Crimson: aggressive Blitz / Siege shock doctrine
      if (r < 0.5) return 'blitz';
      if (r < 0.8) return 'siege';
      return 'flank';
    case 'green': // Syndicate: fast Flanking & Blitz raiders
      if (r < 0.55) return 'flank';
      if (r < 0.85) return 'blitz';
      return 'fortify';
    case 'violet': // Phantom: Siege artillery & surgical Flankers
      if (r < 0.48) return 'siege';
      if (r < 0.85) return 'flank';
      return 'fortify';
    case 'blue': // Allied AI default when not manually overridden by player
    default:
      if (r < 0.42) return 'blitz';
      if (r < 0.76) return 'flank';
      return 'fortify';
  }
}

export interface TacticalObjectiveResult {
  x: number;
  y: number;
  poiId: number | null;
  retreating: boolean;
}

/**
 * Selects a strategic waypoint for an individual AI tank based on its faction's active AiTactic,
 * unit archetype, HP state (tactical retreat), and per-faction 3-POI shield logic.
 */
export function selectTacticalObjective(
  u: UnitTank,
  tactic: AiTactic,
  bases: Record<Faction, FactionBase>,
  pois: PoiPoint[],
  worldWidth: number,
  worldHeight: number,
): TacticalObjectiveResult {
  const ownBase = bases[u.faction];

  // 1. Tactical Retreat: damaged multi-HP tanks fall back toward friendly HQ / rear lines
  if (!ownBase.destroyed && u.maxHp >= 3 && u.hp <= 1) {
    const distHome = Math.hypot(ownBase.spawnX - u.x, ownBase.spawnY - u.y);
    if (distHome > TILE_SIZE * 4.2) {
      return {
        x: ownBase.spawnX,
        y: ownBase.spawnY,
        poiId: null,
        retreating: true,
      };
    }
  }

  // 2. Exposed rival HQ target check (high priority in Siege & Blitz, or for Siege units)
  let bestExposedBase: FactionBase | null = null;
  let bestExposedDist = Infinity;
  for (const f of ALL_FACTIONS) {
    if (f === u.faction) continue;
    const b = bases[f];
    if (b.destroyed || b.shielded) continue;
    const d = Math.hypot(b.x - u.x, b.y - u.y);
    if (d < bestExposedDist) {
      bestExposedDist = d;
      bestExposedBase = b;
    }
  }

  if (bestExposedBase) {
    const shouldPushHq =
      tactic === 'siege' ||
      tactic === 'blitz' ||
      (tactic === 'flank' && u.id % 2 === 0) ||
      (tactic === 'fortify' && bestExposedDist < TILE_SIZE * 14);
    if (shouldPushHq) {
      return {
        x: bestExposedBase.x,
        y: bestExposedBase.y,
        poiId: null,
        retreating: false,
      };
    }
  }

  // 3. Score POIs according to active tactical doctrine!
  // Precompute how many of each rival faction's 3 POIs are already lost (finishing the 3rd drops their shield!)
  const remainingHomePois: Record<Faction, number> = { blue: 0, red: 0, green: 0, violet: 0 };
  for (const poi of pois) {
    if (poi.owner === poi.homeFaction) {
      remainingHomePois[poi.homeFaction]++;
    }
  }

  let bestPoi: PoiPoint | null = null;
  let bestScore = -Infinity;

  for (const poi of pois) {
    const targetBase = bases[poi.homeFaction];
    if (targetBase.destroyed && poi.owner === u.faction) continue;

    const dist = Math.hypot(poi.x - u.x, poi.y - u.y);
    let score = -dist * 0.16;

    const isHomePoi = poi.homeFaction === u.faction;
    const isOwnedByUs = poi.owner === u.faction;

    if (tactic === 'fortify') {
      if (isHomePoi) {
        score += 180;
        if (!isOwnedByUs) score += 140; // Urgently recapture lost home POI!
        if (poi.contested) score += 110;
      } else if (poi.contested) {
        score += 45;
      }
    } else if (tactic === 'blitz') {
      // Concentrate squads on cracking a single rival faction's remaining POIs!
      if (!isHomePoi && !targetBase.destroyed && poi.owner === poi.homeFaction) {
        score += 130;
        // Huge bonus if rival only has 1 home POI left -> capture drops their shield!
        if (remainingHomePois[poi.homeFaction] === 1) score += 120;
        else if (remainingHomePois[poi.homeFaction] === 2) score += 55;
      } else if (isHomePoi && !isOwnedByUs) {
        score += 85;
      }
      if (poi.contested) score += 65;
    } else if (tactic === 'flank') {
      // Spread out onto weakly defended / side POIs that aren't already ours
      if (!isOwnedByUs) score += 115;
      if (!isHomePoi && !targetBase.destroyed && poi.owner === poi.homeFaction) {
        score += 80;
        if (remainingHomePois[poi.homeFaction] === 1) score += 90;
      }
      if (!poi.contested && !isOwnedByUs) score += 45; // Sneak undefended POIs
      // Spread units across different POIs using deterministic squad hash
      if ((u.id + poi.id) % 3 === 0) score += 55;
    } else {
      // 'siege': Focus on cracking rival shield POIs near surviving HQs
      if (!isHomePoi && !targetBase.destroyed && poi.owner === poi.homeFaction) {
        score += 145;
        if (remainingHomePois[poi.homeFaction] === 1) score += 130;
      } else if (isHomePoi && !isOwnedByUs) {
        score += 75;
      }
      if (poi.contested) score += 50;
    }

    if (score > bestScore) {
      bestScore = score;
      bestPoi = poi;
    }
  }

  if (bestPoi) {
    return {
      x: bestPoi.x,
      y: bestPoi.y,
      poiId: bestPoi.id,
      retreating: false,
    };
  }

  return {
    x: worldWidth / 2,
    y: worldHeight / 2,
    poiId: null,
    retreating: false,
  };
}

/**
 * Computes tactical steering direction (normalized) incorporating doctrine-specific movement:
 * - Retreating tanks pull directly back to HQ
 * - Flankers arc laterally around targets at medium range (4.5..11 tiles)
 * - Siege/Mortar units keep standoff bombardment distance (5.5..9.5 tiles)
 * - Blitz units press straight down avenues aggressively
 */
export function computeTacticalSteering(params: {
  unitX: number;
  unitY: number;
  archetype: EnemyArchetype;
  flankSide: -1 | 1;
  tactic: AiTactic;
  retreating: boolean;
  objX: number;
  objY: number;
  hostile: { x: number; y: number; dist: number } | null;
  rand: () => number;
}): { dirX: number; dirY: number; repathTime: number } {
  const { unitX, unitY, archetype, flankSide, tactic, retreating, objX, objY, hostile, rand } =
    params;

  // 1. Retreating unit pulls directly back to cover / HQ
  if (retreating) {
    const dx = objX - unitX;
    const dy = objY - unitY;
    const len = Math.hypot(dx, dy) || 1;
    return {
      dirX: dx / len,
      dirY: dy / len,
      repathTime: 0.45 + rand() * 0.25,
    };
  }

  const distObj = Math.hypot(objX - unitX, objY - unitY);
  if (!hostile && distObj < TILE_SIZE * 1.2) {
    const ang = rand() * Math.PI * 2;
    return {
      dirX: Math.cos(ang) * 0.45,
      dirY: Math.sin(ang) * 0.45,
      repathTime: 0.75 + rand() * 0.5,
    };
  }

  const engageTarget = hostile && hostile.dist < TILE_SIZE * 6.4;
  const tx = engageTarget ? hostile.x : objX;
  const ty = engageTarget ? hostile.y : objY;
  const dx = tx - unitX;
  const dy = ty - unitY;
  const dist = Math.hypot(dx, dy) || 1;
  const nx = dx / dist;
  const ny = dy / dist;

  // 2. Mortar / Siege standoff kiting
  if (archetype === 'mortar' || (tactic === 'siege' && archetype === 'bruiser' && hostile)) {
    const targetDist = hostile ? hostile.dist : dist;
    const minRange = archetype === 'mortar' ? TILE_SIZE * 5.6 : TILE_SIZE * 4.2;
    const maxRange = archetype === 'mortar' ? TILE_SIZE * 9.2 : TILE_SIZE * 7.2;
    if (targetDist < minRange) {
      return { dirX: -nx, dirY: -ny, repathTime: 0.6 + rand() * 0.4 };
    }
    if (targetDist > maxRange) {
      return { dirX: nx, dirY: ny, repathTime: 0.65 + rand() * 0.4 };
    }
    // Strafe perpendicular while maintaining siege range
    return {
      dirX: -ny * flankSide,
      dirY: nx * flankSide,
      repathTime: 0.75 + rand() * 0.5,
    };
  }

  // 3. Flank doctrine (or Scout/Vanguard flanking maneuver): arc sideways around target
  if (
    tactic === 'flank' &&
    (archetype === 'scout' || archetype === 'vanguard') &&
    dist > TILE_SIZE * 3.8 &&
    dist < TILE_SIZE * 12.5
  ) {
    const baseAngle = Math.atan2(ny, nx);
    const flankAngle = baseAngle + flankSide * 0.72; // ~41 deg lateral arc
    return {
      dirX: Math.cos(flankAngle),
      dirY: Math.sin(flankAngle),
      repathTime: 0.65 + rand() * 0.45,
    };
  }

  // 4. Blitz doctrine: direct decisive avenue push with minimal jitter
  if (tactic === 'blitz') {
    if (Math.abs(dx) > Math.abs(dy) && rand() < 0.78) {
      const vx = Math.sign(dx);
      const vy = (rand() - 0.5) * 0.22;
      const m = Math.hypot(vx, vy) || 1;
      return { dirX: vx / m, dirY: vy / m, repathTime: 0.55 + rand() * 0.45 };
    }
    const vx = (rand() - 0.5) * 0.22;
    const vy = Math.sign(dy) || 1;
    const m = Math.hypot(vx, vy) || 1;
    return { dirX: vx / m, dirY: vy / m, repathTime: 0.55 + rand() * 0.45 };
  }

  // 5. Standard / Fortify avenue navigation
  if (rand() < 0.16) {
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    const pick = dirs[Math.floor(rand() * dirs.length)];
    return { dirX: pick[0], dirY: pick[1], repathTime: 0.6 + rand() * 0.5 };
  }

  if (Math.abs(dx) > Math.abs(dy) && rand() < 0.68) {
    const vx = Math.sign(dx);
    const vy = (rand() - 0.5) * 0.3;
    const m = Math.hypot(vx, vy) || 1;
    return { dirX: vx / m, dirY: vy / m, repathTime: 0.7 + rand() * 0.6 };
  }

  const vx = (rand() - 0.5) * 0.3;
  const vy = Math.sign(dy) || 1;
  const m = Math.hypot(vx, vy) || 1;
  return { dirX: vx / m, dirY: vy / m, repathTime: 0.7 + rand() * 0.6 };
}
