import test from 'node:test'
import assert from 'node:assert/strict'
import { frame } from '../src/harbour.js'
import { hotel } from '../src/hotel.js'
import { M } from '../src/materials.js'
import { Player } from '../src/player.js'
import { SCALE, SIZE, World } from '../src/world.js'

function build() {
  const world = new World(), lights = []
  hotel(frame(world, lights), world)
  return { world, lights }
}

test('the lobby, all four staircases and rooftop are walkable without jumping', () => {
  const { world } = build()
  const p = new Player({ x: 239 / SCALE, z: 154 / SCALE })
  const idle = new Set()
  function walk(key, axis, destination) {
    const keys = new Set([key]), sign = Math.sign(destination - p[axis] * SCALE)
    for (let i = 0; i < 320 && (destination - p[axis] * SCALE) * sign > 0; i++) p.step(world, keys, 1 / 90)
    for (let i = 0; i < 35; i++) p.step(world, idle, 1 / 90)
    assert.ok(Math.abs(destination - p[axis] * SCALE) < 3, 'clear route to ' + axis + '=' + destination)
  }
  walk('KeyW', 'z', 73)
  for (let level = 0; level < 4; level++) {
    walk('KeyA', 'x', 233)
    walk('KeyW', 'z', 38)
    assert.equal(p.y * SCALE, level * 28 + 14)
    walk('KeyD', 'x', 244)
    walk('KeyS', 'z', 69)
    assert.equal(p.y * SCALE, level * 28 + (level === 3 ? 28 : 29))
  }
  walk('KeyA', 'x', 240)
  walk('KeyS', 'z', 93)
  assert.equal(p.y * SCALE, 112)
})

test('the light switch can be reached from under the entrance canopy', () => {
  const { world, lights } = build()
  assert.ok(lights.length > 0 && lights.length <= 11)
  const p = new Player({ x: 254.5 / SCALE, z: 121 / SCALE })
  const toward = [0, 12 / SCALE - p.eyeHeight, 109.5 / SCALE - p.z]
  assert.equal(world.ray(p.eye, toward, 2)?.id, M.Leaf)
})

test('the four pillars carry the glazed wing independently of the hotel', () => {
  const { world } = build()
  const cut = []
  for (const x of [211, 262]) for (const z of [114, 134]) {
    for (let dx = 0; dx < 4; dx++) for (let dz = 0; dz < 4; dz++) {
      const i = x + dx + SIZE * (z + dz + SIZE * 11)
      assert.equal(world.data[i], M.Brick)
      world.set(x + dx, 11, z + dz, M.Air)
      cut.push(i)
    }
  }
  world.release(cut, [0, 0, 1])
  while (world.search) world.resolve()
  const falling = world.waiting.flatMap(part => part.cells)
  assert.ok(falling.length > 40000)
  assert.ok(falling.every(i => Math.floor(i / SIZE) % SIZE >= 111))
  assert.ok(falling.some(i => Math.floor(i / (SIZE * SIZE)) >= 125), 'the HOTEL sign falls with the wing')
})
