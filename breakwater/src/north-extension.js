import { M } from './materials.js'
import { WEST } from './geography.js'
import { crate, drum, pallet } from './harbour.js'
import { sign } from './lettering.js'
import { flowerBox, ivy, shrub, treePit } from './garden.js'
import { plantTrees } from './trees.js'

// Street fronts face south (+Z). All dimensions use the district's 12.5 cm
// grid. Recessed windows open into shallow rooms behind the street wall.
function shell({box},r,d,h,wall) {
  box(-r,0,-d,2*r+1,h,2,wall)
  for(const x of [-r,r-1]) box(x,0,-d,2,h,d,wall)
  box(-r,0,-2,2*r+1,h,2,wall)
  box(-r,0,-1,2*r+1,4,2,M.Stone)
  box(-r,h,-d,2*r+1,2,d,M.Roof)
}

function board({box,sub},text,x,y,z,paint,ink=M.Cream,scale=1) {
  const r=text.length*2*scale+2
  box(x-r,y-2,z,2*r+1,5*scale+4,2,paint)
  sign(sub(x,y,z+2),text,scale,ink)
}

function windowBay({box,sub},seed,trim) {
  box(-6,0,-2,13,16,2,M.Air)
  box(-6,0,-6,13,16,1,seed%3 ? M.TealDark : M.Timber)
  for(const y of [-1,16]) box(-7,y,-6,15,1,7,M.Concrete)
  for(const x of [-7,6]) box(x,0,-6,2,16,6,trim)
  box(-5,0,-2,11,16,1,M.Glass)
  box(0,0,-1,1,16,1,trim)
  box(-5,11,-1,11,1,1,trim)
  box(-8,-2,0,17,2,2,M.Cream)
  if(seed%4===0) {
    box(-5,0,-4,3,15,1,M.Cream)
    box(1,4,-4,3,4,1,M.Glow)
    box(2,0,-4,1,4,1,M.Iron)
  } else if(seed%4===1) {
    flowerBox(sub(-6,-1,2),13,seed)
  } else if(seed%4===2) {
    for(const x of [-11,8]) {
      box(x,0,0,4,16,1,M.TealDark)
      for(const y of [2,13]) box(x,y,1,4,1,1,M.Timber)
    }
  } else {
    box(-9,-4,0,19,2,8,M.Concrete)
    for(const x of [-9,9]) box(x,5,0,1,1,8,M.Iron)
    for(let x=-9;x<=9;x+=3) box(x,-2,7,1,7,1,M.Iron)
    box(-9,5,7,19,1,1,M.Iron)
  }
}

