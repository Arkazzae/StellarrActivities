import { MathUtils } from './math.js'

export const STEP = 1 / 120
// Simulation lengths use 1.425 scene units per metre. The sculpted car is
// authored separately. Its bumper, tyres and exhaust all share this scale.
export const UNITS_PER_METRE = 1.425
export const UU = UNITS_PER_METRE / 100
export const FIELD = {
  x: 58,
  z: 73,
  height: 30,
  corner: 14,
  curve: 3.85,
  goal: 12.8,
  bar: 9.2,
  depth: 12,
  arch: 1.48,
}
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
const { x: X, z: Z, height: TOP, corner: C, curve: R, goal: G, bar: H, depth: D, arch: A } = FIELD
const { smoothstep } = MathUtils
export const GRAVITY = 650 * UU

// Signed clearance to the inside of the portal, positive in the opening.
// The rounded upper corners continue through the repeated arches in the net.
// The floor is a separate plane, not a fourth edge in the cross section.
export function goalGap(x, y, normal) {
  const side = G - Math.abs(x),
    roof = H - y
  if (side < A && roof < A) {
    const radius = Math.hypot(A - side, A - roof)
    if (normal) normal.set((Math.sign(x) * (side - A)) / radius, (roof - A) / radius, 0)
    return A - radius
  }
  if (side < roof) {
    if (normal) normal.set(-Math.sign(x), 0, 0)
    return side
  }
  if (normal) normal.set(0, -1, 0)
  return roof
}

// The last four units of boards beside each post taper to a flat entrance.
// Their quarter-circle radius varies across the pitch, so a normal in the
// y-z plane alone would drive vehicles straight through the sloping shoulder.
function shoulder(offset, front, y, sx, sz, normal) {
  let u = offset
  // Project onto the nearest cross section. For radius r the signed gap is
  // q = r - hypot(r-front,r-y); minimise (u-offset)^2 + q^2 along the taper.
  for (let i = 0; i < 5; i++) {
    const t = u / 4
    const radius = R * smoothstep(t, 0, 1)
    if (front >= radius || y >= radius) break
    const a = radius - front,
      b = radius - y
    const length = Math.hypot(a, b)
    const gap = radius - length
    const slope = 1.5 * R * t * (1 - t)
    const radial = 1 - (a + b) / length
    const gradient = slope * radial
    const error = u - offset + gap * gradient
    if (Math.abs(error) < 1e-7 || i === 4) {
      normal.set(sx * gradient, b / length, (-sz * a) / length).normalize()
      return Math.sign(gap) * Math.hypot(gap, u - offset)
    }
    const curvature = 0.375 * R * (1 - 2 * t) * radial - (slope ** 2 * (a - b) ** 2) / length ** 3
    u = Math.max(0, Math.min(4, u - error / Math.max(0.5, 1 + gradient ** 2 + gap * curvature)))
  }
  if (front < y) {
    normal.set(0, 0, -sz)
    return front
  }
  normal.set(0, 1, 0)
  return y
}

// Inward signed distance and normal of the stadium. The horizontal corner
// arcs and vertical coves are concentric with the ribbons in arena.js.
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
    const radius = Math.hypot(dx, dz)
    d = C - radius
    normal.set((-sx * dx) / radius, 0, (-sz * dz) / radius)
  } else if (dx > dz) {
    d = X - x
    normal.set(-sx, 0, 0)
  } else {
    d = Z - z
    normal.set(0, 0, -sz)
    if (y < H + R && (x < G + 4 || d < 0)) {
      const front = d
      if (x > G && x < G + 4 && y < R && front < R) {
        d = shoulder(x - G, front, y, sx, sz, normal)
      }
      // Outside the opening the closest obstacle is the end board. Inside,
      // use the actual distance to the rim, then the tunnel and its back.
      // Behind a post choose the shallower penetration, not the side wall
      // of the tunnel merely because the centre crossed the goal line.
      const gap = goalGap(p.x, y)
      if (gap > 0 && front > 0) {
        goalGap(p.x, y, normal)
        d = Math.hypot(gap, front)
        normal.multiplyScalar(gap / d)
        normal.z = (-sz * front) / d
      } else if (front <= 0 && gap > d) {
        d = goalGap(p.x, y, normal)
      }
      if (front + D < d) {
        d = front + D
        normal.set(0, 0, -sz)
      }
      if (x < G + 4) {
        if (y >= d) return d
        normal.set(0, 1, 0)
        return y
      }
    }
  }
  const cap = Math.min(y, TOP - y)
  const sign = y < TOP / 2 ? 1 : -1
  if (d < R && cap < R) {
    normal.multiplyScalar(R - d)
    normal.y += sign * (R - cap)
    normal.normalize()
    return R - Math.hypot(R - d, R - cap)
  }
  if (cap < d) {
    normal.set(0, sign, 0)
    return cap
  }
  return d
}
