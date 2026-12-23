import { flowerBox, ivy } from './garden.js'
import { M, steel } from './materials.js'

// Local x follows the pavement. The street is at z > 0, the rooms at z < 0.
// The neighbouring lots share party walls but carry their own floors.
const lots = [
  { title: 'CAFE', x: 94, z: 190, width: 56, depth: 71, floors: [30,56,82],
    wall: M.Teal, trim: M.White, joinery: M.TealDark, canvas: M.Red, inside: cafe },
  { title: 'BREAD', x: 90, z: 134, width: 48, depth: 63, floors: [30,56],
    wall: M.Yellow, trim: M.Cream, joinery: M.Timber, canvas: M.Orange, inside: bakery },
  { title: 'VINYL', x: 95, z: 86, width: 56, depth: 70, floors: [30,56,82],
    wall: M.White, trim: M.Concrete, joinery: M.Blue, canvas: M.TealDark, inside: records },
]

// Hand-painted enamel lettering. One column separates each five-cell glyph.
const alphabet = {
  A: [14,17,17,31,17,17,17], B: [30,17,17,30,17,17,30],
  C: [15,16,16,16,16,16,15], D: [30,17,17,17,17,17,30],
  R: [30,17,17,30,20,18,17], E: [31,16,16,30,16,16,31],
  F: [31,16,16,30,16,16,16],
  I: [31,4,4,4,4,4,31],
  L: [16,16,16,16,16,16,31], N: [17,25,25,21,19,19,17],
  V: [17,17,17,17,10,10,4], Y: [17,17,10,4,4,4,4],
}

function sign({ box }, x, y, z, title, ink) {
  for (const letter of title) {
    alphabet[letter].forEach((bits, row) => {
      for (let i = 0; i < 5; i++) {
        if (bits & (16 >> i)) box(x+i,y+6-row,z,1,1,1,ink)
      }
    })
    x += 6
  }
}

// Projecting street signs can be read from either direction along the row.
function blade({ box, beam }, shop) {
  const x = shop.width-5
  box(x,29,1,1,1,13,M.Iron)
  beam(x,31,1,x,29,8,M.Iron)
  for (const z of [5,11]) box(x,26,z,1,3,1,M.Iron)
  for (const side of [-1,1]) {
    const u = x+side
    if (shop.inside === records) {
      for (let y=-5;y<=5;y++) {
        const r = Math.floor(Math.sqrt(29-y*y))
        box(x,21+y,8-r,1,1,2*r+1,M.Black)
      }
      box(u,19,7,1,5,3,M.Red)
      box(u,20,6,1,3,5,M.Red)
      box(u,21,8,1,1,1,M.White)
      box(u,22,4,1,2,1,M.Tin)
    } else {
      box(x,16,3,1,11,11,shop.joinery)
      if (shop.inside === cafe) {
        box(u,18,5,1,4,6,M.White)
        box(u,19,11,1,2,2,M.White)
        box(u,17,4,1,1,9,M.Glow)
        for (const z of [6,9]) {
          box(u,23,z,1,2,1,M.Glow)
          box(u,25,z-1,1,1,1,M.Glow)
        }
      } else {
        box(u,18,4,1,3,9,M.Plank)
        box(u,21,5,1,2,7,M.Yellow)
        for (let i=0;i<3;i++) box(u,22,6+i*2,1,2,1,M.Cream)
      }
    }
  }
}

// Glazed notice case, framed by folding legs on both sides.
function chalkboard({box,beam},frame,prices) {
  for(const x of [0,8]) {
    box(x,0,4,1,13,1,frame)
    beam(x,0,0,x,12,4,frame)
  }
  box(1,2,4,7,10,1,M.Black)
  box(0,12,4,9,1,1,frame)
  box(1,10,5,7,1,1,M.White)
  for(let i=0;i<3;i++) {
    box(1,4+i*2,5,2+prices[i],1,1,M.Cream)
    box(7,4+i*2,5,1,1,1,M.Yellow)
  }
}

function bicycle(g,paint) {
  const {box,beam}=g.of(steel)
  for(const x of [3,14]) {
    for(let i=-1;i<=1;i+=2) {
      box(x-2,3+i*3,0,5,1,1,M.Rubber)
      box(x+i*3,1,0,1,5,1,M.Rubber)
      for (const j of [-2,2]) box(x+j,3+i*2,0,1,1,1,M.Rubber)
    }
    box(x,1,0,1,5,1,M.Steel)
    box(x-2,3,0,5,1,1,M.Steel)
    box(x,3,1,1,1,1,M.Tin)
  }
  beam(3,3,1,6,8,1,paint)
  beam(6,8,1,8,3,1,paint)
  beam(8,3,1,12,8,1,paint)
  beam(14,3,1,12,9,1,paint)
  box(3,3,1,6,1,1,paint)
  box(6,8,1,7,1,1,paint)
  box(4,9,1,4,1,1,M.Black)
  box(12,10,0,1,1,4,M.Iron)
  box(8,3,2,2,1,1,M.Black)
  box(14,7,0,4,3,2,M.Plank)
  box(14,8,1,4,1,1,M.Timber)
}

