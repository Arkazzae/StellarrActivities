import { M, steel } from './materials.js'
import { treePit, flowers, shrub } from './garden.js'
import { plantTrees } from './trees.js'
import { crate, drum, pallet } from './harbour.js'
import { lifebuoy } from './port-details.js'
import { sign } from './lettering.js'
import { SCALE } from './world.js'
import { WATERFRONT, DEPTH } from './geography.js'

// The long side of the landing runs north to south. Its local +Z faces
// the road. Passengers can walk through the canopy and around the kiosk.
function landing(g) {
  const {box,sub,beam,lamp}=g.of(steel)
  for(const x of [-39,-14,12,37]) for(const z of [-8,8]) {
    box(x-1,0,z-1,4,3,4,M.Stone)
    box(x,3,z,2,23,2,M.TealDark)
    box(x-1,4,z-1,4,1,4,M.Tin)
    beam(x,19,z,x,25,0,M.Teal,2)
    if (x!==37) beam(x,21,z,x+5,26,z,M.TealDark,2)
    if (x!==-39) beam(x,21,z,x-5,26,z,M.TealDark,2)
  }
  for(const z of [-8,8]) box(-41,26,z,83,2,2,M.Timber)
  for(let z=-12;z<=12;z++) {
    const y=27+Math.floor((12-Math.abs(z))*.5)
    box(-43,y,z,87,2,1,M.TealDark)
    for(let i=-42;i<=42;i+=6) box(i,y+2,z,1,1,1,M.Teal)
    for(const i of [-44,43]) box(i,y-1,z,2,3,1,M.Cream)
  }
  box(-44,28,-1,88,6,3,M.Teal)
  for (const z of [-13,13]) box(-44,26,z,89,3,1,M.Teal)
  for(const x of [-26,0,26]) {
    box(x-5,26,-1,11,2,3,M.Steel)
    box(x-5,25,0,11,1,1,M.Lamp)
  }
  lamp(0,22,0,6,0xffd99b)
  // Two enamel faces share the crown. The end signs read along the road.
  box(-23,33,-1,47,14,3,M.Tin)
  for (const s of [-1,1]) {
    box(-22,34,2*s,45,12,1,M.TealDark)
    sign(sub(0,35,3*s,s<0?2:0),'FERRY',2,M.White)
    box(44*s,22,-12,1,8,25,M.TealDark)
    sign(sub(45*s,23,0,s>0?1:3),'PIER 2',1,M.Cream)
    box(s*19,47,0,1,2,1,M.Iron)
    box(s*19-1,49,-1,3,2,3,M.Glow)
  }
  // Timber ticket office, glazed side panes, shelf, till and printed fares.
  box(-38,0,-8,24,1,18,M.Plank)
  for(let x=-38;x<=-16;x+=2) {
    box(x,1,8,2,8,2,x%4?M.Red:M.RedDark)
    box(x,1,-8,2,20,2,M.RedDark)
  }
  // The ticket clerk enters from the rail side of the pier, one step up.
  const service=sub(-21,1,-8,2)
  service.box(0,0,-1,11,18,2,M.Air)
  for(const x of [-1,11]) service.box(x,0,0,1,18,2,M.Cream)
  service.box(-1,18,0,13,1,2,M.Cream)
  service.door(0,0,0,11,18,'wood',M.TealDark)
  for(const x of [-38,-15]) {
    box(x,1,-6,2,8,14,M.Red)
    box(x,9,-6,1,10,14,M.Glass)
    box(x,9,0,1,10,1,M.Timber)
    box(x,19,-6,2,3,14,M.Red)
  }
  box(-37,9,8,22,10,1,M.Glass)
  box(-31,9,8,10,6,1,M.Air)
  box(-39,8,9,26,1,4,M.Plank)
  for (const x of [-37,-32,-21,-16]) box(x,9,9,1,10,1,M.White)
  box(-38,19,8,24,4,2,M.Red)
  box(-41,20,10,30,8,5,M.Cream)
  sign(sub(-26,21,15),'TICKETS',1,M.TealDark)
  box(-37,7,3,21,2,5,M.Wood)
  box(-34,9,4,5,4,3,M.Steel)
  box(-34,11,7,5,1,1,M.Black)
  box(-26,9,10,3,1,2,M.White)
  // Destination strip, printed departures and the illuminated clock.
  box(11,5,-9,27,17,2,M.Blue)
  box(12,6,-7,25,15,1,M.Cream)
  for (const x of [13,25]) for(let y=7;y<=18;y+=2) {
    box(x,y,-6,7+y%3,1,1,y===17?M.Red:M.TealDark)
    box(x+10,y,-6,1,1,1,M.Steel)
  }
  box(0,26,-1,1,3,1,M.Iron)
  for(let y=-5;y<=5;y++) {
    const r=Math.min(5,8-Math.abs(y))
    box(-r,22+y,0,2*r+1,2,2,M.Iron)
    box(1-r,23+y,2,2*r-1,1,1,M.Cream)
  }
  box(0,23,3,1,4,1,M.Black)
  beam(0,23,3,3,21,3,M.Red)
  seat(sub(25,0,1,0))
}

