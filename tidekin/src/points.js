import { TAU,TYPES,anatomy } from './body.js'
import { issue,newCell,removeCell,validGenome } from './species.js'

// The evolution shop sells tissue. One pip is a fixed area, so a cell with
// ten of them is exactly as large as the lab allows. A trait with a single
// pip keeps at least the 10% share it needs to work, even in a full cell.
export const PIP=.272
export const PIPS=10
export const MAX_CELLS=8
const FULL=1.65**2
const price={mouth:2,leaf:3,tail:2,jaw:4,eye:1,spikes:3,venom:4,shell:3,cilia:2,jet:3}
export const prices=TYPES.map(k=>price[k])
// Every further cell is a little dearer to coordinate.
export const cellPrice=n=>2+n

export function pips(cell) {
  return cell.genes.map((share,i)=>share>=(i===4 ? 1 : 10) ?
    Math.max(1,Math.round(share*cell.r**2/100/PIP)) : 0)
}
export const used=cell=>pips(cell).reduce((a,b)=>a+b)

function compose(cell,tissue) {
  const area=tissue.reduce((a,b)=>a+b)
  const r=Math.max(.55,Math.min(1.65,Math.round(Math.sqrt(area)*100)/100))
  // Largest remainders keep the integer shares at exactly 100.
  const shares=tissue.map(a=>100*a/area),genes=shares.map(Math.floor)
  const order=shares.map((s,i)=>[s-genes[i],i]).sort((a,b)=>b[0]-a[0] || a[1]-b[1])
  let left=100-genes.reduce((a,b)=>a+b)
  for(const [,i] of order) if(left>0 && tissue[i]) {genes[i]++;left--}
  return {...cell,genes,r}
}

// Buying one trait leaves the amount of all other tissue alone. The body is
// stored as rounded shares, so stay clear of values that could round into a
// neighbouring pip and quietly change what the rest of the cell is worth.
export function grow(cell,trait,by) {
  const target=pips(cell)
  target[trait]+=by
  const total=target.reduce((a,b)=>a+b)
  if(target[trait]<0 || total<1 || total>PIPS) return null
  const area=cell.r**2
  const tissue=target.map((n,i)=>{
    if(!n) return 0
    if(i===trait) return n*PIP
    const now=cell.genes[i]*area/100
    return Math.min((n+.3)*PIP,n>1 ? Math.max((n-.3)*PIP,now) : now)
  })
  for(let k=0;k<3;k++) {
    const sum=tissue.reduce((a,b)=>a+b)
    for(const [i,n] of target.entries()) if(n) tissue[i]=Math.max(tissue[i],.11*sum)
  }
  const same=c=>pips(c).every((n,i)=>n===target[i])
  const near=compose(cell,tissue)
  if(tissue.reduce((a,b)=>a+b)<=FULL && same(near)) return near
  return compose(cell,target.map(n=>n*PIP))
}

export function attach(genome,trait,parent,angle) {
  if(genome.length>=MAX_CELLS || !genome[parent]) return null
  const cell=newCell(parent,angle)
  const genes=TYPES.map((_,i)=>i===trait ? 100 : 0)
  return [...genome,compose(cell,genes.map(n=>n*PIP/100))]
}

export function value(genome) {
  let sum=0
  for(const [n,cell] of genome.entries()) {
    if(n) sum+=cellPrice(n+1)
    for(const [i,k] of pips(cell).entries()) sum+=k*prices[i]
  }
  return sum
}
// Negative when the offspring sold more than it bought.
export const cost=(parent,child)=>value(child.genome)-value(parent.genome)

const taste={
  graze:[5,0,3,0,1,2,0,2,3,1],
  bask:[0,5,1,0,1,2,1,2,3,0],
  hunt:[0,0,4,5,2,1,2,1,0,2],
}
function draw(weights,rng) {
  let n=rng()*weights.reduce((a,b)=>a+b)
  for(const [i,w] of weights.entries()) if((n-=w)<0) return i
  return weights.length-1
}

// Wild lineages shop with the same prices as the player.
export function evolved(base,budget,rng) {
  let genome=base.genome
  for(let i=0;i<60 && budget>0;i++) {
    const trait=draw(taste[base.role],rng)
    const parent=Math.floor(rng()*genome.length)
    let next
    if(rng()<.34 && genome.length<MAX_CELLS) next=attach(genome,trait,parent,Math.PI+(rng()-.5)*4)
    else {
      const cell=grow(genome[parent],trait,1)
      if(cell) next=genome.with(parent,cell)
    }
    if(!next) continue
    const paid=value(next)-value(genome)
    if(paid>budget || !validGenome(next) || issue({...base,genome:next})) continue
    budget-=paid
    genome=next
  }
  return genome===base.genome ? base : {...base,genome}
}

// What a body can live on decides what it does.
function calling(genome) {
  const b=anatomy(genome)
  return b.jaw>b.mouth && 3*b.jaw>=b.leaf ? 'hunt' : b.leaf>b.mouth ? 'bask' : 'graze'
}

// Free variation: tissue comes, goes and moves, also into a new way of life.
// Growing is a little more likely than shrinking, the rest is up to the ocean.
export function mutated(base,steps,rng) {
  let {genome,role}=base
  for(let tries=0;steps>0 && tries<30;tries++) {
    const i=Math.floor(rng()*genome.length),roll=rng()
    const trait=rng()<.2 ? Math.floor(rng()*TYPES.length) : draw(taste[role],rng)
    let next
    if(roll<.5) {
      const cell=grow(genome[i],trait,1)
      if(cell) next=genome.with(i,cell)
    } else if(roll<.66) next=attach(genome,trait,i,Math.PI+(rng()-.5)*4)
    else if(roll<.89) {
      const own=pips(genome[i]).flatMap((n,k)=>n ? [k] : [])
      const cell=grow(genome[i],own[Math.floor(rng()*own.length)],-1)
      if(cell) next=genome.with(i,cell)
    } else if(i) {
      next=structuredClone(genome)
      if(roll<.94) removeCell(next,i)
      else next[i].angle=((next[i].angle+(rng()-.5)*2)%TAU+TAU)%TAU
    }
    if(!next || !validGenome(next)) continue
    const way=calling(next)
    if(issue({role:way,genome:next})) continue
    genome=next
    role=way
    steps--
  }
  return genome===base.genome ? base : {...base,genome,role}
}
