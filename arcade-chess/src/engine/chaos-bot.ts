/**
 * What the Chaos cards are worth, for the bots: which card to take, where to play it, and what the
 * cards in play will do to a move. Everything here is worked out on the board alone; the engine's
 * opinion of the resulting positions is added in src/ai/chaos-advisor.ts.
 *
 * Values are in centipawns for the bot, so a card can be weighed against a move.
 */

import { Chess } from "chess.js";
import {
  CHAOS_EFFECT_BY_ID,
  PIECE_VALUE,
  STARTING_COUNTS,
  applyImmediateChaosEffect,
  getChaosTargetSequences,
  materialScore,
  piecesFor,
  resolveChaosMove,
  type ActiveChaosEffect,
  type ChaosEffectId,
} from "./chaos";
import type { ClockState } from "./clock";
import type { Move, PieceColor, PieceType, Square } from "./types";

/** A position won or lost on the spot. */
export const MATE_VALUE = 10_000;

/** What a game in progress looks like to a bot weighing cards. */
export interface ChaosTable {
  /** Time left on each side; nothing runs while a bot thinks this over. */
  clock: ClockState;
  timed: boolean;
}

/** One way to play a card, and what it is worth. */
export interface ChaosPlay {
  effectId: ChaosEffectId;
  squares: Square[];
  /** The board it leaves, for cards that change it at once. */
  fen: string | null;
  /** Worth of the board it leaves (by its looks) or of the effect it starts. */
  board: number;
  /** Worth of the seconds it brings. */
  time: number;
}

const other = (color: PieceColor): PieceColor => (color === "w" ? "b" : "w");

/** What seconds are worth: little with minutes on the clock, a piece or more in a scramble. */
export function timeValue(seconds: number, remainingMs: number): number {
  return (100 * seconds) / Math.max(8, Math.min(200, remainingMs / 2000));
}

/** What a change of both clocks is worth to one side. Running out is the end of the game. */
export function clockSwing(before: ClockState, after: ClockState, owner: PieceColor): number {
  const enemy = other(owner);
  if (after[owner] <= 0 && before[owner] > 0) return -MATE_VALUE;
  if (after[enemy] <= 0 && before[enemy] > 0) return MATE_VALUE;
  return timeValue((after[owner] - before[owner]) / 1000, before[owner]) - timeValue((after[enemy] - before[enemy]) / 1000, before[enemy]);
}

/** What the other side can win by capturing next, dearest first. */
function losses(chess: Chess, side: PieceColor): number[] {
  const enemy = other(side);
  const list: number[] = [];
  for (const piece of piecesFor(chess, side, false)) {
    const attackers = chess.attackers(piece.square, enemy);
    if (!attackers.length) continue;
    const value = PIECE_VALUE[piece.type];
    const cheapest = Math.min(...attackers.map((square) => PIECE_VALUE[chess.get(square)!.type as PieceType]));
    const loss = chess.attackers(piece.square, side).length ? value - cheapest : value;
    if (loss > 0) list.push(loss * 100);
  }
  return list.sort((a, b) => b - a);
}

/**
 * The board at a glance: material, pieces hanging (the side to move can still save one, the other
 * cannot), pieces near the centre, and a mate already on the board.
 */
export function chaosBoardValue(chess: Chess, owner: PieceColor): number {
  const enemy = other(owner);
  const turn = chess.turn() as PieceColor;
  if (chess.isCheck() && chess.isCheckmate()) return turn === owner ? -MATE_VALUE : MATE_VALUE;
  const atRisk = (side: PieceColor) => {
    const [first = 0, second = 0, ...rest] = losses(chess, side);
    const tail = rest.reduce((sum, loss) => sum + loss, 0) * 0.1;
    return side === turn ? first * 0.15 + second * 0.5 + tail : first * 0.9 + second * 0.3 + tail;
  };
  const activity = (side: PieceColor) => piecesFor(chess, side, false).reduce((sum, piece) => {
    const file = piece.square.charCodeAt(0) - 97;
    const rank = Number(piece.square[1]) - 1;
    return sum + (7 - Math.abs(file - 3.5) - Math.abs(rank - 3.5)) * (piece.type === "p" ? 2 : 5);
  }, 0);
  return (materialScore(chess, owner) - materialScore(chess, enemy)) * 100
    + activity(owner) - activity(enemy)
    - atRisk(owner) + atRisk(enemy);
}

