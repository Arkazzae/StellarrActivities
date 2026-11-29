// Lockstep for a shared chamber, with no DOM and no SDK: everything reaches
// the network through a small Transport, so Node tests can drive it with a
// lossy fake. The host orders every player's edits into numbered frames
// ("apply these commands, then step or not"); every peer applies the same
// frames to the same world. Messages are best effort, so a guest that sees a
// gap asks for the missing frames, and when they are gone (or it just joined,
// or its world hash disagrees, or the host changed) it takes a snapshot.

                                                                                       

                            
                               
                      
                                                                                
                                                                    
 

                        
                                                                
            
                                                   
           
            
                                                                               
             
 

                         
                                                  
                                           
               
                                                     
                              
                                                    
                                         
                                                           
                 
     
                                                                           
                                                                    
     
                    
 

export const HASH_EVERY = 40;
const RING = 400;           // frames the host can resend (10 s at 40 steps/s)
const CHUNK = 48 * 1024;    // below the 64 KiB message limit
const BATCH_BYTES = 40 * 1024;
const MAGIC = 0x324e534f;   // 'OSN2': chunks carry the simulation revision
const LEGACY_MAGIC = 0x504e534f; // 'OSNP', before revisions; never loaded
const HEADER = 24;
// The platform allows 96 messages a second per participant; lockstep keeps
// to about 70 so cursors and the rest still fit.
const SEND_RATE = 70 / 40;
const SEND_BURST = 8;

/** FNV-1a over a byte array, for world hashes. */
export function fnv1a(bytes            ) {
  let h = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) h = Math.imul(h ^ bytes[i], 0x01000193);
  return h >>> 0;
}

/**
 * Split a snapshot into chunks: 24-byte header (magic, id, index, count,
 * seq, simulation revision) + payload.
 */
export function chunkSnapshot(bytes            , id        , seq        , revision = 0)               {
  const count = Math.max(1, Math.ceil(bytes.length / CHUNK));
  const out               = [];
  for (let n = 0; n < count; n++) {
    const part = bytes.subarray(n * CHUNK, (n + 1) * CHUNK);
    const chunk = new Uint8Array(HEADER + part.length);
    const view = new DataView(chunk.buffer);
    view.setUint32(0, MAGIC, true);
    view.setUint32(4, id, true);
    view.setUint32(8, n, true);
    view.setUint32(12, count, true);
    view.setUint32(16, seq, true);
    view.setUint32(20, revision, true);
    chunk.set(part, HEADER);
    out.push(chunk);
  }
  return out;
}

/** A chunk, or null; `revision` is -1 for a chunk from a pre-revision host. */
export function readChunk(chunk            ) {
  if (chunk.length < 20) return null;
  const view = new DataView(chunk.buffer, chunk.byteOffset, chunk.byteLength);
  const magic = view.getUint32(0, true);
  if (magic === LEGACY_MAGIC) return { id: 0, index: 0, count: 0, seq: 0, revision: -1, payload: chunk.subarray(20) };
  if (magic !== MAGIC || chunk.length < HEADER) return null;
  return { id: view.getUint32(4, true), index: view.getUint32(8, true), count: view.getUint32(12, true), seq: view.getUint32(16, true),
    revision: view.getUint32(20, true), payload: chunk.subarray(HEADER) };
}

                                                                       

export class Lockstep {
  host = '';
  /** Next frame this peer will apply (the host: next frame it will create). */
  next = 0;
  paused = false;
  pausedBy = '';
  /** A guest waiting for a snapshot (joining, resyncing, new host). */
  waiting = true;
  /** Frames applied, for tests and the status line. */
  applied = 0;
  /** Called after every applied frame. */
  onFrame                         = () => {};
  /** Called when a snapshot replaced the world. */
  onSnapshot             = () => {};
  /**
   * Called once when the host runs other simulation rules (-1: a host from
   * before revisions); this guest will not load its chamber.
   */
  onMismatch                                 = () => {};
  /** The host's revision when it differs from this peer's, else null. */
  mismatch                = null;
                   transport           ;
                   engine        ;
  // Host side.
                   ring = new Map               ();
          inputs         = [];
          unsent          = [];
                   hashes = new Map                ();
  // Both sides: the outbox paces messages the platform refused for now.
                   outbox             = [];
  // Guest side.
                   pending = new Map               ();
          mine         = [];
          asked = -1;
          askedAt = -1e9;
          snapshotId = 1;
                   incoming = new Map                                                                      ();
          loading = false;
          queuedLoad                                            = null;
          newestLoad = -1;
          clock = 0;
          helloAt = -1e9;
          tokens = SEND_BURST;
          pauseDirty = false;

  constructor(transport           , engine        ) {
    this.transport = transport;
    this.engine = engine;
  }

  get isHost() {
    return this.host === this.transport.me;
  }

  /** The platform named a host. A new host re-anchors everyone with a snapshot. */
  setHost(id        ) {
    if (id === this.host) return;
    this.host = id;
    this.pending.clear();
    this.incoming.clear();
    this.queuedLoad = null;
    this.newestLoad = -1;
    this.mismatch = null;
    if (this.isHost) {
      this.waiting = false;
      this.ring.clear();
      this.unsent = [];
      void this.sendSnapshot();
    } else {
      this.waiting = true;
      this.hello();
    }
  }

