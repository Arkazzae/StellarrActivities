import { TILE_SIZE } from './types.ts';
import type { EnemyArchetype, TankClassId, TankPaintId } from './types.ts';

export const ASSET_PATHS = {
  titleKeyArt: '/assets/images/title_key_art_1795875772300.jpg',
  menuHangarBg: '/assets/images/menu_hangar_bg_1795884250271.jpg',
  ground: '/assets/images/tex_ground_asphalt_1795875772928.jpg',
  brick: '/assets/images/tex_wall_brick_1795875773391.jpg',
  steel: '/assets/images/tex_wall_steel_1795875776044.jpg',
  water: '/assets/images/tex_tile_water_1795875776263.jpg',
  forest: '/assets/images/tex_tile_forest_1795875776828.jpg',
  hqBunker: '/assets/images/tex_hq_bunker_1795884251196.jpg',
  defenseTurret: '/assets/images/tex_defense_turret_1795884251590.jpg',
  poiPad: '/assets/images/tex_poi_pad_1795884252724.jpg',
  fuelBarrel: '/assets/images/tex_fuel_barrel_1795884254057.jpg',
  supplyCrate: '/assets/images/tex_supply_crate_1795884254164.jpg',
} as const;

export interface PixelTextureAtlas {
  ground: HTMLCanvasElement;
  road: HTMLCanvasElement;
  brick: HTMLCanvasElement;
  brickDamaged: HTMLCanvasElement;
  steel: HTMLCanvasElement;
  water: HTMLCanvasElement;
  forest: HTMLCanvasElement;
  hqBunker: HTMLCanvasElement;
  defenseTurret: HTMLCanvasElement;
  poiPad: HTMLCanvasElement;
  fuelBarrel: HTMLCanvasElement;
  supplyCrate: HTMLCanvasElement;
  loaded: boolean;
}

function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/**
 * Flood-fills exterior background pixels connected to the 4 outer borders matching
 * the corner backdrop color, preserving interior highlights & dark outlines.
 */
function alphaKeyExterior(imgData: ImageData, tolerance = 46): void {
  const { width: w, height: h, data: d } = imgData;
  const cornerIdx = [
    0,
    (w - 1) * 4,
    (h - 1) * w * 4,
    ((h - 1) * w + (w - 1)) * 4,
  ];
  let br = 0;
  let bg = 0;
  let bb = 0;
  for (const idx of cornerIdx) {
    br += d[idx];
    bg += d[idx + 1];
    bb += d[idx + 2];
  }
  br /= 4;
  bg /= 4;
  bb /= 4;

  const visited = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let head = 0;
  let tail = 0;

  const tryPush = (x: number, y: number) => {
    const p = y * w + x;
    if (visited[p]) return;
    const i = p * 4;
    const dist =
      Math.abs(d[i] - br) + Math.abs(d[i + 1] - bg) + Math.abs(d[i + 2] - bb);
    if (dist <= tolerance * 2.2) {
      visited[p] = 1;
      queue[tail++] = p;
    }
  };

  for (let x = 0; x < w; x++) {
    tryPush(x, 0);
    tryPush(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    tryPush(0, y);
    tryPush(w - 1, y);
  }

  while (head < tail) {
    const p = queue[head++];
    d[p * 4 + 3] = 0;
    const x = p % w;
    const y = (p - x) / w;
    if (x > 0) tryPush(x - 1, y);
    if (x < w - 1) tryPush(x + 1, y);
    if (y > 0) tryPush(x, y - 1);
    if (y < h - 1) tryPush(x, y + 1);
  }
}

/**
 * Quantizes Nano Banana pixel art images down to crisp 16px-density sprites/tiles
 * with nearest-neighbor pixel integrity and cohesive 16-bit palette snapping.
 */
function bakePixelSprite(
  img: HTMLImageElement,
  size: number,
  options?: {
    alphaKeyBlack?: boolean;
    alphaKeyCorners?: boolean;
    cornerTolerance?: number;
    darken?: number;
    contrastBoost?: number;
  },
): HTMLCanvasElement {
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, 0, 0, size, size);

  if (
    options?.alphaKeyBlack ||
    options?.alphaKeyCorners ||
    options?.darken ||
    options?.contrastBoost
  ) {
    const imgData = ctx.getImageData(0, 0, size, size);
    const d = imgData.data;

    if (options.alphaKeyCorners) {
      alphaKeyExterior(imgData, options.cornerTolerance ?? 46);
    }

    const darken = options.darken ?? 1;
    const contrast = options.contrastBoost ?? 1;

    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] === 0) continue;
      let r = d[i];
      let g = d[i + 1];
      let b = d[i + 2];

      if (options.alphaKeyBlack) {
        const lum = r + g + b;
        if (lum < 42) {
          d[i + 3] = 0;
          continue;
        }
      }

      if (contrast !== 1) {
        r = Math.max(0, Math.min(255, Math.round((r - 128) * contrast + 128)));
        g = Math.max(0, Math.min(255, Math.round((g - 128) * contrast + 128)));
        b = Math.max(0, Math.min(255, Math.round((b - 128) * contrast + 128)));
      }

      d[i] = Math.round((r * darken) / 8) * 8;
      d[i + 1] = Math.round((g * darken) / 8) * 8;
      d[i + 2] = Math.round((b * darken) / 8) * 8;
    }
    ctx.putImageData(imgData, 0, 0);
  }
  return c;
}

