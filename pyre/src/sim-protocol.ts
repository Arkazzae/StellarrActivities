// The wire between the page's SimLink and the chamber host (sim-worker-app).
// Types only: both sides import this with `import type`, so the stripped .js
// twin is empty and nothing here exists at runtime.
import type { CellSample } from './cell-sample.ts';
import type { OverlayData } from './raster.ts';
import type { Command } from './session.ts';
import type { View } from './materials.ts';

export interface WorkerStats {
  stepHz: number;
  avgStepMs: number;
  target: number;
  /** Steps taken since the last stats message. */
  steps: number;
  tick: number;
  count: number;
  w: number;
  h: number;
  probe?: CellSample;
  pin?: CellSample;
}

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

/** Page to host. Requests carry an id; the host answers each with a reply or an error. */
export type ToWorker =
  | { t: 'adopt'; b: Uint8Array }
  | { t: 'cmd'; c: Command }
  | { t: 'spare'; b: Uint8ClampedArray }
  | { t: 'pause'; v: boolean }
  | { t: 'view'; v: View }
  | { t: 'decor'; v: boolean }
  | { t: 'watch'; p?: { x: number, y: number } | null; i?: { x: number, y: number } | null }
  | { t: 'probe'; id: number; x: number; y: number }
  | { t: 'pack'; id: number }
  | { t: 'region'; id: number; x: number; y: number; w: number; h: number }
  | { t: 'encode'; id: number };

/** Host to page. */
export type FromWorker =
  | { t: 'ready'; w: number; h: number }
  | WorkerFrame & { t: 'frame' }
  | WorkerStats & { t: 'stats' }
  | { t: 'dims'; w: number; h: number }
  | WatchedSamples & { t: 'watched' }
  | { t: 'probe'; id: number; sample?: CellSample }
  | { t: 'packed'; id: number; b: Uint8Array }
  | { t: 'region'; id: number; b: Uint8Array }
  | { t: 'encoded'; id: number; b: Uint8Array }
  /** A request failed in the host; the page rejects the promise with this id. */
  | { t: 'error'; id: number; message: string };
