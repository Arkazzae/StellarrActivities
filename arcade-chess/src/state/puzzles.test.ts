import { describe, expect, it, vi } from "vitest";

vi.mock("@/stellarr/storage", () => ({ readSaved: () => null, writeSaved: () => undefined, onSavedElsewhere: () => undefined }));

const { mergePuzzles, usePuzzleStore } = await import("./puzzles");

describe("puzzles solved on two devices", () => {
  it("all count, and the best of each is kept", () => {
    const base = { rating: 800, days: [10], rushBest: 5, bankSolved: ["a"] };
    const ours = { ...base, rating: 820, days: [10, 11], rushBest: 9, bankSolved: ["a", "b"] };
    const theirs = { ...base, rating: 790, days: [10, 12], rushBest: 7, rushPerfect: true, bankSolved: ["a", "c"] };
    expect(mergePuzzles(base, ours, theirs)).toMatchObject({ rating: 810, days: [10, 11, 12], rushBest: 9, rushPerfect: true, bankSolved: ["a", "c", "b"] });
  });
});

describe("an attempt at a puzzle", () => {
  it("ends when an ordinary game takes the board, so that game cannot solve it", async () => {
    const { startGame, startPuzzle, rematch } = await import("@/game/session");
    const { PRESETS } = await import("@/engine/positions");
    startPuzzle(PRESETS[0].id);
    expect(usePuzzleStore.getState().attempt?.id).toBe(PRESETS[0].id);
    rematch();
    expect(usePuzzleStore.getState().attempt?.id).toBe(PRESETS[0].id);
    startGame({ w: null, b: { id: "glut" } }, undefined, undefined, null, false);
    expect(usePuzzleStore.getState()).toMatchObject({ attempt: null, current: null });
  });
});
