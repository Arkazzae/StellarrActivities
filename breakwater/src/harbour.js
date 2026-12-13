import { M } from './materials.js'

// All modelling dimensions are in 12.5 cm cells. Local +Z points out of a
// facade, so the same windows, fixtures and doors can face any side of a quay.
export function frame(world, lights, ox = 0, oy = 0, oz = 0, turn = 0) {
  const c = [1, 0, -1, 0][turn], s = [0, 1, 0, -1][turn]
  const px = (x, z) => ox + x * c + z * s
  const pz = (x, z) => oz + z * c - x * s

  function box(x, y, z, w, h, d, mat) {
    const x2 = x + w - 1, z2 = z + d - 1
    world.box(Math.min(px(x, z), px(x2, z2)), oy + y,
      Math.min(pz(x, z), pz(x2, z2)), s ? d : w, h, s ? w : d, mat)
  }

  // Stair-step between cells, filling both sides of each turn to maintain
  // face connectivity even on thin trusses and diagonal roof braces.
  function beam(x, y, z, ex, ey, ez, mat, size = 1) {
    const dx = ex - x, dy = ey - y, dz = ez - z
    const n = Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dz), 1)
    let a = x, b = y, u = z
    for (let i = 1; i <= n; i++) {
      const t = i / n
      const X = Math.round(x + dx * t), Y = Math.round(y + dy * t), Z = Math.round(z + dz * t)
      box(Math.min(a, X), Math.min(b, Y), Math.min(u, Z),
        Math.abs(X - a) + size, Math.abs(Y - b) + size, Math.abs(Z - u) + size, mat)
      a = X; b = Y; u = Z
    }
  }

  function lamp(x, y, z, range = 4, color = 0xffb665) {
    lights.push({ x: (px(x, z) + .5) / 8, y: (oy + y + .5) / 8, z: (pz(x, z) + .5) / 8, range, color })
  }

  function sub(x, y, z, rot = 0) {
    return frame(world, lights, px(x, z), oy + y, pz(x, z), (turn + rot) % 4)
  }
  return { box, beam, lamp, sub }
}

function windowGrid({ box }, x, y, z, nx, ny, pane, trim, step = 5) {
  const w = step * nx + 1, h = step * ny + 1
  box(x, y, z - 1, w, h, 2, M.Air)
  box(x, y, z - 1, w, h, 1, pane)
  for (let i = 0; i <= nx; i++) box(x + i * step, y, z - 1, 1, h, 2, trim)
  for (let j = 0; j <= ny; j++) box(x, y + j * step, z - 1, w, 1, 2, trim)
  box(x - 1, y - 1, z, w + 2, 1, 2, M.Tin)
  box(x - 1, y + h, z, w + 2, 1, 2, trim)
}

export function fixture({ box, lamp }, x, y, z) {
  box(x - 1, y, z, 3, 3, 2, M.Iron)
  box(x, y + 1, z + 1, 1, 1, 4, M.Steel)
  box(x - 2, y, z + 3, 5, 1, 3, M.Roof)
  box(x - 1, y - 1, z + 3, 3, 1, 2, M.Lamp)
  lamp(x, y - 3, z + 4)
}

export function crate({ box, beam }, x, y, z, w = 9, h = 8, d = 9) {
  box(x, y, z, w, h, d, M.Wood)
  for (const a of [x, x + w - 2]) {
    box(a, y, z, 2, h, d, M.Plank)
    box(a, y + h, z, 2, 1, d, M.Timber)
  }
  for (const b of [y, y + h - 1]) box(x, b, z, w, 1, d, M.Timber)
  for (const u of [z, z + d - 1]) {
    beam(x + 1, y + 1, u, x + w - 2, y + h - 2, u, M.Plank)
    box(x + 1, y + h - 3, u, 3, 2, 1, M.Cream)
  }
}

export function drum({ box }, x, y, z, color) {
  for (let i = 0; i < 8; i++) {
    const mat = i === 0 || i === 7 ? M.Iron : i === 2 || i === 5 ? M.Tin : color
    box(x + 1, y + i, z, 4, 1, 6, mat)
    box(x, y + i, z + 1, 6, 1, 4, mat)
  }
  box(x + 2, y + 7, z + 2, 2, 1, 2, color)
}

