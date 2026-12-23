import { plantTrees } from './trees.js'
import { flowerBox, flowers, ivy, specimen } from './garden.js'
import { M, masonry, steel } from './materials.js'
import { bench, crate, pallet } from './harbour.js'

// Height profile of a steep tiled roof. The gable closes each end, but
// open trusses leave the full height of the roof visible from inside.
function gable({box,beam},r,length,y,wall,paint) {
  const tile=masonry[paint]
  for (let x=-r-2;x<=r+2;x++) {
    const h=Math.floor((r+2-Math.abs(x))*.66)
    // Glazing needs a second layer only where panes overlap at a step.
    const lap=h<Math.floor((r+3-Math.abs(x))*.66)
    box(x,y+h,-2,1,tile===M.Glass && !lap?1:2,length+4,tile)
    if (h) for (const z of [0,length-1]) box(x,y,z,1,h,1,wall)
  }
  box(-1,y+Math.floor((r+2)*.66)+1,-2,3,1,length+4,M.Roof)
  for (let z=0;z<length;z+=24) {
    box(-r,y-1,z,2*r+1,2,2,M.Timber)
    for (const s of [-1,1]) beam(s*(r-1),y,z,0,y+Math.floor(r*.66),z,M.Timber,2)
  }
}

// The same face points to all four streets. The belfry is open under
// the clock floor, exposing a cast bell and the timber yoke.
function campanile(g) {
  const {box,sub}=g.of(masonry)
  for (let i=0;i<4;i++) {
    const f=sub(0,0,0,i)
    f.box(-17,0,16,35,111,2,M.Brick)
    f.box(-17,0,16,3,111,3,M.Cream)
    for (const y of [6,44,78,109]) f.box(-19,y,16,39,2,4,M.Cream)
    for (const y of [18,51]) {
      f.box(-8,y,16,17,20,2,M.Air)
      for (let j=0;j<8;j++) f.box(j-7,y+20+j,16,15-2*j,1,2,M.Air)
      if (y===18) for (const x of [-5,0,5]) f.box(x,y,16,1,24,1,M.Iron)
    }
    for (let y=-12;y<=12;y++) {
      const w=Math.round(Math.sqrt(152-y*y))
      f.box(-w,95+y,18,2*w+1,1,1,M.TealDark)
      if (Math.abs(y)<11) f.box(2-w,95+y,19,2*w-3,1,1,M.White)
    }
    for (let t=0;t<12;t++) f.box(Math.round(9*Math.cos(t*Math.PI/6)),95+Math.round(9*Math.sin(t*Math.PI/6)),19,1,1,1,M.Black)
    f.beam(0,95,20,-7,100,20,M.Black)
    f.beam(0,95,20,4,99,20,M.Black)
    f.box(-1,94,21,3,3,1,M.Yellow)
  }
  for (const y of [44,78,111]) box(-17,y,-17,35,1,35,M.Timber)
  box(-18,73,-1,37,3,3,M.Timber)
  for (const x of [-14,13]) box(x,76,-1,2,2,3,M.Iron)
  box(-2,56,-2,5,17,5,M.Iron)
  for (let y=0;y<12;y++) {
    const r=5+Math.floor((11-y)**2/23)
    box(-r,59+y,-r,2*r+1,1,2*r+1,y===0?M.Yellow:M.Teal)
  }
  for (let y=0;y<37;y++) {
    const r=19-Math.floor(y/2)
    box(-r,112+y,-r,2*r+1,1,2*r+1,M.TealDark)
    if (r>2 && y>0) box(2-r,112+y,2-r,r*2-3,1,r*2-3,M.Air)
  }
  box(0,149,0,1,10,1,M.Yellow)
  box(-3,155,0,7,1,1,M.Yellow)
}

function organ(g) {
  const {box}=g.of()
  box(-24,3,14,49,12,10,M.Timber)
  for (let i=-7;i<=7;i++) {
    const h=12+Math.round(8*(1+Math.cos(i*.95)))
    box(i*3-1,15,16,3,h,4,M.Steel)
    box(i*3,15,15,1,h,3,M.Tin)
    box(i*3,18,14,1,2,1,M.Black)
    box(i*3-1,15+h,15,3,1,5,M.Yellow)
  }
  for (const x of [-24,-10,10,23]) box(x,10,14,2,35,3,M.Wood)
  box(-12,3,1,25,10,7,M.Wood)
  for (const y of [10,12]) {
    box(-11,y,-1,23,1,3,M.White)
    for (let x=-10;x<=10;x+=3) box(x,y,0,1,1,2,M.Black)
  }
  box(-4,13,1,9,5,1,M.Cream)
  box(0,13,0,1,1,1,M.Tail)
}

