import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/game.js'
import { M } from '../src/materials.js'
import { Player } from '../src/player.js'
import { SCALE } from '../src/world.js'
import { inCity, shore, WATERFRONT } from '../src/geography.js'
import { encodeRay, checkpoint, decodeEvent, restore } from '../src/codec.js'
import { paving } from '../src/undercroft.js'
import { loose } from './support.js'

const game=new Game(new Proxy({}, {get:()=>()=>{}}),()=>{},assert.fail)
const {world}=game
const {earth}=world
test.beforeEach(()=>game.reset())

test('an excavation crosses street level, soil and rock. The permanent floor stops further digging',()=>{
  const base=earth.open.size, tiles=earth.tiles.size
  const p=game.player=new Player({x:101.75,z:112.25,yaw:0,pitch:-1.47})
  const depth=()=>world.ray(p.eye,[0,-1,0],2.65)
  const ids=new Set()
  for(let n=0;n<10;n++) {
    const hit=depth()
    assert.ok(hit)
    ids.add(hit.id)
    if(hit.id===M.Bedrock) break
    assert.ok(game.strike(hit,2)>0)
    for(let i=0;i<80;i++) game.tick(1/90)
    assert.ok(p.grounded && p.y<0)
  }
  for(const id of [M.Concrete,M.Loam,M.Gravel,M.Shale,M.Bedrock]) assert.ok(ids.has(id))
  assert.equal(p.y,-7.875)
  assert.equal(game.strike(depth(),2),0)
  assert.ok(earth.open.size>base)
  assert.equal(world.get(814,-1,898),M.Air)
  const shaft=paving(world,2)
  game.surface()
  assert.ok(game.player.y>=0)
  assert.equal(world.get(814,-1,898),M.Air)
  game.reset()
  assert.equal(earth.open.size,base)
  assert.equal(earth.tiles.size,tiles)
  assert.ok(shaft.vertexCount>paving(world,2).vertexCount)
  assert.equal(world.get(814,-1,898),M.Concrete)
  assert.equal(world.get(814,-60,898),M.Shale)
})

test('the shore apron protects the open world edges without adding material under water',()=>{
  for(const z of [1,31,67,85,110,142]) {
    const start=shore(z)
    assert.ok(inCity(start,z))
    for(const y of [-1,-16,-40,-64]) {
      assert.equal(world.get(start*SCALE-1,y,z*SCALE),0)
      assert.ok(world.get(start*SCALE,y,z*SCALE))
      world.set(start*SCALE,y,z*SCALE,0)
      assert.ok(world.get(start*SCALE,y,z*SCALE))
    }
  }
  assert.equal(world.ray([WATERFRONT+1,2,70],[0,-1,0],12),null)
})

test('undermining a ground-level support drops it into the excavation',()=>{
  const x=814,z=898
  world.box(x,0,z,2,15,2,M.Brick)
  const cut=world.ray([x/SCALE-.41,1,z/SCALE],[0,-1,0],2)
  assert.equal(cut.id,M.Concrete)
  world.hit(cut,2)
  // The strike clips the lower courses. The rest falls into the pit.
  world.step(1/45)
  assert.equal(world.get(x,13,z),0)
  assert.ok(loose(world).filter(([,id])=>id===M.Brick).length>=20)
  for(let i=0;i<300;i++) world.step(1/90)
  assert.equal(world.busy,false)
  const tile=earth.tiles.get(earth.key(x,z))
  assert.ok(tile.includes(M.Brick) || world.clusters.some(b=>b.y<0 && b.nodes.some(n=>n.ids.includes(M.Brick))))
})

test('signed elevations and high X bits round-trip together, old aboveground saves still load',()=>{
  const actions=[[201,-6.25,99],[76.5,-2.85,56],[224,23,20]].map((eye,i)=>
    [i+1,'host',...encodeRay({eye,tool:2,dir:[0,0,1]})])
  const state=checkpoint(1,3,actions)
  const events=restore(state).events
  assert.deepEqual(events,actions)
  assert.deepEqual(decodeEvent(events[0]).eye,[201,-6.25,99])
  const single=checkpoint(1,3,[actions[2]])
  assert.deepEqual(restore({...single,format:4}).events,[actions[2]])
  assert.equal(encodeRay({eye:[201,-8.01,99],tool:2,dir:[0,0,1]}),null)
})

function walk(p,x,z) {
  const keys=new Set(['KeyW'])
  for(let i=0;i<3600;i++) {
    if(Math.hypot(p.x-x,p.z-z)<.1) return
    p.yaw=Math.atan2(x-p.x,p.z-z)
    p.step(world,keys,1/90)
  }
  assert.fail('blocked at '+[p.x,p.y,p.z]+' heading to '+[x,z])
}

test('a pedestrian crosses both sewer entrances, the central gallery and the cave without jumping',()=>{
  const p=new Player({x:76.5,z:36.5,yaw:Math.PI})
  walk(p,76.5,77.75)
  assert.ok(p.y< -4)
  walk(p,120.5,77.75)
  walk(p,120.5,26.5)
  walk(p,120.5,111.25)
  walk(p,120.5,77.75)
  walk(p,192.125,77.75)
  walk(p,192.125,87.5)
  assert.equal(p.y,0)
  walk(p,192.125,77.75)
  walk(p,41,77.75)
  assert.ok(p.y< -4)
  for(const [x,z] of [[39,77.75],[34.5,71],[36,62],[36,58],[39.5,50],[39.5,48],[21,48]]) walk(p,x,z)
  assert.equal(p.y,0)
})