function bakeRoadFromGround(ground: HTMLCanvasElement): HTMLCanvasElement {
  const c = makeCanvas(TILE_SIZE, TILE_SIZE);
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(ground, 0, 0);
  ctx.fillStyle = 'rgba(12, 16, 24, 0.36)';
  ctx.fillRect(0, 0, TILE_SIZE, TILE_SIZE);
  ctx.fillStyle = 'rgba(148, 163, 184, 0.14)';
  ctx.fillRect(3, 5, 1, 1);
  ctx.fillRect(11, 12, 1, 1);
  ctx.fillRect(7, 2, 1, 1);
  return c;
}

function bakeDamagedBrick16(brickCanvas: HTMLCanvasElement): HTMLCanvasElement {
  const c = makeCanvas(TILE_SIZE, TILE_SIZE);
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(brickCanvas, 0, 0);

  ctx.fillStyle = '#120b09';
  const cracks: Array<[number, number, number, number]> = [
    [2, 2, 3, 2],
    [4, 4, 2, 3],
    [6, 6, 3, 2],
    [8, 8, 2, 4],
    [10, 11, 3, 2],
    [11, 3, 3, 2],
    [3, 11, 3, 2],
  ];
  for (const [x, y, w, h] of cracks) {
    ctx.fillRect(x, y, w, h);
  }
  ctx.fillStyle = 'rgba(15, 9, 8, 0.35)';
  ctx.fillRect(0, 0, TILE_SIZE, TILE_SIZE);
  return c;
}