export function bench({ box }, x, z, w) {
  for (const a of [x, x + w - 2]) for (const u of [z, z + 6]) box(a, 0, u, 2, 7, 2, M.Steel)
  box(x, 2, z, w, 1, 8, M.Timber)
  box(x - 1, 7, z, w + 2, 2, 8, M.Plank)
  box(x + 1, 9, z + 1, 6, 3, 5, M.Red)
  box(x + 1, 11, z + 1, 6, 1, 5, M.Iron)
  box(x + 3, 10, z + 5, 2, 1, 1, M.Tin)
  box(x + w - 4, 9, z + 2, 2, 3, 2, M.Blue)
}

export function pallet({ box }, x, y, z) {
  for (const a of [x, x + 5, x + 10]) box(a, y, z, 2, 1, 9, M.Timber)
  for (let i = 0; i < 9; i += 2) box(x, y + 1, z + i, 12, 1, 2, M.Plank)
}

// A fishing launch, resting keel-down on two cradles in the repair hall.
function boat({ box, beam }) {
  for (const z of [11, 42]) {
    box(-15, 0, z, 31, 2, 3, M.Timber)
    for (const s of [-1, 1]) beam(14 * s, 2, z, 10 * s, 9, z, M.Plank, 2)
  }
  for (let z = 0; z < 64; z++) {
    const bow = Math.max(z - 40, 0)
    const w = Math.max(1, Math.round(12 - bow * bow / 48 - Math.max(12 - z, 0) * .17))
    const lift = Math.round(bow * bow / 94)
    for (let h = 0; h < 11; h++) {
      const r = Math.max(1, w - Math.max(0, 6 - h))
      const mat = h < 4 ? M.RedDark : h === 4 ? M.White : h === 9 ? M.Teal : M.Cream
      if (h === 0 || z === 0 || h === 8) box(-r, 3 + lift + h, z, r * 2 + 1, 1, 1, mat)
      else for (const s of [-1, 1]) box(s * r - (s > 0 ? 1 : 0), 3 + lift + h, z, 2, 1, 1, mat)
    }
  }
  box(-8, 12, 22, 17, 5, 20, M.White)
  box(-8, 17, 22, 17, 6, 20, M.Glass)
  for (const x of [-8, 7]) for (const z of [22, 31, 40]) box(x, 17, z, 2, 6, 2, M.Cream)
  box(0, 17, 41, 1, 6, 1, M.Cream)
  box(-9, 23, 21, 19, 2, 22, M.Teal)
  box(-1, 25, 30, 3, 5, 3, M.White)
  box(-3, 30, 28, 7, 2, 7, M.Orange)
  box(0, 32, 31, 1, 4, 1, M.Steel)
}

