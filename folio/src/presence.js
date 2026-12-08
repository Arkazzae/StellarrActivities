/*
 * Who is where, told with `send` (best-effort, latest only). Only pages of
 * the channel are named: a private page is "elsewhere" to everybody else.
 */
const BEAT = 15_000;
const STALE = 40_000;

export class Presence {
  constructor(session, onChange) {
    this.session = session;
    this.onChange = onChange;
    this.me = session.context.me.id;
    this.here = { page: null, block: null };
    this.others = new Map();
    this.people = new Map();
    this.stops = [];
    this.stops.push(session.on("here", (data, { from }) => {
      if (from === this.me || !data || typeof data !== "object") return;
      const page = typeof data.page === "string" ? data.page.slice(0, 40) : null;
      const block = typeof data.block === "string" ? data.block.slice(0, 40) : null;
      this.others.set(from, { page, block, at: Date.now() });
      this.onChange();
    }));
    this.stops.push(session.on("hello", (data, { from }) => {
      if (from !== this.me) this.send();
    }));
    this.stops.push(session.participants.subscribe((list) => {
      this.people = new Map(list.map((person) => [person.id, person]));
      for (const id of this.others.keys()) if (!this.people.get(id)?.connected) this.others.delete(id);
      this.onChange();
    }));
    this.timer = setInterval(() => {
      this.send();
      const now = Date.now();
      let changed = false;
      for (const [id, entry] of this.others) if (now - entry.at > STALE) {
        this.others.delete(id);
        changed = true;
      }
      if (changed) this.onChange();
    }, BEAT);
    session.send("hello", {});
  }

  /** Tells the room where this person is now (a private page counts as nowhere). */
  set(page, block) {
    if (this.here.page === page && this.here.block === block) return;
    this.here = { page, block };
    this.send();
  }

  send() {
    try {
      this.session.send("here", this.here, { latest: true });
    } catch {
      // Best effort: the room may be reconnecting.
    }
  }

  /** People (not me) on a page, with the block they are in. */
  on(page) {
    const out = [];
    for (const [id, entry] of this.others) {
      const person = this.people.get(id);
      if (person?.connected && entry.page === page) out.push({ person, block: entry.block });
    }
    return out;
  }

  /** Pages others have open, with who. */
  pages() {
    const map = new Map();
    for (const [id, entry] of this.others) {
      const person = this.people.get(id);
      if (!person?.connected || !entry.page) continue;
      if (!map.has(entry.page)) map.set(entry.page, []);
      map.get(entry.page).push(person);
    }
    return map;
  }

  stop() {
    clearInterval(this.timer);
    for (const stop of this.stops) stop();
  }
}
