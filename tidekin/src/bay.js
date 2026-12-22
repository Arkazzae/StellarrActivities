import brains from './brains.json' with {type:'json'}
import { founders, population, distance } from './species.js'
import { spawn, tank } from './sea.js'
export { dna } from './sea.js'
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
// The shared reef of a voice channel. Solo games use the open ocean.
export function bay(seed) {
  const w=tank(seed,'lagoon',31)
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
