import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/game.js'
import { M } from '../src/materials.js'
import { WEST, EAST } from '../src/geography.js'
import { SCALE } from '../src/world.js'
import { encodeRay, decodeEvent } from '../src/codec.js'
import { driveMask } from '../src/vehicles.js'

const sound=new Proxy({},{get:()=>()=>{}})
const game=new Game(sound,()=>{},assert.fail)
const dx=WEST*SCALE
const {fleet,world}=game
const [lift,car,pickup,van]=fleet.vehicles
const tick=(seconds)=>{ for(let i=0;i<seconds*90;i++) game.tick(1/90) }
beforeEach(()=>{
  game.coop=null
  game.reset()
})

test('all vehicles start clear of masonry, with intact parts and an exact grid',()=>{
  assert.equal(fleet.vehicles.length,13)
  const lifts=fleet.vehicles.filter(body=>body.type==='lift')
  assert.equal(lifts.length,2)
  assert.ok(lifts.some(body=>body.x>=WEST && body.x<EAST))
  assert.ok(lifts.some(body=>body.x>=EAST))
  for(const body of fleet.vehicles) {
    assert.equal(body.health,1)
    assert.equal(body.tyres,0)
    assert.ok(body.power>0)
    assert.equal(body.grid.data.filter(Boolean).length,body.voxels.length)
    for(const [x,y,z] of body.voxels) {
      const [a,b]=body.point(x,z)
      assert.equal(world.get(Math.floor(a*SCALE),Math.floor(y*SCALE),Math.floor(b*SCALE)),0)
      assert.ok(body.includes(a,y,b))
    }
  }
})

test('industrial tools cut the aimed vehicle in its local frame',()=>{
  for (const slot of [5,6,8]) {
    const dir=[-1,0,0], hit=fleet.ray([car.x+2,1.05,car.z],dir,4)
    assert.equal(hit.vehicle,car)
    const before=car.voxels.length
    const removed=game.strike(hit,slot,dir)
    assert.ok(removed>0)
    assert.equal(car.voxels.length,before-removed)
    if(slot===8) assert.ok(removed<50)
    else assert.ok(removed>100)
    game.reset()
  }
})

test('walking, boarding, driving, steering, braking and leaving by the same door',()=>{
  assert.equal(fleet.nearby(game.player),car)
  game.interact()
  assert.equal(game.driving,car)
  assert.equal(game.camera(false,false,0).showTool,false)
  game.keys.add('KeyW')
  tick(1)
  assert.ok(car.z<36 && car.speed>9)
  game.keys.add('KeyD')
  tick(.25)
  assert.ok(car.x>car.parked.x && car.yaw>0)
  game.keys.add('Space')
  tick(1)
  assert.equal(car.speed,0)
  assert.equal(game.player.z,car.z)
  game.interact()
  assert.equal(game.driving,undefined)
  assert.equal(car.driver,null)
  assert.ok(car.local(game.player.x,game.player.z)[1]>1.35)
})

test('tyres bridge cracks and shallow potholes but stop at a freshly dug trench',()=>{
  const x = car.x*SCALE
  game.interact()
  world.box(x-12,-12,282,24,12,1,M.Air)
  world.box(x-12,-3,267,24,3,11,M.Air)
  // Only the right wheels approach this opening.
  world.box(x+2,-9,236,10,9,20,M.Air)
  game.keys.add('KeyW')
  game.keys.add('ShiftLeft')
  tick(1.6)
  assert.ok(car.z>33 && car.z<33.4)
  assert.equal(car.speed,0)
  assert.equal(car.tyres,0)
  assert.equal(car.health,1)
  game.keys.clear()
  game.keys.add('KeyS')
  tick(.8)
  assert.ok(car.z>34 && car.speed<0)
})

test('a shaft below a parked car is walkable but cannot be used to board or dismount',()=>{
  const p = game.player
  world.box(car.x*SCALE-4,-36,car.z*SCALE-4,24,36,8,M.Air)
  Object.assign(p,{x:car.x,y:-4.5,z:car.z})
  car.avoid(world,p)
  assert.deepEqual([p.x,p.z],[car.x,car.z])
  assert.equal(fleet.action('guest',7,p.eye,p),false)
  assert.equal(car.driver,null)
  car.entrySide=1
  const [x,y,z]=car.exit(world)
  assert.ok(x<car.x)
  assert.equal(y,0)
  assert.equal(z,car.z)
})

test('all chassis including both forklifts require support under each wheel',()=>{
  for (const body of fleet.vehicles) {
    assert.ok(body.advance(world,0,0),body.name)
    for (const front of [false,true]) for (const right of [false,true]) {
      const points = body.voxels.filter(([f,y,r,id])=>
        id===M.Rubber && y<1/SCALE && (f>0)===front && (r>0)===right
      ).map(([f,,r])=>body.point(f,r).map(v=>Math.floor(v*SCALE)))
      for (const [i,k] of points) world.box(i,-4,k,1,4,1,M.Air)
      assert.equal(body.advance(world,0,0),false,body.name)
      for (const [i,k] of points) world.box(i,-4,k,1,4,1,M.Concrete)
      assert.ok(body.advance(world,0,0),body.name)
    }
  }
})

