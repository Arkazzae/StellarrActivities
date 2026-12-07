import { UPGRADES } from '../game/farmEngine.ts';
import type { Direction, EntityType, ItemType } from '../game/types.ts';
import type { FarmActions, GameHudView, HudSnapshot, IsletTag } from './types.ts';
import { el, setAttr } from './dom.ts';
import { farmIcon, ITEM_LABELS_PL, RESOURCE_ICONS } from './icons.ts';
import { createCropPicker } from './picker.ts';

const VISIBLE_ITEMS: ItemType[] = ['Hay', 'Wood', 'Carrot', 'Pumpkin', 'Power', 'Cactus', 'Water'];

const DIRECTIONS: { direction: Direction; label: string; rotation: string }[] = [
  { direction: 'West', label: 'Ruch Zachód', rotation: 'rot-180' },
  { direction: 'North', label: 'Ruch Północ', rotation: 'rot-neg-90' },
  { direction: 'South', label: 'Ruch Południe', rotation: 'rot-90' },
  { direction: 'East', label: 'Ruch Wschód', rotation: '' },
];

// waterTitle 1:1 z GameHud.tsx lines 123-130 (blokada wody przychodzi w snapshot.wateringBlock).
function waterTitleFor(snap: HudSnapshot): string {
  const moisture = Math.round(snap.tileMoisture * 100);
  const refill = snap.inventory.Water < snap.water.capacity
    ? ` · następna porcja za ${Math.ceil((1 - snap.waterRegenAccum) / snap.waterRegenRate)} s`
    : '';
  const block = snap.wateringBlock;
  return block === 'locked' ? 'Wymaga kondensatora wody'
    : block === 'empty' ? `Zbiornik się napełnia${refill}`
    : block === 'wet' ? `Wilgotność ${moisture}% · gleba wystarczająco wilgotna`
    : `Wilgotność ${moisture}% · podlej jedną porcją wody`;
}

