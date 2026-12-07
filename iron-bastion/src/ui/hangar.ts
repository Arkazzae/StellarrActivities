/**
 * The HQ dock: frame, parts and storage.
 *
 * The left column picks the frame and the slot, the middle shows the tank and
 * what a change does to its mass, speed and armour, and the right lists the
 * parts that fit the slot with one action for the chosen one. Storage runs
 * along the bottom. Every preview runs the same pure dock rules the engine
 * applies, so what the dock promises is what the click does.
 */

import { FRAME_NAMES, PART_NAMES } from "../game/battleText.ts";
import { BASE_INSTANT_REPAIR_COST } from "../game/evolution.ts";
import {
  applyDockCommand,
  deriveMods,
  dismantleValue,
  FRAME_LIST,
  FRAME_SPECS,
  partAvailability,
  partsForSlot,
  PART_SPECS,
  RADAR_VISION_BONUS,
  SLOT_LIST,
  STORAGE_SLOTS,
  type DockCommand,
  type DockResult,
  type FrameId,
  type Loadout,
  type PartId,
  type SlotId,
  type TankMods,
  type Workshop,
} from "../game/parts.ts";
import {
  TANK_CLASSES,
  TANK_EMBLEM_LIST,
  TANK_PAINT_LIST,
  type Faction,
  type TankClassId,
  type TankCustomization,
} from "../game/types.ts";
import { el, svg } from "./dom.ts";
import { frameIconSvg, partIconSvg } from "./partIcons.ts";
import { fmt, getLang, T } from "./i18n.ts";
import { TankPreview } from "./tankPreview.ts";

/** Everything the dock needs about the tank it is fitting. */
export interface DockView {
  workshop: Workshop;
  /** Factions whose frame blueprints this side holds. */
  blueprints: readonly Faction[];
  scrap: number;
  tankClass: TankClassId;
  hp: number;
  maxHp: number;
  /** Class armour before parts, for the stat tiles. */
  baseMaxHp: number;
  customization: TankCustomization;
  inBaseZone: boolean;
  /** False in a network match: the paint comes from the lobby there. */
  canPaint?: boolean;
}

export interface HangarCallbacks {
  onClose: () => void;
  onCommand: (cmd: DockCommand) => void;
  onModifyTank: (next: TankCustomization) => void;
}

type Focus =
  | { kind: "slot"; slot: SlotId; socket: number }
  | { kind: "frame"; frame: FrameId }
  | { kind: "paint" };

const MK_LABEL: Record<1 | 2 | 3, string> = { 1: "MK I", 2: "MK II", 3: "MK III" };

export class HangarModal {
  private readonly root: HTMLElement;
  private readonly callbacks: HangarCallbacks;
  private preview: TankPreview | null = null;
  private view: DockView | null = null;
  private open = false;
  private focus: Focus = { kind: "slot", slot: "gun", socket: 0 };
  /** The part picked in the list for the focused slot; null is an empty socket. */
  private candidate: PartId | null = null;

  constructor(root: HTMLElement, callbacks: HangarCallbacks) {
    this.root = root;
    this.callbacks = callbacks;
  }

  get isOpen(): boolean {
    return this.open;
  }

  show(view: DockView): void {
    this.open = true;
    this.view = view;
    this.focusSlot("gun", 0);
    this.render();
  }

  /** New dock state from the engine (a command landed, scrap changed). Keeps the focus. */
  update(view: DockView): void {
    if (!this.open) return;
    this.view = view;
    if (this.focus.kind === "slot") {
      const sockets = FRAME_SPECS[view.workshop.loadout.frame].sockets;
      if (this.focus.slot === "elec" && this.focus.socket >= sockets) this.focusSlot("elec", 0);
    }
    this.render();
  }

  hide(): void {
    this.open = false;
    this.view = null;
    this.preview?.destroy();
    this.preview = null;
    this.root.replaceChildren();
  }

  refreshLang(): void {
    if (this.open && this.view) this.render();
  }

  private focusSlot(slot: SlotId, socket: number): void {
    this.focus = { kind: "slot", slot, socket };
    this.candidate = this.view ? mountedIn(this.view.workshop.loadout, slot, socket) : null;
  }

  private send(cmd: DockCommand): void {
    this.callbacks.onCommand(cmd);
  }

  // ------------------------------------------------------------ render ---

