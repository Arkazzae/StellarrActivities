/**
 * The modal dialogs: world generation, the pause menu, the inspector, kingdom
 * technology and diplomacy. Each dialog is a wooden panel over a dimmed
 * overlay; the shell handles open/close, language relabeling and backdrop
 * clicks, the subclasses rebuild their body from live world state.
 */

import { createHudSnapshot } from "../game/simulation.ts";
import { declareWar, formOrJoinAlliance, leaveAlliance, makePeaceBetween, triggerCityRebellion } from "../game/diplomacy.ts";
import { TECH_TREE } from "../game/tech.ts";
import type { Building, Kingdom, Unit, WorldPreset, WorldState } from "../game/types.ts";
import { createRng } from "../game/worldGen.ts";
import { clearChildren, el } from "./dom.ts";
import { branchAccent, branchLabel, epochString, getLang, onLangChange, setLang, t, techString } from "./i18n.ts";

const PRESETS: WorldPreset[] = ["random", "archipelago", "continent", "ring"];

class Shell {
  readonly root: HTMLElement;
  private readonly body: HTMLElement;
  private readonly titleNode: HTMLElement;
  private readonly closeNode: HTMLElement;

  constructor(titleKey: string, onClose: () => void) {
    this.titleNode = el("h2", { class: "pd-modal-title" }, t(titleKey));
    this.closeNode = el(
      "button",
      { type: "button", class: "pd-wood-btn pd-modal-close", "aria-label": t("inspector.close"), onclick: () => onClose() },
      "✕",
    );
    this.body = el("div", { class: "pd-modal-body" });
    this.root = el(
      "div",
      { class: "pd-modal-overlay", hidden: true },
      el("div", { class: "pd-wood-panel pd-modal" }, el("header", { class: "pd-modal-header" }, this.titleNode, this.closeNode), this.body),
    );
    this.root.addEventListener("mousedown", (event) => {
      if (event.target === this.root) onClose();
    });
    this.titleKey = titleKey;
    onLangChange(() => {
      this.titleNode.textContent = t(this.titleKey);
      this.closeNode.setAttribute("aria-label", t("inspector.close"));
    });
  }

  private readonly titleKey: string;

  get bodyNode(): HTMLElement {
    return this.body;
  }

  open(): void {
    this.root.hidden = false;
  }

  hide(): void {
    this.root.hidden = true;
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }
}

function row(label: string, value: Node | string): HTMLElement {
  return el(
    "div",
    { class: "pd-modal-row" },
    el("span", { class: "pd-modal-row-label" }, label),
    typeof value === "string" ? document.createTextNode(value) : value,
  );
}

function chip(text: string, className = ""): HTMLElement {
  return el("span", { class: `pd-chip ${className}`.trim() }, text);
}

// ------------------------------------------------------------- worldgen ---

export class WorldGenModal {
  readonly root: HTMLElement;
  private readonly shell: Shell;
  private preset: WorldPreset = "random";
  private readonly seedInput: HTMLInputElement;
  private readonly presetButtons: HTMLElement[] = [];
  private readonly onGenerate: (preset: WorldPreset, seed: number, populate: boolean) => void;
  private populateInput: HTMLInputElement;