function streetDisplay(g,shop) {
  const {box,sub}=g
  // An individual letter slot, push buttons and brass pull beside each door.
  const x=shop.width-8
  box(x,8,1,4,6,2,shop.joinery)
  box(x,12,3,4,1,1,M.Yellow)
  box(x+1,9,3,2,2,1,M.White)
  box(x-2,6,1,1,8,2,M.Yellow)
  if(shop.inside===cafe) {
    chalkboard(sub(20,0,5),M.Timber,[1,3,2])
    // Outdoor breakfast ledge with a newspaper and two short stools.
    for (const x of [4,14]) {
      box(x,0,2,2,8,2,M.Iron)
      stool(sub(0,-1,0),x,8,M.Red)
    }
    box(3,8,2,14,1,3,M.Wood)
    box(7,9,2,5,1,3,M.White)
    box(8,9,3,3,1,1,M.Tin)
    box(13,9,2,2,2,2,M.Cream)
    box(13,10,3,1,1,1,M.Timber)
  } else if(shop.inside===bakery) {
    // A handcart with spoked wheels and upright baguettes in wicker bins.
    for(const x of [5,17]) {
      box(x,0,5,2,4,4,M.Rubber)
      box(x,1,4,2,2,6,M.Rubber)
      box(x,1,6,2,2,2,M.Tin)
    }
    box(7,2,6,10,1,2,M.Iron)
    box(5,4,3,14,1,8,M.Timber)
    for(const z of [4,9]) box(2,4,z,6,1,1,M.Timber)
    for(const x of [6,12]) {
      box(x,5,4,6,4,6,M.Plank)
      box(x,6,4,6,1,6,M.Wood)
      for(let k=0;k<3;k++) {
        const top=12+(x+k)%3
        box(x+k*2,9,5+k,2,top-9,2,k===1?M.Wood:M.Yellow)
        box(x+k*2,top,5+k,1,1,2,M.Cream)
      }
    }
  } else {
    // Bargain vinyl sleeves and a double-sided poster advertising a gig.
    for(const x of [5,14]) {
      box(x,0,3,8,6,6,M.Blue)
      for(let i=0;i<4;i++) box(x+1,6+i%2,3+i,6,6-i,1,sleeves[(i+x)%7])
      box(x+2,3,9,4,2,1,M.White)
      box(x+3,4,9,2,1,1,M.Black)
    }
    chalkboard(sub(23,0,6),M.TealDark,[2,1,3])
  }
}

// The back lane has delivery doors, a rainwater hopper and a line for
// the upstairs laundry. No detail crosses the centre of a service door.
function serviceYard(g,shop) {
  const {box,beam}=g, w=shop.width, x=w/2
  box(x-8,20,1,17,1,8,M.Roof)
  for(const a of [x-7,x+7]) beam(a,15,1,a,19,6,M.Iron)
  for(let i=0;i<16;i+=4) box(x-7+i,21,2,1,1,6,M.Tin)
  box(3,0,1,2,shop.floors.at(-1),2,M.Iron)
  for(const y of shop.floors) {
    box(2,y-2,1,4,2,3,M.Tin)
    box(1,y,1,w-2,1,1,shop.trim)
  }
  const h=shop.inside===records?44:46
  for(const a of [8,w-9]) {
    box(a,h,0,1,1,9,M.Iron)
    beam(a,h-5,1,a,h,7,M.Iron)
  }
  box(8,h,8,w-16,1,1,M.Timber)
  for(let k=0;k<3;k++) {
    const u=10+k*9, cloth=k===0?M.White:k===1?shop.canvas:shop.joinery
    box(u,h-7,8,6,7,1,cloth)
    if(k===1) {
      box(u-1,h-3,8,8,2,1,cloth)
      box(u+2,h-1,8,2,1,1,M.White)
    } else box(u,h-6,9,6,1,1,k?M.Tin:shop.canvas)
    for(const dx of [0,5]) box(u+dx,h-1,9,1,2,1,M.Plank)
  }
  // Drinks crates, flour sacks, or tied cardboard cartons await delivery.
  for(const x of [7,14]) {
    if(shop.inside===bakery) {
      box(x,0,3,6,6,6,M.Cream)
      box(x,3,3,6,1,6,M.RedDark)
      box(x+2,6,5,2,2,2,M.Wood)
    } else if(shop.inside===records) {
      box(x,0,3,7,7,7,M.Plank)
      box(x+3,0,3,1,7,7,M.Timber)
      box(x,4,10,3,2,1,M.White)
    } else {
      box(x,0,3,7,4,6,M.RedDark)
      for(const z of [3,6]) for(const i of [1,4]) bottle(g,x+i,4,z,M.Pine,M.Cream)
    }
  }
}

function sash({ box }, x, y, width, height, frame, trim, pane=M.Glass) {
  box(x,y,-1,width,height,2,M.Air)
  box(x,y,-1,width,height,1,pane)
  for (const u of [0,width>>1,width-1]) box(x+u,y,-1,1,height,2,frame)
  for (const v of [0,height-5,height-1]) box(x,y+v,-1,width,1,2,frame)
  box(x-1,y-1,0,width+2,1,2,trim)
  box(x-1,y+height,0,width+2,1,2,trim)
}

