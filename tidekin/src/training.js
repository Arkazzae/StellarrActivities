import {stream,founders,habitats,roles,issue} from './species.js'
import {spawn,step,tank,credit,POLICY_SIZE} from './sea.js'

export const TESTS=100
export const TICKS=108
export const TRAIN_SEED=126194
export const TEST_SEED=3653510031

// Independent streams keep the starting challenge identical for the two
// policies even if they consume different numbers of exploration draws.
export function trial(design,seed,q,rate=0,explore=0) {
  const rand=stream(seed)
  const w=tank((seed^0xe057bc8a)>>>0,design.habitat)
  const o=spawn(w,design,-3,0,(rand()-.5)*4.5)
  Object.assign(o,{q,rate,explore})
  w.subject=o
  const side=rand()<.5 ? -1 : 1
  const y=side*(1+rand()*5.7)
  const x=.5+rand()*4
  const r=design.habitat==='kelp' ? 2.25 : 2.7
  w.suns.push({x,y,r})
  w.food.push({x:x-.45,y:y+.2})
  const hunt=design.role==='hunt'
  if(hunt) {
    // A passing, edible swimmer. Its course does not depend on the trainee's decisions.
    const prey=spawn(w,founders[0],x,y,Math.PI*.5*side)
    const heading=rand()*Math.PI*2
    const speed=.2+rand()*.45
    prey.script=()=>({angle:heading,push:speed})
    w.food[0].y=-y
  } else if(rand()<.38) {
    const predator=spawn(w,founders[2],-.6,-y,Math.PI)
    predator.script=()=>({angle:Math.atan2(o.y-predator.y,o.x-predator.x),push:.57,
      bite:Math.hypot(o.x-predator.x,o.y-predator.y)<3.3})
  }
  return w
}
export function success(o) {
  return o.energy>0 && (o.design.role==='hunt' ? o.hits>0 : o.design.role==='bask' ? o.sun>=1 : o.meals>0)
}
export function runTrial(design,seed,q,rate=0,explore=0) {
  const w=trial(design,seed,q,rate,explore)
  for(let i=0;i<TICKS && w.subject.energy>0;i++) step(w)
  credit(w.subject,null,true)
  return success(w.subject)
}

export function* train(design,count=1200,seed=TRAIN_SEED) {
  if(issue(design) || !roles.includes(design.role) || !habitats.includes(design.habitat)) throw Error('Invalid swimmer')
  const q=new Float64Array(POLICY_SIZE)
  const before=Float64Array.from(design.brain?.q??q)
  q.set(before)
  const training=stream(seed),heldOut=stream(TEST_SEED)
  for(let n=0;n<count;n++) {
    const decay=1-n/count
    runTrial(design,Math.floor(training()*4294967296),q,.068+.15*decay,.10+.48*decay)
    yield {n:n+1,total:count+TESTS,q}
  }
  // Score the exact, serializable weights used in play. No learning or
  // exploration during evaluation. Each policy sees all the same seeds.
  for(let i=0;i<q.length;i++) q[i]=Math.round(q[i]*1000)/1000
  let raw=0,trained=0
  for(let i=0;i<TESTS;i++) {
    const key=Math.floor(heldOut()*4294967296)
    raw+=Number(runTrial(design,key,before))
    trained+=Number(runTrial(design,key,q))
    yield {n:count+i+1,total:count+TESTS,q}
  }
  return {q:[...q],episodes:(design.brain?.episodes??0)+count,before:raw,after:trained}
}