  constructor(
    onGenerate: (preset: WorldPreset, seed: number, populate: boolean) => void,
    onCancel: () => void,
    initialPreset: WorldPreset = "random",
    initialSeed = Math.floor(Math.random() * 899999) + 100000,
  ) {
    this.onGenerate = onGenerate;
    this.preset = initialPreset;
    this.shell = new Shell("worldgen.title", onCancel);
    const body = this.shell.bodyNode;
    const presetRow = el("div", { class: "pd-modal-presets pd-worldgen-presets", role: "group" });
    for (const preset of PRESETS) {
      const button = el(
        "button",
        {
          type: "button",
          class: "pd-wood-btn pd-preset-button pd-worldgen-preset",
          dataset: { active: String(preset === this.preset) },
          "aria-pressed": String(preset === this.preset),
          onclick: () => {
            this.preset = preset;
            this.renderPresets();
          },
        },
        el("span", { class: "pd-worldgen-preset-label" }, t(`preset.${preset}`)),
        el("span", { class: "pd-worldgen-preset-desc" }, t(`preset.${preset}.desc`)),
      );
      this.presetButtons.push(button);
      presetRow.append(button);
    }
    this.seedInput = el("input", {
      type: "number",
      class: "pd-seed-input",
      min: 1,
      value: String(initialSeed),
    }) as HTMLInputElement;
    this.populateInput = el("input", { type: "checkbox", checked: true }) as HTMLInputElement;
    const populateLabel = el("span", { class: "pd-populate-label" }, t("worldgen.populate"));
    const generateButton = el(
      "button",
      {
        type: "button",
        class: "pd-cta-gold",
        onclick: () => {
          const seed = Math.floor(Number(this.seedInput.value)) || 1;
          this.onGenerate(this.preset, seed, this.populateInput.checked);
          this.shell.hide();
        },
      },
      t("worldgen.generate"),
    );
    const cancelButton = el(
      "button",
      { type: "button", class: "pd-wood-btn", onclick: () => this.shell.hide() },
      t("worldgen.cancel"),
    );
    body.append(
      el("span", { class: "pd-modal-section-label pd-worldgen-label" }, t("app.presetLabel")),
      presetRow,
      row(t("worldgen.seed"), this.seedInput),
      el(
        "label",
        { class: "pd-populate-row" },
        this.populateInput,
        populateLabel,
      ),
      el("div", { class: "pd-modal-actions" }, generateButton, cancelButton),
    );
    this.root = this.shell.root;
    this.renderPresets();
    onLangChange(() => this.relabel(body));
  }

  private renderPresets(): void {
    PRESETS.forEach((preset, i) => {
      const button = this.presetButtons[i];
      button.dataset.active = String(preset === this.preset);
      button.setAttribute("aria-pressed", String(preset === this.preset));
      const label = button.querySelector(".pd-worldgen-preset-label");
      const desc = button.querySelector(".pd-worldgen-preset-desc");
      if (label) label.textContent = t(`preset.${preset}`);
      if (desc) desc.textContent = t(`preset.${preset}.desc`);
    });
  }

  private relabel(body: HTMLElement): void {
    const labels = body.querySelectorAll(".pd-worldgen-label");
    if (labels[0]) labels[0].textContent = t("app.presetLabel");
    const rowLabel = body.querySelector(".pd-modal-row .pd-modal-row-label");
    if (rowLabel) rowLabel.textContent = t("worldgen.seed");
    const populate = body.querySelector(".pd-populate-label");
    if (populate) populate.textContent = t("worldgen.populate");
    const buttons = body.querySelectorAll(".pd-modal-actions button");
    if (buttons[0]) buttons[0].textContent = t("worldgen.generate");
    if (buttons[1]) buttons[1].textContent = t("worldgen.cancel");
    this.renderPresets();
  }

  open(): void {
    this.shell.open();
  }

  get isOpen(): boolean {
    return this.shell.isOpen;
  }
}

// ---------------------------------------------------------------- pause ---

export class PauseModal {
  readonly root: HTMLElement;
  private readonly shell: Shell;
  private readonly langButtons: HTMLElement[] = [];
  private readonly langLabel: HTMLElement;
  private readonly onResume: () => void;
  private readonly onNewWorld: () => void;

  constructor(onResume: () => void, onNewWorld: () => void) {
    this.onResume = onResume;
    this.onNewWorld = onNewWorld;
    this.shell = new Shell("pause.title", onResume);
    const body = this.shell.bodyNode;
    this.langLabel = el("span", { class: "pd-modal-section-label" }, t("pause.lang"));
    const langRow = el("div", { class: "pd-modal-lang", role: "group", "aria-label": t("pause.lang") });
    for (const lang of ["pl", "en"] as const) {
      const button = el("button", {
        type: "button",
        class: "pd-wood-btn pd-preset-button",
        dataset: { active: String(getLang() === lang) },
        onclick: () => {
          setLang(lang);
          this.renderLang();
        },
      });
      this.langButtons.push(button);
      langRow.append(button);
    }
    body.append(
      el("button", { type: "button", class: "pd-cta-gold pd-modal-wide", onclick: () => this.onResume() }, t("pause.resume")),
      el("button", { type: "button", class: "pd-wood-btn pd-modal-wide", onclick: () => this.onNewWorld() }, t("pause.newWorld")),
      this.langLabel,
      langRow,
    );
    this.root = this.shell.root;
    this.renderLang();
    onLangChange(() => this.renderLang());
  }

