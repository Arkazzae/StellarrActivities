// farm-it's geometry module: a TypeScript port of the subset of three.js r187 the game's models are built
// with (math, BufferGeometry, the geometry classes, curves/paths/shapes, earcut, mergeGeometries), with three's
// class names, constructor signatures, defaults and arithmetic, so the content code can be a mechanical
// translation of the three.js original and its output is bit-identical to three's.
//
// Ported from three.js r187 (https://github.com/mrdoob/three.js), MIT License, Copyright © 2010-2026 three.js
// authors (./LICENSE-three.txt); earcut from mapbox/earcut v3.0.2, ISC License (see ./earcut.ts).

export {
  clamp, degToRad, euclideanModulo, Euler, lerp, MathUtils, Matrix3, Matrix4, Quaternion, radToDeg, Vector2, Vector3,
} from './math.ts';
export type { AttributeLike, EulerOrder } from './math.ts';
export {
  Color, ColorManagement, LinearSRGBColorSpace, LinearToSRGB, SRGBColorSpace, SRGBToLinear,
} from './color.ts';
export type { ColorSpaceName } from './color.ts';
export {
  arrayNeedsUint32, Box3, BufferAttribute, BufferGeometry, Float32BufferAttribute, Sphere, Uint16BufferAttribute,
  Uint32BufferAttribute,
} from './core.ts';
export type { AttributeArray, GeometryGroup } from './core.ts';
export {
  CatmullRom, CatmullRomCurve3, CubicBezier, CubicBezierCurve, Curve, CurvePath, LineCurve, LineCurve3, Path,
  QuadraticBezier, QuadraticBezierCurve, QuadraticBezierCurve3, Shape,
} from './curves.ts';
export type { CatmullRomCurveType, FrenetFrames } from './curves.ts';
export { Earcut, ShapeUtils } from './shape-utils.ts';
export { default as earcut } from './earcut.ts';
export {
  BoxGeometry, CircleGeometry, ConeGeometry, CylinderGeometry, DodecahedronGeometry, ExtrudeGeometry,
  IcosahedronGeometry, LatheGeometry, OctahedronGeometry, PlaneGeometry, PolyhedronGeometry, RingGeometry,
  ShapeGeometry, SphereGeometry, TorusGeometry, TubeGeometry, WorldUVGenerator,
} from './geometries.ts';
export type { ExtrudeGeometryOptions, UVGenerator } from './geometries.ts';
export { mergeAttributes, mergeGeometries } from './merge.ts';