function balcony({ box, beam, sub, door }, y, shop) {
  const x = shop.width/2
  box(x-12,y-1,1,25,2,9,shop.trim)
  for (const dx of [-12,12]) {
    beam(x+dx,y-6,1,x+dx,y-2,7,M.Iron)
    box(x+dx,y+8,1,1,1,9,M.Iron)
    for (let z=1;z<=9;z+=2) box(x+dx,y+1,z,1,7,1,M.Iron)
  }
  for (let dx=-10;dx<=10;dx+=2) box(x+dx,y+1,9,1,7,1,M.Iron)
  box(x-12,y+8,9,25,1,1,M.Iron)
  box(x-5,y+1,-1,11,18,2,M.Air)
  box(x-6,y+19,-1,13,2,3,shop.trim)
  for (const dx of [-7,6]) box(x+dx,y+1,0,2,18,2,shop.trim)
  door(x-5,y+1,0,11,18,'glass',shop.joinery)
  flowerBox(sub(x-9,y+6,10),8,x*29+y)
}

function frontage(g, shop) {
  const { box, beam } = g
  const { width:w, title, trim, joinery, canvas } = shop
  const door = w-21
  box(0,0,0,w,30,1,joinery)
  box(0,0,1,w,2,1,M.Stone)
  // Recessed plate glass bays with narrow brass transoms and timber kickplates.
  sash(g,3,4,door-6,16,joinery,trim)
  for (let x=5;x<door-4;x+=5) box(x,15,0,1,4,1,joinery)
  for (let x=6;x<door-4;x+=7) box(x,1,1,5,2,1,shop.wall)
  box(door,1,-1,11,20,3,M.Air)
  for (const x of [door-2,door+11]) box(x,1,0,2,20,2,trim)
  box(door,0,0,11,1,2,M.Stone)
  box(door-2,20,0,15,1,2,M.Wood)
  box(door,1,-6,11,1,5,M.Rubber)
  g.door(door,1,0,11,19,'shop',joinery)
  for (const x of [0,w-3]) {
    box(x,2,1,3,26,1,joinery)
    box(x,3,2,3,1,1,trim)
    box(x,26,2,3,2,1,trim)
  }
  // Lettering sits above a scalloped awning hung on two folding arms.
  box(0,21,1,w,9,2,joinery)
  for (const y of [21,29]) box(0,y,3,w,1,1,trim)
  // Round toward the right so CAFE clears both balcony struts.
  sign(g,Math.round((w-title.length*6+1)/2),22,3,title,shop.inside===bakery ? M.Glow : M.White)
  for (let x=1;x<door;x++) {
    const cloth = Math.floor((x-1)/4)%2 ? M.White : canvas
    for (let step=0;step<5;step++) box(x,20-step,1+2*step,1,1,3,cloth)
    const drop = x%4===2 || x%4===3 ? 3 : 2
    box(x,17-drop,11,1,drop,1,cloth)
  }
  for (const x of [2,door-1]) beam(x,13,1,x,15,10,joinery)
  blade(g,shop)

  for (const floor of shop.floors) {
    const ledge = (shop.inside===cafe && floor===30) || (shop.inside===records && floor===56)
    box(0,floor,1,w,1,3,trim)
    if (ledge) {
      box(0,floor+1,1,w/2-5,1,2,trim)
      box(w/2+6,floor+1,1,w/2-6,1,2,trim)
    } else box(0,floor+1,1,w,1,2,shop.inside===bakery ? M.Wood : trim)
    if (floor === shop.floors.at(-1)) break
    for (const x of [0,w-3]) {
      box(x,floor+2,1,3,24,1,trim)
      for (let y=floor+3;y<floor+25;y+=5) box(x,y,1,3,1,1,shop.wall)
    }
    for (const x of [5,w/2-5,w-16]) {
      if (ledge && x===w/2-5) continue
      const pane = floor===56 && x===5 ? M.Glow : M.Glass
      sash(g,x,floor+6,11,14,joinery,trim,pane)
      // Short blinds above one window, a tied pair of curtains at another.
      if(x===w/2-5) {
        const drop = floor===56 ? 5 : 3
        for(let i=0;i<drop;i++) box(x+1,floor+18-i,0,9,1,1,i%2?M.Wood:trim)
        box(x+8,floor+15-drop,0,1,3,1,M.Timber)
      } else {
        for(const offset of [1,9]) {
          box(x+offset,floor+7,-2,1,12,1,canvas)
          box(x+(offset===1?2:8),floor+15,-2,1,4,1,canvas)
          box(x+offset,floor+11,-2,1,1,1,M.Cream)
        }
      }
      if (shop.inside===bakery) {
        for (const dx of [-2,11]) box(x+dx,floor+6,1,2,14,1,M.RedDark)
        box(x-1,floor+21,1,13,1,2,M.White)
      } else if (floor===30 && x!==w/2-5) flowerBox(g.sub(x+1,floor+3,2),9,shop.x*37+x)
      if (shop.inside===records) {
        for (const dx of [-1,10]) box(x+dx,floor+20,2,2,2,1,M.Tin)
        box(x-2,floor+22,1,15,1,2,trim)
      }
    }
    if (ledge) balcony(g,floor,shop)
  }
  for (let x=2;x<w-2;x+=4) box(x,shop.floors.at(-1)-2,1,2,2,2,trim)
  box(w-1,0,1,1,shop.floors.at(-1),1,M.Steel)
  for (let y=5;y<shop.floors.at(-1);y+=17) box(w-2,y,1,2,1,2,M.Iron)
}

