/**
 * The world creator: a full-screen panel to build a new world from a template
 * or by hand. Templates fill every setting; touching any setting turns the
 * selection into custom settings. The map on the right is the real world the
 * settings make, regenerated as they change, and the create button hands that
 * exact world to the game.
 */

import { STARTER_RACES } from "../game/simulation.ts";
import type { Climate, RaceType, SeaLevel, Vegetation, WorldPreset, WorldState } from "../game/types.ts";
import {
  configFromTemplate,
  createWorld,
  matchingTemplate,
  PRESET_ORDER,
  randomSeed,
  SIZE_ORDER,
  TEMPLATE_ORDER,
  WORLD_SIZES,
  type TemplateId,
  type WorldConfig,
} from "../game/worldConfig.ts";
import { isWaterTile } from "../game/worldGen.ts";
import { el, iconNode } from "./dom.ts";
import { onLangChange, t } from "./i18n.ts";

const PRESET_ICON: Record<WorldPreset, string> = {
  random: "world",
  archipelago: "shallow_water",
  continent: "grassland",
  ring: "volcano",
  blank: "deep_ocean",
};

const SEA_LEVELS: readonly SeaLevel[] = ["low", "normal", "high"];
const CLIMATES: readonly Climate[] = ["cold", "temperate", "warm"];
const FORESTS: readonly Vegetation[] = ["sparse", "normal", "lush"];

/** A choice button bound to a value; `sync` reads the config to mark it active. */
interface Choice {
  node: HTMLButtonElement;
  active: () => boolean;
}

export class WorldCreator {
  readonly root: HTMLElement;
  private config: WorldConfig = configFromTemplate("classic", randomSeed());
  /** The race set to restore when switching an empty world back to inhabited. */
  private lastRaces: RaceType[] = [...STARTER_RACES];
  private preview: WorldState | null = null;
  private pending = 0;

  private readonly labels: Array<[HTMLElement, () => string]> = [];
  private readonly choices: Choice[] = [];
  private readonly canvas: HTMLCanvasElement;
  private readonly stats: HTMLElement;
  private readonly seedInput: HTMLInputElement;
  private readonly customNote: HTMLElement;
  private readonly racesRow: HTMLElement;
  private readonly createButton: HTMLButtonElement;
  private readonly frame: HTMLElement;
  private readonly onCreate: (world: WorldState) => void;
  private readonly onBack: () => void;

