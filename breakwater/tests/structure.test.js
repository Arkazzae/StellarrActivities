import test from 'node:test'
import assert from 'node:assert/strict'
import { frame } from '../src/harbour.js'
import { hotel } from '../src/hotel.js'
import { World, SIZE, DEPTH, SCALE } from '../src/world.js'
import { M } from '../src/materials.js'

const index = (x,y,z) => x + SIZE*(z+DEPTH*y)

test('a local failure in the hotel takes down the unsupported wing but spares nearby bays', () => {
  const w = new World()
  hotel(frame(w,[]),w)
  const fractures = []
  w.onFracture = (point,id,count) => fractures.push({point,id,count})
  const strike = z => w.hit(w.ray([213/SCALE,1.5,(z+12)/SCALE],[0,0,-1],2),2)
  const deck = () => w.get(213,83,121)
  assert.ok(deck())
  strike(134)
  w.step(2)
  assert.equal(fractures.length,0)
  assert.ok(deck())
  strike(114)
  w.step(0.35)
  assert.ok(fractures.length > 0)
  assert.ok(w.clusters.length > 0)
  const firstWave = fractures.length
  w.step(5)
  assert.ok(fractures.length > firstWave)
  assert.ok(fractures.some(({point,count}) => point[1] > 9 && count > 100))
  assert.equal(deck(),M.Air)
  assert.ok(w.get(262,83,121))
  assert.ok(w.get(262,11,114))
  assert.equal(w.clusters.length,0)
})

test('a heavy dropped slab damages the lower deck on impact and leaves editable rubble', () => {
  const w = new World()
  w.box(34,0,34,2,16,2,M.Concrete)
  w.box(32,16,32,36,1,36,M.Plank)
  w.box(44,70,44,12,2,12,M.Brick)
  const impacts = []
  w.onFracture = (point,id,count) => impacts.push({point,id,count})
  w.release([index(48,69,48)],[0,1,0])
  assert.equal(impacts.length,1)
  assert.equal(impacts[0].id,M.Brick)
  w.step(3)
  const secondary = impacts.find(({id}) => id === M.Plank)
  assert.ok(secondary)
  assert.equal(secondary.point[1],16.5/SCALE)
  assert.ok(secondary.count > 10)
  assert.equal(w.clusters.length,0)
  assert.ok(w.data.includes(M.Brick))
})

test('a falling sign loses power and scatters across the quay instead of rebuilding a tower', () => {
  const w = new World()
  w.box(48,72,48,14,21,3,M.Glow)
  w.box(48,72,48,14,1,3,M.Lamp)
  w.box(48,92,48,14,1,3,M.Tail)
  w.release([index(48,71,48)],[0,1,0])
  w.step(4)
  let occupied = 0, count = 0, peak = 0
  for (let y=0; y<100; y++) for (let z=0; z<110; z++) for (let x=0; x<110; x++) {
    const id = w.get(x,y,z)
    if (!id) continue
    assert.ok(id === M.Glass || id === M.Tin)
    if (!y) occupied++
    peak = Math.max(peak,y+1)
    count++
  }
  assert.ok(occupied > 4*14*3)
  assert.ok(count >= 0.95*14*21*3)
  assert.ok(peak < 9)
})

test('over 64 large sections stay visible until a slot opens and settle instead of vanishing', () => {
  const w = new World()
  w.box(96,148,96,160,3,160,M.Concrete)
  w.box(120,0,120,1,148,1,M.Iron)
  const volume = 160*160*3
  let impacts = 0, landed = 0
  w.onImpact = (point,id,n) => { impacts++; landed += n }
  const hit = w.ray([120.5/SCALE,18,16],[0,0,-1])
  w.hit(hit,1)
  // Large connectivity searches and the actual disassembly are both staged.
  assert.ok(w.search)
  w.step(0.45)
  assert.ok(w.waiting.length && w.clusters.length)
  for (const part of w.waiting) assert.ok(w.data[part.cells[0]])
  for (let i=0; i<480; i++) {
    w.step(1/60)
    assert.ok(w.clusters.length <= 64)
    assert.ok(w.particles.length <= 480)
  }
  assert.equal(w.waiting.length,0)
  assert.equal(w.clusters.length,0)
  assert.ok(impacts > 64)
  assert.ok(landed >= volume*0.98)
  let rubble = 0
  for (let i=0; i<24*SIZE*DEPTH; i++) if (w.data[i] === M.Concrete) rubble++
  assert.ok(rubble > volume*0.9)
})

