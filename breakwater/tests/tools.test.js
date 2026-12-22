import test from 'node:test'
import assert from 'node:assert/strict'
import { quat, vec3 } from 'zorzajs/core'
import { animateFitting, contactPhase, durations, fittings, pose, tips, tools } from '../src/tools.js'

test('industrial tools have complete meshes and continuous grip motion',()=>{
  assert.equal(tools.length,10)
  assert.equal(tools.length,durations.length)
  for (let i=5;i<tools.length;i++) {
    assert.ok(durations[i]>0)
    for (const parts of [tools[i],fittings[i].parts]) {
      assert.ok(parts.length)
      for (const part of parts) {
        assert.equal(part.length,7)
        assert.ok(part.every(Number.isFinite))
        assert.ok(part.slice(3,6).every(side=>side>0))
      }
      // Check each rigid subassembly independently. The field ring is
      // meant to hover, but an individual stripe should not float away.
      const connected=new Set([parts[0]])
      for (const a of connected) for (const b of parts) {
        if ([0,1,2].every(k=>Math.abs(a[k]-b[k])<=(a[k+3]+b[k+3])/2+1e-6)) connected.add(b)
      }
      assert.equal(connected.size,parts.length)
    }
    const sample=phase=>{
      const {position,rotation}=pose(i,{phase,time:phase*durations[i]})
      return [...position,...rotation]
    }
    let prev=sample(0)
    for(let n=1;n<=120;n++) {
      const next=sample(n/120)
      assert.ok(next.every((v,k)=>Math.abs(v-prev[k])<.05))
      prev=next
    }
    const rest=pose(i)
    assert.deepEqual(pose(i,{phase:1}),rest)
  }
})

test('crusher and pulse button compress at contact and reset by the next cycle',()=>{
  for(const distance of [fittings[5].pitch,fittings[9].slideY]) {
    const stop=distance(contactPhase)
    assert.ok(distance(0)>distance(.3) && distance(.3)>stop)
    assert.equal(distance(.43),stop)
    assert.equal(distance(1),distance(0))
  }
})

test('working tips sit on the model faces and remain below the crosshair',()=>{
  const q=quat.create(), point=vec3.create()
  for(const i of [6,7,8]) {
    const f=fittings[i], [x,y,z]=tips[i]
    const parts=[...tools[i],...f.parts.map(p=>p.map((v,k)=>v+(f.pivot[k]??0)))]
    assert.ok(parts.some(([a,b,c,w,h,d])=>Math.abs(c-d/2-z)<1e-6 &&
      Math.abs(x-a)<w/2 && Math.abs(y-b)<h/2))
    for (const phase of [0,.25,contactPhase,.5]) {
      const {position,rotation}=pose(i,{phase})
      quat.fromEuler(q,...rotation,'ZYX')
      vec3.transformQuat(point,tips[i],q)
      const [u,v,w]=position.map((p,j)=>p+.8*point[j])
      assert.ok(w<0 && u>0 && v<0 && Math.max(u,-v)<-.5*w)
    }
  }
})

test('local and remote rotors wind up independently and coast to a stop',()=>{
  const q=quat.create(), arm=vec3.create()
  const head={speed:0,angle:0}, ring={speed:0,angle:0}
  animateFitting(6,.5,.1,head,arm,q)
  const speed=head.speed
  assert.ok(speed>0 && speed<fittings[6].speed && q[2]>0)
  animateFitting(7,.5,.1,ring,arm,q)
  assert.equal(head.speed,speed)
  assert.ok(ring.speed>0 && ring.speed<speed)
  animateFitting(6,0,.1,head,arm,q)
  assert.ok(head.speed>0 && head.speed<speed)
  animateFitting(6,0,3,head,arm,q)
  assert.ok(head.speed<.001)
  animateFitting(8,.5,.1,head,arm,q)
  assert.ok(arm[2]<fittings[8].pivot[2])
})
