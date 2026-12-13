import { MathUtils } from './math.js'

export const STEP = 1 / 120
// Simulation lengths use 1.425 scene units per metre. The sculpted car is
// authored separately. Its bumper, tyres and exhaust all share this scale.
export const UNITS_PER_METRE = 1.425
export const UU = UNITS_PER_METRE / 100
export const FIELD = { x: 58, z: 73, height: 30, corner: 14, curve: 3.85, goal: 12.8, bar: 9.2, depth: 12, arch: 1.48 }
export const BALL = 1.315
export const CAR_SCALE = 0.48
export const RIDE = 0.65 * CAR_SCALE
export const CHASSIS = { length: 1.69, width: 1.2, height: 0.55 }
// RocketSim's Bullet fork computes box inertia after limiting the safe
// margin to a tenth of the shortest half extent. Collision size is unchanged.
const marginDelta = Math.max(0, 4 * UU - 0.1 * Math.min(CHASSIS.length, CHASSIS.width, CHASSIS.height))
export const INERTIA_BOX = {
  length: CHASSIS.length - marginDelta,
  width: CHASSIS.width - marginDelta,
  height: CHASSIS.height - marginDelta,
}
export const KICKOFF = 54
export const MAX_SPEED = 2300 * UU
const { x: X, z: Z, height: TOP, corner: C, curve: R, goal: G, bar: H, depth: D } = FIELD
const { smoothstep } = MathUtils
export const GRAVITY = 650 * UU

// Distance to the playable boundary and its inward normal. A circular profile
// joins the turf to the boards all the way around the rounded corners.
export function boundary(p, normal) {
  const x = Math.abs(p.x),
    z = Math.abs(p.z),
    y = p.y
  const sx = Math.sign(p.x),
    sz = Math.sign(p.z)
  const dx = x - (X - C),
    dz = z - (Z - C)
  let d
  if (dx > 0 && dz > 0) {
    d = C - Math.hypot(dx, dz)
    normal.set(-sx * dx, 0, -sz * dz).normalize()
  } else if (dx > dz) {
    d = X - x
    normal.set(-sx, 0, 0)
  } else {
    d = Z - z
    normal.set(0, 0, -sz)
  }
  // The mouth of the goal is open. Measure against its two posts and bar
  // from either side so glancing shots around the lip don't teleport.
  if (z > Z - 10 && x < G + 6 && y < H + 5) {
    const gap = Math.min(G - x, H - y)
    if (gap > 0 || z > Z) {
      const along = Math.max(0, Z - z)
      d = gap > 0 ? Math.hypot(gap, along) : gap
      if (G - x < H - y) normal.set(-sx * Math.abs(gap), 0, -sz * along)
      else normal.set(0, -Math.abs(gap), -sz * along)
      if (!normal.lengthSq()) normal.set(0, 0, -sz)
      normal.normalize()
      if (Z + D - z < d) {
        d = Z + D - z
        normal.set(0, 0, -sz)
      }
    }
  }
  const fillet = R * smoothstep(Math.max(x - G, y - H, Z - z), 0, 4)
  const cap = Math.min(y, TOP - y),
    sign = y < TOP / 2 ? 1 : -1
  if (d < fillet && cap < fillet && fillet > 0.001) {
    normal.multiplyScalar(fillet - d)
    normal.y += sign * (fillet - cap)
    normal.normalize()
    return fillet - Math.hypot(fillet - d, fillet - cap)
  }
  if (cap < d) {
    normal.set(0, sign, 0)
    return cap
  }
  return d
}
