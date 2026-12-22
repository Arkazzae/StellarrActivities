import { M } from './materials.js'
import { DEPTH, WEST, shore, trail } from './geography.js'
import { plantTrees } from './trees.js'
import { flowers, shrub, tuft } from './garden.js'
import { sign } from './lettering.js'

const { abs, sin, cos, round, floor, min, max } = Math
const cell=8, south=DEPTH*cell, edge=WEST*cell
const smooth=x=>x<=0?0:x>=1?1:x*x*(3-2*x)

// A four-cell terrace is wide enough for a tree trunk. Run consecutive
// stretches together, retaining a one-cell skin of grass over the soil.
function terraces({box},x0,z0,w,d,base,elevation,skin) {
  const heights=new Int16Array(w*d/16)
  for(let z=0;z<d;z+=4) {
    let start=0, top=base, cap
    for(let x=0;x<=w;x+=4) {
      const u=x0+x+2,v=z0+z+2
      const h=x===w?base:max(base,round(elevation(u,v)))
      if(x<w) heights[(z/4*w+x)/4]=h
      const id=h>base?skin(h,u,v):M.Air
      if(top===h && id===cap) continue
      if(top>base) {
        const lower=base<0?M.Shale:M.Loam
        if(top>base+1) box(x0+start,base,z0+z,x-start,top-base-1,4,lower)
        box(x0+start,top-1,z0+z,x-start,1,4,cap)
      }
      top=h
      cap=id
      start=x
    }
  }
  return (x,z)=>heights[floor((z-z0)/4)*(w/4)+floor((x-x0)/4)]
}

function octagon({box},r,y,h,id) {
  const corner=round(r*.56)
  box(-r,y,-r+corner,2*r+1,h,2*(r-corner)+1,id)
  for(let i=1;i<=corner;i++) {
    for(const s of [-1,1]) box(i-r,y,(r-corner+i)*s,2*(r-i)+1,h,1,id)
  }
}

// The lens sits behind separate panes. The diagonal railings line up
// with the corners of the service gallery below the lantern.
function lighthouse(g) {
  octagon(g,21,0,3,M.Stone)
  octagon(g,19,3,3,M.Concrete)
  for(let i=0;i<6;i++) {
    const y=6+i*13, r=16-i
    octagon(g,r,y,13,(i===1 || i===4)?M.Red:M.Cream)
    if(i===1 || i===3 || i===5) for(let j=0;j<4;j++) {
      const f=g.sub(0,y,0,j)
      f.box(-3,2,r,7,9,1,M.TealDark)
      f.box(-2,3,r+1,5,7,1,j===2?M.Glass:M.Glow)
      f.box(0,3,r+2,1,7,1,M.Iron)
      f.box(-2,6,r+2,5,1,1,M.Iron)
      f.box(-4,1,r+1,9,1,2,M.Stone)
    }
  }
  // Facing the jetty, with a hooded entry and a brass handle.
  const door=g.sub(0,0,0,1)
  door.box(-6,6,16,13,19,3,M.White)
  door.box(-4,6,19,9,17,1,M.TealDark)
  door.box(-3,15,20,7,6,1,M.Glass)
  door.box(2,12,20,2,1,1,M.Yellow)
  door.box(-7,25,15,15,2,8,M.Roof)
  for(let i=0;i<6;i++) door.box(-7,0,26-i,15,i+1,2,M.Concrete)
  octagon(g,13,84,2,M.RedDark)
  octagon(g,16,86,2,M.Red)
  octagon(g,19,88,2,M.Iron)
  octagon(g,10,90,4,M.RedDark)
  octagon(g,10,94,15,M.Glass)
  octagon(g,6,94,2,M.Iron)
  octagon(g,4,96,10,M.Lamp)
  octagon(g,6,100,2,M.Glow)
  for(let turn=0;turn<4;turn++) {
    const f=g.sub(0,0,0,turn)
    f.box(-8,98,18,17,1,1,M.Iron)
    f.beam(8,98,18,18,98,8,M.Iron)
    for(const x of [-8,0,8]) f.box(x,90,18,1,8,1,M.Iron)
    f.box(13,90,13,1,8,1,M.Iron)
    for(const x of [-4,4]) {
      f.box(x,93,10,1,16,1,M.Iron)
      f.beam(x,80,11,x,87,17,M.Steel)
    }
    f.box(7,93,7,1,16,1,M.Iron)
    f.box(-5,94,11,11,1,1,M.Red)
  }
  octagon(g,12,109,2,M.Iron)
  for(let i=0;i<6;i++) octagon(g,12-i*2,111+i,1,i===0?M.RedDark:M.Red)
  g.box(-1,117,-1,3,4,3,M.Tin)
  g.box(0,121,0,1,7,1,M.Iron)
  g.box(0,128,0,1,2,1,M.Tail)
}

