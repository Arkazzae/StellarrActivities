import test from 'node:test'
import assert from 'node:assert/strict'
import { World } from '../src/world.js'
import { M } from '../src/materials.js'
import { partition } from '../src/fracture.js'

const normal=[0,-1,0]

function split(world, region) {
  const iterator=partition(world,region,normal)
  let next=iterator.next(), ticks=0
  while (!next.done) {
    ticks++
    next=iterator.next()
  }
  return {parts:next.value,ticks}
}

// Check connectivity separately from the partitioner, including both
// row ends and the last row of each horizontal slice of the world.
function verify(world,region,parts) {
  const {width,depth,plane}=world
  const owner=new Uint16Array(world.data.length)
  let previous=Infinity, total=0
  for (const [k,p] of parts.entries()) {
    assert.equal(p.normal,normal)
    assert.ok(p.y<=previous)
    previous=p.y
    let low=Infinity
    for (const i of p.cells) {
      assert.equal(owner[i],0)
      owner[i]=k+1
      low=Math.min(low,Math.floor(i/plane))
      total++
    }
    assert.equal(p.y,low)
    const unseen=new Set(p.cells)
    const todo=[p.cells[0]]
    while (todo.length) {
      const i=todo.pop()
      if (!unseen.delete(i)) continue
      const x=i%width,z=Math.floor(i/width)%depth
      if (x>0) todo.push(i-1)
      if (x+1<width) todo.push(i+1)
      if (z>0) todo.push(i-width)
      if (z+1<depth) todo.push(i+width)
      todo.push(i-plane,i+plane)
    }
    assert.equal(unseen.size,0,'separate islands must not share a falling body')
  }
  assert.equal(total,region.length)
  for (const i of region) {
    assert.ok(owner[i])
    assert.equal(world.marks[i],3)
  }
  return owner
}

test('wide slabs fracture through their thickness with irregular, reproducible seams',()=>{
  const w=new World(224,224), region=[]
  for (let y=148;y<=150;y++) for (let z=32;z<192;z++) for (let x=32;x<192;x++) {
    w.set(x,y,z,M.Concrete)
    region.push(w.index(x,y,z))
  }
  const seed=w.seed
  const {parts,ticks}=split(w,region)
  assert.ok(ticks>=Math.floor(region.length/8192) && ticks<64)
  assert.ok(parts.length>64 && parts.length<160)
  assert.ok(parts.every(p=>p.cells.length>=64))
  const owner=verify(w,region,parts)
  let cracks=0, aligned=0
  for (let z=32;z<192;z++) for (let x=32;x<192;x++) {
    const i=w.index(x,148,z)
    assert.equal(owner[i],owner[i+w.plane])
    assert.equal(owner[i],owner[i+2*w.plane])
    if (x>32 && owner[i]!==owner[i-1]) {
      cracks++
      if (x%16===0) aligned++
    }
  }
  assert.ok(cracks>500 && aligned<cracks/4)
  assert.ok(region.every(i=>w.data[i]===M.Concrete))
  assert.deepEqual(split(w,region.reverse()).parts,parts)
  assert.equal(w.seed,seed)
})

test('material interfaces change the crack paths along reinforcing ribs',()=>{
  const w=new World(128,96), region=[]
  for (let y=37;y<=105;y++) for (let z=32;z<35;z++) for (let x=14;x<114;x++) {
    w.set(x,y,z,M.Brick)
    region.push(w.index(x,y,z))
  }
  const plain=verify(w,region,split(w,region).parts)
  for (const i of region) if (i%w.width%20<4) w.data[i]=M.Steel
  const reinforced=verify(w,region,split(w,region).parts)
  function splits(owner) {
    let count=0
    for (const i of region) {
      if (w.data[i]===M.Steel && w.data[i+1]===M.Steel && owner[i]!==owner[i+1]) count++
    }
    return count
  }
  assert.ok(splits(reinforced)<splits(plain))
})

test('the flood follows a perforated wall around gaps and leaves foreign marks alone',()=>{
  const w=new World(96,96), region=[]
  for (let y=48;y<100;y++) for (let x=0;x<w.width;x++) {
    if (y<94 && x>7 && x<88) continue
    for (let z=20;z<26;z++) {
      w.set(x,y,z,M.Brick)
      region.push(w.index(x,y,z))
    }
  }
  const other=w.index(8,50,24)
  w.data[other]=M.Iron
  w.marks[other]=2
  // Addresses across the X edge are consecutive, but not neighbours.
  for (const i of [w.index(95,4,50),w.index(0,4,51)]) {
    w.data[i]=M.Tin
    region.push(i)
  }
  const {parts}=split(w,region)
  verify(w,region,parts)
  assert.equal(w.marks[other],2)
  assert.equal(parts.at(-1).y,4)
  assert.equal(parts.at(-2).y,4)
})