  /** A command from this peer's UI. */
  submit(command      ) {
    if (this.isHost) this.inputs.push(command);
    else this.mine.push(command);
  }

  /** Ask (or, as host, set) the shared pause. */
  setPaused(paused         ) {
    if (this.isHost) this.changePause(paused, this.transport.me);
    else this.mine.push({ type: '$pause', paused });
  }

          changePause(paused         , by        ) {
    if (paused === this.paused && (!paused || by === this.pausedBy)) return;
    this.paused = paused;
    this.pausedBy = paused ? by : '';
    this.pauseDirty = true;
  }

  /** Host: everyone takes a snapshot of the world as it is now (scene, file). */
  async resyncAll() {
    if (this.isHost) await this.sendSnapshot();
  }

  /** A message from the platform. */
  receive(kind        , data                   , from        ) {
    if (kind === 'f' && from === this.host && !this.isHost) this.takeFrames(data                      );
    else if (kind === 'snap' && from === this.host && !this.isHost && data instanceof Uint8Array) this.takeChunk(data);
    else if (kind === 'in' && this.isHost && data && typeof data === 'object' && !(data instanceof Uint8Array)) {
      for (const command of (data                  ).c ?? []) this.inputs.push(command && typeof command === 'object' ? { ...(command          ), $from: from }         : command);
    } else if (kind === 'need' && this.isHost) this.resend(from, Number((data                     )?.from));
    else if (kind === 'hello' && this.isHost) void this.sendSnapshot(from);
    else if (kind === 'h' && this.isHost) {
      const { s, h } = data                            ;
      const mine = this.hashes.get(s);
      if (mine !== undefined && mine !== h) void this.sendSnapshot(from);
    }
  }

  /**
   * Advance by one simulation slot. The host creates a frame (stepping
   * unless paused, or carrying edits even while paused); a guest applies up
   * to `budget` frames it already holds. Call every 1/40 s of game time.
   */
  tick(budget = 3) {
    this.clock++;
    this.tokens = Math.min(SEND_BURST, this.tokens + SEND_RATE);
    if (this.isHost) {
      const commands         = [];
      for (const raw of this.inputs.splice(0)) {
        if (raw && typeof raw === 'object' && (raw                     ).type === '$pause') {
          const r = raw                                        ;
          this.changePause(!!r.paused, r.$from ?? '');
          continue;
        }
        commands.push(raw);
      }
      if (!this.paused || commands.length || this.pauseDirty) {
        const frame        = { s: this.next, t: this.paused ? 0 : 1, c: commands };
        if (this.pauseDirty) frame.p = this.pausedBy;
        this.pauseDirty = false;
        this.apply(frame);
        this.ring.set(frame.s, frame);
        this.ring.delete(frame.s - RING);
        this.unsent.push(frame);
      }
      // Two frames per message keeps the host near 20 messages a second.
      if (this.unsent.length >= 2 || (this.unsent.length && this.paused)) this.broadcastFrames();
    } else {
      if (this.mine.length && this.clock % 2 === 0) {
        if (this.queue({ kind: 'in', data: { c: this.mine.splice(0) }, to: this.host })) { /* sent or queued */ }
      }
      // A host on other rules will never be joined: stop asking it for chambers.
      if (this.waiting && !this.loading && this.mismatch === null && this.clock - this.helloAt > 80) this.hello();
      if (!this.waiting && !this.loading) {
        // Catch up faster when far behind, but never stall the frame.
        const backlog = this.pending.size;
        let left = backlog > 20 ? Math.ceil(backlog / 4) : budget;
        while (left-- > 0 && this.pending.has(this.next)) {
          const frame = this.pending.get(this.next) ;
          this.pending.delete(this.next);
          this.apply(frame);
        }
        if (this.pending.size && !this.pending.has(this.next)) this.askFor(this.next);
      }
    }
    this.drain();
  }

  // ---- internals -------------------------------------------------------------

          apply(frame       ) {
    for (const command of frame.c) {
      const from = command && typeof command === 'object' ? String((command                      ).$from ?? this.host) : this.host;
      this.engine.apply(command, from);
    }
    if (frame.p !== undefined) { this.paused = frame.p !== ''; this.pausedBy = frame.p; }
    if (frame.t) this.engine.step();
    this.next = frame.s + 1;
    this.applied++;
    if (frame.s % HASH_EVERY === 0) {
      const h = this.engine.hash();
      if (this.isHost) {
        this.hashes.set(frame.s, h);
        this.hashes.delete(frame.s - HASH_EVERY * 20);
      } else this.queue({ kind: 'h', data: { s: frame.s, h }, to: this.host });
    }
    this.onFrame(frame);
  }

          broadcastFrames() {
    let batch          = [], size = 0;
    for (const frame of this.unsent.splice(0)) {
      const bytes = JSON.stringify(frame).length;
      if (batch.length && size + bytes > BATCH_BYTES) { this.queue({ kind: 'f', data: batch                    }); batch = []; size = 0; }
      batch.push(frame);
      size += bytes;
    }
    if (batch.length) this.queue({ kind: 'f', data: batch                    });
  }

