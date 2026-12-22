import { M } from './materials.js'
import { bench, crate, drum, pallet } from './harbour.js'
import { plantTrees } from './trees.js'
import { flowerBox, flowers, ivy, shrub } from './garden.js'
import { sign } from './lettering.js'

// Most workshops face north, towards the district. In a shop's local
// frame the pavement is at +Z, the back of the building is at -Z.
function enamel(g,word,paint,ink,scale=1) {
  const w=(4*word.length-1)*scale, left=-Math.floor(w/2)
  g.box(left-3,-3,0,w+6,5*scale+6,1,M.Iron)
  g.box(left-2,-2,1,w+4,5*scale+4,1,paint)
  sign(g.sub(0,0,2),word,scale,ink)
}

function shade({box},x,y) {
  box(x-1,y,1,3,3,2,M.Steel)
  box(x,y+1,3,1,1,4,M.Iron)
  box(x-2,y,4,5,1,4,M.TealDark)
  box(x-1,y-1,5,3,1,2,M.Lamp)
}

// Recess the panes into the wall. A blind, a warm transom or a planter
// breaks up the reflected sky on successive storeys.
function sash({box,sub},seed,trim=M.Timber,arch=false) {
  box(-6,0,-3,13,16,5,M.Air)
  box(-6,0,-4,13,16,1,M.TealDark)
  box(-6,0,-2,13,16,1,M.Glass)
  if(seed%4===0) box(-6,11,-3,13,5,1,M.Glow)
  if(seed%3===0) box(-6,12,-3,6,4,1,M.Cream)
  for(const x of [-7,0,7]) box(x,0,-1,1,16,2,trim)
  for(const y of [0,6,11,16]) box(-7,y,-1,15,1,2,trim)
  box(-8,-1,0,17,1,3,M.Concrete)
  if(arch) {
    for(let i=0;i<4;i++) {
      box(-7+i,17+i,0,15-2*i,1,2,M.Sand)
      box(-5+i,16+i,0,11-2*i,1,2,i===0 ? trim : M.TealDark)
    }
    box(-1,18,2,3,4,1,M.Cream)
  } else if(seed%4===1) flowerBox(sub(-6,-1,2),13,seed)
}

function shutter({box,beam},paint) {
  box(-12,0,-1,25,24,2,paint)
  for(let y=2;y<23;y+=5) box(-11,y,1,23,1,1,M.Iron)
  for(const x of [-10,-3,4]) {
    box(x,14,1,6,5,1,M.Steel)
    box(x+1,15,2,4,3,1,M.Glass)
  }
  for(const x of [-14,12]) {
    box(x,0,0,3,27,3,M.Iron)
    box(x,0,2,3,7,2,M.Yellow)
    box(x,4,3,3,2,1,M.Black)
    beam(x,21,3,x,26,10,M.Steel)
  }
  box(-15,25,0,31,2,10,M.Tin)
  box(-15,25,10,31,2,1,paint)
  box(-5,25,6,10,1,1,M.Lamp)
  box(-2,3,1,5,1,2,M.Tin)
}

function gable({box},radius,height,depth,wall,tile) {
  box(-radius,0,1-depth,2*radius+1,height,depth,wall)
  box(-radius,0,1-depth,2*radius+1,4,depth,M.Stone)
  for(let r=radius;r>0;r-=2) {
    const y=height+(radius-r)/2
    box(-r,y,1-depth,2*r+1,1,depth,wall)
    for(const x of [r,-r-2]) box(x,y,-depth-1,3,2,depth+5,tile)
  }
  box(-2,height+Math.floor(radius/2),-depth-1,5,2,depth+5,M.Iron)
}

