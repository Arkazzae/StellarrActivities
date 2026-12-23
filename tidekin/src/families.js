import { hash } from './atlas.js'
import { pips,prices } from './points.js'

// The family tree of an ocean. A family is everyone whose body still
// resembles its founder's. Offspring that drifted too far, or took up another
// way of life, found a family of their own.
const APART=9
const ROWS=240              // samples kept in the history
const NEWS=60
const heads=['Ta','Mo','Lu','Ri','Ve','So','Ka','Ny','Bi','Or','El','Ju','Ze','Ha','Po','Im']
const middles=['ri','lo','va','mi','tu','ne','sa','ko','du','ba']
const tails=['n','ra','lis','do','mi','ro','va','x','ne','lu']

const profiles=new WeakMap()
export function profile(design) {
  let p=profiles.get(design)
  if(p) return p
  const tissue=prices.map(()=>0)
  for(const cell of design.genome) for(const [i,n] of pips(cell).entries()) tissue[i]+=n
  p={tissue,cells:design.genome.length,size:tissue.reduce((a,b)=>a+b)}
  profiles.set(design,p)
  return p
}
export function apart(a,b) {
  const p=profile(a),q=profile(b)
  return p.tissue.reduce((n,x,i)=>n+Math.abs(x-q.tissue[i]),2*Math.abs(p.cells-q.cells))
}
export const hue=id=>(id*137.508+20)%360

function christen(w,id) {
  let n=hash(w.seed,id,77)
  for(let k=0;;k++,n=hash(n,k,5)) {
    const name=heads[n%16]+middles[(n>>>5)%10]+tails[(n>>>11)%10]
    if(!w.names.has(name)) {w.names.add(name);return name}
    // Every short name is taken in a very old ocean.
    if(k>40) return name+' '+id
  }
}
export function chronicle(w) {
  w.clans=new Map()
  w.names=new Set()
  w.clan=0
  w.news=[]
  w.log={step:5,next:0,rows:[]}
  w.record=1
}
export function found(w,design,parent) {
  const id=++w.clan
  const from=w.clans.get(parent?.clan)
  w.clans.set(id,{id,name:christen(w,id),design,parent:from?.id??0,role:design.role,born:w.tide,count:0,peak:0})
  design.clan=id
  return design
}
export function descend(w,parent,child) {
  const clan=w.clans.get(parent.clan)
  if(!clan || clan.role!==child.role || apart(clan.design,child)>=APART) return found(w,child,parent)
  child.clan=clan.id
  return child
}
export function report(w,kind,clan,n=0) {
  w.news.push({at:Math.round(w.tide),kind,name:clan.name,from:w.clans.get(clan.parent)?.name??'',role:clan.role,n})
  if(w.news.length>NEWS) w.news.shift()
}

// Count everyone now and then: for the graph, for the list of families and
// for the rule that keeps a single body from taking over.
export function survey(w) {
  const common=w.common=new Map()
  const sum={graze:0,bask:0,hunt:0}
  let size=0,all=0,record=0,pioneer=null
  for(const c of w.clans.values()) c.count=0
  for(const list of [w.sleepers,w.animals]) for(const o of list) if(!o.owner) {
    const d=o.design
    common.set(d,(common.get(d)??0)+1)
    sum[d.role]++
    all++
  }
  for(const [d,n] of common) {
    const p=profile(d),clan=w.clans.get(d.clan)
    size+=p.size*n
    if(!clan) continue
    clan.count+=n
    if(p.cells>record) {record=p.cells;pioneer=clan}
  }
  if(pioneer && record>w.record) {
    if(w.tide>1) report(w,'cells',pioneer,record)
    w.record=record
  }
  const line=new Set()
  for(const c of w.clans.values()) {
    if(!c.count) continue
    c.peak=Math.max(c.peak,c.count)
    if(!c.known && c.count>=5) {
      c.known=true
      if(c.parent && w.tide>1) report(w,'split',c)
    }
    for(let k=c;k && !line.has(k.id);k=w.clans.get(k.parent)) line.add(k.id)
  }
  // Extinct families stay only as somebody's ancestors.
  for(const c of w.clans.values()) if(!line.has(c.id)) {
    if(c.peak>=12) report(w,'gone',c,c.peak)
    w.clans.delete(c.id)
    w.names.delete(c.name)
  }
  const {log}=w
  if(w.tide>=log.next) {
    log.rows.push([Math.round(w.tide),sum.graze,sum.bask,sum.hunt,Math.round(10*size/Math.max(1,all))])
    if(log.rows.length>ROWS) {
      log.rows=log.rows.filter((_,i)=>i%2===0)
      log.step*=2
    }
    log.next=w.tide+log.step
  }
  return {...sum,all}
}
