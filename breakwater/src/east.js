import { plantTrees } from './trees.js'
import { flowerBox, flowers, ivy, pot, shrub, tuft } from './garden.js'
import { M, masonry, steel } from './materials.js'
import { crate, drum, pallet } from './harbour.js'

// Local +Z points into the street. Storeys are 3.5 m high and all details,
// including lettering, plant equipment and the film frame, are editable cells.
const letters = {
  V: [17,17,17,17,17,10,4], O: [14,17,17,17,17,17,14], L: [16,16,16,16,16,16,31],
  T: [31,4,4,4,4,4,4], K: [17,18,20,24,20,18,17], I: [31,4,4,4,4,4,31],
  N: [17,25,25,21,19,19,17], H: [17,17,17,31,17,17,17], A: [14,17,17,31,17,17,17],
  C: [15,16,16,16,16,16,15], M: [17,27,21,21,17,17,17], E: [31,16,16,30,16,16,31],
  R: [30,17,17,30,20,18,17], 1: [4,12,4,4,4,4,14], 2: [14,17,1,2,4,8,31],
}
function sign({ box }, x, y, z, word, size, color, height = size) {
  for (const letter of word) {
    letters[letter].forEach((bits, row) => {
      for (let i = 0; i < 5; i++) if (bits & (16 >> i))
        box(x + i * size, y + (6 - row) * height, z, size, height, 1, color)
    })
    x += 6 * size
  }
}

function railing(g, x, y, z, length, color = M.Yellow) {
  const {box}=g.of(steel)
  for (const h of [3, 7]) box(x, y + h, z, length, 1, 1, color)
  for (let i = 0; i < length; i += 8) box(x + i, y, z, 1, 8, 1, M.Iron)
  box(x + length - 1, y, z, 1, 8, 1, M.Iron)
}

// Two flights sharing a landing, 26 wide and 33 deep. Both doorways face +Z.
function stairs(g, treads, trim) {
  const { box, beam } = g.of()
  box(0, 27, 0, 26, 1, 33, M.Air)
  box(0, 12, 0, 26, 2, 12, treads)
  for (const x of [0, 24]) box(x, 0, 1, 2, 12, 2, trim)
  for (let i = 0; i < 7; i++) {
    box(0, i * 2, 30 - i * 3, 13, 2, 3, treads)
    box(13, 14 + i * 2, 12 + i * 3, 13, 2, 3, treads)
  }
  for (const x of [0, 12]) {
    beam(x, 0, 30, x, 12, 11, trim)
    beam(x + 13, 12, 11, x + 13, 26, 32, trim)
  }
  for (const z of [13, 22, 31]) {
    box(12, 12 - (z - 13) / 3 * 2, z, 1, 8, 1, trim)
    box(13, 14 + (z - 13) / 3 * 2, z, 1, 8, 1, trim)
  }
  beam(12, 19, 13, 12, 7, 31, trim)
  beam(13, 21, 13, 13, 33, 31, trim)
  railing(g.sub(0, 28, 0, 3), 0, 0, 0, 33, trim)
  railing(g.sub(25, 28, 0, 3), 0, 0, 0, 33, trim)
  railing(g, 0, 28, 0, 26, trim)
}

function disc({ box }, x, y, z, radius, depth, id) {
  for (let j = -radius; j <= radius; j++) {
    const w = Math.round(Math.sqrt(radius ** 2 - j ** 2))
    box(x - w, y + j, z, w * 2 + 1, 1, depth, id)
  }
}

function drumWall(g, radius, y, h, color, hollow = false) {
  const {box}=g.of(steel)
  for (let z = -radius; z <= radius; z++) {
    const w = Math.round(Math.sqrt(radius ** 2 - z ** 2))
    if (hollow && Math.abs(z) < radius - 2) {
      const r = Math.round(Math.sqrt((radius - 2) ** 2 - z ** 2))
      box(-w, y, z, w - r + 1, h, 1, color)
      box(r, y, z, w - r + 1, h, 1, color)
    } else box(-w, y, z, w * 2 + 1, h, 1, color)
  }
}

// Retired generating station. Bands of pale refractory brick mark the flue.
function flue(g) {
  const { box } = g
  for (let i = 0; i < 5; i++) {
    const r = 10 - i, y = 31 * i
    drumWall(g, r, y, 31, M.Brick, true)
    drumWall(g, r + 1, y, 2, M.Iron, true)
    if (i > 2) drumWall(g, r, y + 9, 9, M.Cream, true)
    for (const x of [-2, 2]) box(x, y, r + 1, 1, 31, 1, M.Steel)
    for (let h = 2; h < 31; h += 3) box(-2, y + h, r + 1, 5, 1, 1, M.Tin)
  }
  drumWall(g, 8, 154, 3, M.RedDark, true)
  drumWall(g, 9, 157, 1, M.Iron, true)
  for (const x of [-8, 8]) box(x, 158, 0, 1, 2, 1, M.Tail)
}

function plantWall(g, side) {
  const {box, door}=g.of(masonry)
  box(0, 0, -1, 132, 76, 2, M.Brick)
  box(0, 0, 0, 132, 5, 2, M.Stone)
  for (const h of [6, 66, 73]) box(0, h, 0, 132, 2, 2, h === 73 ? M.Timber : M.Cream)
  for (let i = 0; i < 6; i++) {
    const x = 22 * i
    box(x, 0, -2, 3, 75, 5, M.Brick)
    for (const y of [5, 66]) box(x, y, 1, 4, 3, 2, M.Concrete)
    for (let k = 0; k < 4; k++) box(x + 5 + k * 5, 70, 1, 2, 3, 1, M.RedDark)
    if (side === 0 && (i === 2 || i === 3)) continue
    const base = side === 1 && i === 2 ? 28 : 10
    if (base > 10) {
      box(x + 4, 0, -1, 16, 24, 3, M.Air)
      for (const a of [x + 3, x + 20]) box(a, 0, 0, 1, 24, 2, M.TealDark)
      box(x + 3, 24, 1, 18, 2, 3, M.TealDark)
      box(x + 7, 23, 2, 10, 1, 1, M.Lamp)
      door(x + 4, 0, 0, 16, 24, 'steel', M.Teal)
    }
    // Segmental arches with a recessed steel sash and a raised keystone.
    box(x + 4, base - 1, 0, 17, 1, 3, M.Concrete)
    for (let u = -7; u <= 7; u++) {
      const top = 56 + Math.round(Math.sqrt(49 - u * u))
      const a = x + 12 + u
      box(a, base, -1, 1, top - base, 2, M.Air)
      box(a, base, -1, 1, top - base, 1, u % 5 === 0 ? M.TealDark : M.Glass)
      box(a, top, 0, 1, 2, 2, Math.abs(u) <= 1 ? M.Cream : M.RedDark)
    }
    for (let h = base; h < 57; h += 9) box(x + 5, h, -1, 15, 1, 2, M.TealDark)
    box(x + 5, 55, -1, 15, 2, 2, M.TealDark)
  }
  box(129, 0, -2, 3, 75, 5, M.Brick)
  if (side !== 0) return
  box(48, 0, -2, 36, 31, 5, M.Air)
  for (const x of [46, 84]) {
    box(x, 0, 1, 2, 34, 3, M.Steel)
    box(x, 1, 4, 2, 10, 1, M.Yellow)
    for (let h = 1; h < 11; h += 4) box(x, h, 4, 2, 2, 1, M.Black)
  }
  // Narrow fixed sidelights leave a truck-width loading bay.
  for (const x of [48, 80]) {
    box(x, 0, 0, 4, 31, 2, M.Teal)
    box(x, 12, 0, 4, 7, 2, M.Glass)
    for (const u of [0, 3]) box(x + u, 0, 2, 1, 31, 1, M.TealDark)
    for (const y of [1, 11, 19, 29]) box(x, y, 2, 4, 1, 1, M.TealDark)
  }
  door(52, 0, 0, 28, 31, 'gate', M.TealDark)
  box(43, 31, 1, 46, 2, 8, M.TealDark)
  box(53, 30, 5, 26, 1, 1, M.Lamp)
  box(39, 36, 1, 54, 20, 3, M.Iron)
  for (const y of [36, 55]) box(39, y, 4, 54, 1, 1, M.Yellow)
  sign({ box }, 43, 39, 4, 'VOLT', 2, M.Glow)
  for (let i = 0; i < 5; i++) {
    box(65 - i, 63 - i, 1, 6, 1, 2, M.Yellow)
    box(65 - i, 59 - i, 1, 5, 1, 2, M.Yellow)
  }
}

