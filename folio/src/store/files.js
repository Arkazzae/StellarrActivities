/*
 * Blob URLs of stored files, shared by everything that shows them in one
 * scope. `use(id)` resolves a URL and counts the user; `drop(id)` lets go,
 * and the URL is freed when nobody holds it.
 */
export class FileUrls {
  constructor(files) {
    this.files = files;
    this.entries = new Map();
  }

  use(id) {
    let entry = this.entries.get(id);
    if (!entry) {
      entry = { count: 0, promise: this.files.url(id), release: null };
      entry.promise.then((value) => {
        entry.release = value.release;
        if (entry.count <= 0) this.free(id, entry);
      }, () => this.entries.delete(id));
      this.entries.set(id, entry);
    }
    entry.count += 1;
    return entry.promise.then((value) => value.url);
  }

  drop(id) {
    const entry = this.entries.get(id);
    if (!entry) return;
    entry.count -= 1;
    if (entry.count <= 0 && entry.release) this.free(id, entry);
  }

  free(id, entry) {
    // Keep a URL a little while in case the same file shows again at once.
    setTimeout(() => {
      if (entry.count > 0 || this.entries.get(id) !== entry) return;
      entry.release?.();
      this.entries.delete(id);
    }, 5000);
  }

  clear() {
    for (const entry of this.entries.values()) entry.release?.();
    this.entries.clear();
  }
}