function shop(g,r,floors,wall,trim,tile,title,seed) {
  const {box,sub,beam}=g, h=32+floors*25, d=68+seed%3*6
  shell(g,r,d,h,wall)
  for(const x of [-r,r-2]) box(x,0,0,3,h,1,M.Concrete)
  box(-r,30,0,2*r+1,2,3,M.Cream)
  box(-r+3,0,-2,2*r-5,29,3,trim)
  // A glazed door with a brass pull between two lit display cabinets.
  box(-6,0,0,13,21,2,M.Timber)
  box(-5,7,1,11,13,1,M.Glass)
  box(-4,9,2,1,4,1,M.Yellow)
  box(-8,0,2,17,1,3,M.Stone)
  for(const side of [-1,1]) {
    const x=side<0 ? 6-r : 9, w=r-14
    box(x,4,-3,w,16,4,M.Air)
    box(x,4,-9,w,16,1,M.Iron)
    box(x,4,-9,w,1,10,M.Wood)
    box(x,19,-9,w,1,9,M.Wood)
    box(x+3,18,-6,w-6,1,1,M.Lamp)
    for(const u of [x,x+w-1]) box(u,4,-9,1,16,10,trim)
    for(let i=2;i<w-3;i+=4) box(x+i,5,-6,3,2+(i+seed)%5,4,[M.Red,M.Teal,M.Plank][(seed+i)%3])
    box(x+1,5,-1,w-2,14,1,M.Glass)
    box(x+(w>>1),5,0,1,14,1,trim)
    if(seed%2) {
      for(let j=0;j<w;j+=4) {
        const color=j%8 ? M.Cream : tile
        for(let i=0;i<4;i++) box(x+j,21-i,1+2*i,4,1,2,color)
        box(x+j,16,8,4,2,1,color)
      }
    } else {
      box(x,21,1,w,1,7,M.Roof)
      for(const u of [x,x+w-1]) beam(u,25,1,u,22,7,M.Iron)
    }
  }
  board(g,title,0,23,1,trim)
  for(let j=0;j<floors;j++) {
    for(const x of [-23,0,23]) windowBay(sub(x,37+j*25,0),seed+j*5+x+23,trim)
    if(seed%3===0) box(-r,32+25*j,0,2*r+1,1,2,M.Tin)
  }
  box(-r-1,h-1,0,2*r+3,3,2,trim)
  box(r-2,0,1,1,h,1,M.Roof)
  if(seed%3===1) {
    // Tall party walls and a cut-back tile roof between stepped gables.
    for(let i=0;i<10;i++) {
      const w=r-3*i
      box(-w,h+2+i*2,-d,2*w+1,2,d,tile)
      box(-w,h+2+i*2,0,2*w+1,2,2,wall)
      for(const x of [-w,w-2]) box(x,h+3+i*2,0,3,1,3,M.Cream)
    }
    box(-5,h+5,2,11,8,1,M.Roof)
    for(const y of [6,8,10]) box(-5,h+y,3,11,1,1,M.Tin)
  } else if(seed%3===2) {
    for(let i=0;i<16;i++) box(-r-1,h+2+i,-d+2*i,2*r+3,1,d+2-4*i,tile)
    for(const x of [-22,22]) {
      box(x-6,h+5,-20,13,10,13,wall)
      box(x-4,h+6,-7,9,8,1,M.TealDark)
      box(x-7,h+15,-28,15,2,23,M.Roof)
    }
  } else {
    box(-r-2,h+2,-d,2*r+5,1,d+4,M.Cream)
    box(-r+3,h+3,-d+2,2*r-5,1,d-5,tile)
    box(-20,h+4,-50,21,14,25,wall)
    box(-21,h+18,-51,23,2,27,M.Roof)
    box(14,h+4,-33,1,19,1,M.Iron)
    for(const y of [14,18,22]) box(8,h+y,-33,13,1,1,M.Tin)
  }
  box(17,h+3,-39,6,22,7,M.Brick)
  box(16,h+25,-40,8,2,9,M.Stone)
}

// The two rails run straight into the workshop. The inspection car is
// halfway outside the doors, under a double diamond current collector.
function depot(g) {
  const {box,sub,beam}=g
  shell(g,65,78,53,M.Brick)
  box(-22,0,-2,45,43,3,M.Air)
  for(let x=-67;x<=67;x++) {
    const rise=Math.floor((67-Math.abs(x))*.32)
    if(rise) box(x,54,-2,1,rise,2,M.Brick)
    box(x,54+rise,-80,1,2,83,M.TealDark)
  }
  for(const s of [-1,1]) {
    box(s*23-1,0,0,3,46,3,M.Cream)
    box(s*62-2,0,0,5,58,3,M.Stone)
    box(s*6,0,-76,1,1,150,M.Steel)
    for(const x of [s*34,s*51]) {
      box(x-6,9,0,13,30,1,M.Glass)
      box(x-6,7,0,13,2,3,M.Cream)
      for(const y of [9,19,29,39]) box(x-6,y,1,13,1,1,M.TealDark)
      box(x,9,1,1,30,1,M.TealDark)
    }
    for(const y of [6,28,44]) box(s*23-2,y,1,5,2,3,M.Stone)
    box(s*32,0,31,2,45,2,M.Iron)
    beam(s*32,34,32,s*21,43,32,M.Steel)
  }
  box(-23,43,0,47,3,4,M.Concrete)
  box(-32,43,31,66,2,2,M.Steel)
  box(0,41,-77,1,1,150,M.Iron)
  board(g,'TRAM DEPOT',0,48,1,M.TealDark,M.Cream,2)
  // Radial glazing under the peak of the hall.
  for(let i=-9;i<=9;i++) {
    const h=Math.round(Math.sqrt(81-i*i))
    box(i,61,0,1,h+1,1,i%4 ? M.Glass : M.Cream)
    box(i,61+h,1,1,1,1,M.Cream)
  }
  const car=sub(0,0,45)
  car.box(-8,2,-77,17,5,77,M.Iron)
  car.box(-10,6,-77,21,10,77,M.Red)
  car.box(-10,15,-77,21,13,77,M.Cream)
  car.box(-11,28,-78,23,2,79,M.Roof)
  for(const x of [-10,9]) {
    for(let z=-73;z<-5;z+=11) car.box(x,17,z,2,9,9,M.Glass)
    for(const z of [-67,-13]) car.box(x,1,z,2,5,6,M.Rubber)
    car.box(x,14,-77,2,1,77,M.Yellow)
  }
  for(const x of [-8,1]) car.box(x,16,-1,8,9,1,M.Glass)
  car.beam(-6,16,0,0,20,0,M.Black)
  car.box(-8,6,0,17,2,2,M.Iron)
  for(const x of [-8,6]) car.box(x,10,0,3,2,1,M.Lamp)
  board(car,'12',0,8,0,M.RedDark)
  for(const x of [-3,3]) for(const s of [-1,1]) {
    car.beam(x,30,-32,x,35,-32+s*8,M.Iron)
    car.beam(x,35,-32+s*8,x,40,-32,M.Iron)
  }
  car.box(-5,40,-32,11,1,1,M.Tin)
}

