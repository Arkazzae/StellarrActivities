import { useEffect, useMemo, useRef, useState } from "react";
import { createPendingChaosChoice, getChaosTargetCount, getChaosTargetSquares, type ChaosEffectId, type ChaosHistoryEntry } from "@/engine/chaos";
import { isUnlimited } from "@/engine/clock";
import type { PieceColor, Square } from "@/engine/types";
import { useGameStore, type GameState } from "@/state/game";
import { useUiStore } from "@/state/ui";
import { getOpponent } from "@/ai/bots";
import { BotPortrait } from "@/components/BotPortrait";
import { playRevealed, REVEAL_MS } from "@/hooks/useChaosBotDraft";
import { isDialogOpen } from "@/lib/dialog";
import { soundCard, soundEffect } from "@/sounds";
import { BigCard, HandCard } from "./ChaosCard";
import { deckLeft, effectIcon, effectName } from "./meta";
import { t, tn, useTranslation } from "@/i18n";

/** The game has stopped for a draft, and the board shows the present, not an earlier move. */
export const isDrafting = (state: Pick<GameState, "chaos" | "phase" | "viewPly">) => state.chaos.draft !== null && state.phase === "playing" && state.viewPly === null;

const nameOf = (side: PieceColor) => useGameStore.getState().players[side]?.username ?? t(`side.${side}`);

/** What to point at for each step of a targeted card. */
const PROMPTS: Partial<Record<ChaosEffectId, string[]>> = {
  blink: ["piece", "square"],
  gravity_well: ["piece", "center"],
  knight_forge: ["forge"],
  bishop_forge: ["forge"],
  rook_forge: ["forge"],
  queens_gambit: ["sacrifice"],
  blood_price: ["sacrifice"],
  tactical_reset: ["first", "second"],
  chaos_swap: ["own", "enemy"],
};

/**
 * The Chaos draft, dealt beside the board so the position stays in view: three cards with their
 * rules, the opponent's card of this round, and the squares a card could touch lit up on the board.
 * While a bot chooses, its three cards lie face down.
 */
