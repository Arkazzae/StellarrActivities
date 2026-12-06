import { UPGRADES } from '../game/farmEngine.ts';
import type { ItemType, UpgradeId, UpgradeNode } from '../game/types.ts';
import type { FarmActions, TechTreeSnapshot, TechTreeView } from './types.ts';
import { el, setAttr } from './dom.ts';
import { farmIcon, ITEM_LABELS_PL, RESOURCE_ICONS } from './icons.ts';

const CATEGORY_LABELS: Record<UpgradeNode['category'], string> = {
  farm: 'Wyspy i dostawy',
  crops: 'Uprawy',
  water: 'Woda',
  drone: 'Drony',
  special: 'Plony i wygląd',
};

const QUICK_SIZES = [3, 5, 8, 10, 12, 15, 20, 30];

const RESOURCE_ITEMS: ItemType[] = ['Hay', 'Wood', 'Carrot', 'Pumpkin', 'Power', 'Cactus', 'Water'];

// Lustro farmEngine.getUpgradeFieldTask (silnik zamrożony; snapshot niesie mergedPumpkinHarvests).
function fieldTaskFor(id: UpgradeId, mergedPumpkinHarvests: number): string | undefined {
  if (id === 'expand_10' && mergedPumpkinHarvests === 0) {
    return 'Zbierz jedną połączoną dynię z grządki co najmniej 2×2';
  }
}

// Lustro farmEngine.canAffordUpgrade (TechTreeSnapshot niesie purchased/inventory/mergedPumpkinHarvests).
function canAffordFor(snapshot: TechTreeSnapshot, node: UpgradeNode): boolean {
  if (snapshot.purchased[node.id]) return false;
  if (fieldTaskFor(node.id, snapshot.mergedPumpkinHarvests)) return false;
  for (const reqId of node.requires ?? []) {
    if (!snapshot.purchased[reqId]) return false;
  }
  for (const [item, req] of Object.entries(node.cost) as [ItemType, number][]) {
    if (snapshot.inventory[item] < req) return false;
  }
  return true;
}

interface CardRefs {
  card: HTMLDivElement;
  check: HTMLImageElement;
  lock: HTMLImageElement;
  reqPara: HTMLParagraphElement;
  taskPara: HTMLParagraphElement;
  costSpans: HTMLSpanElement[];
  ownedLabel: HTMLSpanElement;
  buyButton: HTMLButtonElement;
}

