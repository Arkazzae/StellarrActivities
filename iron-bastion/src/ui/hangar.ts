/**
 * The HQ evolution dock: the tier 2/3 evolution tree, live field retrofits
 * (chassis, barrel, class swap, camo, emblem), the instant repair and the
 * allied AI doctrine switch — with the hangar turntable preview spinning
 * the player's exact tank beside the options.
 */

import {
  BASE_CLASS_SWAP_COST,
  BASE_INSTANT_REPAIR_COST,
  BASE_RETROFIT_COST,
  canEvolveTo,
  EVOLUTION_SPECS,
  TIER2_EVOLUTIONS,
  TIER3_EVOLUTIONS,
} from "../game/evolution.ts";
import {
  AI_TACTIC_LIST,
  UPGRADE_COSTS,
  UPGRADE_KEYS,
  type UpgradeKey,
  TANK_BARREL_LIST,
  TANK_CHASSIS_LIST,
  TANK_CLASS_LIST,
  TANK_EMBLEM_LIST,
  TANK_PAINT_LIST,
  type AiTactic,
  type EvolutionId,
  type HudSnapshot,
  type TankClassId,
  type TankCustomization,
} from "../game/types.ts";
import { el } from "./dom.ts";
import { fmt, T } from "./i18n.ts";
import { TankPreview } from "./tankPreview.ts";

export interface HangarCallbacks {
  onClose: () => void;
  onEvolve: (targetId: EvolutionId) => void;
  onModifyTank: (next: TankCustomization) => void;
  onSwapClass: (nextClass: TankClassId) => void;
  onInstantRepair: () => void;
  onSetAllyTactic: (tactic: AiTactic | null) => void;
  onBuyComponent: (key: UpgradeKey) => void;
}

export class HangarModal {
  private readonly root: HTMLElement;
  private readonly callbacks: HangarCallbacks;
  private preview: TankPreview | null = null;
  private snapshot: HudSnapshot | null = null;
  private open = false;

  constructor(root: HTMLElement, callbacks: HangarCallbacks) {
    this.root = root;
    this.callbacks = callbacks;
  }

  show(snapshot: HudSnapshot): void {
    this.open = true;
    this.snapshot = snapshot;
    this.render();
  }

  hide(): void {
    this.open = false;
    this.snapshot = null;
    this.preview?.destroy();
    this.preview = null;
    this.root.replaceChildren();
  }

  refreshLang(): void {
    if (this.open && this.snapshot) this.render();
  }