function chapel(g,world) {
  const {box,beam,sub,lamp}=g.of(masonry)
  box(64,0,688,93,1,145,M.Concrete)
  g.box(103,0,688,15,1,126,M.RedDark)
  for (const z of [688,831]) box(64,0,z,93,57,2,M.Brick)
  for (const x of [64,155]) {
    box(x,0,688,2,57,145,M.Brick)
    for (let z=688;z<=832;z+=24) {
      box(x-2,0,z-2,6,56,5,M.Cream)
      box(x-3,0,z-3,8,6,7,M.Stone)
      if (z===832) break
      for (let i=-7;i<=7;i++) {
        const h=38-Math.abs(i)
        box(x,11,z+12+i,2,h,1,M.Glass)
        box(x,11+h,z+12+i,2,3,1,M.Cream)
        if (i%4===0) box(x,11,z+12+i,2,h,1,M.TealDark)
        box(x,25-Math.abs(i),z+12+i,2,2,1,M.Glow)
      }
    }
  }
  box(99,1,688,23,26,2,M.Air)
  for (const x of [94,122]) box(x,0,686,5,28,5,M.Cream)
  box(92,27,685,37,3,6,M.Cream)
  sub(121,1,688,2).door(0,0,0,23,26,'wood',M.Timber)
  gable(sub(110,0,688),46,145,57,M.Brick,M.Roof)
  // Leaded rose over the entrance.
  for (let x=-18;x<=18;x++) for (let y=-18;y<=18;y++) {
    const r=Math.hypot(x,y)
    if (r>18) continue
    const a=8*Math.atan2(x,y)
    const id=r>16?M.Cream:r>14||r<3||Math.abs(Math.sin(a))<.2?M.TealDark:
      r<6?M.Yellow:Math.cos(a)>0?M.Glow:M.Glass
    box(110+x,51+y,687,1,1,3,id)
  }
  for (const x of [75,120]) for (let z=718;z<=782;z+=9) {
    box(x,4,z,26,1,5,M.Plank)
    box(x,5,z,26,5,1,M.Wood)
    for (const u of [x,x+24]) box(u,1,z,2,8,5,M.Timber)
  }
  for (const z of [712,760,808]) {
    box(110,36,z,1,21,1,M.Iron)
    for (let i=0;i<4;i++) {
      const side=sub(110,0,z,i)
      side.beam(0,36,0,0,32,8,M.Iron)
      side.box(-8,32,8,17,1,1,M.Yellow)
      for (const x of [-8,0]) side.box(x,33,8,1,3,1,M.Lamp)
    }
  }
  box(67,1,793,87,2,38,M.Wood)
  organ(sub(110,0,811))
  sanctuary(g)
  lamp(110,29,760,10,0xffcb80)
  lamp(110,27,808,7,0xffb565)
  campanile(sub(34,0,696))
  churchyard(g)
  world.building(12,0,674,45,160,45,[44,78,111])
  world.building(60,0,684,101,93,153,[56])
}

function table({box},shade) {
  box(-1,0,-1,3,7,3,M.Timber)
  box(-5,7,-4,11,1,9,M.Wood)
  for (const s of [-1,1]) {
    const x=9*s
    box(x-2,0,-2,5,4,5,M.TealDark)
    box(x-2,4,-2,5,1,5,M.Plank)
    box(11*s,5,-2,1,5,5,M.Wood)
    box(s*3,8,1,2,2,2,M.White)
  }
  if (!shade) return
  box(0,8,0,1,18,1,M.Iron)
  for (let x=-13;x<=13;x++) {
    const r=Math.min(13,18-Math.abs(x))
    const y=25-Math.floor(Math.abs(x)/4)
    box(x,y,-r,1,2,2*r+1,Math.floor((x+14)/4)%2?shade:M.White)
  }
}

// Four narrow merchant houses. A stair at the back of each shop gives
// access to a furnished loft under the exposed collar beams.
function houses(g,world) {
  for (let i=0;i<4;i++) {
    const cx=330+i*58
    const {box,beam,sub,lamp}=g.sub(cx,0,761)
    const paint=[M.Teal,M.Yellow,M.Red,M.White][i]
    const trim=i===3?M.TealDark:M.Timber
    const h=i%2?54:51
    box(-25,0,0,51,1,72,M.Plank)
    box(-25,26,0,51,1,72,M.Wood)
    for (const x of [-25,25]) box(x,0,0,1,h,72,paint)
    for (const z of [0,71]) {
      box(-25,0,z,51,h,1,paint)
      for (const x of [-23,-8,8,22]) box(x,0,z-1,2,h,3,trim)
      for (const x of [-16,0,16]) {
        box(x-5,32,z,11,13,1,M.Glass)
        box(x,32,z,1,13,1,M.White)
        box(x-5,40,z,11,1,1,M.White)
        box(x-6,31,z-2,13,1,4,trim)
        box(x-6,45,z-1,13,1,3,M.Cream)
      }
      box(-26,25,z-1,53,3,3,trim)
    }
    box(-6,1,0,13,20,1,M.Air)
    sub(6,1,0,2).door(0,0,0,13,20,'shop',trim)
    for (const x of [-16,16]) {
      box(x-6,5,0,13,15,1,M.Glass)
      box(x-6,15,0,13,1,1,trim)
      box(x-7,4,-1,15,1,2,M.Cream)
      for (let j=-6;j<=6;j+=3) {
        box(x+j,21,-4,3,2,4,j%2?paint:M.Cream)
        box(x+j,19,-7,3,3,3,j%2?paint:M.Cream)
      }
      box(x-5,4,1,12,1,5,M.Wood)
      for (let k=0;k<3;k++) {
        const a=x-4+k*4
        if (i===0) {
          box(a,5,3,2,4,2,M.TealDark)
          box(a,9,3,2,1,2,M.RedLight)
        } else if (i===1) {
          box(a,5,2,3,2,4,M.Wood)
          box(a+1,7,2,1,1,3,M.Plank)
        } else if (i===2) {
          box(a,5,3,3,3,3,M.Brick)
          flowers(sub(a+1,8,4),a*149)
        } else box(a,5,3,3,4+k,1,[M.Red,M.Teal,M.Blue][k])
      }
    }
    gable(sub(0,0,0),25,72,h,paint,i%2?M.RedDark:M.Roof)
    box(-22,h,49,6,24,7,M.Brick)
    box(-23,h+23,48,8,2,9,M.Stone)
    // Stair treads and rail. The landing remains open at the far end.
    box(-21,26,22,12,1,38,M.Air)
    for (let j=0;j<13;j++) {
      box(-21,1+2*j,21+j*3,12,2,3,M.Wood)
      if (!(j%3)) box(-10,3+2*j,21+j*3,1,8,1,trim)
    }
    beam(-10,10,21,-10,35,59,trim)
    beam(-21,1,20,-21,25,60,trim)
    box(4,1,37,20,8,6,trim)
    box(3,9,36,21,1,8,M.Plank)
    box(8,10,37,5,4,4,M.Roof)
    box(9,12,36,3,1,1,M.Glow)
    if (i===1) {
      box(2,1,57,20,19,12,M.Brick)
      box(5,6,56,14,9,3,M.Iron)
      box(7,7,56,10,5,1,M.Glow)
      box(4,5,53,16,1,5,M.Stone)
      for (let x=6;x<19;x+=5) box(x,6,53,3,2,3,M.Wood)
    } else {
      for (let y=3;y<21;y+=5) {
        box(-3,y,65,26,1,6,M.Wood)
        for (let x=0;x<22;x+=4) box(x,y+1,66,2,4,3,[M.Teal,M.Yellow,M.Red][x%3])
      }
      for (const x of [-3,21]) box(x,1,65,2,20,6,trim)
    }
    if (i===0) table(sub(10,1,21))
    table(sub(4,27,19))
    box(4,27,40,17,4,25,M.Timber)
    box(4,31,40,17,2,25,M.White)
    box(4,33,40,17,1,16,paint)
    box(7,33,59,11,2,4,M.Cream)
    box(-2,20,24,1,6,1,M.Iron)
    box(-4,19,22,5,2,5,M.Lamp)
    if (i===0) lamp(-1,17,24,5)
    flat(sub(0,0,0),i,h)
    merchant(sub(0,0,0),i,h,trim)
    world.building(cx-28,0,753,57,81,90,[26,h-1])
    table(g.sub(cx,0,714),i%2?M.Teal:M.Red)
  }
}

