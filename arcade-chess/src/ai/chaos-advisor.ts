/**
 * Teaches Stockfish the Chaos cards. The engine knows ordinary chess only: it would happily take a
 * pawn with a queen that Chain Reaction then turns into a pawn, or miss that a quiet king move
 * summons one. Here the cards are applied first and the engine is asked about the board they leave,
 * for the card a bot drafts and for the moves it considers afterwards.
 */

import { Chess } from "chess.js";
import { CHAOS_EFFECT_BY_ID, type ActiveChaosEffect, type ChaosEffectId } from "@/engine/chaos";
import { chaosPlays, MATE_VALUE, previewChaosMoves, type ChaosPlay, type ChaosTable } from "@/engine/chaos-bot";
import type { PieceColor, Square } from "@/engine/types";
import { CHAOS_TASTE, getCharacter, type ChaosCharacterId, type OpponentId } from "./bots";
import { scoreOf, type Candidate } from "./persona";
import { stockfishPlayer } from "./stockfish-player";

/** The cards in play as a bot sees them when it is to move. */
export interface ChaosView extends ChaosTable {
  activeEffects: Record<PieceColor, ActiveChaosEffect[]>;
  /** Half-moves played so far. */
  moveCount: number;
}

/** A card and where to play it. */
export interface ChaosPlan {
  effectId: ChaosEffectId;
  squares: Square[];
}

interface Limits {
  depth: number;
  moveTimeMs: number;
}

/** How deep a card is looked at, and how many of its targets: each costs one short search. */
const CARD_LIMITS: Limits = { depth: 7, moveTimeMs: 90 };
const CARD_TARGETS = 5;
/** Moves the engine did not list but the cards reward. */
const CARD_MOVES = 3;

const opposite = (color: PieceColor): PieceColor => (color === "w" ? "b" : "w");

/** The engine's opinion of a position, in centipawns for `side`. */
async function judge(fen: string, side: PieceColor, limits: Limits): Promise<number> {
  const position = new Chess(fen);
  const sign = position.turn() === side ? 1 : -1;
  if (position.isCheckmate()) return -MATE_VALUE * sign;
  if (position.isStalemate()) return 0;
  const { lines } = await stockfishPlayer.search({ startFen: fen, moves: [], skill: 20, lines: 1, ...limits });
  if (!lines.length) throw new Error("Stockfish gave no opinion.");
  return scoreOf(lines[0]) * sign;
}

/** One of several values, the better the likelier; the temperature (in centipawns) is how loosely. */
function pickLoosely<T>(items: readonly T[], value: (item: T) => number, temperature: number, random: () => number): T {
  const top = Math.max(...items.map(value));
  const weights = items.map((item) => Math.exp((value(item) - top) / Math.max(1, temperature)));
  let left = random() * weights.reduce((sum, weight) => sum + weight, 0);
  for (let i = 0; i < items.length; i++) {
    left -= weights[i];
    if (left <= 0) return items[i];
  }
  return items[items.length - 1];
}

/** How much worse than the best card a favourite may be before even its fan leaves it in the hand. */
const FAVOURITE_COST = 250;

/**
 * A Chaos character reaches for its favourite kind of card, most of the time, as long as the card is
 * of some use here; anyone else, and Nox, takes the best one.
 */
export function withTaste<T extends { effectId: ChaosEffectId; worth: number }>(id: string | undefined, cards: readonly T[], roll = Math.random()): T {
  const best = cards.reduce((a, b) => (b.worth > a.worth ? b : a));
  const taste = id && id in CHAOS_TASTE ? CHAOS_TASTE[id as ChaosCharacterId] : null;
  if (!taste?.favorite || roll >= taste.loyalty) return best;
  const favourites = cards.filter((card) => CHAOS_EFFECT_BY_ID[card.effectId].category === taste.favorite && card.worth >= 0 && card.worth >= best.worth - FAVOURITE_COST);
  return favourites.length ? favourites.reduce((a, b) => (b.worth > a.worth ? b : a)) : best;
}

/**
 * The card a bot plays from its three, and its targets. Each card is tried on a copy of the board
 * and the engine compares the results; without the engine the look of the board decides.
 */
export async function planChaosCard(
  options: readonly ChaosEffectId[],
  fen: string,
  owner: PieceColor,
  table: ChaosTable,
  opponent: OpponentId | undefined,
  { signal, random = Math.random }: { signal?: AbortSignal; random?: () => number } = {},
): Promise<ChaosPlan> {
  const chess = new Chess(fen);
  const hands = options.map((id) => chaosPlays(id, chess, owner, table, CARD_TARGETS));
  const worth = new Map<ChaosPlay, number>(hands.flat().map((play) => [play, play.board + play.time]));
  try {
    const now = await judge(fen, owner, CARD_LIMITS);
    for (const play of hands.flat()) {
      signal?.throwIfAborted();
      if (play.fen) worth.set(play, await judge(play.fen, owner, CARD_LIMITS) - now + play.time);
    }
  } catch (error) {
    signal?.throwIfAborted();
    console.warn("Chaos: choosing a card without the engine.", error);
    for (const play of hands.flat()) worth.set(play, play.board + play.time);
  }
  // A careless character is careless with its targets too.
  const temperature = getCharacter(opponent ?? "stockfish")?.style.temperature ?? 1;
  const cards = hands.map((plays) => {
    const play = pickLoosely(plays, (item) => worth.get(item)!, temperature / 2, random);
    return { effectId: play.effectId, squares: play.squares, worth: worth.get(play)! };
  });
  const { effectId, squares } = withTaste(opponent, cards, random());
  return { effectId, squares };
}

/**
 * The engine's candidate moves, scored again for the board the cards in play will leave, best first.
 * Moves the engine passed over but the cards reward (a pawn left behind, a fallen queen returning)
 * join the list.
 */
export async function withCards(fen: string, candidates: readonly Candidate[], view: ChaosView, limits: Limits): Promise<Candidate[]> {
  if (!view.activeEffects.w.length && !view.activeEffects.b.length) return [...candidates];
  const mover = fen.split(" ")[1] as PieceColor;
  const previews = previewChaosMoves(fen, view.activeEffects, view, view.moveCount + 1);
  const listed = new Map(candidates.map((candidate) => [candidate.uci, candidate.score]));
  const rewarded = previews
    .filter((move) => !listed.has(move.uci) && move.material + move.time > 0)
    .sort((a, b) => b.material + b.time - a.material - a.time)
    .slice(0, CARD_MOVES);
  // The move itself is already played on that board, so a ply less sees as far.
  const after = { depth: Math.max(1, limits.depth - 1), moveTimeMs: Math.max(40, Math.round(limits.moveTimeMs / 4)) };
  const scored: Candidate[] = [];
  for (const move of [...previews.filter((item) => listed.has(item.uci)), ...rewarded]) {
    const known = listed.get(move.uci);
    const board = move.changed || known === undefined || known === null ? -(await judge(move.fen, opposite(mover), after)) : known;
    scored.push({ uci: move.uci, score: board + move.time });
  }
  return scored.sort((a, b) => b.score! - a.score!);
}
