import test from 'node:test'
import assert from 'node:assert/strict'
import { Fire, patchCapacity, fireCapacity } from '../src/fire.js'
import { World, SCALE } from '../src/world.js'
import { Earth } from '../src/earth.js'
import { M } from '../src/materials.js'

const midpoint = (x,y,z) => [x,y,z].map(v => (v+0.5)/SCALE)
const target = (x,y,z) => ({point:midpoint(x,y,z),normal:[0,0,1]})

test('ignition respects the palette and selects the nearest exposed siding beside a metal trim', () => {
  const w = new World(), f = new Fire(w)
  for (const id of [M.Steel,M.Iron,M.Stone,M.Concrete,M.Glass,M.Brick,M.Black]) {
    w.set(20,0,20,id)
    assert.equal(f.ignite(target(20,0,20)),false)
  }
  w.set(20,0,20,M.Steel)
  w.set(21,0,20,M.Plank)
  w.set(18,0,20,M.Red)
  const hit = w.ray(midpoint(20,0,25),[0,0,-1])
  assert.ok(f.ignite(hit))
  assert.equal(f.cells.length,1)
  const {x,y,z} = f.cells[0]
  assert.deepEqual([x,y,z],midpoint(21,0,20))
  f.step(7)
  assert.equal(w.get(20,0,20),M.Steel)
  assert.equal(w.get(18,0,20),M.Red)
  assert.equal(w.get(21,0,20),M.Air)
})

test('fire needs an exposed face and a cell removed by another tool leaves no emitter behind', () => {
  const w = new World(), f = new Fire(w)
  w.box(9,0,9,3,3,3,M.Concrete)
  w.set(10,1,10,M.Bark)
  assert.equal(f.ignite(target(10,1,10)),false)
  w.set(10,1,11,M.Air)
  assert.ok(f.ignite(target(10,1,10)))
  w.set(10,1,11,M.Stone)
  f.step(1/90)
  assert.equal(f.cells.length,0)
  w.set(10,1,11,M.Air)
  assert.ok(f.ignite(target(10,1,10)))
  w.hit(w.ray(midpoint(10,1,16),[0,0,-1]),0)
  f.step(1/90)
  assert.equal(f.cells.length,0)
})

test('a charred support releases a connected upper section on consumption', () => {
  const w = new World(), f = new Fire(w)
  w.box(30,0,20,1,7,1,M.Wood)
  w.box(27,7,19,7,1,3,M.Steel)
  let removed = 0
  f.onBurn = count => { removed += count }
  assert.ok(f.ignite(target(30,0,20)))
  assert.equal(f.ignite(target(30,0,20)),false)
  f.step(2)
  assert.equal(w.get(30,0,20),M.Black)
  assert.ok(f.cells.length > 1)
  assert.equal(w.clusters.length,0)
  f.step(3)
  assert.ok(removed >= 1)
  assert.equal(w.get(30,0,20),M.Air)
  assert.ok(w.clusters.some(body => body.voxels.some(v => v[3] === M.Steel)))
  assert.equal(f.cells.length,0)
})

test('extinguishing is local, prevents immediate spread and reset clears pending updates', () => {
  const w = new World(), f = new Fire(w)
  w.box(10,0,20,20,1,1,M.Leaf)
  assert.ok(f.ignite(target(10,0,20)))
  f.step(0.13)
  assert.ok(f.ignite(target(11,0,20)))
  assert.ok(f.ignite(target(29,0,20)))
  assert.equal(f.extinguish(midpoint(10,0,20),0.1),1)
  f.step(1)
  assert.ok(f.cells.length >= 2)
  assert.equal(w.get(10,0,20),M.Leaf)
  const remaining = f.cells.length
  assert.equal(f.extinguish(midpoint(20,0,20),4),remaining)
  assert.equal(f.cells.length,0)
  f.step(1)
  assert.equal(w.get(10,0,20),M.Leaf)
  f.reset()
  assert.ok(f.ignite(target(10,0,20)))
  f.reset()
  f.step(4)
  assert.equal(w.get(10,0,20),M.Leaf)
})

test('bounded spread and heat are independent of frame rate', () => {
  const w = new World(), f = new Fire(w)
  function simulate(steps) {
    w.box(10,0,20,48,36,1,M.Red)
    f.reset()
    f.ignite(target(34,18,20))
    for (let i=0; i<steps; i++) {
      f.step(8/steps)
      assert.ok(f.active.size <= fireCapacity && [...f.patches.values()].every(p=>p.length<=patchCapacity))
      assert.ok(f.cells.every(c => c.heat >= 0 && c.heat <= 1))
    }
    assert.ok(f.cells.length > 30)
    assert.equal(new Set(f.cells.map(c => c.key)).size,f.cells.length)
    return f.cells.map(c => [c.key,c.id,Math.round(c.age*1000)])
  }
  assert.deepEqual(simulate(720),simulate(1))
})

test('a saturated front leaves room for distant fires and spreads work across steps',()=>{
  const w=new World(384,320), f=new Fire(w)
  // 96 different 4 m blocks, all with exposed combustible surfaces.
  for(let z=0;z<256;z+=32) for(let x=0;x<384;x+=32) {
    w.box(x,0,z,17,1,16,M.Plank)
    for(let i=0;i<patchCapacity;i++) assert.ok(f.add(x+i%16,0,z+(i>>4),M.Plank))
    assert.ok(!f.ignite(target(x+16,0,z)))
  }
  assert.equal(f.patches.size,96)
  assert.equal(f.active.size,fireCapacity)
  w.dirty.clear()
  const changed=new Set()
  let removed=0
  f.onBurn=n=>removed+=n
  for(let i=0;i<350;i++) {
    f.step(1/90)
    for(const k of w.dirty) changed.add(k)
    assert.ok(w.dirty.size<96)
    w.dirty.clear()
  }
  assert.ok(removed>=fireCapacity)
  assert.ok(changed.size>=96)
  assert.equal(f.cells.length,f.active.size)
  f.reset()
  assert.equal(f.patches.size,0)
  assert.ok(f.batches.every(b=>!b.size))
})

test('an edit through a chunk boundary invalidates its occluded neighbour',()=>{
  const w=new World(64,64), f=new Fire(w)
  w.box(30,0,9,3,3,3,M.Concrete)
  w.set(31,1,10,M.Wood)
  w.set(32,1,10,M.Air)
  assert.ok(f.ignite(target(31,1,10)))
  w.set(32,1,10,M.Stone)
  w.dirty.clear()
  f.step(1/90)
  assert.equal(f.active.size,0)
})

test('underground fixtures can be doused or removed by digging',()=>{
  const w=new World(128,128), f=new Fire(w)
  w.earth=new Earth(w)
  w.box(56,-28,24,8,7,9,M.Air)
  w.set(59,-27,28,M.Wood)
  w.set(60,-27,28,M.Teal)
  assert.ok(f.ignite(target(59,-27,28)))
  assert.ok(f.ignite(target(60,-27,28)))
  assert.equal(f.extinguish(midpoint(59,-27,28),.08),1)
  w.set(60,-27,28,M.Air)
  f.step(1/90)
  assert.equal(f.active.size,0)
})