function mill(g,world) {
  const {box,beam,sub,lamp}=g
  // The tapered shell is built in laps, with inspection floors at each
  // change of section. Two linked flights climb to the gear room.
  for (let k=0;k<3;k++) {
    const y=k*26,r=37-k*4
    box(-r,y,-r,2*r+1,1,2*r+1,M.Plank)
    for (let i=0;i<4;i++) {
      const wall=sub(0,0,0,i)
      wall.box(-r,y,r,2*r+1,26,1,k?M.Wood:M.CreamStone)
      wall.box(-r,y+24,r-1,2*r+1,2,3,M.Timber)
      for (const x of [-r,0,r-1]) wall.box(x,y,r,2,26,2,M.Timber)
      for (const x of [-15,15]) {
        wall.box(x-4,y+7,r,9,12,1,M.Glass)
        wall.box(x,y+7,r,1,12,1,M.White)
        wall.box(x-4,y+13,r,9,1,1,M.White)
      }
      wall.box(-r,y+26,r-4,2*r+1,1,5,M.Timber)
    }
  }
  box(-7,1,-39,15,21,3,M.Air)
  sub(7,1,-37,2).door(0,0,0,15,21,'barn',M.Wood)
  for (const k of [0,1]) {
    const flight=sub(0,26*k,0,k*2)
    flight.box(-25,26,-18,12,1,37,M.Air)
    for (let j=0;j<13;j++) flight.box(-25,1+2*j,-20+j*3,12,2,3,M.Plank)
    flight.beam(-25,1,-20,-25,26,19,M.Timber)
    flight.beam(-14,9,-20,-14,34,19,M.Timber)
    for (const j of [0,6,12]) flight.box(-14,2+j*2,-20+j*3,1,9,1,M.Timber)
  }
  gable(sub(0,0,-29),29,59,78,M.Timber,M.TealDark)
  box(-2,2,-1,5,71,5,M.Timber)
  box(-2,69,-46,5,5,51,M.Iron)
  for (const y of [5,10,61,65]) {
    const r=y===5?13:y===10?11:y===61?8:10
    for (let z=-r;z<=r;z++) {
      const w=Math.round(Math.sqrt(r*r-z*z))
      box(-w,y,z,w*2+1,3,1,y<20?M.Stone:M.Wood)
    }
  }
  for (const s of [-1,1]) {
    // Four fabric sails laced onto a skew lattice.
    for (let j=0;j<=60;j++) {
      const u=Math.floor(j*.38)
      box(s*j,70+s*u,-47,2,2,3,M.Timber)
      box(-s*u,70+s*j,-47,2,2,3,M.Timber)
      if (j<13) continue
      const color=j%8?M.Cream:M.Wood
      box(s*j,70+s*u+(s>0?1:-11),-47,1,13,1,color)
      box(-s*u+(s>0?-11:1),70+s*j,-47,13,1,1,color)
    }
  }
  box(-3,68,-50,7,7,4,M.RedDark)
  box(-1,70,-51,3,3,1,M.Yellow)
  for (let x=-22;x<23;x+=11) {
    box(x,1,24,8,8,7,M.Cream)
    box(x+1,4,23,6,2,1,M.Red)
    box(x+2,9,26,4,2,3,M.Timber)
  }
  // A sifting tray, grain scoop and balance on the delivery side.
  box(24,1,-20,8,8,23,M.Timber)
  box(23,9,-21,10,1,25,M.Plank)
  box(24,10,-18,8,2,8,M.Wood)
  box(25,11,-17,6,1,6,M.Sand)
  box(26,12,-15,3,1,3,M.Tin)
  box(27,12,-13,1,1,5,M.Timber)
  box(25,10,-6,6,2,8,M.TealDark)
  box(28,12,-2,1,6,1,M.Tin)
  box(28,17,-7,1,1,11,M.Iron)
  for (const z of [-6,2]) {
    box(28,14,z,1,3,1,M.Tin)
    box(26,13,z-2,5,1,5,M.Yellow)
  }
  millWorks(g)
  lamp(3,20,9,5,0xffcb81)
  world.building(22,0,970,124,134,96,[26,52,78])
}

