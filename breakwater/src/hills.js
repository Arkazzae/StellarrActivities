import { M } from './materials.js'
import { roadDistance, shore, trail, WEST, DEPTH } from './geography.js'
import { SCALE } from './world.js'
import { flowers, shrub, tuft } from './garden.js'
import { plantTrees } from './trees.js'

const {sin,cos,round,floor,max,min}=Math
const smooth=x=>x<=0?0:x>=1?1:x*x*(3-2*x)
const cols=WEST*SCALE, rows=DEPTH*SCALE
const banks=[
  // centre X/Z, the two radii in metres, elevation
  [16,13,12,16,5.8],[36,23,12,21,3.8],[12,39,9,23,3.3],
  [34,52,16,21,7.3],[15,64,12,15,4.2],[11,85,11,21,3.5],
  [36,95,14,14,4.9],[14,121,12,23,6.2],[37,136,13,18,4.6],
]

function elevation(x,z) {
  const edge=x-shore(z)
  const road=roadDistance(x,z)
  if (edge<1.6 || road<3.35) return 0
  let sum=.32
  const u=x+.63*sin(z*.43)+.28*sin(x*.93+z)
  const v=z+.76*cos(x*.5)+.19*cos(z*1.83-x)
  for(const [a,b,w,d,h] of banks) {
    const t=1-((u-a)/w)**2-((v-b)/d)**2
    if(t>0) sum+=h*t*t
  }
  sum+=.16*sin(x*1.26+sin(z))+.21*cos(z*.65+x*.31)+.17*sin(z*.29-x*.7)
  const taper=smooth((edge-1.6)/6)*smooth((road-3.35)/7)*smooth((WEST-x)/8)*
    smooth(min(z,DEPTH-z)/5)
  return max(0,round(SCALE*sum*taper))
}

// A windswept picnic shelter, open on the seaward side.
function refuge({box,beam}) {
  box(-19,0,-13,39,2,27,M.Timber)
  box(-19,2,-13,39,1,27,M.Plank)
  for(let i=-13;i<14;i+=2) box(-19,2,i,39,1,1,i%3?M.Wood:M.Plank)
  for(const x of [-16,15]) for(const z of [-11,10]) {
    box(x,3,z,2,20,2,M.Timber)
    box(x,3,z,2,3,2,M.Iron)
    beam(x,16,z,x+(x<0?6:-6),22,z,M.Wood,2)
  }
  for(const z of [-11,10]) box(-19,22,z,39,4,2,M.Wood)
  for(let i=-16;i<=16;i++) {
    const h=23+floor((16-Math.abs(i))/2)
    box(-22,h,i,45,2,1,Math.abs(i)%5?M.TealDark:M.Teal)
    for(const x of [-21,20]) box(x,h-1,i,2,2,1,M.TealLight)
  }
  box(15,9,-10,2,1,22,M.Timber)
  for(const x of [-10,9]) for(const s of [-1,1]) {
    beam(x,3,s*7,x,10,-s*3,M.Wood,2)
    box(x,6,-9,2,1,19,M.Timber)
  }
  for(const z of [-9,7]) box(-13,7,z,27,1,3,M.Wood)
  for(let i=0;i<4;i++) box(-13,12,-4+i*2,27,1,2,i%2?M.Wood:M.Plank)
  box(6,13,-1,2,4,2,M.Red)
  box(6,17,-1,2,1,2,M.Tin)
  box(-5,13,0,5,1,3,M.Cream)
  box(-3,14,1,2,1,1,M.Blue)
}

function fence({box,beam},points) {
  let prev
  for(const [x,y,z] of points) {
    box(x-1,y,z-1,2,10,2,M.Timber)
    box(x-1,y+9,z-1,2,1,2,M.Cream)
    if(prev) for(const h of [3,7]) beam(prev[0],prev[1]+h,prev[2],x,y+h,z,M.Wood)
    prev=[x,y,z]
  }
}

function boulder(g,r,seed) {
  const h=round(r*.95)
  const tone=seed%2?M.Stone:M.Slate
  for(let y=0;y<h;y++) {
    const a=round(r*Math.sqrt(1-(y/h)**2))
    for(let i=-a;i<=a;i++) {
      const w=round((a-.34*Math.abs(i))*.75)
      const dx=floor((y+i/4)*.26)
      g.box(dx-w,y,i,w*2+1,1,1,y===h-1&&seed%3===0?M.Moss:tone)
    }
  }
}