  private render(): void {
    const hud = this.snapshot;
    if (!hud) return;
    const t = T();
    this.root.replaceChildren();

    const currentEvo = t.evolutions[hud.evolutionId];
    const evoSpec = EVOLUTION_SPECS[hud.evolutionId];
    const needsRepair = hud.hp < hud.maxHp;
    const canRepair = needsRepair && hud.scrap >= BASE_INSTANT_REPAIR_COST && hud.inBaseZone;
    const activeAllyTactic = hud.bases.blue.tactic;

    const header = el(
      "div",
      { class: "ib-hangar-header" },
      el(
        "div",
        { class: "ib-hangar-head-left" },
        el("div", { class: "ib-hangar-mark" }),
        el(
          "div",
          { class: "ib-hangar-head-text" },
          el(
            "div",
            { class: "ib-hangar-title-row" },
            el("h2", { class: "ib-hangar-title" }, t.hangar.title),
            el(
              "span",
              { class: "ib-hangar-tier-chip" },
              `${evoSpec.codename} · ${fmt(t.hangar.tier, hud.evolutionTier)}`,
            ),
          ),
          el("p", { class: "ib-hangar-subtitle" }, t.hangar.subtitle),
        ),
      ),
      el(
        "div",
        { class: "ib-hangar-head-right" },
        el(
          "div",
          { class: "ib-hangar-scrap" },
          el("span", { class: "ib-hangar-scrap-label" }, t.hangar.scrap),
          el(
            "span",
            { class: "ib-hangar-scrap-value", dataset: { testid: "hangar-scrap" } },
            String(hud.scrap),
          ),
        ),
        el(
          "button",
          {
            type: "button",
            class: "ib-hangar-close",
            dataset: { testid: "hangar-close-btn" },
            onclick: () => this.callbacks.onClose(),
          },
          t.hangar.close,
        ),
      ),
    );

    // --- Evolution tree ---
    const evoCards: Node[] = [];
    const renderEvoCard = (id: EvolutionId): Node => {
      const spec = EVOLUTION_SPECS[id];
      const local = t.evolutions[id];
      const isActive = hud.evolutionId === id;
      const isUnlocked = canEvolveTo(hud.evolutionId, id);
      const canAfford = hud.scrap >= spec.cost;
      const clickable = isUnlocked && canAfford && hud.inBaseZone;
      const isPastTier = hud.evolutionTier >= spec.tier && !isActive;
      return el(
        "div",
        {
          class: `ib-evo-card${isActive ? " ib-evo-active" : isUnlocked ? " ib-evo-unlocked" : " ib-evo-locked"}`,
          dataset: { testid: `evo-card-${id}` },
        },
        el(
          "div",
          { class: "ib-evo-card-top" },
          el(
            "div",
            { class: "ib-evo-name-row" },
            el("span", { class: "ib-evo-dot", style: { backgroundColor: spec.accentHex } }),
            el("span", { class: "ib-evo-name" }, local.name),
          ),
          el("span", { class: "ib-evo-tier" }, fmt(t.hangar.tier, spec.tier)),
          el("p", { class: "ib-evo-summary" }, local.summary),
          spec.tier === 3
            ? el(
                "span",
                { class: "ib-evo-requires" },
                `${t.hangar.requires} `,
                el(
                  "span",
                  { class: "ib-evo-requires-names" },
                  spec.parentIds.map((pid) => EVOLUTION_SPECS[pid].codename).join(" / "),
                ),
              )
            : null,
        ),
        el(
          "div",
          { class: "ib-evo-card-bottom" },
          el(
            "span",
            { class: "ib-evo-cost" },
            isActive
              ? t.hangar.active
              : isPastTier
                ? t.hangar.passed
                : fmt(t.hangar.costScrap, spec.cost),
          ),
          el(
            "button",
            {
              type: "button",
              disabled: clickable ? null : true,
              class: `ib-evo-btn${isActive ? " ib-evo-btn-active" : clickable ? " ib-evo-btn-go" : ""}`,
              dataset: { testid: `evo-btn-${id}` },
              onclick: () => this.callbacks.onEvolve(id),
            },
            isActive ? t.hangar.selected : isUnlocked ? t.hangar.evolve : t.hangar.locked,
          ),
        ),
      );
    };
    for (const id of TIER2_EVOLUTIONS) evoCards.push(renderEvoCard(id));
    const tier2Row = el("div", { class: "ib-evo-row" }, ...evoCards);
    evoCards.length = 0;
    for (const id of TIER3_EVOLUTIONS) evoCards.push(renderEvoCard(id));
    const tier3Row = el("div", { class: "ib-evo-row" }, ...evoCards);

    const evoSection = el(
      "section",
      { class: "ib-hangar-section" },
      el(
        "div",
        { class: "ib-section-head" },
        el("h3", { class: "ib-section-title ib-section-amber" }, t.hangar.evoHeading),
        el("span", { class: "ib-section-current" }, fmt(t.hangar.evoCurrent, currentEvo.name)),
      ),
      tier2Row,
      tier3Row,
    );

    // --- Retrofit column ---
    const optionGroup = (
      heading: string,
      items: Array<{ id: string; name: string; bonus?: string; active: boolean; disabled: boolean; onPick: () => void; testid?: string; swatch?: string }>,
    ): Node =>
      el(
        "div",
        { class: "ib-option-group" },
        el("span", { class: "ib-option-heading" }, heading),
        el(
          "div",
          { class: `ib-option-grid ib-option-grid-${Math.min(4, items.length)}` },
          ...items.map((item) =>
            el(
              "button",
              {
                type: "button",
                disabled: item.disabled ? true : null,
                class: `ib-option-btn${item.active ? " ib-option-active" : ""}${item.disabled ? " ib-option-disabled" : ""}`,
                dataset: item.testid ? { testid: item.testid } : null,
                onclick: () => item.onPick(),
              },
              item.swatch
                ? el("span", { class: "ib-option-swatch", style: { backgroundColor: item.swatch } })
                : null,
              el("span", { class: "ib-option-name" }, item.name),
              item.bonus ? el("span", { class: "ib-option-bonus" }, item.bonus) : null,
            ),
          ),
        ),
      );

    const repairBtn = el(
      "button",
      {
        type: "button",
        disabled: canRepair ? null : true,
        class: `ib-repair-btn${canRepair ? " ib-repair-go" : ""}`,
        dataset: { testid: "hangar-repair-btn" },
        onclick: () => this.callbacks.onInstantRepair(),
      },
      needsRepair
        ? fmt(t.hangar.repairFull, hud.hp, hud.maxHp, BASE_INSTANT_REPAIR_COST)
        : fmt(t.hangar.armorFull, hud.hp, hud.maxHp),
    );

    const chassisItems = TANK_CHASSIS_LIST.map((ch) => ({
      id: ch,
      name: t.chassis[ch].name,
      bonus: t.chassis[ch].bonus,
      active: hud.customization.chassis === ch,
      disabled: hud.customization.chassis !== ch && hud.scrap < BASE_RETROFIT_COST,
      onPick: () => this.callbacks.onModifyTank({ ...hud.customization, chassis: ch }),
    }));
    const barrelItems = TANK_BARREL_LIST.map((br) => ({
      id: br,
      name: t.barrels[br].name,
      bonus: t.barrels[br].bonus,
      active: hud.customization.barrel === br,
      disabled: hud.customization.barrel !== br && hud.scrap < BASE_RETROFIT_COST,
      onPick: () => this.callbacks.onModifyTank({ ...hud.customization, barrel: br }),
    }));
    const classItems = TANK_CLASS_LIST.map((clsId) => ({
      id: clsId,
      name: t.classes[clsId].name,
      active: hud.tankClass === clsId,
      disabled: hud.tankClass !== clsId && hud.scrap < BASE_CLASS_SWAP_COST,
      onPick: () => this.callbacks.onSwapClass(clsId),
    }));

    const retrofitColumn = el(
      "div",
      { class: "ib-hangar-col" },
      el(
        "div",
        { class: "ib-section-head" },
        el("h3", { class: "ib-section-title ib-section-sky" }, t.hangar.retrofitHeading),
        repairBtn,
      ),
      optionGroup(fmt(t.hangar.chassisHeading, BASE_RETROFIT_COST), chassisItems),
      optionGroup(fmt(t.hangar.barrelHeading, BASE_RETROFIT_COST), barrelItems),
      optionGroup(fmt(t.hangar.classHeading, BASE_CLASS_SWAP_COST), classItems),
    );

    // --- Camo & doctrine column ---
    const previewHost = el("div", { class: "ib-preview-host" });
    const paintItems = TANK_PAINT_LIST.map((paintId) => ({
      id: paintId,
      name: t.paints[paintId],
      active: hud.customization.paint === paintId,
      disabled: false,
      swatch: paintSwatch(paintId),
      testid: `hangar-paint-${paintId}`,
      onPick: () => this.callbacks.onModifyTank({ ...hud.customization, paint: paintId }),
    }));
    const emblemItems = TANK_EMBLEM_LIST.map((embId) => ({
      id: embId,
      name: t.emblems[embId],
      active: hud.customization.emblem === embId,
      disabled: false,
      onPick: () => this.callbacks.onModifyTank({ ...hud.customization, emblem: embId }),
    }));

    const tacticCards = AI_TACTIC_LIST.map((tac) => {
      const meta = t.tactics[tac];
      const active = activeAllyTactic === tac;
      return el(
        "button",
        {
          type: "button",
          class: `ib-tactic-card${active ? " ib-tactic-active" : ""}`,
          dataset: { testid: `hangar-tactic-${tac}` },
          onclick: () => this.callbacks.onSetAllyTactic(tac),
        },
        el(
          "div",
          { class: "ib-tactic-card-head" },
          el("span", { class: "ib-tactic-name" }, meta.name),
          el("span", { class: "ib-tactic-short", style: { color: tacticColor(tac) } }, meta.short),
        ),
        el("p", { class: "ib-tactic-desc" }, meta.description),
      );
    });

    const camoColumn = el(
      "div",
      { class: "ib-hangar-col" },
      previewHost,
      el("h3", { class: "ib-section-title ib-section-slate" }, t.hangar.camoHeading),
      el("div", { class: "ib-option-grid ib-option-grid-3" }, ...paintItems.map((item) => paintButton(item))),
      el("div", { class: "ib-option-grid ib-option-grid-4" }, ...emblemItems.map((item) => emblemButton(item))),
      el("div", { class: "ib-hangar-sep" }),
      el(
        "div",
        { class: "ib-section-head" },
        el("h3", { class: "ib-section-title ib-section-emerald" }, t.hangar.tacticHeading),
        el(
          "button",
          {
            type: "button",
            class: `ib-auto-btn${hud.allyTacticOverride === null ? " ib-auto-active" : ""}`,
            onclick: () => this.callbacks.onSetAllyTactic(null),
          },
          t.hangar.autoAi,
        ),
      ),
      el("div", { class: "ib-tactic-grid" }, ...tacticCards),
    );

    const compRows: Node[] = UPGRADE_KEYS.map((key) => {
      const installed = hud.upgrades[key];
      const nodes: Node[] = [];
      for (let grade = 1; grade <= 3; grade++) {
        if (grade > 1) {
          nodes.push(
            el("span", {
              class: `ib-comp-link${installed >= grade - 1 ? " ib-comp-link-on" : ""}`,
            }),
          );
        }
        const on = installed >= grade;
        const isNext = installed === grade - 1;
        const cost = UPGRADE_COSTS[key][grade - 1];
        const canBuy = isNext && hud.inBaseZone && hud.scrap >= cost;
        nodes.push(
          el(
            "button",
            {
              type: "button",
              disabled: canBuy ? null : true,
              class: `ib-comp-node${on ? " ib-comp-node-on" : canBuy ? " ib-comp-node-next" : ""}`,
              dataset: { testid: `comp-node-${key}-${grade}` },
              title: on
                ? t.hangar.components.installed
                : canBuy
                  ? fmt(t.hangar.components.install, grade)
                  : `${fmt(t.hangar.components.grade, grade)} · ${fmt(t.hangar.costScrap, cost)}`,
              onclick: () => this.callbacks.onBuyComponent(key),
            },
            on ? "✓" : fmt(t.hangar.components.grade, grade),
          ),
        );
      }
      return el(
        "div",
        { class: "ib-comp-row" },
        el("span", { class: "ib-comp-name" }, t.upgrades[key].name),
        el("span", { class: "ib-comp-short" }, t.upgrades[key].short),
        el("div", { class: "ib-comp-track" }, ...nodes),
      );
    });
    const compSection = el(
      "section",
      { class: "ib-hangar-section" },
      el(
        "div",
        { class: "ib-section-head" },
        el("h3", { class: "ib-section-title ib-section-amber" }, t.hangar.components.title),
        el("span", { class: "ib-section-current" }, t.hangar.scrap + ": " + hud.scrap),
      ),
      el("div", { class: "ib-comp-grid" }, ...compRows),
    );

    const body = el(
      "div",
      { class: "ib-hangar-body" },
      evoSection,
      compSection,
      el("div", { class: "ib-hangar-sep" }),
      el("div", { class: "ib-hangar-columns" }, retrofitColumn, camoColumn),
    );

    const panel = el(
      "div",
      {
        class: "ib-hangar-panel",
        role: "dialog",
        "aria-modal": "true",
        "aria-label": t.hangar.regionLabel,
        dataset: { testid: "base-hangar-modal" },
      },
      header,
      body,
    );
    this.root.append(el("div", { class: "ib-hangar-backdrop" }, panel));

    this.preview?.destroy();
    this.preview = new TankPreview(previewHost, hud.customization, hud.tankClass);
  }
}

