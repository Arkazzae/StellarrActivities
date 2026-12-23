import { M, steel } from './materials.js'
import { frame } from './harbour.js'
import { lampCells } from './fixtures.js'

function desk({box},x,z){
  box(x,0,z,18,1,7,M.Timber)
  for(const a of [x,x+15]) box(a,1,z,3,6,7,M.Wood)
  box(x,7,z,18,1,7,M.Plank)
  box(x+5,8,z+1,3,2,3,M.Black)
  box(x+2,10,z+1,9,6,1,M.Iron)
  box(x+3,11,z+2,7,4,1,M.TealLight)
  box(x+4,12,z+3,3,1,1,M.Cream)
  box(x+3,8,z+5,8,1,2,M.Iron)
  box(x+14,8,z+3,2,2,2,M.Red)
  box(x+16,9,z+3,1,1,1,M.Red)
  for(const a of [x+5,x+10]) for(const b of [z+9,z+13])box(a,0,b,1,4,1,M.Iron)
  box(x+5,4,z+9,6,1,5,M.TealDark)
  box(x+5,5,z+13,6,6,1,M.Teal)
}

export function lifebuoy(g) {
  const {box,beam}=g.of()
  for(const s of [-1,1]) {
    box(-2,s*4,0,6,2,2,M.Orange)
    box(s*4,-2,0,2,6,2,M.Orange)
    box(0,s*4,0,1,2,2,M.Cream)
    box(s*4,0,0,2,1,2,M.Cream)
    for (const t of [-1,1]) beam(2*s,4*t,0,4*s,2*t,0,M.RedLight,2)
  }
}

function louvres({box},w) {
  box(0,0,0,w,9,2,M.Iron)
  for(let y=1;y<9;y+=2) box(1,y,2,w-2,1,1,M.Tin)
  for(const x of [0,w-1]) box(x,0,2,1,9,1,M.Steel)
  box(-1,9,0,w+2,1,5,M.Roof)
}

function toolBoard({box}, color) {
  box(0,0,0,21,11,1,M.Timber)
  box(1,1,0,19,9,1,M.Wood)
  for (let i=0;i<4;i++) {
    const x=2+i*3
    box(x,2+i,1,1,6-i,1,M.Tin)
    box(x-1,7,1,3,1,1,M.Steel)
    for(const a of [-1,1]) box(x+a,8,1,1,1,1,M.Steel)
  }
  for(const x of [15,18]) {
    box(x,1,1,1,4,1,color)
    box(x,5,1,1,4,1,M.Tin)
  }
  box(-1,-1,0,23,1,3,M.Plank)
}

// Metal hoist with a two-part chain fall hung from the middle roof truss.
function tackle({box}) {
  box(-4,36,-2,9,3,5,M.Yellow)
  for (const x of [-3,2]) {
    box(x,32,-1,2,4,3,M.Iron)
    box(x,25,0,1,7,1,M.Tin)
    for(let i=0;i<6;i+=2) box(x,25+i,0,2,1,1,M.Iron)
  }
  box(-3,24,-1,7,2,3,M.Orange)
  box(-1,21,0,1,3,1,M.Steel)
  box(-1,20,0,4,1,1,M.Steel)
  box(2,21,0,1,2,1,M.Steel)
}

