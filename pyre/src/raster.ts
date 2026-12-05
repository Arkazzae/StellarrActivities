// The chamber's pixels. A Raster turns a World and a View into one RGBA8
// frame — palettes, per-material shading, decor and the 4x4 bloom — inside a
// preallocated byte buffer, with no canvas in sight: ZorzaView uploads the
// bytes to a WebGPU texture, the minimap and the PNG export read them, and
// tests can paint a World headlessly.
// The vector overlays (airflow, velocity and gravity arrows) are collected as
// line segments instead of stroked, so the GPU view and the PNG export draw
// exactly the same arrows.
import { heatIndex } from './temperature.ts';
import { M, materials, type Material, type View } from './materials.ts';
import { filterBand } from './optics.ts';
import { meltingPoint, porous, waterLike, glowsHot } from './properties.ts';
import { World } from './world.ts';

type RGB = [number, number, number];
function rgb(s: string): RGB {
  const n = parseInt(s.slice(1), 16);
  return [n >> 16, n >> 8 & 255, n & 255];
}
function packed(r: number, g: number, b: number) {
  return (255 << 24) | ((b | 0) << 16) | ((g | 0) << 8) | (r | 0);
}
function gradient(colors: string[], size: number) {
  const points = colors.map(rgb);
  return Uint32Array.from({ length: size }, (_, i) => {
    const t = i * (points.length - 1) / (size - 1);
    const a = points[Math.floor(t)], b = points[Math.ceil(t)], f = t % 1;
    return packed(a[0] + (b[0]-a[0])*f, a[1]+(b[1]-a[1])*f, a[2]+(b[2]-a[2])*f);
  });
}
const palettes = materials.map(m => gradient([...m.colors], 256));
export const heatColors = ['#719df9','#4ac6d1','#40525a','#a98750','#ed7540','#ffca5b','#fff6ca'];
const heat = gradient(heatColors, 256);
const incandescent = gradient(['#6c4944','#a04f3a','#ec8b50','#ffe0a4','#fff0da'], 256);
const tungstenGlow = meltingPoint(M.tungsten, 0) - 1500;
const pressure = gradient(['#6596de','#263c5e','#15171e','#794942','#fac68a'], 256);
// 'gravity' view ramps: violet for an attractive well (hot pump), cyan for a
// repulsive barrier (cold pump).
const gravityWell = gradient(['#101321','#3c2b66','#6f4bb8','#c9a6ff'], 256);
const gravityHill = gradient(['#101321','#17414f','#2a93aa','#a5f2ff'], 256);
// Speed of a particle, 0 to 4+ cells per step, and the time it has left.
export const speedColors = ['#15171e', '#1f4f6b', '#2ea7c4', '#a8ecf2', '#ffffff'];
export const lifeColors = ['#fff6ca', '#e3a83a', '#8a4b2a', '#2a1a14', '#15171e'];
const speedRamp = gradient(speedColors, 256);
const lifeRamp = gradient(lifeColors, 256);
/** Steps of life that read as "just born" in the lifetime view. */
export const LIFE_SPAN = 240;
const lightRGB = [0, packed(113,164,255), packed(143,238,148), packed(158,242,239),
  packed(255,120,101), packed(252,158,238), packed(252,229,160), packed(255,248,217)];
export const bounded = (v: number, max: number) => Math.max(0, Math.min(max, v | 0));

// The arrow colours as Zorza wants them: linear RGB floats, not CSS bytes.
const toLinear = (byte: number) => {
  const c = byte / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
};
const linearColor = (s: string): RGB => rgb(s).map(toLinear) as RGB;
export const flowLineColor = linearColor('#98d9e6');
export const gravityLineColor = linearColor('#c3aefc');
export const bandColor = { normal: linearColor('#f4ead0'), erase: linearColor('#e07a6c') } as const;