function hall(g) {
  const { box, beam, lamp, sub } = g
  const front = sub(0, 0, 122)
  const left = sub(0, 0, 0, 3)
  const right = sub(96, 0, 122, 1)
  const rear = sub(96, 0, 0, 2)

  for (const face of [front, rear, left, right]) {
    const w = face === front || face === rear ? 97 : 123
    const b = face.box
    b(0, 0, -1, w, 5, 2, M.Concrete)
    b(0, 5, -1, w, 36, 2, M.Red)
    for (let x = 2; x < w - 1; x += 4) {
      b(x, 5, 0, 1, 36, 1, x % 20 === 2 ? M.RedLight : M.RedDark)
    }
    for (const x of [0, w - 3]) b(x, 4, 0, 3, 38, 2, M.Cream)
    b(0, 38, 0, w, 2, 2, M.Cream)
    b(0, 4, 0, w, 1, 2, M.Tin)
    if (w === 97) {
      for (let x = 0; x < w; x++) {
        const h = Math.floor(Math.min(x, w - x - 1) / 2) + 1
        b(x, 41, -1, 1, h, 2, x % 4 === 2 ? M.RedDark : M.Red)
      }
    }
  }

  // Stepped ridge, standing seams, gutters and white barge boards.
  for (let x = -4; x <= 100; x++) {
    const y = 41 + Math.floor(Math.min(x, 96 - x) / 2)
    box(x, y, -4, 1, 2, 131, M.Roof)
    for (let z = -3; z < 128; z += 8) box(x, y + 2, z, 1, 1, 1, M.Steel)
    for (const z of [-4, 125]) box(x, y - 2, z, 1, 4, 2, M.White)
  }
  for (const x of [-5, 100]) {
    box(x, 38, -4, 2, 2, 131, M.Steel)
    for (const z of [5, 117]) {
      box(x, 0, z, 2, 38, 2, M.Tin)
      for (const y of [5, 21, 35]) box(x < 0 ? x : x - 4, y, z, 6, 1, 2, M.Iron)
    }
  }
  box(38, 58, 12, 21, 10, 98, M.Air)
  for (const x of [37, 58]) {
    box(x, 59, 12, 2, 11, 98, M.Glass)
    for (let z = 12; z < 110; z += 6) box(x, 59, z, 2, 11, 2, M.Cream)
  }
  for (const z of [12, 108]) box(37, 59, z, 23, 11, 2, M.Red)
  box(35, 69, 10, 27, 2, 102, M.Steel)
  box(35, 71, 10, 27, 1, 102, M.Tin)

  for (const z of [4, 32, 61, 90, 117]) {
    for (const x of [2, 92]) {
      box(x, 0, z, 3, 42, 3, M.Timber)
      beam(x, 27, z, x < 48 ? 16 : 78, 40, z, M.Wood, 3)
      beam(x, 40, z, x < 48 ? 36 : 58, 57, z, M.Timber, 2)
    }
    box(2, 39, z, 93, 3, 3, M.Timber)
    for (const x of [27, 67]) {
      box(x, 34, z, 1, 6, 1, M.Iron)
      box(x - 5, 33, z - 1, 11, 1, 3, M.Steel)
      box(x - 4, 32, z - 1, 9, 1, 2, M.Lamp)
      if (z === 32 || z === 90) lamp(x, 29, z, 6, 0xffd294)
    }
  }

  for (const side of [left, right]) {
    for (const x of [9, 39, 68, 96]) windowGrid(side, x, 12, 0, 4, 4, x === 39 ? M.Glass : M.Glow, M.Iron)
  }
  // Daylight reaches the hull through a few broken panes in the west wall.
  for (const [x, y] of [[45, 18], [50, 23], [74, 23], [102, 18]]) {
    left.box(x, y, -1, 4, 4, 1, M.Air)
    left.box(x, y + 3, -1, 1, 1, 1, M.Glass)
    left.box(x + 2, y, -1, 2, 1, 1, M.Glass)
  }
  for (const f of [front, rear]) {
    for (const x of [6, 75]) windowGrid(f, x, 11, 0, 3, 4, M.Glow, M.Iron)
    f.box(29, 0, -1, 39, 34, 3, M.Air)
    f.box(25, 0, 0, 4, 35, 2, M.Cream)
    f.box(68, 0, 0, 4, 35, 2, M.Cream)
    f.box(24, 34, 0, 49, 2, 3, M.Timber)
  }
  rear.box(29, 0, -1, 39, 34, 2, M.Wood)
  for (let x = 30; x < 68; x += 5) rear.box(x, 0, 1, 1, 34, 1, M.Plank)
  for (const y of [4, 28]) rear.box(29, y, 1, 39, 2, 1, M.Timber)
  windowGrid(rear, 39, 44, 0, 3, 2, M.Glass, M.Cream)

  // Offset suspended doors leave room to walk in beside the boat.
  const b = front.box
  b(11, 36, 0, 74, 2, 5, M.Steel)
  b(10, 37, 1, 76, 1, 5, M.Tin)
  for (const x of [15, 60]) {
    b(x, 0, 3, 22, 35, 2, M.Roof)
    for (let i = 1; i < 22; i += 4) b(x + i, 0, 5, 1, 34, 1, M.Steel)
    for (const y of [0, 12, 31]) b(x, y, 4, 22, 2, 2, M.Iron)
    for (const a of [x + 2, x + 17]) b(a, 33, 3, 3, 4, 3, M.Black)
    const edge = x === 15 ? x + 20 : x
    b(edge, 0, 4, 2, 34, 2, M.Yellow)
    for (let y = 1; y < 31; y += 6) {
      b(edge, y, 5, 1, 2, 1, M.Black)
      b(edge + 1, y + 1, 5, 1, 2, 1, M.Black)
    }
    b(edge + (x === 15 ? -3 : 3), 8, 5, 1, 5, 2, M.Tin)
    windowGrid(front, x + 4, 18, 5, 3, 2, M.Glass, M.Steel, 4)
  }
  // Painted 07 on the gable, with square-cut corners.
  const digits = ['01110 11111', '11011 10011', '11011 00011', '11011 00110', '11011 01100', '11011 01100', '01110 01100']
  digits.forEach((row, i) => [...row].forEach((v, j) => {
    if (v === '1') b(38 + j * 2, 43 + (6 - i) * 2, 0, 2, 2, 2, M.Cream)
  }))
  fixture(front, 27, 32, 5)
  fixture(front, 69, 32, 5)

  // Brick flue, intake louvers, service hatch and surface-mounted cabling.
  box(-10, 0, 28, 11, 78, 12, M.Brick)
  for (const y of [6, 38, 67, 74, 76]) box(-11, y, 27, 13, 2, 14, y < 74 ? M.Concrete : M.RedDark)
  box(-8, 78, 31, 7, 2, 7, M.Iron)
  left.box(61, 0, -1, 11, 19, 3, M.Air)
  left.box(61, 19, 0, 11, 2, 3, M.Tin)
  left.box(83, 3, 0, 12, 10, 5, M.Steel)
  for (let i = 4; i < 13; i += 2) left.box(84, i, 5, 10, 1, 1, M.Tin)
  left.box(80, 5, 1, 3, 2, 2, M.Iron)
  left.box(79, 5, 1, 2, 30, 2, M.Iron)
  left.box(64, 34, 1, 17, 2, 2, M.Iron)
  fixture(left, 65, 22, 0)
  boat(sub(39, 0, 21))
  bench(g, 9, 5, 23)
  bench(g, 63, 5, 24)
  for (const z of [13, 25, 37, 82]) crate(g, 80, 0, z)
  for (const z of [78, 86, 94]) drum(g, 6, 0, z, M.Orange)
  for (let i = 0; i < 3; i++) pallet(g, 8, i * 2, 103)
  crate(g, 66, 0, 55, 11, 7, 10)
}

