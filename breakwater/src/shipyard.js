import { M, steel, masonry } from './materials.js'
import { bench, crate, drum, pallet } from './harbour.js'

// Local frames use eighths of a metre. Even the glazing bars, lettering
// and safety rails are cells in the same field as the masonry.
const glyphs = {
  C:[15,16,16,16,16,16,15], E:[31,16,16,30,16,16,31], F:[31,16,16,30,16,16,16],
  T:[31,4,4,4,4,4,4], D:[30,17,17,17,17,17,30], O:[14,17,17,17,17,17,14], K:[17,18,20,24,20,18,17],
  5:[31,16,16,30,1,1,30], R:[30,17,17,30,20,18,17], Y:[17,17,10,4,4,4,4],
  B:[30,17,17,30,17,17,30], 2:[14,17,1,2,4,8,31], 8:[14,17,17,14,17,17,14],
  I:[31,4,4,4,4,4,31], U:[17,17,17,17,17,17,14], A:[14,17,17,31,17,17,17],
  S:[15,16,16,14,1,1,30], H:[17,17,17,31,17,17,17], P:[30,17,17,30,16,16,16],
}
function lettering({box},word,x,y,z,size,color) {
  for(const c of word) {
    glyphs[c].forEach((bits,j)=>{
      for(let i=0;i<5;i++) if(bits&(16>>i)) box(x+i*size,y+(6-j)*size,z,size,size,1,color)
    })
    x+=size*6
  }
}

function rail(g,x,y,z,w,id=M.Yellow) {
  const {box}=g.of(steel)
  for(const h of [3,7]) box(x,y+h,z,w,1,1,id)
  for(let a=0;a<w;a+=8) box(x+a,y,z,1,8,1,M.Iron)
  box(x+w-1,y,z,1,8,1,M.Iron)
}

function flight({box,beam},n) {
  for(let i=0;i<n;i++) {
    box(0,i*2,(n-1-i)*3,13,2,3,M.Steel)
    box(0,i*2+1,(n-i)*3-1,13,1,1,M.Yellow)
    if(i%3===0) box(12,i*2+2,(n-1-i)*3,1,7,1,M.Iron)
  }
  beam(12,2*n+6,0,12,8,3*n-3,M.Yellow)
  for(const x of [0,11]) beam(x,2*n-3,0,x,0,3*n-2,M.Iron,2)
}

function sash({box},x,y,z,w,h,trim) {
  box(x,y,z,w,h,1,M.Glass)
  for(let u=0;u<w;u+=6) box(x+u,y,z,1,h,1,trim)
  for(let v=0;v<h;v+=7) box(x,y+v,z,w,1,1,trim)
  box(x-1,y-1,z,w+2,1,2,trim)
}

function shedSide(g,length,color,gate) {
  const {box}=g.of(steel)
  box(0,0,0,length,61,1,color)
  box(0,0,0,length,7,2,M.Brick)
  for(const h of [7,42,58]) box(0,h,0,length,2,2,h===42?M.Cream:M.Iron)
  for(let x=0;x<length;x+=22) {
    box(x,0,-1,2,61,4,M.TealDark)
    box(x,0,0,3,7,3,M.Concrete)
    sash(g,x+3,45,0,19,10,M.TealDark)
    if(gate && x===44) {
      box(x+3,0,0,17,23,2,M.Air)
      g.door(x+3,0,0,17,23,'steel',M.RedDark)
      for (const a of [x+2,x+20]) box(a,0,0,1,23,2,M.Iron)
      box(x+2,23,1,19,2,5,M.Roof)
      box(x+5,22,3,13,1,1,M.Lamp)
    } else {
      sash(g,x+3,12,0,19,17,M.TealDark)
      box(x+4,32,1,17,5,1,M.TealDark)
      for(const y of [33,35]) box(x+4,y,2,17,1,1,M.Steel)
    }
  }
}

// Painted cork rings with four white bindings and an iron mounting clip.
function lifeRing(g) {
  const {box}=g.of()
  box(-1,4,0,3,2,2,M.Iron)
  for(let i=-5;i<=5;i++) for(let j=-5;j<=5;j++) {
    const r=i*i+j*j
    if(r>=10 && r<=31) box(i,j,1,1,1,2,Math.min(Math.abs(i),Math.abs(j))<2?M.White:M.RedLight)
  }
}

function quaySign({box}) {
  box(0,0,0,9,1,5,M.Concrete)
  for(const x of [1,7]) box(x,1,2,1,15,1,M.Steel)
  box(-1,7,3,11,11,1,M.Black)
  box(0,8,4,9,9,1,M.Yellow)
  box(4,12,4,1,4,1,M.Black)
  box(4,9,4,1,2,1,M.Black)
  for(const x of [0,6]) box(x,1,3,3,2,1,M.Yellow)
}

function benchKit(g) {
  const {box,beam}=g.of()
  // Clamp, jointed lamp, paint tins and rolled-up plans on the worktop.
  box(0,0,3,4,2,5,M.TealDark)
  for(const x of [0,3]) box(x,2,3,1,2,5,M.Steel)
  box(2,1,7,1,1,3,M.Iron)
  box(2,0,9,1,4,1,M.Tin)
  box(1,0,0,3,1,2,M.Iron)
  beam(2,1,0,5,7,0,M.Iron)
  box(4,7,0,4,2,3,M.Red)
  box(5,6,1,3,1,2,M.Glow)
  for(const x of [5,8]) {
    box(x,0,2,2,3,2,x===5?M.RedLight:M.Blue)
    box(x,3,2,2,1,2,M.Tin)
  }
  box(5,0,5,6,1,3,M.White)
  box(5,1,5,6,1,1,M.Cream)
}

function dockSeat(g,id) {
  const {box}=g.of()
  for(const x of [1,13]) {
    box(x,0,0,2,9,1,M.Iron)
    box(x,0,4,2,4,1,M.Iron)
  }
  for(let z=0;z<5;z++) box(0,4,z,16,1,1,z%2?M.Plank:M.Wood)
  for(const y of [6,8]) box(0,y,0,16,1,1,M.Wood)
  box(4,5,1,8,5,3,id)
  box(6,10,2,4,1,1,M.Black)
  for(const x of [5,10]) {
    box(x,5,1,1,5,3,M.Timber)
    box(x,8,4,1,1,1,M.Yellow)
  }
}

function trolley(g,id) {
  const {box}=g.of(steel)
  for(const x of [2,13]) for(const z of [0,8]) {
    box(x-1,0,z,3,3,2,M.Rubber)
    box(x,1,z,1,1,2,M.Tin)
  }
  box(0,3,0,16,1,10,M.Iron)
  for(const z of [1,8]) box(0,4,z,1,6,1,M.Steel)
  box(0,10,1,1,1,8,M.Black)
  // Open slatted crate with a folded canvas and two paint cans.
  box(3,4,0,12,1,10,M.Plank)
  for(const x of [3,14]) for(const z of [0,9]) box(x,5,z,1,5,1,M.Timber)
  for(const h of [6,9]) {
    for(const z of [0,9]) box(3,h,z,12,1,1,M.Wood)
    for(const x of [3,14]) box(x,h,0,1,1,10,M.Wood)
  }
  box(4,5,1,5,5,8,id)
  box(5,10,2,4,1,6,id)
  box(6,10,2,1,1,6,M.Cream)
  for(const z of [1,5]) {
    box(10,5,z,3,5,3,M.Steel)
    box(10,7,z,3,2,3,M.Red)
    box(11,10,z+1,1,1,1,M.Black)
  }
}