function seat(g) {
  const {box}=g.of()
  for(const x of [-8,7]) {
    box(x,0,-2,2,10,1,M.TealDark)
    box(x,0,2,2,5,1,M.TealDark)
    box(x,3,-2,2,1,6,M.Iron)
    box(x,7,-2,2,1,6,M.TealDark)
    box(x,5,3,2,2,1,M.TealDark)
  }
  for(const z of [-1,1,3]) box(-10,4,z,21,1,2,z===1?M.Plank:M.Wood)
  for(const y of [6,9]) box(-10,y,-3,21,2,1,M.Plank)
}

// Gap between the rails at boarding points, with yellow mooring bitts and
// upright fenders on each side. All hardware sits on the editable deck.
function rail(g,length) {
  const {box}=g.of(steel)
  box(0,0,0,length+1,1,2,M.Concrete)
  for(let x=0;x<=length;x+=12) {
    box(x,1,0,1,8,1,M.TealDark)
    box(x,9,0,1,1,1,M.Cream)
  }
  for(const y of [4,8]) box(0,y,0,length+1,1,1,M.TealDark)
}

function mooring({box}) {
  box(-6,0,-2,13,1,6,M.Stone)
  box(-4,1,-1,9,1,4,M.Iron)
  for (const x of [-3,1]) {
    box(x,2,0,3,4,3,M.Yellow)
    box(x-1,5,0,5,2,3,M.Yellow)
  }
  for (const x of [-7,7]) {
    box(x,0,-3,1,7,1,M.Steel)
    box(x-2,0,-2,5,2,2,M.Rubber)
    box(x-2,1,-2,2,5,2,M.Rubber)
    box(x+2,1,-2,2,5,2,M.Rubber)
    box(x-2,5,-2,6,2,2,M.Rubber)
    box(x,6,-2,1,1,2,M.Steel)
  }
}

function lamppost(g,light,ring) {
  const {box,beam,sub,lamp}=g.of(steel)
  box(-2,0,-2,5,2,5,M.Concrete)
  box(-1,2,-1,3,7,3,M.TealDark)
  box(-1,8,-1,3,1,3,M.Tin)
  box(0,9,0,1,34,1,M.TealDark)
  box(-1,37,-1,3,2,3,M.Teal)
  beam(0,39,0,0,44,6,M.TealDark)
  box(0,44,6,1,1,9,M.TealDark)
  box(-2,43,11,5,1,7,M.Iron)
  box(-1,42,12,3,1,5,M.Lamp)
  if (light) lamp(0,39,14,7,0xffca87)
  if (ring) {
    box(-4,13,1,10,2,1,M.TealDark)
    lifebuoy(sub(0,10,2))
  } else {
    box(-1,33,-1,3,1,10,M.Iron)
    box(0,18,2,1,15,7,M.Blue)
    box(0,20,2,1,2,7,M.White)
    box(0,25,4,1,5,3,M.Yellow)
  }
}

// A small steel harbour light and its service ladder mark the turn from
// the clinic. Keep the centre of the frame open towards the railway.
function beacon(g) {
  const {box,sub,lamp}=g.of(steel)
  box(-10,0,-10,21,3,21,M.Stone)
  box(-9,3,-9,19,1,19,M.Concrete)
  for(const a of [-7,6]) for(const b of [-7,6]) {
    box(a,4,b,2,30,2,M.RedDark)
    box(a,4,b,2,7,2,M.Red)
  }
  for(const rot of [0,1,2,3]) {
    const f=sub(0,0,0,rot)
    for (const y of [5,19]) {
      f.beam(-6,y,6,6,y+13,6,M.Red)
      f.beam(6,y,6,-6,y+13,6,M.Red)
    }
    f.box(-7,18,6,15,2,2,M.Cream)
    f.box(-10,42,10,21,1,1,M.Iron)
    for(let i=-10;i<10;i+=5) f.box(i,35,10,1,7,1,M.Iron)
  }
  box(-11,33,-11,23,2,23,M.Iron)
  for(const x of [-3,3]) box(x,4,8,1,29,1,M.Iron)
  for(let y=5;y<33;y+=3) box(-2,y,8,5,1,1,M.Tin)
  box(-6,35,-6,13,16,13,M.White)
  box(-6,40,-6,13,7,13,M.Red)
  box(-7,51,-7,15,2,15,M.Iron)
  box(-3,53,-3,7,6,7,M.Glow)
  for(const x of [-4,4]) for(const z of [-4,4]) box(x,53,z,1,6,1,M.TealDark)
  for(let r=5;r>0;r--) box(-r,64-r,-r,2*r+1,1,2*r+1,M.Red)
  box(0,64,0,1,6,1,M.Steel)
  box(0,70,0,1,2,1,M.Tail)
  lamp(0,56,0,4)
}

