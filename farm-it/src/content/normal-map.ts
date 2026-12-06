// three's bump maps (height canvases) → tangent-space normal maps for Zorza (+Y green up, glTF convention).
//
// Orientation. three uploads a canvas flipped (CanvasTexture.flipY), so uv v = 0 samples the canvas's bottom row;
// Zorza samples v = 0 at the image's top row, so every canvas is handed to Zorza flipped (textureDescs.ts). The
// normal map is computed directly in that flipped texel space: row r of the result is canvas row S − 1 − r.
//
// Gradient. Sobel (3×3, divided by 8 so a ramp of one unit per texel reads 1) with wrap-around addressing, since
// three samples the bump map with RepeatWrapping. H is the red channel / 255 (three reads `.x` of a NoColorSpace
// texture, i.e. the raw byte).
//
// Encoding. Zorza's tangent frame is T = ∂P/∂u and B = sign·cross(N, T) along −∂P/∂v (tangents.ts). A height field
// h(u, v) tilts the normal to N − ∇h, whose components are (−∂h/∂u) along T and (+∂h/∂v) along B, with v
// increasing down the image. With slopes gx = −a0·∂H/∂col and gy = +a0·∂H/∂row the texel stores the unit normal
// (gx, gy, 1)/√(1 + gx² + gy²): x, y in R, G as (n + 1)/2 · 255, z in B. Zorza reconstructs z from x and y, so
// (x, y)/z = (gx, gy) exactly and normalScale scales that slope linearly (materials.ts derives normalScale).

export function heightToNormalMap(rgba: Uint8ClampedArray | Uint8Array, size: number, gain: number): Uint8ClampedArray {
  // Flipped height field.
  const h = new Float32Array(size * size);
  for (let r = 0; r < size; r++) {
    const src = (size - 1 - r) * size;
    for (let c = 0; c < size; c++) h[r * size + c] = rgba[(src + c) * 4] / 255;
  }
  const at = (r: number, c: number): number => h[((r + size) % size) * size + ((c + size) % size)];
  const out = new Uint8ClampedArray(size * size * 4);
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const dcol =
        (at(r - 1, c + 1) + 2 * at(r, c + 1) + at(r + 1, c + 1) - at(r - 1, c - 1) - 2 * at(r, c - 1) - at(r + 1, c - 1)) / 8;
      const drow =
        (at(r + 1, c - 1) + 2 * at(r + 1, c) + at(r + 1, c + 1) - at(r - 1, c - 1) - 2 * at(r - 1, c) - at(r - 1, c + 1)) / 8;
      const gx = -gain * dcol;
      const gy = gain * drow;
      const l = Math.sqrt(1 + gx * gx + gy * gy);
      const o = (r * size + c) * 4;
      out[o] = Math.round(((gx / l) * 0.5 + 0.5) * 255);
      out[o + 1] = Math.round(((gy / l) * 0.5 + 0.5) * 255);
      out[o + 2] = Math.round(((1 / l) * 0.5 + 0.5) * 255);
      out[o + 3] = 255;
    }
  }
  return out;
}
