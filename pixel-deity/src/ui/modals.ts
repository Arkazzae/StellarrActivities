/**
 * The dialogs and the inspector card: the pause menu, kingdom technology and
 * diplomacy sit on a cocoa panel over a dimmed map; the inspector is a card
 * docked to the right edge that leaves the map playable. The world creator is
 * a screen of its own (creator.ts). The shell handles open/close, language
 * relabeling and backdrop clicks; the subclasses rebuild their body from live
 * world state.
 */

import type { Building, DiplomacySnapshot, Kingdom, Unit, WorldEventLog, WorldState } from "../game/types.ts";
import { secede } from "../sim/realms.ts";
import { simOf, type Sim } from "../sim/sim.ts";
import { createHudSnapshot } from "../sim/snapshot.ts";
import { TECH_MAP, TECH_TREE } from "../sim/tech.ts";
import { declareWar, formOrJoinAlliance, leaveAlliance, makePeaceBetween, makePeaceForWar } from "../sim/wars.ts";
import { clearChildren, el, iconNode } from "./dom.ts";
import {
  branchAccent,
  branchLabel,
  epochString,
  eventText,
  factorLabel,
  formatNumber,
  getLang,
  onLangChange,
  setLang,
  t,
  techString,
} from "./i18n.ts";

interface ShellOptions {
  /** sm: pause card, md: the default, lg: technology and diplomacy. */
  size?: "sm" | "md" | "lg";
  /** Pause closes through its own buttons and Esc, not a corner cross. */
  closable?: boolean;
}

class Shell {
  readonly root: HTMLElement;
  readonly panel: HTMLElement;
  readonly header: HTMLElement;
  readonly titleBlock: HTMLElement;
  private readonly body: HTMLElement;
  private readonly titleNode: HTMLElement;
  private readonly closeNode: HTMLElement | null;
  private readonly titleKey: string;

  constructor(titleKey: string, onClose: () => void, options: ShellOptions = {}) {
    this.titleKey = titleKey;
    this.titleNode = el("h2", { class: "pd-modal-title" }, t(titleKey));
    this.titleBlock = el("div", { class: "pd-modal-title-block" }, this.titleNode);
    this.closeNode =
      options.closable === false
        ? null
        : el(
            "button",
            {
              type: "button",
              class: "pd-btn pd-px pd-icon-button pd-modal-close",
              "aria-label": t("inspector.closeKey"),
              title: t("inspector.closeKey"),
              onclick: () => onClose(),
            },
            iconNode("ui_close", 32),
          );
    this.header = el("header", { class: "pd-modal-header" }, this.titleBlock, this.closeNode);
    this.body = el("div", { class: "pd-modal-body" });
    this.panel = el(
      "section",
      { class: "pd-panel pd-rivets pd-modal", role: "dialog", "aria-modal": "true", dataset: { size: options.size ?? "md" } },
      this.header,
      this.body,
    );
    this.root = el("div", { class: "pd-modal-overlay", hidden: true }, this.panel);
    this.root.addEventListener("mousedown", (event) => {
      if (event.target === this.root) onClose();
    });
    this.relabel();
    onLangChange(() => this.relabel());
  }

