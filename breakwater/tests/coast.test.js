import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/game.js'
import { SCALE } from '../src/world.js'
import { EAST, WATERFRONT, QUAY, WEST, WIDTH, DEPTH, inCity, shore, trail, COAST_ROAD, quayLane, quayOffset } from '../src/geography.js'
import { M } from '../src/materials.js'
import { beach } from '../src/coast.js'
import { Player } from '../src/player.js'

const game=new Game(new Proxy({}, {get:()=>()=>{}}),()=>{},assert.fail)
const {world}=game

test('the shipyard, town and forest share one editable world',()=>{
  assert.equal(world.width,WIDTH*SCALE)
  assert.equal(world.depth,DEPTH*SCALE)
  assert.equal(game.fleet.vehicles.filter(v=>v.type==='lift').length,2)
  assert.ok(!('contract' in game) && !('targets' in game.level))
  const x=16*SCALE,z=13*SCALE
  let y=0
  while(world.get(x,y,z) && world.get(x,y,z)!==M.Turf) y++
  assert.ok(y>4*SCALE && world.get(x,y,z)===M.Turf)
  const gate=[EAST*SCALE+23,45,230]
  assert.notEqual(world.get(...gate),M.Air)
  world.set(x,y,z,M.Air)
  world.set(...gate,M.Air)
  Object.assign(game.player,{x:EAST+20,z:38})
  game.tick(1/60)
  assert.equal(world.get(x,y,z),M.Air)
  assert.equal(world.get(...gate),M.Air)
  game.reset()
  assert.equal(world.get(x,y,z),M.Turf)
  assert.notEqual(world.get(...gate),M.Air)
})

test('the hatchback fits through the port gate, down both junctions and along the full dirt track',()=>{
  const car=game.fleet.vehicles[1]
  function check(from,to,route){
    for(let t=from;t<=to;t+=.25) {
      const [x,z]=route(t),[a,b]=route(t+.1)
      Object.assign(car,{x,z,yaw:Math.atan2(a-x,z-b),speed:0})
      assert.ok(car.advance(world,0,.01),'blocked at '+[x,z])
    }
  }
  try {
    check(3,DEPTH-3,z=>[trail(z),z])
    for(const [k,d] of [[77.75,1],[112.25,-1]]) {
      const route=x=>[x,k+d*2.2*Math.sin((WEST-x)*.23)]
      let start=WEST
      while(start>trail(route(start)[1])) start-=.25
      check(start,WEST+8,route)
    }
    check(EAST-33,EAST+16,x=>{
      const t=Math.max(0,Math.min(1,(x-EAST+6)/8))
      return [x,25.5+4*t*t*(3-2*t)]
    })
  } finally { game.reset() }
})

test('the waterfront loop connects the gate to three streets and returns behind the clinic',()=>{
  const {gate,avenue,returnX,south,radius,start,gateRadius}=COAST_ROAD
  const car=game.fleet.vehicles[1]
  function check(length,route) {
    for(let i=0;i<=Math.ceil(length*5);i++){
      const t=i/Math.ceil(length*5)
      const [x,z]=route(t),[a,b]=route(t+.001)
      Object.assign(car,{x,z,yaw:Math.atan2(a-x,z-b),speed:0})
      assert.ok(car.advance(world,0,.01),'blocked at '+[x,z])
    }
  }
  function arc(x,z,r,from) {
    check(r*Math.PI/2,t=>{
      const theta=(from+t)*Math.PI/2
      const u=x+r*Math.cos(theta),v=z+r*Math.sin(theta)
      if(t<=1) assert.ok(Math.abs(quayOffset(u,v))<.001)
      return [u,v]
    })
  }
  try {
    arc(gate-gateRadius,start,gateRadius,-1)
    check(south-start,t=>{const z=start+t*(south-start);return [quayLane(z),z]})
    for(const z of [60.25,77.75,112.25]) check(17,t=>[quayLane(z)-17*t,z])
    arc(avenue-radius,south,radius,0)
    check(16,t=>[avenue-radius-(avenue-returnX-2*radius)*t,south+radius])
    arc(returnX+radius,south,radius,1)
    check(20,t=>[returnX,south-20*t])
  } finally { game.reset() }
})

test('land stops at the stepped beach and at the inlet, including at the open loading bay',()=>{
  const strip=beach(2)
  assert.ok(strip.vertexCount>DEPTH*4 && strip.aabbMin[1]<-.65)
  const outline=new Set()
  for(let z=0;z<DEPTH;z+=.25) {
    const x=shore(z)
    outline.add(x)
    assert.ok(inCity(x,z))
    assert.ok(!inCity(x-.01,z))
  }
  assert.ok(outline.size>40)
  assert.ok(!world.onLand(WATERFRONT+1,QUAY+1))
  assert.ok(world.onLand(WATERFRONT+1,QUAY-1))
  const p=new Player({x:WATERFRONT-2,z:54.75,yaw:Math.PI/2})
  const keys=new Set(['KeyW'])
  for(let i=0;i<180;i++) p.step(world,keys,1/90)
  assert.ok(p.x<=WATERFRONT-.275 && world.onLand(p.x,p.z,.275))
  const car=game.fleet.vehicles[1]
  try {
    Object.assign(car,{x:WATERFRONT-3,z:54.75,yaw:Math.PI/2,speed:5})
    for(let i=0;i<120;i++) if(!car.advance(world,0,.05)) break
    assert.ok(car.x<WATERFRONT-1 && car.speed===0)
  } finally { game.reset() }
})