function repairHall(hall) {
  const {box,beam,sub}=hall
  desk(hall,64,100)
  for (const x of [10,14,18,22]) {
    box(x,9,9,2,4,2,M.RedDark)
    box(x,13,9,2,1,2,M.Tin)
    box(x,10,10,2,2,1,M.Cream)
  }
  for(const x of [11,65]) toolBoard(sub(x,14,2),x===11?M.Red:M.Blue)
  tackle(sub(55,0,62))
  // Lofting table with a half-hull drawing, rulers, and a vise on one end.
  box(71,9,6,11,1,6,M.Blue)
  beam(72,9,8,76,9,10,M.Cream)
  box(76,9,10,5,1,1,M.Cream)
  box(72,9,7,9,1,1,M.Cream)
  box(74,10,6,1,1,7,M.Plank)
  box(84,9,10,4,3,3,M.TealDark)
  for(const x of [84,87]) box(x,12,10,1,2,3,M.Tin)
  box(88,10,11,2,1,1,M.Iron)
  box(89,9,11,1,4,1,M.Steel)
  // Rails, cabin lights and a capstan on the fishing launch.
  for(const side of [-1,1]) {
    const x=39+side*11
    for(const z of [40,46,52]) box(x,12,z,1,7,1,M.Tin)
    box(x,18,40,1,1,13,M.Tin)
    beam(x,18,52,39+side*3,20,72,M.Tin)
    box(39+side*3,14,72,1,6,1,M.Tin)
    box(38+side*8,25,60,3,1,2,M.Iron)
    box(38+side*8,26,60,3,2,2,side>0?M.Tail:M.Leaf)
  }
  box(37,13,66,5,1,5,M.Timber)
  box(38,14,67,3,3,3,M.Iron)
  box(37,17,66,5,1,5,M.Steel)
  lifebuoy(sub(39,18,63))
  // Gable vents and an illuminated inspection gantry above the numerals.
  for(const side of [sub(0,0,122),sub(96,0,0,2)]) {
    for(const x of [18,67]) louvres(side.sub(x,39,1),12)
    for(const x of [34,62]) {
      side.box(x,40,1,1,2,7,M.Iron)
      side.box(x-2,41,6,5,2,3,M.Steel)
      side.box(x-1,40,7,3,1,2,M.Glow)
    }
  }
  const east=sub(96,0,122,1)
  for (const x of [34,64,92]) {
    east.box(x,5,1,2,32,2,M.Iron)
    for(const y of [8,19,33]) east.box(x-1,y,1,4,1,3,M.Tin)
  }
  for(const y of [5,8]) east.box(34,y,2,60,2,2,M.Steel)
  east.box(84,4,4,7,7,2,M.Yellow)
  for(const x of [85,87,89]) east.box(x,6,6,1,3,1,M.Iron)
  // Colour-coded tray of old paint beside the mechanic's desk.
  box(58,0,99,5,1,15,M.Timber)
  for(const [j,color] of [M.Red,M.Teal,M.Cream].entries()) {
    const z=100+j*5
    box(59,1,z,4,4,4,M.Tin)
    box(59,2,z,4,2,4,color)
    box(60,4,z+1,2,1,2,color)
  }
}

function hoseReel({box,beam},color) {
  box(-1,-1,0,3,3,6,M.Iron)
  for(const z of [1,5]) for(const s of [-1,1]) {
    box(-3,4*s,z,7,1,1,color)
    box(4*s,-3,z,1,7,1,color)
    for(const t of [-1,1]) beam(0,0,z,3*s,3*t,z,color)
  }
  box(-3,-3,2,7,7,3,M.Rubber)
  box(-1,-1,6,3,3,1,M.Tin)
  box(4,-8,3,1,8,1,M.Rubber)
  box(4,-9,3,1,2,1,M.Yellow)
}

function stores({sub,box}) {
  const face=sub(0,0,72)
  const digits=[[2,6,2,2,7],[7,1,7,4,7],[7,1,7,1,7]]
  for (const [i,x] of [4,46,88].entries()) {
    const color=[M.TealDark,M.Blue,M.RedDark][i]
    // Bay numbers, shutter chains and lamps above the loading aprons.
    const sign=face.sub(x+4,25,4)
    sign.box(0,0,-3,9,8,4,M.White)
    sign.box(1,1,1,7,6,1,color)
    for(const [j,line] of digits[i].entries()) for(let k=0;k<3;k++) {
      if(line & (4>>k)) sign.box(3+k,6-j,2,1,1,1,M.White)
    }
    for(const a of [34,36]) face.box(x+a,9,-2,1,17,1,M.Iron)
    face.box(x+34,9,-2,3,1,1,M.Yellow)
    face.box(x+25,25,3,8,3,1,M.Iron)
    face.box(x+26,26,4,2,1,1,i===2?M.Tail:M.Leaf)
    face.box(x+29,26,4,3,1,1,i===2?M.Cream:M.Lamp)
    louvres(sub(x+30,18,0,2),23)
    toolBoard(sub(x+7,15,2),color)
    // Bins of small bearings, fasteners and seals on the worktops.
    for(const a of [12,16,20]) {
      box(x+a,9,7,3,2,5,color)
      box(x+a+1,10,8,1,1,3,M.Iron)
      box(x+a+1,10,9,1,1,1,M.Tin)
      box(x+a,10,11,3,1,1,M.Cream)
    }
  }
  for(const x of [36,78]) for (const z of [15,25,35,44]) {
    for (const y of [2,12]) box(x+1,y,z,5,1,3,M.Cream)
    box(x+1,13,z+2,1,2,3,M.Yellow)
  }
  // Spares shop, spare wheels on racks and two wall-mounted hose drums.
  const end=sub(128,0,72,1)
  for(const x of [15,40]) {
    hoseReel(end.sub(x,15,-2,2),x===15?M.Orange:M.Blue)
    louvres(end.sub(x-7,18,1),16)
  }
  for(const x of [100,107,114]) {
    box(x,0,51,2,9,2,M.Steel)
    for(const y of [1,4,7]) {
      box(x-2,y,49,6,2,6,M.Rubber)
      box(x-1,y+1,50,4,1,4,M.Iron)
      box(x,y+1,51,2,1,2,M.Steel)
    }
  }
  box(97,0,48,22,1,8,M.Timber)
}

