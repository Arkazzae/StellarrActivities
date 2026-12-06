import type { EditorInsets } from './types.ts';

const STACKED_WIDTH = 900;
const SIZE_KEY = 'farm-it:editor-size';
const DESKTOP_TOP = 64;
const STACKED_TOP = 102;

export type ResizeAxis = 'width' | 'height';

interface SizePreferences {
  width?: number;
  height?: number;
  stackedHeight?: number;
}

interface Viewport {
  width: number;
  height: number;
  bottom: number;
}

export interface EditorWindowGeometry {
  width: number;
  height: number;
  stacked: boolean;
  keyboardInset: number;
  maximized: boolean;
  dragging: boolean;
}

export interface EditorWindowOptions {
  onInsetsChanged(right: number, bottom: number, maximized: boolean): void;
  onGeometryChange?: (geometry: EditorWindowGeometry) => void;
}

interface Drag {
  axis: ResizeAxis;
  origin: number;
  start: number;
  pointerId: number;
}

function readSize(): SizePreferences {
  try {
    const saved = JSON.parse(window.localStorage.getItem(SIZE_KEY) ?? '{}') as SizePreferences | null;
    return {
      width: Number.isFinite(saved?.width) ? saved?.width : undefined,
      height: Number.isFinite(saved?.height) ? saved?.height : undefined,
      stackedHeight: Number.isFinite(saved?.stackedHeight) ? saved?.stackedHeight : undefined,
    };
  } catch {
    return {};
  }
}

function saveSize(size: SizePreferences): void {
  try {
    window.localStorage.setItem(SIZE_KEY, JSON.stringify(size));
  } catch {
    // The resized editor remains available when storage is disabled.
  }
}

function readViewport(): Viewport {
  const visual = window.visualViewport;
  const height = visual?.scale === 1 ? visual.height : window.innerHeight;
  const offset = visual?.scale === 1 ? visual.offsetTop : 0;
  return { width: window.innerWidth, height, bottom: Math.max(0, window.innerHeight - height - offset) };
}

const clamp = (value: number, min: number, max: number) => Math.round(Math.max(min, Math.min(max, value)));

/** Port useEditorWindow.ts → klasa: pointer-drag resize, visualViewport, localStorage, insets dla controllera. */
export class EditorWindow {
  private options: EditorWindowOptions;
  private viewport: Viewport;
  private preferred: SizePreferences;
  private maximizedState = false;
  private draggingState = false;
  private drag: Drag | null = null;
  private lastInsets: EditorInsets | null = null;
  private handleElements: Partial<Record<ResizeAxis, HTMLElement>> = {};
  private removeViewportListeners: (() => void) | null = null;
  private removeHandleListeners: Partial<Record<ResizeAxis, () => void>> = {};

  private cachedWidth = 0;
  private cachedHeight = 0;
  private cachedStacked = false;

  constructor(options: EditorWindowOptions) {
    this.options = options;
    this.viewport = readViewport();
    this.preferred = readSize();
    const refresh = () => {
      this.viewport = readViewport();
      this.recompute();
    };
    window.addEventListener('resize', refresh);
    window.visualViewport?.addEventListener('resize', refresh);
    window.visualViewport?.addEventListener('scroll', refresh);
    this.removeViewportListeners = () => {
      window.removeEventListener('resize', refresh);
      window.visualViewport?.removeEventListener('resize', refresh);
      window.visualViewport?.removeEventListener('scroll', refresh);
    };
    this.recompute(); // pierwszy emit — jak useLayoutEffect przy montowaniu
  }

  get width(): number { return this.cachedWidth; }
  get height(): number { return this.cachedHeight; }
  get stacked(): boolean { return this.cachedStacked; }
  get keyboardInset(): number { return this.viewport.bottom; }
  get maximized(): boolean { return this.maximizedState; }
  get dragging(): boolean { return this.draggingState; }

  setMaximized(value: boolean): void {
    this.maximizedState = value;
    this.recompute();
  }

