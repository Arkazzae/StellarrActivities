/**
 * The player's recent games, kept with their Stellarr progress so the statistics page and the
 * "review your last game" shortcut survive reloads, rooms and devices. Moves are stored as UCI from
 * the starting position, which keeps 40 games well inside the 64 KiB progress limit.
 */

import { create } from "zustand";
import { Chess } from "chess.js";
import type { GameResult, PieceColor, PieceType, Square } from "@/engine/types";
import { STANDARD_FEN } from "@/engine/positions";
import { currentOpponentId, getOpponent, isOpponentId, type OpponentId } from "@/ai/bots";
import { onSavedElsewhere, readSaved, writeSaved } from "@/stellarr/storage";
import { t } from "@/i18n";
import { useGameStore } from "./game";
import { useUiStore } from "./ui";

export type GameKind = "bot" | "online" | "chaos" | "position";
export type Outcome = "w" | "d" | "l";

export interface GameRecord {
  id: string;
  /** When the game ended (epoch ms). */
  at: number;
  kind: GameKind;
  /** The opponent's name as shown at the board, and the bot's id when it was a bot. */
  opponent: string;
  opponentId: OpponentId | null;
  color: PieceColor;
  outcome: Outcome;
  reason: GameResult["reason"];
  startFen: string;
  /** UCI moves from `startFen`, space-separated. */
  moves: string;
  /** Someone else's game, from the instance's list: who played `color`. */
  player?: string;
}

const KEY = "history";
export const HISTORY_LIMIT = 40;
/** Room for the moves in the saved progress (64 KiB for everything): very long games push out the oldest moves. */
const MOVES_LIMIT = 36_000;
const DAY = 24 * 60 * 60 * 1000;

function isRecord(value: unknown): value is GameRecord {
  const r = value as Partial<GameRecord> | null;
  return !!r && typeof r.id === "string" && typeof r.at === "number" && typeof r.moves === "string"
    && (r.color === "w" || r.color === "b") && (r.outcome === "w" || r.outcome === "d" || r.outcome === "l")
    && ["bot", "online", "chaos", "position"].includes(r.kind as string) && typeof r.opponent === "string";
}

/** Newest first, within the limits; a game whose moves no longer fit still counts in the statistics. */
export function trimHistory(games: readonly GameRecord[]): GameRecord[] {
  let room = MOVES_LIMIT;
  return [...games].sort((a, b) => b.at - a.at).slice(0, HISTORY_LIMIT).map((game) => {
    room -= game.moves.length;
    return room >= 0 || !game.moves ? game : { ...game, moves: "" };
  });
}

function load(): GameRecord[] {
  const saved = readSaved(KEY);
  if (!Array.isArray(saved)) return [];
  return saved.filter(isRecord).map((r) => {
    // A game against the first ladder shows the character who now stands on that rung.
    const id = currentOpponentId(r.opponentId);
    const renamed = id !== r.opponentId && isOpponentId(id);
    return {
      ...r,
      opponentId: isOpponentId(id) ? id : null,
      opponent: renamed ? getOpponent(id).name : r.opponent,
      startFen: typeof r.startFen === "string" ? r.startFen : STANDARD_FEN,
    };
  })
    .sort((a, b) => b.at - a.at).slice(0, HISTORY_LIMIT);
}

interface HistoryState {
  /** Newest first. */
  games: GameRecord[];
  add: (record: Omit<GameRecord, "id" | "at"> & Partial<Pick<GameRecord, "id" | "at">>) => void;
  /** Show a recorded game on the board, finished, with the review open. */
  openReview: (id: string) => void;
  /** Show any record on the board the same way — also the games the instance keeps. */
  openRecord: (record: GameRecord) => void;
}

/** Whether a game can be replayed for analysis: Chaos effects change the board between moves, so its moves alone do not replay. */
export function canReview(record: GameRecord): boolean {
  return record.kind !== "chaos" && record.moves.length > 0;
}

