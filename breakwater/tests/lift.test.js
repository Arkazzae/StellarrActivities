import test from 'node:test'
import assert from 'node:assert/strict'
import { World, SCALE, PORT as SIZE } from '../src/world.js'
import { Lift } from '../src/lift.js'
import { Player } from '../src/player.js'
import { buildHarbour, forkBounds } from '../src/harbour.js'
import { M } from '../src/materials.js'

function setup() {
  const world = new World(SIZE,SIZE)
  const {fork} = buildHarbour(world)
  const lift = new Lift(world,false,fork)
  const player = new Player({x:lift.x,z:lift.z+2})
  function drive(keys,frames) {
    const buttons = new Set(keys)
    for (let i=0; i<frames; i++) {
      if (!lift.driving) player.step(world,buttons,1/60)
      lift.step(world,player,buttons,1/60)
      world.step(1/60,player)
    }
  }
  return {world,lift,player,drive,fork}
}

test('lift becomes a dynamic model and keeps pedestrians outside its parked body', () => {
  const {world,lift,player,drive,fork} = setup()
  const {w,d,h} = forkBounds, {x,z} = fork
  assert.ok(lift.voxels.length > 1000)
  for (let j=0; j<h; j++) for (let k=z; k<z+d; k++) for (let i=x; i<x+w; i++)
    assert.equal(world.get(i,j,k),0)
  drive(['KeyW'],60)
  assert.ok(player.z-lift.z > 1.4)
  assert.ok(lift.near(player))
  assert.ok(lift.toggle(world,player))
  assert.equal(player.x,lift.x)
  assert.equal(player.z,lift.z)
  assert.ok(lift.toggle(world,player))
  assert.ok(player.z-lift.z > 1.4)
  player.x += 6
  assert.equal(lift.toggle(world,player),false)
})

test('there is no boarding through walls or dismounting into a blocked exit', () => {
  const {world,lift,player} = setup()
  const x = Math.floor(lift.x*SCALE), z = Math.floor(lift.z*SCALE)
  world.box(x-13,0,z+12,26,22,1,M.Brick)
  assert.equal(lift.toggle(world,player),false)
  player.z = lift.z-2
  assert.equal(lift.toggle(world,player),true)
  world.box(x-13,0,z-12,26,22,1,M.Brick)
  world.box(x-16,0,z-13,1,22,26,M.Brick)
  assert.equal(lift.toggle(world,player),false)
  assert.equal(lift.driving,true)
  world.box(x-13,0,z+12,26,22,1,M.Air)
  assert.equal(lift.toggle(world,player),true)
  assert.ok(player.z > lift.z)
  assert.ok(player.grounded)
})

test('speed breaks obstacles in the yard, and the vehicle stops at the water', () => {
  const {world,lift,player,drive} = setup()
  let impacts = 0, removed = 0
  lift.onSmash = (hit,count) => {
    assert.ok(hit.id)
    impacts++
    removed += count
  }
  lift.toggle(world,player)
  drive(['KeyW'],140)
  assert.ok(impacts >= 1 && removed > 0)
  assert.equal(lift.x,player.x)
  assert.ok(lift.x > 20)
  world.data.fill(0)
  drive(['KeyW','ShiftLeft'],200)
  assert.equal(lift.speed,0)
  assert.ok(lift.x > 44 && lift.x < SIZE/SCALE-3)
  drive(['KeyS'],60)
  assert.ok(lift.x < 43 && lift.speed < 0)
})

test('steering, braking and low-speed contacts do not destroy a wall', () => {
  const {world,lift,player,drive} = setup()
  const front = Math.ceil(lift.x*SCALE)+31, z = Math.floor(lift.z*SCALE)
  world.box(front,0,z-25,1,30,50,M.Brick)
  lift.toggle(world,player)
  drive(['KeyW'],60)
  assert.equal(lift.speed,0)
  assert.equal(world.particles.length,0)
  assert.equal(world.get(front,10,z),M.Brick)
  drive(['KeyS'],40)
  drive(['KeyS','KeyA'],20)
  assert.ok(lift.yaw > Math.PI/2)
  assert.equal(player.yaw,lift.yaw)
  drive(['Space'],45)
  assert.equal(lift.speed,0)
  assert.equal(lift.ry,Math.PI/2-lift.yaw)
})
