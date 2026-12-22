import test from 'node:test'
import assert from 'node:assert/strict'
import { Earth } from '../src/earth.js'
import { M } from '../src/materials.js'
import { World } from '../src/world.js'

// Two spans on three walls. Keep all geometry identical across material
// comparisons and add ballast over only the left-hand span.
const x=72, z=16, depth=16, deck=12
function hall({span=16,slab=M.Plank,walls=M.Concrete,load=0}={}) {
  const w=new World(128,64)
  for(const a of [x,x+span,x+2*span]) w.box(a,0,z,1,deck,depth,walls)
  w.box(x,deck,z,2*span+1,1,depth,slab)
  if(load) w.box(x,deck+1,z,span,load,depth,M.Concrete)
  w.building(x,0,z,2*span+1,deck+5,depth,[deck])
  return w
}

function sever(w,a=x,y=5) {
  w.box(a,y,z,1,1,depth,M.Air)
  return Array.from({length:depth},(_,k)=>w.index(a,y,z+k))
}

// Inspect the first fracture independently from secondary debris impacts.
function fractures(w,cut) {
  const s=w.structure
  s.damage(cut)
  s.evaluate()
  const pieces=[]
  while(s.panels.length) {
    const cells=s.take(w)
    if(cells.length) pieces.push(cells)
  }
  return pieces
}

test('removing the load before cutting its support saves the same plank deck',()=>{
  const loaded=hall({load:3}), unloaded=hall({load:3})
  unloaded.box(x,deck+1,z,16,3,depth,M.Air)
  assert.equal(fractures(unloaded,sever(unloaded)).length,0)
  const cells=fractures(loaded,sever(loaded)).flat()
  assert.ok(cells.some(i=>Math.floor(i/loaded.plane)===deck))
  assert.ok(cells.every(i=>i%loaded.width<x+16),'intact neighbouring span')
  assert.equal(new Set(cells).size,cells.length,'cracks must not duplicate material')
  const edge=new Array(depth).fill(0)
  for(const i of cells) {
    const k=Math.floor((i%loaded.plane)/loaded.width)-z
    edge[k]=Math.max(edge[k],i%loaded.width)
  }
  assert.ok(new Set(edge).size>1,'the fracture edge varies across rows')
})

test('both the bearing walls and the deck material affect which bays fail',()=>{
  const fails=w=>fractures(w,sever(w)).length>0
  assert.ok(fails(hall({load:3,slab:M.Plank})))
  assert.ok(!fails(hall({load:3,slab:M.Steel})))
  assert.ok(fails(hall({span:18,walls:M.Wood})))
  assert.ok(!fails(hall({span:18,walls:M.Steel})))
})

test('a concentrated breach matters more than the same number of scattered cuts',()=>{
  const w=hall({load:3}), gaps=[]
  for(let k=0;k<depth;k++) {
    const a=x+(k%3)*16
    w.set(a,5,z+k,M.Air)
    gaps.push(w.index(a,5,z+k))
  }
  assert.equal(fractures(w,gaps).length,0)
  assert.equal(w.structure.floors[0].lost,depth)
  const broken=hall({load:3})
  assert.ok(fractures(broken,sever(broken)).length)
})

test('the more heavily loaded end breaks first regardless of cut order',()=>{
  function run(reverse) {
    const w=hall({span:20,load:3})
    const cut=[...sever(w),...sever(w,x+40)]
    const pieces=fractures(w,reverse?cut.reverse():cut)
    assert.ok(pieces[0].every(i=>i%w.width<x+20))
    assert.ok(pieces.some(part=>part.some(i=>i%w.width>x+20)))
    return pieces
  }
  assert.deepEqual(run(true),run(false))
})

test('only excavating the last soil layer removes a bearing, once, and reset restores it',()=>{
  const w=hall({load:3})
  w.earth=new Earth(w)
  w.track()
  const f=w.structure.floors[0]
  w.structure.damage(sever(w,x,-2))
  assert.equal(f.lost,0)
  const bases=sever(w,x,-1)
  w.release(bases,[0,-1,0])
  assert.equal(f.lost,depth)
  w.structure.damage([...bases,...bases.map(i=>i+w.plane)])
  assert.equal(f.lost,depth)
  w.fractureStep(1/90)
  assert.equal(w.get(x,deck,z+8),M.Air)
  assert.ok(w.get(x+16,deck,z+8))
  w.restore()
  w.resetStructure()
  assert.equal(f.lost,0)
  assert.equal(w.structure.panels.length,0)
  assert.ok(w.get(x,-1,z+8))
  assert.equal(w.get(x,deck,z+8),M.Plank)
})

test('a cut crossing footprint buckets damages every overlapping storey exactly once',()=>{
  const w=new World(128,96)
  w.box(20,0,20,76,15,54,M.Concrete)
  for (const x of [20,32,64]) w.building(x,0,20,32,15,54,[6,13])
  const cut=[]
  for (const y of [-1,0,8]) for (let z=31;z<=64;z++) for (let x=31;x<=64;x++) cut.push(w.index(x,y,z))
  const check=()=>{
    w.structure.damage(cut)
    assert.deepEqual(w.structure.floors.map(f=>f.lost),[714,714,1088,1088,34,34])
  }
  check()
  w.resetStructure()
  check()
  w.resetStructure(true)
  w.building(64,0,20,32,15,54,[6,13])
  w.structure.damage(cut)
  assert.equal(w.structure.changed.size,2)
})
