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
                                                   
                                            
                                           
                                                                                                        

                                                                     

/** The slice of Worker the link uses (a fake one stands in for it in tests). */
                             
                                                                
                                                
                                                                  
                    
 

                                                                             

export class SimLink {
                   worker            ;
          nextId = 1;
          closed = false;
                   pending = new Map                 ();

  /** Fired with a transferred frame buffer: copy it, then hand it back via spare(). */
  onFrame                                    = null;
  onStats                                     = null;
  onDims                                          = null;
  onWatched                                       = null;
  onReady                      = null;
  onError                                  = null;

  constructor(url = './src/sim-worker-app.js', create                              = u => new Worker(u, { type: 'module' })) {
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

          post(m          , transfer                 ) {
    if (this.closed) return;
    this.worker.postMessage(m, transfer);
  }

          settle(id        , value         ) {
    const wait = this.pending.get(id);
    if (wait) { this.pending.delete(id); wait.resolve(value         ); }
  }

          fail(id        , error       ) {
    const wait = this.pending.get(id);
    if (wait) { this.pending.delete(id); wait.reject(error); }
  }

          failAll(error       ) {
    const waits = [...this.pending.values()];
    this.pending.clear();
    for (const wait of waits) wait.reject(error);
  }

          request   (build                          )             {
    if (this.closed) return Promise.reject(new Error('the chamber host is stopped'));
    const id = this.nextId++;
    return new Promise   ((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      try {
        this.worker.postMessage(build(id));
      } catch (error) {
        this.pending.delete(id);
        reject(error         );
      }
    });
  }

  send(command         ) { this.post({ t: 'cmd', c: command }); }

  /** Hand a packed world to the host (boot, and returning from a shared round). */
  adopt(b            ) { this.post({ t: 'adopt', b }, [b.buffer               ]); }

  /** Return a frame buffer to the host for the next paint. */
  spare(b                   ) { this.post({ t: 'spare', b }, [b.buffer               ]); }

  pause(v         ) { this.post({ t: 'pause', v }); }

  setView(v      ) { this.post({ t: 'view', v }); }

  /** Decoration visibility rides the host's raster, not the page's. */
  setDecorShow(v         ) { this.post({ t: 'decor', v }); }

  /** Positions the host samples into every stats message (cursor, pinned cell). */
  watch(probe                                 , pin                                 ) {
    this.post({ t: 'watch', p: probe, i: pin });
  }

  probe(x        , y        )                                  {
    return this.request(id => ({ t: 'probe', id, x, y }));
  }

  /** The host's world, packed right now (undo entries, autosave, exports). */
  pack()                                   {
    return this.request(id => ({ t: 'pack', id }));
  }

  /**
   * A region of the host's world as packRegion would pack it (copy, cut and
   * stamps read the live chamber, not the page's dormant mirror). Queued in
   * order with the edits sent before it.
   */
  packRegion(x        , y        , w        , h        )                                   {
    return this.request(id => ({ t: 'region', id, x, y, w, h }));
  }

  /** The host's world as .osyp bytes (deflated, exactly encodeWorld would). */
  encode()                                   {
    return this.request(id => ({ t: 'encode', id }));
  }

  terminate() {
    this.closed = true;
    this.worker.terminate();
    this.failAll(new Error('the chamber host was stopped'));
    this.onFrame = this.onStats = this.onDims = this.onWatched = this.onReady = this.onError = null;
  }
}
