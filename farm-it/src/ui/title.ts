import type { FarmActions, TitleSnapshot, TitleView } from './types.ts';
import { el, on } from './dom.ts';
import { FARM_IT_LOGO_URL, farmIcon, type FarmIconName } from './icons.ts';

type MenuPanel = 'guide' | 'settings' | 'campaign' | 'sandbox';

const GUIDE: { icon: FarmIconName; title: string; text: string }[] = [
  {
    icon: 'compass',
    title: 'Kamera i ruch',
    text: 'Przeciągnij widok, by obrócić kamerę. Użyj kółka myszy lub gestu szczypania, by zmienić zbliżenie. Dronem poruszasz przyciskami na dole ekranu.',
  },
  {
    icon: 'code',
    title: 'Skrypty drona',
    text: 'Otwórz edytor (E), wybierz szablon i kliknij Uruchom. Krok pozwala wykonać jedną akcję. Próba porównuje skrypty na kopiach farmy.',
  },
  {
    icon: 'sprout',
    title: 'Rozwój farmy',
    text: 'Zacznij od siana i drewna. Otwórz Ulepszenia (U), by wydać plony na nowe uprawy, wodę i większe wyspy.',
  },
];

interface Choice {
  key: string;
  icon: FarmIconName;
  title: string;
  detail: string;
  primary: boolean;
  run: () => void;
}

