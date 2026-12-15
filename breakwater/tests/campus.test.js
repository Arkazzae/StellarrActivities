import test from 'node:test'
import assert from 'node:assert/strict'
import { World } from '../src/world.js'
import { M } from '../src/materials.js'
import { frame } from '../src/harbour.js'
import { campus } from '../src/campus.js'
import { Player } from '../src/player.js'

class CampusWorld extends World {
  box(x,y,z,w,h,d,id) {
    assert.ok(x>=613 && z>=576 && y>=0 && this.inside(x+w-1,y+h-1,z+d-1))
    assert.ok(x+w<=908 || x>=977)
    assert.ok(z>=655 && (z+d<=866 || z>=931))
    super.box(x,y,z,w,h,d,id)
  }
}
const world=new CampusWorld(1152,1152), lights=[]
const {landmarks,cables}=campus(frame(world,lights),world)

test('four landmarks, anchored cables and limited light channels',()=>{
  assert.equal(landmarks.length,4)
  assert.ok(lights.length<=5)
  for(const [a,b] of cables) assert.ok(world.get(...a) && world.get(...b))
})

test('all solids including nets and signs are supported by the ground',()=>{
  const {data,width,plane}=world, seen=new Set(), queue=[]
  let count=0
  const visit=i=>{
    if(data[i] && !seen.has(i)) { seen.add(i); queue.push(i) }
  }
  for(let z=655;z<1152;z++) for(let x=613;x<1152;x++) visit(z*width+x)
  while(queue.length) {
    const i=queue.pop()
    visit(i-1); visit(i+1); visit(i-width); visit(i+width); visit(i-plane); visit(i+plane)
  }
  const floating=[]
  for(let y=0;y<120;y++) for(let z=655;z<1152;z++) {
    let i=y*plane+z*width+613
    for(let x=613;x<1152;x++,i++) if(data[i]) {
      count++
      if(!seen.has(i) && floating.length<12) floating.push([x,y,z])
    }
  }
  assert.equal(count,seen.size,JSON.stringify(floating))
  assert.ok(count>=500000 && count<=680000,String(count))
})

function walk(x,z,y,yaw,distance) {
  const p=new Player({x:x/8,y:y/8,z:z/8,yaw})
  const keys=new Set(['KeyW'])
  for(let i=0;i<320 && Math.hypot(p.x*8-x,p.z*8-z)<distance;i++) p.step(world,keys,1/60)
  assert.ok(Math.hypot(p.x*8-x,p.z*8-z)>=distance,'blocked at '+[p.x*8,p.y*8,p.z*8])
  return p.y*8
}

test('walk through the store and clinic, climb each flight and the bleachers',()=>{
  assert.equal(walk(755,945,0,Math.PI,166),0)
  assert.equal(walk(1062,950,0,Math.PI,91),1)
  for(const y of [1,27]) assert.equal(walk(1010,1071,y,Math.PI/2,50),y+26)
  assert.equal(walk(1063,830,0,0,116),1)
  assert.equal(walk(1077,707,1,Math.PI/2,48),27)
  assert.equal(walk(726,714,1,0,43),23)
})

test('the ticket booth and rear clinic door both lead to standing-height interiors',()=>{
  assert.equal(walk(890,805,0,0,22),1)
  assert.equal(walk(1088,1105,0,0,49),1)
})

test('both side streets and the shop yard expose destructible details to direct picking',()=>{
  for(const [x,y,z,dir,material] of [
    [906,11,788,[-1,0,0],M.Blue],    // Ticket price board
    [1141,11,761,[-1,0,0],M.Yellow], // Ladder rail
    [890,10,1044,[-1,0,0],M.Teal],   // Lumber strap
    [1046,9,962,[0,0,1],M.Teal],     // Clinic opening times
  ]) {
    const hit=world.ray([(x+.5)/8,(y+.5)/8,(z+.5)/8],dir,2)
    assert.equal(hit?.id,material,'visible surface at '+[x,y,z])
    assert.ok(hit.distance>0)
  }
})

test('scoreboard switch and independently retractable legs',()=>{
  assert.equal(world.ray([803.5/8,11.5/8,863/8],[0,0,-1],2).id,M.Tail)
  const cut=[]
  for(const x0 of [731,783]) for(let x=x0;x<x0+3;x++) for(let y=20;y<=23;y++) for(let z=848;z<=850;z++) {
    assert.equal(world.get(x,y,z),M.Iron)
    world.set(x,y,z,M.Air)
    cut.push(world.index(x,y,z))
  }
  world.release(cut,[0,-1,0])
  for(let i=0;i<90;i++) world.fractureStep(1/90)
  assert.equal(world.get(758,44,849),M.Air)
  assert.ok(world.clusters.length)
})

test('cutting the four casters frees only the selected trolley',()=>{
  const cut=[]
  for(const x of [664,670]) for(const z of [950,951,958,959]) {
    assert.equal(world.get(x,0,z),M.Rubber)
    world.set(x,0,z,M.Air)
    cut.push(world.index(x,0,z))
  }
  assert.equal(world.get(667,9,949),M.Blue)
  world.release(cut,[0,-1,0])
  for(let i=0;i<30;i++) world.fractureStep(1/90)
  assert.equal(world.get(667,9,949),M.Air)
  assert.equal(world.get(677,9,949),M.Blue)
  assert.equal(world.get(667,22,949),M.Glass)
})
