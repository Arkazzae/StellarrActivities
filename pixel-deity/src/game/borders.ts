import type { City, Kingdom, WorldState } from './types.ts';
import { createRng, isWalkableLand, isWaterTile, type Rng } from './worldGen.ts';

const borderAccumMap = new WeakMap<WorldState, number>();
const borderRngMap = new WeakMap<WorldState, Rng>();

function getBorderRng(world: WorldState): Rng {
  let r = borderRngMap.get(world);
  if (!r) {
    r = createRng((world.seed ^ 0x6b2f91) >>> 0);
    borderRngMap.set(world, r);
  }
  return r;
}

const CARDINAL_DIRS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

function isClaimableLandTile(world: WorldState, tx: number, ty: number): boolean {
  if (tx < 1 || tx >= world.width - 1 || ty < 1 || ty >= world.height - 1) return false;
  const t = world.tiles[ty * world.width + tx];
  if (!t) return false;
  return !isWaterTile(t.type) && t.type !== 'lava' && t.type !== 'mountain' && t.type !== 'snow_peak';
}

/**
 * Flood-fills contiguous walkable land from (cx, cy) up to maxRadius,
 * claiming tiles cleanly for a specific Kingdom & City without ever jumping
 * across oceans, rivers, or impassable mountain ranges.
 */
export function claimCityTerritory(
  world: WorldState,
  kingdomId: number,
  cityId: number,
  cx: number,
  cy: number,
  maxRadius: number,
  options?: { overwriteEnemy?: boolean; overwriteOwnCity?: boolean }
): number {
  const startX = Math.max(1, Math.min(world.width - 2, Math.floor(cx)));
  const startY = Math.max(1, Math.min(world.height - 2, Math.floor(cy)));
  const { width, height, tiles } = world;
  const r2 = maxRadius * maxRadius;

  const visited = new Uint8Array(width * height);
  const queueX: number[] = [startX];
  const queueY: number[] = [startY];
  visited[startY * width + startX] = 1;

  let head = 0;
  let claimed = 0;

  while (head < queueX.length) {
    const x = queueX[head];
    const y = queueY[head];
    head++;

    const idx = y * width + x;
    const tile = tiles[idx];
    if (!isClaimableLandTile(world, x, y)) continue;

    const canClaim =
      tile.kingdomId === 0 ||
      (tile.kingdomId === kingdomId && (options?.overwriteOwnCity || !tile.cityId)) ||
      Boolean(options?.overwriteEnemy && tile.kingdomId !== kingdomId);

    if (canClaim) {
      if (tile.kingdomId !== kingdomId || (cityId > 0 && tile.cityId !== cityId)) {
        tile.kingdomId = kingdomId;
        if (cityId > 0) tile.cityId = cityId;
        claimed++;
      }
    }

    // Only flood through neutral, own, or actively-conquered tiles so borders don't tunnel through rivals
    const canTraverse =
      tile.kingdomId === 0 ||
      tile.kingdomId === kingdomId ||
      Boolean(options?.overwriteEnemy);
    if (!canTraverse) continue;

    for (let d = 0; d < 4; d++) {
      const nx = x + CARDINAL_DIRS[d][0];
      const ny = y + CARDINAL_DIRS[d][1];
      if (nx < 1 || nx >= width - 1 || ny < 1 || ny >= height - 1) continue;
      const nIdx = ny * width + nx;
      if (visited[nIdx]) continue;
      const dx = nx - startX;
      const dy = ny - startY;
      if (dx * dx + dy * dy > r2) continue;
      if (!isClaimableLandTile(world, nx, ny)) continue;
      visited[nIdx] = 1;
      queueX.push(nx);
      queueY.push(ny);
    }
  }

  if (claimed > 0) {
    world.bordersDirty = true;
  }
  return claimed;
}

/**
 * Cleanly transfers an entire conquered city (all its tiles, buildings, and surviving
 * civilians/broken garrison) to the conquering kingdom without creating ragged borders.
 */
