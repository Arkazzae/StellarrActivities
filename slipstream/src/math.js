import { mat4, quat, scalar, vec3 } from 'zorzajs/core'

// Keep all simulation components as JS numbers. Zorza's math functions write
// into the caller's indexed storage, so only the renderer rounds to float32.
const lerp = (a, b, t) => (1 - t) * a + t * b
export const MathUtils = {
  clamp: scalar.clamp,
  lerp,
  damp: (a, b, rate, dt) => lerp(a, b, scalar.damp(rate, dt)),
  smoothstep: (x, lo, hi) => scalar.smoothstep(lo, hi, x),
  degToRad: (x) => x * scalar.DEG,
  radToDeg: (x) => x / scalar.DEG,
}

export class Vector3 {
  constructor(x = 0, y = 0, z = 0) {
    vec3.set(this, x, y, z)
  }
  get x() {
    return this[0]
  }
  get y() {
    return this[1]
  }
  get z() {
    return this[2]
  }
  set x(n) {
    this[0] = n
  }
  set y(n) {
    this[1] = n
  }
  set z(n) {
    this[2] = n
  }
  set(x, y, z) {
    return vec3.set(this, x, y, z)
  }
  setScalar(n) {
    return this.set(n, n, n)
  }
  setX(n) {
    this.x = n
    return this
  }
  setY(n) {
    this.y = n
    return this
  }
  setZ(n) {
    this.z = n
    return this
  }
  setComponent(i, n) {
    this[i] = n
    return this
  }
  clone() {
    return new Vector3(this.x, this.y, this.z)
  }
  copy(v) {
    return this.set(v.x, v.y, v.z)
  }
  equals(v) {
    return this.x === v.x && this.y === v.y && this.z === v.z
  }
  fromArray(a, i = 0) {
    return this.set(a[i], a[i + 1], a[i + 2])
  }
  toArray(a = [], i = 0) {
    a[i] = this.x
    a[i + 1] = this.y
    a[i + 2] = this.z
    return a
  }
  add(v) {
    return vec3.add(this, this, v)
  }
  addVectors(a, b) {
    return vec3.add(this, a, b)
  }
  sub(v) {
    return vec3.sub(this, this, v)
  }
  subVectors(a, b) {
    return vec3.sub(this, a, b)
  }
  addScaledVector(v, s) {
    return vec3.scaleAndAdd(this, this, v, s)
  }
  multiply(v) {
    return vec3.mul(this, this, v)
  }
  multiplyScalar(s) {
    return vec3.scale(this, this, s)
  }
  divideScalar(s) {
    return this.multiplyScalar(1 / s)
  }
  lerp(v, t) {
    return vec3.lerp(this, this, v, t)
  }
  lerpVectors(a, b, t) {
    return vec3.lerp(this, a, b, t)
  }
  negate() {
    return vec3.negate(this, this)
  }
  dot(v) {
    return vec3.dot(this, v)
  }
  cross(v) {
    return vec3.cross(this, this, v)
  }
  crossVectors(a, b) {
    return vec3.cross(this, a, b)
  }
  length() {
    return vec3.length(this)
  }
  lengthSq() {
    return vec3.lengthSq(this)
  }
  normalize() {
    return vec3.normalize(this, this)
  }
  setLength(n) {
    return this.normalize().multiplyScalar(n)
  }
  clampLength(lo, hi) {
    const n = this.length()
    return this.divideScalar(n || 1).multiplyScalar(scalar.clamp(n, lo, hi))
  }
  distanceTo(v) {
    return vec3.distance(this, v)
  }
  distanceToSquared(v) {
    const x = this.x - v.x,
      y = this.y - v.y,
      z = this.z - v.z
    return x * x + y * y + z * z
  }
  angleTo(v) {
    const d = Math.sqrt(this.lengthSq() * v.lengthSq())
    return d ? Math.acos(scalar.clamp(this.dot(v) / d, -1, 1)) : Math.PI / 2
  }
  projectOnPlane(n) {
    const d = n.lengthSq()
    return d ? this.addScaledVector(n, -this.dot(n) / d) : this
  }
  applyQuaternion(q) {
    // Evaluate the final cross terms in integrator order (as in multiplyQuaternions).
    const { x, y, z, w } = q
    const a = 2 * (y * this.z - z * this.y)
    const b = 2 * (z * this.x - x * this.z)
    const c = 2 * (x * this.y - y * this.x)
    return this.set(
      this.x + w * a + y * c - z * b,
      this.y + w * b + z * a - x * c,
      this.z + w * c + x * b - y * a,
    )
  }
  applyMatrix4(m) {
    return vec3.transformMat4(this, this, m.elements ?? m)
  }
  setFromMatrixColumn(m, i) {
    return this.fromArray(m.elements ?? m, 4 * i)
  }
  project(camera) {
    return this.applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix)
  }
}
export { Vector3 as Vec3 }