function glasshouse(g,world) {
  const {box,beam,sub,lamp}=g.of(steel)
  // Three adjoining glass naves, each on a brick plinth.
  for (const x of [-60,0,60]) {
    const wing=sub(x,0,0)
    const y=x?34:49
    for (const z of [0,132]) {
      wing.box(-30,0,z,61,y,1,M.Glass)
      wing.box(-30,0,z,61,6,1,M.Brick)
      for (let i=-30;i<=30;i+=10) wing.box(i,0,z,1,y,2,M.TealDark)
      for (let j=6;j<y;j+=9) wing.box(-30,j,z,61,1,1,M.White)
      wing.box(-8,0,z,17,22,2,M.Air)
      for (const i of [-10,9]) wing.box(i,0,z-1,2,23,3,M.TealDark)
      wing.box(-11,22,z-1,23,2,3,M.TealDark)
      wing.sub(0,0,z,z===0?2:0).door(-8,0,0,17,22,'glass',M.TealDark)
    }
    for (const s of [-1,1]) {
      if (x===60*s) {
        wing.box(s*30,0,0,1,y,133,M.Glass)
        wing.box(s*30,0,0,1,6,133,M.Brick)
      }
      if (!x) wing.box(s*30,34,0,1,15,133,M.Glass)
    }
    for (let z=0;z<=132;z+=22) {
      for (const s of [-1,1]) {
        wing.box(s*30,0,z,2,y,2,M.TealDark)
        wing.beam(s*30,y-12,z,s*15,y,z,M.TealDark)
      }
      wing.box(-30,y-1,z,61,2,2,M.TealDark)
    }
    gable(wing,30,133,y,M.Glass,M.Glass)
    for (let i=-30;i<=30;i+=10)
      wing.box(i,y+Math.floor((32-Math.abs(i))*.66),-2,1,2,137,M.White)
    for (const s of [-1,1]) for (const z of [13,52,91]) {
      const a=s*19
      for (const side of [-5,5]) wing.box(a+side,0,z,1,5,27,M.Brick)
      for (const end of [0,26]) wing.box(a-4,0,z+end,9,5,1,M.Brick)
      wing.box(a-6,5,z-1,13,1,29,M.Cream)
      wing.box(a-4,5,z+1,9,1,25,M.Moss)
      for (let k=0;k<3;k++) {
        const u=z+5+k*8
        specimen(wing.sub(a,6,u),x,(x+a)*71+u*197)
      }
    }
  }
  for (let z=22;z<=110;z+=44) {
    box(0,30,z,1,19,1,M.Iron)
    box(-6,29,z,13,1,2,M.Lamp)
  }
  lamp(0,25,66,8,0xffdba8)
  for (const x of [-60,0,60]) {
    pottingBench(sub(x+9,0,122))
    nursery(sub(x,0,0),x)
  }
  world.building(313,0,966,197,74,139,[33,48])
}

function store({box,sub}) {
  for (const x of [-30,30]) box(x,0,0,1,32,89,M.RedDark)
  for (const z of [0,88]) {
    box(-30,0,z,61,32,1,M.Red)
    for (const x of [-29,-13,13,29]) box(x,0,z-1,2,32,3,M.White)
    box(-11,0,z,23,24,1,M.Air)
    box(-12,23,z-1,25,2,3,M.Wood)
    sub(0,0,z,z===0?2:0).door(-11,0,0,23,23,'barn',M.Wood)
  }
  gable(sub(0,0,0),30,89,32,M.RedDark,M.Roof)
  for (let z=5;z<=68;z+=21) {
    pallet({box},-27,0,z)
    crate(sub(0,0,0),-26,2,z)
    crate(sub(0,0,0),-26,11,z)
    bench(sub(28,0,z,3),0,0,16)
    box(-30,12,z,1,10,14,M.Glass)
    box(30,12,z,1,10,14,M.Glass)
    for (const x of [-30,30]) {
      box(x,12,z+6,1,10,1,M.White)
      box(x,17,z,1,1,14,M.White)
      box(x-1,11,z-1,3,1,16,M.Wood)
      box(x-1,0,z-3,3,32,1,M.Timber)
    }
    // Bread tins, flour scoops and jars of grain samples.
    for (let j=0;j<3;j++) {
      box(22,9,z+8+j*2,4,2,2,j===1?M.Stone:M.Sand)
      box(22,11,z+8+j*2,4,1,2,M.Tin)
    }
  }
  // The head rail and its brackets remain fixed above the loading bay.
  for (const z of [-2,90]) {
    box(-27,24,z,55,1,1,M.Iron)
    for (const x of [-25,-13,12,24]) box(x,23,z<0?z:88,2,3,3,M.Iron)
  }
  // Bent iron flue and the charge door of the drying stove.
  box(11,0,78,7,10,7,M.Iron)
  box(10,3,79,1,5,5,M.Black)
  box(10,5,80,1,1,3,M.Orange)
  box(14,10,81,2,12,2,M.Steel)
  box(14,21,81,2,2,13,M.Steel)
  box(14,21,92,2,29,2,M.Iron)
  box(13,50,91,4,1,4,M.Tin)
}