  private bounds() {
    const stacked = this.viewport.width < STACKED_WIDTH;
    const margin = stacked ? 8 : 12;
    const maxHeight = Math.max(110, this.viewport.height - (stacked ? STACKED_TOP : DESKTOP_TOP) - margin);
    const maxWidth = stacked ? this.viewport.width - 2 * margin : Math.min(960, this.viewport.width - 270);
    const minHeight = Math.min(maxHeight, 262);
    const minWidth = Math.min(maxWidth, 365);
    return { stacked, margin, maxHeight, maxWidth, minHeight, minWidth };
  }

  private recompute(): void {
    const { stacked, margin, maxHeight, maxWidth, minHeight, minWidth } = this.bounds();
    const width = this.maximizedState ? this.viewport.width - 2 * margin
      : stacked ? maxWidth : clamp(this.preferred.width ?? 480, minWidth, maxWidth);
    const height = this.maximizedState ? Math.round(maxHeight)
      : clamp(stacked ? this.preferred.stackedHeight ?? this.viewport.height * 0.53 : this.preferred.height ?? maxHeight,
        minHeight, maxHeight);
    const insets: EditorInsets = {
      right: stacked || this.maximizedState ? 0 : width + margin * 2,
      bottom: stacked && !this.maximizedState ? height + margin + this.viewport.bottom : 0,
      maximized: this.maximizedState,
    };

    this.cachedWidth = width;
    this.cachedHeight = height;
    this.cachedStacked = stacked;

    if (!this.lastInsets || this.lastInsets.right !== insets.right || this.lastInsets.bottom !== insets.bottom
      || this.lastInsets.maximized !== insets.maximized) {
      this.lastInsets = insets;
      this.options.onInsetsChanged(insets.right, insets.bottom, insets.maximized);
    }

    this.options.onGeometryChange?.({
      width,
      height,
      stacked,
      keyboardInset: this.viewport.bottom,
      maximized: this.maximizedState,
      dragging: this.draggingState,
    });

    this.refreshHandleAria('width');
    this.refreshHandleAria('height');
  }

  private update(axis: ResizeAxis, value: number, persist = false): void {
    const { stacked, minHeight, maxHeight, minWidth, maxWidth } = this.bounds();
    const key = axis === 'height' && stacked ? 'stackedHeight' : axis;
    const size = axis === 'width' ? clamp(value, minWidth, maxWidth) : clamp(value, minHeight, maxHeight);
    const next = { ...this.preferred, [key]: size };
    this.preferred = next;
    if (persist) saveSize(next);
    this.recompute();
  }

  private pointerValue(event: PointerEvent, active: Drag): number {
    const stacked = this.viewport.width < STACKED_WIDTH;
    const coordinate = active.axis === 'width' ? event.clientX : event.clientY;
    const direction = active.axis === 'width' || stacked ? -1 : 1;
    return active.start + (coordinate - active.origin) * direction;
  }

  private refreshHandleAria(axis: ResizeAxis): void {
    const element = this.handleElements[axis];
    if (!element) return;
    const horizontal = axis === 'height';
    const { maxHeight, maxWidth, minHeight, minWidth } = this.bounds();
    const current = horizontal ? this.cachedHeight : this.cachedWidth;
    const min = horizontal ? minHeight : minWidth;
    const max = horizontal ? maxHeight : maxWidth;
    element.setAttribute('aria-valuemin', String(Math.round(min)));
    element.setAttribute('aria-valuemax', String(Math.round(max)));
    element.setAttribute('aria-valuenow', String(current));
    element.setAttribute('aria-valuetext', `${current} pikseli`);
  }