const euler = new Float64Array(4)
export class Quaternion {
  constructor(x = 0, y = 0, z = 0, w = 1) {
    quat.set(this, x, y, z, w)
  }
  get x() {
    return this[0]
  }
  get y() {
    return this[1]
  }
  get z() {
    return this[2]
  }
  get w() {
    return this[3]
  }
  set x(n) {
    this[0] = n
  }
  set y(n) {
    this[1] = n
  }
  set z(n) {
    this[2] = n
  }
  set w(n) {
    this[3] = n
  }
  identity() {
    return quat.identity(this)
  }
  set(x, y, z, w) {
    return quat.set(this, x, y, z, w)
  }
  copy(q) {
    return this.set(q.x, q.y, q.z, q.w)
  }
  equals(q) {
    return this.x === q.x && this.y === q.y && this.z === q.z && this.w === q.w
  }
  clone() {
    return new Quaternion(this.x, this.y, this.z, this.w)
  }
  fromArray(a, i = 0) {
    return this.set(a[i], a[i + 1], a[i + 2], a[i + 3])
  }
  toArray(a = [], i = 0) {
    a[i] = this.x
    a[i + 1] = this.y
    a[i + 2] = this.z
    a[i + 3] = this.w
    return a
  }
  dot(q) {
    return quat.dot(this, q)
  }
  length() {
    return quat.length(this)
  }
  lengthSq() {
    return this.dot(this)
  }
  normalize() {
    return quat.normalize(this, this)
  }
  invert() {
    return quat.conjugate(this, this)
  }
  angleTo(q) {
    return 2 * Math.acos(Math.min(1, Math.abs(this.dot(q))))
  }
  setFromAxisAngle(axis, radians) {
    return quat.fromAxisAngle(this, axis, radians)
  }
  setFromRotationMatrix(m) {
    return quat.fromMat4(this, m.elements ?? m)
  }
  setFromEuler({ x, y, z, order }) {
    return this.fromArray(quat.fromEuler(euler, x, y, z, order))
  }
  setFromUnitVectors(a, b) {
    const w = 1 + a.dot(b)
    if (w < Number.EPSILON) {
      // A half-turn has no unique axis. Pick a stable perpendicular.
      if (Math.abs(a.x) > Math.abs(a.z)) this.set(-a.y, a.x, 0, 0)
      else this.set(0, -a.z, a.y, 0)
    } else {
      vec3.cross(this, a, b)
      this.w = w
    }
    return this.normalize()
  }
  multiply(q) {
    return this.multiplyQuaternions(this, q)
  }
  premultiply(q) {
    return this.multiplyQuaternions(q, this)
  }
  multiplyQuaternions(a, b) {
    // Preserve the sum order used by the 120 Hz integrator. Reordering
    // products by component changes contact resolution in long replays.
    const { x, y, z, w } = a
    return this.set(
      x * b.w + w * b.x + y * b.z - z * b.y,
      y * b.w + w * b.y + z * b.x - x * b.z,
      z * b.w + w * b.z + x * b.y - y * b.x,
      w * b.w - x * b.x - y * b.y - z * b.z,
    )
  }
  slerp(to, t) {
    if (t === 0) return this
    if (t === 1) return this.copy(to)
    const cos = this.dot(to)
    if (Math.abs(cos) < 0.9995) return quat.slerp(this, this, to, t)
    const s = cos < 0 ? -t : t
    for (let i = 0; i < 4; i++) this[i] = this[i] * (1 - t) + to[i] * s
    return this.normalize()
  }
}