test('the first intact surface wins, including after a window has been punched through',()=>{
  const eye=[car.x+2,1.05,car.z],dir=[-1,0,0]
  const hit=fleet.ray(eye,dir,4)
  assert.equal(hit.vehicle,car)
  assert.equal(hit.id,M.Glass)
  assert.ok(game.strike(hit,0)>10)
  const through=fleet.ray(eye,dir,4)
  assert.ok(!through || through.distance>hit.distance+.25)
  assert.ok(world.particles.some(v=>v.id===M.Glass))
  world.box(dx+151,0,295,1,16,6,M.Brick)
  assert.equal(fleet.ray(eye,dir,4).id,M.Brick)
  assert.equal(fleet.nearby({x:eye[0],y:0,z:eye[2],eye}),undefined)
})

test('wheel loss pulls to one side, engine loss strands a vehicle and reset repairs it',()=>{
  const [x,z]=car.point(1.25,.75)
  const power=car.power
  car.damage([x,.32,z],[1,0,0],.46)
  assert.equal(car.tyres,1)
  assert.ok(car.power<power && car.power>0)
  assert.notEqual(car.drift,0)
  const [a,b]=car.point(1.5,0)
  car.damage([a,.56,b],[1,0,0],1.04)
  assert.ok(car.engine<.27)
  assert.equal(car.power,0)
  assert.equal(fleet.nearby(game.player),undefined)
  const rev=car.revision
  game.reset()
  assert.equal(car.health,1)
  assert.ok(car.revision>rev)
  assert.equal(car.power,power)
})

test('collision damages the moving car and a wall, then both cars in a second crash',()=>{
  world.box(dx+121,0,250,42,18,4,M.Brick)
  game.interact()
  game.keys.add('KeyW')
  tick(1.3)
  assert.ok(car.voxels.length<car.original.length)
  assert.ok(world.edits.size>0)
  assert.ok(game.destroyed>car.original.length-car.voxels.length)
  game.reset()
  Object.assign(pickup,{x:car.x,z:31,yaw:Math.PI})
  game.interact()
  game.keys.add('KeyW')
  tick(1.05)
  for(const body of [car,pickup]) assert.ok(body.voxels.length<body.original.length)
})

test('falling rubble can deform a parked van and the lift can also be dismantled',()=>{
  const slab=[]
  for(let x=dx+476;x<dx+484;x++) for(let z=180;z<188;z++) {
    world.set(x,44,z,M.Concrete)
    slab.push(world.index(x,44,z))
  }
  world.drop(slab,[0,-1,0])
  tick(.9)
  assert.ok(world.clusters[0].y>0)
  assert.ok(van.voxels.length<van.original.length)
  assert.equal(pickup.health,1)
  const point=lift.point(-1,0)
  assert.ok(lift.damage([point[0],1,point[1]],[0,1,0],.7)>0)
  assert.ok(lift.engine<1)
})

test('two competing drivers, a passenger-side hit and departure replay identically for a late joiner',()=>{
  const eye=game.player.eye,dir=game.player.dir
  const scene=(id,tool,from=eye,aim=dir)=>decodeEvent([0,id,...encodeRay({eye:from,dir:aim,tool})])
  assert.equal(driveMask(new Set(['KeyW','ShiftRight'])),17)
  const log=new Map([
    [0,[scene('a',7),scene('b',7)]],
    [1,[scene('b',9),scene('b',0,[car.x+2,1.05,car.z],[-1,0,0])]],
    [2,[scene('a',8+17)]],
    [40,[scene('a',8+9)]],
    [70,[{id:'a',tool:72}]],
  ])
  function simulate(id,replay) {
    game.coop={id,slot:0}
    game.reset()
    for(let i=0;i<80;i++) {
      game.sharedStep(1/90,log.get(i)??[],replay)
      if(i===1) {
        assert.equal(car.driver,'a')
        assert.equal(car.speed,0)
        assert.ok(game.destroyed>0)
      }
    }
    assert.equal(car.driver,null)
    assert.equal(car.speed,0)
    assert.ok(car.z<car.parked.z && car.yaw>0)
    return [car.x,car.z,car.yaw,car.voxels,world.seed,game.destroyed]
  }
  assert.deepEqual(simulate('a',false),simulate('c',true))
})

test('headlights use only intact lenses and the chase camera follows a free look',()=>{
  const [f,y,r]=car.lamps[0]
  const [x,z]=car.point(f,r)
  car.damage([x,y,z],[0,0,-1],.3)
  assert.ok(car.beam>0 && car.beam<1)
  assert.notEqual(car.lightOrigin[2],0)
  game.interact()
  game.turn(1,.2)
  assert.ok(game.camera(false,false,0).yaw>.95)
  game.keys.add('KeyW')
  tick(1.7)
  assert.ok(Math.abs(game.camera(false,false,0).yaw-car.yaw)<.03)
})
