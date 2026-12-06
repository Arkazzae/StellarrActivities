import type { FarmActions, PauseSnapshot, PauseView } from './types.ts';
import { el } from './dom.ts';
import { farmIcon } from './icons.ts';

export function createPausePanel(root: HTMLElement, actions: FarmActions): PauseView {
  let lastSnapshot: PauseSnapshot | null = null;

  const overlay = el('div', {
    className: 'farm-pause-overlay',
    attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Pauza' },
  });
  const dialog = el('div', { className: 'farm-pause-dialog' });
  const harvestedValue = el('div', { className: 'farm-pause-stat-value farm-pause-stat-value--accent' });
  const gridSizeValue = el('div', { className: 'farm-pause-stat-value' });
  const timeValue = el('div', { className: 'farm-pause-stat-value' });
  const stats = el('div', { className: 'farm-pause-stats' }, [
    el('div', {}, [
      el('div', { className: 'farm-pause-stat-label', text: 'Zebrane plony' }),
      harvestedValue,
    ]),
    el('div', {}, [
      el('div', { className: 'farm-pause-stat-label', text: 'Rozmiar pola' }),
      gridSizeValue,
    ]),
    el('div', {}, [
      el('div', { className: 'farm-pause-stat-label', text: 'Czas pracy' }),
      timeValue,
    ]),
  ]);
  const resumeButton = el('button', {
    type: 'button',
    className: 'farm-pause-resume',
    listeners: { click: () => actions.resume() },
  }, [farmIcon('play', 20), 'Wznów Grę']);
  const restartButton = el('button', {
    type: 'button',
    className: 'farm-pause-secondary-btn',
    listeners: {
      click: () => {
        if ((lastSnapshot?.mode ?? 'campaign') === 'sandbox') actions.startShowcase();
        else actions.startCampaign();
      },
    },
  }, [farmIcon('reset', 16), 'Nowa Farma']);
  const titleButton = el('button', {
    type: 'button',
    className: 'farm-pause-secondary-btn',
    listeners: { click: () => actions.goToTitle() },
  }, [farmIcon('island', 20), 'Ekran Główny']);

  dialog.append(
    el('h2', { className: 'farm-pause-title', text: 'Pauza' }),
    el('p', { className: 'farm-pause-subtitle', text: 'Symulacja farmy i skrypt drona zostały wstrzymane.' }),
    stats,
    el('div', { className: 'farm-pause-actions' }, [
      resumeButton,
      el('div', { className: 'farm-pause-secondary' }, [restartButton, titleButton]),
    ]),
  );
  overlay.append(dialog);
  root.append(overlay);

  return {
    root: overlay,
    render(snapshot: PauseSnapshot) {
      lastSnapshot = snapshot;
      harvestedValue.textContent = String(Math.round(snapshot.totalHarvested));
      gridSizeValue.textContent = `${snapshot.worldSize}×${snapshot.worldSize}`;
      const mins = Math.floor(snapshot.elapsedSeconds / 60);
      const secs = Math.floor(snapshot.elapsedSeconds % 60);
      timeValue.textContent = `${mins}:${secs.toString().padStart(2, '0')}`;
    },
    dispose() {
      overlay.remove();
    },
  };
}
