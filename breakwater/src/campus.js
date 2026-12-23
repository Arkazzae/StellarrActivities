import { flowers, shrub, treePit } from './garden.js'
import { plantTrees } from './trees.js'
import { M, masonry, steel } from './materials.js'
import { bench, crate, pallet } from './harbour.js'
import { sign } from './lettering.js'

function dugout({box},color) {
  // Polycarbonate shelter, a numbered jersey, a tactics board and a bench.
  box(0,0,0,52,21,1,M.Glass)
  box(0,21,0,52,1,14,M.Glass)
  for(const x of [0,17,34,51]) {
    box(x,0,0,1,22,1,M.Iron)
    box(x,21,1,1,1,14,M.Iron)
    box(x,0,4,1,5,5,M.Steel)
  }
  box(0,21,14,52,1,1,color)
  box(0,5,3,52,1,7,M.Plank)
  box(0,6,3,52,4,1,color)
  for(const x of [1,9,18,26]) {
    box(x,6,4,7,1,6,color)
    box(x+1,9,4,5,1,1,M.White)
  }
  box(3,10,1,10,10,1,color)
  box(1,16,1,14,3,1,color)
  box(6,19,1,4,1,1,M.White)
  box(6,17,2,5,1,1,M.White)
  for(let i=0;i<5;i++) box(9-Math.floor(i/2),16-i,2,1,1,1,M.White)
  box(18,10,1,16,10,1,M.Timber)
  box(19,11,2,14,8,1,M.White)
  box(26,11,2,1,8,1,M.Tin)
  for(const [x,y] of [[20,14],[22,12],[23,16],[24,14],[25,18]])
    for(const s of [-1,1]) box(26+s*(26-x),y,3,1,1,1,s<0?color:M.Black)
  // Ice chest, bottles, towel, spare ball and a row of training cones.
  box(37,6,3,11,6,6,M.Blue)
  box(36,12,3,13,1,7,M.White)
  box(41,9,9,3,2,1,M.Tin)
  for(const x of [38,42,45]) {
    box(x,13,5,2,4,2,M.TealLight)
    box(x,17,5,1,1,1,M.Yellow)
  }
  box(10,7,5,5,1,6,M.Cream)
  box(10,4,10,5,4,1,M.Cream)
  box(10,5,10,5,1,1,color)
  box(28,0,11,3,5,3,M.White)
  box(27,1,11,5,3,3,M.White)
  box(28,1,10,3,3,5,M.White)
  box(29,2,14,1,1,1,M.Black)
  box(29,4,12,1,1,1,M.Black)
  for(const x of [38,44,50]) {
    box(x,0,12,4,1,4,M.Orange)
    box(x+1,1,13,2,3,2,M.Orange)
    box(x+1,2,13,2,1,2,M.White)
  }
}

// The ticket booth has a side entrance. The projecting counter has a
// paper roll, printed stubs, a cash drawer and a slot below the glass.
function tickets({box,sub}) {
  box(0,0,-20,38,1,21,M.Stone)
  box(0,1,-20,38,21,1,M.TealDark)
  for(const x of [0,37]) box(x,1,-19,1,21,20,M.Blue)
  box(0,1,-16,1,17,10,M.Air)
  sub(0,1,-16,3).door(0,0,0,10,17,'steel',M.TealDark)
  box(1,1,0,36,21,1,M.Blue)
  box(10,9,0,23,10,1,M.Glass)
  box(15,9,0,11,4,1,M.Air)
  box(9,8,-3,25,1,7,M.Plank)
  for(const x of [9,14,26,33]) box(x,9,1,1,11,1,M.White)
  box(10,19,1,23,1,1,M.White)
  box(27,1,-5,6,7,5,M.Wood)
  for(const y of [2,5]) box(29,y,-6,2,1,1,M.Tin)
  box(27,9,-3,5,3,3,M.Iron)
  box(28,11,-4,3,1,1,M.TealLight)
  box(12,9,-3,2,2,3,M.White)
  for(const x of [16,20,23]) {
    box(x,9,1,2,1,3,M.Cream)
    box(x,9,2,2,1,1,M.Red)
  }
  box(2,7,1,6,11,1,M.White)
  for(let y=8;y<17;y+=3) box(3,y,2,4,1,1,y===14?M.Red:M.Blue)
  box(-2,22,-21,42,1,27,M.Yellow)
  box(1,23,-2,36,13,2,M.Blue)
  sign(sub(19,24,0),'TICKETS',1,M.White,2)
  box(14,1,-14,8,1,7,M.Black)
  box(17,2,-12,2,4,2,M.Tin)
  box(15,6,-14,6,1,6,M.Red)
  box(15,7,-14,6,6,1,M.RedDark)
}

function trophyCase({box}) {
  box(0,0,0,29,18,1,M.TealDark)
  for(const x of [0,28]) box(x,0,1,1,18,6,M.Timber)
  for(const y of [0,4,17]) box(0,y,1,29,1,6,M.Timber)
  box(1,1,1,27,3,6,M.Blue)
  for(const x of [5,14,23]) {
    const metal=x===14?M.Yellow:M.Tin, y=x===14?9:7
    box(x-2,5,2,5,1,4,M.Black)
    box(x,6,3,1,y-5,2,metal)
    box(x-1,y,2,3,2,4,metal)
    box(x-2,y+2,2,5,3,4,metal)
    for(const s of [-1,1]) {
      box(x+3*s,y+1,3,1,3,1,metal)
      box(x+2*s,y+1,3,1,1,1,metal)
    }
    box(x-2,2,7,5,1,1,M.Cream)
  }
  box(1,5,6,27,12,1,M.Glass)
}

