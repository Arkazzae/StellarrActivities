import test from 'node:test'
import assert from 'node:assert/strict'
import { M } from '../src/materials.js'
import { portDetails } from '../src/port-details.js'
import { buildHarbour } from '../src/harbour.js'
import { World, PORT as SIZE, SCALE } from '../src/world.js'
import { Player } from '../src/player.js'

function fullYard(world) {
  const level=buildHarbour(world)
  portDetails(world,level)
  return level
}

test('every part of the initial yard is supported by a face-connected path to the quay', () => {
  const world = new World(SIZE,SIZE)
  fullYard(world)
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

test('walkable routes from the market gate reach the launch, warehouse and signal desk', () => {
  const world = new World(SIZE,SIZE)
  fullYard(world)
  const player = new Player({x:4.5/SCALE,z:236.5/SCALE})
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
  const start = Math.floor(player.z * SCALE) * SIZE + Math.floor(player.x * SCALE)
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
  // Check real surfaces, not just an empty point near a marked building.
  for (const [name,i,j,k,material] of [
    ['Hall 07 switch on the gate runner',203,11,201,M.Leaf],
    ['launch rail in Hall 07',227,12,133,M.Teal],
    ['parts bin in the second warehouse bay',16,10,148,M.Cream],
    ['dockmaster’s horn button',317,11,336,M.Tail],
  ]) {
    assert.equal(world.get(i,j,k),material,name)
    assert.ok(queue.some(cell => {
      const x = cell % SIZE, z = Math.floor(cell / SIZE)
      if (Math.abs(x-i)>12 || Math.abs(z-k)>12) return false
      const eye = [(x+.5)/SCALE,player.eyeHeight,(z+.5)/SCALE]
      const ray = [(i-x)/SCALE,(j+.5)/SCALE-eye[1],(k-z)/SCALE]
      const hit = world.ray(eye,ray,1.5)
      return hit?.id===material && hit.point.every((v,n)=>
        Math.floor(v*SCALE-.5*hit.normal[n])===[i,j,k][n])
    }),name)
  }
})
