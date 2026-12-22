import test from 'node:test'
import assert from 'node:assert/strict'
import {anatomy,cell} from '../src/body.js'
import {library} from '../src/bay.js'
import {tank,spawn,step,point,DT,POLICY_SIZE} from '../src/sea.js'
import {trial,runTrial,train,TEST_SEED} from '../src/training.js'
import {stream,population,validGenome,newCell,setShare,removeCell,issue} from '../src/species.js'
import {checkLibrary,SHELVES} from '../src/store.js'
import {copy} from '../src/language.js'

test('every spawn deck contains 16 natives, 3 variants and one viable wild swimmer',()=>{
  for(let seed=0;seed<200;seed++){
    const deck=population(stream(seed),library)
    assert.deepEqual(['native','variant','wild'].map(type=>deck.filter(o=>o.origin===type).length),[16,3,1])
    for(const {design,origin} of deck) {
      assert.equal(issue(design),'')
      if(origin==='variant') {
        const original=library.find(d=>d.id===design.id)
        assert.notDeepEqual(design.genome,original.genome)
        assert.equal(design.brain,original.brain)
      }
    }
  }
})

test('gene sliders preserve the 100 percent budget and children reattach when a cell is removed',()=>{
  const g=[cell([100],1),newCell(0),newCell(1),newCell(2)]
  const rand=stream(313)
  for(let i=0;i<1000;i++) {
    setShare(g[1].genes,Math.floor(rand()*10),Math.floor(rand()*101))
    assert(validGenome(g))
  }
  removeCell(g,1)
  assert.deepEqual(g.map(c=>c.parent),[-1,0,1])
  removeCell(g,0)
  assert.equal(g.length,3)
  assert(validGenome(g))
  assert(!validGenome([...g,...Array(6).fill(newCell(0))]))
  assert.equal(issue({role:'graze',genome:[cell([100],1)]}),'needMotor')
  assert.equal(issue({role:'hunt',genome:library[0].genome}),'needJaw')
  assert.equal(issue({role:'bask',genome:library[0].genome}),'needLeaf')
})

test('a jaw bites on contact without a button, with a short wind-up and recovery',()=>{
  const w=tank(44)
  const a=w.player=spawn(w,library[2],0,0)
  const victim=spawn(w,library[0],6,0)
  victim.script=()=>({})
  for(let i=0;i<25;i++) step(w)
  assert(!a.strike && !a.cooldown,'nothing within reach')
  victim.x=a.x-3
  for(let i=0;i<10;i++) step(w)
  assert(!a.strike,'the jaw is at the other end')
  victim.x=a.x+3
  step(w)
  assert(a.strike)
  assert.equal(a.hits,0)
  for(let i=0;i<10;i++) step(w)
  assert.equal(a.hits,1)
  assert(victim.damage>0)
  assert(a.cooldown>0)
  assert.equal(a.strike,null)
})

// The next bite takes this cell off, so the outcome depends on the body alone.
const strip=(w,o,index)=>{
  o.body.parts[index].hp=.01
  const a=w.player=spawn(w,library[2],0,0)
  const cell=point(o,o.body.parts[index])
  const away=Math.atan2(cell.y-o.y,cell.x-o.x)
  Object.assign(a,{angle:away+Math.PI,x:cell.x+2.4*Math.cos(away),y:cell.y+2.4*Math.sin(away)})
  for(let i=0;i<16 && o.body.parts[index].hp;i++) step(w)
  w.animals=w.animals.filter(q=>q!==a)
  w.player=null
  assert.equal(o.body.parts[index].hp,0)
}
test('only a body that is mostly leaf regrows its cells, an animal dies without a vital one',()=>{
  const still=(w,design)=>{const o=spawn(w,design,0,0);o.script=()=>({});return o}
  let w=tank(22)
  const plant=still(w,library[1])
  assert(plant.body.plant)
  strip(w,plant,1)
  assert.equal(plant.body.motor,0)
  for(let i=0;i<8/DT;i++) step(w)
  assert(plant.body.motor && plant.body.parts[1].hp)

  w=tank(22)
  const animal=still(w,library[2])
  assert(!animal.body.plant)
  strip(w,animal,1)
  assert(!w.animals.includes(animal),'no motor left')
  assert(w.food.some(f=>f.dead))

  // A spare cell can go, but it is gone for good.
  w=tank(22)
  const spare=still(w,{...library[2],genome:[...library[2].genome,cell([0,0,0,0,0,0,0,100],.6,0,1.5)]})
  strip(w,spare,2)
  for(let i=0;i<9/DT;i++) {spare.energy=80;step(w)}
  assert(w.animals.includes(spare))
  assert.equal(spare.body.active.length,2)
})

