import { Earth } from './earth.js'
import { sites } from './sites.js'
import { SCALE } from './world.js'
import { M, masonry, steel } from './materials.js'
import { frame, crate, drum, pallet, bench, forklift, fixture } from './harbour.js'
import { seat, planter, control } from './district.js'
import { flowerBox, ivy, treePit } from './garden.js'
import { plantTrees } from './trees.js'
import { sign } from './lettering.js'
import { lampCells } from './fixtures.js'
import { moleSurroundings } from './mole-extension.js'

// Copper Mole, an island of 72 × 72 m. Every building is made to come down in
// its own way: brick and timber floors, stacked decks, arches, a slender shaft,
// a steel frame. Plan in cells, north is -Z:
//   Bridge Street x 264-327, lanes z 237-283 and 332-379, viaduct z 288-327
const {round,sqrt,max,min,floor,abs}=Math

// Footprint of a house whose front, local +Z, looks east.
const facing=(world,[x,z],w,h,d)=>world.building(x-d+1,0,z-w+1,d,h,w)

// ---- parts -------------------------------------------------------------------

// Local +Z points out of the wall, which fills z -t+1..0.
function pane({box},x,y,w,h,{t=3,trim=M.CreamStone,joinery=M.TealDark,lit=false,bars=1}={}) {
  const q=t>1?-1:0
  box(x,y,1-t,w,h,t,M.Air)
  box(x,y,q,w,h,1,lit?M.Glow:M.Glass)
  for(const u of [x,x+w-1]) box(u,y,q,1,h,1,joinery)
  for(const v of [y,y+h-1]) box(x,v,q,w,1,1,joinery)
  for(let i=1;i<=bars;i++) box(x+round(i*(w-1)/(bars+1)),y,q,1,h,1,joinery)
  box(x,y+round(h*.66),q,w,1,1,joinery)
  box(x-1,y-1,0,w+2,1,2,trim)
  box(x-1,y+h,0,w+2,2,1,trim)
}

// Two flights around a landing. Each tread overlaps the next one, so a flight
// is a slab that carries itself. `h` is a multiple of four, two cells a rise.
function stairs({box},h,{w=12,tread=M.Plank,rail=M.Timber}={}) {
  const n=h/4, land=10, depth=land+3*n
  box(0,h-3,0,2*w,3,depth,M.Air)
  box(0,h/2-2,0,2*w,2,land,tread)
  for(const x of [0,2*w-2]) box(x,0,0,2,h/2-2,2,rail)
  for(let i=0;i<n;i++) {
    box(0,max(0,2*i-1),land+3*(n-1-i),w,i?3:2,3,tread)
    box(w,h/2+2*i-1,land+3*i,w,3,3,tread)
    if(i%2) {
      box(w-1,2*i+2,land+3*(n-1-i),1,7,1,rail)
      box(w,h/2+2*i+2,land+3*i,1,7,1,rail)
    }
  }
  return depth
}

function railing({box},x,y,z,length,color=M.Iron) {
  for(let i=0;i<length;i+=6) box(x+i,y,z,1,8,1,color)
  box(x+length-1,y,z,1,8,1,color)
  for(const h of [4,7]) box(x,y+h,z,length,1,1,color)
}

// One ring of a hollow round tower.
function ring({box},y,r,t,id) {
  for(let z=-r;z<=r;z++) {
    const w=round(sqrt(r*r-z*z)), q=r-t
    if(abs(z)>=q) { box(-w,y,z,2*w+1,1,1,id); continue }
    const v=round(sqrt(q*q-z*z))
    box(-w,y,z,w-v+1,1,1,id)
    box(v,y,z,w-v+1,1,1,id)
  }
}
function disc({box},y,r,h,id) {
  for(let z=-r;z<=r;z++) { const w=round(sqrt(r*r-z*z)); box(-w,y,z,2*w+1,h,1,id) }
}
// A lying barrel along X.
function barrel({box},x,y,z,r,length,id) {
  for(let j=-r;j<=r;j++) { const w=round(sqrt(r*r-j*j)); box(x,y+j,z-w,length,1,2*w+1,id) }
}

function streetLamp(g,x,z,arm=1) {
  const {box,lamp}=g.of(steel)
  box(x-1,0,z-1,4,4,4,M.Iron)
  box(x,4,z,2,42,2,M.TealDark)
  box(x-1,9,z-1,4,2,4,M.Yellow)
  box(min(x,x+arm*9),44,z,11,2,2,M.TealDark)
  box(x+arm*8-1,42,z-1,5,2,4,M.Iron)
  box(x+arm*8,41,z,3,1,2,M.Lamp)
  lamp(x+arm*8+1,38,z,8,0xffbf78)
}

// ---- furniture ---------------------------------------------------------------

const linen=[M.Blue,M.RedLight,M.Teal,M.Yellow,M.White]
function bed({box},x,z,seed) {
  box(x,0,z,10,2,18,M.Timber)
  box(x,2,z,10,2,18,M.White)
  box(x,4,z+5,10,1,13,linen[seed%5])
  box(x+1,4,z+1,8,1,3,M.Cream)
  box(x,2,z-1,10,7,1,M.Wood)
}
function table({box},x,z,w=12) {
  for(const u of [x,x+w-2]) for(const v of [z,z+6]) box(u,0,v,2,6,2,M.Timber)
  box(x-1,6,z-1,w+2,1,10,M.Plank)
  box(x+2,7,z+2,2,2,2,M.White)
  box(x+w-5,7,z+3,3,1,3,M.Teal)
  for(const u of [x+1,x+w-5]) {
    box(u,0,z+10,4,4,4,M.Wood)
    box(u,4,z+13,4,5,1,M.Wood)
  }
}
function cupboard({box},x,z,w=14,h=17) {
  box(x,0,z,w,h,5,M.Wood)
  for(let u=x;u<x+w-3;u+=5) box(u+1,2,z+5,3,h-4,1,M.Plank)
  box(x-1,h,z,w+2,1,6,M.Timber)
}
function stove({box},x,z) {
  box(x,0,z,9,8,7,M.Iron)
  box(x+1,2,z+7,5,3,1,M.Glow)
  box(x+6,3,z+7,2,2,1,M.Tin)
  box(x+1,8,z+1,3,2,3,M.Tin)
  box(x+6,8,z+1,2,14,2,M.Iron)
}
function sofa({box},x,z,id) {
  box(x,0,z,18,4,8,id)
  box(x,4,z,18,5,3,id)
  for(const u of [x,x+15]) box(u,4,z,3,3,8,id)
}
function room(g,x,z,w,d,seed) {
  const s=g.sub(x,0,z)
  g.box(x+8,0,z+round(d*.4),w-18,1,round(d*.4),[M.RedDark,M.Blue,M.TealDark][seed%3])
  if(seed%4===0) { bed(s,2,2,seed); cupboard(s,w-17,1) }
  else if(seed%4===1) { stove(s,2,1); table(s,w-20,12); cupboard(s,16,1,10,12) }
  else if(seed%4===2) { sofa(s,4,3,linen[seed%5]); table(s,w-19,10,10) }
  else { bed(s,w-13,2,seed); bed(s,2,2,seed+2); cupboard(s,16,1,9) }
}

// ---- Bridge Street, west side ------------------------------------------------