export function surrenderCityToKingdom(
  world: WorldState,
  city: City,
  conqueror: Kingdom,
  formerOwner: Kingdom | undefined
): void {
  const oldKingdomId = city.kingdomId;
  const { tiles, buildings, units } = world;
  const cities = world.cities ?? [];
  const wasCapital = city.isCapital;

  city.kingdomId = conqueror.id;
  city.loyalty = 44;
  city.unrestTimer = 0;
  city.captureProgress = 0;
  city.capturingKingdomId = undefined;

  // Conqueror keeps its existing capital unless it somehow had none
  const conquerorHasCapital = cities.some(
    (c) => c.id !== city.id && c.kingdomId === conqueror.id && c.isCapital
  );
  city.isCapital = !conquerorHasCapital;
  if (city.isCapital) {
    conqueror.capitalX = city.tx;
    conqueror.capitalY = city.ty;
  }

  // Atomically flip EVERY tile of this city to the conqueror — zero ragged pockets!
  for (let i = 0; i < tiles.length; i++) {
    if (tiles[i].cityId === city.id) {
      tiles[i].kingdomId = conqueror.id;
    }
  }

  // Flip all buildings belonging to this city cleanly to the conqueror
  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    if (
      b.kingdomId === oldKingdomId &&
      (b.cityId === city.id || Math.hypot(b.tx - city.tx, b.ty - city.ty) <= 13)
    ) {
      b.kingdomId = conqueror.id;
      b.cityId = city.id;
    }
  }

  // Surviving citizens of the fallen city submit to the conqueror
  for (let i = 0; i < units.length; i++) {
    const u = units[i];
    if (u.koTimer > 0 || u.kingdomId !== oldKingdomId) continue;
    const belongsToCity =
      u.cityId === city.id || Math.hypot(u.x - city.tx, u.y - city.ty) <= 12;
    if (!belongsToCity) continue;
    // Civilians always submit; same-race soldiers also lay down arms on surrender
    if (u.role === 'villager' || u.kind === conqueror.race) {
      u.kingdomId = conqueror.id;
      u.cityId = city.id;
      if (u.role === 'king') u.role = 'villager';
    }
  }

  // If the former owner lost its capital, promote its largest remaining city (or let empire fall cleanly)
  if (formerOwner && wasCapital) {
    const remaining = cities
      .filter((c) => c.kingdomId === formerOwner.id && c.id !== city.id)
      .sort((a, b) => b.population - a.population || b.tileCount - a.tileCount);
    if (remaining.length > 0) {
      remaining[0].isCapital = true;
      formerOwner.capitalX = remaining[0].tx;
      formerOwner.capitalY = remaining[0].ty;
    } else {
      // Former kingdom has no cities left: remaining stragglers surrender if same race or become nomads
      for (let i = 0; i < units.length; i++) {
        const u = units[i];
        if (u.koTimer > 0 || u.kingdomId !== formerOwner.id) continue;
        if (u.role === 'villager') {
          u.kingdomId = 0;
          u.cityId = undefined;
        }
      }
    }
  }

  world.events.unshift({
    id: world.nextId++,
    year: world.year,
    text: `Miasto ${city.name} poddało się królestwu ${conqueror.name}!`,
    kind: 'war',
  });
  if (world.events.length > 18) world.events.length = 18;
  world.bordersDirty = true;
}

/**
 * Completely destroys/razes a fallen city and cleanly dissolves ALL of its territory
 * back to neutral land so no ragged border fragments remain.
 */