  private relabel(): void {
    this.titleNode.textContent = t(this.titleKey);
    this.panel.setAttribute("aria-label", t(this.titleKey));
    if (this.closeNode) {
      this.closeNode.setAttribute("aria-label", t("inspector.closeKey"));
      this.closeNode.title = t("inspector.closeKey");
    }
  }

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

function chip(text: string, className = ""): HTMLElement {
  return el("span", { class: `pd-chip ${className}`.trim() }, text);
}

function swatch(color: string, size: "sm" | "lg" = "sm"): HTMLElement {
  return el("span", { class: `pd-swatch pd-swatch-${size}`, style: `--swatch: ${color}`, "aria-hidden": "true" });
}

/** A segmented bar: ten cells (or `cells`), red-orange at or under 30%. */
function meter(label: string, fraction: number, cells = 10): HTMLElement {
  const pct = Math.max(0, Math.min(1, fraction));
  const filled = Math.round(pct * cells);
  const tone = pct <= 0.3 ? "low" : "ok";
  return el(
    "div",
    {
      class: "pd-meter",
      role: "meter",
      "aria-label": label,
      "aria-valuemin": "0",
      "aria-valuemax": "100",
      "aria-valuenow": String(Math.round(pct * 100)),
      style: `--cells: ${cells}`,
    },
    ...Array.from({ length: cells }, (_, i) => el("span", { dataset: { on: i < filled ? tone : "off" } })),
  );
}

/** Wraps each run of digits so it renders in the reading face: Pixelify's 2 and 5 misread. */
function withFigures(text: string): Array<string | HTMLElement> {
  return text.split(/(\d+)/).filter(Boolean).map((part) => (/^\d+$/.test(part) ? el("span", { class: "pd-fig" }, part) : part));
}

function signed(value: number): string {
  const rounded = Math.round(value);
  return rounded > 0 ? `+${rounded}` : rounded < 0 ? `−${-rounded}` : "0";
}

// ---------------------------------------------------------------- pause ---

const PAUSE_STATS = [
  "hud.year",
  "hud.month",
  "hud.population",
  "hud.kingdoms",
  "hud.creatures",
  "hud.buildings",
  "hud.deaths",
  "hud.explosions",
] as const;

export class PauseModal {
  readonly root: HTMLElement;
  private readonly shell: Shell;
  private readonly stats: HTMLElement;
  private readonly resumeButton: HTMLElement;
  private readonly newWorldButton: HTMLElement;
  private readonly titleButton: HTMLElement;
  private readonly langLabel: HTMLElement;
  private readonly langGroup: HTMLElement;
  private readonly langButtons: HTMLButtonElement[] = [];
  private world: WorldState | null = null;

  constructor(onResume: () => void, onNewWorld: () => void, onTitle: () => void) {
    this.shell = new Shell("pause.title", onResume, { size: "sm", closable: false });
    this.stats = el("dl", { class: "pd-well pd-pause-stats" });
    this.resumeButton = el("button", { type: "button", class: "pd-cta-gold pd-px pd-pause-resume", onclick: () => onResume() });
    this.newWorldButton = el("button", { type: "button", class: "pd-btn pd-px pd-pause-action", onclick: () => onNewWorld() });
    this.titleButton = el("button", { type: "button", class: "pd-btn pd-px pd-pause-action", onclick: () => onTitle() });
    this.langLabel = el("span", { class: "pd-pause-lang-label" });
    this.langGroup = el("div", { class: "pd-pause-lang-buttons", role: "group" });
    for (const lang of ["pl", "en"] as const) {
      const button = el(
        "button",
        { type: "button", class: "pd-well-btn pd-lang-button", onclick: () => setLang(lang) },
        lang.toUpperCase(),
      );
      button.dataset.lang = lang;
      this.langButtons.push(button);
      this.langGroup.append(button);
    }
    this.shell.bodyNode.append(
      this.stats,
      el("div", { class: "pd-pause-actions" }, this.resumeButton, this.newWorldButton, this.titleButton),
      el("div", { class: "pd-pause-lang" }, this.langLabel, this.langGroup),
    );
    this.root = this.shell.root;
    this.render();
    onLangChange(() => this.render());
  }

  private render(): void {
    this.resumeButton.textContent = t("pause.resume");
    this.newWorldButton.textContent = t("pause.newWorld");
    this.titleButton.textContent = t("pause.toTitle");
    this.langLabel.textContent = t("pause.lang");
    this.langGroup.setAttribute("aria-label", t("pause.lang"));
    for (const button of this.langButtons) {
      const on = button.dataset.lang === getLang();
      button.dataset.active = String(on);
      button.setAttribute("aria-pressed", String(on));
    }
    clearChildren(this.stats);
    const world = this.world;
    this.stats.hidden = !world;
    if (!world) return;
    const hud = createHudSnapshot(world);
    const values: Record<(typeof PAUSE_STATS)[number], number> = {
      "hud.year": hud.year,
      "hud.month": hud.month,
      "hud.population": hud.population,
      "hud.kingdoms": hud.kingdomCount,
      "hud.creatures": hud.creatureCount,
      "hud.buildings": hud.buildingCount,
      "hud.deaths": hud.totalDeaths,
      "hud.explosions": hud.totalExplosions,
    };
    for (const key of PAUSE_STATS) {
      this.stats.append(
        el(
          "div",
          { class: "pd-pause-stat" },
          el("dt", { class: "pd-stat-label" }, t(key)),
          el("dd", { class: "pd-stat-value pd-num", dataset: { tone: key === "hud.explosions" ? "bad" : key === "hud.year" ? "gold" : "" } }, formatNumber(values[key])),
        ),
      );
    }
  }

