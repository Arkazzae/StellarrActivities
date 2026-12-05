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
import type { CellSample } from './cell-sample.ts';
import type { OverlayData } from './raster.ts';
import type { Command } from './session.ts';
import type { View } from './materials.ts';
import type { WorkerStats } from './sim-worker-app.ts';

export interface WorkerFrame {
  b: Uint8ClampedArray;
  tick: number;
  count: number;
  w: number;
  h: number;
  ov?: OverlayData;
}

/** Samples for the watched positions, sent the moment a watch changes. */
export interface WatchedSamples { probe?: CellSample; pin?: CellSample }

type FromWorker =
  | { t: 'ready'; w: number; h: number }
  | WorkerFrame & { t: 'frame' }
  | WorkerStats & { t: 'stats' }
  | { t: 'dims'; w: number; h: number }
  | WatchedSamples & { t: 'watched' }
  | { t: 'probe'; id: number; sample?: CellSample }
  | { t: 'packed'; id: number; b: Uint8Array }
  | { t: 'encoded'; id: number; b: Uint8Array };

export class SimLink {
  private readonly worker: Worker;
  private nextId = 1;
  private readonly bytesWaiters = new Map<number, (b: Uint8Array<ArrayBuffer>) => void>();
  private readonly probeWaiters = new Map<number, (s: CellSample | undefined) => void>();

  /** Fired with a transferred frame buffer: copy it, then hand it back via spare(). */
  onFrame: ((f: WorkerFrame) => void) | null = null;
  onStats: ((st: WorkerStats) => void) | null = null;
  onDims: ((w: number, h: number) => void) | null = null;
  onWatched: ((w: WatchedSamples) => void) | null = null;
  onReady: (() => void) | null = null;
  onError: ((error: Error) => void) | null = null;

  constructor(url = './src/sim-worker-app.js') {
    this.worker = new Worker(url, { type: 'module' });
    this.worker.onerror = event => {
      this.onError?.(new Error(event.message || 'the chamber host stopped'));
    };
    this.worker.onmessage = (event: MessageEvent<FromWorker>) => {
      const m = event.data;
      switch (m.t) {
        case 'ready': this.onReady?.(); return;
        case 'frame': this.onFrame?.(m); return;
        case 'stats': this.onStats?.(m); return;
        case 'dims': this.onDims?.(m.w, m.h); return;
        case 'watched': this.onWatched?.(m); return;
        case 'probe': {
          const wait = this.probeWaiters.get(m.id);
          if (wait) { this.probeWaiters.delete(m.id); wait(m.sample); }
          return;
        }
        case 'packed': case 'encoded': {
          const wait = this.bytesWaiters.get(m.id);
          if (wait) { this.bytesWaiters.delete(m.id); wait(m.b as Uint8Array<ArrayBuffer>); }
          return;
        }
      }
    };
  }

  send(command: Command) { this.worker.postMessage({ t: 'cmd', c: command }); }

  /** Hand a packed world to the host (boot, and returning from a shared round). */
  adopt(b: Uint8Array) { this.worker.postMessage({ t: 'adopt', b }, [b.buffer as ArrayBuffer]); }

  /** Return a frame buffer to the host for the next paint. */
  spare(b: Uint8ClampedArray) { this.worker.postMessage({ t: 'spare', b }, [b.buffer as ArrayBuffer]); }

  pause(v: boolean) { this.worker.postMessage({ t: 'pause', v }); }

  setView(v: View) { this.worker.postMessage({ t: 'view', v }); }

  /** Decoration visibility rides the host's raster, not the page's. */
  setDecorShow(v: boolean) { this.worker.postMessage({ t: 'decor', v }); }

  /** Positions the host samples into every stats message (cursor, pinned cell). */
  watch(probe: { x: number, y: number } | null, pin: { x: number, y: number } | null) {
    this.worker.postMessage({ t: 'watch', p: probe, i: pin });
  }

  probe(x: number, y: number): Promise<CellSample | undefined> {
    const id = this.nextId++;
    return new Promise(resolve => {
      this.probeWaiters.set(id, resolve);
      this.worker.postMessage({ t: 'probe', id, x, y });
    });
  }

  /** The host's world, packed right now (undo entries, autosave, exports). */
  pack(): Promise<Uint8Array<ArrayBuffer>> {
    const id = this.nextId++;
    return new Promise(resolve => {
      this.bytesWaiters.set(id, resolve);
      this.worker.postMessage({ t: 'pack', id });
    });
  }

  /** The host's world as .osyp bytes (deflated, exactly encodeWorld would). */
  encode(): Promise<Uint8Array<ArrayBuffer>> {
    const id = this.nextId++;
    return new Promise(resolve => {
      this.bytesWaiters.set(id, resolve);
      this.worker.postMessage({ t: 'encode', id });
    });
  }

  terminate() {
    this.worker.terminate();
    this.onFrame = this.onStats = this.onDims = this.onWatched = this.onReady = this.onError = null;
  }
}