export function oldtown(g,world) {
  const cables=[]
  chapel(g,world)
  houses(g,world)
  mill(g.sub(83,0,1021),world)
  store(g.sub(180,0,1036))
  world.building(147,0,1034,67,56,96,[31])
  glasshouse(g.sub(411,0,968),world)
  plantTrees(g,'spruce',[[22,756,53],[181,695,54],[31,1101,71]])
  plantTrees(g,'birch',[[42,800,55],[198,799,50],[309,680,51],[511,683,58],[175,966,58]])
  plantTrees(g,'pine',[[70,1119,61],[121,1099,65],[506,1123,59],[345,1126,60]])
  for (const z of [681,746]) {
    let last
    for (const x of [349,416,482]) {
      g.box(x-1,0,z-1,3,4,3,M.Iron)
      g.box(x,4,z,1,32,1,M.TealDark)
      g.box(x-2,30,z-2,5,4,5,M.Glow)
      g.box(x-3,34,z-3,7,1,7,M.TealDark)
      const pin=[x,35,z]
      if (last) cables.push([last,pin,5])
      last=pin
    }
  }
  return {cables,landmarks:[
    {x:110,z:753,title:'Church'},{x:415,z:711,title:'Market Square'},
    {x:83,z:1021,title:'Windmill'},{x:411,z:1034,title:'Conservatory'},
  ]}
}

function sanctuary({box,beam}) {
  for (const x of [65,155]) for (let z=700;z<832;z+=24) {
    // Coloured glass inserts sit in narrow leaded diamonds.
    for (const s of [-1,1]) {
      beam(x,12,z,x,16,z+4*s,M.TealDark)
      beam(x,16,z+4*s,x,20,z,M.TealDark)
      box(x,15,z+s,1,3,1,M.Red)
      box(x,16,z+2*s,1,1,1,M.Yellow)
      box(x,30,z+5*s,1,3,1,M.Glow)
    }
    box(x,15,z,1,3,1,M.Glow)
  }
  for (const x of [78,123]) for (let z=718;z<=782;z+=9) {
    box(x,1,z+6,19,1,2,M.RedDark)
    const u=x+z%7
    box(u,5,z+2,5,1,3,M.Timber)
    box(u,6,z+2,5,1,3,M.Cream)
    box(u+2,6,z+2,1,1,3,M.RedDark)
  }
  // Two votive stands, with the candles burnt down to different heights.
  for (const x of [77,136]) {
    for (const u of [x,x+6]) box(u,3,804,2,9,2,M.Iron)
    box(x-1,12,802,10,1,6,M.Yellow)
    for (let i=0;i<4;i++) for (const z of [803,806]) {
      const h=2+(i+z)%4
      box(x+2*i,13,z,1,h,1,M.White)
      box(x+2*i,13+h,z,1,1,1,M.Glow)
    }
  }
  // Open score and wooden stop knobs beside the organ manuals.
  for (const s of [-1,1]) {
    box(s<0?102:111,15,812,8,6,1,M.White)
    for (const y of [16,18]) box(s<0?103:112,y,812,6,1,1,M.Stone)
    for (const x of [8,10]) box(110+s*x,13,811,1,2,1,M.Timber)
  }
}

function flat({box,sub},kind,h) {
  // The upstairs landing runs between the stair rail and a thin plaster
  // partition. Its high glazed lights borrow daylight from the bedroom.
  box(-3,27,38,28,h-27,1,M.Cream)
  box(-3,27,39,1,h-27,4,M.Cream)
  box(-3,27,53,1,h-27,18,M.Cream)
  box(-3,46,43,1,h-46,10,M.Cream)
  for (const z of [42,53]) box(-3,27,z,1,20,1,M.Timber)
  box(-3,46,43,1,1,10,M.Timber)
  for(const x of [1,8,15]) box(x,44,38,6,4,1,M.Glass)
  sub(-3,27,43,3).door(0,0,0,10,19,'wood',M.Wood)
  // Bedside chest, shaded reading lamp, slippers and woven rug.
  box(-1,27,54,5,6,8,M.Wood)
  for (const y of [28,31]) box(0,y,53,3,1,1,M.Tin)
  box(1,33,57,1,4,1,M.Iron)
  box(-1,37,55,5,3,5,M.Cream)
  box(0,36,56,3,1,3,M.Glow)
  for (const z of [64,67]) box(0,27,z,3,1,2,M.Teal)
  box(-3,26,27,19,1,10,M.RedDark)
  for (const z of [28,35]) box(-2,26,z,17,1,1,M.Sand)
  // Books on the windowsill and earthenware on the kitchen shelves.
  for (let j=0;j<4;j++) box(-20+2*j,32,2,2,3+j%3,2,[M.Red,M.Blue,M.Teal,M.Yellow][j])
  box(-21,31,2,12,1,3,M.Timber)
  box(-21,27,2,2,4,2,M.Wood)
  for (const y of [39,45]) {
    box(21,y,22,4,1,15,M.Timber)
    for (let z=23;z<35;z+=4) box(22,y+1,z,2,3,2,z%3?M.Teal:M.White)
  }
  box(17,27,22,8,7,15,M.Cream)
  box(17,34,22,8,1,15,M.Plank)
  box(19,34,24,4,1,6,M.Steel)
  box(23,35,27,1,3,1,M.Tin)
  box(21,37,27,3,1,1,M.Tin)
  box(18,35,33,4,3,3,M.Red)
  box(19,38,34,2,1,1,M.Black)
  // Counter displays distinguish coffee, pastries, flowers and books.
  box(16,10,37,7,1,5,M.Cream)
  if (kind===0) {
    box(16,11,40,7,5,2,M.Steel)
    box(16,15,37,7,2,4,M.Red)
    box(17,14,38,1,1,1,M.Black)
    box(17,11,38,2,2,2,M.White)
    box(20,17,38,2,2,2,M.White)
  } else if (kind===1) {
    box(15,10,36,9,6,1,M.Glass)
    box(15,16,36,9,1,7,M.Tin)
    for (const x of [16,19,22]) for (const z of [37,40]) {
      box(x,11,z,2,2,2,M.Plank)
      box(x,13,z,1,1,1,M.Cream)
    }
  } else if (kind===2) {
    box(18,11,38,3,4,3,M.Teal)
    flowers(sub(19,15,39),743)
  } else {
    for (let k=0;k<4;k++) box(16+k%2,11+k,37,6,1,4,k%2?M.RedDark:M.Teal)
  }
}

