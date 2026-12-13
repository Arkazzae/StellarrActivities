import * as shape from 'zorzajs/geometry'
import { color as rgb } from 'zorzajs/core'
import { Vector3, Quaternion } from './math.js'

export const TAU = Math.PI * 2
export const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z)
export function random(seed = 371) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
}

// All lighting and tint interpolation are in linear light. Convert to sRGB
// only at the two interfaces with canvas paint and the skin colour picker.
const byte = (x) => Math.round(Math.max(0, Math.min(1, rgb.linearToSrgb(x))) * 255)
export class Color {
  constructor(value = 0xffffff) {
    this.set(value)
  }
  set(value) {
    return typeof value === 'object' ? this.copy(value) : this.setHex(value)
  }
  setHex(n) {
    return this.setRGB(...rgb.fromHex([], n))
  }
  setRGB(r, g, b) {
    Object.assign(this, { r, g, b })
    return this
  }
  setScalar(v) {
    return this.setRGB(v, v, v)
  }
  copy(c) {
    return this.setRGB(c.r, c.g, c.b)
  }
  clone() {
    return new Color(this)
  }
  multiplyScalar(k) {
    return this.setRGB(this.r * k, this.g * k, this.b * k)
  }
  lerp(c, k) {
    return this.setRGB(this.r + (c.r - this.r) * k, this.g + (c.g - this.g) * k, this.b + (c.b - this.b) * k)
  }
  getHex() {
    return byte(this.r) * 65536 + byte(this.g) * 256 + byte(this.b)
  }
  getHexString() {
    return this.getHex().toString(16).padStart(6, '0')
  }
  getStyle() {
    return '#' + this.getHexString()
  }
  toArray(a = [], i = 0) {
    a[i] = this.r
    a[i + 1] = this.g
    a[i + 2] = this.b
    return a
  }
  setHSL(h, s, l, space) {
    const component = (n) => {
      const k = (n + 12 * (h - Math.floor(h))) % 12
      const x = l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))
      return space === 'srgb' ? rgb.srgbToLinear(x) : x
    }
    return this.setRGB(component(0), component(8), component(4))
  }
  getHSL(out) {
    const { r, g, b } = this
    const hi = Math.max(r, g, b),
      lo = Math.min(r, g, b),
      d = hi - lo
    const h = hi === r ? (g - b) / d : hi === g ? 2 + (b - r) / d : 4 + (r - g) / d
    const l = (hi + lo) / 2
    return Object.assign(out, { h: d ? ((h + 6) % 6) / 6 : 0, s: d ? d / (1 - Math.abs(2 * l - 1)) : 0, l })
  }
}

export function imageMap(image) {
  const repeat = V(1, 1, 1)
  return {
    image,
    repeat,
    clone() {
      const m = imageMap(image)
      m.repeat.copy(repeat)
      return m
    },
  }
}
export function texture(width, height, draw) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  draw(canvas.getContext('2d'), width, height)
  return imageMap(canvas)
}
export function repeat(t, x, y) {
  t.repeat.set(x, y, 1)
  t.wrap = true
  return t
}

function material(color, opts) {
  return {
    visible: true,
    opacity: 1,
    ...opts,
    color: new Color(color),
    emissive: new Color(opts.emissive ?? 0),
    clone() {
      return material(this.color, this)
    },
  }
}
export const basic = (color, opts = {}) => material(color, { unlit: true, ...opts })
export const paint = (color, metalness = 0.35, roughness = 0.38, opts = {}) =>
  material(color, { metalness, roughness, ...opts })

// The procedural kits assemble parts before the GPU scene exists. Keep only
// local placement here. Static kits are collapsed by Zorza's model builder.
class Angles {
  constructor(q) {
    this.q = q
    this.set(0, 0, 0)
  }
  get x() {
    return this.a
  }
  get y() {
    return this.b
  }
  get z() {
    return this.c
  }
  set x(x) {
    this.set(x, this.b, this.c, this.order)
  }
  set y(y) {
    this.set(this.a, y, this.c, this.order)
  }
  set z(z) {
    this.set(this.a, this.b, z, this.order)
  }
  set(x, y, z, order = 'XYZ') {
    this.a = x
    this.b = y
    this.c = z
    this.order = order
    this.q.setFromEuler(this)
    return this
  }
}
class Part {
  position = V()
  scale = V(1, 1, 1)
  quaternion = new Quaternion()
  rotation = new Angles(this.quaternion)
  visible = true
  children = []
  add(child) {
    if (child.parent === this) return
    child.parent?.remove(child)
    this.children.push(child)
    child.parent = this
  }
  remove(child) {
    const i = this.children.indexOf(child)
    if (i !== -1) {
      this.children.splice(i, 1)
      child.parent = null
    }
  }
  clone() {
    const copy = new Part()
    copy.geometry = this.geometry
    copy.material = this.material
    copy.position.copy(this.position)
    copy.scale.copy(this.scale)
    copy.quaternion.copy(this.quaternion)
    for (const child of this.children) copy.add(child.clone())
    return copy
  }
  getWorldPosition(v) {
    return this.localToWorld(v.set(0, 0, 0))
  }
  localToWorld(v) {
    for (let node = this; node; node = node.parent)
      v.multiply(node.scale).applyQuaternion(node.quaternion).add(node.position)
    return v
  }
  traverse(fn) {
    fn(this)
    for (const child of this.children) child.traverse(fn)
  }
}
export function group(parent, x = 0, y = 0, z = 0) {
  const part = new Part()
  part.position.set(x, y, z)
  parent?.add(part)
  return part
}
export function mesh(parent, geometry, material, x = 0, y = 0, z = 0) {
  const part = group(parent, x, y, z)
  part.geometry = geometry
  part.material = material
  return part
}

