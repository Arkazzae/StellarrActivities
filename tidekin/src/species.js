import { anatomy, cell, TAU, TYPES } from './body.js'

export const roles=['graze','bask','hunt']
export const habitats=['lagoon','kelp','current']
export const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n))
export const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)
export function stream(seed) {
  let n=seed>>>0
  const next=()=>{n=(Math.imul(n,1664525)+1013904223)>>>0;return n/4294967296}
  next.state=()=>n
  return next
}

export const founders=[
  {id:'nibbler',role:'graze',habitat:'lagoon',genome:[cell([52,0,34,0,14],1)]},
  {id:'sunwisp',role:'bask',habitat:'kelp',genome:[
    cell([0,72,0,0,18,10],1.14),cell([0,17,0,0,0,0,0,0,83],.88,0,Math.PI)]},
  {id:'snapjaw',role:'hunt',habitat:'current',genome:[
    cell([0,0,0,77,23],1.1),cell([0,0,85,0,0,0,0,0,0,15],.95,0,Math.PI)]},
]
export const newCell=(parent,angle=Math.PI)=>cell([0,0,100],.85,parent,angle)

export function removeCell(genome,index) {
  if (!index || !genome[index]) return
  const [cut]=genome.splice(index,1)
  for(const g of genome) {
    if(g.parent===index) g.parent=cut.parent
    else if(g.parent>index) g.parent--
  }
}

// Integer shares always sum to 100. Dragging a single slider preserves the
// relative shares of the other organs, including when a pure cell is split.
export function setShare(genes,index,value) {
  const other=100-genes[index]
  genes[index]=value
  if(!other) {
    genes[index===0 ? 2 : 0]=100-value
    return
  }
  let sum=0,allocated=0
  for(let i=0;i<genes.length;i++) if(i!==index) {
    sum+=genes[i]
    const cumulative=Math.round((100-value)*sum/other)
    genes[i]=cumulative-allocated
    allocated=cumulative
  }
}

export function validGenome(genes) {
  return Array.isArray(genes) && genes.length>0 && genes.length<=8 && genes.every((g,i)=>
    g && Number.isInteger(g.parent) && (i ? g.parent>=0 && g.parent<i : g.parent===-1) &&
    Number.isFinite(g.angle) && Math.abs(g.angle)<=TAU && Number.isFinite(g.r) && g.r>=.55 && g.r<=1.65 &&
    Array.isArray(g.genes) && g.genes.length===TYPES.length && g.genes.every(n=>Number.isInteger(n) && n>=0) &&
    g.genes.reduce((s,n)=>s+n,0)===100)
}

export function issue(design) {
  if(!validGenome(design.genome)) return 'badBody'
  const b=anatomy(design.genome)
  if(!b.motor) return 'needMotor'
  if(design.role==='hunt' && !b.jaw) return 'needJaw'
  if(design.role==='bask' && !b.leaf) return 'needLeaf'
  if(design.role==='graze' && !b.mouth && !b.jaw) return 'needMouth'
  return ''
}

export function attributes(body) {
  const f=body.fullMass, m=body.mass
  const thrust=(body.flagellum+.68*body.cilia+.46*body.jet)/m
  return {
    speed:thrust ? (2.6+7.4*Math.sqrt(thrust))*(1-.35*body.armor/m)/Math.pow(m,.17) : 0,
    turn:4.7+3*body.cilia/m,
    sight:7+12*Math.sqrt(body.eye/m),
    dash:1.75/(1+2*body.jet/m),
    upkeep:.35+.26*f+.08*body.complexity.points+body.organCost+body.complexity.links,
  }
}

function mutant(base,rng) {
  const genome=structuredClone(base.genome)
  // One new defensive trait, leaving the food source and motor intact.
  const part=genome[Math.floor(rng()*genome.length)]
  setShare(part.genes,5+Math.floor(rng()*3),28)
  return {...base,genome}
}

function wild(rng) {
  const role=roles[Math.floor(rng()*3)]
  const genes=TYPES.map(()=>0)
  genes[{graze:0,bask:1,hunt:3}[role]]=100
  setShare(genes,[2,8,9][Math.floor(rng()*3)],26+Math.floor(34*rng()))
  setShare(genes,4,10+Math.floor(14*rng()))
  const genome=[cell(genes,.8+.5*rng())]
  for(let i=1,n=Math.floor(rng()*3);i<=n;i++) {
    const next=newCell(Math.floor(rng()*i),rng()*TAU)
    setShare(next.genes,5+Math.floor(5*rng()),35+Math.floor(50*rng()))
    genome.push(next)
  }
  return {id:'wild',role,habitat:'lagoon',genome}
}

// A shuffled deck is exact even in a small bay. The single wild creature
// has to pass the same viability checks as a hand-made swimmer.
export function population(rng,library) {
  const cards=[...Array(8).fill(0),...Array(5).fill(1),2,2,2].map(i=>({design:library[i],origin:'native'}))
  for(const design of library.slice(0,3)) cards.push({design:mutant(design,rng),origin:'variant'})
  const stranger=wild(rng)
  if(issue(stranger)) throw Error('Invalid wild swimmer')
  cards.push({design:stranger,origin:'wild'})
  for(let i=cards.length-1;i>0;i--) {
    const j=Math.floor(rng()*(i+1))
    ;[cards[i],cards[j]]=[cards[j],cards[i]]
  }
  return cards
}