// The additive ceiling of the wide tail, in 0..255 steps: a fully lit coarse
// cell adds this much light to the room around it (TPT's splat, scaled).
const WIDE_TAIL = 65;
// A molten particle glows in the colour of the alloy it will freeze into,
// so a gold pour reads gold and an iron pour reads white-hot steel, while
// plain magma (0 / rock) keeps the classic volcanic ramp.
const moltenTint = new Array<Uint32Array | undefined>(materials.length);
function alloy(product: Material[], palette: string[]) {
  const ramp = gradient(palette, 256);
  for (const k of product) moltenTint[k] = ramp;
}
alloy([M.gold], ['#7c4f10', '#c98f22', '#ffc95c', '#fff1b4']);
alloy([M.iron, M.metal], ['#414c5c', '#7e8d9e', '#c3d0da', '#f6fafc']);
alloy([M.glass, M.ceramic], ['#8a4634', '#d97a45', '#ffb169', '#ffe9c4']);
alloy([M.quartz], ['#4c3d68', '#8a6cae', '#c9a8ec', '#f6e9ff']);
alloy([M.tungsten, M.platinum, M.silicon], ['#6e5f1e', '#bda94a', '#f0e08e', '#fffceb']);
// Molten lithium is a 180 °C liquid metal: silvery, and too cool to glow.
alloy([M.lithium], ['#6f737e', '#9a9eaa', '#c4c7d0', '#eceef2']);

/**
 * One frame's worth of line segments: positions in chamber cells, a width in
 * cells and a linear-RGBA colour. Preallocated; a full redraw never allocates.
 */
/** One arrow batch as it left collectOverlay, for crossing threads whole. */
export interface OverlayData { n: number; seg: Float32Array; widths: Float32Array; rgba: Float32Array }

export class Overlay {
  readonly capacity: number;
  /** Per segment: x0, y0, x1, y1 in chamber cells, then its width. */
  readonly seg: Float32Array;
  readonly widths: Float32Array;
  readonly rgba: Float32Array;
  n = 0;
  constructor(capacity = 8192) {
    this.capacity = capacity;
    this.seg = new Float32Array(capacity * 4);
    this.widths = new Float32Array(capacity);
    this.rgba = new Float32Array(capacity * 4);
  }
  clear() { this.n = 0; }
  add(x0: number, y0: number, x1: number, y1: number, width: number, r: number, g: number, b: number, a: number) {
    if (this.n >= this.capacity) return;
    const i = this.n++ * 4;
    const s = this.seg, c = this.rgba;
    s[i] = x0; s[i + 1] = y0; s[i + 2] = x1; s[i + 3] = y1;
    this.widths[this.n - 1] = width;
    c[i] = r; c[i + 1] = g; c[i + 2] = b; c[i + 3] = a;
  }
}

