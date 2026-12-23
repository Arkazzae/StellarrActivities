import test from 'node:test'
import assert from 'node:assert/strict'
import {Atlas,CHUNK,RADIUS,biomes} from '../src/atlas.js'
import {adventure,advance,canDivide,canLay,divide,nest,purse,waters} from '../src/adventure.js'
import {FULL,eggOf,laps,orbit,warm} from '../src/egg.js'
import {at,background,follow,tally} from '../src/ecosystem.js'
import {library,dna} from '../src/bay.js'
import {DT,clear,spawn} from '../src/sea.js'
import {attach,cost,grow} from '../src/points.js'
import {distance} from '../src/species.js'

const HALF=RADIUS/CHUNK
const chunks=visit=>{
  for(let y=-HALF;y<HALF;y++) for(let x=-HALF;x<HALF;x++) if(Math.hypot(x+.5,y+.5)*CHUNK<RADIUS-5) visit(x,y)
}
// Shift the swimmer as if it had travelled there.
function travel(w,x,y) {
  Object.assign(w.player,{x,y,energy:90,protectedUntil:Infinity})
  follow(w,[w.player])
}

// Lay an egg and skip the laps around it.
function brood(w) {
  assert(nest(w))
  eggOf(w).turn=FULL
}

test('a seed always grows the same ocean, with all five waters open to a swimmer',()=>{
  const a=new Atlas(2026),b=new Atlas(2026),other=new Atlas(2027)
  let different=0
  const found=new Set()
  chunks((x,y)=>{
    assert.deepEqual(a.rocks(x,y),b.rocks(x,y))
    assert.deepEqual(a.pools(x,y),b.pools(x,y))
    found.add(a.chunk(x,y).biome)
    if(a.chunk(x,y).biome!==other.chunk(x,y).biome) different++
  })
  assert.equal(found.size,biomes.length)
  assert(different>1000)
  assert.equal(a.biome(0,0),0)
  assert(!a.solid(0,0,20))
  // Flood the open water on a 2-unit grid, for a body of radius 1.
  const n=RADIUS,solid=new Uint8Array(n*n)
  chunks((x,y)=>{
    for(const r of a.rocks(x,y)) for(let j=-4;j<=4;j++) for(let i=-4;i<=4;i++) {
      const u=Math.round((r.x+RADIUS)/2)+i,v=Math.round((r.y+RADIUS)/2)+j
      if(u>=0 && v>=0 && u<n && v<n && Math.hypot(2*u-RADIUS-r.x,2*v-RADIUS-r.y)<r.r+1) solid[v*n+u]=1
    }
  })
  let open=0,reached=0
  for(let j=0;j<n;j++) for(let i=0;i<n;i++) {
    if(!i || !j || i===n-1 || j===n-1 || Math.hypot(2*i-RADIUS,2*j-RADIUS)>RADIUS-3) solid[j*n+i]=1
    open+=!solid[j*n+i]
  }
  const queue=[n/2*n+n/2],waters=new Set()
  solid[queue[0]]=1
  while(queue.length) {
    const c=queue.pop()
    reached++
    if(reached%97===0) waters.add(a.biome(2*(c%n)-RADIUS,2*Math.floor(c/n)-RADIUS))
    for(const d of [1,-1,n,-n]) if(!solid[c+d]) {solid[c+d]=1;queue.push(c+d)}
  }
  assert(reached/open>.97,'reachable '+reached/open)
  assert.equal(waters.size,biomes.length)
})

test('the ocean lives without the player: roles last, records stay consistent',()=>{
  const w=adventure(31)
  const start=tally(w),before=new Map(w.sleepers.map(r=>[r.id,[r.x,r.y]]))
  assert(start.all>4500)
  for(let i=0;i<4/DT*60;i++) background(w)
  const now=tally(w)
  for(const role of ['graze','bask','hunt']) assert(now[role]>.3*start[role],role+' '+now[role])
  assert(now.all>.5*start.all && now.all<7100)
  assert(w.births>1000 && w.deaths>1000)
  let moved=0
  for(const [n,r] of w.sleepers.entries()) {
    assert.equal(r.n,n)
    assert.equal(r.i,at(w,r.x,r.y))
    assert(w.life[r.i].includes(r))
    if(before.has(r.id) && Math.hypot(r.x-before.get(r.id)[0],r.y-before.get(r.id)[1])>5) moved++
  }
  assert.equal(w.life.reduce((s,l)=>s+(l?.length??0),0),w.sleepers.length)
  assert(moved>300)
  assert.equal(new Set([...w.sleepers,...w.animals].map(o=>o.id)).size,now.all)
})

