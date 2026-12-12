import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compare, probes } from '../benchmarks/probes.js'
import { car, drive } from '../src/drive.js'
import { RIDE, STEP } from '../src/field.js'

const traces = JSON.parse(readFileSync(new URL('../benchmarks/traces.json', import.meta.url)))

// RocketSim c2baacb, 120 Hz, Slipstream chassis. Check the full trajectory,
// including contact and rebound. Bounds are in cm, degrees and km/h.
const limits = {
  launch: [0.01, 0.01, 0.01],
  front: [0.1, 0.1, 0.02],
  side: [0.1, 0.1, 0.02],
  half: [0.6, 0.4, 0.15],
  cancelled: [0.6, 1, 0.8],
  slide: [0.01, 0.01, 0.01],
  arc: [15, 4.5, 3.5],
  nose: [0.01, 1, 0.01],
}
for (const [name, probe] of Object.entries(probes)) {
  test('RocketSim trajectory and touchdown — ' + name, () => {
    const [reference, previous, current] = compare(name, traces[name])
    for (const rows of [reference, previous, current]) assert.equal(rows.length, probe.steps)
    for (const [j, key] of ['d', 'a', 's'].entries()) {
      const peak = Math.max(...current.map((x) => x[key]))
      assert.ok(peak < limits[name][j], name + ' ' + key + ' deviation ' + peak)
    }
    if (['front', 'side', 'half'].includes(name)) {
      const landing = (rows) => rows.findIndex((r, i) => i > 20 && r.grounded)
      assert.ok(landing(reference) > 0)
      assert.equal(landing(current), landing(reference))
    }
  })
}

test('countersteering during the roof rebound yields to rest and manual recovery', () => {
  for (const roll of [-1, 0, 1]) {
    const c = car(0)
    c.p.set(0, RIDE, 0)
    let held = false
    for (let i = 0; i < 580; i++) {
      const input =
        i < 182
          ? probes.cancelled.input(i)
          : { throttle: 1, pitch: -1, roll, freeRoll: true, steer: roll, drift: true, jump: i === 420 }
      drive(c, { ...input, held: input.jump, jump: input.jump && !held }, STEP, () => {})
      held = !!input.jump
      if (i === 419) {
        assert.ok(!c.onGround && c.resting > 0)
        assert.ok(c.spin.length() < 0.15)
        assert.equal(c.edgeRoll, 0)
      }
    }
    assert.ok(c.onGround)
  }
})
