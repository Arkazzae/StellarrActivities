// three.js material records (three-shim.ts) → Zorza MaterialDescs.
//
// Field mapping (three r187 → Zorza):
//   color (hex, sRGB)            → baseColorFactor rgb, linear (Color.setHex converts, as three does)
//   transparent + opacity        → alphaMode 'blend', baseColorFactor alpha; opaque otherwise (three ignores alpha)
//   emissive × emissiveIntensity → emissiveFactor (linear)
//   roughness, metalness         → roughnessFactor, metallicFactor
//   side DoubleSide              → doubleSided; BackSide is a flipped mesh winding (encode.ts), not a material flag
//   MeshBasicMaterial            → unlit (base colour × texture × vertex colour × tint)
//   map                          → baseColorTexture, placement texture.repeat/offset → uvScaleOffset
//   bumpMap + bumpScale          → normalTexture (normal-map.ts) and normalScale (derivation below); the bump map's
//                                  own repeat → normalUv when it differs from the map's placement
//   wrapS/wrapT clamp            → wrap 'clamp'
//   envMapIntensity, fog, depthWrite, flatShading → kept in MaterialInfo for the scene (no Zorza field)
//
// normalScale. three's bump mapping (bumpmap_pars_fragment, r187) tilts the normal by
//   bumpScale × (height difference across one screen pixel),
// because it normalises dFdx/dFdy of the surface position. With H the bump texel value in [0, 1], τ the texels
// one pixel covers and ∂H/∂t the height change per texel, the tilt slope is bumpScale·τ·∂H/∂t. The normal map
// stores the unit normal of the slope a0·∂H/∂t (normal-map.ts, a0 = NORMAL_MAP_GAIN), and Zorza's shader turns a
// texel (x, y) into the slope normalScale·(x, y)/z = normalScale·a0·∂H/∂t. Equal slopes give
//   normalScale = bumpScale · τ / a0,   τ = L · k · S,
// with S the bump texture size (256), k the bump texture's repeats per metre of surface (the mesh's uv0 density,
// area-weighted over the submesh, times the bump map's repeat) and L the metres one screen pixel covers. Three's
// tilt therefore changes with camera distance and resolution while a normal map's does not, so L is fixed at a
// reference view: the game's default playing camera on the 10×10 farm, 1600×900 CSS px at DPR 1
// (REFERENCE_PIXEL_METRES). Each mesh that uses a bump material gets its own variant `material@mesh` with its k.

import type { MaterialDesc } from 'zorzajs';
import * as THREE from './three-shim.ts';
import type { CanvasName } from './textures.ts';

/** Colour textures, in content order. */
export const COLOR_TEXTURES: readonly CanvasName[] = [
  'grass', 'soilDry', 'soilWet', 'wood', 'bark', 'cloudVolume', 'mistVolume', 'contactShadow', 'sunflowerDisc',
];
/** Height canvases turned into normal maps, in content order after the colour textures. */
export const NORMAL_TEXTURES: readonly CanvasName[] = ['grassBump', 'soilBump', 'woodBump', 'barkBump'];

export function textureIndexOf(canvas: CanvasName, usage: 'color' | 'normal'): number {
  const i = usage === 'color' ? COLOR_TEXTURES.indexOf(canvas) : NORMAL_TEXTURES.indexOf(canvas);
  if (i < 0) throw new Error(`no ${usage} texture for canvas ${canvas}`);
  return usage === 'color' ? i : COLOR_TEXTURES.length + i;
}

/** Bump canvas size in texels (textures.ts draws every bump canvas at 256²). */
export const BUMP_TEXTURE_SIZE = 256;
/** Slope per unit height change per texel stored in the normal maps (normal-map.ts). */
export const NORMAL_MAP_GAIN = 4;
/**
 * Metres per screen pixel at the reference view: the default playing camera of the 10×10 farm
 * (FarmScene3D.ts:2025–2034: dist = max(8.2, 13.2·1.24 + 3.4) = 19.768, eye at target + dist·(0.58, 0.64, 0.7), so
 * 21.98 m from the target), vertical field of view 40°, 900 CSS px tall at DPR 1:
 * 2 · 21.98 · tan(20°) / 900.
 */
export const REFERENCE_PIXEL_METRES = (2 * 19.768 * Math.hypot(0.58, 0.64, 0.7) * Math.tan((20 * Math.PI) / 180)) / 900;

/** Everything about a material that Zorza's MaterialDesc has no field for, for the scene to use (phase 3). */
export interface MaterialInfo {
  readonly name: string;
  readonly kind: 'MeshStandardMaterial' | 'MeshBasicMaterial';
  /** three's per-material environment intensity (MeshStandardMaterial default 1); null for basic materials. */
  readonly envMapIntensity: number | null;
  readonly fog: boolean;
  readonly depthWrite: boolean;
  readonly flatShading: boolean;
  /** three's bump map, when the material had one: its scale, the mesh's uv density used, τ and the resulting normalScale. */
  readonly bump: { canvas: CanvasName; bumpScale: number; uvPerMetre: number; repeat: number; tau: number; normalScale: number } | null;
  /** What the game changes on this material at run time, and how phase 3 should drive it. */
  readonly runtime: string | null;
}