export function createTitleOverlay(root: HTMLElement, actions: FarmActions): TitleView {
  let snapshot: TitleSnapshot | null = null;
  let panel: MenuPanel | null = null;
  let dialog: HTMLDialogElement | null = null;
  let lastSessionKey = '';
  let soundSwitch: HTMLButtonElement | null = null;
  let soundIcon: HTMLImageElement | null = null;
  let soundToggle: HTMLSpanElement | null = null;
  let orbitSwitch: HTMLButtonElement | null = null;
  let orbitToggle: HTMLSpanElement | null = null;

  const menu = el('div', { className: 'farm-menu' });
  const frame = el('div', { className: 'farm-menu__frame' });
  const content = el('section', { className: 'farm-menu__content', attrs: { 'aria-label': 'Farm it!' } });
  const brand = el('h1', { className: 'farm-menu__brand' });
  const logo = document.createElement('img');
  logo.src = FARM_IT_LOGO_URL;
  logo.width = 1200;
  logo.height = 400;
  logo.setAttribute('fetchpriority', 'high');
  logo.alt = 'Farm it!';
  brand.append(logo);
  const intro = el('p', {
    className: 'farm-menu__intro',
    text: 'Zaprogramuj drona w Pythonie i rozbuduj farmę na lewitującej wyspie.',
  });
  const nav = el('nav', { className: 'farm-menu__nav', attrs: { 'aria-label': 'Menu główne' } });
  content.append(brand, intro, nav);
  frame.append(content);
  menu.append(frame);
  root.append(menu);

  function chooseMode(mode: 'campaign' | 'sandbox') {
    if (snapshot?.session) openPanel(mode);
    else if (mode === 'campaign') actions.startCampaign();
    else actions.startShowcase();
  }

  function buildChoices() {
    const session = snapshot?.session ?? null;
    const choices: Choice[] = [
      ...(session ? [{
        key: 'resume',
        icon: 'play' as const,
        title: 'Wznów farmę',
        detail: `${session.mode === 'sandbox' ? 'Piaskownica' : 'Kampania'} · ${session.worldSize}×${session.worldSize}`,
        primary: true,
        run: () => actions.resume(),
      }] : []),
      {
        key: 'campaign',
        icon: 'sprout' as const,
        title: 'Rozpocznij kampanię',
        detail: 'Zacznij od pola 3×3 i jednego drona',
        primary: !session,
        run: () => chooseMode('campaign'),
      },
      {
        key: 'sandbox',
        icon: 'island' as const,
        title: 'Piaskownica',
        detail: 'Pole 10×10 z odblokowanymi uprawami',
        primary: false,
        run: () => chooseMode('sandbox'),
      },
    ];

    nav.replaceChildren();
    for (const choice of choices) {
      const button = el('button', {
        type: 'button',
        className: `farm-menu__choice${choice.primary ? ' farm-menu__choice--primary' : ''}`,
        listeners: { click: choice.run },
      });
      const iconWrap = el('span', { className: 'farm-menu__choice-icon' }, [farmIcon(choice.icon, 29)]);
      const copy = el('span', { className: 'farm-menu__choice-copy' }, [
        el('strong', { text: choice.title }),
        el('small', { text: choice.detail }),
      ]);
      button.append(iconWrap, copy, farmIcon('arrow', 17, 'farm-menu__arrow'));
      nav.append(button);
    }

    const utility = el('div', { className: 'farm-menu__utility' });
    utility.append(
      el('button', {
        attrs: { type: 'button', 'aria-haspopup': 'dialog' },
        listeners: { click: () => openPanel('guide') },
      }, [farmIcon('book', 20), ' Jak grać']),
      el('button', {
        attrs: { type: 'button', 'aria-haspopup': 'dialog' },
        listeners: { click: () => openPanel('settings') },
      }, [farmIcon('gear', 20), ' Ustawienia']),
    );
    nav.append(utility);
  }

  function panelTitle(): string {
    return panel === 'guide' ? 'Jak grać' : panel === 'settings' ? 'Ustawienia'
      : panel === 'sandbox' ? 'Nowa piaskownica' : 'Nowa kampania';
  }

  function closePanel() {
    panel = null;
    dialog?.remove();
    dialog = null;
    soundSwitch = null;
    orbitSwitch = null;
  }

  function openPanel(next: MenuPanel) {
    closePanel();
    panel = next;

    const element = el('dialog', {
      className: 'farm-menu__dialog',
      attrs: { 'aria-labelledby': 'farm-menu-panel-title' },
      listeners: { close: closePanel },
    }) as HTMLDialogElement;
    const header = el('header', { className: 'farm-menu__dialog-header' }, [
      el('h2', { id: 'farm-menu-panel-title', text: panelTitle() }),
      el('button', {
        type: 'button',
        attrs: { 'aria-label': 'Zamknij panel' },
        listeners: { click: () => element.close() },
      }, [farmIcon('close', 20)]),
    ]);
    element.append(header);

    if (next === 'guide') {
      const list = el('ul', { className: 'farm-menu__guide' });
      for (const entry of GUIDE) {
        list.append(el('li', {}, [
          farmIcon(entry.icon, 22),
          el('div', {}, [el('h3', { text: entry.title }), el('p', { text: entry.text })]),
        ]));
      }
      element.append(list);
    } else if (next === 'settings') {
      const settings = el('div', { className: 'farm-menu__settings' });
      soundIcon = farmIcon(snapshot?.muted ? 'muted' : 'speaker', 21);
      soundToggle = el('span', { className: 'farm-menu__toggle', attrs: { 'aria-hidden': 'true' }, text: snapshot?.muted ? 'Wył.' : 'Wł.' });
      soundSwitch = el('button', {
        type: 'button',
        attrs: { role: 'switch', 'aria-checked': String(!snapshot?.muted), 'aria-label': 'Dźwięk gry' },
        listeners: { click: () => actions.toggleMute() },
      }, [soundIcon, el('span', { className: 'farm-menu__setting-label', text: 'Dźwięk gry' }), soundToggle]);
      orbitToggle = el('span', { className: 'farm-menu__toggle', attrs: { 'aria-hidden': 'true' }, text: snapshot?.titleOrbit ? 'Wł.' : 'Wył.' });
      orbitSwitch = el('button', {
        type: 'button',
        attrs: { role: 'switch', 'aria-checked': String(Boolean(snapshot?.titleOrbit)), 'aria-label': 'Obrót wyspy w menu' },
        listeners: { click: () => actions.toggleTitleOrbit() },
      }, [farmIcon('compass', 21), el('span', { className: 'farm-menu__setting-label', text: 'Obrót wyspy w menu' }), orbitToggle]);
      settings.append(soundSwitch, orbitSwitch);
      element.append(settings);
    } else {
      const replace = el('div', { className: 'farm-menu__replace' }, [
        el('p', { text: 'Nowa farma zastąpi bieżącą rozgrywkę w tej karcie.' }),
        el('div', {}, [
          el('button', { type: 'button', text: 'Wróć', listeners: { click: () => element.close() } }),
          el('button', {
            type: 'button',
            text: 'Rozpocznij',
            listeners: { click: () => { if (next === 'sandbox') actions.startShowcase(); else actions.startCampaign(); } },
          }),
        ]),
      ]);
      element.append(replace);
    }

    dialog = element;
    menu.append(element);
    element.showModal();
  }

  function handleShortcut(event: KeyboardEvent) {
    const focused = event.target as HTMLElement | null;
    if (panel || event.defaultPrevented || event.repeat || event.altKey || event.ctrlKey || event.metaKey ||
      focused?.closest('button, a, input, select, textarea, [contenteditable]')) return;
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    if (snapshot?.session) actions.resume();
    else actions.startCampaign();
  }

  const offShortcut = on<KeyboardEvent>(window, 'keydown', handleShortcut);
  buildChoices();

  return {
    root: menu,
    render(next: TitleSnapshot) {
      snapshot = next;
      const key = next.session ? `${next.session.mode}:${next.session.worldSize}` : '';
      if (key !== lastSessionKey) {
        lastSessionKey = key;
        buildChoices();
      }
      if (panel === 'settings' && soundSwitch && soundIcon && soundToggle) {
        soundSwitch.setAttribute('aria-checked', String(!next.muted));
        soundIcon.src = farmIcon(next.muted ? 'muted' : 'speaker', 21).src;
        soundToggle.textContent = next.muted ? 'Wył.' : 'Wł.';
      }
      if (panel === 'settings' && orbitSwitch && orbitToggle) {
        orbitSwitch.setAttribute('aria-checked', String(next.titleOrbit));
        orbitToggle.textContent = next.titleOrbit ? 'Wł.' : 'Wył.';
      }
    },
    dispose() {
      offShortcut();
      dialog?.remove();
      dialog = null;
      menu.remove();
    },
  };
}