// Bearing housings, split casings, heat exchangers and intake headers.
function generator(g, color) {
  const { box, beam } = g.of(steel)
  box(-12, 0, 0, 25, 3, 40, M.Concrete)
  box(-11, 3, 0, 23, 2, 39, M.Iron)
  disc(g, 0, 13, 0, 3, 40, M.Tin)
  for (const z of [1, 33]) {
    box(-5, 5, z, 11, 7, 5, color)
    disc(g, 0, 13, z, 5, 5, color)
    disc(g, 0, 13, z + 5, 4, 1, M.Iron)
    disc(g, 0, 13, z + 6, 2, 1, M.Tin)
  }
  disc(g, 0, 13, 8, 10, 22, color)
  disc(g, 0, 13, 9, 8, 20, M.Air)
  for (const z of [8, 16, 27]) {
    disc(g, 0, 13, z, 11, 2, M.Steel)
    disc(g, 0, 13, z, 9, 2, color)
  }
  disc(g, 0, 13, 30, 7, 1, M.TealDark)
  disc(g, 0, 13, 31, 5, 1, M.Steel)
  box(-11, 12, 8, 23, 2, 22, M.TealDark)
  for (const x of [-11, 11]) for (let z = 9; z < 29; z += 4) box(x, 14, z, 1, 1, 1, M.Tin)
  box(-3, 20, 11, 7, 5, 5, color)
  box(-2, 25, 12, 5, 6, 3, M.RedDark)
  box(-2, 30, 12, 5, 3, 12, M.RedLight)
  box(-2, 22, 21, 5, 8, 3, M.RedDark)
  for (const x of [-14, 12]) {
    box(x, 0, 3, 3, 9, 3, M.Steel)
    box(x, 8, 3, 3, 3, 29, M.Yellow)
    beam(x, 8, 31, x, 0, 35, M.Steel, 3)
    for (const z of [7, 19, 28]) box(x - 1, 7, z, 5, 5, 1, M.Iron)
  }
  // Cross members under the split casing leave a service void inside the base.
  for (const z of [2, 15, 28]) box(-10, 1, z, 21, 3, 10, M.Air)
  // A pair of pressure dials and their capillary lines above the bearing.
  for (const x of [-5, 5]) {
    box(x, 15, 35, 1, 8, 1, M.Steel)
    box(x, 15, 31, 1, 1, 5, M.Steel)
    disc(g, x, 23, 35, 3, 1, M.Iron)
    disc(g, x, 23, 36, 2, 1, M.Cream)
    beam(x, 23, 36, x + Math.sign(x), 24, 36, M.RedDark)
  }
}

function panel(g, width) {
  const {box}=g.of(steel)
  box(0, 0, 0, width, 16, 3, M.TealDark)
  box(0, 0, 3, width, 8, 3, M.Teal)
  box(0, 8, 3, width, 1, 4, M.Tin)
  box(1, 1, 1, width - 2, 6, 4, M.Air)
  for (let i = 1; i + 3 < width; i += 5) {
    box(i, 11, 3, 4, 3, 1, M.Cream)
    box(i + 1, 11, 3, 1, 2, 1, M.Black)
    box(i + 2, 12, 3, 1, 1, 1, M.Red)
    box(i, 9, 5, 1, 1, 1, M.Tail)
    box(i + 2, 9, 5, 1, 1, 1, M.Rubber)
    box(i, 1, 6, 4, 6, 1, M.TealLight)
  }
}

// Insulated return and supply pipes turn down over the masonry piers.
// The street-facing wheels sit at chest height, below the overhead lines.
function pipeBank(g, start, end, y) {
  const { box, beam } = g.of(steel)
  for (const side of [0, 1]) {
    const x = side ? end : start, h = y + side * 5
    const color = side ? M.RedDark : M.Teal
    box(start, h, 4, end - start + 2, 2, 2, color)
    box(x, 1, 4, 2, h, 2, color)
    for (const v of [3, 8, 16, 23]) box(x - 1, v, 3, 4, 1, 4, M.Tin)
    for (const u of [start + 4, end - 4]) box(u, h - 1, 3, 1, 4, 4, M.Steel)
    box(x, 12, 4, 2, 2, 4, M.Iron)
    for (const d of [-3, 3]) {
      box(x + d, 10, 8, 1, 5, 1, M.RedLight)
      box(x - 2, 12 + d, 8, 5, 1, 1, M.RedLight)
      for (const k of [-2, 2]) beam(x + k, 12 + d, 8, x + k * 1.5, 12 + d * 2 / 3, 8, M.RedLight)
    }
    box(x - 3, 12, 8, 7, 1, 1, M.Red)
    box(x, 9, 8, 1, 7, 1, M.Red)
    box(x, 12, 9, 1, 1, 1, M.Yellow)
  }
  for (let x = start; x <= end; x += 22) {
    box(x, y - 2, 0, 2, 1, 7, M.Iron)
    box(x, y - 1, 6, 2, 9, 1, M.Steel)
    beam(x, y - 6, 1, x, y - 2, 5, M.Iron)
  }
}

function stationDetails(g) {
  const { box, sub, beam } = g
  pipeBank(sub(131, 0, 131, 1), 23, 111, 32)
  pipeBank(sub(131, 0, 0, 2), 45, 89, 29)
  pipeBank(sub(0, 0, 0, 3), 23, 89, 25)
  // Twin vent hoods on the ridge, with angled steel baffles.
  for (const z of [29, 86]) {
    for (const x of [62, 69]) box(x, 93, z, 1, 1, 17, M.Iron)
    for (const x of [62, 69]) for (const h of [94, 97, 100]) {
      box(x, h, z, 1, 2, 17, M.Steel)
      box(x, h + 2, z, 1, 1, 17, M.Black)
    }
    for (const u of [z, z + 16]) box(62, 94, u, 8, 8, 1, M.TealDark)
    box(60, 102, z - 1, 12, 1, 19, M.Roof)
  }
  // Lightning conductors, and the sweep of the high-voltage bus bars.
  for (const x of [12, 119]) {
    box(x, 79, 120, 1, 24, 1, M.Tin)
    beam(x, 96, 120, x, 79, 108, M.Iron)
  }
  for (const x of [23, 111]) {
    box(x, 15, 134, 1, 40, 1, M.Iron)
    box(x - 3, 10, 134, 7, 9, 3, M.Steel)
    box(x - 2, 12, 137, 5, 5, 1, M.TealDark)
    box(x - 1, 14, 138, 3, 2, 1, M.Cream)
    box(x, 14, 138, 1, 1, 1, M.Red)
    for (const y of [28, 40, 52]) {
      box(x - 4, y, 132, 9, 1, 5, M.Iron)
      for (const d of [-3, 0, 3]) {
        box(x + d, y + 1, 136, 1, 4, 1, M.Cream)
        box(x + d - 1, y + 3, 136, 3, 1, 1, M.White)
      }
    }
  }
  // Numbered bay plaques on the traveling crane.
  for (const x of [53, 92]) {
    box(x - 5, 40, 88, 11, 12, 1, M.Rubber)
    sign(g, x - 2, 42, 89, x === 53 ? '1' : '2', 1, M.Yellow)
    for (const u of [x - 4, x + 4]) box(u, 49, 88, 1, 2, 2, M.Tin)
  }
  // Cable bundles step down with the rear gallery. The small ceramic
  // insulators mark each connection to the porcelain switchgear.
  for (const y of [0, 28, 56]) {
    for (const h of [17, 19]) box(41, y + h, 4, 30, 1, 1, M.Black)
    for (let x = 44; x < 69; x += 6) {
      box(x, y + 15, 4, 1, 5, 1, M.Steel)
      box(x - 1, y + 16, 4, 3, 1, 2, M.White)
    }
    for (const x of [11, 18, 25]) box(x + 1, y + 1, 124, 4, 15, 3, M.Air)
  }
}

// Shift log, angled task lamp, telephone and a stack of colour-coded files.
function office({ box, beam }) {
  for (const x of [0, 20]) for (const z of [0, 7]) box(x, 0, z, 2, 6, 2, M.TealDark)
  box(-1, 6, 0, 24, 1, 10, M.Wood)
  box(1, 0, 1, 7, 6, 8, M.Teal)
  for (const y of [0, 2, 4]) {
    box(1, y, 9, 7, 2, 1, M.TealLight)
    box(3, y + 1, 10, 3, 1, 1, M.Tin)
  }
  for (let x = 0; x < 5; x++) {
    box(x, 7, 1, 1, 3 + x % 2, 3, [M.RedDark, M.Blue, M.Teal][x % 3])
    box(x, 8, 3, 1, 1, 1, M.Cream)
  }
  box(7, 7, 3, 9, 1, 6, M.Cream)
  box(11, 7, 3, 1, 1, 6, M.Timber)
  for (const y of [4, 6]) box(8, 7, y, 2, 1, 1, M.Steel)
  box(18, 7, 5, 4, 2, 4, M.Black)
  box(19, 9, 7, 2, 1, 2, M.Tin)
  box(17, 9, 5, 6, 1, 2, M.Rubber)
  box(5, 7, 1, 3, 1, 3, M.Iron)
  beam(6, 8, 2, 9, 14, 2, M.Steel)
  box(8, 14, 1, 5, 2, 4, M.TealDark)
  box(9, 13, 2, 4, 1, 2, M.Glow)
  box(10, 0, 13, 5, 1, 5, M.Steel)
  box(12, 1, 15, 1, 3, 1, M.Iron)
  box(9, 4, 12, 7, 1, 7, M.Timber)
  box(9, 5, 18, 7, 6, 1, M.Wood)
}

