import { TAU, group, mesh, V, basic, Color, glow } from './art.js'
import { Quaternion } from './math.js'

function finish(hex, emission = 0) {
  return [...new Color(hex).toArray(), emission]
}
const shadow = finish(0x21294c),
  graphite = finish(0x465882),
  steel = finish(0x8293ae),
  silver = finish(0xdce9f7),
  gold = finish(0xee8138),
  glass = finish(0x16458b),
  ice = finish(0x8febff, 1),
  blue = finish(0x278eff, 1),
  windows = finish(0xa2e8ff, 3),
  amber = finish(0xffad59, 1),
  beacon = finish(0xff6239, 2)

// The stadium lights do not reach orbit. Bake cool planet bounce and
// oblique sunlight per panel. Emissive panels retain their own colour.
const hubRotation = new Quaternion().setFromEuler({ x: 0.81, y: 0, z: -0.32 })
const inverse = hubRotation.clone().invert()
const toward = V(50, -103, 228).normalize().applyQuaternion(inverse)
const sunlight = V(-0.72, 0.56, 0.27).normalize().applyQuaternion(inverse)
const reflection = toward.clone().add(sunlight).normalize()

function hull() {
  const positions = [],
    colors = [],
    indices = [],
    normals = []
  const normal = V(),
    edge = V(),
    base = V()
  function quad(mat, a, b, c, d) {
    base.fromArray(a)
    normal.fromArray(b).sub(base).cross(edge.fromArray(d).sub(base))
    if (normal.lengthSq() < 1e-14) normal.fromArray(c).sub(base).cross(edge.fromArray(d).sub(base))
    if (normal.lengthSq() < 1e-14) return
    normal.normalize()
    if (normal.dot(toward) < 0) normal.negate()
    const light = Math.max(0, normal.dot(sunlight))
    const rim = (1 - Math.max(0, normal.dot(toward))) ** 3
    const shine = Math.max(0, normal.dot(reflection)) ** 20
    const bounce = Math.max(0, normal.x)
    const start = positions.length / 3
    indices.push(start, start + 1, start + 2, start, start + 2, start + 3)
    for (const v of [a, b, c, d]) {
      const [x, y, z] = v
      positions.push(x, y, z)
      normal.toArray(normals, normals.length)
      if (mat[3]) {
        const lamp = mat[3] === 3 ? 0.88 + 0.12 * Math.cos(Math.atan2(x, z) * 144) : 1
        colors.push(mat[0] * lamp, mat[1] * lamp, mat[2] * lamp, 1)
        continue
      }
      const radius = Math.hypot(x, z)
      const cooling =
        radius > 27
          ? Math.exp(-Math.abs(y - 0.89) * 1.1)
          : Math.exp(-Math.min(Math.abs(y - 7), Math.abs(y - 13))) * Math.max(0, 1 - radius * 0.09)
      colors.push(
        Math.min(
          1,
          mat[0] * (0.105 + 0.15 * bounce + light) + 0.056 * rim + 0.024 * cooling + 0.5 * shine + 0.008,
        ),
        Math.min(
          1,
          mat[1] * (0.165 + 0.23 * bounce + 0.86 * light) +
            0.147 * rim +
            0.23 * cooling +
            0.63 * shine +
            0.013,
        ),
        Math.min(
          1,
          mat[2] * (0.31 + 0.36 * bounce + 0.75 * light) +
            0.249 * rim +
            0.45 * cooling +
            0.79 * shine +
            0.043,
        ),
        1,
      )
    }
  }
  function section(mat, a, b, capA = true, capB = true) {
    for (let i = 0; i < 4; i++) {
      const next = (i + 1) % 4
      quad(mat, a[i], b[i], b[next], a[next])
    }
    if (capA) quad(mat, ...a)
    if (capB) quad(mat, ...b)
  }
  function radial(a, r, y, side = 0) {
    return [r * Math.sin(a) + side * Math.cos(a), y, r * Math.cos(a) - side * Math.sin(a)]
  }
  function arc(mat, inner, outer, low, high, start = 0, span = TAU, steps = 64, inset = 0) {
    let prev
    for (let i = 0; i <= steps; i++) {
      const a = start + (span * i) / steps
      const next = [
        radial(a, outer, low),
        radial(a, outer - inset, high),
        radial(a, inner + inset, high),
        radial(a, inner, low),
      ]
      if (i) section(mat, prev, next, span < TAU && i === 1, span < TAU && i === steps)
      prev = next
    }
  }
  function block(mat, angle, radius, y, w, h, d, x = 0) {
    function face(z) {
      return [
        radial(angle, z, y - h / 2, x - w / 2),
        radial(angle, z, y + h / 2, x - w / 2),
        radial(angle, z, y + h / 2, x + w / 2),
        radial(angle, z, y - h / 2, x + w / 2),
      ]
    }
    section(mat, face(radius - d / 2), face(radius + d / 2))
  }
  function geometry() {
    return { positions, normals, colors, indices }
  }
  return { section, arc, block, geometry }
}

