import test from 'node:test'
import assert from 'node:assert/strict'
import { Contract } from '../src/contract.js'
import { buildHarbour } from '../src/harbour.js'
import { World } from '../src/world.js'
import { M } from '../src/materials.js'
import { Player } from '../src/player.js'

const fixture = () => ({
  spawn: { x: 1, z: 1 },
  targets: [{ x: 4, y: 1.65, z: 4 }, { x: 9, y: 1, z: 4 }, { x: 4, y: 1, z: 10 }],
})

test('the three harbour cases start a single countdown and returning to the ferry wins', () => {
  const world = new World()
  const level = buildHarbour(world)
  const mission = new Contract(level)
  const player = new Player(level.spawn)
  mission.step(player, 123)
  assert.equal(mission.active, false)
  assert.equal(mission.remaining, 90)
  assert.equal(mission.elapsed, 123)
  assert.equal(mission.collect(world, player), null)
  for (const [i, caseAt] of level.targets.entries()) {
    // All three cases have a walkable approach on their west side.
    player.x = caseAt.x - 1.25
    player.z = caseAt.z
    assert.equal(mission.destination(player), caseAt)
    assert.equal(mission.nearby(world, player), caseAt)
    assert.equal(mission.collect(world, player), caseAt)
    assert.equal(caseAt.taken, true)
    assert.equal(mission.collect(world, player), null)
    assert.equal(mission.active, true)
    assert.equal(mission.count, i + 1)
    mission.step(player, 12)
    assert.equal(mission.remaining, 90 - 12 * (i + 1))
  }
  const { x, z } = level.spawn
  assert.deepEqual(mission.destination(player), { x, y: 1, z, name: 'Prom' })
  Object.assign(player, { x: x + 2.51, z })
  mission.step(player, 5)
  assert.equal(mission.outcome, '')
  player.x = x + 2.5
  mission.step(player, 1)
  assert.equal(mission.outcome, 'won')
  assert.equal(mission.active, false)
  mission.step(player, 99)
  assert.equal(mission.elapsed, 165)
  assert.equal(mission.remaining, 48)
})

test('picking checks reach and solid walls even when a case is the nearest destination', () => {
  const world = new World(), level = fixture(), mission = new Contract(level)
  const player = new Player({ x: 4, z: 6, yaw: Math.PI })
  world.box(24, 0, 40, 16, 24, 1, M.Brick)
  assert.equal(mission.destination(player), level.targets[0])
  assert.equal(mission.collect(world, player), null)
  assert.equal(mission.active, false)
  world.hit(world.ray(player.eye, [0, 0, -1], 2), 0)
  player.z = 6.21
  assert.equal(mission.nearby(world, player), null)
  player.z = 6
  assert.equal(mission.collect(world, player), level.targets[0])
  assert.equal(mission.destination(player), level.targets[2])
})

test('deadline freezes further interactions and a new contract resets the same level', () => {
  const level = fixture(), mission = new Contract(level), world = new World()
  const player = new Player({ x: 4, z: 4 })
  mission.collect(world, player)
  player.x = 9
  for (let n = 0; n < 90 * 60; n++) mission.step(player, 1 / 60)
  assert.equal(mission.outcome, 'lost')
  assert.equal(mission.remaining, 0)
  assert.equal(mission.active, false)
  assert.equal(mission.collect(world, player), null)
  assert.equal(mission.count, 1)
  const replay = new Contract(level)
  assert.equal(replay.count, 0)
  assert.equal(replay.destination({ x: 4, z: 4 }), level.targets[0])
})

test('sandbox tracks playtime without markers, pickups, deadlines or a finish line', () => {
  const level = fixture(), mission = new Contract(level, true)
  const player = new Player({ x: 4, z: 4 })
  assert.equal(mission.collect(new World(), player), null)
  assert.equal(mission.destination(player), null)
  mission.step(level.spawn, 180)
  assert.equal(mission.active, false)
  assert.equal(mission.outcome, '')
  assert.equal(mission.elapsed, 180)
  assert.equal(mission.remaining, 90)
})
