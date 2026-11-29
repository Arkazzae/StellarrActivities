// The live UI language. Inside a Stellarr frame it follows the session's
// `locale` observable; solo Pyre obeys the browser. Text itself lives in the
// per-language catalogs (src/i18n/pl.ts and en.ts) — this module only decides
// which catalog answers, and tells the panels to repaint when it changes.

export type Lang = 'pl' | 'en';

const pick = (code: string): Lang => code.toLowerCase().startsWith('pl') ? 'pl' : 'en';

// Node (tests, tooling) has no DOM: stay on the original Polish.
let current: Lang = typeof document === 'undefined' ? 'pl' : pick(navigator.language || 'pl');
const subs = new Set<(lang: Lang) => void>();

export const lang = {
  get: (): Lang => current,
  set(next: string) {
    const value = pick(next);
    if (value === current) return;
    current = value;
    if (typeof document !== 'undefined') document.documentElement.lang = value;
    for (const fn of [...subs]) fn(value);
  },
  subscribe(fn: (lang: Lang) => void) {
    subs.add(fn);
    return () => subs.delete(fn);
  },
};
