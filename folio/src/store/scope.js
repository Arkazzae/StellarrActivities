import { cleanBody, emptyBody, filesOf } from "../model/blocks.js";
import { between, newId } from "../model/ids.js";
import { mergeBody, mergeMeta } from "../model/merge.js";
import { SyncedRecord } from "./record.js";

/*
 * One place pages live: the voice channel ("channel") or the person's own
 * storage ("mine"). Each page is two records:
 *   m:<id>  meta  { v, title, icon, parent, order, trashed, created }
 *   b:<id>  body  { v, blocks }
 * so the sidebar lists metas without reading any body.
 */
export const META = "m:";
export const BODY = "b:";
export const MAX_TITLE = 300;

export const cleanMeta = (value) => ({
  v: 1,
  title: typeof value?.title === "string" ? value.title.slice(0, MAX_TITLE) : "",
  icon: typeof value?.icon === "string" ? value.icon.slice(0, 40) : "",
  parent: typeof value?.parent === "string" ? value.parent : null,
  order: typeof value?.order === "string" && value.order ? value.order : "i",
  trashed: Number.isFinite(value?.trashed) ? value.trashed : 0,
  created: Number.isFinite(value?.created) ? value.created : 0,
  ...(value?.wide === true ? { wide: true } : {}),
});

const emptyMeta = () => cleanMeta({});

export class Scope {
  /**
   * @param name     "channel" | "mine"
   * @param storage  { records, files } of the SDK
   * @param options  { watch: boolean, onChange(kind, detail), send?(key, revision) }
   */
  constructor(name, storage, { watch = false, onChange = () => undefined, announce = null, delay } = {}) {
    this.name = name;
    this.storage = storage;
    this.records = storage.records;
    this.files = storage.files;
    this.canWatch = watch;
    this.onChange = onChange;
    this.announce = announce;
    this.delay = delay;
    this.metas = new Map();
    this.bodies = new Map();
    this.loaded = false;
    this.stopWatch = null;
    this.reloading = null;
  }

  metaRecord(id) {
    let record = this.metas.get(id);
    if (!record) {
      record = new SyncedRecord(this.records, META + id, {
        merge: mergeMeta,
        clean: cleanMeta,
        empty: emptyMeta,
        delay: this.delay,
        onEvent: (kind, which) => this.event("meta", id, kind, which),
      });
      this.metas.set(id, record);
    }
    return record;
  }

  bodyRecord(id) {
    let record = this.bodies.get(id);
    if (!record) {
      record = new SyncedRecord(this.records, BODY + id, {
        merge: mergeBody,
        clean: cleanBody,
        empty: () => ({ v: 1, blocks: [] }),
        delay: this.delay,
        onEvent: (kind, which) => this.event("body", id, kind, which),
      });
      this.bodies.set(id, record);
    }
    return record;
  }

  event(what, id, kind, record) {
    if (kind === "saved" && !this.canWatch && this.announce) this.announce(record.key, record.revision);
    if (what === "meta" && kind === "deleted") this.metas.delete(id);
    this.onChange(what, { scope: this, id, kind, record });
  }

  /** Starts listening, then reads every meta once the room watches (or at once without watch). */
  async start() {
    if (this.canWatch) {
      let first = true;
      const ready = new Promise((resolve) => {
        try {
          this.stopWatch = this.records.watch((change) => {
            if (change.missed) {
              const load = this.reload();
              if (first) {
                first = false;
                resolve(load);
              }
              return;
            }
            void this.heard(change);
          });
        } catch {
          this.canWatch = false;
          resolve(this.reload());
        }
        // A room that never says it watches: read anyway.
        setTimeout(() => {
          if (first) {
            first = false;
            resolve(this.reload());
          }
        }, 3000);
      });
      await ready;
    } else {
      await this.reload();
    }
  }

  /** Reads every meta; pages gone from the server go from the list. */
  reload() {
    if (this.reloading) return this.reloading;
    this.reloading = (async () => {
      const seen = new Set();
      let after = null;
      do {
        const page = await this.records.list({ prefix: META, after, limit: 100 });
        for (const item of page.items) {
          const id = item.key.slice(META.length);
          seen.add(id);
          this.metaRecord(id).accept(item);
        }
        after = page.next;
      } while (after);
      for (const [id, record] of this.metas) {
        if (!seen.has(id) && record.revision > 0) record.markDeleted();
      }
      for (const record of this.bodies.values()) void record.heard({ missed: true });
      this.loaded = true;
      this.onChange("tree", { scope: this });
    })().finally(() => {
      this.reloading = null;
    });
    return this.reloading;
  }

  /** A notice of somebody else's write. */
  async heard(change) {
    if (change.key.startsWith(META)) {
      const id = change.key.slice(META.length);
      const record = this.metas.get(id) ?? (change.deleted ? null : this.metaRecord(id));
      if (!record) return;
      await record.heard(change);
      this.onChange("tree", { scope: this });
    } else if (change.key.startsWith(BODY)) {
      await this.bodies.get(change.key.slice(BODY.length))?.heard(change);
    }
  }

  /** Pages as the sidebar shows them: { id, meta, revision, author, updatedAt }. */
  pages() {
    const out = [];
    for (const [id, record] of this.metas) {
      if (record.deleted || record.local === null) continue;
      out.push({ id, meta: record.local, revision: record.revision, author: record.author, updatedAt: record.updatedAt });
    }
    return out;
  }

  meta(id) {
    const record = this.metas.get(id);
    return record && !record.deleted ? record.local : null;
  }

  children(parent) {
    return this.pages().filter((page) => page.meta.parent === parent && !page.meta.trashed)
      .sort((x, y) => (x.meta.order < y.meta.order ? -1 : x.meta.order > y.meta.order ? 1 : x.id < y.id ? -1 : 1));
  }