function sawmill(g) {
  const {box,sub}=g
  gable(g,40,37,77,M.Timber,M.Roof)
  for(const x of [-39,-16,15,38]) box(x,4,0,2,34,2,M.Wood)
  for(const x of [-27,27]) sash(sub(x,9,0),x,M.Wood)
  shutter(g,M.Teal)
  enamel(sub(0,32,1),'TIMBER',M.RedDark,M.Cream,2)
  for(let y=44;y<51;y+=2) box(-5,y,1,11,1,1,M.Steel)
  for(const x of [-40,40]) {
    const wall=sub(x,10,-39,x<0?3:1)
    for(const i of [-22,0,22]) sash(wall.sub(i,0,0),i+42,M.Wood)
  }
  // Sawn timber on trestles in front of the mill.
  for(const x of [-37,12]) {
    for(const t of [3,20]) box(x+t,0,15,2,3,11,M.Timber)
    for(let j=0;j<4;j++) box(x,3+2*j,16,25-j,2,9,j%2?M.Wood:M.Plank)
    for(const t of [6,17]) box(x+t,3,15,1,9,11,M.Iron)
  }
}

// The rack beside the curing shed has open ends. The gaps between
// the boards let daylight through the yard from the street.
function dryingShed({box,sub,beam}) {
  for(const x of [-34,0,33]) for(const z of [-55,-27,0]) {
    box(x,0,z,2,33,2,M.Timber)
    if(x===0) continue
    beam(x,21,z,x-Math.sign(x)*10,32,z,M.Wood,2)
  }
  box(-34,28,-55,69,5,57,M.Teal)
  box(-36,33,-57,73,2,62,M.TealDark)
  for(let y=3;y<=19;y+=8) {
    box(-34,y,-54,68,1,55,M.Timber)
    for(const x of [-30,4]) for(let h=0;h<5;h++) {
      box(x,y+1+h,-48,23-h,1,49,h%2?M.Sand:M.Plank)
    }
  }
  for(const x of [-24,21]) shade(sub(0,0,1),x,30)
  for(const x of [-29,-17,9]) pallet(sub(x,0,11),0,0,0)
}

function brewery(g) {
  const {box,sub,beam}=g
  box(-61,0,-93,123,83,94,M.Brick)
  box(-62,0,-94,125,5,96,M.Stone)
  for(const y of [32,59,80]) {
    box(-62,y,-94,125,2,96,M.RedDark)
    box(-63,y+2,-95,127,1,98,M.Sand)
  }
  for(let i=-3;i<=3;i++) {
    box(i*20-1,4,0,3,76,3,M.RedDark)
    box(i*20-2,77,0,5,3,4,M.Sand)
  }
  for(let i=0;i<6;i++) {
    const x=i*20-50
    for(const y of [8,37,63]) {
      if(y<9 && Math.abs(x)===10) continue
      sash(sub(x,y,0),y+i,M.Iron,y<60)
    }
    if(i===1 || i===5) ivy(sub(x-6,34,3),i,20)
  }
  for(const s of [-1,1]) {
    const wall=sub(s*61,0,-46,s<0?3:1)
    for(const x of [-32,-11,11,32]) for(const y of [9,37,63]) {
      sash(wall.sub(x,y,0),y+x,M.Iron,y<60)
    }
    shade(g,s*22,23)
    for(const x of [14,45]) {
      box(x*s-1,0,6,3,8,3,M.Stone)
      box(x*s-1,8,6,3,2,3,M.TealDark)
    }
  }
  box(-11,0,0,23,23,2,M.TealDark)
  for(const x of [-10,1]) {
    box(x,9,2,9,12,1,M.Glass)
    box(x+4,9,3,1,12,1,M.Teal)
    box(x<0?-2:1,6,3,1,4,1,M.Tin)
  }
  box(-16,23,0,33,2,14,M.TealDark)
  for(const x of [-15,15]) beam(x,16,2,x,23,12,M.Iron)
  enamel(sub(0,27,2),'MALT HOUSE',M.TealDark,M.Cream)
  // Freestanding rooftop letters with visible stays and a catwalk.
  box(-62,83,-94,125,2,96,M.Roof)
  for(let x=-42;x<=42;x+=14) {
    box(x,85,-4,1,16,1,M.Iron)
    beam(x,85,-17,x,98,-4,M.Steel)
  }
  box(-43,86,-4,87,1,2,M.Iron)
  for(const y of [91,97]) box(-42,y,-4,85,1,1,M.Iron)
  sign(sub(0,87,-3),'BREWERY',3,M.Cream)
  for(const x of [-38,29]) {
    box(x,85,-55,17,8,19,M.Steel)
    for(let i=0;i<5;i++) box(x+2,86+i,-36,13,1,1,i%2?M.Iron:M.Tin)
  }
}