function paintSwatch(paint: string): string {
  switch (paint) {
    case "desert":
      return "#d97706";
    case "arctic":
      return "#94a3b8";
    case "forest":
      return "#15803d";
    case "crimson":
      return "#b91c1c";
    case "obsidian":
      return "#334155";
    default:
      return "#1d4ed8";
  }
}

function tacticColor(tactic: string): string {
  switch (tactic) {
    case "blitz":
      return "#f59e0b";
    case "flank":
      return "#38bdf8";
    case "fortify":
      return "#34d399";
    default:
      return "#f87171";
  }
}

type PaintItem = {
  id: string;
  name: string;
  active: boolean;
  disabled: boolean;
  swatch: string;
  testid: string;
  onPick: () => void;
};

function paintButton(item: PaintItem): HTMLElement {
  return el(
    "button",
    {
      type: "button",
      class: `ib-option-btn ib-option-camo${item.active ? " ib-option-active" : ""}`,
      dataset: { testid: item.testid },
      onclick: () => item.onPick(),
    },
    el("span", { class: "ib-option-swatch", style: { backgroundColor: item.swatch } }),
    el("span", { class: "ib-option-name" }, item.name),
  );
}

type EmblemItem = { id: string; name: string; active: boolean; disabled: boolean; onPick: () => void };

function emblemButton(item: EmblemItem): HTMLElement {
  return el(
    "button",
    {
      type: "button",
      class: `ib-option-btn ib-option-emblem${item.active ? " ib-option-active" : ""}`,
      onclick: () => item.onPick(),
    },
    el("span", { class: "ib-option-name" }, item.name),
  );
}
