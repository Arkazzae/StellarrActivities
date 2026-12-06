/**
 * The battle HUD: the top perimeter dock (armor pips, faction status cards,
 * weather, scrap & score, utility buttons), the transient banners and the
 * bottom strip (dash & sonar meters, the HQ dock button, the ally tactic
 * switch, the six scrap upgrades and the active power-ups).
 *
 * Same discipline as the original: the DOM rebuilds only when a signature of
 * the snapshot changes, while the dash and sonar meters ride every frame as
 * direct style writes.
 */

import {
  ALL_FACTIONS,
  TANK_CLASSES,
  UPGRADE_COSTS,
  UPGRADE_KEYS,
  UPGRADE_MAX_LEVEL,
  type HudSnapshot,
  type PowerUpType,
  type UpgradeKey,
} from "../game/types.ts";
import { EVOLUTION_SPECS } from "../game/evolution.ts";
import { el, formatNumber, svg } from "./dom.ts";
import {
  armorPipSvg,
  muteIconSvg,
  pauseIconSvg,
  powerUpIconSvg,
  restartIconSvg,
  weatherIconSvg,
} from "./icons.ts";
import { fmt, getLang, T } from "./i18n.ts";

export interface HudCallbacks {
  onBuyUpgrade: (key: UpgradeKey) => void;
  onToggleHangar: () => void;
  onCycleAllyTactic: () => void;
  onToggleMute: () => void;
  onTogglePause: () => void;
  onRestart: () => void;
}

interface ActivePowerUp {
  key: PowerUpType;
  label: string;
  time: number;
  colorClass: string;
}

export class Hud {
  private readonly root: HTMLElement;
  private readonly callbacks: HudCallbacks;
  private readonly topBar: HTMLElement;
  private readonly bottomBar: HTMLElement;
  private readonly bannerSlot: HTMLElement;
  private readonly bannerText: HTMLElement;
  private readonly respawnBanner: HTMLElement;
  private readonly respawnHeading: HTMLElement;
  private readonly respawnMeta: HTMLElement;
  private readonly dashBar: HTMLElement;
  private readonly dashLabel: HTMLElement;
  private readonly sonarBar: HTMLElement;
  private readonly sonarLabel: HTMLElement;
  private lastSignature = "";
  private lastMuted = false;
  private lastHangarOpen = false;
  private bannerVisible = false;

  constructor(root: HTMLElement, callbacks: HudCallbacks) {
    this.callbacks = callbacks;
    this.root = root;
    this.topBar = el("div", { class: "ib-topbar" });
    this.bannerSlot = el("div", { class: "ib-banner-slot hidden" });
    this.bannerText = el("span", { class: "ib-banner-text" });
    this.bannerSlot.append(this.bannerText);
    this.respawnBanner = el("div", {
      class: "ib-respawn hidden",
      dataset: { testid: "hud-respawn-banner" },
    });
    this.respawnHeading = el("span", { class: "ib-respawn-heading" });
    this.respawnMeta = el("span", { class: "ib-respawn-meta" });
    this.respawnBanner.append(this.respawnHeading, this.respawnMeta);

    this.dashBar = el("div", { class: "ib-meter-fill ib-dash" });
    this.dashLabel = el("span", { class: "ib-meter-label ib-dash-label" });
    this.sonarBar = el("div", { class: "ib-meter-fill ib-sonar" });
    this.sonarLabel = el("span", { class: "ib-meter-label ib-sonar-label" });

    this.bottomBar = el("div", { class: "ib-bottombar" });
    this.root.append(this.topBar, this.bannerSlot, this.respawnBanner, this.bottomBar);
  }

  /** Force the next sync() to rebuild even if nothing else moved. */
  invalidate(): void {
    this.lastSignature = "";
  }

