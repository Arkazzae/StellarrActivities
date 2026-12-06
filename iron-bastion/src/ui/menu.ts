/**
 * The Iron Bastion menu, built from zero: a left stage with the lockup, the
 * three mode cards and the launch button, and a right rail carrying settings
 * (language, sound) and — inside a Stellarr chamber — the live match block
 * with the roster, ready states and the host's start. Drifting embers over
 * the hangar art keep the city burning behind everything.
 */

import {
  ALL_FACTIONS,
  FACTION_META,
  TANK_CLASS_LIST,
  type Difficulty,
  type Faction,
  type TankClassId,
  type WeatherType,
} from "../game/types.ts";
import type { MatchMode } from "../game/types.ts";
import type { LobbyPlayer } from "../net/transport.ts";
import { ASSET_PATHS } from "../game/textures.ts";
import { el } from "./dom.ts";
import { titleLockupSvg } from "./icons.ts";
import { fmt, type Lang, T } from "./i18n.ts";

export interface MenuState {
  difficulty: Difficulty;
  weather: WeatherType;
  tankClass: TankClassId;
  bestScore: number;
  continueSector: number | null;
  muted: boolean;
  lang: Lang;
  netMode: MatchMode;
  inChamber: boolean;
  roster: LobbyPlayer[];
  selfId: string;
  isHost: boolean;
  canStart: boolean;
  ready: boolean;
  faction: Faction | null;
}

export interface MenuCallbacks {
  onStart: () => void;
  onContinue: () => void;
  onSelectDifficulty: (difficulty: Difficulty) => void;
  onSelectClass: (cls: TankClassId) => void;
  onSetWeather: (weather: WeatherType) => void;
  onSelectMode: (mode: MatchMode) => void;
  onSetLang: (lang: Lang) => void;
  onToggleMute: () => void;
  onSetFaction: (faction: Faction | null) => void;
  onToggleReady: () => void;
  onHostStart: () => void;
}

export class MenuScreen {
  private readonly region: HTMLElement;
  private readonly backdrop: HTMLImageElement;
  private readonly emberCanvas: HTMLCanvasElement;
  private readonly stage: HTMLElement;
  private rafId = 0;
  private last = performance.now();
  private emberInit = false;

  private readonly callbacks: MenuCallbacks;
  private readonly state: () => MenuState;

  constructor(root: HTMLElement, callbacks: MenuCallbacks, state: () => MenuState) {
    this.callbacks = callbacks;
    this.state = state;
    this.backdrop = el("img", {
      class: "ib-menu-backdrop",
      src: ASSET_PATHS.menuHangarBg,
      alt: "",
      "aria-hidden": "true",
      referrerpolicy: "no-referrer",
    });
    this.emberCanvas = el("canvas", { class: "ib-menu-embers", "aria-hidden": "true" });
    this.stage = el("div", { class: "ib-menu-stage" });
    this.region = el("div", { class: "ib-menu-region", role: "region" });
    this.region.append(this.backdrop, this.emberCanvas, this.stage);
    root.append(this.region);
    this.resize = this.resize.bind(this);
    window.addEventListener("resize", this.resize);
    this.resize();
    this.render();
    this.emberLoop = this.emberLoop.bind(this);
    this.rafId = requestAnimationFrame(this.emberLoop);
  }

  destroy(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener("resize", this.resize);
    this.region.replaceChildren();
  }

  refresh(): void {
    this.render();
  }

  private resize(): void {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.emberCanvas.width = Math.max(1, Math.round(window.innerWidth * dpr * 0.5));
    this.emberCanvas.height = Math.max(1, Math.round(window.innerHeight * dpr * 0.5));
  }