  private render(): void {
    const view = this.view;
    if (!view) return;
    const t = T();
    const lang = getLang();
    const ws = view.workshop;
    const lo = ws.loadout;
    const frameSpec = FRAME_SPECS[lo.frame];
    const ctx = { scrap: view.scrap, blueprints: view.blueprints };
    const now = deriveMods(lo);

    // What the focused choice would do, and the loadout it would leave.
    let cmd: DockCommand | null = null;
    let afterLoadout: Loadout = lo;
    if (this.focus.kind === "slot") {
      const { slot, socket } = this.focus;
      const current = mountedIn(lo, slot, socket);
      if (this.candidate !== current) {
        if (this.candidate === null) cmd = { kind: "unmount", socket };
        else cmd = slot === "elec" ? { kind: "mount", slot, socket, part: this.candidate } : { kind: "mount", slot, part: this.candidate };
        afterLoadout = withPart(lo, slot, socket, this.candidate);
      }
    } else if (this.focus.kind === "frame" && this.focus.frame !== lo.frame) {
      cmd = { kind: "frame", frame: this.focus.frame };
      afterLoadout = withFrame(lo, this.focus.frame);
    }
    const result: DockResult | null = cmd ? applyDockCommand(ws, ctx, cmd) : null;
    const after = deriveMods(afterLoadout);
    const changed = cmd !== null;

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
              { class: "ib-hangar-tier-chip", style: { borderColor: frameSpec.accentHex, color: frameSpec.accentHex } },
              `${FRAME_NAMES[lang][lo.frame]} · ${MK_LABEL[frameSpec.tier]}`,
            ),
          ),
          el("p", { class: "ib-hangar-subtitle" }, view.inBaseZone ? t.hangar.subtitle : t.hangar.awayNote),
        ),
      ),
      el(
        "div",
        { class: "ib-hangar-head-right" },
        el(
          "div",
          { class: "ib-hangar-scrap" },
          el("span", { class: "ib-hangar-scrap-label" }, t.hangar.scrap),
          el("span", { class: "ib-hangar-scrap-value", dataset: { testid: "hangar-scrap" } }, String(view.scrap)),
        ),
        el(
          "button",
          {
            type: "button",
            class: "ib-hangar-close",
            dataset: { testid: "hangar-close-btn" },
            onclick: () => this.callbacks.onClose(),
          },
          `${t.hangar.close} [B]`,
        ),
      ),
    );

    const previewHost = el("div", { class: "ib-preview-host ib-dk-preview" });
    const body = el(
      "div",
      { class: "ib-dk-body" },
      this.renderLeft(view, ctx),
      this.renderMiddle(view, previewHost, now, after, changed),
      this.renderRight(view, result, after),
    );

    const panel = el(
      "div",
      {
        class: "ib-hangar-panel ib-dk-panel",
        role: "dialog",
        "aria-modal": "true",
        "aria-label": t.hangar.regionLabel,
        dataset: { testid: "base-hangar-modal" },
      },
      header,
      body,
      this.renderStorage(view),
    );
    this.root.replaceChildren(el("div", { class: "ib-hangar-backdrop" }, panel));

    this.preview?.destroy();
    this.preview = new TankPreview(previewHost, view.customization, view.tankClass, after);
  }

  /** Frames on top, the tank's slots under them. */
  private renderLeft(view: DockView, ctx: { scrap: number; blueprints: readonly Faction[] }): HTMLElement {
    const t = T();
    const lang = getLang();
    const ws = view.workshop;
    const lo = ws.loadout;

    const frameButton = (id: FrameId): HTMLElement => {
      const spec = FRAME_SPECS[id];
      const mounted = lo.frame === id;
      const selected = this.focus.kind === "frame" && this.focus.frame === id;
      const res = mounted ? null : applyDockCommand(ws, ctx, { kind: "frame", frame: id });
      let status: string;
      let tone = "";
      if (mounted) {
        status = t.hangar.frameMounted;
        tone = " ib-dk-ok";
      } else if (res?.ok) {
        status = ws.builtFrames.includes(id) ? t.hangar.frameSwitchFree : fmt(t.hangar.frameBuild, spec.buildCost);
        if (!ws.builtFrames.includes(id)) tone = " ib-dk-accent";
      } else if (res?.reason === "capacity") {
        status = fmt(t.hangar.frameTooHeavy, num(deriveMods(lo).partsMass), num(spec.capacity));
        tone = " ib-dk-bad";
      } else if (res?.reason === "scrap") {
        status = fmt(t.hangar.frameBuild, spec.buildCost);
        tone = " ib-dk-dim";
      } else {
        status = frameLockLine(id);
        tone = " ib-dk-dim";
      }
      return el(
        "button",
        {
          type: "button",
          class: `ib-dk-frame${mounted ? " ib-dk-frame-on" : ""}${selected ? " ib-dk-sel" : ""}`,
          style: { borderBottomColor: mounted ? spec.accentHex : "" },
          dataset: { testid: `dock-frame-${id}` },
          onclick: () => {
            this.focus = { kind: "frame", frame: id };
            this.render();
          },
        },
        partIcon(frameIconSvg(id, spec.accentHex), "ib-dk-ico-frame"),
        // Rows group the tiers; only the lone MK I row has room to say so.
        el(
          "span",
          { class: "ib-dk-frame-name" },
          FRAME_NAMES[lang][id],
          spec.tier === 1 ? el("span", { class: "ib-dk-frame-mk" }, MK_LABEL[spec.tier]) : null,
        ),
        el("span", { class: `ib-dk-frame-status${tone}` }, status),
      );
    };

    const tier = (n: 1 | 2 | 3) => FRAME_LIST.filter((id) => FRAME_SPECS[id].tier === n);
    const frames = el(
      "div",
      { class: "ib-dk-frames" },
      ...tier(1).map(frameButton),
      el("div", { class: "ib-dk-frame-row" }, ...tier(2).map(frameButton)),
      el("div", { class: "ib-dk-frame-row" }, ...tier(3).map(frameButton)),
    );

    const slotButton = (slot: SlotId, socket: number): HTMLElement => {
      const part = mountedIn(lo, slot, socket);
      const selected = this.focus.kind === "slot" && this.focus.slot === slot && this.focus.socket === socket;
      const label =
        slot === "elec" ? fmt(t.hangar.socketOf, socket + 1, lo.elec.length) : t.hangar.slots[slot];
      return el(
        "button",
        {
          type: "button",
          class: `ib-dk-slot${selected ? " ib-dk-sel" : ""}`,
          dataset: { testid: `dock-slot-${slot}${slot === "elec" ? `-${socket}` : ""}` },
          onclick: () => {
            this.focusSlot(slot, socket);
            this.render();
          },
        },
        part ? partIcon(partIconSvg(part)) : el("span", { class: "ib-dk-ico ib-dk-ico-empty" }),
        el(
          "span",
          { class: "ib-dk-slot-text" },
          el("span", { class: "ib-dk-slot-label" }, label),
          el("span", { class: "ib-dk-slot-part" }, part ? PART_NAMES[lang][part] : t.hangar.emptySocket),
        ),
        el("span", { class: "ib-dk-mass" }, fmt(t.hangar.tonnes, num(part ? PART_SPECS[part].mass : 0))),
      );
    };

    const slots: HTMLElement[] = [];
    for (const slot of SLOT_LIST) {
      if (slot === "elec") lo.elec.forEach((_, i) => slots.push(slotButton("elec", i)));
      else slots.push(slotButton(slot, 0));
    }

    return el(
      "div",
      { class: "ib-dk-col" },
      el("h3", { class: "ib-dk-h" }, t.hangar.frameHeading),
      frames,
      el("h3", { class: "ib-dk-h" }, t.hangar.slotsHeading),
      el("div", { class: "ib-dk-slots" }, ...slots),
    );
  }

  /** The tank, the mass against the frame's capacity, the stats and the base services. */
  private renderMiddle(
    view: DockView,
    previewHost: HTMLElement,
    now: TankMods,
    after: TankMods,
    changed: boolean,
  ): HTMLElement {
    const t = T();
    const lang = getLang();
    const cls = TANK_CLASSES[view.tankClass];
    const afterFrame = this.focus.kind === "frame" ? this.focus.frame : view.workshop.loadout.frame;

    const over = after.partsMass > after.capacity + 1e-9;
    const span = Math.max(after.capacity, after.partsMass, now.partsMass) + 1;
    const pct = (x: number) => `${Math.round((x / span) * 1000) / 10}%`;
    const base = Math.min(now.partsMass, after.partsMass);
    const grow = after.partsMass > now.partsMass;
    const massBar = el(
      "div",
      { class: "ib-dk-massbar" },
      el(
        "div",
        { class: "ib-dk-bar-head" },
        el(
          "span",
          {},
          fmt(changed ? t.hangar.partsMassAfter : t.hangar.partsMass, num(after.partsMass)),
        ),
        el(
          "span",
          { class: over ? "ib-dk-bad" : "ib-dk-dim" },
          over ? fmt(t.hangar.overBy, num(after.partsMass - after.capacity)) : fmt(t.hangar.capacity, num(after.capacity)),
        ),
      ),
      el(
        "div",
        { class: "ib-dk-bar" },
        el("span", { class: "ib-dk-bar-base", style: { width: pct(base) } }),
        el("span", {
          class: `ib-dk-bar-delta${grow ? (over ? " ib-dk-bar-over" : " ib-dk-bar-grow") : ""}`,
          style: { left: pct(base), width: pct(Math.abs(after.partsMass - now.partsMass)) },
        }),
        el("span", { class: "ib-dk-bar-cap", style: { left: pct(after.capacity) } }),
      ),
      el(
        "p",
        { class: "ib-dk-line" },
        fmt(
          t.hangar.massLine,
          num(FRAME_SPECS[afterFrame].mass),
          num(after.partsMass),
          num(after.totalMass),
          after.horsepower,
          num(after.kmPerTonne),
        ),
      ),
    );

    const tile = (label: string, a: number, b: number, show: (x: number) => string, higherIsBetter: boolean) => {
      const diff = Math.abs(a - b) > 1e-9;
      const better = higherIsBetter ? b > a : b < a;
      return el(
        "div",
        { class: "ib-dk-stat" },
        el("span", { class: "ib-dk-stat-label" }, label),
        el("span", { class: `ib-dk-stat-val${diff ? (better ? " ib-dk-better" : " ib-dk-bad") : ""}` }, show(b)),
        el("span", { class: "ib-dk-stat-was" }, diff ? fmt(t.hangar.was, show(a)) : ""),
      );
    };
    const vision = (m: TankMods) => cls.vision360 + m.radarLevel * RADAR_VISION_BONUS;
    const stats = el(
      "div",
      { class: "ib-dk-stats" },
      tile(t.hangar.statArmor, view.baseMaxHp + now.hpBonus, view.baseMaxHp + after.hpBonus, (x) => String(x), true),
      tile(t.hangar.statSpeed, now.speedFactor, after.speedFactor, (x) => `${Math.round(x * 100)}%`, true),
      tile(t.hangar.statReload, now.reloadMult, after.reloadMult, (x) => `×${num(x)}`, false),
      tile(t.hangar.statVision, vision(now), vision(after), (x) => num(x), true),
    );

    const needsRepair = view.hp < view.maxHp;
    const canRepair = needsRepair && view.inBaseZone && view.scrap >= BASE_INSTANT_REPAIR_COST;
    const services = el(
      "div",
      { class: "ib-dk-services" },
      el(
        "button",
        {
          type: "button",
          class: `ib-dk-btn${canRepair ? " ib-dk-btn-go" : ""}`,
          disabled: canRepair ? null : true,
          dataset: { testid: "hangar-repair-btn" },
          onclick: () => this.send({ kind: "repair" }),
        },
        el("span", {}, needsRepair ? t.hangar.repairFull : fmt(t.hangar.repairDone, view.hp, view.maxHp)),
        needsRepair ? el("span", { class: "ib-dk-price" }, fmt(t.hangar.priceScrap, BASE_INSTANT_REPAIR_COST)) : null,
      ),
      view.canPaint === false
        ? null
        : el(
        "button",
        {
          type: "button",
          class: `ib-dk-btn${this.focus.kind === "paint" ? " ib-dk-sel" : ""}`,
          dataset: { testid: "hangar-paint-btn" },
          onclick: () => {
            if (this.focus.kind === "paint") this.focusSlot("gun", 0);
            else this.focus = { kind: "paint" };
            this.render();
          },
        },
        this.focus.kind === "paint" ? t.hangar.partsButton : t.hangar.paintButton,
      ),
    );

    return el(
      "div",
      { class: "ib-dk-col ib-dk-mid" },
      previewHost,
      el(
        "div",
        { class: "ib-dk-tankline" },
        el("span", { class: "ib-dk-tankname" }, T().classes[view.tankClass].name),
        el(
          "span",
          { class: changed ? "ib-dk-accent" : "ib-dk-dim" },
          `${FRAME_NAMES[lang][afterFrame]} ${MK_LABEL[FRAME_SPECS[afterFrame].tier]} · ${changed ? t.hangar.previewAfter : t.hangar.previewNow}`,
        ),
      ),
      massBar,
      stats,
      services,
    );
  }

  /** The candidates for the focused slot with one action, the frame card, or the paint shop. */
  private renderRight(view: DockView, result: DockResult | null, after: TankMods): HTMLElement {
    if (this.focus.kind === "paint") return this.renderPaint(view);
    if (this.focus.kind === "frame") return this.renderFrameCard(view, this.focus.frame, result, after);
    const t = T();
    const lang = getLang();
    const ws = view.workshop;
    const lo = ws.loadout;
    const { slot, socket } = this.focus;
    const current = mountedIn(lo, slot, socket);

    const statusOf = (id: PartId): { text: string; tone: string; dimName: boolean } => {
      if (id === current) return { text: t.hangar.mounted, tone: " ib-dk-ok", dimName: false };
      const where = partAvailability(ws, id);
      switch (where) {
        case "mounted":
          return { text: t.hangar.mounted, tone: " ib-dk-dim", dimName: false };
        case "stored":
          return { text: t.hangar.inStorage, tone: " ib-dk-accent", dimName: false };
        case "factory":
          return { text: t.hangar.factoryFree, tone: "", dimName: false };
        case "catalog": {
          const price = PART_SPECS[id].price ?? 0;
          return { text: fmt(t.hangar.priceScrap, price), tone: price <= view.scrap ? "" : " ib-dk-dim", dimName: false };
        }
        case "wreck":
          return { text: t.wreckOf[PART_SPECS[id].wreck ?? "scout"], tone: " ib-dk-dim", dimName: true };
      }
    };

    const rows: HTMLElement[] = [];
    const row = (id: PartId | null) => {
      const selected = this.candidate === id;
      const st = id
        ? statusOf(id)
        : current === null
          ? { text: t.hangar.mounted, tone: " ib-dk-ok", dimName: false }
          : { text: t.hangar.removeCurrent, tone: "", dimName: false };
      rows.push(
        el(
          "button",
          {
            type: "button",
            class: `ib-dk-cand${selected ? " ib-dk-sel" : ""}`,
            dataset: { testid: `dock-part-${id ?? "empty"}` },
            onclick: () => {
              this.candidate = id;
              this.render();
            },
          },
          id ? partIcon(partIconSvg(id)) : el("span", { class: "ib-dk-ico ib-dk-ico-empty" }),
          el(
            "span",
            { class: "ib-dk-cand-text" },
            el("span", { class: `ib-dk-cand-name${st.dimName ? " ib-dk-dim" : ""}` }, id ? PART_NAMES[lang][id] : t.hangar.emptySocket),
            el("span", { class: "ib-dk-cand-fx" }, id ? t.parts[id] : t.hangar.emptySocketFx),
          ),
          el("span", { class: "ib-dk-mass" }, fmt(t.hangar.tonnes, num(id ? PART_SPECS[id].mass : 0))),
          el("span", { class: `ib-dk-cand-status${st.tone}` }, st.text),
        ),
      );
    };
    for (const id of partsForSlot(slot)) row(id);
    if (slot === "elec") row(null);

    // The one action for the picked part.
    const cand = this.candidate;
    const candName = cand ? PART_NAMES[lang][cand] : t.hangar.emptySocket;
    const oldLine =
      current === null
        ? t.hangar.oldEmpty
        : PART_SPECS[current].factory
          ? fmt(t.hangar.oldFactory, PART_NAMES[lang][current])
          : fmt(t.hangar.oldToStorage, PART_NAMES[lang][current]);
    let label: string;
    let note: string;
    let tone: "go" | "off" | "danger" = "off";
    if (!result) {
      label = t.hangar.mounted;
      note = fmt(t.hangar.actMountedNote, cand ? t.parts[cand] : t.hangar.emptySocketFx);
    } else if (result.ok) {
      tone = "go";
      if (cand === null) {
        label = fmt(t.hangar.actUnmount, current ? PART_NAMES[lang][current] : "");
        note = fmt(t.hangar.actUnmountNote, current ? PART_NAMES[lang][current] : "");
      } else if (result.event === "bought") {
        label = fmt(t.hangar.actBuy, PART_SPECS[cand].price ?? 0);
        note = oldLine;
      } else {
        label = ws.storage.includes(cand) ? t.hangar.actFromStorage : t.hangar.actFree;
        note = oldLine;
      }
    } else {
      switch (result.reason) {
        case "not_owned":
          label = t.hangar.actWreckOnly;
          note = fmt(t.hangar.actWreckNote, cand ? t.wreckOf[PART_SPECS[cand].wreck ?? "scout"] : "");
          break;
        case "capacity":
          tone = "danger";
          label = fmt(t.hangar.actTooHeavy, num(after.partsMass - after.capacity));
          note = t.hangar.actTooHeavyNote;
          break;
        case "scrap": {
          const price = cand ? (PART_SPECS[cand].price ?? 0) : 0;
          label = fmt(t.hangar.actShortScrap, price - view.scrap);
          note = fmt(t.hangar.actCatalogNote, price);
          break;
        }
        case "storage_full":
          label = t.hangar.actStorageFull;
          note = fmt(t.hangar.actStorageFullNote, current ? PART_NAMES[lang][current] : "");
          break;
        case "duplicate":
          label = t.hangar.actDuplicate;
          note = t.hangar.actDuplicateNote;
          break;
        default:
          label = t.hangar.mounted;
          note = "";
      }
    }
    const cmd = this.slotCommand();
    const canAct = tone === "go" && view.inBaseZone && cmd !== null;
    if (tone === "go" && !view.inBaseZone) note = t.hangar.awayNote;
    const stored = cand !== null && ws.storage.includes(cand);

    const card = el(
      "div",
      { class: "ib-dk-act" },
      el(
        "div",
        { class: "ib-dk-act-head" },
        el("span", { class: "ib-dk-act-title" }, cand ? partIcon(partIconSvg(cand), "ib-dk-ico-lg") : null, candName),
        stored && cand
          ? el(
              "button",
              {
                type: "button",
                class: "ib-dk-link",
                disabled: view.inBaseZone ? null : true,
                dataset: { testid: "dock-scrap-btn" },
                onclick: () => {
                  this.candidate = current;
                  this.send({ kind: "dismantle", part: cand });
                },
              },
              fmt(t.hangar.scrapIt, dismantleValue(cand)),
            )
          : null,
      ),
      el("p", { class: "ib-dk-act-note" }, note),
      el(
        "button",
        {
          type: "button",
          class: `ib-dk-act-btn ib-dk-act-${tone}`,
          disabled: canAct ? null : true,
          dataset: { testid: "dock-action-btn" },
          onclick: () => {
            if (cmd) this.send(cmd);
          },
        },
        label,
      ),
    );

    return el(
      "div",
      { class: "ib-dk-col ib-dk-right" },
      el(
        "div",
        { class: "ib-dk-righthead" },
        el("h3", { class: "ib-dk-h" }, slot === "elec" ? fmt(t.hangar.socketOf, socket + 1, lo.elec.length) : t.hangar.slots[slot]),
        el("span", { class: "ib-dk-note" }, t.hangar.slotNotes[slot]),
      ),
      el("div", { class: "ib-dk-cands" }, ...rows),
      card,
    );
  }

  private slotCommand(): DockCommand | null {
    const view = this.view;
    if (!view || this.focus.kind !== "slot") return null;
    const { slot, socket } = this.focus;
    const current = mountedIn(view.workshop.loadout, slot, socket);
    if (this.candidate === current) return null;
    if (this.candidate === null) return { kind: "unmount", socket };
    return slot === "elec"
      ? { kind: "mount", slot, socket, part: this.candidate }
      : { kind: "mount", slot, part: this.candidate };
  }

  private renderFrameCard(view: DockView, id: FrameId, result: DockResult | null, after: TankMods): HTMLElement {
    const t = T();
    const lang = getLang();
    const spec = FRAME_SPECS[id];
    const ws = view.workshop;
    const extras: string[] = [];
    if (spec.hpBonus > 0) extras.push(fmt(t.hangar.frameExtraHp, spec.hpBonus));
    if (spec.repairAura) extras.push(t.hangar.frameExtraRepair);
    if (spec.jammer) extras.push(t.hangar.frameExtraJammer);
    if (spec.dashRam) extras.push(t.hangar.frameExtraRam);

    let label: string;
    let note: string;
    let tone: "go" | "off" | "danger" = "off";
    if (!result) {
      label = t.hangar.frameMounted;
      note = t.hangar.frameSwitchNote;
    } else if (result.ok) {
      tone = "go";
      label = result.event === "built" ? fmt(t.hangar.frameActBuild, spec.buildCost) : t.hangar.frameActSwitch;
      note = t.hangar.frameSwitchNote;
    } else if (result.reason === "capacity") {
      tone = "danger";
      label = fmt(t.hangar.actTooHeavy, num(after.partsMass - after.capacity));
      note = t.hangar.frameTooHeavyNote;
    } else if (result.reason === "scrap") {
      label = fmt(t.hangar.actShortScrap, spec.buildCost - view.scrap);
      note = frameLockLine(id);
    } else if (result.reason === "storage_full") {
      label = t.hangar.actStorageFull;
      note = t.hangar.frameSwitchNote;
    } else {
      label = t.hangar.frameActLocked;
      note = frameLockNote(id);
    }
    if (tone === "go" && !view.inBaseZone) note = t.hangar.awayNote;
    const canAct = tone === "go" && view.inBaseZone;

    return el(
      "div",
      { class: "ib-dk-col ib-dk-right" },
      el(
        "div",
        { class: "ib-dk-righthead" },
        el("h3", { class: "ib-dk-h", style: { color: spec.accentHex } }, `${FRAME_NAMES[lang][id]} ${MK_LABEL[spec.tier]}`),
        el("span", { class: "ib-dk-note" }, fmt(t.hangar.frameInfo, num(spec.mass), num(spec.capacity), spec.sockets)),
      ),
      el(
        "div",
        { class: "ib-dk-framecard" },
        el("p", { class: "ib-dk-framecard-line" }, extras.length > 0 ? extras.join(", ") : fmt(t.hangar.frameInfo, num(spec.mass), num(spec.capacity), spec.sockets)),
        el("p", { class: "ib-dk-framecard-line ib-dk-dim" }, ws.builtFrames.includes(id) || id === "field" ? t.hangar.frameSwitchFree : frameLockLine(id)),
      ),
      el(
        "div",
        { class: "ib-dk-act" },
        el(
          "div",
          { class: "ib-dk-act-head" },
          el("span", { class: "ib-dk-act-title" }, partIcon(frameIconSvg(id, spec.accentHex), "ib-dk-ico-frame-lg"), FRAME_NAMES[lang][id]),
        ),
        el("p", { class: "ib-dk-act-note" }, note),
        el(
          "button",
          {
            type: "button",
            class: `ib-dk-act-btn ib-dk-act-${tone}`,
            disabled: canAct ? null : true,
            dataset: { testid: "dock-frame-action-btn" },
            onclick: () => this.send({ kind: "frame", frame: id }),
          },
          label,
        ),
      ),
    );
  }

  private renderPaint(view: DockView): HTMLElement {
    const t = T();
    const cust = view.customization;
    return el(
      "div",
      { class: "ib-dk-col ib-dk-right" },
      el(
        "div",
        { class: "ib-dk-righthead" },
        el("h3", { class: "ib-dk-h" }, t.hangar.camoHeading),
        el("span", { class: "ib-dk-note" }, t.hangar.camoNote),
      ),
      el(
        "div",
        { class: "ib-option-grid ib-option-grid-3" },
        ...TANK_PAINT_LIST.map((paintId) =>
          el(
            "button",
            {
              type: "button",
              class: `ib-option-btn ib-option-camo${cust.paint === paintId ? " ib-option-active" : ""}`,
              dataset: { testid: `hangar-paint-${paintId}` },
              onclick: () => this.callbacks.onModifyTank({ ...cust, paint: paintId }),
            },
            el("span", { class: "ib-option-swatch", style: { backgroundColor: paintSwatch(paintId) } }),
            el("span", { class: "ib-option-name" }, t.paints[paintId]),
          ),
        ),
      ),
      el("h3", { class: "ib-dk-h" }, t.hangar.emblemHeading),
      el(
        "div",
        { class: "ib-option-grid ib-option-grid-4" },
        ...TANK_EMBLEM_LIST.map((embId) =>
          el(
            "button",
            {
              type: "button",
              class: `ib-option-btn ib-option-emblem${cust.emblem === embId ? " ib-option-active" : ""}`,
              onclick: () => this.callbacks.onModifyTank({ ...cust, emblem: embId }),
            },
            el("span", { class: "ib-option-name" }, t.emblems[embId]),
          ),
        ),
      ),
    );
  }

  private renderStorage(view: DockView): HTMLElement {
    const t = T();
    const lang = getLang();
    const ws = view.workshop;
    const cells: HTMLElement[] = [];
    for (let i = 0; i < STORAGE_SLOTS; i++) {
      const id = ws.storage[i];
      if (!id) {
        cells.push(el("div", { class: "ib-dk-store ib-dk-store-free" }, t.hangar.storageFree));
        continue;
      }
      const spec = PART_SPECS[id];
      const selected = this.focus.kind === "slot" && this.candidate === id;
      cells.push(
        el(
          "button",
          {
            type: "button",
            class: `ib-dk-store${selected ? " ib-dk-sel" : ""}`,
            dataset: { testid: `dock-store-${i}` },
            onclick: () => {
              const lo = ws.loadout;
              const socket = spec.slot === "elec" ? Math.max(0, lo.elec.indexOf(null)) : 0;
              this.focusSlot(spec.slot, socket);
              this.candidate = id;
              this.render();
            },
          },
          partIcon(partIconSvg(id)),
          el(
            "span",
            { class: "ib-dk-store-text" },
            el("span", { class: "ib-dk-store-name" }, PART_NAMES[lang][id]),
            el("span", { class: "ib-dk-store-sub" }, `${fmt(t.hangar.tonnes, num(spec.mass))}, ${t.hangar.slots[spec.slot].toLowerCase()}`),
          ),
        ),
      );
    }
    return el(
      "div",
      { class: "ib-dk-storage" },
      el(
        "span",
        { class: "ib-dk-storage-title" },
        t.hangar.storageHeading,
        el("span", { class: "ib-dk-storage-count" }, `${ws.storage.length}/${STORAGE_SLOTS}`),
      ),
      el("div", { class: "ib-dk-store-grid" }, ...cells),
    );
  }
}

