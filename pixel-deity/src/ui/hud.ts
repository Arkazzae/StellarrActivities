/**
 * The top of the play screen: the year, people and kingdoms with the time
 * speeds on the left, the latest chronicle line beside them, the row of icon
 * buttons on the right (diplomacy, technology, weather, view toggles, sound,
 * menu) and the map zoom control above the bottom-right corner. Values
 * refresh from the throttled HUD snapshot; labels follow the language.
 */

import type { HudSnapshot, WorldEventLog } from "../game/types.ts";
import { el, iconNode } from "./dom.ts";
import { eventText, formatNumber, onLangChange, t } from "./i18n.ts";

export interface HudState {
  speed: number;
  showBorders: boolean;
  showClouds: boolean;
  showEmotes: boolean;
  muted: boolean;
  /** Zoom relative to the whole-world view, e.g. "1.0×". */
  zoomLabel: string;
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
  onOpenPause(): void;
  onZoom(direction: 1 | -1): void;
  /** Take the camera to where an event happened. */
  onShowEvent(event: WorldEventLog): void;
}

/** Real milliseconds a line stays up before a lesser one may take its place. */
const HOLD_MS = 5200;

const SPEEDS = [0, 1, 2, 5];

type StatKey = "hud.year" | "hud.population" | "hud.kingdoms";
const STATS: StatKey[] = ["hud.year", "hud.population", "hud.kingdoms"];

