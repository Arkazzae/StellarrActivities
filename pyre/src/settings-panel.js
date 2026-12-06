// "Ustawienia symulacji": a side panel over the board. Chamber settings go
// through a session command (they travel with the chamber); the temperature
// unit is this person's preference and stays in the browser.
import { AMBIENT_RANGE, DEFAULT_SETTINGS, SUPPORTED_EDGES, SUPPORTED_GRAVITY,                  } from './settings.js';
import { UNIT_SUFFIX, formatTemperature,                      } from './temperature.js';
import { s } from './i18n.js';

                                
                         
                                            
                          
                                       
                                                                                       
                            
 

                                     
// Listy opcji budowane w chwili użycia, żeby etykiety i podpowiedzi pochodziły
// z katalogu w aktualnym języku, a nie z zamrożonej tabeli.
const GRAVITY = ()                                   => [
  ['down', s.settings.down, s.settings.downHint],
  ['off', s.settings.none, s.settings.noneHint],
  ['radial', s.settings.radial, s.settings.radialHint],
  ['custom', s.settings.custom, s.settings.customHint],
];
const EDGES = ()                                 => [
  ['void', s.settings.vacuum, s.settings.vacuumHint],
  ['wall', s.settings.wall, s.settings.wallHint],
  ['loop', s.settings.loop, s.settings.loopHint],
];
const EDGE_ICONS                                       = {
  void: 'M6 4h36v22H6z M10 15h4 M34 15h4 M2 15h2 M44 15h2',
  wall: 'M6 4h36v22H6z M6 4v22 M42 4v22',
  loop: 'M6 4h36v22H6z M2 11c-3 0-3 8 0 8 M46 11c3 0 3 8 0 8 M40 15h6 M2 15h6',
};
const AIR = ()                               => [
  ['on', s.settings.full, s.settings.fullHint],
  ['no-pressure', s.settings.noPressure, s.settings.noPressureHint],
  ['no-velocity', s.settings.noFlow, s.settings.noFlowHint],
  ['off', s.settings.off, s.settings.offHint],
  ['frozen', s.settings.frozen, s.settings.frozenHint],
];
// TPT's Newtonian gravity is an enable, not a mode: its options menu
// creates and destroys the solver itself. Pyre keeps it on by default —
// its stabiliser and bomb are palette citizens, not niche elements — but
// the switch is there for parity, and it travels with the chamber like
// every setting.
const NEWTONIAN = ()                    => [
  [true, s.settings.newtonianOn, s.settings.newtonianHint],
  [false, s.settings.newtonianOff, s.settings.newtonianHint],
];
export const TEMPO = ()                   => [
  [.25, '¼×', s.settings.steps(10)], [.5, '½×', s.settings.steps(20)], [1, '1×', s.settings.steps(40)],
  [2, '2×', s.settings.stepsIfFast(80)], [4, '4×', s.settings.stepsIfFast(160)],
];
const UNITS                    = ['C', 'K', 'F'];

const plural = new Intl.PluralRules('pl-PL');
// Katalog zna tylko przedziały 1 / 2–4 / reszta, a polszczyzna każe np. 22
// liczyć jak "2–4" — formę liczby wyznacza więc reguła Intl, a katalog tylko
// podaje słowo w tej formie.
const settingsWord = (n        ) => {
  const form = plural.select(n);
  return s.settings.settingsWord(form === 'one' ? 1 : form === 'few' ? 3 : 5);
};