test('restarting cancels suspended connectivity and resets support damage', () => {
  const w = new World()
  w.box(32,0,32,4,36,4,M.Iron)
  w.box(32,36,32,96,2,96,M.Timber)
  w.building(32,0,32,96,38,96,[36])
  const cut = []
  for (let z=32; z<36; z++) for (let x=32; x<36; x++) {
    cut.push(index(x,14,z))
    w.set(x,14,z,M.Air)
  }
  w.release(cut,[0,0,1])
  assert.ok(w.search)
  w.box(32,14,32,4,1,4,M.Iron)
  w.resetStructure()
  w.step(2)
  assert.equal(w.structure.floors[0].lost,0)
  assert.equal(w.search,null)
  assert.equal(w.waiting.length+w.structure.panels.length+w.clusters.length,0)
  assert.equal(w.get(32,36,32),M.Timber)
})

test('gravity is independent of material, chunk mass and frame rate', () => {
  const w = new World()
  for (const [id,size,rate] of [[M.Plank,3,30],[M.Concrete,9,60],[M.Iron,5,90]]) {
    w.box(48,142,48,size,2,size,id)
    w.release([index(48,141,48)],[0,-1,0])
    const b = w.clusters[0]
    const initial = b.y
    assert.equal(b.vy,0)
    for (let i=0;i<rate/2;i++) w.step(1/rate)
    assert.ok(Math.abs(b.vy+5)<1e-8)
    assert.ok(Math.abs(initial-b.y-1.25)<1e-8)
    w.step(1)
    assert.ok(Math.abs(b.vy+15)<1e-8)
    assert.ok(Math.abs(initial-b.y-11.25)<1e-8)
    w.clusters.length=0
  }
})

test('an overhanging beam tips toward its heavy end when it breaks free', () => {
  const w = new World()
  w.box(10,44,10,2,6,3,M.Plank)
  w.box(10,50,10,25,2,3,M.Steel)
  w.release([index(10,43,10)],[0,-1,0])
  const b = w.clusters[0]
  assert.ok(b.x>21/SCALE)
  assert.ok(b.wz<0)
  w.step(.5)
  assert.ok(b.rz<-.05)
})

test('both ends of a broken wall keep moving before they settle independently', () => {
  const w = new World(), hits = [], strikes = []
  w.onStrike = (point,id,n) => strikes.push({point,id,n})
  w.onImpact = (point,id,n) => hits.push(n)
  w.box(70,50,80,16,30,2,M.Brick)
  w.release([index(71,49,81)],[0,-1,0])
  const parent=w.clusters[0]
  for (let i=0;i<300 && !strikes.length;i++) w.step(1/180)
  assert.equal(strikes.length,1)
  assert.equal(hits.length,0)
  assert.equal(w.clusters.length,2)
  const [foot,upper]=w.clusters
  assert.ok(foot.vy>0 && upper.vy<0 && upper.y>foot.y+1)
  assert.equal(foot.voxels.length,strikes[0].n)
  assert.equal(foot.voxels.length+upper.voxels.length,16*30*2)
  for(const axis of ['x','y','z']) {
    const center=(foot[axis]*foot.mass+upper[axis]*upper.mass)/parent.mass
    assert.ok(Math.abs(center-parent[axis])<1e-8)
  }
  w.step(.1)
  assert.equal(w.clusters.length,2)
  w.step(3)
  assert.equal(w.clusters.length,0)
  assert.ok(hits.length>=2)
  assert.equal(hits.reduce((sum,n)=>sum+n,0),16*30*2)
})