  /** Per-frame meters: no DOM rebuilds, just transforms and labels. */
  tickBars(player: PlayerMeters): void {
    const t = T();
    const dashPct =
      player.dashCooldown <= 0 ? 1 : Math.max(0, 1 - player.dashCooldown / Math.max(0.01, player.dashMaxCooldown));
    this.dashBar.style.transform = `scaleX(${dashPct.toFixed(3)})`;
    this.dashBar.style.backgroundColor = dashPct >= 0.99 ? "#fbbf24" : "#64748b";
    this.dashLabel.textContent =
      dashPct >= 0.99 ? t.hud.ready : fmt(t.hud.seconds, player.dashCooldown.toFixed(1));

    const sonarPct =
      player.sonarCooldown <= 0 ? 1 : Math.max(0, 1 - player.sonarCooldown / Math.max(0.01, player.sonarMaxCooldown));
    this.sonarBar.style.transform = `scaleX(${sonarPct.toFixed(3)})`;
    this.sonarBar.style.backgroundColor = sonarPct >= 0.99 ? "#34d399" : "#64748b";
    this.sonarLabel.textContent =
      sonarPct >= 0.99 ? t.hud.ready : fmt(t.hud.seconds, player.sonarCooldown.toFixed(1));
  }

  /** Rebuild the chrome whenever the snapshot signature (or flags) change. */
  sync(snapshot: HudSnapshot, muted: boolean, hangarOpen: boolean): void {
    const t = T();
    const poiSig = snapshot.pois.map((pt) => `${pt.owner}:${pt.contested ? 1 : 0}`).join(",");
    const baseSig = ALL_FACTIONS.map((f) => {
      const b = snapshot.bases[f];
      return `${b.hp}:${b.destroyed ? 1 : 0}:${b.shielded ? 1 : 0}:${b.turretsAlive}:${b.tactic}:${b.homePoisHeld}`;
    }).join(",");
    const upgSig = UPGRADE_KEYS.map((key) => snapshot.upgrades[key]).join("");
    const signature = [
      snapshot.phase,
      snapshot.tankClass,
      snapshot.evolutionId,
      snapshot.inBaseZone ? 1 : 0,
      Math.ceil(snapshot.playerRespawnTimer * 5),
      snapshot.allyTacticOverride ?? "auto",
      snapshot.score,
      snapshot.scrap,
      upgSig,
      snapshot.combo,
      snapshot.hp,
      snapshot.maxHp,
      snapshot.shieldHp,
      poiSig,
      snapshot.exposedEnemyBases,
      baseSig,
      snapshot.enemyBasesDestroyed,
      snapshot.totalUnitsActive,
      snapshot.sectorIndex,
      `${snapshot.weather.type}:${snapshot.weather.visionPct}:${snapshot.weather.radarPct}`,
      snapshot.bannerText ?? "",
      getLang(),
      muted ? 1 : 0,
      hangarOpen ? 1 : 0,
    ].join("|");

    if (signature !== this.lastSignature || muted !== this.lastMuted || hangarOpen !== this.lastHangarOpen) {
      this.lastSignature = signature;
      this.lastMuted = muted;
      this.lastHangarOpen = hangarOpen;
      this.renderTop(snapshot, muted);
      this.renderBottom(snapshot, hangarOpen);
    }

    // Banners.
    const tactical = snapshot.bannerText && snapshot.playerRespawnTimer <= 0 ? snapshot.bannerText : null;
    if (tactical) {
      this.bannerText.textContent = tactical;
      this.bannerSlot.classList.remove("hidden");
      this.bannerVisible = true;
    } else if (this.bannerVisible) {
      this.bannerSlot.classList.add("hidden");
      this.bannerVisible = false;
    }

    const respawning = snapshot.playerRespawnTimer > 0 && snapshot.phase === "playing";
    if (respawning) {
      this.respawnBanner.classList.remove("hidden");
      this.respawnHeading.textContent = fmt(
        t.hud.respawnHeading,
        snapshot.playerRespawnTimer.toFixed(1),
      );
      this.respawnMeta.textContent = fmt(t.hud.respawnLosses, snapshot.playerDeaths, snapshot.nextPlayerRespawnSec.toFixed(1));
    } else {
      this.respawnBanner.classList.add("hidden");
    }
  }

