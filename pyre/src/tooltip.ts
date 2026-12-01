// Custom tooltips for the icon controls in the top bar. Any element with
// data-tip shows one label under it: the data-tip text, or its aria-label when
// data-tip is empty, plus its key from data-key. A mouse hover shows it after
// a short wait (at once when another tip was just open) and keyboard focus
// shows it straight away; touch never does. The text is read when the tip
// opens, so a language switch needs no rebuild here. data-tip-icon-only keeps
// the tip away while the control still shows its own text label.

const GAP = 8;     // between the control and the tip, and from the window edge
const WAIT = 450;  // ms of hovering before the first tip opens
const WARM = 400;  // ms after a tip closes during which the next opens at once

/** Where a tip of the given width sits: centred under the control, inside the window. */
export function tipPlace(rect: { left: number, bottom: number, width: number }, width: number, viewport: number) {
  const centred = Math.round(rect.left + rect.width / 2 - width / 2);
  return { left: Math.max(GAP, Math.min(viewport - width - GAP, centred)), top: Math.round(rect.bottom + GAP) };
}

export function initTooltips() {
  const tip = document.createElement('div');
  tip.className = 'tip';
  tip.setAttribute('role', 'tooltip');
  tip.hidden = true;
  const text = document.createElement('span');
  const key = document.createElement('kbd');
  tip.append(text, key);
  document.body.append(tip);
  let owner: HTMLElement | null = null;
  let timer = 0;
  let closedAt = -Infinity;

  const target = (node: EventTarget | null) => node instanceof Element ? node.closest<HTMLElement>('[data-tip]') : null;
  const labelled = (el: HTMLElement) => 'tipIconOnly' in el.dataset &&
    [...el.children].some(c => c.tagName === 'SPAN' && (c as HTMLElement).offsetWidth > 0);
  function open(el: HTMLElement) {
    clearTimeout(timer);
    if (labelled(el)) return;
    owner = el;
    text.textContent = el.dataset.tip || el.getAttribute('aria-label') || '';
    key.textContent = el.dataset.key ?? '';
    key.hidden = !el.dataset.key;
    tip.hidden = false;
    const place = tipPlace(el.getBoundingClientRect(), tip.offsetWidth, document.documentElement.clientWidth);
    tip.style.left = place.left + 'px';
    tip.style.top = place.top + 'px';
  }
  function close() {
    clearTimeout(timer);
    if (owner) closedAt = performance.now();
    owner = null;
    tip.hidden = true;
  }
  function later(el: HTMLElement) {
    clearTimeout(timer);
    if (performance.now() - closedAt < WARM) open(el);
    else timer = window.setTimeout(() => open(el), WAIT);
  }

  document.addEventListener('pointerover', e => {
    if (e.pointerType !== 'mouse') return;
    const el = target(e.target);
    if (el === owner) return;
    if (owner) close();
    if (el) later(el);
  });
  document.addEventListener('pointerout', e => {
    const el = target(e.target);
    if (!el || (e.relatedTarget instanceof Node && el.contains(e.relatedTarget))) return;
    if (el === owner) close(); else clearTimeout(timer);
  });
  document.addEventListener('focusin', e => {
    const el = target(e.target);
    if (el && el.matches(':focus-visible')) open(el);
  });
  document.addEventListener('focusout', e => { if (target(e.target) === owner) close(); });
  // A press, a key or any scroll ends the tip: it never covers what you do next.
  document.addEventListener('pointerdown', close, true);
  document.addEventListener('keydown', close, true);
  addEventListener('scroll', close, true);
  addEventListener('resize', close);
  return { close };
}