export function initSettingsPanel(panel             , hooks               ) {
  const body = panel.querySelector             ('.set-body') ;
  const footer = panel.querySelector             ('.set-count') ;
  const reset = panel.querySelector                   ('[data-set=reset]') ;
  const lockNote = panel.querySelector             ('.set-lock') ;
  const sections = new Map                     ();

  const section = (key        , title        ) => {
    const box = document.createElement('section');
    box.className = 'set-section';
    box.innerHTML = `<div class="set-title"><h3></h3><span class="set-changed" hidden><i aria-hidden="true"></i>${s.settings.changedNow}</span></div><div class="set-control"></div><p class="set-hint"></p>`;
    box.querySelector('h3') .textContent = title;
    sections.set(key, box);
    body.append(box);
    return box.querySelector             ('.set-control') ;
  };
  const segments =    (key        , title        , options             , supported                   , pick                , cls = '') => {
    const control = section(key, title);
    const group = document.createElement('div');
    group.className = 'segmented set-segments ' + cls;
    group.setAttribute('role', 'radiogroup');
    group.setAttribute('aria-label', title);
    for (const [value, label, hint] of options) {
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('role', 'radio');
      b.dataset.value = String(value);
      b.textContent = label;
      b.title = hint;
      if (!supported(value)) b.setAttribute('aria-disabled', 'true');
      b.onclick = () => { if (b.getAttribute('aria-disabled') !== 'true' && !hooks.lockedBy()) pick(value); };
      group.append(b);
    }
    control.append(group);
  };

  segments('gravity', s.settings.gravity, GRAVITY(), v => SUPPORTED_GRAVITY.includes(v), v => hooks.apply({ gravity: v }));
  // The custom gravity dial: a compass of eight directions with weightless
  // at its centre, shown while the custom mode rules. TPT's custom gravity
  // is a raw pair only its Lua can set; a dial is the better half of that.
  {
    const control = section('gravityDir', s.settings.gravityDir);
    const group = document.createElement('div');
    group.className = 'set-edges set-dir';
    group.setAttribute('role', 'radiogroup');
    group.setAttribute('aria-label', s.settings.gravityDir);
    const DIRS                                     = [
      [-1, -1, 315, '↖'], [0, -1, 0, '↑'], [1, -1, 45, '↗'],
      [-1, 0, 270, '←'], [0, 0, -1, '◦'], [1, 0, 90, '→'],
      [-1, 1, 225, '↙'], [0, 1, 180, '↓'], [1, 1, 135, '↘'],
    ];
    for (const [gx, gy, rot, glyph] of DIRS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('role', 'radio');
      b.dataset.value = `${gx},${gy}`;
      b.title = s.settings.gravityDirHint;
      b.setAttribute('aria-label', glyph);
      b.innerHTML = rot < 0
        ? '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><circle cx="12" cy="12" r="2.6" fill="currentColor"/></svg>'
        : `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><g transform="rotate(${rot} 12 12)"><path d="M12 19V5M6 11l6-6 6 6"/></g></svg>`;
      b.onclick = () => { if (hooks.lockedBy() === null) hooks.apply({ customGravity: [gx, gy] }); };
      group.append(b);
    }
    control.append(group);
  }
  segments('newtonian', s.settings.newtonian, NEWTONIAN(), () => true, v => hooks.apply({ newtonianGravity: v }));
  {
    const control = section('edges', s.settings.edges);
    const group = document.createElement('div');
    group.className = 'set-edges';
    group.setAttribute('role', 'radiogroup');
    group.setAttribute('aria-label', s.settings.edges);
    for (const [value, label, hint] of EDGES()) {
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('role', 'radio');
      b.dataset.value = value;
      b.title = hint;
      b.innerHTML = `<svg viewBox="0 0 48 30" width="48" height="30" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${EDGE_ICONS[value]}"/></svg><span></span>`;
      b.querySelector('span') .textContent = label;
      if (!SUPPORTED_EDGES.includes(value)) b.setAttribute('aria-disabled', 'true');
      b.onclick = () => { if (b.getAttribute('aria-disabled') !== 'true' && !hooks.lockedBy()) hooks.apply({ edges: value }); };
      group.append(b);
    }
    control.append(group);
  }
  segments('air', s.settings.air, AIR(), () => true, v => hooks.apply({ air: v }), 'wrap');
  {
    const control = section('ambient', s.settings.ambient);
    control.classList.add('set-slider');
    const range = document.createElement('input');
    range.type = 'range';
    range.min = String(AMBIENT_RANGE[0]);
    range.max = String(AMBIENT_RANGE[1]);
    range.step = '1';
    range.setAttribute('aria-label', s.settings.ambient);
    const out = document.createElement('output');
    out.className = 'mono';
    range.oninput = () => { out.textContent = formatTemperature(Number(range.value)); };
    range.onchange = () => { if (!hooks.lockedBy()) hooks.apply({ ambient: Number(range.value) }); };
    control.append(range, out);
  }
  segments('tempo', s.settings.tempo, TEMPO(), () => true, v => hooks.apply({ tempo: v }));
  segments('unit', s.settings.unit, UNITS.map((u)                          => [u, UNIT_SUFFIX[u], s.settings.unitHint]), () => true,
    u => { hooks.setUnit(u); sync(); });

  reset.onclick = () => {
    if (reset.getAttribute('aria-disabled') === 'true') return;
    hooks.apply({ ...DEFAULT_SETTINGS });
    hooks.setUnit('C');
    sync();
  };
  for (const close of panel.querySelectorAll                   ('[data-set=close]')) close.onclick = () => api.close();

  function mark(key        , value        , changed         , hint        ) {
    const box = sections.get(key) ;
    for (const b of box.querySelectorAll                   ('[role=radio]')) b.setAttribute('aria-checked', String(b.dataset.value === value));
    box.querySelector             ('.set-changed') .hidden = !changed;
    box.querySelector             ('.set-hint') .textContent = hint;
  }
  function sync() {
    const sim = hooks.current();
    const locked = hooks.lockedBy();
    panel.classList.toggle('locked', !!locked);
    lockNote.hidden = !locked;
    if (locked) lockNote.querySelector('span') .textContent = s.settings.hostEdits(locked);
    const find =    (list             , v   ) => list.find(o => o[0] === v) ;
    mark('gravity', sim.gravity, sim.gravity !== DEFAULT_SETTINGS.gravity, find(GRAVITY(), sim.gravity)[2]);
    // The compass only lives while the custom mode rules, and only counts
    // towards "changed" when it actually departs from the default vector.
    const dirChanged = sim.gravity === 'custom' &&
      (sim.customGravity[0] !== DEFAULT_SETTINGS.customGravity[0] || sim.customGravity[1] !== DEFAULT_SETTINGS.customGravity[1]);
    sections.get('gravityDir') .hidden = sim.gravity !== 'custom';
    mark('gravityDir', `${sim.customGravity[0]},${sim.customGravity[1]}`, dirChanged, s.settings.gravityDirHint);
    mark('newtonian', String(sim.newtonianGravity), sim.newtonianGravity !== DEFAULT_SETTINGS.newtonianGravity, s.settings.newtonianHint);
    mark('edges', sim.edges, sim.edges !== DEFAULT_SETTINGS.edges, find(EDGES(), sim.edges)[2]);
    mark('air', sim.air, sim.air !== DEFAULT_SETTINGS.air, find(AIR(), sim.air)[2]);
    mark('tempo', String(sim.tempo), sim.tempo !== DEFAULT_SETTINGS.tempo, find(TEMPO(), sim.tempo)?.[2] ?? '');
    mark('unit', hooks.unit(), hooks.unit() !== 'C', '');
    const ambient = sections.get('ambient') ;
    const range = ambient.querySelector('input') ;
    if (document.activeElement !== range) range.value = String(sim.ambient);
    ambient.querySelector('output') .textContent = formatTemperature(Number(range.value));
    ambient.querySelector             ('.set-changed') .hidden = sim.ambient === DEFAULT_SETTINGS.ambient;
    ambient.querySelector             ('.set-hint') .textContent =
      s.settings.ambientHint(formatTemperature(DEFAULT_SETTINGS.ambient));
    const changed = (['gravity', 'edges', 'air', 'ambient', 'tempo']         ).filter(k => sim[k] !== DEFAULT_SETTINGS[k]).length +
      Number(hooks.unit() !== 'C') + Number(dirChanged) +
      Number(sim.newtonianGravity !== DEFAULT_SETTINGS.newtonianGravity);
    footer.textContent = changed ? s.settings.changed(changed, settingsWord(changed)) : s.settings.allDefault;
    reset.setAttribute('aria-disabled', String(!changed || !!locked));
  }

  const api = {
    open() {
      panel.hidden = false;
      sync();
      panel.querySelector                   ('[role=radio][aria-checked=true]')?.focus();
    },
    close() {
      panel.hidden = true;
    },
    get open_() { return !panel.hidden; },
    sync,
  };
  return api;
}
