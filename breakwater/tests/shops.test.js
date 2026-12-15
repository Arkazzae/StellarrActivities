import test from 'node:test'
import assert from 'node:assert/strict'
import { frame } from '../src/harbour.js'
import { Doors } from '../src/doors.js'
import { M } from '../src/materials.js'
import { Player } from '../src/player.js'
import { shops } from '../src/shops.js'
import { SCALE, World } from '../src/world.js'

const world = new World(), lights = []
shops(frame(world, lights), world)

test('a standing player can walk in from the street and climb each shop staircase', () => {
  const keys = new Set(['KeyW'])
  for (const [front, edge] of [[94,135],[90,87],[95,31]]) {
    const player = new Player({ x: (front+8)/SCALE, z: (edge+12.5)/SCALE })
    function walk(yaw, arrived) {
      player.yaw = yaw
      for (let frame=0; frame<160 && !arrived(); frame++) player.step(world,keys,1/60)
      assert.ok(arrived(), 'clear path from the shop at street cell ' + edge)
    }
    walk(-Math.PI/2, () => player.x*SCALE < front-51)
    assert.equal(player.y*SCALE, 31)
    if (front === 90) continue
    walk(Math.PI, () => player.z*SCALE > edge+24)
    walk(Math.PI/2, () => player.x*SCALE > front-14)
    assert.equal(player.y*SCALE, 57)
  }
})

test('the espresso machine and record player have reachable controls above their counters', () => {
  assert.equal(lights.length, 6)
  for (const [x,y,z] of [[70,14,165],[74,11,57]]) {
    assert.equal(world.get(x,y,z), M.Tail)
    const player = new Player({x:(x+11)/SCALE, y:1/SCALE, z:(z+.5)/SCALE})
    const path = [(x+.5)/SCALE-player.x, (y+.5)/SCALE-player.eye[1], 0]
    const hit = world.ray(player.eye,path,2)
    assert.equal(hit?.id, M.Tail)
  }
})

test('all shop fittings and street displays have face-connected support',()=>{
  // Visit the shopping block in a local buffer so this test does not
  // duplicate the full city field.
  const width=120,depth=210,plane=width*depth, data=new Uint8Array(plane*120)
  const stack=[]
  for(let y=0;y<120;y++) for(let z=0;z<depth;z++) {
    const start=world.index(0,y,z)
    data.set(world.data.subarray(start,start+width),y*plane+z*width)
  }
  function visit(i) {
    if(data[i]) {
      stack.push(i)
      data[i]=0
    }
  }
  for(let i=0;i<plane;i++) visit(i)
  while(stack.length) {
    const i=stack.pop()
    visit(i-1); visit(i+1); visit(i+width); visit(i-width); visit(i+plane); visit(i-plane)
  }
  const i=data.findIndex(Boolean)
  assert.equal(i,-1,'unsupported item '+[i%width,Math.floor(i/plane),Math.floor(i%plane/width)])
})

test('service doors open to the lane under the laundry and canopies',()=>{
  for (const [x,z] of [[24,163],[28,111],[26,59]]) {
    const p = new Player({x:(x-10)/SCALE,z:(z+.5)/SCALE,yaw:Math.PI/2})
    const keys = new Set(['KeyW'])
    for(let i=0;i<38;i++) p.step(world,keys,1/60)
    assert.ok(p.x*SCALE>x+6,'clear delivery route near '+z)
  }
})

test('street displays can be picked from the pavement and each apartment has its own workbench',()=>{
  // Local coordinates match the shop models, with +Z pointing out of the street doors.
  for(const [x,z,a,y,b,id] of [
    [94,190,21,10,10,M.White], [90,134,6,6,9,M.Wood], [95,86,24,10,11,M.White],
  ]) {
    const hit=world.ray([(x+b+8)/SCALE,(y+.5)/SCALE,(z-a+.5)/SCALE],[-1,0,0],2)
    assert.equal(hit?.id,id)
    assert.equal(hit?.point[0]*SCALE,x+b+1)
  }
  for(const [x,z,a,y,b,id] of [
    [94,190,13,46,-11,M.Yellow], [90,134,10,36,-13,M.Red], [95,86,17,40,-11,M.White],
    [94,190,6,68,-8,M.Glass], [95,86,15,68,-11,M.TealDark],
  ]) assert.equal(world.get(x+b,y,z-a),id)
})

test('upstairs bedroom doors can be approached and opened from the shop landings',()=>{
  const block=new World(128,224)
  shops(frame(block,[]),block)
  const doors=new Doors(block)
  assert.equal(doors.items.length,10)
  assert.ok(doors.items.every(d=>d.cells.size===d.w*d.h))
  for(const [x,z] of [[94,190],[95,86]]) {
    const player=new Player({x:(x-13.5)/SCALE,y:57/SCALE,z:(z-31)/SCALE,yaw:Math.PI})
    const game={player,replaying:true}
    const bedroom=doors.nearby(player)
    assert.equal(bedroom?.style,'wood')
    assert.ok(doors.use(game,bedroom,player.eye))
    for(let i=0;i<60;i++) doors.step(game,1/60)
    const keys=new Set(['KeyW'])
    for(let i=0;i<36;i++) player.step(block,keys,1/60)
    assert.ok(player.z*SCALE>z-23)
    assert.equal(player.y*SCALE,58) // One cell above the landing on the rug.
  }
})
