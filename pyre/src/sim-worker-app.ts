// The app's chamber host: owns the World and the Raster off the page thread
// and answers the page with finished frames, cell samples and packed saves.
// This is the production counterpart of the bench's sim-worker.ts — same
// transferable frame rotation, but it speaks the app's whole command surface
// (session.ts's applyCommand is DOM-free and reusable as-is) plus the pack,
// region, probe and encode requests undo, autosave, the inspector, copy and
// the pipette make.
//
// The page keeps a dormant World that receives the same commands (settings,
// labels and friends stay true there); only simulated state lives here, and
// only this thread steps. Determinism is untouched: one World, one thread,
// the same seeded PRNG — the page simply stops being allowed to advance it.
//
// The host itself is createHost(): a closure over its state that takes the
// outgoing channel as an argument, so a test can drive it in-process. Only the
// last lines bind it to the worker's real scope.
import { applyCommand } from './session.ts';
import { Overlay, Raster, collectOverlay, type OverlayData } from './raster.ts';
import { sampleCell } from './cell-sample.ts';
import { encodeWorld, packRegion, packWorld, unpackWorld } from './snapshot.ts';
import { World } from './world.ts';
import type { View } from './materials.ts';
import type { FromWorker, ToWorker, WorkerFrame, WorkerStats } from './sim-protocol.ts';
import { WORLD_HEIGHT, WORLD_WIDTH } from './viewport.ts';

export type { WorkerStats } from './sim-protocol.ts';

const STEP_HZ = 40;
// One timer wake never runs more steps than this: the host must stay able to
// answer the page (commands, spares, probes) even while the chamber lags.
const MAX_CATCHUP = 16;
const OVERLAY_CAPACITY = 8192;

export type Post = (message: FromWorker, transfer?: Transferable[]) => void;

