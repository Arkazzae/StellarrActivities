import test from 'node:test'
import assert from 'node:assert/strict'
import { CameraMotion } from '../src/motion.js'

test('footfall noise is smooth, repeatable and settles completely at rest',()=>{
  const rig = new CameraMotion(), p = {grounded:true,speed:4,vx:0,vz:-4,yaw:0}
  let previous=0
  for(let i=0;i<270;i++){
    rig.step(p,1/90)
    const sample=rig.sample(i/90,i*8.6/90,0)
    assert.deepEqual(sample,rig.sample(i/90,i*8.6/90,0))
    assert.ok(Math.abs(sample.vertical-previous)<.008)
    assert.ok(Math.abs(sample.roll)<.009)
    previous=sample.vertical
  }
  assert.ok(rig.stride>.9)
  rig.land(7)
  p.speed=p.vz=0
  for(let i=0;i<5;i++) rig.step(p,1/90)
  assert.ok(rig.down<-.025)
  for(let i=0;i<180;i++) rig.step(p,1/90)
  assert.ok(Math.abs(rig.down)+rig.stride<.0001)
})

test('the shock from the same falling slab fades over distance',()=>{
  const near=new CameraMotion(),far=new CameraMotion()
  const p={x:1,y:0,z:2,vx:0,vz:0,yaw:0}
  near.collapse([1,1,1],3100,p)
  far.collapse([31,1,1],3100,p)
  assert.ok(near.tremor>far.tremor*5)
  for(let i=0;i<90;i++) near.step(p,1/90)
  assert.ok(near.tremor<.02)
})

test('a large landing drives the ground spring once even when many fragments arrive together',()=>{
  const p={x:0,y:0,z:0,vx:0,vz:0,yaw:0,speed:0,grounded:true}
  const rig=new CameraMotion(), airborne=new CameraMotion()
  rig.collapse([1,0,0],4,p)
  const small=rig.tremor
  rig.collapse([1,0,0],4000,p)
  assert.ok(rig.tremor>10*small)
  const first=rig.velocity
  assert.ok(first<-.5)
  for(let i=0;i<200;i++) rig.collapse([1,0,0],4000,p)
  assert.equal(first,rig.velocity)
  airborne.collapse([1,0,0],4000,{...p,grounded:false})
  assert.equal(airborne.velocity,0)
  for(let i=0;i<6;i++) rig.step(p,1/90)
  assert.ok(rig.down<-.01 && rig.down>-.05)
  for(let i=0;i<180;i++) rig.step(p,1/90)
  assert.ok(Math.abs(rig.down)+rig.tremor<.001)
})
