/**
 * How Chaos cards look and read: the colours of the suits and rarities, names and texts in the
 * current language, the card's picture, and how long an active effect still lasts.
 */

import {
  CHAOS_EFFECTS,
  CHAOS_EFFECT_BY_ID,
  getChaosCopy,
  isClockOnlyChaosEffect,
  type ActiveChaosEffect,
  type ChaosEffectDefinition,
  type ChaosEffectId,
} from "@/engine/chaos";
import { getLocale, t, tn } from "@/i18n";

export type ChaosCategory = ChaosEffectDefinition["category"];
export type ChaosRarity = ChaosEffectDefinition["rarity"];

/** The four suits, in the colours their pictures are lit with: spell violet, forge orange, clock cyan, clover green. */
export const CATEGORY: Record<ChaosCategory, { color: string; deep: string }> = {
  arcane: { color: "#cf8bff", deep: "#3d1a5e" },
  battle: { color: "#ff9a5c", deep: "#57230f" },
  time: { color: "#4fe3ea", deep: "#0d3f4a" },
  fate: { color: "#8fe06b", deep: "#1d4a1c" },
};

/** Rarity as the metal of the card's frame: iron, silver, gold. */
export const RARITY: Record<ChaosRarity, string> = { common: "#7d6f93", rare: "#b9d3ee", legendary: "#ffcf4a" };

export const effect = (id: ChaosEffectId) => CHAOS_EFFECT_BY_ID[id];
export const effectName = (id: ChaosEffectId) => getChaosCopy(effect(id).name, getLocale());
export const effectText = (id: ChaosEffectId) => getChaosCopy(effect(id).description, getLocale());
/** The picture of an effect. */
export const effectIcon = (id: ChaosEffectId) => effect(id).art;
export const categoryColor = (id: ChaosEffectId) => CATEGORY[effect(id).category].color;

/** "Arcane · legendary". */
export function effectTag(id: ChaosEffectId): string {
  const { category, rarity } = effect(id);
  return `${t(`chaos.cat.${category}`)} · ${t(`chaos.rarity.${rarity}`)}`;
}

/** How many cards a player can still draw: each is played once, and the clock's cards need a clock. */
export function deckLeft(picked: readonly ChaosEffectId[], timed: boolean): number {
  return CHAOS_EFFECTS.filter((item) => !picked.includes(item.id) && (timed || !isClockOnlyChaosEffect(item.id))).length;
}

/** How long a card lasts, as printed on it. */
export function durationText(id: ChaosEffectId): string {
  const { duration, turns } = effect(id);
  if (duration === "instant") return t("chaos.duration.instant");
  if (duration === "timed") return tn("chaos.duration.turns", turns ?? 1);
  return t("chaos.duration.permanent");
}

/** What is left of an active effect: turns, a single use, or the rest of the game. */
export function effectLeft(active: ActiveChaosEffect): string {
  const total = effect(active.effectId).turns;
  if (active.remainingTurns !== null) return tn("chaos.left.turns", active.remainingTurns, { total: total ?? active.remainingTurns });
  if (active.charges !== null) return t("chaos.left.charge");
  return t("chaos.left.permanent");
}

/** Pips for an active effect's turns: filled for the ones left. */
export function turnPips(active: ActiveChaosEffect): boolean[] {
  const total = effect(active.effectId).turns;
  if (active.remainingTurns === null || !total) return [];
  return Array.from({ length: total }, (_, i) => i < active.remainingTurns!);
}