export const useHistoryStore = create<HistoryState>((set, get) => ({
  games: load(),
  add: (record) => {
    const at = record.at ?? Date.now();
    const entry: GameRecord = { ...record, at, id: record.id ?? `${at.toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}` };
    const games = trimHistory([entry, ...get().games]);
    set({ games });
    writeSaved(KEY, games);
  },
  openReview: (id) => {
    const record = get().games.find((game) => game.id === id);
    if (!record || !canReview(record)) return;
    get().openRecord(record);
  },
  openRecord: (record) => {
    const chess = new Chess(record.startFen);
    const capturedPieces: Record<PieceColor, PieceType[]> = { w: [], b: [] };
    let lastMove: { from: Square; to: Square } | null = null;
    for (const uci of record.moves.split(" ").filter(Boolean)) {
      let move;
      try {
        move = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      } catch {
        break; // a damaged record: review what replays
      }
      if (move.captured) capturedPieces[move.color === "w" ? "b" : "w"].push(move.captured as PieceType);
      lastMove = { from: move.from as Square, to: move.to as Square };
    }
    const them: PieceColor = record.color === "w" ? "b" : "w";
    const you = { userId: "player", username: record.player ?? t("player.you"), avatarUrl: null };
    const opponent = { userId: record.opponentId ?? `person:${record.opponent}`, username: record.opponent, avatarUrl: null };
    const winner: PieceColor | null = record.outcome === "d" ? null : record.outcome === "w" ? record.color : them;
    useGameStore.getState().reset();
    useGameStore.setState({
      chess,
      phase: "ended",
      startFen: new Chess(record.startFen).fen(),
      fen: chess.fen(),
      moves: chess.history(),
      lastMove,
      capturedPieces,
      reviewed: true,
      seats: record.opponentId ? { [record.color]: null, [them]: { id: record.opponentId } } as never : { w: null, b: null },
      players: { [record.color]: you, [them]: opponent } as never,
      myColor: record.player ? null : record.color,
      result: { winner, reason: record.reason },
      flipped: record.color === "b",
      viewPly: 0,
    });
    useUiStore.getState().setPanelTab("review");
    // "New game" from this review leads to the bot screen for that kind of game, not to an earlier mode.
    useUiStore.getState().setMode(record.kind === "position" ? "positions" : "vsBot");
    useUiStore.getState().setView("play");
  },
}));

/** Games finished on another device join the ones finished here. */
onSavedElsewhere(KEY, {
  merge: (_base, ours, theirs) => {
    const all = [...(Array.isArray(ours) ? ours : []), ...(Array.isArray(theirs) ? theirs : [])].filter(isRecord);
    return trimHistory([...new Map(all.map((game) => [game.id, game])).values()]);
  },
  adopt: () => useHistoryStore.setState({ games: load() }),
});

/** The outcome for the player from a result and their colour. */
export function outcomeOf(result: GameResult, color: PieceColor): Outcome {
  return result.winner === null ? "d" : result.winner === color ? "w" : "l";
}

/** Games that ended within the last `days` days (all of them for null). */
export function within(games: GameRecord[], days: number | null, now = Date.now()): GameRecord[] {
  return days === null ? games : games.filter((game) => now - game.at < days * DAY);
}

export interface DayTally { day: number; w: number; d: number; l: number }

/** Results per calendar day, oldest first, for the last `days` days ending today. */
export function tallyByDay(games: GameRecord[], days: number, now = Date.now()): DayTally[] {
  // Calendar days, counted by date: a day is 23 or 25 hours long when the clocks change.
  const dateOf = (at: number) => {
    const date = new Date(at);
    return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY;
  };
  const today = new Date(now);
  const first = dateOf(now) - (days - 1);
  const tallies: DayTally[] = Array.from({ length: days }, (_, i) => ({ day: new Date(today.getFullYear(), today.getMonth(), today.getDate() - (days - 1) + i).getTime(), w: 0, d: 0, l: 0 }));
  for (const game of games) {
    const index = dateOf(game.at) - first;
    if (index >= 0 && index < days) tallies[index][game.outcome]++;
  }
  return tallies;
}

/** The longest run of wins, in time order. */
export function longestStreak(games: GameRecord[]): number {
  let best = 0;
  let run = 0;
  for (const game of [...games].sort((a, b) => a.at - b.at)) {
    run = game.outcome === "w" ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return best;
}
