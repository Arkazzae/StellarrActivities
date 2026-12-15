import meadow from './textures/woodland/meadow.webp';
import loam from './textures/woodland/loam.webp';
import timber from './textures/woodland/timber.webp';
import bark from './textures/woodland/bark.webp';

const farmTextures = {
  grass: { url: meadow, height: 'grassBump', wash: 'rgba(44,88,64,0.20)' },
  soilDry: { url: loam, height: 'soilBump' },
  wood: { url: timber, height: 'woodBump', wash: 'rgba(71,62,47,0.23)' },
  bark: { url: bark, height: 'barkBump' },
} as const;

export type TextureCanvases = Record<keyof typeof farmTextures
  | 'grassBump' | 'soilWet' | 'soilBump' | 'woodBump' | 'barkBump'
  | 'grassTuft' | 'footpath' | 'stone' | 'stoneBump' | 'canopy' | 'roof' | 'water' | 'waterBump'
  | 'cloudVolume' | 'mistVolume' | 'contactShadow' | 'sunflowerDisc', HTMLCanvasElement>;
export type CanvasName = keyof TextureCanvases;

/** Feather the seam of each generated tile while retaining its brushwork in the interior. */
function featherEdges(ctx: CanvasRenderingContext2D, size: number): void {
  const image = ctx.getImageData(0, 0, size, size);
  const { data } = image;
  const band = 12;
  for (const [step, stride] of [[4, 4 * size], [4 * size, 4]]) {
    for (let distance = 0; distance < band; distance++) {
      const blend = 0.5 * (1 - distance / band) ** 2;
      const first = distance * step;
      const opposite = (size - 1 - distance) * step;
      for (let offset = 0; offset < size * stride; offset += stride) {
        for (let channel = 0; channel < 3; channel++) {
          const a = first + offset + channel;
          const b = opposite + offset + channel;
          const shift = (data[b] - data[a]) * blend;
          data[a] += shift;
          data[b] -= shift;
        }
      }
    }
  }
  ctx.putImageData(image, 0, 0);
}

function makeHeight(source: HTMLCanvasElement, target: HTMLCanvasElement): void {
  const ctx = target.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(source, 0, 0, target.width, target.height);
  const image = ctx.getImageData(0, 0, target.width, target.height);
  const { data } = image;
  for (let i = 0; i < data.length; i += 4) {
    const height = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
    data[i] = data[i + 1] = data[i + 2] = height;
  }
  ctx.putImageData(image, 0, 0);
}

/** Load the same albedo and surface relief for both renderers. Each map has a procedural backup. */
export async function loadFarmTextures(canvases: TextureCanvases): Promise<void> {
  await Promise.all(Object.entries(farmTextures).map(async ([name, material]) => {
    const image = new Image();
    // Stellarr serves package assets across the opaque frame boundary. The canvas
    // must remain readable for featherEdges and the height maps.
    image.crossOrigin = 'anonymous';
    image.src = material.url;
    try {
      await image.decode();
    } catch (error) {
      console.warn(`Farm It could not load its ${name} texture.`, error);
      return;
    }

    const canvas = canvases[name as keyof typeof farmTextures];
    const size = image.naturalWidth;
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(image, 0, 0);
    if ('wash' in material) {
      ctx.globalCompositeOperation = 'source-atop';
      ctx.fillStyle = material.wash;
      ctx.fillRect(0, 0, size, size);
      ctx.globalCompositeOperation = 'source-over';
    }
    featherEdges(ctx, size);
    makeHeight(canvas, canvases[material.height]);

    if (name === 'soilDry') {
      const wet = canvases.soilWet;
      wet.width = wet.height = size;
      const wetCtx = wet.getContext('2d', { willReadFrequently: true })!;
      wetCtx.drawImage(canvas, 0, 0);
      wetCtx.globalCompositeOperation = 'multiply';
      wetCtx.fillStyle = '#9b8d84';
      wetCtx.fillRect(0, 0, size, size);
    }
  }));
}