  private render(): void {
    const t = T();
    const s = this.state();
    const rail = this.buildRail(s);
    this.stage.replaceChildren();
    this.region.setAttribute("aria-label", t.menu.regionLabel);

    // ---- left stage ----
    const lockup = el("div", { class: "ib-menu-lockup" });
    lockup.innerHTML = titleLockupSvg();

    const modeCards = el(
      "div",
      { class: "ib-menu-modes", role: "group", "aria-label": t.menu.modes.solo.name },
      ...(["solo", "coop", "ffa"] as const).map((mode) =>
        el(
          "button",
          {
            type: "button",
            class: `ib-menu-mode${s.netMode === mode ? " ib-menu-mode-on" : ""}`,
            "aria-pressed": s.netMode === mode,
            onclick: () => this.callbacks.onSelectMode(mode),
          },
          el("span", { class: "ib-menu-mode-name" }, t.menu.modes[mode].name),
          el("span", { class: "ib-menu-mode-desc" }, t.menu.modes[mode].desc),
        ),
      ),
    );

    const difficulty = el(
      "div",
      { class: "ib-menu-setting-row", role: "group", "aria-label": t.menu.difficultyGroup },
      el("span", { class: "ib-menu-label" }, t.menu.difficultyGroup),
      el(
        "button",
        {
          type: "button",
          class: `ib-menu-diff-btn${s.difficulty === "standard" ? " ib-menu-diff-on" : ""}`,
          "aria-pressed": s.difficulty === "standard",
          onclick: () => this.callbacks.onSelectDifficulty("standard"),
        },
        t.menu.difficultyStandard,
      ),
      el(
        "button",
        {
          type: "button",
          class: `ib-menu-diff-btn${s.difficulty === "veteran" ? " ib-menu-diff-on" : ""}`,
          "aria-pressed": s.difficulty === "veteran",
          onclick: () => this.callbacks.onSelectDifficulty("veteran"),
        },
        t.menu.difficultyVeteran,
      ),
    );

    const weatherRow = el(
      "div",
      { class: "ib-menu-setting-row", role: "group", "aria-label": t.menu.gameSetup.weather },
      el("span", { class: "ib-menu-label" }, t.menu.gameSetup.weather),
      el(
        "div",
        { class: "ib-menu-segment" },
        ...(["clear", "light_rain", "dense_fog", "storm"] as const).map((w) =>
          el(
            "button",
            {
              type: "button",
              class: `ib-menu-seg-btn${s.weather === w ? " ib-menu-seg-on" : ""}`,
              "aria-pressed": s.weather === w,
              onclick: () => this.callbacks.onSetWeather(w),
            },
            t.weather[w].short,
          ),
        ),
      ),
    );

    const classRow = el(
      "div",
      { class: "ib-menu-classes", role: "group", "aria-label": t.menu.classLabel },
      el("span", { class: "ib-menu-label" }, t.menu.classLabel),
      ...TANK_CLASS_LIST.map((clsId) =>
        el(
          "button",
          {
            type: "button",
            class: `ib-menu-class${s.tankClass === clsId ? " ib-menu-class-on" : ""}`,
            "aria-pressed": s.tankClass === clsId,
            onclick: () => this.callbacks.onSelectClass(clsId),
          },
          el("span", { class: "ib-menu-class-name" }, t.classes[clsId].name),
          el("span", { class: "ib-menu-class-role" }, t.classes[clsId].role),
        ),
      ),
    );

    const setup = el(
      "section",
      { class: "ib-menu-card ib-menu-setup" },
      el("h2", { class: "ib-menu-card-title" }, t.menu.gameSetup.title),
      difficulty,
      weatherRow,
    );

    const actions: Node[] = [];
    if (s.continueSector !== null) {
      actions.push(
        el(
          "button",
          {
            type: "button",
            class: "ib-menu-continue",
            dataset: { start: "true" },
            onclick: () => this.callbacks.onContinue(),
          },
          fmt(t.menu.continueRun, t.districts[s.continueSector] ?? String(s.continueSector + 1)),
        ),
      );
    }
    actions.push(
      el(
        "button",
        {
          type: "button",
          class: "ib-menu-start",
          dataset: { start: "true" },
          onclick: () => this.callbacks.onStart(),
        },
        t.menu.start,
      ),
    );
    if (s.bestScore > 0) {
      actions.push(
        el(
          "span",
          { class: "ib-menu-best" },
          el("span", { class: "ib-menu-label" }, t.menu.best),
          el(
            "span",
            { class: "ib-menu-best-value" },
            s.bestScore.toLocaleString(s.lang === "pl" ? "pl-PL" : "en-US"),
          ),
        ),
      );
    }

    this.stage.append(
      el(
        "div",
        { class: "ib-menu-left" },
        lockup,
        el("p", { class: "ib-menu-tagline" }, t.menu.tagline),
        modeCards,
        classRow,
        setup,
        el("div", { class: "ib-menu-actions" }, ...actions),
      ),
      ...(rail ? [rail] : []),
    );
  }

