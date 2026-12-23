import { useEffect, useMemo, useState } from "react";
import { CHAOS_EFFECTS, isClockOnlyChaosEffect, type ChaosEffectId } from "@/engine/chaos";
import { CHAOS_TASTE, getOpponent, OPPONENTS, type ChaosCharacterId, type OpponentId } from "@/ai/bots";
import { BotPortrait } from "@/components/BotPortrait";
import { SidePick, TimePick } from "@/components/play/Choices";
import { IconCheck } from "@/components/shell/Icons";
import { useGameStore } from "@/state/game";
import { useHistoryStore } from "@/state/history";
import { useUiStore } from "@/state/ui";
import { guardGame, resumeGame } from "@/game/navigate";
import { startGame } from "@/game/session";
import { resumeAudio } from "@/sounds";
import { BigCard, ChaosFan, ChaosMiniCard, Sigil } from "./ChaosCard";
import { CATEGORY, effectName, type ChaosCategory } from "./meta";
import { t, tn, useTranslation } from "@/i18n";

const BOTS = OPPONENTS.filter((opponent) => opponent.kind === "chaos");
const CATEGORIES: ChaosCategory[] = ["arcane", "battle", "time", "fate"];
const CLOCK_ONLY = CHAOS_EFFECTS.filter((item) => isClockOnlyChaosEffect(item.id)).length;

/**
 * The Chaos Chess menu, laid out like a fighting game's character select: the five rivals (each with
 * a favourite kind of card), the chosen one speaking, the colour and the clock. Below, how a draft
 * works and the whole deck to browse.
 */