// Ribs of a launch on the slip, with floor timbers and temporary braces.
function ribs(g) {
  const {box,beam}=g.of()
  box(-1,0,0,3,5,81,M.Timber)
  for(const x of [-14,12]) box(x,0,1,3,2,79,M.Iron)
  for(let z=1;z<=79;z+=6) {
    const w=14-Math.max(0,Math.floor((z-49)/3))
    box(-w,2,z,w*2+1,2,2,M.Wood)
    for(const s of [-1,1]) {
      beam(0,4,z,s*w,12,z,M.Plank,2)
      beam(s*w,12,z,s*(w+1),19,z,M.Wood,2)
      if(z%12===1) beam(s*15,2,z,s*w,11,z,M.Timber,2)
    }
  }
  for(const x of [-15,15]) {
    box(x,19,1,2,2,49,M.Cream)
    beam(x,19,49,Math.sign(x)*5,19,79,M.Cream,2)
  }
}

// Timber-ended reels on the slip and out in the service yard.
function reel(g,r,color) {
  const {box}=g.of(steel)
  for(let y=-r;y<=r;y++) {
    const w=Math.round(Math.sqrt(r*r-y*y))
    for(const z of [0,8]) box(-w,r+y,z,2*w+1,1,1,M.Wood)
    if(Math.abs(y)<=r-2) {
      const u=Math.round(Math.sqrt((r-2)**2-y*y))
      box(-u,r+y,1,2*u+1,1,7,color)
    }
  }
  for(const z of [-1,9]) {
    box(-1,r-1,z,3,3,1,M.Iron)
    box(0,r,z,1,1,1,M.Black)
  }
}

function extraction({box}) {
  // Sheet hood with a ventilated skirt and overlapping cap.
  box(-4,0,-4,9,7,9,M.Steel)
  box(-3,0,-3,7,7,7,M.Air)
  for(const x of [-4,4]) for(const z of [-4,4]) box(x,7,z,1,4,1,M.Iron)
  box(-6,11,-6,13,1,13,M.Roof)
  box(-4,12,-4,9,1,9,M.Tin)
}

function assemblyDetails(g) {
  const {box,sub,beam}=g.of(steel)
  for(const z of [22,61,100]) extraction(sub(55,75,z))
  // Exhaust trunks over the side galleries, wall clips and return ducts.
  for(const side of [sub(0,0,0,3),sub(109,0,131,1)]) {
    side.box(4,36,3,122,4,3,M.Tin)
    for(let i=0;i<6;i++) {
      const x=10+i*22
      side.box(x,35,0,2,6,7,M.Steel)
      if(i===2) continue
      side.box(x-4,9,0,10,1,3,M.Iron)
      side.box(x-3,10,1,8,6,1,M.TealDark)
      for(let y=11;y<16;y+=2) side.box(x-2,y,2,6,1,1,M.Tin)
      if(i%2===0) {
        side.box(x,16,1,2,20,2,M.Steel)
        side.box(x-1,36,2,4,4,3,M.Iron)
      }
    }
    for(const x of [1,128]) {
      side.box(x,1,3,2,62,2,M.TealDark)
      for(const y of [8,28,46,59]) side.box(x-1,y,1,4,1,5,M.Steel)
      side.box(x,1,3,2,2,5,M.Iron)
    }
  }
  const rear=sub(109,0,0,2)
  rear.box(30,26,2,50,13,1,M.Iron)
  lettering(rear,'DOCK5',40,29,3,1,M.White)
  // The receiving shutters sit between structural piers. The upper panes
  // stay in the wall and light the two lanes beneath the drafting loft.
  for(const x of [4,92]) {
    rear.box(x,0,0,16,20,2,M.Air)
    rear.door(x,0,0,16,20,'gate',M.RedDark)
    rear.box(x-1,20,1,18,2,7,M.Roof)
    for(const u of [x-1,x+16]) {
      rear.box(u,0,0,1,20,3,M.Iron)
      rear.box(u,0,2,1,6,1,M.Yellow)
      rear.beam(u,16,2,u,19,6,M.Steel)
    }
  }
  for(const x of [7,98]) {
    box(x,24,132,7,15,2,M.TealDark)
    for(let h=25;h<39;h+=3) box(x+1,h,134,5,1,1,M.TealLight)
    box(x+3,39,132,1,28,1,M.Steel)
  }
  // Folded steel stock and clamps under the crane.
  for(const x of [72,92]) {
    box(x,0,108,3,3,8,M.Timber)
    box(x,3,107,3,1,10,M.Steel)
  }
  for(const h of [4,6,8]) {
    box(69,h,108,28,1,8,M.Tin)
    for(const x of [73,93]) box(x,h+1,108,1,1,8,M.Timber)
  }
  reel(sub(71,0,95),6,M.Rubber)
  reel(sub(18,0,140),6,M.TealDark)
  reel(sub(-4,0,56,3),6,M.RedDark)
  // An oxy-fuel cart, colour collars, regulators and hanging hoses.
  box(54,0,39,15,2,7,M.Steel)
  for(const x of [55,62]) {
    box(x,2,40,5,13,5,x===55?M.Blue:M.RedDark)
    box(x,12,40,5,2,5,M.Cream)
    box(x+1,15,41,3,2,3,M.Iron)
    box(x+2,17,41,1,3,1,M.Yellow)
    box(x+1,18,42,3,3,1,M.Cream)
    box(x+2,19,43,1,1,1,M.Black)
    beam(x+2,17,42,60,8,46,M.Black)
  }
  box(60,4,46,1,5,1,M.Black)
  box(58,4,46,2,1,1,M.Black)
  box(58,5,46,1,8,1,M.Tin)
  // Full-size lofting drawings above the drafting desks.
  for(const x of [9,59]) {
    box(x,40,3,17,10,1,M.Blue)
    for(const u of [x,x+16]) box(u,40,2,1,10,2,M.Timber)
    box(x+2,44,3,13,1,1,M.White)
    box(x+4,42,3,9,1,1,M.White)
    box(x+8,43,3,1,5,1,M.Cream)
    beam(x+2,44,3,x+4,42,3,M.White)
    beam(x+12,42,3,x+14,44,3,M.White)
  }
}