// A three-bay service shed facing across the yard. Bay one is open,
// bay two has a breakable timber shutter, bay three holds spare parts.
function shed(g) {
  const { box, beam, lamp, sub } = g
  const face = sub(0, 0, 72)
  const end = sub(0, 0, 0, 3)
  for (const [f, w] of [[face, 129], [end, 73], [sub(128, 0, 72, 1), 73], [sub(128, 0, 0, 2), 129]]) {
    f.box(0, 0, -1, w, 5, 2, M.Concrete)
    f.box(0, 5, -1, w, 29, 2, M.Teal)
    for (let x = 1; x < w; x += 3) f.box(x, 5, 0, 1, 28, 1, x % 4 ? M.TealLight : M.TealDark)
    f.box(0, 31, 0, w, 2, 2, M.White)
    for (const x of [0, w - 3]) f.box(x, 0, 0, 3, 34, 2, M.TealDark)
  }
  for (let z = -3; z < 79; z++) {
    const h = Math.floor(Math.min(z, 72 - z) / 4)
    if (h > 0) for (const x of [0, 127]) box(x, 34, z, 2, h, 1, M.Teal)
    box(-4, 34 + h, z, 137, 2, 1, M.Roof)
    for (const x of [-4, 131]) box(x, 32 + h, z, 2, 4, 1, M.Tin)
  }
  for (const x of [6, 27, 48]) windowGrid(end, x, 12, 0, 3, 3, M.Glow, M.Cream)
  for (const x of [4, 46, 88]) {
    const b = face.box
    b(x + 2, 0, -1, 32, 25, 2, M.Air)
    b(x, 25, 0, 36, 3, 3, M.TealDark)
    b(x, 27, 0, 36, 1, 4, M.Tin)
    for (const a of [x, x + 34]) {
      b(a, 0, 0, 2, 25, 2, M.Iron)
      b(a, 0, 1, 2, 8, 2, M.Yellow)
      box(a, 0, 2, 2, 34, 2, M.Steel)
      beam(a, 24, 2, a, 34, 12, M.Iron, 2)
    }
    box(x, 32, 2, 2, 2, 70, M.Steel)
    box(x + 12, 32, 25, 1, 1, 11, M.Steel)
    for (const z of [25, 35]) box(x + 12, 33, z, 1, 10, 1, M.Steel)
    box(x + 11, 31, 25, 3, 1, 11, M.Lamp)
    lamp(x + 12, 28, 30, 6, 0xffde9c)
    if (x === 88) {
      for (let i = 0; i < 24; i += 3) b(x + 2, i, 0, 32, 3, 1, i % 2 ? M.Wood : M.Timber)
      for (const a of [x + 3, x + 31]) b(a, 0, 1, 2, 24, 1, M.Plank)
      face.beam(x + 3, 1, 1, x + 31, 22, 1, M.Plank, 2)
    } else {
      for (let i = x === 4 ? 21 : 18; i <= 24; i++) b(x + 2, i, 0, 32, 1, 1, i % 2 ? M.Steel : M.Tin)
    }
    fixture(face, x + 18, 30, 0)
    bench(g, x + 4, 5, 25)
  }
  // Steel shelves and stock.
  for (const x of [40, 82]) {
    for (const z of [14, 33, 52]) for (const a of [x - 4, x + 4]) box(a, 0, z, 1, 24, 1, M.Blue)
    for (const y of [2, 12, 22]) box(x - 4, y, 14, 9, 1, 39, M.Orange)
    for (const z of [15, 25, 35, 44]) {
      crate(g, x - 3, 3, z, 7, 7, 8)
      if (z !== 35) drum(g, x - 3, 13, z, z === 25 ? M.Blue : M.Red)
    }
  }
  for (const x of [20, 33, 46]) drum(end, x, 0, 3, M.Teal)
  for (const z of [20, 31, 42]) crate(g, 9, 0, z)
  crate(g, 104, 0, 29, 11, 7, 10)
}