// Five storeys of brick with timber floors. Party walls and a spine wall carry
// the joists, so losing one of them brings the rooms down across the others.
function tenement(g,world) {
  const {box,beam,sub,lamp}=g, W=160, D=96, storey=24, floors=5, top=storey*floors
  const spine=-50, party=[0,53,106,W-3]
  box(0,0,1-D,W,1,D,M.Concrete)
  for(const z of [-2,1-D]) box(0,0,z,W,top+4,3,M.Brick)
  for(const x of [0,W-3]) box(x,0,1-D,3,top+4,D,M.Brick)
  // Behind the spine only studs and boards part one flat from the next.
  for(const x of party.slice(1,3)) {
    box(x,0,spine,3,top,-spine-2,M.Brick)
    box(x,0,4-D,2,top,D+spine-4,M.Wood)
    for(let z=4-D;z<spine;z+=8) box(x-1,0,z,4,top,2,M.Timber)
  }
  box(0,0,spine,W,top,3,M.RedDarkStone)
  box(-1,0,-2,W+2,6,4,M.Stone)
  for(let k=1;k<=floors;k++) {
    const y=k*storey
    for(let z=4-D;z<-3;z+=9) if(abs(z-spine)>3) box(3,y-4,z,W-6,2,2,M.Timber)
    box(3,y-2,4-D,W-6,2,D-6,k===floors?M.Roof:M.Plank)
    box(-1,y-2,0,W+2,2,2,M.CreamStone)
    box(-1,y-2,-D,W+2,2,2,M.Concrete)
  }
  // Doorways through the spine and the two inner walls.
  for(let k=0;k<floors;k++) {
    const y=k*storey+(k?0:1)
    for(const x of [22,72,130]) box(x,y,spine,10,18,3,M.Air)
    for(const x of [53,106]) box(x,y,-24,3,18,10,M.Air)
  }
  for(let k=0;k<floors;k++) {
    const y=k*storey
    for(let i=0;i<9;i++) {
      const x=8+i*17-(i>2?1:0)-(i>5?1:0)
      if(k===0) continue
      pane(g,x,y+5,9,13,{lit:(i*5+k*3)%7===0,joinery:M.White})
      pane(sub(0,0,1-D,2),-x-9,y+5,9,12,{joinery:M.TealDark,lit:(i+k*2)%6===0})
      if((i+2*k)%5===1) flowerBox(sub(x-1,y+3,2),11,i*7+k)
    }
    // Balconies on iron brackets over the street.
    if(k>1 && k<5) for(const x of [58,92]) {
      const u=x-5
      box(u,y-1,1,20,2,9,M.Concrete)
      for(const a of [u+2,u+16]) beam(a,y-8,1,a,y-2,8,M.Iron,2)
      railing(sub(u,y+1,9),0,0,0,20)
      for(const a of [u,u+19]) { box(a,y+5,2,1,1,7,M.Iron); box(a,y+8,2,1,1,7,M.Iron) }
    }
  }
  // Three shops at street level, with awnings, and the way up between them.
  const names=['ROPES','MARINE','TEA']
  for(let i=0;i<3;i++) {
    const x=party[i]+(i===1?6:5), w=party[i+1]-party[i]-(i===1?12:9), side=x+(i===1?0:w-13)
    box(x-2,1,-2,w+4,20,4,[M.TealDark,M.RedDark,M.Blue][i])
    box(x,3,-2,w,15,4,M.Air)
    box(x,3,-1,w,15,1,M.Glass)
    for(let u=x;u<x+w;u+=9) box(u,3,-1,1,15,1,M.Timber)
    box(side,1,-2,13,18,4,M.Air)
    sub(side,1,-1).door(0,0,0,13,18,'shop',[M.TealDark,M.RedDark,M.Blue][i])
    box(x-2,19,1,w+4,4,1,M.Cream)
    sign(sub(x+floor(w/2),19,2),names[i],1,M.Black)
    const cloth=[M.Teal,M.RedLight,M.Blue][i]
    for(let u=x-1;u<x+w+1;u++) {
      const id=(u>>2)&1?cloth:M.White
      for(let j=0;j<4;j++) box(u,18-j,1+j*3,1,1,4,id)
      box(u,14,13,1,2,1,id)
    }
    for(const u of [x-1,x+w]) beam(u,14,2,u,15,12,M.Iron)
    lamp(x+floor(w/2),15,-18,6,0xffc27d)
    box(x+floor(w/2)-5,20,-20,10,1,3,M.Lamp)
    // Counter, shelves and stock.
    box(x+4,1,-24,w-20,8,5,M.Wood)
    box(x+3,9,-25,w-18,1,7,M.Cream)
    for(const y of [4,10,16]) box(x+2,y,-47,w-6,1,6,M.Plank)
    for(let u=x+3;u<x+w-8;u+=4) for(const y of [5,11]) box(u,y,-45,2,2+(u+y)%3,3,linen[(u+y)%5])
  }
  for(let k=0;k<floors-1;k++) stairs(sub(68,k*storey,4-D),storey)
  box(68,1,4-D,24,1,28,M.Plank)
  box(74,0,1-D,12,19,3,M.Air)
  sub(85,1,1-D,2).door(0,0,0,12,18,'wood',M.TealDark)
  for(let k=1;k<floors;k++) {
    const s=sub(0,k*storey,0)
    room(s,5,-46,46,42,k*3)
    room(s,58,-46,46,42,k*3+1)
    room(s,111,-46,44,42,k*3+2)
    room(s,5,-90,46,38,k*3+3)
    room(s,111,-90,44,38,k*3+5)
  }
  for(const k of [1,3]) lamp(80,k*storey+16,-22,6,0xffb96b)
  // Parapet, chimney stacks and a water tank on the roof.
  for(const z of [0,1-D]) box(-1,top+4,z-1,W+2,2,4,M.CreamStone)
  for(const x of [-1,W-2]) box(x,top+4,1-D,4,2,D,M.CreamStone)
  for(const x of [28,54,107]) {
    box(x,top,-54,8,24,16,M.Brick)
    box(x-1,top+22,-55,10,2,18,M.CreamStone)
    for(const z of [-51,-46,-41]) box(x+3,top+24,z,2,5,2,M.RedLightStone)
  }
  for(const x of [120,136]) for(const z of [-30,-16]) box(x,top,z,2,8,2,M.Iron)
  box(118,top+8,-32,22,2,20,M.Timber)
  const tank=sub(129,0,-22)
  for(let y=top+10;y<top+24;y++) ring(tank,y,9,2,(y-top)%6===4?M.Iron:M.Wood)
  disc(tank,top+24,10,1,M.Roof)
  disc(tank,top+25,6,1,M.Roof)
  ivy(sub(4,60,2),7,30)
  facing(world,g.at,W,top+30,D)
}

// A half-timbered pub that leans on nobody.
function pub(g,world) {
  const {box,beam,sub,lamp}=g, W=48, D=90, storey=26
  box(0,0,1-D,W,1,D,M.Stone)
  for(const z of [-2,1-D]) box(0,0,z,W,storey*2,3,M.WhiteStone)
  for(const x of [0,W-3]) box(x,0,1-D,3,storey*2,D,M.WhiteStone)
  box(-1,0,-2,W+2,7,4,M.Stone)
  box(3,storey-4,4-D,W-6,1,D-6,M.Plank)
  for(let z=6-D;z<-3;z+=11) box(3,storey-3,z,W-6,3,3,M.Timber)
  box(3,storey,4-D,W-6,1,D-6,M.Plank)
  box(21,0,-46,4,storey,4,M.Timber)
  // Black timber frame, standing proud of the plaster.
  for(const y of [7,24,49]) box(-1,y,1,W+2,2,1,M.Timber)
  for(const x of [-1,14,32,W-1]) box(x,7,1,2,44,1,M.Timber)
  for(const [x,s] of [[1,1],[46,-1]]) beam(x,26,1,x+s*11,46,1,M.Timber,2)
  for(const side of [0,1]) for(let z=-10;z>-D+8;z-=16) box(side?W:-1,7,z,1,44,2,M.Timber)
  pane(g,4,9,9,12,{joinery:M.RedDark,lit:true})
  pane(g,35,9,9,12,{joinery:M.RedDark,lit:true})
  for(const x of [4,20,35]) pane(g,x,31,9,13,{joinery:M.RedDark})
  box(18,1,-2,12,19,4,M.Air)
  sub(18,1,0).door(0,0,0,12,19,'wood',M.RedDark)
  for(const z of [-30,-62]) for(const y of [9,31]) pane(sub(W-1,0,z,1),0,y,12,12,{joinery:M.RedDark,lit:y===9})
  // Steep tiled roof with the gable over the street.
  for(let x=-3;x<W+3;x++) {
    const h=floor((W/2+3-abs(x-W/2+.5))*.86)
    box(x,storey*2+h-2,-D,1,3,D+4,M.RedDarkStone)
    if(x>=0 && x<W && h>1) for(const z of [-2,1-D]) box(x,storey*2,z,1,h-1,3,M.WhiteStone)
  }
  for(let z=6-D;z<0;z+=22) {
    box(3,storey*2,z,W-6,2,2,M.Timber)
    box(23,storey*2+2,z,2,18,2,M.Timber)
  }
  pane(g,20,storey*2+3,8,9,{joinery:M.RedDark,lit:true})
  box(5,storey*2-8,-60,9,42,9,M.Brick)
  box(4,storey*2+34,-61,11,2,11,M.CreamStone)
  // Hanging sign with an anchor.
  beam(23,29,1,23,29,12,M.Iron)
  box(22,17,4,3,12,9,M.TealDark)
  for(const x of [21,25]) { box(x,19,8,1,7,1,M.Yellow); box(x,19,6,1,1,5,M.Yellow); box(x,24,7,1,1,3,M.Yellow) }
  // Bar with taps and shelves, tables, a dartboard and a piano.
  box(28,1,-60,5,8,40,M.Timber)
  box(27,9,-61,7,1,42,M.Wood)
  for(let z=-56;z<-24;z+=9) { box(30,10,z,1,4,1,M.Yellow); box(24,1,z,3,5,3,M.Wood); box(23,6,z-1,5,1,5,M.RedDark) }
  for(const y of [6,11,16]) {
    box(W-7,y,-60,4,1,40,M.Plank)
    for(let z=-59;z<-22;z+=3) box(W-6,y+1,z,2,3,1,[M.TealLight,M.Wood,M.RedDark,M.Glass][(z+y+90)%4])
  }
  for(const z of [-18,-74]) table(sub(5,1,z),0,0)
  for(const x of [6,16,26]) drum(sub(x,1,-86),0,0,0,M.Wood)
  box(3,11,-40,1,7,7,M.Black)
  box(4,13,-38,1,3,3,M.RedLight)
  box(4,1,-58,6,11,14,M.Timber)
  box(10,8,-58,3,1,14,M.White)
  for(let i=0;i<14;i+=3) box(10,9,-57+i,2,1,1,M.Black)
  box(10,9,-51,1,1,1,M.Tail)
  lamp(15,17,-30,7,0xffa95c)
  lamp(15,17,-66,6,0xffa95c)
  for(const z of [-31,-67]) { box(13,20,z,5,1,5,M.Glow); box(15,21,z+2,1,1,1,M.Iron) }
  stairs(sub(4,1,-88),storey-2,{w:9})
  bed(sub(6,storey+1,-24),0,0,3)
  cupboard(sub(24,storey+1,-28),0,0)
  sofa(sub(20,storey+1,-70),0,0,M.TealDark)
  facing(world,g.at,W,76,D)
}