  private renderLang(): void {
    const langs = ["pl", "en"] as const;
    langs.forEach((lang, i) => {
      const button = this.langButtons[i];
      button.dataset.active = String(getLang() === lang);
      button.textContent = lang === "pl" ? "Polski" : "English";
    });
    this.langLabel.textContent = t("pause.lang");
    const buttons = this.shell.bodyNode.querySelectorAll(".pd-modal-wide");
    if (buttons[0]) buttons[0].textContent = t("pause.resume");
    if (buttons[1]) buttons[1].textContent = t("pause.newWorld");
  }

  open(): void {
    this.renderLang();
    this.shell.open();
  }

  get isOpen(): boolean {
    return this.shell.isOpen;
  }
}

// ------------------------------------------------------------ inspector ---

export type InspectTarget =
  | { kind: "unit"; unit: Unit }
  | { kind: "building"; building: Building }
  | { kind: "kingdom"; kingdom: Kingdom };

export interface InspectorFollow {
  isFollowing(): boolean;
  onToggle(): void;
}

export class InspectorModal {
  readonly root: HTMLElement;
  private readonly shell: Shell;
  private readonly follow: InspectorFollow | undefined;
  private world: WorldState | null = null;
  private target: InspectTarget | null = null;

  constructor(onClose: () => void, follow?: InspectorFollow) {
    this.follow = follow;
    this.shell = new Shell("inspector.title", onClose);
    this.root = this.shell.root;
    onLangChange(() => this.render());
  }

  update(world: WorldState, target: InspectTarget | null): void {
    this.world = world;
    this.target = target;
    this.render();
    if (target && !this.shell.isOpen) this.shell.open();
    if (!target) this.shell.hide();
  }

  get isOpen(): boolean {
    return this.shell.isOpen;
  }

