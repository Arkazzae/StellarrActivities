/**
 * The art of everything that moves, found by number.
 *
 * The art modules describe a sprite from words: a kind, a role, a banner
 * colour. Asking them afresh for a thousand units a frame would build a
 * thousand descriptions only to throw them away, so the book remembers each
 * answer under a small integer and hands the baked sprite straight back.
 */

import type { BuildingKind, CreatureKind, FloraType, RaceType, UnitRole } from "../game/types.ts";
import { boatSprite } from "./art/boats.ts";
import { buildingSprite } from "./art/buildings.ts";
import { flameSprite } from "./art/flames.ts";
import { floraSprite } from "./art/flora.ts";
import {
  arrowSprite, bannerSprite, bladeGlintSprite, bracketSprite, caravanBodySprite, caravanWheelsSprite, carryBundleSprite, emoteBubbleSprite,
  favoriteStarSprite, glowDiscSprite, gullSprite, pauldronGlintSprite, scaffoldSprite, slashArcSprite, veteranPipsSprite,
} from "./art/fx.ts";
import { projectileSprite } from "./art/projectiles.ts";
import { cloudSprite } from "./art/clouds.ts";
import { unitSpriteFacing } from "./art/units.ts";
import { flippedSprite, type Art, type AtlasBank, type AtlasRegion, type SpriteDef } from "./atlas.ts";

const KINDS: readonly CreatureKind[] = [
  "humans", "elves", "dwarves", "orcs", "sheep", "cow", "pig", "wolf", "bear", "dragon", "demon", "skeleton", "zombie",
];
const ROLES: readonly UnitRole[] = ["villager", "soldier", "king", "archer", "wild", "monster"];
const RACES: readonly RaceType[] = ["humans", "elves", "dwarves", "orcs"];
const BUILDINGS: readonly BuildingKind[] = [
  "campfire", "tent", "house", "hall", "tower", "port", "windmill", "mine", "armory", "market", "pasture", "academy", "citadel",
];

const indexOf = <T extends string>(list: readonly T[]): Map<T, number> => new Map(list.map((name, i) => [name, i]));
const KIND = indexOf(KINDS);
const ROLE = indexOf(ROLES);
const RACE = indexOf(RACES);
const BUILDING = indexOf(BUILDINGS);

/** Faces, coats and hair come from the id of a unit; this many different ones are enough. */
const LOOKS = 64;
/** Share of a swimmer's sprite that stays above the water. */
const AFLOAT = 0.62;
/** Steps in which a building rises from its foundations. */
const RISING_STEPS = 8;

export class ArtBook {
  readonly bank: AtlasBank;
  readonly glow: Art;
  readonly bracket: Art;
  readonly arrow: Art;
  readonly star: Art;
  readonly pips: Art;
  readonly gulls: readonly [Art, Art];
  readonly wheels: readonly [Art, Art];
  readonly cart: readonly [Art, Art];
  readonly scaffold: Art;
  readonly flames: readonly Art[];
  private readonly colors = new Map<string, number>();
  private readonly units = new Map<number, Art>();
  private readonly buildings = new Map<number, Art>();
  private readonly flora = new Map<string, Art | null>();
  private readonly small = new Map<string, readonly [Art, Art]>();
  private readonly boats = new Map<string, Art>();
  private readonly banners = new Map<string, readonly [Art, Art]>();

  constructor(bank: AtlasBank) {
    this.bank = bank;
    const both = (def: SpriteDef): readonly [Art, Art] => [bank.art(def), bank.art(flippedSprite(def))];
    this.glow = bank.art(glowDiscSprite());
    this.bracket = bank.art(bracketSprite());
    this.arrow = bank.art(arrowSprite());
    this.star = bank.art(favoriteStarSprite());
    this.pips = bank.art(veteranPipsSprite());
    this.gulls = [bank.art(gullSprite(false)), bank.art(gullSprite(true))];
    this.wheels = both(caravanWheelsSprite());
    this.cart = both(caravanBodySprite());
    this.scaffold = bank.art(scaffoldSprite());
    this.flames = [0, 1, 2].map((frame) => bank.art(flameSprite(frame)));
  }

  private colorIndex(color: string): number {
    let index = this.colors.get(color);
    if (index === undefined) {
      index = this.colors.size;
      this.colors.set(color, index);
    }
    return index;
  }