function roof(g, shop) {
  const { box } = g
  const { width:w,depth:d,wall,trim } = shop
  const top = shop.floors.at(-1)
  if (shop.inside===records) {
    // A flat roof with a stepped parapet and a glazed lightwell.
    for (const z of [0,2-d]) box(0,top,z,w,5,2,trim)
    for (const x of [0,w-2]) box(x,top,1-d,2,5,d,trim)
    for (let i=0;i<4;i++) box(6+i*5,top+5+i*2,-1,w-12-10*i,2,3,wall)
    box(w/2-5,top+9,2,10,2,1,M.Blue)
    box(13,top,-44,16,1,23,M.Glass)
    for (const x of [12,20,29]) box(x,top,-45,1,2,25,M.Steel)
    for (const z of [-45,-20]) box(12,top,z,18,2,1,M.Steel)
    box(38,top+1,-37,10,9,8,M.Steel)
    for (let y=top+2;y<top+9;y+=2) box(38,y,-29,10,1,1,M.Tin)
    return
  }
  // The bakery has a broad low copper roof. The cafe has a much steeper
  // tiled gable, with a round attic window and a ridge over the corner.
  const tile = shop.inside===cafe ? M.RedDarkStone : M.Roof
  for (let x=0;x<w;x++) {
    const rise = Math.min(x,w-1-x)
    const y = top+2+Math.floor(rise*(shop.inside===cafe ? .93 : .58))
    for (const z of [1-d,-1]) box(x,top,z,1,y-top,2,wall)
    box(x,y,-d,1,2,d+4,tile)
    if (!(x%7)) box(x,y+2,-d,1,1,d+4,shop.inside===cafe ? M.Brick : M.Steel)
    box(x,y-1,3,1,3,1,trim)
  }
  box(w/2-5,top+1,-1,11,11,2,trim)
  for (let i=-4;i<=4;i++) {
    const run = Math.floor(Math.sqrt(19-i*i))
    box(w/2-run,top+6+i,-1,run*2+1,1,2,M.Glass)
  }
  box(w/2,top+2,0,1,9,1,M.Iron)
  box(w/2-4,top+6,0,9,1,1,M.Iron)
  const flue = top+(shop.inside===cafe ? 28 : 21)
  box(8,top,-42,7,flue-top,7,M.Brick)
  for (const y of [flue-4,flue]) box(7,y,-43,9,2,9,M.RedDark)
  box(10,flue+2,-40,3,2,3,M.Iron)
}

function stairs({ box, beam }, width, base, floor) {
  const x = width-16, steps = (floor-base)/2
  box(x-1,floor,-16-steps*2,14,1,steps*2,M.Air)
  for (let i=1;i<=steps;i++) {
    const z = -16-i*2, y = base+2*i
    box(x,y-1,z,12,2,2,M.Wood)
    box(x,y,z+1,12,1,1,M.Plank)
    if (i%2 || i===steps) box(x,y+1,z,1,8,1,M.Timber)
  }
  // Stringers connect the stepped treads, including the underside of the
  // flight, so each section can break away when its support is cut.
  for (const a of [x,x+11]) beam(a,base+1,-17,a,floor-1,-16-steps*2,M.Timber)
  beam(x,base+10,-18,x,floor+8,-16-steps*2,M.Timber)
}

function shell(g, shop) {
  const { box, sub } = g
  const { width:w, depth:d, wall, floors, trim, joinery } = shop
  const top = floors.at(-1)
  for (const x of [0,w-2]) box(x,0,1-d,2,top,d,wall)
  for (const z of [1-d,-1]) box(0,0,z,w,top,2,wall)
  for (const y of [0,...floors]) {
    box(0,y,1-d,w,1,d,y===top ? M.Roof : M.Wood)
    if (y!==top) {
      for (let x=2;x<w-2;x+=6) box(x,y,3-d,1,1,d-4,M.Plank)
    }
  }
  const rear = sub(w-1,0,1-d,2)
  for (const y of [0,...floors.slice(0,-1)]) {
    // Narrow service windows at the back sit flush with the plaster.
    for (const x of [7,w-16]) {
      rear.box(x,y+7,-1,9,12,2,M.Air)
      rear.box(x,y+7,-1,9,12,1,M.Glass)
      rear.box(x+4,y+7,-1,1,12,1,joinery)
      rear.box(x,y+15,-1,9,1,1,joinery)
      rear.box(x-1,y+6,0,11,1,2,trim)
    }
    if (y===0) continue
    for (const z of [1-d,-1]) box(0,y,z,w,1,2,trim)
  }
  rear.box(w/2-5,1,-1,11,19,2,M.Air)
  rear.box(w/2-6,20,0,13,2,2,trim)
  rear.door(w/2-5,1,0,11,19,'steel',joinery)
  serviceYard(rear,shop)
  for(const x of [4,w-5]) ivy(rear.sub(x,top-1,1),shop.x*107+x,19+x%9)
  if (shop.inside!==bakery) {
    const left = shop.inside===cafe
    const side = left ? sub(0,0,1-d,3) : sub(w-1,0,0,1)
    for (const y of [0,30,56]) {
      side.box(0,y,0,d,2,2,trim)
      for (const x of [6,26,46]) sash(side,x,y+6,13,14,joinery,trim)
    }
    if (left) {
      side.box(0,22,1,d,8,1,joinery)
      sign(side,24,23,2,shop.title,M.White)
      for (const x of [5,27,48]) flowerBox(side.sub(x+1,3,2),11,x)
      for (const x of [2,d-3]) side.box(x,0,1,2,top,1,trim)
      bicycle(side.sub(23,0,5),M.Red)
      // Station clock over the café corner.
      for(let i=-7;i<=7;i++) {
        const run=Math.floor(Math.sqrt(54-i*i))
        side.box(35-run,53+i,1,2*run+1,1,2,joinery)
        if(run>1 && Math.abs(i)<6) side.box(36-run,53+i,3,2*run-1,1,1,M.Cream)
      }
      side.box(35,50,4,1,4,1,M.Black)
      side.beam(35,53,4,39,56,4,M.Black)
    } else {
      // A wall-length piano keyboard, with short dark keys in groups of two and three.
      side.box(2,21,1,d-4,9,1,M.Blue)
      for(let i=0;i<21;i++) {
        side.box(4+i*3,22,2,2,7,1,M.White)
        if(i%7!==2 && i%7!==6) side.box(5+i*3,25,3,2,4,1,M.Black)
      }
      bicycle(side.sub(32,0,4),M.Teal)
    }
  }
  frontage(g,shop)
  streetDisplay(g,shop)
  roof(g,shop)
  stairs(g,w,0,30)
  // Keep the landing between the two runs open and reverse direction.
  if (floors.length===3) stairs(sub(2*w-35,30,-62,2),w,0,26)
}

