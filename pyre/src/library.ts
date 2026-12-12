// "Biblioteka": named chambers saved in this browser, with rename, export,
// delete (undoable from the notice) and open. The chamber logic (packing,
// thumbnails, loading) stays in main.ts behind the hooks. The "Instancja" tab
// lists the chambers the whole instance keeps on shared storage, when the
// session grants it; those rows open and delete through the same hooks.
import { arrange, isQuotaError, metaLine, sizeText, type SaveMeta, type SaveRecord, type SaveStore, type SortOrder } from './saves.ts';
import { describeLoadError } from './scene-picker.ts';
import { icon } from './icons.ts';
import { lang } from './lang.ts';
import { type InstanceSave } from './instance.ts';
import { toast } from './toast.ts';
import { s } from './i18n.ts';

/** The instance library, when this session may use it. */
export interface InstanceLibrary {
  /** Save the current chamber there; resolves with its label. */
  save(): Promise<string>;
  /** Everything the instance keeps, newest first. */
  list(): Promise<InstanceSave[]>;
  /** Replace the chamber with one of them (undoable). */
  open(save: InstanceSave): Promise<void>;
  /** Delete one; its author may, and so may the host. */
  remove(save: InstanceSave): Promise<void>;
  /** Whether this person may delete that save. */
  canRemove(save: InstanceSave): boolean;
  /** Whether this person may save there: under host authority, the room's host alone. */
  canSave(): boolean;
}

export interface LibraryHooks {
  store(): SaveStore | null;
  /** Save the current chamber as a new library record. */
  saveCurrent(): Promise<SaveMeta>;
  /** Replace the chamber with this record (undoable). */
  open(record: SaveRecord): Promise<void>;
  /** Download the record as a .osyp file. */
  exportRecord(record: SaveRecord): void;
  importFile(file: File): Promise<void>;
  confirm(title: string, text: string, action: string): Promise<boolean>;
  phone(): boolean;
  /** Put a stamp on the cursor. */
  useStamp(record: SaveRecord): Promise<void>;
  /** The instance library, or null when this session cannot use it. */
  instance(): InstanceLibrary | null;
}
export type LibraryTab = 'saves' | 'stamps' | 'instance';

