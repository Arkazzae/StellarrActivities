import { Quaternion, Vector3 } from '../src/math.js'
import { BALL, RIDE, STEP, UU } from '../src/field.js'
import { car, drive } from '../src/drive.js'
import { moveBall, touch } from '../src/ball.js'

const flip =
  (pitch, yaw = 0, cancel = Infinity) =>
  (i) => ({
    jump: i < 14 || i === 16,
    pitch: i < 16 ? 0 : i < cancel ? pitch : -pitch,
    yaw: i === 16 ? yaw : 0,
  })

// Index zero is the first input. Frame one is the state after the first step.
export const probes = {
  launch: {
    label: 'Start z boostem',
    steps: 135,
    input: (i) => ({ jump: i < 24, pitch: i >= 1 && i < 32 ? 1 : 0, boost: i < 125 }),
  },
  front: { label: 'Salto w przód', steps: 200, input: flip(-1) },
  side: { label: 'Salto w bok', steps: 200, input: flip(0, 1) },
  half: {
    label: 'Half-flip',
    steps: 240,
    input: (i) => ({
      jump: i < 20 || i === 26,
      pitch: i < 44 ? 1 : -1,
      roll: i >= 92 && i < 168 ? -1 : 0,
      throttle: i < 44 ? -1 : 1,
    }),
  },
  cancelled: { label: 'Lądowanie na nosie', steps: 200, input: flip(-1, 0, 23) },
  slide: {
    label: 'Drift',
    steps: 180,
    speed: 1300,
    input: (i) => ({ throttle: 1, steer: i < 60 ? 1 : 0, drift: i < 48 }),
  },
  arc: { label: 'Wjazd na ścianę', steps: 78, speed: 2300, input: () => ({ throttle: 1 }) },
  nose: { label: 'Strzał', steps: 68, speed: 2200, input: () => ({ throttle: 1 }) },
}

export function simulate(name) {
  const { input, steps, speed = 0 } = probes[name]
  const c = car(0)
  c.p.set(0, RIDE, 0)
  c.v.z = -speed * UU
  c.boost = 100
  if (name === 'arc') {
    c.p.x = 45
    c.v.set(speed * UU, 0, 0)
    c.q.setFromAxisAngle(c.normal, -Math.PI / 2)
  }
  const b = name === 'nose' && {
    p: new Vector3(0, BALL, -300 * UU),
    v: new Vector3(),
    spin: new Vector3(),
    q: new Quaternion(),
    owner: -1,
  }
  const ignore = () => {}
  let held = false
  return Array.from({ length: steps }, (_, i) => {
    const k = input(i)
    const { pitch = 0, steer = 0, yaw = steer, roll = 0 } = k
    drive(
      c,
      { ...k, pitch, steer: c.onGround ? steer : yaw, roll, held: k.jump, jump: k.jump && !held },
      STEP,
      ignore,
    )
    held = !!k.jump
    if (b) {
      moveBall(b, STEP, ignore)
      touch(c, b, ignore)
    }
    const row = [...c.p.toArray(), ...c.q.toArray(), c.v.length() / UU, +c.onGround]
    if (b) row.push(...b.p.toArray(), ...b.q.toArray())
    return row
  })
}

// Stored rows are in scene axes. Speed is in UU/s. The shot tracks the ball's
// position, while speed and rotation always refer to the car.
export function compare(name, [reference, old]) {
  const unpack = (row) => ({
    p: new Vector3().fromArray(row),
    q: new Quaternion().fromArray(row, 3).normalize(),
    v: row[7],
    grounded: Boolean(row[8]),
    ball: row.length > 9 ? new Vector3().fromArray(row, 9) : null,
    rotation: row.length > 9 ? new Quaternion().fromArray(row, 12).normalize() : null,
  })
  const baseline = reference.map(unpack)
  return [baseline, old.map(unpack), simulate(name).map(unpack)].map((rows) => {
    let travel = 0
    return rows.map((row, i) => {
      const ref = baseline[i]
      travel += row.v * UU * STEP
      return {
        ...row,
        travel,
        d: (row.ball || row.p).distanceTo(ref.ball || ref.p) / UU,
        a: (row.q.angleTo(ref.q) * 180) / Math.PI,
        s: Math.abs(row.v - ref.v) * 0.036,
      }
    })
  })
}