// Stepped, tapering chimney with a dark flue opening and a lightning rod.
function stack({box}) {
  const section=(y,h,r,paint)=>{
    for(let x=-r;x<=r;x++) {
      const w=Math.round(Math.sqrt(r*r-x*x))
      box(x,y,-w,1,h,2*w+1,paint)
    }
  }
  for(let i=0;i<4;i++) section(37*i,37,9-i,M.Brick)
  section(124,6,6,M.Cream)
  for(let y=0;y<139;y+=26) section(y,2,10-Math.floor(y/37),M.RedDark)
  section(139,9,7,M.RedDark)
  box(-3,147,-3,7,1,7,M.Black)
  box(-1,148,-5,2,3,2,M.Iron)
  box(-1,151,-5,2,1,2,M.Tail)
}

function kiln(g) {
  const {box,sub}=g
  box(-33,0,-78,67,92,79,M.RedDark)
  for(const y of [0,29,60,90]) box(-34,y,-79,69,2,81,M.Brick)
  for(const x of [-30,-11,9,29]) box(x,0,1,2,92,2,M.Brick)
  for(const x of [-20,0,20]) for(const y of [8,38,69]) sash(sub(x,y,0),x+y,M.Cream,true)
  for(let i=0;i<13;i++) box(i*2-35,92+i,-79,71-4*i,1,82,M.Roof)
  box(-8,105,-62,17,7,47,M.Timber)
  for(const y of [106,108,110]) box(-8,y,-15,17,1,1,M.Tin)
  box(-10,112,-64,21,2,51,M.TealDark)
  // Two cylindrical mash tuns, a covered walkway and the steam return.
  for(const x of [-17,17]) {
    for(let i=-12;i<=12;i++) {
      const r=Math.round(Math.sqrt(144-i*i))
      box(x+i,0,24-r,1,42,2*r+1,M.Tin)
      for(const y of [0,12,33,41]) box(x+i,y,24-r,1,2,2*r+1,M.Steel)
    }
    box(x-8,43,16,17,3,17,M.Steel)
    box(x-2,46,22,5,5,5,M.Tin)
    box(x-2,51,2,5,4,25,M.Tin)
    box(x-3,52,10,7,2,2,M.RedDark)
  }
  box(-30,36,37,61,2,6,M.Roof)
  for(let i=-30;i<=30;i+=10) box(i,38,42,1,8,1,M.Iron)
  box(-30,46,42,61,1,1,M.Yellow)
  for(const s of [-1,1]) {
    box(28*s,0,39,2,36,2,M.Steel)
    box(3*s,0,43,1,46,1,M.Iron)
  }
  for(let y=2;y<38;y+=3) box(-2,y,43,5,1,1,M.Steel)
}

// A timber portal on the western road and a half-barrier before the
// siding on the eastern one give both long streets a clear endpoint.
function yardGate({box,beam,sub}) {
  for(const s of [-1,1]) {
    const x=34*s
    box(x-3,0,-5,7,9,10,M.Stone)
    box(x-2,9,-3,5,40,6,M.Timber)
    beam(x,31,0,s*21,44,0,M.Wood,2)
    box(x-3,19,3,7,8,2,M.Iron)
    box(x-1,21,5,3,4,1,M.Tail)
    box(s<0?-34:1,7,1,34,2,2,M.Cream)
    for(let i=0;i<30;i+=8) box(s<0?-33+i:2+i,7,3,4,2,1,M.Red)
  }
  box(-38,43,-5,77,5,11,M.Timber)
  enamel(sub(0,43,6),'SOUTH YARD',M.TealDark,M.Cream)
  box(-39,51,-8,79,2,18,M.Roof)
  for(const x of [-21,21]) shade(sub(0,0,6),x,49)
}

