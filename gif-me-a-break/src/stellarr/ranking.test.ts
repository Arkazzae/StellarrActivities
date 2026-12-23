import { describe, expect, it, vi } from "vitest";
import type { Game } from "../net/game.ts";
import { saveScores } from "./ranking.ts";

const player = (id: string) => ({ id, name: id, avatar: null });

/** A finished match: Ala 3 points, Bob 2, Cyd none, Dee 1; the board refuses whoever is in `refused`. */
function finished(refused: string[], left: string[]) {
  const save = vi.fn((_entry: unknown, options: { for: string }) =>
    refused.includes(options.for) ? Promise.reject(new Error("notFound")) : Promise.resolve({}));
  const game = {
    session: { storage: { board: () => ({ save }) } },
    state: { settings: { mode: "classic" }, match: { players: ["ala", "bob", "cyd", "dee"].map(player) }, scores: { ala: 3, bob: 2, dee: 1 } },
    connected: (id: string) => !left.includes(id),
  };
  return { game: game as unknown as Game, saved: () => save.mock.calls.map(([, options]) => options.for) };
}

describe("the instance ranking", () => {
  it("keeps the score of everybody who scored", async () => {
    const { game, saved } = finished([], []);
    await saveScores(game);
    expect(saved()).toEqual(["ala", "bob", "dee"]);
  });

  it("keeps the others' scores when a player has left", async () => {
    const { game, saved } = finished(["ala"], ["ala"]);
    await saveScores(game);
    expect(saved()).toEqual(["ala", "bob", "dee"]);
  });

  it("tells when a player who is here could not be saved, after trying the rest", async () => {
    const { game, saved } = finished(["bob"], []);
    await expect(saveScores(game)).rejects.toThrow("notFound");
    expect(saved()).toEqual(["ala", "bob", "dee"]);
  });
});
