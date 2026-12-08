// The chamber's presentation on Zorza's 2D renderer (WebGPU, falling back to
// WebGL 2). The CPU Raster
// paints the frame into an RGBA buffer, Zorza uploads it as one live texture
// and draws a single sprite with nearest sampling; the vector views (airflow,
// velocity, gravity arrows) and the line tool's rubber band ride on top as
// scene lines.
//
// The engine renders at chamber resolution into the canvas' backing store —
// the same size the old 2D canvas used — while DOM/CSS keeps zooming and
// panning the sheet, so cells stay crisp squares at every scale.
import { createEngine2D, type Camera2D, type Engine2D, type Scene2D, type Texture2D } from 'zorzajs/2d';
import type { View } from './materials.ts';
import { bandColor, collectOverlay, Overlay, Raster, type OverlayData } from './raster.ts';
import type { World } from './world.ts';

/** Worst case: an arrow every 2 air cells, two segments each, plus the band. */
const LINE_CAPACITY = 8192;
// #111214, the frame background, in linear RGB for the scene clear colour.
const CLEAR: readonly [number, number, number] = [0.0054, 0.0059, 0.0066];
// A band is one thick segment plus a square cap at each end, since Zorza's
// lines have flat ends and the old canvas strokes had round caps.
export interface Band { x0: number; y0: number; x1: number; y1: number; radius: number; erase: boolean }

/** The most recent overlay, stroked onto a 2D canvas for the PNG export. */
export function strokeOverlay(ctx: CanvasRenderingContext2D, overlay: Overlay, scale: number) {
  ctx.save();
  ctx.lineWidth *= scale;
  ctx.lineCap = 'butt';
  for (let i = 0; i < overlay.n; i++) {
    const s = i * 4, c = overlay.rgba;
    ctx.strokeStyle = `rgba(${css(overlay.rgba[s])},${css(overlay.rgba[s + 1])},${css(overlay.rgba[s + 2])},${c[s + 3]})`;
    ctx.lineWidth = overlay.widths[i] * scale;
    ctx.beginPath();
    ctx.moveTo(overlay.seg[s] * scale, overlay.seg[s + 1] * scale);
    ctx.lineTo(overlay.seg[s + 2] * scale, overlay.seg[s + 3] * scale);
    ctx.stroke();
  }
  ctx.restore();
}
// Linear back to sRGB bytes, the exact inverse of the raster's toLinear.
const css = (l: number) => Math.round(255 * (l <= 0.0031308 ? l * 12.92 : 1.055 * Math.pow(l, 1 / 2.4) - 0.055));

export class ZorzaView {
  private readonly engine: Engine2D;
  private readonly scene: Scene2D;
  private readonly camera: Camera2D;
  private readonly overlay = new Overlay(LINE_CAPACITY);
  private readonly lines: number[] = [];
  private shown = 0;
  private texture: Texture2D;
  private sprite: number;
  private raster: Raster;
  private imageData: ImageData;
  private band: Band | null = null;

  private constructor(engine: Engine2D, w: number, h: number) {
    this.engine = engine;
    this.scene = engine.createScene({ spriteCapacity: 1, lineCapacity: LINE_CAPACITY, clearColor: CLEAR });
    this.camera = engine.createCamera({ x: w / 2, y: h / 2, zoom: 1, pixelSnap: true });
    this.texture = engine.createTexture({ width: w, height: h });
    this.sprite = this.scene.addSprite({ texture: this.texture, width: w, height: h });
    for (let n = 0; n < LINE_CAPACITY; n++) {
      this.lines.push(this.scene.addLine({ x0: -8, y0: -8, x1: -8, y1: -8, width: 1, color: [0, 0, 0, 0] }));
    }
    this.raster = new Raster(w, h);
    this.imageData = new ImageData(this.raster.bytes, w, h);
  }

  /**
   * Open a Zorza 2D view on the canvas. Rejects when neither WebGPU nor
   * WebGL 2 can start — the error names both reasons — so the caller can tell
   * the player instead of running a second stack.
   */
  static async create(canvas: HTMLCanvasElement, w: number, h: number): Promise<ZorzaView> {
    const engine = await createEngine2D(canvas, { onError: error => console.warn('Zorza:', error) });
    engine.resize(w, h, 1);
    return new ZorzaView(engine, w, h);
  }