          takeFrames(frames         ) {
    if (!Array.isArray(frames)) return;
    for (const frame of frames) {
      if (!frame || typeof frame.s !== 'number' || frame.s < this.next) continue;
      this.pending.set(frame.s, frame);
    }
    // Bound the buffer while a snapshot is on its way.
    if (this.pending.size > 4000) {
      const keep = [...this.pending.keys()].sort((a, b) => a - b).slice(-2000);
      for (const s of [...this.pending.keys()]) if (!keep.includes(s)) this.pending.delete(s);
    }
    if (!this.waiting && this.pending.size && !this.pending.has(this.next)) this.askFor(this.next);
  }

          askFor(seq        ) {
    // Ask once per gap, again only after a while (the answer may be lost).
    if (this.asked === seq && this.clock - this.askedAt < 40) return;
    this.asked = seq;
    this.askedAt = this.clock;
    this.queue({ kind: 'need', data: { from: seq }, to: this.host });
  }

          hello() {
    this.helloAt = this.clock;
    this.queue({ kind: 'hello', data: {}, to: this.host });
  }

          resend(to        , from        ) {
    if (!Number.isFinite(from) || !this.ring.has(from)) { void this.sendSnapshot(to); return; }
    let batch          = [], size = 0;
    for (let s = from; s < this.next; s++) {
      const frame = this.ring.get(s);
      if (!frame) break;
      const bytes = JSON.stringify(frame).length;
      if (batch.length && size + bytes > BATCH_BYTES) { this.queue({ kind: 'f', data: batch                   , to }); batch = []; size = 0; }
      batch.push(frame);
      size += bytes;
    }
    if (batch.length) this.queue({ kind: 'f', data: batch                   , to });
  }

          async sendSnapshot(to         ) {
    // The snapshot is the world after every frame below `seq`.
    const seq = this.next;
    const bytes = await this.engine.pack();
    const id = this.snapshotId++;
    for (const chunk of chunkSnapshot(bytes, id, seq, this.engine.revision ?? 0)) this.queue({ kind: 'snap', data: chunk, to });
    // The pause state rides along as the next frame's marker.
    if (this.paused) this.pauseDirty = true;
  }

          takeChunk(chunk            ) {
    const c = readChunk(chunk);
    if (!c) return;
    if (c.revision !== (this.engine.revision ?? 0)) {
      if (this.mismatch !== c.revision) { this.mismatch = c.revision; this.onMismatch(c.revision); }
      return;
    }
    this.mismatch = null;
    if (c.count < 1 || c.index >= c.count) return;
    let entry = this.incoming.get(c.id);
    if (!entry) {
      entry = { count: c.count, seq: c.seq, parts: new Array(c.count).fill(null) };
      this.incoming.set(c.id, entry);
      // Only the newest transfer matters.
      for (const id of [...this.incoming.keys()]) if (id < c.id - 2) this.incoming.delete(id);
    }
    entry.parts[c.index] = c.payload.slice();
    if (entry.parts.some(p => !p)) return;
    this.incoming.delete(c.id);
    const total = entry.parts.reduce((n, p) => n + p .length, 0);
    const bytes = new Uint8Array(total);
    let at = 0;
    for (const p of entry.parts) { bytes.set(p , at); at += p .length; }
    this.load(bytes, entry.seq);
  }

  // Loads run one at a time: a transfer that completes while another load
  // is still inflating waits, and only the newest waiting one is kept. A
  // snapshot older than one already loaded or loading (a late duplicate on a
  // lossy network) is dropped, so the world never steps back in time.
          load(bytes            , seq        ) {
    if (seq < this.newestLoad) return;
    if (this.loading) {
      if (!this.queuedLoad || seq >= this.queuedLoad.seq) this.queuedLoad = { bytes, seq };
      return;
    }
    this.newestLoad = seq;
    this.loading = true;
    void this.engine.load(bytes).then(() => {
      this.next = seq;
      this.waiting = false;
      for (const s of [...this.pending.keys()]) if (s < seq) this.pending.delete(s);
      this.onSnapshot();
    }, () => { this.hello(); }).finally(() => {
      this.loading = false;
      const queued = this.queuedLoad;
      this.queuedLoad = null;
      if (queued) this.load(queued.bytes, queued.seq);
    });
  }

          queue(message          ) {
    this.outbox.push(message);
    this.drain();
    return true;
  }

  // Send what the rate budget and the platform accept; keep the rest.
          drain() {
    while (this.outbox.length && this.tokens >= 1) {
      const m = this.outbox[0];
      if (!this.transport.send(m.kind, m.data, m.to)) break;
      this.outbox.shift();
      this.tokens--;
    }
  }

  /** A snapshot is inflating or waiting to (for tests and status). */
  get busy() {
    return this.loading || this.queuedLoad !== null;
  }

  /** Messages still waiting for the rate budget (for tests and status). */
  get backlog() {
    return this.outbox.length;
  }
}
