/*
 * The person's own settings in `session.progress` (private, 64 KiB): the
 * page they had open and which branches of the tree they unfolded.
 */
export class Prefs {
  constructor(progress) {
    this.progress = progress;
    this.data = {};
    this.revision = 0;
    this.timer = null;
  }

  async load() {
    try {
      const { revision, data } = await this.progress.load();
      this.revision = revision;
      this.data = data && typeof data === "object" ? data : {};
    } catch {
      this.data = {};
    }
  }

  get() {
    return this.data;
  }

  set(patch) {
    this.data = { ...this.data, ...patch };
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.save(), 1500);
  }

  async save() {
    clearTimeout(this.timer);
    this.timer = null;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        this.revision = await this.progress.save(this.data, this.revision);
        return;
      } catch {
        try {
          this.revision = (await this.progress.load()).revision;
        } catch {
          return;
        }
      }
    }
  }
}
