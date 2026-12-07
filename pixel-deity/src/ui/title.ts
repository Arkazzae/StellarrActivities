/**
 * The title screen: a wooden crest over the live world and the way in. A
 * restored world can be continued; a new one is built in the world creator or
 * started straight from the classic template. The renderer keeps the world
 * drawing behind this overlay, so the island drifts in beneath the title.
 */

import { el } from "./dom.ts";
import { getLang, onLangChange, setLang, t } from "./i18n.ts";

export interface TitleActions {
  onContinue: () => void;
  onCreate: () => void;
  onQuickStart: () => void;
}

export class TitleScreen {
  readonly root: HTMLElement;
  private readonly subtitle: HTMLElement;
  private readonly continueButton: HTMLButtonElement;
  private readonly continueName: HTMLElement;
  private readonly continueMeta: HTMLElement;
  private readonly createButton: HTMLButtonElement;
  private readonly quickButton: HTMLButtonElement;
  private readonly langButton: HTMLButtonElement;
  private resumeInfo: { year: number; kingdoms: number } | null = null;

  constructor(actions: TitleActions) {
    this.subtitle = el("span", { class: "pd-title-subtitle" });
    this.continueName = el("span", { class: "pd-title-continue-name" });
    this.continueMeta = el("span", { class: "pd-title-continue-meta" });
    this.continueButton = el(
      "button",
      { type: "button", class: "pd-cta-gold pd-title-action pd-title-continue", hidden: true, onclick: () => actions.onContinue() },
      this.continueName,
      this.continueMeta,
    );
    this.createButton = el("button", {
      type: "button",
      class: "pd-cta-gold pd-title-action",
      onclick: () => actions.onCreate(),
    });
    this.quickButton = el("button", {
      type: "button",
      class: "pd-wood-btn pd-title-action pd-title-secondary",
      onclick: () => actions.onQuickStart(),
    });
    this.langButton = el("button", {
      type: "button",
      class: "pd-wood-btn pd-title-lang",
      onclick: () => setLang(getLang() === "pl" ? "en" : "pl"),
    });

    this.root = el(
      "div",
      { class: "pd-title" },
      el("div", { class: "pd-title-scrim" }),
      el(
        "main",
        { class: "pd-title-column" },
        crest(),
        this.subtitle,
        el("div", { class: "pd-title-actions" }, this.continueButton, this.createButton, this.quickButton),
        this.langButton,
      ),
    );
    this.renderLabels();
    onLangChange(() => this.renderLabels());
  }

  /** Offer to continue a restored world, or hide the option with null. */
  setResume(info: { year: number; kingdoms: number } | null): void {
    this.resumeInfo = info;
    this.continueButton.hidden = info === null;
    // With a world to continue, creating a new one steps back to a wooden button.
    this.createButton.className = info
      ? "pd-wood-btn pd-title-action pd-title-secondary"
      : "pd-cta-gold pd-title-action";
    this.renderLabels();
  }

  private renderLabels(): void {
    this.subtitle.textContent = t("app.subtitle");
    this.continueName.textContent = t("app.continue");
    this.continueMeta.textContent = this.resumeInfo
      ? t("app.continueMeta", { year: this.resumeInfo.year, kingdoms: this.resumeInfo.kingdoms })
      : "";
    this.createButton.textContent = t("app.start");
    this.quickButton.textContent = t("app.quick");
    this.langButton.textContent = getLang() === "pl" ? "English" : "Polski";
    this.langButton.lang = getLang() === "pl" ? "en" : "pl";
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