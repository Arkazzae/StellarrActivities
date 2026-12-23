import { pot, ivy } from './garden.js'
import { balconyGarden, guestRoom, housekeeping, marquee, telescope } from './hotel-details.js'
import { M, masonry, steel } from './materials.js'

// The main block faces south. Each level has 27 clear cells and one
// structural deck. The glazed winter garden has its own load path.
const decks = [27, 55, 83, 111]
const suites = [M.Teal, M.RedDark, M.Blue]

function sash(g, x, y, w, h, light = false) {
  const {box}=g.of()
  box(x, y, 0, w, h, 1, M.Glass)
  const trim = M.Timber
  for (const a of [x, x + w - 1]) box(a, y, 0, 1, h, 2, M.Cream)
  box(x + (w >> 1), y, 0, 1, h, 1, trim)
  box(x + 1, y + h - 5, 0, w - 2, 1, 1, trim)
  box(x - 1, y - 1, 0, w + 2, 1, 2, M.White)
  box(x - 1, y + h, 0, w + 2, 1, 2, M.Cream)
  if (light) {
    box(x + 1, y + h - 4, 0, w - 2, 3, 1, M.Glow)
    box(x + (w >> 1), y + h - 4, 0, 1, 3, 1, trim)
  }
}

function balustrade({ box }, x, y, z, width) {
  box(x, y, z, width, 1, 1, M.Iron)
  for (let i = 0; i < width; i += 4) box(x + i, y + 1, z, 1, 6, 1, M.Iron)
  box(x + width - 1, y + 1, z, 1, 6, 1, M.Iron)
  box(x, y + 6, z, width, 1, 1, M.Timber)
}

function balcony(g, x, y, width) {
  const { box, sub } = g.of(masonry)
  box(x, y - 2, 1, width, 2, 10, M.Cream)
  for (const a of [x + 2, x + width - 4]) {
    box(a, y - 4, 1, 2, 2, 5, M.Stone)
    box(a, y - 6, 1, 2, 2, 2, M.Stone)
  }
  balustrade(g, x, y, 10, width)
  for (const a of [x, x + width - 1]) balustrade(sub(a, y, 1, 3), 0, 0, 0, 10)
}

function table({ box }, x, z, w, d, h = 6) {
  for (const a of [x + 1, x + w - 2]) {
    for (const b of [z + 1, z + d - 2]) box(a, 0, b, 1, h, 1, M.Timber)
  }
  box(x, h, z, w, 1, d, M.Wood)
}

function seat(g, x, z, w, color) {
  const {box}=g.of()
  box(x + 1, 0, z + 1, w - 2, 2, 6, M.Timber)
  box(x, 2, z, w, 2, 9, color)
  box(x, 4, z, w, 5, 2, color)
  for (const a of [x, x + w - 2]) box(a, 4, z + 2, 2, 2, 6, color)
  if (w > 12) {
    box(x + 2, 4, z + 2, 4, 4, 2, M.Cream)
    box(x + w - 6, 4, z + 2, 4, 4, 2, M.Yellow)
  }
}

function picture({ box }, x, y, w) {
  box(x, y, -1, w, 10, 1, M.Timber)
  box(x + 1, y + 1, -1, w - 2, 8, 1, M.Cream)
  box(x + 2, y + 2, -1, w - 4, 4, 1, M.TealDark)
  box(x + 2, y + 6, -1, w - 4, 2, 1, M.TealLight)
  box(x + w - 6, y + 6, -1, 2, 2, 1, M.Orange)
  for (let i = 0; i < 4; i++) box(x + 5, y + 4 + i, -1, 4 - i, 1, 1, M.White)
}

function pendant({ box }, x, z, y) {
  box(x, y + 3, z, 1, 27 - (y + 3), 1, M.Iron)
  box(x - 1, y + 2, z - 1, 3, 2, 3, M.Timber)
  box(x - 2, y, z - 2, 5, 2, 5, M.Glow)
  box(x - 1, y, z - 1, 3, 1, 3, M.Lamp)
}

