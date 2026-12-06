// The farm's texture canvases, drawn once at load: painterly meadow grass, tilled soil (dry and
// damp), cedar wood, bark, cobblestone, roof shingles, stream water, the contact-shadow disc, the
// sunflower seed spiral and the atmosphere volume slices. Every drawing is canvas 2D with a fixed
// seed, so both the Zorza content pipeline and the texture records see the same pixels. The webp
// albedo sources then wash over grass, soil, wood and bark through loadFarmTextures.

import { paintAtmosphereVolume } from '../scene/atmosphereVolumes.ts';
import { loadFarmTextures, type TextureCanvases } from '../scene/textureSources.ts';

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  return [c, ctx];
}

function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Draws across wrapped 3x3 offsets so textures tile with ZERO visible seams. */
function drawWrapped(size: number, drawFn: (ox: number, oy: number) => void): void {
  for (let ox = -size; ox <= size; ox += size) {
    for (let oy = -size; oy <= size; oy += size) {
      drawFn(ox, oy);
    }
  }
}

export interface ProceduralTextureSet {
  readonly canvases: TextureCanvases;
  /** Resolves when the webp albedo sources have washed over their canvases. */
  readonly ready: Promise<void>;
}

export function createProceduralTextures(): ProceduralTextureSet {
  const rand = mulberry32(4219);
  const S = 256;

  // 1. Seamless painterly meadow grass albedo + bump.
  const [gCanvas, gCtx] = makeCanvas(S);
  const [gbCanvas, gbCtx] = makeCanvas(S);
  gCtx.fillStyle = '#538e3d';
  gCtx.fillRect(0, 0, S, S);
  gbCtx.fillStyle = '#808080';
  gbCtx.fillRect(0, 0, S, S);

  for (let i = 0; i < 85; i++) {
    const x = rand() * S;
    const y = rand() * S;
    const r = 14 + rand() * 28;
    const fill =
      rand() > 0.5
        ? 'rgba(104, 166, 62, 0.22)'
        : rand() > 0.25
          ? 'rgba(54, 108, 41, 0.22)'
          : 'rgba(136, 179, 72, 0.16)';
    drawWrapped(S, (ox, oy) => {
      gCtx.fillStyle = fill;
      gCtx.beginPath();
      gCtx.arc(x + ox, y + oy, r, 0, Math.PI * 2);
      gCtx.fill();
    });
  }

  for (let i = 0; i < 640; i++) {
    const x = rand() * S;
    const y = rand() * S;
    const len = 5 + rand() * 8;
    const tilt = (rand() - 0.5) * 3.8;
    const stroke =
      rand() > 0.62
        ? 'rgba(134, 194, 76, 0.45)'
        : rand() > 0.3
          ? 'rgba(54, 108, 36, 0.42)'
          : 'rgba(174, 206, 94, 0.28)';
    const bumpStroke = rand() > 0.5 ? '#b4b4b4' : '#585858';
    drawWrapped(S, (ox, oy) => {
      gCtx.strokeStyle = stroke;
      gCtx.lineWidth = 1.35;
      gCtx.beginPath();
      gCtx.moveTo(x + ox, y + oy);
      gCtx.lineTo(x + ox + tilt, y + oy - len);
      gCtx.stroke();

      gbCtx.strokeStyle = bumpStroke;
      gbCtx.lineWidth = 1.25;
      gbCtx.beginPath();
      gbCtx.moveTo(x + ox, y + oy);
      gbCtx.lineTo(x + ox + tilt, y + oy - len);
      gbCtx.stroke();
    });
  }

  for (let i = 0; i < 16; i++) {
    const x = rand() * S;
    const y = rand() * S;
    const dot = rand() > 0.45 ? 'rgba(244, 238, 194, 0.42)' : 'rgba(245, 206, 74, 0.42)';
    drawWrapped(S, (ox, oy) => {
      gCtx.fillStyle = dot;
      gCtx.beginPath();
      gCtx.arc(x + ox, y + oy, 1.5, 0, Math.PI * 2);
      gCtx.fill();
    });
  }

  // 2. Organic crumbly furrowed tilled soil (dry & rich damp loam) + grainy earth bump.
  const [sdCanvas, sdCtx] = makeCanvas(S);
  const [swCanvas, swCtx] = makeCanvas(S);
  const [sbCanvas, sbCtx] = makeCanvas(S);
  sdCtx.fillStyle = '#734d30';
  sdCtx.fillRect(0, 0, S, S);
  swCtx.fillStyle = '#3b2213';
  swCtx.fillRect(0, 0, S, S);
  sbCtx.fillStyle = '#808080';
  sbCtx.fillRect(0, 0, S, S);

  const furrows = 6;
  const band = S / furrows;
  for (let f = 0; f < furrows; f++) {
    const y0 = f * band;
    const dryGrad = sdCtx.createLinearGradient(0, y0, 0, y0 + band);
    dryGrad.addColorStop(0.0, '#54351e');
    dryGrad.addColorStop(0.28, '#7e5536');
    dryGrad.addColorStop(0.5, '#8f6340');
    dryGrad.addColorStop(0.78, '#6a452a');
    dryGrad.addColorStop(1.0, '#4f311b');
    sdCtx.fillStyle = dryGrad;
    sdCtx.fillRect(0, y0, S, band);

    const wetGrad = swCtx.createLinearGradient(0, y0, 0, y0 + band);
    wetGrad.addColorStop(0.0, '#26150b');
    wetGrad.addColorStop(0.3, '#442816');
    wetGrad.addColorStop(0.5, '#52321c');
    wetGrad.addColorStop(0.78, '#361f11');
    wetGrad.addColorStop(1.0, '#231309');
    swCtx.fillStyle = wetGrad;
    swCtx.fillRect(0, y0, S, band);

    const bGrad = sbCtx.createLinearGradient(0, y0, 0, y0 + band);
    bGrad.addColorStop(0.0, '#5a5a5a');
    bGrad.addColorStop(0.45, '#a8a8a8');
    bGrad.addColorStop(0.6, '#9c9c9c');
    bGrad.addColorStop(1.0, '#5a5a5a');
    sbCtx.fillStyle = bGrad;
    sbCtx.fillRect(0, y0, S, band);
  }
  for (let i = 0; i < 820; i++) {
    const x = rand() * S;
    const y = rand() * S;
    const r = 0.9 + rand() * 2.4;
    sdCtx.fillStyle =
      rand() > 0.55
        ? 'rgba(54, 31, 16, 0.36)'
        : rand() > 0.2
          ? 'rgba(156, 114, 76, 0.28)'
          : 'rgba(182, 146, 108, 0.2)';
    sdCtx.beginPath();
    sdCtx.arc(x, y, r, 0, Math.PI * 2);
    sdCtx.fill();

    swCtx.fillStyle =
      rand() > 0.5
        ? 'rgba(20, 10, 5, 0.42)'
        : 'rgba(98, 64, 38, 0.28)';
    swCtx.beginPath();
    swCtx.arc(x, y, r, 0, Math.PI * 2);
    swCtx.fill();

    sbCtx.fillStyle = rand() > 0.5 ? 'rgba(220,220,220,0.28)' : 'rgba(30,30,30,0.32)';
    sbCtx.beginPath();
    sbCtx.arc(x, y, r, 0, Math.PI * 2);
    sbCtx.fill();
  }

  // 3. Warm rustic cedar wood grain (fence rails and posts).
  const [wCanvas, wCtx] = makeCanvas(S);
  const [wbCanvas, wbCtx] = makeCanvas(S);
  wCtx.fillStyle = '#9e6b40';
  wCtx.fillRect(0, 0, S, S);
  wbCtx.fillStyle = '#808080';
  wbCtx.fillRect(0, 0, S, S);
  for (let y = 0; y < S; y += 3) {
    const wave = Math.sin(y * 0.11) * 7;
    wCtx.strokeStyle = rand() > 0.5 ? 'rgba(68, 39, 19, 0.26)' : 'rgba(194, 144, 96, 0.24)';
    wCtx.lineWidth = 1.6 + rand() * 1.3;
    wCtx.beginPath();
    wCtx.moveTo(0, y);
    wCtx.bezierCurveTo(85, y + wave, 170, y - wave, S, y);
    wCtx.stroke();

    wbCtx.strokeStyle = rand() > 0.5 ? '#aeaeae' : '#4e4e4e';
    wbCtx.lineWidth = 1.4;
    wbCtx.beginPath();
    wbCtx.moveTo(0, y);
    wbCtx.bezierCurveTo(85, y + wave, 170, y - wave, S, y);
    wbCtx.stroke();
  }

  // 4. Deep organic tree bark albedo + bump.
  const [bkCanvas, bkCtx] = makeCanvas(S);
  const [bkbCanvas, bkbCtx] = makeCanvas(S);
  bkCtx.fillStyle = '#5c3f28';
  bkCtx.fillRect(0, 0, S, S);
  bkbCtx.fillStyle = '#787878';
  bkbCtx.fillRect(0, 0, S, S);
  for (let x = 0; x < S; x += 4) {
    const sway = (rand() - 0.5) * 6;
    bkCtx.strokeStyle = rand() > 0.45 ? 'rgba(38, 24, 14, 0.42)' : 'rgba(118, 86, 56, 0.34)';
    bkCtx.lineWidth = 2 + rand() * 2.2;
    bkCtx.beginPath();
    bkCtx.moveTo(x, 0);
    bkCtx.quadraticCurveTo(x + sway, S * 0.5, x, S);
    bkCtx.stroke();

    bkbCtx.strokeStyle = rand() > 0.5 ? '#c4c4c4' : '#3a3a3a';
    bkbCtx.lineWidth = 2;
    bkbCtx.beginPath();
    bkbCtx.moveTo(x, 0);
    bkbCtx.quadraticCurveTo(x + sway, S * 0.5, x, S);
    bkbCtx.stroke();
  }

  // 5. Valley stone & cobblestone texture (seamless).
  const [stCanvas, stCtx] = makeCanvas(S);
  const [stbCanvas, stbCtx] = makeCanvas(S);
  stCtx.fillStyle = '#7c766b';
  stCtx.fillRect(0, 0, S, S);
  stbCtx.fillStyle = '#7c7c7c';
  stbCtx.fillRect(0, 0, S, S);
  for (let i = 0; i < 120; i++) {
    const x = rand() * S;
    const y = rand() * S;
    const w = 14 + rand() * 32;
    const h = 10 + rand() * 22;
    const shade = Math.floor(94 + rand() * 54);
    const col = `rgb(${shade + 8}, ${shade + 2}, ${shade - 8})`;
    const bcol = `rgb(${shade + 22}, ${shade + 22}, ${shade + 22})`;
    drawWrapped(S, (ox, oy) => {
      stCtx.fillStyle = col;
      stCtx.fillRect(x + ox, y + oy, w, h);
      stbCtx.fillStyle = bcol;
      stbCtx.fillRect(x + ox, y + oy, w, h);
    });
  }

  // 6. Barn roof shingles.
  const [rCanvas, rCtx] = makeCanvas(S);
  rCtx.fillStyle = '#91392b';
  rCtx.fillRect(0, 0, S, S);
  for (let row = 0; row < 16; row++) {
    const y = row * 16;
    rCtx.fillStyle = row % 2 === 0 ? 'rgba(62, 20, 15, 0.25)' : 'rgba(182, 84, 62, 0.18)';
    rCtx.fillRect(0, y, S, 15);
    rCtx.strokeStyle = 'rgba(42, 14, 10, 0.45)';
    rCtx.lineWidth = 1.5;
    rCtx.beginPath();
    rCtx.moveTo(0, y + 15);
    rCtx.lineTo(S, y + 15);
    rCtx.stroke();
  }

  // 7. Sparkling valley stream water texture (seamless).
  const [waCanvas, waCtx] = makeCanvas(S);
  waCtx.fillStyle = '#3f95c4';
  waCtx.fillRect(0, 0, S, S);
  for (let i = 0; i < 95; i++) {
    const x = rand() * S;
    const y = rand() * S;
    const w = 18 + rand() * 34;
    const stroke = rand() > 0.5 ? 'rgba(176, 232, 255, 0.34)' : 'rgba(34, 102, 148, 0.32)';
    drawWrapped(S, (ox, oy) => {
      waCtx.strokeStyle = stroke;
      waCtx.lineWidth = 2.2;
      waCtx.beginPath();
      waCtx.moveTo(x + ox, y + oy);
      waCtx.quadraticCurveTo(x + ox + w * 0.5, y + oy - 4, x + ox + w, y + oy);
      waCtx.stroke();
    });
  }

  // 8. Soft radial contact shadow disc.
  const [shCanvas, shCtx] = makeCanvas(128);
  const shGrad = shCtx.createRadialGradient(64, 64, 6, 64, 64, 62);
  shGrad.addColorStop(0, 'rgba(14, 20, 12, 0.62)');
  shGrad.addColorStop(0.55, 'rgba(14, 20, 12, 0.26)');
  shGrad.addColorStop(1, 'rgba(14, 20, 12, 0.0)');
  shCtx.fillStyle = shGrad;
  shCtx.fillRect(0, 0, 128, 128);

  // 9. Sunflower seed disc Fibonacci spiral.
  const [sfCanvas, sfCtx] = makeCanvas(128);
  sfCtx.fillStyle = '#382211';
  sfCtx.fillRect(0, 0, 128, 128);
  const goldenAngle = 2.3999632;
  for (let i = 0; i < 190; i++) {
    const rad = Math.sqrt(i / 190) * 57;
    const ang = i * goldenAngle;
    const x = 64 + Math.cos(ang) * rad;
    const y = 64 + Math.sin(ang) * rad;
    sfCtx.fillStyle = i % 3 === 0 ? '#6e4722' : i % 5 === 0 ? '#4d3014' : '#241408';
    sfCtx.beginPath();
    sfCtx.arc(x, y, 2.2, 0, Math.PI * 2);
    sfCtx.fill();
  }

  // Placeholders the material table references but never samples beyond a single texel.
  const [tuftCanvas] = makeCanvas(1);
  const [footpathCanvas] = makeCanvas(1);
  const [canopyCanvas, canopyCtx] = makeCanvas(1);
  canopyCtx.fillStyle = '#fff';
  canopyCtx.fillRect(0, 0, 1, 1);
  const [waterHeight, waterHeightCtx] = makeCanvas(S);
  waterHeightCtx.fillStyle = '#808080';
  waterHeightCtx.fillRect(0, 0, S, S);

  const cloudCanvas = document.createElement('canvas');
  const mistCanvas = document.createElement('canvas');
  paintAtmosphereVolume(cloudCanvas, 'cloud');
  paintAtmosphereVolume(mistCanvas, 'mist');

  const canvases: TextureCanvases = {
    grass: gCanvas, grassBump: gbCanvas, grassTuft: tuftCanvas, footpath: footpathCanvas,
    soilDry: sdCanvas, soilWet: swCanvas, soilBump: sbCanvas,
    wood: wCanvas, woodBump: wbCanvas, bark: bkCanvas, barkBump: bkbCanvas, stone: stCanvas, stoneBump: stbCanvas,
    canopy: canopyCanvas, roof: rCanvas, water: waCanvas, waterBump: waterHeight,
    contactShadow: shCanvas, sunflowerDisc: sfCanvas, cloudVolume: cloudCanvas, mistVolume: mistCanvas,
  };

  return { canvases, ready: loadFarmTextures(canvases) };
}