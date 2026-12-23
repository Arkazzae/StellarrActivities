import { beforeEach, describe, expect, it, vi } from "vitest";

let saved: Record<string, unknown> = {};

vi.mock("@/stellarr/storage", () => ({
  readSaved: (key: string) => saved[key] ?? null,
  writeSaved: () => undefined,
  onSavedElsewhere: () => undefined,
}));

beforeEach(() => {
  vi.resetModules();
  saved = {};
});

const game = (id: string, opponentId: string | null, opponent: string, at: number) => ({
  id, at, kind: "bot", opponent, opponentId, color: "w", outcome: "l", reason: "checkmate", moves: "e2e4 e7e5", startFen: "",
});

describe("saved games", () => {
  it("shows a game against the first ladder as a game against the character on the same rung", async () => {
    saved = { history: [game("a", "wiktor", "Wiktor", 2), game("b", "glut", "Glut", 1), game("c", "someone", "Someone", 0)] };
    const { useHistoryStore } = await import("./history");
    const games = useHistoryStore.getState().games;
    expect(games.map((item) => [item.opponentId, item.opponent])).toEqual([["mordax", "Mordax"], ["glut", "Glut"], [null, "Someone"]]);
  });
});

describe("results day by day", () => {
  it("puts a game on its own date across the change of the clocks", async () => {
    vi.stubEnv("TZ", "Europe/Warsaw");
    const { tallyByDay } = await import("./history");
    // The night of 24/25 October 2026 is an hour longer.
    const at = (day: number, hour: number) => new Date(2026, 9, day, hour, 30).getTime();
    const games = [game("a", null, "A", at(24, 23)), game("b", null, "B", at(25, 0)), game("c", null, "C", at(26, 0))] as never;
    const days = tallyByDay(games, 4, at(26, 12));
    expect(days.map((day) => day.l)).toEqual([0, 1, 1, 1]);
    expect(days.map((day) => new Date(day.day).getDate())).toEqual([23, 24, 25, 26]);
    vi.unstubAllEnvs();
  });
});

describe("a game opened from the records", () => {
  it("is marked as over before it was shown, with the names of whoever played it", async () => {
    const { useHistoryStore } = await import("./history");
    const { useGameStore } = await import("./game");
    const startFen = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
    useHistoryStore.getState().openRecord({ ...game("x", null, "Bob", 1), kind: "online", startFen, player: "Ala" } as never);
    expect(useGameStore.getState()).toMatchObject({ phase: "ended", reviewed: true, myColor: null, seats: { w: null, b: null }, players: { w: { username: "Ala" }, b: { username: "Bob" } } });
    useGameStore.getState().reset();
    expect(useGameStore.getState().reviewed).toBe(false);
  });
});