// Pitch markings replace turf cells so the player can cross them smoothly.
function arena(g,cables) {
  const {box,beam,sub,lamp}=g
  tickets(sub(902,0,792,1))
  trophyCase(sub(751,0,665,2))
  dugout(sub(695,0,847,2),M.Red)
  dugout(sub(867,0,847,2),M.Blue)
  for(let i=0;i<11;i++) box(648+i*20,0,713,20,1,120,i%2?M.Leaf:M.Grass)
  for(const x of [651,757,864]) box(x,0,716,1,1,114,M.White)
  for(const z of [716,829]) box(651,0,z,214,1,1,M.White)
  for(let i=0;i<112;i++) {
    const t=i*Math.PI/56
    box(757+Math.round(15*Math.cos(t)),0,772+Math.round(15*Math.sin(t)),2,1,2,M.White)
  }
  box(756,0,771,3,1,3,M.White)
  for(const side of [1,-1]) {
    const goal=g.of(steel).sub(side===1?864:651,0,773,side===1?1:3)
    for(const x of [-16,16]) {
      goal.box(x,0,0,2,20,2,M.White)
      goal.beam(x,18,1,x,0,11,M.Tin)
      goal.box(x,0,1,1,1,11,M.White)
    }
    goal.box(-16,18,0,34,2,2,M.White)
    for(let x=-15;x<=16;x+=4) goal.beam(x,18,1,x,1,10,M.Concrete)
    for(let k=0;k<5;k++) goal.box(-16,2+k*3,10-k*2,33,1,1,M.Concrete)
    goal.box(-35,0,-28,71,1,1,M.White)
    for(const x of [-35,35]) goal.box(x,0,-28,1,1,29,M.White)
    goal.box(-1,0,-18,3,1,2,M.White)
  }
  // Hollow grandstand. The aisles rise in half steps between the seats.
  for(let row=0;row<5;row++) {
    const z=699-row*8, y=2+row*5
    box(656,y,z,204,1,8,M.Concrete)
    box(656,y-4<0?0:y-4,z+7,204,row?5:3,1,M.Stone)
    for(const x of [656,720,784,848]) {
      box(x,y-1,z+4,12,2,4,M.Air)
      box(x,y-2,z+4,12,1,4,M.Tin)
    }
    for(let b=0;b<3;b++) for(let i=0;i<6;i++) {
      const x=670+b*64+i*8, color=(row===2 || b===1)?M.Yellow:M.Blue
      box(x+2,y+1,z+2,3,2,3,M.Steel)
      box(x,y+3,z+1,7,1,5,color)
      box(x,y+4,z+1,7,4,1,color)
    }
  }
  for(const x of [656,688,720,752,784,816,848,858]) {
    box(x,0,666,2,52,2,M.TealDarkMetal)
    beam(x,22,667,x,1,704,M.Steel,2)
    beam(x,36,667,x,49,695,M.Steel,2)
    box(x,50,665,2,2,44,M.TealDarkMetal)
    box(x,24,666,1,8,1,M.Tin)
  }
  box(653,52,661,210,1,51,M.Roof)
  box(653,49,710,210,4,2,M.Yellow)
  box(653,49,661,210,4,2,M.Blue)
  for(const x of [653,861]) box(x,49,663,2,4,47,M.Blue)
  box(656,29,666,204,1,1,M.Tin)
  // Cloth pennants hang from the fascia, above the five seating rows.
  for(let k=0;k<11;k++) {
    const x=664+k*18
    for(let i=0;i<5;i++) box(x+i,47-2*i,711,10-i*2,2,1,k%2?M.Red:M.Blue)
    box(x+2,46,712,6,2,1,M.White)
  }
  for(const x of [657,849]) {
    box(x,53,667,1,25,1,M.Iron)
    for(let i=0;i<4;i++) {
      box(x+1+3*i,68-i,667,3,9,1,x===657?M.Red:M.Blue)
      box(x+1+3*i,71-i,667,3,2,1,M.White)
    }
  }
  for(const x of [640,875]) for(const z of [677,839]) {
    box(x-1,0,z-1,5,7,5,M.Concrete)
    box(x,7,z,3,71,3,M.Iron)
    const head=sub(x+1,73,z+1,z===677?0:2)
    head.box(-10,0,-1,21,12,3,M.Steel)
    for(let i=-9;i<10;i+=5) for(let j=1;j<10;j+=5) {
      head.box(i,j,2,4,4,2,M.Black)
      head.box(i,j,4,4,4,1,M.Lamp)
    }
    if(z===677) lamp(x+1,76,z+6,10,0xe2edff)
  }
  for(const x of [641,876]) cables.push([[x,74,677],[x,74,839],12])

  // Two independent legs hold the entire sign clear of the boundary fence.
  for(const x of [731,783]) {
    box(x-2,0,846,7,5,7,M.Concrete)
    box(x,5,848,3,24,3,M.Iron)
  }
  box(724,28,847,69,26,5,M.TealDarkMetal)
  box(725,29,846,67,24,1,M.Black)
  sign(sub(758,33,845,2),'2:1',3,M.Glow)
  sign(sub(758,36,852),'ARENA 94',2,M.White)
  box(724,54,845,69,1,9,M.Tin)
  box(802,0,850,3,11,3,M.Steel)
  box(800,8,851,7,6,3,M.Yellow)
  box(802,10,854,3,2,1,M.Tail)
  for(const x of [644,816]) {
    box(x,0,848,52,8,1,M.Blue)
    box(x,3,849,52,2,1,M.Yellow)
    for(let k=0;k<=48;k+=12) box(x+k,0,847,2,9,1,M.Iron)
  }
}

