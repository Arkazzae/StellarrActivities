/**
 * The bottom power bar, one width on every tab: the active power's name and
 * description with the brush sizes, the six category tabs sharing the width,
 * and the slots of the open tab, left-aligned so a power keeps its place.
 * Rebuilds only the parts that changed — the slots on tab or power changes,
 * the info line on power or brush changes.
 */

import { BRUSH_SIZES, POWER_MAP, POWERS, TABS } from "../game/powers.ts";
import type { BrushSize, PowerId, TabId } from "../game/types.ts";
import { clearChildren, el, iconNode } from "./dom.ts";
import { onLangChange, t, tabHotkey } from "./i18n.ts";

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
    this.infoBox = el("div", { class: "pd-panel pd-px pd-toolbar-info" });
    this.tabsRow = el("div", { class: "pd-toolbar-tabs", role: "tablist" });
    this.grid = el("div", { class: "pd-panel pd-rivets pd-toolbar-grid", role: "tabpanel" });
    this.root = el("div", { class: "pd-toolbar" }, this.infoBox, el("div", { class: "pd-toolbar-deck" }, this.tabsRow, this.grid));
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
    const tabChanged = activeTab !== this.activeTab;
    const powerChanged = activePower !== this.activePower;
    this.activeTab = activeTab;
    this.activePower = activePower;
    this.brushSize = brushSize;
    if (tabChanged) this.renderTabs();
    // The slots carry the selection highlight, so a new power redraws them too.
    if (tabChanged || powerChanged) this.renderGrid();
    this.renderInfo();
  }

  private renderTabs(): void {
    clearChildren(this.tabsRow);
    for (const tab of TABS) {
      const active = tab.id === this.activeTab;
      const label = t(`tab.${tab.id}`);
      this.tabsRow.append(
        el(
          "button",
          {
            type: "button",
            class: "pd-tab",
            role: "tab",
            "aria-selected": String(active),
            dataset: { active: String(active) },
            title: `${label} (${tabHotkey(tab.id)})`,
            onclick: () => this.onSelectTab(tab.id as TabId),
          },
          iconNode(tab.id, 32),
          el("span", { class: "pd-tab-label" }, label),
        ),
      );
    }
    this.grid.setAttribute("aria-label", t(`tab.${this.activeTab}`));
  }

  private renderGrid(): void {
    clearChildren(this.grid);
    for (const power of POWERS) {
      if (power.tab !== this.activeTab) continue;
      const active = power.id === this.activePower;
      const name = t(`power.${power.id}`);
      this.grid.append(
        el(
          "button",
          {
            type: "button",
            class: "pd-slot",
            dataset: { active: String(active), long: String(name.length >= 10) },
            "aria-pressed": String(active),
            title: `${name} — ${t(`power.desc.${power.id}`)}`,
            onclick: () => this.onSelectPower(power.id as PowerId),
          },
          iconNode(power.id, 32),
          el("span", { class: "pd-slot-label" }, name),
        ),
      );
    }
  }

  private renderInfo(): void {
    const def = POWER_MAP[this.activePower];
    const key = `${this.activePower}|${this.brushSize}`;
    if (key === this.renderedInfo) return;
    this.renderedInfo = key;
    clearChildren(this.infoBox);
    const desc = t(`power.desc.${this.activePower}`);
    this.infoBox.append(
      el("span", { class: "pd-toolbar-power-name" }, t(`power.${this.activePower}`)),
      el("span", { class: "pd-toolbar-power-desc", title: desc }, desc),
    );
    if (def?.usesBrush) {
      this.infoBox.append(
        el("span", { class: "pd-divider", "aria-hidden": "true" }),
        el(
          "div",
          { class: "pd-toolbar-brush", role: "group", "aria-label": t("toolbar.brush") },
          ...BRUSH_SIZES.map((brush) => {
            const on = brush.size === this.brushSize;
            return el(
              "button",
              {
                type: "button",
                class: "pd-well-btn pd-brush-button",
                dataset: { active: String(on) },
                "aria-pressed": String(on),
                "aria-label": `${t("toolbar.brush")} ${brush.label}`,
                title: `${t("toolbar.brush")} ${brush.size}`,
                onclick: () => this.onSelectBrush(brush.size),
              },
              brush.label,
            );
          }),
        ),
      );
    }
  }
}
