import { MathUtils, Vector3 } from './math.js'
import { FIELD, KICKOFF, RIDE, UU } from './field.js'
import { car } from './drive.js'

const { x: X, z: Z, goal: G } = FIELD
const { clamp } = MathUtils
const up = new Vector3(0, 1, 0)
const aim = new Vector3(),
  forward = new Vector3()
const formation = [
  [0, KICKOFF],
  [25, 50],
  [-25, 50],
  [8, 63],
]
const spawnXs = [-2304, -2688, 2304, 2688].map((x) => x * UU)

// Opposite slots see the same starting lanes rotated through 180 degrees.
// Keep the original changing approach for Viper in a solo 1v1.
export function kickoffCars(match) {
  const size = match.training || match.mode === 'striker' ? 1 : 2 * match.teamSize
  const round = match.score[0] + match.score[1] + Number(match.overtime)
  return Array.from({ length: size }, (_, slot) => {
    const team = slot % 2
    const c = car(team)
    c.slot = slot
    if (match.unlimitedBoost) c.boost = 100
    const side = team ? -1 : 1
    let [x, z] = formation[slot >> 1]
    x *= side * (round % 2 ? -1 : 1)
    z *= side
    if (team && !match.duel && match.teamSize === 1) {
      const i = round % 6
      x = [30, -25, 10, -22, 35, -15][i]
      z = -[46, 40, 49, 36, KICKOFF, 46][i]
    }
    c.p.set(x || 0, RIDE, z)
    if (x) c.q.setFromAxisAngle(up, Math.atan2(x, z))
    else if (team) c.q.set(0, 1, 0, 0)
    return c
  })
}

export function respawn(match, c) {
  const { slot, team, demos } = c
  const first = (match.score[0] + match.score[1] + team + demos + (slot >> 1)) % spawnXs.length
  const z = (team ? -1 : 1) * 4608 * UU
  let chosen = first,
    best = -1
  // Several drivers can return in one tick. Prefer an unoccupied point,
  // falling back to the widest gap if every spawn is contested.
  for (let i = 0; i < spawnXs.length; i++) {
    const index = (first + i) % spawnXs.length
    const x = spawnXs[index]
    let clearance = (x - match.ball.p.x) ** 2 + (z - match.ball.p.z) ** 2
    for (const other of match.cars) {
      if (other === c || other.demoTime) continue
      clearance = Math.min(clearance, (x - other.p.x) ** 2 + (z - other.p.z) ** 2)
    }
    if (clearance > best) {
      chosen = index
      best = clearance
    }
    if (best > 16) break
  }
  Object.assign(c, car(team), { slot, demos: demos + 1 })
  c.p.set(spawnXs[chosen], RIDE, z)
  if (team) c.q.setFromAxisAngle(up, Math.PI)
  match.emit('respawn', c)
}

// Decide from the same pre-step state for everyone. A human committed to
// a shot gets the lane; waiting drivers and demolished teammates don't
// prevent another car from challenging the ball.
function rotateTeam(match, team) {
  const { cars, ball, inputs, roles } = match
  const direction = team ? 1 : -1
  let attacker = -1,
    best = Infinity
  for (let i = team; i < cars.length; i += 2) {
    const c = cars[i]
    if (c.demoTime) continue
    const dx = ball.p.x - c.p.x,
      dz = ball.p.z - c.p.z
    const distance = Math.hypot(dx, dz)
    const closing = (dx * c.v.x + dz * c.v.z) / Math.max(1, distance)
    const behind = Math.max(0, -direction * dz)
    const idle = inputs[i] && !inputs[i].throttle && !inputs[i].boost && c.v.lengthSq() < 9
    const cost = distance + 1.3 * behind - 0.32 * closing + Math.max(0, c.p.y - 2) + (idle ? 45 : 0)
    if (cost < best) {
      attacker = i
      best = cost
    }
  }
  if (attacker < 0) return
  roles[attacker] = 'attack'
  let defender = -1
  best = Infinity
  for (let i = team; i < cars.length; i += 2) {
    const c = cars[i]
    if (c.demoTime || i === attacker) continue
    const cost = Math.hypot(c.p.x * 0.65, c.p.z + direction * Z)
    if (cost < best) {
      defender = i
      best = cost
    }
  }
  if (defender >= 0) roles[defender] = 'defend'
  let support = true
  for (let i = team; i < cars.length; i += 2) {
    if (cars[i].demoTime || roles[i]) continue
    roles[i] = support ? 'support' : 'wing'
    support = false
  }
}

// Work in a forward coordinate that increases towards the opposing goal.
// The last driver covers the projected shot. A second driver in 2v2 can
// also follow play upfield. Extra drivers split the passing lanes.
function position(b, role, size, direction) {
  const x = b.p.x + b.v.x * 0.35
  const z = (b.p.z + b.v.z * 0.35) * direction
  if (role === 'defend') {
    const vz = b.v.z * direction
    const incoming = vz < -3 && z < -8
    const lead = incoming ? clamp((-Z - b.p.z * direction) / vz, 0, 1.4) : 0.25
    const cover = clamp((b.p.x + b.v.x * lead) * (incoming ? 0.9 : 0.43), -G + 1, G - 1)
    const depth = size === 2 ? clamp(z - 22, -Z + 6, 28) : clamp(-Z + 9 + 0.5 * (z + 18), -Z + 6, -18)
    return aim.set(cover, 0, depth * direction)
  }
  const wing = role === 'wing'
  const lane = wing ? -direction * 19 : direction * 10
  const depth = wing ? clamp(z + 6, -27, Z - 12) : clamp(z - 14, -Z + 13, Z - 16)
  return aim.set(clamp(x * 0.53 + lane, -X + 8, X - 8), 0, depth * direction)
}