function warning({ box }) {
  box(0, 10, -1, 18, 1, 2, M.Iron)
  box(0, 10, 0, 11, 11, 1, M.Iron)
  box(1, 11, 1, 9, 9, 1, M.Yellow)
  for (let i = 0; i < 4; i++) {
    box(6 - i, 18 - i, 1, 2, 1, 1, M.Black)
    box(6 - i, 15 - i, 1, 2, 1, 1, M.Black)
  }
  box(3, 15, 1, 5, 1, 1, M.Black)
  box(13, 3, 0, 5, 10, 1, M.Iron)
  box(14, 3, 1, 3, 8, 3, M.Red)
  box(14, 6, 4, 3, 3, 1, M.White)
  box(15, 11, 2, 1, 2, 1, M.Tin)
  box(14, 13, 2, 4, 1, 1, M.RedDark)
  box(17, 5, 2, 1, 8, 1, M.Black)
}

function luggage(g, color) {
  const {box}=g.of()
  box(0, 0, 0, 8, 5, 3, color)
  for (const x of [1, 6]) {
    box(x, 0, 0, 1, 5, 3, M.Timber)
    box(x, 3, 3, 1, 1, 1, M.Yellow)
  }
  box(2, 5, 1, 4, 1, 1, M.Black)
  box(4, 3, 3, 1, 2, 1, M.White)
}

function powerPlant(g) {
  const { box, sub, beam, lamp } = g.of(steel)
  plantWall(sub(0, 0, 131), 0)
  plantWall(sub(131, 0, 131, 1), 1)
  plantWall(sub(131, 0, 0, 2), 2)
  plantWall(sub(0, 0, 0, 3), 3)
  for (let x = -2; x < 134; x += 4) {
    const h = Math.floor(Math.min(x + 2, 130 - x) / 4)
    if (h) for (const z of [0, 130]) box(x, 76, z, 4, h, 2, M.Brick)
    // Standing seams overlap each neighbouring pitch by one cell.
    box(x, 76 + h, -3, 4, 1, 138, M.Roof)
    box(x < 66 ? x + 3 : x, 77 + h, -3, 1, 1, 138, M.Roof)
    for (const z of [-3, 134]) box(x, 77 + h, z, 4, 1, 1, M.Roof)
    if (h > 5 && h < 14) {
      for (let z = 5; z < 130; z += 22) box(x, 76 + h, z, 4, 1, 14, M.Glass)
    }
  }
  for (let z = 1; z < 132; z += 22) {
    box(2, 73, z, 128, 2, 2, M.TealDark)
    for (const x of [3, 127]) beam(x, 74, z, 65, 90, z, M.Iron, 2)
    for (const x of [32, 97]) {
      box(x, 74, z, 2, 9, 2, M.Iron)
      box(x - 5, 72, z, 12, 1, 2, M.Lamp)
    }
  }
  // An open nave between the circulation galleries.
  for (const y of [27, 55]) {
    box(2, y, 2, 128, 1, 27, M.Steel)
    box(2, y, 29, 30, 1, 100, M.Steel)
    box(112, y, 29, 18, 1, 100, M.Steel)
    railing(g, 31, y + 1, 28, 82)
    for (const x of [31, 112]) railing(sub(x, y + 1, 29, 3), 0, 0, 0, 100)
    for (const z of [28, 54, 80, 106, 127]) {
      if (z !== 28) box(2, y - 2, z, 30, 2, 2, M.TealDark)
      box(112, y - 2, z, 18, 2, 2, M.TealDark)
    }
  }
  for (const x of [29, 112]) for (const z of [27, 54, 80, 106, 127]) {
    box(x, 0, z, 2, 74, 2, M.TealDark)
    box(x - 1, 0, z - 1, 4, 5, 4, M.Concrete)
  }
  for (const y of [0, 28]) stairs(sub(4, y, 4), M.Iron, M.Yellow)
  flue(sub(87, 0, 15))
  generator(sub(53, 0, 45), M.Teal)
  generator(sub(92, 0, 45), M.TealLight)
  // Suspended bridge crane with a winch, cab, doubled cable and hook.
  for (const x of [29, 112]) box(x, 46, 3, 3, 2, 123, M.Iron)
  for (const z of [78, 86]) {
    box(28, 48, z, 88, 5, 2, M.Orange)
    box(28, 52, z, 88, 1, 3, M.Yellow)
    for (let x = 34; x < 108; x += 8) beam(x, 48, z + 2, x + 4, 52, z + 2, M.Black)
  }
  box(64, 46, 77, 12, 4, 13, M.Iron)
  for (const x of [68, 71]) box(x, 25, 83, 1, 21, 1, M.Rubber)
  box(67, 23, 82, 6, 4, 3, M.Orange)
  box(69, 19, 83, 1, 4, 1, M.Steel)
  box(69, 18, 83, 4, 1, 1, M.Steel)
  box(72, 19, 83, 1, 2, 1, M.Steel)
  box(99, 36, 78, 10, 12, 10, M.Yellow)
  box(99, 41, 78, 10, 5, 10, M.Glass)
  box(100, 37, 79, 8, 10, 8, M.Air)
  for (const x of [99, 108]) for (const z of [78, 87]) box(x, 41, z, 1, 5, 1, M.Iron)

  for (const y of [0, 28, 56]) {
    panel(sub(42, y, 5), 27)
    for (const x of [11, 18, 25]) {
      box(x, y, 123, 6, 17, 5, M.Steel)
      box(x, y + 1, 122, 5, 15, 1, M.TealDark)
      for (const h of [3, 5, 13, 15]) box(x + 1, y + h, 122, 3, 1, 1, M.Black)
      box(x + 4, y + 8, 121, 1, 2, 1, M.Tin)
    }
  }
  for (const y of [28, 56]) {
    panel(sub(7, y, 79, 1), 26)
    for (const z of [42, 78, 111]) drum(g, 121, y, z, z === 78 ? M.Red : M.Blue)
  }
  for (const z of [56, 76, 96]) {
    pallet(g, 6, 0, z)
    crate(g, 7, 2, z + 1)
    drum(g, 20, 0, z, M.Orange)
  }
  panel(sub(43, 0, 99), 17)
  box(53, 10, 103, 3, 4, 1, M.Iron)
  box(54, 11, 104, 1, 2, 1, M.Leaf)
  office(sub(104, 0, 124, 2))
  office(sub(6, 28, 93))
  office(sub(6, 56, 93))
  for (const x of [24, 90]) warning(sub(x, 0, 132))
  for (const z of [25, 64]) warning(sub(132, 0, z, 1))
  stationDetails(g)
  lamp(49, 30, 102, 8, 0xffc079)
  lamp(94, 34, 43, 8, 0xa2e1ff)
}

// An original still for the repertory cinema. The screen has a dark border,
// polar sun, overlapping fjords, two sails and a reflection on the inlet.
function film(g) {
  const { box, beam } = g
  box(-2, -2, 0, 80, 42, 2, M.Black)
  box(0, 0, 2, 76, 38, 1, M.Cream)
  box(0, 0, 2, 76, 12, 1, M.Teal)
  disc(g, 50, 25, 2, 9, 1, M.Glow)
  for (let x = 0; x < 76; x++) {
    const far = Math.round(Math.max(19 - Math.abs(x - 30) * .8, 15 - Math.abs(x - 59), 4))
    const near = Math.max(19 - x, x - 53, Math.round(8 - Math.abs(x - 18) * .4))
    box(x, 12, 2, 1, far, 1, M.Blue)
    if (near > 0) box(x, 10, 2, 1, near, 1, M.TealDark)
  }
  for (let y = 0; y < 11; y += 2) box(46 + y % 3, y, 2, 7 + y % 4, 1, 1, M.Glow)
  box(27, 5, 2, 13, 2, 1, M.RedDark)
  box(33, 7, 2, 1, 14, 1, M.Iron)
  for (let i = 0; i < 6; i++) {
    box(32 - i, 8, 2, 1, 12 - i * 2, 1, M.White)
    box(34 + i, 8, 2, 1, 11 - i * 2, 1, M.Yellow)
  }
  for (const x of [7, 17]) {
    beam(x, 33, 2, x + 3, 31, 2, M.Black)
    beam(x + 3, 31, 2, x + 6, 33, 2, M.Black)
  }
}

