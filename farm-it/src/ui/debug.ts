import type { EntityType, HatType } from '../game/types.ts';
import type { DebugSnapshot, DebugView, FarmActions } from './types.ts';
import { el } from './dom.ts';
import { farmIcon } from './icons.ts';

const GRID_PRESETS = [3, 5, 8, 10, 15, 20, 30];
const DRONE_LIMIT_PRESETS = [1, 2, 4, 8, 16];
const SPEED_PRESETS = [1, 2, 4, 10, 25];

const ENTITY_OPTIONS: { id: EntityType; label: string }[] = [
  { id: 'Grass', label: 'Trawa / Pszenica' },
  { id: 'Bush', label: 'Krzew Jagodowy' },
  { id: 'Tree', label: 'Drzewo Owocowe' },
  { id: 'Carrot', label: 'Marchew' },
  { id: 'Pumpkin', label: 'Dynia' },
  { id: 'Sunflower', label: 'Słonecznik' },
  { id: 'Cactus', label: 'Kaktus' },
];

const HAT_OPTIONS: { id: HatType; label: string }[] = [
  { id: 'Straw_Hat', label: 'Słomkowy' },
  { id: 'Wizard_Hat', label: 'Mag' },
  { id: 'Traffic_Cone', label: 'Pachołek' },
  { id: 'Crown', label: 'Korona' },
  { id: 'None', label: 'Brak' },
];

