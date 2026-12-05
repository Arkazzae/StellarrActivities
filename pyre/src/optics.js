import { clampTemperature } from './temperature.js';
import { M, materials } from './materials.js';
import { heatInert as radiationCold } from './properties.js';

export const MAX_RAYS = 4096;
// A component wired with conduct: 0 is a cold instrument shell: the ray dies
// inside it exactly like in the laboratory wall, without a single degree.
const index = Float32Array.from(materials, (_, k) => {
  switch (k) {
    case M.empty:
    case M.steam:
    case M.fog:
    case M.oxygen:
    case M.co2:
    case M.nitrogen:
    case M.nobleGas:
    case M.hydrogen:
    case M.calmFlame:
      return 1;
    case M.c5:
      // TPT's C-5 carries PROP_PHOTPASS: light walks through it.
      return 1;
    case M.bcln:
      // TPT's BCLN carries PROP_PHOTPASS too.
      return 1;
    case M.glow:
      // TPT's GLOW carries PROP_PHOTPASS as well.
      return 1;
    case M.iszs:
    case M.rsst:
      // TPT's ISZS and RSST carry PROP_PHOTPASS too.
      return 1;
    case M.water:
    case M.distilled:
    case M.brine:
    case M.soda:
    case M.ice:
      return 1.33;
    case M.grate:
      // An open mesh: the beam walks straight through the empty eyes.
      return 1;
    case M.gravWall:
    case M.gravPump:
      // Opaque laboratory components: the ray dies inside them.
      return 0;
    case M.glass:
    case M.shards:
    case M.filter:
      return 1.5;
    case M.diamond:
      // The real stone's index — the ray bends hard through it.
      return 2.42;
    // TPT's broken glass and powdered quartz pass light like the solid.
    case M.quartz:
    case M.quartzDust:
      return 1.55;
    default:
      return 0;
  }
});
const reflective = new Set        ([M.gold, M.iron, M.metal, M.tungsten, M.platinum]);
export const filterBands = (t        ) => (t < 0 ? 1 : t < 80 ? 2 : 4);
/**
 * The band a filter cell passes. It is latched into `content` when the
 * filter is made or deliberately heated or cooled, so ambient heat no longer
 * retunes it; a cell from before the latch falls back to its temperature.
 */
export const filterBand = (content        , t        ) => (content & 7) || filterBands(t);

// Quartz scatters a ray by a small angle picked from the crystal's shade. The
// sine and cosine come from a Taylor table built with + and * only, which are
// exactly rounded everywhere, so every browser bends the ray identically
// (Math.sin and Math.cos may differ in the last bit between engines).
// |angle| <= 0.18 rad keeps the truncation error below 1e-11.
const SCATTER_COS = new Float64Array(256);
const SCATTER_SIN = new Float64Array(256);
for (let shade = 0; shade < 256; shade++) {
  const a = (shade / 255 - 0.5) * 0.36, a2 = a * a;
  SCATTER_COS[shade] = 1 - a2 / 2 * (1 - a2 / 12 * (1 - a2 / 30 * (1 - a2 / 56)));
  SCATTER_SIN[shade] = a * (1 - a2 / 6 * (1 - a2 / 20 * (1 - a2 / 42 * (1 - a2 / 72))));
}

// Packets have subpixel positions and their own layer, so a ray and a glass
// particle can occupy the same cell. Visit every face crossed during a step.
// The whole photon pool lives in one struct of arrays: emit() and step() never
// allocate, so a full 4096-ray frame costs the garbage collector nothing.
export class Light {
           bands            ;
  // Bands that reached a photocell cell this step, so the world can turn light
  // back into an electrical pulse after step() returns.
           hit            ;
  // The live rays; snapshots carry them, so a resumed chamber keeps its beams.
           x = new Float32Array(MAX_RAYS);
           y = new Float32Array(MAX_RAYS);
           dx = new Float32Array(MAX_RAYS);
           dy = new Float32Array(MAX_RAYS);
           bandsOf = new Uint8Array(MAX_RAYS);
           life = new Uint16Array(MAX_RAYS);
  count = 0;
  // Rays a photocell absorbed during the current step; lets the world skip the
  // scan whenever nothing was hit.
  absorbed = 0;
                   width        ;
                   height        ;
  constructor(width        , height        ) {
    this.width = width;
    this.height = height;
    this.bands = new Uint8Array(width * height);
    this.hit = new Uint8Array(width * height);
  }

