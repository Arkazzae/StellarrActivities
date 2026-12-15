import { M } from './materials.js'

// Centres and half-widths of the breaks in the paving, in eighths of a metre.
// Keep gaps between the groves so the quay is still visible under the trees.
const beds = [
  [24,31,18,14], [48,21,17,6], [12,274,8,13],
  [24,349,17,15], [31,315,15,17], [132,340,23,13], [122,307,11,8],
  [126,90,13,9], [279,31,19,15], [308,27,13,10],
  [328,74,19,24], [354,92,20,20], [368,60,8,12],
  [355,171,19,10], [340,189,19,14],
  [202,354,19,14], [224,362,13,6], [306,365,13,3],
  // Sparse weeds follow the expansion joints between storage yards.
  [160,197,3,8], [103,309,6,2], [113,152,2,7],
]

// Leave a clear apron around mooring bollards, the stacks, wire poles and
// the dockmaster's office. Every plant, including its outliers, fits inside
// a four-cell margin around its root.
function clear(x,z) {
  if (x<5 || x>378 || z<15 || z>368) return false
  if (x>=46 && x<95 && z>245) return false
  if (x<73 && z>=47 && z<80) return false
  if (x<100 && z>200 && z<300) {
    if (x>24 || z<226 || z>284) return false
  }
  if (x>87 && x<100 && z>288 && z<306) return false
  if (x>338 && z>=132 && z<162) return false
  if (x>244 && x<358 && z>271 && z<364) return false
  return true
}

// Crooked, overlapping cushions rather than a continuous grass floor.
// The extra leaf or two on the leeward side carries the colour into the gaps.
function cushion({box},x,z,random,dry) {
  const w=2+Math.floor(random()*2)
  const base=dry?M.Grass:random()<.6?M.Moss:M.Fern
  const s=random()<.5?1:-1
  box(x-w,0,z-1,2*w+1,1,3,base)
  box(x-w+1,0,z-2*s,2*w-2,1,1,base)
  box(x-w+2,0,z+2*s,2*w-1,1,1,base)
  box(x+w,0,z+s,2,1,1,dry?M.Sand:M.Leaf)
  box(x-1,0,z+2*s,2,1,1,dry?M.Reed:M.Willow)
}

// Clusters of bent marram leaves. Each stalk has a solid base and the
// longest leaves turn towards +X, away from the prevailing sea breeze.
function tuft({box},x,z,random,dry) {
  const shadow=dry?M.Leaf:M.Fern, tip=dry?M.Reed:M.Sprout
  const side=random()<.5?-1:1
  box(x-1,0,z,3,2,1,shadow)
  box(x+1,2,z,2,1,1,tip)
  box(x,0,z+side,1,2,1,tip)
  box(x-1,0,z-side,1,2,1,dry?M.Grass:M.Willow)
  if (random()<.6) box(x-1,2,z-side,1,1,1,tip)
}

function fern({box},x,z,random) {
  // The central crozier and the bases of four arching fronds share a crown.
  box(x,0,z,1,3,1,M.Sprout)
  for (const [dx,dz] of [[1,0],[0,1],[-1,0],[0,-1]]) {
    const leaf=random()<.7?M.Fern:M.Willow
    box(x+dx,0,z+dz,1,2,1,M.Fir)
    box(x+dx,2,z+dz,1,1,1,leaf)
    box(x+2*dx,2,z+2*dz,1,1,1,leaf)
    box(x+2*dx,1,z+2*dz,1,1,1,M.Leaf)
    box(x+2*dx+dz,1,z+2*dz-dx,1,1,1,leaf)
  }
}

function flowers({box},x,z,random) {
  // Broad white daisies with gold centres and smaller sea pinks nearby.
  const pink=random()<.28
  const petals=pink?M.Petal:M.White
  box(x,0,z,1,2,1,M.Fern)
  box(x-1,1,z,3,1,1,M.Leaf)
  box(x-1,2,z,3,1,1,petals)
  box(x,2,z-1,1,1,3,petals)
  box(x,2,z,1,1,1,M.Yellow)
  const s=random()<.5?-1:1
  for (const [dx,dz] of [[-2,s],[2,-s]]) {
    box(x+dx,0,z+dz,1,2,1,M.Willow)
    box(x+dx,2,z+dz,1,1,1,pink?M.White:M.Petal)
  }
}

function heath({box},x,z,random) {
  box(x-1,0,z-1,3,2,3,M.Fir)
  box(x-2,0,z,5,2,1,M.Fern)
  for (const [i,j] of [[-1,-1],[0,0],[1,1],[-1,1],[1,-1]]) {
    const bloom=random()<.8?M.Heather:M.Petal
    box(x+i,2,z+j,1,1,1,bloom)
    if (random()<.5) box(x+i,2,z,1,1,1,M.Willow)
  }
}

function shingle({box},x,z,random) {
  const id=random()<.55?M.Stone:M.Concrete
  const r=random()<.5?1:-1
  box(x-2,0,z+(r-1)/2,5,1,2,M.Sand)
  box(x-1,0,z-1,3,1,3,M.Stone)
  box(x-1,1,z+(r-1)/2,2,1,2,id)
  if (random()<.48) box(x,2,z,1,1,1,M.Moss)
  for (const [u,v] of [[-3,-1],[2,2],[4,1]]) {
    box(x+u,0,z+v*r,1,1,1,random()<.6?id:M.Sand)
  }
}

export function dunes(g) {
  // Each bed owns its seed, independent of the order of trees and props.
  for (const [cx,cz,rx,rz] of beds) {
    let seed=3917+cx*523+cz*239
    const random=()=> (seed=seed*16807%2147483647)/2147483647
    const count=Math.ceil(rx*rz*.066)
    // A jittered golden-angle spiral avoids both a regular grid and the
    // deep piles of leaves produced by unconstrained random placement.
    for (let i=0;i<count;i++) {
      const t=2.4*i+random()*.5
      const r=Math.sqrt((i+.5)/count)
      const x=cx+Math.round(Math.cos(t)*r*rx)
      const z=cz+Math.round(Math.sin(t)*r*rz)
      if (!clear(x,z)) continue
      const dry=Math.min(x,z,383-x,383-z)<23
      const pick=random()
      if (pick<(dry ? .24 : .08)) {
        shingle(g,x,z,random)
        continue
      }
      cushion(g,x,z,random,dry)
      if (dry) tuft(g,x,z,random,true)
      else if (pick<.32) fern(g,x,z,random)
      else if (pick<.51) heath(g,x,z,random)
      else if (pick<.66) flowers(g,x,z,random)
      else tuft(g,x,z,random,false)
      // Taper the margins with isolated blades, never exceeding a walking step.
      for (let k=0;k<3;k++) {
        const u=x+Math.floor(random()*8)-4, v=z+Math.floor(random()*8)-4
        g.box(u,0,v,1,k===0?2:1,1,dry?M.Reed:k===1?M.Grass:M.Leaf)
      }
    }
  }
}
