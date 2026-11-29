import { M, materials } from './materials.js';

const phase = materials.map(m => m.phase);
const density = materials.map(m => m.density);

// Find a lower outlet through the connected liquid. Visiting only
// face-neighbours prevents levelling across walls or closed diagonal corners.
// A grate mesh counts as open water too: two vessels split by a filter grate
// at their foot still seek the same level, because the liquid seeps through
// the eyes. A candidate cell may sit under a lighter non-solid cap (oil, gas);
// its whole column is then walked up to the first empty cell, which World
// shifts in place so nothing teleports across a wall. A column sealed by rock
// above (a diving bell) is blocked, and the column weights must actually
// favour the flow, so a tall cap keeps a real hydrostatic level difference.
export class LiquidLevels {
                   queue            ;
                   seen             ;
          generation = 0;
  /** The empty cell capping the outlet column of the last successful search. */
  top = -1;

  constructor(size        ) {
    this.queue = new Int32Array(size);
    this.seen = new Uint32Array(size);
  }

  outlet(cells            , width        , source        ) {
    const kind = cells[source], rho = density[kind], serial = ++this.generation;
    this.top = -1;
    // A lighter medium floating above the source presses the liquid down
    // and helps it rise in the other arm.
    let sourceWeight = 0;
    for (let t = source - width; t >= 0; t -= width) {
      const k = cells[t];
      if (!k || phase[k] === 'solid' || density[k] >= rho) break;
      sourceWeight += density[k];
    }
    const sourceRow = Math.floor(source / width);
    let read = 0, write = 1;
    this.queue[0] = source;
    this.seen[source] = serial;
    while (read < write && read < 14000) {
      const i = this.queue[read++];
      const outlet = i - width;
      // A grate cell only conducts the search; liquid may never surface on it.
      if (cells[i] === kind && outlet >= 0 && i >= (sourceRow + 2) * width) {
        // Walk the lighter column above the candidate up to the first empty
        // cell. A solid ceiling or the world edge closes the bell and blocks.
        let weight = 0, t = outlet;
        for (;;) {
          if (t < 0) break;
          const k = cells[t];
          if (!k) break;
          if (phase[k] === 'solid' || density[k] >= rho) { t = -1; break; }
          weight += density[k];
          t -= width;
        }
        // Hydrostatics: the drop from the source surface, plus the source's
        // own cap, must outweigh the outlet cap by 1.5 liquid cells.
        if (t >= 0 && (Math.floor(i / width) - sourceRow) * rho + sourceWeight - weight >= rho * 1.5) {
          this.top = t;
          return outlet;
        }
      }
      // Inline instead of a helper closure: outlet() must not allocate per call.
      const x = i % width;
      if (x > 0 && (cells[i - 1] === kind || cells[i - 1] === M.grate) && this.seen[i - 1] !== serial) {
        this.queue[write++] = i - 1; this.seen[i - 1] = serial;
      }
      if (x + 1 < width && (cells[i + 1] === kind || cells[i + 1] === M.grate) && this.seen[i + 1] !== serial) {
        this.queue[write++] = i + 1; this.seen[i + 1] = serial;
      }
      if (i >= width && (cells[i - width] === kind || cells[i - width] === M.grate) && this.seen[i - width] !== serial) {
        this.queue[write++] = i - width; this.seen[i - width] = serial;
      }
      if (i + width < cells.length && (cells[i + width] === kind || cells[i + width] === M.grate) && this.seen[i + width] !== serial) {
        this.queue[write++] = i + width; this.seen[i + width] = serial;
      }
    }
    return -1;
  }
}