function pottingBench(g) {
  const {box,beam}=g.of()
  for (const x of [0,19]) for (const z of [0,6]) box(x,0,z,2,8,2,M.TealDark)
  box(-1,8,0,23,1,8,M.Plank)
  box(0,3,0,21,1,7,M.Wood)
  for (let x=1;x<18;x+=5) box(x,4,1,4,3,4,M.Brick)
  // Watering can and a tray of seedlings.
  box(2,9,1,5,5,5,M.Teal)
  beam(6,10,3,10,13,3,M.Teal)
  beam(2,14,3,3,16,3,M.Tin)
  beam(3,16,3,6,14,3,M.Tin)
  box(12,9,1,8,2,6,M.Timber)
  for (const x of [13,16,18]) for (const z of [2,5]) {
    box(x,11,z,1,2,1,M.Fern)
    box(x+1,12,z,1,1,1,M.Sprout)
  }
  box(13,13,2,1,1,1,M.Red)
}

// An open ringing chamber. The ropes loop over the yoke beside the bell
// and descend through guides in the ceiling to wooden toggles.
function churchyard(g) {
  const {box,beam,sub,door}=g.of(masonry)
  box(28,0,712,13,20,4,M.Air)
  box(27,20,712,15,2,3,M.Timber)
  door(28,0,713,13,20,'wood',M.RedDark)
  for (const x of [25,43]) {
    box(x,10,697,1,63,1,M.Sand)
    g.box(x-1,12,696,3,7,3,M.RedDark)
    box(x-2,9,697,5,1,1,M.Wood)
    box(x-1,0,682,3,44,2,M.Timber)
  }
  box(21,0,683,27,2,5,M.Wood)
  for (let x=22;x<47;x+=4) box(x,2,684,2,7,3,x%3?M.Teal:M.Red)
  for (const x of [80,140]) {
    // Tall banners, brass fringe and a sloped hymnal beside the console.
    box(x-5,43,829,11,1,2,M.Yellow)
    box(x-4,17,829,9,26,1,M.RedDark)
    box(x,25,828,1,14,1,M.Cream)
    box(x-3,34,828,7,1,1,M.Cream)
    for (let i=-4;i<=4;i+=2) box(x+i,15,829,1,2,1,M.Yellow)
    box(x-3,3,816,7,1,5,M.Timber)
    box(x-1,4,817,3,8,2,M.Wood)
    for (let i=0;i<5;i++) {
      box(x-4,11+(i>>1),815+i,9,2,1,M.Timber)
      box(x-3,13+(i>>1),815+i,7,1,1,M.Cream)
      box(x,13+(i>>1),815+i,1,1,1,M.Red)
    }
  }
  // Slate flashings cap the buttresses. Small iron ties hold the downpipes.
  for (const x of [61,159]) {
    for (let z=688;z<=832;z+=24) {
      box(x-1,38,z-3,3,2,7,M.Stone)
      box(x-1,40,z-2,3,1,5,M.Roof)
      box(x,6,z-1,1,32,3,M.Cream)
    }
    for (const z of [688,832]) {
      box(x,1,z,1,56,1,M.Steel)
      for (let y=9;y<52;y+=13) box(x-1,y,z-1,3,1,3,M.Iron)
    }
  }
  for (const x of [81,139]) {
    const rear=sub(x,0,833)
    // Paired lancets above the old stone plinth.
    for (let u=-6;u<=6;u++) {
      const h=32-Math.abs(u)
      rear.box(u,12,-2,1,h,2,u%3?M.Glass:M.TealDark)
      rear.box(u,h+12,0,1,2,1,M.Cream)
      rear.box(u,19+Math.abs(u),-1,1,2,1,M.TealLight)
      rear.box(u,33-Math.abs(u),-1,1,2,1,M.RedDark)
    }
    rear.box(-7,11,0,15,1,2,M.Cream)
    const front=sub(x,0,687,2)
    front.box(-6,7,0,13,17,1,M.Timber)
    front.box(-5,8,1,11,15,1,M.Cream)
    for (const y of [10,12,14,18,20]) front.box(-4,y,1,6+y%4,1,1,M.Steel)
    front.box(-7,24,0,15,1,3,M.Roof)
  }
  box(109,27,833,3,35,2,M.Cream)
  box(99,50,833,23,3,2,M.Cream)
  for (const x of [89,131]) beam(x,57,833,110,71,833,M.Cream)
}