export function destroyCityCompletely(
  world: WorldState,
  city: City,
  attacker: Kingdom | undefined,
  formerOwner: Kingdom | undefined
): void {
  const oldKingdomId = city.kingdomId;
  const { tiles, buildings, units } = world;
  const cities = world.cities ?? [];
  const wasCapital = city.isCapital;

  // Cleanly dissolve ALL territory belonging to this city back to neutral
  for (let i = 0; i < tiles.length; i++) {
    if (tiles[i].cityId === city.id) {
      tiles[i].kingdomId = 0;
      tiles[i].cityId = 0;
    }
  }

  // Raze all remaining structures in the city
  for (let i = buildings.length - 1; i >= 0; i--) {
    const b = buildings[i];
    if (
      b.kingdomId === oldKingdomId &&
      (b.cityId === city.id || Math.hypot(b.tx - city.tx, b.ty - city.ty) <= 11)
    ) {
      buildings.splice(i, 1);
    }
  }

  // Remove city record
  const cIdx = cities.indexOf(city);
  if (cIdx !== -1) cities.splice(cIdx, 1);

  // Reassign any surviving refugees of the destroyed city to another city of their kingdom, or release as nomads
  const remaining = cities
    .filter((c) => c.kingdomId === oldKingdomId)
    .sort((a, b) => b.population - a.population || b.tileCount - a.tileCount);

  if (formerOwner && wasCapital && remaining.length > 0) {
    remaining[0].isCapital = true;
    formerOwner.capitalX = remaining[0].tx;
    formerOwner.capitalY = remaining[0].ty;
  }

  for (let i = 0; i < units.length; i++) {
    const u = units[i];
    if (u.koTimer > 0 || u.kingdomId !== oldKingdomId) continue;
    if (u.cityId === city.id || remaining.length === 0) {
      if (remaining.length > 0) {
        u.cityId = remaining[0].id;
      } else {
        u.kingdomId = 0;
        u.cityId = undefined;
        if (u.role === 'king') u.role = 'villager';
      }
    }
  }

  world.events.unshift({
    id: world.nextId++,
    year: world.year,
    text: attacker
      ? `Miasto ${city.name} zostało doszczętnie zniszczone przez ${attacker.name}!`
      : `Miasto ${city.name} upadło i obróciło się w ruinę.`,
    kind: 'war',
  });
  if (world.events.length > 18) world.events.length = 18;
  world.bordersDirty = true;
}

/**
 * Expands a city's organic frontier by claiming a few walkable neutral tiles adjacent
 * to its existing borders, favoring smooth, compact shapes (filling pockets first).
 */
function expandCityFrontier(
  world: WorldState,
  city: City,
  kingdom: Kingdom,
  buildingCount: number,
  rng: Rng
): number {
  const era = kingdom.era ?? 1;
  const maxRadius = Math.min(
    24,
    6 + Math.floor(city.population * 0.45) + era * 2 + Math.floor(buildingCount * 0.6)
  );
  const desiredTiles = Math.min(
    680,
    42 + city.population * 16 + buildingCount * 14 + era * 28
  );

  if (city.tileCount >= desiredTiles) return 0;

  const { width, height, tiles } = world;
  const x0 = Math.max(2, city.tx - maxRadius);
  const x1 = Math.min(width - 3, city.tx + maxRadius);
  const y0 = Math.max(2, city.ty - maxRadius);
  const y1 = Math.min(height - 3, city.ty + maxRadius);

  // Sample frontier candidates adjacent to existing territory of this city
  const candidates: Array<{ x: number; y: number; score: number }> = [];
  for (let y = y0; y <= y1; y++) {
    const rowOff = y * width;
    for (let x = x0; x <= x1; x++) {
      const idx = rowOff + x;
      const t = tiles[idx];
      if (t.kingdomId !== 0) continue;
      if (!isClaimableLandTile(world, x, y)) continue;

      const dist = Math.hypot(x - city.tx, y - city.ty);
      if (dist > maxRadius) continue;

      let ownNeighbors = 0;
      for (let d = 0; d < 4; d++) {
        const nt = tiles[(y + CARDINAL_DIRS[d][1]) * width + (x + CARDINAL_DIRS[d][0])];
        if (nt && nt.kingdomId === kingdom.id && (nt.cityId === city.id || !nt.cityId)) {
          ownNeighbors++;
        }
      }
      if (ownNeighbors === 0) continue;

      // Strongly prefer compact rounded borders (heavily prioritize filling concave pockets!)
      let score = ownNeighbors * 6.5 - dist * 0.72 + rng() * 0.8;
      if (ownNeighbors >= 3) score += 10;
      if (t.type === 'grass') score += 1.6;
      if (t.flora === 'gold_ore' || t.flora === 'stone_ore' || t.flora === 'bush') score += 2.0;
      if ((t.road ?? 0) > 0) score += 2.2;
      candidates.push({ x, y, score });
    }
  }

  if (candidates.length === 0) {
    if (city.tileCount < 8) {
      return claimCityTerritory(world, kingdom.id, city.id, city.tx, city.ty, 4);
    }
    return 0;
  }

  candidates.sort((a, b) => b.score - a.score);
  const growthBudget = Math.min(candidates.length, 3 + Math.floor(era * 1.2));
  let added = 0;
  for (let i = 0; i < growthBudget; i++) {
    const c = candidates[i];
    const t = tiles[c.y * width + c.x];
    t.kingdomId = kingdom.id;
    t.cityId = city.id;
    added++;
  }
  return added;
}