function siding({box,beam,sub}) {
  // A low retaining wall and a short tank wagon with bolted bands.
  box(-58,0,-52,117,13,5,M.Brick)
  box(-58,13,-53,117,1,7,M.Concrete)
  for(let x=-57;x<=57;x+=6) box(x,0,-10,2,1,21,M.Timber)
  for(const z of [-6,6]) box(-58,1,z,117,1,1,M.Steel)
  for(const x of [-35,-24,24,35]) {
    box(x-3,2,-7,7,7,15,M.Iron)
    for(const z of [-8,8]) {
      box(x-2,2,z,5,7,1,M.Steel)
      box(x-3,3,z,7,5,1,M.Steel)
      box(x-1,4,z,3,3,1,M.Iron)
    }
  }
  box(-47,9,-9,95,3,19,M.Iron)
  for(let y=-10;y<=10;y++) {
    const r=Math.round(Math.sqrt(100-y*y))
    box(-39,22+y,-r,79,1,2*r+1,M.Cream)
    if(r>0) box(-42,22+y,-r+1,85,1,2*r-1,M.Tin)
  }
  for(const x of [-38,-17,16,37]) for(let y=-10;y<=10;y++) {
    const r=Math.round(Math.sqrt(121-y*y))
    box(x,22+y,-r,2,1,2*r+1,M.Steel)
  }
  box(-5,33,-4,11,3,9,M.Iron)
  enamel(sub(-2,20,11),'MALT',M.RedDark,M.Cream)
  for(const x of [22,28]) box(x,10,12,1,29,1,M.Iron)
  for(let y=11;y<=38;y+=3) box(22,y,12,7,1,1,M.Steel)
  box(20,33,-3,11,1,16,M.Iron)
  for(const s of [-1,1]) {
    const pole=sub(34*s,0,43)
    pole.box(-1,0,-1,3,28,3,M.Iron)
    for(const a of [-1,1]) pole.beam(-6,22-5*a,1,6,22+5*a,1,M.White,2)
    pole.box(-4,14,2,9,4,2,M.Black)
    for(const x of [-3,1]) pole.box(x,15,4,3,2,1,x<0?M.Tail:M.RedDark)
    pole.box(s===1?-31:0,7,1,32,2,2,M.White)
    for(let i=0;i<30;i+=8) pole.box(s===1?i-30:i,7,3,4,2,1,M.Red)
  }
}

