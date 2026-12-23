import test from 'node:test'
import assert from 'node:assert/strict'
import { World, SIZE, DEPTH, HEIGHT, SCALE } from '../src/world.js'
import { Player } from '../src/player.js'
import { M } from '../src/materials.js'
import { count, loose } from './support.js'

const walk = (world,person,buttons,frames=60) => {
  const keys = new Set(buttons)
  for (let i = 0; i < frames; i++) person.step(world,keys,1/60)
}

test('clipped writes and dirty faces across X, Z and Y chunk boundaries', () => {
  const world = new World()
  assert.equal(world.dirty.size,60*36*(HEIGHT/32))
  world.dirty.clear()
  world.set(31,31,31,M.Teal)
  assert.deepEqual(world.dirty,new Set([0,1,60,2160]))
  world.box(-1,-1,-1,3,3,3,M.Brick)
  assert.equal(world.get(0,0,0),M.Brick)
  assert.equal(world.get(1,1,1),M.Brick)
  assert.equal(world.get(2,1,1),0)
  world.set(SIZE,0,0,M.Glow)
  world.set(0,0,DEPTH,M.Glow)
  assert.equal(world.get(0,0,1),M.Brick)
  assert.equal(world.get(0,1,0),M.Brick)
  assert.equal(world.data.length,SIZE*DEPTH*HEIGHT)
})

test('DDA returns first surface and correct normal, including clipped and axis-parallel rays', () => {
  const world = new World()
  world.box(8,0,8,8,16,8,M.Wood)
  world.box(8,0,0,8,16,3,M.Brick)
  assert.deepEqual(world.ray([1.5,1,5],[0,0,-1],3),
    { id:M.Wood, point:[1.5,1,2], normal:[0,0,1], distance:3 })
  assert.equal(world.ray([1.5,1,5],[0,0,-1],2.999),null)
  assert.equal(world.ray([2.5,1,5],[0,0,-1],10),null)
  assert.equal(world.ray([1.5,17,1.5],[0,-3,0],17).distance,15)
  assert.deepEqual(world.ray([-1,1,1.5],[1,0,0],4).normal,[-1,0,0])
  assert.equal(world.ray([1.5,1,1.5],[1,0,0],1).distance,0)
  assert.equal(world.ray([1.5,1,1.5],[0,0,0],1),null)
})

test('different cutting footprints, brittle windows and hard support materials', () => {
  const world = new World()
  const carve = (material,tool) => {
    world.box(0,0,5,50,45,1,material)
    return world.hit(world.ray([3,3,4],[0,0,-1],5),tool)
  }
  const broad = carve(M.Wood,2)
  const small = carve(M.Wood,1)
  const normal = carve(M.Wood,0)
  assert.ok(broad > normal && normal > small)
  assert.ok(carve(M.Iron,0) < normal)
  assert.ok(carve(M.Glass,0) > normal)
  assert.equal(world.clusters.length,0)
  assert.ok(world.particles.length > 0 && world.particles.length <= 480)
  world.step(4)
  assert.equal(world.particles.length,0)
})

test('a borer follows the sightline for four metres and opens a walkable passage',()=>{
  const world=new World(96,96), p=new Player({x:6,z:10})
  world.box(12,0,20,72,32,44,M.Concrete)
  const hit=world.ray(p.eye,p.dir,4.5)
  assert.equal(hit.distance,2)
  assert.ok(world.hit(hit,6,p.dir)>6000)
  assert.equal(world.ray(p.eye,p.dir,10).distance,6)
  assert.equal(world.get(57,9,47),M.Concrete)
  assert.equal(world.particles.length,48)
  walk(world,p,['KeyW'],74)
  assert.ok(p.z<5.6)
  const diagonal = new World(96,96), dir=[.6,0,-.8]
  diagonal.box(0,0,0,96,32,64,M.Concrete)
  const start=diagonal.ray([3,1.65,10],dir,4.5)
  diagonal.hit(start,6,dir)
  assert.equal(diagonal.get(48,9,44),M.Air)
  assert.equal(diagonal.get(36,9,44),M.Concrete)
})

