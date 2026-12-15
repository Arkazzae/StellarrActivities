import test from 'node:test'
import assert from 'node:assert/strict'
import { frame } from '../src/harbour.js'
import { shipyard } from '../src/shipyard.js'
import { M } from '../src/materials.js'
import { Player } from '../src/player.js'
import { HEIGHT, SCALE, World } from '../src/world.js'

// Only the northern half of the city is needed for these routes.
const world = new World(1152,576)
const lights = []
const {landmarks,cables} = shipyard(frame(world, lights), world)

test('the docklands stay within their lots and every cell is supported', () => {
  assert.equal(landmarks.length,4)
  assert.ok(lights.length<=4)
  for(const [a,b] of cables) for(const end of [a,b]) assert.ok(world.get(...end))
  const {data,marks,plane,width} = world
  const queue=[]
  function add(i) {
    if(data[i] && !marks[i]) {
      marks[i]=1
      queue.push(i)
    }
  }
  for(let i=0;i<plane;i++) add(i)
  let count=0
  while(queue.length) {
    const i=queue.pop()
    count++
    if(i%width) add(i-1)
    if(i%width<width-1) add(i+1)
    if(i%plane>=width) add(i-width)
    if(i%plane<plane-width) add(i+width)
    add(i-plane)
    add(i+plane)
  }
  assert.ok(count>=400000 && count<=560000)
  for(let y=0;y<HEIGHT;y++) for(let z=0;z<world.depth;z++) {
    const row=world.index(0,y,z)
    for(let x=0;x<width;x++) {
      if(!data[row+x]) continue
      if(!marks[row+x]) assert.fail('unsupported voxel at '+[x,y,z])
      if(x<768 || (x>=908 && x<=976) || (z>=172 && z<=236) || (z>=450 && z<=514))
        assert.fail('outside dock lots at '+[x,y,z])
    }
  }
  marks.fill(0)
})

function player(x,z) {
  return new Player({x:x/SCALE,z:z/SCALE})
}

function walk(p,axis,end,height) {
  const sign=Math.sign(end-p[axis]*SCALE)
  const key=axis==='x'?(sign>0?'KeyD':'KeyA'):(sign>0?'KeyS':'KeyW')
  const move=new Set([key]), idle=new Set()
  for(let i=0;i<300 && (end-p[axis]*SCALE)*sign>1.6;i++) p.step(world,move,1/90)
  for(let i=0;i<38;i++) p.step(world,idle,1/90)
  assert.ok(Math.abs(end-p[axis]*SCALE)<2,'blocked at '+[p.x*SCALE,p.y*SCALE,p.z*SCALE])
  assert.equal(p.y*SCALE,height)
}

test('the gangway leads into the wheelhouse without jumping',()=>{
  const p=player(880,393)
  walk(p,'z',324.5,34)
  walk(p,'x',831,34)
  walk(p,'z',348,34)
})

test('the aft hatch connects the boarding stair, sleeping quarters and galley',()=>{
  const p=player(880,393)
  walk(p,'z',324.5,34)
  walk(p,'x',851,34)
  walk(p,'z',279,34)
  walk(p,'x',843,34)
  walk(p,'z',272.5,34)
  walk(p,'x',831,34)
  walk(p,'z',363,16)
  walk(p,'z',272.5,34)
})

test('each dock office has a street entrance, a clear work aisle and its own roof equipment',()=>{
  for(const [x,dx,h,z,id] of [[832,6,26,16,M.TealDark],[897,25,62,15,M.Red],
    [1050,14,34,10,M.Roof],[1126,28,38,18,M.Tin]]) {
    walk(player(x-10,518),'z',550,0)
    assert.equal(world.get(x-dx,h,569-z),id)
  }
})

test('the assembly gallery and fish market loft have functioning stairs',()=>{
  walk(player(872,92),'z',40,28)
  walk(player(1112,97),'z',48,26)
})

test('all three raised fish deliveries cross the loading sill in both directions',()=>{
  for(const x of [1110,1068,1026]) {
    const p=player(x,3)
    walk(p,'z',11,2)
    walk(p,'z',32,0)
    walk(p,'z',11,2)
    walk(p,'z',3,0)
  }
})

test('the west stair and loading gallery reach all upper container entrances',()=>{
  for(const x of [1046.5,1098,1148]) {
    const p=player(981,427)
    walk(p,'x',1026,20)
    if(x>1100) walk(p,'x',1080,20)
    walk(p,'x',x,20)
    walk(p,'z',411,20)
    walk(p,'x',x-11,21)
  }
})

test('the pendant faces north and releases only the suspended container',()=>{
  const p=player(1044.5,277)
  const button=[1044,11,287]
  assert.equal(world.get(...button),M.Tail)
  const ray=button.map((v,i)=>(v+.5)/SCALE-p.eye[i])
  assert.equal(world.ray(p.eye,ray,2)?.id,M.Tail)
  const cut=[]
  for(const x of [1016,1017]) for(const z of [314,315]) {
    assert.equal(world.get(x,80,z),M.Iron)
    world.set(x,80,z,M.Air)
    cut.push(world.index(x,80,z))
  }
  world.release(cut,[0,-1,0])
  for(let i=0;i<90;i++) world.fractureStep(1/90)
  // The spreader and container cross several fracture cells. None of the
  // resulting pieces may originate on the jib or in the adjacent stacks.
  assert.ok(world.clusters.length>0)
  for(const body of world.clusters) {
    assert.ok(body.x*SCALE>=994 && body.x*SCALE<1038)
    assert.ok(body.z*SCALE>=304 && body.z*SCALE<325)
    assert.ok(body.y*SCALE>=26 && body.y*SCALE<80)
  }
  assert.equal(world.get(1016,46,314),M.Air)
  assert.equal(world.get(1016,81,314),M.Iron)
  assert.equal(world.get(1016,97,314),M.Iron)
})
