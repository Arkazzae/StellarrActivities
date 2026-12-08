import { equal } from "../model/merge.js";

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * One record kept in step with the server.
 *
 * `base` is the value at `revision` as the server last told us; `local` is
 * base with this client's edits. A save writes local with `expected:
 * revision`; on a conflict it reads the server's value, merges, and writes
 * again. Notices from `records.watch` bring other people's writes in the
 * same way. Saves and reads of one record run one after another.
 *
 * Events (through `onEvent(kind, record)`):
 *   local    local changed by something other than this client's own edit
 *            (a merge of someone else's write): redraw
 *   saved    the server has what was edited
 *   pending  there are unsaved edits
 *   deleted  the record is gone from the server
 *   error    a save failed: `record.error` names the code
 */
export class SyncedRecord {
  constructor(records, key, { merge, clean = (value) => value, empty, onEvent = () => undefined, delay = 500, maxDelay = 2000 } = {}) {
    this.records = records;
    this.key = key;
    this.merge = merge;
    this.clean = clean;
    this.empty = empty;
    this.onEvent = onEvent;
    this.delay = delay;
    this.maxDelay = maxDelay;
    this.base = null;
    this.local = null;
    this.revision = 0;
    this.author = null;
    this.updatedAt = 0;
    this.deleted = false;
    this.error = null;
    this.saving = false;
    this.queue = Promise.resolve();
    this.timer = null;
    this.firstEdit = 0;
  }

  /** Takes a value read some other way (a list) as the server's. */
  accept(record) {
    if (!record || record.revision <= this.revision) return false;
    const theirs = this.clean(record.value);
    const before = this.local;
    this.local = this.local === null || equal(this.local, this.base) ? theirs : this.merge(this.base ?? this.emptyValue(), this.local, theirs);
    this.base = theirs;
    this.revision = record.revision;
    this.author = record.author ?? null;
    this.updatedAt = record.updatedAt ?? 0;
    this.deleted = false;
    if (!equal(before, this.local)) this.onEvent("local", this);
    return true;
  }

  emptyValue() {
    return typeof this.empty === "function" ? this.empty() : this.empty ?? null;
  }

  get dirty() {
    return !this.deleted && this.local !== null && !equal(this.local, this.base);
  }

  run(task) {
    const next = this.queue.then(task, task);
    this.queue = next.catch(() => undefined);
    return next;
  }

  /** Reads the record from the server. */
  load() {
    return this.run(async () => {
      const record = await this.records.get(this.key);
      if (record) this.accept(record);
      else if (this.revision > 0) this.markDeleted();
      return this.local;
    });
  }

  /** Changes local and saves soon. `change(value) → value`. */
  edit(change) {
    if (this.deleted) return;
    const next = change(this.local);
    if (next === undefined || equal(next, this.local)) return;
    this.local = next;
    this.error = null;
    this.schedule();
    this.onEvent("pending", this);
  }

  schedule() {
    const now = Date.now();
    if (!this.firstEdit) this.firstEdit = now;
    clearTimeout(this.timer);
    const due = Math.min(this.delay, Math.max(0, this.firstEdit + this.maxDelay - now));
    this.timer = setTimeout(() => void this.flush(), due);
  }

  /** Saves now; resolves once the server has what was edited before the call. */
  flush() {
    clearTimeout(this.timer);
    this.timer = null;
    this.firstEdit = 0;
    return this.run(() => this.save());
  }

  async save() {
    if (!this.dirty) return;
    const sent = this.local;
    let expected = this.revision;
    let value = sent;
    this.saving = true;
    try {
      for (let attempt = 0; attempt < 12; attempt += 1) {
        try {
          const revision = await this.records.set(this.key, value, { expected });
          const edited = !equal(this.local, sent);
          this.local = edited ? this.merge(sent, this.local, value) : value;
          this.base = value;
          this.revision = revision;
          this.updatedAt = Date.now();
          this.error = null;
          this.saving = false;
          if (value !== sent) this.onEvent("local", this);
          this.onEvent(edited ? "pending" : "saved", this);
          if (edited) this.schedule();
          return;
        } catch (error) {
          const code = error?.code;
          if (code === "conflict") {
            const current = await this.records.get(this.key);
            if (!current) {
              if (expected > 0 || this.revision > 0) {
                this.markDeleted();
                return;
              }
              expected = 0;
              value = sent;
              continue;
            }
            expected = current.revision;
            value = this.merge(this.base ?? this.emptyValue(), sent, this.clean(current.value));
            this.author = current.author ?? null;
            continue;
          }
          if (code === "rateLimited" || code === "failed") {
            await wait(400 * (attempt + 1));
            continue;
          }
          this.error = code ?? "failed";
          this.saving = false;
          this.onEvent("error", this);
          return;
        }
      }
      this.error = "failed";
      this.saving = false;
      this.onEvent("error", this);
    } finally {
      this.saving = false;
    }
  }

  /** A notice from `records.watch`: someone else wrote or deleted it. */
  heard(notice) {
    if (notice && !notice.missed && notice.revision <= this.revision && !notice.deleted) return Promise.resolve(false);
    return this.run(async () => {
      const record = await this.records.get(this.key);
      if (!record) {
        if (this.revision > 0) this.markDeleted();
        return true;
      }
      return this.accept(record);
    });
  }

  markDeleted() {
    if (this.deleted) return;
    this.deleted = true;
    clearTimeout(this.timer);
    this.onEvent("deleted", this);
  }

  /** Deletes the record on the server. */
  remove() {
    clearTimeout(this.timer);
    return this.run(async () => {
      await this.records.delete(this.key);
      this.deleted = true;
      this.base = null;
    });
  }

  dispose() {
    clearTimeout(this.timer);
  }
}
