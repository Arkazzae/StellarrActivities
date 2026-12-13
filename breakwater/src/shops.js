import { M } from './materials.js'

// Local x follows the pavement. The street is at z > 0, the rooms at z < 0.
// The neighbouring lots share party walls but carry their own floors.
const lots = [
  { title: 'FIKA', x: 94, z: 190, width: 56, depth: 71, floors: [30,56,82],
    wall: M.Teal, trim: M.White, joinery: M.TealDark, canvas: M.Red, inside: cafe },
  { title: 'CHLEB', x: 90, z: 134, width: 48, depth: 63, floors: [30,56],
    wall: M.Yellow, trim: M.Cream, joinery: M.Timber, canvas: M.Orange, inside: bakery },
  { title: 'VINYL', x: 95, z: 86, width: 56, depth: 70, floors: [30,56,82],
    wall: M.White, trim: M.Concrete, joinery: M.Blue, canvas: M.TealDark, inside: records },
]

// Hand-painted enamel lettering. One column separates each five-cell glyph.
const alphabet = {
  A: [14,17,17,31,17,17,17], B: [30,17,17,30,17,17,30],
  C: [15,16,16,16,16,16,15], E: [31,16,16,30,16,16,31],
  F: [31,16,16,30,16,16,16], H: [17,17,17,31,17,17,17],
  I: [31,4,4,4,4,4,31], K: [17,18,20,24,20,18,17],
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

function sash({ box }, x, y, width, height, frame, trim, pane=M.Glass) {
  box(x,y,-1,width,height,2,M.Air)
  box(x,y,-1,width,height,1,pane)
  for (const u of [0,width>>1,width-1]) box(x+u,y,-1,1,height,2,frame)
  for (const v of [0,height-5,height-1]) box(x,y+v,-1,width,1,2,frame)
  box(x-1,y-1,0,width+2,1,2,trim)
  box(x-1,y+height,0,width+2,1,2,trim)
}

function flowers({ box }, x, y, z, width) {
  box(x,y,z,width,2,3,M.Brick)
  box(x-1,y+2,z,width+2,1,3,M.RedDark)
  for (let i=0;i<width;i+=2) {
    const h = (i*7+x)%3+1
    box(x+i,y+3,z+1,2,h,2,i%4 ? M.Leaf : M.Moss)
    box(x+i,y+3+h,z+1,1,1,1,i%4 ? M.Yellow : M.RedLight)
  }
}

function balcony({ box, beam }, y, shop) {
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
  flowers({box},x-9,y+6,10,8)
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
  box(door-2,20,1,15,1,1,M.Wood)
  box(door,1,-6,11,1,5,M.Rubber)
  for (const x of [0,w-3]) {
    box(x,2,1,3,26,1,joinery)
    box(x,3,2,3,1,1,trim)
    box(x,26,2,3,2,1,trim)
  }
  // Lettering sits above a scalloped awning hung on two folding arms.
  box(0,21,1,w,9,2,joinery)
  for (const y of [21,29]) box(0,y,3,w,1,1,trim)
  sign(g,Math.floor((w-title.length*6+1)/2),22,3,title,shop.inside===bakery ? M.Glow : M.White)
  for (let x=1;x<door;x++) {
    const cloth = Math.floor((x-1)/4)%2 ? M.White : canvas
    for (let step=0;step<5;step++) box(x,20-step,1+2*step,1,1,3,cloth)
    const drop = x%4===2 || x%4===3 ? 3 : 2
    box(x,17-drop,11,1,drop,1,cloth)
  }
  for (const x of [2,door-1]) beam(x,13,1,x,15,10,joinery)
  blade(g,shop)

  for (const floor of shop.floors) {
    box(0,floor,1,w,1,3,trim)
    box(0,floor+1,1,w,1,2,shop.inside===bakery ? M.Wood : trim)
    if (floor === shop.floors.at(-1)) break
    for (const x of [0,w-3]) {
      box(x,floor+2,1,3,24,1,trim)
      for (let y=floor+3;y<floor+25;y+=5) box(x,y,1,3,1,1,shop.wall)
    }
    const ledge = (shop.inside===cafe && floor===30) || (shop.inside===records && floor===56)
    for (const x of [5,w/2-5,w-16]) {
      if (ledge && x===w/2-5) continue
      const pane = floor===56 && x===5 ? M.Glow : M.Glass
      sash(g,x,floor+6,11,14,joinery,trim,pane)
      if (shop.inside===bakery) {
        for (const dx of [-2,11]) box(x+dx,floor+6,1,2,14,1,M.RedDark)
        box(x-1,floor+21,1,13,1,2,M.White)
      } else if (floor===30 && x!==w/2-5) flowers(g,x+1,floor+3,2,9)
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
  const tile = shop.inside===cafe ? M.RedDark : M.Roof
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
      for (const x of [5,27,48]) flowers(side,x+1,3,2,11)
      for (const x of [2,d-3]) side.box(x,0,1,2,top,1,trim)
    }
  }
  frontage(g,shop)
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

function cafe(g) {
  const { box } = g
  counter(g,28,M.TealDark)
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
  for (const x of [10,20]) stool(g,x,-55,M.TealDark)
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
  for (let row=0;row<3;row++) {
    box(3,2+row*5,-8,18,1,5,M.Timber)
    for (const x of [3,9,15]) bread(g,x,3+row*5,-7,row===2 ? M.Yellow : M.Plank)
  }
  for (const x of [3,19]) box(x,1,-8,1,12,1,M.Wood)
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
  pendant(g,18,30,-46,M.Blue)
}

function apartment(g, shop, floor) {
  const {box} = g
  const rear = 3-shop.depth
  const accent = shop.canvas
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
  } else {
    box(4,2,-35,14,2,20,M.Timber)
    box(4,4,-35,14,2,20,M.White)
    box(4,6,-35,14,2,13,shop.joinery)
    box(4,6,-23,14,1,2,accent)
    for (const x of [5,12]) box(x,6,-19,5,2,3,M.Cream)
    box(4,2,-15,14,8,1,M.Timber)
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