export function ChaosPage() {
  useTranslation();
  const chaosOpponent = useUiStore((s) => s.chaosOpponent);
  const chooseChaos = useUiStore((s) => s.chooseChaos);
  const side = useUiStore((s) => s.side);
  const setSide = useUiStore((s) => s.setSide);
  const timeId = useUiStore((s) => s.timeId);
  const setTimeId = useUiStore((s) => s.setTimeId);
  const games = useHistoryStore((s) => s.games);
  const running = useGameStore((s) => s.phase === "playing" && s.chaos.enabled && !s.online);
  const [filter, setFilter] = useState<ChaosCategory | null>(null);
  const [shown, setShown] = useState<ChaosEffectId | null>(null);

  const chaosGames = useMemo(() => games.filter((game) => game.kind === "chaos"), [games]);
  const record = (id: OpponentId | null) => {
    const list = id ? chaosGames.filter((game) => game.opponentId === id) : chaosGames;
    const count = (outcome: "w" | "d" | "l") => list.filter((game) => game.outcome === outcome).length;
    return { w: count("w"), d: count("d"), l: count("l"), n: list.length };
  };
  const total = record(null);
  const bot = getOpponent(chaosOpponent);
  const taste = CHAOS_TASTE[bot.id as ChaosCharacterId];
  const mine = record(bot.id);
  const greeting = useMemo(() => Math.floor(Math.random() * 3), [chaosOpponent]);
  const deck = filter ? CHAOS_EFFECTS.filter((item) => item.category === filter) : CHAOS_EFFECTS;

  const play = () => {
    resumeAudio();
    guardGame(() => {
      useUiStore.getState().setMode("chaos");
      startGame();
    });
  };

  return (
    <div className="chaos-page">
      <header className="chaos-hero">
        <img className="chaos-hero__art" src="chaos/hero.webp" alt="" />
        <div className="chaos-hero__text">
          <h1>Chaos Chess</h1>
          <p>{t("chaosPage.lead")}</p>
          {total.n > 0 && <p className="chaos-hero__record">{t("chaosPage.record", { w: total.w, d: total.d, l: total.l })}</p>}
          {running && <button type="button" className="btn btn--green btn--big" onClick={resumeGame}>{t("home.continue")}</button>}
        </div>
      </header>

      <section className="versus" aria-labelledby="chaos-rivals">
        <div className="versus__rivals">
          <h2 id="chaos-rivals">{t("chaosPage.rivals")}</h2>
          <div className="versus__roster" role="radiogroup" aria-labelledby="chaos-rivals">
            {BOTS.map((rival) => {
              const suit = CHAOS_TASTE[rival.id as ChaosCharacterId].favorite;
              const selected = rival.id === chaosOpponent;
              return (
                <button key={rival.id} type="button" role="radio" aria-checked={selected} className={`chaos-rival${selected ? " is-selected" : ""}`} onClick={() => chooseChaos(rival.id)} title={`${rival.name} · ${rival.short}`}>
                  <span className="chaos-rival__art" style={{ background: rival.tint }}>
                    <BotPortrait id={rival.id} />
                    {record(rival.id).w > 0 && <span className="beaten" role="img" aria-label={t("home.beaten")}><IconCheck /></span>}
                  </span>
                  <strong>{rival.name}</strong>
                  <span className="chaos-rival__meta" style={{ color: suit ? CATEGORY[suit].color : "var(--chaos-hi)" }}><Sigil kind={suit ?? "chaos"} />{rival.rating}</span>
                </button>
              );
            })}
          </div>
          <div className="dialogue">
            <span className="dialogue__art" style={{ background: bot.tint }}><BotPortrait id={bot.id} /></span>
            <div className="dialogue__text">
              <h3>{bot.name}<span>{bot.short}</span></h3>
              <p>{bot.text.greetings[greeting]}</p>
              <small style={taste.favorite ? { color: CATEGORY[taste.favorite].color } : { color: "var(--chaos-hi)" }}>
                <Sigil kind={taste.favorite ?? "chaos"} />{t(`chaosPage.taste.${taste.favorite ?? "best"}`)}
                {mine.n > 0 && <span>{t("chaosPage.vs", { w: mine.w, d: mine.d, l: mine.l })}</span>}
              </small>
            </div>
          </div>
        </div>

        <aside className="versus__setup" aria-label={t("chaosPage.setup")}>
          <h3>{t("select.playAs")}</h3>
          <SidePick value={side} onChange={setSide} />
          <h3>{t("select.time")}</h3>
          <TimePick value={timeId} onChange={setTimeId} />
          <p className="versus__note">{timeId === "none" ? tn("chaosPage.noClock", CLOCK_ONLY) : t("chaosPage.withClock")}</p>
          <button type="button" className="btn-play btn-play--chaos" onClick={play}>{t("chaosPage.play", { name: bot.name })}</button>
        </aside>
      </section>

      <section className="chaos-how" aria-labelledby="chaos-how">
        <ChaosFan />
        <div>
          <h2 id="chaos-how">{t("chaosPage.howTitle")}</h2>
          <ol className="chaos-how__steps">
            <li><strong>{t("chaosPage.how1")}</strong> {t("chaosPage.how1Text")}</li>
            <li><strong>{t("chaosPage.how2")}</strong> {t("chaosPage.how2Text")}</li>
            <li><strong>{t("chaosPage.how3")}</strong> {t("chaosPage.how3Text")}</li>
          </ol>
        </div>
      </section>

      <section className="chaos-deck" aria-labelledby="chaos-deck">
        <div className="chaos-deck__head">
          <h2 id="chaos-deck">{t("chaosPage.deck", { n: CHAOS_EFFECTS.length })}</h2>
          <div className="segmented" role="radiogroup" aria-label={t("chaosPage.filter")}>
            <button type="button" role="radio" aria-checked={filter === null} className={filter === null ? "is-selected" : ""} onClick={() => setFilter(null)}>{t("stats.all")}</button>
            {CATEGORIES.map((category) => (
              <button key={category} type="button" role="radio" aria-checked={filter === category} className={filter === category ? "is-selected" : ""} onClick={() => setFilter(category)}>
                <Sigil kind={category} />{t(`chaos.cat.${category}`)}
              </button>
            ))}
          </div>
        </div>
        {filter && <p className="chaos-deck__note">{t(`chaos.cat.${filter}`)}: {t(`chaos.catNote.${filter}`)}.</p>}
        <div className="chaos-deck__grid">
          {deck.map((item) => (
            <button key={item.id} type="button" className="deck-card" onClick={() => setShown(item.id)} aria-label={effectName(item.id)}>
              <ChaosMiniCard id={item.id} />
            </button>
          ))}
        </div>
      </section>

      {shown && <CardDialog id={shown} onShow={setShown} onClose={() => setShown(null)} deck={deck.map((item) => item.id)} />}
    </div>
  );
}

/** One card at full size over the page; the arrows leaf through the deck as it is filtered. */
function CardDialog({ id, deck, onShow, onClose }: { id: ChaosEffectId; deck: ChaosEffectId[]; onShow: (id: ChaosEffectId) => void; onClose: () => void }) {
  const at = deck.indexOf(id);
  const turn = (by: number) => onShow(deck[(at + by + deck.length) % deck.length]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      else if (event.key === "ArrowLeft") turn(-1);
      else if (event.key === "ArrowRight") turn(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  return (
    <div className="card-dialog" role="dialog" aria-modal="true" aria-label={effectName(id)} onClick={onClose}>
      <div onClick={(event) => event.stopPropagation()}>
        <BigCard id={id} />
        {isClockOnlyChaosEffect(id) && <p>{t("chaosPage.clockOnly")}</p>}
        <div className="card-dialog__nav">
          <button type="button" className="btn" onClick={() => turn(-1)}>{t("chaosPage.prev")}</button>
          <button type="button" className="btn btn--green" autoFocus onClick={onClose}>{t("chaosPage.close")}</button>
          <button type="button" className="btn" onClick={() => turn(1)}>{t("chaosPage.next")}</button>
        </div>
      </div>
    </div>
  );
}
