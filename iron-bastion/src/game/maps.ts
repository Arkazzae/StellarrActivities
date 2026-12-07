import { ALL_FACTIONS, GRID_COLS, GRID_ROWS, TILE_SIZE, TileType } from './types.ts';
import type { CityDistrictSpec, EnemyArchetype, Faction, PoiSpec, TileCell } from './types.ts';

function makeDistrictPois(variant: 0 | 1 | 2): PoiSpec[] {
  if (variant === 0) {
    // Metropolia Portowa — balanced 3-point perimeter rings per faction
    return [
      // Blue (Sojusz, SW)
      { label: 'S1', name: 'Brama Zachód', homeFaction: 'blue', col: 11, row: 33 },
      { label: 'S2', name: 'Plac Sojuszu', homeFaction: 'blue', col: 22, row: 36 },
      { label: 'S3', name: 'Bulwar Południe', homeFaction: 'blue', col: 25, row: 46 },
      // Green (Syndykat, NW)
      { label: 'Y1', name: 'Dok Północny', homeFaction: 'green', col: 25, row: 7 },
      { label: 'Y2', name: 'Magazyn Zielony', homeFaction: 'green', col: 22, row: 17 },
      { label: 'Y3', name: 'Węzeł Zachodni', homeFaction: 'green', col: 11, row: 20 },
      // Red (Szkarłatni, NE)
      { label: 'K1', name: 'Most Północny', homeFaction: 'red', col: 46, row: 7 },
      { label: 'K2', name: 'Bastion Czerwony', homeFaction: 'red', col: 49, row: 17 },
      { label: 'K3', name: 'Aleja Wschodnia', homeFaction: 'red', col: 60, row: 20 },
      // Violet (Widmo, SE)
      { label: 'W1', name: 'Terminal Wschód', homeFaction: 'violet', col: 60, row: 33 },
      { label: 'W2', name: 'Krzyżówka Widma', homeFaction: 'violet', col: 49, row: 36 },
      { label: 'W3', name: 'Rondo Południe', homeFaction: 'violet', col: 46, row: 46 },
    ];
  }
  if (variant === 1) {
    // Strefa Przemysłowa — tighter center contention
    return [
      { label: 'S1', name: 'Elektrownia', homeFaction: 'blue', col: 13, row: 33 },
      { label: 'S2', name: 'Huta Zachód', homeFaction: 'blue', col: 25, row: 36 },
      { label: 'S3', name: 'Stocznia', homeFaction: 'blue', col: 26, row: 47 },
      { label: 'Y1', name: 'Rafineria', homeFaction: 'green', col: 26, row: 6 },
      { label: 'Y2', name: 'Skład Paliw', homeFaction: 'green', col: 25, row: 17 },
      { label: 'Y3', name: 'Rampa Kolejowa', homeFaction: 'green', col: 13, row: 20 },
      { label: 'K1', name: 'Kanał Północ', homeFaction: 'red', col: 45, row: 6 },
      { label: 'K2', name: 'Fabryka Stali', homeFaction: 'red', col: 46, row: 17 },
      { label: 'K3', name: 'Silosy Wschód', homeFaction: 'red', col: 58, row: 20 },
      { label: 'W1', name: 'Zajezdnia', homeFaction: 'violet', col: 58, row: 33 },
      { label: 'W2', name: 'Węzeł Logistyczny', homeFaction: 'violet', col: 46, row: 36 },
      { label: 'W3', name: 'Ciepłownia', homeFaction: 'violet', col: 45, row: 47 },
    ];
  }
  // Cytadela Centrum — fortress avenues
  return [
    { label: 'S1', name: 'Reduta Zachód', homeFaction: 'blue', col: 12, row: 34 },
    { label: 'S2', name: 'Plac Główny SW', homeFaction: 'blue', col: 24, row: 34 },
    { label: 'S3', name: 'Brama Południe', homeFaction: 'blue', col: 26, row: 46 },
    { label: 'Y1', name: 'Brama Północ', homeFaction: 'green', col: 26, row: 7 },
    { label: 'Y2', name: 'Plac Główny NW', homeFaction: 'green', col: 24, row: 19 },
    { label: 'Y3', name: 'Reduta Północ', homeFaction: 'green', col: 12, row: 19 },
    { label: 'K1', name: 'Bastion Północ', homeFaction: 'red', col: 45, row: 7 },
    { label: 'K2', name: 'Plac Główny NE', homeFaction: 'red', col: 47, row: 19 },
    { label: 'K3', name: 'Reduta Wschód', homeFaction: 'red', col: 59, row: 19 },
    { label: 'W1', name: 'Reduta Południe', homeFaction: 'violet', col: 59, row: 34 },
    { label: 'W2', name: 'Plac Główny SE', homeFaction: 'violet', col: 47, row: 34 },
    { label: 'W3', name: 'Bastion Południe', homeFaction: 'violet', col: 45, row: 46 },
  ];
}

