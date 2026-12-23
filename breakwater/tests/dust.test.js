import test from 'node:test'
import assert from 'node:assert/strict'
import { createDust, debrisKinds } from '../src/dust.js'
import { M } from '../src/materials.js'
import { stage } from './support.js'

function rig() {
  const {scene,emitters,bursts}=stage(), dust=createDust(scene)
  const sum=(part,list=bursts)=>list.filter(b=>b.name.startsWith(part)).reduce((n,b)=>n+b.n,0)
  return {dust,emitters,bursts,sum,frame:()=>dust.update(1/60)}
}

test('a heavier landing raises more dust, and clean metal sheds less than masonry',()=>{
  const {dust,bursts,sum,frame}=rig(), at=[2,.2,3]
  const puffs=(id,weight)=>{
    bursts.length=0
    dust.burst(at,id,weight,true)
    frame()
    return sum('fallout')+sum('surge')
  }
  assert.equal(puffs(M.Brick,8),0)
  const small=puffs(M.Brick,150), large=puffs(M.Brick,2500), metal=puffs(M.Steel,2500)
  assert.ok(large>2*small && large>1.7*metal && metal>0)
  assert.ok(bursts.every(b=>b.name.endsWith('pale') || !b.name.includes('-')))
})

test('a collapse of hundreds of blocks in one frame merges into a few rolling fronts',()=>{
  const {dust,bursts,emitters,sum,frame}=rig()
  for (let i=0; i<400; i++) dust.burst([10+i%16,1,10+Math.floor(i/40)],M.Brick,900,false)
  frame()
  assert.ok(bursts.length<40,bursts.length+' bursts')
  assert.ok(sum('surge')>20 && sum('pall')>0)
  for (const {name,maxEmitters} of debrisKinds) {
    const own=[...emitters].filter(e=>e.name===name).length
    assert.ok(own>0 && own<=maxEmitters,name)
  }
  // An emitter has one pose per frame, so none may be used twice.
  const seen=new Map()
  for (const {name} of bursts) seen.set(name,(seen.get(name) ?? 0)+1)
  for (const [name,n] of seen) assert.ok(n<=debrisKinds.find(k=>k.name===name).maxEmitters,name)
})

test('an impact in a cave stays below the street',()=>{
  const {dust,bursts,frame}=rig()
  dust.burst([3,-4.25,4],M.Stone,2750,true)
  frame()
  assert.ok(bursts.length>2 && bursts.every(b=>b.at[1]<-4))
})

test('a reset forgets the fronts and the bank of dust that are still building up',()=>{
  const {dust,bursts,emitters,frame}=rig(), before=emitters.size
  for (let i=0; i<50; i++) dust.burst([10+i,1,10],M.Concrete,900,false)
  bursts.length=0
  dust.reset()
  frame()
  assert.equal(bursts.length,0)
  assert.equal(emitters.size,before)
})