function landing({box,beam}) {
  for(let x=0;x<=46;x+=2) {
    const y=max(2,17-x/2)
    box(x,y,-7,2,2,15,x%6?M.Plank:M.Wood)
    if(x%8) continue
    for(const s of [-1,1]) {
      box(x,-10,7*s,2,y+15,2,M.Timber)
      box(x,y+5,7*s,2,1,2,M.Tin)
    }
  }
  for(const s of [-1,1]) {
    beam(0,23,s*7,30,8,s*7,M.Wood)
    box(30,8,s*7,12,1,1,M.Wood)
  }
  // White and orange life buoy, and a short ladder into the water.
  box(28,4,-8,8,8,2,M.Orange)
  box(30,6,-8,4,4,2,M.Air)
  for(const x of [28,34]) box(x,7,-8,2,2,2,M.Cream)
  for(const z of [-3,3]) box(48,-8,z,1,14,1,M.Steel)
  for(let y=-6;y<=4;y+=3) box(48,y,-3,1,1,7,M.Steel)
}

function mooring({box},id) {
  box(0,-12,0,1,4,1,M.Iron)
  box(-3,-8,-3,7,5,7,M.Iron)
  box(-4,-5,-4,9,3,9,id)
  box(-2,-2,-2,5,4,5,M.Cream)
  box(-1,2,-1,3,5,3,id)
  box(0,7,0,1,3,1,M.Iron)
  box(-1,10,-1,3,2,3,M.Lamp)
}

// The sound widens between the headlands. Each reef has a bare wet
// shelf, bands of broken slate and a turf cap above the high water mark.
function islands(g) {
  const reefs=[
    [-108,187,47,83,27],[-91,624,62,89,22],[-105,1011,51,100,36],
  ]
  for(const [cx,cz,w,d,h] of reefs) {
    const beacon=cz===624
    const at=terraces(g,-160,cz-108,160,216,-12,(x,z)=>{
      const u=(x-cx+6*sin(z*.078)+2*cos(x*.23+z*.13))/w
      const v=(z-cz+9*cos(x*.074)+2*sin(z*.17))/d
      const t=1-u*u-v*v
      const rock=-11+(h+12)*smooth(t)+2*sin(x*.13-z*.06)+1.2*cos(x*.18+z*.12)
      const pad=beacon?smooth((38-Math.hypot(x-cx,z-cz))/10):0
      const top=rock*(1-pad)+18*pad
      // Cut a shallow channel for the lighthouse landing.
      if(beacon && x-cx>=28 && abs(z-cz)<=10) return min(top,16-(x-cx-28)/2)
      return t<-.12?-12:top
    },(y,x,z)=>y<0?M.Slate:y<9?M.Stone:sin(z*.09-x*.05)>.74?M.Moss:M.Turf)
    const pines=beacon?[[-12,-52,48],[-29,36,41],[4,56,35]]:
      [[-12,-36,43],[11,-8,53],[-16,22,57],[5,46,36]]
    for(const [x,z,height] of pines) {
      const a=cx+x,b=cz+z
      plantTrees(g,'pine',[[a,b,height]],at(a,b))
    }
    for(let k=0;k<27;k++) {
      const a=cx+round(.81*w*sin(k*2.399)), b=cz+round(.78*d*cos(k*1.41))
      if(beacon && (Math.hypot(a-cx,b-cz)<30 || (a>cx && abs(b-cz)<14))) continue
      const y=at(a,b)
      if(y>4) tuft(g.sub(a,y,b),k+cz)
      else if(y>=-5) g.box(a-2,y,b-1,5,3,4,k%2?M.Stone:M.Shale)
    }
    if(beacon) {
      lighthouse(g.sub(cx,18,cz))
      landing(g.sub(cx+28,0,cz))
    }
  }
  for(const [x,z,id] of [[-45,90,M.Red],[-79,363,M.Teal],[-50,734,M.Red],[-107,891,M.Teal]]) {
    mooring(g.sub(x,0,z),id)
  }
}