/** A corner button: its icon, its label key and, for toggles, its state. */
interface CornerButton {
  node: HTMLButtonElement;
  key: string;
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
    zoomLabel: "1.0×",
  };
  private readonly statLabels = new Map<StatKey, HTMLElement>();
  private readonly statValues = new Map<StatKey, HTMLElement>();
  private readonly speedGroup: HTMLElement;
  private readonly speedButtons: HTMLButtonElement[] = [];
  private readonly corner = new Map<string, CornerButton>();
  private readonly omen: HTMLElement;
  private readonly omenIcon: HTMLElement;
  private readonly omenName: HTMLElement;
  private readonly ticker: HTMLButtonElement;
  private shown: WorldEventLog | null = null;
  private shownAt = 0;
  private readonly tickerYear: HTMLElement;
  private readonly tickerText: HTMLElement;
  private readonly zoom: HTMLElement;
  private readonly zoomValue: HTMLElement;
  private readonly zoomOut: HTMLButtonElement;
  private readonly zoomIn: HTMLButtonElement;
  private readonly handlers: HudHandlers;

  constructor(handlers: HudHandlers) {
    this.handlers = handlers;

    const stats = el("div", { class: "pd-panel pd-px pd-hud-stats" });
    for (const key of STATS) {
      const label = el("span", { class: "pd-stat-label" }, t(key));
      const value = el("span", { class: "pd-stat-value pd-num" }, "–");
      this.statLabels.set(key, label);
      this.statValues.set(key, value);
      stats.append(el("div", { class: "pd-stat" }, label, value));
    }
    this.speedGroup = el("div", { class: "pd-hud-speed", role: "group", "aria-label": t("hud.speedGroup") });
    for (const speed of SPEEDS) {
      const button = el(
        "button",
        { type: "button", class: "pd-well-btn pd-speed-button", onclick: () => this.handlers.onSpeed(speed) },
        speed === 0 ? iconNode("ui_pause", 32) : `${speed}×`,
      );
      this.speedButtons.push(button);
      this.speedGroup.append(button);
    }
    stats.append(el("span", { class: "pd-divider", "aria-hidden": "true" }), this.speedGroup);

    this.tickerYear = el("span", { class: "pd-hud-ticker-year" });
    this.tickerText = el("span", { class: "pd-hud-ticker-text" });
    this.ticker = el(
      "button",
      { type: "button", class: "pd-panel pd-px pd-hud-ticker", hidden: true, onclick: () => this.shown && this.handlers.onShowEvent(this.shown) },
      this.tickerYear, this.tickerText,
    );
    this.omenIcon = el("span", { class: "pd-hud-omen-icon", "aria-hidden": "true" });
    this.omenName = el("span", { class: "pd-hud-omen-name" });
    this.omen = el("div", { class: "pd-panel pd-px pd-hud-omen", hidden: true }, this.omenIcon, this.omenName);

    const cornerRow = el("div", { class: "pd-hud-corner" });
    const add = (id: string, icon: string, key: string, onclick: () => void): void => {
      const node = el("button", { type: "button", class: "pd-btn pd-px pd-icon-button", onclick }, iconNode(icon, 32));
      this.corner.set(id, { node, key });
      cornerRow.append(node);
    };
    add("diplomacy", "ui_crown", "hud.diplomacy", () => this.handlers.onOpenDiplomacy());
    add("tech", "ui_flask", "hud.techKey", () => this.handlers.onOpenTech());
    add("weather", "ui_sun", "hud.weather", () => this.handlers.onCycleWeather());
    add("borders", "ui_border", "toggle.bordersKey", () => this.handlers.onToggleBorders());
    add("clouds", "ui_clouds", "toggle.clouds", () => this.handlers.onToggleClouds());
    add("emotes", "ui_emotes", "toggle.emotes", () => this.handlers.onToggleEmotes());
    add("sound", "ui_sound", "toggle.mute", () => this.handlers.onToggleMute());
    add("menu", "ui_menu", "hud.menuKey", () => this.handlers.onOpenPause());

    this.zoomOut = el("button", { type: "button", class: "pd-well-btn pd-zoom-button", onclick: () => this.handlers.onZoom(-1) }, "−");
    this.zoomIn = el("button", { type: "button", class: "pd-well-btn pd-zoom-button", onclick: () => this.handlers.onZoom(1) }, "+");
    this.zoomValue = el("span", { class: "pd-zoom-value pd-num" });
    this.zoom = el("div", { class: "pd-panel pd-px pd-zoom", role: "group" }, this.zoomOut, this.zoomValue, this.zoomIn);

    this.root = el(
      "div",
      { class: "pd-hud-layer" },
      el("div", { class: "pd-hud" }, stats, el("div", { class: "pd-hud-news" }, this.omen, this.ticker), cornerRow),
      this.zoom,
    );
    this.relabel();
    this.applyState();
    onLangChange(() => {
      this.relabel();
      this.applyState();
      this.renderValues();
    });
  }

  update(hud: HudSnapshot, state: HudState): void {
    this.hud = hud;
    this.state = state;
    this.applyState();
    this.renderValues();
  }

  private relabel(): void {
    for (const [key, label] of this.statLabels) label.textContent = t(key);
    this.speedGroup.setAttribute("aria-label", t("hud.speedGroup"));
    SPEEDS.forEach((speed, i) => {
      const label = speed === 0 ? t("speed.pauseKey") : t("speed.value", { value: speed });
      this.speedButtons[i].title = label;
      this.speedButtons[i].setAttribute("aria-label", label);
    });
    for (const { node, key } of this.corner.values()) {
      node.title = t(key);
      node.setAttribute("aria-label", t(key));
    }
    this.zoom.setAttribute("aria-label", t("hud.zoom"));
    this.zoomOut.setAttribute("aria-label", t("hud.zoomOut"));
    this.zoomOut.title = t("hud.zoomOut");
    this.zoomIn.setAttribute("aria-label", t("hud.zoomIn"));
    this.zoomIn.title = t("hud.zoomIn");
  }

  private renderValues(): void {
    const hud = this.hud;
    if (!hud) return;
    const values: Record<StatKey, number> = {
      "hud.year": hud.year,
      "hud.population": hud.population,
      "hud.kingdoms": hud.kingdomCount,
    };
    for (const [key, node] of this.statValues) {
      const text = formatNumber(values[key]);
      if (node.textContent !== text) node.textContent = text;
    }

    const weather = this.corner.get("weather")!.node;
    const icon = weatherIconFor(hud.weather);
    if (weather.dataset.icon !== icon) {
      weather.dataset.icon = icon;
      weather.replaceChildren(iconNode(icon, 32));
    }
    const weatherLabel = t("hud.weatherDetail", { state: t(`weather.${hud.weather}`), crop: hud.crops, sea: hud.sea });
    weather.title = `${weatherLabel}\n${t(`weather.${hud.weather}.desc`)}`;
    weather.setAttribute("aria-label", weatherLabel);

    this.omen.hidden = hud.omen === null;
    if (hud.omen !== null) {
      if (this.omenIcon.dataset.omen !== hud.omen) {
        this.omenIcon.dataset.omen = hud.omen;
        this.omenIcon.replaceChildren(iconNode(`omen_${hud.omen}`, 32));
      }
      this.omenName.textContent = t(`omen.${hud.omen}`);
      this.omen.title = `${t(`omen.${hud.omen}`)}: ${t(`omen.${hud.omen}.desc`)}`;
    }
    this.renderTicker(hud.latestEvent);
  }

  /** Weighty news stays long enough to read; only something as weighty cuts it short. */
  private renderTicker(latest: WorldEventLog | null): void {
    const now = performance.now();
    if (latest === null) this.shown = null;
    else if (latest.id !== this.shown?.id) {
      const settled = this.shown === null || now - this.shownAt > HOLD_MS || latest.weight > this.shown.weight;
      if (settled || latest.id < this.shown!.id) {
        this.shown = latest;
        this.shownAt = now;
      }
    }
    const event = this.shown;
    this.ticker.hidden = event === null;
    if (event === null) return;
    const text = eventText(event);
    const year = `${t("hud.eventYear")} ${event.year}`;
    if (this.tickerYear.textContent !== year) this.tickerYear.textContent = year;
    if (this.tickerText.textContent !== text) this.tickerText.textContent = text;
    const placed = event.x >= 0;
    this.ticker.disabled = !placed;
    this.ticker.dataset.kind = event.kind;
    this.ticker.title = placed ? `${text}\n${t("hud.showEvent")}` : text;
  }

  private applyState(): void {
    SPEEDS.forEach((speed, i) => {
      const on = this.state.speed === speed;
      this.speedButtons[i].dataset.active = String(on);
      this.speedButtons[i].setAttribute("aria-pressed", String(on));
    });
    const toggles: Record<string, boolean> = {
      borders: this.state.showBorders,
      clouds: this.state.showClouds,
      emotes: this.state.showEmotes,
      sound: !this.state.muted,
    };
    for (const [id, on] of Object.entries(toggles)) {
      const node = this.corner.get(id)!.node;
      node.dataset.active = String(on);
      node.setAttribute("aria-pressed", String(on));
    }
    const sound = this.corner.get("sound")!;
    sound.key = this.state.muted ? "toggle.unmute" : "toggle.mute";
    sound.node.title = t(sound.key);
    sound.node.setAttribute("aria-label", t(sound.key));
    const soundIcon = this.state.muted ? "ui_sound_off" : "ui_sound";
    if (sound.node.dataset.icon !== soundIcon) {
      sound.node.dataset.icon = soundIcon;
      sound.node.replaceChildren(iconNode(soundIcon, 32));
    }
    if (this.zoomValue.textContent !== this.state.zoomLabel) this.zoomValue.textContent = this.state.zoomLabel;
  }
}

function weatherIconFor(state: string): string {
  return state === "rainy" ? "rain_cloud" : state === "stormy" ? "lightning" : "ui_sun";
}