// Custom patch profiles were drawn with V increasing upwards.
export function patch(positions, uvs, indices) {
  for (let i = 1; i < uvs.length; i += 2) uvs[i] = 1 - uvs[i]
  return { positions, uvs, indices }
}

function roundedBox(x, y, z, radius) {
  const r = Math.min(radius, x / 2, y / 2, z / 2)
  const half = [x / 2 - r, y / 2 - r, z / 2 - r]
  const g = shape.box(2, 2, 2, 5, 5, 5)
  const { positions: p, normals: n } = g
  for (let i = 0; i < p.length; i += 3) {
    // Stretch a rounded cube's flat faces, preserving circular fillets.
    for (let j = 0; j < 3; j++) n[i + j] = Math.sign(p[i + j]) * Math.max(0, Math.abs(p[i + j]) - 0.2)
    const length = Math.hypot(n[i], n[i + 1], n[i + 2])
    for (let j = 0; j < 3; j++) {
      n[i + j] /= length
      p[i + j] = Math.sign(p[i + j]) * half[j] + n[i + j] * r
    }
  }
  return g
}
export function box(parent, m, dx, dy, dz, x = 0, y = 0, z = 0, radius = 0) {
  return mesh(parent, radius ? roundedBox(dx, dy, dz, radius) : shape.box(dx, dy, dz), m, x, y, z)
}
export function plane(parent, m, w, h, x = 0, y = 0, z = 0) {
  return mesh(parent, shape.plane(w, h), m, x, y, z)
}
export function ring(parent, m, r, t, x = 0, y = 0, z = 0, segments = 48) {
  return mesh(parent, shape.torus(r, t, 8, segments), m, x, y, z)
}
export function cyl(parent, m, r, h, x = 0, y = 0, z = 0, segments = 24, r2 = r) {
  return mesh(parent, shape.cylinder(r, r2, h, segments), m, x, y, z)
}
export function beam(parent, m, a, b, width, height = width) {
  const obj = box(parent, m, width, height, a.distanceTo(b))
  obj.position.copy(a).lerp(b, 0.5)
  obj.quaternion.setFromUnitVectors(V(0, 0, 1), b.clone().sub(a).normalize())
  return obj
}
export function bake(root) {
  const batches = new Map()
  function append(node) {
    let batch = batches.get(node.material)
    if (!batch) {
      batch = { model: shape.createModel(), parents: new Map() }
      batch.parents.set(root, batch.model)
      batches.set(node.material, batch)
    }
    function placement(part) {
      return {
        position: part.position.toArray(),
        quaternion: part.quaternion.toArray(),
        scale: part.scale.toArray(),
      }
    }
    function parent(part) {
      if (!batch.parents.has(part)) batch.parents.set(part, parent(part.parent).group(placement(part)))
      return batch.parents.get(part)
    }
    parent(node.parent).add(node.geometry, placement(node))
  }
  root.traverse((node) => {
    if (node.geometry) append(node)
  })
  root.children.length = 0
  for (const [mat, batch] of batches) mesh(root, batch.model.toMeshInput('batch'), mat)
  return root
}
export const glowTex =
  typeof document === 'undefined'
    ? null
    : texture(128, 128, (c) => {
        const g = c.createRadialGradient(64, 64, 0, 64, 64, 64)
        for (const [t, a] of [
          [0, 1],
          [0.07, 0.86],
          [0.19, 0.47],
          [0.42, 0.15],
          [0.75, 0.034],
          [1, 0],
        ])
          g.addColorStop(t, 'rgba(255,255,255,' + a + ')')
        c.fillStyle = g
        c.fillRect(0, 0, 128, 128)
      })
export function glow(parent, color, x, y, z, w, h = w, opacity = 0.6) {
  const spr = plane(parent, basic(color, { map: glowTex, additive: true, opacity }), 1, 1, x, y, z)
  spr.billboard = true
  spr.scale.set(w, h, 1)
  return spr
}
export function shadow(parent, w, h, strength = 1) {
  const map = texture(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64)
    g.addColorStop(0, '#000612')
    g.addColorStop(0.43, '#000612e6')
    g.addColorStop(0.72, '#00051577')
    g.addColorStop(1, '#00051800')
    c.fillStyle = g
    c.fillRect(0, 0, 128, 128)
  })
  const s = plane(
    parent,
    basic(0xffffff, { map, transparent: true, depthWrite: false, opacity: strength }),
    w,
    h,
  )
  s.rotation.x = -Math.PI / 2
  return s
}