function habitat() {
  const { arc, block, geometry } = hull()
  // Interrupted ceramic shells around a continuous dark pressure vessel.
  arc(shadow, 27.7, 34, -2.16, 2.1)
  arc(steel, 28, 34.4, 1.22, 2.86, 0, TAU, 96, 0.86)
  arc(windows, 33.97, 34.51, 0.57, 1.29)
  arc(blue, 27.52, 28, -1.23, -0.52)
  arc(steel, 28, 34.16, -2.74, -1.68)
  const span = TAU / 18
  for (let i = 0; i < 18; i++) {
    const a = span * i
    arc(i % 3 === 0 ? graphite : silver, 28.7, 33.64, 2.75, 3.54, a + 0.015, span - 0.03, 5, 0.43)
    arc(i % 3 === 0 ? gold : steel, 33.92, 34.57, -1.61, -0.32, a + 0.021, span * 0.58, 4)
    arc(i % 3 === 0 ? amber : ice, 33.91, 34.46, -0.25, 0.07, a + 0.013, span * 0.83, 4)
    arc(blue, 29.3, 30.28, 3.51, 3.75, a + 0.028, span - 0.063, 5)
    block(graphite, a, 31, 0.37, 1.4, 6.23, 7.6)
    block(shadow, a, 31.5, 3.8, 1.73, 0.63, 2.52)
    block(i % 3 === 0 ? amber : steel, a, 31.5, 4.2, 1.03, 0.22, 1.71)
    if (i % 3 !== 0) continue
    // Open docking bays with paired guide arms and a recessed gate.
    block(shadow, a, 34, 0.5, 6.1, 5.25, 4.7)
    block(blue, a, 36.41, 0.4, 4.72, 2.55, 0.18)
    block(shadow, a, 36.52, 0.38, 3.91, 1.69, 0.2)
    for (const sign of [-1, 1]) {
      block(steel, a, 36.4, 0.15, 1.19, 3.47, 6.35, sign * 2.85)
      block(amber, a, 39.6, 0.19, 1.24, 0.9, 0.28, sign * 2.85)
    }
    block(silver, a, 34, 3.33, 6.55, 1.52, 6)
    block(gold, a, 34, 4.14, 2.03, 0.22, 5.81)
    block(graphite, a, 33.85, 4.4, 1.48, 0.44, 2.86)
    block(amber, a, 33.85, 4.64, 0.72, 0.24, 1.43)
    // Clustered elevator housings break up the skyline.
    const tall = i % 6 === 0
    block(steel, a, 31, 5.25, 2.84, tall ? 6.7 : 3.88, 2.7, -1.46)
    block(tall ? ice : amber, a, 31, tall ? 8.23 : 6.82, 2.94, 0.51, 2.84, -1.46)
    if (tall) {
      block(silver, a, 31, 9.76, 0.66, 3.82, 0.74, -1.9)
      block(beacon, a, 31, 11.76, 0.91, 0.85, 0.91, -1.9)
    }
  }
  return geometry()
}