function assembly(g) {
  const {box,beam,sub,lamp}=g.of(steel)
  shedSide(sub(0,0,131),110,M.Teal,false)
  shedSide(sub(109,0,131,1),132,M.TealLight,true)
  shedSide(sub(109,0,0,2),110,M.Teal,false)
  shedSide(sub(0,0,0,3),132,M.TealLight,false)
  for(let x=-1;x<110;x+=4) {
    const h=Math.floor(Math.min(x+1,107-x)/4)
    for(const z of [0,131]) if(h) box(x,61,z,4,h,1,M.TealDark)
    box(x,61+h,-2,4,2,136,M.Roof)
    if(h>=6 && h<=11) for(let z=7;z<121;z+=22) box(x,61+h,z,4,2,12,M.Glass)
  }
  for(let z=2;z<131;z+=21) {
    box(1,58,z,108,2,2,M.Iron)
    for(const x of [1,107]) {
      beam(x,60,z,54,73,z,M.Iron,2)
      beam(x,45,z,x===1?16:92,58,z,M.Steel,2)
    }
    for(const x of [25,75]) {
      box(x,59,z,1,9,1,M.Steel)
      box(x-6,57,z,13,1,1,M.Lamp)
    }
  }
  box(24,0,130,62,41,4,M.Air)
  g.door(35,0,131,40,41,'gate',M.RedDark)
  for(const x of [24,75]) {
    box(x,0,131,11,41,2,M.RedDark)
    for(const y of [2,17,26,38]) box(x,y,133,11,2,1,M.RedLight)
    box(x,19,132,11,7,1,M.Glass)
    box(x+5,0,133,1,41,1,M.RedLight)
    for(let y=1;y<14;y+=4) box(x+1,y,134,9,2,1,M.Yellow)
  }
  box(19,41,131,72,2,8,M.Iron)
  box(40,40,135,30,1,2,M.Lamp)
  box(22,44,132,66,18,3,M.RedDark)
  lettering(g,'DOCK5',26,46,135,2,M.Cream)
  box(1,27,1,108,1,31,M.Steel)
  railingPosts(g)
  rail(g,1,28,31,80)
  rail(g,96,28,31,13)
  flight(sub(82,0,32),14)
  ribs(sub(26,0,39))
  // Leave both receiving lanes free. Pair the ground-floor workbenches
  // back to back under the loft, with the tool boards on the fixed wall.
  for(const y of [0,28]) for(const x of y ? [8,33,58,83] : [33,58]) {
    bench(sub(0,y,0),x,y?6:5,y?18:19)
    box(x,y+11,1,19,9,1,M.Timber)
    for(let u=2;u<19;u+=4) {
      box(x+u,y+12,2,1,5,1,M.Tin)
      box(x+u-1,y+17,2,3,1,1,M.Steel)
    }
  }
  for(const x of [33,58]) {
    const island=sub(x+18,0,25,2)
    bench(island,0,0,19)
    benchKit(island.sub(7,9,0))
    benchKit(sub(x+7,9,5))
  }
  // Travelling bridge and pendant hoist.
  for(const x of [3,104]) box(x,47,1,3,2,130,M.Iron)
  for(const z of [83,92]) {
    box(3,49,z,104,5,2,M.Orange)
    box(3,53,z,104,1,3,M.Yellow)
  }
  box(42,47,82,12,4,13,M.Steel)
  for(const x of [45,50]) box(x,27,88,1,20,1,M.Black)
  box(44,23,87,8,4,3,M.Yellow)
  box(47,18,88,1,5,1,M.Iron)
  box(47,18,88,4,1,1,M.Iron)
  box(50,19,88,1,2,1,M.Iron)
  for(const z of [82,99,116]) {
    pallet(g,88,0,z)
    crate(g,89,2,z)
    drum(g,100,0,z===82?89:z,M.Blue)
  }
  for(const x of [12,96]) lifeRing(sub(x,16,131))
  quaySign(sub(32,0,142))
  dockSeat(sub(67,0,141),M.Blue)
  assemblyDetails(g)
  lamp(49,39,113,9,0xffba70)
}

function railingPosts(g) {
  const {box}=g.of(steel)
  for(const x of [4,31,58,78,100]) {
    box(x,0,28,3,27,3,M.Iron)
    box(x-1,0,27,5,4,5,M.Concrete)
  }
  box(2,25,28,106,2,3,M.TealDark)
}

function fishCounter(g,color) {
  const {box}=g.of(masonry)
  for(const x of [0,33]) for(const z of [0,8]) box(x,0,z,2,8,2,M.TealDark)
  box(0,5,0,35,3,10,M.White)
  for(const z of [0,9]) box(0,8,z,35,2,1,M.Tin)
  for(let x=1;x<34;x+=11) {
    box(x,8,1,10,1,8,M.Glass)
    for(const z of [2,6]) {
      box(x+2,9,z,7,1,2,color)
      box(x+4,10,z,3,1,1,M.Tin)
      box(x,9,z-1,2,1,4,M.Blue)
      box(x+8,10,z,1,1,1,M.Black)
    }
    box(x+3,9,9,5,3,1,M.Cream)
    box(x+4,10,10,3,1,1,M.TealDark)
  }
  // Beam scale and raised price display facing the customer.
  box(2,0,-6,9,1,5,M.Steel)
  box(6,1,-4,1,14,1,M.TealDark)
  box(2,15,-4,9,1,1,M.Tin)
  for(const x of [2,10]) {
    box(x,11,-4,1,4,1,M.Black)
    box(x-1,10,-5,3,1,3,M.Steel)
  }
  box(4,16,-4,5,4,1,M.Iron)
  box(5,17,-3,3,2,1,M.White)
  box(6,17,-3,1,1,1,M.Red)
}

function catchBoard({box,beam}) {
  for(const x of [0,13]) {
    beam(x,0,0,x,14,3,M.Timber)
    beam(x,0,6,x,14,3,M.Timber)
  }
  box(0,3,5,14,11,1,M.Wood)
  box(1,4,6,12,9,1,M.TealDark)
  box(4,8,6,7,3,1,M.White)
  box(6,7,6,4,5,1,M.Cream)
  box(9,10,6,1,1,1,M.Black)
  box(2,7,6,2,5,1,M.White)
  box(3,5,6,8,1,1,M.Yellow)
}

function herring(g,width) {
  const {box,beam}=g.of()
  const r=Math.floor(width/5)
  for(let i=0;i<width;i++) {
    const h=Math.round(Math.sin(Math.PI*i/width)*r)
    box(i,-h,0,1,h*2+1,1,M.TealDark)
    if(h>1) box(i,1-h,1,1,h*2-1,1,i<width*.68?M.TealLight:M.Blue)
  }
  for(const s of [-1,1]) {
    beam(1,0,0,-r,s*r,0,M.TealDark)
    beam(3,0,0,-r,Math.round(s*r/2),0,M.Teal)
    beam(width-6,0,1,width-4,s*2,1,M.Cream)
  }
  box(width-4,1,1,1,1,1,M.Black)
}

function auctionDetails({box,sub,beam}) {
  for(const a of [0,69]) {
    // Paired gable silhouettes and signal pennants on the seaward roof.
    herring(sub(a+25,47,126),20)
    box(a+34,57,109,1,23,1,M.TealDark)
    box(a+34,80,109,1,2,1,M.Yellow)
    for(let i=0;i<14;i++) {
      const h=7-Math.floor(i/2)
      box(a+35+i,74-Math.floor(h/2),109,1,h,1,i<5?M.White:a?M.Blue:M.Red)
    }
    extraction(sub(a+34,56,32))
    for(const x of [a+5,a+52]) {
      // Glazed street displays of canned and smoked fish.
      box(x,0,119,10,6,5,M.Teal)
      box(x,6,119,10,1,5,M.White)
      for(const h of [7,11]) {
        box(x,h,119,10,1,5,M.Wood)
        for(let i=0;i<3;i++) {
          box(x+1+i*3,h+1,121,2,2,3,i%2?M.Red:M.Blue)
          box(x+1+i*3,h+3,121,2,1,3,M.Tin)
        }
      }
    }
  }
  for(const side of [sub(0,0,0,3),sub(137,0,125,1)]) {
    // Short striped hoods and hand-painted shutters.
    for(let x=0;x<126;x+=21) {
      for(let u=0;u<21;u+=3) {
        const color=u%2?M.White:M.Teal
        side.box(x+u,22,2,3,1,3,color)
        side.box(x+u,20,4,3,2,1,color)
      }
      for(const u of [x+2,x+16]) {
        side.box(u,10,1,4,10,1,M.Blue)
        for(const y of [11,18]) side.box(u,y,2,4,1,1,M.TealDark)
      }
      if(x%42===0) herring(side.sub(x+6,27,1),12)
    }
  }
  const rear=sub(137,0,0,2)
  for(const x of [9,51,93]) {
    rear.box(x,0,0,28,2,11,M.Concrete)
    rear.box(x+4,2,0,20,20,1,M.Air)
    rear.door(x+4,2,0,20,20,'gate',M.Blue)
    rear.box(x,22,1,28,2,10,M.TealDark)
    for(const j of [x+1,x+26]) {
      rear.box(j-1,2,1,3,20,1,M.TealDark)
      rear.beam(j,17,2,j,21,8,M.Iron)
      rear.box(j,2,2,1,16,1,M.Yellow)
    }
  }
  // Hanging bid numbers are readable from the main aisle.
  for(const x of [29,82]) for(const z of [52,80,108]) {
    const ceiling=57-Math.floor(Math.abs(34-(x%69))/3)
    for(const u of [x-4,x+4]) box(u,31,z,1,ceiling-28,1,M.Iron)
    box(x-6,22,z,13,11,1,M.Blue)
    lettering(sub(x,0,z),z===52?'2':z===80?'5':'8',-2,24,1,1,M.White)
  }
  // Galvanised hooks and floats above a washdown sink.
  for(const x of [4,44,86]) {
    box(x,0,1,13,7,5,M.Steel)
    box(x+1,6,2,11,1,3,M.TealDark)
    box(x+6,7,1,1,4,1,M.Tin)
    box(x+6,10,1,1,1,3,M.Tin)
    box(x,18,1,13,1,1,M.Iron)
    for(let i=1;i<13;i+=3) {
      box(x+i,14,1,1,4,1,M.Tin)
      box(x+i,14,2,1,1,1,M.Tin)
      box(x+i,15,2,2,2,2,i%2?M.RedLight:M.Cream)
    }
  }
}