function projection(g) {
  const { box, sub } = g.of(steel)
  for (const x of [42, 77]) box(x, 28, 66, 1, 26, 28, M.TealDark)
  box(43, 28, 66, 34, 26, 1, M.Iron)
  box(49, 37, 66, 22, 7, 1, M.Air)
  box(43, 28, 93, 34, 26, 1, M.TealDark)
  box(64, 28, 93, 11, 19, 1, M.Air)
  g.door(64, 28, 93, 11, 19, 'steel', M.Blue)
  box(65, 48, 94, 9, 1, 1, M.Glow)
  box(55, 28, 70, 9, 8, 10, M.Steel)
  box(54, 36, 69, 11, 1, 12, M.Tin)
  box(56, 37, 70, 7, 6, 10, M.Iron)
  box(58, 39, 67, 3, 3, 3, M.Rubber)
  box(58, 39, 66, 3, 3, 1, M.Lamp)
  for (const z of [70, 80]) {
    const reel = sub(58, 46, z, 1)
    disc(reel, 0, 0, 0, 4, 3, M.Black)
    for (const end of [-1, 3]) {
      disc(reel, 0, 0, end, 4, 1, M.Tin)
      for (const x of [-2, 2]) for (const y of [-2, 2]) reel.box(x, y, end, 1, 1, 1, M.Iron)
      reel.box(-1, -1, end, 3, 3, 1, M.Steel)
    }
  }
  box(59, 39, 80, 1, 2, 1, M.Leaf)
  for (const h of [33, 40, 47]) {
    box(43, h, 68, 5, 1, 23, M.Wood)
    for (let z = 71; z < 90; z += 6) {
      for (let i = 0; i < 3; i++) drumWall(sub(45, h + 1 + i, z), 2, 0, 1, i === 1 ? M.Iron : M.Steel)
    }
  }
}

function seats({ box }, x, y, z, count) {
  for (let i = 0; i < count; i++) {
    const a = x + 6 * i
    box(a, y, z + 4, 5, 8, 1, M.RedDark)
    box(a, y + 4, z + 3, 5, 4, 1, M.Red)
    box(a, y + 3, z, 5, 1, 4, M.Red)
    for (const u of [a - 1, a + 5]) {
      box(u, y, z + 1, 1, 5, 1, M.Iron)
      box(u, y + 5, z, 1, 1, 5, M.Timber)
    }
  }
}

function auditorium(g) {
  const { box, sub, lamp } = g
  box(2, 0, 2, 116, 3, 13, M.Timber)
  for (let i = 0; i < 10; i++) {
    const z = i % 2 === 0 ? 2 : 5
    for (const x of [i * 2 + 2, 116 - i * 2]) box(x, 3, z, 2, 49, 5, z === 2 ? M.RedDark : M.Red)
  }
  box(2, 50, 8, 116, 4, 2, M.RedDark)
  film(sub(22, 10, 3))
  for (const x of [3, 105]) {
    box(x, 3, 10, 12, 23, 4, M.Black)
    for (const y of [8, 19]) {
      disc(g, x + 5, y, 14, 4, 1, M.Iron)
      disc(g, x + 5, y, 15, 2, 1, M.Rubber)
    }
  }
  for (let i = 0; i < 6; i++) {
    const z = 20 + i * 8
    for (const x of [13, 70]) {
      if (i > 0) {
        box(x - 2, i * 2 - 1, z, 41, 1, 8, M.RedDark)
        for (const a of [x - 2, x + 38]) box(a, 0, z, 1, i * 2, 8, M.RedDark)
        box(x - 2, 2 * i - 2, z, 41, 1, 1, M.RedDark)
        if (i === 5) box(x - 2, 0, z + 7, 41, i * 2, 1, M.RedDark)
      }
      seats(g, x, i * 2, z + 1, 6)
    }
  }
  for (const x of [13, 70]) seats(g, x, 28, 60, 6)
  railing(g, 2, 28, 56, 116, M.Timber)
  box(2, 0, 75, 116, 27, 1, M.RedDark)
  for (const x of [33, 70]) {
    box(x, 0, 75, 17, 20, 1, M.Air)
    g.door(x, 0, 75, 17, 20, 'wood', M.RedDark)
    for (const a of [x - 1, x + 17]) box(a, 0, 76, 1, 20, 1, M.Timber)
    box(x - 1, 20, 76, 19, 1, 1, M.Timber)
    box(x + 5, 21, 76, 7, 2, 1, M.Glow)
  }
  for (const x of [2, 116]) for (let z = 16; z < 73; z += 14) {
    box(x, 0, z, 2, 54, 3, M.RedDark)
    for (const y of [15, 38]) box(x, y, z + 1, 2, 8, 1, M.Glow)
  }
  for (const z of [20, 34, 48, 62]) {
    box(4, 52, z, 112, 2, 3, M.RedDark)
    for (const x of [5, 97]) box(x, 51, z + 1, 18, 1, 1, M.Glow)
  }
  projection(g)
  lamp(60, 26, 14, 8, 0xffc089)
}

function concession({ box }) {
  // Glass popcorn cabinet, striped tubs, drinks and a cash register.
  box(89, 0, 95, 27, 8, 6, M.Red)
  box(89, 8, 95, 27, 1, 7, M.White)
  box(89, 2, 101, 27, 1, 1, M.Yellow)
  box(90, 9, 95, 8, 10, 6, M.Glass)
  box(91, 10, 96, 6, 8, 4, M.Air)
  box(91, 10, 96, 6, 3, 4, M.Yellow)
  box(92, 13, 97, 3, 1, 3, M.Cream)
  for (const x of [90, 97]) for (const z of [95, 100]) box(x, 9, z, 1, 10, 1, M.Red)
  box(89, 19, 95, 10, 2, 6, M.RedDark)
  box(91, 18, 99, 6, 1, 2, M.Glow)
  for (let x = 100; x <= 107; x += 3) {
    box(x, 9, 98, 2, 3, 2, M.Red)
    box(x, 9, 99, 1, 3, 1, M.White)
    box(x, 12, 98, 2, 1, 2, M.Yellow)
  }
  box(110, 9, 97, 5, 3, 4, M.Iron)
  box(110, 11, 100, 4, 2, 1, M.TealLight)
  box(89, 0, 76, 27, 7, 5, M.TealDark)
  for (let i = 0; i < 3; i++) {
    const y = 7 + i * 5
    box(89, y, 76, 27, 1, 5, M.Plank)
    for (let x = 90; x < 114; x += 3) {
      box(x, y + 1, 78, 2, 2, 2, [M.Red, M.Blue, M.Orange][i])
      box(x, y + 3, 78, 1, 1, 1, M.Tin)
    }
  }
  box(89, 21, 76, 27, 4, 1, M.Iron)
  for (const x of [90, 99, 108]) box(x, 22, 77, 7, 2, 1, M.Glow)
}

function poster(g, x, z, color) {
  const { box } = g
  box(x, 3, z, 14, 16, 1, M.Rubber)
  box(x + 1, 4, z + 1, 12, 14, 1, color)
  disc(g, x + 8, 13, z + 1, 4, 1, M.Yellow)
  for (let i = 0; i < 10; i++) box(x + 2 + i, 7, z + 1, 1, 9 - Math.abs(i - 3), 1, M.TealDark)
  box(x + 2, 5, z + 1, 10, 1, 1, M.White)
  box(x + 3, 19, z, 8, 1, 2, M.Lamp)
}

