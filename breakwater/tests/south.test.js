import test from 'node:test'
import assert from 'node:assert/strict'
import { frame } from '../src/harbour.js'
import { M } from '../src/materials.js'
import { Player } from '../src/player.js'
import { south } from '../src/south.js'
import { SCALE, World } from '../src/world.js'

// Catch even writes that would ordinarily be clipped at the map edge.
class SouthWorld extends World {
  box(x,y,z,w,h,d,id) {
    assert.ok(this.inside(x,y,z) && z>=384 && this.inside(x+w-1,y+h-1,z+d-1))
    assert.ok(x+w<=548 || x>612, 'east road must stay clear')
    assert.ok(x+w<=127 || x>191 || z>=419, 'keep tracks clear up to the station')
    super.box(x,y,z,w,h,d,id)
  }
}
const world=new SouthWorld(768,576), lights=[]
const {cables,landmarks}=south(frame(world,lights),world)

function player(x,y,z) {
  return new Player({x:(x+.5)/SCALE,y:y/SCALE,z:(z+.5)/SCALE})
}

function walk(p,yaw,arrived) {
  const keys=new Set(['KeyW'])
  p.yaw=yaw
  for (let frame=0;frame<240 && !arrived();frame++) p.step(world,keys,1/60)
  assert.ok(arrived(),'path blocked at '+[p.x*SCALE,p.y*SCALE,p.z*SCALE])
}

test('southern landmarks, light budget and cable anchors',()=>{
  assert.ok(lights.length<=5)
  assert.ok(landmarks.length>=3)
  for (const {x,z,title} of landmarks) assert.ok(title && z>=384 && world.inside(x,0,z))
  for (const [a,b] of cables) {
    assert.notEqual(world.get(...a),M.Air)
    assert.notEqual(world.get(...b),M.Air)
  }
})

test('every station fitting, park feature and workshop part has a path to ground',()=>{
  const {data,marks,width,plane}=world, stack=[]
  function visit(i) {
    if (!data[i] || marks[i]) return
    marks[i]=1
    stack.push(i)
  }
  for (let i=world.index(0,0,384);i<plane;i++) visit(i)
  while (stack.length) {
    const i=stack.pop()
    if (i%width) visit(i-1)
    if (i%width<width-1) visit(i+1)
    if (i%plane>=width) visit(i-width)
    if (i%plane<plane-width) visit(i+width)
    visit(i-plane)
    visit(i+plane)
  }
  for (let layer=0;layer<data.length;layer+=plane) {
    for (let i=layer+384*width;i<layer+plane;i++) {
      if (!data[i]) continue
      if (!marks[i]) assert.fail('unsupported detail at '+[i%width,layer/plane,Math.floor(i%plane/width)])
      marks[i]=0
    }
  }
})

test('a passenger can enter the ticket office from behind the hall and inspect the clock',()=>{
  const p=player(67,0,565)
  walk(p,0,()=>p.z*SCALE<530)
  walk(p,-Math.PI/2,()=>p.x*SCALE<44)
  assert.equal(p.y*SCALE,1)
  const clock=player(91,1,447)
  walk(clock,0,()=>clock.z*SCALE<427)
  const ray=[91,7,419].map((n,i)=>(n+.5)/SCALE-clock.eye[i])
  assert.equal(world.ray(clock.eye,ray,2)?.id,M.Yellow)
})

test('the kiosk and all four bandstand stairways remain open on foot',()=>{
  const kiosk=player(270,0,485)
  walk(kiosk,-Math.PI/2,()=>kiosk.x*SCALE<242)
  assert.equal(kiosk.y*SCALE,2)
  for (const [x,z,yaw] of [[461,440,Math.PI],[421,480,Math.PI/2],[461,520,0],[501,480,-Math.PI/2]]) {
    const p=player(x,0,z)
    walk(p,yaw,()=>Math.hypot(p.x*SCALE-461.5,p.z*SCALE-480.5)<1)
    assert.equal(p.y*SCALE,6)
  }
})

test('all four tram entrances lead to a standing-height aisle and the driving end',()=>{
  for (const z of [446,514]) for (const x of [131,181]) {
    const p=player(x,2,z)
    walk(p,Math.sign(159-x)*Math.PI/2,()=>Math.abs(p.x*SCALE-159.5)<.5)
    assert.equal(p.y*SCALE,7)
    walk(p,0,()=>p.z*SCALE<437)
    assert.equal(p.y*SCALE,7)
  }
})

test('station entrance, exit to the platform and workshop stairs are traversable',()=>{
  const hall=player(58,0,393)
  walk(hall,Math.PI,()=>hall.z*SCALE>484)
  const platform=player(90,1,447)
  walk(platform,Math.PI/2,()=>platform.x*SCALE>115)
  assert.equal(platform.y*SCALE,2)
  const steps=player(670,1,422)
  walk(steps,Math.PI/2,()=>steps.x*SCALE>726)
  assert.equal(steps.y*SCALE,27)
  walk(steps,Math.PI,()=>steps.z*SCALE>463)
})

test('both switches are visible and severing the hoist releases the engine alone',()=>{
  for (const [p,button] of [[player(159,7,436),[159,16,427]],[player(663,1,448),[663,11,458]]]) {
    const dir=button.map((c,i)=>(c+.5)/SCALE-p.eye[i])
    assert.equal(world.get(...button),M.Tail)
    assert.equal(world.ray(p.eye,dir,2)?.id,M.Tail)
  }
  const cut=[]
  for (const x of [697,698]) for (const z of [462,463]) {
    assert.equal(world.get(x,32,z),M.Iron)
    world.set(x,32,z,M.Air)
    cut.push(world.index(x,32,z))
  }
  world.release(cut,[0,-1,0])
  for (let i=0;i<90;i++) world.fractureStep(1/90)
  assert.equal(world.clusters.length,1)
  assert.equal(world.get(698,15,463),M.Air)
  assert.equal(world.get(698,35,463),M.Yellow)
})
