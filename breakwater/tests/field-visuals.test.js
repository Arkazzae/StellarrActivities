import test from 'node:test'
import assert from 'node:assert/strict'
import { vec3 } from 'zorzajs/core'
import { fieldMeshes, createFieldVisuals } from '../src/field-visuals.js'
import { chargeLimit, slots } from '../src/equipment.js'

function setup() {
  const handles=[], targets=new Map()
  const scene={
    spawn(name,options) {
      const handle={name,...options}
      handles.push(handle)
      return handle
    },
    setVisible(h,value) { h.visible=value },
    setTransformAxes(h,...args) { h.pose=args },
    setTransform(h,...args) { h.pose=args },
    setUser(h,...args) { h.user=args },
  }
  const game={localId:'local',charges:[],beam:id=>targets.get(id)}
  const fx=createFieldVisuals(scene,game)
  const visible=name=>handles.filter(h=>h.visible && (!name || h.name===name))
  return {handles,targets,game,fx,visible}
}

function close(a,b) {
  for(let i=0;i<3;i++) assert.ok(Math.abs(a[i]-b[i])<1e-5)
}

test('grip and laser reach independent world points from animated tips and stop when unused',()=>{
  const [mesh]=fieldMeshes(6)
  assert.equal(mesh.name,'linkBeam')
  assert.equal(mesh.submeshes[0].material,6)
  assert.equal(mesh.aabbMin[2],-1)
  assert.equal(mesh.aabbMax[2],0)
  const {fx,visible,targets,handles}=setup()
  const tip=[.1,1.3,-.4]
  targets.set('local',{tool:7,point:[1,3,-4]})
  targets.set('peer',{tool:8,point:[-6,1,1]})
  for(const id of targets.keys()) fx.beam(id,tip)
  fx.update(1/60,0,0)
  const beams=visible('linkBeam')
  assert.equal(beams.length,2)
  assert.ok(beams[0].pose[7]>beams[1].pose[7])
  for(const [i,{point}] of [...targets.values()].entries()) {
    const {pose}=beams[i]
    close(pose,tip)
    const delta=vec3.transformQuat(vec3.create(),[0,0,-pose[9]],pose.slice(3,7))
    close(point,tip.map((v,k)=>v+delta[k]))
  }
  targets.set('local',{tool:7,point:tip})
  fx.beam('local',tip)
  fx.update(.01,0,0)
  assert.equal(visible().length,0)
  targets.set('peer',{tool:8,eye:[0,0,0],point:[0,0,-slots[8].range]})
  fx.beam('peer',tip)
  fx.update(.01,0,0)
  assert.deepEqual(visible(),[beams[0]])
  assert.equal(handles.length,4)
  fx.reset()
  assert.equal(visible().length,0)
})

test('surface modules align with all six normals and signals distinguish remote owners',()=>{
  const {game,fx,visible}=setup()
  for(let i=0;i<4*chargeLimit;i++) {
    const normal=[0,0,0]
    normal[i%3]=i%2?1:-1
    game.charges.push({id:i===0?'local':'peer',normal,point:[i,2,1]})
  }
  fx.update(.016,.37,-.25)
  const modules=visible('pulseModule'), lights=visible('fieldHalo')
  assert.equal(modules.length,game.charges.length)
  assert.equal(lights.length,modules.length)
  assert.notDeepEqual(lights[0].user.slice(0,2),lights[1].user.slice(0,2))
  for(const [i,{normal,point}] of game.charges.entries()) {
    const {pose}=modules[i]
    close(pose,point)
    close(vec3.transformQuat(vec3.create(),[0,0,1],pose.slice(3,7)),normal)
    close(lights[i].pose,point.map((v,k)=>v+.122*normal[k]))
  }
  game.charges.length=0
  fx.update(.016,0,0)
  assert.equal(visible().length,0)
})

test('overlapping pulses expand independently, expire and clear immediately on reset',()=>{
  const {fx,visible,handles}=setup()
  fx.pulse([2,4,6])
  fx.update(.05,0,0)
  const first=visible()[0].pose[7]
  fx.update(.2,0,0)
  assert.ok(visible()[0].pose[7]>first)
  fx.pulse([9,3,2])
  fx.update(.01,1,.2)
  assert.equal(visible().length,2)
  fx.update(.18,0,0)
  assert.equal(visible().length,1)
  close(visible()[0].pose,[9,3,2])
  fx.update(.3,0,0)
  assert.equal(visible().length,0)
  fx.pulse([0,0,0])
  fx.update(.01,0,0)
  fx.reset()
  fx.update(.01,0,0)
  assert.equal(visible().length,0)
  assert.equal(handles.length,2)
})
