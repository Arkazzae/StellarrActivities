import type { ArchipelagoSnapshot, CampaignSummary, FarmActions, TitleSnapshot, TitleView } from './types.ts';
import { renderArchipelagoSummary } from './archipelago.ts';
import { el, on } from './dom.ts';
import { FARM_IT_LOGO_URL, farmIcon } from './icons.ts';
import { CAMPAIGN_ISLAND_SIZES } from '../game/farmEngine.ts';

type MenuPanel = 'guide' | 'settings' | 'new-campaign';

const GUIDE: { title: string; text: string }[] = [
  {
    title: 'Kamera i ruch',
    text: 'Przeciągnij widok, by obrócić kamerę. Kółko myszy albo szczypanie przybliża. Dronem możesz też sterować przyciskami na dole ekranu.',
  },
  {
    title: 'Skrypty drona',
    text: 'Otwórz edytor (E), wybierz szablon i kliknij Uruchom. Krok wykonuje jedną akcję. Próba porównuje dwa skrypty na kopiach farmy.',
  },
  {
    title: 'Rozwój farmy',
    text: 'Zacznij od siana i drewna. W Ulepszeniach (U) wydajesz plony na nowe uprawy, wodę i większe wyspy: od 3×3 aż do 30×30.',
  },
];

function formatPlayTime(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  if (minutes < 1) return 'niecała minuta';
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return `${hours} h ${minutes % 60} min`;
}

/** The island-size ladder: the campaign's sizes in order, the current one marked. */
function ladder(campaign: CampaignSummary | null): HTMLOListElement {
  const size = campaign?.worldSize ?? 3;
  const list = el('ol', {
    className: 'farm-menu__ladder',
    attrs: {
      'aria-label': campaign
        ? `Postęp kampanii: wyspa ${size}×${size}, etap ${campaign.step} z ${campaign.total}`
        : 'Kampania zaczyna się na wyspie 3×3',
    },
  }) as HTMLOListElement;
  for (const step of CAMPAIGN_ISLAND_SIZES) {
    const state = step < size ? 'done' : step === size ? 'here' : 'ahead';
    const item = el('li', { attrs: { 'data-state': state, 'aria-hidden': 'true' } }, [
      el('span', { className: 'farm-menu__ladder-island' }),
      el('span', { className: 'farm-menu__ladder-size', text: String(step) }),
    ]);
    // A larger island reads as a larger mark: the side grows with the field.
    item.style.setProperty('--island', String(0.42 + Math.sqrt(step / 30) * 0.58));
    list.append(item);
  }
  return list;
}

