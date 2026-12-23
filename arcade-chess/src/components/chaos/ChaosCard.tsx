import type { CSSProperties } from "react";
import type { ChaosEffectId } from "@/engine/chaos";
import { PixelIcon } from "@/components/shell/Icons";
import { CATEGORY, RARITY, durationText, effect, effectIcon, effectName, effectTag, effectText, type ChaosCategory } from "./meta";

/** The card's picture: its illustration from the deck. */
export function CardArt({ id, className }: { id: ChaosEffectId; className: string }) {
  return <img className={className} src={effectIcon(id)} alt="" draggable={false} />;
}

/** The suits of the deck, one bitmap each: a spark, crossed blades, an hourglass, a clover; and a die for Chaos itself. */
const SIGILS: Record<ChaosCategory | "chaos", readonly string[]> = {
  arcane: [".....#.....", ".....#.....", "....###....", "....###....", "..#######..", "###########", "..#######..", "....###....", "....###....", ".....#.....", ".....#....."],
  battle: ["##.......##", "###.....###", ".###...###.", "..###.###..", "...#####...", "....###....", ".#.#####.#.", ".####.####.", "..##...##..", ".####.####.", "##..#.#..##"],
  time: [".#########.", ".#########.", "..#.....#..", "..##...##..", "...#####...", "....###....", "...##.##...", "..##.#.##..", "..#.###.#..", ".#########.", ".#########."],
  fate: [".###...###.", "#####.#####", "#####.#####", ".#########.", "...#####...", ".....#.....", "...#####...", ".#########.", "#####.#####", "#####.#####", ".###...###."],
  chaos: [".#########.", "###########", "##..###..##", "##..###..##", "###########", "####...####", "####...####", "###########", "##..###..##", "##..###..##", "###########", ".#########."],
};

export function Sigil({ kind, className = "sigil" }: { kind: ChaosCategory | "chaos"; className?: string }) {
  return <PixelIcon rows={SIGILS[kind]} className={className} />;
}

/** The card's colours as custom properties: its suit, and its rarity as the metal of the frame. */
export function cardStyle(id: ChaosEffectId, extra?: CSSProperties): CSSProperties {
  const definition = effect(id);
  const { color, deep } = CATEGORY[definition.category];
  return { "--accent": color, "--accent-deep": deep, "--metal": RARITY[definition.rarity], ...extra } as CSSProperties;
}

/** What is printed on a card: the picture, its suit and rarity, the name, the rule and how long it lasts. */
function CardFace({ id }: { id: ChaosEffectId }) {
  return (
    <>
      <span className="chaos-card__art"><CardArt id={id} className="chaos-card__img" /></span>
      <span className="chaos-card__body">
        <span className="chaos-card__type"><Sigil kind={effect(id).category} />{effectTag(id)}</span>
        <strong className="chaos-card__name">{effectName(id)}</strong>
        <span className="chaos-card__text">{effectText(id)}</span>
        <span className="chaos-card__foot">{durationText(id)}</span>
      </span>
    </>
  );
}

/** A card of the hand, lying on its side so its rule can be read beside the picture. */
export function HandCard({ id, hotkey, selected, dimmed, onSelect, onPeek }: {
  id: ChaosEffectId;
  hotkey: string;
  selected: boolean;
  dimmed: boolean;
  onSelect: () => void;
  /** The pointer or the keyboard rests on the card (null when it leaves): the board shows its targets. */
  onPeek: (id: ChaosEffectId | null) => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      disabled={dimmed}
      className={`chaos-card chaos-card--hand is-${effect(id).rarity}${selected ? " is-selected" : ""}`}
      onClick={onSelect}
      onPointerEnter={(event) => { if (event.pointerType === "mouse") onPeek(id); }}
      onPointerLeave={() => onPeek(null)}
      onFocus={() => onPeek(id)}
      onBlur={() => onPeek(null)}
      style={cardStyle(id)}
    >
      <CardFace id={id} />
      <span className="chaos-card__key" aria-hidden="true">{hotkey}</span>
    </button>
  );
}

/** A card held up to be read: the opponent's draw, a card of the deck. */
export function BigCard({ id }: { id: ChaosEffectId }) {
  return <div className={`chaos-card chaos-card--big is-${effect(id).rarity}`} style={cardStyle(id)}><CardFace id={id} /></div>;
}

/** A small face-up card: the picture and the name. */
export function ChaosMiniCard({ id, style }: { id: ChaosEffectId; style?: CSSProperties }) {
  return (
    <span className={`card-face is-${effect(id).rarity}`} style={cardStyle(id, style)}>
      <CardArt id={id} className="card-face__img" />
      <span className="card-face__body"><Sigil kind={effect(id).category} /><strong>{effectName(id)}</strong></span>
    </span>
  );
}

const FAN: ChaosEffectId[] = ["knight_forge", "hourglass", "phoenix_piece"];

/** Three cards of the deck, fanned: a picture of the game for the screens that lead to it. */
export function ChaosFan() {
  return (
    <span className="chaos-fan" aria-hidden="true">
      {FAN.map((id, i) => <ChaosMiniCard key={id} id={id} style={{ "--i": i - 1 } as CSSProperties} />)}
    </span>
  );
}
