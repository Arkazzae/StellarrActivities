import test from 'node:test'
import assert from 'node:assert/strict'
import {anatomy,cell} from '../src/body.js'
import {bay,advance,dna,canDivide,divide,library} from '../src/bay.js'
import {tank,spawn,step,DT,POLICY_SIZE} from '../src/sea.js'
import {trial,runTrial,train,TEST_SEED} from '../src/training.js'
import {stream,distance,population,validGenome,newCell,setShare,removeCell,issue} from '../src/species.js'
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

test('the game takes only explicit player bites, with warning and recovery before a second attack',()=>{
  const w=tank(44)
  const a=w.player=spawn(w,library[2],0,0)
  const victim=spawn(w,library[0],3,0)
  victim.script=()=>({})
  for(let i=0;i<25;i++) step(w)
  assert.equal(a.hits,0)
  step(w,{bite:true})
  assert(a.strike)
  assert.equal(a.hits,0)
  for(let i=0;i<10;i++) step(w,{bite:true})
  assert.equal(a.hits,1)
  assert(victim.damage>0)
  assert(a.cooldown>0)
  assert.equal(a.strike,null)
})

test('loss of a targeted motor stops propulsion until it regrows',()=>{
  const w=tank(22)
  const a=w.player=spawn(w,library[2],-3.5,0)
  const victim=spawn(w,library[2],0,0)
  victim.script=()=>({})
  step(w,{bite:true})
  for(let i=0;i<10;i++) step(w)
  assert.equal(a.hits,1)
  assert.equal(victim.body.motor,0)
  assert(victim.body.jaw)
  for(let i=0;i<8/DT;i++) step(w)
  assert(victim.body.motor)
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

test('each swimmer learns independently and the same inputs replay the same bay',()=>{
  function run(){
    const w=bay(452)
    const [a,b]=w.animals.filter(o=>o.design.id==='nibbler')
    assert.notEqual(a.q,b.q)
    assert.deepEqual([...a.q],library[0].brain.q)
    for(let i=0;i<100;i++) advance(w,{angle:i*.02,push:.9,dash:i===23})
    assert(b.learned>0)
    assert.notDeepEqual([...b.q],library[0].brain.q)
    return w.animals.map(o=>[o.id,o.x,o.y,o.energy,o.hits,o.meals,...o.q])
  }
  assert.deepEqual(run(),run())
})

test('division needs DNA, energy and a viable connected design, leaving a playable relative',()=>{
  const w=bay(91)
  const parent=w.player
  assert(!divide(w,library[0]))
  parent.meals=w.goal
  parent.energy=18
  assert(!canDivide(w))
  parent.energy=90
  assert(!divide(w,{...library[0],genome:[...parent.design.genome,newCell(0),newCell(0)]}))
  assert(divide(w,library[0]))
  assert.equal(w.kin.length,2)
  assert.notEqual(w.player.q,parent.q)
  assert.deepEqual(w.player.q,parent.q)
  w.player.energy=0
  advance(w,{})
  assert.equal(w.player,parent)
  assert.equal(dna(parent),0)
  parent.energy=0
  advance(w,{})
  assert.equal(w.over,'lost')
})

test('three generations can settle the reef by swimming to food with normal inputs',()=>{
  const w=bay(31)
  for(let n=0;n<3600 && !w.over;n++){
    const o=w.player
    const f=w.food.toSorted((a,b)=>distance(o,a)-distance(o,b))[0]
    advance(w,f ? {angle:Math.atan2(f.y-o.y,f.x-o.x),push:1}:{})
    if(canDivide(w)) assert(divide(w,o.design))
  }
  assert.equal(w.generation,3)
  assert.equal(w.over,'won')
  assert(!canDivide(w))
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