export const DISTRICTS: CityDistrictSpec[] = [
  {
    index: 0,
    name: 'Metropolia Portowa',
    seed: 1041,
    baseCoords: {
      blue: { col: 4, row: 47, exitDx: 1, exitDy: -1 },
      green: { col: 4, row: 4, exitDx: 1, exitDy: 1 },
      red: { col: 65, row: 4, exitDx: -1, exitDy: 1 },
      violet: { col: 65, row: 47, exitDx: -1, exitDy: -1 },
    },
    pois: makeDistrictPois(0),
    factionMix: {
      blue: ['scout', 'bruiser', 'vanguard', 'scout', 'bruiser', 'mortar'],
      red: ['bruiser', 'vanguard', 'scout', 'bruiser', 'mortar', 'vanguard'],
      green: ['scout', 'scout', 'vanguard', 'bruiser', 'scout', 'vanguard'],
      violet: ['mortar', 'vanguard', 'bruiser', 'scout', 'mortar', 'vanguard'],
    },
    maxUnitsPerFaction: 9,
    waterCanalRow: 26,
  },
  {
    index: 1,
    name: 'Strefa Przemysłowa',
    seed: 2089,
    baseCoords: {
      blue: { col: 4, row: 47, exitDx: 1, exitDy: -1 },
      green: { col: 4, row: 4, exitDx: 1, exitDy: 1 },
      red: { col: 65, row: 4, exitDx: -1, exitDy: 1 },
      violet: { col: 65, row: 47, exitDx: -1, exitDy: -1 },
    },
    pois: makeDistrictPois(1),
    factionMix: {
      blue: ['bruiser', 'scout', 'vanguard', 'bruiser', 'mortar', 'scout'],
      red: ['vanguard', 'bruiser', 'mortar', 'scout', 'vanguard', 'bruiser'],
      green: ['scout', 'vanguard', 'scout', 'bruiser', 'mortar', 'vanguard'],
      violet: ['mortar', 'bruiser', 'vanguard', 'mortar', 'scout', 'bruiser'],
    },
    maxUnitsPerFaction: 10,
    waterCanalCol: 35,
  },
  {
    index: 2,
    name: 'Cytadela Centrum',
    seed: 3197,
    baseCoords: {
      blue: { col: 4, row: 47, exitDx: 1, exitDy: -1 },
      green: { col: 4, row: 4, exitDx: 1, exitDy: 1 },
      red: { col: 65, row: 4, exitDx: -1, exitDy: 1 },
      violet: { col: 65, row: 47, exitDx: -1, exitDy: -1 },
    },
    pois: makeDistrictPois(2),
    factionMix: {
      blue: ['bruiser', 'vanguard', 'scout', 'mortar', 'vanguard', 'bruiser'],
      red: ['vanguard', 'bruiser', 'vanguard', 'mortar', 'bruiser', 'vanguard'],
      green: ['scout', 'vanguard', 'bruiser', 'scout', 'vanguard', 'mortar'],
      violet: ['mortar', 'vanguard', 'bruiser', 'mortar', 'vanguard', 'bruiser'],
    },
    maxUnitsPerFaction: 11,
    waterCanalRow: 26,
  },
];

export interface ParsedBase {
  faction: Faction;
  col: number;
  row: number;
  x: number;
  y: number;
  spawnX: number;
  spawnY: number;
  turretSpots: Array<{ col: number; row: number; x: number; y: number }>;
  /** Artillery pits in the back of the compound, shelling over the walls. */
  artillerySpots: Array<{ col: number; row: number; x: number; y: number }>;
}