  constructor(onCreate: (world: WorldState) => void, onBack: () => void) {
    this.onCreate = onCreate;
    this.onBack = onBack;

    // Templates
    const templateGrid = el("div", { class: "pd-creator-templates", role: "group" });
    for (const id of TEMPLATE_ORDER) {
      const button = this.choice(
        "pd-creator-template",
        () => matchingTemplate(this.config) === id,
        () => this.applyTemplate(id),
        this.text("span", "pd-creator-template-name", () => t(`template.${id}`)),
        this.text("span", "pd-creator-template-desc", () => t(`template.${id}.desc`)),
      );
      templateGrid.append(button);
    }
    this.customNote = this.text("span", "pd-creator-custom", () => t("creator.custom"));

    // Land shape
    const shapeRow = el("div", { class: "pd-creator-seg pd-creator-shapes", role: "group" });
    for (const preset of PRESET_ORDER) {
      shapeRow.append(
        this.choice(
          "pd-creator-shape",
          () => this.config.preset === preset,
          () => this.update({ preset }),
          iconNode(PRESET_ICON[preset], 22),
          this.text("span", "", () => t(`preset.${preset}`)),
        ),
      );
    }

    // Map size
    const sizeRow = el("div", { class: "pd-creator-seg", role: "group" });
    for (const size of SIZE_ORDER) {
      const { width, height } = WORLD_SIZES[size];
      sizeRow.append(
        this.choice(
          "pd-creator-size",
          () => this.config.size === size,
          () => this.update({ size }),
          this.text("span", "", () => t(`size.${size}`)),
          el("span", { class: "pd-creator-dim" }, `${width}×${height}`),
        ),
      );
    }

    // Terrain
    const terrainRow = <T extends string>(key: string, values: readonly T[], read: () => T, write: (value: T) => void) =>
      el(
        "div",
        { class: "pd-creator-line" },
        this.text("span", "pd-creator-line-label", () => t(`creator.${key}`)),
        el(
          "div",
          { class: "pd-creator-seg pd-creator-seg-small", role: "group" },
          ...values.map((value) =>
            this.choice("", () => read() === value, () => write(value), this.text("span", "", () => t(`${key}.${value}`))),
          ),
        ),
      );
    const terrain = el(
      "div",
      { class: "pd-creator-lines" },
      terrainRow("sea", SEA_LEVELS, () => this.config.terrain.sea, (sea) => this.update({ terrain: { ...this.config.terrain, sea } })),
      terrainRow("climate", CLIMATES, () => this.config.terrain.climate, (climate) => this.update({ terrain: { ...this.config.terrain, climate } })),
      terrainRow("forests", FORESTS, () => this.config.terrain.forests, (forests) => this.update({ terrain: { ...this.config.terrain, forests } })),
    );

    // Life
    const inhabitedRow = el(
      "div",
      { class: "pd-creator-seg", role: "group" },
      this.choice(
        "",
        () => this.config.races.length > 0,
        () => this.update({ races: this.config.races.length > 0 ? this.config.races : [...this.lastRaces] }),
        this.text("span", "", () => t("creator.inhabited")),
      ),
      this.choice(
        "",
        () => this.config.races.length === 0,
        () => this.update({ races: [] }),
        this.text("span", "", () => t("creator.empty")),
      ),
    );
    this.racesRow = el("div", { class: "pd-creator-races", role: "group" });
    for (const race of STARTER_RACES) {
      this.racesRow.append(
        this.choice(
          "pd-creator-race",
          () => this.config.races.includes(race),
          () => this.toggleRace(race),
          iconNode(`spawn_${race}`, 24),
          this.text("span", "", () => t(`creature.${race}`)),
        ),
      );
    }
    const wildlife = this.choice(
      "pd-creator-toggle",
      () => this.config.wildlife,
      () => this.update({ wildlife: !this.config.wildlife }),
      iconNode("spawn_sheep", 24),
      el(
        "span",
        { class: "pd-creator-toggle-text" },
        this.text("span", "pd-creator-toggle-name", () => t("creator.wildlife")),
        this.text("span", "pd-creator-toggle-desc", () => t("creator.wildlife.desc")),
      ),
    );

    const settings = el(
      "div",
      { class: "pd-creator-settings" },
      this.section("creator.template", templateGrid, this.customNote),
      this.section("creator.shape", shapeRow),
      this.section("creator.size", sizeRow),
      this.section("creator.terrain", terrain),
      this.section("creator.life", inhabitedRow, this.racesRow, wildlife),
    );

    // Preview
    this.canvas = el("canvas", { class: "pd-creator-canvas", "aria-hidden": "true" });
    this.stats = el("p", { class: "pd-creator-stats", "aria-live": "polite" });
    this.seedInput = el("input", {
      type: "number",
      class: "pd-seed-input",
      min: 1,
      inputmode: "numeric",
      onchange: () => {
        const seed = Math.max(1, Math.floor(Number(this.seedInput.value)) || 1);
        this.update({ seed });
      },
    });
    const seedId = "pd-creator-seed";
    this.seedInput.id = seedId;
    const seedRow = el(
      "div",
      { class: "pd-creator-seed" },
      this.text("label", "pd-creator-line-label", () => t("creator.seed"), { for: seedId }),
      this.seedInput,
      this.text("button", "pd-btn pd-px pd-creator-reroll", () => t("creator.reroll"), {
        type: "button",
        onclick: () => this.update({ seed: randomSeed() }),
      }),
    );
    this.createButton = this.text("button", "pd-cta-gold pd-px pd-creator-create", () => t("creator.create"), {
      type: "button",
      onclick: () => this.create(),
    }) as HTMLButtonElement;
    const backButton = this.text("button", "pd-btn pd-px pd-creator-back", () => t("creator.back"), {
      type: "button",
      onclick: () => this.onBack(),
    });
    const previewPane = el(
      "div",
      { class: "pd-creator-preview" },
      this.text("span", "pd-creator-section-label", () => t("creator.preview")),
      el("div", { class: "pd-well pd-creator-map" }, this.canvas),
      this.stats,
      seedRow,
      el("div", { class: "pd-creator-actions" }, backButton, this.createButton),
    );

    const heading = this.text("h2", "pd-creator-title", () => t("creator.title"), { id: "pd-creator-title" });
    this.frame = el(
      "div",
      { class: "pd-panel pd-rivets pd-creator-frame", tabindex: "-1" },
      el("header", { class: "pd-creator-header" }, heading),
      el("div", { class: "pd-creator-body" }, settings, previewPane),
    );
    this.root = el(
      "div",
      { class: "pd-creator", hidden: true, role: "dialog", "aria-modal": "true", "aria-labelledby": "pd-creator-title" },
      el("div", { class: "pd-creator-scrim" }),
      this.frame,
    );

    onLangChange(() => this.relabel());
    this.relabel();
    this.sync();
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  /** Show the creator with a fresh seed and the current settings kept. */
  open(): void {
    this.root.hidden = false;
    this.update({ seed: randomSeed() });
    this.frame.focus({ preventScroll: true });
  }

  close(): void {
    this.root.hidden = true;
  }

  // ------------------------------------------------------------ building ---

  /** A translatable element; its text follows the language. */
  private text(
    tag: "span" | "label" | "button" | "h2" | "h3",
    className: string,
    read: () => string,
    props: Record<string, string | ((event: Event) => void)> = {},
  ): HTMLElement {
    const node = el(tag, { class: className || null, ...props });
    this.labels.push([node, read]);
    return node;
  }

  private choice(
    className: string,
    active: () => boolean,
    onPick: () => void,
    ...children: Array<Node>
  ): HTMLButtonElement {
    const node = el(
      "button",
      { type: "button", class: `pd-well-btn pd-px pd-creator-choice ${className}`.trim(), onclick: onPick },
      ...children,
    ) as HTMLButtonElement;
    this.choices.push({ node, active });
    return node;
  }

  private section(labelKey: string, ...children: Array<Node>): HTMLElement {
    return el(
      "section",
      { class: "pd-creator-section" },
      this.text("h3", "pd-creator-section-label", () => t(labelKey)),
      ...children,
    );
  }

  private relabel(): void {
    for (const [node, read] of this.labels) node.textContent = read();
    this.renderStats();
  }

  // -------------------------------------------------------------- state ---

  private applyTemplate(id: TemplateId): void {
    const next = configFromTemplate(id, this.config.seed);
    if (next.races.length > 0) this.lastRaces = [...next.races];
    this.config = next;
    this.changed();
  }

  private toggleRace(race: RaceType): void {
    const has = this.config.races.includes(race);
    const races = has ? this.config.races.filter((r) => r !== race) : [...this.config.races, race];
    this.update({ races: STARTER_RACES.filter((r) => races.includes(r)) });
  }

  private update(patch: Partial<WorldConfig>): void {
    this.config = { ...this.config, ...patch };
    if (this.config.races.length > 0) this.lastRaces = [...this.config.races];
    this.changed();
  }

  private changed(): void {
    this.sync();
    this.preview = null;
    this.createButton.disabled = true;
    // Regenerate after the click paints; rapid changes coalesce into one build.
    window.clearTimeout(this.pending);
    this.pending = window.setTimeout(() => {
      this.preview = createWorld(this.config);
      this.drawPreview(this.preview);
      this.renderStats();
      this.createButton.disabled = false;
    }, 40);
  }

  private sync(): void {
    for (const choice of this.choices) {
      const on = choice.active();
      choice.node.dataset.active = String(on);
      choice.node.setAttribute("aria-pressed", String(on));
    }
    this.customNote.hidden = matchingTemplate(this.config) !== null;
    this.racesRow.dataset.empty = String(this.config.races.length === 0);
    if (Number(this.seedInput.value) !== this.config.seed) this.seedInput.value = String(this.config.seed);
  }

  private create(): void {
    if (!this.preview) return;
    const world = this.preview;
    this.preview = null;
    this.onCreate(world);
    // The handed-over world is live now; keep a fresh one ready for next time.
    this.changed();
  }

  // ------------------------------------------------------------ preview ---

  private renderStats(): void {
    const world = this.preview;
    if (!world) {
      this.stats.textContent = "…";
      return;
    }
    let land = 0;
    for (const tile of world.tiles) if (!isWaterTile(tile.type)) land++;
    const share = Math.round((land / world.tiles.length) * 100);
    const parts = [
      t("creator.stats", { w: world.width, h: world.height, land: share }),
      world.kingdoms.length > 0 ? t("creator.kingdoms", { n: world.kingdoms.length }) : t("creator.uninhabited"),
    ];
    this.stats.textContent = parts.join(" · ");
  }

  private drawPreview(world: WorldState): void {
    const { width, height } = world;
    this.canvas.width = width;
    this.canvas.height = height;
    const ctx = this.canvas.getContext("2d");
    if (!ctx) return;
    const image = ctx.createImageData(width, height);
    const data = image.data;
    const kingdomColor = new Map<number, [number, number, number]>();
    for (const kingdom of world.kingdoms) kingdomColor.set(kingdom.id, rgb(kingdom.borderColor));

    for (let i = 0; i < world.tiles.length; i++) {
      const tile = world.tiles[i];
      let [r, g, b] = tileColor(tile.type, tile.biome);
      if (!isWaterTile(tile.type)) {
        const shade = 0.86 + tile.height * 0.28;
        r *= shade;
        g *= shade;
        b *= shade;
        if (isTree(tile.flora)) {
          r *= 0.72;
          g *= 0.8;
          b *= 0.72;
        }
      }
      const owner = kingdomColor.get(tile.kingdomId);
      if (owner) {
        r = r * 0.55 + owner[0] * 0.45;
        g = g * 0.55 + owner[1] * 0.45;
        b = b * 0.55 + owner[2] * 0.45;
      }
      const o = i * 4;
      data[o] = r;
      data[o + 1] = g;
      data[o + 2] = b;
      data[o + 3] = 255;
    }
    for (const building of world.buildings) {
      const color = kingdomColor.get(building.kingdomId) ?? [240, 230, 210];
      paint(data, width, height, building.tx, building.ty, color);
    }
    ctx.putImageData(image, 0, 0);
    // Capitals as crisp markers above the territory wash.
    for (const kingdom of world.kingdoms) {
      const x = Math.round(kingdom.capitalX);
      const y = Math.round(kingdom.capitalY);
      ctx.fillStyle = "#1b0f08";
      ctx.fillRect(x - 2, y - 2, 5, 5);
      ctx.fillStyle = "#ffe47a";
      ctx.fillRect(x - 1, y - 1, 3, 3);
    }
  }
}

const TILE_RGB: Record<string, [number, number, number]> = {
  deep_ocean: [25, 73, 143],
  close_ocean: [36, 109, 194],
  shallow_water: [63, 168, 224],
  sand: [245, 218, 140],
  soil: [168, 122, 78],
  hills: [135, 146, 141],
  mountain: [85, 91, 104],
  snow_peak: [214, 226, 237],
  lava: [255, 87, 20],
  scorched: [61, 52, 49],
};

const BIOME_RGB: Record<string, [number, number, number]> = {
  grassland: [100, 181, 62],
  savanna: [212, 184, 74],
  jungle: [43, 138, 59],
  snow: [232, 244, 250],
  corrupted: [94, 73, 115],
  infernal: [143, 46, 36],
};

function tileColor(type: string, biome: string): [number, number, number] {
  if (type === "grass") return [...(BIOME_RGB[biome] ?? BIOME_RGB.grassland)];
  if (type === "hills" && biome === "snow") return [196, 210, 220];
  return [...(TILE_RGB[type] ?? TILE_RGB.deep_ocean)];
}

function isTree(flora: string): boolean {
  return flora !== "none" && flora !== "bush" && flora !== "farm" && flora !== "road" && !flora.endsWith("ore") && flora !== "tnt" && flora !== "volcano";
}

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1, 7), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function paint(data: Uint8ClampedArray, width: number, height: number, x: number, y: number, color: [number, number, number]): void {
  if (x < 0 || y < 0 || x >= width || y >= height) return;
  const o = (y * width + x) * 4;
  data[o] = color[0];
  data[o + 1] = color[1];
  data[o + 2] = color[2];
}