test('swimmers fall asleep and wake as the same individuals',()=>{
  const w=adventure(7)
  for(let i=0;i<90;i++) advance(w,{angle:0,push:.2})
  // Chunks between the waking and the sleeping distance keep their state.
  const marked=w.animals.filter(o=>o!==w.player && Math.hypot(o.x,o.y)<30)
  assert(marked.length>5)
  for(const o of marked) o.q[3]=.123
  const total=tally(w).all
  travel(w,300,0)
  assert(marked.every(o=>!w.animals.includes(o)))
  assert.equal(tally(w).all,total)
  for(const o of marked) {
    const r=w.sleepers.find(r=>r.id===o.id)
    assert.equal(r.design,o.design)
    assert.equal(r.energy,o.energy)
    assert.equal(r.x,o.x)
  }
  travel(w,0,0)
  for(const o of marked) {
    const back=w.animals.find(a=>a.id===o.id)
    assert(back,'missing '+o.id)
    if(o.learned) assert(Math.abs(back.q[3]-.123)<1e-6)
  }
  assert(w.animals.length<70)
})

test('the same inputs replay the same ocean, near and far',()=>{
  const run=()=>{
    const w=adventure(452)
    for(let i=0;i<240;i++) advance(w,{angle:i*.01,push:.9,dash:i===40})
    return [w.animals.map(o=>[o.id,o.x,o.y,o.energy,...o.q]),w.sleepers.map(r=>[r.id,r.x,r.y,r.energy]),w.food.length]
  }
  assert.deepEqual(run(),run())
})

test('rocks stop swimmers and hide what is behind them',()=>{
  const w=adventure(31),o=w.player
  const rock={x:o.x+6,y:o.y,r:2.5}
  w.animals=[o]
  assert(clear({...w,rocks:[]},o,{x:14,y:0}))
  assert(!clear({...w,rocks:[rock]},o,{x:14,y:0}))
  assert(clear({...w,rocks:[rock]},o,{x:0,y:9}))
  for(let i=0;i<60;i++) {
    w.rocks=[rock]
    w.tick-=w.tick%6===5
    advance(w,{angle:0,push:1})
    assert(distance(o,rock)>rock.r+.6)
  }
})

test('dividing charges for the body, keeps the change and refuses debt',()=>{
  const w=adventure(91),parent=w.player
  const better={...parent.design,genome:[grow(parent.design.genome[0],2,1)]}
  assert(!nest(w))
  parent.meals=w.goal+1
  parent.energy=18
  assert(!canLay(w))
  parent.energy=90
  assert(!divide(w,better),'no egg yet')
  brood(w)
  let dear={...better,genome:attach(better.genome,3,0,1)}
  assert(cost(parent.design,dear)>purse(w))
  assert(!divide(w,dear))
  assert.equal(w.generation,1)
  assert(divide(w,better))
  assert.equal(purse(w),9-cost(parent.design,better))
  assert.equal(dna(w.player),0)
  assert(!canLay(w) && !canDivide(w),'savings do not skip a generation')
  assert(!w.eggs.length)
  assert.equal(w.generation,2)
  assert(w.settled.has(0))
  // The parent and two siblings with the new body hold the first colony.
  assert.equal(w.animals.filter(o=>o.kin && o!==w.player).length,3)
  w.player.meals=w.goal
  brood(w)
  dear={...better,genome:attach(better.genome,3,0,1)}
  assert(divide(w,dear))
  assert.equal(w.founded,null)
})

test('death hands over a relative anywhere in the ocean, and only an empty line ends the run',()=>{
  const w=adventure(12)
  w.player.meals=w.goal
  brood(w)
  assert(divide(w,w.player.design))
  travel(w,260,120)
  const home=w.sleepers.filter(r=>r.kin)
  assert(home.length>0)
  const lost=w.player
  lost.protectedUntil=0
  lost.energy=0
  advance(w,{})
  assert(!w.over)
  assert.notEqual(w.player.id,lost.id)
  assert(home.some(r=>r.id===w.player.id))
  assert(w.animals.includes(w.player))
  assert.equal(dna(w.player),0)
  assert(Math.hypot(w.player.x,w.player.y)<80)
  for(const list of [w.animals,w.sleepers]) for(const o of list) if(o!==w.player) o.kin=false
  w.player.energy=0
  advance(w,{})
  assert.equal(w.over,'lost')
})