function stairwell(g) {
  const { box, beam } = g
  // Two flights, seven two-cell rises per flight. Both landings have
  // enough headroom for a standing player over the full stair width.
  box(60, 13, 2, 28, 1, 13, M.Wood)
  for (let i = 0; i < 7; i++) {
    for (const [x, y, z] of [[60, 2 * i, 33 - i * 3], [75, 14 + i * 2, 15 + i * 3]]) {
      box(x, y, z, 13, 2, 3, M.Plank)
      box(x, y + 1, z, 13, 1, 3, M.Timber)
      box(x + (x === 60 ? 12 : 0), y, z + 1, 1, 8, 1, M.Iron)
    }
  }
  beam(72, 7, 35, 72, 19, 15, M.Wood)
  beam(75, 19, 15, 75, 32, 35, M.Wood)
  box(72, 19, 15, 4, 1, 1, M.Wood)
  for (const x of [59, 88]) box(x, 0, 1, 1, 27, 35, M.Cream)
  box(72, 14, 14, 4, 5, 1, M.Iron)
  box(74, 21, 1, 1, 4, 1, M.Timber)
  box(72, 20, 1, 5, 2, 1, M.Glow)
}

function suitcase({box},x,y,z,color) {
  box(x,y,z,8,5,4,color)
  for (const k of [1,6]) {
    box(x+k,y,z,1,5,4,M.Timber)
    box(x+k,y+3,z+3,1,1,1,M.Yellow)
  }
  box(x+3,y+5,z+1,2,1,2,M.Black)
}

function luggage({box,beam,sub}) {
  // Brass hotel trolley with rubber wheels and a carpeted luggage tray.
  for(const x of [1,16]) for(const z of [1,7]) {
    box(x,0,z,2,2,1,M.Rubber)
    box(x,1,z,1,1,1,M.Tin)
  }
  box(0,2,0,19,1,9,M.RedDark)
  for(const z of [0,8]) {
    box(0,2,z,19,1,1,M.Yellow)
    for (const x of [0,18]) {
      box(x,3,z,1,10,1,M.Yellow)
      beam(x,12,z,x===0?4:14,16,z,M.Yellow)
    }
    box(4,16,z,11,1,1,M.Yellow)
  }
  box(9,16,0,1,1,9,M.Timber)
  suitcase(sub(1,3,7,1),0,0,0,M.Teal)
  suitcase(sub(6,3,7,1),0,0,0,M.Wood)
  suitcase(sub(10,3,2),0,0,0,M.Blue)
}