// An arched masonry railway crossing frames the end of the central avenue.
// Lit ribs diminish into the dark cutting behind it.
function crossing(g) {
  const {box,sub,beam}=g
  for(let x=-68;x<=68;x++) {
    const h=Math.abs(x)<=37 ? 23+Math.round(.7*Math.sqrt(37**2-x*x)) : 0
    box(x,h,-72,1,58-h,73,M.Brick)
    box(x,h,1,1,h ? 4 : 7,2,M.Stone)
    if(h) box(x,h+4,1,1,1,1,M.Cream)
  }
  box(-37,0,-73,75,50,1,M.Black)
  for(const side of [-1,1]) {
    box(side*38-1,0,0,3,24,3,M.Stone)
    box(side*56-3,0,0,7,58,5,M.Concrete)
    for(const z of [-4,-22,-40,-58]) box(side*36,18,z,1,2,6,M.Glow)
    ivy(sub(side*49,55,1),side+8,30)
  }
  box(-69,57,-73,139,3,77,M.Concrete)
  for(const y of [61,67]) box(-68,y,0,137,1,1,M.Iron)
  for(let x=-68;x<=68;x+=8) box(x,60,0,1,7,1,M.Iron)
  for(const z of [-15,-27]) box(-68,60,z,137,1,1,M.Steel)
  for(const x of [-35,35]) {
    const car=sub(x,61,-21)
    car.box(-32,4,-10,65,3,21,M.Roof)
    for(const a of [-26,21]) car.box(a,0,-8,6,5,17,M.Iron)
    const paint=x<0 ? M.Teal : M.RedDark
    car.box(-31,7,-10,63,21,21,paint)
    car.box(-32,28,-11,65,2,23,M.Concrete)
    for(let i=-30;i<=30;i+=10) car.box(i,7,11,1,21,1,M.Iron)
    for(const s of [-1,1]) car.beam(0,7,11,s*14,27,11,M.Tin)
  }
  for(const y of [0,5]) box(-35,y,8,71,2,2,M.Steel)
  for(let x=-34;x<35;x+=10) box(x,4,10,6,4,1,M.Yellow)
  for(const x of [-34,0,34]) box(x,0,8,2,5,2,M.Iron)
  board(g,'NORTH',0,49,1,M.TealDark)
}

