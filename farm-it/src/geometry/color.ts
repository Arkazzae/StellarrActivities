// Ported from three.js r187 (https://github.com/mrdoob/three.js), MIT License,
// Copyright © 2010-2026 three.js authors. Full MIT text: ./LICENSE-three.txt (three's LICENSE).
//
// three's Color with ColorManagement enabled and the working colour space Linear sRGB
// (src/math/Color.js, src/math/ColorManagement.js). Only sRGB and Linear sRGB exist here; they share
// primaries, so a conversion is the transfer function alone, exactly as ColorManagement.convert does it.

import { clamp } from './math.ts';
import type { AttributeLike, Matrix3, Vector3 } from './math.ts';

export const SRGBColorSpace = 'srgb';
export const LinearSRGBColorSpace = 'srgb-linear';
export type ColorSpaceName = typeof SRGBColorSpace | typeof LinearSRGBColorSpace;

export function SRGBToLinear(c: number): number {
  return (c < 0.04045) ? c * 0.0773993808 : Math.pow(c * 0.9478672986 + 0.0521327014, 2.4);
}

export function LinearToSRGB(c: number): number {
  return (c < 0.0031308) ? c * 12.92 : 1.055 * (Math.pow(c, 0.41666)) - 0.055;
}

interface RGB { r: number; g: number; b: number }

export const ColorManagement = {
  enabled: true,
  workingColorSpace: LinearSRGBColorSpace as ColorSpaceName,
  convert<T extends RGB>(color: T, sourceColorSpace: ColorSpaceName, targetColorSpace: ColorSpaceName): T {
    if (this.enabled === false || sourceColorSpace === targetColorSpace || !sourceColorSpace || !targetColorSpace) {
      return color;
    }
    if (sourceColorSpace === SRGBColorSpace) {
      color.r = SRGBToLinear(color.r);
      color.g = SRGBToLinear(color.g);
      color.b = SRGBToLinear(color.b);
    }
    // Both spaces have Rec. 709 primaries: no matrix step.
    if (targetColorSpace === SRGBColorSpace) {
      color.r = LinearToSRGB(color.r);
      color.g = LinearToSRGB(color.g);
      color.b = LinearToSRGB(color.b);
    }
    return color;
  },
  workingToColorSpace<T extends RGB>(color: T, targetColorSpace: ColorSpaceName): T {
    return this.convert(color, this.workingColorSpace, targetColorSpace);
  },
  colorSpaceToWorking<T extends RGB>(color: T, sourceColorSpace: ColorSpaceName): T {
    return this.convert(color, sourceColorSpace, this.workingColorSpace);
  },
};

export class Color {
  readonly isColor = true;
  r = 1;
  g = 1;
  b = 1;

  constructor(r?: number | Color, g?: number, b?: number) {
    this.set(r, g, b);
  }

  set(r?: number | Color, g?: number, b?: number): this {
    if (g === undefined && b === undefined) {
      const value = r;
      if (value && typeof value === 'object' && (value as Color).isColor) {
        this.copy(value as Color);
      } else if (typeof value === 'number') {
        this.setHex(value);
      }
    } else {
      this.setRGB(r as number, g as number, b as number);
    }
    return this;
  }

  setScalar(scalar: number): this {
    this.r = scalar;
    this.g = scalar;
    this.b = scalar;
    return this;
  }

  setHex(hex: number, colorSpace: ColorSpaceName = SRGBColorSpace): this {
    hex = Math.floor(hex);
    this.r = (hex >> 16 & 255) / 255;
    this.g = (hex >> 8 & 255) / 255;
    this.b = (hex & 255) / 255;
    ColorManagement.colorSpaceToWorking(this, colorSpace);
    return this;
  }

  setRGB(r: number, g: number, b: number, colorSpace: ColorSpaceName = ColorManagement.workingColorSpace): this {
    this.r = r;
    this.g = g;
    this.b = b;
    ColorManagement.colorSpaceToWorking(this, colorSpace);
    return this;
  }

  clone(): Color {
    return new Color(this.r, this.g, this.b);
  }

  copy(color: RGB): this {
    this.r = color.r;
    this.g = color.g;
    this.b = color.b;
    return this;
  }