// Two storeys of posts and boards. It burns down to its brick footing.
function ropeLoft(g,world) {
  const {box,beam,sub,lamp}=g, W=104, D=92, eaves=50
  box(0,0,1-D,W,1,D,M.Stone)
  for(const z of [-2,1-D]) box(0,0,z,W,8,3,M.Brick)
  for(const x of [0,W-3]) box(x,0,1-D,3,8,D,M.Brick)
  const xs=[0,25,50,75,W-4], zs=[-3,-32,-61,1-D]
  for(const x of xs) for(const z of zs) box(x,0,z,4,eaves,4,M.Timber)
  for(const z of zs) for(const y of [22,eaves-4]) box(0,y,z,W,4,4,M.Timber)
  for(const x of xs) for(const y of [22,eaves-4]) box(x,y,1-D,4,4,D,M.Timber)
  for(let x=4;x<W-4;x+=8) box(x,24,1-D,2,2,D,M.Timber)
  box(1,26,2-D,W-2,1,D-2,M.Plank)
  box(6,26,-88,24,1,28,M.Air)
  stairs(sub(6,1,-88),28,{w:9}) // Its hole reaches through the boards.
  // Board and batten walls, tarred at the bottom.
  for(let x=0;x<W;x++) for(const z of [0,1-D]) {
    box(x,8,z,1,eaves-8,1,x%7===3?M.TealDark:M.Teal)
  }
  for(let z=1-D;z<=0;z++) for(const x of [0,W-1]) box(x,8,z,1,eaves-8,1,(z+D)%7===3?M.TealDark:M.Teal)
  for(const x of [8,33,83]) {
    pane(g,x,11,12,9,{t:1,joinery:M.White,trim:M.White})
  }
  for(const x of [8,33,58,83]) pane(g,x,31,12,11,{t:1,joinery:M.White,trim:M.White,lit:x===58})
  for(const z of [-24,-54,-84]) for(const y of [11,31]) for(const side of [0,1])
    pane(side ? sub(W-1,0,z+12,1) : sub(0,0,z,3),0,y,12,10,{t:1,joinery:M.White,trim:M.White})
  box(54,1,-3,18,21,5,M.Air)
  sub(54,1,0).door(0,0,0,18,21,'barn',M.White)
  // Gambrel roof on trusses, with a hoist beam over the doors.
  const rise=x=>{ const u=min(x,W-1-x); return u<0 ? round(u*1.4) : u<18 ? round(u*1.1) : 20+round((u-18)*.42) }
  for(let x=-4;x<W+4;x++) {
    const h=rise(x), lift=max(1,abs(rise(x)-rise(x+(x<W/2?-1:1))))
    box(x,eaves+h-lift,-D-1,1,lift+1,D+4,(x&7)===0?M.Slate:M.Roof)
    if(x>=0 && x<W && h>lift) for(const z of [0,1-D]) box(x,eaves,z,1,h-lift,1,x%7===3?M.TealDark:M.Teal)
  }
  for(const z of zs) {
    box(18,eaves+16,z,W-36,3,3,M.Timber)
    for(const s of [0,1]) beam(s?W-6:4,eaves,z,s?W-19:17,eaves+16,z,M.Timber,3)
    box(50,eaves+19,z,3,14,3,M.Timber)
  }
  box(50,eaves+22,-6,4,4,20,M.Timber)
  box(51,eaves+4,10,1,18,1,M.Iron)
  box(49,eaves+1,8,5,3,5,M.Iron)
  pane(g,46,eaves+5,12,12,{t:1,joinery:M.White,trim:M.White})
  // Rope walk: coils, spools, nets and tar barrels.
  for(const [x,z,s] of [[40,-20,0],[52,-20,1],[80,-22,0],[90,-26,1],[84,-50,0],[44,-78,1],[60,-80,0]]) {
    const c=sub(x,1,z)
    for(let y=0;y<4+3*s;y++) ring(c,y,5-(y&1),2,s?M.Cream:M.Plank)
  }
  for(const x of [38,58,78]) for(let k=0;k<3;k++) {
    const c=sub(x,27,-26-k*20)
    for(const y of [0,8]) disc(c,y,6,1,M.Wood)
    disc(c,1,4,7,[M.Cream,M.TealLight,M.RedLight][(x+k)%3])
  }
  bench(sub(34,1,-62),0,0,30)
  for(const [x,z] of [[94,-70],[94,-80],[84,-84]]) drum(sub(x,1,z),0,0,0,M.Black)
  for(let i=0;i<3;i++) crate(sub(70+i*10,27,-86),0,0,0)
  lamp(52,20,-46,8,0xffb35f)
  box(50,21,-48,6,1,3,M.Lamp)
  facing(world,g.at,W,eaves+32,D)
}

// ---- east side of the street -------------------------------------------------