export function createTitleOverlay(root: HTMLElement, actions: FarmActions): TitleView {
  let snapshot: TitleSnapshot | null = null;
  let panel: MenuPanel | null = null;
  let dialog: HTMLDialogElement | null = null;
  let lastKey = '';
  let lastArchipelagoKey = '';
  let soundSwitch: HTMLButtonElement | null = null;
  let soundToggle: HTMLSpanElement | null = null;
  let orbitSwitch: HTMLButtonElement | null = null;
  let orbitToggle: HTMLSpanElement | null = null;

  const menu = el('div', { className: 'farm-menu' });
  const frame = el('div', { className: 'farm-menu__frame' });
  const content = el('section', { className: 'farm-menu__content', attrs: { 'aria-label': 'Farm it!' } });
  const brand = el('h1', { className: 'farm-menu__brand' });
  const logo = document.createElement('img');
  logo.src = FARM_IT_LOGO_URL;
  logo.width = 1536;
  logo.height = 512;
  logo.setAttribute('fetchpriority', 'high');
  logo.alt = 'Farm it!';
  brand.append(logo);
  const intro = el('p', {
    className: 'farm-menu__intro',
    text: 'Zaprogramuj drona w Pythonie i rozbuduj farmę na lewitującej wyspie.',
  });
  const nav = el('nav', { className: 'farm-menu__nav', attrs: { 'aria-label': 'Menu główne' } });
  /** The voice room fills this with the archipelago; solo leaves it empty. */
  const extra = el('div', { className: 'farm-menu__extra' });
  content.append(brand, intro, nav, extra);
  frame.append(content);
  menu.append(frame);
  root.append(menu);

  /** Enter and the primary button do the same thing: back into the game you are most likely after. */
  function primaryAction(): void {
    const session = snapshot?.session ?? null;
    if (session) actions.resume();
    else startCampaign();
  }

  function startCampaign(): void {
    if (snapshot?.damagedSave) openPanel('new-campaign');
    else actions.startCampaign();
  }

  function buildNav(): void {
    const session = snapshot?.session ?? null;
    const campaign = snapshot?.campaign ?? null;
    const inSandbox = session?.mode === 'sandbox';

    const primaryTitle = inSandbox ? 'Wróć do piaskownicy' : campaign ? 'Graj dalej' : 'Zacznij kampanię';
    const status = inSandbox
      ? `Piaskownica ${session.worldSize}×${session.worldSize} jest otwarta w tej karcie`
      : campaign
        ? `Kampania na wyspie ${campaign.worldSize}×${campaign.worldSize}, ${formatPlayTime(campaign.elapsedSeconds)} gry`
        : 'Start na polu 3×3 z jednym dronem';

    const primary = el('button', {
      type: 'button',
      className: 'farm-menu__primary',
      listeners: { click: primaryAction },
    }, [
      el('strong', { className: 'farm-menu__primary-title', text: primaryTitle }),
      el('span', { className: 'farm-menu__primary-status', text: status }),
    ]);
    if (!inSandbox) {
      primary.append(ladder(campaign));
      const next = campaign ? campaign.next : 'Wyspa 5×5';
      primary.append(el('span', {
        className: 'farm-menu__primary-next',
        text: next ? `Następny cel: ${next}` : 'Kampania ukończona, wyspa ma 30×30',
      }));
    }

    const secondary = el('div', { className: 'farm-menu__secondary' });
    if (inSandbox) {
      secondary.append(option(
        campaign ? 'Graj dalej w kampanię' : 'Zacznij kampanię',
        campaign ? `Wyspa ${campaign.worldSize}×${campaign.worldSize}` : 'Pole 3×3, jeden dron',
        startCampaign,
      ));
    } else {
      secondary.append(option('Piaskownica', 'Pole 10×10, wszystko odblokowane', () => actions.startShowcase()));
    }
    if (campaign) {
      secondary.append(option('Nowa kampania', 'Od pola 3×3, zapis przepada', () => openPanel('new-campaign')));
    }

    const utility = el('div', { className: 'farm-menu__utility' }, [
      el('button', {
        attrs: { type: 'button', 'aria-haspopup': 'dialog' },
        text: 'Jak grać',
        listeners: { click: () => openPanel('guide') },
      }),
      el('button', {
        attrs: { type: 'button', 'aria-haspopup': 'dialog' },
        text: 'Ustawienia',
        listeners: { click: () => openPanel('settings') },
      }),
    ]);

    nav.replaceChildren(primary, secondary, utility);
  }

  function option(title: string, detail: string, run: () => void): HTMLButtonElement {
    return el('button', {
      type: 'button',
      className: 'farm-menu__option',
      listeners: { click: run },
    }, [
      el('span', { className: 'farm-menu__option-title', text: title }),
      el('span', { className: 'farm-menu__option-detail', text: detail }),
    ]);
  }

  function panelTitle(next: MenuPanel): string {
    return next === 'guide' ? 'Jak grać' : next === 'settings' ? 'Ustawienia' : 'Nowa kampania?';
  }

  function closePanel(): void {
    panel = null;
    dialog?.remove();
    dialog = null;
    soundSwitch = null;
    orbitSwitch = null;
  }

  function settingSwitch(label: string, enabled: boolean, toggle: () => void): { button: HTMLButtonElement; state: HTMLSpanElement } {
    const state = el('span', { className: 'farm-menu__toggle', attrs: { 'aria-hidden': 'true' }, text: enabled ? 'Wł.' : 'Wył.' });
    const button = el('button', {
      type: 'button',
      attrs: { role: 'switch', 'aria-checked': String(enabled) },
      listeners: { click: toggle },
    }, [el('span', { className: 'farm-menu__setting-label', text: label }), state]);
    return { button, state };
  }

  function openPanel(next: MenuPanel): void {
    closePanel();
    panel = next;

    const element = el('dialog', {
      className: 'farm-menu__dialog',
      attrs: { 'aria-labelledby': 'farm-menu-panel-title' },
      listeners: { close: closePanel },
    }) as HTMLDialogElement;
    element.append(el('header', { className: 'farm-menu__dialog-header' }, [
      el('h2', { id: 'farm-menu-panel-title', text: panelTitle(next) }),
      el('button', {
        type: 'button',
        attrs: { 'aria-label': 'Zamknij' },
        listeners: { click: () => element.close() },
      }, [farmIcon('close', 20)]),
    ]));

    if (next === 'guide') {
      const list = el('ul', { className: 'farm-menu__guide' });
      for (const entry of GUIDE) {
        list.append(el('li', {}, [el('h3', { text: entry.title }), el('p', { text: entry.text })]));
      }
      element.append(list);
    } else if (next === 'settings') {
      const sound = settingSwitch('Dźwięk gry', !snapshot?.muted, () => actions.toggleMute());
      const orbit = settingSwitch('Obrót wyspy w menu', Boolean(snapshot?.titleOrbit), () => actions.toggleTitleOrbit());
      soundSwitch = sound.button;
      soundToggle = sound.state;
      orbitSwitch = orbit.button;
      orbitToggle = orbit.state;
      element.append(el('div', { className: 'farm-menu__settings' }, [sound.button, orbit.button]));
    } else {
      const campaign = snapshot?.campaign;
      const size = campaign ? `${campaign.worldSize}×${campaign.worldSize}` : '';
      element.append(el('div', { className: 'farm-menu__confirm' }, [
        el('p', {
          text: snapshot?.damagedSave
            ? 'Nowa kampania zastąpi uszkodzony zapis. Nie będzie można go odzyskać.'
            : `Nowa kampania zaczyna się od pola 3×3 z pustym magazynem. Zapisana wyspa ${size} i wszystkie jej ulepszenia przepadną.`,
        }),
        el('div', {}, [
          el('button', { type: 'button', text: 'Zostaw zapis', listeners: { click: () => element.close() } }),
          el('button', {
            type: 'button',
            className: 'farm-menu__danger',
            text: 'Zacznij od nowa',
            listeners: { click: () => { element.close(); actions.newCampaign(); } },
          }),
        ]),
      ]));
    }

    dialog = element;
    menu.append(element);
    element.showModal();
  }

  function handleShortcut(event: KeyboardEvent): void {
    const focused = event.target as HTMLElement | null;
    if (menu.hidden || panel || event.defaultPrevented || event.repeat || event.altKey || event.ctrlKey || event.metaKey ||
      focused?.closest('button, a, input, select, textarea, [contenteditable]')) return;
    if (event.key !== 'Enter') return;
    event.preventDefault();
    primaryAction();
  }

  const offShortcut = on<KeyboardEvent>(window, 'keydown', handleShortcut);
  buildNav();

  return {
    root: menu,
    extra,
    render(next: TitleSnapshot) {
      snapshot = next;
      const campaign = next.campaign;
      const key = [
        next.session ? `${next.session.mode}:${next.session.worldSize}` : '-',
        campaign ? `${campaign.worldSize}:${campaign.step}:${Math.floor(campaign.elapsedSeconds / 60)}` : '-',
      ].join('|');
      if (key !== lastKey) {
        lastKey = key;
        buildNav();
      }
      if (panel === 'settings' && soundSwitch && soundToggle) {
        soundSwitch.setAttribute('aria-checked', String(!next.muted));
        soundToggle.textContent = next.muted ? 'Wył.' : 'Wł.';
      }
      if (panel === 'settings' && orbitSwitch && orbitToggle) {
        orbitSwitch.setAttribute('aria-checked', String(next.titleOrbit));
        orbitToggle.textContent = next.titleOrbit ? 'Wł.' : 'Wył.';
      }
    },
    renderArchipelago(next: ArchipelagoSnapshot) {
      const key = JSON.stringify([next.islands, next.order?.n, next.order ? Math.round(next.order.progress * 100) : -1, next.ordersOpen]);
      if (key === lastArchipelagoKey) return;
      lastArchipelagoKey = key;
      renderArchipelagoSummary(extra, next);
    },
    dispose() {
      offShortcut();
      dialog?.remove();
      dialog = null;
      menu.remove();
    },
  };
}
