/**
 * The top status bar: a wooden plaque with the world's living statistics, the
 * speed cluster, the weather chip and the interface buttons. Values refresh
 * from the throttled HUD snapshot; labels follow the language.
 */

import type { HudSnapshot } from "../game/types.ts";
import { el, iconNode, iconSvg } from "./dom.ts";
import { onLangChange, t } from "./i18n.ts";

export interface HudState {
  speed: number;
  showBorders: boolean;
  showClouds: boolean;
  showEmotes: boolean;
  muted: boolean;
}

export interface HudHandlers {
  onSpeed(speed: number): void;
  onToggleBorders(): void;
  onToggleClouds(): void;
  onToggleEmotes(): void;
  onToggleMute(): void;
  onCycleWeather(): void;
  onOpenDiplomacy(): void;
  onOpenTech(): void;
  onOpenWorldGen(): void;
  onOpenPause(): void;
}

const SPEEDS = [0, 1, 2, 5];

interface StatRef {
  key: string;
  value: HTMLElement;
}

export class TopHud {
  readonly root: HTMLElement;
  private hud: HudSnapshot | null = null;
  private state: HudState = {
    speed: 1,
    showBorders: true,
    showClouds: true,
    showEmotes: true,
    muted: false,
  };
  private stats: StatRef[] = [];
  private labelNodes: Array<{ node: HTMLElement; key: string }> = [];
  private speedButtons: HTMLElement[] = [];
  private toggleButtons: Record<string, HTMLElement> = {};
  private weatherIcon: HTMLElement;
  private weatherLabel: HTMLElement;
  private weatherSub: HTMLElement;
  private weatherButton: HTMLElement;
  private eventRow: HTMLElement;
  private eventYear: HTMLElement;
  private eventText: HTMLElement;

  private readonly handlers: HudHandlers;

  constructor(handlers: HudHandlers) {
    this.handlers = handlers;
    const plaque = el("div", { class: "pd-wood-panel pd-hud-plaque" });
    const stat = (key: string): HTMLElement => {
      const column = el("div", { class: "pd-stat" });
      const label = el("span", { class: "pd-stat-label" }, t(key));
      this.labelNodes.push({ node: label, key });
      const value = el("span", { class: "pd-stat-value" }, "–");
      column.append(label, value);
      this.stats.push({ key, value });
      return column;
    };
    plaque.append(
      stat("hud.year"),
      stat("hud.month"),
      stat("hud.population"),
      stat("hud.kingdoms"),
      stat("hud.creatures"),
      stat("hud.buildings"),
      stat("hud.deaths"),
      stat("hud.explosions"),
    );

    const speedBox = el("div", { class: "pd-wood-panel pd-hud-speed", role: "group" });
    for (const speed of SPEEDS) {
      const button = el(
        "button",
        {
          type: "button",
          class: "pd-wood-btn pd-speed-button",
          title: speed === 0 ? t("speed.pause") : t("speed.value", { value: speed }),
          "aria-label": speed === 0 ? t("speed.pause") : t("speed.value", { value: speed }),
          onclick: () => this.handlers.onSpeed(speed),
        },
        speed === 0 ? "❚❚" : `${speed}×`,
      );
      this.speedButtons.push(button);
      speedBox.append(button);
    }

    this.eventRow = el("div", { class: "pd-hud-event", hidden: true });
    this.eventYear = el("span", { class: "pd-hud-event-year" });
    this.eventText = el("span", { class: "pd-hud-event-text" });
    this.eventRow.append(this.eventYear, this.eventText);

    const left = el(
      "div",
      { class: "pd-hud-left" },
      el("div", { class: "pd-hud-row" }, plaque, speedBox),
      this.eventRow,
    );

    this.weatherButton = el("button", {
      type: "button",
      class: "pd-wood-btn pd-weather-chip",
      title: t("hud.weather"),
      onclick: () => this.handlers.onCycleWeather(),
    });
    this.weatherIcon = el("span", { class: "pd-icon" });
    const weatherText = el("span", { class: "pd-weather-text" });
    this.weatherLabel = el("span", { class: "pd-weather-label" }, t("weather.clear"));
    this.weatherSub = el("span", { class: "pd-weather-sub" });
    weatherText.append(this.weatherLabel, this.weatherSub);
    this.weatherButton.append(this.weatherIcon, weatherText);

    const toggle = (key: string, icon: string, handler: () => void): HTMLElement => {
      const button = el("button", {
        type: "button",
        class: "pd-wood-btn pd-icon-button",
        title: t(key),
        "aria-label": t(key),
        "aria-pressed": "true",
        onclick: handler,
      });
      button.append(iconNode(icon, 18));
      this.toggleButtons[key] = button;
      this.labelNodes.push({ node: button, key });
      return button;
    };
    const toggles = el(
      "div",
      { class: "pd-hud-toggles" },
      toggle("toggle.borders", "ui_border", () => this.handlers.onToggleBorders()),
      toggle("toggle.clouds", "rain_cloud", () => this.handlers.onToggleClouds()),
      toggle("toggle.emotes", "inspect", () => this.handlers.onToggleEmotes()),
      toggle("toggle.mute", "ui_sound", () => this.handlers.onToggleMute()),
    );

    const textButton = (key: string, handler: () => void): HTMLElement => {
      const button = el("button", {
        type: "button",
        class: "pd-wood-btn pd-text-button",
        onclick: handler,
      });
      button.append(document.createTextNode(t(key)));
      this.labelNodes.push({ node: button, key });
      return button;
    };

    const right = el(
      "div",
      { class: "pd-hud-right" },
      this.weatherButton,
      toggles,
      textButton("hud.diplomacy", () => this.handlers.onOpenDiplomacy()),
      textButton("hud.tech", () => this.handlers.onOpenTech()),
      textButton("hud.newWorld", () => this.handlers.onOpenWorldGen()),
      textButton("hud.menu", () => this.handlers.onOpenPause()),
    );

    this.root = el("div", { class: "pd-hud" }, left, right);
    this.applyState();
    onLangChange(() => {
      for (const { node, key } of this.labelNodes) {
        if (node instanceof HTMLButtonElement && node.classList.contains("pd-text-button")) {
          node.textContent = t(key);
        } else if (node.classList.contains("pd-stat-label")) {
          node.textContent = t(key);
        } else if (node.classList.contains("pd-wood-btn")) {
          node.title = t(key);
          node.setAttribute("aria-label", t(key));
        }
      }
      this.weatherLabel.textContent = this.hud
        ? t(`weather.${this.hud.weather.state}`)
        : t("weather.clear");
      this.renderValues();
    });
  }