// Three decks of cast concrete on slender columns. Take out a row of them and
// the decks pancake.
const DECK=28
function parked(g,x,y,z,paint,seed) {
  const {box}=g.of(steel)
  // A small car out of the same cells as the building, nose towards -Z.
  for(const u of [0,11]) for(const v of [4,24]) { box(x+u,y,z+v,3,5,5,M.Rubber); box(x+u,y+2,z+v+2,3,1,1,M.Tin) }
  box(x+1,y+2,z+1,12,2,32,M.Iron)
  box(x,y+4,z,14,4,34,paint)
  box(x+1,y+8,z+10,12,5,16,M.Glass)
  box(x+1,y+13,z+11,12,1,14,paint)
  for(const u of [1,12]) for(const v of [10,18,25]) box(x+u,y+8,z+v,1,5,1,paint)
  for(const u of [1,11]) { box(x+u,y+5,z-1,2,2,1,M.Lamp); box(x+u,y+5,z+34,2,2,1,M.Tail) }
  box(x+4,y+4,z-1,6,2,1,M.Black)
  if(seed%3===0) { box(x+2,y+14,z+12,1,1,12,M.Iron); box(x+11,y+14,z+12,1,1,12,M.Iron); box(x+2,y+15,z+13,10,3,8,M.Wood) }
}
function garage(g,world) {
  const {box,beam,sub,lamp}=g.of(masonry), W=208, D=200, decks=3
  const xs=[2,42,82,122,162,200], zs=[2,40,78,116,154,192]
  for(const x of xs) for(const z of zs) {
    box(x-1,0,z-1,8,2,8,M.Stone)
    box(x,0,z,6,DECK*decks,6,M.Concrete)
    box(x,2,z,6,3,6,M.Yellow)
  }
  for(let k=1;k<=decks;k++) {
    const y=k*DECK
    for(const z of zs) box(0,y-6,z+1,W,3,4,M.Concrete)
    box(0,y-3,0,W,3,D,M.Concrete)
    for(const z of [0,D-2]) {
      box(0,y,z,W,7,2,M.Concrete)
      box(0,y+7,z,W,1,2,k===decks?M.Tin:M.Yellow)
    }
    for(const x of [0,W-2]) {
      box(x,y,0,2,7,D,M.Concrete)
      box(x,y+7,0,2,1,D,k===decks?M.Tin:M.Yellow)
    }
    for(let x=6;x<W-8;x+=16) box(x,y+2,-1,8,3,1,M.TealDark)
  }
  // One ramp a storey along the east side, all in the same direction. Cars
  // cross the deck to reach the next one.
  for(let k=0;k<decks;k++) {
    const y=k*DECK, from=44
    box(166,y+DECK-6,44,32,6,112,M.Air)
    for(let i=0;i<DECK;i++) {
      const z=from+i*4
      box(168,y+max(0,i-2),z,30,min(i+1,3),4,M.Concrete)
      if(i>5) for(const x of [168,197]) box(x,y+i+1,z,1,5,4,M.Yellow)
    }
    // The lowest ramp has uprights, the others hang between the columns.
    if(!k) for(const z of [74,96,118]) box(181,0,z,4,floor((z-from)/4)-2,4,M.Concrete)
  }
  // Numbered decks, lamps in the ceilings and parked cars.
  for(let k=0;k<decks;k++) for(const [x,z] of [[62,60],[62,138],[142,98]]) {
    box(x-10,k*DECK+24,z,22,1,3,M.Lamp)
    if(k<2) lamp(x,k*DECK+18,z,8,0xffeccb)
  }
  const paints=[M.RedLight,M.Teal,M.Cream,M.Blue,M.Orange,M.TealDark,M.White]
  let n=0
  for(let k=0;k<=decks;k++) for(const z of [6,82,158]) for(let i=0;i<6;i++) {
    const seed=(i*37+z*11+k*53)%17
    if(seed>(k===decks?5:7) || (k===0 && z===158 && i<3)) continue
    if(xs.some(x=>abs(x+3-(20+i*20.4+7))<10 && k<decks)) continue
    parked(g,round(20+i*20.4),k*DECK,z,paints[n++%7],seed)
  }
  // Stair and lift tower at the street corner, all brick and glass.
  const t=sub(0,0,D-46)
  t.box(-14,0,0,40,DECK*3+34,3,M.Cream)
  t.box(-14,0,43,40,DECK*3+34,3,M.Cream)
  t.box(-14,0,0,3,DECK*3+34,46,M.Cream)
  t.box(23,0,3,3,DECK*3+34,40,M.Cream)
  t.box(-11,0,3,34,DECK*3,40,M.Air)
  for(let k=0;k<3;k++) {
    if(k) t.box(-11,k*DECK-2,3,34,2,40,M.Concrete)
    stairs(t.sub(-6,k*DECK,3),DECK,{w:12,tread:M.Concrete,rail:M.Yellow})
  }
  t.box(-11,DECK*3-2,34,34,2,9,M.Concrete)
  for(let k=0;k<4;k++) {
    t.box(23,k*DECK,32,3,19,11,M.Air)
    t.box(-14,k*DECK+6,10,3,15,28,M.Glass)
    for(const z of [10,19,28,37]) t.box(-14,k*DECK+6,z,3,15,1,M.TealDark)
  }
  t.box(-6,0,43,12,19,3,M.Air)
  t.sub(-6,0,44).door(0,0,0,12,19,'steel',M.TealDark)
  t.box(-16,DECK*3+34,-2,44,3,50,M.Roof)
  t.box(-15,DECK*3+10,12,1,22,22,M.Blue)
  // A large P, read from the street.
  const p=t.sub(-16,DECK*3+13,23,3)
  p.box(-5,0,0,4,16,1,M.White)
  p.box(-1,7,0,6,3,1,M.White)
  p.box(-1,13,0,6,3,1,M.White)
  p.box(4,8,0,3,7,1,M.White)
  // Entrance: booth, barrier and height gauge.
  box(-2,DECK-4,96,2,4,56,M.Yellow)
  for(let z=96;z<152;z+=8) box(-2,DECK-4,z,2,4,4,M.Black)
  box(-6,0,146,10,1,10,M.Concrete)
  box(-5,1,147,8,14,8,M.Teal)
  box(-6,6,148,1,7,6,M.Glass)
  box(-6,15,146,10,1,10,M.Cream)
  box(-4,0,140,3,9,3,M.Iron)
  box(-3,9,104,2,2,39,M.White)
  for(let z=104;z<138;z+=10) box(-3,9,z,2,2,5,M.Red)
  world.building(g.at[0],0,g.at[1],W,DECK*3+37,D)
}

// ---- viaduct -----------------------------------------------------------------

// Seven spans of brick on piers. A span leans on its neighbours.
const PIERS=[44,116,188,260,332,404,476,548], CROWN=62
function viaduct(plot,world) {
  const g=plot.of(masonry)
  const {box,beam,sub}=g, Z=288, D=40, r=29
  box(0,0,Z,37,CROWN,D,M.Stone)
  box(556,0,Z,20,CROWN,D,M.Stone)
  for(const x of PIERS) {
    box(x-8,0,Z-1,17,6,D+2,M.Slate)
    box(x-7,0,Z,15,28,D,M.Stone)
    box(x-8,26,Z-1,17,3,D+2,M.Cream)
  }
  for(let i=0;i<7;i++) {
    const mid=(PIERS[i]+PIERS[i+1])/2
    for(let x=PIERS[i]-7;x<=PIERS[i+1]+7;x++) {
      const u=abs(x-mid), open=u>r ? 28 : 28+floor(sqrt(r*r-u*u))
      box(x,open,Z,1,CROWN-open,D,M.Stone)
      if(u<=r) box(x,open,Z,1,min(3,CROWN-open),D,M.Brick)
      if(u<=r+3) for(const z of [Z-1,Z+D]) {
        const y=floor(sqrt(max(0,(r+3)**2-u*u)))+28
        const low=u>r ? 28 : open
        if(y>low) box(x,low,z,1,y-low,1,(x+100*i)%5?M.Brick:M.Cream)
      }
    }
  }
  box(0,CROWN,Z-2,576,4,D+4,M.Stone)
  for(const z of [Z-2,Z+D]) {
    box(0,CROWN+4,z,576,7,2,M.Stone)
    box(0,CROWN+11,z-(z<Z?1:0),576,2,3,M.Cream)
    for(const x of PIERS) box(x-4,CROWN+4,z-(z<Z?1:0),9,12,3,M.Slate)
  }
  box(0,CROWN+4,Z+4,576,1,D-8,M.Gravel)
  for(let x=2;x<574;x+=7) box(x,CROWN+5,Z+7,3,1,26,M.Timber)
  for(const z of [Z+12,Z+26]) box(0,CROWN+6,z,576,1,2,M.Steel)
  for(const x of [0,572]) {
    box(x,CROWN+6,Z+8,4,8,24,M.Timber)
    for(const z of [Z+11,Z+25]) box(x?x-3:4,CROWN+8,z,3,4,4,M.Iron)
    box(x+(x?-1:4),CROWN+9,Z+18,1,3,4,M.Tail)
  }
  // Drains, wall ties and moss on the piers.
  for(const [i,x] of PIERS.entries()) {
    box(x-1,8,Z-2,2,CROWN-8,1,M.Iron)
    for(const y of [14,34]) { box(x-5,y,Z+D,3,3,1,M.Iron); box(x+3,y,Z+D,3,3,1,M.Iron) }
    if(i%2) box(x-7,1,Z+D,15,4+i,1,M.Moss)
  }
  for(const [x,text] of [[296,'COPPER MOLE']]) {
    box(x-34,CROWN-9,Z-3,68,9,1,M.TealDark)
    sign(sub(x,CROWN-7,Z-4,2),text,1,M.Cream)
    box(x-34,CROWN-9,Z+D+2,68,9,1,M.TealDark)
    sign(sub(x,CROWN-7,Z+D+3),text,1,M.Cream)
    for(const u of [x-30,x+28]) { box(u,CROWN-4,Z-2,2,2,2,M.Iron); box(u,CROWN-4,Z+D,2,2,2,M.Iron) }
  }
  world.building(0,0,Z,576,CROWN+14,D)
}

