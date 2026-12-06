// Ported from three.js r187 (https://github.com/mrdoob/three.js), MIT License,
// Copyright © 2010-2026 three.js authors. Full MIT text: ./LICENSE-three.txt (three's LICENSE).
//
// Curves and paths (src/extras/core/Curve.js, CurvePath.js, Path.js, Shape.js, Interpolations.js and
// src/extras/curves/{CatmullRomCurve3,CubicBezierCurve,QuadraticBezierCurve,QuadraticBezierCurve3,LineCurve,
// LineCurve3}.js). Not ported: EllipseCurve, ArcCurve, SplineCurve and the Path methods that need them
// (arc, absarc, ellipse, absellipse, splineThru); farm-it draws no arcs or splines in shapes.

import { clamp, Matrix4, Vector2, Vector3 } from './math.ts';

type CurveVector = Vector2 | Vector3;

// ---------------------------------------------------------------------------
// Interpolations

export function CatmullRom(t: number, p0: number, p1: number, p2: number, p3: number): number {
  const v0 = (p2 - p0) * 0.5;
  const v1 = (p3 - p1) * 0.5;
  const t2 = t * t;
  const t3 = t * t2;
  return (2 * p1 - 2 * p2 + v0 + v1) * t3 + (-3 * p1 + 3 * p2 - 2 * v0 - v1) * t2 + v0 * t + p1;
}

function QuadraticBezierP0(t: number, p: number): number {
  const k = 1 - t;
  return k * k * p;
}

function QuadraticBezierP1(t: number, p: number): number {
  return 2 * (1 - t) * t * p;
}

function QuadraticBezierP2(t: number, p: number): number {
  return t * t * p;
}

export function QuadraticBezier(t: number, p0: number, p1: number, p2: number): number {
  return QuadraticBezierP0(t, p0) + QuadraticBezierP1(t, p1) +
    QuadraticBezierP2(t, p2);
}

function CubicBezierP0(t: number, p: number): number {
  const k = 1 - t;
  return k * k * k * p;
}

function CubicBezierP1(t: number, p: number): number {
  const k = 1 - t;
  return 3 * k * k * t * p;
}

function CubicBezierP2(t: number, p: number): number {
  return 3 * (1 - t) * t * t * p;
}

function CubicBezierP3(t: number, p: number): number {
  return t * t * t * p;
}

export function CubicBezier(t: number, p0: number, p1: number, p2: number, p3: number): number {
  return CubicBezierP0(t, p0) + CubicBezierP1(t, p1) + CubicBezierP2(t, p2) +
    CubicBezierP3(t, p3);
}

// ---------------------------------------------------------------------------
// Curve

export interface FrenetFrames {
  tangents: Vector3[];
  normals: Vector3[];
  binormals: Vector3[];
}

export abstract class Curve<T extends CurveVector = CurveVector> {
  type = 'Curve';
  arcLengthDivisions = 200;
  needsUpdate = false;
  cacheArcLengths: number[] | null = null;

  abstract getPoint(t: number, optionalTarget?: T): T;

  getPointAt(u: number, optionalTarget?: T): T {
    const t = this.getUtoTmapping(u);
    return this.getPoint(t, optionalTarget);
  }

  getPoints(divisions = 5): T[] {
    const points: T[] = [];
    for (let d = 0; d <= divisions; d++) {
      points.push(this.getPoint(d / divisions));
    }
    return points;
  }

  getSpacedPoints(divisions = 5): T[] {
    const points: T[] = [];
    for (let d = 0; d <= divisions; d++) {
      points.push(this.getPointAt(d / divisions));
    }
    return points;
  }

  getLength(): number {
    const lengths = this.getLengths();
    return lengths[lengths.length - 1];
  }

  getLengths(divisions = this.arcLengthDivisions): number[] {
    if (this.cacheArcLengths &&
      (this.cacheArcLengths.length === divisions + 1) &&
      !this.needsUpdate) {
      return this.cacheArcLengths;
    }
    this.needsUpdate = false;
    const cache: number[] = [];
    let current: T, last = this.getPoint(0);
    let sum = 0;
    cache.push(0);
    for (let p = 1; p <= divisions; p++) {
      current = this.getPoint(p / divisions);
      sum += (current as any).distanceTo(last);
      cache.push(sum);
      last = current;
    }
    this.cacheArcLengths = cache;
    return cache; // { sums: cache, sum: sum }; Sum is in the last element.
  }