function handler(g) {
  const {box,beam}=g.of(steel)
  // Bright cable drum on a hand winch with a sloping davit.
  box(-7,0,-5,15,2,11,M.Concrete)
  box(-6,2,-4,13,2,9,M.Iron)
  box(-2,4,-2,5,22,5,M.Yellow)
  for(let y=6;y<12;y+=3) box(-2,y,-2,5,1,5,M.Black)
  beam(-1,23,0,-1,33,-13,M.Yellow,3)
  beam(0,14,0,0,29,-10,M.Steel,2)
  box(-2,31,-13,5,4,4,M.Iron)
  box(0,13,-13,1,18,1,M.Steel)
  box(-1,10,-14,3,4,3,M.Yellow)
  beam(0,10,-13,0,7,-13,M.Iron)
  box(-3,6,-13,4,2,1,M.Iron)
  box(-3,8,-13,1,1,1,M.Iron)
  box(-4,12,2,9,6,5,M.Teal)
  for (const x of [-5,4]) box(x,11,1,2,8,7,M.Steel)
  for(let i=-3;i<=3;i+=2) box(i,12,3,1,6,5,M.TealLight)
  box(6,14,3,1,4,1,M.Iron)
  box(6,17,3,3,1,1,M.Red)
  box(0,26,0,1,2,1,M.Tail)
}

function planters({box,sub}) {
  box(-10,0,-3,21,4,7,M.Concrete)
  box(-9,4,-2,19,1,5,M.Timber)
  for(const x of [-6,0,6]) flowers(sub(x,5,0),x+27)
}

export function waterfront(g) {
  const edge=WATERFRONT*SCALE
  const quayside=(x,z)=>g.sub(edge-Math.round(x*SCALE),0,Math.round(z*SCALE),3)
  for(const z of [49.5,57.5,62,69,82,88.5,103,109,117.5,126,133,141]) mooring(quayside(.5,z))
  for(const [z,spans] of [[63.5,3],[70.5,7],[83.5,2],[90,4],[97,3],[104.5,2],[110.5,3],[128,2],[134.5,3]]) {
    rail(quayside(.35,z),12*spans)
  }
  for (const [j,z] of [52,67,81,88,103.75,115,130,142].entries()) {
    lamppost(quayside(z===52?1:4.54,z),j===1||j===4||j===6,j%2===0)
  }
  for (const z of [71,85.5,112.25,120.5]) seat(quayside(1.05,z))
  for (const z of [73.25,106,113.95,132.5]) planters(quayside(1.05,z))
  for (const z of [69.75,75.5,107.5,122,127,132.5]) {
    const site=quayside(4.05,z)
    treePit(site,z*SCALE)
    plantTrees(site,z>115?'maple':'linden',[[0,0,z<80?45:50]])
  }
  landing(quayside(2.5,96))
  beacon(quayside(2.28,137))
  handler(quayside(2.56,60))
  for (const z of [58.25,119,124.5]) {
    const goods=quayside(2.65,z)
    pallet(goods,-6,0,-4)
    crate(goods,-5,2,-4,10,7,9)
    if(z===119) crate(goods,-4,10,-4,8,7,7)
    drum(goods,7,0,-1,z===124.5?M.Red:M.Blue)
  }
  // Screens of greenery and a few places to sit across the street.
  for(const z of [68,89,96,102,121,127]) {
    const site=g.sub(191*SCALE,0,z*SCALE,1)
    treePit(site,z*11)
    plantTrees(site,z<110?'birch':'spruce',[[0,0,44+z%13]])
    shrub(site.sub(12,0,0),z*13,4)
  }
  for (const z of [71,92,124]) seat(g.sub(191*SCALE,0,z*SCALE,1))
  // Delineators carry the outside of the bend behind the clinic.
  for (const x of [165,168,171,174,177,180,183,186,189,192,195,198]) {
    const f=g.sub(x*SCALE,0,DEPTH*SCALE-4,2)
    f.box(-1,0,-1,3,2,3,M.Iron)
    f.box(0,2,0,1,6,1,M.White)
    f.box(0,5,0,1,2,1,M.Red)
  }
  return {x:edge-20,z:96*SCALE,title:'Ferry Landing'}
}