test('crusher takes a broad bite, laser leaves one narrow kerf and fixed material survives',()=>{
  const wall=tool=>{
    const world=new World(64,64)
    world.box(1,0,20,62,48,1,M.Iron)
    const hit=world.ray([4,3,5],[0,0,-1])
    return world.hit(hit,tool,[0,0,-1])
  }
  assert.equal(wall(8),1)
  assert.ok(wall(5)>wall(2)*1.8)
  assert.ok(wall(9)>wall(5))
  const world=new World(64,64)
  for (const slot of [5,6,8,9]) assert.equal(world.hit({id:M.Bedrock},slot),0)
})

test('severing the second support releases the bridge, which falls and stays destructible', () => {
  const world = new World()
  world.box(40,0,40,1,24,1,M.Iron)
  world.box(70,0,40,1,24,1,M.Iron)
  world.box(40,24,40,31,2,3,M.Red)
  world.track()
  const clip = x => world.hit(world.ray([(x+0.5)/SCALE,1.5,6],[0,0,-1],3),1)
  clip(40)
  assert.equal(world.clusters.length,0)
  assert.equal(world.get(40,24,40),M.Red)
  clip(70)
  world.step(1/45)
  assert.equal(world.get(40,24,40),0)
  const red=cells=>cells.filter(([,id])=>id===M.Red).length
  assert.equal(red(loose(world)),186)
  const [section]=world.clusters, y=section.y
  world.step(.2)
  assert.ok(section.y<y)
  let heard=0
  world.onImpact=(point,id,n)=>{ heard+=n }
  world.step(4)
  assert.ok(heard>0)
  assert.equal(world.busy,false)
  // Whether it stays in pieces or turns to rubble, most of the deck is still
  // there and can be shot again.
  const rubble=count(world,id=>id===M.Red)
  assert.ok(rubble+red(loose(world))>80)
  let hit
  for (let x=35; !hit && x<=75; x++) for (let z=35; !hit && z<=55; z++) {
    const from=[(x+.5)/SCALE,6,(z+.5)/SCALE], down=[0,-1,0]
    const piece=world.debrisRay(from,down,6), row=world.ray(from,down,6)
    if (piece?.id===M.Red) hit=()=>world.strike(piece,0,down)
    else if (row?.id===M.Red) hit=()=>world.hit(row,0,down)
  }
  assert.ok(hit())
})

test('player cannot tunnel through a wall, but can walk through a breach', () => {
  const world = new World()
  const p = new Player({x:4,z:6})
  world.box(0,0,27,64,40,3,M.Brick)
  walk(world,p,['KeyW','ShiftLeft'])
  assert.ok(p.z > 3.75 && p.z < 4.1)
  assert.ok(p.grounded)
  const hit = world.ray([4,1,p.z],p.dir,3)
  world.hit(hit,2)
  walk(world,p,['KeyW'],36)
  assert.ok(p.z < 2.5)
  assert.equal(p.y,0)
})

test('jump clears a low obstacle, one input gives one jump, stairs auto-step and crouching fits under a beam', () => {
  const world = new World()
  const p = new Player({x:3,z:8})
  world.box(0,0,51,60,5,2,M.Brick)
  walk(world,p,['Space','KeyW'],20)
  assert.ok(p.y > 0.9 && !p.grounded)
  walk(world,p,['Space','KeyW'],40)
  assert.ok(p.z < 5 && p.grounded)
  world.box(0,0,20,60,3,8,M.Tin)
  walk(world,p,['KeyW'],15)
  assert.equal(p.y,3/SCALE)
  const q = new Player({x:5,z:14})
  world.box(0,10,89,80,2,12,M.Tin)
  walk(world,q,['KeyW'],36)
  assert.ok(q.z > 12.62)
  walk(world,q,['KeyC','KeyW'],30)
  assert.ok(q.z < 12.62)
  walk(world,q,[],15)
  assert.ok(q.crouched)
  walk(world,q,['KeyW'],50)
  assert.equal(q.crouched,false)
})

test('the initial mesh skips untouched sky but later debris can occupy an empty region',()=>{
  const w=new World(96,96)
  w.box(5,0,5,4,8,4,M.Bark)
  w.track()
  const trunk=w.chunk(6,7,6), sky=w.chunk(72,73,71)
  assert.ok(w.built.has(trunk))
  assert.ok(!w.built.has(sky) && !w.edits.has(sky))
  w.set(72,73,71,M.Spruce)
  assert.ok(w.edits.has(sky))
  w.restore()
  assert.equal(w.get(72,73,71),M.Air)
  assert.ok(w.built.has(trunk) && !w.built.has(sky))
})
