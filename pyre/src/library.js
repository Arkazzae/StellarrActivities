// "Biblioteka": named chambers saved in this browser, with rename, export,
// delete (undoable from the notice) and open. The chamber logic (packing,
// thumbnails, loading) stays in main.ts behind the hooks.
import { arrange, isQuotaError, metaLine, sizeText,                                                                } from './saves.js';
import { describeLoadError } from './scene-picker.js';
import { icon } from './icons.js';
import { toast } from './toast.js';
import { s } from './i18n.js';

                               
                            
                                                          
                                   
                                                         
                                          
                                             
                                         
                                        
                                                                         
                   
                                   
                                              
 
                                            

export function initLibrary(dialog                   , hooks              ) {
  const $ =                        (selector        ) => dialog.querySelector   (selector) ;
  const list = $                ('.lib-list');
  const stampsBox = $                ('.lib-stamps');
  const tabs = [...dialog.querySelectorAll                   ('[data-lib-tab]')];
  let tab             = 'saves';
  let stamps             = [];
  const empty = $                ('.lib-empty');
  const alert = $                ('.lib-alert');
  const storeNote = $                 ('.lib-store');
  const search = $                  ('.lib-search input');
  const sort = $                   ('.lib-sort');
  const files = document.createElement('input');
  files.type = 'file';
  files.accept = '.osyp';
  files.hidden = true;
  dialog.append(files);
  const urls           = [];
  let records             = [];
  let renaming = '';

  function showAlert(text        ) {
    alert.textContent = text;
    alert.hidden = false;
  }

  async function refresh() {
    const store = hooks.store();
    if (!store) return;
    records = await store.list('save');
    stamps = await store.list('stamp');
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
      t.querySelector('.mono') .textContent = String(t.dataset.libTab === 'saves' ? records.length : stamps.length);
    }
    dialog.classList.toggle('stamps-tab', tab === 'stamps');
    if (tab === 'stamps') {
      renderStamps();
      list.hidden = empty.hidden = true;
      return;
    }
    stampsBox.hidden = true;
    const shown = arrange(records, search.value, sort.value             );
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

  function row(meta          ) {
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
      const finish = async (commit         ) => {
        if (finished) return;
        finished = true;
        renaming = '';
        const name = input.value.trim();
        if (commit && name && name !== meta.name) await hooks.store()?.rename(meta.id, name);
        await refresh();
        list.querySelector                   (`[data-id="${meta.id}"] .lib-open`)?.focus();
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
    const button = (cls        , label        , iconName        , run            , hint = '') => {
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
    item.ondblclick = e => { if (!(e.target               ).closest('button, input')) void openOne(meta); };
    // On the phone a tap on the row opens it (the Otwórz button is folded away).
    item.onclick = e => {
      if (hooks.phone() && !(e.target               ).closest('button, input, .lib-actions')) void openOne(meta);
    };
    item.onkeydown = e => { if (e.key === 'F2') { e.preventDefault(); startRename(meta.id); } };
    return item;
  }

  function renderStamps() {
    stampsBox.hidden = false;
    const grid = stampsBox.querySelector('.lib-grid') ;
    const shown = arrange(stamps, search.value, sort.value             );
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
    stampsBox.querySelector             ('.lib-stamps-empty') .hidden = stamps.length > 0;
  }

  function startRename(id        ) {
    renaming = id;
    render();
  }

  async function full(meta          ) {
    const record = await hooks.store()?.get(meta.id);
    if (!record) {
      showAlert(s.library.gone(meta.name));
      await refresh();
    }
    return record;
  }

  async function openOne(meta          ) {
    const record = await full(meta);
    if (!record) return;
    try {
      await hooks.open(record);
      dialog.close();
    } catch (error) {
      showAlert(s.library.openSaveFailed(meta.name, describeLoadError(error)));
    }
  }

  async function exportOne(meta          ) {
    const record = await full(meta);
    if (record) hooks.exportRecord(record);
  }

  async function removeOne(meta          , what = 'zapis') {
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
      showAlert(isQuotaError(error) ? s.library.quota : s.library.saveFailed((error         ).message));
    }
  }

  for (const b of dialog.querySelectorAll                   ('[data-lib=save]')) b.onclick = () => void saveNow();
  for (const b of dialog.querySelectorAll                   ('[data-lib=import]')) b.onclick = () => files.click();
  for (const b of dialog.querySelectorAll                   ('[data-lib=close]')) b.onclick = () => dialog.close();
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
  for (const t of tabs) t.onclick = () => { tab = t.dataset.libTab              ; render(); };
  search.oninput = render;
  sort.onchange = render;
  dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => { renaming = ''; });

  return {
    async open(which             = 'saves') {
      tab = which;
      alert.hidden = true;
      search.value = '';
      dialog.showModal();
      await refresh();
      (list.querySelector                   ('.lib-open') ?? $                   ('[data-lib=save]')).focus();
    },
    // Czytane przez główny moduł w chwili błędu — getter, nie zamrożony tekst.
    get quota() { return s.library.quota; },
  };
}