export interface ParsedPoi {
  label: string;
  name: string;
  homeFaction: Faction;
  col: number;
  row: number;
  x: number;
  y: number;
}

export interface ParsedDistrict {
  tiles: TileCell[];
  playerSpawn: { x: number; y: number };
  bases: Record<Faction, ParsedBase>;
  pois: ParsedPoi[];
  barrels: Array<{ col: number; row: number; x: number; y: number }>;
  initialUnits: Array<{
    faction: Faction;
    x: number;
    y: number;
    archetype: EnemyArchetype;
    dropper: boolean;
  }>;
  cols?: number;
  rows?: number;
  factionMix: Record<Faction, EnemyArchetype[]>;
  maxUnitsPerFaction: number;
}

export function tileIndex(col: number, row: number): number {
  return row * GRID_COLS + col;
}

export function tileCenter(col: number, row: number): { x: number; y: number } {
  return {
    x: (col + 0.5) * TILE_SIZE,
    y: (row + 0.5) * TILE_SIZE,
  };
}

function makeRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generates an expansive 72x54 4-faction urban warzone with 4 fortified corner HQs
 * (each guarded by 4 perimeter defense turrets and linked to 3 defensive POIs = 12 POIs total),
 * wide cross-city boulevards, destructible urban blocks, canal bridges, parks, and large opening squads.
 */
