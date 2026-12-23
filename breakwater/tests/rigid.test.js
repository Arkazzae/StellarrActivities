import test from 'node:test'
import assert from 'node:assert/strict'
import { World as PhysicsWorld } from 'zorzajs/physics'
import { World, SCALE } from '../src/world.js'
import { Earth } from '../src/earth.js'
import { M } from '../src/materials.js'
import { MAX_BODIES, STEP } from '../src/rigid.js'
import { RUBBLE } from '../src/structure.js'
import { box, count, loose, release, sever, ticks } from './support.js'

function drop(w,x,y,z,a,b,c,id,speed={}) {
  w.box(x,y,z,a,b,c,id)
  const [body]=release(w,x,y,z)
  const move={vx:0,vy:0,vz:0,wx:0,wy:0,wz:0,...speed}
  Object.assign(body,move)
  body.phys.velocity.set(move.vx,move.vy,move.vz)
  body.phys.angularVelocity.set(move.wx,move.wy,move.wz)
  return body
}

function strike() {
  const w=new World(96,96)
  const heavy=drop(w,16,120,40,4,4,4,M.Iron,{vx:5})
  const light=drop(w,28,120,42,4,4,4,M.Plank)
  return {w,heavy,light}
}

test('contacts transfer momentum and spin to a lighter falling body before landing',()=>{
  const {w,heavy,light}=strike(), momentum=heavy.mass*heavy.vx
  ticks(w,45)
  assert.ok(w.space.physics instanceof PhysicsWorld)
  assert.ok(heavy.y>8 && light.y>8 && heavy.x<light.x)
  assert.ok(light.vx>3.5 && heavy.vx<4.5)
  assert.ok(Math.abs(light.wy)>.5)
  assert.ok(Math.abs(heavy.mass*heavy.vx+light.mass*light.vx-momentum)<.02*momentum)
  ticks(w,360)
  assert.ok(w.clusters.every(b=>b.asleep && b.y<1))
  assert.equal(w.space.physics.stats.overflow ?? 0,0)
})

test('a collapse replays identically at different frame rates',()=>{
  const run=(rate)=>{
    const w=new World(160,160)
    for (const x of [30,80]) for (const z of [30,80]) w.box(x,0,z,4,40,4,M.Brick)
    w.box(30,40,30,54,3,54,M.Concrete)
    w.track()
    sever(w,[...box(30,10,30,4,3,4),...box(80,10,30,4,3,4),...box(30,10,80,4,3,4)])
    for (let i=0; i<4*rate; i++) w.step(1/rate)
    return {seed:w.seed,data:Buffer.from(w.data).toString('latin1'),bodies:w.clusters.map(b=>[b.id,b.x,b.y,b.z,b.q,b.count,b.asleep])}
  }
  const base=run(90)
  assert.ok(base.bodies.length>4)
  assert.deepEqual(run(45),base)
  assert.deepEqual(run(144),base)
})

test('a frame of two uprights and a lintel leaves its opening free for another piece',()=>{
  const w=new World(96,96), y=100
  w.box(28,y,32,24,20,2,M.Concrete)
  w.box(30,y,32,20,18,2,M.Air)
  const [frame]=release(w,28,y,32)
  frame.vy=0
  frame.phys.velocity.set(0,0,0)
  const block=drop(w,38,y+6,22,4,4,4,M.Wood,{vz:5})
  ticks(w,44)
  assert.ok(block.z>frame.z+.9)
  assert.ok(Math.abs(frame.vz)<.01 && Math.abs(block.vz-5)<.1)
})

test('a beam landing over one edge turns away from the support',()=>{
  function rock(x) {
    const w=new World(64,64)
    w.box(x,0,40,4,4,6,M.Stone)
    const b=drop(w,16,9,40,16,3,4,M.Wood)
    ticks(w,40)
    return b.gone ? 0 : b.q[2]
  }
  const left=rock(16), right=rock(28)
  assert.ok(left<-.02 && right>.02,left+' '+right)
})