  open(world?: WorldState): void {
    this.world = world ?? this.world;
    this.render();
    this.shell.open();
  }

  hide(): void {
    this.shell.hide();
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

/** The card for the inspected creature, building or kingdom, docked right. */
export class InspectorModal {
  readonly root: HTMLElement;
  private readonly follow: InspectorFollow | undefined;
  private readonly portrait: HTMLElement;
  private readonly nameNode: HTMLElement;
  private readonly subNode: HTMLElement;
  private readonly closeNode: HTMLButtonElement;
  private readonly body: HTMLElement;
  private world: WorldState | null = null;
  private target: InspectTarget | null = null;
  /** A rebuild between pointer down and up would swallow the click. */
  private pointerDown = false;

  constructor(onClose: () => void, follow?: InspectorFollow) {
    this.follow = follow;
    this.portrait = el("span", { class: "pd-well pd-inspector-portrait", "aria-hidden": "true" });
    this.nameNode = el("h2", { class: "pd-inspector-name" });
    this.subNode = el("p", { class: "pd-inspector-sub" });
    this.closeNode = el(
      "button",
      { type: "button", class: "pd-inspector-close", onclick: () => onClose() },
      iconNode("ui_close", 32),
    );
    this.body = el("div", { class: "pd-inspector-body" });
    this.root = el(
      "aside",
      { class: "pd-panel pd-px pd-inspector", hidden: true },
      el(
        "div",
        { class: "pd-inspector-head" },
        this.portrait,
        el("div", { class: "pd-inspector-title" }, this.nameNode, this.subNode),
        this.closeNode,
      ),
      this.body,
    );
    this.root.addEventListener("pointerdown", () => (this.pointerDown = true));
    window.addEventListener("pointerup", () => {
      if (!this.pointerDown) return;
      this.pointerDown = false;
      queueMicrotask(() => this.render());
    });
    onLangChange(() => this.render());
  }

  update(world: WorldState, target: InspectTarget | null): void {
    this.world = world;
    this.target = target;
    if (!this.pointerDown) this.render();
    this.root.hidden = !target;
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  private head(icon: string, name: string, sub: string): void {
    if (this.portrait.dataset.icon !== icon) {
      this.portrait.dataset.icon = icon;
      this.portrait.replaceChildren(iconNode(icon, 48));
    }
    this.nameNode.textContent = name;
    this.subNode.textContent = sub;
    this.root.setAttribute("aria-label", t("inspector.title"));
    this.closeNode.setAttribute("aria-label", t("inspector.closeKey"));
    this.closeNode.title = t("inspector.closeKey");
  }

  private render(): void {
    const { world, target } = this;
    clearChildren(this.body);
    if (!world || !target) return;
    const meters = el("div", { class: "pd-inspector-meters" });
    const addMeter = (label: string, fraction: number, value?: string): void => {
      meters.append(el("div", { class: "pd-meter-row", dataset: { valued: String(value !== undefined) } },
        el("span", { class: "pd-meter-label" }, label), meter(label, fraction),
        value !== undefined ? el("span", { class: "pd-meter-value pd-num" }, value) : null));
    };
    const facts: HTMLElement[] = [];
    const fact = (label: string, value: string): void => {
      facts.push(el("div", { class: "pd-fact" }, el("dt", {}, label), el("dd", { class: "pd-num" }, value)));
    };

    const sim = simOf(world);
    const realmOf = (id: number): string => sim.kingdoms.get(id)?.name ?? t("misc.wild");
    if (target.kind === "unit") {
      const u = target.unit;
      const kindName = t(`creature.${u.kind}`);
      const home = sim.cities.get(u.cityId)?.name;
      const sub = u.kingdomId
        ? [kindName, t(`creature.${u.role}`), home ? `${home} (${realmOf(u.kingdomId)})` : realmOf(u.kingdomId)]
        : [t(`creature.${u.role}`)];
      this.head(`spawn_${u.kind}`, u.name || kindName, sub.join(" · "));
      this.body.append(el("p", { class: "pd-inspector-task" }, u.hero ? `${t("inspector.hero")} · ${t(`task.${u.task}`)}` : t(`task.${u.task}`)));
      addMeter(t("inspector.hp"), u.hp / Math.max(1, u.maxHp));
      if (u.kingdomId) {
        addMeter(t("inspector.satiety"), u.satiety / 100);
        addMeter(t("inspector.energy"), u.energy / 100);
        addMeter(t("inspector.mood"), u.mood / 100);
        addMeter(t("inspector.social"), u.social / 100);
      }
      if (u.house) fact(t("inspector.house"), u.house);
      fact(t("inspector.age"), formatNumber(Math.floor(u.age)));
      fact(t("inspector.kills"), formatNumber(u.kills));
      if (u.carryType && u.carryAmount > 0) fact(t("inspector.carry"), `${t(`res.${u.carryType}`)} +${Math.ceil(u.carryAmount)}`);
      this.body.append(meters, el("dl", { class: "pd-facts" }, ...facts));
      if (u.traits.length > 0 || u.sick > 0) {
        this.body.append(el("div", { class: "pd-chips" },
          ...(u.sick > 0 ? [chip(t("inspector.sick"), "pd-chip-bad")] : []),
          ...u.traits.map((trait) => chip(t(`creature.${trait}`)))));
      }
      if (this.follow) {
        const following = this.follow.isFollowing();
        this.body.append(
          el(
            "button",
            {
              type: "button",
              class: "pd-btn pd-px pd-inspector-follow",
              "aria-pressed": String(following),
              dataset: { active: String(following) },
              onclick: () => this.follow?.onToggle(),
            },
            t(following ? "inspector.unfollow" : "inspector.follow"),
          ),
        );
      }
    } else if (target.kind === "building") {
      const b = target.building;
      const city = sim.cities.get(b.cityId ?? 0)?.name;
      this.head("found_city", t(`building.${b.kind}`), [t(`creature.${b.race}`), city ? `${city} (${realmOf(b.kingdomId)})` : realmOf(b.kingdomId)].join(" · "));
      if (b.progress < 1) addMeter(t("inspector.building.progress"), b.progress, `${Math.floor(b.progress * 100)}%`);
      addMeter(t("inspector.hp"), b.hp / Math.max(1, b.maxHp), `${Math.ceil(b.hp)}/${b.maxHp}`);
      this.body.append(meters);
    } else {
      const k = target.kingdom;
      const epoch = epochString(k.era);
      const ruler = sim.units.get(k.kingId);
      this.head("civilizations", k.name, [t(`creature.${k.race}`), `${epoch.roman} · ${epoch.name}`].join(" · "));
      fact(t("inspector.ruler"), ruler ? ruler.name : "–");
      fact(t("inspector.house"), k.house);
      fact(t("inspector.founded"), formatNumber(k.foundedYear));
      fact(t("inspector.population"), formatNumber(k.population));
      fact(t("inspector.soldiers"), formatNumber(k.soldiers));
      fact(t("diplo.wars"), formatNumber(k.wars.length));
      this.body.append(
        el("dl", { class: "pd-facts" }, ...facts),
        el(
          "div",
          { class: "pd-chips" },
          ...(["wood", "stone", "food", "gold"] as const).map((res) => chip(`${formatNumber(Math.floor(k[res]))} ${t(`res.${res}`)}`)),
        ),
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
    this.shell = new Shell("tech.title", onClose, { size: "lg" });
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
    if (!world || world.kingdoms.length === 0) {
      body.append(el("p", { class: "pd-empty" }, t("diplo.noKingdoms")));
      return;
    }
    const kingdom = world.kingdoms.find((k) => k.id === this.selectedId) ?? world.kingdoms[0];
    if (!kingdom) return;

    const list = el("div", { class: "pd-tech-list", role: "tablist", "aria-label": t("diplo.kingdom") });
    for (const k of world.kingdoms) {
      const on = k.id === kingdom.id;
      list.append(
        el(
          "button",
          {
            type: "button",
            class: "pd-well-btn pd-tech-kingdom",
            role: "tab",
            "aria-selected": String(on),
            dataset: { active: String(on) },
            onclick: () => {
              this.selectedId = k.id;
              this.render();
            },
          },
          swatch(k.borderColor),
          el("span", { class: "pd-tech-kingdom-name" }, k.name),
          el("span", { class: "pd-tech-era" }, epochString(k.era).roman),
        ),
      );
    }

    const epoch = epochString(kingdom.era);
    const details = el("div", { class: "pd-tech-details" });
    details.append(
      el("div", { class: "pd-tech-epoch" }, `${epoch.roman} · ${epoch.name}`),
      el("p", { class: "pd-tech-epoch-desc" }, epoch.description),
    );
    if (kingdom.activeTech) {
      const active = techString(kingdom.activeTech);
      const pct = kingdom.researchProgress / Math.max(1, TECH_MAP[kingdom.activeTech].cost);
      details.append(
        el("div", { class: "pd-tech-active-label" }, `${t("tech.researching")}: ${active.name}`),
        meter(`${t("tech.researching")}: ${active.name}`, pct, 20),
      );
    }
    const researched = kingdom.researchedTechs;
    for (const branch of ["economy", "architecture", "warfare"] as const) {
      const techs = TECH_TREE.filter((tech) => tech.branch === branch);
      if (techs.length === 0) continue;
      details.append(el("h3", { class: "pd-section-label pd-tech-branch", style: `--accent: ${branchAccent(branch)}` }, branchLabel(branch)));
      const rowBox = el("div", { class: "pd-chips pd-tech-row" });
      for (const tech of techs) {
        const done = researched.includes(tech.id);
        const isActive = kingdom.activeTech === tech.id;
        const open = !done && kingdom.era >= tech.era - 1 && tech.prereqs.every((pr) => researched.includes(pr));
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

/** What the diplomacy dialog asks of the game around it. */
export interface DiplomacyContext {
  /** Called after any action so the HUD and chronicle refresh at once. */
  changed(): void;
  /** Close the dialog and centre the map on a tile. */
  showTile(tx: number, ty: number): void;
  /** The same for the place of an event. */
  showEvent(event: WorldEventLog): void;
  /** Close the dialog and arm the found-a-city power. */
  foundCity(): void;
}

type KingdomView = DiplomacySnapshot["kingdoms"][number];
type ViewId = "kingdoms" | "pacts" | "chronicle";
const VIEWS: ViewId[] = ["kingdoms", "pacts", "chronicle"];

function opinionTone(opinion: number): string {
  return opinion >= 10 ? "good" : opinion <= -10 ? "bad" : "";
}

export class DiplomacyModal {
  readonly root: HTMLElement;
  private readonly shell: Shell;
  private readonly context: DiplomacyContext;
  private readonly meta: HTMLElement;
  private readonly viewTabs = new Map<ViewId, HTMLButtonElement>();
  private readonly content: HTMLElement;
  private world: WorldState | null = null;
  private snapshot: DiplomacySnapshot | null = null;
  private view: ViewId = "kingdoms";
  private selectedId: number | null = null;
  private renderedKey = "";
  /** A rebuild between pointer down and up would swallow the click. */
  private pointerDown = false;

  constructor(onClose: () => void, context: DiplomacyContext) {
    this.context = context;
    this.shell = new Shell("diplo.heading", onClose, { size: "lg" });
    this.meta = el("p", { class: "pd-modal-meta pd-num" });
    this.shell.titleBlock.append(this.meta);
    const tabs = el("div", { class: "pd-view-tabs", role: "tablist" });
    for (const view of VIEWS) {
      const button = el("button", {
        type: "button",
        class: "pd-btn pd-px pd-view-tab",
        role: "tab",
        onclick: () => {
          this.view = view;
          this.render(true);
        },
      });
      this.viewTabs.set(view, button);
      tabs.append(button);
    }
    this.shell.titleBlock.after(tabs);
    this.content = el("div", { class: "pd-diplo-content" });
    this.shell.bodyNode.append(this.content);
    this.root = this.shell.root;
    this.root.addEventListener("pointerdown", () => (this.pointerDown = true));
    window.addEventListener("pointerup", () => {
      if (!this.pointerDown) return;
      this.pointerDown = false;
      queueMicrotask(() => this.render());
    });
    onLangChange(() => this.render(true));
  }

  update(world: WorldState, view: DiplomacySnapshot): void {
    this.world = world;
    this.snapshot = view;
    this.render();
  }

  open(): void {
    this.shell.open();
    this.render(true);
  }

  get isOpen(): boolean {
    return this.shell.isOpen;
  }

  private act(run: (sim: Sim) => unknown): void {
    if (!this.world) return;
    run(simOf(this.world));
    this.context.changed();
    this.render(true);
  }

  private button(label: string, onclick: () => void, tone: "" | "danger" = ""): HTMLElement {
    return el("button", { type: "button", class: `pd-btn pd-px pd-small-button${tone ? ` pd-btn-${tone}` : ""}`, onclick }, label);
  }

  private render(force = false): void {
    const view = this.snapshot;
    if (!view || !this.shell.isOpen) return;
    if (this.pointerDown && !force) return;
    if (!view.kingdoms.some((k) => k.id === this.selectedId)) {
      this.selectedId = view.kingdoms.find((k) => k.population > 0)?.id ?? view.kingdoms[0]?.id ?? null;
    }
    const key = JSON.stringify([this.view, this.selectedId, view, getLang()]);
    if (!force && key === this.renderedKey) return;
    this.renderedKey = key;

    this.meta.textContent = t("diplo.meta", {
      kingdoms: view.kingdoms.length,
      alliances: view.alliances.length,
      wars: view.activeWars.length,
    });
    const pacts = view.alliances.length + view.activeWars.length;
    for (const [id, button] of this.viewTabs) {
      const on = id === this.view;
      button.replaceChildren(...withFigures(id === "pacts" && pacts > 0 ? `${t("diplo.view.pacts")} (${pacts})` : t(`diplo.view.${id}`)));
      button.dataset.active = String(on);
      button.setAttribute("aria-selected", String(on));
    }

    clearChildren(this.content);
    if (this.view === "chronicle") {
      this.content.append(this.chronicle(view));
      return;
    }
    if (this.view === "pacts") {
      this.content.append(el("div", { class: "pd-diplo-columns" }, this.warsBlock(view), this.alliancesBlock(view)));
      return;
    }
    const subject = view.kingdoms.find((k) => k.id === this.selectedId) ?? null;
    if (!subject) {
      this.content.append(el("p", { class: "pd-empty" }, t("diplo.noKingdoms")));
      return;
    }
    this.content.append(
      this.kingdomTabs(view),
      this.subjectCard(subject),
      el("div", { class: "pd-diplo-columns" }, this.citiesBlock(subject), this.relationsBlock(subject, view)),
    );
  }

  private kingdomTabs(view: DiplomacySnapshot): HTMLElement {
    const row = el("div", { class: "pd-diplo-kingdoms", role: "tablist", "aria-label": t("diplo.kingdom") });
    for (const k of view.kingdoms) {
      const on = k.id === this.selectedId;
      row.append(
        el(
          "button",
          {
            type: "button",
            class: "pd-well-btn pd-diplo-kingdom",
            role: "tab",
            "aria-selected": String(on),
            dataset: { active: String(on) },
            onclick: () => {
              this.selectedId = k.id;
              this.render(true);
            },
          },
          swatch(k.color),
          el("span", { class: "pd-diplo-kingdom-name" }, k.name),
          el("span", { class: "pd-diplo-kingdom-era" }, epochString(k.era).roman),
        ),
      );
    }
    return row;
  }

  private subjectCard(k: KingdomView): HTMLElement {
    const epoch = epochString(k.era);
    const stats = el(
      "p",
      { class: "pd-diplo-subject-stats pd-num" },
      t("diplo.subjectLine", {
        population: formatNumber(k.population),
        army: formatNumber(k.armyCount),
        exhaustion: Math.round(k.warExhaustion),
      }),
    );
    if (k.allianceId !== null && k.allianceName) {
      stats.append(
        " · ",
        el("span", { class: "pd-tone-good" }, t("diplo.inAlliance", { name: k.allianceName })),
        " ",
        this.button(t("diplo.leave"), () =>
          this.act((sim) => {
            const kingdom = sim.kingdoms.get(k.id);
            if (kingdom) leaveAlliance(sim, kingdom);
          }),
        ),
      );
    }
    return el(
      "div",
      { class: "pd-well pd-diplo-subject" },
      swatch(k.color, "lg"),
      el(
        "div",
        { class: "pd-diplo-subject-info" },
        el(
          "div",
          { class: "pd-diplo-subject-head" },
          el("span", { class: "pd-diplo-subject-name" }, k.name),
          el("span", { class: "pd-diplo-subject-sub" },
            [t(`creature.${k.race}`), t(`diplo.trait.${k.diplomacyTrait}`), epoch.name].join(" · ")),
        ),
        stats,
      ),
      el(
        "button",
        { type: "button", class: "pd-btn pd-px pd-diplo-found", title: t("diplo.foundCityHint"), onclick: () => this.context.foundCity() },
        t("diplo.foundCity"),
      ),
    );
  }

  private block(title: string, hint: string, ...children: Node[]): HTMLElement {
    return el(
      "section",
      { class: "pd-diplo-block" },
      el("div", { class: "pd-diplo-block-head" }, el("h3", { class: "pd-section-label" }, ...withFigures(title)), hint ? el("span", { class: "pd-hint" }, hint) : null),
      ...children,
    );
  }

  private citiesBlock(k: KingdomView): HTMLElement {
    const cards = k.cities.map((city) => {
      const loyalty = Math.round(city.loyalty);
      return el(
        "div",
        { class: "pd-well pd-diplo-card" },
        el(
          "div",
          { class: "pd-diplo-card-head" },
          el(
            "div",
            { class: "pd-diplo-card-title" },
            el("span", { class: "pd-diplo-card-name" }, city.name),
            city.isCapital ? el("span", { class: "pd-diplo-capital" }, t("diplo.capital")) : null,
            el("span", { class: "pd-diplo-card-sub pd-num" }, t("diplo.residents", { value: formatNumber(city.population) })),
          ),
          this.button(t("diplo.show"), () => this.context.showTile(city.tx, city.ty)),
          city.isCapital
            ? null
            : this.button(t("diplo.rebel"), () =>
                this.act((sim) => {
                  const live = sim.cities.get(city.id);
                  if (live) secede(sim, live, "independence");
                }),
              "danger"),
        ),
        el(
          "div",
          { class: "pd-diplo-loyalty" },
          meter(t("diplo.loyalty", { value: loyalty }), loyalty / 100, 20),
          el("span", { class: "pd-diplo-loyalty-value pd-num", dataset: { low: String(loyalty < 30) } }, `${loyalty}%`),
        ),
      );
    });
    return this.block(
      t("diplo.citiesHead", { count: k.cities.length }),
      t("diplo.rebelHint"),
      ...(cards.length ? cards : [el("p", { class: "pd-empty" }, t("misc.none"))]),
    );
  }

  private relationsBlock(k: KingdomView, view: DiplomacySnapshot): HTMLElement {
    const alive = new Set(view.kingdoms.map((other) => other.id));
    const relations = k.relations.filter((rel) => alive.has(rel.otherId));
    const cards = relations.map((rel) => {
      const status = rel.status === "truce"
        ? t("diplo.status.truce", { year: rel.truceUntilYear })
        : t(`diplo.status.${rel.status}`);
      const pair = (run: (sim: Sim, a: Kingdom, b: Kingdom) => unknown) => () =>
        this.act((sim) => {
          const a = sim.kingdoms.get(k.id);
          const b = sim.kingdoms.get(rel.otherId);
          if (a && b) run(sim, a, b);
        });
      const buttons: HTMLElement[] = [];
      if (rel.status === "war") {
        buttons.push(this.button(t("diplo.makePeace"), pair(makePeaceBetween)));
      } else {
        if (rel.status !== "allied") {
          buttons.push(this.button(t("diplo.formAlliance"), pair(formOrJoinAlliance)));
        }
        buttons.push(this.button(t("diplo.declareWar"), pair((sim, a, b) => declareWar(sim, a, b, "conquest")), "danger"));
      }
      const factors = el("p", { class: "pd-diplo-factors" });
      rel.factors.forEach((f, i) => {
        if (i > 0) factors.append(" · ");
        factors.append(`${factorLabel(f.label)} `, el("span", { class: `pd-num pd-tone-${f.delta >= 0 ? "good" : "bad"}` }, signed(f.delta)));
      });
      const statusTone = rel.status === "war" ? "bad" : rel.status === "allied" ? "good" : "";
      return el(
        "div",
        { class: "pd-well pd-diplo-card" },
        el(
          "div",
          { class: "pd-diplo-card-head" },
          swatch(rel.otherColor),
          el("span", { class: "pd-diplo-card-name" }, rel.otherName),
          el("span", { class: "pd-diplo-card-sub" }, `${t(`creature.${rel.otherRace}`)} · `,
            el("span", { class: statusTone ? `pd-tone-${statusTone}` : "" }, status)),
          el("span", { class: `pd-diplo-opinion pd-num${opinionTone(rel.opinion) ? ` pd-tone-${opinionTone(rel.opinion)}` : ""}` }, signed(rel.opinion)),
        ),
        // Actions keep one place on every card, whatever the name length.
        el("div", { class: "pd-diplo-card-foot" }, rel.factors.length ? factors : el("span", {}), el("div", { class: "pd-diplo-card-actions" }, ...buttons)),
      );
    });
    return this.block(
      t("diplo.relationsHead", { count: relations.length }),
      t("diplo.opinionHint"),
      ...(cards.length ? cards : [el("p", { class: "pd-empty" }, t("diplo.noRelations"))]),
    );
  }

  private warsBlock(view: DiplomacySnapshot): HTMLElement {
    const name = (id: number): string => view.kingdoms.find((k) => k.id === id)?.name ?? "?";
    const cards = view.activeWars.map((war) =>
      el(
        "div",
        { class: "pd-well pd-diplo-card" },
        el(
          "div",
          { class: "pd-diplo-card-head" },
          el("span", { class: "pd-diplo-card-name" }, war.name),
          el("span", { class: "pd-diplo-card-sub" }, el("span", { class: "pd-tone-bad" }, t(`diplo.warKind.${war.kind}`)), ` · ${war.startedYear}`),
        ),
        el(
          "div",
          { class: "pd-diplo-card-foot" },
          el(
            "p",
            { class: "pd-diplo-factors" },
            `${t("diplo.versus", { attackers: war.attackers.map(name).join(", "), defenders: war.defenders.map(name).join(", ") })} · ` +
              t("diplo.losses", { attackers: war.attackerCasualties, defenders: war.defenderCasualties }),
          ),
          el("div", { class: "pd-diplo-card-actions" },
            this.button(t("diplo.makePeace"), () => this.act((sim) => makePeaceForWar(sim, war)))),
        ),
      ),
    );
    return this.block(t("diplo.wars"), "", ...(cards.length ? cards : [el("p", { class: "pd-empty" }, t("misc.none"))]));
  }

  private alliancesBlock(view: DiplomacySnapshot): HTMLElement {
    const name = (id: number): string => view.kingdoms.find((k) => k.id === id)?.name ?? "?";
    const cards = view.alliances.map((alliance) =>
      el(
        "div",
        { class: "pd-well pd-diplo-card" },
        el(
          "div",
          { class: "pd-diplo-card-head" },
          swatch(alliance.color),
          el("span", { class: "pd-diplo-card-name" }, alliance.name),
          el("span", { class: "pd-diplo-card-sub pd-num" }, String(alliance.foundedYear)),
        ),
        el("p", { class: "pd-diplo-factors" }, alliance.memberIds.map(name).join(", ")),
      ),
    );
    return this.block(t("diplo.allies"), "", ...(cards.length ? cards : [el("p", { class: "pd-empty" }, t("misc.none"))]));
  }

  private chronicle(view: DiplomacySnapshot): HTMLElement {
    if (view.recentEvents.length === 0) return el("p", { class: "pd-empty" }, t("diplo.noEvents"));
    return el(
      "ol",
      { class: "pd-well pd-chronicle" },
      ...view.recentEvents.map((event) =>
        el(
          "li",
          { class: "pd-chronicle-row", dataset: { kind: event.kind, weight: String(event.weight) } },
          el("span", { class: "pd-chronicle-year pd-num" }, `${t("hud.eventYear")} ${event.year}`),
          el("span", { class: "pd-chronicle-text" }, eventText(event)),
          event.x >= 0 ? this.button(t("diplo.show"), () => this.context.showEvent(event)) : null,
        ),
      ),
    );
  }
}
