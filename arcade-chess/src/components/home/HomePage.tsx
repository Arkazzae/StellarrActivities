import { useMemo } from "react";
import { BotPortrait } from "@/components/BotPortrait";
import { ChaosFan } from "@/components/chaos/ChaosCard";
import { MiniBoard } from "@/components/play/PositionGallery";
import { IconCheck } from "@/components/shell/Icons";
import { getOpponent, OPPONENTS } from "@/ai/bots";
import { CHAOS_EFFECTS } from "@/engine/chaos";
import { dailyBankPuzzle } from "@/engine/puzzle-bank";
import { goTo, guardGame, isPuzzle, openLobby, resumeGame } from "@/game/navigate";
import { useOnlineStore } from "@/online/sync";
import { useDrillStore } from "@/state/drill";
import { useGameStore } from "@/state/game";
import { usePuzzleStore, dayNumber } from "@/state/puzzles";
import { hasBeaten, useStatsStore } from "@/state/stats";
import { tn, useTranslation } from "@/i18n";

const LADDER = OPPONENTS.filter((opponent) => opponent.kind === "character");

/** The game left on the board: whose move it is does not matter here, only the way back to it. */
function useWaitingGame() {
  const phase = useGameStore((s) => s.phase);
  const online = useGameStore((s) => s.online);
  const puzzle = useGameStore(isPuzzle);
  const seats = useGameStore((s) => s.seats);
  const moves = useGameStore((s) => s.moves.length);
  const seat = seats.w ?? seats.b;
  if (phase !== "playing" || online || puzzle || !seat) return null;
  return { rival: getOpponent(seat.id), move: Math.floor(moves / 2) + 1, watching: !!seats.w && !!seats.b };
}

/**
 * The title screen: the next rival of the ladder steps forward and speaks (or the game in progress
 * waits to be continued), the whole ladder lies below, and the arcade's other games wait beside it.
 */
export function HomePage() {
  const { t } = useTranslation();
  const bots = useStatsStore((s) => s.bots);
  const waiting = useWaitingGame();
  const next = LADDER.find((bot) => !hasBeaten(bots, bot.id)) ?? null;
  const beaten = LADDER.filter((bot) => hasBeaten(bots, bot.id)).length;
  const rival = waiting?.rival ?? next ?? getOpponent("stockfish");
  // Picked once per rival; the text itself follows the language.
  const pick = useMemo(() => Math.random(), [rival.id]);
  const greeting = rival.text.greetings[Math.floor(pick * rival.text.greetings.length)];
  const daily = dailyBankPuzzle();
  const dailySide = daily.fen.split(" ")[1] === "b" ? "b" : "w";
  const dailyDone = usePuzzleStore((s) => s.days.includes(dayNumber(new Date())));
  const people = useOnlineStore((s) => (s.available ? s.participants.filter((person) => person.connected && person.id !== s.me).length : 0));
  const table = useOnlineStore((s) => s.shared.tables.find((item) => !item.match && item.host !== s.me));
  const room = table ? t("home.roomTable", { name: table.hostName }) : people ? tn("home.roomPeople", people) : t("home.roomEmpty");

  return (
    <div className="home">
      <section className="title-screen" aria-labelledby="home-title">
        <img className="title-screen__art" src="cover.webp" alt="" />
        <h1 id="home-title" className="title-screen__logo">Arcade<b>Chess</b></h1>
        <div className="dialogue">
          <span className="dialogue__art" style={{ background: rival.tint }}><BotPortrait id={rival.id} /></span>
          <div className="dialogue__text">
            <h2>
              {rival.name}
              <span>{waiting ? t("home.move", { move: waiting.move }) : rival.rating ?? rival.short}</span>
            </h2>
            <p>{waiting ? t(waiting.watching ? "home.matchWaits" : "home.gameWaits") : greeting}</p>
          </div>
          <div className="dialogue__actions">
            {waiting
              ? <button type="button" className="btn btn--green btn--big" onClick={resumeGame}>{t("home.continue")}</button>
              : <button type="button" className="btn btn--green btn--big" onClick={() => openLobby("vsBot", rival.id)}>{t(next ? "home.fight" : "home.playOn")}</button>}
          </div>
        </div>
      </section>

      <section className="ladder-path" aria-labelledby="ladder-path">
        <div className="ladder-path__head">
          <h2 id="ladder-path">{t("home.ladder")}</h2>
          <span>{next ? t("home.ladderProgress", { beaten, total: LADDER.length }) : t("home.ladderDone")}</span>
          <button type="button" className="link" onClick={() => goTo("ladder")}>{t("home.ladderOpen")}</button>
        </div>
        <ol>
          {LADDER.map((bot) => {
            const done = hasBeaten(bots, bot.id);
            const isNext = bot.id === next?.id;
            return (
              <li key={bot.id} className={done ? "is-done" : isNext ? "is-next" : ""}>
                <button type="button" onClick={() => openLobby("vsBot", bot.id)} title={`${bot.name} · ${bot.short}`}>
                  <span className="ladder-path__art" style={{ background: bot.tint }}>
                    <BotPortrait id={bot.id} />
                    {done && <span className="beaten" role="img" aria-label={t("home.beaten")}><IconCheck /></span>}
                  </span>
                  <strong>{bot.name}</strong>
                  <span>{isNext ? t("home.nextRival") : bot.rating}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </section>

      <div className="home__modes">
        <section className="mode mode--chaos">
          <ChaosFan />
          <div className="mode__text">
            <h2>Chaos Chess</h2>
            <p>{t("home.chaosNote", { n: CHAOS_EFFECTS.length })}</p>
            <button type="button" className="btn btn--chaos btn--big" onClick={() => goTo("chaos")}>{t("home.chaosOpen")}</button>
          </div>
        </section>
        <section className="mode">
          <MiniBoard fen={daily.fen} />
          <div className="mode__text">
            <h2>{t("puzzles.daily")}</h2>
            <p>{t(daily.mateIn === 1 ? "drill.mate1" : "drill.mate2", { side: t(`side.${dailySide}`) })}</p>
            <button type="button" className="btn" onClick={() => guardGame(() => useDrillStore.getState().start("daily"))}>{t(dailyDone ? "puzzles.again" : "puzzles.solve")}</button>
          </div>
        </section>
        <section className="mode">
          <img className="mode__icon" src="icons/nav/room.webp" alt="" />
          <div className="mode__text">
            <h2>{t("nav.online")}</h2>
            <p>{room}</p>
            <button type="button" className="btn" onClick={() => goTo("online")}>{t("home.roomOpen")}</button>
          </div>
        </section>
      </div>
    </div>
  );
}
