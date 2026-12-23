import { useMemo } from "react";
import { usePieceUrl } from "@/board-style";
import { BotPortrait } from "@/components/BotPortrait";
import { IconCheck, IconSwap } from "@/components/shell/Icons";
import { useTranslation } from "@/i18n";
import { ENGINE_MOVE_TIMES, getOpponent, OPPONENTS, type EngineConfig, type Opponent, type OpponentId } from "@/ai/bots";
import { hasBeaten, useStatsStore } from "@/state/stats";
import { useUiStore, type EngineSlot } from "@/state/ui";
import { startGame, startPosition } from "@/game/session";
import { chosenStart } from "@/engine/positions";
import type { PieceColor } from "@/engine/types";
import { SidePick, TimePick } from "./Choices";
import { PositionGallery } from "./PositionGallery";

const ROSTER = OPPONENTS.filter((opponent) => opponent.kind !== "chaos");

function BotCard({ opponent, selected, subtitle, beaten, onSelect }: { opponent: Opponent; selected: boolean; subtitle: string; beaten: boolean; onSelect: () => void }) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      className={`bot-card${selected ? " is-selected" : ""}`}
      onClick={onSelect}
      title={`${opponent.name}: ${opponent.description}`}
    >
      <span className="bot-card__img" style={{ background: opponent.tint }}>
        <BotPortrait id={opponent.id} />
        {beaten && <span className="beaten" role="img" aria-label={t("home.beaten")}><IconCheck /></span>}
      </span>
      <span className="bot-card__name">{opponent.name}</span>
      <span className="bot-card__rating">{subtitle}</span>
    </button>
  );
}

/** Stockfish's strength for one place at the board: skill level, depth and time per move. */
function EngineSettings({ slot, config }: { slot: EngineSlot; config: EngineConfig }) {
  const setEngine = useUiStore((s) => s.setEngine);
  const { t } = useTranslation();
  return (
    <div className="engine-config">
      <label className="range">
        <span>{t("engine.skill")}</span>
        <input type="range" min={0} max={20} step={1} value={config.skill} onChange={(e) => setEngine(slot, { skill: Number(e.target.value) })} />
        <output>{config.skill}</output>
      </label>
      <label className="range">
        <span>{t("engine.depth")}</span>
        <input type="range" min={1} max={20} step={1} value={config.depth} onChange={(e) => setEngine(slot, { depth: Number(e.target.value) })} />
        <output>{config.depth}</output>
      </label>
      <label className="select">
        <span>{t("engine.time")}</span>
        <select value={config.moveTimeMs} onChange={(e) => setEngine(slot, { moveTimeMs: Number(e.target.value) })}>
          {ENGINE_MOVE_TIMES.map((ms) => <option key={ms} value={ms}>{t("engine.seconds", { s: ms / 1000 })}</option>)}
        </select>
      </label>
      <p className="bot-select__note">{t("engine.note")}</p>
    </div>
  );
}

/** The two seats of a match: the selected one is filled from the roster below. */
function MatchSeats() {
  const { t } = useTranslation();
  const pieceUrl = usePieceUrl();
  const match = useUiStore((s) => s.match);
  const matchSide = useUiStore((s) => s.matchSide);
  const setMatchSide = useUiStore((s) => s.setMatchSide);
  const swapMatch = useUiStore((s) => s.swapMatch);
  const seat = (color: PieceColor) => {
    const bot = getOpponent(match[color]);
    return (
      <button
        type="button"
        aria-pressed={matchSide === color}
        className={`match-seat${matchSide === color ? " is-selected" : ""}`}
        onClick={() => setMatchSide(color)}
        title={t("select.seatTitle", { side: t(`side.${color}`) })}
      >
        <span className="match-seat__img" style={{ background: bot.tint }}><BotPortrait id={bot.id} /></span>
        <span className="match-seat__name">{bot.name}</span>
        <span className="match-seat__side"><img src={pieceUrl(color, "k")} alt="" />{t(`side.${color}`)}</span>
      </button>
    );
  };
  return (
    <div className="match-seats">
      {seat("w")}
      <button type="button" className="btn match-swap" onClick={swapMatch} title={t("select.swap")} aria-label={t("select.swap")}><IconSwap size={18} /></button>
      {seat("b")}
    </div>
  );
}

/**
 * The pre-game screen: play a bot, pair two bots and watch, or play a position against a bot. The
 * same roster seats the opponent, or whichever side of the match is selected.
 */