function reception(g) {
  const { box, sub, lamp } = g
  box(63, 0, 36, 22, 1, 42, M.RedDark)
  for (const x of [64, 83]) box(x, 0, 36, 1, 1, 42, M.Plank)

  // Key pigeonholes, brass bell, desk terminal and registration ledger.
  box(103, 0, 1, 35, 22, 2, M.Timber)
  for (let i = 0; i < 7; i++) for (let j = 0; j < 3; j++) {
    const x = 105 + i * 4, y = 11 + 3 * j
    box(x, y, 2, 3, 2, 1, M.Rubber)
    if ((3 * i + j) % 4) box(x + 1, y, 2, 1, 2, 1, M.Yellow)
  }
  box(99, 0, 18, 42, 8, 6, M.Timber)
  box(99, 0, 23, 42, 1, 1, M.Yellow)
  for (let x = 101; x < 140; x += 8) box(x, 2, 23, 6, 5, 1, M.Wood)
  box(98, 8, 17, 44, 1, 8, M.Cream)
  box(130, 9, 20, 5, 1, 3, M.Black)
  box(132, 9, 20, 1, 4, 1, M.Iron)
  box(128, 12, 20, 9, 5, 1, M.Black)
  box(129, 13, 20, 7, 3, 1, M.Blue)
  box(107, 9, 20, 3, 1, 3, M.Yellow)
  box(108, 10, 21, 1, 1, 1, M.Tin)
  box(116, 9, 19, 6, 1, 5, M.White)
  box(118,9,19,1,1,5,M.Timber)
  box(121,10,20,1,1,3,M.Blue)
  box(124,9,18,2,2,2,M.Teal)
  for(const x of [124,125]) box(x,11,19,1,x===124?2:1,1,x===124?M.Red:M.Blue)
  // Postcards, brass room tags and a telephone on the clerk's side.
  for(const x of [100,102,104]) {
    box(x,9,22,2,3,1,x===102?M.Teal:M.Blue)
    box(x,9,23,2,1,1,M.Cream)
  }
  box(110,9,18,5,1,3,M.Black)
  box(110,10,18,5,1,1,M.Iron)
  box(112,10,19,2,1,2,M.White)
  luggage(sub(110,0,31))
  seat(g, 118, 5, 9, M.TealDark)
  pendant(g, 111, 20, 20)
  pendant(g, 130, 20, 20)
  lamp(120, 17, 25, 6)

  // Reading room with a split bookcase, a piano and two seating groups.
  box(8, 0, 1, 31, 21, 5, M.Timber)
  const books = [M.RedDark, M.Wood, M.Blue, M.TealDark, M.Cream, M.Teal]
  for (let y = 2; y < 20; y += 6) {
    for (let x = 9; x < 38; x += 2) box(x, y, 5, 2, 4 + x % 3 % 2, 1, books[(x + y + (x >> 2)) % 6])
    box(9, y - 1, 5, 29, 1, 2, M.Plank)
  }
  seat(g, 13, 11, 23, M.Teal)
  seat(sub(48, 0, 13, 3), 0, 0, 18, M.Teal)
  table(g, 19, 24, 16, 8, 4)
  box(22, 5, 26, 5, 1, 4, M.Cream)
  box(31, 5, 26, 2, 2, 2, M.White)
  pendant(g, 26, 24, 19)
  lamp(26, 16, 24, 6)
  box(4, 0, 46, 8, 12, 21, M.Black)
  box(11, 6, 46, 5, 2, 21, M.Black)
  box(12, 8, 47, 4, 1, 19, M.White)
  for (let i = 0; i < 16; i += 2) if (i !== 4 && i !== 12) box(12, 9, 48 + i, 2, 1, 1, M.Black)
  box(11, 11, 53, 1, 5, 8, M.Cream)
  box(12, 11, 57, 1, 5, 1, M.Timber)
  for(const z of [54,58]) for(const y of [12,14]) box(12,y,z,1,1,2,M.Iron)
  for(const z of [46,65]) {
    box(6,12,z,3,1,2,M.Yellow)
    box(7,13,z,1,3,1,M.Cream)
    box(7,16,z,1,1,1,M.Glow)
  }
  for(const z of [54,56,58]) box(12,0,z,3,1,1,M.Yellow)
  box(15,9,56,1,1,1,M.Tail)
  table(g, 19, 52, 5, 9, 4)
  seat(sub(135, 0, 69, 2), 0, 0, 23, M.RedDark)
  table(g, 116, 46, 13, 8, 4)
  // Tea service with a silver pot, two saucers, and folded napkins.
  for(const x of [117,125]) {
    box(x,5,49,3,1,3,M.White)
    box(x+1,6,50,1,1,1,M.Wood)
    box(x,5,47,3,1,1,M.Cream)
  }
  box(121,5,48,3,3,3,M.Tin)
  box(122,8,49,1,1,1,M.Black)
  box(120,7,49,1,1,1,M.Steel)
  box(124,6,49,1,2,1,M.Steel)
  for (const x of [53, 95]) pot(sub(x,0,70),x,true)
  for (const x of [49, 99]) {
    box(x, 0, 45, 4, 27, 4, M.Cream)
    box(x - 1, 21, 44, 6, 2, 6, M.White)
  }

  // Branching chandelier over the centre of the tiled entrance hall.
  box(73, 20, 56, 2, 7, 2, M.Timber)
  box(66, 20, 56, 16, 1, 2, M.Yellow)
  box(73, 20, 49, 2, 1, 16, M.Yellow)
  for (const [x, z] of [[66, 56], [80, 56], [73, 49], [73, 63]]) {
    box(x - 1, 21, z - 1, 4, 3, 4, M.Glow)
    box(x, 21, z, 2, 2, 2, M.Lamp)
  }
  lamp(74, 18, 57, 7)
}