export function buildDistrict(spec: CityDistrictSpec): ParsedDistrict {
  const rand = makeRng(spec.seed);
  const tiles: TileCell[] = new Array(GRID_COLS * GRID_ROWS);

  const setTile = (c: number, r: number, type: TileType) => {
    if (c < 0 || c >= GRID_COLS || r < 0 || r >= GRID_ROWS) return;
    const hp = type === TileType.Brick ? 2 : type === TileType.Steel ? 3 : 99;
    tiles[tileIndex(c, r)] = { type, hp, maxHp: hp };
  };

  const getTile = (c: number, r: number): TileCell | null => {
    if (c < 0 || c >= GRID_COLS || r < 0 || r >= GRID_ROWS) return null;
    return tiles[tileIndex(c, r)];
  };

  // 1. Base asphalt courtyard
  for (let r = 0; r < GRID_ROWS; r++) {
    for (let c = 0; c < GRID_COLS; c++) {
      setTile(c, r, TileType.Empty);
    }
  }

  // 2. Outer reinforced city perimeter wall
  for (let c = 0; c < GRID_COLS; c++) {
    setTile(c, 0, TileType.Steel);
    setTile(c, GRID_ROWS - 1, TileType.Steel);
  }
  for (let r = 0; r < GRID_ROWS; r++) {
    setTile(0, r, TileType.Steel);
    setTile(GRID_COLS - 1, r, TileType.Steel);
  }

  // 3. Carve wide cross-city boulevards across the 72x54 grid
  const avenueRows = [6, 17, 26, 36, 47];
  const avenueCols = [6, 17, 26, 36, 46, 55, 65];

  const isRoad = (c: number, r: number): boolean => {
    for (const ar of avenueRows) {
      if (Math.abs(r - ar) <= 1) return true;
    }
    for (const ac of avenueCols) {
      if (Math.abs(c - ac) <= 1) return true;
    }
    return false;
  };

  for (let r = 1; r < GRID_ROWS - 1; r++) {
    for (let c = 1; c < GRID_COLS - 1; c++) {
      if (isRoad(c, r)) {
        setTile(c, r, TileType.Road);
      }
    }
  }

  // 4. Populate urban blocks between boulevards
  const blockRowSpans: Array<[number, number]> = [
    [9, 14],
    [20, 23],
    [29, 33],
    [39, 44],
  ];
  const blockColSpans: Array<[number, number]> = [
    [9, 14],
    [20, 23],
    [29, 33],
    [39, 43],
    [49, 52],
    [58, 62],
  ];

  for (const [r0, r1] of blockRowSpans) {
    for (const [c0, c1] of blockColSpans) {
      const style = rand();
      if (style < 0.24) {
        // City park with corner ruins
        for (let r = r0 + 1; r <= r1 - 1; r++) {
          for (let c = c0 + 1; c <= c1 - 1; c++) {
            if (rand() < 0.7) setTile(c, r, TileType.Forest);
          }
        }
        setTile(c0, r0, TileType.Brick);
        setTile(c1, r0, TileType.Brick);
        setTile(c0, r1, TileType.Brick);
        setTile(c1, r1, TileType.Brick);
      } else if (style < 0.68) {
        // Ruined brick city block with multiple wide alleys
        const midC = Math.floor((c0 + c1) / 2);
        const midR = Math.floor((r0 + r1) / 2);
        for (let r = r0; r <= r1; r++) {
          for (let c = c0; c <= c1; c++) {
            const onEdge = r === r0 || r === r1 || c === c0 || c === c1;
            if (!onEdge) continue;
            if (Math.abs(c - midC) <= 0 && (r === r0 || r === r1)) continue;
            if (Math.abs(r - midR) <= 0 && (c === c0 || c === c1)) continue;
            setTile(c, r, rand() < 0.14 ? TileType.Steel : TileType.Brick);
          }
        }
        if (rand() < 0.45) {
          setTile(midC, midR, TileType.Forest);
        }
      } else {
        // Industrial compound with steel anchor pillars
        for (let r = r0; r <= r1; r++) {
          for (let c = c0; c <= c1; c++) {
            const corner = (r === r0 || r === r1) && (c === c0 || c === c1);
            if (corner) {
              setTile(c, r, TileType.Steel);
            } else if ((r === r0 || r === r1 || c === c0 || c === c1) && rand() < 0.48) {
              setTile(c, r, TileType.Brick);
            }
          }
        }
      }
    }
  }

  // 5. Optional urban canal with wide avenue bridges
  if (spec.waterCanalRow !== undefined) {
    const wr = spec.waterCanalRow;
    for (let c = 1; c < GRID_COLS - 1; c++) {
      const onBridge = avenueCols.some((ac) => Math.abs(c - ac) <= 1);
      if (onBridge) {
        setTile(c, wr, TileType.Road);
        setTile(c, wr + 1, TileType.Road);
      } else {
        setTile(c, wr, TileType.Water);
        setTile(c, wr + 1, TileType.Water);
      }
    }
  }
  if (spec.waterCanalCol !== undefined) {
    const wc = spec.waterCanalCol;
    for (let r = 1; r < GRID_ROWS - 1; r++) {
      const onBridge = avenueRows.some((ar) => Math.abs(r - ar) <= 1);
      if (onBridge) {
        setTile(wc, r, TileType.Road);
        setTile(wc + 1, r, TileType.Road);
      } else {
        setTile(wc, r, TileType.Water);
        setTile(wc + 1, r, TileType.Water);
      }
    }
  }

  // 6. Build all 4 Corner Faction HQ Fortresses + 4 Defense Turret Bastions each
  const bases = {} as Record<Faction, ParsedBase>;

  for (const faction of ALL_FACTIONS) {
    const cfg = spec.baseCoords[faction];
    const { col, row, exitDx, exitDy } = cfg;

    // Clear spacious fortified compound around HQ (room for Evolution Dock & squads)
    for (let dr = -3; dr <= 5; dr++) {
      for (let dc = -3; dc <= 5; dc++) {
        const tc = col + dc;
        const tr = row + dr;
        if (tc > 0 && tc < GRID_COLS - 1 && tr > 0 && tr < GRID_ROWS - 1) {
          setTile(tc, tr, TileType.Road);
        }
      }
    }

    // 2x2 HQ Bunker footprint
    setTile(col, row, TileType.Base);
    setTile(col + 1, row, TileType.Base);
    setTile(col, row + 1, TileType.Base);
    setTile(col + 1, row + 1, TileType.Base);

    // Protective outer brick bastion walls facing the city, with wide central exits
    const frontCol = exitDx > 0 ? col + 4 : col - 3;
    const frontRow = exitDy > 0 ? row + 4 : row - 3;
    for (let k = -1; k <= 2; k++) {
      if (k === 0 || k === 1) continue;
      if (frontCol > 1 && frontCol < GRID_COLS - 2 && row + k > 1 && row + k < GRID_ROWS - 2) {
        setTile(frontCol, row + k, TileType.Brick);
      }
      if (frontRow > 1 && frontRow < GRID_ROWS - 2 && col + k > 1 && col + k < GRID_COLS - 2) {
        setTile(col + k, frontRow, TileType.Brick);
      }
    }

    // 4 Defense Turret placements guarding the perimeter approaches to the HQ
    const rawTurrets: Array<[number, number]> = [
      [col + (exitDx > 0 ? 3 : -2), row - 1],
      [col + (exitDx > 0 ? 3 : -2), row + 2],
      [col - 1, row + (exitDy > 0 ? 3 : -2)],
      [col + 2, row + (exitDy > 0 ? 3 : -2)],
    ];

    const turretSpots: Array<{ col: number; row: number; x: number; y: number }> = [];
    for (const [tc, tr] of rawTurrets) {
      const cc = Math.max(2, Math.min(GRID_COLS - 3, tc));
      const rr = Math.max(2, Math.min(GRID_ROWS - 3, tr));
      setTile(cc, rr, TileType.Road);
      turretSpots.push({ col: cc, row: rr, ...tileCenter(cc, rr) });
    }

    // 2 artillery pits behind the HQ, away from the city, covering the approaches.
    const backCol = exitDx > 0 ? col - 2 : col + 3;
    const backRow = exitDy > 0 ? row - 2 : row + 3;
    const rawArtillery: Array<[number, number]> = [
      [backCol, backRow],
      [exitDx > 0 ? col + 1 : col, backRow],
    ];
    const artillerySpots: Array<{ col: number; row: number; x: number; y: number }> = [];
    for (const [ac, ar] of rawArtillery) {
      const cc = Math.max(2, Math.min(GRID_COLS - 3, ac));
      const rr = Math.max(2, Math.min(GRID_ROWS - 3, ar));
      setTile(cc, rr, TileType.Road);
      artillerySpots.push({ col: cc, row: rr, ...tileCenter(cc, rr) });
    }

    const centerX = (col + 1) * TILE_SIZE;
    const centerY = (row + 1) * TILE_SIZE;
    const spawnX = centerX + exitDx * TILE_SIZE * 2.2;
    const spawnY = centerY + exitDy * TILE_SIZE * 2.2;

    bases[faction] = {
      faction,
      col,
      row,
      x: centerX,
      y: centerY,
      spawnX,
      spawnY,
      turretSpots,
      artillerySpots,
    };
  }

  // Player spawns right inside Blue HQ Evolution Dock facing NE toward the city
  const blueBase = bases.blue;
  const playerSpawn = {
    x: blueBase.x + TILE_SIZE * 2.8,
    y: blueBase.y - TILE_SIZE * 2.4,
  };
  const pCol = Math.floor(playerSpawn.x / TILE_SIZE);
  const pRow = Math.floor(playerSpawn.y / TILE_SIZE);
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      const cell = getTile(pCol + dc, pRow + dr);
      if (cell && cell.type !== TileType.Base) {
        setTile(pCol + dc, pRow + dr, TileType.Road);
      }
    }
  }

  // 7. 12 Strategic POI Control Plazas (3 defensive shield relays per faction!)
  const pois: ParsedPoi[] = [];
  for (const poiSpec of spec.pois) {
    for (let dr = -2; dr <= 2; dr++) {
      for (let dc = -2; dc <= 2; dc++) {
        const tc = poiSpec.col + dc;
        const tr = poiSpec.row + dr;
        if (tc > 1 && tc < GRID_COLS - 2 && tr > 1 && tr < GRID_ROWS - 2) {
          const existing = getTile(tc, tr);
          if (existing && existing.type !== TileType.Base) {
            setTile(tc, tr, TileType.Road);
          }
        }
      }
    }
    const coverCorners: Array<[number, number]> = [
      [-2, -2],
      [2, -2],
      [-2, 2],
      [2, 2],
    ];
    for (const [dc, dr] of coverCorners) {
      const tc = poiSpec.col + dc;
      const tr = poiSpec.row + dr;
      if (tc > 1 && tc < GRID_COLS - 2 && tr > 1 && tr < GRID_ROWS - 2) {
        setTile(tc, tr, TileType.Brick);
      }
    }

    const center = tileCenter(poiSpec.col, poiSpec.row);
    pois.push({
      label: poiSpec.label,
      name: poiSpec.name,
      homeFaction: poiSpec.homeFaction,
      col: poiSpec.col,
      row: poiSpec.row,
      x: center.x,
      y: center.y,
    });
  }

  // 8. Explosive Fuel Barrels across avenues & near POIs
  const barrels: Array<{ col: number; row: number; x: number; y: number }> = [];
  const tryPlaceBarrel = (c: number, r: number) => {
    const cell = getTile(c, r);
    if (!cell || (cell.type !== TileType.Empty && cell.type !== TileType.Road)) return;
    const pos = tileCenter(c, r);
    if (Math.hypot(pos.x - playerSpawn.x, pos.y - playerSpawn.y) < TILE_SIZE * 5) return;
    for (const f of ALL_FACTIONS) {
      if (Math.hypot(pos.x - bases[f].x, pos.y - bases[f].y) < TILE_SIZE * 5.2) return;
    }
    if (pois.some((p) => Math.hypot(p.x - pos.x, p.y - pos.y) < TILE_SIZE * 2.2)) return;
    if (barrels.some((b) => Math.hypot(b.x - pos.x, b.y - pos.y) < TILE_SIZE * 4.5)) return;
    barrels.push({ col: c, row: r, ...pos });
  };

  for (const poi of pois) {
    tryPlaceBarrel(poi.col + 3, poi.row);
    tryPlaceBarrel(poi.col - 3, poi.row);
  }
  for (let i = 0; i < 48 && barrels.length < 26; i++) {
    const c = 4 + Math.floor(rand() * (GRID_COLS - 8));
    const r = 4 + Math.floor(rand() * (GRID_ROWS - 8));
    tryPlaceBarrel(c, r);
  }

  // 9. Large Opening Armored Battalions (7 tanks per faction = 28 opening AI tanks!)
  const initialUnits: ParsedDistrict['initialUnits'] = [];
  for (const faction of ALL_FACTIONS) {
    const b = bases[faction];
    const cfg = spec.baseCoords[faction];
    const mix = spec.factionMix[faction];
    const homePois = pois.filter((p) => p.homeFaction === faction);

    // 4 tanks staged near HQ avenues + 3 forward guards near each of their 3 home POIs
    const baseOffsets: Array<[number, number]> = [
      [cfg.exitDx * 3.8, cfg.exitDy * 1.1],
      [cfg.exitDx * 1.1, cfg.exitDy * 3.8],
      [cfg.exitDx * 5.2, cfg.exitDy * 2.8],
      [cfg.exitDx * 2.8, cfg.exitDy * 5.2],
    ];

    const spawnPositions: Array<{ x: number; y: number }> = [];
    for (const [ox, oy] of baseOffsets) {
      const ux = Math.max(TILE_SIZE * 2, Math.min((GRID_COLS - 2) * TILE_SIZE, b.x + ox * TILE_SIZE));
      const uy = Math.max(TILE_SIZE * 2, Math.min((GRID_ROWS - 2) * TILE_SIZE, b.y + oy * TILE_SIZE));
      if (faction === 'blue' && Math.hypot(ux - playerSpawn.x, uy - playerSpawn.y) < TILE_SIZE * 1.3) {
        spawnPositions.push({ x: ux + TILE_SIZE * 1.4, y: uy });
      } else {
        spawnPositions.push({ x: ux, y: uy });
      }
    }
    for (const hp of homePois) {
      spawnPositions.push({
        x: hp.x - cfg.exitDx * TILE_SIZE * 1.1,
        y: hp.y - cfg.exitDy * TILE_SIZE * 1.1,
      });
    }

    for (let i = 0; i < spawnPositions.length; i++) {
      const pos = spawnPositions[i];
      const arch = mix[i % mix.length];
      initialUnits.push({
        faction,
        x: pos.x,
        y: pos.y,
        archetype: arch,
        dropper: faction !== 'blue' && (arch === 'vanguard' || i % 2 === 1),
      });
    }
  }

  return {
    tiles,
    playerSpawn,
    bases,
    pois,
    barrels,
    initialUnits,
    factionMix: spec.factionMix,
    maxUnitsPerFaction: spec.maxUnitsPerFaction,
  };
}