test('a colony in every water settles the ocean, which then stays open',()=>{
  const w=adventure(5)
  for(const site of w.atlas.sites.toSorted((a,b)=>Math.hypot(a.x,a.y)-Math.hypot(b.x,b.y))) {
    if(w.settled.has(w.atlas.biome(site.x,site.y)) || w.settled.size===5) continue
    travel(w,site.x,site.y)
    w.player.meals=w.goal
    const water=waters(w)
    w.rocks=[]
    brood(w)
    assert(divide(w,w.player.design))
    assert.equal(w.founded.biome,water)
  }
  assert.equal(w.settled.size,5)
  assert.equal(w.won,w.time)
  assert(!w.over)
  const tick=w.tick
  advance(w,{})
  assert.equal(w.tick,tick+1)
})

test('leaves drain a pool, and it fills up again',()=>{
  const w=adventure(31,library[1]),pool=w.suns.reduce((a,b)=>distance(a,w.player)<distance(b,w.player) ? a : b)
  w.animals=[w.player]
  Object.assign(w.player,{x:pool.x,y:pool.y})
  for(let i=0;i<150;i++) {w.animals=w.animals.filter(o=>o===w.player);advance(w,{push:0})}
  assert(w.player.sun>3)
  const low=pool.r
  assert(low<pool.full-.5)
  Object.assign(w.player,{x:pool.x+pool.full+6,y:pool.y})
  for(let i=0;i<150;i++) {w.animals=w.animals.filter(o=>o===w.player);advance(w,{push:0})}
  assert(pool.r>low)
})

// The mother alone with her egg, steering around it.
function circle(w,seconds,direction=1) {
  const e=eggOf(w),r=1.6+w.player.body.radius
  for(let i=0;i<seconds/DT && eggOf(w);i++) {
    const o=w.player,a=Math.atan2(o.y-e.y,o.x-e.x)+direction*.55
    w.animals=w.animals.filter(q=>q===o || q.guest)
    o.energy=90
    advance(w,{angle:Math.atan2(e.y+r*Math.sin(a)-o.y,e.x+r*Math.cos(a)-o.x),push:1})
  }
}
test('an egg takes three laps, turning back unwinds them, waiting does nothing',()=>{
  const w=adventure(31)
  w.player.meals=w.goal
  assert(canLay(w) && nest(w) && !nest(w))
  const e=eggOf(w)
  assert(distance(e,w.player)<orbit(w.player))
  for(let i=0;i<90;i++) {w.animals=[w.player];advance(w,{push:0})}
  assert(laps(e)<.1)
  circle(w,5)
  const gained=laps(e)
  assert(gained>.8,'laps '+gained)
  circle(w,2,-1)
  assert(laps(e)<gained)
  assert(!canDivide(w))
  const start=w.time
  circle(w,24)
  assert(warm(e) && canDivide(w))
  assert(w.time-start>10.4)
  Object.assign(w.player,{x:e.x+9,y:e.y})
  for(let i=0;i<30;i++) {w.animals=[w.player];advance(w,{push:0})}
  assert(canDivide(w),'a warm egg stays warm')
  assert(divide(w,w.player.design))
  assert(Math.hypot(w.player.x-e.x,w.player.y-e.y)<.01)
  assert(w.player.body.radius<w.animals[0].body.radius,'the young are smaller than a grown mother')
})

test('hunters come for a rich egg, and losing it costs half of the harvest',()=>{
  const w=adventure(31)
  w.player.meals=40
  assert(nest(w))
  const e=eggOf(w)
  const hunter=spawn(w,library[2],e.x-14,e.y)
  hunter.guest=true
  for(let i=0;i<20/DT && eggOf(w);i++) {
    w.animals=w.animals.filter(o=>o===w.player || o===hunter)
    Object.assign(w.player,{x:e.x+10,y:e.y,energy:90,protectedUntil:Infinity})
    hunter.energy=90
    w.rocks=[]
    advance(w,{push:0})
  }
  assert.equal(hunter.hits,3)
  assert.equal(eggOf(w),undefined)
  assert.equal(dna(w.player),20)
  // Swimming off gives it up as well.
  assert(nest(w))
  travel(w,200,0)
  advance(w,{})
  assert.equal(w.eggs.length,0)
  assert.equal(dna(w.player),10)
})

test('an animal that lost a cell does not grow it back by falling asleep',()=>{
  const w=adventure(7),o=w.animals.find(o=>o!==w.player && !o.body.plant && Math.hypot(o.x,o.y)<30)
  const design={...library[2],genome:attach(library[2].genome,7,0,1.5)}
  const maimed=spawn(w,design,o.x,o.y)
  maimed.body.parts[2].hp=0
  const id=maimed.id
  travel(w,300,0)
  travel(w,0,0)
  const back=w.animals.find(o=>o.id===id)
  assert.equal(back.body.active.length,2)
  assert.equal(back.body.parts.length,3)
})
