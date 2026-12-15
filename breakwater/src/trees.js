import { M } from './materials.js'

const { round, sin, cos } = Math
const tau = Math.PI*2

// A per-site stream keeps a tree identical for late joiners even if a
// neighbouring bed changes its layout. All lengths are in 12.5 cm cells.
function siteRandom(x,z) {
  let seed = (Math.imul(x,73856093)^Math.imul(z,19349663))>>>0
  return () => {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    return seed/4294967296
  }
}

function trunk({box,beam},height,random,birch=false) {
  const wood=birch ? M.Birch : M.Bark
  box(-1,0,-1,3,height,3,wood)
  // Exposed root flares, old branch collars and papery bands on birch bark.
  const angle=random()*tau
  for(let i=0;i<5;i++) {
    const a=angle+i*tau/5
    beam(0,3,0,round(cos(a)*3),0,round(sin(a)*3),M.Bark)
  }
  for(let y=2;y<height-2;y+=3+round(random()*4)) {
    const s=random()<.5 ? -1 : 1
    const id=birch?M.Bark:M.Timber
    if(random()<.5) box(-1,y,s,2,1,1,id)
    else box(s,y,0,1,1,2,id)
  }
}

// A whorl has a woody core. Each bough droops, splits to the sides and
// turns up at the tip. Leave daylight between whorls near the trunk.
function spruce({box,beam},h,rng) {
  const base=round(8+h*(.18+.045*rng()))
  const radius=h*(.194+.037*rng())
  const levels=round((h-base)/5.3)
  let a=rng()*tau
  for(let j=0;j<levels;j++) {
    const t=j/levels
    const y=round(base+t*(h-base-3))
    const branches=round(7-3*t)
    a+=1.17+rng()*.52
    for(let i=0;i<branches;i++) {
      const theta=a+tau*(i+rng()*.3)/branches
      const u=cos(theta), v=sin(theta)
      const length=(2+radius*(1-t))*(.74+.28*rng())
      const tip=Math.max(14,round(y-length*(.24+.18*rng())))
      const x=round(u*length), z=round(v*length)
      const midX=round(x*.57), midZ=round(z*.57), midY=round(y+(tip-y)*.65)
      const id=t<.36 && i%3 ? M.Fir : M.Spruce
      const sun=rng()<.5+t*.38 ? M.Needle : M.Spruce
      beam(0,y,0,midX,midY,midZ,M.Fir,2)
      beam(midX,midY,midZ,x,tip,z,id,2)
      box(x,tip+2,z,2,1,2,sun)
      if(length<4) continue
      // Thin, pendant side sprays break up the silhouette in both axes.
      for(const s of [-1,1]) {
        const d=(.17+.12*rng())*length*s
        const dx=round(.77*x-v*d), dz=round(.77*z+u*d)
        const low=Math.max(12,tip-round(1+rng()*length*.19))
        beam(midX,midY,midZ,dx,low,dz,id,2)
        box(dx,low+2,dz,2,1,2,sun)
        if(length>7 && s===1) box(dx,low-1,dz,1,2,1,M.Fir)
      }
      if(length>8) {
        box(midX-1,midY,midZ-1,4,2,4,id)
        box(midX,midY+2,midZ,2,2,2,sun)
      }
    }
  }
  box(0,base,0,2,h-base,2,M.Spruce)
  box(-1,h-6,-1,4,2,4,M.Needle)
  box(0,h,0,1,2,1,M.Willow)
}

// Irregular connected clusters, with broad shadowed undersides and smaller
// sunlit crowns. The overlapping lobes all touch a limb at the origin.
function cluster({box},x,y,z,r,colors,rng) {
  const [shade,body,light]=colors
  const side=rng()<.5?-1:1
  const reach=2*r-1
  box(x-r+1,y-2,z-r+1,reach,3,reach,shade)
  box(x-r,y-1,z-r+2,reach+2,4,reach-2,body)
  box(x-r+2,y,z-r,reach-2,3,reach+2,body)
  box(x-r+2+side,y+3,z-r+1,reach-2,2,reach-1,light)
  box(x-r+1,y+2,z-r+2,reach,2,reach-2,body)
  box(x+side-1,y+5,z-1,3,1,3,light)
  const t=rng()<.5?-1:1
  box(x+side*(r-1)-1,y+1,z+t*(r-1)-1,3,2,3,light)
  box(x-side*(r-2),y-3,z-1,2,1,3,shade)
}

const needles=[M.Fir,M.Spruce,M.Needle]
const lime=[M.Fern,M.Lime,M.Sprout]
const ash=[M.Spruce,M.Fern,M.Willow]
const flower=[M.Rose,M.Petal,M.Blossom]
const autumn=[M.Rust,M.Maple,M.Reed]

// Wind-shaped coastal pines have long bare trunks and a loose, asymmetric
// crown. The inland species fork lower, with a second layer over the gaps.
function crown({beam,box},h,stem,rng,kind) {
  const coastal=kind==='pine', birch=kind==='birch'
  const wood=birch?M.Birch:M.Bark
  const color=coastal ? needles : birch ? ash : kind==='cherry' ? flower : kind==='maple' ? autumn : lime
  const angle=rng()*tau
  const count=birch?9:coastal?8:11
  const spread=birch?7:coastal?10:9
  const lean=coastal?6:2
  const dx=round(lean*cos(angle)), dz=round(lean*sin(angle))
  beam(0,stem-1,0,dx,h-6,dz,wood,2)
  for(let i=0;i<count;i++) {
    const t=i/(count-1), a=angle+i*2.4+rng()*.38
    const reach=spread*(.79+.26*rng())*(1-t*t)
    const x=round(reach*cos(a)+dx*t), z=round(reach*sin(a)+dz*t)
    const y=round(stem+8+(h-stem-14)*t+rng()*1.8)
    const r=birch ? 3 : coastal ? 3+round(rng()) : 4+round(rng())
    const joint=round(stem+(y-stem)*.55)
    const bx=round(x*.6), bz=round(z*.6)
    const start=round((y-stem)*.27)
    const progress=start/(h-6-stem)
    beam(round(dx*progress),stem+start,round(dz*progress),bx,joint,bz,wood)
    beam(bx,joint,bz,x,y,z,wood)
    cluster({box},x,y,z,r,i%4===0 && kind==='linden'?ash:color,rng)
    if(!birch) {
      // Break up the underside with a few offset, pendant leaf clusters.
      for (let k=0;k<3;k++) {
        const s=a+k*2.1
        const u=x+round((r-1)*cos(s)),v=z+round((r-1)*sin(s))
        const l=2+round(rng()*2)
        box(u-1,y-l,v,2,l,2,k===0?color[0]:color[1])
        box(u,y-l-1,v,1,2,1,color[2])
      }
    }
    if(birch) {
      // Narrow hanging leaflets make the silver birch readable at a distance.
      for(const side of [-1,1]) {
        const u=x+side*2, v=z+round(rng()*4-2)
        const n=3+round(rng()*5)
        box(u,y-n,v,1,n,2,M.Fern)
        box(u,y-n-1,v,1,2,1,M.Willow)
      }
    }
  }
}

export function plantTrees(g,kind,sites,base=0) {
  for(const [x,z,height] of sites) {
    const local=g.sub(x,base,z)
    const random=siteRandom(x,z)
    if(kind==='spruce') {
      spruce(local,height,random)
      trunk(local,round(height*.65),random)
    } else {
      const stem=round(height*(kind==='pine' ? .49 : .38))
      crown(local,height,stem,random,kind)
      trunk(local,stem,random,kind==='birch')
    }
  }
}
