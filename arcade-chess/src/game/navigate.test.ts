import { beforeEach, describe, expect, it, vi } from "vitest";
import { useGameStore } from "@/state/game";
import { useUiStore } from "@/state/ui";
import type { Move } from "@/engine/types";
import { PRESETS } from "@/engine/positions";
import { finishGame, startGame, startPosition, startPuzzle } from "./session";
import { gameAtStake, goTo, guardGame, isPuzzle, openLobby } from "./navigate";

const play = (...moves: string[]) => {
  for (const san of moves) useGameStore.getState().applyMove(useGameStore.getState().chess.move(san) as unknown as Move);
};
const ui = () => useUiStore.getState();

beforeEach(() => {
  useGameStore.getState().reset();
  ui().setLeaving(null);
  ui().setMode("vsBot");
  ui().setSide("w");
  ui().choose("glut");
  ui().setView("home");
});

describe("leaving a game against a bot", () => {
  it("counts a game as at stake once both sides have moved", () => {
    expect(gameAtStake()).toBe(false);
    startGame();
    play("e4");
    expect(gameAtStake()).toBe(false);
    play("e5");
    expect(gameAtStake()).toBe(true);
  });

  it("asks before another game replaces it, and does nothing until answered", () => {
    startGame();
    play("e4", "e5");
    const other = vi.fn();
    guardGame(other);
    expect(other).not.toHaveBeenCalled();
    expect(ui().leaving).toBe(other);
    expect(useGameStore.getState().phase).toBe("playing");
  });

  it("never asks about a match between two bots or a finished game", () => {
    ui().setMode("match");
    startGame();
    play("e4", "e5");
    expect(gameAtStake()).toBe(false);
    ui().setMode("vsBot");
    startGame();
    play("e4", "e5");
    useGameStore.getState().setResult({ winner: "b", reason: "resignation" });
    expect(gameAtStake()).toBe(false);
  });
});

describe("the menu", () => {
  it("leads back to the game that is still being played", () => {
    startGame();
    play("e4", "e5");
    goTo("stats");
    expect(ui().view).toBe("stats");
    expect(useGameStore.getState().phase).toBe("playing");
    goTo("play");
    expect(ui().view).toBe("play");
    expect(ui().leaving).toBeNull();
    expect(useGameStore.getState().moves).toHaveLength(2);
  });

  it("leads back to a Chaos game from Chaos Chess, and asks from Play", () => {
    ui().setMode("chaos");
    startGame();
    play("e4", "e5");
    goTo("home");
    goTo("chaos");
    expect(ui().view).toBe("play");
    goTo("play");
    expect(ui().leaving).not.toBeNull();
    expect(useGameStore.getState().chaos.enabled).toBe(true);
  });

  it("opens the bot screen with the opponent picked on the ladder", () => {
    openLobby("vsBot", "bogdan");
    expect(ui()).toMatchObject({ view: "play", mode: "vsBot", opponent: "bogdan" });
    expect(useGameStore.getState().phase).toBe("lobby");
  });
});

describe("a game that ends while the player is elsewhere", () => {
  it("waits on the board to be seen", () => {
    startGame();
    play("e4", "e5");
    goTo("stats");
    finishGame({ winner: "b", reason: "timeout" });
    expect(useGameStore.getState().unseen).toBe(true);
    goTo("play");
    expect(ui().view).toBe("play");
    expect(useGameStore.getState()).toMatchObject({ phase: "ended", unseen: false });
    // Once seen, Play sets up a new game.
    goTo("stats");
    goTo("play");
    expect(useGameStore.getState().phase).toBe("lobby");
  });
});

describe("a set-up position", () => {
  it("is at stake like any game, unlike a puzzle that can be opened again", () => {
    // A Chess960 start.
    startPosition("bqnbrnkr/pppppppp/8/8/8/8/PPPPPPPP/BQNBRNKR w - - 0 1");
    play("e4", "e5");
    expect(gameAtStake()).toBe(true);
    useGameStore.getState().reset();
    startPuzzle(PRESETS[0].id);
    expect(isPuzzle(useGameStore.getState())).toBe(true);
    expect(gameAtStake()).toBe(false);
  });

  it("is picked up again from Puzzles", () => {
    startPuzzle(PRESETS[0].id);
    goTo("home");
    goTo("puzzles");
    expect(ui().view).toBe("play");
    goTo("puzzles");
    expect(ui().view).toBe("puzzles");
  });
});
