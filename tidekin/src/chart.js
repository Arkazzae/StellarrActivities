import { $ } from './ui.js'
import { t } from './language.js'
import { CHUNK,biomes,hash } from './atlas.js'
import { at,corner,tally } from './ecosystem.js'

// The map draws what the lineage has explored. Relatives always report
// their position, also from waters the player has never seen. In a voice
// channel the same goes for the other players.
const CELL=4
const UNIT=CHUNK/CELL
export const tints=['#2a8ea0','#3a9a63','#3f7fd0','#c0605a','#5a5fc4']
const floor=[['#1a6a80','#1f7688'],['#1a6650','#22755a'],['#22529a','#295caa'],['#5b3348','#693c50'],['#1b2258','#212a68']]
const rock=['#7fb6a8','#8fbf80','#9ab9da','#c98a6c','#7b8bd0']
const dots={graze:'#a5e8c9',bask:'#d8ea7e',hunt:'#ff8982'}

export class Chart {
  constructor() {
    this.base=document.createElement('canvas')
    this.ctx=this.base.getContext('2d')
    this.mini=$('minimap').getContext('2d')
    this.big=$('atlas').getContext('2d')
  }
  reset(w) {
    this.w=w
    this.atlas=w.atlas
    this.side=w.atlas.span*CELL
    this.drawn=new Uint8Array(w.atlas.span**2)
    this.base.width=this.base.height=this.side
  }
  // Rocks take a moment to look up, so a few chunks at a time are enough.
  explore(limit=6) {
    const {w}=this,{half,span}=w.atlas,cx=Math.floor(w.player.x/CHUNK)+half,cy=Math.floor(w.player.y/CHUNK)+half
    for(let y=Math.max(0,cy-3);y<=Math.min(span-1,cy+3);y++) for(let x=Math.max(0,cx-3);x<=Math.min(span-1,cx+3);x++) {
      const i=y*span+x
      if(w.seen[i] && !this.drawn[i] && limit-->0) this.plot(i)
    }
  }
  plot(i) {
    this.drawn[i]=1
    const {atlas}=this.w,{cx,cy}=corner(this.w,i)
    const left=(cx+atlas.half)*CELL,top=(cy+atlas.half)*CELL
    const rocks=atlas.around(cx*CHUNK,cy*CHUNK,(cx+1)*CHUNK,(cy+1)*CHUNK)
    for(let b=0;b<CELL;b++) for(let a=0;a<CELL;a++) {
      const x=cx*CHUNK+(a+.5)*UNIT,y=cy*CHUNK+(b+.5)*UNIT
      if(Math.hypot(x,y)>atlas.radius) continue
      const biome=atlas.biome(x,y)
      this.ctx.fillStyle=rocks.some(r=>Math.hypot(r.x-x,r.y-y)<r.r+.4) ? rock[biome] : floor[biome][hash(atlas.seed,left+a,top+b)&1]
      this.ctx.fillRect(left+a,top+b,1,1)
    }
  }
  // The closest stretch of every water without a colony.
  leads() {
    const {w}=this,o=w.player,best=[]
    if(!w.settled) return best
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
    c.drawImage(this.base,Math.round(half-(o.x+w.radius)),Math.round(half-(o.y+w.radius)),this.side*UNIT,this.side*UNIT)
    c.fillStyle='#ffdc7370'
    for(const z of w.suns) {
      c.beginPath();c.arc(half+z.x-o.x,half+z.y-o.y,z.r,0,Math.PI*2);c.fill()
    }
    // Better eyes pick out other swimmers from further away.
    const sight=6+1.6*o.stats.sight
    for(const a of w.animals) {
      if(a===o || a.owner || (!a.kin && Math.hypot(a.x-o.x,a.y-o.y)>sight)) continue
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
    // Teammates out of range wait on the rim.
    for(const a of this.crew()) {
      const x=a.x-o.x,y=a.y-o.y,k=Math.min(1,50/(Math.hypot(x,y)||1))
      const px=Math.round(half+x*k),py=Math.round(half+y*k)
      c.fillStyle='#061a30';c.fillRect(px-4,py-4,8,8)
      c.fillStyle=a.sheltered ? '#8099ac' : a.tint;c.fillRect(px-3,py-3,6,6)
    }
    c.fillStyle='#061a30';c.fillRect(half-4,half-4,8,8)
    c.fillStyle='#fff9d6';c.fillRect(half-3,half-3,6,6)
    c.fillStyle='#f0a330';c.fillRect(half-1,half-1,2,2)
  }
  crew() {return this.w.roster ? [...this.w.roster.values()].filter(a=>a!==this.w.player && a.owner!==this.w.player.owner) : []}
  open() {
    for(const i of this.w.land) if(this.w.seen[i] && !this.drawn[i]) this.plot(i)
    this.legend()
    this.draw(0,true)
    $('chart').showModal()
  }
  legend() {
    const {w}=this,home=[0,0,0,0,0]
    $('living').hidden=$('census').hidden=!w.settled
    for(const list of [w.sleepers,w.animals]) for(const o of list) if(o.kin) {
      const i=at(w,o.x,o.y)
      if(w.water[i]<5) home[w.water[i]]++
    }
    $('waters').replaceChildren(...biomes.map((key,i)=>{
      const row=document.createElement('li'),swatch=document.createElement('span'),name=document.createElement('b'),state=document.createElement('span')
      const settled=!!w.settled?.has(i)
      row.classList.toggle('settled',settled)
      swatch.className='swatch'
      swatch.style.background=tints[i]
      name.textContent=t(key)
      state.textContent=!w.settled ? '' : settled ? home[i]+' '+t('relatives') : t('unsettled')
      row.append(swatch,name,state)
      return row
    }))
    $('mapHint').textContent=t(w.settled ? 'mapHint' : 'teamMapHint')
    if(!w.settled) return
    const sum=tally(w)
    for(const role of ['graze','bask','hunt']) $('count-'+role).textContent=sum[role].toLocaleString(document.documentElement.lang)
  }
  // Redrawn while the map is open: the dots are the actual swimmers.
  draw(time,still) {
    const {w,big:c}=this,size=640,k=size/(2*w.radius),o=w.player
    c.imageSmoothingEnabled=false
    c.clearRect(0,0,size,size)
    c.fillStyle='#0a2440'
    c.beginPath();c.arc(size/2,size/2,size/2,0,Math.PI*2);c.fill()
    c.drawImage(this.base,0,0,size,size)
    const spot=(a,s,color)=>{
      c.fillStyle=color
      c.fillRect(Math.round((a.x+w.radius)*k-s/2),Math.round((a.y+w.radius)*k-s/2),s,s)
    }
    const kin=[]
    for(const list of [w.sleepers,w.animals]) for(const a of list) {
      if(a===o || a.owner) continue
      if(a.kin) kin.push(a)
      else if(w.seen[a.i>=0 && !a.body ? a.i : at(w,a.x,a.y)]) spot(a,2,dots[a.design.role])
    }
    for(const a of kin) {spot(a,7,'#062035');spot(a,5,'#87ffc8')}
    // Where the closest unsettled waters are, without giving away their shape.
    for(const lead of this.leads()) {
      const x=Math.round((lead.x+w.radius)*k),y=Math.round((lead.y+w.radius)*k)
      c.fillStyle='#061a30';c.fillRect(x-9,y-9,18,18)
      c.fillStyle=tints[lead.biome];c.fillRect(x-7,y-7,14,14)
      c.fillStyle='#061a30';c.fillRect(x-3,y-3,6,6)
    }
    for(const a of this.crew()) {spot(a,13,'#061a30');spot(a,9,a.sheltered ? '#8099ac' : a.tint)}
    const beat=still ? 0 : 2*Math.abs(Math.sin(time*3))
    spot(o,15+Math.round(beat),'#061a30');spot(o,11,'#fff9d6');spot(o,5,'#f0a330')
  }
}