function buildFallbackAtlas16(): PixelTextureAtlas {
  const s = TILE_SIZE;
  const ground = makeCanvas(s, s);
  const gctx = ground.getContext('2d')!;
  gctx.fillStyle = '#1b2029';
  gctx.fillRect(0, 0, s, s);
  gctx.fillStyle = '#232a36';
  gctx.fillRect(1, 1, 6, 6);
  gctx.fillRect(9, 9, 6, 6);

  const road = bakeRoadFromGround(ground);

  const brick = makeCanvas(s, s);
  const bctx = brick.getContext('2d')!;
  bctx.fillStyle = '#1e1210';
  bctx.fillRect(0, 0, s, s);
  for (let row = 0; row < 4; row++) {
    const off = (row % 2) * 4;
    for (let x = -4; x < s; x += 8) {
      bctx.fillStyle = '#b4482e';
      bctx.fillRect(x + off + 1, row * 4 + 1, 7, 3);
      bctx.fillStyle = '#d96b47';
      bctx.fillRect(x + off + 1, row * 4 + 1, 7, 1);
    }
  }

  const steel = makeCanvas(s, s);
  const sctx = steel.getContext('2d')!;
  sctx.fillStyle = '#2c3542';
  sctx.fillRect(0, 0, s, s);
  sctx.fillStyle = '#566475';
  sctx.fillRect(2, 2, 12, 12);
  sctx.fillStyle = '#8b99ab';
  sctx.fillRect(2, 2, 12, 2);
  sctx.fillStyle = '#181e27';
  sctx.fillRect(2, 2, 2, 2);
  sctx.fillRect(12, 2, 2, 2);
  sctx.fillRect(2, 12, 2, 2);
  sctx.fillRect(12, 12, 2, 2);

  const water = makeCanvas(s, s);
  const wctx = water.getContext('2d')!;
  wctx.fillStyle = '#0f394a';
  wctx.fillRect(0, 0, s, s);
  wctx.fillStyle = '#38bdf8';
  wctx.fillRect(2, 4, 5, 1);
  wctx.fillRect(9, 10, 5, 1);

  const forest = makeCanvas(s, s);
  const fctx = forest.getContext('2d')!;
  fctx.fillStyle = '#163c22';
  fctx.fillRect(2, 2, 12, 12);
  fctx.fillStyle = '#2e7d43';
  fctx.fillRect(3, 3, 5, 5);
  fctx.fillRect(8, 7, 5, 5);

  const hqBunker = makeCanvas(32, 32);
  const hctx = hqBunker.getContext('2d')!;
  hctx.fillStyle = '#090b0f';
  hctx.fillRect(0, 0, 32, 32);
  hctx.fillStyle = '#334155';
  hctx.fillRect(1, 1, 30, 30);
  hctx.fillStyle = '#1e293b';
  hctx.fillRect(4, 4, 24, 24);

  const defenseTurret = makeCanvas(16, 16);
  const tctx = defenseTurret.getContext('2d')!;
  tctx.fillStyle = '#090b0f';
  tctx.fillRect(2, 2, 12, 12);
  tctx.fillStyle = '#475569';
  tctx.fillRect(3, 3, 10, 10);
  tctx.fillStyle = '#1e293b';
  tctx.fillRect(5, 5, 6, 6);

  const poiPad = makeCanvas(48, 48);
  const pctx = poiPad.getContext('2d')!;
  pctx.fillStyle = '#1e293b';
  pctx.fillRect(0, 0, 48, 48);
  pctx.strokeStyle = '#334155';
  pctx.strokeRect(2.5, 2.5, 43, 43);

  const fuelBarrel = makeCanvas(12, 12);
  const fbctx = fuelBarrel.getContext('2d')!;
  fbctx.fillStyle = '#090b0f';
  fbctx.fillRect(1, 1, 10, 10);
  fbctx.fillStyle = '#dc2626';
  fbctx.fillRect(2, 2, 8, 8);
  fbctx.fillStyle = '#fbbf24';
  fbctx.fillRect(2, 4, 8, 1);
  fbctx.fillRect(2, 7, 8, 1);

  const supplyCrate = makeCanvas(12, 12);
  const scctx = supplyCrate.getContext('2d')!;
  scctx.fillStyle = '#090b0f';
  scctx.fillRect(1, 1, 10, 10);
  scctx.fillStyle = '#334155';
  scctx.fillRect(2, 2, 8, 8);
  scctx.fillStyle = '#f59e0b';
  scctx.fillRect(2, 5, 8, 2);

  return {
    ground,
    road,
    brick,
    brickDamaged: bakeDamagedBrick16(brick),
    steel,
    water,
    forest,
    hqBunker,
    defenseTurret,
    poiPad,
    fuelBarrel,
    supplyCrate,
    loaded: false,
  };
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function loadImageSafe(src: string): Promise<HTMLImageElement | null> {
  return loadImage(src).catch(() => null);
}

export function createInitialAtlas(): PixelTextureAtlas {
  return buildFallbackAtlas16();
}

export async function loadPixelTextureAtlas(): Promise<PixelTextureAtlas> {
  const fallback = buildFallbackAtlas16();
  try {
    const [
      groundImg,
      brickImg,
      steelImg,
      waterImg,
      forestImg,
      hqImg,
      turretImg,
      poiPadImg,
      barrelImg,
      crateImg,
    ] = await Promise.all([
      loadImageSafe(ASSET_PATHS.ground),
      loadImageSafe(ASSET_PATHS.brick),
      loadImageSafe(ASSET_PATHS.steel),
      loadImageSafe(ASSET_PATHS.water),
      loadImageSafe(ASSET_PATHS.forest),
      loadImageSafe(ASSET_PATHS.hqBunker),
      loadImageSafe(ASSET_PATHS.defenseTurret),
      loadImageSafe(ASSET_PATHS.poiPad),
      loadImageSafe(ASSET_PATHS.fuelBarrel),
      loadImageSafe(ASSET_PATHS.supplyCrate),
    ]);

    const ground = groundImg
      ? bakePixelSprite(groundImg, TILE_SIZE, { darken: 0.72, contrastBoost: 1.05 })
      : fallback.ground;
    const road = bakeRoadFromGround(ground);
    const brick = brickImg
      ? bakePixelSprite(brickImg, TILE_SIZE, { contrastBoost: 1.12 })
      : fallback.brick;
    const brickDamaged = bakeDamagedBrick16(brick);
    const steel = steelImg
      ? bakePixelSprite(steelImg, TILE_SIZE, { contrastBoost: 1.12 })
      : fallback.steel;
    const water = waterImg
      ? bakePixelSprite(waterImg, TILE_SIZE, { darken: 0.9, contrastBoost: 1.08 })
      : fallback.water;
    const forest = forestImg
      ? bakePixelSprite(forestImg, TILE_SIZE, { alphaKeyBlack: true, contrastBoost: 1.12 })
      : fallback.forest;
    const hqBunker = hqImg
      ? bakePixelSprite(hqImg, 32, {
          alphaKeyCorners: true,
          cornerTolerance: 24,
          contrastBoost: 1.1,
        })
      : fallback.hqBunker;
    const defenseTurret = turretImg
      ? bakePixelSprite(turretImg, 16, {
          alphaKeyCorners: true,
          cornerTolerance: 30,
          contrastBoost: 1.1,
        })
      : fallback.defenseTurret;
    const poiPad = poiPadImg
      ? bakePixelSprite(poiPadImg, 48, { darken: 0.78, contrastBoost: 1.08 })
      : fallback.poiPad;
    const fuelBarrel = barrelImg
      ? bakePixelSprite(barrelImg, 12, {
          alphaKeyCorners: true,
          cornerTolerance: 34,
          contrastBoost: 1.15,
        })
      : fallback.fuelBarrel;
    const supplyCrate = crateImg
      ? bakePixelSprite(crateImg, 12, {
          alphaKeyCorners: true,
          cornerTolerance: 42,
          contrastBoost: 1.12,
        })
      : fallback.supplyCrate;

    return {
      ground,
      road,
      brick,
      brickDamaged,
      steel,
      water,
      forest,
      hqBunker,
      defenseTurret,
      poiPad,
      fuelBarrel,
      supplyCrate,
      loaded: true,
    };
  } catch {
    return fallback;
  }
}

export interface TankPalette {
  bodyDark: string;
  bodyMid: string;
  bodyLight: string;
  turretTop: string;
  accent: string;
  treadDark: string;
  treadLink: string;
}

export const PLAYER_PAINT_PALETTES: Record<TankPaintId, TankPalette> = {
  desert: {
    bodyDark: '#92400e',
    bodyMid: '#d97706',
    bodyLight: '#fbbf24',
    turretTop: '#f59e0b',
    accent: '#fef08a',
    treadDark: '#1c1917',
    treadLink: '#57534e',
  },
  arctic: {
    bodyDark: '#334155',
    bodyMid: '#64748b',
    bodyLight: '#cbd5e1',
    turretTop: '#94a3b8',
    accent: '#38bdf8',
    treadDark: '#0f172a',
    treadLink: '#475569',
  },
  forest: {
    bodyDark: '#14532d',
    bodyMid: '#15803d',
    bodyLight: '#4ade80',
    turretTop: '#16a34a',
    accent: '#bef264',
    treadDark: '#18181b',
    treadLink: '#52525b',
  },
  crimson: {
    bodyDark: '#7f1d1d',
    bodyMid: '#b91c1c',
    bodyLight: '#f87171',
    turretTop: '#dc2626',
    accent: '#fbbf24',
    treadDark: '#18181b',
    treadLink: '#52525b',
  },
  obsidian: {
    bodyDark: '#0f172a',
    bodyMid: '#1e293b',
    bodyLight: '#475569',
    turretTop: '#334155',
    accent: '#f59e0b',
    treadDark: '#090b0f',
    treadLink: '#334155',
  },
  cobalt: {
    bodyDark: '#1e3a8a',
    bodyMid: '#1d4ed8',
    bodyLight: '#60a5fa',
    turretTop: '#2563eb',
    accent: '#7dd3fc',
    treadDark: '#0f172a',
    treadLink: '#475569',
  },
};

export const PLAYER_CLASS_PALETTES: Record<TankClassId, TankPalette> = {
  recon: PLAYER_PAINT_PALETTES.cobalt,
  assault: PLAYER_PAINT_PALETTES.desert,
  heavy: PLAYER_PAINT_PALETTES.obsidian,
  engineer: PLAYER_PAINT_PALETTES.forest,
};

export const PLAYER_PALETTE: TankPalette = PLAYER_PAINT_PALETTES.desert;

export const ALLY_PALETTES: Record<EnemyArchetype, TankPalette> = {
  scout: {
    bodyDark: '#1e3a5f',
    bodyMid: '#2563eb',
    bodyLight: '#60a5fa',
    turretTop: '#3b82f6',
    accent: '#bae6fd',
    treadDark: '#0f172a',
    treadLink: '#475569',
  },
  bruiser: {
    bodyDark: '#172554',
    bodyMid: '#1d4ed8',
    bodyLight: '#93c5fd',
    turretTop: '#2563eb',
    accent: '#e0f2fe',
    treadDark: '#0f172a',
    treadLink: '#475569',
  },
  mortar: {
    bodyDark: '#164e63',
    bodyMid: '#0e7490',
    bodyLight: '#22d3ee',
    turretTop: '#06b6d4',
    accent: '#cffafe',
    treadDark: '#0f172a',
    treadLink: '#475569',
  },
  vanguard: {
    bodyDark: '#1e3a8a',
    bodyMid: '#3b82f6',
    bodyLight: '#38bdf8',
    turretTop: '#0ea5e9',
    accent: '#fde047',
    treadDark: '#0f172a',
    treadLink: '#64748b',
  },
};

export const FACTION_UNIT_PALETTES: Record<
  'blue' | 'red' | 'green' | 'violet',
  Record<EnemyArchetype, TankPalette>
> = {
  blue: ALLY_PALETTES,
  red: {
    scout: {
      bodyDark: '#7f1d1d',
      bodyMid: '#dc2626',
      bodyLight: '#f87171',
      turretTop: '#ef4444',
      accent: '#fecaca',
      treadDark: '#18181b',
      treadLink: '#52525b',
    },
    bruiser: {
      bodyDark: '#450a0a',
      bodyMid: '#991b1b',
      bodyLight: '#ef4444',
      turretTop: '#b91c1c',
      accent: '#fca5a5',
      treadDark: '#111827',
      treadLink: '#4b5563',
    },
    mortar: {
      bodyDark: '#7c2d12',
      bodyMid: '#c2410c',
      bodyLight: '#fb923c',
      turretTop: '#ea580c',
      accent: '#fed7aa',
      treadDark: '#18181b',
      treadLink: '#52525b',
    },
    vanguard: {
      bodyDark: '#4c0519',
      bodyMid: '#be123c',
      bodyLight: '#fb7185',
      turretTop: '#e11d48',
      accent: '#fde047',
      treadDark: '#0f172a',
      treadLink: '#64748b',
    },
  },
  green: {
    scout: {
      bodyDark: '#14532d',
      bodyMid: '#16a34a',
      bodyLight: '#4ade80',
      turretTop: '#22c55e',
      accent: '#dcfce7',
      treadDark: '#18181b',
      treadLink: '#52525b',
    },
    bruiser: {
      bodyDark: '#052e16',
      bodyMid: '#15803d',
      bodyLight: '#22c55e',
      turretTop: '#166534',
      accent: '#86efac',
      treadDark: '#0f172a',
      treadLink: '#475569',
    },
    mortar: {
      bodyDark: '#365314',
      bodyMid: '#65a30d',
      bodyLight: '#a3e635',
      turretTop: '#84cc16',
      accent: '#ecfccb',
      treadDark: '#18181b',
      treadLink: '#52525b',
    },
    vanguard: {
      bodyDark: '#064e3b',
      bodyMid: '#059669',
      bodyLight: '#34d399',
      turretTop: '#10b981',
      accent: '#fde047',
      treadDark: '#0f172a',
      treadLink: '#64748b',
    },
  },
  violet: {
    scout: {
      bodyDark: '#4c1d95',
      bodyMid: '#7c3aed',
      bodyLight: '#c084fc',
      turretTop: '#9333ea',
      accent: '#f3e8ff',
      treadDark: '#18181b',
      treadLink: '#52525b',
    },
    bruiser: {
      bodyDark: '#2e1065',
      bodyMid: '#6b21a8',
      bodyLight: '#a855f7',
      turretTop: '#7e22ce',
      accent: '#e9d5ff',
      treadDark: '#111827',
      treadLink: '#4b5563',
    },
    mortar: {
      bodyDark: '#701a75',
      bodyMid: '#a21caf',
      bodyLight: '#e879f9',
      turretTop: '#c026d3',
      accent: '#fae8ff',
      treadDark: '#18181b',
      treadLink: '#52525b',
    },
    vanguard: {
      bodyDark: '#3b0764',
      bodyMid: '#9333ea',
      bodyLight: '#d8b4fe',
      turretTop: '#a855f7',
      accent: '#fde047',
      treadDark: '#0f172a',
      treadLink: '#64748b',
    },
  },
};

export const ENEMY_PALETTES: Record<EnemyArchetype, TankPalette> = FACTION_UNIT_PALETTES.red;
