import { DT,spawn,step } from './sea.js'
import { distance } from './species.js'
import { background,child,follow,offspring } from './ecosystem.js'

// What one tick of a wide ocean has in common for a solo game, a voice
// channel and somebody who only watches.
export function flow(w,controls) {
  const present=w.animals
  step(w,controls)
  for(const o of present) if(o.energy<=0) {
    w.deaths++
    // step() leaves one piece of meat. Larger animals feed more mouths.
    for(let n=1;n<Math.min(7,o.body.fullMass/1.6);n++) {
      const a=n*2.4,r=.5*o.body.radius
      w.food.push({x:o.x+r*Math.cos(a),y:o.y+r*Math.sin(a),dead:true})
    }
  }
  // Leaves use a pool up. It fills again while nobody basks in it.
  for(const z of w.suns) {
    let users=0
    for(const o of w.animals) if(o.body.leaf && distance(o,z)<z.r) users++
    z.r=users ? Math.max(0,z.r-.16*DT*users) : Math.min(z.full,z.r+.045*DT)
  }
}
export function settle(w,eyes,rush=1) {
  if(w.tick%6===0) follow(w,eyes)
  for(let i=0;i<rush;i++) background(w)
  if(w.tick%30===0) breed(w)
}
function breed(w) {
  if(w.animals.length>Math.max(40,1.4*w.awake.size)) return
  for(const o of w.animals) {
    if(o===w.player || o.owner || o.energy<88 || w.rng()>.02 || o.body.active.length<o.body.parts.length) continue
    o.energy*=.5
    const design=offspring(w,o)
    const young=spawn(w,design,o.x-Math.cos(o.angle)*o.body.radius,o.y-Math.sin(o.angle)*o.body.radius,o.angle+Math.PI,o.origin)
    Object.assign(young,{energy:o.energy,kin:o.kin,line:o.line,start:w.time,...child(w,o)})
    if(design===o.design) young.q.set(o.q)
    return
  }
}

// Watching an ocean. Up to a certain speed the water around every camera
// runs on the full physics. Beyond that everything is a light record, and an
// hour passes in a minute. Returns the time that did not fit in the budget.
export const SPEEDS=[.25,1,4,16,64,256]
export const NATURAL=4
export const NEAR=44             // a camera with a wider view than this only sees records
export const near=eye=>eye.half<=NEAR ? [{x:eye.x,y:eye.y,wake:eye.half+4}] : []
export function watch(w,ticks,eyes,speed,budget=11) {
  const start=performance.now()
  if(speed>NATURAL) {
    if(w.awake.size) follow(w,[])
    while(ticks>=1) {
      for(let n=0;n<8 && ticks>=1;n++,ticks--) {w.tick++;background(w)}
      w.time=w.tick*DT
      if(performance.now()-start>budget) return 0
    }
    return ticks
  }
  while(ticks>=1) {
    flow(w,new Map())
    settle(w,eyes)
    ticks--
    if(performance.now()-start>budget) return 0
  }
  return ticks
}
