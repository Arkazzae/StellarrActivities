/**
 * The status modal: pause, district captured, city captured and the two
 * defeat screens, with the run stats and the way back into the fight.
 */

import type { GamePhase, RunSnapshot } from "../game/types.ts";
import { el, formatNumber } from "./dom.ts";
import { fmt, getLang, T } from "./i18n.ts";

export interface StatusCallbacks {
  onResume: () => void;
  onNextSector: () => void;
  onRestart: () => void;
  onReturnTitle: () => void;
}

export class StatusModal {
  private readonly root: HTMLElement;
  private visible = false;
  private phase: GamePhase = "title";
  private snapshot: RunSnapshot | null = null;
  private currentScore = 0;
  private sectorName = "";
  private readonly callbacks: StatusCallbacks;

  constructor(root: HTMLElement, callbacks: StatusCallbacks) {
    this.root = root;
    this.callbacks = callbacks;
  }

  show(
    phase: GamePhase,
    snapshot: RunSnapshot | null,
    currentScore: number,
    sectorName: string,
  ): void {
    this.phase = phase;
    this.snapshot = snapshot;
    this.currentScore = currentScore;
    this.sectorName = sectorName;
    this.visible = phase !== "title" && phase !== "playing";
    this.render();
  }

  hide(): void {
    this.visible = false;
    this.render();
  }

  refreshLang(): void {
    this.render();
  }

  private render(): void {
    this.root.replaceChildren();
    if (!this.visible) return;
    const t = T();
    const isPaused = this.phase === "paused";
    const isSectorClear = this.phase === "sector_clear";
    const isVictory = this.phase === "victory";
    const isGameOver = this.phase === "gameover";

    let heading = t.status.pausedHeading;
    let subtitle = this.sectorName;
    let accent = "ib-status-amber";
    if (isSectorClear) {
      heading = t.status.clearHeading;
      subtitle = fmt(t.status.clearSubtitle, this.snapshot?.sectorName ?? this.sectorName);
      accent = "ib-status-emerald";
    } else if (isVictory) {
      heading = t.status.victoryHeading;
      subtitle = t.status.victorySubtitle;
    } else if (isGameOver) {
      const ally = this.snapshot?.reason === "ally_hq";
      heading = ally ? t.status.gameOverAllyHeading : t.status.gameOverTankHeading;
      subtitle = ally ? t.status.gameOverAllySubtitle : t.status.gameOverTankSubtitle;
      accent = "ib-status-red";
    }

    const statCards: Node[] = [];
    if (isPaused) {
      statCards.push(
        el(
          "div",
          { class: "ib-stat-card" },
          el("div", { class: "ib-stat-label" }, t.status.score),
          el("div", { class: "ib-stat-value ib-stat-amber" }, formatNumber(this.currentScore, getLang())),
        ),
        el(
          "div",
          { class: "ib-stat-card" },
          el("div", { class: "ib-stat-label" }, t.status.district),
          el("div", { class: "ib-stat-value ib-stat-name" }, this.sectorName),
        ),
      );
    } else if (this.snapshot) {
      const snap = this.snapshot;
      statCards.push(
        el(
          "div",
          { class: "ib-stat-card" },
          el("div", { class: "ib-stat-label" }, t.status.score),
          el("div", { class: "ib-stat-value ib-stat-amber" }, String(snap.score)),
          el("div", { class: "ib-stat-sub" }, t.classes[snap.tankClass].name),
        ),
        el(
          "div",
          { class: "ib-stat-card" },
          el("div", { class: "ib-stat-label" }, t.status.hqBases),
          el(
            "div",
            { class: "ib-stat-value ib-stat-sky" },
            `${snap.enemyBasesDestroyed}/${snap.enemyBasesTotal}`,
          ),
          el("div", { class: "ib-stat-sub" }, fmt(t.status.turretKills, snap.turretsDestroyed)),
        ),
        el(
          "div",
          { class: "ib-stat-card" },
          el("div", { class: "ib-stat-label" }, t.status.enemies),
          el("div", { class: "ib-stat-value ib-stat-emerald" }, String(snap.kills)),
          el("div", { class: "ib-stat-sub" }, fmt(t.status.time, snap.clearTimeSec)),
        ),
      );
    }

    const actionRows: Node[] = [];
    if (isPaused) {
      actionRows.push(
        el(
          "button",
          { type: "button", class: "ib-status-primary", onclick: () => this.callbacks.onResume() },
          t.status.resume,
        ),
        el(
          "div",
          { class: "ib-status-row" },
          el(
            "button",
            { type: "button", class: "ib-status-secondary", onclick: () => this.callbacks.onRestart() },
            t.status.restart,
          ),
          el(
            "button",
            { type: "button", class: "ib-status-secondary", onclick: () => this.callbacks.onReturnTitle() },
            t.status.changeClass,
          ),
        ),
      );
    } else if (isSectorClear) {
      actionRows.push(
        el(
          "button",
          {
            type: "button",
            class: "ib-status-primary ib-status-go",
            dataset: { start: "true" },
            onclick: () => this.callbacks.onNextSector(),
          },
          t.status.nextSector,
        ),
        el(
          "button",
          { type: "button", class: "ib-status-secondary ib-status-wide", onclick: () => this.callbacks.onReturnTitle() },
          t.status.menu,
        ),
      );
    } else if (isVictory || isGameOver) {
      actionRows.push(
        el(
          "button",
          {
            type: "button",
            class: "ib-status-primary",
            dataset: { start: "true" },
            onclick: () => this.callbacks.onRestart(),
          },
          isVictory ? t.status.playAgain : t.status.tryAgain,
        ),
        el(
          "button",
          { type: "button", class: "ib-status-secondary ib-status-wide", onclick: () => this.callbacks.onReturnTitle() },
          t.status.menu,
        ),
      );
    }

    const panel = el(
      "div",
      {
        class: `ib-status-panel ${accent}`,
        role: "dialog",
        "aria-modal": "true",
        "aria-labelledby": "status-modal-heading",
      },
      el(
        "div",
        { class: "ib-status-head" },
        el("h2", { id: "status-modal-heading", class: "ib-status-heading" }, heading),
        el("p", { class: "ib-status-subtitle" }, subtitle),
      ),
      el("div", { class: isPaused ? "ib-status-grid2" : "ib-status-grid3" }, ...statCards),
      el("div", { class: "ib-status-actions" }, ...actionRows),
    );

    this.root.append(
      el("div", { class: "ib-status-backdrop", role: "dialog", "aria-modal": "true", "aria-label": t.status.dialogLabel }, panel),
    );
  }
}