function bed(g, color, east) {
  const { box } = g
  // A double bed with two pillows and a folded coverlet.
  box(11, 0, 4, 21, 3, 22, M.Timber)
  box(11, 3, 4, 21, 3, 22, M.White)
  box(11, 6, 11, 21, 1, 15, color)
  box(11, 6, 21, 21, 1, 2, M.Plank)
  box(10, 0, 3, 23, 10, 2, M.Timber)
  for (const x of [13, 23]) box(x, 6, 6, 7, 1, 4, M.Cream)
  for (const x of [4,34]) {
    if(east && x===4) {
      // Wall-side reading lamp clips to the headboard beside the balcony.
      box(11,10,4,1,3,1,M.Iron)
      box(11,12,4,1,1,4,M.Iron)
      box(10,11,6,3,2,3,M.Glow)
      continue
    }
    box(x, 0, 4, 5, 6, 5, M.Wood)
    box(x+2, 6, 6, 1, 4, 1, M.Iron)
    box(x+1, 10, 5, 3, 3, 3, M.Glow)
  }
  // Wake-up clock, slippers, towels.
  box(34,6,8,4,2,1,M.Black)
  box(35,7,8,2,1,1,M.Glow)
  for(const x of [26,29]) {
    box(x,0,26,2,1,3,M.TealDark)
    box(x,1,26,2,1,1,M.White)
  }
  for(const y of [7,8]) box(13,y,18,8,1,4,y===7?M.Cream:M.White)
}

// The east rooms face the balcony with the head of the bed. Set the bed
// back to leave a passage behind it, including on the floor without a balcony.
function suite(g, color, room) {
  const { box } = g
  const east = room%2 === 1
  guestRoom(g,room,color)
  box(7, 0, 30, 29, 1, 10, color)
  box(9, 0, 31, 25, 1, 8, M.Cream)
  bed(g.sub(0,0,east ? 7 : 0),color,east)
  box(34, 0, 16, 9, 21, 12, M.Timber)
  box(34, 1, 17, 1, 19, 5, M.Wood)
  box(34, 9, 21, 1, 2, 2, M.Yellow)
  table(g, 4, 60, 21, 8)
  box(8, 7, 61, 8, 1, 4, M.Black)
  box(8, 8, 61, 8, 5, 1, M.Blue)
  // A half-written letter and an open laptop, facing the desk chair.
  box(9,9,61,6,3,1,M.TealLight)
  box(9,8,62,6,1,2,M.Steel)
  box(18,7,61,5,1,5,M.White)
  for(const z of [62,64]) box(19,7,z,3,1,1,M.Tin)
  box(23,7,62,1,1,4,M.Black)
  box(5,7,62,2,2,2,M.Cream)
  box(5,8,63,1,1,1,M.Wood)
  box(7,8,62,1,1,1,M.White)
  suitcase(g,34,0,east ? 28 : 12,color)
  box(34,0,23,1,20,4,M.Glass)
  seat(g.sub(19, 0, 59, 2), 0, 0, 9, color)
  pendant(g, 24, 41, 22)
  if (east) picture(g.sub(45,0,0,1), -26, 12, 16)
  else picture(g.sub(0, 0, 0, 2), -29, 13, 16)
}

function upperHall(g, floor) {
  const { box, sub, lamp } = g
  for (const x of [46, 101]) {
    box(x, 0, 1, 1, 27, 78, M.Cream)
    box(x, 0, 33, 1, 19, 12, M.Air)
    box(x, 0, 32, 1, 20, 1, M.Timber)
    box(x, 0, 45, 1, 20, 1, M.Timber)
    box(x, 19, 33, 1, 1, 12, M.Timber)
    box(x, 20, 37, 1, 2, 4, M.Glow)
    const jamb = x===46 ? sub(x,0,33,3) : sub(x,0,44,1)
    jamb.door(0,0,0,12,19,'wood',M.Timber)
  }
  suite(sub(1, 0, 0), suites[floor],floor*2)
  suite(sub(146, 0, 79, 2), suites[(floor + 1) % 3],floor*2+1)
  if (floor===1) housekeeping(sub(92,0,45))
  const number=[[2,6,2,2,7],[7,1,7,4,7],[7,1,7,1,7]][floor]
  for(const x of [59,88]) {
    box(x-3,10,36,7,9,1,M.TealDark)
    for (const [j,line] of number.entries()) for(let i=0;i<3;i++) {
      if(line & (4>>i)) box(x+i-1,16-j,37,1,1,1,M.Glow)
    }
  }
  box(65, 0, 39, 18, 1, 39, M.RedDark)
  for (const x of [66, 81]) box(x, 0, 39, 1, 1, 39, M.Plank)
  for (const x of [49, 94]) pot(sub(x+1,0,73),x+floor*29,true)
  picture(sub(46, 0, 0, 3), 51, 12, 15)
  picture(sub(101, 0, 79, 1), 8, 12, 15)
  pendant(g, 74, 55, 21)
  lamp(74, 17, 47, 7)
}

