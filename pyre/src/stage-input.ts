// The stage's hands and fingers, on zorzajs/input: one pump over #stage feeds
// Pyre's painting, panning and pinching from the engine's per-frame queue —
// with every coalesced sample, so a fast stroke paints the path the pointer
// actually took instead of the chords between DOM move events. The engine's
// gesture helper is tuned to the chamber's own touch rules: 6 px of travel
// starts a stroke and 400 ms of stillness is the pipette. The quick
// two-finger tap that undoes stays Pyre's, measured here to the millisecond.
import {
  createGestures, createInput, DEFAULT_UI_SELECTOR, MASK_TOUCH,
  EV_PTR_CANCEL, EV_PTR_DOWN, EV_PTR_LEAVE, EV_PTR_MOVE, EV_PTR_SAMPLE, EV_PTR_UP,
  MOD_ALT, MOD_CTRL, MOD_META, MOD_SHIFT,
  P_BUTTON, P_MODIFIERS, P_TYPE, P_X, P_Y, PAYLOAD,
  POINTER_MOUSE, POINTER_PEN, POINTER_TOUCH,
} from 'zorzajs/input';

export { POINTER_MOUSE, POINTER_PEN, POINTER_TOUCH };

/** A pointer record in stage-relative CSS px. */
export interface StagePointer {
  id: number;
  /** POINTER_MOUSE, POINTER_PEN or POINTER_TOUCH. */
  type: number;
  x: number;
  y: number;
  /** The button a down or up was about; 0 for anything else. */
  button: number;
  shift: boolean;
  ctrl: boolean;
  alt: boolean;
  meta: boolean;
}

export interface StageInputHandlers {
  down(p: StagePointer): void;
  /** The pointer's final position for a move; samples cover what came between. */
  move(p: StagePointer): void;
  /** An intermediate coalesced sample of a move: the path, not the chord. */
  sample(p: StagePointer): void;
  up(p: StagePointer, cancelled: boolean): void;
  leave(p: StagePointer): void;
  /** A touch travelled far enough to be a stroke, not a tap or a pipette. */
  dragStart(p: StagePointer): void;
  /** A touch held still for 400 ms. */
  longPress(p: StagePointer): void;
  /** A second finger joined; the gesture owns its fingers from here on. */
  pinchStart(cx: number, cy: number): void;
  /** The gesture's centre and its spread ratio since it began. */
  pinchMove(cx: number, cy: number, scale: number): void;
  /** Both fingers are gone; a still, sub-250 ms pinch reads as a two-finger tap. */
  pinchEnd(moved: boolean, ms: number): void;
  /** This frame's middle-button drag deltas, CSS px. */
  pan(dx: number, dy: number): void;
}

// Controls that live inside the stage yet own their own clicks; the engine's
// default list (buttons, fields, …) stays as the prefix. #labels holds the
// chamber's text labels, which the text tool lets through to their own handler.
const UI = `${DEFAULT_UI_SELECTOR},#minimap,#labels,.edge-bar`;

export function createStageInput(stage: HTMLElement, h: StageInputHandlers): { frame(now: number): void } {
  const input = createInput({
    element: stage,
    focusOnPointerDown: false, // the chamber's canvas keeps the keyboard, as ever
    preventKeys: 'none',       // Pyre's shortcuts stay its own DOM affair
    padProbeInterval: 0,       // no pads in this workshop
    uiSelector: UI,
  });
  const gestures = createGestures(input, {
    pointerTypes: MASK_TOUCH, // mouse and pen drive the brush directly, never through a gesture
    claim: false,             // the stroke pump reads the same queue alongside it
    tapSlop: 6, dragThreshold: 6, tapTime: 0.4, longPressTime: 0.4,
  });
  const q = input.queue;
  // The first finger down while no gesture owns it — the drag and the long
  // press belong to it, and the queue alone cannot say which finger that is.
  let armed = -1;
  let pinching = false;
  let pinchCx = 0, pinchCy = 0, pinchPx = 0, pinchDev = 0, pinchAt = 0;
  // Pointer type by id, learned from down records: the queue is drained
  // before beginFrame applies it, so the live state cannot answer mid-batch.
  const types = new Map<number, number>();

  function at(id: number, x: number, y: number): StagePointer {
    return { id, type: types.get(id) ?? POINTER_MOUSE, x, y, button: 0, shift: false, ctrl: false, alt: false, meta: false };
  }
  // Queue records fill rows of PAYLOAD floats: pointer rows carry the engine's
  // P_* fields; sample rows are just [x, y, pressure].
  function record(i: number): StagePointer {
    const o = i * PAYLOAD, m = q.data[o + P_MODIFIERS];
    return {
      id: q.code[i], type: q.data[o + P_TYPE], x: q.data[o + P_X], y: q.data[o + P_Y],
      button: q.data[o + P_BUTTON],
      shift: (m & MOD_SHIFT) !== 0, ctrl: (m & MOD_CTRL) !== 0,
      alt: (m & MOD_ALT) !== 0, meta: (m & MOD_META) !== 0,
    };
  }

  return {
    frame(now: number): void {
      // beginFrame applies the queue and zeroes it, so the records of the
      // events that arrived since the last frame are read before it, and the
      // gesture edges and mouse state — both born of beginFrame — after.
      for (let i = 0; i < q.count; i++) {
        const kind = q.kind[i];
        if (kind < EV_PTR_DOWN || kind > EV_PTR_LEAVE) continue;
        if (kind === EV_PTR_SAMPLE) {
          if (!pinching) h.sample(at(q.code[i], q.data[i * PAYLOAD], q.data[i * PAYLOAD + 1]));
          continue;
        }
        const e = record(i);
        if (pinching && e.type === POINTER_TOUCH) continue; // those fingers belong to the gesture
        if (kind === EV_PTR_DOWN) {
          types.set(e.id, e.type);
          if (e.type === POINTER_TOUCH) armed = e.id;
          h.down(e);
        } else if (kind === EV_PTR_MOVE) {
          h.move(e);
        } else if (kind === EV_PTR_UP || kind === EV_PTR_CANCEL) {
          if (e.id === armed) armed = -1;
          types.delete(e.id);
          h.up(e, kind === EV_PTR_CANCEL);
        } else {
          h.leave(e);
        }
      }
      input.beginFrame(now);
      if (gestures.pinchStart) {
        armed = -1;
        pinching = true;
        pinchCx = gestures.centerX; pinchCy = gestures.centerY;
        pinchPx = 0; pinchDev = 0; pinchAt = now;
        h.pinchStart(gestures.centerX, gestures.centerY);
      }
      if (pinching) {
        if (gestures.pinching && !gestures.pinchStart) {
          pinchPx = Math.max(pinchPx, Math.hypot(gestures.centerX - pinchCx, gestures.centerY - pinchCy));
          pinchDev = Math.max(pinchDev, Math.abs(gestures.scale - 1));
          h.pinchMove(gestures.centerX, gestures.centerY, gestures.scale);
        }
        if (gestures.pinchEnd) {
          pinching = false;
          for (const [id, type] of types) if (type === POINTER_TOUCH) types.delete(id);
          h.pinchEnd(pinchPx > 8 || pinchDev > 0.05, now - pinchAt);
        }
      }
      if (armed !== -1 && gestures.dragStart) h.dragStart(at(armed, gestures.x, gestures.y));
      if (armed !== -1 && gestures.longPress) h.longPress(at(armed, gestures.x, gestures.y));
      const m = input.mouse;
      if (m.held(1)) h.pan(m.dx, m.dy);
    },
  };
}
