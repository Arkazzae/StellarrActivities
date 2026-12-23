import test from 'node:test'
import assert from 'node:assert/strict'
import { quat, vec3 } from 'zorzajs/core'
import { createFlames, fireKinds, gather, around } from '../src/flames.js'
import { createContact } from '../src/contact.js'
import { createTorch } from '../src/torch.js'
import { tips } from '../src/tools.js'
import { stage } from './support.js'

const brick=(key,x,y,z,power=1)=>[key,{key,x,y,z,power}]
const blaze=list=>({burning:new Map(list),carried:[]})

test('the torch jet starts at the rotated nozzle and stops at a close contact',()=>{
  const {scene,shown,bursts}=stage()
  const torch=createTorch(scene), contact=createContact(scene,4)
  const grip=[3,2,1], q=quat.create(), offset=vec3.create()
  quat.fromYawPitchRoll(q,.72,.24,-.12)
  vec3.transformQuat(offset,tips[3],q)
  const nozzle=grip.map((v,i)=>v+.184*offset[i])
  const point=[nozzle[0]+.16,nozzle[1]+.12,nozzle[2]-.15]
  torch.spray({tool:3,eye:grip,dir:[0,0,-1]},grip,q,.184,1/60,{point,normal:[0,0,1]})
  contact.update(point,1/60)
  const [beam]=shown('jet'), length=beam.scale[2]
  assert.ok(Math.abs(length-.25)<1e-5)
  vec3.transformQuat(offset,[0,0,-length],beam.quaternion)
  for (let i=0; i<3; i++) {
    assert.ok(Math.abs(nozzle[i]-beam.position[i])<1e-5)
    assert.ok(Math.abs(beam.position[i]+offset[i]-point[i])<1e-5)
  }
  const used=new Set(bursts.map(b=>b.name))
  assert.ok(scene.lights[4].intensity>0 && used.has('hotHalo') && !used.has('pilot'))
  torch.off()
  contact.reset()
  assert.equal(shown('jet').length,0)
  assert.equal(scene.lights[4].intensity,0)
})

test('neighbouring bricks share one flame, more so far away, and the budget holds',()=>{
  const wall=[]
  for (let i=0; i<400; i++) wall.push(brick(i,i%20*.5,Math.floor(i/20)*.5,-3))
  const close=gather(blaze(wall),[5,2,0],0,500), far=gather(blaze(wall),[5,2,60],0,500)
  assert.ok(close.length<wall.length && far.length<close.length/8)
  assert.equal(close.reduce((n,f)=>n+f.n,0),400)
  assert.ok(Math.abs(far.reduce((n,f)=>n+f.power,0)-400)<1e-6)
  const best=gather(blaze(wall),[5,2,0],0,20)
  assert.equal(best.length,20)
  assert.deepEqual(best.map(f=>f.key),close.slice(0,20).map(f=>f.key))
})

test('a fire at arm\'s length comes before a distant one and nothing is drawn behind the camera',()=>{
  const list=[brick(1,1,0,-2)]
  for (let i=2; i<130; i++) list.push(brick(i,40+i%10,4,-30-i/2))
  list.push(brick(500,0,1,40))
  const out=gather(blaze(list),[0,2,0],0,12)
  assert.equal(out[0].x,1)
  assert.ok(out.every(f=>f.z<4))
})

test('cards follow the fires, lights stay bounded and a reset puts everything out',()=>{
  const {scene,shown,emitters}=stage(), fire=blaze([])
  const flames=createFlames(scene,{fire,world:{get:()=>0},sound:{fire(){}}},5,{detail:{scroll:[0,0,0]}})
  const lit=()=>scene.lights.filter(l=>l.intensity>0).length
  const run=n=>{ for (let i=0; i<n; i++) flames.update([5,2,4],1/60,0,0,44,1) }
  run(10)
  assert.equal(shown('flame').length+lit(),0)
  for (let i=0; i<300; i++) fire.burning.set(...brick(i,i%30*.5,Math.floor(i/30)*.5,-3))
  run(40)
  assert.ok(shown('flame').length>5 && shown('flame').length<=44)
  assert.ok(lit()>1 && lit()<=5)
  for (const {name,maxEmitters} of fireKinds) {
    assert.ok([...emitters].filter(e=>e.name===name).length<=maxEmitters,name)
  }
  assert.ok([...emitters].some(e=>e.name==='column' && e.rate>0),'a big fire has a column of smoke')
  fire.burning.clear()
  run(120)
  assert.equal(shown('flame').length,0)
  assert.equal(lit(),0)
  assert.ok([...emitters].every(e=>!e.rate))
  for (let i=0; i<40; i++) fire.burning.set(...brick(i,i%10*.5,1,-3))
  run(30)
  flames.reset()
  assert.equal(shown('flame').length+lit(),0)
  assert.equal(flames.count,0)
})

test('a flame under a ledge moves out in front of it and stays low where it cannot',()=>{
  // A slab at 2 m that ends 0.5 m in front of the wall.
  const ledge={get:(x,y,z)=>Number(y===16 && z<4)}, cave={get:(x,y,z)=>Number(y===16)}, sky={get:()=>0}
  assert.deepEqual(around(sky,1,1,.1,0,1,1.6),{out:0,room:1.6})
  const free=around(ledge,1,1,.1,0,1,1.6)
  assert.ok(free.out>.4 && free.out<.9)
  assert.equal(free.room,1.6)
  const low=around(cave,1,1,.1,0,1,1.6)
  assert.equal(low.out,0)
  assert.ok(low.room>.8 && low.room<1.2)
})
