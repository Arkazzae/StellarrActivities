/** The choices made before a game, the same on every screen that starts one: the colour and the clock. */

import { usePieceUrl } from "@/board-style";
import { useTranslation } from "@/i18n";
import { TIME_OPTIONS, type SideChoice } from "@/state/ui";

const SIDES: SideChoice[] = ["w", "random", "b"];

export function KingIcon({ side }: { side: SideChoice }) {
  const pieceUrl = usePieceUrl();
  if (side === "random") {
    return (
      <span className="side-king side-king--random">
        <img src={pieceUrl("w", "k")} alt="" />
        <img src={pieceUrl("b", "k")} alt="" />
      </span>
    );
  }
  return <span className="side-king"><img src={pieceUrl(side, "k")} alt="" /></span>;
}

/** White, either, or Black. */
export function SidePick({ value, onChange }: { value: SideChoice; onChange: (side: SideChoice) => void }) {
  const { t } = useTranslation();
  return (
    <div className="side-pick" role="radiogroup" aria-label={t("select.colorAria")}>
      {SIDES.map((item) => (
        <button key={item} type="button" role="radio" aria-checked={value === item} className={value === item ? "is-selected" : ""} onClick={() => onChange(item)} title={t(`side.${item}`)} aria-label={t(`side.${item}`)}>
          <KingIcon side={item} />
        </button>
      ))}
    </div>
  );
}

/** The clock, one tap away instead of inside a list. */
export function TimePick({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const { t } = useTranslation();
  return (
    <div className="time-pick" role="radiogroup" aria-label={t("select.time")}>
      {TIME_OPTIONS.map((option) => (
        <button key={option.id} type="button" role="radio" aria-checked={value === option.id} className={value === option.id ? "is-selected" : ""} onClick={() => onChange(option.id)}>
          {option.id === "none" ? t("time.none") : option.label}
        </button>
      ))}
    </div>
  );
}