function auction(g) {
  const {box,beam,sub,lamp}=g.of(masonry)
  // Twin gables over the cold store and auction floor.
  box(0,0,0,138,46,1,M.Cream)
  box(0,0,125,138,46,1,M.White)
  for(const x of [0,137]) {
    const wall=x?sub(137,0,125,1):sub(0,0,0,3)
    wall.box(0,0,0,126,46,1,M.Cream)
    for(let z=0;z<126;z+=21) {
      wall.box(z,0,-1,2,46,3,M.Blue)
      for(const y of [10,32]) sash(wall,z+3,y,0,17,10,M.TealDark)
    }
    wall.box(0,0,0,126,6,2,M.Stone)
    wall.box(0,22,0,126,3,2,M.Blue)
  }
  for(const a of [0,69]) {
    for(let x=0;x<69;x+=3) {
      const h=Math.floor(Math.min(x,66-x)/3)
      if(h) for(const z of [0,125]) box(a+x,46,z,3,h,1,M.White)
      box(a+x,46+h,-2,3,2,131,M.Blue)
    }
    for(let z=4;z<125;z+=24) {
      box(a,43,z,69,2,2,M.TealDark)
      for(const x of [a,a+67]) beam(x,44,z,a+33,56,z,M.Steel)
      box(a+24,42,z,21,1,1,M.Lamp)
    }
    for(const x of [a+3,a+35]) {
      sash(sub(0,0,125),x,29,0,28,13,M.Blue)
      sash(g,x,29,0,28,13,M.Blue)
    }
    box(a+5,0,125,58,22,1,M.Glass)
    box(a+24,0,125,20,21,1,M.Air)
    g.door(a+24,0,125,20,21,'shop',M.TealDark)
    for(const x of [a+4,a+22,a+44,a+62]) box(x,0,124,2,23,3,M.TealDark)
  }
  for(let x=0;x<138;x+=3) {
    const color=x%2?M.White:M.RedLight
    for(let j=0;j<5;j++) box(x,24-j,126+2*j,3,2,2,color)
    box(x,18,135,3,2,1,color)
  }
  box(42,26,126,54,19,2,M.Blue)
  lettering(g,'FISH',46,28,128,2,M.White)
  box(2,25,1,134,1,37,M.Plank)
  box(2,24,37,134,1,1,M.Timber)
  rail(g,2,26,37,108,M.Teal)
  rail(g,125,26,37,11,M.Teal)
  flight(sub(111,0,38),13)
  for(const x of [11,46,81,129]) {
    box(x,0,34,2,44,2,M.TealDark)
  }
  for(const x of [4,44,86,125]) bench(g,x,9,12)
  for(const x of [12,47,82,111]) {
    box(x,26,5,17,17,6,M.Blue)
    for(const i of [1,9]) {
      box(x+i,27,11,7,15,1,M.Tin)
      box(x+i+4,32,12,1,5,1,M.Iron)
      for(const y of [38,40]) box(x+i+1,y,12,5,1,1,M.Steel)
    }
    pallet(g,x,26,17)
    crate(g,x+1,28,17,9,6,8)
  }
  for(const z of [51,79,107]) {
    fishCounter(sub(11,0,z),M.Steel)
    fishCounter(sub(64,0,z),M.RedLight)
  }
  fishCounter(sub(133,0,81,3),M.Blue)
  for(const x of [6,64,127]) for(const z of [48,78,105]) {
    box(x,0,z,2,44,2,M.Blue)
    box(x-1,0,z-1,4,4,4,M.Concrete)
  }
  catchBoard(sub(51,0,137))
  catchBoard(sub(109,0,137))
  dockSeat(sub(7,0,131),M.Red)
  dockSeat(sub(71,0,131),M.Teal)
  for(const x of [11,48,90]) {
    box(x,0,21,6,5,6,M.Blue)
    box(x,5,21,6,1,6,M.Tin)
    box(x+1,6,22,4,1,4,M.White)
    box(x+2,7,24,2,1,1,M.Steel)
  }
  auctionDetails(g)
  lamp(60,36,95,9,0xffe6aa)
}

function wheelhouse({box,beam,sub}) {
  // Wooden helm, steering column, compass and red handle.
  box(-1,7,21,3,3,6,M.Iron)
  for(let i=0;i<8;i++) {
    const x=Math.round(Math.sin(i*Math.PI/4)*4)
    const y=Math.round(Math.cos(i*Math.PI/4)*4)
    beam(0,9,21,x,9+y,21,M.Timber)
    box(x,9+y,21,1,1,1,i?M.Cream:M.Red)
  }
  for(const v of [-4,4]) {
    box(v,7,21,1,5,1,M.Wood)
    box(-2,9+v,21,5,1,1,M.Wood)
  }
  box(-1,8,20,3,3,1,M.Yellow)
  box(9,9,25,3,2,2,M.Cream)
  box(10,11,25,1,1,1,M.Red)
  // Chart desk and marine radio on the starboard side.
  for(const x of [8,13]) for(const z of [4,17]) box(x,0,z,2,6,2,M.Wood)
  box(8,6,4,7,1,15,M.Timber)
  box(8,7,10,6,1,8,M.Cream)
  beam(9,7,11,12,7,15,M.Blue)
  box(9,7,14,2,1,1,M.Red)
  box(10,7,5,5,4,4,M.Iron)
  box(9,9,5,1,1,3,M.TealLight)
  box(13,11,6,1,5,1,M.Black)
  box(9,7,5,1,1,1,M.Yellow)
  dockSeat(sub(-14,0,19,1),M.RedDark)
}