  updateArcLengths(): void {
    this.needsUpdate = true;
    this.getLengths();
  }

  getUtoTmapping(u: number, distance: number | null = null): number {
    const arcLengths = this.getLengths();
    let i = 0;
    const il = arcLengths.length;
    let targetArcLength: number; // The targeted u distance value to get
    if (distance) {
      targetArcLength = distance;
    } else {
      targetArcLength = u * arcLengths[il - 1];
    }
    let low = 0, high = il - 1, comparison: number;
    while (low <= high) {
      i = Math.floor(low + (high - low) / 2);
      comparison = arcLengths[i] - targetArcLength;
      if (comparison < 0) {
        low = i + 1;
      } else if (comparison > 0) {
        high = i - 1;
      } else {
        high = i;
        break;
      }
    }
    i = high;
    if (arcLengths[i] === targetArcLength) {
      return i / (il - 1);
    }
    const lengthBefore = arcLengths[i];
    const lengthAfter = arcLengths[i + 1];
    const segmentLength = lengthAfter - lengthBefore;
    const segmentFraction = (targetArcLength - lengthBefore) / segmentLength;
    const t = (i + segmentFraction) / (il - 1);
    return t;
  }

  getTangent(t: number, optionalTarget?: T): T {
    const delta = 0.0001;
    let t1 = t - delta;
    let t2 = t + delta;
    if (t1 < 0) t1 = 0;
    if (t2 > 1) t2 = 1;
    const pt1 = this.getPoint(t1);
    const pt2 = this.getPoint(t2);
    const tangent = optionalTarget || (((pt1 as Vector2).isVector2) ? new Vector2() : new Vector3()) as T;
    (tangent as any).copy(pt2).sub(pt1).normalize();
    return tangent;
  }

  getTangentAt(u: number, optionalTarget?: T): T {
    const t = this.getUtoTmapping(u);
    return this.getTangent(t, optionalTarget);
  }

  computeFrenetFrames(segments: number, closed = false): FrenetFrames {
    const normal = new Vector3();
    const tangents: Vector3[] = [];
    const normals: Vector3[] = [];
    const binormals: Vector3[] = [];
    const vec = new Vector3();
    const mat = new Matrix4();
    for (let i = 0; i <= segments; i++) {
      const u = i / segments;
      tangents[i] = (this as unknown as Curve<Vector3>).getTangentAt(u, new Vector3());
    }
    normals[0] = new Vector3();
    binormals[0] = new Vector3();
    let min = Number.MAX_VALUE;
    const tx = Math.abs(tangents[0].x);
    const ty = Math.abs(tangents[0].y);
    const tz = Math.abs(tangents[0].z);
    if (tx <= min) {
      min = tx;
      normal.set(1, 0, 0);
    }
    if (ty <= min) {
      min = ty;
      normal.set(0, 1, 0);
    }
    if (tz <= min) {
      normal.set(0, 0, 1);
    }
    vec.crossVectors(tangents[0], normal).normalize();
    normals[0].crossVectors(tangents[0], vec);
    binormals[0].crossVectors(tangents[0], normals[0]);
    for (let i = 1; i <= segments; i++) {
      normals[i] = normals[i - 1].clone();
      binormals[i] = binormals[i - 1].clone();
      vec.crossVectors(tangents[i - 1], tangents[i]);
      if (vec.length() > Number.EPSILON) {
        vec.normalize();
        const theta = Math.acos(clamp(tangents[i - 1].dot(tangents[i]), -1, 1)); // clamp for floating pt errors
        normals[i].applyMatrix4(mat.makeRotationAxis(vec, theta));
      }
      binormals[i].crossVectors(tangents[i], normals[i]);
    }
    if (closed === true) {
      let theta = Math.acos(clamp(normals[0].dot(normals[segments]), -1, 1));
      theta /= segments;
      if (tangents[0].dot(vec.crossVectors(normals[0], normals[segments])) > 0) {
        theta = -theta;
      }
      for (let i = 1; i <= segments; i++) {
        normals[i].applyMatrix4(mat.makeRotationAxis(tangents[i], theta * i));
        binormals[i].crossVectors(tangents[i], normals[i]);
      }
    }
    return {
      tangents: tangents,
      normals: normals,
      binormals: binormals,
    };
  }
}