function spindle() {
  const { arc, block, geometry } = hull()
  // Paired girders leave an uninterrupted view through the wheel.
  for (let i = 0; i < 3; i++) {
    const a = (TAU * (i + 0.22)) / 3
    for (const side of [-1, 1]) {
      block(graphite, a, 16, 0.21, 1.63, 2.63, 25, side * 1.72)
      block(steel, a, 16, 1.63, 1.37, 0.32, 23.5, side * 1.72)
    }
    block(blue, a, 16, 0.5, 0.72, 0.72, 22)
    for (const r of [8, 17, 26]) block(steel, a, r, 0.15, 5.7, 3.3, 1.2)
  }
  arc(graphite, 0, 4.75, -14, 14, 0, TAU, 16)
  arc(steel, 3.92, 6.8, -6, 9, 0, TAU, 12, 0.87)
  for (const height of [-12, -7, 7, 13]) {
    arc(shadow, 3.8, 7.65, height - 1.42, height + 1.53, 0, TAU, 20)
    arc(height > 0 ? ice : amber, 7.36, 7.82, height - 0.44, height + 0.45, 0, TAU, 24)
    arc(silver, 3.6, 7.74, height + 1.05, height + 2.35, 0, TAU, 20, 0.89)
  }
  for (let i = 0; i < 12; i++) {
    const a = (TAU * i) / 12
    block(i % 3 ? graphite : silver, a, 6.42, 0.25, 0.71, 10.5, 1.1)
    block(i % 3 ? blue : ice, a, 7.04, 1.25, 0.42, 5.6, 0.24)
    block(graphite, a, 5.52, 12, 0.91, 6.51, 0.85)
  }
  arc(silver, 0, 3.37, 14.3, 20, 0, TAU, 10, 1.18)
  arc(glass, 0, 2.3, 19.8, 22, 0, TAU, 10)
  arc(amber, 0, 2.5, 21.32, 22.07, 0, TAU, 10)
  arc(shadow, 0, 3.45, -21, -14, 0, TAU, 10)
  arc(blue, 0, 3.61, -20.3, -19.2, 0, TAU, 12)
  for (const sign of [-1, 1]) {
    block(steel, 0, 0, sign * 23, 1.04, 13, 1.04)
    block(beacon, 0, 0, sign * 29.57, 1.17, 1.15, 1.17)
    block(silver, 0, 0, sign * 19, 0.85, 9, 0.9, sign * 3.33)
    block(gold, 0, 0, sign * 16, 2, 6, 2, -sign * 3.44)
  }
  return geometry()
}

function transferDeck() {
  const { arc, block, geometry } = hull()
  arc(graphite, 20.36, 23.15, -5, -3.22)
  arc(ice, 22.82, 23.28, -4.24, -3.68)
  for (let i = 0; i < 9; i++) {
    const a = (TAU * i) / 9
    arc(i % 3 === 0 ? gold : steel, 20.16, 23.51, -3.38, -2.44, a, 0.56, 6, 0.24)
    if (i % 3 === 0) {
      block(steel, a, 13.43, -4.47, 1.76, 1.47, 15.2)
      block(amber, a, 21.8, -5.24, 2.73, 0.63, 2.97)
    }
  }
  return geometry()
}