// Doors line up across each short movement joint. No paving, window
// trim or handrail bridges the joint into the independent winter garden.
function shell(g) {
  const { box, sub } = g.of(masonry)
  const front = sub(0, 0, 79)
  for (const [side, width] of [[front, 148], [sub(147, 0, 0, 2), 148],
    [sub(0, 0, 0, 3), 80], [sub(147, 0, 79, 1), 80]]) {
    const b = side.box
    b(0, 0, 0, width, 112, 1, M.Brick)
    b(0, 0, 0, width, 3, 2, M.Stone)
    for (const x of [0, width - 4]) {
      b(x, 3, 0, 4, 108, 2, M.Cream)
      for (let y = 4; y < 111; y += 6) b(x, y, 0, 4, 2, 2, M.White)
    }
    if (width===80) {
      for(const [x,y,n] of [[27,55,18],[51,83,24],[28,111,12]]) ivy(side.sub(x,y,2),x+y,n)
    }
    if (side!==front) {
      // Copper rain heads and broad clips stand proud of the side returns.
      for(const x of [5,width-7]) {
        b(x,3,2,2,107,2,M.TealDark)
        b(x-1,108,1,4,4,4,M.Teal)
        b(x-1,110,5,4,1,1,M.Tin)
        for(let y=8;y<108;y+=14) b(x-1,y,1,4,1,4,M.Steel)
        b(x,3,3,2,2,4,M.Iron)
      }
    }
    const bays = width === 80 ? [9, 33, 57] : [9, 30, 52, 81, 103, 124]
    for (let floor = 0; floor < 4; floor++) {
      const y = floor * 28
      b(0, y + 25, 0, width, 2, 2, M.Cream)
      b(0, y + 27, 0, width, 1, 2, M.White)
      for (const x of bays) {
        if (side === front && x >= 50 && x < 100) continue
        sash(side, x, y + (floor ? 6 : 4), 15, floor ? 15 : 17, (x + floor) % 3 === 0)
        if (side === front) b(x + 6, y + 21, 0, 3, 3, 3, M.White)
      }
    }
  }

  for (const x of [6, 108]) {
    balcony(front, x, 28, 33)
    balcony(front, x, 84, 33)
    balconyGarden(front,x,28)
    balconyGarden(front,x,84)
    for (const y of [28, 84]) {
      const a = x === 6 ? 14 : 129
      front.box(a, y, 0, 9, 17, 2, M.Air)
      front.box(a - 1, y, 0, 1, 17, 2, M.Timber)
      front.box(a + 9, y, 0, 1, 17, 2, M.Timber)
      front.door(a,y,0,9,17,'glass',M.Timber)
    }
    for (const a of [x, x + 17, x + 32]) {
      front.box(a, 0, 1, 2, 25, 2, M.Cream)
      front.box(a, 0, 1, 2, 4, 3, M.Concrete)
      front.box(a, 22, 1, 2, 3, 3, M.White)
    }
  }
  for (let y = 0; y < 112; y += 28) {
    front.box(64, y, 0, 20, 19, 2, M.Air)
    front.box(64, y + 19, 0, 20, 4, 1, M.Glass)
    front.box(64, y + 19, 0, 20, 1, 1, M.Timber)
    front.box(73, y + 20, 0, 2, 3, 1, M.Timber)
    front.door(64,y,0,20,19,'glass',M.TealDark)
    for (const x of [49, 88]) sash(front, x, y + 5, 11, 17, true)
    for (const x of [62, 84]) front.box(x, y, 0, 2, 24, 2, M.Cream)
  }
  // Light switch at (254, 11..12, 109) in yard coordinates.
  front.box(88, 10, 0, 3, 4, 2, M.Iron)
  front.box(89, 11, 2, 1, 2, 1, M.Leaf)
  for (const y of decks) {
    box(1, y, 1, 146, 1, 78, y === 111 ? M.Stone : M.Wood)
    box(60, y, 2, 28, 1, 34, M.Air)
  }
}

