import { CROP_PLANT_COST } from '../game/farmEngine.ts';
import type { EntityType, ItemType } from '../game/types.ts';
import type { CropPickerState, CropPickerView, FarmActions } from './types.ts';
import { el, setAttr } from './dom.ts';
import { farmIcon, ITEM_LABELS_PL, RESOURCE_ICONS, type FarmIconName } from './icons.ts';

const CROPS: { id: EntityType; label: string; icon: FarmIconName }[] = [
  { id: 'Bush', label: 'Krzew', icon: 'bush' },
  { id: 'Carrot', label: 'Marchew', icon: 'carrot' },
  { id: 'Tree', label: 'Drzewo', icon: 'tree' },
  { id: 'Pumpkin', label: 'Dynia', icon: 'pumpkin' },
  { id: 'Sunflower', label: 'Słonecznik', icon: 'sunflower' },
  { id: 'Cactus', label: 'Kaktus', icon: 'cactus' },
];

interface Position {
  left: number;
  bottom: number;
  width: number;
  maxHeight: number;
}

let listIdCounter = 0;

export function createCropPicker(
  host: HTMLElement,
  actions: FarmActions,
  readState: () => CropPickerState,
): CropPickerView {
  const listId = `farm-crop-list-${++listIdCounter}`;
  let active = 0;
  let position: Position | null = null;
  let list: HTMLUListElement | null = null;
  let dismissCleanup: (() => void) | null = null;

  const control = el('div', { className: 'farm-hud__plant' });
  const plantButton = el('button', {
    type: 'button',
    attrs: { 'aria-label': 'Sadź' },
    listeners: { click: () => actions.manualPlant(currentCrop().id) },
  });
  const plantLabel = el('span', { className: 'farm-hud__action-label', text: 'Sadź' });
  plantButton.append(plantLabel);
  const trigger = el('button', {
    type: 'button',
    className: 'farm-hud__plant-trigger',
    listeners: {
      click: () => { position ? closeList() : showList(); },
      keydown: (event) => {
        const key = (event as KeyboardEvent).key;
        if (key === 'ArrowUp' || key === 'ArrowDown') {
          event.preventDefault();
          showList();
        }
      },
    },
  });
  const triggerLabel = el('span', { className: 'farm-hud__action-label' });
  const chevron = el('span', { className: 'farm-hud__plant-chevron', attrs: { 'aria-hidden': 'true' } });
  trigger.append(triggerLabel, chevron);
  control.append(plantButton, trigger);
  host.append(control);

  function currentCrop() {
    return CROPS.find(crop => crop.id === readState().selected) ?? CROPS[0];
  }

  function visibleCrops(): typeof CROPS {
    const unlocked = readState().unlocked;
    return CROPS.filter(crop => crop.id === 'Bush' || unlocked[crop.id]);
  }

  function currentCropIndex(crops: typeof CROPS): number {
    return crops.findIndex(crop => crop.id === readState().selected);
  }

  function showList() {
    if (position) return;
    const anchor = control.getBoundingClientRect();
    const width = Math.min(256, window.innerWidth - 16);
    const crops = visibleCrops();
    active = Math.max(0, currentCropIndex(crops));
    lastCropsKey = cropsKey(crops);
    position = {
      width,
      left: Math.min(Math.max(8, anchor.left), window.innerWidth - width - 8),
      bottom: window.innerHeight - anchor.top + 6,
      maxHeight: Math.max(48, anchor.top - 14),
    };
    buildList(crops);
    list!.focus({ preventScroll: true });
    scrollActiveIntoView();

    const close = () => closeList();
    const dismissOutside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!control.contains(target) && !list?.contains(target)) close();
    };
    const scroller = control.closest('.farm-hud__manual');
    document.addEventListener('pointerdown', dismissOutside);
    window.addEventListener('resize', close);
    scroller?.addEventListener('scroll', close);
    dismissCleanup = () => {
      document.removeEventListener('pointerdown', dismissOutside);
      window.removeEventListener('resize', close);
      scroller?.removeEventListener('scroll', close);
    };

    setAttr(trigger, 'aria-expanded', 'true');
    setAttr(trigger, 'aria-controls', listId);
  }

  function closeList() {
    dismissCleanup?.();
    dismissCleanup = null;
    position = null;
    list?.remove();
    list = null;
    setAttr(trigger, 'aria-expanded', null);
    setAttr(trigger, 'aria-controls', null);
  }

  function closeToTrigger() {
    closeList();
    trigger.focus({ preventScroll: true });
  }

  function scrollActiveIntoView() {
    if (position && list) list.children[active]?.scrollIntoView({ block: 'nearest' });
  }

  function choose(crop: EntityType) {
    actions.setManualPlantEntity(crop);
    closeToTrigger();
  }

  function buildList(crops: typeof CROPS) {
    const selected = readState().selected;
    const inventory = readState().inventory;
    list = el('ul', {
      className: 'farm-crop-list',
      id: listId,
      style: position
        ? `left:${position.left}px;bottom:${position.bottom}px;width:${position.width}px;max-height:${position.maxHeight}px`
        : undefined,
      attrs: {
        role: 'listbox',
        'aria-label': 'Wybierz uprawę',
        'aria-activedescendant': `${listId}-${active}`,
        tabindex: '0',
      },
      listeners: {
        keydown: (event) => navigate(event as KeyboardEvent, crops),
        blur: (event) => {
          const focusEvent = event as FocusEvent;
          if (focusEvent.relatedTarget !== trigger) closeList();
        },
      },
    }) as HTMLUListElement;

    crops.forEach((crop, index) => {
      const price = Object.entries(CROP_PLANT_COST[crop.id] ?? {}) as [ItemType, number][];
      const priceLabel = price.length
        ? price.map(([item, amount]) => `${ITEM_LABELS_PL[item]} ${amount}`).join(', ')
        : 'bez kosztu';
      const option = el('li', {
        id: `${listId}-${index}`,
        attrs: {
          role: 'option',
          'aria-selected': String(selected === crop.id),
          'aria-label': `${crop.label}, ${priceLabel}`,
          'data-active': index === active ? '' : null,
        },
        listeners: {
          mousedown: (event) => event.preventDefault(),
          click: () => choose(crop.id),
        },
      });
      option.append(farmIcon(crop.icon, 25));
      option.append(el('span', { className: 'farm-crop-list__name', text: crop.label }));
      const cost = el('span', { className: 'farm-crop-list__cost' });
      if (price.length === 0) {
        cost.append('Bez kosztu');
      } else {
        for (const [item, amount] of price) {
          cost.append(el('span', {
            attrs: { title: ITEM_LABELS_PL[item], 'data-short': inventory[item] < amount ? '' : null },
          }, [farmIcon(RESOURCE_ICONS[item]), String(amount)]));
        }
      }
      option.append(cost);
      if (selected === crop.id) option.append(farmIcon('check', 14, 'farm-crop-list__selected'));
      list!.append(option);
    });

    document.body.append(list);
  }

  function navigate(event: KeyboardEvent, crops: typeof CROPS) {
    if (event.key === 'Tab') {
      closeToTrigger();
      return;
    }

    if (event.key === 'Escape') closeToTrigger();
    else if (event.key === 'ArrowDown') setActive(Math.min(crops.length - 1, active + 1));
    else if (event.key === 'ArrowUp') setActive(Math.max(0, active - 1));
    else if (event.key === 'Home') setActive(0);
    else if (event.key === 'End') setActive(crops.length - 1);
    else if ((event.key === 'Enter' || event.key === ' ') && crops[active]) choose(crops[active].id);
    else {
      event.stopPropagation();
      return;
    }
    event.preventDefault();
  }

  function setActive(next: number) {
    active = next;
    if (list) {
      for (const [index, child] of Array.from(list.children).entries()) {
        setAttr(child, 'data-active', index === active ? '' : null);
      }
      list.setAttribute('aria-activedescendant', `${listId}-${active}`);
      scrollActiveIntoView();
    }
  }

  function refreshCopy() {
    const current = currentCrop();
    const state = readState();
    const costs = Object.entries(CROP_PLANT_COST[current.id] ?? {}) as [ItemType, number][];
    plantButton.title = [
      `Sadź · ${current.label}`,
      ...costs.map(([item, amount]) => `${ITEM_LABELS_PL[item]} ${state.inventory[item]}/${amount}`),
    ].join(' · ');
    plantButton.replaceChildren(farmIcon(current.icon, 19), plantLabel);
    triggerLabel.textContent = current.label;
    trigger.setAttribute('aria-label', `Wybierz uprawę · ${current.label}`);
    trigger.title = `Wybierz uprawę · ${current.label}`;
  }

  refreshCopy();

  let lastCropsKey = '';

  function cropsKey(crops: typeof CROPS): string {
    return crops.map(crop => crop.id).join(',');
  }

  return {
    render() {
      refreshCopy();
      if (!position || !list) return;
      const crops = visibleCrops();
      const selected = readState().selected;
      const inventory = readState().inventory;
      if (cropsKey(crops) !== lastCropsKey) {
        // Zmienił się zbiór upraw (odblokowania) — przebuduj listę na miejscu.
        lastCropsKey = cropsKey(crops);
        const keptFocus = document.activeElement === list;
        const keepActive = Math.min(active, Math.max(0, crops.length - 1));
        list.remove();
        list = null;
        active = keepActive;
        buildList(crops);
        if (keptFocus) list!.focus({ preventScroll: true });
        scrollActiveIntoView();
        return;
      }
      for (const [index, child] of Array.from(list.children).entries()) {
        const crop = crops[index];
        if (!crop) break;
        setAttr(child, 'aria-selected', selected === crop.id);
        const price = Object.entries(CROP_PLANT_COST[crop.id] ?? {}) as [ItemType, number][];
        const costSpans = Array.from(child.querySelectorAll<HTMLElement>('.farm-crop-list__cost > span'));
        price.forEach(([item, amount], costIndex) => {
          const span = costSpans[costIndex];
          if (span) setAttr(span, 'data-short', inventory[item] < amount ? '' : null);
        });
        const check = child.querySelector('.farm-crop-list__selected');
        if (selected === crop.id && !check) child.append(farmIcon('check', 14, 'farm-crop-list__selected'));
        else if (selected !== crop.id && check) check.remove();
      }
      active = Math.min(active, crops.length - 1);
      for (const [index, child] of Array.from(list.children).entries()) {
        setAttr(child, 'data-active', index === active ? '' : null);
      }
      list.setAttribute('aria-activedescendant', `${listId}-${active}`);
    },
    dispose() {
      closeList();
      control.remove();
    },
    get root() {
      return control;
    },
    get element() {
      return control;
    },
  };
}