export class Matrix4 {
  elements = mat4.identity(new Float64Array(16))
  lookAt(eye, target, up) {
    // Recover the camera's world rotation from the orthonormal view basis.
    const m = this.elements
    mat4.lookAt(m, eye, target, up)
    m[12] = m[13] = m[14] = 0
    mat4.transpose(m, m)
    return this
  }
}

const target = new Vector3()
export class PerspectiveCamera {
  position = new Vector3()
  up = new Vector3(0, 1, 0)
  quaternion = new Quaternion()
  rotation = {
    x: 0,
    y: 0,
    z: 0,
    set: (x, y, z, order = 'XYZ') => {
      const r = this.rotation
      r.x = x
      r.y = y
      r.z = z
      r.order = order
      this.quaternion.setFromEuler(r)
      return r
    },
  }
  matrixWorld = new Matrix4()
  matrixWorldInverse = new Matrix4()
  projectionMatrix = new Matrix4()
  constructor(fov = 50, aspect = 1, near = 0.1, far = 2000) {
    this.fov = fov
    this.aspect = aspect
    this.near = near
    this.far = far
    this.updateProjectionMatrix()
  }
  lookAt(x, y, z) {
    const point = typeof x === 'number' ? target.set(x, y, z) : x
    this.quaternion.setFromRotationMatrix(this.matrixWorld.lookAt(this.position, point, this.up))
    this.updateMatrixWorld()
  }
  getWorldDirection(out) {
    return out.set(0, 0, -1).applyQuaternion(this.quaternion)
  }
  updateMatrixWorld() {
    mat4.fromTRS(this.matrixWorld.elements, this.position, this.quaternion, 1)
    mat4.invert(this.matrixWorldInverse.elements, this.matrixWorld.elements)
  }
  setViewOffset(fullWidth, fullHeight, x, y, width, height) {
    this.aspect = width / height
    const view = (this.view ??= {})
    view.width = width
    view.height = height
    view.cx = (fullWidth * 0.5 - x) / width
    view.cy = (fullHeight * 0.5 - y) / height
    view.scale = height / fullHeight
    this.updateProjectionMatrix()
  }
  clearViewOffset() {
    this.view = undefined
    this.updateProjectionMatrix()
  }
  updateProjectionMatrix() {
    const m = this.projectionMatrix.elements
    const field = this.fov * scalar.DEG
    const scale = this.view?.scale ?? 1
    this.fovY = scale === 1 ? field : 2 * Math.atan(Math.tan(field / 2) * scale)
    mat4.perspectiveReverseZ(m, this.fovY, this.aspect, this.near)
    if (this.view) {
      m[8] = 1 - 2 * this.view.cx
      m[9] = 2 * this.view.cy - 1
    }
    // Keep the HUD convention: a target behind the viewer has depth > 1.
    // The GPU camera below uses native reverse Z.
    m[10] = (this.far + this.near) / (this.near - this.far)
    m[14] = (2 * this.near * this.far) / (this.near - this.far)
  }
  syncTo(camera, width = this.view?.width, height = this.view?.height) {
    this.position.toArray(camera.position)
    // A longer sight line limits cancellation in the renderer's float32 target.
    this.getWorldDirection(target).multiplyScalar(32).add(this.position).toArray(camera.target)
    target.set(0, 1, 0).applyQuaternion(this.quaternion).toArray(camera.up)
    // safeArea uses output pixels. Menu layout uses CSS pixels, which
    // must keep its optical centre at any DPI or render resolution.
    if (this.view) {
      const area = (camera.safeArea ??= {})
      area.x = scalar.clamp(this.view.cx * width - 0.5, 0, width - 1)
      area.y = scalar.clamp(this.view.cy * height - 0.5, 0, height - 1)
      area.width = area.height = 1
    } else camera.safeArea = undefined
    camera.fovY = this.fovY
    camera.aspect = this.aspect
    camera.near = this.near
    camera.far = this.far
    return camera
  }
}