/** What a card that stays in play is likely to bring in this position. */
export function lastingValue(id: ChaosEffectId, chess: Chess, owner: PieceColor, { clock, timed }: ChaosTable): number {
  const enemy = other(owner);
  const own = piecesFor(chess, owner, false);
  const count = (type: PieceType) => own.filter((piece) => piece.type === type).length;
  const [p, n, b, r, q] = [count("p"), count("n"), count("b"), count("r"), count("q")];
  const officers = n + b + r + q;
  const pieces = officers + piecesFor(chess, enemy, false).filter((piece) => piece.type !== "p").length;
  const endgame = pieces <= 6;
  const missing = (type: PieceType) => count(type) < STARTING_COUNTS[type];
  const forward = owner === "w" ? 1 : -1;
  const ahead = (square: Square, steps = 1) => `${square[0]}${Number(square[1]) + forward * steps}` as Square;
  const pawns = own.filter((piece) => piece.type === "p");
  const free = pawns.filter((pawn) => !chess.get(ahead(pawn.square)));
  /** Seconds for the owner, and seconds the opponent loses. */
  const seconds = (gain: number, taken = 0) => (timed ? timeValue(gain, clock[owner]) + timeValue(taken, clock[enemy]) : 0);

  switch (id) {
    case "royal_guard": return endgame ? 260 : 140;
    case "bishops_oath": return b * (missing("p") ? 45 : 15);
    case "rook_foundry": return r * (endgame ? 60 : 40);
    case "echo_move": return 95;
    case "iron_pawns": return p ? 70 : 0;
    case "thorn_mail": return officers ? 150 : 60;
    case "phoenix_piece": return r ? 230 : n + b ? 180 : 0;
    case "necromancy": return 90;
    case "mirror_shield": return q ? 190 : r ? 140 : n + b ? 110 : 40;
    case "cursed_square": return 90;
    case "last_stand": return own.length <= 2 && r < 2 ? 480 : own.length <= 5 ? 260 : 60;
    // Its bearer turns into whatever it takes: good for the small pieces, a trap for the queen.
    case "chain_reaction": return p + n + b ? 120 : 0;
    case "promotion_rush": return Math.min(400, free.reduce((sum, pawn) => {
      const steps = Math.abs((owner === "w" ? 6 : 3) - Number(pawn.square[1])) * ((owner === "w" ? Number(pawn.square[1]) < 6 : Number(pawn.square[1]) > 3) ? 1 : 0);
      return sum + (steps === 1 ? 160 : steps === 2 ? 80 : steps > 2 ? 30 : 0);
    }, 0));
    case "scavenger": return missing("n") || missing("b") ? 130 : 45;
    case "forked_fate": return n * 50;
    case "marching_orders": return Math.min(3, free.length) * 85;
    case "soul_harvest": return missing("q") ? 320 : missing("r") ? 230 : missing("n") || missing("b") ? 160 : 90;
    case "queens_echo": return q ? 110 : 0;
    case "battle_hardened": return Math.min(3, n + b) * 45;
    case "wild_growth": return 150;
    case "pawn_legacy": return p * 14;
    case "royal_ascension": return n + b ? 190 : p ? 120 : 0;

    case "pawn_surge": return p ? seconds(12) : 0;
    case "kings_grace": return seconds(endgame ? 26 : 10);
    case "time_thief": return seconds(30, 30);
    case "sanctuary": return seconds(16);
    case "bounty_hunter": return seconds(piecesFor(chess, enemy, false).some((piece) => piece.type === "r" || piece.type === "q") ? 22 : 0);
    case "momentum": return seconds(22);
    case "frozen_file": return seconds(0, 6);
    case "safe_passage": return p ? seconds(9) : 0;
    case "underdog": return seconds(materialScore(chess, owner) + 5 <= materialScore(chess, enemy) ? 90 : 12);
    case "royal_decree": return seconds(8);
    case "void_tax": return seconds(0, 16);
    default: return 0;
  }
}