// A stair takes 38 cells of run for a 26-cell rise. Each tread overlaps
// the previous one vertically to make the entire flight load-bearing.
function steps({box,beam},width=13) {
  for(let i=0;i<13;i++) box(3*i,Math.max(0,i*2-1),0,3,i?3:2,width,M.Concrete)
  for(let i=0;i<=12;i+=3) box(i*3,i*2+2,0,1,8,1,M.Iron)
  beam(0,9,0,39,35,0,M.Tin)
}
function windows(g,count,spacing=22) {
  const {box}=g.of(steel)
  for(let i=0;i<count;i++) {
    const x=i*spacing
    box(x,0,0,15,12,1,M.Glass)
    box(x-1,-1,0,17,1,3,M.Tin)
    box(x,8,1,15,1,1,M.White)
    for(const k of [0,7,14]) box(x+k,0,1,1,12,1,M.White)
  }
}
function bunk(g,cover) {
  const {box}=g.of()
  for(const x of [0,8]) {
    for(const z of [0,16]) box(x,0,z,1,8,1,M.Steel)
    box(x,3,0,1,1,17,M.Steel)
  }
  box(0,3,0,9,2,17,M.White)
  box(1,5,1,7,1,3,M.Cream)
  box(0,5,6,9,1,11,cover)
  box(0,8,0,9,1,1,M.Tin)
}

function hoseRack(g) {
  const {box}=g.of()
  box(0,0,0,42,2,6,M.Iron)
  for(const x of [0,41]) box(x,2,0,1,17,6,M.Steel)
  box(1,2,0,40,17,1,M.RedDark)
  for(const x of [8,21,34]) {
    // Concentric rolled fabric, raised hub and a short loose tail.
    for(let j=-5;j<=5;j++) {
      const span=Math.floor(Math.sqrt(29-j*j))
      box(x-span,11+j,1,2*span+1,1,4,M.Cream)
      if(Math.abs(j)<=3) {
        const inner=Math.floor(Math.sqrt(11-j*j))
        box(x-inner,11+j,5,2*inner+1,1,1,M.Wood)
      }
    }
    box(x-1,10,5,3,3,2,M.Tin)
    box(x+4,4,5,1,7,1,M.Cream)
    box(x+3,3,4,3,2,3,M.Steel)
  }
  box(-1,19,0,44,1,8,M.Red)
}

function dispatch(g) {
  const {box,beam}=g.of()
  // A wall district plan, radio handset and stacked duty sheets.
  box(0,10,1,19,14,1,M.Timber)
  box(1,11,2,17,12,1,M.Cream)
  for(const x of [3,9,14]) box(x,11,2,1,12,1,M.Tin)
  for(const y of [13,17,21]) box(1,y,2,17,1,1,M.Tin)
  beam(2,12,3,12,20,3,M.Red)
  box(12,19,3,2,2,1,M.Blue)
  for(const x of [1,16]) box(x,1,1,2,6,7,M.Timber)
  box(0,7,1,19,1,8,M.Plank)
  box(1,8,3,6,3,4,M.Black)
  box(2,9,7,3,1,1,M.TealLight)
  box(1,11,4,1,4,1,M.Iron)
  box(8,8,4,2,2,3,M.Iron)
  box(7,8,6,1,1,1,M.Black)
  box(12,8,3,6,2,5,M.White)
  box(13,10,4,1,1,4,M.Blue)
}

