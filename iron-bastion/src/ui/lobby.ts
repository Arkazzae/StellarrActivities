/**
 * The multiplayer lobby: mode choice, faction pick, the ready roster and the
 * host's start button. Lives on the title screen beside the launch stage and
 * mirrors the MatchNet roster through a view callback, so it never owns
 * match state itself.
 */

import { ALL_FACTIONS, FACTION_META, type Faction } from "../game/types.ts";
import type { LobbyPlayer } from "../net/transport.ts";
import { el } from "./dom.ts";
import { T } from "./i18n.ts";

export interface LobbyView {
  mode: "solo" | "coop" | "ffa";
  roster: LobbyPlayer[];
  selfId: string;
  isHost: boolean;
  canStart: boolean;
  ready: boolean;
  faction: Faction | null;
}

export interface LobbyCallbacks {
  selectMode: (mode: "solo" | "coop" | "ffa") => void;
  setFaction: (faction: Faction | null) => void;
  toggleReady: () => void;
  start: () => void;
}

export class LobbyPanel {
  private readonly callbacks: LobbyCallbacks;
  private readonly view: () => LobbyView;
  private readonly panel: HTMLElement;

  constructor(root: HTMLElement, callbacks: LobbyCallbacks, view: () => LobbyView) {
    this.callbacks = callbacks;
    this.view = view;
    this.panel = el("div", {
      class: "ib-lobby hidden",
      role: "region",
      "aria-label": "",
    });
    root.append(this.panel);
    this.render();
  }

  show(): void {
    this.panel.classList.remove("hidden");
    this.render();
  }

  hide(): void {
    this.panel.classList.add("hidden");
  }

  refreshLang(): void {
    this.render();
  }

  render(): void {
    const t = T();
    const v = this.view();
    this.panel.replaceChildren();
    this.panel.setAttribute("aria-label", t.lobby.regionLabel);

    const modes = el(
      "div",
      { class: "ib-lobby-modes" },
      this.modeButton("solo", t.lobby.modeSolo, v.mode === "solo"),
      this.modeButton("coop", t.lobby.modeCoop, v.mode === "coop"),
      this.modeButton("ffa", t.lobby.modeFfa, v.mode === "ffa"),
    );

    const factionRow =
      v.mode === "ffa"
        ? el(
            "div",
            { class: "ib-lobby-factions" },
            el("span", { class: "ib-lobby-label" }, t.lobby.factionPick),
            ...ALL_FACTIONS.map((f) =>
              el(
                "button",
                {
                  type: "button",
                  class: `ib-lobby-faction${v.faction === f ? " ib-lobby-faction-on" : ""}`,
                  style: { borderColor: FACTION_META[f].color },
                  "aria-pressed": v.faction === f,
                  onclick: () => this.callbacks.setFaction(v.faction === f ? null : f),
                },
                t.factions[f],
              ),
            ),
          )
        : null;

    const rows = v.roster.map((player) =>
      el(
        "div",
        { class: "ib-lobby-row" },
        el(
          "span",
          { class: "ib-lobby-name" },
          player.peerId.slice(0, 10),
          player.peerId === v.selfId ? el("em", { class: "ib-lobby-you" }, ` (${t.lobby.you})`) : null,
        ),
        el("span", { class: "ib-lobby-faction-tag", style: { color: player.faction ? FACTION_META[player.faction].color : "#64748b" } },
          player.faction ? t.factions[player.faction] : "—"),
        el(
          "span",
          { class: player.ready ? "ib-lobby-state-on" : "ib-lobby-state-off" },
          player.ready ? t.lobby.ready : t.lobby.notReady,
        ),
      ),
    );

    const startBtn = el(
      "button",
      {
        type: "button",
        class: "ib-lobby-start",
        disabled: v.isHost && v.canStart ? null : true,
        title: v.isHost && v.canStart ? "" : t.lobby.startDisabled,
        onclick: () => this.callbacks.start(),
      },
      t.lobby.start,
    );

    this.panel.append(
      el("h2", { class: "ib-lobby-title" }, t.lobby.title),
      el("p", { class: "ib-lobby-hint" }, t.lobby.hint),
      modes,
      ...(factionRow ? [factionRow] : []),
      el("div", { class: "ib-lobby-roster" }, el("span", { class: "ib-lobby-label" }, t.lobby.roster), ...rows),
      el(
        "div",
        { class: "ib-lobby-actions" },
        el(
          "button",
          {
            type: "button",
            class: `ib-lobby-ready${v.ready ? " ib-lobby-ready-on" : ""}`,
            "aria-pressed": v.ready,
            onclick: () => this.callbacks.toggleReady(),
          },
          v.ready ? t.lobby.ready : t.lobby.notReady,
        ),
        ...(v.isHost ? [startBtn] : []),
      ),
    );
  }

  private modeButton(
    mode: "solo" | "coop" | "ffa",
    label: string,
    active: boolean,
  ): HTMLElement {
    return el(
      "button",
      {
        type: "button",
        class: `ib-lobby-mode${active ? " ib-lobby-mode-on" : ""}`,
        "aria-pressed": active,
        onclick: () => this.callbacks.selectMode(mode),
      },
      label,
    );
  }
}