function marquee(g) {
  const { box } = g.of(masonry)
  box(0, 0, 126, 120, 54, 2, M.Cream)
  for (const x of [0, 101]) {
    for (let i = 0; i < 3; i++) {
      box(x + i * 3, 0, 128, 13, 55 + i * 2, 3, M.White)
      box(x + i * 3, 34, 131, 13, 3, 1, M.Red)
    }
    poster(g, x + 2, 131, x === 0 ? M.TealLight : M.RedLight)
  }
  box(19, 0, 126, 82, 21, 2, M.Glass)
  for (const x of [31, 72]) {
    box(x, 0, 126, 17, 20, 2, M.Air)
    g.door(x, 0, 127, 17, 20, 'shop', M.TealDark)
  }
  for (const x of [19, 29, 48, 70, 89, 99]) box(x, 0, 126, 2, 22, 3, M.TealDark)
  for (const x of [19, 89]) box(x, 7, 128, 12, 1, 1, M.Tin)
  box(19, 31, 126, 82, 17, 2, M.Glass)
  for (let x = 19; x < 101; x += 5) box(x, 31, 127, 1, 17, 2, M.TealDark)
  for (const y of [30, 43, 48, 52]) box(18, y, 127, 84, 1, 3, M.RedDark)
  // The ticket kiosk splits the two doors beneath the curved marquee.
  box(52, 0, 124, 16, 9, 11, M.Red)
  box(51, 8, 123, 18, 1, 13, M.White)
  box(52, 9, 124, 16, 12, 11, M.Glass)
  box(53, 9, 125, 14, 12, 9, M.Air)
  box(57, 9, 134, 6, 5, 1, M.Air)
  for (const x of [52, 67]) box(x, 9, 134, 1, 12, 1, M.RedDark)
  for (const y of [2, 6]) box(52, y, 135, 16, 1, 1, M.Yellow)
  for (let t = 0; t < 16; t++) {
    const i = t < 10 ? 0 : [1, 2, 3, 5, 7, 10][t - 10]
    for (const y of [21, 27]) box(7 + i, y, 128 + t, 106 - 2 * i, 1, 1, M.RedDark)
    if (t === 15) box(7 + i, 22, 128 + t, 106 - 2 * i, 5, 1, M.Glow)
    else for (const x of [7 + i, 109 - i]) box(x, 22, 128 + t, 4, 5, 1, M.Glow)
    if (t % 4 === 1) for (let x = 11 + i; x < 109 - i; x += 5) box(x, 20, 128 + t, 2, 1, 1, M.Lamp)
  }
  for (let x = 19; x < 102; x += 4) box(x, 24, 144, 2, 1, 1, M.Red)
  // A double-sided blade, readable on the approach along either street.
  box(50, 28, 125, 20, 57, 10, M.Red)
  box(51, 29, 126, 18, 55, 8, M.Air)
  for (const x of [50, 68]) {
    box(x, 28, 135, 2, 55, 1, M.Yellow)
    box(x, 28, 125, 2, 59, 2, M.White)
  }
  // The face has broad neon strokes, the returns have narrow bulbs.
  const sides = [g.sub(50, 0, 126, 3), g.sub(69, 0, 133, 1)]
  for (const [row, letter] of [...'CINEMA'].entries()) {
    const y = 76 - row * 9
    sign(g, 55, y, 135, letter, 2, M.Lamp, 1)
    for (const side of sides) sign(side, 1, y, 1, letter, 1, M.Glow)
  }
  for (let t = 0; t < 3; t++) box(50 + t * 3, 86 + t * 2, 126, 20 - 6 * t, 2, 9, M.RedDark)
  box(50, 85, 125, 20, 1, 10, M.Yellow)
}

function tickets({ box, beam }) {
  // Cash tray, ticket rolls, lip of the hatch and a two-lane velvet queue.
  box(56, 9, 134, 8, 1, 3, M.Timber)
  box(58, 10, 133, 4, 1, 2, M.Tin)
  box(61, 10, 135, 2, 1, 1, M.Cream)
  for (const x of [54, 63]) {
    box(x, 9, 129, 3, 3, 3, M.Iron)
    box(x, 12, 130, 3, 2, 1, M.Cream)
    box(x + 1, 12, 130, 1, 1, 1, M.Red)
  }
  for (const x of [52, 67]) {
    for (const z of [137, 151]) {
      box(x - 1, 0, z - 1, 3, 1, 3, M.Iron)
      box(x, 1, z, 1, 7, 1, M.Yellow)
      box(x - 1, 8, z - 1, 3, 2, 3, M.Yellow)
      beam(x, 7, z, x, 5, 144, M.RedDark)
    }
  }
}

function clockFace(g, color) {
  const { box, beam } = g
  disc(g, 0, 0, 0, 9, 1, color)
  disc(g, 0, 0, 1, 8, 1, M.Cream)
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6
    box(Math.round(Math.sin(a) * 7), Math.round(Math.cos(a) * 7), 1, 1, 1, 1, M.Iron)
  }
  beam(0, 0, 2, 4, 4, 2, M.Black)
  beam(0, 0, 2, -3, 1, 2, M.Black)
  box(0, 0, 3, 1, 1, 1, M.Red)
}

// Each side has its own strip of four frames. The sailboat crosses the
// inlet as the viewer walks along the wall. Sprocket holes frame each still.
function filmStrip({ box }, sunrise) {
  box(0, 0, 0, 75, 15, 1, M.Rubber)
  for (const y of [1, 13]) for (let x = 1; x < 75; x += 3) box(x, y, 0, 1, 1, 1, M.Cream)
  for (let i = 0; i < 4; i++) {
    const a = i * 18 + 2, x = a + 1 + i * 3
    box(a, 3, 0, 16, 9, 1, sunrise ? M.Orange : M.Blue)
    box(a, 3, 0, 16, 2, 1, M.TealDark)
    box(a + 11, 6 + (sunrise ? i : 3 - i), 0, 3, 3, 1, M.Yellow)
    box(x, 4, 0, 6, 1, 1, M.RedDark)
    for (let j = 0; j < 4; j++) box(x + j + 1, 5, 0, 1, 1 + j, 1, M.White)
  }
}

function cinemaDetails(g) {
  const { box, sub, beam } = g
  filmStrip(sub(-2, 29, 3, 3), true)
  filmStrip(sub(121, 29, 77, 1), false)
  // Recessed fire exit from the stalls, beneath a striped rain hood.
  box(-2, 0, 47, 4, 20, 11, M.Air)
  sub(0, 0, 47, 3).door(0, 0, 0, 11, 20, 'steel', M.Red)
  for (const z of [46, 58]) {
    box(-3, 0, z, 4, 20, 1, M.TealDark)
    box(-4, 0, z, 1, 6, 1, M.RedDark)
    box(-4, 6, z, 1, 1, 1, M.Tin)
  }
  box(-8, 20, 44, 9, 2, 17, M.TealDark)
  box(-8, 21, 44, 1, 1, 17, M.Yellow)
  box(1, 21, 47, 1, 5, 11, M.Teal)
  box(2, 23, 49, 1, 1, 7, M.White)
  for (const y of [21, 25]) beam(2, 23, 48, 2, y, 50, M.White)
  // Large perforated film spool and loose tail above the marquee.
  for (const [x, r] of [[30, 11], [88, 8]]) {
    box(x - 1, 55, 119, 3, 7, 2, M.Iron)
    disc(g, x, 58 + r, 119, r, 2, M.RedDark)
    disc(g, x, 58 + r, 121, r - 1, 1, M.Yellow)
    for (let i = 0; i < 5; i++) {
      const a = i * Math.PI * .4
      const u = Math.round(Math.sin(a) * (r - 5)), v = Math.round(Math.cos(a) * (r - 5))
      disc(g, x + u, 58 + r + v, 119, r > 8 ? 2 : 1, 3, M.Air)
    }
    box(x - 1, 57 + r, 121, 3, 3, 1, M.Black)
    beam(x + r, 58 + r, 119, x + r + 8, 55, 119, M.Iron)
  }
  const rear = sub(119, 0, -1, 2)
  rear.box(21, 23, 0, 78, 20, 1, M.TealDark)
  sign(rear, 25, 26, 1, 'CINEMA', 2, M.Cream)
  for (const x of [9, 98]) {
    rear.box(x, 5, 0, 13, 16, 2, M.Iron)
    for (let h = 6; h < 21; h += 2) rear.box(x + 1, h, 2, 11, 1, 1, M.Steel)
    rear.box(x + 5, 20, 0, 3, 38, 2, M.Tin)
    rear.box(x + 5, 56, -4, 3, 2, 6, M.Tin)
  }
  // Stage footlights and velvet tiebacks. Spare drinks in the cup holders.
  for (let x = 20; x < 100; x += 10) {
    box(x, 3, 11, 5, 2, 3, M.Iron)
    box(x + 1, 4, 11, 3, 1, 1, M.Cream)
  }
  for (const x of [2, 98]) box(x, 22, 6, 20, 2, 4, M.Yellow)
  for (const [x, i] of [[24, 0], [42, 3], [87, 2], [105, 5]]) {
    box(x, 6 + 2 * i, 22 + 8 * i, 1, 3, 1, M.RedLight)
    box(x, 9 + 2 * i, 22 + 8 * i, 1, 1, 1, M.White)
  }
  clockFace(sub(53, 41, 94), M.RedDark)
  // A splice table, work print, spools and a clapperboard near the booth.
  for (const x of [81, 99]) box(x, 28, 117, 2, 6, 6, M.Timber)
  box(80, 34, 116, 22, 1, 8, M.Wood)
  for (const x of [84, 98]) {
    drumWall(sub(x, 35, 119), 3, 0, 1, M.Steel)
    box(x, 36, 119, 1, 1, 1, M.Iron)
  }
  box(87, 35, 118, 8, 1, 3, M.Black)
  box(86, 35, 123, 10, 7, 1, M.Black)
  for (let x = 86; x < 96; x += 3) box(x, 40, 123, 2, 2, 1, M.White)
  for (const y of [36, 38]) box(87, y, 123, 6, 1, 1, M.White)
}

