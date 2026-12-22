import { $ } from './ui.js'
import { t } from './language.js'
import { CHUNK,RADIUS,SPAN,biomes,hash } from './atlas.js'
import { at,corner,tally } from './ecosystem.js'

// The map draws what the lineage has explored. Relatives always report
// their position, also from waters the player has never seen.
const CELL=4
const SIDE=SPAN*CELL
const UNIT=CHUNK/CELL
export const tints=['#2a8ea0','#3a9a63','#3f7fd0','#c0605a','#5a5fc4']
const floor=[['#1a6a80','#1f7688'],['#1a6650','#22755a'],['#22529a','#295caa'],['#5b3348','#693c50'],['#1b2258','#212a68']]
const rock=['#7fb6a8','#8fbf80','#9ab9da','#c98a6c','#7b8bd0']
const dots={graze:'#a5e8c9',bask:'#d8ea7e',hunt:'#ff8982'}

export class Chart {
  constructor() {
    this.base=document.createElement('canvas')
    this.base.width=this.base.height=SIDE
    this.ctx=this.base.getContext('2d')
    this.mini=$('minimap').getContext('2d')
    this.big=$('atlas').getContext('2d')
  }
  reset(w) {
    this.w=w
    this.drawn=new Uint8Array(SPAN*SPAN)
    this.ctx.clearRect(0,0,SIDE,SIDE)
  }
  explore() {
    const {w}=this
    for(const i of w.awake) if(w.seen[i] && !this.drawn[i]) this.plot(i)
  }
  plot(i) {
    this.drawn[i]=1
    const {atlas}=this.w,{cx,cy}=corner(i)
    const left=(cx+SPAN/2)*CELL,top=(cy+SPAN/2)*CELL
    const rocks=atlas.around(cx*CHUNK,cy*CHUNK,(cx+1)*CHUNK,(cy+1)*CHUNK)
    for(let b=0;b<CELL;b++) for(let a=0;a<CELL;a++) {
      const x=cx*CHUNK+(a+.5)*UNIT,y=cy*CHUNK+(b+.5)*UNIT
      if(Math.hypot(x,y)>RADIUS) continue
      const biome=atlas.biome(x,y)
      this.ctx.fillStyle=rocks.some(r=>Math.hypot(r.x-x,r.y-y)<r.r+.4) ? rock[biome] : floor[biome][hash(atlas.seed,left+a,top+b)&1]
      this.ctx.fillRect(left+a,top+b,1,1)
    }
  }
  // The closest stretch of every water without a colony.
  leads() {
    const {w}=this,o=w.player,best=[]
    for(const s of w.atlas.sites) {
      if(w.settled.has(s.biome)) continue
      const d=Math.hypot(s.x-o.x,s.y-o.y)
      if(!best[s.biome] || d<best[s.biome].d) best[s.biome]={...s,d}
    }
    return best.filter(Boolean).sort((a,b)=>a.d-b.d)
  }
  corner(stage) {
    const {w,mini:c}=this,o=w.player,half=58
    this.explore()
    c.imageSmoothingEnabled=false
    c.fillStyle='#081f38'
    c.fillRect(0,0,116,116)
    c.drawImage(this.base,Math.round(half-(o.x+RADIUS)),Math.round(half-(o.y+RADIUS)),SIDE*UNIT,SIDE*UNIT)
    c.fillStyle='#ffdc7370'
    for(const z of w.suns) {
      c.beginPath();c.arc(half+z.x-o.x,half+z.y-o.y,z.r,0,Math.PI*2);c.fill()
    }
    // Better eyes pick out other swimmers from further away.
    const sight=6+1.6*o.stats.sight
    for(const a of w.animals) {
      if(a===o || (!a.kin && Math.hypot(a.x-o.x,a.y-o.y)>sight)) continue
      const threat=a.design.role==='hunt' && !a.kin,s=threat ? 4 : 3
      c.fillStyle=a.kin ? '#87ffc8' : threat ? dots.hunt : '#dfeef2'
      c.fillRect(Math.round(half+a.x-o.x-s/2),Math.round(half+a.y-o.y-s/2),s,s)
    }
    c.strokeStyle='#c9fff33d'
    c.strokeRect(half-stage.w/2/stage.zoom,half-stage.h/2/stage.zoom,stage.w/stage.zoom,stage.h/stage.zoom)
    for(const {x,y,d,biome} of this.leads()) {
      if(d<46) continue
      const px=Math.round(half+(x-o.x)/d*50),py=Math.round(half+(y-o.y)/d*50)
      c.fillStyle='#061a30';c.fillRect(px-5,py-5,10,10)
      c.fillStyle=tints[biome];c.fillRect(px-3,py-3,6,6)
    }
    c.fillStyle='#061a30';c.fillRect(half-4,half-4,8,8)
    c.fillStyle='#fff9d6';c.fillRect(half-3,half-3,6,6)
    c.fillStyle='#f0a330';c.fillRect(half-1,half-1,2,2)
  }
  open() {
    for(const i of this.w.land) if(this.w.seen[i] && !this.drawn[i]) this.plot(i)
    this.legend()
    this.draw(0,true)
    $('chart').showModal()
  }
  legend() {
    const {w}=this,home=[0,0,0,0,0]
    for(const list of [w.sleepers,w.animals]) for(const o of list) if(o.kin) {
      const i=at(o.x,o.y)
      if(w.water[i]<5) home[w.water[i]]++
    }
    $('waters').replaceChildren(...biomes.map((key,i)=>{
      const row=document.createElement('li'),swatch=document.createElement('span'),name=document.createElement('b'),state=document.createElement('span')
      const settled=w.settled.has(i)
      row.classList.toggle('settled',settled)
      swatch.className='swatch'
      swatch.style.background=tints[i]
      name.textContent=t(key)
      state.textContent=settled ? home[i]+' '+t('relatives') : t('unsettled')
      row.append(swatch,name,state)
      return row
    }))
    const sum=tally(w)
    for(const role of ['graze','bask','hunt']) $('count-'+role).textContent=sum[role].toLocaleString(document.documentElement.lang)
  }
  // Redrawn while the map is open: the dots are the actual swimmers.
  draw(time,still) {
    const {w,big:c}=this,size=640,k=size/(2*RADIUS),o=w.player
    c.imageSmoothingEnabled=false
    c.clearRect(0,0,size,size)
    c.fillStyle='#0a2440'
    c.beginPath();c.arc(size/2,size/2,size/2,0,Math.PI*2);c.fill()
    c.drawImage(this.base,0,0,size,size)
    const spot=(a,s,color)=>{
      c.fillStyle=color
      c.fillRect(Math.round((a.x+RADIUS)*k-s/2),Math.round((a.y+RADIUS)*k-s/2),s,s)
    }
    const kin=[]
    for(const list of [w.sleepers,w.animals]) for(const a of list) {
      if(a===o) continue
      if(a.kin) kin.push(a)
      else if(w.seen[a.i>=0 && !a.body ? a.i : at(a.x,a.y)]) spot(a,2,dots[a.design.role])
    }
    for(const a of kin) {spot(a,7,'#062035');spot(a,5,'#87ffc8')}
    // Where the closest unsettled waters are, without giving away their shape.
    for(const lead of this.leads()) {
      const x=Math.round((lead.x+RADIUS)*k),y=Math.round((lead.y+RADIUS)*k)
      c.fillStyle='#061a30';c.fillRect(x-9,y-9,18,18)
      c.fillStyle=tints[lead.biome];c.fillRect(x-7,y-7,14,14)
      c.fillStyle='#061a30';c.fillRect(x-3,y-3,6,6)
    }
    const beat=still ? 0 : 2*Math.abs(Math.sin(time*3))
    spot(o,15+Math.round(beat),'#061a30');spot(o,11,'#fff9d6');spot(o,5,'#f0a330')
  }
}
