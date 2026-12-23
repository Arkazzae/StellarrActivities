import test from 'node:test'
import assert from 'node:assert/strict'
import { frame } from '../src/harbour.js'
import { hotel } from '../src/hotel.js'
import { World, SCALE } from '../src/world.js'
import { M } from '../src/materials.js'
import { MAX_BODIES } from '../src/rigid.js'
import { RUBBLE } from '../src/structure.js'
import { box, count, largest, loose, release, sever, ticks } from './support.js'

function build() {
  const w=new World()
  hotel(frame(w,[]),w)
  w.track()
  return w
}

// Cells of the hotel that still belong to the building, not to rubble.
function standing(w) {
  let n=0
  for(let y=16;y<140;y++) for(let z=14;z<140;z++) {
    const row=w.index(150,y,z)
    for(let i=row;i<row+180;i++) if(w.data[i] && w.marks[i]!==RUBBLE) n++
  }
  return n
}

test('a finished building carries itself and a hole in one wall does not bring it down',()=>{
  const w=build(), whole=standing(w)
  const hole=[...box(231,14,105,18,12,6)].filter(c=>w.get(...c))
  assert.ok(hole.length>100)
  sever(w,hole)
  ticks(w,180)
  assert.equal(w.clusters.length,0)
  assert.ok(standing(w)>whole-hole.length-400)
})

test('a building that loses a slice of its ground floor comes down and breaks up',()=>{
  const w=build(), whole=standing(w)
  sever(w,[...box(150,8,14,180,6,126)].filter(c=>w.get(...c)))
  let peak=0
  ticks(w,30)
  assert.ok(largest(w)>500,'it leaves the ground as one piece')
  for(let i=0;i<14;i++) {
    ticks(w,30)
    peak=Math.max(peak,w.clusters.length)
    assert.ok(w.clusters.length<=MAX_BODIES+40)
  }
  // The old solver left the upper floors standing on a cushion of rubble.
  assert.ok(standing(w)<.25*whole)
  assert.ok(largest(w)<60,'no storey survives the fall in one piece, largest '+largest(w))
  assert.ok(peak>120)
  for(const b of w.clusters) if(b.nodes.length>3) assert.ok(b.y<9,'nothing hangs in the air')
})

test('two missing columns bring down their part of the front and no more',()=>{
  const w=build(), whole=standing(w)
  const part=(from,to)=>{
    let n=0
    for(const [x,y,z] of box(from,30,60,to-from,70,50)) if(w.get(x,y,z) && w.marks[w.index(x,y,z)]!==RUBBLE) n++
    return n
  }
  const left=part(160,220), right=part(262,312)
  sever(w,[...box(205,5,106,17,7,18)].filter(c=>w.get(...c)))
  ticks(w,450)
  const share=standing(w)/whole
  assert.ok(share>.4 && share<.97,share+' of the hotel is still standing')
  assert.ok(part(262,312)/right>part(160,220)/left)
})

test('a heavy slab breaks the deck it falls on',()=>{
  const w=new World(128,128), hits=[]
  for(const x of [32,66]) for(const z of [32,66]) w.box(x,0,z,2,16,2,M.Concrete)
  w.box(32,16,32,36,1,36,M.Plank)
  w.track()
  w.box(42,70,42,14,5,14,M.Brick)
  w.onFracture=(point,id)=>hits.push([point,id])
  release(w,44,71,44)
  assert.equal(hits[0][1],M.Brick)
  ticks(w,300)
  assert.ok(hits.some(([p,id])=>id===M.Plank && Math.abs(p[1]-17/SCALE)<1.2))
  const left=[...box(32,16,32,36,1,36)].filter(c=>w.get(...c)===M.Plank).length
  assert.ok(left<.6*36*36,left+' cells of the deck are still in place')
})

test('a falling sign loses power',()=>{
  const w=new World(128,128)
  w.box(48,72,48,14,21,3,M.Glow)
  w.box(48,72,48,14,1,3,M.Lamp)
  w.box(48,92,48,14,1,3,M.Tail)
  release(w,50,80,49)
  ticks(w,360)
  assert.equal(count(w,id=>[M.Glow,M.Lamp,M.Tail].includes(id)),0)
  assert.ok(count(w,id=>id===M.Glass || id===M.Tin)+loose(w).length>200)
  assert.ok(w.clusters.every(b=>b.y<2))
})

test('a slab the size of a street shares the budget of loose pieces and comes to rest',()=>{
  const w=new World(256,256)
  w.box(48,148,48,160,3,160,M.Concrete)
  release(w,60,149,60)
  let peak=0
  for(let i=0;i<150 && w.busy;i++) {
    ticks(w,6)
    peak=Math.max(peak,w.clusters.length)
    assert.ok(w.particles.length<=700)
  }
  assert.ok(peak>60 && peak<=MAX_BODIES+40)
  assert.ok(w.clusters.every(b=>b.asleep))
  assert.ok(w.clusters.every(b=>b.y<3))
  assert.equal(w.rubble.pending,0)
  assert.ok(count(w)+loose(w).length>.2*160*160*3)
})

test('a restart forgets loads, cracks and everything that was falling',()=>{
  const w=new World(160,160)
  w.box(32,0,32,4,36,4,M.Iron)
  w.box(32,36,32,96,2,96,M.Timber)
  w.track()
  sever(w,[...box(32,14,32,4,1,4)])
  ticks(w,20)
  assert.ok(w.busy && w.clusters.length)
  w.resetStructure()
  w.restore()
  assert.equal(w.busy,false)
  assert.equal(w.clusters.length+w.ground.length+w.nibbled.length+w.rubble.pending,0)
  assert.equal(w.marks.some(Boolean),false)
  ticks(w,90)
  assert.equal(w.get(32,36,32),M.Timber)
  assert.equal(w.get(33,14,33),M.Iron)
})

test('gravity is independent of material, mass and frame rate',()=>{
  for(const [id,size,rate] of [[M.Plank,3,30],[M.Concrete,9,60],[M.Iron,5,90]]) {
    const w=new World(128,128)
    w.box(48,142,48,size,3,size,id)
    const [b]=release(w,49,143,49)
    const y=b.y, v=b.vy
    for(let i=0;i<rate;i++) w.step(1/rate)
    assert.ok(Math.abs(b.vy-v+10)<.12,'speed '+b.vy)
    assert.ok(Math.abs(y-b.y+v-5)<.25,'way '+(y-b.y))
  }
})

test('an overhanging beam tips toward its heavy end',()=>{
  const w=new World(96,96)
  w.box(10,0,10,2,44,3,M.Iron)
  w.box(10,50,10,25,2,3,M.Steel)
  w.box(10,44,10,2,6,3,M.Plank)
  w.track()
  const [b]=release(w,30,51,11)
  assert.equal(b,undefined,'the post holds it')
  sever(w,[...box(10,46,10,2,1,3)])
  ticks(w,6)
  const beam=w.clusters.find(c=>c.x>16/SCALE)
  assert.ok(beam.x>21/SCALE)
  ticks(w,60)
  assert.ok(beam.q[2]<-.02,'turns clockwise, '+beam.q)
})