function signals(g) {
  const {box,beam}=g.of(steel)
  // The console faces the middle of the chart room.
  for(const x of [46,61]) box(x,0,25,2,8,7,M.Blue)
  box(45,8,24,19,1,9,M.Wood)
  box(47,9,26,15,6,5,M.TealDark)
  box(48,10,31,3,4,1,M.Glass)
  box(51,10,31,3,3,1,M.Yellow)
  box(52,11,31,1,1,1,M.Tail)
  for(const x of [55,57,59]) {
    box(x,10,31,1,4,1,M.Black)
    box(x,10+x%4,32,1,1,1,M.Tin)
  }
  box(48,15,27,1,6,1,M.Tin)
  box(49,16,27,2,1,1,M.Iron)
  box(50,15,27,2,1,1,M.Steel)
  // Twin flared horns share a small tower on the roof.
  box(25,30,61,4,10,4,M.Steel)
  box(18,39,61,18,2,4,M.Blue)
  for (const x of [21,32]) {
    box(x-1,41,61,3,4,10,M.Iron)
    for (let i=0;i<=3;i++) {
      box(x-1-i,41-i,69+i*2,3+2*i,4+2*i,2,M.Tin)
      box(x-i,42-i,70+i*2,1+2*i,2+2*i,1,M.Roof)
    }
  }
  // Mast signal flags and stays.
  for(const z of [1,22]) beam(58,49,10,58,30,z,M.Iron)
  box(59,47,10,14,1,1,M.Iron)
  for(const [i,id] of [M.Red,M.Blue,M.Yellow].entries()) {
    box(60+i*5,42,10,4,5,1,id)
    box(60+i*5,43+i,10,4,1,1,M.White)
  }
}

function chartRoom(office) {
  const {box,beam,sub}=office
  desk(office,24,16)
  signals(office)
  // Navigational chart with depth contours, compass and a marked route.
  box(6,5,55,1,16,21,M.Timber)
  box(7,6,56,1,14,19,M.Blue)
  for(const z of [56,70]) for(let i=0;i<5;i++) box(7,6,z+i,1,5+i,1,M.Sand)
  beam(7,14,57,7,10,66,M.White)
  beam(7,10,66,7,17,72,M.White)
  for(const [y,z] of [[14,57],[10,66],[17,72]]) box(8,y,z,1,1,1,M.Red)
  for(const z of [56,74]) box(2,6,z,5,1,1,M.Steel)
  box(21,9,42,8,1,5,M.Cream)
  box(25,9,42,1,1,5,M.Timber)
  box(30,9,43,2,2,3,M.Glass)
  // A life belt, striped canvas over the entry and an exterior tide clock.
  const front=sub(0,0,82)
  lifebuoy(front.sub(10,9,1))
  front.box(10,8,1,1,2,4,M.Blue)
  for(let i=0;i<7;i++) {
    const id=i%2?M.Blue:M.White
    front.box(16+i*5,19,14,5,3,1,id)
    front.box(16+i*5,22,0,5,1,15,id)
  }
  front.box(55,6,1,11,11,1,M.TealDark)
  front.box(56,7,2,9,9,1,M.White)
  front.box(60,11,3,1,4,1,M.Black)
  front.beam(60,11,3,63,9,3,M.Red)
  for(const x of [5,63]) {
    box(x,4,-3,2,22,2,M.Tin)
    for(const y of [6,21]) box(x-1,y,-4,4,1,4,M.Iron)
  }
}

export function portDetails(world,level) {
  const {offset}=level
  const g=frame(world,level.lights,offset)
  const {box}=g
  // Keep the switch on the fixed left runner, reachable with the gate shut.
  box(202,9,200,3,5,1,M.Iron)
  box(203,11,201,1,1,1,M.Leaf)
  box(202,14,200,1,17,1,M.Steel)
  repairHall(g.sub(176,0,76))
  stores(g.sub(5,0,210,1))
  // Manuals, parts bins and jars at the back of the dockmaster's office.
  const office=g.sub(348,0,284,3)
  chartRoom(office)
  for(const x of [2,64]){
    for(const z of [24,42]) office.box(x,0,z,2,20,2,M.Timber)
    for(let y=1;y<=19;y+=6){
      office.box(x,y,24,2,1,19,M.Plank)
      if(y===19) continue
      for(let z=26;z<41;z+=2) office.box(x,y+1,z,2,2+(z+y)%3,2,[M.Teal,M.Red,M.Cream,M.Blue,M.Wood][(z+y)%5])
    }
  }
  level.lamps=lampCells(world,offset+179,offset+270,80,192,42)
}
