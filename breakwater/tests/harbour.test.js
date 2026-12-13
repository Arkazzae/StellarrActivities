import test from 'node:test'
import assert from 'node:assert/strict'
import { buildHarbour } from '../src/harbour.js'
import { World, SIZE, SCALE } from '../src/world.js'
import { Player } from '../src/player.js'

test('every part of the initial yard is supported by a face-connected path to the quay', () => {
  const world = new World()
  buildHarbour(world)
  const data = world.data, plane = SIZE * SIZE, stack = []
  function visit(i) {
    if (data[i]) {
      stack.push(i)
      data[i] = 0
    }
  }
  for (let i = 0; i < plane; i++) visit(i)
  while (stack.length) {
    const i = stack.pop()
    if (i % SIZE) visit(i - 1)
    if (i % SIZE < SIZE - 1) visit(i + 1)
    if (i % plane >= SIZE) visit(i - SIZE)
    if (i % plane < plane - SIZE) visit(i + SIZE)
    visit(i - plane)
    visit(i + plane)
  }
  assert.equal(data.findIndex(Boolean), -1)
})

test('all cases are visible within reach from walkable paths, even without demolition', () => {
  const world = new World()
  const { spawn, targets } = buildHarbour(world)
  const player = new Player(spawn)
  const state = new Uint8Array(SIZE * SIZE)
  // Centre the player on each cell and reserve a five-cell footprint.
  // Exclude stairs, jumps and crouching to check the simplest available route.
  const height = Math.ceil(player.height * SCALE)
  for (let z = 0; z < SIZE; z++) for (let x = 0; x < SIZE; x++) {
    for (let y = 0; y < height; y++) {
      if (!world.get(x, y, z)) continue
      for (let j = Math.max(0, z - 2); j <= Math.min(SIZE - 1, z + 2); j++) {
        state.fill(1, j * SIZE + Math.max(0, x - 2), j * SIZE + Math.min(SIZE, x + 3))
      }
      break
    }
  }
  const start = Math.floor(spawn.z * SCALE) * SIZE + Math.floor(spawn.x * SCALE)
  assert.equal(state[start], 0)
  const queue = [start]
  state[start] = 2
  for (let i = 0; i < queue.length; i++) {
    const cell = queue[i]
    for (const n of [cell - 1, cell + 1, cell - SIZE, cell + SIZE]) {
      if (n < SIZE * 2 || n >= (SIZE - 2) * SIZE || n % SIZE < 2 || n % SIZE >= SIZE - 2 || state[n]) continue
      state[n] = 2
      queue.push(n)
    }
  }
  assert.equal(targets.length, 3)
  for (const target of targets) {
    assert.ok(queue.some(i => {
      const x = (i % SIZE + .5) / SCALE, z = (Math.floor(i / SIZE) + .5) / SCALE
      const ray = [target.x - x, target.y - player.eyeHeight, target.z - z]
      const distance = Math.hypot(...ray)
      return distance <= 1.5 && !world.ray([x, player.eyeHeight, z], ray, distance)
    }), target.name)
  }
})