/** Every way to play one of the offered cards that is worth a look: a targeted card with its best few targets. */
export function chaosPlays(
  effectId: ChaosEffectId,
  chess: Chess,
  owner: PieceColor,
  table: ChaosTable,
  keep = 1,
): ChaosPlay[] {
  if (CHAOS_EFFECT_BY_ID[effectId].duration !== "instant") {
    return [{ effectId, squares: [], fen: null, board: lastingValue(effectId, chess, owner, table), time: 0 }];
  }
  // A hidden boon stays hidden from the bot too.
  if (effectId === "crown_of_chance") return [{ effectId, squares: [], fen: null, board: 130, time: 0 }];

  const fen = chess.fen();
  const before = chaosBoardValue(chess, owner);
  const targeted = getChaosTargetSequences(chess, effectId, owner);
  const plays: ChaosPlay[] = [];
  for (const squares of targeted.length ? targeted : [[]]) {
    const board = new Chess(fen);
    const result = applyImmediateChaosEffect(board, table.clock, effectId, owner, `${fen}:${owner}:${effectId}`, table.timed, squares);
    if (squares.length && !result.boardChanged) continue;
    plays.push({
      effectId,
      squares,
      fen: result.boardChanged ? board.fen() : null,
      board: result.boardChanged ? chaosBoardValue(board, owner) - before : 0,
      time: table.timed ? clockSwing(table.clock, result.clock, owner) : 0,
    });
  }
  if (!plays.length) return [{ effectId, squares: [], fen: null, board: 0, time: 0 }];
  return plays.sort((a, b) => b.board + b.time - a.board - a.time).slice(0, keep);
}

/** The card a bot would take by the look of the board alone. */
export function chooseChaosEffectForBot(
  options: readonly ChaosEffectId[],
  chess: Chess,
  owner: PieceColor,
  clock: ClockState,
  timed = true,
): ChaosEffectId {
  const plays = options.flatMap((id) => chaosPlays(id, chess, owner, { clock, timed }));
  return plays.reduce((best, play) => (play.board + play.time > best.board + best.time ? play : best)).effectId;
}

/** The best squares for a targeted card by the look of the board alone; none when it has no target. */
export function chooseChaosTargetsForBot(chess: Chess, effectId: ChaosEffectId, owner: PieceColor): Square[] {
  const clock: ClockState = { w: 0, b: 0, running: null, lastTick: 0 };
  return chaosPlays(effectId, chess, owner, { clock, timed: false })[0].squares;
}

/** Luck nobody can read in advance, so a bot may not either. */
const LUCK = new Set<ChaosEffectId>(["gamblers_coin", "wild_growth"]);

export interface ChaosMovePreview {
  uci: string;
  /** The board once the cards have answered the move. */
  fen: string;
  /** Whether the cards changed the board after the move. */
  changed: boolean;
  /** Material the cards add for the mover, and what the seconds they move are worth, in centipawns. */
  material: number;
  time: number;
}

/** What the cards in play, on both sides, will do to each legal move. */
export function previewChaosMoves(
  fen: string,
  activeEffects: Record<PieceColor, ActiveChaosEffect[]>,
  { clock, timed }: ChaosTable,
  ply: number,
): ChaosMovePreview[] {
  const known = {
    w: activeEffects.w.filter((effect) => !LUCK.has(effect.effectId)),
    b: activeEffects.b.filter((effect) => !LUCK.has(effect.effectId)),
  };
  const mover = fen.split(" ")[1] as PieceColor;
  return new Chess(fen).moves({ verbose: true }).map((legal) => {
    const chess = new Chess(fen);
    const move = chess.move({ from: legal.from, to: legal.to, promotion: legal.promotion }) as unknown as Move;
    const lead = materialScore(chess, mover) - materialScore(chess, other(mover));
    const plain = chess.fen();
    const result = resolveChaosMove(chess, clock, known, [], move, ply);
    return {
      uci: `${legal.from}${legal.to}${legal.promotion ?? ""}`,
      fen: chess.fen(),
      changed: chess.fen() !== plain,
      material: (materialScore(chess, mover) - materialScore(chess, other(mover)) - lead) * 100,
      time: timed ? clockSwing(clock, result.clock, mover) : 0,
    };
  });
}