/**
 * The FFA arena: a symmetric 48×32 duel field. Four corner HQs, one road
 * cross, mirrored obstacle clusters and barrels near the middle — no POI,
 * no AI garrison; every faction slot belongs to a human or stays empty.
 */
export function buildArena(): ParsedDistrict {
  const cols = 48;
  const rows = 32;
  const tiles: TileCell[] = Array.from({ length: cols * rows }, () => ({
    type: TileType.Empty,
    hp: 0,
    maxHp: 0,
  }));

  const setRect = (col: number, row: number, w: number, h: number, type: TileType) => {
    for (let r = row; r < row + h; r++) {
      for (let c = col; c < col + w; c++) {
        if (r < 0 || r >= rows || c < 0 || c >= cols) continue;
        const cell = tiles[r * cols + c];
        cell.type = type;
        cell.hp = type === TileType.Brick || type === TileType.Steel ? 3 : 0;
        cell.maxHp = cell.hp;
      }
    }
  };

  // Road cross through the middle.
  setRect(0, 15, cols, 1, TileType.Road);
  setRect(23, 0, 1, rows, TileType.Road);

  // Mirrored obstacle clusters (180° rotation about the centre).
  setRect(14, 6, 6, 2, TileType.Brick);
  setRect(28, 24, 6, 2, TileType.Brick);
  setRect(8, 20, 4, 3, TileType.Brick);
  setRect(36, 9, 4, 3, TileType.Brick);
  setRect(20, 10, 3, 3, TileType.Brick);
  setRect(25, 19, 3, 3, TileType.Brick);
  setRect(23, 4, 2, 2, TileType.Steel);
  setRect(23, 26, 2, 2, TileType.Steel);
  setRect(4, 10, 2, 2, TileType.Steel);
  setRect(42, 20, 2, 2, TileType.Steel);
  setRect(18, 26, 4, 3, TileType.Forest);
  setRect(26, 3, 4, 3, TileType.Forest);
  setRect(6, 6, 3, 3, TileType.Forest);
  setRect(39, 23, 3, 3, TileType.Forest);

  const baseAt = (faction: Faction, col: number, row: number): ParsedBase => {
    // The bunker footprint stays solid; turrets ring it on the diagonals so
    // the spawn pocket between them stays clear for a rolling start.
    setRect(col, row, 2, 2, TileType.Base);
    const spots = [
      [col - 3, row - 3],
      [col + 3, row - 3],
      [col - 3, row + 2],
      [col + 3, row + 2],
    ].map(([sc, sr]) => ({
      col: sc,
      row: sr,
      x: (sc + 0.5) * TILE_SIZE,
      y: (sr + 0.5) * TILE_SIZE,
    }));
    return {
      faction,
      col,
      row,
      x: (col + 1) * TILE_SIZE,
      y: (row + 1) * TILE_SIZE,
      // The spawn pocket faces the arena interior: east for the left-side
      // HQs, west for the right-side ones.
      spawnX: (faction === 'red' || faction === 'violet' ? col - 1.5 : col + 2.5) * TILE_SIZE,
      spawnY: (row + 0.5) * TILE_SIZE,
      turretSpots: spots,
      artillerySpots: [],
    };
  };

  return {
    cols,
    rows,
    tiles,
    playerSpawn: { x: (4 + 2.5) * TILE_SIZE, y: (27 + 0.5) * TILE_SIZE },
    bases: {
      blue: baseAt('blue', 4, 27),
      green: baseAt('green', 4, 4),
      red: baseAt('red', 43, 4),
      violet: baseAt('violet', 43, 27),
    },
    pois: [],
    barrels: [
      { col: 22, row: 14, x: (22 + 0.5) * TILE_SIZE, y: (14 + 0.5) * TILE_SIZE },
      { col: 25, row: 17, x: (25 + 0.5) * TILE_SIZE, y: (17 + 0.5) * TILE_SIZE },
      { col: 22, row: 17, x: (22 + 0.5) * TILE_SIZE, y: (17 + 0.5) * TILE_SIZE },
      { col: 25, row: 14, x: (25 + 0.5) * TILE_SIZE, y: (17 - 0.5) * TILE_SIZE + TILE_SIZE },
    ],
    initialUnits: [],
    factionMix: { blue: [], red: [], green: [], violet: [] },
    maxUnitsPerFaction: 0,
  };
}