function station(g,world) {
  const {box,sub,beam,lamp}=g.of(masonry)
  box(998,0,692,131,1,117,M.Stone)
  for(const x of [998,1128]) box(x,1,692,1,54,117,M.Brick)
  for(const z of [692,808]) {
    box(998,1,z,131,54,1,M.RedDark)
    box(998,25,z,131,5,1,M.Cream)
    windows(sub(1002,34,z),6,21)
  }
  for(const y of [8,34]) windows(sub(1128,y,804,1),5)
  windows(sub(998,34,697,3),5)
  // The second west bay is a sheltered crew entrance by the lockers.
  windows(sub(998,8,697,3),1)
  windows(sub(998,8,741,3),3)
  const crew=sub(998,1,720,3)
  crew.box(0,0,0,13,19,1,M.Air)
  for(const x of [-1,13]) crew.box(x,0,1,1,19,1,M.Cream)
  crew.box(-2,19,0,17,2,9,M.RedDark)
  crew.box(-2,19,9,17,2,1,M.White)
  crew.door(0,0,0,13,19,'steel',M.Red)
  box(997,26,692,133,1,117,M.Concrete)
  box(995,54,689,137,2,123,M.Roof)
  box(995,53,811,137,2,1,M.White)
  for(const x of [1004,1046,1088]) {
    box(x,1,808,35,21,1,M.Air)
    box(x,22,808,35,3,1,M.Red)
    box(x,24,809,35,1,1,M.RedLight)
    g.door(x,1,808,35,21,'gate',M.Red)
    box(x,25,809,35,1,3,M.Black)
    box(x+14,25,812,7,1,1,M.Lamp)
    for(const i of [x-2,x+35]) {
      box(i,1,809,2,24,2,M.Red)
      for(let y=1;y<11;y+=4) box(i,y,811,2,2,1,M.Yellow)
      box(i,0,751,1,1,90,M.White)
    }
    // Suspended vehicle service rails and hose couplings.
    for(const z of [743,787]) {
      box(x+15,22,z,3,4,3,M.Steel)
      box(x+8,21,z,17,1,3,M.Lamp)
    }
    box(x-1,1,735,2,25,2,M.Iron)
  }
  box(996,22,809,134,1,9,M.RedDark)
  for(let i=0;i<3;i++) {
    const x=1021+42*i
    box(x-4,23,817,9,9,1,M.Black)
    sign(sub(x,25,818),String(i+1),1,M.White)
    for(const dx of [-16,16]) {
      box(x+dx,0,824,2,7,2,M.Yellow)
      for(const y of [2,5]) box(x+dx,y,824,2,1,2,M.Black)
    }
  }
  hoseRack(sub(997,0,743,3))
  hoseRack(sub(1000,1,779,1))
  dispatch(sub(1128,0,742,3))
  // Long removable ladder on the east wall and two rainwater pipes.
  for(const z of [702,799]) box(1129,0,z,2,54,2,M.Tin)
  for(const z of [734,783]) box(1129,8,z,4,3,2,M.Iron)
  for(const y of [11,18]) box(1132,y,727,1,1,66,M.Yellow)
  for(let z=729;z<793;z+=3) box(1132,12,z,1,6,1,M.Tin)
  box(1028,54,810,72,17,2,M.Red)
  sign(sub(1064,57,812),'FIRE 4',2,M.White)
  lamp(1062,18,787,7)
  // Open lockers with helmets, jackets, and boots.
  for(let k=0;k<9;k++) {
    const x=1005+k*8
    box(x,1,694,8,18,6,M.Iron)
    box(x+1,2,696,6,16,4,M.Black)
    box(x+2,6,697,4,8,2,M.Roof)
    box(x+2,8,699,4,1,1,M.Yellow)
    box(x+1,14,696,6,1,4,M.Tin)
    box(x+2,15,697,4,2,3,M.Yellow)
    for(const i of [1,5]) box(x+i,2,698,2,3,2,M.Rubber)
    box(x,1,700,1,18,5,M.Red)
  }
  box(1088,26,703,33,13,14,M.Air)
  steps(sub(1082,1,703),14)
  // Sleep quarters separated from the mess.
  box(998,27,758,131,27,1,M.Cream)
  box(1057,27,758,15,19,1,M.Air)
  g.door(1057,27,758,15,19,'wood',M.Timber)
  for(const x of [1005,1023,1041,1081,1099]) bunk(sub(x,27,760),M.Blue)
  for(const x of [1010,1042,1074]) bench(sub(0,27,0),x,728,20)
  for(const x of [1018,1050,1082]) {
    box(x,36,729,6,1,5,M.White)
    box(x+1,37,730,4,1,3,M.Wood)
    box(x+1,38,730,4,1,3,M.Leaf)
    box(x+1,39,730,4,1,3,M.Plank)
    box(x+6,36,730,2,3,2,M.Cream)
    box(x+6,38,730,1,1,1,M.Timber)
  }
  box(1110,26,775,8,1,8,M.Air)
  box(1113,1,778,2,53,2,M.Yellow)
  // The prominent hose tower sits outside the stairwell. The open base
  // leads directly into the apparatus hall through its rear service door.
  for(const x of [1085,1126]) box(x,0,659,1,99,33,M.Red)
  for(const z of [659,691]) box(1085,0,z,42,99,1,M.RedDark)
  box(1099,0,691,15,1,2,M.Stone)
  box(1099,1,691,15,21,2,M.Air)
  g.door(1099,1,691,15,21,'steel',M.Iron)
  for(const y of [8,31,54,77]) {
    windows(sub(1099,y,659,2),1)
    box(1084,y+12,658,44,2,2,M.White)
    if(y>31) windows(sub(1099,y,692),1)
  }
  for(const x of [1093,1118]) {
    box(x,4,673,2,92,2,M.Yellow)
    beam(x,94,674,1126,94,674,M.Iron)
  }
  box(1083,99,657,46,2,37,M.Roof)
  box(1104,101,673,3,14,3,M.Tin)
  box(1104,115,673,3,2,3,M.Tail)
  // Mechanical clock at the street end of the drying tower.
  for(let y=-10;y<=10;y++) {
    const r=Math.floor(Math.sqrt(110-y*y))
    box(1112-r,70+y,657,2*r+1,1,2,M.Black)
    if(Math.abs(y)<9) box(1114-r,70+y,656,2*r-3,1,1,M.White)
  }
  for(const d of [-7,7]) {
    box(1112+d,69,655,1,2,1,M.Black)
    box(1111,70+d,655,2,1,1,M.Black)
  }
  box(1112,66,655,1,5,1,M.Iron)
  beam(1112,70,655,1107,74,655,M.Red)
  // Drainage grilles and a covered connection cabinet along the back.
  for(const x of [1007,1037]) {
    box(x,3,689,18,14,3,M.Iron)
    for(let y=4;y<17;y+=2) box(x+1,y,688,16,1,1,M.Tin)
    box(x-1,17,687,20,1,5,M.RedDark)
  }
  world.building(995,0,689,137,84,131,[26,54])
}

