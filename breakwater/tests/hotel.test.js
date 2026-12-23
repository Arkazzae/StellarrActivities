import test from 'node:test'
import assert from 'node:assert/strict'
import { frame } from '../src/harbour.js'
import { Doors } from '../src/doors.js'
import { hotel } from '../src/hotel.js'
import { M } from '../src/materials.js'
import { Player } from '../src/player.js'
import { SCALE, SIZE, DEPTH, World } from '../src/world.js'
import { sever, ticks } from './support.js'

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
  const doors = new Doors(world)
  assert.equal(doors.items.length,15)
  assert.ok(doors.items.every(d=>d.cells.size===d.w*d.h))
  assert.ok(lights.length > 0 && lights.length <= 11)
  const p = new Player({ x: 254.5 / SCALE, z: 121 / SCALE })
  const toward = [0, 12 / SCALE - p.eyeHeight, 109.5 / SCALE - p.z]
  assert.equal(world.ray(p.eye, toward, 2)?.id, M.Leaf)
})

test('the four pillars carry the glazed wing independently of the hotel', () => {
  const { world } = build()
  new Doors(world)
  const cut = []
  for (const x of [211, 262]) for (const z of [114, 134]) {
    for (let dx = 0; dx < 4; dx++) for (let dz = 0; dz < 4; dz++) {
      assert.equal(world.get(x + dx, 11, z + dz), M.Brick)
      cut.push([x + dx, 11, z + dz])
    }
  }
  world.track()
  sever(world, cut)
  const falling = new Set()
  world.structure.world.fire = { carry: nodes => { for (const n of nodes) for (const i of n.cells) falling.add(i) } }
  ticks(world, 6)
  // The wing leans on the front wall. Only its joints with that wall tear.
  const front = [...falling].filter(i => Math.floor(i / SIZE) % DEPTH >= 111)
  assert.ok(front.length > 40000, front.length + ' cells of the wing came loose')
  assert.ok(falling.size - front.length < 4000)
  assert.ok(front.some(i => Math.floor(i / (SIZE * DEPTH)) >= 125), 'the HOTEL sign falls with the wing')
})

test('all four furnished balconies can be reached from the upstairs hall on foot', () => {
  const {world}=build()
  for(const y of [28,84]) for(const east of [false,true]) {
    const p=new Player({x:(east?262:217)/SCALE,y:y/SCALE,z:67/SCALE})
    function walk(axis,to) {
      const positive=to>p[axis]*SCALE
      const keys=new Set([axis==='x'?(positive?'KeyD':'KeyA'):(positive?'KeyS':'KeyW')])
      const remaining=()=> (to-p[axis]*SCALE)*(positive?1:-1)
      for(let i=0;i<220 && remaining()>0;i++) p.step(world,keys,1/90)
      assert.ok(remaining()<=0, 'blocked on floor '+y+' at '+[p.x*SCALE,p.z*SCALE]+' toward '+axis+'='+to)
      p.vx=p.vz=0
    }
    walk('x',east?306.4:194)
    walk('z',101)
    walk('x',east?298:183)
    walk('z',112)
    assert.equal(p.y*SCALE,y)
  }
})