function office(g) {
  const { box, sub } = g
  const front = sub(0, 0, 82)
  for (const [f, w] of [[front, 69], [sub(68, 0, 0, 2), 69], [sub(0, 0, 0, 3), 83], [sub(68, 0, 82, 1), 83]]) {
    f.box(0, 0, -1, w, 8, 2, M.Blue)
    f.box(0, 8, -1, w, 19, 2, M.Cream)
    for (let x = 5; x < w - 13; x += 20) {
      if (f !== front || x !== 25) windowGrid(f, x, 11, 0, 3, 2, f === front ? M.Glow : M.Glass, M.White)
    }
    f.box(0, 23, 0, w, 2, 2, M.Blue)
  }
  box(-4, 26, -4, 77, 3, 91, M.Roof)
  box(-3, 29, -3, 75, 1, 89, M.Tin)
  box(12, 30, 13, 30, 6, 20, M.Steel)
  for (let i = 0; i < 8; i++) box(14, 31, 13 + 2 * i, 26, 4, 1, M.Iron)
  box(57, 30, 10, 2, 38, 2, M.Tin)
  for (let i = 0; i < 3; i++) box(52, 50 + 6 * i, 10, 12, 1, 1, M.Steel)
  box(57, 68, 10, 2, 2, 2, M.Tail)
  front.box(27, 0, -1, 13, 19, 2, M.Air)
  front.box(16, 20, 0, 35, 2, 14, M.Roof)
  for (const x of [17, 48]) front.box(x, 0, 10, 2, 20, 2, M.Blue)
  fixture(front, 33, 20, 4)
  box(12, 25, 38, 47, 1, 3, M.Lamp)
  g.lamp(34, 21, 38, 7)
  bench(g, 20, 3, 30)
  for (const x of [3, 12, 47, 56]) {
    box(x, 0, 5, 8, 19, 8, M.TealDark)
    box(x, 1, 13, 7, 17, 1, M.TealLight)
    box(x + 1, 9, 14, 1, 3, 1, M.Black)
    for (let i = 0; i < 3; i++) box(x + 1, 13 + i * 2, 13, 5, 1, 1, M.Iron)
  }
  bench(g, 9, 41, 28)
  box(47, 0, 53, 14, 5, 8, M.Teal)
  box(59, 5, 53, 2, 6, 8, M.TealDark)
  box(47, 5, 53, 2, 3, 8, M.TealDark)
}