export function BotSelect() {
  const mode = useUiStore((s) => s.mode);
  const opponentId = useUiStore((s) => s.opponent);
  const match = useUiStore((s) => s.match);
  const matchSide = useUiStore((s) => s.matchSide);
  const engine = useUiStore((s) => s.engine);
  const choose = useUiStore((s) => s.choose);
  const side = useUiStore((s) => s.side);
  const setSide = useUiStore((s) => s.setSide);
  const timeId = useUiStore((s) => s.timeId);
  const setTimeId = useUiStore((s) => s.setTimeId);
  const showEval = useUiStore((s) => s.showEval);
  const setShowEval = useUiStore((s) => s.setShowEval);
  const bots = useStatsStore((s) => s.bots);
  const positionPick = useUiStore((s) => s.positionPick);
  const chess960 = useUiStore((s) => s.chess960);
  const customFen = useUiStore((s) => s.customFen);
  const startOk = useMemo(() => chosenStart({ mode, positionPick, chess960, customFen }).ok, [mode, positionPick, chess960, customFen]);
  const { t } = useTranslation();

  const isMatch = mode === "match";
  const isPositions = mode === "positions";
  const slot: EngineSlot = isMatch ? matchSide : "vs";
  const selectedId: OpponentId = isMatch ? match[matchSide] : opponentId;
  const opponent = getOpponent(opponentId);
  // A new greeting every time a different bot is picked.
  const greeting = useMemo(() => Math.floor(Math.random() * 3), [opponentId]);
  const subtitle = (bot: Opponent) => bot.kind === "engine"
    ? t("engine.summary", { skill: engine[slot].skill, depth: engine[slot].depth })
    : String(bot.rating);
  const random = () => {
    const others = ROSTER.filter((bot) => bot.id !== selectedId);
    choose(others[Math.floor(Math.random() * others.length)].id);
  };

  return (
    <div className="bot-select">
      {isPositions && <PositionGallery />}
      {isMatch ? <MatchSeats /> : (
        <div className="dialogue bot-hero" title={opponent.description}>
          <span className="dialogue__art" style={{ background: opponent.tint }}><BotPortrait id={opponent.id} /></span>
          <div className="dialogue__text">
            <h2>{opponent.name}<span>{opponent.rating ?? subtitle(opponent)}</span></h2>
            <small>{opponent.short}</small>
            <p>{opponent.text.greetings[greeting]}</p>
          </div>
        </div>
      )}

      <div className="bot-select__section">
        <h3>{isMatch ? t("select.pickFor", { side: t(`side.${matchSide}`) }) : t(isPositions ? "positions.opponent" : "select.ladder")}</h3>
        <div className="bot-grid" role="radiogroup" aria-label={t("select.ladder")}>
          {ROSTER.map((item) => (
            <BotCard key={item.id} opponent={item} selected={item.id === selectedId} subtitle={item.kind === "engine" ? `${engine[slot].skill}/20` : String(item.rating)} beaten={hasBeaten(bots, item.id)} onSelect={() => choose(item.id)} />
          ))}
          <button type="button" className="bot-card bot-card--random" onClick={random} title={t("select.randomBot")}>
            <span className="bot-card__img" aria-hidden="true">?</span>
            <span className="bot-card__name">{t("select.random")}</span>
          </button>
        </div>
        {selectedId === "stockfish" && <EngineSettings slot={slot} config={engine[slot]} />}
      </div>

      {mode === "vsBot" && (
        <div className="bot-select__section">
          <h3>{t("select.playAs")}</h3>
          <SidePick value={side} onChange={setSide} />
        </div>
      )}
      {/* A position has no clock: it is a puzzle, not a race. */}
      {!isPositions && (
        <div className="bot-select__section">
          <h3>{t("select.time")}</h3>
          <TimePick value={timeId} onChange={setTimeId} />
        </div>
      )}
      <label className="toggle bot-select__section">
        <input type="checkbox" checked={showEval} onChange={(e) => setShowEval(e.target.checked)} />
        <span className="toggle__track" />
        <span>{t("settings.evalBar")}</span>
      </label>

      <div className="bot-select__footer">
        {isPositions ? (
          <button type="button" className="btn-play" onClick={() => startPosition()} disabled={!startOk}>
            {t("positions.play", { name: opponent.name })}
          </button>
        ) : (
          <button type="button" className="btn-play" onClick={() => startGame()}>
            {t(isMatch ? "select.watch" : "select.play")}
          </button>
        )}
      </div>
    </div>
  );
}