// The arrow fields of the flow, velocity and gravity views, as segments the
// GPU view and the PNG export share. Every loop matches the old canvas
// strokes cell for cell.
export function collectOverlay(world: World, view: View, out: Overlay) {
  if (view === 'flow') {
    const { air } = world;
    const [r, g, b] = flowLineColor;
    for (let y = 1; y < air.rows; y += 2) {
      for (let x = 1; x < air.cols; x += 2) {
        const a = y * air.cols + x;
        const vx = (air.u[a] + air.u[a - 1]) * .5;
        const vy = (air.v[a] + air.lift[a] + air.v[a - air.cols] + air.lift[a - air.cols]) * .5;
        const speed = Math.sqrt(vx * vx + vy * vy);
        if (speed < .018) continue;
        const scale = Math.min(7 / speed, 5);
        const dx = vx * scale, dy = vy * scale;
        const ex = x * 4 + 2 + dx, ey = y * 4 + 2 + dy;
        out.add(x * 4 + 2, y * 4 + 2, ex, ey, .65, r, g, b, 1);
        out.add(ex, ey, ex - dx * .38 + dy * .25, ey - dy * .38 - dx * .25, .65, r, g, b, 1);
      }
    }
  }
  if (view === 'velocity') {
    // An arrow every 8 cells for what is moving; brighter means faster.
    const { kind, width: w, height: h, drift, fall } = world;
    for (let y = 4; y < h; y += 8) {
      for (let x = 4; x < w; x += 8) {
        const i = y * w + x;
        if (!kind[i]) continue;
        const vx = drift[i], vy = fall[i], speed = Math.sqrt(vx * vx + vy * vy);
        if (speed < .15) continue;
        const len = Math.min(6, 2 + speed * 1.5), dx = vx / speed * len, dy = vy / speed * len;
        const ex = x + .5 + dx, ey = y + .5 + dy;
        const a = Math.min(1, .35 + speed * .2);
        out.add(x + .5, y + .5, ex, ey, .7, 1, 1, 1, a);
        out.add(ex, ey, ex - dx * .38 + dy * .25, ey - dy * .38 - dx * .25, .7, 1, 1, 1, a);
      }
    }
  }
  if (view === 'gravity') {
    const g = world.gravity;
    const [r, g2, b] = gravityLineColor;
    for (let y = 1; y < g.rows; y += 2) {
      for (let x = 1; x < g.cols; x += 2) {
        const c = y * g.cols + x;
        const vx = (g.gx[c] + g.gx[c - 1]) * .5;
        const vy = (g.gy[c] + g.gy[c - g.cols]) * .5;
        const speed = Math.sqrt(vx * vx + vy * vy);
        if (speed < .02) continue;
        const scale = Math.min(9 / speed, 6);
        const dx = vx * scale, dy = vy * scale;
        const ex = x * 4 + 2 + dx, ey = y * 4 + 2 + dy;
        out.add(x * 4 + 2, y * 4 + 2, ex, ey, .65, r, g2, b, 1);
        out.add(ex, ey, ex - dx * .38 + dy * .25, ey - dy * .38 - dx * .25, .65, r, g2, b, 1);
      }
    }
  }
}

// A coarse radiance grid: one bloom cell covers 4x4 pixels, blurred with a
// separable 3x3 box and added back bilinearly. Every buffer is preallocated
// in the constructor, so a lit frame allocates nothing.
const BLOOM = 4;
export class Raster {
  readonly width: number;
  readonly height: number;
  /** The finished frame: tightly packed sRGB RGBA8 rows, straight alpha. */
  readonly bytes: Uint8ClampedArray<ArrayBuffer>;
  private readonly pixels: Uint32Array;
  private readonly gw: number;
  private readonly gh: number;
  private readonly glowR: Float32Array;
  private readonly glowG: Float32Array;
  private readonly glowB: Float32Array;
  private readonly blurR: Float32Array;
  private readonly blurG: Float32Array;
  private readonly blurB: Float32Array;
  // The far additive tail: the same seed blurred wider, added on top of the
  // screen halo so a fire reads as light in the room (TPT's PMODE_GLOW splat
  // reaches ~7 cells; a separable wide blur is the same shape, O(grid)).
  private readonly wideR: Float32Array;
  private readonly wideG: Float32Array;
  private readonly wideB: Float32Array;
  private readonly mixX0: Int32Array;
  private readonly mixX1: Int32Array;
  private readonly mixXF: Float32Array;
  private readonly mixY0: Int32Array;
  private readonly mixY1: Int32Array;
  private readonly mixYF: Float32Array;
  private lit = false;

  /** Show the decoration layer (a viewer preference). */
  showDecor = true;

  constructor(w: number, h: number) {
    this.width = w; this.height = h;
    const buffer = new ArrayBuffer(w * h * 4);
    this.bytes = new Uint8ClampedArray(buffer);
    this.pixels = new Uint32Array(buffer);
    this.gw = Math.ceil(w / BLOOM);
    this.gh = Math.ceil(h / BLOOM);
    const coarse = this.gw * this.gh;
    this.glowR = new Float32Array(coarse);
    this.glowG = new Float32Array(coarse);
    this.glowB = new Float32Array(coarse);
    this.blurR = new Float32Array(coarse);
    this.blurG = new Float32Array(coarse);
    this.blurB = new Float32Array(coarse);
    this.wideR = new Float32Array(coarse);
    this.wideG = new Float32Array(coarse);
    this.wideB = new Float32Array(coarse);
    // Precomputed bilinear taps: coarse cell centres are 4 px apart, so the
    // weight tables depend only on the pixel position, never on the content.
    [this.mixX0, this.mixX1, this.mixXF] = Raster.axisWeights(w, this.gw);
    [this.mixY0, this.mixY1, this.mixYF] = Raster.axisWeights(h, this.gh);
  }