// ---------------------------------------------------------------------------
// CatmullRomCurve3

interface CubicPolyT {
  initCatmullRom(x0: number, x1: number, x2: number, x3: number, tension: number): void;
  initNonuniformCatmullRom(x0: number, x1: number, x2: number, x3: number, dt0: number, dt1: number, dt2: number): void;
  calc(t: number): number;
}

function CubicPoly(): CubicPolyT {
  let c0 = 0, c1 = 0, c2 = 0, c3 = 0;

  // Compute coefficients for a cubic polynomial p(s) = c0 + c1*s + c2*s^2 + c3*s^3
  // such that p(0) = x0, p(1) = x1 and p'(0) = t0, p'(1) = t1.
  function init(x0: number, x1: number, t0: number, t1: number): void {
    c0 = x0;
    c1 = t0;
    c2 = -3 * x0 + 3 * x1 - 2 * t0 - t1;
    c3 = 2 * x0 - 2 * x1 + t0 + t1;
  }

  return {
    initCatmullRom: function (x0, x1, x2, x3, tension) {
      init(x1, x2, tension * (x2 - x0), tension * (x3 - x1));
    },
    initNonuniformCatmullRom: function (x0, x1, x2, x3, dt0, dt1, dt2) {
      // compute tangents when parameterized in [t1,t2]
      let t1 = (x1 - x0) / dt0 - (x2 - x0) / (dt0 + dt1) + (x2 - x1) / dt1;
      let t2 = (x2 - x1) / dt1 - (x3 - x1) / (dt1 + dt2) + (x3 - x2) / dt2;
      // rescale tangents for parametrization in [0,1]
      t1 *= dt1;
      t2 *= dt1;
      init(x1, x2, t1, t2);
    },
    calc: function (t) {
      const t2 = t * t;
      const t3 = t2 * t;
      return c0 + c1 * t + c2 * t2 + c3 * t3;
    },
  };
}

const tmp = /*@__PURE__*/ new Vector3();
const tmp2 = /*@__PURE__*/ new Vector3();
const px = /*@__PURE__*/ CubicPoly();
const py = /*@__PURE__*/ CubicPoly();
const pz = /*@__PURE__*/ CubicPoly();

export type CatmullRomCurveType = 'centripetal' | 'chordal' | 'catmullrom';

export class CatmullRomCurve3 extends Curve<Vector3> {
  readonly isCatmullRomCurve3 = true;
  points: Vector3[];
  closed: boolean;
  curveType: CatmullRomCurveType;
  tension: number;

  constructor(points: Vector3[] = [], closed = false, curveType: CatmullRomCurveType = 'centripetal', tension = 0.5) {
    super();
    this.type = 'CatmullRomCurve3';
    this.points = points;
    this.closed = closed;
    this.curveType = curveType;
    this.tension = tension;
  }