// Painted shop boards hang above the striped awnings. The shop fronts
// face north, so their lettering is laid out in the reversed local frame.
const glyphs={
  A:[2,5,7,5,5], B:[6,5,6,5,6], E:[7,4,6,4,7], M:[5,7,5,5,5],
  K:[5,5,6,5,5], L:[4,4,4,4,7], O:[7,5,5,5,7],
  R:[6,5,6,5,5], S:[3,4,2,1,6], W:[5,5,5,7,5],
}
function merchant({box,beam,sub,door},kind,h,trim) {
  const title=['BREW','BAKE','BLOOM','BOOKS'][kind]
  const ink=[M.TealDark,M.RedDark,M.Pine,M.Blue][kind]
  const face=sub(0,22,-2,2)
  const left=1-2*title.length
  face.box(left-2,0,0,5-2*left,9,1,ink)
  for (const y of [0,8]) face.box(left-2,y,0,5-2*left,1,1,M.Cream)
  for (let j=0;j<title.length;j++) glyphs[title[j]].forEach((bits,row)=>{
    for (let k=0;k<3;k++) if (bits & (4>>k))
      face.box(left+j*4+k,6-row,0,1,1,1,M.White)
  })
  for (const z of [-1,72]) {
    // The hoist doors under each ridge open onto the tiny goods platform.
    box(-5,h+2,z,11,10,1,trim)
    box(-4,h+3,z,9,8,1,M.Wood)
    box(0,h+3,z,1,8,1,trim)
    for (const d of [-1,1]) {
      beam(0,h+3,z,d*4,h+10,z,trim)
      beam(d*9,h,z,d*16,h+6,z,trim)
    }
    box(-7,h+1,z-1,15,1,3,M.Plank)
    box(-1,h+12,z<0?-5:71,2,1,6,M.Timber)
  }
  for (const s of [-1,1]) {
    const side=sub(s*25,0,35,s>0?1:3)
    for (const u of [-19,0,19]) {
      side.box(u-4,34,0,9,10,1,M.Glass)
      side.box(u,34,0,1,10,1,M.Cream)
      side.box(u-4,39,0,9,1,1,M.Cream)
      side.box(u-5,33,1,11,1,1,M.Stone)
      side.beam(u-7,25,1,u+7,12,1,trim)
    }
    side.box(-30,25,1,61,1,1,trim)
    side.box(-31,0,1,1,h,1,M.Steel)
  }
  // The doors to the back yards open directly onto the stair landings.
  box(-20,1,71,11,20,1,M.Air)
  box(-21,21,72,13,1,3,trim)
  door(-20,1,71,11,20,'wood',trim)
  for (const x of [0,16]) {
    box(x-5,11,71,11,9,1,M.Glass)
    box(x,11,71,1,9,1,M.White)
    box(x-6,10,72,13,1,2,M.Wood)
  }
  for (const x of [-16,16]) {
    flowerBox(sub(x+5,30,-2,2),11,kind*773+x*79)
    if (kind===2) ivy(sub(x,32,-6,2),x*43,9)
  }
  // Each trade has a projecting symbol visible down the row of shops.
  const post=kind===3?22:-22
  const blade=sub(post,19,-13,1)
  box(post,32,-19,1,1,19,M.Iron)
  beam(post,38,-1,post,32,-11,M.Iron)
  for (const z of [-17,-9]) box(post,29,z,1,3,1,M.Iron)
  blade.box(-5,0,0,11,11,1,ink)
  if (kind===0) {
    blade.box(-3,3,0,6,4,1,M.Cream)
    blade.box(-4,2,0,8,1,1,M.White)
    blade.box(3,4,0,2,2,1,M.Cream)
    for (const u of [-2,1]) blade.box(u,8,0,1,2,1,M.Tin)
  } else if (kind===1) {
    blade.box(-4,3,0,9,3,1,M.Plank)
    blade.box(-3,6,0,7,2,1,M.Plank)
    for (const u of [-2,0,2]) blade.box(u,6,0,1,2,1,M.Cream)
  } else if (kind===2) {
    blade.box(0,1,0,1,5,1,M.Grass)
    blade.beam(-2,3,0,0,1,0,M.Leaf)
    blade.box(-1,4,0,3,6,1,M.White)
    blade.box(-3,6,0,7,2,1,M.White)
    blade.box(0,6,0,1,2,1,M.Yellow)
  } else {
    for (const u of [-4,1]) {
      blade.box(u,2,0,4,6,1,M.Cream)
      blade.box(u+1,3,0,2,6,1,M.White)
      blade.box(u+1,6,0,2,1,1,M.Timber)
    }
  }
  // Each left-hand display is visible from outside through the glazing.
  const stall=sub(-19,1,6)
  if (kind===0) {
    // A brass coffee mill with a crank, a hopper and a drawer.
    stall.box(-4,0,0,9,7,5,M.Timber)
    stall.box(-3,4,0,7,1,1,M.Tin)
    stall.box(-2,7,0,5,5,4,M.Yellow)
    stall.box(-3,12,0,7,2,4,M.Iron)
    stall.beam(3,10,2,5,13,2,M.Steel)
    stall.box(5,13,2,1,1,2,M.Black)
  } else if (kind===1) {
    // Wheeled pastry rack.
    for (const x of [-4,4]) stall.box(x,0,0,1,17,4,M.Steel)
    for (let y=2;y<16;y+=4) {
      stall.box(-4,y,0,9,1,4,M.Tin)
      for (const x of [-3,0,2]) stall.box(x,y+1,1,2,2,2,M.Plank)
    }
  } else if (kind===2) {
    for (const x of [-4,0,4]) {
      stall.box(x,0,0,3,4,4,M.Teal)
      const height=6-Math.abs(x)
      stall.box(x+1,4,2,1,height,1,M.Fern)
      flowers(stall.sub(x+1,4+height,2),x*353)
    }
  } else {
    // Reading stand and a large open atlas.
    stall.box(-1,0,1,3,8,3,M.Timber)
    stall.box(-5,8,0,11,1,5,M.Wood)
    stall.box(-4,9,0,9,1,5,M.White)
    stall.box(-2,9,1,5,1,3,M.Blue)
    stall.box(0,9,0,1,1,5,M.Sand)
  }
}

