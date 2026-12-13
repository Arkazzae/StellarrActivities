import { ring, sphere } from 'zorzajs/geometry'
import { color, scalar } from 'zorzajs/core'
import { TAU, random, mesh, group, glow, glowTex, basic, texture, V, Color } from './art.js'
import { Matrix4 } from './math.js'
import { port } from './orbit.js'

const origin = V()
const up = V(0, 1, 0)
const tint = (r, g, b) => new Color().setRGB(r, g, b)
const mirror = (v) => Math.abs(2 * (v - Math.floor(v)) - 1)
const byte = (value) => Math.round(255 * color.linearToSrgb(scalar.saturate(value)))

// Keep the painted detail in the original atlas. Only the UV projection
// and low-frequency light are evaluated on the sphere, once at load.
function surface(geometry, sample) {
  const { normals, uvs } = geometry
  const rgba = new Float32Array((normals.length / 3) * 4)
  for (let i = 0, j = 0; i < normals.length; i += 3, j++) {
    sample(normals[i], normals[i + 1], normals[i + 2], uvs, 2 * j, rgba, 4 * j)
    rgba[4 * j + 3] = 1
  }
  geometry.colors = rgba
  return geometry
}

function nebula(scene, atlas) {
  const clouds = sphere(1600, 192, 112)
  const { normals: n, uvs } = clouds
  for (let i = 0, j = 0; i < n.length; i += 3, j += 2) {
    const phi = Math.atan2(n[i], -n[i + 2])
    const alt = Math.asin(n[i + 1])
    const h = mirror((phi * 3) / TAU + 0.047 * alt + 0.26)
    const v = 0.05 + 0.9 * mirror(alt * 1.52 + 0.08 * Math.sin(phi * 2) - 0.19)
    uvs[j] = 0.046 + 0.38 * h
    uvs[j + 1] = 1 - (0.575 + 0.413 * v)
  }
  mesh(scene, clouds, basic(tint(0.48, 0.62, 1.15), { map: atlas, doubleSided: true }))

  const horizon = surface(sphere(1570, 96, 64), (x, y, z, uv, j, c, k) => {
    const haze = Math.exp(-4 * Math.abs(Math.asin(y)))
    const t = scalar.smoothstep(-0.8, 0.85, Math.sin(3 * Math.atan2(x, -z)))
    c[k] = 2 * (0.0015 + haze * scalar.lerp(0.038, 0.024, t))
    c[k + 1] = 2 * (0.004 + haze * scalar.lerp(0.02, 0.14, t))
    c[k + 2] = 2 * (0.023 + haze * scalar.lerp(0.15, 0.38, t))
  })
  mesh(scene, horizon, basic(tint(0.5, 0.5, 0.5), { doubleSided: true, additive: true }))
}

// One batch of tangential star quads. Their size is in world units so
// zooming, parallax and depth against the orbital bodies stay consistent.
function stars(scene, rand) {
  const positions = [],
    uvs = [],
    indices = [],
    colors = []
  const sparkle = random(294)
  const direction = V(),
    across = V(),
    north = V(),
    point = V()
  for (let i = 0; i < 3200; i++) {
    const a = rand() * TAU,
      r = rand() * 1.25
    direction.set(Math.sin(a) * Math.cos(r), Math.sin(r), Math.cos(a) * Math.cos(r))
    const size = 2.4 + 4.8 * sparkle() ** 3
    across.set(Math.cos(a), 0, -Math.sin(a))
    north.crossVectors(direction, across)
    const light = 0.36 + sparkle() * 0.64
    for (let corner = 0; corner < 4; corner++) {
      const u = corner & 1,
        v = corner >> 1
      point
        .copy(direction)
        .multiplyScalar(1350)
        .addScaledVector(across, size * (2 * u - 1))
        .addScaledVector(north, size * (1 - 2 * v))
        .toArray(positions, positions.length)
      uvs.push(u, v)
      colors.push(light * (0.55 + 0.4 * (i % 5 === 0)), light * 0.83, light, 1)
    }
    const p = i * 4
    indices.push(p, p + 1, p + 2, p + 2, p + 1, p + 3)
  }
  mesh(scene, { positions, uvs, indices, colors }, basic(0xffffff, { map: glowTex, additive: true }))
}

function body(scene, x, y, z) {
  const world = group(scene, x, y, z)
  // Planet local +Z faces the centre of play. Rings and flares share its frame.
  world.quaternion.setFromRotationMatrix(new Matrix4().lookAt(origin, world.position, up))
  return world
}

function planet(parent, atlas, moon = false) {
  const radius = moon ? 33 : 198
  const geo = sphere(radius, moon ? 72 : 128, moon ? 48 : 80)
  const sun = V(-0.72, 0.6, 0.21).normalize()
  surface(geo, (x, y, z, uv, j, c, k) => {
    uv[j] = moon ? 0.2985 + 0.0169 * x : 0.624 + 0.167 * x
    uv[j + 1] = moon ? 0.507 - 0.0505 * y : Math.min(1, 0.633 - 0.501 * y)
    const day = Math.max(0, x * sun.x + y * sun.y + z * sun.z)
    c[k] = c[k + 1] = c[k + 2] = moon ? 0.95 : (0.72 + 0.34 * day) / 1.06
  })
  const terrain = mesh(parent, geo, basic(new Color().setScalar(moon ? 1 : 1.06), { map: atlas }))
  const air = surface(sphere(radius * 1.003, 96, 64), (x, y, z, uv, j, c, k) => {
    const day = Math.max(0, x * sun.x + y * sun.y + z * sun.z)
    const edge = 1 - Math.max(0, z)
    const rim = moon ? edge ** 4 : edge ** 3 * (0.28 + day)
    c[k] = (moon ? 0.021 : 0.015) + (moon ? 0.26 : 0.045) * rim
    c[k + 1] = 0.017 + (moon ? 0.26 : 0.31) * rim
    c[k + 2] = Math.min(1, (moon ? 0.07 : 0.087) + (moon ? 0.56 : 0.89) * rim)
  })
  mesh(parent, air, basic(0xffffff, { additive: true }))
  return terrain
}