  copySRGBToLinear(color: RGB): this {
    this.r = SRGBToLinear(color.r);
    this.g = SRGBToLinear(color.g);
    this.b = SRGBToLinear(color.b);
    return this;
  }

  copyLinearToSRGB(color: RGB): this {
    this.r = LinearToSRGB(color.r);
    this.g = LinearToSRGB(color.g);
    this.b = LinearToSRGB(color.b);
    return this;
  }

  convertSRGBToLinear(): this {
    this.copySRGBToLinear(this);
    return this;
  }

  convertLinearToSRGB(): this {
    this.copyLinearToSRGB(this);
    return this;
  }

  getHex(colorSpace: ColorSpaceName = SRGBColorSpace): number {
    ColorManagement.workingToColorSpace(_color.copy(this), colorSpace);
    return Math.round(clamp(_color.r * 255, 0, 255)) * 65536 + Math.round(clamp(_color.g * 255, 0, 255)) * 256 + Math.round(clamp(_color.b * 255, 0, 255));
  }

  getHexString(colorSpace: ColorSpaceName = SRGBColorSpace): string {
    return ('000000' + this.getHex(colorSpace).toString(16)).slice(-6);
  }

  getRGB(target: RGB, colorSpace: ColorSpaceName = ColorManagement.workingColorSpace): RGB {
    ColorManagement.workingToColorSpace(_color.copy(this), colorSpace);
    target.r = _color.r;
    target.g = _color.g;
    target.b = _color.b;
    return target;
  }

  add(color: RGB): this {
    this.r += color.r;
    this.g += color.g;
    this.b += color.b;
    return this;
  }

  addColors(color1: RGB, color2: RGB): this {
    this.r = color1.r + color2.r;
    this.g = color1.g + color2.g;
    this.b = color1.b + color2.b;
    return this;
  }

  addScalar(s: number): this {
    this.r += s;
    this.g += s;
    this.b += s;
    return this;
  }

  sub(color: RGB): this {
    this.r = Math.max(0, this.r - color.r);
    this.g = Math.max(0, this.g - color.g);
    this.b = Math.max(0, this.b - color.b);
    return this;
  }

  multiply(color: RGB): this {
    this.r *= color.r;
    this.g *= color.g;
    this.b *= color.b;
    return this;
  }

  multiplyScalar(s: number): this {
    this.r *= s;
    this.g *= s;
    this.b *= s;
    return this;
  }

  lerp(color: RGB, alpha: number): this {
    this.r += (color.r - this.r) * alpha;
    this.g += (color.g - this.g) * alpha;
    this.b += (color.b - this.b) * alpha;
    return this;
  }

  lerpColors(color1: RGB, color2: RGB, alpha: number): this {
    this.r = color1.r + (color2.r - color1.r) * alpha;
    this.g = color1.g + (color2.g - color1.g) * alpha;
    this.b = color1.b + (color2.b - color1.b) * alpha;
    return this;
  }

  setFromVector3(v: Vector3): this {
    this.r = v.x;
    this.g = v.y;
    this.b = v.z;
    return this;
  }

  applyMatrix3(m: Matrix3): this {
    const r = this.r, g = this.g, b = this.b;
    const e = m.elements;
    this.r = e[0] * r + e[3] * g + e[6] * b;
    this.g = e[1] * r + e[4] * g + e[7] * b;
    this.b = e[2] * r + e[5] * g + e[8] * b;
    return this;
  }

  equals(c: RGB): boolean {
    return (c.r === this.r) && (c.g === this.g) && (c.b === this.b);
  }

  fromArray(array: ArrayLike<number>, offset = 0): this {
    this.r = array[offset];
    this.g = array[offset + 1];
    this.b = array[offset + 2];
    return this;
  }

  toArray(array: number[] = [], offset = 0): number[] {
    array[offset] = this.r;
    array[offset + 1] = this.g;
    array[offset + 2] = this.b;
    return array;
  }

  fromBufferAttribute(attribute: AttributeLike, index: number): this {
    this.r = attribute.getX(index);
    this.g = attribute.getY(index);
    this.b = attribute.getZ(index);
    return this;
  }

  *[Symbol.iterator](): Generator<number> {
    yield this.r;
    yield this.g;
    yield this.b;
  }
}

const _color = /*@__PURE__*/ new Color();