function cabin(g) {
  const {box,beam}=g
  box(-33,0,-20,67,4,50,M.Stone)
  box(-32,4,-19,65,27,39,M.Timber)
  for(let i=0;i<9;i++) {
    box(-33,4+i*3,-20,67,2,41,i%3?M.Wood:M.Timber)
    box(-35,4+i*3,-20,71,2,2,M.Plank)
    box(-35,4+i*3,19,71,2,2,M.Plank)
  }
  for(const s of [-1,1]) {
    const x=s*20
    box(x-8,11,21,17,14,1,M.Cream)
    box(x-7,12,22,15,12,1,M.Glow)
    box(x,12,23,1,12,1,M.Timber)
    box(x-7,19,23,15,1,1,M.Timber)
    box(x-9,10,21,19,1,4,M.Plank)
    for(const a of [-14,9]) box(x+a,11,21,6,14,1,M.TealDark)
    box(33*s,12,-9,1,13,16,M.Glass)
    box(33*s,12,-2,1,13,1,M.Cream)
    box(33*s,18,-9,1,1,16,M.Cream)
    box(30*s,4,27,2,23,2,M.Timber)
    beam(30*s,20,27,24*s,26,27,M.Wood,2)
  }
  box(-5,4,21,11,20,2,M.Teal)
  box(-3,15,23,7,6,1,M.Glass)
  box(3,10,23,2,1,1,M.Yellow)
  box(-34,3,20,69,1,11,M.Plank)
  for(let i=0;i<4;i++) box(-9,0,37-2*i,19,i+1,2,M.Wood)
  for(let z=-24;z<=32;z+=2) {
    const y=43-floor(abs(z)/2)
    if(y>=31 && abs(z)<20) box(-32,31,z,65,y-30,2,M.Timber)
    box(-37,y,z,75,2,2,M.TealDark)
    for(const x of [-37,36]) box(x,y,z,2,2,2,M.TealLight)
  }
  box(-37,27,33,75,2,1,M.Tin)
  box(-37,45,-1,75,1,4,M.Teal)
  box(19,31,-12,7,22,7,M.Brick)
  box(18,53,-13,9,2,9,M.Stone)
  box(20,55,-11,5,1,5,M.Black)
  // The ranger station name hangs from the roof above a stack of logs.
  box(-15,18,31,31,9,2,M.TealDark)
  sign(g.sub(0,20,33),'RANGER',1,M.Cream)
  for(const x of [-12,12]) box(x,27,31,1,2,1,M.Iron)
  for(let i=0;i<4;i++) for(let k=0;k<6-i;k++) {
    const x=-29+2*i+3*k
    box(x,4+i*3,23,3,3,6,M.Bark)
    box(x,4+i*3,29,2,2,1,M.Plank)
  }
}