  private render(): void {
    const body = this.shell.bodyNode;
    clearChildren(body);
    const { world, target } = this;
    if (!world || !target) return;
    if (target.kind === "unit") {
      const u = target.unit;
      const kingdom = u.kingdomId ? world.kingdoms.find((k) => k.id === u.kingdomId) : null;
      const hpPct = Math.max(0, Math.min(1, u.hp / Math.max(1, u.maxHp)));
      const rows: HTMLElement[] = [
        row(t("inspector.name"), u.name),
        row(t("inspector.type"), t(`creature.${u.kind}`)),
        row(t("inspector.role"), t(`creature.${u.role}`)),
        row(
          t("inspector.hp"),
          el("span", { class: "pd-hp-bar" }, el("span", { class: "pd-hp-fill", style: `width: ${Math.round(hpPct * 100)}%` })),
        ),
        row(t("inspector.age"), String(Math.floor(u.age))),
        row(
          t("inspector.kingdom"),
          kingdom
            ? el("span", { class: "pd-kingdom-tag" },
                el("span", { class: "pd-color-dot", style: `background: ${kingdom.borderColor}` }),
                kingdom.name)
            : t("misc.wild"),
        ),
      ];
      if (u.traits.length > 0) {
        rows.push(
          row(
            t("inspector.traits"),
            el("span", { class: "pd-chips" }, ...u.traits.map((trait) => chip(t(`creature.${trait}`)))),
          ),
        );
      }
      const stats: Array<[string, number, string]> = [
        [t("inspector.satiety"), u.satiety ?? 100, "#4ade80"],
        [t("inspector.energy"), u.energy ?? 100, "#38bdf8"],
        [t("inspector.mood"), u.mood ?? 100, "#fde047"],
        [t("inspector.social"), u.social ?? 100, "#f472b6"],
      ];
      for (const [label, value, color] of stats) {
        rows.push(
          row(
            label,
            el(
              "span",
              { class: "pd-hp-bar" },
              el("span", { class: "pd-hp-fill", style: `width: ${Math.round(value)}%; background: ${color}` }),
            ),
          ),
        );
      }
      rows.push(row(t("inspector.kills"), String(u.kills)));
      if (u.carryType && (u.carryAmount ?? 0) > 0) {
        rows.push(row(t("inspector.carry"), `${t(`res.${u.carryType}`)} +${u.carryAmount}`));
      }
      if (this.follow) {
        rows.push(
          el(
            "div",
            { class: "pd-modal-actions" },
            el(
              "button",
              {
                type: "button",
                class: "pd-wood-btn",
                onclick: () => this.follow?.onToggle(),
              },
              t(this.follow.isFollowing() ? "inspector.unfollow" : "inspector.follow"),
            ),
          ),
        );
      }
      body.append(...rows);
    } else if (target.kind === "building") {
      const b = target.building;
      const kingdom = world.kingdoms.find((k) => k.id === b.kingdomId);
      body.append(
        row(t("inspector.type"), t(`building.${b.kind}`)),
        row(t("diplo.race"), t(`creature.${b.race}`)),
        row(t("inspector.kingdom"), kingdom?.name ?? t("misc.none")),
        row(t("inspector.hp"), `${Math.ceil(b.hp)} / ${b.maxHp}`),
        row(t("inspector.level"), String(b.level)),
      );
    } else {
      const k = target.kingdom;
      const epoch = epochString(k.era ?? 1);
      const wars = k.wars.length;
      body.append(
        row(t("inspector.name"), k.name),
        row(t("diplo.race"), t(`creature.${k.race}`)),
        row(t("tech.era"), `${epoch.roman} · ${epoch.name}`),
        row(t("inspector.population"), String(k.population)),
        row(
          t("inspector.type"),
          el(
            "span",
            { class: "pd-chips" },
            chip(`${k.wood ?? 0} ${t("res.wood")}`),
            chip(`${k.stone ?? 0} ${t("res.stone")}`),
            chip(`${k.food ?? 0} ${t("res.food")}`),
            chip(`${k.gold ?? 0} ${t("res.gold")}`),
          ),
        ),
        row(t("diplo.wars"), String(wars)),
      );
    }
  }
}

// ----------------------------------------------------------------- tech ---

export class TechModal {
  readonly root: HTMLElement;
  private readonly shell: Shell;
  private world: WorldState | null = null;
  private selectedId: number | null = null;

  constructor(onClose: () => void) {
    this.shell = new Shell("tech.title", onClose);
    this.root = this.shell.root;
    onLangChange(() => this.render());
  }

  update(world: WorldState): void {
    this.world = world;
    if (this.selectedId === null || !world.kingdoms.some((k) => k.id === this.selectedId)) {
      this.selectedId = world.kingdoms[0]?.id ?? null;
    }
    this.render();
  }

  open(): void {
    this.shell.open();
    this.render();
  }

  get isOpen(): boolean {
    return this.shell.isOpen;
  }

