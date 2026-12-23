import { CHUNK } from './atlas.js'
import { crumb,place } from './ecosystem.js'
import { hue } from './families.js'
import { preview,swell } from './stage.js'
import { Pixels } from './pixels.js'

// Everything a free camera can see, from the whole ocean as a cloud of dots
// down to single bodies. Creatures near the camera run on the full physics.
// The rest are records which jump from visit to visit, so glide between them.
const LOOKS=420             // painted bodies kept at once
const FRESH=14              // bodies painted per frame
const SIZE=60
export const BODY=3.4       // pixels per unit from which bodies are drawn
const LIVE=12               // and from which they move their tails
const roleTints={graze:'#8ff0c4',bask:'#e6e76f',hunt:'#ff8982'}
const shades=Array.from({length:24},(_,i)=>'hsl('+i*15+' 78% 70%)')
// Dots from a host only carry the shade of their family.
export const shade=clan=>shades[clan<0 ? -1-clan : Math.floor(hue(clan)/15)]
export const tint=(o,families)=>families && o.design.clan ? shade(o.design.clan) : roleTints[o.design.role]

export class Panorama {
  constructor(stage) {
    this.stage=stage
    this.looks=new Map()
    this.free=[]
    this.crumbs=new Map()
  }
  clear() {
    this.looks.clear()
    this.free=[]
    this.crumbs.clear()
  }
  // A still portrait per body plan, repainted for new ones as old ones leave.
  look(design) {
    // The host has only named the shade of this one so far.
    if(!design.genome.length) return null
    const {stage}=this
    let s=this.looks.get(design)
    if(!s) {
      if(this.painted>=FRESH) return null
      this.painted++
      if(this.looks.size<LOOKS) s={t:stage.texture('look'+this.looks.size,SIZE,SIZE)}
      else {
        let old=null
        for(const [d,l] of this.looks) if(!old || l.used<old[1].used) old=[d,l]
        if(old[1].used===stage.frame) return null
        this.looks.delete(old[0])
        s=old[1]
      }
      const p=s.pixels??=new Pixels(s.t.ctx,SIZE,SIZE),o=preview(design)
      const span=1.5*o.body.radius+.5
      s.span=span
      p.data.fill(0)
      p.organism(o,SIZE/2,SIZE/2,0,SIZE/(2*span),0,false,true)
      if(stage.gpu) stage.gpu.writeTexture(s.t.texture,p.frame.data)
      else p.flush()
      this.looks.set(design,s)
    }
    s.used=stage.frame
    return s
  }
  dot(color) {
    return this.stage.texture('dot'+color,8,8,c=>{
      c.fillStyle='#04162a';c.fillRect(0,0,8,8)
      c.fillStyle=color;c.fillRect(1,1,6,6)
    })
  }
  pellets(w,x,y,wide,high) {
    const out=[],{half,span}=w.atlas,{crumbs}=this
    if(this.w!==w) {this.w=w;crumbs.clear()}
    if(crumbs.size>900) crumbs.clear()
    for(let j=Math.floor((y-high)/CHUNK);j<=Math.floor((y+high)/CHUNK);j++)
      for(let i=Math.floor((x-wide)/CHUNK);i<=Math.floor((x+wide)/CHUNK);i++) {
        const a=i+half,b=j+half,n=b*span+a
        if(a<0 || b<0 || a>=span || b>=span || w.water[n]>4 || w.awake.has(n)) continue
        let list=crumbs.get(n)
        if(!list) {
          list=[]
          for(let k=0;k<24 && list.length<12;k++) {const f=crumb(w,n,k);if(f) list.push(f)}
          crumbs.set(n,list)
        }
        for(let k=0;k<Math.min(list.length,Math.floor(w.larder[n]));k++) out.push(list[k])
      }
    return out
  }
  // `lit` is a family to point out. `chosen` is the followed creature.
  draw(w,cam,{chosen,lit,families,trail,still}={}) {
    const {stage}=this
    stage.resize()
    stage.begin(cam.x,cam.y,cam.zoom)
    this.painted=0
    const zoom=cam.zoom,px=1/zoom,wide=stage.w/2/zoom,high=stage.h/2/zoom
    stage.bed.survey(w.atlas,cam.x,cam.y,2*wide,2*high)
    cam.near=null
    if(zoom>=6) {
      for(const z of w.suns) if(z.r>.3) stage.sun(z,w.time,still)
      for(let j=Math.floor((cam.y-high-5)/CHUNK);j<=Math.floor((cam.y+high+5)/CHUNK);j++)
        for(let i=Math.floor((cam.x-wide-5)/CHUNK);i<=Math.floor((cam.x+wide+5)/CHUNK);i++) {
          const n=(j+w.atlas.half)*w.atlas.span+i+w.atlas.half
          if(!w.awake.has(n) && Math.max(Math.abs(i),Math.abs(j))<=w.atlas.half) for(const z of w.atlas.pools(i,j)) stage.sun(z,w.tide,still)
        }
    }
    if(zoom>=9) {
      for(const f of w.food) if(Math.abs(f.x-cam.x)<wide+1 && Math.abs(f.y-cam.y)<high+1) stage.pellet(f,w.time,still)
      for(const f of this.pellets(w,cam.x,cam.y,wide,high)) stage.pellet(f,0,true)
      for(const e of w.eggs) stage.egg(w,e,still)
    }
    if(trail) for(const [n,p] of trail.entries())
      stage.put(this.dot('#fff3af'),p.x,p.y,3*px,3*px,.15+.6*n/trail.length)
    const bodies=zoom>=BODY,view=[]
    for(const list of [w.sleepers,w.animals]) for(const o of list) {
      const p=place(w,o),far=bodies ? 4 : 1
      if(Math.abs(p.x-cam.x)>wide+far || Math.abs(p.y-cam.y)>high+far) continue
      view.push([o,p])
      if(o.id===chosen) {cam.near=p}
    }
    let live=0
    const dot=Math.max(3,Math.min(5,2+zoom))*px
    for(const [o,{x,y}] of view) {
      const family=lit && o.design.clan===lit
      if(!bodies) {
        const color=o.owner ? o.tint??'#87ffc8' : tint(o,families)
        const s=o.owner ? 2.4*dot : family ? 1.9*dot : dot
        stage.put(this.dot(family ? '#fff6c8' : color),x,y,s,s,lit && !family && !o.owner ? .3 : 1)
        continue
      }
      const r=o.body?.radius??0
      if(o.body && zoom>=LIVE && live<90) {
        if(o.strike) stage.ring('#ff7564',x,y,r+1.1)
        stage.swimmer(o,'animal'+live++,x,y,o.angle,still ? 1 : swell(w,o),w.time,still,((w.tick%7)+1)/7)
        if(family) stage.ring('#ffdb77',x,y,r+.4,.85)
        if(o.owner) stage.ring(o.tint??'#87ffc8',x,y,r+.3)
        continue
      }
      const look=this.look(o.design)
      if(!look) {stage.put(this.dot(tint(o,families)),x,y,1.4,1.4);continue}
      const angle=o.angle??Math.atan2(o.y-o.oy,o.x-o.ox)
      stage.put(look.t,x,y,2*look.span,2*look.span,lit && !family ? .5 : 1,angle)
      if(family) stage.ring('#ffdb77',x,y,look.span*.8,.85)
      if(o.owner) stage.ring(o.tint??'#87ffc8',x,y,look.span*.8)
    }
    if(cam.near && chosen) {
      const r=Math.max(cam.near.body?.radius??1.6,9*px)
      stage.ring('#fffad4',cam.near.x,cam.near.y,r+5*px,1)
    }
    if(zoom>=LIVE && !still) for(const e of w.events) {
      const t=(w.time-e.at)/.55
      if(t>=0) stage.ring(e.kind==='hit'?'#ff8e7c':'#baffde',e.x,e.y,.45+t*1.6,1-t)
    }
    stage.end()
    return view
  }
}