  private renderTop(snapshot: HudSnapshot, muted: boolean): void {
    const t = T();
    const evoSpec = EVOLUTION_SPECS[snapshot.evolutionId];
    this.topBar.replaceChildren();
    this.topBar.setAttribute("aria-label", t.hud.interfaceLabel);

    // Left: class, evolution codename, HP readout and armor pips.
    const pips: Node[] = [];
    for (let idx = 0; idx < Math.min(snapshot.maxHp, 9); idx++) {
      pips.push(svg(armorPipSvg(idx < snapshot.hp ? "full" : "empty")));
    }
    if (snapshot.maxHp > 9) {
      pips.push(el("span", { class: "ib-pip-extra" }, `+${snapshot.maxHp - 9}`));
    }
    for (let idx = 0; idx < snapshot.shieldHp; idx++) {
      pips.push(svg(armorPipSvg("shield")));
    }
    const left = el(
      "div",
      { class: "ib-top-left" },
      el(
        "div",
        { class: "ib-top-left-row" },
        el("span", { class: "ib-class-name" }, t.classes[snapshot.tankClass].name),
        el(
          "span",
          {
            class: "ib-evo-codename",
            dataset: { testid: "hud-evolution" },
            style: { color: evoSpec.accentHex },
          },
          evoSpec.codename,
        ),
        el(
          "span",
          { class: "ib-hp-readout" },
          `${snapshot.hp}/${snapshot.maxHp}${snapshot.shieldHp > 0 ? ` +${snapshot.shieldHp}` : ""}`,
        ),
      ),
      el(
        "div",
        { class: "ib-pips", "aria-label": fmt(t.hud.hpShield, snapshot.hp, snapshot.maxHp) },
        ...pips,
      ),
    );

    // Center: four faction HQ cards.
    const cards: Node[] = [];
    for (const f of ALL_FACTIONS) {
      const b = snapshot.bases[f];
      const meta = { name: t.factions[f], color: factionColor(f) };
      const tacMeta = t.tactics[b.tactic];
      const factionPois = snapshot.pois.filter((p) => p.homeFaction === f);
      const pct = b.destroyed ? 0 : Math.max(0, Math.round((b.hp / Math.max(1, b.maxHp)) * 100));
      const title = `${meta.name} HQ: ${
        b.destroyed
          ? t.hud.destroyed
          : `${b.hp}/${b.maxHp} HP · ${b.shielded ? t.hud.shieldActive : t.hud.baseOpen} · ${t.hud.poi} ${b.homePoisHeld}/${b.homePoisTotal} · ${t.hud.tactic}: ${tacMeta.name} · ${t.hud.turrets} ${b.turretsAlive}/4 · ${t.hud.tanksAlive} ${b.unitsAlive} · ${t.hud.respawn}: ${b.respawnDelaySec.toFixed(1)}s (${t.hud.losses}: ${b.totalLosses})`
      }`;
      const scoreChip =
        snapshot.mode !== "solo"
          ? el(
              "span",
              { class: "ib-card-score", style: { color: meta.color } },
              `S${snapshot.factionScores[f]}`,
            )
          : null;
      const poiChips = factionPois.map((poi) => {
        const ownerCol =
          poi.owner === "neutral" ? "#64748b" : factionColor(poi.owner);
        return el(
          "span",
          {
            class: "ib-poi-chip",
            dataset: { testid: `hud-poi-${poi.label}` },
            style: {
              borderColor: poi.contested ? "#fbbf24" : ownerCol,
              backgroundColor: `${ownerCol}33`,
              color: ownerCol,
            },
          },
          poi.label.slice(1),
        );
      });
      cards.push(
        el(
          "div",
          {
            class: `ib-faction-card${b.destroyed ? " ib-destroyed" : b.shielded ? " ib-shielded" : " ib-open"}`,
            dataset: { testid: `hud-base-${f}` },
            title,
          },
          el(
            "div",
            { class: "ib-card-row" },
            el(
              "div",
              { class: "ib-card-name" },
              el("span", { class: "ib-faction-dot", style: { backgroundColor: meta.color } }),
              el("span", { class: "ib-faction-label" }, meta.name),
            ),
            el(
              "span",
              {
                class: "ib-card-tactic",
                style: { color: b.destroyed ? "#64748b" : tacticColor(b.tactic) },
              },
              b.destroyed ? "✕" : tacMeta.short,
            ),
          ),
          el(
            "div",
            { class: "ib-card-row" },
            el("div", { class: "ib-poi-row" }, ...poiChips, scoreChip),
            el(
              "span",
              {
                class: `ib-card-state${b.destroyed ? " ib-state-ko" : b.shielded ? " ib-state-shield" : " ib-state-open"}`,
              },
              b.destroyed ? t.hud.ko : b.shielded ? `D${b.turretsAlive}` : t.hud.open,
            ),
          ),
          el(
            "div",
            { class: "ib-hp-track" },
            el("div", {
              class: "ib-hp-fill",
              style: {
                width: `${pct}%`,
                backgroundColor: b.destroyed
                  ? "#475569"
                  : b.shielded
                    ? "#38bdf8"
                    : meta.color,
              },
            }),
          ),
        ),
      );
    }
    const factionPanel = el(
      "div",
      { class: "ib-factions", dataset: { testid: "hud-factions-panel" }, "aria-label": t.hud.factionTitle },
      ...cards,
    );

    // Weather readout.
    const wColor =
      snapshot.weather.type === "clear"
        ? "ib-wx-clear"
        : snapshot.weather.type === "light_rain"
          ? "ib-wx-rain"
          : snapshot.weather.type === "dense_fog"
            ? "ib-wx-fog"
            : "ib-wx-storm";
    const weather = el(
      "div",
      {
        class: "ib-weather",
        dataset: { testid: "hud-weather" },
        title: fmt(t.hud.weatherTitle, t.weather[snapshot.weather.type].name, snapshot.weather.visionPct, snapshot.weather.radarPct),
        "aria-label": fmt(t.hud.weatherTitle, t.weather[snapshot.weather.type].name, snapshot.weather.visionPct, snapshot.weather.radarPct),
      },
      svg(weatherIconSvg(snapshot.weather.type)),
      el(
        "div",
        { class: "ib-weather-text" },
        el("span", { class: `ib-weather-name ${wColor}` }, t.weather[snapshot.weather.type].name),
        el(
          "span",
          { class: "ib-weather-pct" },
          `${t.hud.vision} ${snapshot.weather.visionPct}% · ${t.hud.radarRange} ${snapshot.weather.radarPct}%`,
        ),
      ),
    );

    // Scrap & score.
    const resources = el(
      "div",
      { class: "ib-resources" },
      el(
        "div",
        { class: "ib-resource" },
        el("span", { class: "ib-resource-label ib-scrap-label" }, t.hud.scrap),
        el(
          "span",
          { class: "ib-resource-value ib-scrap-value", dataset: { testid: "hud-scrap" } },
          String(snapshot.scrap),
        ),
      ),
      el(
        "div",
        { class: "ib-resource ib-score-resource" },
        el(
          "div",
          { class: "ib-score-head" },
          el("span", { class: "ib-resource-label" }, t.hud.score),
          snapshot.combo > 1
            ? el("span", { class: "ib-combo" }, `x${snapshot.combo}`)
            : null,
        ),
        el(
          "span",
          { class: "ib-resource-value ib-score-value", dataset: { testid: "hud-score" } },
          formatNumber(snapshot.score, getLang()),
        ),
      ),
    );

    // Right: utility buttons.
    const utility = el(
      "div",
      { class: "ib-utility" },
      el(
        "button",
        {
          type: "button",
          tabindex: -1,
          class: "ib-icon-btn",
          "aria-label": muted ? t.hud.muteOn : t.hud.muteOff,
          title: muted ? t.hud.muteOn : t.hud.muteOff,
          onclick: (event: Event) => {
            (event.currentTarget as HTMLElement).blur();
            this.callbacks.onToggleMute();
          },
        },
        svg(muteIconSvg(muted)),
      ),
      el(
        "button",
        {
          type: "button",
          tabindex: -1,
          class: "ib-icon-btn",
          "aria-label": t.hud.pauseTitle,
          title: t.hud.pause,
          onclick: (event: Event) => {
            (event.currentTarget as HTMLElement).blur();
            this.callbacks.onTogglePause();
          },
        },
        svg(pauseIconSvg()),
      ),
      el(
        "button",
        {
          type: "button",
          tabindex: -1,
          class: "ib-icon-btn",
          "aria-label": t.hud.restartTitle,
          title: t.hud.restart,
          onclick: (event: Event) => {
            (event.currentTarget as HTMLElement).blur();
            this.callbacks.onRestart();
          },
        },
        svg(restartIconSvg()),
      ),
    );

    this.topBar.append(left, el("div", { class: "ib-top-center" }, factionPanel, weather, resources), utility);
  }