function wheels({box},x,y,z,n,gap,r) {
  for(let i=0;i<n;i++) for(const s of [-7,7]) for(let j=-r;j<=r;j++) {
    const w=round(sqrt(r*r-j*j))
    box(x+i*gap-w,y+r+j,z+s,2*w+1,1,2,abs(j)<2?M.Tin:M.Iron)
  }
  for(let i=0;i<n;i++) box(x+i*gap,y+r,z-7,1,1,15,M.Steel)
}
function train(plot) {
  const g=plot.of(steel)
  const {box,sub}=g, y=CROWN+7, z=308
  // Tank engine, heading west.
  wheels(g,132,y,z,3,13,5)
  box(120,y+7,z-9,66,3,19,M.RedDark)
  box(118,y+4,z-9,2,6,19,M.Red)
  barrel(g,124,y+18,z,8,38,M.TealDark)
  for(const x of [130,142,154]) barrel(g,x,y+18,z,9,2,M.Yellow)
  barrel(g,120,y+18,z,8,4,M.Iron)
  box(119,y+16,z-2,1,4,5,M.Tin)
  for(const s of [-13,7]) box(132,y+10,z+s,30,10,6,M.TealDark)
  box(126,y+26,z-3,7,9,7,M.Iron)
  box(125,y+35,z-4,9,2,9,M.Black)
  box(143,y+26,z-3,7,5,7,M.Yellow)
  box(162,y+10,z-10,22,2,21,M.TealDark)
  for(const x of [162,182]) for(const s of [-10,9]) box(x,y+12,z+s,2,19,2,M.TealDark)
  for(const s of [-10,9]) box(162,y+12,z+s,22,7,2,M.TealDark)
  box(160,y+31,z-12,27,2,25,M.Cream)
  box(162,y+12,z-8,4,13,17,M.Iron)
  box(166,y+14,z-3,1,5,7,M.Glow)
  box(116,y+9,z-7,2,3,3,M.Lamp)
  box(116,y+9,z+5,2,3,3,M.Lamp)
  // Coal, sawn timber and an oil tank behind it.
  const wagon=(x,w)=>{
    box(x-6,y+8,z-1,6,2,3,M.Iron)
    wheels(g,x+9,y,z,2,w-18,3)
    box(x,y+6,z-9,w,3,19,M.Timber)
  }
  wagon(194,52)
  for(const s of [-9,8]) box(194,y+9,z+s,52,11,2,M.Wood)
  for(const x of [194,244]) box(x,y+9,z-9,2,11,19,M.Wood)
  for(let i=0;i<5;i++) box(197+i*3,y+9+i*3,z-7+i,46-i*6,3,15-2*i,M.Black)
  wagon(254,56)
  for(let i=0;i<4;i++) for(let j=0;j<5;j++) box(256,y+9+i*4,z-9+j*4,52,3,3,(i+j)%2?M.Plank:M.Wood)
  for(const x of [264,296]) box(x,y+9,z-10,2,17,21,M.Iron)
  wagon(320,56)
  barrel(g,322,y+19,z,9,52,M.RedLight)
  for(const x of [328,346,364]) barrel(g,x,y+19,z,10,2,M.Iron)
  box(343,y+28,z-3,8,4,7,M.Iron)
  for(const x of [330,362]) box(x,y+9,z-6,5,3,13,M.Iron)
}

// ---- south-west: power -------------------------------------------------------

function boilerHouse(plot,world) {
  const g=plot.of(masonry)
  const {box,beam,sub,lamp}=g, W=148, D=84, H=62
  box(0,0,1-D,W,1,D,M.Concrete)
  for(const z of [-3,1-D]) box(0,0,z,W,H,4,M.Brick)
  for(const x of [0,W-4]) box(x,0,1-D,4,H,D,M.Brick)
  box(-1,0,-3,W+2,7,5,M.Stone)
  for(let i=0;i<=6;i++) {
    const x=min(W-6,i*24)
    box(x,0,1,6,H-4,2,M.RedDark)
    box(x-1,H-6,1,8,3,3,M.Cream)
    box(x,0,-D,6,H-4,1,M.RedDark)
  }
  // Tall arched windows, bent iron and small panes.
  const arch=(s,x,y,w,h)=>{
    for(let i=0;i<w;i++) {
      const u=i-(w-1)/2, up=floor(sqrt((w/2)**2-u*u)), tall=h+up
      s.box(x+i,y,-3,1,tall,4,M.Air)
      s.box(x+i,y,-1,1,tall,1,i%4===0?M.TealDark:M.Glass)
      for(let v=5;v<tall;v+=6) s.box(x+i,y+v,-1,1,1,1,M.TealDark)
      s.box(x+i,y+tall,-3,1,2,5,M.Cream)
    }
    s.box(x-1,y-2,-3,w+2,2,5,M.Cream)
  }
  for(let i=0;i<6;i++) if(i!==2) arch(g,8+i*24,14,14,24)
  for(let i=0;i<6;i++) arch(sub(W-1,0,1-D,2),8+i*24,14,14,24)
  for(const s of [sub(W-1,0,-14,1),sub(0,0,-62,3)]) arch(s,0,14,14,24)
  box(54,1,-3,18,26,5,M.Air)
  sub(54,1,0).door(0,0,0,18,26,'gate',M.TealDark)
  box(50,28,0,26,3,3,M.Cream)
  sub(63,34,1).box(-24,0,0,48,9,1,M.TealDark)
  sign(sub(63,36,2),'STEAM CO',1,M.Yellow)
  // Steel trusses under a shallow roof, and a glazed lantern along the ridge.
  const rise=z=>round((D/2-abs(z+D/2-.5))*.42)
  for(let z=-D-2;z<=3;z++) {
    const y=H+max(-1,rise(z)), glass=abs(z+D/2)<10
    box(-2,y,z,W+4,2,1,glass?M.Glass:(z&7)?M.Tin:M.Steel)
    if(z>1-D && z<0 && rise(z)>0) for(const x of [0,W-4]) box(x,H,z,4,rise(z),1,M.Brick)
  }
  for(let x=12;x<W-6;x+=24) {
    box(x,H-3,4-D,3,3,D-7,M.Steel)
    for(const s of [0,1]) beam(x,H,s?-5:7-D,x,H+16,s?-D/2+2:-D/2-2,M.Steel,3)
    box(x,H,-D/2-1,3,17,3,M.Steel)
    for(const s of [-1,1]) beam(x,H,-D/2+s*4,x,H+9,-D/2+s*18,M.Iron,2)
    box(x,H,1-D+3,3,2,D-6,M.Steel)
    box(x-1,H,-D/2-10,5,18,2,M.Steel)
    box(x-1,H,-D/2+9,5,18,2,M.Steel)
  }
  // Two shell boilers in brick settings with fire doors and gauges.
  for(const z of [-26,-56]) {
    box(84,1,z-14,54,12,29,M.Brick)
    barrel(g,82,20,z,12,58,M.Iron)
    for(const x of [90,106,122]) barrel(g,x,20,z,13,2,M.Steel)
    disc(sub(0,0,0),0,0,1,M.Concrete)
    for(const s of [-6,3]) { box(81,12,z+s,1,6,6,M.Black); box(80,14,z+s+2,1,3,3,M.Ember) }
    box(80,24,z-2,2,5,5,M.White)
    box(100,32,z-2,5,14,5,M.TealDark)
    box(100,44,z-2,42,5,5,M.TealDark)
  }
  // The flue runs west, through the gable and into the stack.
  box(140,40,-64,8,14,46,M.Brick)
  box(W-4,10,-52,4,22,16,M.Brick)
  box(138,8,-52,10,40,16,M.Brick)
  // Generator with a flywheel, switchboard and a gantry around it.
  box(18,1,-60,36,5,26,M.Concrete)
  barrel(g,20,17,-47,10,18,M.TealDark)
  for(const x of [20,28,36]) barrel(g,x,17,-47,11,2,M.Yellow)
  box(38,16,-48,10,3,3,M.Steel)
  const fly=sub(47,17,-47)
  for(let j=-14;j<=14;j++) { const w=round(sqrt(196-j*j)); if(17+j>5) fly.box(0,j,-w,3,1,2*w+1,abs(j)>10||w>10?M.RedDarkMetal:M.Iron) }
  box(8,1,-78,46,24,4,M.Black)
  for(let x=12;x<50;x+=8) { box(x,14,-74,4,4,1,M.White); box(x,8,-74,2,3,1,M.Tin); box(x+3,20,-74,2,2,1,M.Lamp) }
  box(8,36,-80,46,2,10,M.Iron)
  for(const x of [8,30,52]) box(x,25,-78,2,11,2,M.Iron)
  railing(sub(8,38,-71),0,0,0,46,M.Yellow)
  // Coal beside the grates.
  for(let i=0;i<6;i++) box(58+i,1+2*i,-72+i*2,18-2*i,2,54-4*i,M.Black)
  for(const [x,z] of [[37,-22],[61,-42],[109,-41]]) { lamp(x,42,z,10,0xffc58a); box(x-2,46,z-2,5,1,5,M.Lamp); box(x,47,z,1,H-50,1,M.Iron) }
  world.building(plot.at[0]-W+1,0,plot.at[1],W,H+20,D)
}