function pendant({ box, lamp }, x, ceiling, z, color, range=0) {
  box(x,ceiling-4,z,1,4,1,M.Iron)
  box(x-1,ceiling-5,z-1,3,1,3,color)
  box(x-2,ceiling-6,z-2,5,1,5,color)
  box(x-1,ceiling-7,z-1,3,1,3,M.Lamp)
  if (range) lamp(x,ceiling-9,z,range,0xffcb89)
}

function counter({box}, width, accent) {
  box(4,1,-29,width-2,8,7,accent)
  box(3,9,-30,width,1,9,M.Plank)
  box(4,2,-22,width-2,1,1,M.Timber)
  for (let x=6;x<width;x+=6) box(x,3,-22,1,6,1,M.Wood)
}

function stool({box}, x,z,color) {
  box(x-1,1,z-1,3,1,3,M.Iron)
  box(x,2,z,1,4,1,M.Steel)
  box(x-2,6,z-2,5,1,5,color)
}

function bottle({box},x,y,z,glass,label) {
  box(x,y,z,2,3,2,glass)
  box(x,y+1,z+1,2,1,1,label)
  box(x+1,y+3,z,1,2,1,glass)
  box(x+1,y+4,z,1,1,1,M.Tin)
}

function till({box},x,z,color) {
  box(x,10,z,5,2,4,color)
  box(x+1,11,z+2,3,1,2,M.Steel)
  box(x,12,z,5,2,1,M.Black)
  box(x+1,13,z,3,1,1,M.Glow)
  box(x,10,z+4,2,1,1,M.White)
}

function cafe(g) {
  const { box } = g
  counter(g,28,M.TealDark)
  till(g,3,-30,M.Teal)
  // Ceramic cups under a two-group espresso machine.
  box(18,10,-29,9,1,6,M.Steel)
  box(18,11,-29,9,5,2,M.Iron)
  box(18,13,-28,9,3,5,M.White)
  box(18,16,-29,9,1,6,M.Tin)
  box(24,11,-27,3,4,3,M.White)
  box(25,14,-24,1,1,1,M.Tail)
  for (const x of [19,22]) {
    box(x,13,-25,2,1,2,M.Iron)
    box(x,11,-25,2,2,2,M.Cream)
    box(x,17,-28,2,2,2,M.White)
  }
  for (const x of [7,11,15]) {
    box(x,10,-27,3,5,3,x===11 ? M.Wood : M.Timber)
    box(x,12,-24,3,2,1,M.Cream)
    box(x,15,-27,3,1,3,M.Tin)
    stool(g,x+1,-16,M.Red)
  }
  box(4,6,-6,25,1,3,M.Wood)
  for (const x of [5,26]) box(x,1,-5,2,5,2,M.Timber)
  for (const x of [8,19]) {
    box(x,7,-5,2,2,2,M.White)
    box(x+3,7,-5,3,1,2,M.Plank)
  }
  // Two shelves beside the bar, with flavoured syrups and packets of tea.
  for(const z of [-35,-11]) {
    box(2,7,z,4,1,9,M.Wood)
    box(2,14,z,4,1,9,M.Wood)
    for(let i=0;i<3;i++) {
      bottle(g,3,8,z+3*i,[M.Pine,M.RedDark,M.Teal][i],M.Cream)
      box(2,15,z+3*i,3,4,2,i===1?M.Red:M.Yellow)
      box(5,16,z+3*i,1,2,2,M.White)
    }
  }
  // Pastry stand by the window, striped straws in a small jug.
  box(14,7,-6,4,1,3,M.Tin)
  box(15,8,-5,2,1,2,M.Plank)
  box(15,9,-5,2,1,1,M.Cream)
  box(27,7,-6,2,3,2,M.Glass)
  box(27,10,-6,1,2,1,M.Red)
  box(28,10,-5,1,3,1,M.White)
  // The menu and high table in the back room.
  box(5,9,-68,17,13,1,M.Timber)
  box(6,10,-67,15,11,1,M.Black)
  for (let i=0;i<4;i++) {
    box(7,11+i*2,-66,6+i%3,1,1,M.White)
    box(17,11+i*2,-66,3,1,1,M.Yellow)
  }
  for (const x of [9,20]) box(x,1,-49,2,7,5,M.Iron)
  box(7,8,-51,17,1,9,M.Wood)
  box(11,9,-49,3,1,4,M.White)
  box(17,9,-47,3,2,3,M.TealLight)
  bottle(g,21,9,-50,M.TealDark,M.White)
  box(12,10,-48,2,1,2,M.Orange)
  box(17,10,-46,2,1,1,M.Wood)
  box(20,10,-45,1,1,1,M.TealLight)
  for (const x of [10,20]) stool(g,x,-55,M.TealDark)
  // Tall pastry case. A different cake sits on each glass shelf.
  box(2,1,-57,4,4,12,M.TealDark)
  for(const z of [-57,-46]) box(2,5,z,4,13,1,M.Timber)
  for(const y of [5,11,17]) box(2,y,-56,4,1,10,M.Glass)
  for(const z of [-55,-50]) {
    box(2,6,z,4,3,4,M.Timber)
    box(2,9,z,4,1,4,M.Cream)
    box(4,10,z+1,1,1,1,M.Red)
    box(2,12,z,4,2,4,M.Plank)
    box(2,14,z,4,1,4,M.White)
    box(3,15,z+1,2,1,2,M.Orange)
  }
  pendant(g,15,30,-47,M.TealDark)
}