function millWorks({box,beam,sub,door}) {
  // Millwright's inspection gallery at the rear of the grain loft.
  box(-20,26,34,41,1,11,M.Plank)
  box(-6,27,33,13,19,3,M.Air)
  door(-6,27,33,13,19,'wood',M.Timber)
  for (const x of [-19,0,19]) {
    beam(x,14,38,x,25,43,M.Timber,2)
    for (const dx of [-1,1]) box(x+dx,27,44,1,7,1,M.Wood)
  }
  for (let x=-20;x<=20;x+=4) box(x,27,44,1,7,1,M.Timber)
  box(-20,34,44,41,1,1,M.Cream)
  for (const s of [-1,1]) {
    const x=s*20
    box(x,34,34,1,1,11,M.Cream)
    for (let z=35;z<44;z+=3) box(x,27,z,1,7,1,M.Timber)
    const side=sub(s*38,0,0,s===1?1:3)
    for (const i of [-32,23]) {
      side.box(i,3,0,10,19,1,M.Timber)
      side.beam(i,3,1,i+9,21,1,M.Wood)
    }
    // Iron fittings on the central cap and the outer tips of each sail.
    for (const d of [5,11,53]) {
      const t=Math.floor(.38*d)
      box(d*s,70+t*s,-48,2,2,2,M.Iron)
      box(-t*s,70+d*s,-48,2,2,2,M.Iron)
    }
  }
  // The wooden hopper narrows to a chute over the stones.
  for (const x of [-9,9]) box(x,13,1,2,9,2,M.Timber)
  for (let i=0;i<5;i++) {
    const r=4+i
    box(-r,17+i,-r,2*r+1,1,2*r+1,M.Plank)
    box(1-r,17+i,1-r,2*r-1,1,2*r-1,M.Sand)
  }
  box(-2,13,3,5,4,3,M.Wood)
  beam(6,9,-9,8,6,-17,M.Plank,2)
  box(6,1,-20,7,5,6,M.Wood)
  box(7,5,-19,5,1,4,M.Cream)
  // Protective fence around the shaft in the second-floor gear room.
  for (const z of [-12,13]) {
    box(-12,61,z,25,1,1,M.Timber)
    for (let x=-12;x<=12;x+=6) box(x,53,z,1,8,1,M.Wood)
  }
}

function nursery(g,wing) {
  const {box,sub}=g.of()
  // Rounded louvres high on the end walls. The colour identifies the nave.
  for (const z of [-1,133]) {
    const y=wing?39:54
    for (const a of [-18,18]) ivy(sub(a,30,z,z<0?2:0),wing*397+z+a,12+(a+20)%9)
    for (let j=-5;j<=5;j++) {
      const w=Math.round(Math.sqrt(27-j*j))
      box(-w,y+j,z,2*w+1,1,1,j%2?M.White:M.TealDark)
    }
    box(-7,24,z,15,2,1,wing<0?M.Brick:wing>0?M.Blue:M.Teal)
  }
  if (wing) {
    // Side-wall irrigation and the return to a small header tank.
    const s=Math.sign(wing)
    box(s*32,7,4,1,1,125,M.Teal)
    for (let z=6;z<130;z+=22) {
      box(s*31,7,z,1,1,1,M.Iron)
      box(s*32,7,z,1,7,1,M.Teal)
      box(s*33,12,z-1,1,3,3,M.Red)
      box(s*34,13,z,1,1,1,M.Tin)
    }
    box(s<0?-37:32,0,116,6,13,10,M.Steel)
    box(s<0?-38:31,13,115,8,1,12,M.TealDark)
  }
  for (const s of [-1,1]) for (const z of [22,66,110]) {
    const x=s*18
    box(x,24,z,1,wing?10:25,1,M.Iron)
    box(x-2,22,z-2,5,2,5,M.Brick)
    const seed=wing*839+z+x
    flowers(sub(x,24,z),seed)
    ivy(sub(x,23,z+3),seed,6+Math.abs(seed%4))
    ivy(sub(x,23,z-3,2),seed*29,5)
    // Plant labels face the central walk. A different specimen in each wing.
    box(s*13,6,z,1,4,1,M.Timber)
    box(s*13,10,z-2,1,3,5,M.White)
    box(s*13,11,z-1,1,1,3,wing<0?M.Brick:wing?M.Blue:M.Teal)
  }
}
