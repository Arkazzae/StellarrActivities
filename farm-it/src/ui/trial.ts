import { CAMPAIGN_STARTER, SCRIPT_PRESETS, SINGLE_PUMPKIN_TRIAL } from '../game/presets.ts';
import { compareFarmScripts, SCRIPT_TRIAL_SECONDS, type ScriptTrialComparison, type ScriptTrialRequest } from '../game/scriptTrial.ts';
import type { ItemType, ScriptPreset } from '../game/types.ts';
import type { ScriptTrialPanelOptions, ScriptTrialView, TrialInputs } from './types.ts';
import { el } from './dom.ts';
import { ITEM_LABELS_PL } from './icons.ts';

const carrotPreset = SCRIPT_PRESETS.find(preset => preset.id === 'starter_mix')!;

interface TrialReport {
  reference: string;
  results: ScriptTrialComparison;
}

const metricRows = [
  ['harvested', 'Zebrane plony'],
  ['mergedHarvests', 'Zebrane wielkie dynie'],
  ['waterUsed', 'Zużyte porcje wody'],
  ['wilted', 'Zwiędłe dynie'],
] as const;

const signed = new Intl.NumberFormat('pl', { signDisplay: 'exceptZero' });

export function createScriptTrialPanel(
  root: HTMLElement,
  options: ScriptTrialPanelOptions,
): ScriptTrialView {
  let referenceId = '';
  let report: TrialReport | null = null;
  let running = false;
  let failure = '';
  let worker: Worker | null = null;
  let lastReferencesKey = '';

  const section = el('section', {
    className: 'farm-scroll farm-trial',
    attrs: { 'aria-label': 'Próba skryptów' },
  });
  const intro = el('p', {
    className: 'farm-trial__intro',
    text: `Oba skrypty dostają osobną kopię bieżącej farmy i ${SCRIPT_TRIAL_SECONDS} s czasu gry.`,
  });
  const refLabel = el('label', { className: 'farm-trial__ref-label' }, ['Skrypt porównawczy']);
  const refSelect = el('select', {
    className: 'farm-trial__select',
    listeners: { change: (event) => { referenceId = (event.target as HTMLSelectElement).value; } },
  }) as HTMLSelectElement;
  refLabel.append(refSelect);
  const summary = el('p', { className: 'farm-trial__summary' });
  const runButton = el('button', {
    type: 'button',
    className: 'farm-trial__run',
    listeners: { click: () => compare() },
  });
  const failureParagraph = el('p', { className: 'farm-trial__failure', attrs: { role: 'alert' } });
  const reportContainer = el('div', { className: 'farm-trial__report', attrs: { 'aria-live': 'polite' } });
  section.append(intro, refLabel, summary, runButton, failureParagraph, reportContainer);
  root.append(section);

  function referencesFor(unlocked: TrialInputs['unlockedEntities']): ScriptPreset[] {
    const references: ScriptPreset[] = [CAMPAIGN_STARTER];
    if (unlocked.Carrot) references.unshift(carrotPreset);
    if (unlocked.Pumpkin) references.unshift(SINGLE_PUMPKIN_TRIAL);
    return references;
  }

  function finishTrial() {
    worker?.terminate();
    worker = null;
    running = false;
  }

  function buildReport() {
    if (!report) {
      reportContainer.replaceChildren();
      reportContainer.hidden = true;
      return;
    }
    reportContainer.hidden = false;
    const results = report.results;
    const player = 'metrics' in results.player ? results.player.metrics : null;
    const baseline = 'metrics' in results.reference ? results.reference.metrics : null;
    const children: Node[] = [];
    if ('error' in results.player) {
      children.push(el('p', { className: 'farm-trial__error', text: `Twój kod · ${results.player.error}` }));
    }
    if ('error' in results.reference) {
      children.push(el('p', { className: 'farm-trial__error', text: `${report.reference} · ${results.reference.error}` }));
    }
    if (player || baseline) {
      const inputs = options.getTrialInputs();
      const balanceItems = (Object.keys(inputs.farm.inventory) as ItemType[])
        .filter(item => item !== 'Water' && (player?.balance[item] || baseline?.balance[item]));
      const table = el('table', { className: 'farm-trial__table' });
      const head = el('thead');
      const headRow = el('tr');
      headRow.append(
        el('th', { attrs: { scope: 'col' }, className: 'farm-trial__th-wide', text: 'Wynik' }),
        el('th', { attrs: { scope: 'col' }, className: 'farm-trial__th-narrow', text: 'Twój kod' }),
        el('th', { attrs: { scope: 'col' }, text: report.reference }),
      );
      head.append(headRow);
      const body = el('tbody', { className: 'farm-trial__tbody' });
      for (const [key, label] of metricRows) {
        const row = el('tr', { className: 'farm-trial__row' });
        row.append(
          el('th', { attrs: { scope: 'row' }, text: label }),
          el('td', { className: 'farm-trial__td-narrow', text: String(player?.[key] ?? '—') }),
          el('td', { text: String(baseline?.[key] ?? '—') }),
        );
        body.append(row);
      }
      for (const item of balanceItems) {
        const row = el('tr', { className: 'farm-trial__row' });
        row.append(
          el('th', { attrs: { scope: 'row' }, text: `${ITEM_LABELS_PL[item]} netto` }),
          el('td', { className: 'farm-trial__td-narrow', text: player ? signed.format(player.balance[item]) : '—' }),
          el('td', { text: baseline ? signed.format(baseline.balance[item]) : '—' }),
        );
        body.append(row);
      }
      table.append(head, body);
      children.push(table);
    }
    reportContainer.replaceChildren(...children);
  }

  function compare() {
    const inputs = options.getTrialInputs();
    const code = inputs.playerCode;
    if (worker || !code.trim()) return;
    const references = referencesFor(inputs.unlockedEntities);
    const reference = references.find(preset => preset.id === referenceId) ?? references[0];
    failure = '';
    report = null;
    buildReport();
    running = true;
    refreshControls();

    const request: ScriptTrialRequest = { farm: inputs.farm, playerCode: code, referenceCode: reference.code };
    try {
      const trialWorker = new Worker(new URL('../game/scriptTrial.worker.ts', import.meta.url), { type: 'module' });
      worker = trialWorker;
      trialWorker.onmessage = (event: MessageEvent<ScriptTrialComparison>) => {
        report = { reference: reference.title, results: event.data };
        buildReport();
        finishTrial();
        refreshControls();
      };
      trialWorker.onerror = () => {
        failure = 'Próba została przerwana.';
        finishTrial();
        refreshControls();
      };
      trialWorker.postMessage(request);
    } catch {
      worker?.terminate();
      worker = null;
      // FALLBACK: Stellarr sandbox blokuje workery — porównanie na głównym wątku
      // (2 × 60 s skryptów jest wystarczająco szybkie).
      try {
        report = { reference: reference.title, results: compareFarmScripts(request) };
        buildReport();
      } catch {
        failure = 'Nie udało się uruchomić próby.';
      }
      running = false;
      refreshControls();
    }
  }

  function refreshControls() {
    const inputs = options.getTrialInputs();
    const references = referencesFor(inputs.unlockedEntities);
    const reference = references.find(preset => preset.id === referenceId) ?? references[0];
    const key = references.map(preset => preset.id).join(',');
    if (key !== lastReferencesKey) {
      lastReferencesKey = key;
      refSelect.replaceChildren(...references.map(preset =>
        el('option', { attrs: { value: preset.id }, text: preset.title })));
    }
    refSelect.value = reference.id;
    refSelect.disabled = running;
    summary.textContent = reference.summary;
    runButton.textContent = running ? 'Trwa próba…' : 'Porównaj skrypty';
    runButton.disabled = running || !inputs.playerCode.trim();
    failureParagraph.hidden = failure === '';
    failureParagraph.textContent = failure;
  }

  return {
    root: section,
    render() {
      refreshControls();
    },
    dispose() {
      worker?.terminate();
      worker = null;
      section.remove();
    },
  };
}