export function DraftPanel() {
  useTranslation();
  const draft = useGameStore((s) => s.chaos.draft);
  const pending = useGameStore((s) => s.chaos.pendingChoice);
  const history = useGameStore((s) => s.chaos.history);
  const picked = useGameStore((s) => s.chaos.pickedEffectIds);
  const timed = useGameStore((s) => !isUnlimited(s.timeControl));
  const seats = useGameStore((s) => s.seats);
  const choose = useGameStore((s) => s.chooseChaosEffect);
  const setPick = useUiStore((s) => s.setChaosPick);
  const [index, setIndex] = useState<number | null>(null);
  /** Phones: the hand lies over the board; this folds it away for a look. */
  const [folded, setFolded] = useState(false);
  const hand = useRef<HTMLDivElement>(null);
  const human = !!draft && !seats[draft.chooser];
  const selected = draft && index !== null ? draft.options[index] : null;

  // Every new hand starts with nothing chosen.
  useEffect(() => { setIndex(null); setFolded(false); }, [draft?.round, draft?.chooser]);
  useEffect(() => {
    setPick(selected);
    return () => setPick(null);
  }, [selected, setPick]);

  const play = (id: ChaosEffectId) => {
    if (choose(id)) soundCard();
  };

  useEffect(() => {
    if (!human || !draft || pending) return;
    const onKey = (event: KeyboardEvent) => {
      if (isDialogOpen()) return;
      const number = Number(event.key);
      const last = draft.options.length - 1;
      // The focus goes with the choice, so Enter and a screen reader mean the same card.
      const take = (i: number) => {
        setIndex(i);
        hand.current?.querySelectorAll<HTMLElement>('[role="radio"]')[i]?.focus();
      };
      if (number >= 1 && number <= last + 1) take(number - 1);
      else if (event.key === "ArrowUp" || event.key === "ArrowLeft") take(Math.max(0, (index ?? 1) - 1));
      else if (event.key === "ArrowDown" || event.key === "ArrowRight") take(Math.min(last, (index ?? -1) + 1));
      // Enter on a focused button is that button's own click.
      else if (event.key === "Enter" && selected && !(event.target instanceof HTMLButtonElement)) play(selected);
      else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!draft) return null;
  const { chooser } = draft;
  const other = chooser === "w" ? "b" : "w";
  const seat = seats[chooser];
  // The opponent's card of this round, if they chose first.
  const theirs = draft.remainingChoosers.length === 0 ? [...history].reverse().find((entry) => entry.kind === "picked" && entry.owner === other) : undefined;
  const chosen = pending?.effectId ?? selected;

  return (
    <section className={`draft${folded ? " is-folded" : ""}${pending ? " is-targeting" : ""}${human ? "" : " is-bot"}`} aria-labelledby="draft-title">
      <header className="draft__head">
        {seat
          ? <span className="draft__who" style={{ background: getOpponent(seat.id).tint }}><BotPortrait id={seat.id} thinking /></span>
          : <img className="draft__deck" src="chaos/card_back.webp" alt="" />}
        <div>
          <span role="status">{t("chaos.paused", { round: draft.round })}</span>
          <h2 id="draft-title">{seat ? t("chaos.botDrawing", { name: nameOf(chooser) }) : t("chaos.draw")}</h2>
        </div>
        {human
          ? <button type="button" className="btn draft__fold" aria-expanded={!folded} onClick={() => setFolded(!folded)}>{t(folded ? "chaos.showCards" : "chaos.showBoard")}</button>
          : null}
        <span className="draft__left">{tn("chaos.deck", deckLeft(picked[chooser], timed))}</span>
      </header>

      {theirs && (
        <p className="draft__theirs">
          <img src={effectIcon(theirs.effectId)} alt="" />
          <span>{t("chaos.theyPlayed", { name: nameOf(other) })} <strong>{effectName(theirs.effectId)}</strong></span>
        </p>
      )}

      {human ? (
        <>
          <div ref={hand} className="draft__hand" role="radiogroup" aria-label={t("chaos.cards")}>
            {draft.options.map((id, i) => (
              <HandCard
                key={id}
                id={id}
                hotkey={String(i + 1)}
                selected={id === chosen}
                dimmed={!!pending && id !== chosen}
                // The first click takes the card in hand, the second plays it.
                onSelect={() => (i === index ? play(id) : setIndex(i))}
                onPeek={(peek) => setPick(peek ?? selected)}
              />
            ))}
          </div>
          <div className="draft__foot">
            {pending
              ? <button type="button" className="btn btn--big" onClick={() => useGameStore.getState().cancelChaosTarget()}>{t("chaos.backToCards")}</button>
              : <button type="button" className="btn btn--chaos btn--big draft__play" disabled={!selected} onClick={() => selected && play(selected)}>{selected ? t("chaos.play", { name: effectName(selected) }) : t("chaos.pickFirst")}</button>}
            <span className="draft__keys">{t("chaos.keys")}</span>
          </div>
        </>
      ) : (
        <div className="draft__hand draft__hand--hidden" aria-label={t("chaos.botThinking", { name: nameOf(chooser) })}>
          {draft.options.map((id, i) => <img key={id} src="chaos/card_back.webp" alt="" draggable={false} style={{ animationDelay: `${i * 140}ms` }} />)}
        </div>
      )}
    </section>
  );
}

/** While a card waits for its square: what to point at, and the way back to the hand. */
export function TargetBanner() {
  useTranslation();
  const pending = useGameStore((s) => s.chaos.pendingChoice);
  const cancel = useGameStore((s) => s.cancelChaosTarget);
  useEffect(() => {
    if (!pending) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape" && !isDialogOpen()) cancel(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pending, cancel]);
  if (!pending) return null;
  const steps = getChaosTargetCount(pending.effectId);
  const step = pending.selectedSquares.length;
  const prompt = PROMPTS[pending.effectId]?.[step] ?? "piece";
  return (
    <div className="target-banner" role="status">
      <img src={effectIcon(pending.effectId)} alt="" />
      <span className="target-banner__text">
        <strong>{t(`chaos.target.${prompt}`)}</strong>
        <span>{effectName(pending.effectId)}{steps > 1 ? ` · ${step + 1}/${steps}` : ""}</span>
      </span>
      <button type="button" className="btn" onClick={cancel}>{t("chaos.backToCards")}</button>
    </div>
  );
}

/** The squares the highlighted card could be played on, before it is played. */
export function useCardPreview(): ReadonlySet<Square> {
  const pick = useUiStore((s) => s.chaosPick);
  const chooser = useGameStore((s) => s.chaos.draft?.chooser ?? null);
  const pending = useGameStore((s) => s.chaos.pendingChoice);
  const chess = useGameStore((s) => s.chess);
  return useMemo(() => {
    const choice = pick && chooser && !pending ? createPendingChaosChoice(chess, pick, chooser) : null;
    return new Set(choice ? getChaosTargetSquares(chess, choice) : []);
  }, [pick, chooser, pending, chess]);
}

/** The bot's card, turned over on the board for the player to read before it takes effect. */
export function ChaosReveal() {
  useTranslation();
  const card = useUiStore((s) => s.chaosReveal);
  const chooser = useGameStore((s) => s.chaos.draft?.chooser ?? null);
  if (!card || !chooser) return null;
  return (
    <div className="reveal" role="dialog" aria-label={t("chaos.reveals", { name: nameOf(chooser) })} onClick={playRevealed}>
      <p className="reveal__who">{t("chaos.reveals", { name: nameOf(chooser) })}</p>
      <BigCard id={card.effectId} />
      <button type="button" className="btn reveal__next" autoFocus>
        {t("chaos.next")}
        <i style={{ animationDuration: `${REVEAL_MS}ms` }} />
      </button>
    </div>
  );
}

/** The last chronicle entry already announced, so coming back to the board does not repeat it. */
let announced: string | null = null;

const MOMENT_MS = 2200;

/** The cards in play that have just taken effect, named over the board for a moment. */
export function ChaosMoment() {
  useTranslation();
  const history = useGameStore((s) => s.chaos.history);
  const live = useGameStore((s) => s.phase === "playing" && s.viewPly === null);
  const [shown, setShown] = useState<ChaosHistoryEntry[]>([]);
  useEffect(() => {
    if (!live) return;
    const last = history.at(-1);
    const news = history.slice(history.findIndex((entry) => entry.id === announced) + 1);
    announced = last?.id ?? null;
    const fired = news.filter((entry) => entry.kind === "triggered" && entry.move === last?.move);
    if (!fired.length) return;
    setShown(fired.slice(-3));
    soundEffect();
  }, [history, live]);
  useEffect(() => {
    if (!shown.length) return;
    const timer = window.setTimeout(() => setShown([]), MOMENT_MS);
    return () => window.clearTimeout(timer);
  }, [shown]);
  if (!live || !shown.length) return null;
  return (
    <div className="moment" key={shown[0].id} role="status">
      {shown.map((entry) => (
        <p key={entry.id}>
          <img src={effectIcon(entry.effectId)} alt="" />
          <span><strong>{effectName(entry.effectId)}</strong><span>{t("chaos.triggered", { name: nameOf(entry.owner) })}</span></span>
        </p>
      ))}
    </div>
  );
}