  private static axisWeights(size: number, cells: number): [Int32Array, Int32Array, Float32Array] {
    const low = new Int32Array(size), high = new Int32Array(size), mix = new Float32Array(size);
    for (let p = 0; p < size; p++) {
      const g = (p + .5) / BLOOM - .5;
      const a = Math.max(0, Math.min(cells - 1, Math.floor(g)));
      low[p] = a;
      high[p] = Math.min(cells - 1, a + 1);
      mix[p] = g >= a && a < cells - 1 ? Math.min(1, g - a) : 0;
    }
    return [low, high, mix];
  }

  // One 4x4 bloom block caps at 1.0: a full block of fire or lava saturates
  // the cell at ~0.6..1.0, a lone ray or spark reads as a soft ~0.15..0.3.
  private emit(x: number, y: number, r: number, g: number, b: number) {
    const c = ((y >> 2) * this.gw) + (x >> 2);
    this.glowR[c] = Math.min(1, this.glowR[c] + r);
    this.glowG[c] = Math.min(1, this.glowG[c] + g);
    this.glowB[c] = Math.min(1, this.glowB[c] + b);
    this.lit = true;
  }

  // Separable 3x3 box blur with clamped edges: gh*gw cells, a fraction of a
  // millisecond even on the largest grids.
  private blur(src: Float32Array, tmp: Float32Array) {
    const { gw, gh } = this;
    for (let y = 0; y < gh; y++) {
      const row = y * gw;
      for (let x = 0; x < gw; x++) {
        const l = x > 0 ? src[row + x - 1] : src[row];
        const r = x + 1 < gw ? src[row + x + 1] : src[row + gw - 1];
        tmp[row + x] = (l + src[row + x] + r) / 3;
      }
    }
    for (let y = 0; y < gh; y++) {
      const row = y * gw;
      const up = y > 0 ? row - gw : row;
      const down = y + 1 < gh ? row + gw : row;
      for (let x = 0; x < gw; x++) src[row + x] = (tmp[up + x] + tmp[row + x] + tmp[down + x]) / 3;
    }
  }