// Nine steps descend through the aft hatch. The raised sole follows the
// taper of the hull and keeps the central passage clear between the bunks.
function lowerDeck(g) {
  const {box,sub}=g.of(steel)
  for(let z=1;z<=111;z++) {
    const w=Math.min(15,13+Math.floor(z/10))
    box(-w,15,z,w*2+1,1,1,M.Wood)
  }
  box(-6,32,6,13,2,32,M.Air)
  flight(sub(-6,16,6),9)
  rail(sub(-7,34,6,3),0,0,0,32,M.White)
  rail(sub(7,34,6,3),0,0,0,32,M.White)
  rail(g,-7,34,38,15,M.White)
  for(const z of [39,62]) {
    for(const x of [-14,6]) {
      for(const h of [17,24]) {
        box(x,h,z,9,1,18,M.Timber)
        box(x+1,h+1,z,7,1,17,M.Cream)
        box(x+1,h+2,z,7,1,11,x<0?M.Teal:M.RedDark)
        box(x+2,h+2,z+14,5,1,3,M.White)
      }
      for(const u of [x,x+8]) for(const v of [z,z+17]) box(u,16,v,1,16,1,M.Timber)
    }
  }
  for(const x of [-15,8]) {
    box(x,16,84,8,7,23,M.TealDark)
    box(x,23,84,8,1,23,M.Tin)
    for(let z=85;z<106;z+=7) {
      box(x,17,z,8,5,6,M.Teal)
      box(x<0?x+7:x,20,z+2,1,1,2,M.Steel)
    }
  }
  box(-14,23,87,6,1,8,M.Black)
  for(const z of [88,92]) box(-13,24,z,4,1,2,M.Steel)
  box(9,23,93,6,1,8,M.Blue)
  box(14,24,96,1,4,1,M.Tin)
  box(11,27,96,4,1,1,M.Tin)
  box(-16,16,111,33,16,1,M.Teal)
  herring(sub(3,25,110,2),10)
  for(const z of [40,59,81,106]) {
    box(-16,31,z,33,1,1,M.Timber)
    box(-5,31,z+1,11,1,1,M.Cream)
  }
  // The galley bulkhead follows the beam across the low sleeping deck.
  for(const x of [-16,6]) box(x,16,81,11,15,1,M.TealDark)
  for(const x of [-6,6]) box(x,16,81,1,15,1,M.Cream)
  sub(5,16,81,2).door(0,0,0,11,15,'steel',M.Blue)
}

function trawlGear(g) {
  const {box,beam,sub}=g.of(steel)
  // Two linked net drums and timber slats across the stern.
  for(const x of [-17,7]) {
    const drum=sub(x,34,x<0?7:25,1)
    for(const z of [0,6]) drum.box(-2,0,z,5,6,1,M.Iron)
    for(let i=0;i<5;i++) {
      const r=i===0||i===4?4:3
      drum.box(-r,6-r,i+1,2*r+1,2*r+1,1,i%2?M.Pine:M.Teal)
      drum.box(-r+1,5-r,i+1,2*r-1,2*r+3,1,M.Steel)
    }
    drum.box(-1,5,-1,3,3,9,M.Iron)
  }
  // Navigation bunting runs from the mast to the A-frame.
  beam(0,93,87,0,67,16,M.Iron)
  for(let i=0;i<8;i++) {
    const z=24+i*7,h=67+Math.round((z-16)*26/71)
    box(0,h-4,z,1,5,5,i%2?M.Yellow:M.White)
    box(0,h-2,z,1,2,5,i%3?M.Red:M.Blue)
    if(i%2) box(0,h-4,z+2,1,4,1,M.Blue)
  }
  // Open bow rails, anchor flukes, capstan and chains.
  for(const x of [-1,1]) {
    beam(20*x,39,106,9*x,42,134,M.White)
    for(const [a,z] of [[20,106],[14,121],[9,134]]) box(x*a,34,z,1,9,1,M.White)
    const anchor=sub(x*22,26,118,x>0?1:3)
    anchor.box(-5,3,-4,11,1,5,M.Iron)
    anchor.box(-1,-5,0,2,11,2,M.Black)
    for(const s of [-1,1]) {
      anchor.beam(0,-5,0,s*5,-1,0,M.Iron,2)
      anchor.box(s*5,0,0,2,2,1,M.Steel)
    }
    beam(x*4,42,118,x*14,35,131,M.Iron)
  }
  for(const x of [-8,7]) {
    box(x,43,103,1,9,1,M.Black)
    beam(x,52,103,x+4,47,103,M.Iron)
  }
  box(-11,61,92,22,1,3,M.Tin)
  box(-3,62,92,6,4,3,M.Iron)
  box(-10,66,92,20,2,3,M.White)
}

// A trawler on timber keel blocks, stern to the north. The planking
// narrows towards the keel and sweeps upward around the stem.
function trawler(g) {
  const {box,beam,sub,lamp}=g
  for(const z of [8,36,64,92,120]) {
    box(-29,0,z,59,3,5,M.Concrete)
    box(-7,3,z,15,4,5,M.Timber)
    for(const s of [-1,1]) {
      beam(s*26,3,z,s*17,20,z,M.Wood,3)
      beam(s*9,3,z,s*22,12,z,M.Iron,2)
    }
  }
  for(let z=0;z<148;z++) {
    const bow=Math.max(0,z-98), stern=Math.max(0,27-z)
    const w=Math.max(1,26-Math.floor(bow*bow/90)-Math.floor(stern/7))
    const rise=Math.floor(bow*bow/113)
    box(-w,32,z,w*2+1,2,1,M.Plank)
    const low=7+rise
    const base=Math.min(9,w)
    box(-base,low,z,base*2+1,1,1,M.Iron)
    for(let y=low;y<32;y++) {
      const r=base+Math.floor((w-base)*Math.min(1,(y-low)/16))
      const id=y<16?M.RedDark:y<20?M.Red:y<22?M.Cream:M.Blue
      if(z===0 || z===147 || r<3) box(-r,y,z,2*r+1,1,1,id)
      else for(const x of [-r,r-1]) box(x,y,z,2,1,1,id)
    }
    const h=3+Math.floor(rise/4)
    for(const x of [-w,w-1]) {
      box(x,32,z,2,h,1,M.Blue)
      box(x,32+h,z,2,1,1,M.White)
    }
  }
  for(const x of [-26,26]) {
    const v=x>0?sub(x,0,72,1):sub(x,0,44,3)
    lettering(v,'K28',6,24,1,1,M.White)
    for(const z of [27,38,77,91]) {
      box(x,25,z,1,4,4,M.Iron)
      box(x,26,z+1,1,2,2,M.Glass)
    }
    for(const z of [31,83]) {
      const a=x<0?-28:27
      box(a,27,z,2,8,7,M.Rubber)
      box(a,29,z+2,2,4,3,M.Air)
    }
  }
  // Gangway from the east quay to the side deck.
  box(24,34,48,4,6,16,M.Air)
  box(26,32,48,31,2,16,M.Steel)
  rail(g,26,34,48,31)
  rail(g,26,34,63,16)
  for(const x of [38,53]) box(x,0,49,2,32,2,M.Iron)
  flight(sub(43,0,64),17)
  box(-17,34,67,35,25,36,M.White)
  box(-15,34,69,31,25,32,M.Air)
  box(-6,34,67,13,19,2,M.Air)
  const companionway=sub(6,34,67,2)
  companionway.door(0,0,0,13,19,'glass',M.Blue)
  for (const x of [-1,13]) companionway.box(x,0,0,1,19,2,M.Blue)
  companionway.box(-1,19,0,15,1,2,M.Blue)
  for(const x of [-17,16]) {
    box(x,44,74,2,11,26,M.Glass)
    for(const z of [79,86,93]) box(x,44,z,2,11,1,M.Blue)
    box(x,37,67,2,2,36,M.Blue)
  }
  box(-14,44,101,29,11,2,M.Glass)
  for(const x of [-8,0,8]) box(x,44,101,1,11,2,M.Blue)
  box(-19,59,65,39,2,40,M.Blue)
  box(-12,34,95,25,8,5,M.Timber)
  box(-12,42,94,25,1,6,M.Wood)
  for(const x of [-9,-3,3,9]) {
    box(x-2,43,96,5,4,2,M.Black)
    box(x-1,44,96,3,2,1,M.TealLight)
    box(x-1,43,94,1,1,1,M.Tail)
  }
  box(-3,34,83,7,5,7,M.Iron)
  box(-3,39,83,7,2,7,M.RedDark)
  box(-3,41,83,7,6,2,M.Red)
  box(-13,58,80,26,1,2,M.Lamp)
  wheelhouse(sub(0,34,69))
  for(const x of [-12,12]) lifeRing(sub(x,47,67,2))
  for(const x of [-16,13]) {
    box(x,34,106,4,4,4,M.Iron)
    box(x-1,38,107,6,1,2,M.Steel)
  }
  lamp(0,54,84,5)
  // Radar, exhaust stack, aerials and mast stays.
  for(const x of [-11,9]) {
    box(x,61,72,4,14,5,M.TealDark)
    box(x,70,72,4,3,5,M.RedLight)
    box(x-1,75,71,6,2,7,M.Iron)
  }
  box(-1,61,87,3,36,3,M.Iron)
  for(const y of [71,85]) {
    box(-14,y,87,29,2,2,M.White)
    beam(-13,y,87,0,y-7,87,M.Steel)
    beam(13,y,87,0,y-7,87,M.Steel)
  }
  box(-1,97,87,3,2,3,M.Tail)
  for(const x of [-18,18]) {
    box(x,61,98,1,15,1,M.Tin)
    box(x,75,98,1,2,1,x<0?M.Tail:M.Glow)
    beam(x,61,68,0,92,88,M.Rubber)
  }
  // A-frame with a winch over the aft working deck.
  for(const x of [-16,14]) {
    box(x,34,15,3,32,3,M.Orange)
    beam(x,34,35,x,63,15,M.Yellow,2)
  }
  box(-16,65,15,33,3,3,M.Yellow)
  box(0,54,16,1,11,1,M.Black)
  box(-2,51,15,5,3,3,M.Iron)
  box(-13,34,39,27,4,10,M.Steel)
  for(const x of [-11,0,11]) box(x-1,38,39,3,11,10,M.RedDark)
  box(-11,40,40,23,7,8,M.Timber)
  for(const x of [-17,10]) drum(g,x,34,60,M.Blue)
  box(-6,34,115,13,5,10,M.Iron)
  for(const x of [-5,2]) box(x,39,117,4,5,5,M.Tin)
  lowerDeck(g)
  trawlGear(g)
}

