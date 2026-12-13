import test from 'node:test'
import assert from 'node:assert/strict'
import { frame } from '../src/harbour.js'
import { M } from '../src/materials.js'
import { Player } from '../src/player.js'
import { shops } from '../src/shops.js'
import { SCALE, World } from '../src/world.js'

const world = new World(), lights = []
shops(frame(world, lights), world)

test('a standing player can walk in from the street and climb each shop staircase', () => {
  const keys = new Set(['KeyW'])
  for (const [front, edge] of [[94,135],[90,87],[95,31]]) {
    const player = new Player({ x: (front+8)/SCALE, z: (edge+12.5)/SCALE })
    function walk(yaw, arrived) {
      player.yaw = yaw
      for (let frame=0; frame<160 && !arrived(); frame++) player.step(world,keys,1/60)
      assert.ok(arrived(), 'clear path from the shop at street cell ' + edge)
    }
    walk(-Math.PI/2, () => player.x*SCALE < front-51)
    assert.equal(player.y*SCALE, 31)
    if (front === 90) continue
    walk(Math.PI, () => player.z*SCALE > edge+24)
    walk(Math.PI/2, () => player.x*SCALE > front-14)
    assert.equal(player.y*SCALE, 57)
  }
})

test('the espresso machine and record player have reachable controls above their counters', () => {
  assert.equal(lights.length, 6)
  for (const [x,y,z] of [[70,14,165],[74,11,57]]) {
    assert.equal(world.get(x,y,z), M.Tail)
    const player = new Player({x:(x+11)/SCALE, y:1/SCALE, z:(z+.5)/SCALE})
    const path = [(x+.5)/SCALE-player.x, (y+.5)/SCALE-player.eye[1], 0]
    const hit = world.ray(player.eye,path,2)
    assert.equal(hit?.id, M.Tail)
  }
})
