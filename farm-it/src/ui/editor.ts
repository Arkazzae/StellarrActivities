import { API_DOCS, SCRIPT_PRESETS } from '../game/presets.ts';
import type { EditorPanelOptions, EditorSnapshot, EditorView, FarmActions } from './types.ts';
import { el, setAttr, setDataset } from './dom.ts';
import { farmIcon } from './icons.ts';
import { EditorWindow, type EditorWindowGeometry } from './editor-window.ts';
import { createScriptTrialPanel } from './trial.ts';

const PY_KEYWORDS = new Set([
  'while', 'for', 'in', 'if', 'elif', 'else', 'def', 'return', 'break', 'continue', 'pass',
  'and', 'or', 'not', 'True', 'False', 'None',
]);

const PY_BUILTINS = new Set([
  'move', 'harvest', 'plant', 'till', 'can_harvest', 'get_ground_type', 'get_entity_type',
  'get_pos_x', 'get_pos_y', 'get_world_size', 'get_pumpkin_area', 'get_pumpkin_time', 'get_water',
  'use_item', 'swap', 'measure', 'num_items', 'change_hat', 'do_a_flip', 'clear', 'spawn_drone',
  'num_drones', 'max_drones', 'has_finished', 'wait_for', 'range', 'len', 'print', 'min', 'max',
  'abs', 'int', 'str',
]);

const PY_CONSTS = new Set(['Entities', 'Grounds', 'Items', 'Hats', 'North', 'South', 'East', 'West']);

const TABS = [
  { id: 'code', label: 'Kod' },
  { id: 'docs', label: 'API' },
  { id: 'trial', label: 'Próba' },
] as const;

type EditorTab = typeof TABS[number]['id'];

const EXAMPLES: Record<string, string> = {
  'move(North | South | East | West)': 'move(North)',
  'plant(Entities.X)': 'plant(Entities.Carrot)',
  'swap(kierunek)': 'swap(East)',
  'change_hat(Hats.X)': 'change_hat(Hats.Straw_Hat)',
  'spawn_drone(funkcja)': 'def pracownik():\n    harvest()\n\nspawn_drone(pracownik)',
  'has_finished(dron) / wait_for(dron)': 'def pracownik():\n    harvest()\n\ndron = spawn_drone(pracownik)\nwait_for(dron)',
  'num_items(Items.X)': 'num_items(Items.Carrot)',
};

function lineStartAt(code: string, index: number): number {
  return index === 0 ? 0 : code.lastIndexOf('\n', index - 1) + 1;
}

/** Port highlightPythonLine (lines 82-174) → DocumentFragment ze spanów. */
function highlightPythonLine(line: string): DocumentFragment {
  const fragment = document.createDocumentFragment();
  let i = 0;

  while (i < line.length) {
    const ch = line[i];

    // Comment
    if (ch === '#') {
      fragment.append(el('span', { className: 'py-comment', text: line.slice(i) }));
      break;
    }

    // String
    if (ch === '"' || ch === "'") {
      const q = ch;
      let j = i + 1;
      while (j < line.length && line[j] !== q) {
        if (line[j] === '\\') j++;
        j++;
      }
      const chunk = line.slice(i, Math.min(j + 1, line.length));
      fragment.append(el('span', { className: 'py-string', text: chunk }));
      i = j + 1;
      continue;
    }

    // Number
    if (ch >= '0' && ch <= '9') {
      let j = i;
      while (j < line.length && /[0-9.]/.test(line[j])) j++;
      fragment.append(el('span', { className: 'py-number', text: line.slice(i, j) }));
      i = j;
      continue;
    }

    // Identifier
    if (/[a-zA-Z_]/.test(ch)) {
      let j = i;
      while (j < line.length && /[a-zA-Z0-9_]/.test(line[j])) j++;
      const word = line.slice(i, j);
      const className = PY_KEYWORDS.has(word) ? 'py-kw'
        : PY_BUILTINS.has(word) ? 'py-builtin'
        : PY_CONSTS.has(word) ? 'py-const' : 'py-ident';
      fragment.append(el('span', { className, text: word }));
      i = j;
      continue;
    }

    fragment.append(el('span', { className: 'py-other', text: ch }));
    i++;
  }

  if (!fragment.firstChild) fragment.append('\u00a0');
  return fragment;
}