// Shallow steel mesh basket on four casters with a blue push bar.
function trolley({box,beam}) {
  for(const x of [0,6]) {
    for(const z of [1,9]) box(x,0,z,1,2,2,M.Rubber)
    box(x,2,1,1,1,10,M.Steel)
    beam(x,2,9,x,8,11,M.Iron)
    for(let z=0;z<10;z+=2) box(x,6,z,1,3,1,M.Tin)
    box(x,9,0,1,1,11,M.Tin)
  }
  box(0,5,0,7,1,10,M.Steel)
  for(const z of [0,9]) {
    box(1,9,z,5,1,1,M.Tin)
    for(let x=1;x<6;x+=2) box(x,6,z,1,3,1,M.Tin)
  }
  box(0,9,11,7,1,1,M.Blue)
}

function retailYard({box,sub,beam}) {
  // Open cart shelter. The two rows run out towards the pavement.
  for(const x of [659,695]) {
    for(const z of [943,963]) box(x,0,z,2,22,2,M.TealDark)
    for(const y of [5,10]) box(x,y,943,2,1,21,M.Steel)
    beam(x,17,943,x,21,949,M.TealDark)
  }
  box(658,22,940,40,1,25,M.Glass)
  box(658,21,940,40,3,1,M.Yellow)
  for(let i=0;i<3;i++) trolley(sub(670+10*i,0,960,2))
  // Street-facing panel of sample shingles and sale tags.
  for(const x of [817,848]) box(x,0,953,2,23,2,M.Iron)
  box(817,5,952,33,18,1,M.Blue)
  for(let i=0;i<4;i++) {
    const x=819+8*i
    for(let j=0;j<3;j++)
      box(x,11+3*j,949+j,6,3,3-j,[M.Roof,M.Brick,M.TealDark,M.RedDark][i])
    box(x,7,951,6,2,1,M.White)
    for(let k=0;k<=i;k++) box(x+k,8,950,1,1,1,M.Black)
  }
  // Yellow portal over the receiving door, with paired guard posts.
  box(731,23,1096,50,2,10,M.Orange)
  box(737,25,1102,38,10,2,M.Blue)
  sign(sub(756,27,1104),'LOADING',1,M.White)
  for(const x of [733,777]) {
    box(x,0,1100,2,23,2,M.Steel)
    box(x-1,0,1109,4,9,4,M.Iron)
    for(const y of [2,6]) box(x-1,y,1109,4,2,4,M.Yellow)
  }
  // Beam stocks separated by battens. Three straps wrap the load.
  for(const z of [1030,1045,1060]) {
    box(870,0,z,11,2,2,M.Timber)
    box(870,7,z,11,1,2,M.Timber)
  }
  for(const x of [871,874,877]) for(const y of [2,8]) {
    box(x,y,1024,3,5,43,M.Plank)
    box(x,y+3,1024,3,1,43,M.Wood)
  }
  for(const z of [1033,1044,1057]) box(871,2,z,9,11,1,M.Teal)
  for(const z of [1007,1055]) {
    box(645,6,z,1,15,28,M.Blue)
    box(644,12,z+3,1,3,20,M.White)
    for(const dy of [-5,5]) beam(644,13+dy,z+18,644,13,z+23,M.White)
  }
}

function displayBoard(g) {
  const {box,beam}=g.of()
  box(0,1,0,32,19,1,M.Plank)
  for(let x=1;x<31;x+=3) for(let y=2;y<19;y+=3) box(x,y,0,1,1,1,M.Timber)
  box(0,19,1,32,2,1,M.Orange)
  // Two spanners, graduated spirit level and paint rollers.
  for(const x of [4,10]) {
    box(x,6,1,1,9,1,M.Steel)
    box(x-1,14,1,3,1,1,M.Tin)
    for(const dx of [-1,1]) box(x+dx,15,1,1,2,1,M.Tin)
    box(x-1,5,1,3,2,1,M.Tin)
    box(x,5,1,1,1,1,M.Iron)
  }
  box(14,3,1,2,14,1,M.Yellow)
  for(const y of [5,10,14]) box(14,y,1,2,1,1,M.Leaf)
  for(const x of [19,26]) {
    box(x,13,1,5,2,2,M.Cream)
    beam(x+4,12,1,x+2,10,1,M.Tin)
    box(x+2,5,1,1,5,1,M.Red)
  }
}