  update(hud: HudSnapshot, state: HudState): void {
    this.hud = hud;
    this.state = state;
    this.applyState();
    this.renderValues();
  }

  private renderValues(): void {
    const hud = this.hud;
    if (!hud) return;
    for (const stat of this.stats) {
      let value: number;
      switch (stat.key) {
        case "hud.year": value = hud.year; break;
        case "hud.month": value = hud.month; break;
        case "hud.population": value = hud.population; break;
        case "hud.kingdoms": value = hud.kingdomCount; break;
        case "hud.creatures": value = hud.creatureCount; break;
        case "hud.buildings": value = hud.buildingCount; break;
        case "hud.deaths": value = hud.totalDeaths; break;
        default: value = hud.totalExplosions; break;
      }
      const text = String(value);
      if (stat.value.textContent !== text) stat.value.textContent = text;
    }
    this.weatherLabel.textContent = t(`weather.${hud.weather.state}`);
    this.weatherIcon.innerHTML = iconSvg(weatherIconFor(hud.weather.state), 18);
    this.weatherSub.textContent = `${t("weather.crop")} ${hud.weather.cropGrowthPct}% · ${t("weather.sea")} ${hud.weather.seaTravelPct}%`;
    this.weatherButton.title = `${t(`weather.${hud.weather.state}.desc`)} [G]`;
    const event = hud.latestEvent;
    this.eventRow.hidden = !event;
    if (event) {
      this.eventYear.textContent = `${t("hud.eventYear")} ${event.year}`;
      this.eventText.textContent = event.text;
    }
  }

  private applyState(): void {
    for (let i = 0; i < SPEEDS.length; i++) {
      this.speedButtons[i].dataset.active = String(this.state.speed === SPEEDS[i]);
    }
    const map: Record<string, boolean> = {
      "toggle.borders": this.state.showBorders,
      "toggle.clouds": this.state.showClouds,
      "toggle.emotes": this.state.showEmotes,
    };
    for (const [key, on] of Object.entries(map)) {
      const button = this.toggleButtons[key];
      button.dataset.active = String(on);
      button.setAttribute("aria-pressed", String(on));
    }
    const mute = this.toggleButtons["toggle.mute"];
    if (mute) {
      mute.dataset.active = String(!this.state.muted);
      const label = this.state.muted ? t("toggle.unmute") : t("toggle.mute");
      mute.title = label;
      mute.setAttribute("aria-label", label);
    }
  }
}
function weatherIconFor(state: string): string {
  return state === "rainy" ? "rain_cloud" : state === "stormy" ? "lightning" : "ui_sun";
}