  private bloom(w: number, h: number) {
    if (!this.lit) return;
    this.lit = false;
    const { gw, glowR, glowG, glowB, blurR, blurG, blurB, wideR, wideG, wideB, mixX0, mixX1, mixXF, mixY0, mixY1, mixYF } = this;
    // Two separable passes spread the halo wider and dissolve any tile edge.
    this.blur(glowR, blurR); this.blur(glowR, blurR);
    this.blur(glowG, blurG); this.blur(glowG, blurG);
    this.blur(glowB, blurB); this.blur(glowB, blurB);
    // The far tail: two more passes on a copy, so the additive light reaches
    // well past the screen halo without the core blowing out.
    wideR.set(glowR); wideG.set(glowG); wideB.set(glowB);
    this.blur(wideR, blurR); this.blur(wideR, blurR);
    this.blur(wideG, blurG); this.blur(wideG, blurG);
    this.blur(wideB, blurB); this.blur(wideB, blurB);
    const pixels = this.pixels;
    for (let y = 0; y < h; y++) {
      const ya = mixY0[y] * gw, yb = mixY1[y] * gw;
      const fy = mixYF[y], ify = 1 - fy;
      for (let x = 0, i = y * w; x < w; x++, i++) {
        const xa = mixX0[x], xb = mixX1[x], fx = mixXF[x];
        const r = (glowR[ya + xa] + (glowR[ya + xb] - glowR[ya + xa]) * fx) * ify +
          (glowR[yb + xa] + (glowR[yb + xb] - glowR[yb + xa]) * fx) * fy;
        if (r <= 0 && glowG[ya + xa] === 0 && glowB[ya + xa] === 0) continue;
        const g = (glowG[ya + xa] + (glowG[ya + xb] - glowG[ya + xa]) * fx) * ify +
          (glowG[yb + xa] + (glowG[yb + xb] - glowG[yb + xa]) * fx) * fy;
        const b = (glowB[ya + xa] + (glowB[ya + xb] - glowB[ya + xa]) * fx) * ify +
          (glowB[yb + xa] + (glowB[yb + xb] - glowB[yb + xa]) * fx) * fy;
        const wr = (wideR[ya + xa] + (wideR[ya + xb] - wideR[ya + xa]) * fx) * ify +
          (wideR[yb + xa] + (wideR[yb + xb] - wideR[yb + xa]) * fx) * fy;
        const wg = (wideG[ya + xa] + (wideG[ya + xb] - wideG[ya + xa]) * fx) * ify +
          (wideG[yb + xa] + (wideG[yb + xb] - wideG[yb + xa]) * fx) * fy;
        const wb = (wideB[ya + xa] + (wideB[ya + xb] - wideB[ya + xa]) * fx) * ify +
          (wideB[yb + xa] + (wideB[yb + xb] - wideB[yb + xa]) * fx) * fy;
        // Screen blend, not additive, for the soft halo: dark rock and sky
        // drink in the coloured light while an already-hot lava core keeps
        // its convective waves. The wide tail then adds on top, clamped: the
        // room around a fire gets real light without a lemon-white blowout.
        const c = pixels[i];
        const cr = c & 255, cg = c >>> 8 & 255, cb = c >>> 16 & 255;
        const sr = cr + Math.min(1, r * .68) * (255 - cr);
        const sg = cg + Math.min(1, g * .68) * (255 - cg);
        const sb = cb + Math.min(1, b * .68) * (255 - cb);
        pixels[i] = (0xff000000 |
          (Math.min(255, sb + wb * WIDE_TAIL) << 16) |
          (Math.min(255, sg + wg * WIDE_TAIL) << 8) |
          Math.min(255, sr + wr * WIDE_TAIL)) >>> 0;
      }
    }
    glowR.fill(0);
    glowG.fill(0);
    glowB.fill(0);
  }

