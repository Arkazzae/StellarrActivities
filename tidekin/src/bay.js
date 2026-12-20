import brains from './brains.json' with {type:'json'}
import { founders, population, distance, issue } from './species.js'
import { spawn, step, tank } from './sea.js'
import { TAU } from './body.js'

export const library=founders.map(d=>({...d,brain:brains[d.id]}))

export function randomPoint(w,margin=3) {
  const a=w.rng()*TAU,d=(w.radius-margin)*Math.sqrt(w.rng())
  return {x:d*Math.cos(a),y:d*Math.sin(a)}
}

export function scatter(w) {
  const {x,y}=randomPoint(w,4)
  for(let n=0;n<4;n++) {
    const angle=n*2.4,r=1.5*w.rng()
    w.food.push({x:x+r*Math.cos(angle),y:y+r*Math.sin(angle)})
  }
}
export function bay(seed,design=library[0]) {
  const w=tank(seed,design?.habitat??'lagoon',31)
  if(design) {
    w.player=spawn(w,design,0,0,0,'kin')
    w.generation=1
    w.goal=8
    w.kin=[w.player]
  }
  const deck=population(w.rng,library)
  for(const {design:d,origin} of deck) {
    let spot
    // Keep an open spawning lane. Give predators separate territories.
    for(let i=0;i<100;i++) {
      spot=randomPoint(w)
      if(Math.hypot(spot.x,spot.y)<(d.role==='hunt' ? 13 : 6)) continue
      if(!w.animals.some(o=>distance(o,spot)<(d.role==='hunt' && o.design.role==='hunt' ? 12 : 4))) break
    }
    const o=spawn(w,d,spot.x,spot.y,w.rng()*TAU,origin)
    for(let i=0;i<o.q.length;i++) if(o.q[i]) o.q[i]+=(w.rng()-.5)*.05
  }
  w.suns.push({x:7,y:-2,r:3})
  for(let n=0;n<8;n++) w.suns.push({...randomPoint(w,5),r:3+w.rng()*1.5})
  for(let i=0;i<18;i++) scatter(w)
  for(let i=0;i<5;i++) w.food.push({x:2.8+1.25*i,y:-.39*i})
  return w
}
export function dna(o) {
  return o.meals+3*o.hits+Math.floor(o.sun)
}
export function canDivide(w) {
  return !w.over && w.generation<3 && dna(w.player)>=w.goal && w.player.energy>=25
}
export function divide(w,design) {
  if(!canDivide(w) || issue(design) || design.genome.length>w.player.design.genome.length+1) return false
  const p=w.player
  p.energy*=.5
  p.previous=null
  const child=spawn(w,design,p.x+Math.cos(p.angle)*p.body.radius,p.y+Math.sin(p.angle)*p.body.radius,p.angle,'kin')
  child.energy=Math.min(100,p.energy+32)
  child.start=w.time
  child.protectedUntil=w.time+2
  if(p.design.role===design.role) child.q.set(p.q)
  w.player=child
  w.kin.push(child)
  w.generation++
  w.goal+=4
  return true
}
export function advance(w,control) {
  if(w.over) return
  step(w,control)
  if(w.tick%30===0 && w.food.length<80) scatter(w)
  if(w.player.energy<=0) {
    const survivor=w.kin.findLast(o=>o.energy>0)
    if(!survivor) {w.over='lost';return}
    w.player=survivor
    w.player.previous=null
    survivor.protectedUntil=w.time+2
    w.player.meals=w.player.hits=w.player.sun=0
    w.recovered=w.time
  }
  if(w.generation>=3 && dna(w.player)>=w.goal) w.over='won'
}