// Wharf conversions have staggered rooflines. The iron fire escape on
// the taller one runs back and forth in front of the middle two bays.
function wharf(g,tall) {
  const {box,sub,beam}=g
  const roof=tall?106:75, depth=tall?89:70
  box(-47,0,1-depth,95,roof,depth,tall?M.Brick:M.Cream)
  box(-48,0,-depth,97,5,depth+2,M.Stone)
  box(-49,roof,-depth-1,99,3,depth+4,M.Roof)
  for(const x of [-46,-23,0,23,46]) box(x-1,5,0,3,roof-5,2,tall?M.RedDark:M.Sand)
  for(let y=28;y<roof;y+=26) {
    box(-48,y,-depth,97,2,depth+3,tall?M.Sand:M.Tin)
    for(const x of [-34,-11,11,34]) sash(sub(x,y+5,0),x+y,M.TealDark)
    for(const s of [-1,1]) {
      const wall=sub(47*s,y+5,-36,s<0?3:1)
      for(const x of [-20,0,20]) sash(wall.sub(x,0,0),y+x,M.TealDark)
    }
  }
  for(const x of [-34,34]) {
    sash(sub(x,8,0),x+41,M.Iron)
    ivy(sub(x-8,28,2),x+55)
  }
  shutter(g,tall?M.Teal:M.RedDark)
  // Flues and a glazed former elevator house.
  for(const x of [-35,29]) {
    box(x,roof+3,-53,6,14,7,M.Brick)
    box(x-1,roof+16,-54,8,2,9,M.Stone)
  }
  const cap=roof+3
  box(-18,cap,-36,37,15,25,M.TealDark)
  box(-16,cap+6,-11,33,7,1,M.Glass)
  for(let x=-16;x<=16;x+=8) box(x,cap+6,-10,1,7,1,M.Iron)
  box(-20,cap+15,-38,41,2,29,M.Roof)
  if(tall) {
    for(let j=0;j<3;j++) {
      const y=28+j*26
      box(-22,y,1,45,2,11,M.Iron)
      for(let x=-21;x<=21;x+=7) box(x,y+2,11,1,7,1,M.Iron)
      box(-22,y+9,11,45,1,1,M.Steel)
      for(const x of [-19,19]) beam(x,y-8,1,x,y,10,M.Steel)
      if(j===2) break
      const step=j%2?1:-1
      for(let n=0;n<13;n++) box((n-6)*step*2-1,y+n*2+2,4,3,2,6,M.Steel)
      beam(-12*step,y+10,9,12*step,y+34,9,M.Iron)
    }
  } else {
    for (const x of [-23,-8,8,23]) {
      box(x,cap,-4,1,13,1,M.Steel)
      beam(x,cap,-17,x,cap+12,-4,M.Iron)
    }
    enamel(sub(0,cap+3,-3),'PIER 12',M.Blue,M.White,2)
    for(const x of [-26,26]) {
      box(x-11,28,1,23,2,9,M.Teal)
      for(const a of [-10,-5,0,5,10]) box(x+a,30,9,1,7,1,M.TealDark)
      box(x-11,36,9,23,1,1,M.Teal)
      flowerBox(sub(x-7,35,10),15,x+91)
    }
  }
}

function terrace(g) {
  const {box,sub,beam}=g
  gable(g,33,26,47,M.Cream,M.RedDark)
  box(-26,8,0,53,13,2,M.Timber)
  box(-24,10,2,49,9,1,M.TealDark)
  box(-26,8,2,53,2,5,M.Plank)
  for(let x=-20;x<=20;x+=8) {
    box(x,10,3,3,4,2,x%3?M.Cream:M.Yellow)
    box(x,14,3,3,1,2,M.Iron)
  }
  enamel(sub(0,29,1),'TEA',M.TealDark,M.Cream)
  for(let i=0;i<11;i++) {
    const cloth=i%2?M.White:M.Teal
    box(i*5-27,21,1,5,2,15,cloth)
    box(i*5-27,19,15,5,2,1,cloth)
  }
  for(const x of [-40,40]) {
    box(x,0,44,2,33,2,M.Timber)
    beam(x,32,44,0,26,44,M.Iron)
    for(let i=0;i<5;i++) box(x-i*x/5,30-Math.round(i*1.2),44,2,2,2,i%2?M.Lamp:M.Glow)
    box(x-5,0,30,11,7,10,M.Wood)
    box(x-6,6,29,13,1,12,M.Timber)
    shrub(sub(x,7,35),x+101)
  }
  for(const x of [-18,18]) {
    box(x-2,0,34,5,6,5,M.Iron)
    box(x-6,6,31,13,1,11,M.Plank)
    for(const z of [25,44]) {
      box(x-5,0,z,2,5,3,M.Timber)
      box(x+3,0,z,2,5,3,M.Timber)
      box(x-6,4,z-1,13,1,5,M.Wood)
    }
  }
}

