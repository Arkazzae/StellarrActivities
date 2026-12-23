import test from 'node:test'
import assert from 'node:assert/strict'
import { Fire, burnCapacity, fuel } from '../src/fire.js'
import { World, SCALE, sheet } from '../src/world.js'
import { Earth } from '../src/earth.js'
import { M, masonry, paintedMetal, paintedStone, steel } from '../src/materials.js'
import { frame } from '../src/harbour.js'
import { buildDistrict } from '../src/district.js'
import { buildMole } from '../src/mole.js'
import { sites as site } from '../src/sites.js'
import { WEST } from '../src/geography.js'
import { count, loose, ticks } from './support.js'

const midpoint = (x,y,z) => [x,y,z].map(v => (v+0.5)/SCALE)
const target = (x,y,z) => ({point:midpoint(x,y,z),normal:[0,0,1]})
const near = (a,b) => a.every((v,i)=>Math.abs(v-b[i])<1e-9)

test('ignition respects the palette and selects the nearest exposed siding beside a metal trim',()=>{
  const w=new World(64,64), f=new Fire(w)
  for (const id of [M.Steel,M.Iron,M.Tin,M.Roof,M.Stone,M.Concrete,M.Glass,M.Brick,M.Char,...paintedMetal,...paintedStone]) {
    w.set(20,0,20,id)
    assert.equal(f.ignite(target(20,0,20)),false)
    f.reset()
  }
  w.set(20,0,20,M.Steel)
  w.set(21,0,20,M.Plank)
  w.set(16,0,20,M.Red)
  assert.ok(f.ignite(w.ray(midpoint(20,0,25),[0,0,-1])))
  assert.equal(f.size,1)
  const [{x,y,z}]=f.cells
  assert.ok(near([x,y,z],midpoint(21,0,20)))
  f.step(9)
  assert.equal(w.get(20,0,20),M.Steel)
  assert.equal(w.get(16,0,20),M.Red)
  assert.equal(w.get(21,0,20),M.Air)
})

test('the same paint burns on boards, but neither on steel nor on masonry',()=>{
  for (const id of [M.Red,M.White,M.Teal]) for (const [coat,burns] of [[null,true],[steel,false],[masonry,false]]) {
    const w=new World(64,64), f=new Fire(w), g=frame(w,[]).of(coat)
    g.box(20,0,20,16,16,2,id)
    // A crate leans on the wall. It burns down, whatever the wall is made of.
    w.box(24,0,22,8,8,4,M.Wood)
    const painted=()=>w.data.reduce((n,v)=>n+(v===(coat ? coat[id] : id)),0), before=painted()
    assert.equal(before,512)
    assert.ok(f.ignite(target(28,4,25)))
    f.step(25)
    assert.ok(!w.data.includes(M.Wood))
    if (burns) assert.ok(painted()<before/2)
    else assert.equal(painted(),before)
  }
})

test('nothing made of metal can catch fire on either map',()=>{
  // Objects that anybody would call steel, sampled in the finished cities.
  const mill=new World(site.mill.width*SCALE,site.mill.depth*SCALE), mole=new World(site.mole.width*SCALE,site.mole.depth*SCALE)
  buildDistrict(mill)
  buildMole(mole)
  const share=(w,x,y,z,width,h,d)=>{
    let solid=0, fuelled=0
    for (let b=y; b<y+h; b++) for (let c=z; c<z+d; c++) for (let a=x; a<x+width; a++) {
      const id=w.get(a,b,c)
      solid+=id>0; fuelled+=fuel[id]>0
    }
    return [solid,fuelled]
  }
  const at=WEST*SCALE
  for (const [name,w,...box] of [
    ['water tower',mill,at+300,30,218,57,60,57],
    ['steel frame',mole,466,78,392,88,30,88],
    ['tower crane',mole,500,20,496,20,90,20],
    ['gasholder',mole,28,24,484,69,40,69],
    ['locomotive',mole,118,70,296,64,40,24],
  ]) {
    const [solid,fuelled]=share(w,...box)
    assert.ok(solid>300,name+' stands where the test looks')
    assert.ok(fuelled<solid*.02,name+' does not burn: '+fuelled+' of '+solid)
  }
})

test('buried timber cannot catch fire and a demolished wall stops burning at once',()=>{
  const w=new World(64,64), f=new Fire(w)
  w.box(8,0,8,5,5,5,M.Concrete)
  w.set(10,1,10,M.Bark)
  assert.equal(f.ignite(target(10,1,10)),false)
  f.reset()
  w.set(10,1,11,M.Air)
  assert.ok(f.ignite(target(10,1,10)))
  f.step(.5)
  assert.equal(f.size,1)
  w.set(10,1,10,M.Air)
  f.step(.12)
  assert.equal(f.size,0)
})

test('a burnt post gives way under its load and leaves the steel to fall',()=>{
  const w=new World(64,64), f=new Fire(w)
  w.box(30,0,20,1,7,1,M.Wood)
  w.box(27,7,19,7,1,3,M.Steel)
  w.track()
  let removed=0, released=0
  f.onBurn=n=>{ removed+=n }
  w.onFracture=()=>released++
  assert.ok(f.ignite(target(30,0,20)))
  assert.equal(f.ignite(target(30,0,20)),false)
  const run=seconds=>{ for (let i=0; i<seconds*90; i++) { f.step(1/90); w.step(1/90) } }
  run(3)
  assert.equal(w.get(27,7,19),M.Steel)
  assert.equal(released,0)
  assert.ok(w.data.includes(M.Ember),'the post glows before it breaks')
  run(9)
  assert.ok(removed>0 && released>0)
  assert.equal(w.get(27,7,19),M.Air)
  assert.equal(f.size,0)
  assert.ok(!w.data.includes(M.Ember))
})

