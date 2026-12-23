import test from 'node:test'
import assert from 'node:assert/strict'
import { World } from '../src/world.js'
import { M } from '../src/materials.js'
import { MAX_BODIES } from '../src/rigid.js'
import { RUBBLE } from '../src/structure.js'
import { count, loose, release, sever, ticks, box } from './support.js'

// Blocks partition the solid they were grown from.
function blocks(w) {
  const owner=new Map()
  for (const n of w.structure.nodes) for (const i of n?.cells ?? []) {
    assert.ok(!owner.has(i),'a cell belongs to one block only')
    owner.set(i,n)
  }
  return owner
}
function connected(w,cells) {
  const left=new Set(cells), {width,plane}=w
  const todo=[cells[0]]
  while (todo.length) {
    const i=todo.pop()
    if (left.delete(i)) todo.push(i-1,i+1,i-width,i+width,i-plane,i+plane)
  }
  return left.size===0
}

test('a slab divides into irregular, connected blocks that cover it exactly',()=>{
  const w=new World(224,224)
  w.box(32,148,32,160,3,160,M.Concrete)
  w.structure.grow(w.index(100,149,100))
  const owner=blocks(w)
  assert.equal(owner.size,160*160*3)
  const nodes=[...new Set(owner.values())]
  assert.ok(nodes.length>120 && nodes.length<260)
  assert.ok(nodes.every(n=>connected(w,n.cells)))
  // A seam runs across many different rows instead of along the chunk grid.
  const seam=new Set()
  for (let z=40; z<180; z++) for (let x=92; x<104; x++) {
    if (owner.get(w.index(x,149,z))!==owner.get(w.index(x+1,149,z))) seam.add(x)
  }
  assert.ok(seam.size>3)
})

test('blocks do not depend on the place where the analysis starts',()=>{
  const cut=start=>{
    const w=new World(160,160)
    w.box(20,0,20,90,40,4,M.Brick)
    w.structure.grow(w.index(...start))
    return new Set([...new Set(blocks(w).values())].map(n=>n.cells.slice().sort((a,b)=>a-b).join()))
  }
  assert.deepEqual(cut([20,39,20]),cut([109,0,23]))
})

test('a hole splits the block around it and the halves lose their joint',()=>{
  const w=new World(96,96)
  w.box(40,0,40,3,60,3,M.Timber)
  w.track()
  sever(w,box(40,30,40,3,1,3))
  const below=w.structure.at(w.index(41,29,41)), above=w.structure.at(w.index(41,31,41))
  assert.notEqual(below,above)
  assert.ok(!below.bonds.some(b=>b.other(below)===above))
  ticks(w,2)
  assert.equal(w.get(41,31,41),M.Air)
  assert.equal(w.get(41,29,41),M.Timber)
})

test('a hard landing breaks a wall into lumps, not into single bricks or halves',()=>{
  const w=new World(256,128)
  w.box(40,60,40,120,72,5,M.Brick)
  const [b]=release(w,40,60,40), blocks=b.nodes.length
  let lumps=0, halves=blocks
  for (let i=0; i<270; i++) {
    w.step(1/90)
    const sizes=w.clusters.map(c=>c.nodes.length)
    lumps=Math.max(lumps,sizes.filter(n=>n>1 && n<blocks/3).length)
    if (i===240) halves=Math.max(...sizes)
  }
  assert.ok(halves<.5*blocks,'the biggest piece still has '+halves+' of '+blocks+' blocks')
  assert.ok(lumps>2,lumps+' lumps')
  ticks(w,300)
  assert.ok(w.clusters.length>10 && w.clusters.length<=MAX_BODIES)
  assert.ok(Math.max(...w.clusters.map(c=>c.y))<4)
})

test('the crushed part of a wall becomes a pile of rubble below it',()=>{
  const w=new World(256,128)
  w.box(40,60,40,120,72,5,M.Brick)
  release(w,40,60,40)
  ticks(w,1200)
  assert.equal(w.busy,false)
  let rubble=0, outside=0
  w.data.forEach((id,i)=>{
    if (!id) return
    assert.equal(w.marks[i],RUBBLE)
    rubble++
    const x=i%w.width, z=Math.floor(i%w.plane/w.width)
    if (x<16 || x>184 || z<8 || z>80) outside++
  })
  assert.ok(rubble>2000 && outside<.02*rubble,rubble+' cells, '+outside+' far away')
  assert.ok(rubble+loose(w).length>.3*120*72*5)
  assert.equal(count(w),rubble)
})

test('tools break loose pieces and what is left keeps its joints',()=>{
  const w=new World(128,128)
  w.box(40,6,40,40,3,24,M.Steel)
  release(w,40,6,40)
  ticks(w,120)
  const [b]=w.clusters, before=b.count
  assert.ok(b.asleep)
  const hit=w.debrisRay([60/8,3,52/8],[0,-1,0],4)
  assert.equal(hit.body,b)
  const removed=w.strike(hit,2,[0,-1,0])
  assert.ok(removed>50)
  // A crumb that hangs on nothing falls off as well.
  const left=loose(w).length
  assert.ok(left<=before-removed && left>before-removed-8)
  ticks(w,300)
  assert.deepEqual(w.clusters.filter(c=>!c.asleep || c.y>2).map(c=>[c.count,c.y,c.asleep]),[])
})