function reeds({box},seed) {
  for(let i=-2;i<=2;i++) {
    const h=4+(seed+3*i+7)%6
    box(i,0,0,1,h,1,i%2?M.Grass:M.Reed)
    box(i,h,i%2,1,2,1,i%2?M.Timber:M.Reed)
    box(i,h-1,i%2,1,1,1,M.Grass)
  }
}

export function hills(world,g) {
  const heights=new Uint8Array(cols*rows)
  const at=(x,z)=>heights[x+cols*z]||0
  let seed=812359
  const random=n=>floor(((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)*n)
  // Two-cell terraces form real, diggable ground. Keep the track itself
  // level with the avenues so every vehicle can make the complete loop.
  for(let z=0;z<rows;z+=2) for(let x=0;x<cols;x+=2) {
    const h=elevation((x+1)/SCALE,(z+1)/SCALE)
    if(!h) continue
    const base=cols*z+x
    heights[base]=heights[base+1]=heights[base+cols]=heights[base+cols+1]=h
    if(h>1) g.box(x,0,z,2,h-1,2,M.Loam)
    g.box(x,h-1,z,2,1,2,M.Turf)
  }

  // Level the turf beneath the deck and carry each corner down to soil.
  const cx=round(34*SCALE), cz=52*SCALE, floorY=at(cx,cz)
  for(let z=cz-13;z<=cz+13;z++) for(let x=cx-19;x<=cx+19;x++) {
    const h=at(x,z)
    if(h!==floorY) g.box(x,min(h,floorY),z,1,Math.abs(h-floorY),1,h<floorY?M.Loam:M.Air)
  }
  refuge(g.sub(cx,floorY,cz))
  for (const [z0,side,n] of [[13,1,8],[42,-1,7],[64,1,6],[89,-1,6],[121,1,7]]) {
    const points=[]
    for(let i=0;i<=n;i++) {
      const z=z0+i*1.5, x=round((trail(z)+3.36*side)*SCALE)
      points.push([x,at(x,z*SCALE),z*SCALE])
    }
    fence(g,points)
  }
  const trees=[]
  for(let k=0;k<710 && trees.length<74;k++) {
    const x=30+random(cols-54),z=25+random(rows-50)
    const u=x/SCALE,v=z/SCALE
    if(u<shore(v)+2 || roadDistance(u,v)<4.9 || Math.hypot(u-34,v-52)<6 ||
      trees.some(([a,b])=>(x-a)**2+(z-b)**2<32**2)) continue
    const kind=u<12?'pine':v>85&&v<112?'birch':['spruce','pine','maple','birch','linden','spruce'][random(6)]
    const y=at(x,z)
    plantTrees(g,kind,[[x,z,40+random(29)]],y)
    trees.push([x,z])
  }
  for(let i=0;i<1650;i++) {
    const x=12+random(cols-18),z=5+random(rows-10)
    const u=x/SCALE,v=z/SCALE,y=at(x,z)
    if(u<shore(v)+1.4 || roadDistance(u,v)<3.15 || Math.hypot(u-34,v-52)<3.7 ||
        trees.some(([a,b])=>(x-a)**2+(z-b)**2<64) || world.get(x,y,z)) continue
    const patch=g.sub(x,y,z),k=random(40)
    if(k<3) boulder(patch,3+random(5),i)
    else if(k<6) shrub(patch,i,3)
    else if(k<10) flowers(patch,i)
    else tuft(patch,i)
  }
  for(let z=8;z<rows-8;z+=4+random(9)) {
    const r=2+random(5)
    let x=0
    for(let i=z-r;i<=z+r;i++) x=max(x,shore(i/SCALE)*SCALE)
    const site=g.sub(x+r+random(4),0,z)
    if(random(3)) boulder(site,r,z)
    else reeds(site,z)
    for(let j=0;j<3;j++) g.box(x+random(16),0,z+j,1+random(2),1,1,random(2)?M.Slate:M.Sand)
  }
  return [
    {x:cx,z:cz,title:'Hilltop Shelter'},
    {x:16*SCALE,z:15*SCALE,title:'Pine Ridge'},
    {x:13*SCALE,z:88*SCALE,title:'Birch Bay'},
    {x:16*SCALE,z:124*SCALE,title:'Dunes'},
  ]
}
