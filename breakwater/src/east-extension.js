import { M } from './materials.js'
import { EAST, QUAY, WATERFRONT } from './geography.js'
import { pallet, crate, drum, forklift } from './harbour.js'
import { lifebuoy } from './port-details.js'
import { sign } from './lettering.js'

// Coordinates in the same eight cells per metre as the shipyard.
const quay=QUAY*8, sea=(WATERFRONT-EAST)*8
const paint=[M.Red,M.Teal,M.Blue,M.RedDark,M.Yellow,M.TealDark,M.TealLight]

// Both loading doors face the cross aisle. The corner fittings, locking
// rods and side corrugations fit within a single 20-cell stacking pitch.
function container({box,sub},id,mark) {
  box(-23,0,-9,47,20,19,id)
  for(const s of [-1,1]) {
    for(let x=-21;x<=21;x+=3) box(x,2,10*s,1,16,1,id)
    for(const y of [0,19]) {
      box(-23,y,9*s,47,1,1,M.Iron)
      for(const x of [-23,21]) box(x,y,10*s,3,1,1,M.Steel)
    }
    box(23*s,1,0,1,18,1,M.Iron)
    for(const z of [-7,-2,2,7]) {
      box(24*s,1,z,1,18,1,M.Tin)
      box(24*s,7,z-1,1,1,3,M.Iron)
    }
    box(-18*s-2,12,10*s,5,4,1,M.Cream)
    box(-18*s-1,13,10*s,3,1,1,M.Iron)
    box(s*23,12,3,1,4,3,M.White)
  }
  if(mark) {
    box(-10,5,10,21,9,1,id===M.TealDark?M.White:M.TealDark)
    sign(sub(0,7,10),mark,1,id===M.TealDark?M.TealDark:M.White)
  }
}

function stack(g,x,z,count,turn,seed) {
  for(let i=0;i<count;i++) {
    const n=seed+3*i
    const label=n%3===0?['NORD','BAY','C12','PIER'][n%4]:null
    container(g.sub(x,i*20,z,turn),paint[n%paint.length],label)
  }
}

// Two continuous tracks carry the paired bogies. Their bump stops
// sit short of both the sea wall and the back of the container stacks.
function tracks({box}) {
  for(const x of [-63,63]) {
    for(let z=-146;z<361;z+=7) box(x-4,0,z,9,1,3,M.Timber)
    box(x-1,0,-146,3,2,508,M.Iron)
    box(x,2,-146,1,1,508,M.Tin)
    for(const z of [-144,354]) {
      box(x-4,2,z,9,7,6,M.Orange)
      box(x-4,5,z,9,2,6,M.Black)
      box(x-2,9,z+1,5,1,4,M.Steel)
    }
  }
}

