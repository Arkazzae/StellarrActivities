/**
 * The title screen: a wooden crest over the live world, the world-shape
 * selector and the create-world button. The renderer keeps the simulation
 * running behind this overlay, so the island drifts in beneath the title.
 */

import type { WorldPreset } from "../game/types.ts";
import { el } from "./dom.ts";
import { onLangChange, t } from "./i18n.ts";

const PRESETS: WorldPreset[] = ["random", "archipelago", "continent", "ring"];

export class TitleScreen {
  readonly root: HTMLElement;
  private readonly subtitle: HTMLElement;
  private readonly presetButtons: HTMLElement[] = [];
  private readonly startButton: HTMLElement;
  private preset: WorldPreset = "random";

  private readonly onSelectPreset: (preset: WorldPreset) => void;
  private readonly onStart: () => void;

  constructor(
    onSelectPreset: (preset: WorldPreset) => void,
    onStart: () => void,
  ) {
    this.onSelectPreset = onSelectPreset;
    this.onStart = onStart;
    this.subtitle = el("span", { class: "pd-title-subtitle" }, t("app.subtitle"));
    const presetRow = el("div", { class: "pd-title-presets", role: "group" });
    for (const preset of PRESETS) {
      const button = el(
        "button",
        {
          type: "button",
          class: "pd-wood-btn pd-preset-button",
          dataset: { active: String(preset === this.preset) },
          "aria-pressed": String(preset === this.preset),
          onclick: () => {
            this.preset = preset;
            this.renderPresets();
            this.onSelectPreset(preset);
          },
        },
      );
      this.presetButtons.push(button);
      presetRow.append(button);
    }
    this.startButton = el(
      "button",
      { type: "button", class: "pd-cta-gold pd-title-start", onclick: () => this.onStart() },
    );

    this.root = el(
      "div",
      { class: "pd-title" },
      el("div", { class: "pd-title-scrim" }),
      el("main", { class: "pd-title-column" }, crest(), this.subtitle, presetRow, this.startButton),
    );
    this.renderPresets();
    this.renderLabels();
    onLangChange(() => this.renderLabels());
  }

  private renderPresets(): void {
    PRESETS.forEach((preset, i) => {
      const button = this.presetButtons[i];
      button.dataset.active = String(preset === this.preset);
      button.setAttribute("aria-pressed", String(preset === this.preset));
      button.textContent = t(`preset.${preset}`);
    });
  }

  private renderLabels(): void {
    this.subtitle.textContent = t("app.subtitle");
    this.startButton.textContent = t("app.start");
    this.renderPresets();
  }
}

/** The wooden plaque crest with the game name, redrawn for Pixel Deity. */
function crest(): HTMLElement {
  const holder = document.createElement("div");
  holder.className = "pd-title-crest";
  holder.innerHTML =
    `<svg viewBox="0 0 420 138" role="img" aria-label="Pixel Deity">` +
    `<rect x="6" y="18" width="408" height="106" rx="6" fill="#4b2d1b" stroke="#1b0f08" stroke-width="6"/>` +
    `<rect x="14" y="26" width="392" height="90" rx="3" fill="#382113" stroke="#6c4529" stroke-width="3"/>` +
    `<rect x="20" y="32" width="8" height="8" fill="#cbd5e1" stroke="#1b0f08" stroke-width="2"/>` +
    `<rect x="392" y="32" width="8" height="8" fill="#cbd5e1" stroke="#1b0f08" stroke-width="2"/>` +
    `<rect x="20" y="102" width="8" height="8" fill="#cbd5e1" stroke="#1b0f08" stroke-width="2"/>` +
    `<rect x="392" y="102" width="8" height="8" fill="#cbd5e1" stroke="#1b0f08" stroke-width="2"/>` +
    `<path d="M178 24L185 6L198 16L210 3L222 16L235 6L242 24Z" fill="#facc15" stroke="#1b0f08" stroke-width="4" stroke-linejoin="round"/>` +
    `<rect x="184" y="21" width="52" height="6" fill="#d97706" stroke="#1b0f08" stroke-width="2"/>` +
    `<text x="210" y="78" text-anchor="middle" fill="#ffe47a" stroke="#1b0f08" stroke-width="7" paint-order="stroke fill" font-family="Pixelify Sans, sans-serif" font-weight="700" font-size="46" letter-spacing="2">PIXEL DEITY</text>` +
    `</svg>`;
  return holder;
}