import test from 'node:test'
import assert from 'node:assert/strict'
import { quat, vec3 } from 'zorzajs/core'
import { createCombustion } from '../src/combustion.js'
import { createContact } from '../src/contact.js'
import { tips } from '../src/tools.js'

function setup() {
  const handles = new Set(), lights = new Map(), bursts = new Set()
  const scene = {
    spawn(name) { const h = {name}; handles.add(h); return h },
    despawn(h) { handles.delete(h) },
    setVisible(h,value) { h.visible = value },
    setUser(h,...values) { h.user = values },
    setTransformAxes(h,...args) { h.axes = args },
    setTransform() {}, setTint() {},
    setLight(i,lamp) { lights.set(i,lamp.intensity) },
    particles:{
      addEmitter(name) { return name }, removeEmitter() {},
      setEmitterTransform() {}, setEmitterPosition() {},
      burst(id) { bursts.add(id) },
    },
  }
  const game = {world:{get:()=>0},sound:{fire(){}},fire:{patches:new Map([[0,[]]])},spraying:true,tool:3}
  const fire = createCombustion(scene,game,5)
  const ribbons = () => [...handles].filter(h => h.name==='jet' && h.visible)
  return {scene,game,fire,ribbons,lights,bursts}
}

test('torch starts at the rotated nozzle and stops at a close contact', () => {
  const {scene,game,fire,ribbons,lights,bursts} = setup()
  const hit = createContact(scene,4)
  const grip = [3,2,1], q = quat.create()
  quat.fromYawPitchRoll(q,.72,.24,-.12)
  const offset = vec3.create()
  vec3.transformQuat(offset,tips[3],q)
  const nozzle = grip.map((v,i)=>v+.184*offset[i])
  const point = [nozzle[0]+.16,nozzle[1]+.12,nozzle[2]-.15]
  fire.jet({tool:3,eye:grip,dir:[0,0,-1]},grip,q,.184,1/60,point)
  hit.update(point,1/60)
  const [beam] = ribbons()
  const axes = beam.axes
  assert.ok(Math.abs(axes[9]-.25)<1e-5)
  vec3.transformQuat(offset,[0,0,-axes[9]],axes.slice(3,7))
  for (let i=0;i<3;i++) {
    assert.ok(Math.abs(nozzle[i]-axes[i])<1e-5)
    assert.ok(Math.abs(axes[i]+offset[i]-point[i])<1e-5)
  }
  assert.ok(lights.get(4)>0 && bursts.has('hotHalo') && !bursts.has('pilot'))
  game.spraying = false
  fire.update(grip,1/60)
  hit.reset()
  assert.equal(ribbons().length,0)
  assert.equal(lights.get(4),0)
})

test('flame anchors merge near neighbours, stay bounded and release lights on reset', () => {
  const {game,fire,ribbons,lights} = setup()
  const cells = game.fire.patches.get(0)
  const add = i=>cells.push({key:i,i,j:1,k:1,x:i/8,y:.18,z:.18,heat:1})
  add(4); add(5)
  fire.update([0,2,0],1/60)
  assert.equal(ribbons().length,1)
  const phase = ribbons()[0].user[0]
  for (let i=6;i<114;i++) add(i)
  fire.update([0,2,0],1/60)
  assert.equal(ribbons()[0].user[0],phase)
  assert.equal(ribbons().length,16)
  assert.equal(lights.size,4)
  fire.reset()
  assert.equal(ribbons().length,0)
  assert.ok([...lights.values()].every(v=>v===0))
})

test('camera selects local fires ahead of distant ones and bounds far smoke',()=>{
  const {game,fire,ribbons}=setup()
  for(let i=1;i<=128;i++) game.fire.patches.set(i,[{key:i,x:48+i%10,z:-10-i/2,y:4,i,j:1,k:1,heat:1}])
  game.fire.patches.set(500,[{key:500,x:1,z:0,y:2,i:8,j:16,k:0,heat:1}])
  const front=fire.update([0,2,0],1/90,0,0,6)
  assert.equal(front.key,500)
  assert.equal(ribbons().length,1+3*6)
  assert.equal(fire.update([48,4,-35],1/90,0,0,16).key,50)
  assert.ok(ribbons().length<=16+3*16)
  game.fire.patches.clear()
  fire.update([48,4,-35],1/90)
  assert.equal(ribbons().length,0)
})
