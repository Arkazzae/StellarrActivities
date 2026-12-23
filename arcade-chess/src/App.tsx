/**
 * Arcade Chess: an arcade of chess games for Stellarr. A title screen, a ladder of bots, Chaos Chess,
 * puzzles, statistics, and the voice channel's shared board for games between the people in the room.
 */

import { useEffect, useRef } from "react";
import { useSettingsStore } from "@/state/settings";
import { useUiStore } from "@/state/ui";
import { useBotMove } from "@/hooks/useBotMove";
import { usePremove } from "@/hooks/usePremove";
import { useGameLifecycle } from "@/hooks/useGameLifecycle";
import { useChaosBotDraft } from "@/hooks/useChaosBotDraft";
import { useBoardTheme } from "@/board-style";
import { setWakeLock } from "@/lib/wake-lock";
import { session } from "@/stellarr/sdk";
import { preloadSounds, resumeAudio, setSoundsEnabled, setVolume } from "@/sounds";
import { Sidebar } from "@/components/shell/Sidebar";
import { Toast } from "@/components/shell/Toast";
import { LeaveDialog } from "@/components/shell/LeaveDialog";
import { HomePage } from "@/components/home/HomePage";
import { StatsPage } from "@/components/home/StatsPage";
import { LadderPage } from "@/components/home/LadderPage";
import { PuzzlesPage } from "@/components/home/PuzzlesPage";
import { ChaosPage } from "@/components/chaos/ChaosPage";
import { MultiplayerPage } from "@/components/online/MultiplayerPage";
import { useGameStore } from "@/state/game";
import { PlayPage } from "@/components/play/PlayPage";
import { SettingsDialog } from "@/components/play/SettingsDialog";
import { PgnDialog } from "@/components/play/PgnDialog";
import { useTranslation } from "@/i18n";
import "@/styles/board.css";
import "@/styles/app.css";
import "@/styles/shell.css";
import "@/styles/pixel.css";
import "@/styles/chaos.css";

export function App() {
  const view = useUiStore((s) => s.view);
  // Multiplayer is a page of tables; the board opens only for a game joined, watched or started.
  const roomGame = useGameStore((s) => s.online !== null);
  const sound = useSettingsStore((s) => s.sound);
  const volume = useSettingsStore((s) => s.volume);
  const playing = useGameStore((s) => s.phase === "playing");
  const boardless = useGameStore((s) => s.phase === "lobby");
  // On a phone a game takes the whole screen: its own bar replaces the menu's tabs.
  const onBoard = !boardless && (view === "play" || view === "online");
  const mayWake = session().capabilities.includes("display.wakeLock");
  // Re-render the whole shell when the language changes.
  const { t, locale } = useTranslation();
  useEffect(() => {
    document.title = t("app.title");
  }, [locale, t]);

  useBotMove();
  usePremove();
  useGameLifecycle();
  useChaosBotDraft();
  useBoardTheme();

  useEffect(() => setSoundsEnabled(sound), [sound]);
  useEffect(() => setVolume(volume), [volume]);
  useEffect(() => void preloadSounds(), []);
  // A game runs for minutes on phones: keep the screen awake while one is on the board.
  useEffect(() => {
    setWakeLock(playing && mayWake);
    return () => setWakeLock(false);
  }, [playing, mayWake]);

  const mainRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 });
  }, [view]);

  return (
    <div className={`app${onBoard ? " is-on-board" : ""}`} onPointerDown={resumeAudio}>
      <Sidebar />
      <main className="app__main" ref={mainRef}>
        {view === "home" ? <HomePage />
          : view === "stats" ? <StatsPage />
          : view === "ladder" ? <LadderPage />
          : view === "puzzles" ? <PuzzlesPage />
          : view === "chaos" ? <ChaosPage />
          : view === "online" && !roomGame ? <MultiplayerPage />
          : <PlayPage />}
      </main>
      <SettingsDialog />
      <PgnDialog />
      <LeaveDialog />
      <Toast />
    </div>
  );
}
