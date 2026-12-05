// The pinned inspector: Ctrl + click pins a cell (on the phone, tap the
// probe chip); the card follows the cell through zoom and pan and reads it
// four times a second. Components get their state and setpoint as controls,
// which change the chamber through a session command.
import { inspect, type Inspection } from './probe.ts';
import { formatTemperature } from './temperature.ts';
import { swatch } from './palette.ts';
import { s } from './i18n.ts';
import type { CellSample } from './cell-sample.ts';

export interface InspectorHooks {
  /** Chamber dimensions; a constant pair while the chamber runs in a worker. */
  dims(): [number, number];
  /** The pinned cell's latest sample, or null until one has arrived. */
  sample(x: number, y: number): CellSample | null;
  /** Stage pixels of a cell's centre. */
  toStage(x: number, y: number): [number, number];
  stageSize(): [number, number];
  retrim(x: number, y: number, change: { temp?: number, state?: 0 | 1 }): void;
  phone(): boolean;
}

const SAMPLES = 40; // 10 s at four readings a second
const decimal = new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 2 });

export function initInspector(card: HTMLElement, marker: HTMLElement, leader: SVGSVGElement, hooks: InspectorHooks) {
  const $ = <T extends Element>(selector: string) => card.querySelector<T>(selector)!;
  let pin: { x: number, y: number } | null = null;
  let history: number[] = [];
  let signature = '';

  function controls(info: Inspection) {
    const box = $<HTMLDivElement>('.ins-controls');
    const c = info.component;
    const next = c ? `${info.kind}:${c.state}:${c.setpoint?.text ?? ''}` : '';
    if (next === signature) return;
    signature = next;
    box.replaceChildren();
    box.hidden = !c;
    if (!c || !pin) return;
    const { x, y } = pin;
    const row = (label: string) => {
      const r = document.createElement('div');
      r.className = 'ins-row';
      const l = document.createElement('span');
      l.textContent = label;
      r.append(l);
      box.append(r);
      return r;
    };
    const toggle = document.createElement('div');
    toggle.className = 'segmented small text';
    toggle.setAttribute('role', 'radiogroup');
    toggle.setAttribute('aria-label', c.stateLabel);
    c.states.forEach((label, n) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', String(c.state === n));
      b.textContent = label;
      b.onclick = () => hooks.retrim(x, y, { state: n as 0 | 1 });
      toggle.append(b);
    });
    row(c.stateLabel).append(toggle);
    if (c.setpoint) {
      const sp = c.setpoint;
      const stepper = document.createElement('div');
      stepper.className = 'ins-stepper';
      const nudge = (sign: number) => () => hooks.retrim(x, y, { temp: sp.toTemp(sp.value + sign * sp.step) });
      const minus = document.createElement('button');
      minus.type = 'button';
      minus.textContent = '−';
      minus.setAttribute('aria-label', s.inspector.less(sp.label));
      minus.onclick = nudge(-1);
      const value = document.createElement('output');
      value.className = 'mono';
      value.textContent = sp.text;
      const plus = document.createElement('button');
      plus.type = 'button';
      plus.textContent = '+';
      plus.setAttribute('aria-label', s.inspector.more(sp.label));
      plus.onclick = nudge(1);
      stepper.append(minus, value, plus);
      const r = row(sp.label);
      r.append(stepper);
      const note = document.createElement('small');
      note.textContent = sp.note;
      r.append(note);
    }
  }

  function read() {
    if (!pin) return;
    const [w, h] = hooks.dims();
    if (pin.x >= w || pin.y >= h) return unpinned();
    const cell = hooks.sample(pin.x, pin.y);
    // In worker mode the sample trails a message round trip; the next read
    // (four times a second) picks it up.
    if (!cell) return;
    const info = inspect(cell);
    history.push(info.temp);
    if (history.length > SAMPLES) history.shift();
    const rate = history.length > 4 ? (history[history.length - 1] - history[0]) / ((history.length - 1) / 4) : 0;
    $('.ins-where').textContent = s.inspector.cell(pin.x, pin.y);
    $<HTMLElement>('.ins-swatch').style.background = swatch(info.kind) + ' 0 0 / 50% 50%';
    $('.ins-name').textContent = info.name;
    const trend = Math.abs(rate) < .5 ? '' : rate < 0 ? s.inspector.cooling : s.inspector.heating;
    $('.ins-sub').textContent = info.phase + trend + (info.component?.live ? ' · ' + info.component.live : '');
    const arrow = info.speed > .01 ? `<span class="ins-arrow" style="transform:rotate(${info.heading.toFixed(0)}deg)">→</span> ` : '';
    const facts: [string, string][] = [
      [s.inspector.temperature, formatTemperature(Math.round(info.temp * 10) / 10) +
        (Math.abs(rate) >= .5 ? ` <span class="${rate < 0 ? 'cold' : 'hot'}">${rate < 0 ? '↓' : '↑'} ${decimal.format(Math.abs(rate))} °/s</span>` : '')],
      [s.inspector.pressure, Math.abs(info.pressure) < .005 ? s.inspector.zeroUnits : (info.pressure > 0 ? '+' : '−') + decimal.format(Math.abs(info.pressure)) + s.inspector.unit],
      [s.inspector.speed, arrow + decimal.format(info.speed) + s.inspector.cellsPerStep],
      [s.inspector.life, info.life === null ? `<span class="muted">${s.inspector.notApplicable}</span>` : decimal.format(info.life) + ' s'],
    ];
    $('.ins-facts').innerHTML = facts.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
    controls(info);
    // Temperature over the last ten seconds, scaled to its own range.
    const lo = Math.min(...history), hi = Math.max(...history), span = Math.max(1, hi - lo);
    const points = history.map((t, n) => `${(n * 272 / (SAMPLES - 1)).toFixed(1)} ${(40 - (t - lo) / span * 34).toFixed(1)}`);
    $('.ins-line').setAttribute('d', points.length > 1 ? 'M' + points.join(' L') : '');
    place();
  }

  // The card sits beside the cell, on the side with more room; a dashed
  // leader joins it to the pinned cell's marker.
  function place() {
    if (!pin) return;
    const [sx, sy] = hooks.toStage(pin.x + .5, pin.y + .5);
    marker.style.left = sx + 'px';
    marker.style.top = sy + 'px';
    if (hooks.phone()) { leader.setAttribute('hidden', ''); return; }
    const [w, h] = hooks.stageSize();
    const cw = card.offsetWidth || 300, ch = card.offsetHeight || 320;
    const right = sx < w / 2;
    const left = right ? Math.min(w - cw - 12, sx + 48) : Math.max(12, sx - 48 - cw);
    const top = Math.max(12, Math.min(h - ch - 12, sy - ch / 2));
    card.style.left = left + 'px';
    card.style.top = top + 'px';
    const ax = right ? left : left + cw, ay = Math.max(top + 16, Math.min(top + ch - 16, sy));
    leader.removeAttribute('hidden');
    leader.querySelector('path')!.setAttribute('d', `M ${ax} ${ay} L ${sx} ${sy}`);
  }

  function unpinned() {
    pin = null;
    history = [];
    signature = '';
    card.hidden = true;
    marker.hidden = true;
    leader.setAttribute('hidden', '');
  }
  card.querySelector<HTMLButtonElement>('[data-ins=close]')!.onclick = unpinned;

  return {
    pin(x: number, y: number) {
      if (pin?.x !== x || pin?.y !== y) history = [];
      pin = { x, y };
      signature = '';
      card.hidden = false;
      marker.hidden = false;
      read();
    },
    unpin: unpinned,
    get pinned() { return pin; },
    read,
    place,
  };
}