  emit(x        , y        , dx        , dy        , bands = 7) {
    if (this.count >= MAX_RAYS || x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    const length = Math.sqrt(dx * dx + dy * dy);
    if (!length) return;
    const n = this.count++;
    this.x[n] = x;
    this.y[n] = y;
    this.dx[n] = dx / length;
    this.dy[n] = dy / length;
    this.bandsOf[n] = bands;
    this.life[n] = 160;
  }

  reset() {
    this.count = 0;
    this.absorbed = 0;
    this.bands.fill(0);
    this.hit.fill(0);
    this.lit = false;
  }

  step(kind            , temp                             , shade            , content            ) {
    this.hit.fill(0);
    this.absorbed = 0;
    if (!this.count) {
      if (this.lit) {
        this.bands.fill(0);
        this.lit = false;
      }
      return;
    }
    this.bands.fill(0);
    this.lit = true;
    let kept = 0;
    for (let n = 0; n < this.count; n++) {
      const life = this.life[n] - 1;
      if (!life || !this.trace(n, kind, temp, shade, content)) continue;
      // In-place compaction: survivors slide down over the dead slots.
      if (kept !== n) {
        this.x[kept] = this.x[n];
        this.y[kept] = this.y[n];
        this.dx[kept] = this.dx[n];
        this.dy[kept] = this.dy[n];
        this.bandsOf[kept] = this.bandsOf[n];
      }
      this.life[kept] = life;
      kept++;
    }
    this.count = kept;
  }
  lit = false;

  // A photocell reads the band packet and swallows the ray, giving back a
  // token amount of warmth for the absorbed light.

          normalX = 0;
          normalY = 0;
  // The surface normal of a mirror at (cx, cy), facing the incoming ray,
  // from the reflective cells around it: away from their mass on a thick
  // surface, across the line on a one-cell one. 0 for a lone cell (the
  // caller falls back to the face it hit), 1 with normalX/normalY set.
          mirrorNormal(cx        , cy        , kind            , vx        , vy        ) {
    let gx = 0, gy = 0, sxx = 0, syy = 0, sxy = 0, cells = 0;
    for (let dy = -2; dy <= 2; dy++) {
      const y = cy + dy;
      if (y < 0 || y >= this.height) continue;
      for (let dx = -2; dx <= 2; dx++) {
        const x = cx + dx;
        if (!(dx || dy) || x < 0 || x >= this.width || !reflective.has(kind[y * this.width + x])) continue;
        gx += dx; gy += dy; sxx += dx * dx; syy += dy * dy; sxy += dx * dy; cells++;
      }
    }
    if (!cells) return 0;
    let nx = -gx, ny = -gy;
    const length = Math.hypot(nx, ny);
    if (length < 1.5) {
      // A thin line: its main axis from the spread of its cells.
      const angle = .5 * Math.atan2(2 * sxy, sxx - syy);
      nx = -Math.sin(angle);
      ny = Math.cos(angle);
    } else {
      nx /= length;
      ny /= length;
    }
    if (nx * vx + ny * vy > 0) { nx = -nx; ny = -ny; }
    this.normalX = nx;
    this.normalY = ny;
    return 1;
  }

          catchesLight(i        , kind            , bands        , temp                             ) {
    if (kind[i] !== M.photocell || !bands) return false;
    this.hit[i] |= bands;
    this.absorbed++;
    temp[i] = clampTemperature(temp[i] + .5);
    return true;
  }

          trace(k        , kind            , temp                             , shade            , content            ) {
    let x = Math.floor(this.x[k]),
      y = Math.floor(this.y[k]),
      px = this.x[k],
      py = this.y[k],
      vx = this.dx[k],
      vy = this.dy[k],
      bands = this.bandsOf[k];
    let time = 4;
    for (let face = 0; time > 0.00001 && face < 20; face++) {
      const i = y * this.width + x;
      if (this.catchesLight(i, kind, bands, temp)) return false;
      const n1 = index[kind[i]];
      if (kind[i] === M.filter) bands &= filterBand(content[i], temp[i]);
      if (!n1 || !bands) {
        // The laboratory wall and the gravity shield swallow the ray without
        // warming up at all.
        if (!radiationCold[kind[i]]) temp[i] = clampTemperature(temp[i] + 1);
        return false;
      }
      this.bands[i] |= bands;
      const sx = Math.sign(vx),
        sy = Math.sign(vy);
      const tx = sx ? (x + Number(sx > 0) - px) / vx : Infinity;
      const ty = sy ? (y + Number(sy > 0) - py) / vy : Infinity;
      const hitX = tx <= ty,
        distance = Math.min(tx, ty);
      if (distance * n1 > time) {
        px += (vx * time) / n1;
        py += (vy * time) / n1;
        break;
      }
      px += vx * distance;
      py += vy * distance;
      time -= distance * n1;
      const nx = x + (hitX ? sx : 0),
        ny = y + (hitX ? 0 : sy);
      if (nx < 0 || ny < 0 || nx >= this.width || ny >= this.height) return false;
      const j = ny * this.width + nx,
        next = kind[j],
        n2 = index[next];
      if (this.catchesLight(j, kind, bands, temp)) return false;
      const tangent = n2 ? ((hitX ? vy : vx) * n1) / n2 : 0;
      const normal = reflective.has(next) ? this.mirrorNormal(nx, ny, kind, vx, vy) : 0;
      if (normal) {
        // A mirror reflects about its surface normal (as TPT's photons do),
        // so a 45° staircase turns a beam through a right angle. The ray never
        // turns back into the face it hit.
        const dot = vx * this.normalX + vy * this.normalY;
        vx -= 2 * dot * this.normalX;
        vy -= 2 * dot * this.normalY;
        if (hitX ? Math.sign(vx) === sx : Math.sign(vy) === sy) {
          if (hitX) vx *= -1;
          else vy *= -1;
        }
      } else if (reflective.has(next) || Math.abs(tangent) > 1) {
        if (hitX) vx *= -1;
        else vy *= -1;
      } else {
        if (next === M.filter) bands &= filterBand(content[j], temp[j]);
        if (!n2 || !bands) {
          if (!radiationCold[next]) temp[j] = clampTemperature(temp[j] + 2);
          return false;
        }
        if (n1 !== n2) {
          const normal = Math.sqrt(Math.max(0, 1 - tangent * tangent));
          if (hitX) {
            vx = sx * normal;
            vy = tangent;
          } else {
            vy = sy * normal;
            vx = tangent;
          }
          if (next === M.quartz || next === M.quartzDust) {
            const cos = SCATTER_COS[shade[j]], sin = SCATTER_SIN[shade[j]];
            const ux = vx * cos - vy * sin;
            const uy = vx * sin + vy * cos;
            if ((hitX ? ux * sx : uy * sy) > 0) {
              vx = ux;
              vy = uy;
            }
          }
        }
      }
      // Stay strictly inside the chosen cell even on a grid corner.
      const reflected = reflective.has(next) || Math.abs(tangent) > 1;
      const cx = reflected ? x : nx,
        cy = reflected ? y : ny;
      x = cx;
      y = cy;
      px = Math.max(cx + 1e-6, Math.min(cx + 1 - 1e-6, px));
      py = Math.max(cy + 1e-6, Math.min(cy + 1 - 1e-6, py));
    }
    this.x[k] = px;
    this.y[k] = py;
    this.dx[k] = vx;
    this.dy[k] = vy;
    this.bandsOf[k] = bands;
    return true;
  }
}
