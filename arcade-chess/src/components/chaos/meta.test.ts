import { describe, expect, it } from "vitest";
import { CHAOS_EFFECTS, isClockOnlyChaosEffect } from "@/engine/chaos";
import { deckLeft } from "./meta";

describe("cards left in a deck", () => {
  it("counts every card in a game with a clock, less the ones already played", () => {
    expect(deckLeft([], true)).toBe(CHAOS_EFFECTS.length);
    expect(deckLeft(["blink", "hourglass"], true)).toBe(CHAOS_EFFECTS.length - 2);
  });

  it("leaves out the cards that only move time when there is no clock", () => {
    const clockOnly = CHAOS_EFFECTS.filter((card) => isClockOnlyChaosEffect(card.id));
    expect(clockOnly.length).toBeGreaterThan(0);
    expect(deckLeft([], false)).toBe(CHAOS_EFFECTS.length - clockOnly.length);
    expect(deckLeft([clockOnly[0].id], false)).toBe(CHAOS_EFFECTS.length - clockOnly.length);
  });
});