// A DIY superstore. North-facing doors lead past two cash desks to the
// lumber racks, paint shelves, tile samples and the rear loading court.
function depot(g,world) {
  const {box,beam,sub,lamp}=g.of(steel)
  box(646,0,968,220,1,128,M.Concrete)
  for(const x of [646,865]) box(x,1,968,1,42,128,M.Tin)
  for(const z of [968,1095]) {
    box(646,1,z,220,42,1,M.Teal)
    box(646,26,z,220,6,1,M.Yellow)
    box(738,1,z,36,26,1,M.Air)
    for(const x of [648,778]) windows(sub(x,7,z),4)
    for(let x=650;x<865;x+=18) box(x,32,z,2,9,1,M.Glass)
  }
  // Glazed sidelights flank the entrance. The rear bay stays full width
  // so a forklift has a straight run between the merchandise racks.
  const entry=sub(773,1,968,2)
  for(const x of [0,30]) {
    entry.box(x,0,0,6,20,1,M.Glass)
    entry.box(x,0,0,6,2,1,M.TealDark)
    entry.box(x,9,0,6,1,1,M.Yellow)
    for(const dx of [0,5]) entry.box(x+dx,0,0,1,20,1,M.TealDark)
  }
  entry.box(0,20,0,36,6,1,M.TealDark)
  for(let x=1;x<36;x+=7) entry.box(x,21,0,6,4,1,M.Glass)
  entry.door(6,0,0,24,20,'shop',M.TealDark)
  box(738,23,1095,36,4,1,M.Steel)
  g.door(738,1,1095,36,22,'gate',M.Orange)
  for(const x of [646,865]) for(let z=970;z<1094;z+=12) box(x-1,1,z,3,42,2,M.Steel)
  for(let x=650;x<=860;x+=35) {
    if(x!==755) for(const z of [970,1092]) box(x,1,z,2,42,2,M.TealDark)
    box(x,32,970,2,2,124,M.TealDark)
    for(let i=0;i<8;i++) beam(x,i%2?42:34,970+15*i,x,i%2?34:42,985+15*i,M.Steel)
  }
  box(644,43,966,224,1,132,M.Roof)
  for(const z of [990,1030,1070]) {
    box(655,43,z,201,1,11,M.Glass)
    for(let x=655;x<857;x+=12) box(x,43,z,1,1,11,M.Iron)
    box(651,31,z+5,210,1,1,M.Tin)
    for(let x=660;x<856;x+=32) box(x,30,z+4,18,1,3,M.Lamp)
  }
  box(644,41,965,224,4,1,M.Orange)
  box(703,25,954,106,2,14,M.Yellow)
  box(720,27,960,72,22,3,M.Blue)
  sign(sub(756,30,959,2),'CEMENT',3,M.White)
  lamp(756,21,964,7)
  for(const x of [707,800]) {
    box(x,1,955,3,24,3,M.TealDark)
    box(x,1,982,12,8,18,M.Teal)
    box(x-1,9,982,14,1,18,M.Black)
    box(x+3,10,988,6,5,2,M.Steel)
    box(x+4,11,987,4,3,1,M.Glow)
    box(x+4,10,984,5,1,2,M.White)
    box(x+15,1,987,8,4,8,M.Iron)
    box(x+15,5,987,8,1,8,M.Red)
    // Sample cards fan out beside the scanner. Stacked cans stand behind.
    for(let i=0;i<4;i++) {
      box(x+2+i*2,10,994,2,1,4,[M.Yellow,M.Orange,M.Red,M.Blue][i])
      box(x+2+i*2,10,997,2,1,1,M.White)
    }
    box(x+9,10,985,2,5,2,M.Black)
    box(x+7,15,985,4,2,2,M.Rubber)
    box(x+7,15,987,3,1,1,M.Tail)
    for(const k of [1,7]) {
      box(x+k,1,1002,5,6,5,M.White)
      box(x+k,3,1002,5,3,5,k===1?M.Teal:M.Red)
      box(x+k,7,1002,5,1,5,M.Tin)
    }
  }
  for(const x of [664,705,795,836]) for(const z of [1010,1051]) {
    for(const i of [x,x+12]) for(const k of [z,z+24]) box(i,1,k,2,24,2,M.Blue)
    for(let row=0;row<3;row++) {
      const y=2+row*8
      box(x,y,z,14,1,26,M.Orange)
      if(x===664) for(let j=0;j<3;j++)
        box(x+1+j*4,y+1,z-2,3,3,30,row===0?M.Timber:row===1?M.Plank:M.Wood)
      if(x===705) for(let j=0;j<4;j++) for(const i of [x+1,x+8]) {
        box(i,y+1,z+2+j*6,5,5,5,[M.Red,M.Teal,M.Yellow,M.White][(row+j)%4])
        box(i,y+6,z+2+j*6,5,1,5,M.Tin)
      }
      if(x===795) for(let j=0;j<5;j++) box(x+1,y+1,z+1+5*j,12,5,4,j%2?M.Cream:M.Brick)
      if(x===836) for(let j=0;j<2;j++) {
        box(x+2,y+1,z+2+12*j,10,6,10,M.Plank)
        box(x+6,y+1,z+2+12*j,2,6,10,M.Timber)
      }
    }
  }
  for(const x of [653,692,795,822]) {
    pallet(g,x,0,1117)
    crate(g,x,2,1117,11,9,9)
    crate(g,x+1,12,1117)
  }
  retailYard(g)
  displayBoard(sub(647,0,1048,1))
  displayBoard(sub(864,0,1017,3))
  // Numbered boards identify the four merchandise aisles from both ends.
  for(let i=0;i<4;i++) {
    const x=[670,711,801,842][i]
    box(x-4,23,1010,10,10,2,M.Blue)
    sign(sub(x,25,1009,2),String(i+1),1,M.White)
    box(x,33,1010,1,10,1,M.Steel)
  }
  world.building(644,0,954,224,50,145,[43])
}