function roof(g) {
  const { box, sub } = g.of(masonry)
  // Paired slate mansards with white dormers, chimneys and copper ridges.
  for (const x of [0, 102]) {
    const wing = sub(x, 112, 0)
    for (let i = 0; i < 10; i++) {
      const y = 2 * i
      for (const side of [i, 45 - i]) wing.box(side, y, i, 1, 3, 80 - i * 2, M.Roof)
      for (const z of [i, 79 - i]) wing.box(i, y, z, 46 - 2 * i, 3, 1, M.Roof)
    }
    wing.box(9, 20, 9, 28, 1, 62, M.TealDark)
    for (const a of [8, 26]) {
      wing.box(a, 1, 72, 12, 13, 7, M.Cream)
      wing.box(a + 1, 2, 78, 10, 10, 1, M.Glass)
      wing.box(a + 5, 2, 78, 1, 10, 1, M.Timber)
      wing.box(a, 7, 78, 12, 1, 1, M.Timber)
      for (let i = 0; i < 5; i++) wing.box(a - 1 + i, 14 + i, 70, 14 - 2 * i, 1, 10, M.TealDark)
    }
    wing.box(20, 20, 29, 7, 16, 8, M.Brick)
    wing.box(19, 33, 28, 9, 2, 10, M.Cream)
    for (const a of [20, 24]) wing.box(a, 36, 31, 3, 2, 4, M.Timber)
    for (const z of [12, 27, 42, 57]) {
      wing.box(9, 21, z, 28, 1, 1, M.Teal)
      wing.box(1, 0, z, 44, 1, 1, M.Tin)
    }
  }
  box(54, 112, 0, 40, 23, 1, M.Brick)
  for (const x of [54, 93]) box(x, 112, 0, 1, 23, 49, M.Brick)
  box(54, 112, 48, 40, 23, 1, M.Brick)
  box(66, 112, 48, 16, 19, 1, M.Air)
  box(52, 135, 0, 44, 2, 51, M.TealDark)
  box(55, 137, 2, 38, 1, 46, M.Teal)
  box(72, 131, 49, 4, 2, 1, M.Glow)
  g.door(66,112,48,16,19,'steel',M.TealDark)
  telescope(sub(86,112,71))
  for (const x of [48, 93]) seat(sub(x, 112, 53), 0, 0, 9, M.TealDark)
  balustrade(g, 45, 112, 79, 58)
  balustrade(g, 45, 112, 0, 58)
}

function hotelSign(g) {
  const {box}=g.of(steel)
  // Backlit gold letters on a dark green enamel panel.
  const letters = [
    ['10001','10001','10001','11111','10001','10001','10001'],
    ['01110','10001','10001','10001','10001','10001','01110'],
    ['11111','00100','00100','00100','00100','00100','00100'],
    ['11111','10000','10000','11110','10000','10000','11111'],
    ['10000','10000','10000','10000','10000','10000','11111'],
  ]
  box(0, 110, 26, 64, 21, 2, M.TealDark)
  for (const y of [110, 130]) box(0, y, 25, 64, 1, 4, M.Cream)
  for (const x of [0, 63]) box(x, 111, 28, 1, 19, 1, M.Plank)
  for (let k = 0; k < letters.length; k++) {
    letters[k].forEach((row, i) => [...row].forEach((value, j) => {
      if (value === '1') box(3 + 12 * k + j * 2, 113 + 2 * (6 - i), 28, 2, 2, 2, M.Glow)
    }))
  }
}

