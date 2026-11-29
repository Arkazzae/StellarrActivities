// The chamber has a fixed size so every player of a shared session sees the
// same grid. The view maps it onto the stage: `scale` is CSS pixels per cell
// and (x, y) is the chamber's top-left corner in stage pixels.
export const WORLD_WIDTH = 448;
export const WORLD_HEIGHT = 252;
export const MIN_SCALE = 1;
export const MAX_SCALE = 16;
const GUTTER = 12;

export interface Viewport { scale: number; x: number; y: number }
export interface Rect { left: number; top: number; width: number; height: number }

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

// Landscape stages show the whole chamber; portrait ones (phones) fill the
// height and pan sideways, so cells stay big enough to touch.
export function home(stageW: number, stageH: number, worldW: number, worldH: number): Viewport {
  const whole = Math.min((stageW - 2 * GUTTER) / worldW, (stageH - 2 * GUTTER) / worldH);
  const scale = stageW < stageH ? Math.max(whole, stageH / worldH) : Math.max(whole, 0.25);
  return clampView({ scale, x: (stageW - worldW * scale) / 2, y: (stageH - worldH * scale) / 2 }, stageW, stageH, worldW, worldH);
}

export function wholeView(stageW: number, stageH: number, worldW: number, worldH: number): Viewport {
  const scale = Math.max(0.25, Math.min((stageW - 2 * GUTTER) / worldW, (stageH - 2 * GUTTER) / worldH));
  return { scale, x: (stageW - worldW * scale) / 2, y: (stageH - worldH * scale) / 2 };
}

// A chamber smaller than the stage is centred; a larger one may only slide
// until its edge meets the stage edge, so it never drifts out of sight.
export function clampView(v: Viewport, stageW: number, stageH: number, worldW: number, worldH: number): Viewport {
  const w = worldW * v.scale, h = worldH * v.scale;
  const x = w <= stageW ? (stageW - w) / 2 : clamp(v.x, stageW - w, 0);
  const y = h <= stageH ? (stageH - h) / 2 : clamp(v.y, stageH - h, 0);
  return { scale: v.scale, x, y };
}

// Zoom around a stage point: the cell under (cx, cy) stays under it.
export function zoomAt(v: Viewport, factor: number, cx: number, cy: number, minScale = MIN_SCALE, maxScale = MAX_SCALE): Viewport {
  const scale = clamp(v.scale * factor, Math.min(minScale, v.scale), maxScale);
  const k = scale / v.scale;
  return { scale, x: cx - (cx - v.x) * k, y: cy - (cy - v.y) * k };
}

export function pan(v: Viewport, dx: number, dy: number): Viewport {
  return { scale: v.scale, x: v.x + dx, y: v.y + dy };
}

// Two-finger gesture: the midpoint follows the fingers and the spread scales.
export function pinch(start: Viewport, startCenter: [number, number], startSpread: number,
  center: [number, number], spread: number, minScale = MIN_SCALE, maxScale = MAX_SCALE): Viewport {
  const scale = clamp(start.scale * spread / Math.max(1, startSpread), minScale, maxScale);
  const k = scale / start.scale;
  return { scale, x: center[0] - (startCenter[0] - start.x) * k, y: center[1] - (startCenter[1] - start.y) * k };
}

// The visible part of the chamber in 0..1 fractions, for the minimap frame.
export function visibleFraction(v: Viewport, stageW: number, stageH: number, worldW: number, worldH: number): Rect {
  const w = worldW * v.scale, h = worldH * v.scale;
  const left = clamp(-v.x / w, 0, 1), top = clamp(-v.y / h, 0, 1);
  const right = clamp((stageW - v.x) / w, 0, 1), bottom = clamp((stageH - v.y) / h, 0, 1);
  return { left, top, width: right - left, height: bottom - top };
}

// Everything visible means no minimap is needed.
export const showsWhole = (r: Rect) => r.width > 0.999 && r.height > 0.999;

// Centre the view on a point of the chamber given in 0..1 fractions.
export function centreOn(v: Viewport, fx: number, fy: number, stageW: number, stageH: number, worldW: number, worldH: number): Viewport {
  return { scale: v.scale, x: stageW / 2 - fx * worldW * v.scale, y: stageH / 2 - fy * worldH * v.scale };
}

export const percent = (scale: number) => Math.round(scale * 100) + '%';