  private buildRail(s: MenuState): Node | null {
    const t = T();
    const settings = el(
      "section",
      { class: "ib-menu-card" },
      el("h2", { class: "ib-menu-card-title" }, t.menu.settings.title),
      el(
        "div",
        { class: "ib-menu-setting-row" },
        el("span", { class: "ib-menu-label" }, t.menu.settings.language),
        el(
          "div",
          { class: "ib-menu-segment" },
          el(
            "button",
            {
              type: "button",
              class: `ib-menu-seg-btn${s.lang === "pl" ? " ib-menu-seg-on" : ""}`,
              "aria-pressed": s.lang === "pl",
              onclick: () => this.callbacks.onSetLang("pl"),
            },
            t.menu.settings.langPl,
          ),
          el(
            "button",
            {
              type: "button",
              class: `ib-menu-seg-btn${s.lang === "en" ? " ib-menu-seg-on" : ""}`,
              "aria-pressed": s.lang === "en",
              onclick: () => this.callbacks.onSetLang("en"),
            },
            t.menu.settings.langEn,
          ),
        ),
      ),
      el(
        "div",
        { class: "ib-menu-setting-row" },
        el("span", { class: "ib-menu-label" }, t.menu.settings.sound),
        el(
          "button",
          {
            type: "button",
            class: `ib-menu-sound${s.muted ? " ib-menu-sound-off" : ""}`,
            "aria-pressed": !s.muted,
            onclick: () => this.callbacks.onToggleMute(),
          },
          s.muted ? t.menu.settings.soundOff : t.menu.settings.soundOn,
        ),
      ),
      el("div", { class: "ib-menu-setting-row ib-menu-controls" },
        el("span", { class: "ib-menu-label" }, t.menu.settings.controls),
        el("p", { class: "ib-menu-controls-text" }, t.menu.controlsHint),
      ),
    );

    if (!s.inChamber || s.netMode === "solo") return settings;

    const match = el(
      "section",
      { class: "ib-menu-card" },
      el("h2", { class: "ib-menu-card-title" }, t.menu.match.title),
      s.netMode === "ffa"
        ? el(
            "div",
            { class: "ib-menu-setting-row" },
            el("span", { class: "ib-menu-label" }, t.menu.match.factionPick),
            el(
              "div",
              { class: "ib-menu-factions" },
              ...ALL_FACTIONS.map((f) =>
                el(
                  "button",
                  {
                    type: "button",
                    class: `ib-menu-faction${s.faction === f ? " ib-menu-faction-on" : ""}`,
                    style: { borderColor: FACTION_META[f].color },
                    "aria-pressed": s.faction === f,
                    onclick: () => this.callbacks.onSetFaction(s.faction === f ? null : f),
                  },
                  t.factions[f],
                ),
              ),
            ),
          )
        : null,
      el(
        "div",
        { class: "ib-menu-roster" },
        el("span", { class: "ib-menu-label" }, t.menu.match.roster),
        ...s.roster.map((player) =>
          el(
            "div",
            { class: "ib-menu-roster-row" },
            el(
              "span",
              { class: "ib-menu-roster-name" },
              player.peerId.slice(0, 12),
              ...(player.peerId === s.selfId
                ? [el("em", { class: "ib-menu-you" }, ` (${t.menu.match.you})`)]
                : []),
            ),
            el(
              "span",
              {
                class: "ib-menu-roster-faction",
                style: {
                  color: player.faction ? FACTION_META[player.faction].color : "#64748b",
                },
              },
              player.faction ? t.factions[player.faction] : "—",
            ),
            el(
              "span",
              { class: player.ready ? "ib-menu-roster-ready" : "ib-menu-roster-waiting" },
              player.ready ? t.menu.match.ready : t.menu.match.notReady,
            ),
          ),
        ),
      ),
      el(
        "div",
        { class: "ib-menu-match-actions" },
        el(
          "button",
          {
            type: "button",
            class: `ib-menu-ready${s.ready ? " ib-menu-ready-on" : ""}`,
            "aria-pressed": s.ready,
            onclick: () => this.callbacks.onToggleReady(),
          },
          s.ready ? t.menu.match.ready : t.menu.match.notReady,
        ),
        ...(s.isHost
          ? [
              el(
                "button",
                {
                  type: "button",
                  class: "ib-menu-host-start",
                  disabled: s.canStart ? null : true,
                  title: s.canStart ? "" : t.menu.match.startDisabled,
                  onclick: () => this.callbacks.onHostStart(),
                },
                t.menu.match.start,
              ),
            ]
          : []),
      ),
    );

    return el("div", { class: "ib-menu-rail" }, settings, match);
  }

  private emberLoop(now: number): void {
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
    for (const e of this.embers) {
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
        e.size === 4
          ? `rgba(251, 191, 36, ${alpha.toFixed(2)})`
          : `rgba(249, 115, 22, ${alpha.toFixed(2)})`;
      ctx.fillRect(Math.round(e.x), Math.round(e.y), e.size, e.size);
    }
    this.rafId = requestAnimationFrame(this.emberLoop);
  }

  private readonly embers = Array.from({ length: 24 }, (_, i) => ({
    x: (i * 97) % 1000,
    y: (i * 53) % 600,
    vx: -5 - (i % 6) * 2,
    vy: -11 - (i % 5) * 4,
    size: i % 3 === 0 ? 4 : 3,
    phase: i * 0.7,
  }));
}
