import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/game.js'
import { M } from '../src/materials.js'
import { Player } from '../src/player.js'
import { sites, SLIP, SPAN } from '../src/sites.js'
import { SCALE } from '../src/world.js'
import { checkpoint, encodeRay, restore } from '../src/codec.js'
import { box, sever } from './support.js'

const silent = new Proxy({},{get:()=>()=>{}})
const game = new Game(silent,()=>{},assert.fail,sites.mole)
const {world} = game, whole = world.data.slice()
test.beforeEach(()=>game.reset())
const advance = seconds => { for (let i=0; i<seconds*90; i++) game.tick(1/90) }

test('every cell of the island stands on the ground',()=>{
  const {data,width,plane} = world, seen = new Uint8Array(data.length), stack = []
  const visit = i => { if (i>=0 && i<data.length && data[i] && !seen[i]) { seen[i]=1; stack.push(i) } }
  for (let i=0; i<plane; i++) visit(i)
  while (stack.length) {
    const i = stack.pop(), x = i%width
    if (x) visit(i-1)
    if (x+1<width) visit(i+1)
    for (const step of [-width,width,-plane,plane]) visit(i+step)
  }
  const hanging = data.findIndex((id,i)=>id && !seen[i])
  assert.equal(hanging,-1,'in the air at '+[hanging%width,Math.floor(hanging/plane),Math.floor(hanging%plane/width)])
})

test('the island stands still until somebody touches it, and a restart puts it back',()=>{
  advance(3)
  assert.equal(world.clusters.length,0)
  assert.equal(game.displaced,0)
  const {x,z,w,d} = world.sites[6]
  sever(world,[...box(x,5,z,w,6,d)].filter(p=>world.get(...p)))
  advance(4)
  assert.ok(game.displaced>9000)
  game.reset()
  assert.ok(whole.every((id,i)=>id===world.data[i]))
})

// Cut each building off at the knees. What is left must be a heap.
for (const [n,title,least] of [[0,'the tenement',.9],[1,'the pub',.85],[2,'the rope loft',.8],[3,'the car park',.95],
  [6,'the chimney',.85],[8,'the timber shed',.8],[9,'the steel frame',.95]])
  test(title+' comes down when its supports are cut',()=>{
    const s = world.sites[n], solid = p=>world.get(...p)
    const above = [...box(s.x,30,s.z,s.w,s.h-30,s.d)].filter(solid)
    sever(world,[...box(s.x,5,s.z,s.w,7,s.d)].filter(solid))
    for (let i=0; i<6*45; i++) world.step(1/45)
    const left = above.filter(p=>solid(p)).length
    assert.ok(left<above.length*(1-least),left+' of '+above.length+' cells still up')
    assert.ok(world.clusters.every(b=>Number.isFinite(b.x+b.y+b.z)))
  })

test('one pier takes two spans of the viaduct with it and leaves the far ends standing',()=>{
  const deck = x=>world.get(x,63,300)
  sever(world,[...box(253,1,287,15,24,42)].filter(p=>world.get(...p)))
  advance(5)
  for (const x of [250,270]) assert.equal(deck(x),0)
  for (const x of [20,540]) assert.ok(deck(x))
})

function press(key) {
  const button = game.fixtures.buttons.find(b=>b.key===key), [x,,z] = button.pos
  for (const [a,b] of [[0,1],[0,-1],[1,0],[-1,0]]) {
    Object.assign(game.player,{x:x+a*1.1,y:0,z:z+b*1.1})
    if (game.fixtures.nearby(game.player)===button) { game.interact(); return button }
  }
  assert.fail('cannot reach '+key)
}

test('the yellow panels drop the crane load and the gasholder and switch the deck lights',()=>{
  const girder = [505,103,444], shell = [62,50,518-33], lamp = game.level.circuits.deck.cells[0].slice(0,3)
  for (const p of [girder,shell]) assert.ok(world.get(...p))
  assert.equal(press('hook').done,true)
  advance(2)
  assert.equal(world.get(...girder),0)
  assert.ok(world.get(...shell))
  press('gasholder')
  advance(3)
  assert.equal(world.get(...shell),0)
  assert.equal(world.get(...lamp),M.Lamp)
  press('deck')
  assert.equal(world.get(...lamp),M.Black)
  press('deck')
  assert.equal(world.get(...lamp),M.Lamp)
  press('horn')
})

test('visitors start on the street and can walk up the car park ramp and into the buildings',()=>{
  const route = (x,y,z,...legs)=>{
    const p = new Player({x:(x+.5)/SCALE,y:y/SCALE,z:(z+.5)/SCALE})
    for (const [axis,to,floor] of legs) {
      const sign = Math.sign(to-p[axis]*SCALE), keys = new Set([axis==='x' ? sign>0 ? 'KeyD' : 'KeyA' : sign>0 ? 'KeyS' : 'KeyW'])
      for (let i=0; i<900 && (to-p[axis]*SCALE)*sign>1.5; i++) p.step(world,keys,1/60)
      keys.clear()
      for (let i=0; i<30; i++) p.step(world,keys,1/60)
      assert.ok(Math.abs(p[axis]*SCALE-to)<1.2,'blocked at '+[p.x,p.y,p.z].map(v=>Math.round(v*SCALE)))
      assert.equal(Math.round(p.y*SCALE),floor)
    }
  }
  const {spawn} = game.level
  route(spawn.x*SCALE,0,spawn.z*SCALE,['z',300,0],['z',60,0])
  // Ground floor, first ramp, first deck.
  route(527,0,40,['z',182,28],['x',496,28],['z',50,28],['x',527,28],['z',182,56])
  // Under the viaduct, then into the shed between its posts.
  route(200,0,360,['x',230,0])
  route(364,0,378,['z',416,0])
})

test('cars are parked clear of walls and the land ends at the quay and at the slip',()=>{
  for (const car of game.fleet.vehicles) for (const [x,y,z] of [[0,1,0],[1,1,0],[-1,1,0]]) {
    const c = Math.cos(car.yaw), s = Math.sin(car.yaw)
    assert.equal(world.get(Math.floor((car.x+x*c-z*s)*SCALE),y*SCALE,Math.floor((car.z+x*s+z*c)*SCALE)),0,car.type)
  }
  const mid = (SLIP.z+SLIP.end)/2
  for (const [x,z,land] of [[.5,.5,true],[SPAN-.5,SPAN-.5,true],[SPAN+.1,20,false],[20,-.1,false],[SLIP.x+2,mid,false],[SLIP.x-1,mid,true]])
    assert.equal(world.onLand(x,z),land,x+', '+z)
  // The same water keeps rays from the sea out of the journal.
  const ray = (x,z)=>encodeRay({tool:0,eye:[x,1.5,z],dir:[0,0,-1]},sites.mole.contains)
  assert.ok(ray(20,20))
  assert.equal(ray(SLIP.x+2,mid),null)
})

test('a save belongs to the map it was made on',()=>{
  const event = [1,'a',...encodeRay({tool:0,eye:[20,1.5,20],dir:[0,0,-1]},sites.mole.contains)]
  const state = checkpoint(7,3,[event],sites.mole)
  assert.equal(state.map,'mole')
  assert.deepEqual(restore(state,sites.mole).events,[event])
  assert.equal(restore(state),null)
  assert.equal(restore({...state,map:undefined},sites.mole),null)
})