  /** Fill `bytes` with one frame of `world` seen through `view`. */
  paint(world: World, view: View) {
    const { kind, width: w, height: h, shade, temp, tick, air } = world;
    this.pixels.fill(packed(17,18,20));
    for (let y = 0; y < h; y++) {
      for (let x = 0, i = y * w; x < w; x++, i++) {
        const k = kind[i], tone = shade[i];
        if (view === 'pressure') {
          const p = world.pressureAt(i);
          if (Math.abs(p) > .015 || k) {
            const value = bounded(128 + Math.sign(p) * Math.sqrt(Math.abs(p)) * 78, 255);
            this.pixels[i] = k ? palettes[k][tone >> 2] : pressure[value];
            if (k && Math.abs(p) > .05) this.pixels[i] = pressure[value];
          }
          continue;
        }
        if (view === 'heat') {
          this.pixels[i] = heat[heatIndex(k ? temp[i] : air.heat[air.map[i]])];
          continue;
        }
        if (view === 'velocity') {
          if (k) {
            const vx = world.drift[i], vy = world.fall[i];
            this.pixels[i] = speedRamp[bounded(Math.sqrt(vx * vx + vy * vy) * 64, 255)];
          }
          continue;
        }
        if (view === 'life') {
          if (!k) continue;
          const left = world.life[i];
          if (left > 0) this.pixels[i] = lifeRamp[bounded((1 - left / LIFE_SPAN) * 255, 255)];
          else {
            // No lifetime: a neutral grey from the material's own tone.
            const c = palettes[k][tone >> 2], g = ((c & 255) + (c >>> 8 & 255) + (c >>> 16 & 255)) / 3 * .55;
            this.pixels[i] = packed(g, g, g + 4);
          }
          continue;
        }
        if (view === 'gravity') {
          // The coarse potential reads as violet wells and cyan barriers; a
          // weightless chamber glows faintly indigo and solids keep a dark,
          // readable silhouette (the shield itself in bright indigo steel).
          const b = air.map[i];
          const p = world.gravity.potential[b];
          if (!k) {
            const value = bounded(Math.abs(p) * 2.4, 255);
            if (value > 6) this.pixels[i] = (p > 0 ? gravityWell : gravityHill)[value];
            else if (world.gravity.zeroG[i]) this.pixels[i] = packed(26, 30, 58);
          } else if (k === M.gravWall) this.pixels[i] = packed(70, 80, 122);
          else this.pixels[i] = palettes[k][bounded(tone * .4 + 30, 255)];
          continue;
        }
        const band = world.light.bands[i];
        if (band) {
          const c = lightRGB[band];
          this.emit(x, y, (c & 255) * .0009, (c >>> 8 & 255) * .0009, (c >>> 16 & 255) * .0009);
          this.pixels[i] = c;
          continue;
        }
        if (!k) continue;
        if (world.chargeUntil[i] - tick > 11) {
          this.emit(x, y, .09, .085, .04);
          this.pixels[i] = packed(251, 234, 133);
          continue;
        }
        const surface = y === 0 || !kind[i - w];
        let level = tone;
        if (k === M.filter) {
          const band = filterBand(world.content[i], temp[i]);
          this.pixels[i] = band === 1 ? packed(80,106,152) : band === 2 ? packed(76,124,85) : packed(155,86,76);
          continue;
        } else if (k === M.switch) {
          // Read the contact at a glance: dim lacquer when open, green when the
          // line is closed.
          if (world.content[i]) {
            const glow = 118 + (tone >> 2);
            this.pixels[i] = packed(bounded(glow * .48, 255), bounded(glow, 255), bounded(glow * .58, 255));
          } else this.pixels[i] = palettes[k][bounded(tone * .42, 255)];
          continue;
        } else if (k === M.grate) {
          // Woven mesh: the checker of cell parities reads as open eyes.
          level = ((x ^ y) & 1) ? 198 + (tone >> 4) : 72 + (tone >> 4);
        } else if (k === M.gravWall) {
          // Machined indigo steel: a faint diagonal facet grid on the shield.
          level = ((x + y) & 3) === 0 ? 196 + (tone >> 4) : 88 + (tone >> 4);
        } else if (k === M.gravPump) {
          // A live stabiliser glows by the sign of its temperature: violet-
          // amber while attracting, cyan-azure while repelling.
          if (world.content[i] && temp[i] >= 2) {
            this.emit(x, y, .10, .052, .115);
            this.pixels[i] = palettes[k][bounded(214 + (tone >> 4), 255)];
            continue;
          } else if (world.content[i] && temp[i] <= -2) {
            this.emit(x, y, .02, .095, .14);
            this.pixels[i] = palettes[k][bounded(214 + (tone >> 4), 255)];
            continue;
          }
          level = tone * .55;
        } else if (k === M.pump) {
          // A running pump breathes: warm amber while it compresses, cool
          // cyan while it pulls a vacuum, lit steel when it just holds zero.
          if (world.content[i]) {
            if (temp[i] > 20) this.emit(x, y, .045, .018, .005);
            else if (temp[i] < 20) this.emit(x, y, .006, .026, .045);
            level = 198 + (tone >> 4);
          } else level = tone * .5;
        } else if (k === M.forceEmitter) {
          // The housing colour reads the beam sign: amber repels, cyan pulls.
          if (temp[i] >= 0) {
            this.emit(x, y, .04, .02, .005);
            level = 150 + (tone >> 4);
          } else {
            this.emit(x, y, .005, .03, .05);
            level = 150 + (tone >> 4);
          }
        } else if (k === M.cloner) {
          // A loaded, open hopper shines in the colour of what it dispenses.
          const product = world.meltProduct[i];
          if (world.content[i] && product) {
            this.pixels[i] = palettes[product][bounded(150 + (tone >> 3), 255)];
            continue;
          }
          level = world.content[i] ? 170 + (tone >> 4) : tone * .5;
        } else if (k === M.drain) {
          // An open drain reads as a sunken dark mouth; shut, it levels out.
          if (world.content[i]) {
            level = ((x ^ y) & 1) ? 26 + (tone >> 5) : 58 + (tone >> 5);
            if (y > 0 && kind[i - w]) this.emit(x, y, .004, .012, .018);
          } else level = 96 + (tone >> 4);
        } else if (k === M.fusePowder && world.content[i]) {
          // A smouldering fuse glows ember-orange while its count runs.
          this.emit(x, y, .05, .02, .004);
          this.pixels[i] = packed(255, 150 + (tone >> 2), 70);
          continue;
        } else if (k === M.magnesium && world.content[i]) {
          // Burning magnesium: blinding white with a strong halo.
          this.emit(x, y, .16, .16, .15);
          this.pixels[i] = packed(255, 255, 248);
          continue;
        } else if (k === M.firework && world.content[i]) {
          this.emit(x, y, .06, .03, .04);
          this.pixels[i] = packed(255, 200, 210);
          continue;
        } else if (k === M.spark) {
          const c = palettes[k][tone];
          this.emit(x, y, (c & 255) * .0009, (c >>> 8 & 255) * .0009, (c >>> 16 & 255) * .0009);
          this.pixels[i] = c;
          continue;
        } else if (k === M.rayPoint) {
          // The beam's trace: white-hot while its short life lasts, dimming
          // into the glow as it fades.
          const a = Math.min(1, world.life[i] / 30);
          this.emit(x, y, a * .22, a * .22, a * .2);
          this.pixels[i] = packed(120 + 135 * a, 120 + 135 * a, 110 + 145 * a);
          continue;
        } else if (k === M.neutron) {
          // Radiation reads as a cold cyan tracer carrying its own glow.
          this.emit(x, y, .05, .28, .36);
          this.pixels[i] = packed(120, 224, 255);
          continue;
        } else if (k === M.deuterium) {
          // The stored concentration flares once it climbs (TPT's life 240).
          const c = Math.min(1, world.life[i] / 240);
          const base = palettes[k][bounded(tone, 255)];
          this.emit(x, y, c * .16, c * .13, c * .08);
          this.pixels[i] = packed((base & 255) + c * 120, (base >>> 8 & 255) + c * 90, (base >>> 16 & 255) + c * 60);
          continue;
        } else if (k === M.isotopeZ) {
          // A faint violet radiance under the liquid.
          this.emit(x, y, .03, .008, .05);
          this.pixels[i] = palettes[k][bounded(tone, 255)];
          continue;
        } else if (k === M.piston) {
          // The housing reads at a glance: dark seated ram, lit steel face
          // while the piston drives its beam out.
          if (world.content[i]) {
            this.emit(x, y, .008, .011, .016);
            level = 204 + (tone >> 4);
          } else level = tone * .55;
        } else if (k === M.frame) {
          // Milled girder: bright rivet bands across the beam read as ticks.
          level = ((x + y) & 1) ? 178 + (tone >> 4) : 76 + (tone >> 4);
        } else if (porous(k)) {
          level = tone * .65 + 73 - world.content[i] * 6;
        } else if (waterLike.has(k) || k === M.oil) {
          level = surface ? 221 + (tone >> 3) : 62 + (tone >> 3) + 36 * Math.sin(y * .34 + Math.sin(x * .044 + tick * .022));
        } else if ((k === M.tungsten || k === M.tungstenGrit) && temp[i] > tungstenGlow) {
          const c = incandescent[bounded((temp[i] - tungstenGlow) * 255 / 1500, 255)];
          this.emit(x, y, (c & 255) * .00033, (c >>> 8 & 255) * .00021, (c >>> 16 & 255) * .0001);
          this.pixels[i] = c;
          continue;
        } else if ((k === M.coal || k === M.crushedCoal) && world.life[i]) {
          const c = incandescent[36 + ((tone + tick) & 63)];
          this.emit(x, y, (c & 255) * .00033, (c >>> 8 & 255) * .00021, (c >>> 16 & 255) * .0001);
          this.pixels[i] = c;
          continue;
        } else if ((k === M.coal || k === M.crushedCoal) && temp[i] > 122) {
          // Hot carbon reddens from 122 °C and glows dull red by 322 °C, as
          // TPT's COAL does, before it ever catches.
          const q = Math.min(1, (temp[i] - 122) / 200);
          const base = palettes[k][bounded(level, 255)], ember = incandescent[bounded(20 + q * 50, 255)];
          const mix = (shift: number) => ((base >>> shift & 255) * (1 - q) + (ember >>> shift & 255) * q);
          this.pixels[i] = packed(mix(0), mix(8), mix(16));
          if (q > .5) this.emit(x, y, (q - .5) * .03, (q - .5) * .008, 0);
          continue;
        } else if (k === M.wood && temp[i] > 127) {
          // Wood scorches darker the hotter it gets (TPT's WOOD, from 400 K),
          // to a charred brown-black by about 640 °C.
          const c = palettes[k][bounded(level, 255)], q = Math.min(1, (temp[i] - 127) / 516);
          this.pixels[i] = packed((c & 255) * (1 - q) + 24 * q, (c >>> 8 & 255) * (1 - q) + 18 * q, (c >>> 16 & 255) * (1 - q) + 15 * q);
          continue;
        } else if (k === M.lava) {
          level = surface ? 243 : 128 + 57 * Math.sin(x * .11 + y * .29 + tick * .031) + (tone >> 3);
          // Molten alloys shine with their own radiance, plain magma with the
          // classic ember orange.
          const tint = moltenTint[world.meltProduct[i]];
          if (tint) {
            const c = tint[bounded(level, 255)];
            if (world.meltProduct[i] !== M.lithium) this.emit(x, y, (c & 255) * .0005, (c >>> 8 & 255) * .00042, (c >>> 16 & 255) * .00035);
            this.pixels[i] = c;
            continue;
          }
          this.emit(x, y, .16, .06, .016);
        } else if (k === M.rock) {
          level = surface ? 206 + (tone >> 3) : tone * .82;
          if (temp[i] > 280) {
            this.pixels[i] = palettes[M.lava][bounded((temp[i] - 280) * .35 + (tone >> 3), 255)];
            continue;
          }
        } else if (k === M.sand && surface) {
          level = 211 + (tone >> 3);
        } else if (k === M.fire || k === M.plasma) {
          level = (tone + tick * 7) % 256;
          if (k === M.fire) this.emit(x, y, .28, .11, .02);
          else this.emit(x, y, .22, .16, .3);
        } else if (glowsHot(k)) {
          // TPT's PROP_HOT_GLOW: the last 800 degrees before the melt redden
          // the matter and then white it out, the halo climbing with the heat.
          const lo = meltingPoint(k as Material, 0) - 800;
          if (temp[i] > lo) {
            const q = Math.min(1, (temp[i] - lo) / 800);
            const base = palettes[k][bounded(level, 255)], hot = incandescent[bounded(q * 255, 255)];
            const mix = (shift: number) => (base >>> shift & 255) * (1 - q) + (hot >>> shift & 255) * q;
            this.pixels[i] = packed(mix(0), mix(8), mix(16));
            this.emit(x, y, q * .14, q * .07, q * .03);
            continue;
          }
        }
        this.pixels[i] = palettes[k][bounded(level, 255)];
      }
    }
    // Decoration sits on top of the matter view only, blended by its alpha.
    if (view === 'matter' && this.showDecor) {
      const decor = world.decor, pixels = this.pixels;
      for (let i = 0, n = decor.length; i < n; i++) {
        const d = decor[i];
        if (!d || !kind[i]) continue;
        const a = (d >>> 24) / 255, b = 1 - a, p = pixels[i];
        pixels[i] = packed((p & 255) * b + (d & 255) * a, (p >>> 8 & 255) * b + (d >>> 8 & 255) * a, (p >>> 16 & 255) * b + (d >>> 16 & 255) * a);
      }
    }
    this.bloom(w, h);
  }
}