  /** Podpina uchwyt resize (role=separator + aria + pointer/keyboard) — port resizeHandle() lines 111-169. */
  resizeHandle(axis: ResizeAxis, element: HTMLElement): void {
    this.handleElements[axis] = element;
    const horizontal = axis === 'height';
    element.setAttribute('role', 'separator');
    element.tabIndex = 0;
    element.setAttribute('aria-controls', 'farm-code-window');
    element.setAttribute('aria-orientation', horizontal ? 'horizontal' : 'vertical');
    element.setAttribute('aria-label', horizontal ? 'Zmień wysokość edytora' : 'Zmień szerokość edytora');
    this.refreshHandleAria(axis);

    const onPointerDown = (event: Event) => {
      const pointer = event as PointerEvent;
      if (pointer.button !== 0 || this.drag) return;
      pointer.preventDefault();
      element.focus({ preventScroll: true });
      element.setPointerCapture(pointer.pointerId);
      const current = horizontal ? this.cachedHeight : this.cachedWidth;
      this.drag = {
        axis,
        origin: horizontal ? pointer.clientY : pointer.clientX,
        start: current,
        pointerId: pointer.pointerId,
      };
      this.draggingState = true;
      this.recompute();
    };
    const onPointerMove = (event: Event) => {
      const pointer = event as PointerEvent;
      const active = this.drag;
      if (active?.pointerId === pointer.pointerId) this.update(axis, this.pointerValue(pointer, active));
    };
    const onPointerUp = (event: Event) => {
      const pointer = event as PointerEvent;
      const active = this.drag;
      if (active?.pointerId !== pointer.pointerId) return;
      this.drag = null;
      this.draggingState = false;
      this.update(axis, this.pointerValue(pointer, active), true);
    };
    const onLostPointerCapture = (event: Event) => {
      const pointer = event as PointerEvent;
      const active = this.drag;
      if (active?.pointerId !== pointer.pointerId) return;
      this.drag = null;
      this.draggingState = false;
      this.update(axis, active.start);
    };
    const onKeyDown = (event: Event) => {
      const key = event as KeyboardEvent;
      const stacked = this.viewport.width < STACKED_WIDTH;
      const current = horizontal ? this.cachedHeight : this.cachedWidth;
      const larger = horizontal ? (stacked ? 'ArrowUp' : 'ArrowDown') : 'ArrowLeft';
      const smaller = horizontal ? (stacked ? 'ArrowDown' : 'ArrowUp') : 'ArrowRight';
      let next: number;
      if (key.key === larger) next = current + (key.shiftKey ? 60 : 16);
      else if (key.key === smaller) next = current - (key.shiftKey ? 60 : 16);
      else if (key.key === 'Home') next = this.handleMin(axis);
      else if (key.key === 'End') next = this.handleMax(axis);
      else return;
      key.preventDefault();
      this.update(axis, next, true);
    };

    element.addEventListener('pointerdown', onPointerDown);
    element.addEventListener('pointermove', onPointerMove);
    element.addEventListener('pointerup', onPointerUp);
    element.addEventListener('lostpointercapture', onLostPointerCapture);
    element.addEventListener('keydown', onKeyDown);
    this.removeHandleListeners[axis] = () => {
      element.removeEventListener('pointerdown', onPointerDown);
      element.removeEventListener('pointermove', onPointerMove);
      element.removeEventListener('pointerup', onPointerUp);
      element.removeEventListener('lostpointercapture', onLostPointerCapture);
      element.removeEventListener('keydown', onKeyDown);
    };
  }

  private handleMin(axis: ResizeAxis): number {
    const { minHeight, minWidth } = this.bounds();
    return axis === 'height' ? minHeight : minWidth;
  }

  private handleMax(axis: ResizeAxis): number {
    const { maxHeight, maxWidth } = this.bounds();
    return axis === 'height' ? maxHeight : maxWidth;
  }

  dispose(): void {
    this.removeViewportListeners?.();
    this.removeViewportListeners = null;
    for (const remove of Object.values(this.removeHandleListeners)) remove?.();
    this.removeHandleListeners = {};
    this.options.onInsetsChanged(0, 0, false); // jak cleanup useLayoutEffect lines 93-95
  }
}