function lookout(g) {
  const {box,beam}=g
  for(const x of [-14,12]) for(const z of [-14,12]) {
    box(x,-7,z,3,44,3,M.Timber)
    box(x,31,z,3,2,3,M.Tin)
  }
  for(const v of [-13,13]) {
    beam(-13,2,v,13,29,v,M.Wood,2)
    beam(13,2,v,-13,29,v,M.Wood,2)
    beam(v,2,-13,v,29,13,M.Wood,2)
    beam(v,2,13,v,29,-13,M.Wood,2)
  }
  box(-17,33,-17,35,3,35,M.Timber)
  for(let i=-16;i<=16;i+=2) box(-17,36,i,35,1,2,i%4?M.Wood:M.Plank)
  for(let j=0;j<4;j++) {
    const f=g.sub(0,37,0,j)
    for(const x of [-16,-8,0,8,16]) f.box(x,0,16,1,9,1,M.Iron)
    f.box(-16,9,16,33,1,1,M.Plank)
    f.box(-16,4,16,33,1,1,M.Iron)
  }
  // An access ladder through the trapdoor, a fixed spotting scope
  // aimed at the bay and a windsock visible over the tree tops.
  for(const z of [-4,3]) box(6,0,z,1,37,1,M.Steel)
  for(let y=1;y<36;y+=3) box(6,y,-3,1,1,6,M.Steel)
  box(7,33,-3,5,4,7,M.Air)
  box(-12,37,-1,2,11,2,M.Steel)
  box(-18,48,-1,10,3,3,M.TealDark)
  box(-20,47,-2,3,5,5,M.Iron)
  box(-21,48,-1,1,3,3,M.Glass)
  box(16,44,16,1,28,1,M.Steel)
  for(let i=0;i<6;i++) box(17+i*3,67-floor(i*.8),15,3,i<3?4:3,3,i%2?M.Cream:M.Orange)
}

function park(g,north) {
  const z0=north?-160:south
  const centre=north?272:116
  const cz=z0+76
  const at=terraces(g,0,z0,edge,160,0,(x,z)=>{
    const lane=abs(x/8-trail(z/8))
    const beach=x/8-shore(z/8)
    if(beach<1.6 || lane<3.3) return 0
    const u=x+6*sin(z*.039)+2*cos(x*.11-z*.05), v=z+6*cos(x*.04)
    const hill=(a,b,w,d)=>max(0,1-((u-a)/w)**2-((v-b)/d)**2)**2
    const y=north?39*hill(77,-87,74,114)+47*hill(329,-136,117,127):
      33*hill(113,1241,96,109)+45*hill(323,1256,100,114)
    const border=smooth((beach-1.6)/4)*smooth((lane-3.3)/5)*smooth((edge-x)/44)*
      smooth(min(z-z0,z0+160-z)/33)
    const pad=max(abs(x-centre)-(north?38:19),abs(z-cz)-(north?42:19))
    const apron=smooth(pad/24)
    return ((y+2+sin(x*.14)+cos(z*.1-x*.036))*apron+(north?6:23)*(1-apron))*border
  },()=>M.Turf)
  // Keep the winding track continuous with the existing wheel ruts.
  const sites=north?
    [[69,-45,42],[95,-80,55],[64,-121,47],[212,-99,52],[214,-137,45],[317,-129,59],[345,-75,46],[324,-35,38]]:
    [[92,1189,49],[69,1230,43],[127,1280,52],[168,1210,38],[286,1194,41],[332,1231,53],[279,1278,45],[351,1287,46]]
  for(const [i,[x,z,h]] of sites.entries()) {
    plantTrees(g,['spruce','pine','birch','pine'][i%4],[[x,z,h]],at(x,z))
  }
  for(let i=0;i<124;i++) {
    const x=round(11+355*(.5+.49*sin(3.783*i+1.3)))
    const z=z0+9+(i*59)%142
    if(x/8<shore(z/8)+1 || abs(x/8-trail(z/8))<3.3 ||
       (abs(x-centre)<43 && abs(z-cz)<46)) continue
    const site=g.sub(x,at(x,z),z)
    if(i%11===1) shrub(site,i,3)
    else if(i%5===3) flowers(site,i)
    else tuft(site,i)
  }
  for(const side of [-1,1]) {
    let previous
    for(let i=0;i<11;i++) {
      const z=z0+12+i*13
      const x=round(trail(z/8)*8)+26*side
      const y=at(x,z)
      if(i===7 && side===(north?1:-1)) { previous=null; continue }
      g.box(x,y,z,2,9,2,M.Timber)
      g.box(x,y+9,z,2,1,2,M.Cream)
      if(previous) for(const offset of [3,7]) {
        const [px,py,pz]=previous
        g.beam(px,py+offset,pz,x,y+offset,z,M.Plank)
      }
      previous=[x,y,z]
    }
  }
  if(north) cabin(g.sub(centre,6,cz))
  else lookout(g.sub(centre,23,cz))
}

export function westExtension(g) {
  park(g,true)
  park(g,false)
  islands(g)
}