function cinema(g) {
  const { box, sub, lamp } = g.of(masonry)
  box(0, 0, 0, 120, 54, 1, M.RedDark)
  for (const x of [0, 20, 58, 98, 118]) box(x, 0, 1, 2, 54, 2, M.RedDark)
  for (const x of [0, 118]) {
    const outside = x === 0 ? -1 : 120
    box(x + (x ? 1 : 0), 0, 1, 1, 54, 125, M.Cream)
    box(outside, 0, 0, 1, 5, 127, M.Stone)
    for (let z = 5; z < 125; z += 18) {
      box(outside, 5, z, 1, 49, 3, M.White)
      if (z > 75) {
        box(x, 33, z + 4, 2, 14, 12, M.Glass)
        box(outside, 31, z + 3, 1, 2, 14, M.TealDark)
        box(outside, 33, z + 10, 1, 14, 1, M.TealDark)
      } else {
        for (const h of [16, 20, 24]) box(outside, h, z + 4, 1, 2, 12, M.Red)
      }
    }
    for (const h of [47, 51]) box(outside, h, 0, 1, 2, 127, M.RedDark)
  }
  box(-1, 54, -1, 122, 1, 129, M.Roof)
  for (const x of [13, 88]) {
    box(x, 55, 21, 19, 8, 31, M.Steel)
    box(x + 1, 55, 22, 17, 7, 29, M.Air)
    for (const z of [29, 44]) {
      const fan = sub(x + 9, 63, z)
      drumWall(fan, 6, 0, 1, M.Iron)
      for (let j = -4; j <= 4; j += 2) fan.box(-4, 1, j, 9, 1, 1, M.Tin)
    }
    box(x + 6, 55, 52, 6, 5, 45, M.Tin)
  }
  for (const x of [15, 50, 69, 104]) box(x, 0, 57, 2, 27, 2, M.Timber)
  box(2, 27, 56, 116, 1, 70, M.Timber)
  auditorium(g)
  stairs(sub(4, 0, 77), M.Wood, M.RedDark)
  concession(g)
  for (const x of [6, 91]) {
    for (const z of x === 6 ? [120] : [81, 102]) {
      box(x, 28, z, 22, 3, 5, M.RedDark)
      box(x, 31, z, 22, 1, 5, M.Red)
      box(x, 32, z, 22, 4, 1, M.RedDark)
    }
  }
  for (const x of [37, 79]) {
    box(x - 1, 46, 111, 2, 8, 2, M.Timber)
    box(x - 3, 44, 108, 6, 3, 8, M.Glow)
    box(x - 2, 26, 108, 5, 1, 8, M.Lamp)
  }
  poster(g, 53, 76, M.Red)
  marquee(g)
  tickets(g)
  pot(sub(109, 0, 116), 7, true)
  pot(sub(34, 28, 81), 42, true)
  pot(sub(85, 28, 102), 97, true)
  luggage(sub(3, 28, 116), M.RedDark)
  luggage(sub(12, 28, 116), M.Blue)
  luggage(sub(98, 28, 87), M.Timber)
  // Wooden cloakroom rack with brass hooks.
  box(4, 15, 112, 1, 2, 13, M.Wood)
  for (let i = 0; i < 3; i++) {
    const z = 113 + 4 * i
    box(0, 15, z, 7, 1, 1, M.Yellow)
    box(5, 3 + i, z - 1, 2, 12 - i, 3, [M.RedDark, M.Blue, M.TealDark][i])
    box(6, 12, z - 1, 1, 1, 3, M.Timber)
  }
  cinemaDetails(g)
  lamp(62, 18, 111, 7, 0xffad6a)
}

// Market hall. Open arcades lead into a glazed central nave from three streets.
function arcade(g, count, rear = false) {
  const {box, beam}=g.of(steel)
  const width = count * 18
  for (let x = 0; x < width; x += 18) {
    box(x, 0, -1, 3, 49, 3, M.TealDark)
    box(x - 1, 0, -2, 5, 6, 5, M.Brick)
    for (const y of [6, 21, 28, 44]) box(x - 1, y, -2, 5, 2, 5, M.Cream)
    for (const sign of [-1, 1]) beam(x + 1, 20, 0, x + 1 + 6 * sign, 26, 0, M.Teal)
    box(x + 3, 31, 0, 15, 13, 1, M.Glass)
    for (const u of [7, 13]) box(x + u, 31, 0, 1, 13, 1, M.Teal)
    box(x + 3, 39, 0, 15, 1, 1, M.White)
    if (rear) {
      box(x + 3, 0, 0, 15, 27, 1, M.Brick)
      box(x + 4, 10, 0, 13, 12, 1, M.Glass)
      box(x + 10, 10, 0, 1, 12, 1, M.TealDark)
      box(x + 3, 9, -1, 15, 1, 3, M.Concrete)
    }
  }
  box(0, 26, -1, width, 3, 3, M.TealDark)
  box(0, 29, 0, width, 2, 1, M.Cream)
  box(0, 44, -1, width, 4, 3, M.TealDark)
  box(0, 46, 2, width, 1, 1, M.Yellow)
}

function stall(g, canvas, produce) {
  const { box, beam } = g.of()
  for (const x of [1, 25]) {
    for (const z of [1, 15]) box(x, 0, z, 1, 19, 1, M.Timber)
    box(x, 16, 1, 1, 4, 15, M.Timber)
  }
  for (let x = 0; x < 27; x += 3) {
    const color = x % 2 ? M.White : canvas
    box(x, 20, 0, 3, 1, 14, color)
    beam(x, 18, 16, x, 20, 13, color)
    box(x, 19, 14, 3, 2, 2, color)
    box(x, 17, 16, 3, 3, 2, color)
    box(x + 1, 16, 17, 1, 1, 1, color)
  }
  box(1, 0, 10, 25, 6, 6, M.Wood)
  box(0, 6, 9, 27, 1, 8, M.Plank)
  box(1, 1, 16, 25, 1, 1, M.Timber)
  for (const x of [2, 10, 18]) {
    box(x, 7, 10, 7, 2, 6, M.Timber)
    for (let u = 0; u < 3; u++) {
      const color = produce[(x - 2) / 8]
      box(x + u * 2, 9, 11, 2, 1, 4, color)
      box(x + u * 2 + 1, 10, 11 + u, 1, 1, 2, color)
      box(x + u * 2 + 1, 11, 11 + u, 1, 1, 1, color === M.Leaf ? M.Grass : color)
    }
    box(x + 2, 8, 16, 3, 1, 1, M.Cream)
  }
  for (const y of [4, 10]) {
    box(1, y, 0, 25, 1, 4, M.Timber)
    for (let x = 3; x < 25; x += 4) {
      box(x, y + 1, 1, 3, 3, 2, produce[x % 3])
      box(x, y + 4, 1, 3, 1, 2, M.Cream)
    }
  }
  box(4, 19, 7, 18, 1, 1, M.Lamp)
  // Herbs drying overhead and a hand-painted fruit board.
  box(2, 1, 11, 23, 4, 4, M.Air)
  for (const x of [3, 7, 19, 23]) {
    box(x, 15, 11, 1, 5, 1, M.Timber)
    box(x - 1, 14, 10, 3, 3, 2, M.Moss)
    box(x, 13, 11, 1, 3, 2, M.Leaf)
  }
  for (const x of [6, 20]) box(x, 21, 14, 1, 6, 1, M.Wood)
  box(5, 22, 15, 17, 9, 1, M.Timber)
  box(6, 23, 16, 15, 7, 1, M.Cream)
  for (const x of [10, 16]) {
    disc(g, x, 25, 16, 2, 1, x === 10 ? produce[0] : produce[1])
    box(x, 27, 16, 1, 2, 1, M.Timber)
    box(x + 1, 28, 16, 2, 1, 1, M.Leaf)
  }
}

function bistro(g, color) {
  const { box, sub } = g.of(steel)
  for (const x of [-4, 3]) for (const z of [-3, 2]) box(x, 0, z, 2, 6, 2, M.Timber)
  box(-5, 6, -4, 11, 1, 9, M.Plank)
  box(-1, 7, -4, 3, 1, 9, color)
  box(0, 8, 0, 1, 3, 1, M.Teal)
  flowers(sub(0, 11, 0), color * 71)
  for (const side of [-1, 1]) {
    box(3 * side - 1, 7, -1, 3, 1, 3, M.White)
    const chair = sub(9 * side, 0, 0, side > 0 ? 3 : 1)
    for (const x of [-2, 2]) {
      chair.box(x, 0, -2, 1, 9, 1, M.Timber)
      chair.box(x, 0, 2, 1, 4, 1, M.Timber)
    }
    chair.box(-2, 4, -2, 5, 1, 5, color)
    chair.box(-2, 8, -2, 5, 2, 1, color)
  }
}