/**
 * Evaluates all cities under wartime siege/attack:
 * - Never flips ragged individual tiles around soldiers!
 * - Instead, builds clean whole-city occupation progress when invaders overwhelm defenders.
 * - Upon reaching 100% (or losing all buildings & defenders), the city either cleanly SURRENDERS
 *   intact to the conqueror OR is COMPLETELY DESTROYED with all territory cleanly cleared!
 */
export function resolveWartimeCityConquest(
  world: WorldState,
  elapsed: number,
  kingdomMap: Map<number, Kingdom>,
  rng: Rng
): boolean {
  const cities = world.cities ?? [];
  if (cities.length === 0) return false;
  let dirty = false;

  for (let i = cities.length - 1; i >= 0; i--) {
    const city = cities[i];
    const owner = kingdomMap.get(city.kingdomId);
    if (!owner) {
      destroyCityCompletely(world, city, undefined, undefined);
      dirty = true;
      continue;
    }

    // Count standing buildings belonging to this city
    let cityBuildingCount = 0;
    for (let bIdx = 0; bIdx < world.buildings.length; bIdx++) {
      const b = world.buildings[bIdx];
      if (
        b.kingdomId === owner.id &&
        (b.cityId === city.id || Math.hypot(b.tx - city.tx, b.ty - city.ty) <= 10)
      ) {
        cityBuildingCount++;
      }
    }

    // Count local defenders & hostile invaders near the city center
    let defenderSoldiers = 0;
    let defenderCivilians = 0;
    const invaderPowerByKingdom = new Map<number, number>();
    let monsterRaiders = 0;

    for (let uIdx = 0; uIdx < world.units.length; uIdx++) {
      const u = world.units[uIdx];
      if (u.koTimer > 0 || u.onBoat) continue;
      const d = Math.hypot(u.x - city.tx, u.y - city.ty);
      if (d > 12) continue;

      if (u.kingdomId === owner.id) {
        if (u.role === 'soldier' || u.role === 'archer' || u.role === 'king') {
          defenderSoldiers++;
        } else if (u.role === 'villager') {
          defenderCivilians++;
        }
      } else if (u.role === 'monster' && d <= 10) {
        monsterRaiders++;
      } else if (
        u.kingdomId !== 0 &&
        owner.wars.includes(u.kingdomId) &&
        (u.role === 'soldier' || u.role === 'archer' || u.role === 'king') &&
        d <= 10.5
      ) {
        const power = u.role === 'king' ? 2.0 : 1.0;
        invaderPowerByKingdom.set(
          u.kingdomId,
          (invaderPowerByKingdom.get(u.kingdomId) ?? 0) + power
        );
      }
    }

    // Find strongest besieging enemy kingdom
    let topInvaderId = 0;
    let topInvaderPower = 0;
    for (const [kId, pwr] of invaderPowerByKingdom) {
      if (pwr > topInvaderPower) {
        topInvaderPower = pwr;
        topInvaderId = kId;
      }
    }

    // Case A: City completely wiped out (0 buildings & 0 defenders left) -> clean total destruction!
    if (cityBuildingCount === 0 && defenderSoldiers === 0 && defenderCivilians === 0) {
      const attacker = topInvaderId ? kingdomMap.get(topInvaderId) : undefined;
      destroyCityCompletely(world, city, attacker, owner);
      dirty = true;
      continue;
    }

    // Case B: Active siege by a warring kingdom (or monsters razing an empty town)
    const defenderStrength = defenderSoldiers * 1.4 + defenderCivilians * 0.35;
    if (topInvaderId > 0 && (defenderSoldiers === 0 || topInvaderPower >= defenderStrength * 1.1)) {
      const attacker = kingdomMap.get(topInvaderId);
      if (!attacker) continue;

      const buildingFactor = cityBuildingCount === 0 ? 2.4 : cityBuildingCount <= 2 ? 1.5 : 1.0;
      const advantage = Math.max(1, topInvaderPower - defenderStrength * 0.45);
      const gain = (11 + advantage * 6.5) * buildingFactor * elapsed;
      const prev = city.capturingKingdomId === topInvaderId ? (city.captureProgress ?? 0) : 0;
      city.capturingKingdomId = topInvaderId;
      city.captureProgress = Math.min(100, prev + gain);

      if (city.captureProgress >= 100) {
        // Decide cleanly between SURRENDER (whole city transfers intact) vs TOTAL DESTRUCTION (city razed & borders erased)
        const hasSurvivorsOrBuildings = cityBuildingCount > 0 && (defenderCivilians > 0 || defenderSoldiers > 0);
        const sameRace = attacker.race === owner.race;
        const surrenderChance = !hasSurvivorsOrBuildings
          ? 0
          : sameRace
            ? 0.88
            : attacker.race === 'orcs'
              ? 0.32
              : 0.72;

        if (hasSurvivorsOrBuildings && rng() < surrenderChance) {
          surrenderCityToKingdom(world, city, attacker, owner);
        } else {
          destroyCityCompletely(world, city, attacker, owner);
        }
        dirty = true;
      }
    } else if (monsterRaiders > 0 && cityBuildingCount === 0 && defenderSoldiers === 0) {
      destroyCityCompletely(world, city, undefined, owner);
      dirty = true;
    } else if ((city.captureProgress ?? 0) > 0) {
      // Invaders repelled — siege progress decays cleanly back to 0
      city.captureProgress = Math.max(0, (city.captureProgress ?? 0) - 10 * elapsed);
      if (city.captureProgress <= 0) {
        city.capturingKingdomId = undefined;
      }
    }
  }

  return dirty;
}

