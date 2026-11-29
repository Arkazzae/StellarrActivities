// The save library behind one interface. IndexedDB keeps it in this browser;
// where an activity frame has no storage at all (a Stellarr instance without a
// dedicated activity domain runs Pyre in an opaque-origin sandbox) the store
// falls back to memory and says so, so the UI can steer people to .osyp files.
// Nothing touches IndexedDB at import time; Node tests use the memory store.
import { s } from './i18n.js';

                                                     

                           
             
                 
               
                  
                  
                                                              
                         
                
                 
                                             
                  
                                
                
                                                                        
                 
                          
                  
                                                                                
                  
                                                                            
                      
 

                                              
                                                                
                   
 

                            
                                                                          
                            
                                            
                                                   
                                         
                                                  
                                    
 

/** The single autosave slot. */
export const AUTOSAVE_ID = 'autosave';

const stripData = ({ data: _, ...meta }            )           => meta;

export class MemorySaveStore                      {
           durable = false;
                   records = new Map                    ();
  async list(kind          ) {
    return [...this.records.values()].filter(r => r.kind === kind).map(stripData);
  }
  async get(id        ) {
    const record = this.records.get(id);
    return record && { ...record };
  }
  async put(record            ) {
    this.records.set(record.id, { ...record });
  }
  async rename(id        , name        ) {
    const record = this.records.get(id);
    if (record) this.records.set(id, { ...record, name, updated: Date.now() });
  }
  async remove(id        ) {
    this.records.delete(id);
  }
}

// Metadata and snapshot bytes live in two object stores, so listing the
// library never reads hundreds of kilobytes per record.
const DB = 'osyp'; // name from before the rename — keeps existing libraries open
const META = 'meta';
const DATA = 'data';

const request =    (r               ) => new Promise   ((resolve, reject) => {
  r.onsuccess = () => resolve(r.result);
  r.onerror = () => reject(r.error);
});
const done = (tx                ) => new Promise      ((resolve, reject) => {
  tx.oncomplete = () => resolve();
  tx.onerror = () => reject(tx.error);
  tx.onabort = () => reject(tx.error ?? new DOMException('Transaction aborted', 'AbortError'));
});

export class IdbSaveStore                      {
           durable = true;
                   db             ;
  constructor(db             ) {
    this.db = db;
  }
  static async open() {
    const opening = indexedDB.open(DB, 1);
    opening.onupgradeneeded = () => {
      const db = opening.result;
      if (!db.objectStoreNames.contains(META)) db.createObjectStore(META, { keyPath: 'id' }).createIndex('kind', 'kind');
      if (!db.objectStoreNames.contains(DATA)) db.createObjectStore(DATA);
    };
    return new IdbSaveStore(await request(opening));
  }
  async list(kind          ) {
    const tx = this.db.transaction(META, 'readonly');
    return request(tx.objectStore(META).index('kind').getAll(kind))                       ;
  }
  async get(id        ) {
    const tx = this.db.transaction([META, DATA], 'readonly');
    const [meta, data] = await Promise.all([
      request(tx.objectStore(META).get(id))                                 ,
      request(tx.objectStore(DATA).get(id))                                   ,
    ]);
    return meta && data ? { ...meta, data } : undefined;
  }
  async put(record            ) {
    const tx = this.db.transaction([META, DATA], 'readwrite');
    tx.objectStore(META).put(stripData(record));
    tx.objectStore(DATA).put(record.data, record.id);
    await done(tx);
  }
  async rename(id        , name        ) {
    const tx = this.db.transaction(META, 'readwrite');
    const store = tx.objectStore(META);
    const meta = await request(store.get(id))                        ;
    if (meta) store.put({ ...meta, name, updated: Date.now() });
    await done(tx);
  }
  async remove(id        ) {
    const tx = this.db.transaction([META, DATA], 'readwrite');
    tx.objectStore(META).delete(id);
    tx.objectStore(DATA).delete(id);
    await done(tx);
  }
}

/** IndexedDB when this frame may use it, otherwise memory for this page only. */
export async function openSaveStore()                     {
  try {
    if (typeof indexedDB === 'undefined') return new MemorySaveStore();
    return await IdbSaveStore.open();
  } catch {
    // An opaque-origin sandbox throws SecurityError on the first touch.
    return new MemorySaveStore();
  }
}

/** A quota error in the shape browsers report it. */
export const isQuotaError = (error         ) =>
  error instanceof DOMException && (error.name === 'QuotaExceededError' || error.code === 22);

export function newId() {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return [...bytes].map(b => b.toString(16).padStart(2, '0')).join('');
}

// ---- Words for the library ---------------------------------------------------

const two = (n        ) => String(n).padStart(2, '0');
const monthShort = new Intl.DateTimeFormat('pl-PL', { day: 'numeric', month: 'short' });
const monthYear = new Intl.DateTimeFormat('pl-PL', { day: 'numeric', month: 'short', year: 'numeric' });

/** "dziś, 17:42", "wczoraj, 9:05", "24 lis", "3 mar 2025". */
export function whenSaved(time        , now = Date.now()) {
  const date = new Date(time), today = new Date(now);
  const day = (d      ) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((day(today) - day(date)) / 86_400_000);
  const clock = `${date.getHours()}:${two(date.getMinutes())}`;
  if (days === 0) return s.saves.today + clock;
  if (days === 1) return s.saves.yesterday + clock;
  return (date.getFullYear() === today.getFullYear() ? monthShort : monthYear).format(date).replace('.', '');
}

/** "3 min temu", "przed chwilą", "2 godz. temu". */
export function sinceSaved(time        , now = Date.now()) {
  const minutes = Math.floor((now - time) / 60_000);
  if (minutes < 1) return s.saves.justNow;
  if (minutes < 60) return s.saves.minutesAgo(minutes);
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return s.saves.hoursAgo(hours);
  return whenSaved(time, now);
}

const kilo = new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 1 });
export function sizeText(bytes        ) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${kilo.format(bytes / 1024 / 1024)} MB`;
}

const rules = new Intl.PluralRules('pl-PL');
// Katalog zna tylko przedziały 1 / 2–4 / reszta, a polszczyzna każe 22 liczyć
// jak "2–4" — formę liczby wyznacza reguła Intl, katalog tylko podaje słowo.
export function peopleText(n        ) {
  const form = rules.select(n);
  return `${n} ${s.saves.person(form === 'one' ? 1 : form === 'few' ? 3 : 5)}`;
}

/** "Solo · Przekrój geologiczny · dziś, 17:42 · 38 KB" */
export function metaLine(meta          , now = Date.now()) {
  const mode = meta.mode === 'shared' ? `${s.saves.shared} · ${peopleText(meta.players)}` : s.saves.solo;
  return [mode, meta.origin, whenSaved(meta.updated, now), sizeText(meta.bytes)].filter(Boolean).join(' · ');
}

                                                    
const collator = new Intl.Collator('pl-PL', { sensitivity: 'base' });
const plain = (text        ) => text.normalize('NFD').replace(/\p{M}/gu, '').replace(/ł/g, 'l').replace(/Ł/g, 'L').toLowerCase();

/** Filter by name or origin (accents ignored) and sort. */
export function arrange(list            , query        , order           ) {
  const q = plain(query.trim());
  const found = q ? list.filter(m => plain(m.name).includes(q) || plain(m.origin).includes(q)) : list.slice();
  return found.sort((a, b) =>
    order === 'name' ? collator.compare(a.name, b.name) :
    order === 'size' ? b.bytes - a.bytes :
    b.updated - a.updated);
}