  /** Whether a page or one of its ancestors is in the bin. */
  inTrash(id) {
    const seen = new Set();
    for (let at = this.meta(id); at && !seen.has(at); at = at.parent ? this.meta(at.parent) : null) {
      seen.add(at);
      if (at.trashed) return true;
    }
    return false;
  }

  /** Every page under `id`, deepest last. */
  descendants(id) {
    const out = [];
    const walk = (parent) => {
      for (const page of this.pages()) {
        if (page.meta.parent === parent && !out.includes(page.id) && page.id !== id) {
          out.push(page.id);
          walk(page.id);
        }
      }
    };
    walk(id);
    return out;
  }

  /** Makes a page; resolves its id once both records are on the server. */
  async create({ title = "", parent = null, after = null, blocks = null, icon = "" } = {}) {
    const id = newId();
    const siblings = this.children(parent);
    let order;
    if (after === "start") order = between(null, siblings[0]?.meta.order ?? null);
    else {
      const at = after ? siblings.findIndex((page) => page.id === after) : siblings.length - 1;
      order = between(siblings[at]?.meta.order ?? null, siblings[at + 1]?.meta.order ?? null);
    }
    const meta = cleanMeta({ title, icon, parent, order, created: Date.now() });
    const metaRecord = this.metaRecord(id);
    metaRecord.edit(() => meta);
    const body = this.bodyRecord(id);
    body.edit(() => (blocks ? cleanBody({ blocks }) : emptyBody()));
    this.onChange("tree", { scope: this });
    await Promise.all([metaRecord.flush(), body.flush()]);
    if (metaRecord.error || body.error) {
      const error = new Error("Could not create the page.");
      error.code = metaRecord.error ?? body.error;
      throw error;
    }
    return id;
  }

  editMeta(id, change) {
    const record = this.metas.get(id);
    if (!record || record.deleted) return;
    record.edit((meta) => cleanMeta(change({ ...meta })));
    this.onChange("tree", { scope: this });
  }

  /** Moves a page under `parent`, before the sibling `before` (null: last). */
  move(id, parent, before = null) {
    if (id === parent || (parent && this.descendants(id).includes(parent))) return false;
    const siblings = this.children(parent).filter((page) => page.id !== id);
    const at = before ? siblings.findIndex((page) => page.id === before) : siblings.length;
    const low = siblings[at - 1]?.meta.order ?? null;
    const high = at >= 0 ? siblings[at]?.meta.order ?? null : null;
    let order;
    try {
      order = between(low, high);
    } catch {
      order = between(low, null);
    }
    this.editMeta(id, (meta) => ({ ...meta, parent, order }));
    return true;
  }

  trash(id) {
    this.editMeta(id, (meta) => ({ ...meta, trashed: Date.now() }));
  }

  restore(id) {
    this.editMeta(id, (meta) => {
      const parent = meta.parent && this.meta(meta.parent) && !this.inTrash(meta.parent) ? meta.parent : null;
      return { ...meta, trashed: 0, parent };
    });
  }

  /**
   * Deletes a page and everything under it for good. Files stay: another
   * page may show them (a duplicate does); `unusedFiles` finds those nothing
   * shows any more.
   */
  async destroy(id) {
    const ids = [id, ...this.descendants(id)].reverse();
    for (const page of ids) {
      const body = this.bodyRecord(page);
      await body.remove().catch(() => undefined);
      body.dispose();
      this.bodies.delete(page);
      const meta = this.metas.get(page);
      if (meta) {
        await meta.remove().catch(() => undefined);
        meta.dispose();
        this.metas.delete(page);
      }
    }
    this.onChange("tree", { scope: this });
  }

  /** Every page body of the scope: [{ id, body }], read in pages of the list. */
  async allBodies() {
    const out = [];
    let after = null;
    do {
      const page = await this.records.list({ prefix: BODY, after, limit: 100 });
      for (const item of page.items) out.push({ id: item.key.slice(BODY.length), body: cleanBody(item.value), revision: item.revision });
      after = page.next;
    } while (after);
    return out;
  }

  /** Files this person sent to the scope that no page shows, older than an hour. */
  async unusedFiles(me) {
    const used = new Set();
    for (const { body } of await this.allBodies()) for (const file of filesOf(body)) used.add(file);
    for (const record of this.bodies.values()) for (const file of filesOf(record.local)) used.add(file);
    const out = [];
    let after = null;
    const hourAgo = Date.now() - 3_600_000;
    do {
      const page = await this.files.list({ after, limit: 100 });
      for (const file of page.items) if (!used.has(file.id) && file.author === me && file.createdAt < hourAgo) out.push(file);
      after = page.next;
    } while (after);
    return out;
  }

  /** Opens a page body: the record, read from the server if need be. */
  async open(id) {
    const record = this.bodyRecord(id);
    if (record.local === null && !record.deleted) await record.load();
    if (record.local === null && !record.deleted) record.local = record.base = cleanBody(null);
    return record;
  }

  /** Lets go of bodies nobody shows, keeping the ones with unsaved edits. */
  forget(keep) {
    for (const [id, record] of this.bodies) {
      if (keep.has(id) || record.dirty || record.saving) continue;
      record.dispose();
      this.bodies.delete(id);
    }
  }

  async flush() {
    await Promise.all([...this.metas.values(), ...this.bodies.values()].map((record) => (record.dirty ? record.flush() : null)));
  }

  stop() {
    this.stopWatch?.();
    for (const record of [...this.metas.values(), ...this.bodies.values()]) record.dispose();
  }
}
