// Shared farm canvases → Zorza TextureDescs, in the order materials.ts indexes them. Browser only.
//
// Colour canvases are handed over flipped (imageOrientation 'flipY'), which is what three's CanvasTexture.flipY
// does on upload: uv v = 0 then samples the canvas's bottom row in both renderers, with the same uv0 and the same
// repeat/offset. Bump canvases become normal maps (normal-map.ts), computed already flipped.

import type { TextureDesc } from 'zorzajs';
import type { TextureCanvases } from '../scene/textureSources.ts';
import { COLOR_TEXTURES, NORMAL_MAP_GAIN, NORMAL_TEXTURES } from './materials.ts';
import { heightToNormalMap } from './normal-map.ts';

const DECODE: ImageBitmapOptions = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' };

export async function createTextureDescs(canvases: TextureCanvases): Promise<TextureDesc[]> {
  const out: (TextureDesc & { image: ImageBitmap })[] = [];
  try {
    for (const name of COLOR_TEXTURES) {
      const image = await createImageBitmap(canvases[name], { ...DECODE, imageOrientation: 'flipY' });
      out.push({ name, usage: 'baseColor', colorSpace: 'srgb', image });
    }
    for (const name of NORMAL_TEXTURES) {
      out.push({ name: `${name}.normal`, usage: 'normal', colorSpace: 'linear', image: await normalMapBitmap(canvases[name]) });
    }
    return out;
  } catch (error) {
    for (const { image } of out) image.close();
    throw error;
  }
}

/** The normal map of one height canvas, as pixels (for tests and the gallery) … */
export function normalMapPixels(canvas: HTMLCanvasElement): { pixels: Uint8ClampedArray; size: number } {
  const size = canvas.width;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('no 2d context');
  const src = ctx.getImageData(0, 0, size, size).data;
  return { pixels: heightToNormalMap(src, size, NORMAL_MAP_GAIN), size };
}

/** … and as a bitmap. */
async function normalMapBitmap(canvas: HTMLCanvasElement): Promise<ImageBitmap> {
  const { pixels, size } = normalMapPixels(canvas);
  const data = new ImageData(new Uint8ClampedArray(pixels), size, size);
  return createImageBitmap(data, DECODE);
}