// A brick stack 19 m tall. Notch one side and it goes the way you want.
function chimney(plot,world) {
  const g=plot.of(masonry), {box,sub}=g, base=22, top=150
  box(-18,0,-18,37,base,37,M.Brick)
  box(-12,1,-12,25,base-1,25,M.Air)
  box(-20,0,-20,41,5,41,M.Stone)
  box(-19,base-3,-19,39,3,39,M.Cream)
  box(-14,base-1,-14,29,2,29,M.Brick)
  box(-8,base-1,-8,17,2,17,M.Air)
  for(let y=base;y<top;y++) {
    const r=14-floor((y-base)/29), course=(y-base)%26
    ring(g,y,r+(course===25?1:0),course===25?4:3,course===25?M.Cream:course>21?M.RedDark:M.Brick)
  }
  for(let y=top-9;y<top;y++) ring(g,y,11+floor((y-top+9)/4),4,(y-top)%4===-1?M.Cream:M.RedDark)
  for(let y=base;y<top-10;y++) {
    const r=14-floor((y-base)/29)
    if(y%3===0) box(-2,y,r+1,5,1,2,M.Iron)
  }
  for(const [k,id] of [M.White,M.RedLight,M.White].entries()) for(let j=0;j<7;j++) ring(g,102+k*7+j,14-floor((102+k*7+j-base)/29),2,id)
  box(-6,1,16,13,14,4,M.Air)
  sub(-6,1,18).door(0,0,0,13,14,'steel',M.Iron)
  world.building(plot.at[0]-20,0,plot.at[1]-20,41,top,41)
}

// The bell hangs on four shoes inside its guide frame.
const FEET=[[-23,-23],[19,-23],[-23,19],[19,19]]
function gasholder(plot,world) {
  const g=plot.of(steel), {box,beam,sub}=g, R=40, top=92, n=10
  const at=k=>[round(R*[1,.809,.309,-.309,-.809,-1,-.809,-.309,.309,.809][k%n]),round(R*[0,.588,.951,.951,.588,0,-.588,-.951,-.951,-.588][k%n])]
  for(let k=0;k<n;k++) {
    const [x,z]=at(k), [u,v]=at(k+1)
    box(x-3,0,z-3,7,3,7,M.Concrete)
    box(x-1,3,z-1,3,top-3,3,M.TealDark)
    box(x-2,top,z-2,5,3,5,M.Yellow)
    for(const y of [32,62,top-3]) beam(x,y,z,u,y,v,M.Teal,2)
    beam(x,32,z,u,62,v,M.Steel)
    beam(u,62,v,x,top-3,z,M.Steel)
  }
  for(const [x,z] of FEET) {
    box(x-2,0,z-2,8,9,8,M.Brick)
    box(x-1,9,z-1,6,2,6,M.Concrete)
    box(x,11,z,4,9,4,M.Iron)
    box(x,11,z,4,6,4,M.Yellow)
  }
  // Riveted shell with a crown of thin plate.
  for(const r of [33,23,13]) ring(g,20,r,2,M.Steel)
  for(const s of [-23,-22,19,20]) { box(s+1,20,-28,2,2,57,M.Steel); box(-28,20,s+1,57,2,2,M.Steel) }
  disc(g,21,33,1,M.Iron)
  for(let y=22;y<66;y++) ring(g,y,33,1,y%11===0?M.Iron:y>38 && y<51 ? M.Cream : M.Blue)
  for(let i=0;i<7;i++) disc(g,66+i,33-i*(i<3?2:4),1,i%2?M.Blue:M.Tin)
  for(let k=0;k<12;k++) {
    const a=k*Math.PI/6
    box(round(31*Math.cos(a)),22,round(31*Math.sin(a)),1,44,1,M.Steel)
  }
  for(const s of [sub(0,40,33),sub(0,40,-33,2)]) {
    s.box(-19,0,0,38,9,1,M.Yellow)
    for(const x of [-18,16]) s.box(x,3,-7,2,2,7,M.Iron)
    sign(s.sub(0,2,1),'TOWN GAS',1,M.Black)
  }
  box(-1,0,30,3,20,3,M.Tin)
  world.building(plot.at[0]-R,0,plot.at[1]-R,2*R+1,top+3,2*R+1)
}

function coalYard(g) {
  const {box,beam}=g
  for(let i=0;i<13;i++) {
    const w=54-4*i, d=46-3*i
    box(28-(w>>1)+(i*7)%3,i*2,24-(d>>1)+(i*5)%3,w,2,d,M.Black)
  }
  box(-2,0,-4,2,12,56,M.Timber)
  box(-2,0,-6,62,12,2,M.Timber)
  for(let x=0;x<60;x+=12) box(x,0,-7,3,14,2,M.Wood)
  // A belt from the quay up to the bunker door.
  for(const [x,y] of [[70,12],[70,26]]) { box(x,0,y,2,22+(26-y),2,M.Steel); box(x+8,0,y,2,22+(26-y),2,M.Steel) }
  beam(70,20,30,70,40,-4,M.Steel,3)
  beam(78,20,30,78,40,-4,M.Steel,3)
  for(let i=0;i<34;i+=2) box(71,21+round(i*.6),29-i,8,1,3,M.Rubber)
}

// ---- south-east: timber and steel --------------------------------------------

function timberShed(g,world) {
  const {box,beam,sub,lamp}=g, W=112, D=82, eaves=34
  const xs=[0,27,54,81,W-4], zs=[0,26,52,D-4]
  for(const x of xs) for(const z of zs) {
    box(x-1,0,z-1,6,3,6,M.Stone)
    box(x,3,z,4,eaves-3,4,M.Timber)
    for(const s of [-1,1]) if(x+s*10>=0 && x+s*10<W) beam(x+1,eaves-10,z+1,x+1+s*9,eaves,z+1,M.Timber,2)
  }
  for(const z of zs) box(0,eaves,z,W,4,4,M.Timber)
  for(const x of xs) box(x,eaves,0,4,4,D,M.Timber)
  // Sawn boards for a roof, some of them replaced with tin.
  for(let z=-5;z<D+5;z++) {
    const h=round((D/2+5-abs(z-D/2+.5))*.55)-2, lift=max(1,h-round((D/2+5-abs((z<D/2?z-1:z+1)-D/2+.5))*.55)+2)
    for(let x=-4;x<W+4;x+=12) box(x,eaves+4+h-lift,z,12,lift+1,1,((x+4)/12+(z>>3))%7===3?M.Tin:(x/12&1)?M.Plank:M.Wood)
  }
  for(const x of xs) {
    box(x,eaves+4,D/2-1,3,21,3,M.Timber)
    for(const s of [0,1]) beam(x,eaves+4,s?D-6:4,x,eaves+21,s?D/2+4:D/2-4,M.Timber,3)
  }
  // Plank racks along the back wall and a saw bench in the middle.
  for(const z of [58,70]) for(const x of [4,31,58,85]) {
    for(const y of [0,10,20]) {
      box(x,y,z,22,1,9,M.Timber)
      for(let j=0;j<3;j++) box(x+1+((x+y+j)%2),y+1+j*2,z+1,20,2,7,(x+y+j)%3?M.Plank:M.Wood)
    }
    for(const u of [x,x+21]) box(u,0,z,1,28,1,M.Timber)
  }
  box(34,0,24,44,8,12,M.Iron)
  box(32,8,23,48,1,14,M.Plank)
  for(let j=0;j<7;j++) box(52-(7-j>4?3:7-j),9+j,29,2*(7-j>4?3:7-j)+1,1,1,M.Tin)
  box(36,9,26,14,6,6,M.Bark)
  box(60,9,26,18,5,3,M.Plank)
  for(let i=0;i<5;i++) box(48+i,0,14+i,16-2*i,1+i,8-i,M.Plank)
  lamp(56,28,30,10,0xffc98f)
  box(53,31,28,7,1,4,M.Lamp)
  box(56,32,29,1,2,1,M.Iron)
  world.building(g.at[0],0,g.at[1],W,eaves+28,D)
}