function marketDetails(g) {
  const { box, sub, beam } = g
  // Clock in the tympanum and an arrow-shaped weather vane on the ridge.
  clockFace(sub(63, 73, 110), M.TealDark)
  box(63, 78, 82, 1, 19, 1, M.Iron)
  box(51, 91, 82, 25, 1, 1, M.Iron)
  for (const y of [87, 95]) {
    beam(51, 91, 82, 56, y, 82, M.Yellow)
    beam(71, 91, 82, 75, y, 82, M.Yellow)
  }
  box(62, 96, 81, 3, 2, 3, M.Yellow)
  // Upper window boxes and striped canvas hoods on both side streets.
  for (const v of [sub(0, 0, 1, 3), sub(126, 0, 109, 1)]) {
    for (let a = 0; a < 108; a += 18) {
      flowerBox(v.sub(a + 3, 30, 1), 15, a * 211)
      for (let i = 0; i < 6; i++) {
        const x = a + 3 * i, color = i % 2 ? M.White : M.TealLight
        v.box(x, 27, 2, 3, 1, 3, color)
        v.box(x, 26, 4, 3, 1, 3, color)
        v.box(x, 24, 6, 3, 2, 1, color)
      }
    }
  }
  const rear = sub(126, 0, 1, 2)
  for (let x = 0; x < 126; x += 18) {
    // Stockroom deliveries use the two rear aisles beside the stair.
    // The three public arcades remain open from pavement to pillar.
    if (x === 36 || x === 72) {
      const a = x === 36 ? 40 : 77
      rear.box(a, 0, -1, 10, 19, 3, M.Air)
      rear.door(a, 0, 0, 10, 19, 'wood', M.Teal)
      for (const u of [a - 1, a + 10]) rear.box(u, 0, 0, 1, 19, 2, M.TealDark)
      rear.box(a - 1, 19, 0, 12, 1, 3, M.Cream)
      rear.box(a - 1, 20, 0, 12, 1, 4, M.TealDark)
      continue
    }
    for (const u of [x + 3, x + 14]) {
      rear.box(u, 10, 1, 4, 12, 1, M.Teal)
      for (const h of [11, 15, 20]) rear.box(u, h, 2, 4, 1, 1, M.TealDark)
    }
    if (x % 36 === 0) flowerBox(rear.sub(x + 3, 6, 1), 15, x * 71)
  }
  for (const x of [6, 22, 104, 120]) ivy(sub(x, 46, 112), x * 57, 14 + x % 9)
  // Bunting follows the sag of two ropes between arcade uprights.
  for (const [a, b] of [[1, 55], [55, 109]]) {
    box(a, 35, 109, 1, 1, 6, M.Iron)
    box(b, 35, 109, 1, 1, 6, M.Iron)
    for (let i = 0; i < 54; i++) {
      const h = 35 - Math.round(Math.sin(Math.PI * i / 54) * 4)
      box(a + i, h, 114, 1, 2, 1, M.Timber)
      const drop = 3 - Math.abs(i % 6 - 3)
      if (drop) box(a + i, h - drop, 114, 1, drop, 1, [M.Red, M.Cream, M.Yellow][Math.floor(i / 6) % 3])
    }
  }
  // Two coffee counters facing the gallery tables.
  for (const x of [8, 92]) {
    box(x, 28, 3, 24, 7, 3, M.Timber)
    box(x, 35, 3, 24, 1, 4, M.Plank)
    box(x + 2, 36, 3, 8, 6, 4, M.Steel)
    box(x + 2, 37, 6, 8, 4, 1, M.RedDark)
    for (const u of [x + 3, x + 7]) {
      box(u, 38, 7, 2, 2, 1, M.Black)
      box(u, 36, 6, 2, 1, 1, M.White)
    }
    for (const u of [x + 12, x + 16, x + 20]) {
      box(u, 36, 4, 3, 3, 2, M.Cream)
      box(u, 38, 4, 3, 1, 2, M.Teal)
    }
  }
}

function market(g) {
  const { box, beam, lamp, sub } = g.of(steel)
  arcade(sub(0, 0, 109), 7)
  arcade(sub(126, 0, 109, 1), 6)
  arcade(sub(126, 0, 1, 2), 7, true)
  arcade(sub(0, 0, 1, 3), 6)
  for (const x of [0, 125]) for (const z of [0, 108]) box(x, 0, z, 3, 48, 3, M.TealDark)
  // The mezzanine wraps around the central market and clears the stairwell.
  box(3, 27, 3, 122, 1, 48, M.Plank)
  box(3, 27, 51, 18, 1, 57, M.Plank)
  box(107, 27, 51, 18, 1, 57, M.Plank)
  for (const x of [19, 107]) {
    for (const z of [49, 73, 107]) {
      box(x, 0, z, 2, 48, 2, M.TealDark)
      box(x - 1, 0, z - 1, 4, 4, 4, M.Brick)
    }
    railing(sub(x, 28, 51, 3), 0, 0, 0, 57, M.Teal)
  }
  railing(g, 19, 28, 50, 90, M.Teal)
  stairs(sub(50, 0, 5), M.Wood, M.TealDark)
  for (const x of [3, 21, 88, 106]) {
    box(x, 0, 25, 2, 27, 2, M.Teal)
    box(x, 25, 4, 2, 2, 46, M.TealDark)
  }
  for (const x of [1, 125]) {
    const dx = x === 1 ? 1 : -1
    for (let i = 0; i < 10; i++) {
      const a = x + dx * (3 * i - 2)
      box(a - 1, 48 + i, -2, 3, 2, 115, M.Teal)
    }
    const a = x + dx * 27
    box(a, 56, 1, 1, 9, 109, M.Glass)
    for (let z = 1; z < 110; z += 9) box(a, 56, z, 1, 9, 1, M.TealDark)
    box(a, 64, -1, 1, 2, 113, M.TealDark)
    for (let i = 0; i < 12; i++) {
      const sx = a + i * 3 * dx
      box(sx - 1, 65 + i, -2, 3, 2, 115, M.TealDark)
      for (let z = 5; z < 105; z += 18) box(sx - 1, 65 + i, z, 3, 2, 12, M.Glass)
    }
  }
  box(61, 76, -2, 5, 2, 115, M.TealDark)
  for (let z = 1; z <= 109; z += 18) {
    box(1, 46, z, 126, 2, 2, M.TealDark)
    for (const x of [1, 125]) {
      beam(x, 47, z, x === 1 ? 28 : 98, 56, z, M.TealDark)
      beam(x === 1 ? 28 : 98, 65, z, 63, 76, z, M.TealDark)
      beam(x, 47, z, x === 1 ? 28 : 98, 64, z, M.Teal)
    }
    box(63, 47, z, 1, 29, 1, M.TealDark)
    if (z > 1 && z < 109) {
      box(63, 33, z, 1, 13, 1, M.Iron)
      box(60, 33, z - 2, 7, 1, 5, M.TealDark)
      box(61, 31, z - 1, 5, 2, 3, M.Glow)
    } else for (let x = 0; x < 127; x++) {
      const side = Math.min(x, 126 - x)
      const h = Math.floor(side / 3) + (side < 28 ? 1 : 8)
      box(x, 48, z, 1, h, 1, x % 9 ? M.Glass : M.TealDark)
    }
  }
  box(26, 44, 110, 75, 20, 2, M.TealDark)
  for (const y of [44, 63]) box(26, y, 112, 75, 1, 1, M.Yellow)
  sign(g, 28, 47, 112, 'MARKET', 2, M.Cream)
  for (let x = 0; x < 126; x += 3) {
    const color = x % 2 ? M.White : M.Orange
    for (let h = 0; h < 4; h++) box(x, 26 - h, 111 + h * 2, 3, 2, 2, color)
    box(x, 21, 118, 3, 2, 1, color)
  }
  stall(sub(13, 0, 69, 1), M.Red, [M.RedLight, M.Yellow, M.Leaf])
  stall(sub(13, 0, 102, 1), M.Blue, [M.Grass, M.Orange, M.Red])
  stall(sub(113, 0, 43, 3), M.Teal, [M.Yellow, M.Orange, M.Grass])
  stall(sub(113, 0, 76, 3), M.Red, [M.Leaf, M.Red, M.Cream])
  for (const x of [8, 92]) {
    for (let z = 5; z < 39; z += 13) {
      pallet(g, x, 0, z)
      crate(g, x + 1, 2, z)
      crate(g, x + 14, 0, z, 11, 8, 8)
    }
  }
  for (const x of [24, 102]) for (const z of [13, 34]) bistro(sub(x, 28, z), M.Teal)
  for (const x of [10, 116]) for (const z of [65, 94]) bistro(sub(x, 28, z, 1), M.Orange)
  for (const x of [35, 83]) {
    pot(sub(x + 4, 0, 99), x * 53, true)
    luggage(sub(x, 28, 32), M.RedDark)
    luggage(sub(x, 28, 37), M.Wood)
  }
  for (const x of [37, 80]) {
    box(x, 0, 74, 9, 1, 6, M.Iron)
    box(x + 3, 1, 76, 3, 8, 2, M.TealDark)
    box(x - 1, 9, 74, 11, 1, 7, M.Wood)
    box(x, 10, 75, 9, 1, 5, M.Cream)
    box(x + 4, 10, 75, 1, 1, 5, M.Timber)
    box(x + 1, 10, 76, 2, 1, 1, M.Steel)
  }
  marketDetails(g)
  lamp(63, 28, 73, 9, 0xffc485)
}