test('a low fall keeps joined boards intact, a high fall breaks the same boards',()=>{
  const w=new World(96,96), impacts=[]
  w.onImpact=(point,id,n,tree,speed)=>impacts.push(speed)
  drop(w,16,3,40,24,3,24,M.Plank)
  ticks(w,180)
  assert.equal(w.clusters.length,1)
  assert.equal(loose(w).length,24*24*3)
  assert.ok(Math.max(...impacts)<3.5)
  w.resetStructure()
  impacts.length=0
  drop(w,16,120,40,24,3,24,M.Plank)
  ticks(w,360)
  assert.ok(Math.max(...impacts)>13,impacts.join())
  assert.notEqual(w.clusters.length,1)
  assert.ok(loose(w).length+count(w)>200)
})

test('the reported impact is underground when debris drops into an open shaft',()=>{
  const w=new World(512,64)
  w.earth=new Earth(w)
  w.box(402,-28,18,24,28,24,M.Air)
  const impacts=[]
  w.onImpact=(point,id,n,tree,speed)=>impacts.push({point,id,speed})
  drop(w,409,12,24,7,3,7,M.Stone)
  ticks(w,270)
  const hardest=impacts.sort((a,b)=>b.speed-a.speed)[0]
  assert.ok(hardest.point[1]<-3 && hardest.speed>8 && hardest.id===M.Stone)
  assert.ok(w.clusters.some(b=>b.y<-3) || w.earth.tiles.get(w.earth.key(412,27)).includes(M.Stone))
})

test('a reset between solver steps discards collision history and bodies',()=>{
  const {w}=strike()
  w.step(.352)
  assert.equal(w.clusters.length,2)
  w.resetStructure()
  assert.equal(w.remainder,0)
  assert.equal(w.space,null)
  assert.equal(w.busy,false)
  const b=drop(w,20,120,8,3,3,3,M.Wood), y=b.y
  ticks(w,46)
  assert.ok(Math.abs(y-b.y-1.25)<.1)
})

test('a slab caught on a post turns over it instead of dropping flat',()=>{
  const w=new World(96,96)
  w.box(24,0,24,3,64,3,M.Iron)
  const slab=drop(w,24,66,24,24,2,24,M.Steel)
  ticks(w,50)
  assert.ok(!slab.gone && slab.y>4.5)
  assert.ok(Math.hypot(slab.q[0],slab.q[2])>.05)
  ticks(w,400)
  assert.ok(w.clusters.every(b=>b.y<8))
  assert.equal(w.get(25,60,25),M.Iron)
})

test('masonry breaks from a height that steel survives',()=>{
  function run(id) {
    const w=new World(96,96)
    drop(w,24,60,24,24,3,24,id)
    ticks(w,300)
    return Math.max(0,...w.clusters.map(b=>b.count))/(24*24*3)
  }
  const brick=run(M.Brick), steel=run(M.Steel)
  assert.ok(brick<.6 && steel>brick,'brick '+brick+', steel '+steel)
})

test('pieces that lean on each other wake up together when one is hit',()=>{
  const w=new World(96,96)
  drop(w,20,4,20,12,3,12,M.Steel)
  ticks(w,120)
  drop(w,20,14,20,12,3,12,M.Steel)
  ticks(w,240)
  const [low,high]=w.clusters.slice().sort((a,b)=>a.y-b.y)
  assert.ok(low.asleep && high.asleep)
  assert.ok(high.stands.some(f=>f.body===low))
  // The engine reports resting contacts both ways. Both must let go.
  low.stands.push({body:high,share:0})
  w.space.thaw(low)
  assert.ok(!low.asleep && !high.asleep)
  assert.equal(w.space.ghosts.size,0)
  ticks(w,180)
  assert.ok(low.asleep && high.asleep)
})