/**
 * Clean Territory Heartbeat:
 * 1. Resolves whole-city wartime surrender or total destruction (NO ragged tile-by-tile borders!).
 * 2. Audits tiles, removes extinct kingdom / eroded water tiles, and trims isolated 1-tile slivers.
 * 3. Expands thriving peaceful/unbesieged cities organically along compact walkable land.
 */
export function stepDynamicBorders(world: WorldState, dt: number): void {
  const prevAccum = borderAccumMap.get(world) ?? 0;
  const nextAccum = prevAccum + dt;
  if (nextAccum < 1.25) {
    borderAccumMap.set(world, nextAccum);
    return;
  }
  borderAccumMap.set(world, 0);

  const rng = getBorderRng(world);
  const kingdomMap = new Map<number, Kingdom>();
  for (let i = 0; i < world.kingdoms.length; i++) {
    const k = world.kingdoms[i];
    k.tileCount = 0;
    kingdomMap.set(k.id, k);
  }

  const cities = world.cities ?? [];
  let dirty = resolveWartimeCityConquest(world, nextAccum, kingdomMap, rng);

  const cityMap = new Map<number, City>();
  for (let i = 0; i < cities.length; i++) {
    cities[i].tileCount = 0;
    cityMap.set(cities[i].id, cities[i]);
  }

  const { width, height, tiles } = world;

  // 1. Audit tiles: remove extinct kingdom/city tiles & water/mountain tiles, recount tile counts
  for (let y = 0; y < height; y++) {
    const rowOff = y * width;
    for (let x = 0; x < width; x++) {
      const t = tiles[rowOff + x];
      if (t.kingdomId === 0) {
        if (t.cityId) t.cityId = 0;
        continue;
      }

      const k = kingdomMap.get(t.kingdomId);
      if (!k || isWaterTile(t.type) || t.type === 'lava' || t.type === 'mountain' || t.type === 'snow_peak') {
        t.kingdomId = 0;
        t.cityId = 0;
        dirty = true;
        continue;
      }

      let c = t.cityId ? cityMap.get(t.cityId) : undefined;
      if (!c || c.kingdomId !== k.id) {
        // Assign orphan tile to closest surviving city of this kingdom, or clear if none
        let bestCity: City | null = null;
        let bestD = Infinity;
        for (let ci = 0; ci < cities.length; ci++) {
          const cand = cities[ci];
          if (cand.kingdomId !== k.id) continue;
          const d = Math.hypot(cand.tx - x, cand.ty - y);
          if (d < bestD) {
            bestD = d;
            bestCity = cand;
          }
        }
        if (bestCity && bestD <= 26) {
          t.cityId = bestCity.id;
          c = bestCity;
          dirty = true;
        } else {
          t.kingdomId = 0;
          t.cityId = 0;
          dirty = true;
          continue;
        }
      }

      k.tileCount++;
      if (c) c.tileCount++;
    }
  }

  // 2. Smooth isolated 1-tile border speckles so borders always stay crisp and non-ragged
  for (let y = 2; y < height - 2; y++) {
    const rowOff = y * width;
    for (let x = 2; x < width - 2; x++) {
      const t = tiles[rowOff + x];
      if (t.kingdomId === 0) continue;
      let sameCardinal = 0;
      for (let d = 0; d < 4; d++) {
        const nt = tiles[(y + CARDINAL_DIRS[d][1]) * width + (x + CARDINAL_DIRS[d][0])];
        if (nt && nt.kingdomId === t.kingdomId) sameCardinal++;
      }
      if (sameCardinal === 0) {
        t.kingdomId = 0;
        t.cityId = 0;
        dirty = true;
      }
    }
  }

  // 3. Organic compact frontier growth per unbesieged city
  const buildingsByCity = new Map<number, number>();
  for (let i = 0; i < world.buildings.length; i++) {
    const b = world.buildings[i];
    if (b.cityId) {
      buildingsByCity.set(b.cityId, (buildingsByCity.get(b.cityId) ?? 0) + 1);
    }
  }

  for (let i = 0; i < cities.length; i++) {
    const city = cities[i];
    if ((city.captureProgress ?? 0) > 10) continue; // Don't expand borders while actively besieged
    const k = kingdomMap.get(city.kingdomId);
    if (!k || k.population <= 0) continue;
    const bCount = buildingsByCity.get(city.id) ?? 1;
    const added = expandCityFrontier(world, city, k, bCount, rng);
    if (added > 0) {
      city.tileCount += added;
      k.tileCount += added;
      dirty = true;
    }
  }

  if (dirty) {
    world.bordersDirty = true;
  }
}

export function isLandClaimable(world: WorldState, tx: number, ty: number): boolean {
  if (tx < 1 || tx >= world.width - 1 || ty < 1 || ty >= world.height - 1) return false;
  const tile = world.tiles[ty * world.width + tx];
  return Boolean(tile && isWalkableLand(tile.type));
}