function lifeboat(g) {
  const {box,beam,sub}=g
  gable(g,54,46,74,M.White,M.TealDark)
  for(const x of [-53,0,52]) box(x,0,0,2,46,2,M.Teal)
  for(const x of [-26,26]) {
    shutter(sub(x,0,0),M.Red)
    for(const k of [-12,0,12]) {
      box(x+k-4,31,1,9,9,1,M.Iron)
      box(x+k-3,32,2,7,7,1,M.Glass)
    }
  }
  enamel(sub(0,49,1),'LIFEBOAT',M.RedDark,M.White,2)
  // Service derrick with an empty hook hanging above the repair stands.
  const crane=sub(-72,0,3)
  crane.box(-5,0,-6,11,9,13,M.Concrete)
  crane.box(-2,9,-2,5,56,5,M.Yellow)
  crane.box(-3,52,-3,7,4,32,M.Orange)
  crane.beam(-1,32,0,-1,52,21,M.Yellow,3)
  crane.beam(0,65,0,0,56,28,M.Iron)
  crane.box(0,33,27,1,20,1,M.Black)
  crane.box(-1,30,26,3,4,3,M.Iron)
  crane.box(1,30,26,3,1,3,M.Iron)
  for(const x of [-87,-65]) {
    box(x-4,0,16,9,2,21,M.Timber)
    for(const s of [-1,1]) beam(x,2,26,x,10,26+s*10,M.Wood,2)
  }
}

function gardenBed(g,x,z,w,d) {
  g.box(x,0,z,w,2,d,M.Stone)
  g.box(x+1,2,z+1,w-2,1,d-2,M.Turf)
  for(let i=7;i<w-5;i+=14) {
    shrub(g.sub(x+i,3,z+9),x+i)
    flowers(g.sub(x+i+3,3,z+4),z+i)
  }
  for(let i=24;i<d-6;i+=18) shrub(g.sub(x+7,3,z+i),x+i,5)
}

export function southExtension(g) {
  const front=(x,z)=>g.sub(x,0,z,2)
  sawmill(front(458,1207))
  dryingShed(front(555,1231))
  yardGate(front(641,1185))
  brewery(front(762,1197))
  kiln(front(866,1215))
  stack(g.sub(913,0,1278))
  siding(front(964,1211))
  wharf(front(1085,1198),true)
  wharf(front(1190,1225),false)
  terrace(front(1345,1244))
  lifeboat(front(1517,1208))

  // Tree lines frame the open courtyards, leaving the axes down both
  // streets clear from the last playable block all the way to the gates.
  gardenBed(g,387,1164,25,133)
  gardenBed(g,502,1167,88,31)
  gardenBed(g,679,1190,19,88)
  gardenBed(g,1247,1176,42,110)
  gardenBed(g,1404,1171,37,96)
  gardenBed(g,1611,1175,26,118)
  plantTrees(g,'spruce',[[400,1194,58],[401,1242,69],[399,1281,48],[1624,1226,66]],3)
  plantTrees(g,'birch',[[523,1185,53],[574,1183,64],[688,1213,60],[1622,1274,51]],3)
  plantTrees(g,'maple',[[1269,1203,61],[1423,1240,56]],3)
  plantTrees(g,'cherry',[[1266,1252,46],[1424,1195,51]],3)

  bench(g,575,1203,20)
  bench(g,1512,1177,18)
  for(const x of [1041,1113,1153,1166,1220,1467,1547]) {
    const z=x<1150?1171:x<1240?1197:1174
    pallet(g,x,0,z)
    crate(g,x+1,2,z)
    if(x%2) crate(g,x+1,10,z)
  }
  for(const x of [920,929,936,1198,1205,1532]) drum(g,x,0,x<940?1185:1170,x%2?M.Red:M.Teal)
  for(const x of [432,602,682,920,1008,1168,1296,1449,1572]) {
    const post=front(x,1167)
    post.box(-2,0,-2,5,4,5,M.Concrete)
    post.box(-1,4,-1,3,7,3,M.TealDark)
    post.box(0,11,0,1,25,1,M.Iron)
    post.beam(0,29,0,0,36,6,M.Iron)
    post.box(0,36,0,1,1,12,M.Iron)
    post.box(-2,35,7,5,1,7,M.Steel)
    post.box(-1,34,8,3,1,5,M.Lamp)
  }
}
