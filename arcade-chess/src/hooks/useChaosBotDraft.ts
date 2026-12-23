import { useEffect } from "react";
import { chooseChaosEffectForBot } from "@/engine/chaos-bot";
import { getOpponent } from "@/ai/bots";
import { planChaosCard } from "@/ai/chaos-advisor";
import { triggerChat } from "@/ai/bot-chat";
import { isUnlimited } from "@/engine/clock";
import { useGameStore } from "@/state/game";
import { useUiStore } from "@/state/ui";
import { soundCard, soundDraft } from "@/sounds";

/** How long a bot looks at its three cards, and how long the one it drew lies face up before it takes effect. */
const LOOK_MS = 1200;
/** The engine helps the bot choose; should it hang, the bot decides by itself. */
const PLAN_LIMIT_MS = 6000;
export const REVEAL_MS = 2600;

/** The bot's face-up card takes effect: after a moment, or at once when the player has read it. */
export function playRevealed(): void {
  const { chaosReveal: card, setChaosReveal } = useUiStore.getState();
  const { chaos, seats, chooseChaosEffect } = useGameStore.getState();
  if (!card) return;
  setChaosReveal(null);
  const seat = chaos.draft ? seats[chaos.draft.chooser] : null;
  if (!seat || !chooseChaosEffect(card.effectId, card.squares)) return;
  triggerChat("card", getOpponent(seat.id));
}

/**
 * Chaos Chess: a bot draws its card like a person would. It looks at its hand, turns the card over
 * for the player to read, and only then plays it. The clocks stand still all the while.
 */
export function useChaosBotDraft() {
  const draft = useGameStore((state) => state.chaos.draft);
  const seats = useGameStore((state) => state.seats);
  const phase = useGameStore((state) => state.phase);
  const drafting = phase === "playing" && draft !== null;

  useEffect(() => {
    if (drafting) soundDraft();
  }, [drafting, draft?.round]);

  useEffect(() => {
    const seat = draft && seats[draft.chooser];
    if (!draft || !seat || phase !== "playing") return;
    const { chess, clock, timeControl } = useGameStore.getState();
    const { options, chooser } = draft;
    const timed = !isUnlimited(timeControl);
    const leaving = new AbortController();
    let settle = 0;
    const pause = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));
    const plan = Promise.race([
      planChaosCard(options, chess.fen(), chooser, { clock, timed }, seat.id, { signal: leaving.signal }),
      pause(PLAN_LIMIT_MS).then(() => null),
    ]).catch(() => null);
    void Promise.all([plan, pause(LOOK_MS)]).then(([card]) => {
      if (leaving.signal.aborted || useGameStore.getState().chaos.draft !== draft) return;
      useUiStore.getState().setChaosReveal(card ?? { effectId: chooseChaosEffectForBot(options, chess, chooser, clock, timed), squares: [] });
      soundCard();
      settle = window.setTimeout(playRevealed, REVEAL_MS);
    });
    return () => {
      leaving.abort();
      window.clearTimeout(settle);
      useUiStore.getState().setChaosReveal(null);
    };
  }, [draft, phase, seats]);
}
