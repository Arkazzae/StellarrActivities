import { getOpponent } from "@/ai/bots";
import { BotPortrait } from "@/components/BotPortrait";
import { useGameStore } from "@/state/game";
import { useUiStore } from "@/state/ui";
import { resumeGame } from "@/game/navigate";
import { useDialog } from "@/lib/dialog";
import { useTranslation } from "@/i18n";

/** Asked before a new game replaces the one being played. */
export function LeaveDialog() {
  const { t } = useTranslation();
  const leaving = useUiStore((s) => s.leaving);
  const setLeaving = useUiStore((s) => s.setLeaving);
  const seats = useGameStore((s) => s.seats);
  const moves = useGameStore((s) => s.moves.length);
  const seat = seats.w ?? seats.b;
  const card = useDialog(leaving !== null, () => setLeaving(null));

  if (!leaving) return null;
  const rival = seat ? getOpponent(seat.id) : null;
  return (
    <div className="modal" role="dialog" aria-modal="true" aria-labelledby="leave-title" onClick={() => setLeaving(null)}>
      <div ref={card} tabIndex={-1} className="modal__card leave" onClick={(event) => event.stopPropagation()}>
        {rival && <span className="leave__art"><BotPortrait id={rival.id} /></span>}
        <h2 id="leave-title">{t("leave.title")}</h2>
        <p>{t("leave.text", { name: rival?.name ?? "", move: Math.floor(moves / 2) + 1 })}</p>
        <div className="leave__actions">
          <button type="button" className="btn btn--green btn--big" autoFocus onClick={() => { setLeaving(null); resumeGame(); }}>{t("leave.stay")}</button>
          <button type="button" className="btn" onClick={() => { setLeaving(null); useGameStore.getState().reset(); leaving(); }}>{t("leave.go")}</button>
        </div>
      </div>
    </div>
  );
}