  private render(): void {
    const body = this.shell.bodyNode;
    clearChildren(body);
    const world = this.world;
    if (!world || world.kingdoms.length === 0) return;
    const kingdom = world.kingdoms.find((k) => k.id === this.selectedId) ?? world.kingdoms[0];
    if (!kingdom) return;
    const entry = createHudSnapshot(world, null).kingdomsTech.find((k) => k.id === kingdom.id);

    const list = el("div", { class: "pd-tech-list" });
    for (const k of world.kingdoms) {
      list.append(
        el(
          "button",
          {
            type: "button",
            class: "pd-wood-btn pd-tech-kingdom",
            dataset: { active: String(k.id === kingdom.id) },
            onclick: () => {
              this.selectedId = k.id;
              this.render();
            },
          },
          el("span", { class: "pd-color-dot", style: `background: ${k.borderColor}` }),
          el("span", {}, k.name),
          el("span", { class: "pd-tech-era" }, epochString(k.era ?? 1).roman),
        ),
      );
    }

    const epoch = epochString(kingdom.era ?? 1);
    const details = el("div", { class: "pd-tech-details" });
    details.append(
      el("div", { class: "pd-tech-epoch" }, `${epoch.roman} · ${epoch.name}`),
      el("div", { class: "pd-tech-epoch-desc" }, epoch.description),
    );
    const active = entry?.activeTech ? techString(entry.activeTech) : null;
    if (active) {
      const pct = Math.max(
        0,
        Math.min(1, (entry?.researchProgress ?? 0) / Math.max(1, entry?.researchCost ?? 1)),
      );
      details.append(
        el("div", { class: "pd-tech-active-label" }, `${t("tech.researching")}: ${active.name}`),
        el("div", { class: "pd-progress" }, el("div", { class: "pd-progress-fill", style: `width: ${Math.round(pct * 100)}%` })),
      );
    }
    const researched = entry?.researchedTechs ?? [];
    details.append(
      el("div", { class: "pd-chips pd-tech-chips" },
        ...researched.map((id) => chip(techString(id).name, "pd-chip-done"))),
    );
    for (const branch of ["economy", "architecture", "warfare"] as const) {
      const techs = TECH_TREE.filter((tech) => tech.branch === branch);
      if (techs.length === 0) continue;
      details.append(el("div", { class: "pd-tech-branch", style: `--accent: ${branchAccent(branch)}` }, branchLabel(branch)));
      const rowBox = el("div", { class: "pd-tech-row" });
      for (const tech of techs) {
        const done = researched.includes(tech.id);
        const isActive = kingdom.activeTech === tech.id;
        const open = !done && (kingdom.era ?? 1) >= tech.era && tech.prereqs.every((pr) => researched.includes(pr));
        const missing = tech.prereqs.filter((pr) => !researched.includes(pr));
        const notes: string[] = [
          `${techString(tech.id).name} — ${techString(tech.id).description}`,
          `${t("tech.cost")}: ${tech.cost}`,
        ];
        if (missing.length > 0) {
          notes.push(`${t("tech.requires")}: ${missing.map((pr) => techString(pr).name).join(", ")}`);
        }
        const resources = tech.requiredResources;
        if (resources) {
          for (const res of ["wood", "stone", "food", "gold"] as const) {
            if (resources[res]) notes.push(`${resources[res]} ${t(`res.${res}`)}`);
          }
        }
        rowBox.append(
          el(
            "span",
            {
              class: `pd-chip pd-tech-chip${done ? " pd-chip-done" : isActive ? " pd-chip-active" : open ? "" : " pd-chip-locked"}`,
              title: notes.join(" · "),
            },
            techString(tech.id).name,
          ),
        );
      }
      details.append(rowBox);
    }

    body.append(el("div", { class: "pd-tech-layout" }, list, details));
  }
}

// ------------------------------------------------------------ diplomacy ---

export class DiplomacyModal {
  readonly root: HTMLElement;
  private readonly shell: Shell;
  private world: WorldState | null = null;
  private selectA: HTMLSelectElement;
  private selectB: HTMLSelectElement;

  constructor(onClose: () => void) {
    this.shell = new Shell("diplo.title", onClose);
    const body = this.shell.bodyNode;
    this.selectA = el("select", { class: "pd-select" }) as HTMLSelectElement;
    this.selectB = el("select", { class: "pd-select" }) as HTMLSelectElement;
    const actions = el(
      "div",
      { class: "pd-modal-actions pd-diplo-actions" },
      el("button", { type: "button", class: "pd-wood-btn", dataset: { action: "war" }, onclick: () => this.act("war") }, t("diplo.declareWar")),
      el("button", { type: "button", class: "pd-wood-btn", dataset: { action: "peace" }, onclick: () => this.act("peace") }, t("diplo.makePeace")),
      el("button", { type: "button", class: "pd-wood-btn", dataset: { action: "alliance" }, onclick: () => this.act("alliance") }, t("diplo.formAlliance")),
      el("button", { type: "button", class: "pd-wood-btn", dataset: { action: "leave" }, onclick: () => this.act("leave") }, t("diplo.leave")),
    );
    body.append(
      el("div", { class: "pd-diplo-pair" }, this.selectA, el("span", { class: "pd-diplo-vs" }, "→"), this.selectB),
      actions,
      el("div", { class: "pd-diplo-summary" }),
    );
    this.root = this.shell.root;
    onLangChange(() => this.render());
  }

