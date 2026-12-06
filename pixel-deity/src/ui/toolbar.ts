/**
 * The bottom toolbar: the active-power info line with brush sizes, the
 * protruding wooden category tabs and the grid of power badges. Rebuilds only
 * the parts that changed — the grid on tab switches, the info line on power or
 * brush changes.
 */

import { BRUSH_SIZES, POWER_MAP, POWERS } from "../game/powers.ts";
import { TABS } from "../game/powers.ts";
import type { BrushSize, PowerId, TabId } from "../game/types.ts";
import { clearChildren, el, iconNode } from "./dom.ts";
import { onLangChange, t, tabAccent, tabHotkey } from "./i18n.ts";

export class Toolbar {
  readonly root: HTMLElement;
  private readonly infoBox: HTMLElement;
  private readonly tabsRow: HTMLElement;
  private readonly grid: HTMLElement;
  private activeTab: TabId = "world";
  private activePower: PowerId = "grassland";
  private brushSize: BrushSize = 6;
  private renderedInfo = "";

  private readonly onSelectTab: (tab: TabId) => void;
  private readonly onSelectPower: (power: PowerId) => void;
  private readonly onSelectBrush: (size: BrushSize) => void;

  constructor(
    onSelectTab: (tab: TabId) => void,
    onSelectPower: (power: PowerId) => void,
    onSelectBrush: (size: BrushSize) => void,
  ) {
    this.onSelectTab = onSelectTab;
    this.onSelectPower = onSelectPower;
    this.onSelectBrush = onSelectBrush;
    this.infoBox = el("div", { class: "pd-wood-inset pd-toolbar-info" });
    this.tabsRow = el("div", { class: "pd-toolbar-tabs", role: "tablist" });
    this.grid = el("div", { class: "pd-toolbar-grid" });
    this.root = el("div", { class: "pd-toolbar" }, this.infoBox, this.tabsRow, this.grid);
    this.renderTabs();
    this.renderGrid();
    this.renderInfo();
    onLangChange(() => {
      this.renderTabs();
      this.renderGrid();
      this.renderedInfo = "";
      this.renderInfo();
    });
  }

  update(activeTab: TabId, activePower: PowerId, brushSize: BrushSize): void {
    if (activeTab !== this.activeTab) {
      this.activeTab = activeTab;
      this.renderTabs();
      this.renderGrid();
    }
    this.activePower = activePower;
    this.brushSize = brushSize;
    this.renderInfo();
  }

  private renderTabs(): void {
    clearChildren(this.tabsRow);
    for (const tab of TABS) {
      const button = el(
        "button",
        {
          type: "button",
          class: "pd-tab",
          role: "tab",
          "aria-selected": String(tab.id === this.activeTab),
          dataset: { active: String(tab.id === this.activeTab) },
          style: `--accent: ${tabAccent(tab.id)}`,
          title: t(`tab.${tab.id}`),
          onclick: () => this.onSelectTab(tab.id as TabId),
        },
        iconNode(tab.id, 18),
        el("span", { class: "pd-tab-label" }, t(`tab.${tab.id}`)),
        el("kbd", { class: "pd-tab-key" }, tabHotkey(tab.id)),
      );
      this.tabsRow.append(button);
    }
  }

  private renderGrid(): void {
    clearChildren(this.grid);
    for (const power of POWERS) {
      if (power.tab !== this.activeTab) continue;
      const active = power.id === this.activePower;
      const button = el(
        "button",
        {
          type: "button",
          class: "pd-power-button pd-wood-btn",
          dataset: { active: String(active) },
          "aria-pressed": String(active),
          title: `${t(`power.${power.id}`)} — ${t(`power.desc.${power.id}`)}`,
          onclick: () => this.onSelectPower(power.id as PowerId),
        },
        iconNode(power.id, 26),
      );
      this.grid.append(button);
    }
  }

  private renderInfo(): void {
    const def = POWER_MAP[this.activePower];
    const key = `${this.activePower}|${this.brushSize}`;
    if (key === this.renderedInfo) return;
    this.renderedInfo = key;
    clearChildren(this.infoBox);
    this.infoBox.append(
      el("span", { class: "pd-toolbar-power-name" }, t(`power.${this.activePower}`)),
      el("span", { class: "pd-toolbar-sep", "aria-hidden": "true" }, "·"),
      el("span", { class: "pd-toolbar-power-desc" }, t(`power.desc.${this.activePower}`)),
    );
    if (def?.usesBrush) {
      this.infoBox.append(
        el("span", { class: "pd-toolbar-sep", "aria-hidden": "true" }, "·"),
        el(
          "div",
          { class: "pd-toolbar-brush", role: "group", "aria-label": t("toolbar.brush") },
          ...BRUSH_SIZES.map((brush) =>
            el(
              "button",
              {
                type: "button",
                class: `pd-wood-btn pd-brush-button${brush.size === this.brushSize ? " pd-brush-active" : ""}`,
                "aria-pressed": String(brush.size === this.brushSize),
                title: `${t("toolbar.brush")} ${brush.size}`,
                onclick: () => this.onSelectBrush(brush.size),
              },
              brush.label,
            ),
          ),
        ),
      );
    }
  }
}