test('contacts of an earlier step are not applied again',()=>{
  const w=new World(96,96)
  drop(w,20,4,20,24,3,24,M.Steel)
  ticks(w,40)
  const {events}=w.space.physics, seen=[]
  for (let i=0; i<40; i++) { ticks(w,2); seen.push(events.count) }
  assert.ok(Math.max(...seen)<200,'the queue holds one step, not '+Math.max(...seen))
})

test('the grid of the city follows holes, rubble and a purge of distant bricks',()=>{
  const w=new World(1024,256)
  w.box(40,0,40,30,20,30,M.Concrete)
  drop(w,45,40,45,6,4,6,M.Steel)
  ticks(w,200)
  const [b]=w.clusters, y=b.y
  assert.ok(y>20/SCALE)
  for (let k=0; k<450; k++) w.space.build(w.space.brickKey(8+k%24,3,k%8),8+k%24,3,k%8)
  w.space.sweep()
  assert.ok(w.space.bricks.size<30)
  sever(w,[...box(38,8,38,34,14,34)].filter(c=>w.get(...c)))
  ticks(w,200)
  assert.ok(!b.gone && b.y<y-1,'it follows the floor down')
})

test('no piece flies up and the number of bodies stays bounded in a big collapse',()=>{
  const w=new World(192,192)
  for (let f=0; f<5; f++) {
    for (const x of [30,70,110]) for (const z of [30,70,110]) w.box(x,f*22,z,4,20,4,M.Concrete)
    w.box(30,f*22+20,30,84,2,84,M.Concrete)
  }
  w.track()
  sever(w,[...box(30,6,30,84,5,84)].filter(c=>w.get(...c)))
  let top=0, most=0
  for (let i=0; i<240; i++) {
    ticks(w,2)
    most=Math.max(most,w.clusters.length)
    for (const b of w.clusters) top=Math.max(top,b.vy)
  }
  assert.ok(top<9,'fastest upward '+top)
  assert.ok(most<=MAX_BODIES+40)
  let standing=0
  for (const [x,y,z] of box(30,24,30,84,86,84)) if (w.get(x,y,z) && w.marks[w.index(x,y,z)]!==RUBBLE) standing++
  assert.ok(standing<2000,standing+' cells still hang in the air')
  assert.equal(STEP,1/45)
})

test('a small piece under a heavy one lies still and only a blow wakes it',()=>{
  const w=new World(96,96)
  // Both the prop and the block on top of it have to come to rest for good.
  drop(w,40,1,40,8,4,8,M.Brick)
  ticks(w,90)
  const heavy=drop(w,34,8,34,20,16,20,M.Concrete)
  ticks(w,360)
  assert.ok(w.clusters.length>1 && w.clusters.every(b=>b.asleep))
  let woken=0
  const {space}=w, thaw=space.thaw
  space.thaw=function(b,...rest) { woken+=Number(b.asleep); return thaw.call(this,b,...rest) }
  ticks(w,180)
  assert.equal(woken,0)
  drop(w,40,90,40,8,8,8,M.Iron)
  ticks(w,180)
  assert.ok(woken>0)
  assert.ok(!heavy.gone || w.clusters.length>0)
})

test('the rubble of a whole house goes to sleep',()=>{
  const w=new World(256,256)
  for (const x of [40,72,104,136]) for (const z of [40,72,104,136]) w.box(x,0,z,5,90,5,M.Brick)
  for (const y of [28,58,88]) w.box(40,y,40,101,3,101,M.Concrete)
  w.track()
  sever(w,[40,72,104,136].flatMap(x=>[40,72,104,136].flatMap(z=>[...box(x,8,z,5,5,5)])))
  ticks(w,90*3)
  assert.ok(w.clusters.length>20)
  ticks(w,90*9)
  const awake=w.clusters.filter(b=>!b.asleep).length
  assert.ok(awake<=2,`${awake} of ${w.clusters.length} pieces still move`)
})