// A small public square with a copper sail fountain and a grove of lindens.
function fountain(g) {
  const { box, beam } = g.of(masonry)
  drumWall(g, 25, 0, 1, M.Stone)
  drumWall(g, 23, 1, 1, M.Concrete)
  drumWall(g, 21, 2, 4, M.Cream, true)
  drumWall(g, 22, 6, 1, M.White, true)
  drumWall(g, 20, 4, 1, M.Teal)
  drumWall(g, 20, 5, 1, M.Glass)
  drumWall(g, 9, 2, 5, M.Stone)
  drumWall(g, 7, 7, 3, M.Concrete)
  drumWall(g, 5, 10, 4, M.TealDark)
  drumWall(g, 7, 14, 1, M.Yellow)
  box(-10, 15, -2, 21, 3, 5, M.TealDark)
  box(-13, 18, -3, 27, 2, 7, M.Teal)
  box(-1, 20, -1, 2, 26, 2, M.TealDark)
  box(-13, 21, -2, 25, 1, 5, M.TealDark)
  for (let i = 0; i < 10; i++) {
    beam(1 + i, 22, 1, 1 + i, 44 - 2 * i, 2 - Math.floor(i / 3), M.TealLight, 2)
    beam(-4 - i, 22, -2, -4 - i, 40 - 2 * i, -3 + Math.floor(i / 3), M.Teal, 2)
  }
  box(-1, 45, -1, 7, 3, 1, M.Yellow)
  for (let i = 0; i < 4; i++) {
    const v = g.sub(0, 0, 0, i)
    v.beam(0, 13, 4, 0, 14, 10, M.Glass)
    v.beam(0, 14, 10, 0, 10, 14, M.Glass)
    v.beam(0, 10, 14, 0, 5, 15, M.Glass)
    v.box(-2, 6, 14, 5, 1, 3, M.TealLight)
  }
}

function bed({ box, sub }, random) {
  const seed = Math.floor(random() * 65536), side = seed % 2 ? 1 : -1
  for (let z = -9; z <= 9; z++) {
    const radius = 13 - Math.max(0, Math.abs(z) - 6)
    if (Math.abs(z) === 9) box(-radius, 0, z, 2 * radius + 1, 2, 1, M.Concrete)
    else {
      for (const x of [-radius, radius]) box(x, 0, z, 1, 2, 1, M.Concrete)
      box(1 - radius, 1, z, 2 * radius - 1, 1, 1, M.Moss)
    }
  }
  shrub(sub(8 * side, 2, 1), seed, 4)
  tuft(sub(-9 * side, 2, 0), seed)
  tuft(sub(4 * side, 2, 6), seed + 3)
  for (const x of [-8, -3, 3, 8]) {
    flowers(sub(x, 2, -5), seed + x)
    if (x * side < 0) flowers(sub(x, 2, 5), seed + x * 103)
  }
}

function parkBench({ box }) {
  for (const x of [1, 17]) {
    box(x, 0, 0, 2, 10, 1, M.TealDark)
    box(x, 0, 4, 2, 8, 1, M.TealDark)
    box(x, 7, 0, 2, 1, 5, M.Teal)
  }
  for (let z = 0; z < 5; z++) box(0, 4, z, 20, 1, 1, z % 2 ? M.Wood : M.Plank)
  box(0, 7, 0, 20, 1, 1, M.Wood)
  box(0, 9, 0, 20, 2, 1, M.Plank)
  box(4, 5, 1, 6, 1, 4, M.White)
  box(5, 5, 1, 4, 1, 1, M.Black)
  box(5, 5, 3, 2, 1, 1, M.Steel)
  box(14, 5, 2, 2, 2, 2, M.Red)
  box(14, 7, 2, 2, 1, 2, M.Cream)
}

function cart(g) {
  const { box } = g
  for (const x of [3, 20]) {
    box(x, 2, 0, 1, 1, 10, M.Iron)
    for (const z of [-1, 10]) {
      disc(g, x, 2, z, 2, 1, M.Rubber)
      box(x, 2, z, 1, 1, 1, M.Tin)
    }
    for (const z of [0, 9]) box(x, 8, z, 1, 12, 1, M.TealDark)
  }
  box(0, 3, 0, 24, 6, 10, M.TealLight)
  box(-1, 8, -1, 26, 1, 12, M.Cream)
  box(6, 4, 10, 12, 3, 1, M.White)
  for (let x = 2; x < 17; x += 5) {
    box(x, 9, 2, 4, 1, 6, M.Tin)
    box(x, 10, 2, 4, 1, 5, [M.Cream, M.RedLight, M.Yellow][(x - 2) / 5])
  }
  box(0, 9, 8, 17, 4, 1, M.Glass)
  for (let x = -2; x < 26; x += 4) {
    const color = x % 8 === 2 ? M.White : M.Red
    box(x, 20, -2, 4, 1, 14, color)
    box(x, 18, 11, 4, 2, 1, color)
  }
}

function square(g, random) {
  const { sub, box } = g
  fountain(sub(692, 0, 310))
  for (const [x,z,h,kind] of [[637,262,44,'linden'],[667,258,37,'cherry'],[719,258,45,'linden'],
    [749,266,42,'birch'],[746,348,43,'linden'],[716,361,39,'cherry'],[666,362,42,'linden'],[637,348,37,'birch']]) {
    bed(sub(x,0,z), random)
    plantTrees(g,kind,[[x,z,h]],2)
  }
  for (let i = 0; i < 4; i++) {
    const v = sub(692, 0, 310, i)
    parkBench(v.sub(-10, 0, -40))
    luggage(v.sub(-21, 0, -39), i % 2 ? M.RedDark : M.Blue)
    drumWall(v.sub(15, 0, -39), 2, 0, 7, M.TealDark)
    drumWall(v.sub(15, 0, -39), 2, 7, 1, M.Black)
    v.box(-26, 0, -28, 4, 4, 4, M.Iron)
    v.box(-25, 4, -27, 2, 25, 2, M.TealDark)
    v.box(-26, 29, -28, 4, 5, 4, M.Glow)
    v.box(-27, 34, -29, 6, 1, 6, M.TealDark)
    v.box(-26, 35, -28, 4, 2, 4, M.Teal)
    v.box(-25, 37, -27, 2, 2, 2, M.Yellow)
  }
  cart(sub(642, 0, 292, 2))
  for (const x of [635, 751]) for (const z of [298, 322]) {
    box(x, 0, z, 3, 6, 3, M.TealDark)
    box(x, 4, z, 3, 1, 3, M.Cream)
  }
}

// Overhead mains terminate on porcelain insulators. Keep both carriageways
// completely clear so the district can place its own signals and vehicles.
function poles(g) {
  const {box}=g.of(steel)
  const cables = []
  let previous
  for (const z of [21, 111, 158, 249, 359]) {
    box(540, 0, z - 1, 4, 5, 4, M.Concrete)
    box(541, 5, z, 2, 44, 2, M.Timber)
    box(536, 46, z, 11, 2, 2, M.Iron)
    box(541, 8, z, 2, 3, 2, M.Yellow)
    for (const x of [537, 545]) {
      box(x, 48, z, 1, 3, 1, M.White)
      if (previous) cables.push([[x, 50, previous], [x, 50, z], 5])
    }
    previous = z
  }
  return cables
}

export function east(g, world) {
  let seed = 1345
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647
  powerPlant(g.sub(396, 0, 12))
  world.building(393, 0, 9, 138, 160, 144, [27, 55, 76])
  cinema(g.sub(629, 0, 16))
  world.building(628, 0, 15, 122, 92, 146, [27, 54])
  market(g.sub(530, 0, 371, 2))
  world.building(400, 0, 252, 135, 78, 123, [27, 47])
  square(g, random)
  for (const [x, z] of [[419, 161], [503, 161], [649, 159], [732, 159], [424, 246], [511, 246]]) {
    bed(g.sub(x, 0, z), random)
  }
  const landmarks = [
    { x: 462, z: 77, title: 'Power Plant' },
    { x: 689, z: 80, title: 'Cinema' },
    { x: 467, z: 315, title: 'Market Hall' },
    { x: 692, z: 310, title: 'Fountain Square' },
  ]
  return { cables: poles(g), landmarks }
}
