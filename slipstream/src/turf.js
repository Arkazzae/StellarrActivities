import { MathUtils, Quaternion, Vector3 } from './math.js'
import { BALL, FIELD as F, RIDE } from './field.js'
import { group, mesh, paint, TAU } from './art.js'

// Each cell stays anchored to the field grid. A fixed pool follows
// the eye, reusing one patch of bent blades, plus two pickup cutouts.
const reach = 10.8
const extent = Math.ceil(reach + Math.SQRT1_2)
const span = 2 * extent + 1
const { smoothstep } = MathUtils

function blades(rand, size, hole = 0) {
  const positions = [],
    normals = [],
    uvs = [],
    indices = [],
    colors = []
  const count = 16 * size
  for (let i = 0; i < count * count; i++) {
    const u = ((i % count) + rand()) / count
    const v = (Math.floor(i / count) + rand()) / count
    const x = (u - 0.5) * size,
      z = (v - 0.5) * size
    const edge = hole ? smoothstep(Math.hypot(x, z), hole, hole + 0.075) : 1
    if (!edge) continue
    const yaw = rand() * TAU
    const density = 0.695 + rand() * 0.405
    for (let j = 0; j < 3; j++) {
      const angle = yaw + j * 2.09 + rand() * 0.48
      const dx = Math.cos(angle),
        dz = Math.sin(angle)
      const width = 0.0038 + rand() * 0.006
      const length = (0.035 + rand() * 0.055) * density * edge
      const lean = length * (0.23 + rand() * 0.52)
      const tint = 0.62 + 0.38 * rand()
      const a = positions.length / 3
      function section(s, t) {
        const bend = lean * t * (t + 0.25)
        positions.push(
          x + dx * (0.012 + bend) + dz * width * s,
          length * t,
          z + dz * (0.012 + bend) - dx * width * s,
        )
        normals.push(dx * 0.12, 0.9928, dz * 0.12)
        // Sample the atlas at the root, even where a blade overhangs paint.
        uvs.push(u, v)
        const light = tint * (0.45 + 0.55 * t) * (1 - 0.13 * s)
        colors.push(light * (0.69 + 0.31 * t), light, light * (0.95 - 0.55 * t), 1)
      }
      section(1, 0)
      section(-1, 0)
      section(0.65, 0.57)
      section(-0.65, 0.57)
      section(0, 1)
      // A blade transmits light to its reverse side. Both windings share
      // the same upward lighting normal instead of shading the back black.
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2, a + 2, a + 3, a + 4)
      indices.push(a + 2, a + 1, a, a + 2, a + 3, a + 1, a + 4, a + 3, a + 2)
    }
  }
  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    uvs: new Float32Array(uvs),
    colors: new Float32Array(colors),
    indices: new Uint16Array(indices),
  }
}

function pressure(x, z, car, heading) {
  if (!car || car.demoTime || car.p.y > RIDE + 0.2) return 0
  const dx = x - car.p.x,
    dz = z - car.p.z
  const fore = Math.abs(dx * heading.x + dz * heading.z)
  const side = Math.abs(dx * heading.z - dz * heading.x)
  return 1 - smoothstep(Math.hypot(fore - 0.54, side - 0.47), 0.13, 0.72)
}

const key = (i, j) => i * 256 + j
export function turf(scene, floor, pads, rand) {
  const root = group(scene)
  root.name = 'Cut grass'
  root.visible = false
  const material = paint(0xffffff, 0, 0.97, { map: floor.map })
  material.color.multiplyScalar(1.85)
  const base = blades(rand, 1)
  const hubs = [blades(rand, 2, 0.66), blades(rand, 4, 1.27)]
  function patch(geometry, size) {
    const part = mesh(root, geometry, material)
    part.visible = false
    part.receiveShadow = true
    part.uvTransform = [size / (2 * F.x), size / (2 * F.z), 0, 0]
    return part
  }
  const tiles = Array.from({ length: span * span }, () => patch(base, 1))
  const skipped = new Set()
  const cutouts = pads.map(({ x, z, big }) => {
    const size = big ? 4 : 2
    for (let i = x - size / 2; i < x + size / 2; i++)
      for (let j = z - size / 2; j < z + size / 2; j++) skipped.add(key(i, j))
    return { part: patch(hubs[+big], size), x, z, size }
  })
  const inv = new Quaternion(),
    local = new Vector3()
  const headings = Array.from({ length: 8 }, () => new Vector3())
  return (camera, cars, ball) => {
    const eye = camera.position
    if (eye.y >= reach) {
      root.visible = false
      return
    }
    root.visible = true
    for (let i = 0; i < cars.length; i++) if (cars[i]) headings[i].set(0, 0, -1).applyQuaternion(cars[i].q)
    inv.copy(camera.quaternion).invert()
    const tanY = Math.tan(camera.fovY / 2)
    const tanX = tanY * camera.aspect
    const side = Math.hypot(tanX, 1),
      high = Math.hypot(tanY, 1)
    function place(part, x, z, size) {
      part.visible = false
      const radius = size * Math.SQRT1_2 + 0.12
      local.set(x - eye.x, 0.04 - eye.y, z - eye.z)
      const distance = local.length()
      if (distance > reach + radius) return
      local.applyQuaternion(inv)
      if (
        local.z > radius ||
        Math.abs(local.x) > -local.z * tanX + radius * side ||
        Math.abs(local.y) > -local.z * tanY + radius * high
      )
        return
      const ax = Math.abs(x),
        az = Math.abs(z)
      const dx = Math.max(0, ax - F.x + F.corner),
        dz = Math.max(0, az - F.z + F.corner)
      const border =
        ax < F.goal + 4
          ? F.z - az - (F.curve + 0.25) * smoothstep(ax, F.goal, F.goal + 4)
          : F.corner - Math.hypot(dx, dz) - F.curve - 0.25
      if (border < 0.25) return
      const orb = Math.hypot(ball.p.x - x, ball.p.z - z, 2 * Math.max(0, ball.p.y - BALL))
      let crush = 1 - smoothstep(orb, 0.15, 0.83)
      for (let j = 0; j < cars.length; j++) crush = Math.max(crush, pressure(x, z, cars[j], headings[j]))
      const height = (1 - smoothstep(distance - radius * 0.45, 6, reach)) * (1 - 0.59 * crush)
      if (height < 0.02) return
      part.visible = true
      part.position.set(x, -0.001, z)
      part.scale.y = height
      part.uvTransform[2] = 0.5 + (x - size / 2) / (2 * F.x)
      part.uvTransform[3] = 0.5 + (z - size / 2) / (2 * F.z)
    }
    const ix = Math.floor(eye.x),
      iz = Math.floor(eye.z)
    for (let i = ix - extent; i <= ix + extent; i++) {
      for (let j = iz - extent; j <= iz + extent; j++) {
        const slot = (((i % span) + span) % span) * span + (((j % span) + span) % span)
        const part = tiles[slot]
        if (skipped.has(key(i, j))) part.visible = false
        else place(part, i + 0.5, j + 0.5, 1)
      }
    }
    for (const { part, x, z, size } of cutouts) place(part, x, z, size)
  }
}