  private renderBottom(snapshot: HudSnapshot, hangarOpen: boolean): void {
    const t = T();
    const clsSpec = TANK_CLASSES[snapshot.tankClass];
    const evoSpec = EVOLUTION_SPECS[snapshot.evolutionId];
    const allyTacticMeta = t.tactics[snapshot.bases.blue.tactic];
    this.bottomBar.replaceChildren();

    // Left: dock + tactic buttons.
    const dockReady = snapshot.inBaseZone && snapshot.playerRespawnTimer <= 0;
    const left = el(
      "div",
      { class: "ib-bottom-left" },
      el(
        "button",
        {
          type: "button",
          tabindex: -1,
          class: `ib-dock-btn${hangarOpen ? " ib-dock-active" : dockReady ? " ib-dock-ready" : ""}`,
          dataset: { testid: "hud-base-hangar-btn" },
          title: snapshot.inBaseZone ? t.hud.hangarOpenTitle : t.hud.hangarClosedTitle,
          onclick: (event: Event) => {
            (event.currentTarget as HTMLElement).blur();
            this.callbacks.onToggleHangar();
          },
        },
        el("span", { class: "ib-keycap" }, "B"),
        el("span", {}, snapshot.inBaseZone ? t.hud.evolutionHq : t.hud.dockHq),
      ),
      el(
        "button",
        {
          type: "button",
          tabindex: -1,
          class: "ib-tactic-btn",
          dataset: { testid: "hud-ally-tactic-btn" },
          title: fmt(t.hud.allyTacticTitle, allyTacticMeta.name, allyTacticMeta.description),
          onclick: (event: Event) => {
            (event.currentTarget as HTMLElement).blur();
            this.callbacks.onCycleAllyTactic();
          },
        },
        el("span", { class: "ib-keycap" }, "T"),
        el("span", { style: { color: tacticColor(snapshot.bases.blue.tactic) } }, allyTacticMeta.name),
      ),
    );

    // Center: six permanent upgrades.
    const upgradeButtons: Node[] = UPGRADE_KEYS.map((key) => {
      const lvl = snapshot.upgrades[key];
      const isMax = lvl >= UPGRADE_MAX_LEVEL;
      const cost = isMax ? 0 : UPGRADE_COSTS[key][lvl];
      const canBuy = !isMax && snapshot.scrap >= cost && snapshot.phase === "playing";
      const meta = t.upgrades[key];
      const title = fmt(
        t.hud.upgradeTitle,
        meta.name,
        keyHint(key),
        meta.short,
        isMax ? t.hud.max : fmt(t.hud.costScrap, cost),
      );
      const pips: Node[] = [];
      for (let i = 0; i < UPGRADE_MAX_LEVEL; i++) {
        pips.push(el("span", { class: `ib-upg-pip${i < lvl ? " ib-upg-pip-on" : ""}` }));
      }
      return el(
        "button",
        {
          type: "button",
          tabindex: -1,
          disabled: canBuy ? null : true,
          class: `ib-upgrade-btn${isMax ? " ib-upgrade-max" : canBuy ? " ib-upgrade-buy" : ""}`,
          dataset: { testid: `upgrade-btn-${key}` },
          title,
          onclick: (event: Event) => {
            (event.currentTarget as HTMLElement).blur();
            this.callbacks.onBuyUpgrade(key);
          },
        },
        el("span", { class: "ib-keycap" }, keyHint(key)),
        el("span", { class: "ib-upgrade-name" }, meta.name),
        el("span", { class: "ib-upgrade-pips", "aria-hidden": "true" }, ...pips),
        el(
          "span",
          { class: `ib-upgrade-cost${isMax ? " ib-cost-max" : canBuy ? " ib-cost-buy" : ""}` },
          isMax ? "MAX" : String(cost),
        ),
      );
    });
    const upgradesBar = el(
      "div",
      { class: "ib-upgrades", dataset: { testid: "hud-upgrades-bar" } },
      ...upgradeButtons,
    );

    // Right: active power-ups or the force count.
    const activePowerUps: ActivePowerUp[] = [];
    const push = (key: PowerUpType, time: number, colorClass: string) => {
      if (time > 0) {
        activePowerUps.push({ key, label: t.powerups[key as keyof typeof t.powerups] ?? key, time, colorClass });
      }
    };
    push("aim_optics", snapshot.aimOpticsTimer, "ib-buff-rose");
    push("enemy_tracker", snapshot.enemyTrackerTimer, "ib-buff-emerald");
    push("overdrive", snapshot.overdriveTimer, "ib-buff-yellow");
    push("piercer", snapshot.piercerTimer, "ib-buff-sky");
    push("artillery", snapshot.artilleryTimer, "ib-buff-orange");
    push("turbo", snapshot.turboTimer, "ib-buff-amber");
    push("emp", snapshot.empTimer, "ib-buff-violet");

    const rightChildren: Node[] = [];
    if (activePowerUps.length > 0) {
      for (const buff of activePowerUps.slice(0, 2)) {
        rightChildren.push(
          el(
            "div",
            { class: "ib-buff", dataset: { testid: `hud-buff-${buff.key}` } },
            svg(powerUpIconSvg(buff.key)),
            el("span", { class: `ib-buff-label ${buff.colorClass}` }, buff.label),
            el("span", { class: "ib-buff-time" }, fmt(t.hud.seconds, buff.time.toFixed(1))),
          ),
        );
      }
    } else {
      rightChildren.push(
        el(
          "div",
          { class: "ib-force-count" },
          el("span", {}, t.hud.bases),
          el("span", { class: "ib-force-bases" }, `${snapshot.enemyBasesDestroyed}/${snapshot.enemyBasesTotal}`),
          el("span", { class: "ib-force-sep" }, "·"),
          el("span", {}, t.hud.tanks),
          el("span", { class: "ib-force-tanks" }, String(snapshot.totalUnitsActive + 1)),
        ),
      );
    }
    const right = el("div", { class: "ib-bottom-right" }, ...rightChildren);

    // Meters (dash & sonar) live on the left, rebuilt with the strip.
    const meters = el(
      "div",
      { class: "ib-meters" },
      el(
        "div",
        { class: "ib-meter-group" },
        el("span", { class: "ib-meter-key" }, "Shift"),
        el("div", { class: "ib-meter-track" }, this.dashBar),
        this.dashLabel,
      ),
      el("div", { class: "ib-meter-sep" }),
      el(
        "div",
        { class: "ib-meter-group ib-sonar-group" },
        el(
          "span",
          { class: "ib-meter-key" },
          clsSpec.repairAura || evoSpec.repairAura ? t.hud.sonarHeal : t.hud.sonarRadar,
        ),
        el("div", { class: "ib-meter-track" }, this.sonarBar),
        this.sonarLabel,
      ),
    );
    this.bottomBar.append(meters, left, upgradesBar, right);
  }
}

/** The live player fields the dash & sonar meters read every frame. */
export interface PlayerMeters {
  dashCooldown: number;
  dashMaxCooldown: number;
  sonarCooldown: number;
  sonarMaxCooldown: number;
}

function factionColor(faction: string): string {
  switch (faction) {
    case "blue":
      return "#38bdf8";
    case "red":
      return "#ef4444";
    case "green":
      return "#22c55e";
    default:
      return "#a855f7";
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

function keyHint(key: UpgradeKey): string {
  switch (key) {
    case "cannon":
      return "1";
    case "armor":
      return "2";
    case "engine":
      return "3";
    case "radar":
      return "4";
    case "shieldGen":
      return "5";
    case "ammo":
      return "6";
  }
}