function conservatory(g) {
  const { box, sub, lamp } = g.of(steel)
  for (const x of [4, 55]) for (const z of [3, 23]) {
    box(x, 0, z, 4, 27, 4, M.Brick)
    box(x - 1, 0, z - 1, 6, 4, 6, M.Stone)
    box(x - 1, 4, z - 1, 6, 1, 6, M.Cream)
    box(x - 1, 22, z - 1, 6, 2, 6, M.Cream)
    box(x - 2, 24, z - 2, 8, 2, 8, M.White)
  }
  box(0, 26, 0, 64, 1, 29, M.Timber)
  box(0, 26, 27, 64, 1, 2, M.Yellow)
  for (const x of [15, 44]) box(x, 25, 9, 5, 1, 7, M.Lamp)
  lamp(31, 21, 15, 6)
  for (const y of decks) {
    box(0, y, 0, 64, 1, 29, M.Plank)
    box(0, y - 2, 0, 64, 2, 29, M.Cream)
    box(0, y, 28, 64, 1, 1, M.White)
    if (y === 111) break
    const level = sub(0, y + 1, 0)
    const b = level.box
    for (const x of [0, 62]) {
      b(x, 0, 0, 2, 25, 28, M.Brick)
      b(x, 4, 4, 2, 17, 18, M.Glass)
      for (const z of [9, 15]) b(x, 4, z, 2, 17, 1, M.Timber)
      b(x, 16, 4, 2, 1, 18, M.Timber)
    }
    b(0, 0, 27, 64, 24, 1, M.TealDark)
    for (const x of [3, 23, 43]) {
      b(x, 2, 27, 18, 19, 1, M.Glass)
      b(x, 16, 27, 18, 1, 1, M.Timber)
      for (const a of [x + 5, x + 11]) b(a, 2, 27, 1, 19, 1, M.Timber)
      b(x, 21, 27, 18, 2, 1, M.Glow)
      b(x, 22, 27, 3, 1, 1, M.TealDark)
      b(x + 15, 22, 27, 3, 1, 1, M.TealDark)
      b(x + 8, 21, 27, 2, 3, 2, M.Cream)
    }
    for (const x of [0, 20, 40, 60]) {
      b(x, 0, 27, 4, 24, 2, M.Brick)
      b(x + 1, 0, 29, 2, 22, 1, M.Cream)
      b(x, 22, 29, 4, 2, 1, M.White)
    }
    if (y === 55) {
      seat(level.sub(13, 0, 24, 2), 0, 0, 10, M.RedDark)
      seat(level.sub(60, 0, 24, 2), 0, 0, 14, M.RedDark)
      table(level, 21, 10, 21, 11, 4)
      b(24, 5, 12, 15, 1, 7, M.Pine)
      b(34, 6, 15, 2, 1, 2, M.White)
      b(30, 6, 13, 2, 1, 2, M.Orange)
      for(const x of [21,40]) b(x,5,10,1,1,11,M.Plank)
      for(const x of [22,40]) for(const z of [10,20]) b(x,5,z,1,1,1,M.Black)
    } else {
      for (const x of [10, 42]) {
        table(level, x, 11, 12, 10)
        b(x, 6, 11, 12, 1, 10, M.White)
        b(x + 5, 7, 14, 2, 4, 2, M.Teal)
        b(x + 4, 11, 13, 4, 2, 4, M.Red)
        for(const dx of [1,8]) {
          b(x+dx,7,12,3,1,3,M.Tin)
          b(x+dx+1,8,13,1,1,1,dx===1?M.Orange:M.Yellow)
          b(x+dx,7,17,2,2,2,M.Glass)
          b(x+dx,8,17,2,1,1,M.RedDark)
          b(x+dx,7,15,3,1,1,M.Steel)
        }
        seat(level, x + 1, 1, 9, M.Teal)
      }
    }
    for (const x of [5, 58]) pot(level.sub(x,0,6),x+y)
    pendant(level, 31, 14, 20)
    level.lamp(31, 17, 13, 6)
  }
  hotelSign(g)
  marquee(g)
}

export function hotel(g, world) {
  const main = g.sub(165, 0, 28)
  shell(main)
  reception(main)
  for (const y of decks) {
    stairwell(main.sub(0, y - 27, 0))
    if (y !== 111) upperHall(main.sub(0, y + 1, 0), (y - 27) / 28)
  }
  roof(main)
  conservatory(g.sub(207, 0, 111))
  world.building?.(165, 0, 28, 148, 150, 80, decks)
  world.building?.(207, 0, 111, 64, 131, 30, decks)
}