function crane({ box, beam }) {
  box(-12, 0, -12, 25, 4, 25, M.Concrete)
  box(-10, 4, -10, 21, 3, 21, M.Iron)
  for (const a of [-7, 5]) {
    for (const b of [-7, 5]) {
      box(a, 7, b, 3, 58, 3, M.Yellow)
      box(a, 7, b, 3, 8, 3, M.Black)
    }
    for (let i = 0; i < 5; i++) {
      const [l, r] = i % 2 ? [6, -7] : [-7, 6]
      beam(l, 8 + i * 11, a, r, 19 + i * 11, a, M.Orange, 2)
      beam(a, 8 + i * 11, l, a, 19 + i * 11, r, M.Orange, 2)
      box(-7, 7 + i * 11, a, 15, 2, 2, M.Yellow)
      box(a, 7 + i * 11, -7, 2, 2, 15, M.Yellow)
    }
  }
  box(-13, 64, -11, 27, 3, 24, M.Iron)
  box(-8, 67, -6, 16, 4, 14, M.Steel)
  box(-38, 70, -5, 132, 3, 11, M.Yellow)
  box(-38, 73, -6, 25, 11, 13, M.Orange)
  box(-38, 73, -6, 9, 12, 13, M.Concrete)
  box(8, 67, 5, 16, 5, 12, M.Yellow)
  box(8, 72, 5, 16, 8, 12, M.Glass)
  for (const x of [8, 15, 22]) box(x, 72, 15, 2, 8, 2, M.Iron)
  box(7, 80, 4, 18, 2, 14, M.Cream)
  for (const z of [-5, 4]) {
    box(-15, 79, z, 109, 2, 2, M.Yellow)
    for (let x = -14; x < 90; x += 7) beam(x, x % 2 ? 72 : 79, z, x + 7, x % 2 ? 79 : 72, z, M.Yellow, 2)
    beam(-10, 80, z, -2, 92, z, M.Orange, 2)
    beam(7, 80, z, -2, 92, z, M.Orange, 2)
    beam(-30, 84, z, -2, 92, z, M.Iron)
    beam(-2, 92, z, 80, 80, z, M.Iron)
  }
  box(-3, 92, -5, 5, 2, 11, M.Tail)
  box(35, 67, -5, 12, 3, 11, M.Iron)
  for (const x of [37, 44]) box(x, 28, 0, 1, 39, 1, M.Black)
  box(36, 25, -2, 10, 5, 5, M.Yellow)
  box(40, 19, -1, 2, 6, 2, M.Steel)
  box(40, 18, -1, 5, 2, 2, M.Steel)
  box(44, 18, -1, 2, 4, 2, M.Steel)
}

export function forklift({ box, beam }) {
  for (const x of [-1, 14]) for (const z of [6, 22]) {
    for (let y = -4; y <= 4; y++) {
      const r = Math.round(Math.sqrt(19 - y * y))
      box(x, y + 4, z - r, 4, 1, 2 * r + 1, M.Rubber)
    }
    box(x, 2, z - 2, 4, 5, 5, M.Steel)
    box(x, 3, z - 1, 4, 3, 3, M.Yellow)
  }
  box(3, 3, 0, 11, 6, 26, M.Iron)
  box(0, 8, 0, 17, 5, 26, M.Yellow)
  box(0, 12, 0, 17, 4, 8, M.Orange)
  for (const x of [1, 14]) {
    box(x, 13, 8, 2, 12, 2, M.Black)
    beam(x, 13, 22, x, 24, 20, M.Black, 2)
    box(x, 12, 0, 2, 2, 1, M.Tail)
    box(x, 24, 21, 2, 2, 2, M.Lamp)
  }
  box(0, 25, 7, 17, 2, 15, M.Yellow)
  box(7, 27, 12, 3, 2, 3, M.Orange)
  box(5, 13, 10, 7, 2, 6, M.Rubber)
  box(5, 14, 10, 7, 6, 2, M.Rubber)
  box(7, 13, 19, 2, 5, 2, M.Steel)
  box(5, 17, 18, 6, 1, 3, M.Rubber)
  for (const x of [2, 13]) {
    box(x, 1, 26, 2, 31, 2, M.Iron)
    box(x, 4, 27, 2, 26, 2, M.Steel)
    box(x, 1, 29, 2, 1, 15, M.Tin)
  }
  for (const y of [1, 5, 9, 30]) box(2, y, 26, 13, 2, 4, M.Iron)
}

export const forkBounds = { x: 77, z: 222, w: 44, d: 19, h: 32 }

