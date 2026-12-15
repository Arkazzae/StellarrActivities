import test from 'node:test'
import assert from 'node:assert/strict'
import { createDust } from '../src/dust.js'
import { M } from '../src/materials.js'

function rig() {
  const bursts=[],puffs=new Set(),poses=[]
  const dust=createDust({
    particles:{
      addEmitter(){}, removeEmitter(){}, setEmitterPosition(){},
      burst(emitter,n){ bursts.push(n) },
    },
    spawn(){ const puff={}; puffs.add(puff); return puff },
    despawn(puff){ puffs.delete(puff) },
    setVisible(){}, setUser(){}, setTint(){},
    setTransform(puff,...pose){ poses.push(pose) },
  },{ get(){return 0} })
  return {dust,puffs,bursts,poses}
}

test('higher energy displaces more dust and clean metal sheds less than masonry',()=>{
  const {dust,puffs,bursts}=rig()
  const point=[2,.2,3]
  dust.burst(point,M.Brick,8,true)
  assert.equal(bursts.length,0)
  dust.burst(point,M.Brick,150,true)
  dust.burst(point,M.Brick,2500,true)
  dust.burst(point,M.Steel,2500,true)
  assert.ok(bursts[1]>2*bursts[0] && bursts[1]>2*bursts[2])
  for(let i=0;i<500;i++) dust.burst(point,M.Brick,10000,true)
  assert.equal(bursts.length,8)
  assert.ok(puffs.size<=208)
  dust.reset()
  assert.equal(puffs.size,0)
  dust.burst(point,M.Brick,150,true)
  assert.equal(bursts.length,9)
})

test('a cave impact keeps the billows below grade with deterministic motion',()=>{
  function run() {
    const {dust,puffs,poses}=rig()
    dust.burst([3,-4.25,4],M.Stone,750,true)
    for(let i=0;i<360;i++) dust.update([7,-3,4],1/60,0,0)
    assert.ok(poses.length>0 && poses.every(([,y])=>y<0))
    assert.equal(puffs.size,0)
    return poses
  }
  assert.deepEqual(run(),run())
})