function gantry(g) {
  const {box,beam,sub}=g
  for(const side of [-1,1]) {
    const x=side*63
    box(x-3,7,-39,7,7,79,M.RedDark)
    for(const s of [-1,1]) {
      const z=34*s
      box(x-4,5,z-6,9,7,13,M.Orange)
      for(const k of [-4,4]) {
        box(x-2,3,z+k-2,5,5,5,M.Iron)
        box(x-4,5,z+k-1,9,2,3,M.Steel)
      }
      beam(x-2,12,z-2,x-2,98,z-11*s-2,M.Orange,5)
      beam(x-1,50,z-6*s,x-30*side,98,z-11*s,M.Yellow,3)
      for(let y=13;y<29;y+=7) box(x-3,y,z-4-Math.round((y-12)/8)*s,7,3,9,M.Black)
    }
    beam(x,36,-30,x,78,26,M.RedDark,2)
    beam(x,36,30,x,78,-26,M.RedDark,2)
    box(x-4,95,-30,9,5,61,M.Yellow)
    // Lattice beam, inspection walk, railing and red obstruction light.
    const z=23*side
    for(const y of [99,116]) box(-74,y,z-2,149,4,5,M.Yellow)
    for(let a=-72;a<72;a+=18) {
      beam(a,102,z,a+9,116,z,M.Orange,2)
      beam(a+9,116,z,a+18,102,z,M.Orange,2)
    }
    box(-74,119,z-4,149,1,9,M.Iron)
    for(let a=-72;a<=72;a+=12) box(a,120,z+4*side,1,8,1,M.Steel)
    box(-72,128,z+4*side,145,1,1,M.Yellow)
    box(x-2,119,-26,5,3,53,M.Iron)
    box(x,122,-1,1,10,1,M.Steel)
    box(x-1,132,-2,3,3,3,M.Tail)
    box(-29,103,z+2*side,59,12,1,M.TealDark)
    sign(sub(0,104,z+2*side,side<0?2:0),'PORT 3',2,M.White)
    for(const u of [-48,48]) {
      box(u-4,97,z-2,9,2,5,M.Iron)
      box(u-3,96,z-1,7,1,3,M.Lamp)
    }
  }
  // Suspended operator's cab on the west leg, looking into the yard.
  box(-76,75,-18,20,3,31,M.Yellow)
  box(-74,78,-17,16,16,29,M.Glass)
  box(-74,78,-17,16,5,29,M.Orange)
  for(const z of [-17,-8,2,11]) box(-74,82,z,16,13,1,M.Iron)
  box(-76,94,-18,20,2,31,M.Yellow)
  box(-76,74,-18,1,5,31,M.TealDark)
  for(const z of [-11,-5]) box(-68,10,z,1,65,1,M.Steel)
  for(let y=10;y<74;y+=3) box(-68,y,-10,1,1,5,M.Steel)
  // The travelling carriage holds the spreader above the empty lane.
  box(-26,120,-26,25,5,53,M.RedDark)
  box(-25,125,-14,23,9,29,M.Orange)
  for(let z=-11;z<14;z+=3) box(-26,127,z,1,5,2,M.Iron)
  for(const x of [-22,-5]) for(const z of [-18,18]) box(x,77,z,1,43,1,M.Black)
  box(-24,74,-23,22,3,47,M.Yellow)
  for(let z=-22;z<23;z+=6) box(-24,74,z,22,3,2,M.Black)
  container(sub(-13,54,0,3),M.Blue,'BAY')
}

function floodlight({box,beam}) {
  box(-3,0,-3,7,5,7,M.Concrete)
  box(-1,5,-1,3,70,3,M.Iron)
  box(-2,6,-2,5,3,5,M.Yellow)
  for(const s of [-1,1]) beam(0,61,0,9*s,71,0,M.Steel)
  box(-11,71,-1,23,7,3,M.Steel)
  for(let x=-10;x<11;x+=7) box(x,72,2,6,5,1,M.Lamp)
  box(0,78,0,1,3,1,M.Tail)
}

function terminal(g) {
  const {box,sub}=g
  // Separate the two blocks with a clear east-west service road.
  for(let i=0;i<7;i++) {
    const x=31+53*i
    stack(g,x,-139,[3,4,3,1,2,4,3][i],0,i)
    stack(g,x,-115,[1,3,2,0,1,1,2][i],0,i+9)
    stack(g,x,-72,[1,0,2,1,0,2,1][i],0,i+4)
  }
  for(let i=0;i<9;i++) {
    const z=-110+i*55
    stack(g,427,z,[1,0,0,1,2,0,0,1,2][i],3,i+2)
    stack(g,497,z,[2,3,0,2,3,0,1,3,1][i],3,i+5)
  }
  for(let x=6;x<380;x+=26) box(x,0,-30,13,1,1,M.Cream)
  for(let z=8;z<335;z+=24) if(z<248 || z>293) box(464,0,z,1,1,11,M.Cream)
  tracks(sub(464,0,0))
  gantry(sub(464,0,165))
  for(const x of [92,242]) {
    forklift(sub(x,0,-50,2))
    for(const a of [x-22,x-6]) {
      pallet(g,a,0,-104)
      crate(g,a+1,2,-104)
    }
  }
  forklift(sub(465,0,293,2))
  for(const x of [48,281]) floodlight(sub(x,0,-52))
  for(const z of [-14,134,321]) floodlight(sub(391,0,z,3))
  for(const [x,z,turn] of [[16,-16],[186,-17],[310,-53],[396,60,3],[396,270,3],[448,332]]) {
    const site=sub(x,0,z,turn)
    pallet(site,0,0,0)
    crate(site,1,2,0)
    drum(site,13,0,0,M.Teal)
    drum(site,20,0,0,M.Red)
  }
  for(let x=quay;x<quay+160;x+=16) {
    box(x,0,381,16,2,3,M.Black)
    box(x,0,381,8,2,3,M.Yellow)
    box(x+2,-10,384,4,11,3,M.Rubber)
    if(x%32) continue
    box(x+1,0,372,8,2,6,M.Steel)
    box(x+3,2,373,4,5,4,M.Iron)
    box(x+1,7,372,8,2,6,M.Yellow)
  }
}

