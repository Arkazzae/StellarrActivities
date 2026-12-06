/**
 * Keyboard & mouse control: the full binding table of the original (WASD /
 * arrows, space & J fire, Shift & K dash, E & F sonar, 1-6 upgrades, B dock,
 * T tactic, M mute, P/Esc pause, R restart, Enter confirms) plus mouse aim
 * and click fire, with the same focus-loss hygiene.
 */

import { createEmptyInput, type GameEngine } from "../game/engine.ts";
import type { InputState, UpgradeKey } from "../game/types.ts";

export interface InputCallbacks {
  getEngine: () => GameEngine;
  isHangarOpen: () => boolean;
  canvasRect: () => DOMRect | null;
  onStart: () => void;
  onToggleMute: () => void;
  onTogglePause: () => void;
  onToggleHangar: () => void;
  onCloseHangar: () => void;
  onCycleAllyTactic: () => void;
  onRestart: () => void;
  onNextSector: () => void;
  onBuyUpgrade: (key: UpgradeKey) => void;
}

export class InputController {
  readonly state: InputState = createEmptyInput();
  private readonly keys = new Set<string>();

  private readonly callbacks: InputCallbacks;

  constructor(callbacks: InputCallbacks) {
    this.callbacks = callbacks;
  }

  attach(): void {
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("mousemove", this.onPointerMove);
    window.addEventListener("mousedown", this.onMouseDown);
    window.addEventListener("mouseup", this.onMouseUp);
    window.addEventListener("contextmenu", this.onContextMenu);
    window.addEventListener("blur", this.clearAllInputs);
    document.addEventListener("visibilitychange", this.clearAllInputs);
  }

  detach(): void {
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("mousemove", this.onPointerMove);
    window.removeEventListener("mousedown", this.onMouseDown);
    window.removeEventListener("mouseup", this.onMouseUp);
    window.removeEventListener("contextmenu", this.onContextMenu);
    window.removeEventListener("blur", this.clearAllInputs);
    document.removeEventListener("visibilitychange", this.clearAllInputs);
  }

  clearAllInputs = (): void => {
    this.keys.clear();
    const inp = this.state;
    inp.up = false;
    inp.down = false;
    inp.left = false;
    inp.right = false;
    inp.fireHeld = false;
    inp.fireJustPressed = false;
    inp.dashJustPressed = false;
    inp.sonarJustPressed = false;
  };

  private syncMoveFromKeys(): void {
    const keys = this.keys;
    const inp = this.state;
    inp.up = keys.has("KeyW") || keys.has("ArrowUp");
    inp.down = keys.has("KeyS") || keys.has("ArrowDown");
    inp.left = keys.has("KeyA") || keys.has("ArrowLeft");
    inp.right = keys.has("KeyD") || keys.has("ArrowRight");
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;
    const eng = this.callbacks.getEngine();
    if (!eng) return;

    if (eng.phase === "title") {
      if (code === "Enter" || code === "Space") {
        e.preventDefault();
        this.callbacks.onStart();
      }
      return;
    }

    if (code === "KeyM") {
      e.preventDefault();
      this.callbacks.onToggleMute();
      return;
    }
    if (code === "Escape" || code === "KeyP") {
      if (this.callbacks.isHangarOpen()) {
        e.preventDefault();
        this.callbacks.onCloseHangar();
        return;
      }
      if (eng.phase === "playing" || eng.phase === "paused") {
        e.preventDefault();
        this.callbacks.onTogglePause();
      }
      return;
    }
    if (code === "KeyB" && eng.phase === "playing") {
      e.preventDefault();
      this.callbacks.onToggleHangar();
      return;
    }
    if (code === "KeyT" && eng.phase === "playing" && !this.callbacks.isHangarOpen()) {
      e.preventDefault();
      this.callbacks.onCycleAllyTactic();
      return;
    }
    if (code === "KeyR" && (eng.phase === "playing" || eng.phase === "paused") && !this.callbacks.isHangarOpen()) {
      e.preventDefault();
      this.callbacks.onRestart();
      return;
    }
    if (code === "Enter") {
      if (eng.phase === "sector_clear") {
        e.preventDefault();
        this.callbacks.onNextSector();
        return;
      }
      if (eng.phase === "gameover" || eng.phase === "victory") {
        e.preventDefault();
        this.callbacks.onRestart();
        return;
      }
    }

    if (eng.phase !== "playing" || this.callbacks.isHangarOpen()) return;

    if (
      code === "ArrowUp" ||
      code === "ArrowDown" ||
      code === "ArrowLeft" ||
      code === "ArrowRight" ||
      code === "Space"
    ) {
      e.preventDefault();
    }

    const wasHeld = this.keys.has(code);
    this.keys.add(code);
    this.syncMoveFromKeys();

    if (code === "Space" || code === "KeyJ") {
      this.state.fireHeld = true;
      if (!wasHeld) this.state.fireJustPressed = true;
    }
    if (code === "ShiftLeft" || code === "ShiftRight" || code === "KeyK") {
      if (!wasHeld) this.state.dashJustPressed = true;
    }
    if (code === "KeyE" || code === "KeyF") {
      if (!wasHeld) this.state.sonarJustPressed = true;
    }
    if (!wasHeld) {
      if (code === "Digit1") this.callbacks.onBuyUpgrade("cannon");
      else if (code === "Digit2") this.callbacks.onBuyUpgrade("armor");
      else if (code === "Digit3") this.callbacks.onBuyUpgrade("engine");
      else if (code === "Digit4") this.callbacks.onBuyUpgrade("radar");
      else if (code === "Digit5") this.callbacks.onBuyUpgrade("shieldGen");
      else if (code === "Digit6") this.callbacks.onBuyUpgrade("ammo");
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    const code = e.code;
    this.keys.delete(code);
    this.syncMoveFromKeys();
    if (code === "Space" || code === "KeyJ") {
      this.state.fireHeld = false;
    }
  };

  private screenToView(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.callbacks.canvasRect();
    if (!rect || rect.width === 0 || rect.height === 0) {
      return { x: 192, y: 120 };
    }
    const x = ((clientX - rect.left) / rect.width) * 384;
    const y = ((clientY - rect.top) / rect.height) * 240;
    return {
      x: Math.max(0, Math.min(384, x)),
      y: Math.max(0, Math.min(240, y)),
    };
  }

  private onPointerMove = (e: MouseEvent): void => {
    if (this.callbacks.getEngine().phase !== "playing" || this.callbacks.isHangarOpen()) return;
    const v = this.screenToView(e.clientX, e.clientY);
    this.state.mouseActive = true;
    this.state.mouseViewX = v.x;
    this.state.mouseViewY = v.y;
  };

  private onMouseDown = (e: MouseEvent): void => {
    if (this.callbacks.getEngine().phase !== "playing" || this.callbacks.isHangarOpen()) return;
    if (e.target instanceof HTMLElement && e.target.closest("button")) return;
    const v = this.screenToView(e.clientX, e.clientY);
    this.state.mouseActive = true;
    this.state.mouseViewX = v.x;
    this.state.mouseViewY = v.y;

    if (e.button === 0) {
      this.state.fireHeld = true;
      this.state.fireJustPressed = true;
    } else if (e.button === 2) {
      this.state.dashJustPressed = true;
    }
  };

  private onMouseUp = (e: MouseEvent): void => {
    if (e.button === 0) {
      this.state.fireHeld = false;
    }
  };

  private onContextMenu = (e: MouseEvent): void => {
    if (this.callbacks.getEngine().phase === "playing") {
      e.preventDefault();
    }
  };
}