function stack({box},x,z,w,d,rows,seed) {
  for(let k=0;k<rows;k++) {
    const y=k*8
    for(const u of [2,floor(w/2)-1,w-4]) box(x+u,y,z,2,2,d,M.Timber)
    for(let j=0;j<3;j++) for(let i=0;i<d;i+=4) box(x+((i+k+j)%3===0?1:0),y+2+j*2,z+i,w-1,2,min(4,d-i),(i/4+j+k+seed)%4===0?M.Wood:M.Plank)
  }
}
function logs(g,x,z,length,rows) {
  for(let k=0;k<rows;k++) for(let i=0;i<rows-k;i++)
    barrel(g,x+((i*5+k)%3),4+k*7,z+4+i*9+round(k*4.5),4,length-(i+k)%4,(i+k)%3?M.Bark:M.Birch)
  for(const u of [x+4,x+length-8]) { box2(g,u,0,z-3,2,14,2); box2(g,u,0,z+rows*9,2,14,2) }
}
const box2=({box},x,y,z,w,h,d)=>box(x,y,z,w,h,d,M.Timber)

// Three storeys that nobody has clad yet: bolted columns, girders and decks.
function skeleton(g,world) {
  const {box,beam,sub}=g.of(steel), bay=28, n=3, storey=25, W=bay*n+4
  const line=[0,1,2,3].map(i=>i*bay)
  for(const x of line) for(const z of line) {
    const h=storey*3+((x+z)%3?8:0)
    box(x-2,0,z-2,8,2,8,M.Concrete)
    box(x,2,z,4,h-2,4,M.Red)
    box(x+1,2,z,2,h-2,4,M.RedDark)
  }
  for(let k=1;k<=3;k++) {
    const y=k*storey
    for(const v of line) {
      box(0,y-5,v+1,W,3,2,M.Red)
      box(v+1,y-5,0,2,3,W,M.Red)
    }
    if(k===3) continue
    for(let i=0;i<3;i++) for(let j=0;j<3;j++) {
      if(k===2 && (i+j)%2) continue
      if(i===2 && j===0) continue
      box(i*bay,y-2,j*bay,bay+4,2,bay+4,M.Concrete)
      box(i*bay+3,y-3,j*bay+3,bay-2,1,bay-2,M.Tin)
    }
    for(const z of [0,W-1]) railing(sub(0,y,z),0,0,0,k===2?32:W-28*(z?0:1),M.Orange)
  }
  for(let k=0;k<3;k++) {
    beam(4,k*storey+3,W-3,bay,(k+1)*storey-6,W-3,M.Steel,2)
    beam(bay,k*storey+3,W-3,4,(k+1)*storey-6,W-3,M.Steel,2)
    beam(1,k*storey+3,bay*2,1,(k+1)*storey-6,bay+4,M.Steel,2)
  }
  // Site stairs in the open bay, on scaffold tubes.
  for(let k=0;k<2;k++) stairs(sub(2*bay+4,k*storey,4),24,{w:11,tread:M.Tin,rail:M.Orange})
  for(let k=1;k<=2;k++) box(2*bay+4,k*storey-2,32,24,2,4,M.Tin)
  pallet(sub(8,storey,40),0,0,0)
  for(let i=0;i<4;i++) box(8,storey+2+i*3,41+(i&1),11,3,7,M.Brick)
  for(let i=0;i<6;i++) box(34+i*2,storey*2,32,1,1,22,M.Steel)
  crate(sub(12,storey*2,10),0,0,0)
  drum(sub(30,storey*2,12),0,0,0,M.Blue)
  world.building(g.at[0],0,g.at[1],W,storey*3+8,W)
}

// Tower crane. The load hangs on one iron link above the hook.
const JIB=126
function crane(g,world) {
  const {box,beam,sub}=g.of(steel)
  box(-10,0,-10,20,5,20,M.Concrete)
  for(const x of [-5,3]) for(const z of [-5,3]) box(x,5,z,2,JIB-5,2,M.Yellow)
  for(let y=8;y<JIB-10;y+=12) for(const turn of [0,1,2,3]) {
    const s=sub(0,y,0,turn), o=turn%3?-1:0
    s.box(-5,0,4+o,10,1,1,M.Yellow)
    s.beam(-4,1,4+o,3,11,4+o,M.Yellow)
  }
  box(-7,JIB,-7,14,3,14,M.Iron)
  box(6,JIB-13,-6,9,13,11,M.Yellow)
  box(15,JIB-11,-5,1,9,9,M.Glass)
  box(7,JIB-11,-7,7,8,1,M.Glass)
  // Jib to the north, ballast to the south.
  for(const x of [-4,3]) box(x,JIB+3,-108,1,1,150,M.Yellow)
  box(0,JIB+11,-108,1,1,128,M.Yellow)
  for(let z=-108;z<20;z+=8) {
    box(-4,JIB+3,z,8,1,1,M.Yellow)
    for(const [a,b] of [[-4,0],[3,0]]) { beam(a,JIB+3,z,b,JIB+11,z+4,M.Yellow); beam(b,JIB+11,z+4,a,JIB+3,min(20,z+8),M.Yellow) }
  }
  box(-1,JIB+3,-3,3,24,3,M.Yellow)
  beam(0,JIB+26,-3,0,JIB+12,-70,M.Iron)
  beam(0,JIB+26,0,0,JIB+4,38,M.Iron)
  box(-4,JIB+3,20,8,1,22,M.Yellow)
  for(const z of [27,34]) box(-5,JIB-9,z,10,13,6,M.Concrete)
  // Trolley, link, rope and a bundle of girders.
  const z=LOAD
  box(-5,JIB+1,z-4,11,2,8,M.Iron)
  box(0,JIB,z,2,1,2,M.Iron)
  box(0,112,z,2,JIB-112,2,M.Steel)
  for(const s of [-1,1]) beam(0,112,z,s*9,107,z,M.Steel,2)
  for(let k=0;k<2;k++) for(let i=0;i<3;i++) box(-16,102+k*3,z-6+i*5,33,2,4,(i+k)%2?M.Red:M.RedDark)
  box(-12,96,z-6,25,5,14,M.Concrete)
  for(const x of [-9,8]) box(x,101,z-7,3,7,16,M.Iron)
  world.building(g.at[0]-10,0,g.at[1]-108,20,JIB+27,150)
}
const LOAD=-62