function bread({box}, x,y,z, crust) {
  box(x,y,z,5,1,3,M.Wood)
  box(x,y+1,z,5,1,3,crust)
  box(x+1,y+2,z,3,1,3,M.Plank)
  box(x+2,y+2,z,1,1,3,M.Cream)
}

function bakery(g) {
  const { box } = g
  counter(g,22,M.RedDark)
  for (const x of [4,23]) box(x,10,-29,1,7,8,M.Timber)
  box(5,10,-22,18,6,1,M.Glass)
  box(4,16,-29,20,1,8,M.Glass)
  for (const x of [5,11,17]) {
    bread(g,x,10,-25,M.Yellow)
    bread(g,x,10,-29,M.Wood)
  }
  // Price tags, a striped pastry carton, and scales behind the display.
  for (const x of [6,12,18]) {
    box(x,11,-21,3,2,1,M.Cream)
    box(x+1,12,-21,1,1,1,M.RedDark)
  }
  box(5,17,-28,7,3,5,M.White)
  box(8,17,-28,1,3,5,M.Red)
  box(7,20,-26,3,1,1,M.Red)
  box(17,17,-28,6,3,5,M.Teal)
  box(18,18,-23,4,2,1,M.White)
  box(19,19,-23,1,1,1,M.Red)
  box(16,20,-28,8,1,5,M.Tin)

  // Brick oven with arched firebox and a bread paddle hanging alongside.
  box(4,1,-60,14,15,8,M.Brick)
  box(6,4,-52,10,7,1,M.Iron)
  box(7,5,-51,8,5,1,M.RedDark)
  box(8,5,-50,6,4,1,M.Glow)
  box(9,5,-49,4,2,1,M.Lamp)
  for (let i=0;i<3;i++) box(5+i,10+i,-51,12-2*i,1,1,M.Stone)
  box(4,4,-51,14,1,4,M.Concrete)
  box(6,16,-60,10,3,7,M.Stone)
  box(8,19,-60,6,11,6,M.Brick)
  box(2,7,-49,1,13,1,M.Timber)
  box(2,3,-51,1,5,5,M.Plank)
  // Dusty flour sacks sit below a board with dough and a rolling pin.
  for(const x of [4,18]) box(x,1,-42,2,7,5,M.Timber)
  box(3,8,-43,18,1,7,M.Plank)
  for(const x of [7,12]) {
    box(x,1,-42,4,5,5,M.Cream)
    box(x,3,-38,4,1,1,M.Teal)
    box(x+1,6,-41,2,1,3,M.White)
    box(x,9,-40,4,1,3,M.Cream)
  }
  box(8,9,-42,7,2,2,M.Wood)
  box(6,10,-42,11,1,1,M.Timber)
  for (let row=0;row<3;row++) {
    box(3,2+row*5,-8,18,1,5,M.Timber)
    for (const x of [3,9,15]) bread(g,x,3+row*5,-7,row===2 ? M.Yellow : M.Plank)
  }
  for (const x of [3,19]) box(x,1,-8,1,12,1,M.Wood)
  // A wall-mounted rack of baking trays and folded aprons on brass hooks.
  for(const x of [34,39,44]) {
    box(x,15,-60,1,1,3,M.Yellow)
    box(x,13,-58,1,2,1,M.White)
    box(x-1,10,-58,3,3,1,M.Cream)
    box(x-2,5,-58,5,5,1,M.White)
    box(x-2,7,-57,5,1,1,M.Red)
  }
  for(const z of [-34,-25]) box(2,2,z,3,18,1,M.Iron)
  for(let y=4;y<20;y+=4) box(2,y,-33,3,1,8,M.Tin)
  pendant(g,14,30,-46,M.Brick)
}

