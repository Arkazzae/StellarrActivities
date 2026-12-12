import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

export const TAU = Math.PI * 2
export const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z)
export function random(seed = 371) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
}
export function texture(width, height, draw) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  draw(ctx, width, height)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 8
  return map
}
export function repeat(t, x, y) {
  t.wrapS = t.wrapT = T.RepeatWrapping
  t.repeat.set(x, y)
  return t
}
export const basic = (color, params = {}) => new T.MeshBasicMaterial({ color, ...params })
export const paint = (color, metalness = 0.35, roughness = 0.38, opts = {}) =>
  new T.MeshStandardMaterial({ color, metalness, roughness, ...opts })
export function mesh(parent, g, m, x = 0, y = 0, z = 0) {
  const obj = new T.Mesh(g, m)
  obj.position.set(x, y, z)
  parent.add(obj)
  return obj
}
export function group(parent, x = 0, y = 0, z = 0) {
  const g = new T.Group()
  g.position.set(x, y, z)
  parent.add(g)
  return g
}
export function box(parent, m, dx, dy, dz, x = 0, y = 0, z = 0, radius = 0) {
  const geo = radius ? new RoundedBoxGeometry(dx, dy, dz, 2, radius) : new T.BoxGeometry(dx, dy, dz)
  return mesh(parent, geo, m, x, y, z)
}
export function plane(parent, m, w, h, x = 0, y = 0, z = 0) {
  return mesh(parent, new T.PlaneGeometry(w, h), m, x, y, z)
}
export function ring(parent, m, r, t, x = 0, y = 0, z = 0, segments = 48) {
  return mesh(parent, new T.TorusGeometry(r, t, 8, segments), m, x, y, z)
}
export function cyl(parent, m, r, h, x = 0, y = 0, z = 0, segments = 24, r2 = r) {
  return mesh(parent, new T.CylinderGeometry(r, r2, h, segments), m, x, y, z)
}
export function beam(parent, m, a, b, width, height = width) {
  const obj = box(parent, m, width, height, a.distanceTo(b))
  obj.position.lerpVectors(a, b, 0.5)
  obj.quaternion.setFromUnitVectors(V(0, 0, 1), b.clone().sub(a).normalize())
  return obj
}
// Merge only opaque/static groups. Child coordinates are transformed relative to the group.
export function bake(root) {
  root.updateWorldMatrix(true, true)
  const inv = root.matrixWorld.clone().invert()
  const byMaterial = new Map()
  root.traverse((obj) => {
    if (!obj.isMesh) return
    const g = obj.geometry.index ? obj.geometry.toNonIndexed() : obj.geometry.clone()
    g.applyMatrix4(new T.Matrix4().multiplyMatrices(inv, obj.matrixWorld))
    if (!byMaterial.has(obj.material)) byMaterial.set(obj.material, [])
    byMaterial.get(obj.material).push(g)
    obj.geometry.dispose()
  })
  root.clear()
  for (const [mat, geos] of byMaterial) {
    const geom = mergeGeometries(geos)
    mesh(root, geom, mat)
    for (const g of geos) g.dispose()
  }
  return root
}
export const glowTex = texture(128, 128, (c) => {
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
  const spr = new T.Sprite(
    new T.SpriteMaterial({
      map: glowTex,
      color,
      transparent: true,
      opacity,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  )
  spr.position.set(x, y, z)
  spr.scale.set(w, h, 1)
  parent.add(spr)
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