  getPoint(t: number, optionalTarget = new Vector3()): Vector3 {
    const point = optionalTarget;
    const points = this.points;
    const l = points.length;
    const p = (l - (this.closed ? 0 : 1)) * t;
    let intPoint = Math.floor(p);
    let weight = p - intPoint;
    if (this.closed) {
      intPoint += intPoint > 0 ? 0 : (Math.floor(Math.abs(intPoint) / l) + 1) * l;
    } else if (weight === 0 && intPoint === l - 1) {
      intPoint = l - 2;
      weight = 1;
    }
    let p0: Vector3, p3: Vector3; // 4 points (p1 & p2 defined below)
    if (this.closed || intPoint > 0) {
      p0 = points[(intPoint - 1) % l];
    } else {
      // extrapolate first point
      tmp2.subVectors(points[0], points[1]).add(points[0]);
      p0 = tmp2;
    }
    const p1 = points[intPoint % l];
    const p2 = points[(intPoint + 1) % l];
    if (this.closed || intPoint + 2 < l) {
      p3 = points[(intPoint + 2) % l];
    } else {
      // extrapolate last point
      tmp.subVectors(points[l - 1], points[l - 2]).add(points[l - 1]);
      p3 = tmp;
    }
    if (this.curveType === 'centripetal' || this.curveType === 'chordal') {
      // init Centripetal / Chordal Catmull-Rom
      const pow = this.curveType === 'chordal' ? 0.5 : 0.25;
      let dt0 = Math.pow(p0.distanceToSquared(p1), pow);
      let dt1 = Math.pow(p1.distanceToSquared(p2), pow);
      let dt2 = Math.pow(p2.distanceToSquared(p3), pow);
      // safety check for repeated points
      if (dt1 < 1e-4) dt1 = 1.0;
      if (dt0 < 1e-4) dt0 = dt1;
      if (dt2 < 1e-4) dt2 = dt1;
      px.initNonuniformCatmullRom(p0.x, p1.x, p2.x, p3.x, dt0, dt1, dt2);
      py.initNonuniformCatmullRom(p0.y, p1.y, p2.y, p3.y, dt0, dt1, dt2);
      pz.initNonuniformCatmullRom(p0.z, p1.z, p2.z, p3.z, dt0, dt1, dt2);
    } else if (this.curveType === 'catmullrom') {
      px.initCatmullRom(p0.x, p1.x, p2.x, p3.x, this.tension);
      py.initCatmullRom(p0.y, p1.y, p2.y, p3.y, this.tension);
      pz.initCatmullRom(p0.z, p1.z, p2.z, p3.z, this.tension);
    }
    point.set(
      px.calc(weight),
      py.calc(weight),
      pz.calc(weight),
    );
    return point;
  }
}

// ---------------------------------------------------------------------------
// Simple curves

export class CubicBezierCurve extends Curve<Vector2> {
  readonly isCubicBezierCurve = true;
  v0: Vector2;
  v1: Vector2;
  v2: Vector2;
  v3: Vector2;

  constructor(v0 = new Vector2(), v1 = new Vector2(), v2 = new Vector2(), v3 = new Vector2()) {
    super();
    this.type = 'CubicBezierCurve';
    this.v0 = v0;
    this.v1 = v1;
    this.v2 = v2;
    this.v3 = v3;
  }

  getPoint(t: number, optionalTarget = new Vector2()): Vector2 {
    const point = optionalTarget;
    const v0 = this.v0, v1 = this.v1, v2 = this.v2, v3 = this.v3;
    point.set(
      CubicBezier(t, v0.x, v1.x, v2.x, v3.x),
      CubicBezier(t, v0.y, v1.y, v2.y, v3.y),
    );
    return point;
  }
}

export class QuadraticBezierCurve extends Curve<Vector2> {
  readonly isQuadraticBezierCurve = true;
  v0: Vector2;
  v1: Vector2;
  v2: Vector2;

  constructor(v0 = new Vector2(), v1 = new Vector2(), v2 = new Vector2()) {
    super();
    this.type = 'QuadraticBezierCurve';
    this.v0 = v0;
    this.v1 = v1;
    this.v2 = v2;
  }

  getPoint(t: number, optionalTarget = new Vector2()): Vector2 {
    const point = optionalTarget;
    const v0 = this.v0, v1 = this.v1, v2 = this.v2;
    point.set(
      QuadraticBezier(t, v0.x, v1.x, v2.x),
      QuadraticBezier(t, v0.y, v1.y, v2.y),
    );
    return point;
  }
}

export class QuadraticBezierCurve3 extends Curve<Vector3> {
  readonly isQuadraticBezierCurve3 = true;
  v0: Vector3;
  v1: Vector3;
  v2: Vector3;

  constructor(v0 = new Vector3(), v1 = new Vector3(), v2 = new Vector3()) {
    super();
    this.type = 'QuadraticBezierCurve3';
    this.v0 = v0;
    this.v1 = v1;
    this.v2 = v2;
  }

  getPoint(t: number, optionalTarget = new Vector3()): Vector3 {
    const point = optionalTarget;
    const v0 = this.v0, v1 = this.v1, v2 = this.v2;
    point.set(
      QuadraticBezier(t, v0.x, v1.x, v2.x),
      QuadraticBezier(t, v0.y, v1.y, v2.y),
      QuadraticBezier(t, v0.z, v1.z, v2.z),
    );
    return point;
  }
}

