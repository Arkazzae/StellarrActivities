import { useEffect, useEffectEvent, useRef, type RefObject } from "react";

/** The dialog in front of the others, if any is open. */
function front(): Element | null {
  return [...document.querySelectorAll('[aria-modal="true"]')].at(-1) ?? null;
}

/** Whether a dialog covers the screen: the keyboard is then its own, not the board's. */
export function isDialogOpen(): boolean {
  return front() !== null;
}

/** What every dialog does: the focus moves into it (put `ref` on its card, with tabIndex -1) and Escape closes it. */
export function useDialog(open: boolean, close: () => void): RefObject<HTMLDivElement | null> {
  const card = useRef<HTMLDivElement>(null);
  const onEscape = useEffectEvent(close);
  useEffect(() => {
    if (!open) return;
    if (!card.current?.contains(document.activeElement)) card.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && front()?.contains(card.current)) onEscape();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  return card;
}