  /** `pose` is the walking pose 0..2, or the wing beat of a dragon. */
  unit(kind: CreatureKind, role: UnitRole, tunic: string, pose: number, id: number, facing: number): Art {
    const look = id % LOOKS;
    const code =
      ((((this.colorIndex(tunic) * 16 + KIND.get(kind)!) * 8 + ROLE.get(role)!) * LOOKS + look) * 4 + pose) * 2 + (facing < 0 ? 1 : 0);
    let art = this.units.get(code);
    if (!art) {
      art = this.bank.art(unitSpriteFacing(kind, role, tunic, pose, look, facing));
      this.units.set(code, art);
    }
    return art;
  }

  building(kind: BuildingKind, race: RaceType, banner: string, frame: number, id: number, era: number): Art {
    const beat = frame % 6;
    const code =
      ((((this.colorIndex(banner) * 16 + BUILDING.get(kind)!) * 4 + RACE.get(race)!) * 2 + (id & 1)) * 5 + era) * 6 + beat;
    let art = this.buildings.get(code);
    if (!art) {
      art = this.bank.art(buildingSprite(kind, race, banner, beat, id & 1, era));
      this.buildings.set(code, art);
    }
    return art;
  }

  /** Standing plants and rocks; null for what lies flat in the ground art. */
  plant(kind: FloraType, variant: number): Art | null {
    const look = variant % 6;
    const key = `${kind}${look}`;
    let art = this.flora.get(key);
    if (art === undefined) {
      const def = floraSprite(kind, look);
      art = def ? this.bank.art(def) : null;
      this.flora.set(key, art);
    }
    return art;
  }

  boat(banner: string, frame: number, kind: "fishing" | "trade" | "transport", laden: boolean): Art {
    const key = `${banner}${frame & 1}${kind}${laden ? 1 : 0}`;
    let art = this.boats.get(key);
    if (!art) {
      art = this.bank.art(boatSprite(banner, frame & 1, kind, laden));
      this.boats.set(key, art);
    }
    return art;
  }

  /** The standard an army marches under, waving in two frames. */
  banner(color: string, frame: number): Art {
    let pair = this.banners.get(color);
    if (!pair) {
      pair = [this.bank.art(bannerSprite(color, 0)), this.bank.art(bannerSprite(color, 1))];
      this.banners.set(color, pair);
    }
    return pair[frame & 1];
  }

  bundle(kind: string, facing: number): Art {
    return this.facing(`bundle:${kind}`, facing, () => carryBundleSprite(kind));
  }

  pauldron(tier: number, facing: number): Art {
    return this.facing(`pauldron:${tier}`, facing, () => pauldronGlintSprite(tier));
  }

  blade(tier: number, facing: number): Art {
    return this.facing(`blade:${tier}`, facing, () => bladeGlintSprite(tier));
  }

  slash(beast: boolean, fiery: boolean, facing: number): Art {
    return this.facing(`slash:${beast}:${fiery}`, facing, () => slashArcSprite(beast, fiery));
  }

  emote(kind: string): Art {
    return this.facing(`emote:${kind}`, 1, () => emoteBubbleSprite(kind));
  }

  projectile(kind: "fireball" | "meteor" | "nuke_bomb" | "tsar_bomb" | "grenade", frame: number): Art {
    return this.facing(`shot:${kind}:${frame & 1}`, 1, () => projectileSprite(kind, frame & 1));
  }

  cloud(kind: "normal" | "rain" | "snow" | "acid", id: number): Art {
    return this.facing(`cloud:${kind}:${id & 1}`, 1, () => cloudSprite(kind, id & 1));
  }

  /** What rides above the waterline of a swimmer. */
  afloat(art: Art): AtlasRegion {
    art.afloat ??= {
      texture: art.texture,
      region: { ...art.region, height: Math.max(1, Math.round(art.height * AFLOAT)) },
    };
    return art.afloat;
  }

  /** The finished lower part of a building under construction. */
  rising(art: Art, progress: number): AtlasRegion {
    const step = Math.max(1, Math.min(RISING_STEPS, Math.ceil(progress * RISING_STEPS)));
    const cut = art.rising[step];
    if (cut) return cut;
    const height = Math.max(2, Math.round((art.height * step) / RISING_STEPS));
    const region = { texture: art.texture, region: { ...art.region, y: art.region.y + art.height - height, height } };
    art.rising[step] = region;
    return region;
  }

  private facing(key: string, facing: number, make: () => SpriteDef): Art {
    let pair = this.small.get(key);
    if (!pair) {
      const def = make();
      pair = [this.bank.art(def), this.bank.art(flippedSprite(def))];
      this.small.set(key, pair);
    }
    return pair[facing < 0 ? 1 : 0];
  }
}