export function createDebugPanel(root: HTMLElement, actions: FarmActions): DebugView {
  let fillTarget: EntityType = 'Sunflower';

  const aside = el('aside', {
    className: 'farm-debug',
    attrs: { 'aria-label': 'Narzędzia deweloperskie i debugowania' },
  });

  // --- Header ---
  const header = el('div', { className: 'farm-debug-header' });
  const closeButton = el('button', {
    type: 'button',
    className: 'farm-debug-close',
    attrs: { 'aria-label': 'Zamknij panel debugowania' },
    listeners: { click: () => actions.setDebugOpen(false) },
  }, [farmIcon('close', 16)]);
  header.append(
    el('div', { className: 'farm-debug-brand' }, [
      farmIcon('gear', 16),
      el('span', { text: 'Debug Tools' }),
      el('span', { className: 'farm-debug-key', text: '[D]' }),
    ]),
    closeButton,
  );

  // --- Telemetria ---
  const fpsValue = el('div', { className: 'farm-debug-telemetry-value farm-debug-telemetry-value--fps' });
  const callsValue = el('div', { className: 'farm-debug-telemetry-value farm-debug-telemetry-value--calls' });
  const trianglesValue = el('div', { className: 'farm-debug-telemetry-value farm-debug-telemetry-value--tri' });
  const gridStrong = el('strong', { className: 'farm-debug-strong' });
  const gridTail = document.createTextNode('');
  const lineStrong = el('strong', { className: 'farm-debug-strong' });
  const telemetry = el('div', { className: 'farm-debug-telemetry' }, [
    el('div', {}, [el('div', { className: 'farm-debug-telemetry-label', text: 'FPS' }), fpsValue]),
    el('div', {}, [el('div', { className: 'farm-debug-telemetry-label', text: 'Draw calls' }), callsValue]),
    el('div', {}, [el('div', { className: 'farm-debug-telemetry-label', text: 'Trójkąty' }), trianglesValue]),
    el('div', { className: 'farm-debug-telemetry-row' }, [
      el('span', {}, ['Siatka: ', gridStrong, gridTail]),
      el('span', {}, ['Linia: ', lineStrong]),
    ]),
  ]);

  // --- Rozmiar pola ---
  const gridValueLabel = el('span', { className: 'farm-debug-section-value farm-debug-section-value--gold' });
  const gridRange = el('input', {
    className: 'farm-debug-range',
    attrs: { type: 'range', 'aria-label': 'Suwak rozmiaru pola', min: '3', max: '30' },
    listeners: { input: () => actions.setGridSize(Number(gridRange.value)) },
  }) as HTMLInputElement;
  const gridPresetButtons: { size: number; button: HTMLButtonElement }[] = [];
  for (const sz of GRID_PRESETS) {
    const button = el('button', {
      type: 'button',
      className: 'farm-debug-preset',
      text: `${sz}×${sz}`,
      listeners: { click: () => actions.setGridSize(sz) },
    });
    gridPresetButtons.push({ size: sz, button });
  }
  const gridSection = el('section', { className: 'farm-debug-section' }, [
    el('div', { className: 'farm-debug-section-head' }, [
      el('span', { className: 'farm-debug-section-title' }, [farmIcon('island', 16), 'Rozmiar pola']),
      gridValueLabel,
    ]),
    gridRange,
    el('div', { className: 'farm-debug-presets-4' }, gridPresetButtons.map(entry => entry.button)),
  ]);

  // --- Rój dronów ---
  const dronesValueLabel = el('span', { className: 'farm-debug-section-value farm-debug-section-value--teal' });
  const droneLimitButtons: { limit: number; button: HTMLButtonElement }[] = [];
  for (const lim of DRONE_LIMIT_PRESETS) {
    const button = el('button', {
      type: 'button',
      className: 'farm-debug-preset',
      text: String(lim),
      listeners: { click: () => actions.setMaxDrones(lim) },
    });
    droneLimitButtons.push({ limit: lim, button });
  }
  const launchButton = el('button', {
    type: 'button',
    className: 'farm-debug-launch',
    listeners: { click: () => actions.launchSwarm() },
  }, [farmIcon('play', 16), 'Uruchom Rój Dronów!']);
  const swarmSection = el('section', { className: 'farm-debug-section farm-debug-section--divided' }, [
    el('div', { className: 'farm-debug-section-head' }, [
      el('span', { className: 'farm-debug-section-title' }, [farmIcon('swarm', 20), 'Rój dronów']),
      dronesValueLabel,
    ]),
    el('div', { className: 'farm-debug-presets-5' }, droneLimitButtons.map(entry => entry.button)),
    launchButton,
  ]);

  // --- Akcje na całym polu ---
  const entitySelect = el('select', {
    className: 'farm-debug-select',
    attrs: { 'aria-label': 'Wybierz roślinę do wypełnienia pola' },
    listeners: { change: () => { fillTarget = entitySelect.value as EntityType; } },
  }) as HTMLSelectElement;
  for (const option of ENTITY_OPTIONS) {
    entitySelect.append(el('option', { attrs: { value: option.id }, text: option.label }));
  }
  const fillButton = el('button', {
    type: 'button',
    className: 'farm-debug-fill-btn',
    text: 'Wypełnij',
    listeners: { click: () => actions.fillEntity(fillTarget) },
  });
  const fieldSection = el('section', { className: 'farm-debug-section farm-debug-section--divided' }, [
    el('div', { className: 'farm-debug-section-title farm-debug-section-title--plain', text: 'Akcje na całym polu' }),
    el('div', { className: 'farm-debug-field' }, [
      el('button', {
        type: 'button',
        className: 'farm-debug-field-btn farm-debug-field-btn--seed',
        listeners: { click: () => actions.seedShowcase() },
      }, [farmIcon('sprout', 16), 'Zasiej wszystkie 7 roślin']),
      el('button', {
        type: 'button',
        className: 'farm-debug-field-btn',
        listeners: { click: () => actions.growAll() },
      }, [farmIcon('power', 16), 'Wzrost 100%']),
      el('button', {
        type: 'button',
        className: 'farm-debug-field-btn',
        listeners: { click: () => actions.waterAll() },
      }, [farmIcon('watering', 16), 'Podlej 100%']),
      el('button', {
        type: 'button',
        className: 'farm-debug-field-btn',
        listeners: { click: () => actions.tillAll() },
      }, [farmIcon('shovel', 16), 'Zaoraj pole']),
      el('button', {
        type: 'button',
        className: 'farm-debug-field-btn farm-debug-field-btn--clear',
        listeners: { click: () => actions.clearField() },
      }, [farmIcon('compost', 16), 'Wyczyść']),
    ]),
    el('div', { className: 'farm-debug-fill' }, [entitySelect, fillButton]),
  ]);

  // --- Prędkość i zasoby ---
  const speedButtons: { scale: number; button: HTMLButtonElement }[] = [];
  for (const sp of SPEED_PRESETS) {
    const button = el('button', {
      type: 'button',
      className: 'farm-debug-preset',
      text: `${sp}×`,
      listeners: { click: () => actions.setTimeScale(sp) },
    });
    speedButtons.push({ scale: sp, button });
  }
  const speedSection = el('section', { className: 'farm-debug-section farm-debug-section--divided' }, [
    el('div', { className: 'farm-debug-section-title' }, [farmIcon('step', 16), 'Prędkość i zasoby']),
    el('div', { className: 'farm-debug-presets-5' }, speedButtons.map(entry => entry.button)),
    el('div', { className: 'farm-debug-cheats' }, [
      el('button', {
        type: 'button',
        className: 'farm-debug-field-btn',
        listeners: { click: () => actions.grantResources() },
      }, [farmIcon('hay', 16), '+1000 zasobów']),
      el('button', {
        type: 'button',
        className: 'farm-debug-field-btn farm-debug-field-btn--gold',
        listeners: { click: () => actions.unlockSandbox() },
      }, [farmIcon('tech', 16), 'Odblokuj all']),
    ]),
  ]);

  // --- Dron i kapelusze ---
  const flipButton = el('button', {
    type: 'button',
    className: 'farm-debug-flip',
    listeners: { click: () => actions.doFlip() },
  }, [farmIcon('reset', 16, 'flip-x'), 'Flip!']);
  const hatButtons: { hat: HatType; button: HTMLButtonElement }[] = [];
  for (const hat of HAT_OPTIONS) {
    const button = el('button', {
      type: 'button',
      className: 'farm-debug-hat',
      text: hat.label,
      listeners: { click: () => actions.changeHat(hat.id) },
    });
    hatButtons.push({ hat: hat.id, button });
  }
  const resetButton = el('button', {
    type: 'button',
    className: 'farm-debug-reset',
    text: 'Resetuj do startowego 3×3',
    listeners: { click: () => actions.resetClassic3x3() },
  });
  const droneSection = el('section', { className: 'farm-debug-section farm-debug-section--divided' }, [
    el('div', { className: 'farm-debug-section-head' }, [
      el('span', { className: 'farm-debug-section-title farm-debug-section-title--plain', text: 'Dron i kapelusze' }),
      flipButton,
    ]),
    el('div', { className: 'farm-debug-hats' }, hatButtons.map(entry => entry.button)),
    resetButton,
  ]);

  const body = el('div', { className: 'farm-debug-body farm-scroll' }, [
    telemetry, gridSection, swarmSection, fieldSection, speedSection, droneSection,
  ]);
  aside.append(header, body);
  root.append(aside);

  entitySelect.value = fillTarget;

  return {
    root: aside,
    render(snapshot: DebugSnapshot) {
      fpsValue.textContent = String(snapshot.renderStats.fps);
      callsValue.textContent = String(snapshot.renderStats.calls);
      trianglesValue.textContent = snapshot.renderStats.triangles >= 1000
        ? `${(snapshot.renderStats.triangles / 1000).toFixed(1)}k`
        : String(snapshot.renderStats.triangles);
      gridStrong.textContent = `${snapshot.worldSize}×${snapshot.worldSize}`;
      gridTail.nodeValue = ` (${snapshot.worldSize * snapshot.worldSize} pól)`;
      lineStrong.textContent = String(snapshot.activeLine ?? '—');

      gridValueLabel.textContent = `${snapshot.worldSize}×${snapshot.worldSize}`;
      gridRange.value = String(snapshot.worldSize);
      for (const entry of gridPresetButtons) {
        entry.button.className = `farm-debug-preset${snapshot.worldSize === entry.size ? ' farm-debug-preset--gold' : ''}`;
      }

      dronesValueLabel.textContent = `${snapshot.drones} / ${snapshot.maxDrones}`;
      for (const entry of droneLimitButtons) {
        entry.button.className = `farm-debug-preset${snapshot.maxDrones === entry.limit ? ' farm-debug-preset--teal' : ''}`;
      }

      for (const entry of speedButtons) {
        entry.button.className = `farm-debug-preset${snapshot.timeScale === entry.scale ? ' farm-debug-preset--gold' : ''}`;
      }
      for (const entry of hatButtons) {
        entry.button.className = `farm-debug-hat${snapshot.droneHat === entry.hat ? ' farm-debug-hat--active' : ''}`;
      }
    },
    dispose() {
      aside.remove();
    },
  };
}