function waitingSeats(g,shade) {
  const {box}=g.of()
  for (const x of [2,20]) box(x,0,1,2,4,5,M.Iron)
  box(1,3,3,22,1,2,M.Steel)
  for(const x of [1,9,17]) {
    box(x,4,1,7,1,5,shade)
    box(x,5,6,7,5,1,shade)
    box(x,4,6,7,1,1,M.TealDark)
    box(x+3,8,6,2,1,1,M.White)
  }
  for(const x of [0,8,16,24]) {
    box(x,4,4,1,3,1,M.Iron)
    box(x,6,1,1,1,5,M.Timber)
  }
  // A folded paper on the last chair.
  box(18,5,2,5,1,4,M.White)
  box(18,5,3,5,1,1,M.Tin)
}

function chair({box}) {
  for(const x of [0,8]) {
    box(x,0,3,1,7,3,M.Rubber)
    box(x,1,2,1,5,5,M.Iron)
    box(x,2,1,1,3,7,M.Rubber)
    box(x,3,4,1,1,1,M.Tin)
    box(x,10,0,1,1,4,M.Black)
    box(x,4,2,1,7,1,M.Iron)
  }
  box(1,4,2,7,1,6,M.TealDark)
  box(1,5,2,7,5,1,M.Teal)
  for(const x of [2,6]) {
    box(x,1,7,1,4,1,M.Iron)
    box(x,0,7,1,2,2,M.Black)
    box(x-1,1,9,3,1,3,M.Steel)
  }
}

function clinicEntrance(g) {
  const {box,sub,door}=g.of(steel)
  // The garden door opens into the ground-floor waiting area.
  box(1081,1,1085,14,19,3,M.Air)
  door(1081,1,1085,14,19,'glass',M.Teal)
  for(const x of [1080,1095]) {
    box(x,1,1086,1,19,1,M.Teal)
    box(x,0,1094,1,21,1,M.Iron)
  }
  box(1078,20,1086,20,1,12,M.Glass)
  box(1078,20,1097,20,2,1,M.Teal)
  for(const x of [1018,1101]) {
    box(x,0,1087,23,3,8,M.Concrete)
    box(x+1,3,1088,21,1,6,M.Timber)
    for(const k of [3,8,14,19]) flowers(sub(x+k,4,1091),x*67+k)
  }
  // Pharmacy cross and a second pharmacy sign facing the west road.
  box(992,27,1029,7,2,2,M.Iron)
  box(992,41,1029,7,2,2,M.Iron)
  box(983,26,1029,16,18,2,M.TealDark)
  box(989,28,1028,4,14,4,M.White)
  box(985,33,1028,12,4,4,M.White)
  box(997,48,1007,2,10,35,M.Teal)
  sign(sub(996,50,1024,3),'PHARMACY',1,M.White)
  for(const x of [1030,1086]) {
    box(x,0,961,9,2,7,M.Timber)
    shrub(sub(x+4,2,964),x,3)
  }
  box(1044,5,974,8,12,2,M.Blue)
  box(1045,6,973,6,10,1,M.White)
  for(const y of [7,9,11,13]) box(1046,y,972,y%3+2,1,1,M.Teal)
  chair(sub(1079,0,965,2))
}