export class LineCurve extends Curve<Vector2> {
  readonly isLineCurve = true;
  v1: Vector2;
  v2: Vector2;

  constructor(v1 = new Vector2(), v2 = new Vector2()) {
    super();
    this.type = 'LineCurve';
    this.v1 = v1;
    this.v2 = v2;
  }

  getPoint(t: number, optionalTarget = new Vector2()): Vector2 {
    const point = optionalTarget;
    if (t === 1) {
      point.copy(this.v2);
    } else {
      point.copy(this.v2).sub(this.v1);
      point.multiplyScalar(t).add(this.v1);
    }
    return point;
  }

  // Line curve is linear, so we can overwrite default getPointAt
  getPointAt(u: number, optionalTarget?: Vector2): Vector2 {
    return this.getPoint(u, optionalTarget);
  }

  getTangent(_t: number, optionalTarget = new Vector2()): Vector2 {
    return optionalTarget.subVectors(this.v2, this.v1).normalize();
  }

  getTangentAt(u: number, optionalTarget?: Vector2): Vector2 {
    return this.getTangent(u, optionalTarget);
  }
}

export class LineCurve3 extends Curve<Vector3> {
  readonly isLineCurve3 = true;
  v1: Vector3;
  v2: Vector3;

  constructor(v1 = new Vector3(), v2 = new Vector3()) {
    super();
    this.type = 'LineCurve3';
    this.v1 = v1;
    this.v2 = v2;
  }

  getPoint(t: number, optionalTarget = new Vector3()): Vector3 {
    const point = optionalTarget;
    if (t === 1) {
      point.copy(this.v2);
    } else {
      point.copy(this.v2).sub(this.v1);
      point.multiplyScalar(t).add(this.v1);
    }
    return point;
  }

  getPointAt(u: number, optionalTarget?: Vector3): Vector3 {
    return this.getPoint(u, optionalTarget);
  }

  getTangent(_t: number, optionalTarget = new Vector3()): Vector3 {
    return optionalTarget.subVectors(this.v2, this.v1).normalize();
  }

  getTangentAt(u: number, optionalTarget?: Vector3): Vector3 {
    return this.getTangent(u, optionalTarget);
  }
}

// ---------------------------------------------------------------------------
// CurvePath, Path, Shape

export class CurvePath<T extends CurveVector = CurveVector> extends Curve<T> {
  curves: Curve<T>[] = [];
  autoClose = false;
  cacheLengths: number[] | null = null;

  constructor() {
    super();
    this.type = 'CurvePath';
  }

  add(curve: Curve<T>): void {
    this.curves.push(curve);
  }

  closePath(): this {
    // Add a line curve if start and end of lines are not connected
    const startPoint = this.curves[0].getPoint(0);
    const endPoint = this.curves[this.curves.length - 1].getPoint(1);
    if (!(startPoint as any).equals(endPoint)) {
      const line = ((startPoint as Vector2).isVector2 === true)
        ? new LineCurve(endPoint as Vector2, startPoint as Vector2)
        : new LineCurve3(endPoint as Vector3, startPoint as Vector3);
      this.curves.push(line as unknown as Curve<T>);
    }
    return this;
  }

  getPoint(t: number, optionalTarget?: T): T {
    const d = t * this.getLength();
    const curveLengths = this.getCurveLengths();
    let i = 0;
    while (i < curveLengths.length) {
      if (curveLengths[i] >= d) {
        const diff = curveLengths[i] - d;
        const curve = this.curves[i];
        const segmentLength = curve.getLength();
        const u = segmentLength === 0 ? 0 : 1 - diff / segmentLength;
        return curve.getPointAt(u, optionalTarget);
      }
      i++;
    }
    return null as unknown as T;
  }

  getLength(): number {
    const lens = this.getCurveLengths();
    return lens[lens.length - 1];
  }

  updateArcLengths(): void {
    this.needsUpdate = true;
    this.cacheLengths = null;
    this.getCurveLengths();
  }

