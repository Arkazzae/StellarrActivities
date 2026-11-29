// The live text surface. `s.tools.draw` reads the Polish or English catalog
// at call time, so switching the language mid-session needs no re-import —
// panels just rebuild. Which catalog answers is decided by lang.ts: inside a
// Stellarr frame the session's locale, solo the browser's language.

import { lang } from './lang.js';
import { pl,              } from './i18n/pl.js';
import { en } from './i18n/en.js';

                                            

const at = (dict         , path          , key        )          => {
  let node                          = dict                                      ;
  for (const step of path) node = node[step]                           ;
  return node[key];
};

// A proxy over the catalog tree: objects stay live (re-resolved on every
// access), functions pick the language on every call.
const wrap = (path          )          => new Proxy(() => undefined, {
  get: (_t, key        ) => {
    const value = at(lang.get() === 'pl' ? pl : en, path, key);
    if (typeof value === 'function')
      return (...args           ) => (at(lang.get() === 'pl' ? pl : en, path, key)                                )(...args);
    // Arrays are data of the current language: hand out the live reference,
    // wrapped objects would break .map/.length/spread.
    return Array.isArray(value) ? value : value && typeof value === 'object' ? wrap([...path, key]) : value;
  },
})                      ;

export const s          = wrap([]);

/** Repaint index.html's static labels after a language switch. Elements
 * carry data-tr-en (textContent) and data-tr-title-en / data-tr-aria-en. */
export function applyDom() {
  if (typeof document === 'undefined') return;
  const english = lang.get() === 'en';
  for (const el of document.querySelectorAll             ('[data-tr-en]')) {
    if (el.dataset.trPl === undefined) el.dataset.trPl = el.textContent || '';
    el.textContent = english ? el.dataset.trEn ?? '' : el.dataset.trPl;
  }
  for (const el of document.querySelectorAll             ('[data-tr-title-en]')) {
    if (el.dataset.trTitlePl === undefined) el.dataset.trTitlePl = el.getAttribute('title') || '';
    el.setAttribute('title', english ? el.dataset.trTitleEn ?? '' : el.dataset.trTitlePl);
  }
  for (const el of document.querySelectorAll             ('[data-tr-aria-en]')) {
    if (el.dataset.trAriaPl === undefined) el.dataset.trAriaPl = el.getAttribute('aria-label') || '';
    el.setAttribute('aria-label', english ? el.dataset.trAriaEn ?? '' : el.dataset.trAriaPl);
  }
  for (const el of document.querySelectorAll                  ('[data-tr-placeholder-en]')) {
    if (el.dataset.trPlaceholderPl === undefined) el.dataset.trPlaceholderPl = el.getAttribute('placeholder') || '';
    el.setAttribute('placeholder', english ? el.dataset.trPlaceholderEn ?? '' : el.dataset.trPlaceholderPl);
  }
  for (const el of document.querySelectorAll                  ('img[data-tr-alt-en]')) {
    if (el.dataset.trAltPl === undefined) el.dataset.trAltPl = el.getAttribute('alt') || '';
    el.setAttribute('alt', english ? el.dataset.trAltEn ?? '' : el.dataset.trAltPl);
  }
}