// Ribbed shipping containers can be stacked or suspended from the spreader.
function container(g,color,stored=false) {
  const {box,sub}=g.of(steel)
  box(0,0,0,44,20,19,color)
  box(1,1,1,stored?43:42,18,17,M.Air)
  for(const z of [0,18]) {
    for(const h of [0,19]) box(0,h,z,44,1,1,M.Iron)
    for(let x=2;x<44;x+=5) box(x,2,z===0?-1:19,1,16,1,color)
    box(6,11,z===0?-1:19,11,5,1,M.White)
    box(7,12,z===0?-1:19,9,1,1,M.Blue)
    box(7,14,z===0?-1:19,6,1,1,M.Blue)
  }
  for(const x of stored?[0]:[0,43]) {
    for(const z of [2,6,12,16]) {
      box(x,0,z,1,20,1,M.Tin)
      box(x,7,z-1,1,1,3,M.Steel)
    }
  }
  for(const side of [-1,19]) {
    // Container ID and corner castings remain visible on stacked boxes.
    box(24,7,side,15,8,1,M.TealDark)
    const tag=side<0?sub(36,7,side,2):sub(26,7,side)
    lettering(tag,color===M.Red?'52':color===M.Blue?'28':'85',0,0,0,1,M.White)
    for(const x of [0,41]) for(const h of [0,17]) box(x,h,side,3,3,1,M.Steel)
  }
  // Only the containers on the quay can be entered. Keep the suspended
  // load sealed so the entire shell follows the spreader when it falls.
  if(stored) {
    sub(43,1,17,1).door(0,0,0,17,18,'steel',color)
    box(2,1,2,1,17,15,M.Timber)
    for(const z of [1,17]) {
      box(3,3,z,37,1,1,M.Iron)
      box(3,15,z,37,1,1,M.Iron)
    }
  }
}

function cargo(g,color) {
  const {box,beam}=g
  if(color===M.Blue) {
    // Insulated coolers with clamped lids and strap buckles.
    for(const x of [5,17]) for(const z of [2,10]) {
      box(x,1,z,10,6,6,M.White)
      box(x,6,z,10,1,6,M.Blue)
      box(x+9,4,z+2,1,2,2,M.Iron)
      if(x===5) box(x,7,z,10,5,6,M.Cream)
    }
  } else if(color===M.Red) {
    // Coils of wire against a diagonally braced partition.
    reel(g.sub(11,1,9,1),6,M.Yellow)
    beam(4,1,2,4,17,16,M.Plank)
    beam(4,17,2,4,1,16,M.Plank)
  } else {
    for(const x of [4,14,24]) {
      drum(g,x,1,2,M.Orange)
      if(x<24) drum(g,x,1,10,M.Blue)
    }
    for(const z of [3,14]) beam(12,1,z,12,16,z,M.Yellow)
  }
}

// A loading gallery reaches each upper container without a jump. Its short
// fingers end between the steel boxes, above the lower doors' clear height.
function gallery(g) {
  const {box,sub}=g.of(steel)
  flight(sub(1013,0,421,3),10)
  box(1014,19,421,138,1,13,M.Steel)
  rail(g,1014,20,433,138)
  for(const z of [421,432]) {
    box(1014,17,z,138,2,2,M.TealDark)
    for (const x of [1015,1038,1064,1090,1117,1142]) {
      box(x,0,z,2,17,2,M.Steel)
      box(x,0,z,2,6,2,M.Yellow)
      box(x,3,z,2,1,2,M.Black)
    }
  }
  for(const [x,w] of [[1042,9],[1095,6],[1145,7]]) {
    box(x,19,402,w,1,19,M.Steel)
    box(x,19,402,1,1,19,M.Yellow)
    rail(g,x,20,402,w)
  }
  rail(sub(1151,20,403,3),0,0,0,30)
}

function craneDetails(g) {
  const {box,beam,sub}=g.of(steel)
  // A caged service ladder ends at a gap in the south handrail.
  box(13,56,23,9,8,1,M.Air)
  for(const x of [14,21]) box(x,0,24,1,61,1,M.Iron)
  for(let h=3;h<56;h+=3) box(14,h,24,8,1,1,M.Yellow)
  for(let h=20;h<57;h+=9) {
    for(const x of [14,21]) box(x,h,24,1,1,6,M.Steel)
    box(14,h,29,8,1,1,M.Steel)
  }
  box(17,20,29,1,37,1,M.Steel)
  for(const z of [-8,8]) {
    box(17,98,z,22,14,1,M.Black)
    for(let x=19;x<38;x+=5) beam(x,100,z,x-4,109,z,M.Yellow,2)
    for(const x of [-89,-74,-33]) {
      box(x,103,z,6,6,1,M.RedDark)
      box(x+1,104,z,4,4,1,M.Steel)
      box(x+2,105,z,2,2,1,M.Iron)
      box(x+2,99,z,2,4,1,M.Orange)
    }
  }
  for(const x of [-14,-3]) {
    box(x,86,-20,2,5,3,M.Steel)
    box(x,91,-19,1,4,1,M.Iron)
    box(x,94,-19,1,1,1,M.Red)
  }
  box(-11,91,-21,8,4,1,M.TealDark)
  box(-10,92,-21,6,2,1,M.Cream)
  box(-10,93,-21,4,1,1,M.RedDark)
  box(-9,92,-13,4,5,1,M.Black)
  box(-22,84,-24,2,9,7,M.Yellow)
  box(-21,92,-23,6,1,5,M.Yellow)
  for(const x of [-18,18]) {
    const v=sub(x,0,-21,2)
    v.box(-2,10,0,6,12,2,M.Iron)
    v.box(-1,12,2,4,7,1,M.Cream)
    v.box(0,13,2,2,5,1,M.Red)
    v.box(-1,15,2,4,1,1,M.Red)
  }
}