const sleeves = [M.White,M.Orange,M.Red,M.Blue,M.TealLight,M.Cream,M.Yellow]
function records(g) {
  const {box} = g
  counter(g,30,M.Blue)
  // Turntable with a separate stylus and illuminated switch.
  box(20,10,-29,11,1,9,M.Iron)
  box(21,11,-28,7,1,7,M.Black)
  box(20,11,-26,9,1,3,M.Black)
  box(23,11,-29,3,1,9,M.Black)
  box(23,12,-26,3,1,3,M.Yellow)
  box(29,11,-28,1,1,5,M.Tin)
  box(27,12,-24,3,1,1,M.Tin)
  box(29,11,-21,1,1,1,M.Tail)
  box(5,10,-28,11,4,6,M.Steel)
  box(6,11,-22,5,2,1,M.Glow)
  for (const x of [12,14]) box(x,11,-22,1,1,1,M.Black)
  // Over-ear headphones and twin level meters on the receiver.
  for(const x of [7,13]) {
    box(x,14,-27,2,3,3,M.Black)
    box(x,17,-26,2,2,1,M.Steel)
  }
  box(7,19,-26,8,1,1,M.Black)
  for(const x of [7,9]) box(x,11,-21,1,1,1,M.RedDark)
  for(const x of [17,19]) {
    box(x,10,-29,1,3,4,M.White)
    box(x,11,-25,1,1,1,M.Red)
  }

  for (const z of [-8,-47]) {
    box(4,1,z,24,5,5,M.Timber)
    for (const x of [5,13,21]) {
      for (let i=0;i<4;i++) box(x,6,z+i,6,6-i,1,sleeves[(x+i)%7])
      box(x+2,7,z+4,2,2,1,M.Black)
    }
  }
  // Twin woofers and a wall of record covers.
  for (const x of [5,44]) {
    box(x,1,-67,7,16,6,M.Timber)
    box(x,2,-61,7,14,1,M.Black)
    for (const y of [5,12]) {
      box(x+1,y-1,-60,5,3,1,M.Steel)
      box(x+2,y-2,-60,3,5,1,M.Iron)
      box(x+3,y,-59,1,1,1,M.Tin)
    }
  }
  for (let i=0;i<4;i++) {
    const x = 4+12*i
    box(x,20,-67,10,8,1,sleeves[i+2])
    box(x+3,21,-66,4,6,1,M.Black)
    box(x+2,22,-66,6,4,1,M.Black)
    box(x+4,23,-65,2,2,1,M.Glow)
  }
  // Small listening station: a padded seat, cassette deck and cable.
  stool(g,16,-56,M.TealDark)
  box(14,1,-67,8,7,5,M.Blue)
  box(13,8,-67,10,1,6,M.Timber)
  box(14,9,-66,8,5,5,M.Iron)
  box(15,10,-61,4,3,1,M.Black)
  for(const x of [15,18]) box(x,11,-60,1,1,1,M.Cream)
  box(20,10,-61,1,3,1,M.Tin)
  box(22,5,-65,1,11,1,M.Rubber)
  box(20,15,-67,3,1,3,M.Tin)
  pendant(g,18,30,-46,M.Blue)
}

function workbench(g,shop,floor) {
  const {box,beam}=g
  for(const x of [4,17]) box(x,1,-11,2,6,5,M.Timber)
  box(3,7,-12,floor===56?16:17,1,7,M.Wood)
  if(shop.inside===cafe && floor===30) {
    // A tiny artist's easel with a harbour landscape and three paint pots.
    for (const x of [6,13]) beam(x,8,-10,x,19,-8,M.Timber)
    box(4,10,-10,12,9,1,M.Blue)
    box(4,10,-11,12,3,1,M.Teal)
    box(7,12,-11,6,1,1,M.Red)
    for(let i=0;i<4;i++) box(9-i,13+i,-11,1+i,1,1,M.White)
    box(13,16,-11,2,2,1,M.Yellow)
    for(let i=0;i<3;i++) box(17,8,-12+2*i,2,2,2,[M.Yellow,M.Red,M.Blue][i])
  } else if(shop.inside===records && floor===30) {
    box(4,8,-11,15,2,5,M.Black)
    box(5,10,-10,13,1,2,M.White)
    for(let i=0;i<7;i++) {
      box(5+2*i,10,-11,1,1,3,M.White)
      if(i!==2 && i!==6) box(6+2*i,11,-10,1,1,2,M.Tin)
    }
    box(9,10,-7,7,6,1,M.Cream)
    for(let i=0;i<3;i++) box(10+2*i,11+i,-8,1,1,1,M.Black)
  } else if(shop.inside===bakery) {
    // Sewing machine, two thread spools and cloth trailing over the edge.
    box(5,8,-11,9,1,4,M.TealDark)
    box(5,9,-10,3,6,2,M.Teal)
    box(5,14,-10,8,2,2,M.Teal)
    box(11,10,-10,1,4,1,M.Tin)
    box(9,9,-12,5,1,4,M.Red)
    box(9,5,-13,5,5,1,M.Red)
    for(const z of [-11,-8]) box(16,8,z,2,3,2,z===-8?M.Cream:M.Yellow)
  } else {
    // Bedroom mirror and an open travel bag.
    box(4,8,-7,8,9,1,M.Timber)
    box(5,9,-8,6,7,1,M.Glass)
    box(12,8,-12,7,3,5,shop.joinery)
    box(13,11,-11,5,1,3,M.Cream)
    box(12,10,-7,7,5,1,shop.joinery)
    box(15,12,-11,2,1,2,shop.canvas)
    bottle(g,6,8,-11,M.Teal,M.White)
  }
}