function pier(g,length,rails) {
  const {box,sub}=g
  for(const s of [-1,1]) {
    box(6*s-1,-3,0,3,3,length,M.Timber)
    for(let z=8;z<length;z+=16) {
      box(7*s-1,-12,z,3,16,3,M.Timber)
      box(7*s-1,4,z,3,1,3,M.Tin)
      if(rails) box(7*s,5,z,1,5,1,M.Iron)
      else box(8*s,-6,z,1,8,4,M.Rubber)
    }
    if(rails) for(const y of [6,10]) box(7*s,y,8,1,1,length-15,M.TealDark)
  }
  for(let z=0;z<length;z+=2) {
    const r=rails && z<8?4+z/2:8
    box(-r,0,z,2*r+1,2,2,z%6?M.Wood:M.Plank)
  }
  if(rails) lifebuoy(sub(-8,7,24,3))
  else {
    box(-6,2,length-7,3,7,3,M.Iron)
    box(-6,9,length-7,3,3,3,M.Glow)
  }
}

// Hull sections narrow towards the keel and sweep upwards at the bow.
// The plimsoll stripe sits just above the water plane at -5.2 cells.
function hull(g,r,length,id,name) {
  const {box,sub}=g
  for(let z=0;z<length;z++) {
    const bow=Math.max(0,1-(length-1-z)/(length*.31))
    const w=Math.max(1,r-Math.floor((r-1)*bow*bow)-Math.max(0,4-Math.floor(z/4)))
    const rise=Math.floor(bow*bow*6)
    const keel=Math.max(1,w-5)
    box(-keel,-11+rise,z,2*keel+1,4,1,M.RedDark)
    box(-w+1,-7+rise,z,2*w-1,3,1,M.Red)
    box(-w,-4+rise,z,2*w+1,1,1,M.Cream)
    box(-w,-3+rise,z,2*w+1,5,1,id)
    box(-w,2+rise,z,2*w+1,1,1,M.Plank)
    for(const x of [-w,w]) {
      if(Math.abs(z-60)<7 && x<0) continue
      box(x,2+rise,z,1,4,1,id)
      box(x,6+rise,z,1,1,1,M.White)
    }
  }
  box(4-r,3,0,2*r-7,3,1,id)
  box(4-r,6,0,2*r-7,1,1,M.White)
  for(const side of [-1,1]) {
    const s=sub(r*side,0,35,side<0?3:1)
    s.box(-11,-1,1,23,7,1,id)
    sign(s.sub(0,0,1),name,1,M.White)
    for(const z of [16,49,68]) {
      const a=sub(r*side,0,z,side<0?3:1)
      a.box(-3,-3,1,7,8,2,M.Rubber)
      a.box(-1,-1,1,3,4,2,M.Air)
      a.box(0,5,1,1,2,1,M.Iron)
    }
  }
}

function cabin({box,sub},r,d,roof) {
  box(-r,0,0,r*2+1,19,d,M.White)
  for(const s of [-1,1]) {
    box(s*r,1,0,1,2,d,roof)
    for(let z=2;z<d-6;z+=7) {
      box(s*r,6,z,1,10,6,M.TealDark)
      box(s*r,7,z+1,1,8,4,z%3?M.Glass:M.Glow)
    }
  }
  for(const z of [0,d-1]) {
    box(1-r,7,z,2*r-1,10,1,M.Glass)
    for(let x=6-r;x<r;x+=6) box(x,7,z,1,10,1,roof)
  }
  box(-r-2,19,-2,2*r+5,2,d+4,roof)
  box(-4,0,0,9,17,1,roof)
  box(-3,9,0,7,7,1,M.Glass)
  box(3,7,-1,1,1,1,M.Tin)
  lifebuoy(sub(9,8,-1,2))
}