test('spikes hurt and throw back whatever touches them, but not their own species',()=>{
  const thorny={...library[0],genome:[cell([30,0,20,0,0,50],1)]}
  const w=tank(5),o=w.player=spawn(w,thorny,0,0)
  const other=spawn(w,library[0],1.7,0)
  other.script=()=>({})
  step(w)
  assert(other.damage>8)
  assert.equal(o.damage,0)
  const hurt=other.damage
  for(let i=0;i<12;i++) step(w)
  assert(other.x>3)
  assert.equal(other.damage,hurt,'one touch counts once')
  const q=tank(5),a=spawn(q,thorny,0,0),b=spawn(q,thorny,1.5,0)
  a.script=b.script=()=>({})
  for(let i=0;i<30;i++) step(q)
  assert.equal(a.damage+b.damage,0)
})

test('a player grows by eating, up to 30 percent',()=>{
  const w=tank(9),o=w.player=spawn(w,library[0],0,0),radius=o.body.radius
  const wild=spawn(w,library[0],8,0)
  wild.script=()=>({})
  wild.meals=20
  for(let i=0;i<8;i++) {w.food.push({x:o.x,y:o.y});for(let k=0;k<9;k++) step(w)}
  assert.equal(o.meals,8)
  assert(Math.abs(o.body.radius/radius-1.15)<.02)
  assert(o.stats.upkeep>wild.stats.upkeep)
  assert.equal(wild.body.radius,radius)
  o.meals=500
  step(w)
  assert(Math.abs(o.body.radius/radius-1.3)<.02)
})

test('training is deterministic, evaluation freezes the weights, and scoring uses other trials',()=>{
  const a=train(library[0],25),b=train(library[0],25)
  let result
  do {result=a.next();assert.deepEqual(result,b.next())}while(!result.done)
  assert.equal(result.value.episodes,2025)
  const q=Object.freeze(result.value.q)
  const testSeeds=stream(TEST_SEED)
  let hits=0
  for(let i=0;i<100;i++) hits+=runTrial(library[0],Math.floor(testSeeds()*4294967296),q)
  assert.equal(hits,result.value.after)
  const w=trial(library[0],88,q)
  step(w)
  assert.equal(w.subject.learned,0)
})

for(const d of library) test(d.id+' beats the untrained policy on fresh seeds',()=>{
  const rand=stream(20261220)
  let before=0,after=0
  for(let i=0;i<125;i++){
    const seed=Math.floor(rand()*4294967296)
    before+=runTrial(d,seed,new Float64Array(POLICY_SIZE))
    after+=runTrial(d,seed,d.brain.q)
  }
  assert(after>before,d.id+' '+before+' to '+after)
  assert.equal(d.brain.episodes,2000)
})

test('private catalogs fit the SDK limit and reject corrupt genomes and policy weights',()=>{
  const data={version:1,species:Array.from({length:SHELVES},(_,i)=>({...structuredClone(library[i%3]),
    id:'custom-'+i,name:'Łowca '+i}))}
  assert.deepEqual(checkLibrary(data),data.species)
  assert(Buffer.byteLength(JSON.stringify(data))<65536)
  const item=data.species[0]
  item.genome[0].parent=0
  assert.throws(()=>checkLibrary(data))
  item.genome[0].parent=-1
  item.brain.q[2]=NaN
  assert.throws(()=>checkLibrary(data))
})

test('both language packs cover every trait and action',()=>{
  for(const [key,pair] of Object.entries(copy)) {
    assert.equal(pair.length,2)
    assert(pair.every(s=>s.trim().length),key)
  }
  for(const d of library) assert(copy[d.id] && copy[d.role] && copy[d.habitat])
  assert.equal(anatomy(library[0].genome).parts.length,1)
})
