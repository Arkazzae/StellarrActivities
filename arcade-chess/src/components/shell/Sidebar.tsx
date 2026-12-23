import { useUiStore, type View } from "@/state/ui";
import { useGameStore } from "@/state/game";
import { useStatsStore } from "@/state/stats";
import { useOnlineStore } from "@/online/sync";
import { PersonAvatar } from "@/components/BotPortrait";
import { goTo } from "@/game/navigate";
import { session } from "@/stellarr/sdk";
import { useTranslation } from "@/i18n";
import { IconGear } from "./Icons";

/** The menu: every screen of the arcade. On a phone the first five are the tabs at the bottom, the rest sit in the bar at the top. */
const ITEMS: { view: View; icon: string; label: string; short?: string; minor?: boolean }[] = [
  { view: "home", icon: "home", label: "nav.home" },
  { view: "play", icon: "play", label: "nav.play" },
  { view: "chaos", icon: "chaos", label: "nav.chaos", short: "nav.chaosShort" },
  { view: "puzzles", icon: "puzzles", label: "nav.puzzles" },
  { view: "online", icon: "room", label: "nav.online" },
  { view: "ladder", icon: "ladder", label: "nav.ladder", minor: true },
  { view: "stats", icon: "stats", label: "nav.stats", minor: true },
];

/** The screen the menu highlights: on the board, the kind of game being shown or set up. */
function useActiveView(): View {
  const view = useUiStore((s) => s.view);
  const mode = useUiStore((s) => s.mode);
  const phase = useGameStore((s) => s.phase);
  const drill = useGameStore((s) => s.drill);
  const chaos = useGameStore((s) => s.chaos.enabled);
  const solving = useGameStore((s) => s.solver !== null);
  if (view !== "play") return view;
  if (drill) return "puzzles";
  if (phase !== "lobby") return chaos ? "chaos" : solving ? "puzzles" : "play";
  return mode === "positions" ? "puzzles" : mode === "chaos" ? "chaos" : "play";
}

/** The main menu, then the player, the language and the settings. */
export function Sidebar() {
  const { t, locale, setLocale } = useTranslation();
  const active = useActiveView();
  const view = useUiStore((s) => s.view);
  const setSettingsOpen = useUiStore((s) => s.setSettingsOpen);
  const online = useOnlineStore((s) => s.available);
  const roomLive = useOnlineStore((s) => s.shared.tables.some((table) => table.match && !table.match.result));
  const elo = useStatsStore((s) => s.rating.elo);
  // A game left running on the board, or one that ended unseen, is marked where it can be picked up again.
  const waiting = useGameStore((s): View | null => (s.phase !== "playing" && !s.unseen) || s.online ? null : s.drill || s.solver ? "puzzles" : s.chaos.enabled ? "chaos" : "play");
  const me = session().context.me;
  const myName = online ? me.name : t("player.you");

  const button = ({ view: target, icon, label, short }: (typeof ITEMS)[number], className: string) => {
    const dot = target === "online" ? roomLive && t("nav.onlineLive") : waiting === target && view !== "play" && t("nav.gameWaiting");
    return (
      <button type="button" className={`${className}${active === target ? " is-active" : ""}`} aria-current={active === target ? "page" : undefined} onClick={() => goTo(target)} title={t(label)}>
        <img src={`icons/nav/${icon}.webp`} alt="" draggable={false} />
        <span className={short && "is-long"}>{t(label)}</span>
        {short && <span className="is-short">{t(short)}</span>}
        {dot && <i className="sidebar__dot" role="img" aria-label={dot} title={dot} />}
      </button>
    );
  };

  return (
    <nav className="sidebar" aria-label={t("nav.menu")}>
      <button type="button" className="sidebar__logo" onClick={() => goTo("home")} aria-label={`Arcade Chess · ${t("nav.home")}`}>
        <img className="sidebar__mark" src="icon.png" alt="" width={32} height={32} draggable={false} />
        <span className="logo__word">Arcade<b>Chess</b></span>
      </button>
      <ul className="sidebar__nav">
        {ITEMS.map((item) => <li key={item.view} className={item.minor ? "is-minor" : undefined}>{button(item, "sidebar__item")}</li>)}
      </ul>
      <div className="sidebar__bottom">
        <div className="sidebar__me">
          <PersonAvatar name={myName} url={online ? me.avatar : null} />
          <div><strong>{myName}</strong><small>{online ? t("sidebar.elo", { elo }) : t("sidebar.offline")}</small></div>
        </div>
        <div className="sidebar__tools">
          {ITEMS.filter((item) => item.minor).map((item) => <span key={item.view} className="sidebar__quick">{button(item, "sidebar__tool")}</span>)}
          <button type="button" className="sidebar__tool" aria-label={t("nav.language")} title={t("nav.language")} onClick={() => setLocale(locale === "en" ? "pl" : "en")}>
            {locale === "en" ? "EN" : "PL"}
          </button>
          <button type="button" className="sidebar__tool" aria-label={t("nav.settings")} title={t("nav.settings")} onClick={() => setSettingsOpen(true)}>
            <IconGear size={20} />
          </button>
        </div>
      </div>
    </nav>
  );
}