function clinic(g,world) {
  const {box,sub,lamp}=g.of(masonry)
  for(const y of [0,26,52,78]) box(999,y,976,126,1,110,y===78?M.Roof:M.White)
  for(const x of [999,1124]) box(x,1,976,1,77,110,M.Concrete)
  for(const z of [976,1085]) box(999,1,z,126,77,1,M.Cream)
  for(const y of [0,26,52]) {
    for(const z of [976,1085]) {
      windows(sub(1004,y+7,z),5,24)
      box(998,y+22,z-1,128,3,3,M.Teal)
    }
    for(const x of [999,1124]) windows(sub(x,y+7,x===999?984:1077,x===999?3:1),4,24)
    // A wide centre aisle serves both wards and the stairwell.
    for(const x of [1034,1092]) {
      box(x,y+1,977,1,25,52,M.White)
      box(x,y+1,994,1,18,12,M.Air)
      const west=x===1034
      sub(x,y+1,west?1005:994,west?1:3).door(0,0,0,12,18,'wood',west?M.Teal:M.Blue)
    }
    box(1000,y+1,1028,124,25,1,M.TealLight)
    for(const x of [1011,1054,1101]) {
      box(x,y+1,1028,13,18,1,M.Air)
      g.door(x,y+1,1028,13,18,x===1054?'glass':'wood',x===1101?M.Blue:M.Teal)
      box(x,y+25,1037,13,1,2,M.Lamp)
    }
    for(const x of [1007,1104]) {
      bunk(sub(x,y+1,980),M.TealLight)
      box(x+10,y+1,982,5,7,5,M.Tin)
      box(x+10,y+8,983,5,6,2,M.Black)
      box(x+10,y+10,985,5,1,1,M.Leaf)
      box(x-3,y+1,984,1,14,1,M.Iron)
      box(x-4,y+11,985,3,4,2,M.Glass)
    }
    if(y) for(const x of [1041,1056,1072]) bunk(sub(x,y+1,979),M.Teal)
    for(const x of [1058,1097]) waitingSeats(sub(x,y+1,1058),y===26?M.Blue:M.Teal)
    chair(sub(1003,y+1,1041))
    // A pleated privacy curtain on a rail, with a gap at the aisle end.
    for(const x of [1026,1099]) {
      box(x,y+22,977,1,1,16,M.Iron)
      for(const z of [978,990]) box(x,y+23,z,1,3,1,M.Steel)
      for(let i=0;i<10;i++) {
        box(x,y+4,978+i,1,18,1,M.TealLight)
        if(i%2) box(x+1,y+4,978+i,1,18,1,M.Teal)
        box(x,y+17,978+i,1,1,1,M.White)
      }
    }
    if(y<52) {
      box(1023,y+26,1064,33,1,14,M.Air)
      steps(sub(1017,y+1,1064),14)
    }
  }
  box(1053,1,974,19,19,5,M.Air)
  box(1053,19,976,19,1,1,M.TealDark)
  sub(1071,1,976,2).door(0,0,0,19,18,'glass',M.TealDark)
  box(1052,19,960,21,2,16,M.TealDark)
  for(const x of [1052,1071]) box(x,0,961,2,19,2,M.Tin)
  box(1040,1,1006,10,8,18,M.Teal)
  box(1039,9,1005,12,1,20,M.White)
  box(1046,10,1010,2,5,8,M.Black)
  box(1048,11,1011,1,3,6,M.Glow)
  box(1042,10,1011,3,1,6,M.Steel)
  box(1041,10,1020,6,2,4,M.White)
  box(1042,12,1021,4,1,1,M.Tin)
  box(1047,10,1021,2,3,2,M.Teal)
  box(1047,13,1021,1,2,1,M.Blue)
  box(1048,13,1022,1,3,1,M.Red)
  for(const y of [0,26,52]) {
    // Wall file trays labelled by ward. The lowest tray is a little open.
    box(1093,y+6,1007,2,14,15,M.Timber)
    for(let j=0;j<3;j++) {
      box(1095,y+6+4*j,1007,4,1,15,M.Wood)
      for(let k=0;k<6;k++) {
        box(1095,y+7+4*j,1008+k*2,3,3,2,[M.Teal,M.Blue,M.Cream][(k+j)%3])
        box(1098,y+8+4*j,1008+k*2,1,1,1,M.White)
      }
    }
  }
  box(1061,18,969,4,1,4,M.Lamp)
  lamp(1062,16,969,5,0xd5feff)
  for(const y of [0,26]) {
    const half=y?26:34
    box(1062-half,32+y,973,2*half+1,14,3,M.TealDark)
    sign(sub(1062,34+y,972,2),y?'CLINIC':'PHARMACY',2,M.White)
  }
  box(1051,79,988,23,23,3,M.Teal)
  box(1058,82,987,9,17,5,M.White)
  box(1054,86,987,17,9,5,M.White)
  for(const x of [1015,1092]) {
    box(x,79,1049,17,8,19,M.Tin)
    for(let i=1;i<16;i+=2) box(x+i,87,1050,1,1,17,M.Iron)
  }
  clinicEntrance(g)
  // Open pharmacy shelves behind the counter, stocked by box size.
  for(const y of [5,10,15,20]) {
    box(1035,y,1006,4,1,16,M.Timber)
    for(let i=0;i<5;i++) {
      const z=1007+i*3
      box(1035,y+1,z,3,2+i%3,2,M.White)
      box(1038,y+1,z,1,1,2,[M.Red,M.Teal,M.Blue][(i+y)%3])
    }
  }
  world.building(998,0,960,128,104,126,[26,52,78])
}

export function campus(g,world) {
  const cables=[]
  arena(g,cables)
  station(g,world)
  depot(g,world)
  clinic(g,world)
  const trees={
    birch:[[630,707,43],[632,808,37],[886,718,46],[876,817,40],[997,836,39],[1130,834,42]],
    spruce:[[630,995,47],[631,1060,41],[887,981,39],[887,1087,48]],
    cherry:[[1008,948,42],[1136,1008,40],[1136,1064,37]],
  }
  for(const [kind,sites] of Object.entries(trees)) {
    for(const [x,z] of sites) treePit(g.sub(x,0,z),x+z)
    plantTrees(g,kind,sites)
  }
  return {cables,landmarks:[
    {x:757,z:772,title:'Arena 94'},{x:1062,z:761,title:'Fire Station'},
    {x:756,z:1030,title:'Supply Yard'},{x:1062,z:1028,title:'Clinic'},
  ]}
}