export interface MaterialOptions {
  /** Registry name. */
  name: string;
  /** uv0 units per metre of the surface that uses the material (needed when it has a bump map). */
  uvPerMetre?: number;
  /** Overrides of the base colour / alpha / emissive, for materials the game recolours (eyes, beams). */
  baseColor?: readonly number[];
  runtime?: string;
}

function placement(tex: THREE.CanvasTexture): [number, number, number, number] {
  return [tex.repeat.x, tex.repeat.y, tex.offset.x, tex.offset.y];
}

export class MaterialTable {
  readonly descs: MaterialDesc[] = [];
  readonly info: MaterialInfo[] = [];
  private readonly byName = new Map<string, number>();

  has(name: string): boolean {
    return this.byName.has(name);
  }

  index(name: string): number {
    const i = this.byName.get(name);
    if (i === undefined) throw new Error(`unknown material ${name}`);
    return i;
  }

  names(): string[] {
    return [...this.byName.keys()];
  }

  /** Adds (or returns the index of) the Zorza material for `m` under `opts.name`. */
  add(m: THREE.Material, opts: MaterialOptions): number {
    const known = this.byName.get(opts.name);
    if (known !== undefined) return known;
    const basic = m.type === 'MeshBasicMaterial';
    const std = m.type === 'MeshStandardMaterial' ? (m as THREE.MeshStandardMaterial) : null;
    const alpha = m.transparent ? m.opacity : 1;
    const base = opts.baseColor ?? [m.color.r, m.color.g, m.color.b, alpha];

    let uvScaleOffset: number[] | undefined;
    let normalUv: number[] | undefined;
    let normalTexture: number | undefined;
    let normalScale = 1;
    let bump: MaterialInfo['bump'] = null;
    if (m.map) uvScaleOffset = placement(m.map);
    if (std && std.bumpMap) {
      const b = std.bumpMap;
      normalTexture = textureIndexOf(b.source as CanvasName, 'normal');
      const bp = placement(b);
      if (!uvScaleOffset) {
        uvScaleOffset = bp;
      } else if (bp[0] !== uvScaleOffset[0] || bp[1] !== uvScaleOffset[1] || bp[2] !== uvScaleOffset[2] || bp[3] !== uvScaleOffset[3]) {
        // bump uv = uv0·bs + bo; placed uv = uv0·ms + mo  ⇒  bump uv = placed·(bs/ms) + bo − mo·bs/ms
        const ax = bp[0] / uvScaleOffset[0], ay = bp[1] / uvScaleOffset[1];
        normalUv = [ax, 0, 0, ay, bp[2] - uvScaleOffset[2] * ax, bp[3] - uvScaleOffset[3] * ay];
      }
      if (opts.uvPerMetre === undefined) throw new Error(`material ${opts.name}: bump map needs the mesh's uv density`);
      const repeat = Math.sqrt(bp[0] * bp[1]);
      const tau = REFERENCE_PIXEL_METRES * opts.uvPerMetre * repeat * BUMP_TEXTURE_SIZE;
      normalScale = (std.bumpScale * tau) / NORMAL_MAP_GAIN;
      bump = { canvas: b.source as CanvasName, bumpScale: std.bumpScale, uvPerMetre: opts.uvPerMetre, repeat, tau, normalScale };
    }
    const tex = m.map ?? (std ? std.bumpMap : null);
    const desc: MaterialDesc = {
      name: opts.name,
      baseColorFactor: [base[0], base[1], base[2], base[3] ?? 1],
      emissiveFactor: std
        ? [std.emissive.r * std.emissiveIntensity, std.emissive.g * std.emissiveIntensity, std.emissive.b * std.emissiveIntensity]
        : [0, 0, 0],
      roughnessFactor: std ? std.roughness : 1,
      metallicFactor: std ? std.metalness : 0,
      normalScale,
      occlusionStrength: 1,
      alphaMode: m.transparent ? 'blend' : m.alphaTest > 0 ? 'mask' : 'opaque',
      alphaCutoff: m.alphaTest || 0.5,
      doubleSided: m.side === THREE.DoubleSide,
      fog: m.fog,
      ...(basic ? { unlit: true } : {}),
      ...(m.map ? { baseColorTexture: textureIndexOf(m.map.source as CanvasName, 'color') } : {}),
      ...(normalTexture !== undefined ? { normalTexture } : {}),
      ...(tex && (tex.wrapS === THREE.ClampToEdgeWrapping || tex.wrapT === THREE.ClampToEdgeWrapping) ? { wrap: 'clamp' as const } : {}),
      ...(uvScaleOffset ? { uvScaleOffset } : {}),
      ...(normalUv ? { normalUv } : {}),
    };
    const i = this.descs.length;
    this.descs.push(desc);
    this.info.push({
      name: opts.name,
      kind: m.type,
      envMapIntensity: std ? std.envMapIntensity : null,
      fog: m.fog,
      depthWrite: m.depthWrite,
      flatShading: std ? std.flatShading : false,
      bump,
      runtime: opts.runtime ?? null,
    });
    this.byName.set(opts.name, i);
    return i;
  }
}
