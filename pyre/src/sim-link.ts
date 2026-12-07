// The page half of the worker offload. A SimLink owns the chamber host
// (sim-worker-app.js) and speaks its wire: commands out, frames and samples
// back. The page never steps the world in worker mode — it paints what the
// host sends and forwards every edit, so the host's World stays the one and
// only simulated state.
//
// Frame flow, the bench's proven rotation: the page hands the host a spare
// RGBA buffer, the host paints into it and transfers it back, the page copies
// it into the renderer and returns it as the next spare. Nothing is copied in
// transit and the newest frame always wins; with one spare in flight a lagging
// page simply drops frames. No SharedArrayBuffer, so this works without
// cross-origin isolation.
//
// Requests (probe, pack, region, encode) always settle: the host answers with
// a reply or an error for the id, and a dead or terminated host rejects every
// request still waiting.
import type { CellSample } from './cell-sample.ts';
import type { Command } from './session.ts';
import type { View } from './materials.ts';
import type { FromWorker, ToWorker, WatchedSamples, WorkerFrame, WorkerStats } from './sim-protocol.ts';

export type { WatchedSamples, WorkerFrame } from './sim-protocol.ts';

/** The slice of Worker the link uses (a fake one stands in for it in tests). */
export interface HostWorker {
  onmessage: ((event: MessageEvent<FromWorker>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
  postMessage(message: ToWorker, transfer?: Transferable[]): void;
  terminate(): void;
}

interface Pending { resolve(value: never): void; reject(error: Error): void }

export class SimLink {
  private readonly worker: HostWorker;
  private nextId = 1;
  private closed = false;
  private readonly pending = new Map<number, Pending>();

  /** Fired with a transferred frame buffer: copy it, then hand it back via spare(). */
  onFrame: ((f: WorkerFrame) => void) | null = null;
  onStats: ((st: WorkerStats) => void) | null = null;
  onDims: ((w: number, h: number) => void) | null = null;
  onWatched: ((w: WatchedSamples) => void) | null = null;
  onReady: (() => void) | null = null;
  onError: ((error: Error) => void) | null = null;

  constructor(url = './src/sim-worker-app.js', create: (url: string) => HostWorker = u => new Worker(u, { type: 'module' })) {
    this.worker = create(url);
    this.worker.onerror = event => {
      const error = new Error(event.message || 'the chamber host stopped');
      this.failAll(error);
      this.onError?.(error);
    };
    this.worker.onmessage = event => {
      const m = event.data;
      switch (m.t) {
        case 'ready': this.onReady?.(); return;
        case 'frame': this.onFrame?.(m); return;
        case 'stats': this.onStats?.(m); return;
        case 'dims': this.onDims?.(m.w, m.h); return;
        case 'watched': this.onWatched?.(m); return;
        case 'probe': this.settle(m.id, m.sample); return;
        case 'packed': case 'region': case 'encoded': this.settle(m.id, m.b); return;
        case 'error': this.fail(m.id, new Error(m.message)); return;
      }
    };
  }

  private post(m: ToWorker, transfer?: Transferable[]) {
    if (this.closed) return;
    this.worker.postMessage(m, transfer);
  }

  private settle(id: number, value: unknown) {
    const wait = this.pending.get(id);
    if (wait) { this.pending.delete(id); wait.resolve(value as never); }
  }

  private fail(id: number, error: Error) {
    const wait = this.pending.get(id);
    if (wait) { this.pending.delete(id); wait.reject(error); }
  }

  private failAll(error: Error) {
    const waits = [...this.pending.values()];
    this.pending.clear();
    for (const wait of waits) wait.reject(error);
  }

  private request<T>(build: (id: number) => ToWorker): Promise<T> {
    if (this.closed) return Promise.reject(new Error('the chamber host is stopped'));
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      try {
        this.worker.postMessage(build(id));
      } catch (error) {
        this.pending.delete(id);
        reject(error as Error);
      }
    });
  }

  send(command: Command) { this.post({ t: 'cmd', c: command }); }

  /** Hand a packed world to the host (boot, and returning from a shared round). */
  adopt(b: Uint8Array) { this.post({ t: 'adopt', b }, [b.buffer as ArrayBuffer]); }

  /** Return a frame buffer to the host for the next paint. */
  spare(b: Uint8ClampedArray) { this.post({ t: 'spare', b }, [b.buffer as ArrayBuffer]); }

  pause(v: boolean) { this.post({ t: 'pause', v }); }

  setView(v: View) { this.post({ t: 'view', v }); }

  /** Decoration visibility rides the host's raster, not the page's. */
  setDecorShow(v: boolean) { this.post({ t: 'decor', v }); }

  /** Positions the host samples into every stats message (cursor, pinned cell). */
  watch(probe: { x: number, y: number } | null, pin: { x: number, y: number } | null) {
    this.post({ t: 'watch', p: probe, i: pin });
  }

  probe(x: number, y: number): Promise<CellSample | undefined> {
    return this.request(id => ({ t: 'probe', id, x, y }));
  }

  /** The host's world, packed right now (undo entries, autosave, exports). */
  pack(): Promise<Uint8Array<ArrayBuffer>> {
    return this.request(id => ({ t: 'pack', id }));
  }

  /**
   * A region of the host's world as packRegion would pack it (copy, cut and
   * stamps read the live chamber, not the page's dormant mirror). Queued in
   * order with the edits sent before it.
   */
  packRegion(x: number, y: number, w: number, h: number): Promise<Uint8Array<ArrayBuffer>> {
    return this.request(id => ({ t: 'region', id, x, y, w, h }));
  }

  /** The host's world as .osyp bytes (deflated, exactly encodeWorld would). */
  encode(): Promise<Uint8Array<ArrayBuffer>> {
    return this.request(id => ({ t: 'encode', id }));
  }

  terminate() {
    this.closed = true;
    this.worker.terminate();
    this.failAll(new Error('the chamber host was stopped'));
    this.onFrame = this.onStats = this.onDims = this.onWatched = this.onReady = this.onError = null;
  }
}