  update(world: WorldState): void {
    this.world = world;
    this.render();
  }

  open(): void {
    this.shell.open();
    this.render();
  }

  get isOpen(): boolean {
    return this.shell.isOpen;
  }

  private kingdomOf(select: HTMLSelectElement): Kingdom | null {
    const world = this.world;
    if (!world) return null;
    return world.kingdoms.find((k) => k.id === Number(select.value)) ?? null;
  }

  private act(action: "war" | "peace" | "alliance" | "leave"): void {
    const world = this.world;
    const a = this.kingdomOf(this.selectA);
    const b = this.kingdomOf(this.selectB);
    if (!world || !a) return;
    const rng = createRng((Date.now() % 2147483647) >>> 0);
    if (action === "war" && b && a.id !== b.id) declareWar(world, a, b, "conquest", rng);
    if (action === "peace" && b && a.id !== b.id) makePeaceBetween(world, a, b);
    if (action === "alliance" && b && a.id !== b.id) formOrJoinAlliance(world, a, b, rng);
    if (action === "leave") leaveAlliance(world, a);
    this.render();
  }

  private render(): void {
    const world = this.world;
    if (!world) return;
    const fill = (select: HTMLSelectElement): void => {
      const previous = select.value;
      clearChildren(select);
      for (const k of world.kingdoms) {
        select.append(el("option", { value: String(k.id) }, k.name));
      }
      if (previous && world.kingdoms.some((k) => String(k.id) === previous)) select.value = previous;
      else if (world.kingdoms[0]) select.value = String(world.kingdoms[0].id);
    };
    fill(this.selectA);
    fill(this.selectB);
    if (world.kingdoms[1]) this.selectB.value = String(world.kingdoms[1].id);

    const summary = this.shell.bodyNode.querySelector(".pd-diplo-summary");
    if (summary instanceof HTMLElement) {
      clearChildren(summary);
      const wars = world.activeWars ?? [];
      const alliances = world.alliances ?? [];
      const name = (id: number): string => world.kingdoms.find((k) => k.id === id)?.name ?? "?";
      for (const war of wars) {
        summary.append(
          el("div", { class: "pd-diplo-line pd-diplo-war" },
            chip(`${war.name} · ${t("diplo.war")} ${war.startedYear}`)),
        );
      }
      for (const alliance of alliances) {
        summary.append(
          el("div", { class: "pd-diplo-line pd-diplo-alliance" },
            chip(`${alliance.name}: ${alliance.memberIds.map(name).join(", ")}`)),
        );
      }
      if (wars.length === 0 && alliances.length === 0) {
        summary.append(el("div", { class: "pd-diplo-line" }, t("misc.none")));
      }
      const subject = this.kingdomOf(this.selectA);
      const cities = (world.cities ?? []).filter((c) => subject && c.kingdomId === subject.id);
      if (cities.length > 0) {
        summary.append(el("span", { class: "pd-modal-section-label pd-diplo-cities-label" }, t("diplo.cities")));
        for (const city of cities) {
          summary.append(
            el(
              "div",
              { class: "pd-diplo-city-row" },
              el("span", { class: "pd-diplo-city-name" }, `${city.name} (${city.population})`),
              el(
                "button",
                {
                  type: "button",
                  class: "pd-wood-btn pd-diplo-rebel",
                  onclick: () => {
                    triggerCityRebellion(world, city, createRng((Date.now() % 2147483647) >>> 0));
                    this.render();
                  },
                },
                t("diplo.rebel"),
              ),
            ),
          );
        }
      }
    }
  }
}