export function createTechTreePanel(root: HTMLElement, actions: FarmActions): TechTreeView {
  let lastNextId: UpgradeId | null | undefined;
  const cardRefs = new Map<UpgradeId, CardRefs>();

  const overlay = el('div', {
    className: 'farm-tech-overlay',
    attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Drzewo Technologii i Ulepszeń' },
  });
  const dialog = el('div', { className: 'farm-tech-dialog' });

  // --- Header ---
  const header = el('div', { className: 'farm-tech-header' });
  const subtitle = el('p', { className: 'farm-tech-subtitle' });
  const sandboxButton = el('button', {
    type: 'button',
    className: 'farm-tech-sandbox-btn',
    listeners: { click: () => actions.unlockSandbox() },
  }, [farmIcon('island', 16), 'Tryb Piaskownicy']);
  const closeButton = el('button', {
    type: 'button',
    className: 'farm-tech-close',
    attrs: { 'aria-label': 'Zamknij drzewo technologii' },
    listeners: { click: () => actions.setTechTreeOpen(false) },
  }, [farmIcon('close', 16)]);
  header.append(
    el('div', {}, [
      el('h2', { className: 'farm-tech-title', text: 'Ulepszenia' }),
      subtitle,
    ]),
    el('div', { className: 'farm-tech-header-actions' }, [sandboxButton, closeButton]),
  );

  // --- Pasek zasobów ---
  const resourceStrip = el('div', { className: 'farm-tech-resources' });
  const resourceValues = new Map<ItemType, HTMLSpanElement>();
  for (const item of RESOURCE_ITEMS) {
    const value = el('span', { className: 'farm-tech-resource-value' });
    resourceValues.set(item, value);
    resourceStrip.append(el('div', { className: 'farm-tech-resource' }, [
      farmIcon(RESOURCE_ICONS[item], 16),
      el('span', { className: 'farm-tech-resource-label', text: ITEM_LABELS_PL[item] }),
      value,
    ]));
  }

  // --- Quick sizes (sandbox) ---
  const quickBar = el('div', { className: 'farm-tech-quickbar' });
  const sizeButtons: { size: number; button: HTMLButtonElement }[] = [];
  for (const sz of QUICK_SIZES) {
    const button = el('button', {
      type: 'button',
      className: 'farm-tech-size',
      text: `${sz}×${sz}`,
      listeners: { click: () => actions.setGridSize(sz) },
    });
    sizeButtons.push({ size: sz, button });
  }
  const seedButton = el('button', {
    type: 'button',
    className: 'farm-tech-seed',
    listeners: { click: () => actions.seedShowcase() },
  }, [farmIcon('sprout', 16), 'Zasiej wszystkie rośliny']);
  quickBar.append(
    el('div', { className: 'farm-tech-sizes' }, [
      el('span', { className: 'farm-tech-sizes-label' }, [farmIcon('island', 20), 'Skala pola:']),
      ...sizeButtons.map(entry => entry.button),
    ]),
    seedButton,
  );

  // --- Siatka ulepszeń ---
  const grid = el('div', { className: 'farm-tech-grid farm-scroll' });
  for (const category of Object.keys(CATEGORY_LABELS) as UpgradeNode['category'][]) {
    const section = el('section');
    section.append(el('h3', { className: 'farm-tech-category', text: CATEGORY_LABELS[category] }));
    const cards = el('div', { className: 'farm-tech-cards' });
    for (const node of UPGRADES.filter(upgrade => upgrade.category === category)) {
      const card = el('div', { className: 'farm-tech-card' });
      const check = farmIcon('check', 16);
      const lock = farmIcon('lock', 16);
      const head = el('div', { className: 'farm-tech-card-head' }, [
        el('h4', { className: 'farm-tech-card-name', text: node.name }),
        check,
        lock,
      ]);
      const desc = el('p', { className: 'farm-tech-card-desc', text: node.description });
      const reqPara = el('p', { className: 'farm-tech-card-note' });
      const taskPara = el('p', { className: 'farm-tech-card-note' });
      card.append(el('div', {}, [head, desc, reqPara, taskPara]));

      const costSpans: HTMLSpanElement[] = [];
      const costs = el('div', { className: 'farm-tech-costs' });
      for (const [item] of Object.entries(node.cost) as [ItemType, number][]) {
        const span = el('span', { className: 'farm-tech-cost', attrs: { title: ITEM_LABELS_PL[item] } }, [
          farmIcon(RESOURCE_ICONS[item], 14),
          String((node.cost[item] ?? 0)),
        ]);
        costSpans.push(span);
        costs.append(span);
      }
      const ownedLabel = el('span', { className: 'farm-tech-owned', text: 'Odblokowano' });
      const buyButton = el('button', {
        type: 'button',
        className: 'farm-tech-buy',
        attrs: { 'aria-label': `Odblokuj ${node.name}` },
        listeners: { click: () => actions.purchaseUpgrade(node.id) },
      });
      const foot = el('div', { className: 'farm-tech-card-foot' }, [costs, ownedLabel, buyButton]);
      card.append(foot);
      cards.append(card);
      cardRefs.set(node.id, { card, check, lock, reqPara, taskPara, costSpans, ownedLabel, buyButton });
    }
    section.append(cards);
    grid.append(section);
  }

  dialog.append(header, resourceStrip, quickBar, grid);
  overlay.append(dialog);
  root.append(overlay);

  return {
    root: overlay,
    render(snapshot: TechTreeSnapshot) {
      const sandbox = snapshot.mode === 'sandbox';
      const nextId = sandbox ? null : snapshot.campaignNext;

      subtitle.textContent = `Odblokowano ${Object.keys(snapshot.purchased).length} / ${UPGRADES.length} ulepszeń · Rozmiar pola ${snapshot.worldSize}×${snapshot.worldSize} (${snapshot.worldSize * snapshot.worldSize} pól)`;
      sandboxButton.hidden = !sandbox;
      quickBar.hidden = !sandbox;
      for (const entry of sizeButtons) entry.button.className = `farm-tech-size${snapshot.worldSize === entry.size ? ' farm-tech-size--active' : ''}`;

      for (const item of RESOURCE_ITEMS) {
        const value = resourceValues.get(item)!;
        value.textContent = item === 'Water' && snapshot.waterCapacity > 0 ? `${snapshot.inventory.Water}/${snapshot.waterCapacity}`
          : item === 'Water' ? 'Zablokowana'
          : String(Math.round(snapshot.inventory[item]));
      }

      for (const node of UPGRADES) {
        const refs = cardRefs.get(node.id)!;
        const owned = Boolean(snapshot.purchased[node.id]);
        const missing = (node.requires ?? []).filter(id => !snapshot.purchased[id]);
        const requirements = missing.map(id => UPGRADES.find(upgrade => upgrade.id === id)?.name).join(', ');
        const task = fieldTaskFor(node.id, snapshot.mergedPumpkinHarvests);
        const reqMet = missing.length === 0 && !task;
        const affordable = canAffordFor(snapshot, node);
        const isNext = node.id === nextId;

        refs.card.className = `farm-tech-card${owned ? ' farm-tech-card--owned'
          : affordable || isNext ? ' farm-tech-card--ready' : ''}`;
        setAttr(refs.card, 'aria-current', isNext ? 'step' : null);
        refs.check.hidden = !owned;
        refs.lock.hidden = owned || reqMet;
        refs.reqPara.hidden = owned || missing.length === 0;
        refs.reqPara.textContent = `Wymaga ${requirements}`;
        refs.taskPara.hidden = owned || !task || missing.length > 0;
        if (task) refs.taskPara.textContent = task;
        const costEntries = Object.entries(node.cost) as [ItemType, number][];
        costEntries.forEach(([item, amt], index) => {
          const span = refs.costSpans[index];
          const hasEnough = snapshot.inventory[item] >= amt;
          span.className = `farm-tech-cost${owned ? ' farm-tech-cost--owned' : hasEnough ? '' : ' farm-tech-cost--short'}`;
        });
        refs.ownedLabel.hidden = !owned;
        refs.buyButton.hidden = owned;
        refs.buyButton.disabled = !affordable;
        refs.buyButton.textContent = reqMet ? 'Odblokuj' : 'Zablokowane';
        refs.buyButton.className = `farm-tech-buy${affordable ? ' farm-tech-buy--ready' : ' farm-tech-buy--locked'}`;
      }

      if (nextId !== lastNextId) {
        lastNextId = nextId;
        if (nextId) cardRefs.get(nextId)?.card.scrollIntoView({ block: 'nearest' });
      }
    },
    dispose() {
      overlay.remove();
    },
  };
}
