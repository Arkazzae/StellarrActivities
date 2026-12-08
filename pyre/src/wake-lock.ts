/**
 * Keeps the screen awake while a match is live. The browser only honours the
 * lock inside a frame the host granted `display.wakeLock` to, and it ends
 * whenever the page is hidden, so a visible page takes a fresh one while a
 * match still runs. Everything here is best-effort: a refused, missing or
 * interrupted lock changes nothing about the game.
 */

let sentinel: WakeLockSentinel | null = null;
let wanted = false;
let asking = false;
let watching = false;

async function acquire() {
  if (!wanted || sentinel || asking || document.visibilityState !== "visible" || !("wakeLock" in navigator)) return;
  asking = true;
  try {
    const next = await navigator.wakeLock.request("screen");
    if (!wanted) {
      // The match ended while the request was in flight.
      void next.release().catch(() => { /* already released */ });
      return;
    }
    sentinel = next;
    next.addEventListener("release", () => {
      if (sentinel !== next) return;
      sentinel = null;
      // The browser ends the lock when the page hides; the visibility
      // listener below takes it again once the page is seen.
      if (wanted && document.visibilityState === "visible") void acquire();
    });
  } catch {
    /* denied, unsupported or without a gesture: play on without the lock */
  } finally {
    asking = false;
  }
}

/** Hold the screen awake while `want`; let it go when the match ends. */
export function setWakeLock(want: boolean) {
  wanted = want;
  if (!watching) {
    watching = true;
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") void acquire();
    });
  }
  if (!want) {
    const held = sentinel;
    sentinel = null;
    void held?.release().catch(() => { /* already released */ });
    return;
  }
  void acquire();
}