function dustRing(parent) {
  // A one-dimensional radial profile keeps the thin dust lanes crisp
  // without adding a separate mesh for each stripe.
  const map = texture(1024, 2, (ctx, w, h) => {
    const pixels = ctx.createImageData(w, h)
    for (let i = 0; i < w; i++) {
      const t = i / (w - 1)
      const dust = 0.53 + 0.14 * Math.sin(t * 220) + 0.27 * Math.sin(t * 92) + 0.04 * Math.sin(t * 550)
      const gap = scalar.smoothstep(0.38, 0.39, t) * (1 - scalar.smoothstep(0.405, 0.41, t))
      const width = scalar.smoothstep(0.04, 0.1, t) * (1 - scalar.smoothstep(0.62, 1, t)) * (1 - 0.91 * gap)
      for (let j = 0; j < h; j++) {
        const k = (j * w + i) * 4
        pixels.data[k] = byte(0.12 + 0.77 * t)
        pixels.data[k + 1] = byte(0.48 + 0.22 * t)
        pixels.data[k + 2] = 255
        pixels.data[k + 3] = 255 * width * (0.12 + dust * 0.31)
      }
    }
    ctx.putImageData(pixels, 0, 0)
  })
  const geo = ring(219, 420, 256, 1)
  for (let i = 0, j = 0; i < geo.positions.length; i += 3, j += 2) {
    const r = Math.hypot(geo.positions[i], geo.positions[i + 1])
    geo.uvs[j] = (r - 219) / 201
    geo.uvs[j + 1] = 0.5
  }
  const rings = mesh(parent, geo, basic(0xffffff, { map, additive: true, doubleSided: true }))
  rings.rotation.set(1.51, 0, 0.48)
}

function gasGiant(parent) {
  // Bake the fine cloud bands in projected normal space. The surface
  // rotates independently of the visible atmospheric glow.
  const map = texture(512, 768, (ctx, w, h) => {
    const pixels = ctx.createImageData(w, h)
    const sun = V(0.67, 0.6, -0.12).normalize()
    for (let i = 0; i < w; i++) {
      const x = (2 * (i + 0.5)) / w - 1
      const phase = Math.sin(x * 14) * 0.7,
        swirl = Math.sin(x * 5)
      for (let j = 0; j < h; j++) {
        const y = 1 - (2 * (j + 0.5)) / h
        const z = Math.sqrt(Math.max(0, 1 - x * x - y * y))
        const light = x * sun.x + y * sun.y + z * sun.z
        const band =
          0.42 +
          0.17 * Math.sin(y * 110 + phase) +
          0.21 * Math.sin(y * 34 + swirl) +
          0.065 * Math.sin(y * 433)
        const rim = (1 - z) ** 4 * Math.max(0, light + 0.35)
        const lit = 1.8 * Math.max(0, light)
        const k = (j * w + i) * 4
        pixels.data[k] = byte((0.31 + 0.69 * band) * lit + 0.016 + band * 0.023 + rim)
        pixels.data[k + 1] = byte((0.076 + 0.434 * band) * lit + 0.01 + band * 0.023 + rim * 0.34)
        pixels.data[k + 2] = byte((0.24 - 0.02 * band) * lit + 0.067 + band * 0.023 + rim * 0.12)
        pixels.data[k + 3] = 255
      }
    }
    ctx.putImageData(pixels, 0, 0)
  })
  const geo = sphere(261, 96, 64)
  for (let i = 0, j = 0; i < geo.normals.length; i += 3, j += 2) {
    geo.uvs[j] = 0.5 + 0.5 * geo.normals[i]
    geo.uvs[j + 1] = 0.5 - 0.5 * geo.normals[i + 1]
  }
  return mesh(parent, geo, basic(0xffffff, { map }))
}

export function cosmos(scene, atlas) {
  const rand = random(587)
  const space = group(scene)
  nebula(space, atlas)
  stars(space, rand)
  const world = body(space, 284, 165, -685)
  const earth = planet(world, atlas)
  dustRing(world)
  glow(world, 0x4589ff, 0, 0, -36, 780, 780, 0.64)
  glow(world, 0xff784d, -140, 140, 0, 240, 240, 0.72)
  const moon = body(space, -184, 161, -381)
  planet(moon, atlas, true)
  glow(moon, 0xac7bff, 0, 0, -6, 139, 139, 0.55)
  const sun = glow(space, 0xffdcb7, -125, 107, -453, 145, 145, 0.7)
  glow(space, 0xffcca2, -125, 107, -453, 198, 2.1, 1)
  glow(space, 0xfffaff, -125, 107, -453, 22, 22, 1)
  const second = body(space, -330, 357, 730)
  const giant = gasGiant(second)
  glow(second, 0xff8055, 0, 0, -30, 1120, 1120, 0.62)
  const movePort = port(space, rand)
  // Atmospheric fog belongs to the pitch, even for the additive flares.
  space.traverse((part) => {
    if (part.material) part.material.fog = false
  })
  return (t) => {
    earth.rotation.y = -0.042 * Math.sin(t * 0.022)
    giant.rotation.y = 0.02 * Math.sin(t * 0.02)
    sun.material.opacity = 0.85 + Math.sin(t * 1.4) * 0.06
    movePort(t)
  }
}