/** A pixel icon in its framed tile. */
function partIcon(markup: string, extra = ""): HTMLElement {
  const holder = svg(markup);
  holder.className = `ib-dk-ico${extra ? ` ${extra}` : ""}`;
  return holder;
}

/** The part in a slot (or electronics socket); null for an empty socket. */
function mountedIn(lo: Loadout, slot: SlotId, socket: number): PartId | null {
  return slot === "elec" ? (lo.elec[socket] ?? null) : lo[slot];
}

/** The loadout with one part swapped, checks skipped: the dock shows over-capacity too. */
function withPart(lo: Loadout, slot: SlotId, socket: number, part: PartId | null): Loadout {
  const next: Loadout = { ...lo, elec: [...lo.elec] };
  if (slot === "elec") next.elec[socket] = part;
  else if (part) next[slot] = part;
  return next;
}

/** The loadout on another frame, electronics trimmed to its sockets. */
function withFrame(lo: Loadout, frame: FrameId): Loadout {
  const sockets = FRAME_SPECS[frame].sockets;
  const elec = lo.elec.slice(0, sockets);
  while (elec.length < sockets) elec.push(null);
  return { ...lo, frame, elec };
}

/** Where a locked frame's blueprint comes from, for its status line. */
function frameLockLine(id: FrameId): string {
  const t = T();
  const lang = getLang();
  const spec = FRAME_SPECS[id];
  if (spec.blueprint) return fmt(t.hangar.frameBlueprintFrom, t.factions[spec.blueprint]);
  if (spec.parents) return fmt(t.hangar.frameNeedsPlans, FRAME_NAMES[lang][spec.parents[0]], FRAME_NAMES[lang][spec.parents[1]]);
  return "";
}

function frameLockNote(id: FrameId): string {
  const t = T();
  const lang = getLang();
  const spec = FRAME_SPECS[id];
  if (spec.blueprint) return fmt(t.hangar.frameLockedMk2, t.factions[spec.blueprint]);
  if (spec.parents) return fmt(t.hangar.frameLockedMk3, FRAME_NAMES[lang][spec.parents[0]], FRAME_NAMES[lang][spec.parents[1]]);
  return "";
}

/** One decimal, with the locale's separator. */
function num(x: number): string {
  const rounded = String(Math.round(x * 10) / 10);
  return getLang() === "pl" ? rounded.replace(".", ",") : rounded;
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