export function pine(g, x, z, h, random) {
  const { box, beam } = g
  const width = .24 + random() * .075
  const crown = Math.floor(h * (.25 + random() * .055))
  box(x - 1, 0, z - 1, 3, crown + 3, 3, M.Bark)
  box(x, crown, z, 2, h - crown, 2, M.Pine)
  let angle = random() * Math.PI * 2
  // Spiral up the trunk. Old boughs droop, while new growth turns upward.
  for (let level = crown; level < h; level += .48 + random() * .43) {
    angle += 2.4 + (random() - .5) * .55
    const dx = Math.cos(angle), dz = Math.sin(angle), y = Math.floor(level)
    const length = Math.max(1, Math.round((h - level) * width * (.67 + random() * .62)))
    const fall = Math.round(length * (.24 + random() * .24))
    const tipX = x + Math.round(dx * length), tipZ = z + Math.round(dz * length)
    const color = random() < .14 ? M.Moss : M.Pine
    beam(x, y, z, tipX, y - fall, tipZ, color, length > 3 ? 2 : 1)
    // Alternate small, sloping sprays on either side of the main stem.
    for (const side of [-1, 1]) {
      const t = .38 + random() * .32
      const a = x + Math.round(dx * length * t), b = z + Math.round(dz * length * t)
      const base = y - Math.round(fall * t)
      const span = Math.round(length * (.2 + random() * .16))
      const u = a + Math.round((dx - side * dz) * span)
      const v = b + Math.round((dz + side * dx) * span)
      const end = base - Math.round(span * random())
      beam(a, base, b, u, end, v, color)
      box(u, end - 1, v, 1, 2 + Math.floor(random() * 2), 1, random() < .22 ? M.Moss : color)
    }
    if (length > 3) {
      const tipY = y - fall + Math.floor(random() * 2)
      const u = tipX + Math.round(dx * 2), v = tipZ + Math.round(dz * 2)
      beam(tipX, tipY, tipZ, u, tipY, v, color)
      box(u, tipY, v, 1, 2, 1, random() < .2 ? M.Moss : color)
    }
  }
  box(x, h, z, 1, 3, 1, M.Pine)
}

function wires({ box, lamp }) {
  const poles = [[93, 297], [93, 180], [93, 71]]
  for (const [x, z] of poles) {
    box(x, 0, z, 2, 51, 2, M.Bark)
    box(x - 6, 47, z, 14, 2, 2, M.Timber)
    for (const i of [-5, 6]) box(x + i, 49, z, 1, 2, 1, M.White)
    box(x, 0, z, 2, 8, 2, M.Yellow)
    for (const y of [2, 6]) box(x, y, z, 2, 2, 2, M.Black)
  }
  box(94, 37, 297, 10, 1, 1, M.Steel)
  box(101, 36, 295, 7, 1, 5, M.Steel)
  box(102, 35, 296, 5, 1, 3, M.Lamp)
  lamp(104, 32, 297, 5)
  // Only solid mounts belong to the support graph. A flexible line must
  // never hold up a workshop after its last supporting column gives way.
  return [
    [[88,50,297],[88,50,180],9], [[99,50,297],[99,50,180],12],
    [[88,50,180],[88,50,71],8], [[99,50,180],[99,50,71],8],
    [[99,50,180],[173,39,184],6], [[88,50,180],[77,32,155],4],
  ]
}

