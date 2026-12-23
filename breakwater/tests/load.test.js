import test from 'node:test'
import assert from 'node:assert/strict'
import { Earth } from '../src/earth.js'
import { M } from '../src/materials.js'
import { World } from '../src/world.js'
import { box, count, loose, sever, ticks } from './support.js'

// Two spans on three walls. All geometry stays identical across the material
// comparisons, and the ballast lies on the left-hand span only.
const x=40, z=40, depth=24, deck=20, span=40
function hall({slab=M.Concrete,walls=M.Concrete,load=0,ballast=M.Iron}={}) {
  const w=new World(192,128)
  for (const a of [x,x+span,x+2*span]) w.box(a,0,z,4,deck,depth,walls)
  w.box(x,deck,z,2*span+4,2,depth,slab)
  if (load) w.box(x+4,deck+2,z,span-18,load,depth,ballast)
  w.track()
  return w
}
const deckLeft=(w,from,to)=>[...box(from,deck,z,to-from,2,depth)].filter(c=>w.get(...c)).length/((to-from)*2*depth)
const wall=(a,y=8)=>box(a,y,z,4,2,depth)

test('a hall carries heavy ballast for as long as nobody touches it',()=>{
  const w=hall({load:20})
  w.structure.grow(w.index(x,4,z))
  ticks(w,180)
  assert.equal(w.busy,false)
  assert.equal(w.clusters.length,0)
  assert.ok(w.structure.nodes.filter(Boolean).length>20)
})

test('cutting one bearing wall drops that span and leaves the neighbour standing',()=>{
  const w=hall({load:12})
  sever(w,wall(x))
  ticks(w,240)
  assert.ok(deckLeft(w,x,x+span-8)<.35,'left '+deckLeft(w,x,x+span-8))
  assert.ok(deckLeft(w,x+span+6,x+2*span)>.95)
  assert.equal(w.get(x+span+1,4,z+8),M.Concrete)
})

test('taking the ballast away first saves the same deck',()=>{
  const left=load=>{
    const w=hall({load:6,slab:M.Plank})
    if (!load) sever(w,box(x+4,deck+2,z,span-18,6,depth))
    ticks(w,90)
    // Right under the deck, so no stump of the wall hangs on it.
    sever(w,wall(x,deck-2))
    ticks(w,240)
    return deckLeft(w,x+20,x+span)
  }
  const heavy=left(true), light=left(false)
  assert.ok(light>heavy+.2,'unloaded '+light+', loaded '+heavy)
})

test('scattered holes are harmless, the same number of cells in a row is not',()=>{
  const cells=[...wall(x)]
  const scattered=hall({load:12}), row=hall({load:12})
  const holes=[...box(x,2,z,4,16,depth)].filter((c,i)=>i%8===0).slice(0,cells.length)
  assert.equal(holes.length,cells.length)
  sever(scattered,holes)
  sever(row,cells)
  ticks(scattered,240)
  ticks(row,240)
  assert.ok(deckLeft(scattered,x,x+span)>.95)
  assert.ok(deckLeft(row,x,x+span)<deckLeft(scattered,x,x+span)-.4)
})

test('ground dug away under a wall takes its footing, and a restart gives it back',()=>{
  // West of here is the sea.
  const w=new World(256,128), x=100
  w.earth=new Earth(w)
  for (const a of [x,x+span]) w.box(a,0,z,4,deck,depth,M.Brick)
  w.box(x,deck,z,span+4,2,depth,M.Brick)
  w.track()
  const dig=y=>{ for (const c of box(x-2,y,z-2,8,1,depth+4)) w.set(...c,M.Air) }
  dig(-3)
  ticks(w,60)
  assert.equal(w.clusters.length,0,'a tunnel below the top layer is harmless')
  dig(-2)
  dig(-1)
  w.structure.undermine([...box(x,0,z,4,1,depth)].map(c=>w.index(...c)))
  ticks(w,240)
  assert.ok(deckLeft(w,x,x+span/2)<.5,'left '+deckLeft(w,x,x+span/2))
  w.restore()
  w.resetStructure()
  ticks(w,30)
  assert.equal(w.busy,false)
  assert.equal(deckLeft(w,x,x+span),1)
  assert.ok(w.get(x,-1,z+8))
})

test('a pile of rubble weighs on the floor below it until it is cleared',()=>{
  const w=hall({slab:M.Plank})
  w.structure.grow(w.index(x,4,z))
  const node=w.structure.at(w.index(x+20,deck+1,z+12))
  for (let k=0; k<300; k++) w.rubble.add(x+20+k%5,deck+12,z+10+k%4,M.Stone,90)
  ticks(w,200)
  const pile=count(w,id=>id===M.Stone)
  assert.ok(pile>250)
  const dead=w.structure.nodes.reduce((n,m)=>n+(m?.dead ?? 0),0)
  assert.ok(dead>pile,'the floor feels '+dead)
  assert.ok(node)
  assert.equal(loose(w).length,0)
})

test('char is weaker than the timber it was',()=>{
  const burn=share=>{
    const w=hall({slab:M.Timber,walls:M.Timber,load:20}), cells=[]
    for (const c of box(x,0,z,4,deck,depth)) if ((c[0]+3*c[1]+7*c[2])%10<share) cells.push(c)
    w.structure.grow(w.index(x,4,z))
    w.scorch(cells,M.Char)
    ticks(w,300)
    return deckLeft(w,x+4,x+span)
  }
  assert.ok(burn(1)>.9)
  assert.ok(burn(10)<.6,'deck left '+burn(10))
})