function shuttle(freight) {
  const { section, block, geometry } = hull()
  function rib(z, w, h, y = 0, x = 0) {
    return [
      [x - w, y - h, z],
      [x - w * 0.72, y + h, z],
      [x + w * 0.72, y + h, z],
      [x + w, y - h, z],
    ]
  }
  const bow = rib(-5.76, 0.48, 0.21, -0.26),
    bridge = rib(-2.2, 1.22, 0.93),
    tail = rib(3.64, 1.04, 0.78)
  section(silver, bow, bridge)
  section(graphite, bridge, tail)
  section(glass, rib(-4.2, 0.7, 0.14, 0.29), rib(-1.4, 0.93, 0.42, 0.71))
  block(ice, 0, -2.84, 0.77, 1.37, 0.18, 0.59)
  for (const s of [-1, 1]) {
    // Swept trapezoidal wings. The tip is canted up for the patrol version.
    const end = freight ? 3.73 : 5.45
    function wing(x, z, span, y, h) {
      return [
        [x, y - h, z - span],
        [x, y + h, z - span],
        [x, y + h, z + span],
        [x, y - h, z + span],
      ]
    }
    section(steel, wing(s * 0.76, 0, 2.85, 0, 0.4), wing(s * end, 3.09, 0.92, freight ? 0 : 0.89, 0.16))
    block(s === 1 ? beacon : ice, 0, 3.1, freight ? 0 : 0.92, 0.35, 0.37, 1.39, s * end)
    if (freight) {
      block(shadow, 0, 0.35, 0, 1.72, 1.68, 6.8, s * 2.42)
      for (const z of [-1.84, 0.13, 2.1]) {
        block(gold, 0, z, 0, 1.84, 1.86, 1.63, s * 2.42)
        block(steel, 0, z + 0.45, 0, 1.92, 1.98, 0.28, s * 2.42)
        block(shadow, 0, z - 0.16, -0.08, 0.12, 0.43, 0.67, s * 3.35)
        block(amber, 0, z - 0.16, 0, 0.1, 0.17, 0.48, s * 3.46)
      }
    } else {
      section(silver, rib(-1.51, 0.27, 0.28, 0, s * 2.21), rib(3.5, 0.51, 0.51, 0.32, s * 2.21))
      section(gold, wing(s * 2.25, 2.42, 1.46, 0.45, 0.16), wing(s * 2.91, 3.81, 0.58, 1.67, 0.11))
    }
    const engine = s * (freight ? 2.42 : 2.21)
    section(graphite, rib(3.35, 0.76, 0.71, 0.22, engine), rib(4.14, 0.55, 0.55, 0.22, engine))
    section(ice, rib(4.17, 0.54, 0.48, 0.22, engine), rib(4.97, 0.41, 0.35, 0.22, engine))
    section(blue, rib(4.98, 0.41, 0.35, 0.22, engine), rib(7.46, 0.02, 0.02, 0.22, engine))
  }
  return geometry()
}

export function port(scene, rand) {
  const material = basic(0xffffff, { doubleSided: true, fog: false })
  const hub = group(scene, -50, 103, -228)
  hub.quaternion.copy(hubRotation)
  hub.scale.setScalar(0.91)
  const outer = mesh(hub, habitat(), material)
  const inner = mesh(hub, transferDeck(), material)
  mesh(hub, spindle(), material)
  const beacons = [-1, 1].map((side) => glow(hub, 0xff6037, 0, 29.57 * side, 0, 6, 6))
  // Sharing the same two geometries lets the renderer instance the fleet.
  const craft = [shuttle(true), shuttle(false)]
  const paths = Array.from({ length: 8 }, (_, i) => ({
    ship: mesh(scene, craft[i % 2], material),
    height: 31 + rand() * 39,
    radius: 108 + rand() * 63,
    rate: i % 2 ? 0.052 : 0.036,
  }))
  return (t) => {
    outer.rotation.y = t * 0.031
    inner.rotation.y = -t * 0.083
    for (const beacon of beacons) beacon.material.opacity = 0.22 + 0.76 * (0.5 + 0.5 * Math.cos(t * 3.1)) ** 6
    paths.forEach(({ ship, height, radius, rate }, i) => {
      const a = i * 2.85 + t * rate
      ship.position.set(Math.sin(a) * radius, height + Math.sin(a * 4) * 6, Math.cos(a) * radius)
      const pitch = Math.atan2(24 * Math.cos(a * 4), radius)
      ship.rotation.set(pitch, a - Math.PI / 2, 0.27 + 0.16 * Math.sin(a * 3), 'YXZ')
    })
  }
}