function crane(g) {
  const {box,beam,sub,lamp}=g.of(steel)
  for(const x of [-20,16]) for(const z of [-20,16]) {
    box(x-2,0,z-2,9,7,9,M.Concrete)
    box(x,7,z,5,48,5,M.Orange)
    for(const h of [8,14,20]) box(x,h,z,5,3,5,M.Black)
    beam(x,25,z,x<0?-4:4,53,z<0?-4:4,M.Yellow,3)
  }
  for(const p of [-19,18]) {
    beam(-18,28,p,18,52,p,M.RedDark,2)
    beam(18,28,p,-18,52,p,M.RedDark,2)
    beam(p,28,-18,p,52,18,M.RedDark,2)
    beam(p,28,18,p,52,-18,M.RedDark,2)
  }
  box(-23,53,-23,47,3,47,M.Yellow)
  for(let i=0;i<4;i++) rail(sub(0,0,0,i),-23,56,23,47)
  box(-10,56,-10,21,5,21,M.Iron)
  for(const x of [-9,7]) for(const z of [-9,7]) box(x,60,z,3,70,3,M.Yellow)
  for(const p of [-8,8]) for(let h=61;h<126;h+=16) {
    beam(-8,h,p,8,h+15,p,M.Orange,2)
    beam(p,h,8,p,h+15,-8,M.Orange,2)
    box(-8,h,p,17,1,1,M.Yellow)
    box(p,h,-8,1,1,17,M.Yellow)
  }
  box(-11,129,-11,23,2,23,M.Iron)
  box(-1,131,-1,3,5,3,M.Tail)
  // Cab with wraparound glazing on the north side.
  box(-20,83,-24,24,3,23,M.Yellow)
  box(-16,86,-22,17,17,13,M.Glass)
  box(-15,86,-21,15,16,11,M.Air)
  for(const x of [-16,0]) for(const z of [-22,-10]) box(x,86,z,1,18,1,M.Iron)
  box(-17,103,-23,19,2,15,M.Orange)
  box(-10,86,-18,6,7,5,M.Black)
  box(-14,102,-21,12,1,1,M.Lamp)
  lamp(-7,96,-16,5)
  for(const z of [-7,6]) {
    box(-94,97,z,141,3,2,M.Yellow)
    box(-94,111,z,141,2,2,M.Yellow)
    for(let x=-94;x<45;x+=14) {
      beam(x,99,z,x+7,111,z,M.Orange,2)
      beam(x+7,111,z,x+14,99,z,M.Orange,2)
      box(x,98,-7,2,2,15,M.Yellow)
    }
    beam(-92,112,z,0,130,z,M.Black)
    beam(45,112,z,0,130,z,M.Black)
  }
  box(27,87,-8,18,11,17,M.Stone)
  box(28,92,-8,16,3,17,M.RedDark)
  box(-80,94,-8,17,5,17,M.Iron)
  box(-72,64,0,2,30,2,M.Iron)
  box(-75,61,-2,8,5,6,M.Orange)
  for(const x of [-92,-53]) for(const z of [-8,8]) beam(-72,63,0,x,47,z,M.Iron)
  box(-94,46,-9,44,2,19,M.Yellow)
  container(sub(-94,26,-9),M.Red)
  // Pendant on the north approach. Its button faces the street.
  box(-46,0,-25,6,4,6,M.Stone)
  box(-45,4,-24,4,9,4,M.Iron)
  box(-47,8,-26,8,6,5,M.Yellow)
  box(-44,10,-27,2,2,1,M.Tail)
  box(-47,13,-27,8,1,1,M.Black)
  craneDetails(g)
}

// The dock offices share a timber shell, but have different trades and
// roof equipment. Leave the aisle beside each counter clear.
function dockOffice({box,sub,beam},trade,color) {
  for(const x of [19,46]) box(x,23,39,2,9,2,M.TealDark)
  const left=34-trade.length*3
  const trim=Math.min(17,left-2)
  box(trim,25,41,67-2*trim,11,1,M.Rubber)
  box(trim+1,26,42,65-2*trim,9,1,color)
  lettering(sub(0,0,0),trade,left,27,43,1,M.White)
  for(const x of [1,51]) {
    box(x,2,-3,2,23,2,M.Steel)
    box(x,2,-5,2,2,3,M.Iron)
    for(const y of [5,17,23]) box(x-1,y,-4,4,1,4,M.Iron)
    box(x===1?-1:54,7,7,1,2,25,M.White)
  }
  box(-1,25,-2,56,1,1,M.Tin)
  box(5,9,-1,18,11,1,M.Timber)
  for(let x=6;x<23;x+=4) box(x,10,-2,3,9,1,M.Wood)
  beam(6,10,-3,20,18,-3,M.Timber)
  box(27,8,-2,12,12,2,M.Tin)
  for(let y=10;y<20;y+=2) box(29,y,-3,8,1,1,M.Iron)
  box(42,4,-3,4,12,3,M.TealDark)
  box(43,11,-4,2,2,1,M.Cream)
  // The desk on the left faces the main entrance.
  for(const x of [19,28]) box(x,0,16,2,6,6,M.Timber)
  box(18,6,15,13,1,9,M.Wood)
  if(trade==='OFFICE') {
    // Archive pigeonholes, stamped cargo sheets and a typewriter.
    for(let i=0;i<3;i++) {
      box(19,7+i*4,15,11,1,3,M.Timber)
      for(const x of [19,24,29]) box(x,7+i*4,15,1,4,3,M.Timber)
      for(const x of [20,25]) box(x,8+i*4,15,4,1+i%2,3,M.Cream)
    }
    box(19,19,15,11,1,3,M.Timber)
    box(20,7,19,8,1,5,M.Black)
    box(20,8,19,8,2,1,M.Iron)
    box(21,9,19,6,4,1,M.White)
    for(const x of [21,23,25]) box(x,8,21,1,1,2,M.Tin)
    box(6,26,16,31,5,9,M.TealDark)
    for(const z of [16,24]) for(const y of [27,29]) box(7,y,z,29,1,1,M.Glass)
    box(5,31,15,33,1,11,M.Tin)
  } else if(trade==='RADIO') {
    // Relay rack with individual tuning knobs. A rooftop Yagi sits on
    // the same mast as the vertical aerial, held by two diagonal stays.
    box(19,7,15,11,11,5,M.TealDark)
    for(let i=0;i<3;i++) {
      box(20,8+3*i,20,9,2,1,M.Steel)
      box(21,9+3*i,20,4,1,1,M.Cream)
      for(const x of [26,28]) box(x,8+3*i,21,1,1,1,M.Rubber)
    }
    box(21,7,21,2,5,2,M.Iron)
    box(20,12,21,4,2,2,M.Black)
    box(25,26,15,2,37,2,M.Steel)
    for(const x of [7,44]) beam(x,26,31,25,51,15,M.Iron)
    box(13,56,15,27,1,1,M.Tin)
    for(let x=14;x<40;x+=5) box(x,56,9,1,1,13,M.Tin)
    box(25,62,15,2,5,2,M.Red)
  } else if(trade==='CASH') {
    // Pass-through window, receipt printer and coin trays.
    box(20,7,17,7,4,5,M.TealDark)
    box(21,11,17,5,3,2,M.Black)
    box(22,12,19,3,1,1,M.TealLight)
    box(27,7,19,3,1,4,M.Tin)
    box(28,8,20,1,1,2,M.Yellow)
    box(24,9,38,10,6,1,M.Air)
    box(22,8,37,14,1,6,M.Wood)
    box(26,9,39,5,1,3,M.Steel)
    for(let x=21;x<39;x+=2) {
      const shade=x%4===1?M.White:M.Blue
      box(x,21,39,2,1,6,shade)
      box(x,20,44,2,1,3,shade)
      box(x,18,46,2,2,1,shade)
    }
    for(const x of [14,34]) {
      box(x,26,11,6,8,6,M.Steel)
      box(x-1,34,10,8,1,8,M.Roof)
    }
  } else {
    // First aid supplies and a wall of colour-coded hard hats.
    box(19,7,15,10,11,4,M.White)
    box(23,9,19,2,7,1,M.Red)
    box(20,12,19,8,2,1,M.Red)
    box(19,7,21,9,1,2,M.Tin)
    for(const x of [20,23,26]) {
      box(x,8,21,2,2,2,M.Cream)
      box(x,10,21,1,1,1,M.Teal)
    }
    for(const z of [11,18,25]) {
      box(1,10,z,4,1,5,M.Timber)
      box(1,11,z,4,2,5,z===18?M.White:M.Yellow)
      box(1,13,z+1,3,1,3,z===18?M.White:M.Yellow)
    }
    extraction(sub(28,26,18))
    for(const z of [13,26]) {
      box(52,12,z,3,13,1,M.Iron)
      box(55,14,z-3,1,7,7,M.White)
      box(56,15,z,1,5,1,M.Red)
      box(56,17,z-2,1,1,5,M.Red)
    }
  }
}

