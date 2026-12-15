import test from 'node:test'
import assert from 'node:assert/strict'
import { east } from '../src/east.js'
import { frame } from '../src/harbour.js'
import { M } from '../src/materials.js'
import { Player } from '../src/player.js'
import { DEPTH, SCALE, SIZE, World } from '../src/world.js'

const world = new World(SIZE, DEPTH), lights = []
const { cables, landmarks } = east(frame(world, lights), world)

test('east leaves both roads and all adjacent districts clear', () => {
  assert.equal(landmarks.length, 4)
  assert.equal(lights.length, 5)
  for (const [a, b] of cables) for (const point of [a, b]) assert.ok(world.get(...point))
  const { data, plane } = world
  const queue = []
  function add(i) {
    if (!data[i] || world.marks[i]) return
    world.marks[i] = 1
    queue.push(i)
  }
  for (let i = 0; i < plane; i++) add(i)
  let count = 0
  while (queue.length) {
    const i = queue.pop(), x = i % SIZE, z = Math.floor(i % plane / SIZE)
    if (x < 384 || z >= 384 || (x >= 548 && x <= 612) || (z >= 172 && z <= 236))
      assert.fail('intrusion into adjacent lot or road at ' + [x, z])
    count++
    if (x) add(i - 1)
    if (x < SIZE - 1) add(i + 1)
    if (z) add(i - SIZE)
    if (z < DEPTH - 1) add(i + SIZE)
    add(i - plane)
    add(i + plane)
  }
  assert.ok(count > 400000 && count <= 600000)
  for (let i = 0; i < data.length; i++) {
    if (data[i] && !world.marks[i]) assert.fail('unsupported voxel at ' +
      [i % SIZE, Math.floor(i / plane), Math.floor(i % plane / SIZE)])
  }
  world.marks.fill(0)
})

// Simulate walking from the pavement, never jumping, flying or teleporting.
function walker(x, z) {
  const p = new Player({ x: x / SCALE, z: z / SCALE })
  const idle = new Set()
  function walk(axis, end, height = 0) {
    const sign = Math.sign(end - p[axis] * SCALE)
    const key = axis === 'x' ? (sign > 0 ? 'KeyD' : 'KeyA') : (sign > 0 ? 'KeyS' : 'KeyW')
    const keys = new Set([key])
    for (let i = 0; i < 320 && (end - p[axis] * SCALE) * sign > 1.6; i++) p.step(world, keys, 1 / 90)
    for (let i = 0; i < 36; i++) p.step(world, idle, 1 / 90)
    assert.ok(Math.abs(end - p[axis] * SCALE) < 2, 'blocked on approach to ' + axis + '=' + end +
      ' at ' + [p.x * SCALE, p.y * SCALE, p.z * SCALE])
    assert.equal(p.y * SCALE, height)
  }
  function button(x, y, z) {
    const direction = [x, y, z].map((n, i) => (n + .5) / SCALE - p.eye[i])
    assert.equal(world.ray(p.eye, direction, 2.35)?.id, M.Leaf)
  }
  return { walk, button }
}

test('operator console and both galleries can be reached from the turbine hall', () => {
  const { walk, button } = walker(462, 170)
  walk('z', 126)
  walk('x', 450.5)
  button(450, 11, 116)
  walk('x', 431)
  walk('z', 53)
  for (const y of [0, 28]) {
    walk('x', 406, y)
    walk('z', 22, y + 14)
    walk('x', 419, y + 14)
    walk('z', 53, y + 28)
  }
})

test('the cinema entrance leads to both the front row and the projector', () => {
  const audience = walker(669, 171)
  audience.walk('z', 87.5)
  audience.walk('x', 689)
  audience.walk('z', 34)
  const { walk, button } = walker(669, 171)
  walk('z', 131)
  walk('x', 639)
  walk('z', 99, 14)
  walk('x', 652, 14)
  walk('z', 132, 28)
  walk('x', 698, 28)
  walk('z', 104, 28)
  walk('x', 688.5, 28)
  button(688, 39, 96)
})

test('the cinema side exit is a walkable opening below the film strip', () => {
  const { walk } = walker(614, 68)
  walk('x', 636)
  walk('z', 40)
  assert.equal(world.get(627, 30, 68), M.Cream)
})

test('pipework leaves the eastern turbine hall entrance clear', () => {
  const { walk } = walker(541, 89)
  walk('x', 518)
  walk('z', 68)
  assert.equal(world.get(536, 12, 120), M.Yellow)
})

test('market street reaches the mezzanine cafe above the stalls', () => {
  const { walk } = walker(467, 232)
  walk('z', 328)
  walk('x', 474)
  walk('z', 360, 14)
  walk('x', 461, 14)
  walk('z', 328, 28)
  walk('x', 491, 28)
})

test('both delivery lanes lead past the stacked crates to the central market aisle', () => {
  for (const x of [448.5, 485.5]) {
    const { walk } = walker(x, 380)
    walk('z', 328)
    walk('x', 467)
  }
})

test('cutting the market weather vane releases its arrow but leaves the clock and roof intact', () => {
  const pole = [467, 83, 289]
  assert.equal(world.get(...pole), M.Iron)
  assert.equal(world.get(479, 91, 289), M.Yellow)
  world.set(...pole, M.Air)
  world.release([world.index(...pole)], [0, -1, 0])
  for (let i = 0; i < 45; i++) world.fractureStep(1 / 90)
  assert.ok(world.clusters.some(body => body.y * SCALE > 83))
  assert.equal(world.get(479, 91, 289), M.Air)
  assert.equal(world.get(467, 77, 289), M.TealDark)
  assert.equal(world.get(467, 73, 258), M.Red)
})
