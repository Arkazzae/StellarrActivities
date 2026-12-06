import { FACTION_META, TILE_SIZE, VIEW_HEIGHT, VIEW_WIDTH } from './types.ts';
import type { Faction, UnitTank } from './types.ts';

export interface OffScreenEnemyIndicator {
  id: number;
  faction: Faction;
  color: string;
  /** Screen-space X clamped to the viewport perimeter */
  x: number;
  /** Screen-space Y clamped to the viewport perimeter */
  y: number;
  /** Angle in radians pointing toward the off-screen hostile tank */
  angle: number;
  /** Euclidean distance from player in tiles (rounded to 1 decimal) */
  distanceTiles: number;
  /** True when the enemy is dangerously close (< 13 tiles) */
  urgent: boolean;
  /** True when actively highlighted by the player's Recon Sonar */
  sonarPinged: boolean;
}

export interface IndicatorQueryParams {
  units: readonly UnitTank[];
  playerX: number;
  playerY: number;
  camX: number;
  camY: number;
  maxIndicators?: number;
  viewWidth?: number;
  viewHeight?: number;
  edgePad?: number;
  minimapBox?: { x: number; y: number; w: number; h: number };
}

/**
 * Pure projection helper that finds the closest hostile units currently outside
 * the visible camera viewport and clamps directional chevrons to the screen border
 * while avoiding the tactical minimap box in the bottom-right corner.
 */
export function computeOffScreenEnemyIndicators({
  units,
  playerX,
  playerY,
  camX,
  camY,
  maxIndicators = 5,
  viewWidth = VIEW_WIDTH,
  viewHeight = VIEW_HEIGHT,
  edgePad = 11,
  minimapBox = { x: VIEW_WIDTH - 94, y: VIEW_HEIGHT - 74, w: 94, h: 74 },
}: IndicatorQueryParams): OffScreenEnemyIndicator[] {
  const candidates: Array<{ unit: UnitTank; distPx: number; screenX: number; screenY: number }> = [];
  const onScreenMargin = 6;

  for (const u of units) {
    if (u.faction === 'blue' || u.aiState === 'ko') continue;
    const sx = u.x - camX;
    const sy = u.y - camY;
    const isOnScreen =
      sx >= onScreenMargin &&
      sx <= viewWidth - onScreenMargin &&
      sy >= onScreenMargin &&
      sy <= viewHeight - onScreenMargin;
    if (isOnScreen) continue;

    const distPx = Math.hypot(u.x - playerX, u.y - playerY);
    candidates.push({ unit: u, distPx, screenX: sx, screenY: sy });
  }

  if (candidates.length === 0) return [];

  candidates.sort((a, b) => a.distPx - b.distPx);
  const selected = candidates.slice(0, maxIndicators);

  const cx = viewWidth / 2;
  const cy = viewHeight / 2;
  const halfW = viewWidth / 2 - edgePad;
  const halfH = viewHeight / 2 - edgePad;

  const result: OffScreenEnemyIndicator[] = [];

  const clampAvoidingMinimap = (x: number, y: number): { x: number; y: number } => {
    let cxClamped = Math.max(edgePad, Math.min(viewWidth - edgePad, x));
    let cyClamped = Math.max(edgePad, Math.min(viewHeight - edgePad, y));
    const mmLeft = minimapBox.x - 6;
    const mmTop = minimapBox.y - 6;
    if (cxClamped > mmLeft && cyClamped > mmTop) {
      const distToTop = Math.abs(cyClamped - mmTop);
      const distToLeft = Math.abs(cxClamped - mmLeft);
      if (distToTop <= distToLeft) {
        cyClamped = Math.max(edgePad, mmTop - 3);
      } else {
        cxClamped = Math.max(edgePad, mmLeft - 3);
      }
    }
    return { x: cxClamped, y: cyClamped };
  };

  for (const item of selected) {
    const dx = item.screenX - cx;
    const dy = item.screenY - cy;
    const angle = Math.atan2(dy, dx);

    const tx = Math.abs(dx) > 0.0001 ? halfW / Math.abs(dx) : Infinity;
    const ty = Math.abs(dy) > 0.0001 ? halfH / Math.abs(dy) : Infinity;
    const t = Math.min(tx, ty);

    const clamped = clampAvoidingMinimap(cx + dx * t, cy + dy * t);
    const distanceTiles = Math.round((item.distPx / TILE_SIZE) * 10) / 10;
    result.push({
      id: item.unit.id,
      faction: item.unit.faction,
      color: FACTION_META[item.unit.faction].color,
      x: clamped.x,
      y: clamped.y,
      angle,
      distanceTiles,
      urgent: distanceTiles < 13,
      sonarPinged: item.unit.sonarRevealTimer > 0,
    });
  }

  // Spread closely-clustered indicators along their viewport edge so chevrons and distance tags never overlap
  const minSeparation = 22;
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < result.length; i++) {
      for (let j = i + 1; j < result.length; j++) {
        const a = result[i];
        const b = result[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);
        if (dist >= minSeparation) continue;

        const push = (minSeparation - dist) * 0.52 + 0.5;
        const onHorizontalEdge =
          Math.abs(a.y - edgePad) <= 4 || Math.abs(a.y - (viewHeight - edgePad)) <= 4;

        if (onHorizontalEdge) {
          const dir = dx === 0 ? (i % 2 === 0 ? 1 : -1) : Math.sign(dx);
          const nextA = clampAvoidingMinimap(a.x - dir * push, a.y);
          const nextB = clampAvoidingMinimap(b.x + dir * push, b.y);
          a.x = nextA.x;
          a.y = nextA.y;
          b.x = nextB.x;
          b.y = nextB.y;
        } else {
          const dir = dy === 0 ? (i % 2 === 0 ? 1 : -1) : Math.sign(dy);
          const nextA = clampAvoidingMinimap(a.x, a.y - dir * push);
          const nextB = clampAvoidingMinimap(b.x, b.y + dir * push);
          a.x = nextA.x;
          a.y = nextA.y;
          b.x = nextB.x;
          b.y = nextB.y;
        }
      }
    }
  }

  for (const ind of result) {
    ind.x = Math.round(ind.x);
    ind.y = Math.round(ind.y);
  }

  return result;
}
