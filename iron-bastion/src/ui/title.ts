/**
 * The title screen: a left-anchored lockup over a procedurally baked 16-bit
 * burning-city skyline, drifting pixel embers, the difficulty selector and
 * the launch button — plus a continue button when a saved district exists.
 */

import { ASSET_PATHS } from "../game/textures.ts";
import { el } from "./dom.ts";
import { titleLockupSvg } from "./icons.ts";
import { fmt, getLang, T } from "./i18n.ts";
import type { Difficulty } from "../game/types.ts";

export interface TitleOptions {
  difficulty: Difficulty;
  bestScore: number;
  continueSector: number | null;
  onSelectDifficulty: (d: Difficulty) => void;
  onStart: () => void;
  onContinue: () => void;
}

export class TitleScreen {
  private readonly root: HTMLElement;
  private readonly backdrop: HTMLImageElement;
  private readonly emberCanvas: HTMLCanvasElement;
  private rafId = 0;
  private options: TitleOptions;
  private last = performance.now();
  private emberInit = false;

  constructor(root: HTMLElement, options: TitleOptions) {
    this.root = root;
    this.options = options;
    this.backdrop = el("img", {
      class: "ib-title-backdrop",
      src: ASSET_PATHS.menuHangarBg,
      alt: "",
      "aria-hidden": "true",
      referrerpolicy: "no-referrer",
    });
    this.emberCanvas = el("canvas", { class: "ib-title-embers", "aria-hidden": "true" });
    const region = this.buildStage();
    // Backdrop and embers live inside the region so the scrim paints over
    // the art and the stage over both.
    region.prepend(this.backdrop, this.emberCanvas);
    root.append(region);
    this.resizeCanvases();
    window.addEventListener("resize", this.resizeCanvases);
    this.rafId = requestAnimationFrame(this.emberLoop);
  }

  setOptions(options: TitleOptions): void {
    this.options = options;
    const region = this.buildStage();
    region.prepend(this.backdrop, this.emberCanvas);
    this.root.replaceChildren(region);
  }

  refreshLang(): void {
    const region = this.buildStage();
    region.prepend(this.backdrop, this.emberCanvas);
    this.root.replaceChildren(region);
  }

  destroy(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener("resize", this.resizeCanvases);
    this.root.replaceChildren();
  }

  private buildStage(): HTMLElement {
    const t = T();
    const o = this.options;
    const stage = el("main", { class: "ib-title-stage" });
    const lockup = el("div", { class: "ib-title-lockup" });
    lockup.innerHTML = titleLockupSvg();

    const diffGroup = el(
      "div",
      { class: "ib-difficulty", role: "group", "aria-label": t.title.difficultyGroup },
      this.diffButton("standard", t.title.difficultyStandard, o.difficulty === "standard", () =>
        o.onSelectDifficulty("standard"),
      ),
      this.diffButton("veteran", t.title.difficultyVeteran, o.difficulty === "veteran", () =>
        o.onSelectDifficulty("veteran"),
      ),
    );

    const buttons: Node[] = [];
    if (o.continueSector !== null) {
      buttons.push(
        el(
          "button",
          {
            type: "button",
            class: "ib-title-continue",
            dataset: { start: "true" },
            onclick: () => o.onContinue(),
          },
          fmt(t.title.continueRun, t.districts[o.continueSector] ?? String(o.continueSector + 1)),
        ),
      );
    }
    buttons.push(
      el(
        "button",
        {
          type: "button",
          class: "ib-title-start",
          dataset: { start: "true" },
          onclick: () => o.onStart(),
        },
        t.title.start,
      ),
    );

    stage.append(
      el(
        "div",
        { class: "ib-title-column" },
        lockup,
        el("p", { class: "ib-title-tagline" }, t.title.tagline),
        el("div", { class: "ib-title-cta" }, ...buttons, diffGroup),
        o.bestScore > 0
          ? el(
              "div",
              { class: "ib-title-best" },
              el("span", { class: "ib-title-best-label" }, t.title.best),
              el("span", { class: "ib-title-best-value" }, o.bestScore.toLocaleString(getLang() === "pl" ? "pl-PL" : "en-US")),
            )
          : null,
      ),
    );

    const footer = el(
      "footer",
      { class: "ib-title-footer" },
      el("p", { class: "ib-title-hint" }, t.title.controlsHint),
      el("span", { class: "ib-title-enter" }, t.title.enterHint),
    );
    const region = el(
      "div",
      { class: "ib-title-region", role: "region", "aria-label": t.title.regionLabel },
      stage,
      footer,
    );
    return region;
  }

  private diffButton(
    _value: Difficulty,
    label: string,
    active: boolean,
    onClick: () => void,
  ): HTMLElement {
    return el(
      "button",
      {
        type: "button",
        class: `ib-diff-btn${active ? " ib-diff-active" : ""}`,
        "aria-pressed": active,
        onclick: onClick,
      },
      label,
    );
  }

  private resizeCanvases = (): void => {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.emberCanvas.width = Math.max(1, Math.round(window.innerWidth * dpr * 0.5));
    this.emberCanvas.height = Math.max(1, Math.round(window.innerHeight * dpr * 0.5));
  };

  private emberLoop = (now: number): void => {
    const dt = Math.min((now - this.last) / 1000, 0.05);
    this.last = now;
    const ctx = this.emberCanvas.getContext("2d");
    if (!ctx) {
      this.rafId = requestAnimationFrame(this.emberLoop);
      return;
    }
    const w = this.emberCanvas.width;
    const h = this.emberCanvas.height;
    if (!this.emberInit) {
      this.emberInit = true;
      for (const e of this.embers) {
        e.x %= w;
        e.y %= h;
      }
    }
    ctx.clearRect(0, 0, w, h);
    for (let i = 0; i < 24; i++) {
      const e = this.embers[i];
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      e.phase += dt * 3;
      if (e.y < -10) {
        e.y = h + 10;
        e.x = w * (0.3 + Math.random() * 0.7);
      }
      if (e.x < -10) e.x = w + 10;
      const alpha = 0.28 + Math.sin(e.phase) * 0.18;
      ctx.fillStyle =
        e.size === 4 ? `rgba(251, 191, 36, ${alpha.toFixed(2)})` : `rgba(249, 115, 22, ${alpha.toFixed(2)})`;
      ctx.fillRect(Math.round(e.x), Math.round(e.y), e.size, e.size);
    }
    this.rafId = requestAnimationFrame(this.emberLoop);
  };

  private readonly embers = Array.from({ length: 24 }, (_, i) => ({
    x: (i * 97) % 1000,
    y: (i * 53) % 600,
    vx: -5 - (i % 6) * 2,
    vy: -11 - (i % 5) * 4,
    size: i % 3 === 0 ? 4 : 3,
    phase: i * 0.7,
  }));
}