function lighthouse(plot,world) {
  const g=plot.of(masonry), {box,sub,lamp}=g, top=112
  disc(g,0,18,5,M.Stone)
  for(let y=5;y<top;y++) {
    const r=14-floor((y-5)/27)
    ring(g,y,r,3,floor((y-5)/18)%2?M.White:M.Red)
    if(y%24===4) disc(g,y,r-2,1,M.Timber)
  }
  for(const y of [24,48,72,96]) box(-2,y+4,-14,4,7,4,M.Air)
  // A ladder of iron rungs runs through a hatch in each floor.
  for(let y=28;y<top;y+=24) box(-3,y,2,6,1,5,M.Air)
  box(-4,5,7,1,top-5,1,M.Iron)
  box(3,5,7,1,top-5,1,M.Iron)
  for(let y=6;y<top;y+=2) box(-3,y,7,6,1,1,M.Iron)
  box(-5,5,-15,10,17,5,M.Air)
  sub(4,5,-14,2).door(0,0,0,10,17,'wood',M.TealDark)
  disc(g,top,15,2,M.Concrete)
  for(let k=0;k<24;k++) box(round(14*Math.cos(k*Math.PI/12)),top+2,round(14*Math.sin(k*Math.PI/12)),1,7,1,M.Iron)
  ring(g,top+8,14,1,M.Iron)
  for(let y=top+2;y<top+18;y++) ring(g,y,8,1,y<top+4?M.TealDark:M.Glass)
  for(let k=0;k<8;k++) box(round(8*Math.cos(k*Math.PI/4)),top+2,round(8*Math.sin(k*Math.PI/4)),1,16,1,M.TealDark)
  box(-1,top+2,-1,3,5,3,M.Iron)
  box(-3,top+7,-3,7,6,7,M.Lamp)
  lamp(0,top+10,0,16,0xffe2a0)
  for(let i=0;i<6;i++) disc(g,top+18+i,10-i*2+(i>4?1:0),1,M.TealDark)
  box(0,top+24,0,1,6,1,M.Iron)
  world.building(plot.at[0]-18,0,plot.at[1]-18,37,top+30,37)
}

// ---- quays -------------------------------------------------------------------

function quays(g) {
  const {box,beam,sub}=g.of(masonry)
  for(const x of [24,84,144,204,372,432,492,552]) for(const z of [6,569]) if(z===569 || x<250 || x>340) {
    box(x-2,0,z-2,5,1,5,M.Stone)
    box(x-1,1,z-1,3,4,3,M.Iron)
    box(x-2,5,z-2,5,1,5,M.Iron)
  }
  // Pylons of the bridge and a gate that nobody has the key to.
  for(const x of [250,330]) {
    box(x,0,2,12,40,12,M.Stone)
    box(x-1,38,1,14,3,14,M.Cream)
    box(x+3,41,5,6,6,6,M.Glow)
    box(x+2,47,4,8,2,8,M.TealDark)
  }
  for(let x=262;x<330;x+=4) box(x,1,6,1,15,1,M.Iron)
  for(const y of [2,14]) box(262,y,6,68,1,1,M.Iron)
  box(294,0,5,4,18,3,M.Iron)
  // The turning circle has an anchor on a plinth in its middle.
  const a=sub(296,0,522)
  disc(a,0,9,2,M.Stone)
  disc(a,2,6,2,M.Cream)
  a.box(-1,4,-1,3,20,3,M.Iron)
  a.box(-7,19,-1,15,2,3,M.Iron)
  a.box(-2,24,-1,5,3,3,M.Iron)
  for(const s of [-1,1]) { a.beam(0,5,0,s*9,11,0,M.Iron,2); a.box(s*9-(s<0?2:0),11,-1,3,3,3,M.Iron) }
}

function courtyard(g) {
  const {box,sub}=g
  box(20,0,14,128,10,2,M.Brick)
  box(20,10,13,128,1,4,M.CreamStone)
  for(const [x,z,r] of [[30,40,1],[96,26,0],[120,100,2]]) seat(sub(x,0,z,r))
  for(const [x,z] of [[44,24],[126,60]]) planter(sub(x,0,z),x+z)
  const trees={maple:[[60,64,58]],birch:[[124,36,50],[36,96,46]]}
  for(const [kind,places] of Object.entries(trees)) {
    for(const [x,z] of places) treePit(sub(x,0,z),x+z)
    plantTrees(g,kind,places)
  }
  // Swings and a sand pit.
  for(const x of [84,112]) { sub(x,0,70).beam(0,0,0,3,24,6,M.RedMetal,2); sub(x,0,82).beam(0,0,0,3,24,-6,M.RedMetal,2) }
  box(86,24,75,32,2,2,M.RedMetal)
  for(const x of [94,106]) { box(x,6,75,1,18,1,M.Iron); box(x+5,6,75,1,18,1,M.Iron); box(x,5,74,6,1,4,M.Wood) }
  box(66,0,84,20,2,20,M.Timber)
  box(67,1,85,18,1,18,M.Sand)
}

export function buildMole(field) {
  field.site ??= sites.mole
  const lights=[], g=frame(field,lights), {sub}=g
  // Builders that report their footprint need the origin they were given.
  const at=(x,z,turn=0)=>Object.assign(sub(x,0,z,turn),{at:[x,z]})
  tenement(at(247,175,1),field)
  pub(at(247,227,1),field)
  ropeLoft(at(111,227,1),field)
  courtyard(g)
  garage(at(344,16),field)
  const deckLamps=lampCells(field,344,552,16,216,DECK*2)
  viaduct(g,field)
  train(g)
  boilerHouse(at(247,392,2),field)
  chimney(at(62,434),field)
  // Brick duct from the boilers to the foot of the stack.
  g.box(80,6,430,22,16,14,M.Brick)
  g.box(80,8,432,22,11,10,M.Air)
  g.box(80,0,430,3,6,14,M.Brick)
  gasholder(at(62,518),field)
  coalYard(sub(126,0,500))
  timberShed(at(344,396),field)
  skeleton(at(466,392),field)
  crane(at(510,506),field)
  lighthouse(at(548,550),field)
  for(const [x,z,w,d,r] of [[346,508,32,14,4],[386,508,32,14,3],[346,536,32,14,3],[386,538,32,14,2]]) stack(g,x,z,w,d,r,x+z)
  logs(g,430,526,44,3)
  quays(g)
  for(const [x,z,s] of [[258,212,1],[332,120,-1],[258,60,1],[332,256,-1],[258,410,1],[332,470,-1]]) streetLamp(g,x,z,s)
  for(const [x,z] of [[230,236],[118,236],[238,482],[338,384],[424,484],[468,346]]) {
    pallet(g,x,0,z)
    crate(g,x+1,2,z)
    drum(g,x+14,0,z+1,x%4?M.Teal:M.RedLight)
  }
  for(const [x,z,r] of [[256,440,1],[334,428,3],[270,560,0],[310,560,0]]) seat(sub(x,0,z,r))
  forklift(sub(392,0,484+17,1))
  // Lines between the lamp posts and washing across the yard.
  const cables=[[[258,45,60],[332,45,120],9],[[332,45,120],[258,45,212],9],[[258,45,410],[332,45,470],8]]
  fixture(sub(248,0,150,1),0,22,0)
  const buttons=[
    ['hook',control(g,452,488),'Drop the crane load'],
    ['gasholder',control(g,112,494),'Release the gasholder'],
    ['horn',control(g,522,548),'Sound the harbor horn'],
    ['deck',control(g,336,196),'Turn off the deck lights','Turn on the deck lights'],
    ['piano',[247-51,9,227-10],'Play the piano'],
  ]
  const landmarks=[[200,96,'Bridge Street Flats'],[202,204,'Anchor Pub'],[66,176,'Rope Loft'],[448,116,'Car Park'],
    [440,307,'Viaduct'],[180,434,'Boiler House'],[62,434,'Chimney'],[62,518,'Gasholder'],[400,436,'Timber Yard'],
    [510,436,'Steel Frame'],[548,550,'Lighthouse']].map(([x,z,title])=>({x,z,title}))
  field.earth=new Earth(field)
  const garageLights=lights.findIndex(l=>l.x>43 && l.z<28)
  return {
    lights,cables,landmarks,buttons,spawn:{x:37,z:60.5,yaw:-.12,pitch:.13},
    parking:[['lift',392,484],['hatch',40.2,24,0],['van',22,32.4,Math.PI/2],['pickup',34.2,52,Math.PI],['hatch',50,44.5,-Math.PI/2]],
    circuits:{deck:{start:garageLights,end:garageLights+6,cells:deckLamps}},
    pins:{hook:[[510,JIB,506+LOAD,2,1,2]]},
    shoes:{gasholder:{title:'Gasholder',y:11,at:FEET.map(([x,z])=>[62+x,518+z])}},
    keys:[247-57,9,227-10],
    steam:null,surroundings:moleSurroundings,
  }
}
export const plan={SCALE,DECK,CROWN,PIERS,JIB,LOAD}