function mast({box,beam}) {
  box(-1,0,-1,3,26,3,M.White)
  for(const x of [-9,9]) {
    beam(x,11,0,0,5,0,M.Iron)
    box(x,12,0,1,2,1,x<0?M.Tail:M.Glow)
  }
  box(-10,11,0,21,1,1,M.White)
  box(-6,18,-1,13,2,3,M.Iron)
  box(-1,26,-1,3,2,3,M.Lamp)
  box(0,23,2,1,5,7,M.Red)
  box(0,22,9,1,5,4,M.White)
}

// Local +Z points out to sea, with the working deck nearest the quay.
function fishingBerth(g,id,name) {
  pier(g,112,false)
  for(const z of [20,32,72]) crate(g,-5,2,z)
  drum(g,-4,2,49,M.Orange)
  const boat=g.sub(27,0,19)
  const {box,beam,sub}=boat
  hull(boat,16,99,id,name)
  cabin(sub(0,3,39),12,30,id)
  mast(sub(0,24,52))
  // Two stays support an A-frame and winch over the aft fishing gear.
  for(const x of [-12,11]) {
    box(x,3,7,2,26,2,M.Orange)
    beam(x,28,7,x,3,27,M.Yellow,2)
    box(x,24,44,2,8,3,M.Iron)
  }
  box(-12,29,7,25,2,2,M.Yellow)
  box(0,16,8,1,13,1,M.Black)
  box(-1,13,7,3,3,3,M.Iron)
  box(-8,3,16,17,4,8,M.Steel)
  for(const x of [-8,-1,7]) box(x,7,16,2,7,8,M.RedDark)
  box(-6,8,17,13,5,6,M.Timber)
  crate(boat,-10,3,27)
  for(const x of [1,8]) drum(boat,x,3,28,M.Blue)
  for(const z of [24,75]) beam(-16,6,z,-20,4,z===24?22:70,M.Timber)
}

function ferryLanding(g) {
  // Line the gangway up with the gap in the existing Ferry Landing rails.
  const gangway=g.sub(sea,0,772,1)
  pier(gangway,64,true)
  pier(g.sub(sea+72,0,724),96,false)
  const ferry=g.sub(sea+104,0,712)
  const {box,beam,sub}=ferry
  hull(ferry,21,120,M.TealDark,'ISLE')
  cabin(sub(0,3,18),17,62,M.TealDark)
  cabin(sub(0,24,59),13,20,M.Teal)
  mast(sub(0,45,68))
  // Open boarding door, short bridge, aft liferaft canisters and funnels.
  box(-18,3,54,2,18,13,M.Teal)
  box(-18,10,55,1,9,11,M.Glass)
  box(-18,3,60,1,17,1,M.White)
  box(-24,1,54,7,2,13,M.Steel)
  for(const z of [54,66]) {
    box(-24,3,z,1,7,1,M.Iron)
    box(-24,10,z,7,1,1,M.Yellow)
  }
  for(const s of [-1,1]) {
    const x=8*s
    box(x-3,24,27,7,16,9,M.Red)
    box(x-3,36,27,7,3,9,M.Cream)
    box(x-3,40,27,7,3,9,M.Iron)
    for(const z of [44,51]) {
      box(x-4,24,z,9,4,5,M.Cream)
      for(const i of [-3,3]) box(x+i,24,z,1,4,5,M.Steel)
    }
    box(s*19,21,34,1,9,24,M.White)
    sign(sub(s*19,23,46,s<0?3:1),'FERRY',1,M.TealDark)
  }
  for(const z of [20,84]) beam(-21,6,z,-25,4,z+1,M.Timber)
}

export function eastExtension(frame) {
  const g=frame.sub(EAST*8,0,0)
  terminal(g)
  fishingBerth(g.sub(367,0,quay),M.Blue,'K12')
  ferryLanding(g)
  fishingBerth(g.sub(sea,0,990,1),M.RedDark,'R34')
}
