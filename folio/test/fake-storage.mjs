/**
 * In-memory stand-in for one scope of `session.storage` with the SDK's record
 * semantics: compare-and-set by revision (`conflict`), revisions that never
 * repeat, key-ordered pages, and `watch` notices for writes from other
 * clients (never the writer), starting with `{ missed: true }`.
 */
const storageError = (code) => Object.assign(new Error(code), { name: "StorageError", code });
const clone = (value) => (value === undefined ? undefined : structuredClone(value));
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

export const createServer = ({ latency = 0, valueLimit = 64 * 1024 } = {}) => {
  const rows = new Map();
  let revision = 0;
  const clients = new Set();
  const delay = () => (latency ? new Promise((resolve) => setTimeout(resolve, latency)) : tick());

  const notify = (from, notice) => {
    for (const client of clients) if (client !== from) client.hear(notice);
  };

  const server = {
    rows,
    calls: 0,
    client(author = "someone") {
      const watchers = new Set();
      let files = 0;
      const client = {
        hear(notice) {
          for (const watcher of watchers) if (notice.key.startsWith(watcher.prefix)) setTimeout(() => watcher.listener({ ...notice }), 0);
        },
        records: {
          async get(key) {
            server.calls += 1;
            await delay();
            const row = rows.get(key);
            return row ? { key, ...clone(row) } : null;
          },
          async set(key, value, { expected } = {}) {
            server.calls += 1;
            if (typeof value === "function") throw new TypeError("The fake takes values only.");
            await delay();
            if (JSON.stringify(value).length > valueLimit) throw storageError("tooLarge");
            const row = rows.get(key);
            if (expected !== undefined && (row?.revision ?? 0) !== expected) throw storageError("conflict");
            revision += 1;
            rows.set(key, { value: clone(value), revision, author, updatedAt: Date.now() });
            notify(client, { key, revision, deleted: false, author, updatedAt: Date.now() });
            return revision;
          },
          async delete(key) {
            server.calls += 1;
            await delay();
            const row = rows.get(key);
            if (!row) return;
            rows.delete(key);
            notify(client, { key, revision: row.revision, deleted: true, author, updatedAt: Date.now() });
          },
          async list({ prefix = "", after = null, limit = 50 } = {}) {
            server.calls += 1;
            await delay();
            const keys = [...rows.keys()].filter((key) => key.startsWith(prefix) && (after === null || key > after)).sort();
            const items = keys.slice(0, limit).map((key) => ({ key, ...clone(rows.get(key)), bytes: JSON.stringify(rows.get(key).value).length }));
            return { items, next: keys.length > limit ? items[items.length - 1].key : null };
          },
          watch(listener, { prefix = "" } = {}) {
            const watcher = { listener, prefix };
            watchers.add(watcher);
            setTimeout(() => listener({ missed: true }), 0);
            return () => watchers.delete(watcher);
          },
        },
        files: {
          async put(blob, { name } = {}) {
            files += 1;
            return { id: "f" + files, name: name ?? "file", type: blob.type || "application/octet-stream", size: blob.size, author, createdAt: Date.now() };
          },
          async delete() {},
        },
      };
      clients.add(client);
      return client;
    },
  };
  return server;
};

/** Waits until `check()` is true or fails after `ms`. */
export const until = async (check, ms = 2000) => {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error("Timed out waiting.");
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
};