  getCurveLengths(): number[] {
    if (this.cacheLengths && this.cacheLengths.length === this.curves.length) {
      return this.cacheLengths;
    }
    const lengths: number[] = [];
    let sums = 0;
    for (let i = 0, l = this.curves.length; i < l; i++) {
      sums += this.curves[i].getLength();
      lengths.push(sums);
    }
    this.cacheLengths = lengths;
    return lengths;
  }

  getSpacedPoints(divisions = 40): T[] {
    const points: T[] = [];
    for (let i = 0; i <= divisions; i++) {
      points.push(this.getPoint(i / divisions));
    }
    if (this.autoClose) {
      points.push(points[0]);
    }
    return points;
  }

  getPoints(divisions = 12): T[] {
    const points: T[] = [];
    let last: T | undefined;
    for (let i = 0, curves = this.curves; i < curves.length; i++) {
      const curve = curves[i] as Curve<T> & { isEllipseCurve?: boolean; isLineCurve?: boolean; isLineCurve3?: boolean; isSplineCurve?: boolean; points?: unknown[] };
      const resolution = curve.isEllipseCurve ? divisions * 2
        : (curve.isLineCurve || curve.isLineCurve3) ? 1
          : curve.isSplineCurve ? divisions * curve.points!.length
            : divisions;
      const pts = curve.getPoints(resolution);
      for (let j = 0; j < pts.length; j++) {
        const point = pts[j];
        if (last && (last as any).equals(point)) continue; // ensures no consecutive points are duplicates
        points.push(point);
        last = point;
      }
    }
    if (this.autoClose && points.length > 1 && !(points[points.length - 1] as any).equals(points[0])) {
      points.push(points[0]);
    }
    return points;
  }
}

export class Path extends CurvePath<Vector2> {
  currentPoint = new Vector2();

  constructor(points?: Vector2[]) {
    super();
    this.type = 'Path';
    if (points) {
      this.setFromPoints(points);
    }
  }

  setFromPoints(points: { x: number; y: number }[]): this {
    this.moveTo(points[0].x, points[0].y);
    for (let i = 1, l = points.length; i < l; i++) {
      this.lineTo(points[i].x, points[i].y);
    }
    return this;
  }

  moveTo(x: number, y: number): this {
    this.currentPoint.set(x, y); // TODO consider referencing vectors instead of copying?
    return this;
  }

  lineTo(x: number, y: number): this {
    const curve = new LineCurve(this.currentPoint.clone(), new Vector2(x, y));
    this.curves.push(curve);
    this.currentPoint.set(x, y);
    return this;
  }

  quadraticCurveTo(aCPx: number, aCPy: number, aX: number, aY: number): this {
    const curve = new QuadraticBezierCurve(
      this.currentPoint.clone(),
      new Vector2(aCPx, aCPy),
      new Vector2(aX, aY),
    );
    this.curves.push(curve);
    this.currentPoint.set(aX, aY);
    return this;
  }

  bezierCurveTo(aCP1x: number, aCP1y: number, aCP2x: number, aCP2y: number, aX: number, aY: number): this {
    const curve = new CubicBezierCurve(
      this.currentPoint.clone(),
      new Vector2(aCP1x, aCP1y),
      new Vector2(aCP2x, aCP2y),
      new Vector2(aX, aY),
    );
    this.curves.push(curve);
    this.currentPoint.set(aX, aY);
    return this;
  }
}

let _shapeId = 0;

export class Shape extends Path {
  uuid: string;
  holes: Path[] = [];

  constructor(points?: Vector2[]) {
    super(points);
    this.uuid = 'shape-' + (_shapeId++);
    this.type = 'Shape';
  }

  getPointsHoles(divisions?: number): Vector2[][] {
    const holesPts: Vector2[][] = [];
    for (let i = 0, l = this.holes.length; i < l; i++) {
      holesPts[i] = this.holes[i].getPoints(divisions);
    }
    return holesPts;
  }

  // get points of shape and holes (keypoints based on segments parameter)
  extractPoints(divisions?: number): { shape: Vector2[]; holes: Vector2[][] } {
    return {
      shape: this.getPoints(divisions),
      holes: this.getPointsHoles(divisions),
    };
  }
}