function dock(g) {
  const { box } = g
  for (let x = 16; x < 384; x += 44) {
    for (const z of [4, 374]) {
      box(x - 4, 0, z, 9, 1, 6, M.Iron)
      box(x - 2, 1, z + 1, 5, 4, 4, M.Yellow)
      box(x - 4, 5, z, 9, 2, 6, M.Yellow)
    }
  }
  for (const [x, z] of [[150, 225], [173, 225], [272, 225], [90, 116], [90, 159], [90, 199], [250, 283], [250, 347]]) {
    box(x, 0, z, 3, 9, 3, M.Yellow)
    box(x, 5, z, 3, 2, 3, M.Black)
  }
  for (const z of [232, 247, 262]) {
    box(302, 0, z, 54, 2, 3, M.Timber)
    box(302, 2, z, 6, 8, 3, M.Wood)
    box(350, 2, z, 6, 8, 3, M.Wood)
  }
  for (let i = 0; i < 6; i++) {
    for (let j = 0; j < 5 - i / 2; j++) box(308 + j * 8 + (i % 2) * 4, 2 + i * 2, 227, 7, 2, 47, M.Plank)
  }
  for (const [x, z] of [[193, 247], [76, 268], [277, 206], [124, 51], [34, 52], [346, 138]]) {
    for (const u of [0, 13]) pallet(g, x + u, 0, z)
    crate(g, x + 1, 2, z + 1, 10, 8, 8)
    crate(g, x + 14, 2, z, 10, 10, 9)
    crate(g, x + 13, 13, z, 10, 8, 8)
    drum(g, x + 16, 0, z + 12, M.Orange)
    drum(g, x + 23, 0, z + 11, M.Blue)
  }
  for (const z of [88, 116, 144, 172]) {
    box(285, 0, z, 14, 2, 6, M.Timber)
    box(285, 2, z, 14, 2, 6, M.Steel)
  }
  for (const x of [285, 292]) {
    box(x, 4, 83, 7, 7, 100, M.Tin)
    box(x + 1, 5, 83, 5, 5, 100, M.Air)
  }
  for (let i = 0; i < 3; i++) pallet(g, 264, i * 2, 211)
  for (const x of [135, 142, 149]) drum(g, x, 0, 117, M.Red)
  for (const z of [252, 265, 278]) crate(g, 30, 0, z, 14, 11, 12)
}

export function buildHarbour(world) {
  const lights = []
  const g = frame(world, lights)
  let seed = 12631
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  // Old paved edges have started to give way to the coastal scrub.
  for (const [cx, cz, r] of [[31, 24, 21], [10, 256, 20], [51, 326, 38], [127, 91, 13],
    [287, 36, 28], [344, 82, 38], [353, 175, 27], [213, 358, 24], [306, 363, 13],
    [161, 197, 8], [91, 303, 6], [291, 212, 7], [113, 152, 5]]) {
    // Clumps separated by bare paving, with short blades at the edges.
    // Keep the entire fringe within the player's three-cell step height.
    const phase = random() * Math.PI
    for (let i = 0; i < r * r * .59; i++) {
      const t = random() * Math.PI * 2, f = random()
      const d = f * r * (.82 + .14 * Math.sin(3 * t + phase) + .09 * Math.cos(7 * t))
      const x = cx + Math.round(Math.sin(t) * d), z = cz + Math.round(Math.cos(t) * d)
      const patch = Math.sin(x * .54 + phase) + Math.cos(z * .64 - x * .2)
      if (patch < -.94 && f > .35) continue
      const gravel = random() < .11
      g.box(x, 0, z, 2, 1, 2, gravel ? M.Stone : M.Moss)
      if (!gravel) {
        const height = f > .78 || patch < .16 ? 1 : 2
        g.box(x, 1, z, 1, height, 1, random() < .28 ? M.Grass : M.Leaf)
      }
    }
  }
  for (const tree of [[25, 30, 61], [49, 18, 47], [14, 252, 46], [46, 315, 62], [64, 337, 75],
    [23, 350, 56], [127, 89, 46], [279, 29, 66], [307, 30, 49], [330, 79, 72], [353, 99, 47],
    [354, 164, 49], [342, 190, 62], [201, 358, 48], [223, 363, 65]]) pine(g, ...tree, random)
  hall(g.sub(176, 0, 76))
  shed(g.sub(5, 0, 210, 1))
  office(g.sub(348, 0, 284, 3))
  crane(g.sub(110, 0, 35))
  forklift(g.sub(forkBounds.x, 0, forkBounds.z + 17, 1))
  const cables = wires(g)
  dock(g)
  // The roof bearings of the three sheds and the gantry deck.
  world.building(164,0,71,115,80,134,[38])
  world.building(0,0,77,85,49,139,[32])
  world.building(262,0,279,92,69,79,[26])
  world.building(72,0,23,133,95,30,[64])

  return {
    spawn: { x: 131 / 8, z: 313 / 8, yaw: .23, pitch: .109 },
    targets: [
      { x: 247.5 / 8, y: 7 / 8 + .205, z: 136 / 8, name: 'Hala 07' },
      { x: 39 / 8, y: 7 / 8 + .205, z: 101 / 8, name: 'Magazyn' },
      { x: 304.5 / 8, y: 9 / 8 + .205, z: 308.5 / 8, name: 'Bosmanat' },
    ],
    lights, cables,
  }
}