// The two upper bedrooms open off the final stair landing. Follow the
// edge of the stair cutout, then jog back to the pier beside the window.
function bedroom({box,sub},trim) {
  box(2,1,-43,23,25,1,M.Cream)
  box(24,1,-42,1,25,24,M.Cream)
  for(const x of [5,11,17]) box(x,17,-43,5,5,1,M.Glass)
  box(25,1,-19,1,20,1,trim)
  box(25,1,-8,1,20,1,trim)
  box(25,20,-18,1,1,10,trim)
  box(25,21,-19,1,5,12,M.Cream)
  box(25,1,-7,1,25,5,M.Cream)
  box(22,1,-3,3,25,1,M.Cream)
  box(22,1,-2,1,25,1,trim)
  sub(25,1,-9,1).door(0,0,0,10,19,'wood',trim)
}

function apartment(g, shop, floor) {
  const {box} = g
  const rear = 3-shop.depth
  const accent = shop.canvas
  workbench(g,shop,floor)
  // A rug with an inset border keeps the landing and the entrances clear.
  box(4,1,-37,18,1,22,shop.joinery)
  box(5,1,-36,16,1,20,M.Cream)
  box(6,1,-35,14,1,18,accent)
  if (floor===30) {
    // Upholstered settee, cushions and a table with stacked magazines.
    box(3,2,-35,6,3,17,shop.joinery)
    box(3,5,-35,2,5,17,shop.joinery)
    for (const z of [-35,-20]) box(5,5,z,4,3,2,shop.joinery)
    for (const z of [-32,-25]) box(5,5,z,2,4,4,M.Cream)
    box(14,2,-32,3,3,10,M.Timber)
    box(12,5,-33,7,1,12,M.Wood)
    box(13,6,-31,4,1,3,M.White)
    box(13,7,-31,3,1,4,M.Blue)
    bottle(g,13,6,-25,M.Pine,M.Cream)
    box(16,6,-25,2,2,2,M.Glass)
    box(16,7,-25,2,1,1,M.Orange)
    box(14,8,-30,2,1,1,M.Yellow)
  } else {
    bedroom(g,shop.joinery)
    box(4,2,-35,14,2,20,M.Timber)
    box(4,4,-35,14,2,20,M.White)
    box(4,6,-35,14,2,13,shop.joinery)
    box(4,6,-23,14,1,2,accent)
    for (const x of [5,12]) box(x,6,-19,5,2,3,M.Cream)
    box(4,2,-15,14,8,1,M.Timber)
    box(6,8,-33,6,2,5,M.Teal)
    box(8,10,-32,2,1,3,M.White)
    box(6,10,-29,6,1,1,M.Red)
  }

  // Cupboards and a small cooktop along the rear wall.
  box(3,1,rear,17,7,5,M.Wood)
  box(3,8,rear,17,1,6,M.White)
  box(4,9,rear+1,7,1,4,M.Black)
  for (const x of [5,13]) {
    box(x,6,rear+5,4,1,1,M.Iron)
    box(x,10,rear+1,3,2,3,M.Tin)
    box(x+1,12,rear+2,1,1,1,M.Black)
  }
  box(13,9,rear+1,3,1,3,M.Tin)
  box(10,9,rear+1,1,4,1,M.Glass)
  box(10,13,rear+1,1,1,1,M.TealDark)
  // Everyday kitchen items on a wall-mounted shelf.
  box(3,16,rear,17,1,4,M.Plank)
  for(let i=0;i<5;i++) {
    const x=4+3*i
    box(x,17,rear+1,2,3,2,i===2?M.RedDark:i%2?M.Grass:M.Cream)
    box(x,20,rear+1,2,1,2,M.Iron)
    box(x,18,rear+3,2,1,1,M.White)
  }
  box(17,9,rear+1,2,3,2,M.Teal)
  box(17,12,rear+1,1,2,1,M.Wood)
  box(18,12,rear+2,1,3,1,M.Tin)
  // A full bookcase along the party wall.
  const x = shop.width-6
  box(x,1,rear,4,16,12,M.Wood)
  for (let y=2;y<16;y+=5) {
    for (let i=1;i<11;i++) box(x-1,y,rear+i,1,3+i%2,1,sleeves[(y+i)%7])
  }
  pendant(g,14,26,-26,accent,floor===30 ? 6 : 0)
}

export function shops(g, world) {
  for (const lot of lots) {
    const local = g.sub(lot.x,0,lot.z,1)
    shell(local,lot)
    lot.inside(local)
    pendant(local,lot.width/2-2,30,-16,lot.joinery,6)
    for (const floor of lot.floors.slice(0,-1)) apartment(local.sub(0,floor,0),lot,floor)
    const rear = lot.x-lot.depth
    world.building(rear,0,lot.z-lot.width+1,lot.depth+14,lot.floors.at(-1)+32,lot.width,lot.floors)
  }
}