test('fire climbs a timber wall faster than it creeps down',()=>{
  const w=new World(96,64), f=new Fire(w)
  w.box(20,0,20,40,96,2,M.Plank)
  f.ignite(target(40,40,20))
  f.step(5)
  const rows=f.cells.map(c=>c.b)
  assert.ok(Math.max(...rows)-10>2*(10-Math.min(...rows)),Math.min(...rows)+' to '+Math.max(...rows))
})

test('extinguishing is local, keeps the wood damp for a while and leaves no glow',()=>{
  const w=new World(96,64), f=new Fire(w)
  w.box(8,0,20,48,2,2,M.Plank)
  assert.ok(f.ignite(target(9,0,21)))
  assert.ok(f.ignite(target(53,0,21)))
  f.step(3.5)
  assert.ok(w.data.includes(M.Ember))
  const all=f.size, out=f.extinguish(midpoint(9,0,21),1)
  assert.ok(out>0 && f.size===all-out)
  assert.ok(f.cells.every(c=>c.x>1.5))
  assert.equal(f.ignite(target(9,0,21)),false,'too wet to burn')
  f.extinguish(midpoint(53,0,21),4)
  assert.equal(f.size,0)
  assert.ok(!w.data.includes(M.Ember))
  const left=count(w)
  f.step(3)
  assert.equal(count(w),left)
  f.reset()
  assert.ok(f.ignite(target(11,0,21)))
})

test('spread is bounded and independent of frame rate',()=>{
  function simulate(steps) {
    const w=new World(96,64), f=new Fire(w)
    w.box(10,0,20,48,36,1,M.Red)
    f.ignite(target(34,18,20))
    for (let i=0; i<steps; i++) f.step(8/steps)
    assert.ok(f.size>20 && f.size<=burnCapacity)
    assert.ok(f.cells.every(c=>c.power>=0 && c.power<=1))
    return [f.cells.map(c=>[c.key,c.stage,Math.round(c.age*1000)]),Buffer.from(w.data).toString('base64')]
  }
  const once=simulate(1)
  assert.deepEqual(simulate(720),once)
  assert.deepEqual(simulate(333),once)
})

test('a burning district stays within its budget and spreads the work across steps',()=>{
  const w=new World(512,512), f=new Fire(w)
  for (let z=0; z<512; z+=8) for (let x=0; x<512; x+=8) {
    w.box(x,0,z,4,4,4,M.Plank)
    f.add(x,0,z,M.Plank)
  }
  assert.equal(f.size,burnCapacity)
  const busiest=Math.max(...f.batches.map(b=>b.size))
  assert.ok(busiest<burnCapacity/4,'one step handles '+busiest+' bricks')
  let removed=0
  f.onBurn=n=>{ removed+=n }
  for (let i=0; i<12*90; i++) f.step(1/90)
  assert.ok(removed>burnCapacity*20)
  f.reset()
  assert.equal(f.size+f.bricks.size,0)
  assert.ok(f.batches.every(b=>!b.size))
})

test('a burning floor carries its flames along when it falls',()=>{
  const w=new World(128,128), f=new Fire(w)
  w.box(40,40,40,30,2,30,M.Timber)
  w.box(40,0,40,2,40,2,M.Concrete)
  w.track()
  for (let x=42; x<70; x+=4) for (let z=42; z<70; z+=4) f.add(x,41,z,M.Timber)
  f.step(1)
  const lit=f.size
  w.cut([w.index(40,20,40),w.index(41,20,40),w.index(40,20,41),w.index(41,20,41)])
  ticks(w,6)
  assert.ok(loose(w).length>1000)
  assert.ok(f.carried.length>0 && f.size<lit)
  const y=()=>Math.min(...f.carried.map(c=>c.y))
  f.step(.1)
  const high=y()
  ticks(w,60)
  f.step(.1)
  assert.ok(y()<high-1)
  f.step(20)
  assert.equal(f.carried.length,0)
})

test('underground fixtures can be doused or removed by digging',()=>{
  const w=new World(128,128), f=new Fire(w)
  w.earth=new Earth(w)
  w.box(56,-28,24,12,7,9,M.Air)
  w.set(57,-27,28,M.Wood)
  w.set(62,-27,28,M.Teal)
  const own=new Fire(w)
  assert.ok(own.ignite(target(57,-27,28)))
  assert.ok(own.ignite(target(62,-27,28)))
  assert.equal(own.extinguish(midpoint(57,-27,28),.08),1)
  w.set(62,-27,28,M.Air)
  own.step(.12)
  assert.equal(own.size,0)
  assert.ok(fuel[M.Teal]>0 && f.size===0)
})

test('the torch either cuts or ignites every painted surface that is not masonry',()=>{
  const stone=new Set(paintedStone)
  for(const [name,id] of Object.entries(M)) {
    if(!/^(Red|White|Cream|Teal|Blue)/.test(name) || stone.has(id)) continue
    assert.notEqual(sheet.has(id),fuel[id]>0,name)
  }
})
