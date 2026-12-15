import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PORT, SCALE, World } from '../src/world.js'
import { Player } from '../src/player.js'
import { EAST } from '../src/geography.js'
import { M } from '../src/materials.js'
import { frame } from '../src/harbour.js'
import { dunes } from '../src/dunes.js'

function plant(offset=0) {
  const world = new World(offset+PORT, PORT)
  const lights = []
  const g = frame(world, lights, offset)
  dunes({
    box(x,y,z,w,h,d,id) {
      assert.ok(x > 0 && z > 0 && x+w < PORT && z+d < PORT)
      assert.ok(y >= 0 && y+h <= 3)
      assert.ok(id > 0)
      g.box(x,y,z,w,h,d,id)
    },
  })
  assert.equal(lights.length, 0)
  return world
}

test('quay scrub is repeatable and every branch is face-connected to the paving', () => {
  const world = plant()
  const { plane } = world
  const cells = world.data.slice(0, 3*plane)
  world.data.fill(0, 0, 3*plane)
  dunes(frame(world, []))
  assert.deepEqual(world.data.subarray(0, 3*plane), cells)

  for (const id of [M.Fern,M.Sprout,M.Willow,M.Reed,M.Heather,M.Petal,M.Stone]) {
    assert.ok(cells.includes(id))
  }
  const queue = []
  const steps = [1,-1,PORT,-PORT,plane,-plane]
  let count = 0, faces = 0
  for (let i=0; i<cells.length; i++) {
    if (!cells[i]) continue
    count++
    if (i < plane) queue.push(i)
    for (const step of steps) if (!cells[i+step]) faces++
  }
  // Match the footprint and mesh budget of the original quay grass.
  assert.ok(count > 8500 && count < 11500)
  assert.ok(faces < 33000)
  while (queue.length) {
    const i = queue.pop()
    if (!cells[i]) continue
    cells[i] = 0
    count--
    for (const step of steps) if (cells[i+step]) queue.push(i+step)
  }
  assert.equal(count, 0, 'unrooted foliage')
})

test('walking through flowering patches and shoreline stones needs no jumping', () => {
  const world = plant(EAST*SCALE)
  world.coastal = true
  const keys = new Set(['KeyW'])
  for (const [x,z,end] of [[4,315,102],[169,354,246],[301,74,379]]) {
    const player = new Player({ x:EAST+x/SCALE, z:z/SCALE, yaw:Math.PI/2 })
    let high = 0
    for (let i=0; i<240 && (player.x-EAST)*SCALE < end; i++) {
      player.step(world, keys, 1/60)
      high = Math.max(high, player.y)
    }
    assert.ok(high > 0 && high <= 3/SCALE)
    assert.ok((player.x-EAST)*SCALE >= end, 'blocked on row ' + z)
  }
})