function mill(g) {
  const {box,beam,sub}=g
  // Twin fluted grain bins, one taller than the other. The elevator
  // casing on the headhouse connects to the caps by a covered conveyor.
  for(const [x,h] of [[85,112],[143,126]]) {
    for(let z=-25;z<=25;z++) {
      const r=Math.round(Math.sqrt(25**2-z*z))
      box(x-r,0,z,2*r+1,h,1,M.Tin)
      for(const y of [6,h-21,h-16,h-1]) box(x-r,y,z,2*r+1,y===h-21?5:1,1,y===h-21?M.Red:M.Steel)
    }
    for(let i=0;i<16;i++) {
      const a=i*Math.PI/8
      box(x+Math.round(25*Math.cos(a)),1,Math.round(25*Math.sin(a)),1,h-1,1,M.Steel)
    }
    for(let y=0;y<8;y++) {
      const r=24-3*y
      box(x-r,h+y,-r,2*r+1,1,r*2+1,M.Roof)
    }
    box(x-3,h+8,-3,7,5,7,M.Iron)
    for(const u of [x-2,x+2]) box(u,3,26,1,h,1,M.Iron)
    for(let y=4;y<h;y+=4) box(x-2,y,26,5,1,1,M.Iron)
  }
  const house=sub(25,0,14)
  shell(house,21,48,129,M.Brick)
  house.box(-22,129,-49,45,3,51,M.Roof)
  for(let y=22;y<123;y+=22) for(const x of [-10,0,10]) {
    house.box(x-3,y,0,7,13,1,M.Glass)
    house.box(x-3,y+8,1,7,1,1,M.Iron)
  }
  box(22,140,-4,125,4,9,M.TealDark)
  for(const [x,y] of [[25,131],[85,123],[143,137]]) box(x-2,y,-2,5,140-y,5,M.Steel)
  for(let x=28;x<145;x+=15) beam(x,139,5,x+15,144,5,M.Iron)
  // Street-facing mill gates and dispatch office.
  shell(sub(0,0,40),57,66,51,M.Brick)
  for(const x of [-29,1]) {
    box(x,0,40,29,32,1,M.TealDark)
    for(let y=2;y<32;y+=4) box(x,y,41,29,1,1,M.Teal)
    box(x,18,41,29,6,1,M.Glass)
    for(let i=0;i<5;i++) box(x+i*7,18,42,1,6,1,M.Iron)
  }
  for(const x of [-44,44]) windowBay(sub(x,11,40),2,M.Timber)
  board(g,'NORTH MILL',0,36,41,M.TealDark,M.Cream,2)
  box(-34,33,40,69,2,14,M.Iron)
  for(const x of [-32,32]) beam(x,33,53,x,46,40,M.Steel)
  for(const x of [76,124,172]) {
    box(x,0,60,2,17,2,M.Iron)
    box(x,16,60,48,1,2,M.RedDark)
    for(let i=2;i<48;i+=4) box(x+i,0,60,1,16,1,M.Steel)
  }
  box(220,0,60,2,17,2,M.Iron)
  for(const x of [98,113,128]) {
    pallet(g,x,0,42)
    crate(g,x+1,2,42)
    if(x===113) crate(g,x+1,11,42)
  }
  for(let i=0;i<4;i++) drum(g,146+7*i,0,45,i%2 ? M.Red : M.Teal)
}

function streetLight({box,beam}) {
  box(-1,0,-1,3,4,3,M.Iron)
  box(0,4,0,1,34,1,M.Steel)
  beam(0,31,0,0,37,8,M.Steel)
  box(0,37,0,1,1,12,M.Steel)
  box(-1,36,8,3,2,6,M.Roof)
  box(-1,35,9,3,1,4,M.Lamp)
}

export function northExtension(frame) {
  const g=frame.sub(WEST*8,0,0)
  // The park gives way to the tram terminus, then to the shop terraces,
  // the rail crossing and finally the high silos beside the shipyard.
  shop(g.sub(42,0,-72),35,2,M.Cream,M.Timber,M.RedDark,'FLORIST',2)
  depot(g.sub(159,0,-74))
  shop(g.sub(282,0,-49),37,3,M.Teal,M.TealDark,M.Roof,'PRINT',1)
  shop(g.sub(362,0,-46),37,2,M.Brick,M.Timber,M.Red,'COFFEE',3)
  shop(g.sub(445,0,-57),39,3,M.Cream,M.Blue,M.TealDark,'BOOKS',5)
  crossing(g.sub(580,0,-70))
  shop(g.sub(690,0,-37),36,2,M.RedDark,M.Roof,M.Roof,'REPAIRS',6)
  shop(g.sub(769,0,-52),37,3,M.White,M.TealDark,M.Teal,'TEXTILES',7)
  shop(g.sub(851,0,-67),36,1,M.Teal,M.TealDark,M.Blue,'TOOLS',8)
  mill(g.sub(927,0,-102))
  for(const x of [91,226,530,629,814,994,1141]) streetLight(g.sub(x,0,-20))
  for(const x of [58,234,406,496,645,804,873,1016,1121]) {
    treePit(g.sub(x,0,-22),x)
    plantTrees(g,x%2 ? 'birch' : x%4 ? 'maple' : 'linden',[[x,-22,42+x%17]])
  }
  for(const x of [16,277,353,458,693,761,838]) {
    const t=g.sub(x,0,-17)
    t.box(-11,0,-4,23,4,9,M.Concrete)
    t.box(-10,4,-3,21,1,7,M.Loam)
    for(const i of [-7,0,7]) shrub(t.sub(i,5,0),x+i,3)
  }
}