function cabin(g,color,trade) {
  const {box,sub}=g.of(steel)
  box(0,0,0,54,24,39,color)
  box(1,0,1,52,24,37,M.Air)
  box(-2,24,-2,58,2,43,M.Roof)
  box(5,0,38,12,19,1,M.Air)
  for (const x of [4,17]) box(x,0,38,1,19,2,M.Cream)
  const style={OFFICE:'wood',RADIO:'steel',CASH:'shop',SAFETY:'glass'}[trade]
  g.door(5,0,38,12,19,style,trade==='SAFETY'?M.White:M.TealDark)
  box(4,19,39,14,2,4,M.Iron)
  box(7,18,40,8,1,1,M.Lamp)
  sash(sub(0,0,38),22,9,0,28,12,M.Cream)
  sash(sub(53,0,38,1),7,9,0,25,11,M.Cream)
  sash(sub(0,0,0,3),7,9,0,25,11,M.Cream)
  for(const x of [1,51]) box(x,0,38,2,24,2,M.White)
  bench(g,6,3,24)
  box(33,0,3,16,17,6,M.Steel)
  for(const x of [34,42]) {
    box(x,1,9,7,15,1,M.TealDark)
    box(x+5,8,10,1,2,1,M.Tin)
  }
  box(31,0,17,15,6,8,M.Wood)
  box(30,6,17,17,1,9,M.Plank)
  box(33,7,19,6,1,4,M.White)
  box(43,7,19,2,3,2,M.Red)
  box(36,0,27,5,4,5,M.Blue)
  box(36,4,31,5,5,1,M.TealDark)
  benchKit(sub(14,9,3))
  dockSeat(sub(47,0,36,2),color)
  lifeRing(sub(46,15,38))
  box(30,7,18,3,3,5,M.Black)
  box(30,10,18,3,1,5,M.Iron)
  box(42,7,22,3,1,2,M.Steel)
  box(43,8,23,1,2,1,M.Tin)
  box(19,11,1,11,9,1,M.Timber)
  for(const x of [20,25]) {
    box(x,12,2,4,7,1,M.Cream)
    for(let i=0;i<3;i++) box(x,13+2*i,2,3,1,1,i?M.Steel:M.Red)
  }
  dockOffice(g,trade,color)
}

export function shipyard(g,world) {
  const {box,sub}=g
  assembly(sub(784,0,15))
  world.building(781,0,13,116,76,142,[27,60])
  auction(sub(995,0,16))
  world.building(992,0,13,144,61,143,[25,45])
  trawler(sub(831,0,269))
  crane(sub(1088,0,314))
  quaySign(sub(1066,0,277,2))
  quaySign(sub(899,0,389,3))
  for(const [x,z] of [[789,271],[885,409],[1112,281],[1000,347]]) {
    dockSeat(sub(x,0,z),M.Orange)
  }
  for(const [x,z,id] of [[809,159,M.Teal],[1080,157,M.Blue],[1026,353,M.RedDark],
    [1073,246,M.TealLight],[793,394,M.Blue]]) trolley(sub(x,0,z),id)
  world.building(992,0,286,148,136,54,[53,97])
  for(const [x,z,id] of [[998,379,M.Blue],[998,402,M.Teal],[1051,402,M.RedDark],
    [1101,379,M.TealDark],[1101,402,M.Blue],[1051,379,M.Red]]) {
    container(sub(x,0,z),id,true)
    if(z===379) cargo(sub(x,0,z),id)
    if(z===402) container(sub(x,20,z),id===M.Blue?M.Red:M.Blue,true)
  }
  gallery(g)
  for(const [x,id,trade] of [[832,M.RedDark,'OFFICE'],[897,M.Teal,'RADIO'],
    [1050,M.Blue,'CASH'],[1126,M.Red,'SAFETY']]) {
    cabin(sub(x,0,569,2),id,trade)
    world.building(x-56,0,523,59,trade==='RADIO'?67:40,52,[24])
  }
  for(const x of [776,897]) {
    box(x,0,252,4,2,178,M.Stone)
    for(let z=260;z<430;z+=26) {
      box(x-1,2,z,6,5,5,M.Iron)
      box(x-2,7,z-1,8,2,7,M.Yellow)
    }
  }
  for(const [x,z] of [[791,154],[874,156],[1002,155],[1107,156],[989,257],[1095,251],
    [785,347],[847,251],[868,414],[1081,359],[1060,543],[789,518]]) {
    pallet(g,x,0,z)
    crate(g,x+1,2,z)
    drum(g,x+13,0,z,M.Orange)
  }
  const cables=[]
  for(const x of [902,983]) {
    let last
    for(const z of [40,151,248,363,436,553]) {
      box(x-1,0,z-1,4,4,4,M.Concrete)
      box(x,4,z,2,40,2,M.TealDarkMetal)
      box(x-3,40,z,8,1,2,M.Steel)
      box(x-2,39,z,6,1,2,M.Lamp)
      const point=[x,43,z]
      if(last) cables.push([last,point,6])
      last=point
    }
  }
  return {cables,landmarks:[
    {x:839,z:82,title:'Dock 5'},
    {x:1064,z:76,title:'Fish Market'},
    {x:831,z:345,title:'Trawler'},
    {x:1088,z:314,title:'Crane'},
  ]}
}