export function initLibrary(dialog: HTMLDialogElement, hooks: LibraryHooks) {
  const $ = <T extends HTMLElement>(selector: string) => dialog.querySelector<T>(selector)!;
  const list = $<HTMLDivElement>('.lib-list');
  const stampsBox = $<HTMLDivElement>('.lib-stamps');
  const tabs = [...dialog.querySelectorAll<HTMLButtonElement>('[data-lib-tab]')];
  let tab: LibraryTab = 'saves';
  let stamps: SaveMeta[] = [];
  const empty = $<HTMLDivElement>('.lib-empty');
  const alert = $<HTMLDivElement>('.lib-alert');
  const storeNote = $<HTMLSpanElement>('.lib-store');
  const search = $<HTMLInputElement>('.lib-search input');
  const sort = $<HTMLSelectElement>('.lib-sort');
  const instanceTab = $<HTMLButtonElement>('[data-lib-tab="instance"]');
  const instanceBox = $<HTMLDivElement>('.lib-instance');
  const instanceList = $<HTMLDivElement>('.lib-instance-list');
  const files = document.createElement('input');
  files.type = 'file';
  files.accept = '.osyp';
  files.hidden = true;
  dialog.append(files);
  const urls: string[] = [];
  let records: SaveMeta[] = [];
  let instanceSaves: InstanceSave[] = [];
  let renaming = '';

  function showAlert(text: string) {
    alert.textContent = text;
    alert.hidden = false;
  }

  async function refresh() {
    const store = hooks.store();
    if (!store) return;
    records = await store.list('save');
    stamps = await store.list('stamp');
    const instance = hooks.instance();
    instanceTab.hidden = !instance;
    if (instance) {
      try {
        instanceSaves = await instance.list();
      } catch (error) {
        instanceSaves = [];
        showAlert(s.library.instanceListFailed((error as Error).message));
      }
    } else instanceSaves = [];
    const bytes = [...records, ...stamps].reduce((sum, r) => sum + r.bytes, 0);
    storeNote.classList.toggle('warn', !store.durable);
    storeNote.textContent = store.durable
      ? s.library.savedIn(sizeText(bytes))
      : s.library.ephemeral;
    render();
  }

  function render() {
    for (const url of urls.splice(0)) URL.revokeObjectURL(url);
    for (const t of tabs) {
      const on = t.dataset.libTab === tab;
      t.setAttribute('aria-selected', String(on));
      t.querySelector('.mono')!.textContent = String(t.dataset.libTab === 'saves' ? records.length : t.dataset.libTab === 'stamps' ? stamps.length : instanceSaves.length);
    }
    dialog.classList.toggle('stamps-tab', tab === 'stamps');
    dialog.classList.toggle('instance-tab', tab === 'instance');
    if (tab === 'stamps') {
      renderStamps();
      list.hidden = empty.hidden = instanceBox.hidden = true;
      return;
    }
    if (tab === 'instance') {
      renderInstance();
      list.hidden = empty.hidden = stampsBox.hidden = true;
      return;
    }
    stampsBox.hidden = instanceBox.hidden = true;
    const shown = arrange(records, search.value, sort.value as SortOrder);
    empty.hidden = records.length > 0;
    list.hidden = records.length === 0;
    list.replaceChildren(...shown.map(row));
    if (records.length && !shown.length) {
      const none = document.createElement('p');
      none.className = 'lib-none';
      none.textContent = s.library.noMatch;
      list.append(none);
    }
  }

  function row(meta: SaveMeta) {
    const item = document.createElement('div');
    item.className = 'lib-row';
    item.setAttribute('role', 'listitem');
    item.dataset.id = meta.id;
    const thumb = document.createElement('span');
    thumb.className = 'lib-thumb';
    if (meta.thumbnail) {
      const url = URL.createObjectURL(meta.thumbnail);
      urls.push(url);
      thumb.style.backgroundImage = `url("${url}")`;
    }
    const text = document.createElement('div');
    text.className = 'lib-text';
    if (renaming === meta.id) {
      const input = document.createElement('input');
      input.type = 'text';
      input.value = meta.name;
      input.maxLength = 80;
      input.setAttribute('aria-label', s.library.newName);
      let finished = false;
      const finish = async (commit: boolean) => {
        if (finished) return;
        finished = true;
        renaming = '';
        const name = input.value.trim();
        if (commit && name && name !== meta.name) await hooks.store()?.rename(meta.id, name);
        await refresh();
        list.querySelector<HTMLButtonElement>(`[data-id="${meta.id}"] .lib-open`)?.focus();
      };
      input.onkeydown = e => {
        if (e.key === 'Enter') { e.preventDefault(); void finish(true); }
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); void finish(false); }
      };
      input.onblur = () => void finish(true);
      text.append(input);
      requestAnimationFrame(() => { input.focus(); input.select(); });
    } else {
      const name = document.createElement('b');
      name.textContent = meta.name;
      text.append(name);
    }
    const line = document.createElement('small');
    line.textContent = metaLine(meta);
    text.append(line);
    const button = (cls: string, label: string, iconName: string, run: () => void, hint = '') => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'icon-button ' + cls;
      b.setAttribute('aria-label', label);
      b.title = label + hint;
      b.innerHTML = icon(iconName, 16);
      b.onclick = run;
      return b;
    };
    const actions = [
      button('lib-rename', s.library.rename, 'pen', () => startRename(meta.id), s.library.renameKey),
      button('lib-export', s.library.export, 'save', () => void exportOne(meta)),
      button('lib-delete', s.library.remove, 'clear', () => void removeOne(meta)),
    ];
    const tools = document.createElement('div');
    tools.className = 'lib-actions';
    tools.append(...actions);
    // On the phone the three actions fold into one menu.
    const more = button('lib-more', s.library.moreActions, 'dots', () => {
      const open = !tools.classList.contains('open');
      for (const other of list.querySelectorAll('.lib-actions.open')) other.classList.remove('open');
      tools.classList.toggle('open', open);
    });
    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'lib-open';
    open.textContent = s.library.open;
    open.onclick = () => void openOne(meta);
    item.append(thumb, text, tools, more, open);
    item.ondblclick = e => { if (!(e.target as HTMLElement).closest('button, input')) void openOne(meta); };
    // On the phone a tap on the row opens it (the Otwórz button is folded away).
    item.onclick = e => {
      if (hooks.phone() && !(e.target as HTMLElement).closest('button, input, .lib-actions')) void openOne(meta);
    };
    item.onkeydown = e => { if (e.key === 'F2') { e.preventDefault(); startRename(meta.id); } };
    return item;
  }

  function renderStamps() {
    stampsBox.hidden = false;
    const grid = stampsBox.querySelector('.lib-grid')!;
    const shown = arrange(stamps, search.value, sort.value as SortOrder);
    grid.replaceChildren(...shown.map(meta => {
      const tile = document.createElement('div');
      tile.className = 'lib-stamp';
      const use = document.createElement('button');
      use.type = 'button';
      use.className = 'lib-stamp-use';
      use.title = s.library.pasteAtCursor;
      const look = document.createElement('span');
      look.className = 'lib-stamp-look';
      if (meta.thumbnail) {
        const url = URL.createObjectURL(meta.thumbnail);
        urls.push(url);
        look.style.backgroundImage = `url("${url}")`;
      }
      const name = document.createElement('b');
      name.textContent = meta.name;
      const dims = document.createElement('small');
      dims.textContent = `${meta.width} × ${meta.height}`;
      use.append(look, name, dims);
      use.onclick = async () => {
        const record = await full(meta);
        if (!record) return;
        try {
          dialog.close();
          await hooks.useStamp(record);
        } catch (error) {
          dialog.showModal();
          showAlert(s.library.stampFailed(meta.name, describeLoadError(error)));
        }
      };
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'icon-button lib-stamp-remove';
      remove.setAttribute('aria-label', s.library.removeStamp(meta.name));
      remove.title = s.library.remove;
      remove.innerHTML = icon('clear', 15);
      remove.onclick = () => void removeOne(meta, 'stempel');
      tile.append(use, remove);
      return tile;
    }));
    stampsBox.querySelector<HTMLElement>('.lib-stamps-empty')!.hidden = stamps.length > 0;
  }

  function instanceDate(at: number) {
    return new Intl.DateTimeFormat(lang.get() === 'pl' ? 'pl-PL' : 'en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(at));
  }

  function renderInstance() {
    instanceBox.hidden = false;
    const canSave = hooks.instance()?.canSave() ?? false;
    for (const b of dialog.querySelectorAll<HTMLButtonElement>('[data-lib=save-instance]')) b.hidden = !canSave;
    instanceBox.querySelector<HTMLElement>('.lib-instance-host')!.hidden = canSave;
    if (!instanceSaves.length) {
      const none = document.createElement('p');
      none.className = 'lib-none';
      none.textContent = canSave ? s.library.instanceEmpty : s.library.instanceEmptyGuest;
      instanceList.replaceChildren(none);
      return;
    }
    instanceList.replaceChildren(...instanceSaves.map(instanceRow));
  }

  function instanceRow(save: InstanceSave) {
    const item = document.createElement('div');
    item.className = 'lib-row';
    item.setAttribute('role', 'listitem');
    item.dataset.id = save.id;
    const text = document.createElement('div');
    text.className = 'lib-text';
    const name = document.createElement('b');
    name.textContent = save.name;
    const line = document.createElement('small');
    line.textContent = `${instanceDate(save.at)} · ${sizeText(save.bytes)}`;
    text.append(name, line);
    const actions = document.createElement('div');
    actions.className = 'lib-actions';
    if (hooks.instance()?.canRemove(save)) {
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'icon-button lib-remove';
      remove.setAttribute('aria-label', s.library.remove);
      remove.title = s.library.remove;
      remove.innerHTML = icon('clear', 16);
      remove.onclick = () => void removeInstanceSave(save);
      actions.append(remove);
    }
    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'lib-open';
    open.textContent = s.library.open;
    open.onclick = () => void openInstanceSave(save);
    item.append(text, actions, open);
    item.ondblclick = e => { if (!(e.target as HTMLElement).closest('button')) void openInstanceSave(save); };
    // On the phone a tap on the row opens it (the Otwórz button is folded away).
    item.onclick = e => {
      if (hooks.phone() && !(e.target as HTMLElement).closest('button')) void openInstanceSave(save);
    };
    return item;
  }

  async function openInstanceSave(save: InstanceSave) {
    const instance = hooks.instance();
    if (!instance) return;
    try {
      await instance.open(save);
      dialog.close();
    } catch (error) {
      showAlert(s.library.instanceOpenFailed(save.name, describeLoadError(error)));
    }
  }

  async function removeInstanceSave(save: InstanceSave) {
    const instance = hooks.instance();
    if (!instance) return;
    const ok = await hooks.confirm(s.library.instanceConfirmRemove(save.name), s.library.instanceGoneNote, s.library.remove);
    if (!ok) return;
    try {
      await instance.remove(save);
      await refresh();
      toast(s.library.instanceRemoved(save.name), { timeout: 5000 });
    } catch (error) {
      showAlert(s.library.instanceRemoveFailed((error as Error).message));
    }
  }

  async function saveInstanceNow() {
    alert.hidden = true;
    const instance = hooks.instance();
    if (!instance?.canSave()) return;
    try {
      const name = await instance.save();
      await refresh();
      toast(s.library.instanceSaved(name), { icon: 'disk', timeout: 5000 });
    } catch (error) {
      showAlert(s.library.instanceSaveFailed((error as Error).message));
    }
  }

  function startRename(id: string) {
    renaming = id;
    render();
  }

  async function full(meta: SaveMeta) {
    const record = await hooks.store()?.get(meta.id);
    if (!record) {
      showAlert(s.library.gone(meta.name));
      await refresh();
    }
    return record;
  }

  async function openOne(meta: SaveMeta) {
    const record = await full(meta);
    if (!record) return;
    try {
      await hooks.open(record);
      dialog.close();
    } catch (error) {
      showAlert(s.library.openSaveFailed(meta.name, describeLoadError(error)));
    }
  }

  async function exportOne(meta: SaveMeta) {
    const record = await full(meta);
    if (record) hooks.exportRecord(record);
  }

  async function removeOne(meta: SaveMeta, what = 'zapis') {
    const ok = await hooks.confirm(s.library.confirmRemove(meta.name), what === 'zapis'
      ? s.library.saveGoneNote
      : s.library.stampGoneNote, s.library.remove);
    if (!ok) return;
    const store = hooks.store();
    const record = await full(meta);
    if (!store || !record) return;
    await store.remove(meta.id);
    await refresh();
    toast(s.library.removed(meta.name), {
      action: { label: s.library.undo, run: () => void store.put(record).then(refresh) },
      timeout: 9000,
    });
  }

  async function saveNow() {
    alert.hidden = true;
    try {
      const meta = await hooks.saveCurrent();
      renaming = meta.id;
      await refresh();
    } catch (error) {
      showAlert(isQuotaError(error) ? s.library.quota : s.library.saveFailed((error as Error).message));
    }
  }

  for (const b of dialog.querySelectorAll<HTMLButtonElement>('[data-lib=save]')) b.onclick = () => void saveNow();
  for (const b of dialog.querySelectorAll<HTMLButtonElement>('[data-lib=save-instance]')) b.onclick = () => void saveInstanceNow();
  for (const b of dialog.querySelectorAll<HTMLButtonElement>('[data-lib=import]')) b.onclick = () => files.click();
  for (const b of dialog.querySelectorAll<HTMLButtonElement>('[data-lib=close]')) b.onclick = () => dialog.close();
  files.onchange = async () => {
    const file = files.files?.[0];
    files.value = '';
    if (!file) return;
    try {
      await hooks.importFile(file);
      dialog.close();
    } catch (error) {
      showAlert(s.library.fileFailed(file.name, describeLoadError(error)));
    }
  };
  for (const t of tabs) t.onclick = () => { tab = t.dataset.libTab as LibraryTab; render(); };
  search.oninput = render;
  sort.onchange = render;
  dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => { renaming = ''; });

  return {
    async open(which: LibraryTab = 'saves') {
      tab = which;
      alert.hidden = true;
      search.value = '';
      dialog.showModal();
      await refresh();
      (list.querySelector<HTMLButtonElement>('.lib-open') ?? $<HTMLButtonElement>('[data-lib=save]')).focus();
    },
    // Czytane przez główny moduł w chwili błędu — getter, nie zamrożony tekst.
    get quota() { return s.library.quota; },
  };
}