export function createHost(send: Post, clock: () => number = () => performance.now()) {
  let world = new World(WORLD_WIDTH, WORLD_HEIGHT);
  let raster = new Raster(world.width, world.height);
  const overlay = new Overlay(OVERLAY_CAPACITY);

  let view: View = 'matter';
  let spare: Uint8ClampedArray | null = null;
  let paused = false;
  let accumulator = 0;
  let previous = clock();
  let paintedTick = -1;
  // A command while paused must still repaint: the tick did not move, the world
  // did. Any applied command or adopted state sets this.
  let dirty = true;
  // Watched positions for the 4 Hz samples (cursor probe, pinned inspector).
  let watchProbe: { x: number, y: number } | null = null;
  let watchPin: { x: number, y: number } | null = null;
  // Whole-run counters; the page turns the deltas into rates per window.
  let stepsTotal = 0, msTotal = 0, statsAt = clock(), stepsMark = 0, msMark = 0;

  const frameBytes = () => world.width * world.height * 4;

  function sampleAt(x: number, y: number) {
    if (x < 0 || y < 0 || x >= world.width || y >= world.height) return undefined;
    return sampleCell(world, x, y);
  }

  // Paint into the page's spare buffer and hand it back whole: nothing is
  // copied on either side, and with one spare in flight the newest frame
  // always wins — a lagging page drops frames, the host never queues them.
  function flush() {
    if (!spare || (!dirty && paintedTick === world.tick)) return;
    paintedTick = world.tick;
    dirty = false;
    raster.paint(world, view);
    collectOverlay(world, view, overlay);
    spare.set(raster.bytes);
    const out = spare;
    spare = null;
    const msg: WorkerFrame & { t: 'frame' } = { t: 'frame', b: out, tick: world.tick, count: world.count, w: world.width, h: world.height };
    if (overlay.n > 0) {
      const n = overlay.n;
      msg.ov = {
        n,
        seg: overlay.seg.slice(0, n * 4),
        widths: overlay.widths.slice(0, n),
        rgba: overlay.rgba.slice(0, n * 4),
      } satisfies OverlayData;
    }
    send(msg, [out.buffer]);
  }

  /** A command (or an adopt) replaced the world; follow its size everywhere. */
  function retarget(next: World) {
    world = next;
    raster = new Raster(world.width, world.height);
    paintedTick = -1;
    dirty = true;
    // A spare of the old size cannot hold the new frame: paint into a buffer
    // of our own (the page also drops frames of the wrong size and returns a
    // fitting spare, which then replaces this one).
    if (spare && spare.length !== frameBytes()) spare = new Uint8ClampedArray(frameBytes());
    send({ t: 'dims', w: world.width, h: world.height });
  }

  /** Run a request; whatever it throws goes back to the page as that request's error. */
  function answer(id: number, run: () => void) {
    try {
      run();
    } catch (error) {
      send({ t: 'error', id, message: error instanceof Error ? error.message : String(error) });
    }
  }

  function pump() {
    const now = clock();
    const elapsed = Math.min(200, now - previous);
    previous = now;
    if (!paused) {
      accumulator += elapsed;
      const stepMs = 1000 / (STEP_HZ * world.settings.tempo);
      let caught = 0;
      while (accumulator >= stepMs && caught < MAX_CATCHUP) {
        const t0 = clock();
        world.step();
        msTotal += clock() - t0;
        accumulator -= stepMs;
        stepsTotal++;
        caught++;
      }
      // A chamber slower than the clock drops the unpayable backlog instead of
      // starving the message channel: the sim runs as fast as it can, no spiral.
      if (accumulator >= stepMs) accumulator = 0;
    }
    flush();
    if (now - statsAt >= 250) {
      const steps = stepsTotal - stepsMark, ms = msTotal - msMark;
      stepsMark = stepsTotal;
      msMark = msTotal;
      const msg: WorkerStats & { t: 'stats' } = {
        t: 'stats',
        stepHz: Math.round(steps * 1000 / (now - statsAt)),
        avgStepMs: steps ? +(ms / steps).toFixed(2) : 0,
        target: STEP_HZ * world.settings.tempo,
        steps,
        tick: world.tick,
        count: world.count,
        w: world.width,
        h: world.height,
      };
      const p = sampleAt(watchProbe?.x ?? -1, watchProbe?.y ?? -1);
      if (p) msg.probe = p;
      const i = sampleAt(watchPin?.x ?? -1, watchPin?.y ?? -1);
      if (i) msg.pin = i;
      send(msg);
      statsAt = now;
    }
  }

  function handle(m: ToWorker) {
    switch (m.t) {
      case 'spare':
        // The page's buffer must match the chamber it paints; one of another
        // size (a resize passed it in flight) is discarded for one of our own.
        spare = m.b.length === frameBytes() ? m.b : new Uint8ClampedArray(frameBytes());
        flush();
        return;
      case 'cmd': {
        // applyCommand may swap the world (a loaded snapshot of another size);
        // retarget follows it exactly like the page's Session.onReplace does.
        const next = applyCommand(world, m.c);
        if (next !== world) retarget(next);
        dirty = true;
        if (paused) flush();
        return;
      }
      case 'adopt':
        retarget(unpackWorld(m.b));
        return;
      case 'pause':
        paused = m.v;
        dirty = true;
        flush();
        return;
      case 'view':
        view = m.v;
        dirty = true;
        flush();
        return;
      case 'decor':
        raster.showDecor = m.v;
        dirty = true;
        flush();
        return;
      case 'watch':
        watchProbe = m.p ?? null;
        watchPin = m.i ?? null;
        // Answer the change right away; the stats beat keeps it fresh after.
        send({
          t: 'watched',
          probe: watchProbe ? sampleAt(watchProbe.x, watchProbe.y) : undefined,
          pin: watchPin ? sampleAt(watchPin.x, watchPin.y) : undefined,
        });
        return;
      case 'probe':
        answer(m.id, () => send({ t: 'probe', id: m.id, sample: sampleAt(m.x, m.y) }));
        return;
      case 'pack':
        answer(m.id, () => {
          const b = packWorld(world);
          send({ t: 'packed', id: m.id, b }, [b.buffer]);
        });
        return;
      case 'region':
        answer(m.id, () => {
          const b = packRegion(world, m.x, m.y, m.w, m.h);
          send({ t: 'region', id: m.id, b }, [b.buffer]);
        });
        return;
      case 'encode':
        // encodeWorld is async (deflate); the world is packed when it starts,
        // so edits queued after this request cannot leak into the bytes.
        void encodeWorld(world).then(
          b => send({ t: 'encoded', id: m.id, b }, [b.buffer as ArrayBuffer]),
          error => send({ t: 'error', id: m.id, message: error instanceof Error ? error.message : String(error) }),
        );
        return;
    }
  }

  return {
    handle,
    pump,
    /** The host's current world (tests; the page never sees it). */
    get world() { return world; },
    ready() { send({ t: 'ready', w: world.width, h: world.height }); },
  };
}

// Bind to the worker's own scope. In any other context (a test importing this
// module) there is no such scope and nothing starts.
const scope = globalThis as unknown as { WorkerGlobalScope?: new () => unknown };
if (scope.WorkerGlobalScope && self instanceof scope.WorkerGlobalScope) {
  const ctx = self as unknown as {
    postMessage(message: unknown, transfer?: Transferable[]): void;
    onmessage: ((event: MessageEvent<ToWorker>) => void) | null;
  };
  const host = createHost((message, transfer) => ctx.postMessage(message, transfer));
  ctx.onmessage = event => host.handle(event.data);
  host.ready();
  setInterval(host.pump, 4);
}
