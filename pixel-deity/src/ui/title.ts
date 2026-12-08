/**
 * The title screen over the current world, which stays frozen behind it: the
 * pixel wordmark, continue (with a line about the saved world), the world
 * creator, a quick start on the classic world (a second click to confirm when
 * there is a world to lose), the controls and the language switch.
 */

import { el, iconNode } from "./dom.ts";
import { formatNumber, getLang, onLangChange, setLang, t } from "./i18n.ts";

/** What the continue button says about the world it resumes. */
export interface TitleSummary {
  year: number;
  population: number;
  kingdoms: number;
}

export interface TitleActions {
  onContinue: () => void;
  onCreate: () => void;
  onQuickStart: () => void;
}

export class TitleScreen {
  readonly root: HTMLElement;
  private readonly actions: TitleActions;
  private readonly subtitle: HTMLElement;
  private readonly continueButton: HTMLButtonElement;
  private readonly continueLabel: HTMLElement;
  private readonly continueSummary: HTMLElement;
  private readonly createButton: HTMLButtonElement;
  private readonly quickButton: HTMLButtonElement;
  private readonly hints: HTMLElement;
  private readonly langGroup: HTMLElement;
  private readonly langButtons: HTMLButtonElement[] = [];
  private resumable = false;
  private summary: TitleSummary | null = null;
  /** With a world to lose, the quick start takes a second click. */
  private confirming = false;

  constructor(actions: TitleActions) {
    this.actions = actions;

    this.subtitle = el("p", { class: "pd-title-subtitle" });
    this.continueLabel = el("span", { class: "pd-title-continue-label" });
    this.continueSummary = el("span", { class: "pd-title-continue-summary pd-num" });
    this.continueButton = el(
      "button",
      { type: "button", class: "pd-cta-gold pd-px pd-title-start pd-title-continue", hidden: true, onclick: () => actions.onContinue() },
      this.continueLabel,
      this.continueSummary,
    );
    this.createButton = el("button", { type: "button", class: "pd-px pd-title-start", onclick: () => actions.onCreate() });
    this.quickButton = el("button", { type: "button", class: "pd-btn pd-px pd-title-start pd-title-quick", onclick: () => this.quickStart() });

    this.hints = el("p", { class: "pd-panel pd-px pd-title-hints" });
    this.langGroup = el("div", { class: "pd-title-lang", role: "group" });
    for (const lang of ["pl", "en"] as const) {
      const button = el(
        "button",
        { type: "button", class: "pd-btn pd-px pd-lang-button", onclick: () => setLang(lang) },
        lang.toUpperCase(),
      );
      button.dataset.lang = lang;
      this.langButtons.push(button);
      this.langGroup.append(button);
    }

    this.root = el(
      "div",
      { class: "pd-title" },
      el("div", { class: "pd-title-scrim" }),
      el(
        "main",
        { class: "pd-title-column" },
        logo(),
        this.subtitle,
        el("div", { class: "pd-title-actions" }, this.continueButton, this.createButton, this.quickButton),
      ),
      this.hints,
      this.langGroup,
    );
    this.renderLabels();
    onLangChange(() => this.renderLabels());
  }

  /** Show the title; `summary` describes the world continue would resume. */
  show(resumable: boolean, summary: TitleSummary | null = null): void {
    this.resumable = resumable;
    this.summary = summary;
    this.confirming = false;
    this.root.hidden = false;
    this.renderLabels();
  }

  /** Enter on the title: continue when there is a world, else open the creator. */
  primary(): void {
    if (this.resumable) this.actions.onContinue();
    else this.actions.onCreate();
  }

  private quickStart(): void {
    if (this.resumable && !this.confirming) {
      this.confirming = true;
      this.renderLabels();
      return;
    }
    this.confirming = false;
    this.actions.onQuickStart();
  }

  private renderLabels(): void {
    this.subtitle.textContent = t("app.subtitle");
    this.hints.textContent = t("app.hints");

    this.continueButton.hidden = !this.resumable;
    this.continueLabel.textContent = t("app.continue");
    this.continueSummary.hidden = !this.summary;
    if (this.summary) {
      this.continueSummary.textContent = t("app.continueSummary", {
        year: formatNumber(this.summary.year),
        population: formatNumber(this.summary.population),
        kingdoms: formatNumber(this.summary.kingdoms),
      });
    }
    // Without a world to resume, creating one is the main action.
    this.createButton.className = `pd-px pd-title-start ${this.resumable ? "pd-btn pd-title-new" : "pd-cta-gold pd-title-create"}`;
    this.createButton.textContent = t(this.resumable ? "app.newWorld" : "app.start");
    this.quickButton.textContent = this.confirming ? t("app.confirmNew") : t("app.quick");
    this.quickButton.dataset.confirm = String(this.confirming);

    this.langGroup.setAttribute("aria-label", t("pause.lang"));
    for (const button of this.langButtons) {
      const on = button.dataset.lang === getLang();
      button.dataset.active = String(on);
      button.setAttribute("aria-pressed", String(on));
    }
  }
}

/** The wordmark: chunky gold letters, the I of DEITY crowned by a watching eye. */
function logo(): HTMLElement {
  const eye = iconNode("ui_eye", 48, "pd-logo-eye");
  return el(
    "h1",
    { class: "pd-logo", "aria-label": "Pixel Deity" },
    el("span", { "aria-hidden": "true" }, "PIXEL DE"),
    el("span", { class: "pd-logo-i", "aria-hidden": "true" }, eye, "I"),
    el("span", { "aria-hidden": "true" }, "TY"),
  );
}
