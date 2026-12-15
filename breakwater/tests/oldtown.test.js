import test from 'node:test'
import assert from 'node:assert/strict'
import { frame } from '../src/harbour.js'
import { M } from '../src/materials.js'
import { oldtown } from '../src/oldtown.js'
import { Player } from '../src/player.js'
import { HEIGHT, SCALE, World } from '../src/world.js'

// Reject writes outside the district before clipping can hide them.
class OldTownWorld extends World {
  box(x,y,z,w,h,d,id) {
    assert.ok(x>=0 && x+w<=548 && z>=576 && z+d<=1152 && y>=0 && y+h<=HEIGHT)
    assert.ok(x+w<=225 || x>=290)
    assert.ok(z+d<=590 || z>=655)
    assert.ok(z+d<=866 || z>=931)
    super.box(x,y,z,w,h,d,id)
  }
}
const world=new OldTownWorld(576,1152), lights=[]
const {landmarks,cables}=oldtown(frame(world,lights),world)

test('old town respects its light budget and all visible geometry is supported',()=>{
  assert.equal(landmarks.length,4)
  assert.ok(lights.length<=5)
  for (const [a,b] of cables) assert.ok(world.get(...a) && world.get(...b))
  const {data,marks,plane,width}=world
  const stack=[]
  function visit(i) {
    if (!data[i] || marks[i]) return
    marks[i]=1
    stack.push(i)
  }
  for (let i=0;i<plane;i++) visit(i)
  let count=0
  while (stack.length) {
    const i=stack.pop()
    count++
    if (i%width) visit(i-1)
    if (i%width<width-1) visit(i+1)
    if (i%plane>=width) visit(i-width)
    if (i%plane<plane-width) visit(i+width)
    visit(i-plane)
    visit(i+plane)
  }
  assert.ok(count>=500000 && count<=680000)
  for (let y=0;y<HEIGHT;y++) {
    const end=(y+1)*plane
    for (let i=world.index(0,y,576);i<end;i++)
      if (data[i] && !marks[i]) assert.fail('unsupported voxel at '+[i%width,y,Math.floor(i%plane/width)])
  }
})

function walker(x,y,z) {
  const p=new Player({x:(x+.5)/SCALE,y:y/SCALE,z:(z+.5)/SCALE})
  function walk(axis,to,floor) {
    const sign=Math.sign(to-p[axis]*SCALE)
    const key=axis==='x'?(sign>0?'KeyD':'KeyA'):(sign>0?'KeyS':'KeyW')
    const keys=new Set([key])
    for (let i=0;i<500 && (to-p[axis]*SCALE)*sign>1.5;i++) p.step(world,keys,1/60)
    keys.clear()
    for (let i=0;i<30;i++) p.step(world,keys,1/60)
    assert.ok(Math.abs(p[axis]*SCALE-to)<1,'blocked at '+[p.x*SCALE,p.y*SCALE,p.z*SCALE])
    assert.equal(p.y*SCALE,floor)
  }
  return {p,walk}
}

test('the church aisle leads to a reachable key on the organ',()=>{
  const {p,walk}=walker(110,0,665)
  walk('z',801,3)
  const key=[110,13,811]
  const ray=key.map((n,i)=>(n+.5)/SCALE-p.eye[i])
  assert.equal(world.get(...key),M.Tail)
  assert.equal(world.ray(p.eye,ray,2)?.id,M.Tail)
})

test('the mill has connected flights to the upper gears and the store is open',()=>{
  walker(83,0,964).walk('z',1004,1)
  const {walk}=walker(65,1,996)
  walk('z',1046,27)
  walk('x',101,27)
  walk('z',998,53)
  walker(180,0,1020).walk('z',1100,0)
})

test('the ringing chamber and mill inspection gallery are open to visitors',()=>{
  const tower=walker(34,0,726)
  tower.walk('z',698,0)
  const rope=[43,14,697].map((n,i)=>(n+.5)/SCALE-tower.p.eye[i])
  assert.equal(world.ray(tower.p.eye,rope,2)?.id,M.RedDark)
  walker(83,27,1046).walk('z',1060,27)
})

test('all four household lofts and the three greenhouse naves have clear walking paths',()=>{
  for (const x of [330,388,446,504]) {
    const {walk}=walker(x,0,735)
    walk('z',774,1)
    walk('x',x-16,1)
    walk('z',823,27)
    // The top landing turns past the stair rail into a private bedroom.
    walk('x',x-6,27)
    walk('z',809,27)
    walk('x',x+1,27)
    // The rear door leads into the passage behind the stairs.
    walker(x-15,0,849).walk('z',827,1)
  }
  for (const x of [351,411,471]) walker(x,0,944).walk('z',1115,0)
})