  /** The device was lost; nothing more will present. */
  get lost() { return this.engine.lost; }

  /** The finished frame: sRGB RGBA8 bytes, for the minimap and exports. */
  get bytes() { return this.raster.bytes; }
  get frame() { return this.imageData; }

  set showDecor(value: boolean) { this.raster.showDecor = value; }

  /** The chamber changed size (a restored snapshot): rebuild texture + raster. */
  resizeWorld(w: number, h: number) {
    if (w === this.raster.width && h === this.raster.height) return;
    this.scene.remove(this.sprite);
    this.engine.destroyTexture(this.texture);
    this.texture = this.engine.createTexture({ width: w, height: h });
    this.sprite = this.scene.addSprite({ texture: this.texture, width: w, height: h });
    this.camera.setView(w / 2, h / 2);
    this.raster = new Raster(w, h);
    this.imageData = new ImageData(this.raster.bytes, w, h);
  }

  /** Repaint the world, upload it and present one frame. */
  draw(world: World, view: View) {
    this.raster.paint(world, view);
    this.engine.writeTexture(this.texture, this.raster.bytes);
    this.overlay.clear();
    collectOverlay(world, view, this.overlay);
    this.present();
  }

  /**
   * Worker mode: present a frame the chamber host painted, arrows included.
   * The bytes are copied into the view's own raster, so the frame mirror,
   * exports and the minimap keep working off the presented frame alone.
   */
  presentBytes(b: Uint8ClampedArray, ov?: OverlayData) {
    this.raster.bytes.set(b);
    this.engine.writeTexture(this.texture, this.raster.bytes);
    this.overlay.clear();
    if (ov) {
      for (let n = 0; n < ov.n; n++) {
        this.overlay.add(ov.seg[n * 4], ov.seg[n * 4 + 1], ov.seg[n * 4 + 2], ov.seg[n * 4 + 3],
          ov.widths[n], ov.rgba[n * 4], ov.rgba[n * 4 + 1], ov.rgba[n * 4 + 2], ov.rgba[n * 4 + 3]);
      }
    }
    this.present();
  }

  /** The last drawn frame with its arrows, as crisp upscaled pixels: the PNG export. */
  toCanvas(scale: number) {
    const out = document.createElement('canvas');
    out.width = this.raster.width * scale;
    out.height = this.raster.height * scale;
    const ctx = out.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    const solid = document.createElement('canvas');
    solid.width = this.raster.width;
    solid.height = this.raster.height;
    solid.getContext('2d')!.putImageData(this.imageData, 0, 0);
    ctx.drawImage(solid, 0, 0, out.width, out.height);
    strokeOverlay(ctx, this.overlay, scale);
    return out;
  }

  /** The line tool's rubber band; null hides it. Presents right away. */
  setRubberBand(band: Band | null) {
    if (!band && !this.band) return;
    this.band = band;
    this.present();
  }

  private present() {
    let used = this.overlay.n;
    const seg = this.overlay.seg, widths = this.overlay.widths, rgba = this.overlay.rgba;
    const band = this.band;
    for (let i = 0; i < used; i++) {
      const s = i * 4;
      this.scene.setLine(this.lines[i], seg[s], seg[s + 1], seg[s + 2], seg[s + 3], widths[i]);
      this.scene.setTint(this.lines[i], rgba[s], rgba[s + 1], rgba[s + 2], rgba[s + 3]);
    }
    if (band) {
      const w = band.radius * 2 + 1;
      const c = band.erase ? bandColor.erase : bandColor.normal;
      const a = .5;
      this.scene.setLine(this.lines[used], band.x0, band.y0, band.x1, band.y1, w);
      this.scene.setTint(this.lines[used], c[0], c[1], c[2], a);
      this.scene.setLine(this.lines[used + 1], band.x0, band.y0, band.x0, band.y0, w);
      this.scene.setTint(this.lines[used + 1], c[0], c[1], c[2], a);
      this.scene.setLine(this.lines[used + 2], band.x1, band.y1, band.x1, band.y1, w);
      this.scene.setTint(this.lines[used + 2], c[0], c[1], c[2], a);
      used += 3;
    }
    for (let i = used; i < this.shown; i++) this.scene.setTint(this.lines[i], 0, 0, 0, 0);
    this.shown = used;
    this.engine.render(this.scene, this.camera);
  }
}
