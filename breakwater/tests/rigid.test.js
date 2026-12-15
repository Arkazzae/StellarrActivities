import test from 'node:test'
import assert from 'node:assert/strict'
import { World as PhysicsWorld } from 'zorzajs/physics'
import { World, SCALE } from '../src/world.js'
import { Earth } from '../src/earth.js'
import { M } from '../src/materials.js'
import { STEP } from '../src/rigid.js'

function drop(world,x,y,z,w,h,d,id,changes={}) {
  const cells=[]
  for(let i=x;i<x+w;i++) for(let j=y;j<y+h;j++) for(let k=z;k<z+d;k++) {
    world.set(i,j,k,id)
    cells.push(world.index(i,j,k))
  }
  world.drop(cells,[0,-1,0])
  return Object.assign(world.clusters.at(-1),{vx:0,vz:0,wx:0,wy:0,wz:0},changes)
}

function strike() {
  const w=new World(96,96)
  const heavy=drop(w,16,80,40,4,4,4,M.Iron,{vx:5})
  const light=drop(w,32,80,42,4,4,4,M.Plank)
  return {w,heavy,light}
}

test('Zorza contacts transfer momentum and spin to a lighter falling body before landing',()=>{
  const {w,heavy,light}=strike()
  const momentum=heavy.mass*heavy.vx
  w.step(.5)
  assert.ok(w.space.physics instanceof PhysicsWorld)
  assert.equal(w.space.physics.stats.bodies,2)
  assert.ok(heavy.y>8 && light.y>8 && heavy.x<light.x)
  assert.ok(light.vx>4 && light.vx>heavy.vx)
  assert.ok(Math.abs(light.wy)>1 && Math.abs(heavy.wy)>1)
  assert.ok(Math.abs(heavy.mass*heavy.vx+light.mass*light.vx-momentum)<1e-8)
  assert.ok(Math.abs(heavy.mass*heavy.vz+light.mass*light.vz)<1e-8)
  w.step(3)
  assert.equal(w.space.physics.stats.bodies,0)
  assert.equal(w.space.physics.stats.overflow,0)
  assert.equal(w.space.handles.size,0)
})

test('the same collision and final rubble replay identically at different frame rates',()=>{
  const a=strike(), b=strike()
  for(let i=0;i<60;i++) a.w.step(1/40)
  for(let i=0;i<216;i++) b.w.step(1/144)
  assert.deepEqual(a.w.clusters,b.w.clusters)
  a.w.step(2)
  for(let i=0;i<180;i++) b.w.step(1/90)
  assert.equal(b.w.seed,a.w.seed)
  assert.deepEqual(a.w.data,b.w.data)
  assert.ok(a.w.data.includes(M.Plank))
})

test('a moving lintel with two uprights keeps its opening clear for another moving piece',()=>{
  const w=new World(96,96)
  const cells=[]
  for(let x=28;x<52;x++) for(let y=72;y<92;y++) for(let z=32;z<34;z++) {
    if(x>=30 && x<50 && y<90) continue
    cells.push(w.index(x,y,z))
    w.set(x,y,z,M.Concrete)
  }
  w.drop(cells,[0,-1,0])
  const frame=Object.assign(w.clusters[0],{vx:0,vz:0,wx:0,wy:0,wz:0})
  const block=drop(w,38,78,22,4,4,4,M.Wood,{vz:5})
  w.step(.48)
  assert.ok(block.z>frame.z+.9)
  assert.equal(frame.vz,0)
  assert.equal(block.vz,5)
  assert.ok(w.space.physics.stats.colliders>2)
})

test('a beam landing over one edge receives an angular impulse away from the support',()=>{
  function rock(x) {
    const w=new World(64,64)
    w.box(x,0,40,4,4,6,M.Stone)
    const b=drop(w,16,8,40,16,3,4,M.Wood)
    for(let i=0;i<90 && !b.bounces;i++) w.step(STEP)
    assert.equal(b.bounces,1)
    w.step(3*STEP)
    return b
  }
  const left=rock(16),right=rock(28)
  assert.ok(left.wz< -2 && left.rz<-.02)
  assert.ok(right.wz>2 && right.rz>.02)
})

test('low falls keep joined boards intact, high falls scatter the same boards',()=>{
  const w=new World(96,96)
  const impacts=[]
  w.onImpact=(point,id,count,tree,speed)=>impacts.push({id,count,speed})
  drop(w,16,3,40,10,3,4,M.Plank)
  w.step(2)
  for(let x=16;x<26;x++) for(let y=0;y<3;y++) for(let z=40;z<44;z++) {
    assert.equal(w.get(x,y,z),M.Plank)
  }
  drop(w,56,50,40,10,3,4,M.Plank)
  w.step(3)
  assert.equal(impacts.length,2)
  assert.equal(impacts[0].count,impacts[1].count)
  assert.ok(impacts[0].speed<3 && impacts[1].speed>11)
  assert.ok(w.data.slice(0,w.plane).filter(Boolean).length>80)
})

test('the reported impact is underground when debris drops into an open shaft',()=>{
  const world=new World(512,64)
  world.earth=new Earth(world)
  world.box(402,-28,18,24,28,24,M.Air)
  let impact
  world.onImpact=(point,id,count,tree,speed)=>{impact={point,id,count,speed}}
  drop(world,409,12,24,7,3,7,M.Stone)
  world.step(3)
  assert.ok(impact.point[1]<-3)
  assert.ok(impact.speed>9)
  assert.equal(impact.id,M.Stone)
  assert.equal(impact.count,147)
  assert.ok(world.get(412,-28,27) || world.earth.tiles.get(world.earth.key(412,27)).includes(M.Stone))
})

test('reset between substeps discards collision history along with the dynamic bodies',()=>{
  const {w}=strike()
  w.step(.352)
  assert.equal(w.space.handles.size,2)
  w.clusters.length=0
  w.resetStructure()
  assert.equal(w.remainder,0)
  assert.equal(w.space,null)
  const b=drop(w,20,80,8,3,3,3,M.Wood)
  w.step(.5)
  assert.ok(Math.abs(b.y-((80+1.5)/SCALE-1.25))<1e-8)
})