function bot(c, b, dt, difficulty, role, size, kickoffOffset) {
  const easy = difficulty === 'easy',
    hard = difficulty === 'hard'
  const direction = c.team ? 1 : -1
  const speed = c.v.length()
  const attack = role === 'attack'
  let distance = c.p.distanceTo(b.p)
  let targetX, targetZ
  if (attack) {
    const lead = easy ? 0 : hard ? Math.min(1, distance / Math.max(19, speed)) : Math.min(0.78, distance / 35)
    const tx = clamp(b.p.x + b.v.x * lead, -X + 2, X - 2)
    const tz = clamp(b.p.z + b.v.z * lead, -Z + 2, Z - 2)
    aim.set(-tx, 0, direction * (Z + 1) - tz).normalize()
    const behind = direction * (tz - c.p.z) > 1
    const setup = behind ? clamp((distance - 3) * (hard ? 0.25 : 0.35), 0, 4) : Math.min(8, distance + 2)
    targetX = tx - aim.x * setup + kickoffOffset
    targetZ = tz - aim.z * setup
    if (!behind && Math.abs(c.p.x - tx) < 3 && direction * tz > -Z + 6) targetX += (c.p.x > tx ? 1 : -1) * 4.3
    if (direction * tz < -Z + 7) {
      targetZ = tz
      targetX = tx
    }
  } else {
    position(b, role, size, direction)
    targetX = aim.x
    targetZ = aim.z
    distance = Math.hypot(targetX - c.p.x, targetZ - c.p.z)
  }
  const angle = Math.atan2(clamp(targetX, -X + 2, X - 2) - c.p.x, c.p.z - clamp(targetZ, -Z + 1, Z - 1))
  forward.set(0, 0, -1).applyQuaternion(c.q)
  const diff = angle - Math.atan2(forward.x, -forward.z)
  const error = Math.atan2(Math.sin(diff), Math.cos(diff))
  const turn = Math.abs(error)
  const waiting = !attack && distance < 2.8
  c.stuckTime = !waiting && (speed < 2 || c.normal.y < 0.85) ? c.stuckTime + dt : 0
  if (c.stuckTime > 0.6 || (Math.abs(c.p.z) > Z + 0.5 && c.reverseTime < -0.8)) {
    c.reverseTime = 0.65
    c.stuckTime = 0
  }
  c.reverseTime = Math.max(-1, c.reverseTime - dt)
  const reverse = c.reverseTime > 0
  const jump =
    c.resting > 0.23 ||
    (attack && !easy && distance < (hard ? 8 : 6) && b.p.y > 2.4 && b.p.y < 5.3 && turn < 0.45 && c.onGround)
  const brake = !attack && speed * speed > Math.max(0, distance - 2) * 42 && c.v.dot(forward) > 2
  let throttle = easy ? 0.65 : 1
  if (!c.onGround) throttle = 0
  else if (reverse) throttle = -1
  else if (brake) throttle = -0.85
  else if (waiting) throttle = 0
  else if (turn > 1.3 && speed > 11) throttle = -0.4
  return {
    steer: waiting ? 0 : clamp(error * (easy ? 1.4 : hard ? 3 : 2), -1, 1) * (reverse ? -1 : 1),
    throttle,
    drift: !waiting && turn > 0.89,
    boost:
      !easy &&
      !reverse &&
      !brake &&
      turn < (hard ? 0.32 : 0.21) &&
      distance > (attack ? (hard ? 5 : 12) : 25) &&
      speed < 31 &&
      c.boost > 1,
    jump,
    held: true,
  }
}

export function fillBots(match, dt) {
  const { inputs, roles, cars, ball, difficulty, teamSize } = match
  roles.fill(undefined)
  rotateTeam(match, 0)
  rotateTeam(match, 1)
  // Two identical challengers otherwise send every kickoff straight
  // up. Strike the same shoulder of the ball and alternate after goals.
  let kickoffOffset = 0
  if (teamSize > 1 && match.elapsed < 5 && ball.p.x ** 2 + ball.p.z ** 2 < 0.1 && ball.p.y < 2) {
    let challengers = 0
    for (let i = 0; i < cars.length; i++) if (roles[i] === 'attack' && inputs[i] === null) challengers++
    const round = match.score[0] + match.score[1] + Number(match.overtime)
    kickoffOffset = (round % 2 ? -1 : 1) * (challengers === 2 ? 0.85 : 0.65)
  }
  const delay = difficulty === 'hard' ? (match.unlimitedBoost ? 0 : 0.35) : 0.27
  for (let i = 0; i < inputs.length; i++) {
    if (inputs[i] !== null || cars[i].demoTime) {
      roles[i] = undefined
      continue
    }
    const controls = bot(cars[i], ball, dt, difficulty, roles[i], teamSize, kickoffOffset)
    if (match.elapsed < delay) controls.boost = false
    inputs[i] = controls
  }
}