export function createGameHud(root: HTMLElement, actions: FarmActions): GameHudView {
  const hud = el('div', { className: 'farm-hud' });
  // The picker reads this the moment it is created, so it lives above every panel build.
  let lastSnapshot: HudSnapshot | null = null;

  // --- Górna warstwa: zasoby + pozycja ---
  const top = el('div', { className: 'farm-hud__top' });
  const inventory = el('div', { className: 'farm-hud__inventory', attrs: { 'aria-label': 'Zasoby farmy' } });
  const resources = el('div', { className: 'farm-hud__resources' });
  const resourceSlots = new Map<ItemType, { slot: HTMLDivElement; value: HTMLSpanElement }>();
  for (const item of VISIBLE_ITEMS) {
    const slot = el('div', {
      className: 'farm-hud__resource',
      id: `farm-resource-${item}`,
    });
    const icon = farmIcon(RESOURCE_ICONS[item], 20, 'farm-hud__resource-icon');
    const value = el('span');
    slot.append(icon, value); // firstElementChild = ikona (controller celuje pickupów w ten id!)
    resources.append(slot);
    resourceSlots.set(item, { slot, value });
  }
  const position = el('div', { className: 'farm-hud__position' });
  inventory.append(resources, position);

  // --- Górna warstwa: narzędzia ---
  const tools = el('div', { className: 'farm-hud__tools', attrs: { 'aria-label': 'Widok i symulacja' } });
  const debugButton = el('button', {
    type: 'button',
    attrs: { title: 'Narzędzia debugowania (D)', 'aria-label': 'Narzędzia debugowania' },
    listeners: { click: () => actions.setDebugOpen(!(lastSnapshot?.debugOpen ?? false)) },
  }, [farmIcon('gear', 17)]);
  const timeButton = el('button', {
    type: 'button',
    attrs: { title: 'Prędkość symulacji' },
    listeners: { click: () => actions.cycleTimeScale() },
  });
  const followButton = el('button', {
    type: 'button',
    listeners: { click: () => actions.toggleFollowDrone() },
  }, [farmIcon('compass', 19)]);
  const resetButton = el('button', {
    type: 'button',
    attrs: { title: 'Wyśrodkuj kamerę', 'aria-label': 'Wyśrodkuj kamerę' },
    listeners: { click: () => actions.resetCamera() },
  }, [farmIcon('reset', 16)]);
  const muteButton = el('button', {
    type: 'button',
    attrs: { title: 'Dźwięk (M)' },
    listeners: { click: () => actions.toggleMute() },
  });
  const muteIcon = farmIcon('speaker', 18);
  muteButton.append(muteIcon);
  const pauseButton = el('button', {
    type: 'button',
    attrs: { title: 'Pauza (Esc)', 'aria-label': 'Pauza' },
    listeners: { click: () => actions.pause() },
  }, [farmIcon('pause', 16)]);
  tools.append(debugButton, timeButton, followButton, resetButton, muteButton, pauseButton);
  top.append(inventory, tools);

  // --- Kontekst: cel kampanii + podpowiedź uprawy ---
  const context = el('div', { className: 'farm-hud__context' });
  const objectiveButton = el('button', {
    type: 'button',
    className: 'farm-hud__objective',
    listeners: { click: () => actions.setTechTreeOpen(true) },
  });
  const cropHint = el('p', { className: 'farm-hud__crop' });
  context.append(objectiveButton, cropHint);

  // --- Warstwa na pickups (controller dokleja animowane <img>) ---
  const pickupLayer = el('div', {
    className: 'farm-hud__pickups',
    attrs: { 'aria-hidden': 'true' },
  });

  // --- Dock: sterowanie ręczne + panele ---
  const dock = el('div', { className: 'farm-hud__dock' });
  const dockShell = el('div', { className: 'farm-hud__dock-shell' });
  const manual = el('div', {
    className: 'farm-hud__manual',
    id: 'farm-manual-controls',
  });
  const moveGroup = el('div', { className: 'farm-hud__group', attrs: { 'aria-label': 'Ruch drona' } });
  for (const entry of DIRECTIONS) {
    moveGroup.append(el('button', {
      type: 'button',
      attrs: { 'aria-label': entry.label, title: entry.label },
      listeners: { click: () => actions.manualMove(entry.direction) },
    }, [farmIcon('arrow', 16, entry.rotation || undefined)]));
  }
  const actionGroup = el('div', { className: 'farm-hud__group', attrs: { 'aria-label': 'Ręczne akcje' } });
  const harvestButton = el('button', {
    type: 'button',
    attrs: { title: 'harvest()', 'aria-label': 'Zbiór' },
    listeners: { click: () => actions.manualHarvest() },
  }, [farmIcon('shears', 19), el('span', { className: 'farm-hud__action-label', text: 'Zbiór' })]);
  const tillButton = el('button', {
    type: 'button',
    attrs: { 'aria-label': 'Orka' },
    listeners: { click: () => actions.manualTill() },
  }, [farmIcon('shovel', 19), el('span', { className: 'farm-hud__action-label', text: 'Orka' })]);
  const waterButton = el('button', {
    type: 'button',
    attrs: { 'aria-label': 'Podlej' },
    listeners: { click: () => actions.manualWater() },
  }, [farmIcon('watering', 19), el('span', { className: 'farm-hud__action-label', text: 'Podlej' })]);
  const turboButton = el('button', {
    type: 'button',
    attrs: {
      'aria-label': 'Turbo',
      title: 'Turbo podnosi tempo akcji 1,85× i zużywa 1 Moc na 5 udanych akcji',
    },
    listeners: { click: () => actions.toggleTurbo() },
  }, [farmIcon('power', 16), el('span', { className: 'farm-hud__action-label', text: 'Turbo' })]);
  actionGroup.append(harvestButton, tillButton);

  const picker = createCropPicker(actionGroup, actions, () => ({
    selected: lastSnapshot?.manualPlantEntity ?? 'Bush',
    unlocked: lastSnapshot?.unlockedEntities ?? ALL_UNLOCKED,
    inventory: lastSnapshot?.inventory ?? EMPTY_INVENTORY,
  }));
  actionGroup.append(picker.element, waterButton, turboButton);
  manual.append(moveGroup, actionGroup);

  const workspace = el('div', {
    className: 'farm-hud__group farm-hud__workspace',
    attrs: { 'aria-label': 'Panele gry' },
  });
  const dockToggle = el('button', {
    type: 'button',
    attrs: { 'aria-controls': 'farm-manual-controls' },
    listeners: { click: () => actions.toggleDock() },
  });
  const dockToggleIcon = farmIcon('arrow', 13);
  dockToggle.append(dockToggleIcon);
  const editorButton = el('button', {
    type: 'button',
    id: 'toggle-code-editor',
    attrs: { title: 'Edytor (E)', 'aria-label': 'Edytor' },
    listeners: { click: () => actions.setEditorOpen(!(lastSnapshot?.editorOpen ?? false)) },
  }, [farmIcon('code', 17), el('span', { text: 'Kod' })]);
  const techButton = el('button', {
    type: 'button',
    attrs: { title: 'Ulepszenia (U)', 'aria-label': 'Ulepszenia' },
    listeners: { click: () => actions.setTechTreeOpen(true) },
  }, [farmIcon('tech', 17), el('span', { className: 'farm-hud__action-label', text: 'Ulepszenia' })]);
  const techBadge = el('small', { attrs: { title: 'Dostępne ulepszenia' } });
  techButton.append(techBadge);
  const archipelagoButton = el('button', {
    type: 'button',
    attrs: { title: 'Archipelag (A)', 'aria-label': 'Archipelag', 'aria-controls': 'farm-archipelago' },
    listeners: { click: () => actions.setArchipelagoOpen(!(lastSnapshot?.archipelagoOpen ?? false)) },
  }, [farmIcon('island', 17), el('span', { className: 'farm-hud__action-label', text: 'Archipelag' })]);
  workspace.append(dockToggle, editorButton, techButton, archipelagoButton);
  dockShell.append(manual, workspace);
  dock.append(dockShell);

  // --- Archipelag: baner odwiedzin i krótkie komunikaty ---
  const visitTitle = el('strong');
  const visitDetail = el('span');
  const visitBanner = el('div', { className: 'farm-hud__visit', attrs: { role: 'status' } }, [
    el('div', {}, [visitTitle, visitDetail]),
    el('button', {
      type: 'button',
      text: 'Wróć na swoją wyspę',
      listeners: { click: () => actions.returnHome() },
    }),
  ]);
  const notice = el('p', { className: 'farm-hud__notice', attrs: { role: 'status', 'aria-live': 'polite' } });
  // Name tags over the neighbour islets: a click visits that island (or brings you home).
  const isletLayer = el('div', { className: 'farm-hud__islets' });
  const isletTags = new Map<string, { button: HTMLButtonElement; key: string }>();
  hud.append(top, isletLayer, visitBanner, notice, context, pickupLayer, dock);
  root.append(hud);

  // --- Pulse zasobów (data-gained + 220ms, 1:1 z GameHud.tsx lines 88-115) ---
  let pulseTimer = 0;
  let lastObjectiveKey: string | null = null;

  function renderObjective(snap: HudSnapshot) {
    const objective = snap.objective;
    if (!objective) {
      objectiveButton.hidden = true;
      lastObjectiveKey = null;
      return;
    }
    objectiveButton.hidden = false;
    const cost = UPGRADES.find(node => node.id === objective.id)?.cost ?? {};
    const progress = (Object.entries(cost) as [ItemType, number][]).map(([item, amount]) =>
      `${item}:${Math.min(snap.inventory[item], amount)}`).join(',');
    const key = `${objective.id}|${objective.affordable}|${snap.totalHarvested === 0}|${progress}|${snap.fieldTask ?? ''}`;
    if (key === lastObjectiveKey) return;
    lastObjectiveKey = key;
    const strong = el('strong', { text: objective.name });
    if (objective.affordable) {
      objectiveButton.replaceChildren(strong, el('span', { text: 'Gotowe do odblokowania' }));
    } else if (snap.totalHarvested === 0) {
      objectiveButton.replaceChildren(strong, el('span', { text: 'Zbierz trawę lub uruchom skrypt' }));
    } else {
      const spans = (Object.entries(cost) as [ItemType, number][]).map(([item, amount]) =>
        el('span', { attrs: { title: ITEM_LABELS_PL[item] } }, [
          farmIcon(RESOURCE_ICONS[item], 14),
          `${Math.min(snap.inventory[item], amount)}/${amount}`,
        ]));
      objectiveButton.replaceChildren(strong, ...spans);
    }
    const task = snap.fieldTask;
    if (task) objectiveButton.append(el('small', { text: task }));
  }

  function placeIslets(tags: IsletTag[]) {
    const seen = new Set<string>();
    for (const tag of tags) {
      seen.add(tag.id);
      let entry = isletTags.get(tag.id);
      if (!entry) {
        const button = el('button', {
          type: 'button',
          className: 'farm-hud__islet',
          listeners: { click: () => { if (button.dataset.me === 'true') actions.returnHome(); else actions.visitIsland(tag.id); } },
        });
        entry = { button, key: '' };
        isletTags.set(tag.id, entry);
        isletLayer.append(button);
      }
      const key = `${tag.name}|${tag.size}|${tag.me}`;
      if (key !== entry.key) {
        entry.key = key;
        entry.button.dataset.me = String(tag.me);
        entry.button.replaceChildren(
          el('strong', { text: tag.me ? 'Twoja wyspa' : tag.name }),
          el('span', { text: `${tag.size}×${tag.size}` }),
        );
        entry.button.setAttribute('aria-label', tag.me ? 'Wróć na swoją wyspę' : `Odwiedź wyspę: ${tag.name}`);
      }
      entry.button.style.transform = `translate(${Math.round(tag.x)}px, ${Math.round(tag.y)}px) translate(-50%, -100%)`;
    }
    for (const [id, entry] of isletTags) {
      if (seen.has(id)) continue;
      entry.button.remove();
      isletTags.delete(id);
    }
  }

  return {
    root: hud,
    pickupLayer,
    placeIslets,
    render(snap: HudSnapshot) {
      lastSnapshot = snap;
      const sandbox = snap.mode === 'sandbox';

      // Zasoby
      const moisture = Math.round(snap.tileMoisture * 100);
      const refill = snap.inventory.Water < snap.water.capacity
        ? ` · następna porcja za ${Math.ceil((1 - snap.waterRegenAccum) / snap.waterRegenRate)} s`
        : '';
      for (const item of VISIBLE_ITEMS) {
        const { slot, value } = resourceSlots.get(item)!;
        const val = Math.round(snap.inventory[item]);
        const visible = item === 'Water' ? snap.water.capacity > 0
          : (item === 'Carrot' && !snap.unlockedEntities.Carrot && val === 0) ? false
          : (item === 'Pumpkin' && !snap.unlockedEntities.Pumpkin && val === 0) ? false
          : (item === 'Power' && !snap.unlockedEntities.Sunflower && val === 0) ? false
          : (item === 'Cactus' && !snap.unlockedEntities.Cactus && val === 0) ? false
          : true;
        slot.hidden = !visible;
        slot.title = item === 'Water' ? `Wilgotność pola ${moisture}%${refill}` : ITEM_LABELS_PL[item];
        slot.setAttribute('aria-label', item === 'Water' ? `Woda ${val} z ${snap.water.capacity}` : `${ITEM_LABELS_PL[item]} ${val}`);
        value.textContent = item === 'Water' ? `${val}/${snap.water.capacity}` : String(val);
      }

      // Pulse przy wzroście
      const bumped: ItemType[] = [];
      for (const item of VISIBLE_ITEMS) {
        if ((snap.gained[item] ?? 0) > 0) {
          bumped.push(item);
          setAttr(resourceSlots.get(item)!.slot, 'data-gained', '');
        }
      }
      if (bumped.length > 0) {
        window.clearTimeout(pulseTimer);
        pulseTimer = window.setTimeout(() => {
          for (const item of bumped) setAttr(resourceSlots.get(item)!.slot, 'data-gained', null);
        }, 220);
      }

      position.textContent = snap.maxDrones > 1 || snap.drones > 1
        ? `Drony ${snap.drones}/${snap.maxDrones}`
        : `Dron (${snap.dronePos.x}, ${snap.dronePos.y})`;

      // Narzędzia
      debugButton.hidden = !sandbox;
      setAttr(debugButton, 'aria-pressed', String(snap.debugOpen));
      timeButton.textContent = `${snap.timeScale}×`;
      timeButton.setAttribute('aria-label', `Prędkość symulacji ${snap.timeScale}x`);
      setAttr(followButton, 'aria-pressed', String(snap.followDrone));
      followButton.title = snap.followDrone ? 'Widok całej farmy' : 'Śledź drona';
      followButton.setAttribute('aria-label', snap.followDrone ? 'Przełącz na widok całej farmy' : 'Przełącz na śledzenie drona');
      muteIcon.src = farmIcon(snap.muted ? 'muted' : 'speaker', 18).src;
      muteButton.setAttribute('aria-label', snap.muted ? 'Włącz dźwięk' : 'Wycisz dźwięk');

      // Kontekst (cel i podpowiedź dotyczą własnej wyspy, więc znikają na czas odwiedzin)
      const visiting = snap.visit !== null;
      renderObjective(snap);
      cropHint.hidden = snap.cropHint === null;
      if (snap.cropHint !== null) cropHint.textContent = snap.cropHint;
      context.hidden = visiting || (snap.objective === null && snap.cropHint === null);

      // Archipelag
      visitBanner.hidden = !visiting;
      if (snap.visit) {
        visitTitle.textContent = `Wyspa: ${snap.visit.name}`;
        visitDetail.textContent = snap.visit.stale
          ? 'Wyspa nie odpowiada. Karta tego gracza jest pewnie w tle.'
          : snap.visit.loading
          ? 'Łączę z wyspą…'
          : `${snap.visit.mode === 'sandbox' ? 'Piaskownica' : 'Kampania'} ${snap.visit.size}×${snap.visit.size}. Twoja farma pracuje dalej.`;
      }
      notice.hidden = snap.notice === null;
      notice.textContent = snap.notice ?? '';
      archipelagoButton.hidden = !snap.voice;
      setAttr(archipelagoButton, 'aria-pressed', String(snap.archipelagoOpen));

      // Dock — sterowanie ręczne (na cudzej wyspie nie ma czym sterować)
      manual.hidden = snap.dockCollapsed || visiting;
      tillButton.disabled = !snap.unlockedEntities.Carrot;
      tillButton.title = snap.unlockedEntities.Carrot ? 'till()' : 'Wymaga marchwi i orki';
      waterButton.disabled = snap.wateringBlock !== null;
      waterButton.title = waterTitleFor(snap);
      turboButton.hidden = !snap.unlockedEntities.Sunflower;
      setAttr(turboButton, 'aria-pressed', String(snap.turboEnabled));
      picker.render();

      // Dock — panele gry
      setAttr(dockToggle, 'aria-expanded', String(!snap.dockCollapsed));
      dockToggle.setAttribute('aria-label', snap.dockCollapsed ? 'Pokaż panel sterowania' : 'Ukryj panel sterowania');
      dockToggle.title = snap.dockCollapsed ? 'Pokaż sterowanie (H)' : 'Ukryj sterowanie (H)';
      dockToggleIcon.className = snap.dockCollapsed ? 'rot-neg-90' : 'rot-90';
      setAttr(editorButton, 'aria-pressed', String(snap.editorOpen));
      techBadge.hidden = snap.affordableUpgrades === 0;
      techBadge.textContent = String(snap.affordableUpgrades);
    },
    dispose() {
      window.clearTimeout(pulseTimer);
      picker.dispose();
      hud.remove();
    },
  };
}

const ALL_UNLOCKED: Record<EntityType, boolean> = {
  None: true, Grass: true, Bush: true, Tree: true, Carrot: true,
  Pumpkin: true, Wilted_Pumpkin: true, Sunflower: true, Cactus: true,
};

const EMPTY_INVENTORY: Record<ItemType, number> = {
  Hay: 0, Wood: 0, Carrot: 0, Pumpkin: 0, Power: 0, Cactus: 0, Water: 0,
};