export function createCodeEditorPanel(root: HTMLElement, actions: FarmActions, options: EditorPanelOptions): EditorView {
  let tab: EditorTab = 'code';
  let query = '';
  let showOutput = false;
  let lastCode = '';
  let lastOutputKey: string | null = null;
  let pendingSelection: [number, number] | null = null;
  let pendingCursorMode: 'start' | 'end' | null = null;
  let tabLeavesEditor = false;
  let lastRunning = false;

  // --- DOM szkielet ---
  const aside = el('aside', {
    id: 'farm-code-window',
    className: 'editor-window',
    attrs: { 'aria-label': 'Edytor kodu Python drona' },
    listeners: {
      keydown: (event) => {
        const key = event as KeyboardEvent;
        if (key.key === 'Escape' && editorWindow.maximized) {
          key.preventDefault();
          editorWindow.setMaximized(false);
        }
      },
    },
  });
  const widthHandle = el('div', { className: 'editor-window__resize editor-window__resize--width' });
  const heightHandle = el('div', { className: 'editor-window__resize editor-window__resize--height' });
  aside.append(widthHandle, heightHandle);

  const header = el('header', { className: 'editor-window__header' });
  const maximizeButton = el('button', {
    type: 'button',
    className: 'editor-window__plain',
    listeners: {
      click: (event) => {
        (event.currentTarget as HTMLElement).focus({ preventScroll: true });
        editorWindow.setMaximized(!editorWindow.maximized);
      },
    },
  });
  const closeButton = el('button', {
    type: 'button',
    className: 'editor-window__plain editor-window__close',
    attrs: { 'aria-label': 'Ukryj edytor kodu', title: 'Ukryj edytor (E)' },
    listeners: { click: () => actions.setEditorOpen(false) },
  }, [farmIcon('close', 16)]);
  header.append(
    el('h2', { text: 'farm_drone.py' }),
    el('div', { className: 'editor-window__window-actions' }, [maximizeButton, closeButton]),
  );

  const bar = el('div', { className: 'editor-window__bar' });
  const tabs = el('div', {
    className: 'editor-window__tabs',
    attrs: { role: 'tablist', 'aria-label': 'Widok edytora' },
    listeners: { keydown: (event) => handleTabKeys(event as KeyboardEvent) },
  });
  const tabButtons: Record<EditorTab, HTMLButtonElement> = {} as Record<EditorTab, HTMLButtonElement>;
  for (const entry of TABS) {
    const button = el('button', {
      type: 'button',
      id: `farm-editor-tab-${entry.id}`,
      attrs: { role: 'tab', 'aria-controls': `farm-editor-view-${entry.id}` },
      text: entry.label,
      listeners: { click: () => setTab(entry.id) },
    });
    tabButtons[entry.id] = button;
    tabs.append(button);
  }
  const status = el('span', { className: 'editor-window__status' });
  bar.append(tabs, status);

  const toolbar = el('div', { className: 'editor-window__toolbar' });
  const executeButton = el('button', {
    type: 'button',
    className: 'editor-window__execute',
    listeners: { click: () => { if (lastSnapshot?.isRunning) actions.stopScript(); else actions.runScript(); } },
  });
  const stepButton = el('button', {
    type: 'button',
    className: 'editor-window__plain',
    attrs: { title: 'Wykonaj pojedynczy krok drona' },
    text: 'Krok',
    listeners: { click: () => actions.stepScript() },
  });
  const presetSelect = el('select', {
    attrs: { 'aria-label': 'Wybierz szablon skryptu' },
    listeners: { change: (event) => loadPreset((event.target as HTMLSelectElement).value) },
  }) as HTMLSelectElement;
  presetSelect.append(el('option', { attrs: { value: '', disabled: '' }, text: 'Wybierz szablon' }));
  for (const preset of SCRIPT_PRESETS) {
    presetSelect.append(el('option', { attrs: { value: preset.id }, text: preset.title }));
  }
  toolbar.append(
    el('div', { className: 'editor-window__run' }, [executeButton, stepButton]),
    presetSelect,
  );

  const codeView = el('div', {
    id: 'farm-editor-view-code',
    className: 'editor-window__view',
    attrs: { role: 'tabpanel', 'aria-labelledby': 'farm-editor-tab-code' },
  });
  const gutter = el('div', { className: 'editor-window__gutter', attrs: { 'aria-hidden': 'true' } });
  const highlight = el('div', { className: 'editor-window__highlight', attrs: { 'aria-hidden': 'true' } });
  const textarea = el('textarea', {
    attrs: {
      'aria-label': 'Edytor kodu Python',
      'aria-describedby': 'farm-editor-keyboard',
      spellcheck: 'false',
      autocapitalize: 'off',
      autocorrect: 'off',
      wrap: 'off',
    },
    listeners: {
      input: () => actions.setCode(textarea.value),
      scroll: syncScroll,
      keydown: (event) => handleEditorKey(event as KeyboardEvent),
      blur: () => { tabLeavesEditor = false; },
    },
  }) as HTMLTextAreaElement;
  const keyboardHint = el('span', {
    id: 'farm-editor-keyboard',
    className: 'sr-only',
    text: 'Tab wcina kod. Escape, a potem Tab, pozwala przejść do następnego elementu. Control lub Command i Enter uruchamia skrypt.',
  });
  codeView.append(
    el('div', { className: 'editor-window__code' }, [
      gutter,
      el('div', { className: 'editor-window__source' }, [highlight, textarea, keyboardHint]),
    ]),
  );

  const docsView = el('div', {
    id: 'farm-editor-view-docs',
    className: 'editor-window__view',
    attrs: { role: 'tabpanel', 'aria-labelledby': 'farm-editor-tab-docs' },
  });
  const docs = el('div', { className: 'editor-window__docs' });
  const docsSearch = el('input', {
    attrs: { type: 'search', 'aria-label': 'Szukaj w API', placeholder: 'Szukaj w API' },
    listeners: { input: () => { query = docsSearch.value; rebuildDocs(); } },
  }) as HTMLInputElement;
  const docsBody = el('div', { className: 'editor-window__docs-body' });
  docs.append(docsSearch, docsBody);
  docsView.append(docs);

  const trialView = el('div', {
    id: 'farm-editor-view-trial',
    className: 'editor-window__view',
    attrs: { role: 'tabpanel', 'aria-labelledby': 'farm-editor-tab-trial' },
  });
  const trial = createScriptTrialPanel(trialView, options);

  const console = el('div', { className: 'editor-window__console' });
  const outputButton = el('button', {
    type: 'button',
    className: 'editor-window__output',
    attrs: { 'aria-controls': 'farm-editor-output' },
    listeners: { click: () => { showOutput = !showOutput; applyOutputVisibility(); } },
  });
  const outputArrow = farmIcon('arrow', 12);
  outputButton.append(outputArrow, 'Wyjście');
  const messages = el('div', {
    id: 'farm-editor-output',
    className: 'editor-window__messages',
    attrs: { tabindex: '0', 'aria-live': 'polite' },
  });
  console.append(outputButton, messages);

  aside.append(header, bar, toolbar, codeView, docsView, trialView, console);
  root.append(aside);

  // --- EditorWindow: geometria + insets dla controllera ---
  const editorWindow = new EditorWindow({
    onInsetsChanged: (right, bottom, maximized) => options.insetsChanged({ right, bottom, maximized }),
    onGeometryChange: applyGeometry,
  });
  editorWindow.resizeHandle('width', widthHandle);
  editorWindow.resizeHandle('height', heightHandle);

  let lastSnapshot: EditorSnapshot | null = null;

  function applyGeometry(geometry: EditorWindowGeometry) {
    aside.style.width = `${geometry.width}px`;
    aside.style.height = `${geometry.height}px`;
    aside.style.bottom = geometry.stacked ? `${geometry.keyboardInset + 8}px` : '';
    setDataset(aside, 'stacked', geometry.stacked);
    setDataset(aside, 'maximized', geometry.maximized);
    setDataset(aside, 'resizing', geometry.dragging || null);
    widthHandle.hidden = geometry.maximized || geometry.stacked;
    heightHandle.hidden = geometry.maximized;
    maximizeButton.textContent = geometry.maximized ? 'Przywróć rozmiar' : 'Powiększ';
    setAttr(maximizeButton, 'aria-pressed', String(geometry.maximized));
  }

  function setTab(next: EditorTab) {
    tab = next;
    applyTab();
  }

  function applyTab() {
    for (const entry of TABS) {
      const selected = tab === entry.id;
      setAttr(tabButtons[entry.id], 'aria-selected', String(selected));
      tabButtons[entry.id].tabIndex = selected ? 0 : -1;
    }
    codeView.hidden = tab !== 'code';
    docsView.hidden = tab !== 'docs';
    trialView.hidden = tab !== 'trial';
    toolbar.hidden = tab !== 'code';
    console.hidden = tab !== 'code';
    if (tab === 'code') syncScroll();
    trial.render();
  }

  function syncScroll() {
    highlight.scrollTop = textarea.scrollTop;
    highlight.scrollLeft = textarea.scrollLeft;
    gutter.scrollTop = textarea.scrollTop;
  }

  function rebuildCodeLines(activeLine: number | null) {
    const lines = lastCode.split('\n');
    gutter.replaceChildren(...lines.map((_, index) =>
      el('div', { attrs: { 'data-active': activeLine === index + 1 ? '' : null }, text: String(index + 1) })));
    highlight.replaceChildren(...lines.map((line, index) => {
      const row = el('div', { attrs: { 'data-active': activeLine === index + 1 ? '' : null } });
      row.append(highlightPythonLine(line));
      return row;
    }));
  }

  function applyActiveLine(activeLine: number | null) {
    for (const [index, child] of Array.from(gutter.children).entries()) {
      setAttr(child, 'data-active', activeLine === index + 1 ? '' : null);
    }
    for (const [index, child] of Array.from(highlight.children).entries()) {
      setAttr(child, 'data-active', activeLine === index + 1 ? '' : null);
    }
  }

  function edit(next: string, start: number, end = start) {
    if (next === textarea.value) return;
    pendingSelection = [start, end];
    actions.setCode(next);
  }

  function handleEditorKey(event: KeyboardEvent) {
    if (event.isComposing) return;
    const { selectionStart: start, selectionEnd: end } = textarea;
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      actions.runScript();
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) return;

    if (event.key === 'Escape' && !editorWindow.maximized) {
      tabLeavesEditor = true;
      event.preventDefault();
      return;
    }
    if (event.key === 'Tab' && tabLeavesEditor) {
      tabLeavesEditor = false;
      return;
    }
    tabLeavesEditor = false;

    const code = textarea.value;
    const firstLineStart = lineStartAt(code, start);
    if (event.key === 'Enter') {
      const prefix = code.slice(firstLineStart, start);
      const indentation = prefix.match(/^ */)?.[0] ?? '';
      const block = prefix.split('#', 1)[0].trimEnd().endsWith(':') ? '    ' : '';
      const text = '\n' + indentation + block;
      event.preventDefault();
      edit(code.slice(0, start) + text + code.slice(end), start + text.length);
    } else if (event.key === 'Tab') {
      event.preventDefault();
      if (start === end && !event.shiftKey) {
        edit(code.slice(0, start) + '    ' + code.slice(end), start + 4);
        return;
      }

      const lastPosition = end > start && code[end - 1] === '\n' ? end - 1 : end;
      const nextLineBreak = code.indexOf('\n', lastPosition);
      const lastLineEnd = nextLineBreak === -1 ? code.length : nextLineBreak;
      const lines = code.slice(firstLineStart, lastLineEnd).split('\n');
      const adjusted = lines.map(line => event.shiftKey ? line.replace(/^( {1,4}|\t)/, '') : '    ' + line);
      const replacement = adjusted.join('\n');
      const firstDelta = adjusted[0].length - lines[0].length;
      const nextStart = Math.max(firstLineStart, start + firstDelta);
      const nextEnd = Math.max(nextStart, end + replacement.length - (lastLineEnd - firstLineStart));
      edit(code.slice(0, firstLineStart) + replacement + code.slice(lastLineEnd), nextStart, nextEnd);
    }
  }

  function handleTabKeys(event: KeyboardEvent) {
    const current = TABS.findIndex(entry => entry.id === tab);
    const index = event.key === 'ArrowRight' ? (current + 1) % TABS.length
      : event.key === 'ArrowLeft' ? (current - 1 + TABS.length) % TABS.length
        : event.key === 'Home' ? 0 : event.key === 'End' ? TABS.length - 1 : null;
    if (index === null) return;
    event.preventDefault();
    setTab(TABS[index].id);
    tabs.querySelectorAll('button')[index]?.focus();
  }

  function loadPreset(id: string) {
    const preset = SCRIPT_PRESETS.find(entry => entry.id === id);
    if (!preset) return;
    actions.loadPreset(id);
    pendingCursorMode = 'start';
    setTab('code');
  }

  function insertSnippet(signature: string) {
    const snippet = EXAMPLES[signature] ?? signature.split(' / ')[0];
    actions.insertSnippet(snippet);
    pendingCursorMode = 'end';
    setTab('code');
  }

  function rebuildDocs() {
    const normalizedQuery = query.trim().toLocaleLowerCase('pl');
    const entries = API_DOCS.filter(entry => `${entry.sig} ${entry.desc}`.toLocaleLowerCase('pl').includes(normalizedQuery));
    docsBody.replaceChildren();
    if (entries.length === 0) docsBody.append(el('p', { text: 'Brak wyników.' }));
    for (const group of ['Ruch i Akcje', 'Czujniki', 'Stałe'] as const) {
      const groupEntries = entries.filter(entry => entry.group === group);
      if (!groupEntries.length) continue;
      const section = el('section');
      section.append(el('h3', { text: group }));
      const list = el('ul');
      for (const entry of groupEntries) {
        const item = el('li');
        item.append(el('div', {}, [el('code', { text: entry.sig }), el('p', { text: entry.desc })]));
        if (group !== 'Stałe') {
          item.append(el('button', {
            type: 'button',
            className: 'editor-window__plain',
            text: 'Wstaw',
            listeners: { click: () => insertSnippet(entry.sig) },
          }));
        }
        list.append(item);
      }
      section.append(list);
      docsBody.append(section);
    }
  }

  function applyOutputVisibility() {
    setAttr(outputButton, 'aria-expanded', String(showOutput));
    outputArrow.className = showOutput ? 'rot-neg-90' : 'rot-90';
    messages.hidden = !showOutput;
  }

  function applyOutputContent(snapshot: EditorSnapshot) {
    const errorBadge = outputButton.querySelector('span');
    if (snapshot.errorText && !errorBadge) outputButton.append(el('span', { text: 'Błąd' }));
    else if (!snapshot.errorText && errorBadge) errorBadge.remove();
    const hasOutput = snapshot.logs.length > 0;
    const key = `${snapshot.errorText ?? ''}|${snapshot.logs.join('\n')}|${showOutput}`;
    if (key === lastOutputKey) return;
    lastOutputKey = key;
    const children: Node[] = [];
    if (snapshot.errorText) children.push(el('p', { attrs: { role: 'alert' }, text: snapshot.errorText }));
    for (const line of snapshot.logs) children.push(el('div', { text: line }));
    if (!snapshot.errorText && !hasOutput) children.push(el('p', { text: 'Brak wyników.' }));
    messages.replaceChildren(...children);
  }

  function autoScrollToActiveLine(activeLine: number | null) {
    const line = activeLine !== null ? highlight.children[activeLine - 1] as HTMLElement | undefined : undefined;
    if (tab !== 'code' || !line || document.activeElement === textarea) return;
    const target = line.offsetTop;
    if (target < textarea.scrollTop) textarea.scrollTop = target;
    if (target + line.offsetHeight > textarea.scrollTop + textarea.clientHeight) {
      textarea.scrollTop = target + line.offsetHeight - textarea.clientHeight;
    }
    syncScroll();
  }

  rebuildDocs();
  applyTab();

  return {
    root: aside,
    render(snapshot: EditorSnapshot) {
      lastSnapshot = snapshot;
      if (snapshot.code !== lastCode) {
        lastCode = snapshot.code;
        textarea.value = lastCode;
        rebuildCodeLines(snapshot.activeLine);
        if (pendingSelection) {
          textarea.focus({ preventScroll: true });
          textarea.setSelectionRange(pendingSelection[0], pendingSelection[1]);
          pendingSelection = null;
        } else if (pendingCursorMode === 'start') {
          textarea.focus({ preventScroll: true });
          textarea.setSelectionRange(0, 0);
          pendingCursorMode = null;
        } else if (pendingCursorMode === 'end') {
          textarea.focus({ preventScroll: true });
          textarea.setSelectionRange(lastCode.length, lastCode.length);
          pendingCursorMode = null;
        }
        syncScroll();
      } else {
        applyActiveLine(snapshot.activeLine);
      }

      const statusText = snapshot.errorText ? 'Błąd' : snapshot.isRunning
        ? snapshot.activeLine ? `Linia ${snapshot.activeLine}` : 'Działa'
        : 'Gotowy';
      status.textContent = statusText;
      setAttr(status, 'data-error', String(Boolean(snapshot.errorText)));
      setAttr(status, 'data-running', String(snapshot.isRunning));

      if (snapshot.isRunning !== lastRunning) {
        lastRunning = snapshot.isRunning;
        executeButton.replaceChildren(
          farmIcon(snapshot.isRunning ? 'stop' : 'play', 15),
          snapshot.isRunning ? 'Zatrzymaj' : 'Uruchom',
        );
      }
      executeButton.dataset.running = String(snapshot.isRunning);
      const activePreset = SCRIPT_PRESETS.find(preset => preset.code === lastCode);
      presetSelect.value = activePreset?.id ?? '';

      if (snapshot.errorText || snapshot.logs.length > 0) showOutput = true;
      applyOutputVisibility();
      applyOutputContent(snapshot);
      autoScrollToActiveLine(snapshot.activeLine);
      trial.render();
    },
    dispose() {
      editorWindow.dispose();
      trial.dispose();
      aside.remove();
    },
  };
}
