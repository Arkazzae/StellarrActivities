import { M, masonry } from './materials.js'

// Garden pieces use integer seeds local to a planter. Moving one window
// box should leave the rest of the block unchanged, including in replays.
function dice(seed) {
  let n = Math.imul((seed | 0) ^ 0x367db967, 0x9e3779b1)
  return limit => {
    n = (Math.imul(n, 1664525) + 1013904223) >>> 0
    return Math.floor(n / 4294967296 * limit)
  }
}

const blooms = [M.Petal, M.Blossom, M.Heather, M.Rust, M.Maple]
const leaves = [M.Fern, M.Willow, M.Sprout, M.Lime]
const axes = [[1,0],[0,1],[-1,0],[0,-1]]

// Flowering clumps fit in a 5 by 5 footprint. The three habits are
// coneflowers, upright lupines and round clusters of pink dianthus.
export function flowers({ box }, seed = 1) {
  const rand = dice(seed), kind = rand(3)
  const color = kind === 0 ? (rand(2) ? M.Blossom : M.Maple) : kind === 1 ? M.Heather : M.Petal
  box(-1, 0, -1, 3, 1, 3, M.Fern)
  for (const [x, z] of axes) box(2 * x, 0, 2 * z, 1, 1 + rand(2), 1, leaves[rand(leaves.length)])
  for (let x = -1; x <= 1; x++) {
    const z = x ? x : -1, y = 2 + rand(2)
    box(x, 1, z, 1, y, 1, M.Fern)
    box(x, 1, 0, 1, 1, 1, M.Sprout)
    if (kind === 1) {
      box(x, y, z, 1, 3, 1, color)
      box(x + (x < 0 ? -1 : 1), y, z, 1, 1, 1, M.Petal)
    } else if (kind === 2) {
      box(x, y, z, 2, 1, 2, color)
      box(x, y + 1, z, 1, 1, 1, x ? color : M.Blossom)
    } else {
      box(x - 1, y, z, 3, 1, 1, color)
      box(x, y, z - 1, 1, 1, 3, color)
      box(x, y + 1, z, 1, 1, 1, color === M.Blossom ? M.Maple : M.Rust)
    }
  }
}

export function tuft({ box }, seed = 1) {
  const rand = dice(seed), dry = rand(3) === 0
  const shade = dry ? M.Lime : M.Fern
  box(-1, 0, -1, 3, 1, 3, shade)
  for (const [x,z] of axes) {
    const h = 1 + rand(3)
    box(x, 1, z, 1, h, 1, shade)
    box(x * 2, h, z * 2, 1, 1 + rand(2), 1, dry ? M.Reed : M.Sprout)
  }
  box(0, 1, 0, 1, 4, 1, M.Spruce)
  box(0, 5, 0, 1, 1 + rand(2), 1, dry ? M.Blossom : M.Reed)
}

// Unequal overlapping lobes, shaded underneath, give each bush a distinct
// silhouette. Short flat runs keep the cost of the large park beds bounded.
export function shrub({ box }, seed = 1, r = 4) {
  const rand = dice(seed), silver = rand(3) === 0, fruit = rand(4)
  const hi = silver ? M.Willow : M.Sprout, mid = silver ? M.Fern : M.Spruce
  const h = Math.round(r * 1.5)
  box(-1, 0, -1, 3, h - 1, 3, M.Fir)
  for (const [x,z] of axes) {
    const side = Math.floor(r / 2), reach = r - rand(2)
    const top = h - rand(3)
    // All four branches grow back into the same woody base.
    box(x < 0 ? -reach : x ? 0 : -side, 1, z < 0 ? -reach : z ? 0 : -side,
      x ? reach + 1 : side * 2 + 1, top - 1, z ? reach + 1 : side * 2 + 1, mid)
    const a = x * (reach - side), b = z * (reach - side)
    box(a - side + 1, top, b - side + 1, side * 2 - 1, 1, side * 2 - 1, hi)
    box(x * reach, 1, z * reach, 1, 1, 1, M.Fir)
    if (fruit < 2) box(a, top + 1, b, 1, 1, 1, fruit ? M.Petal : M.Blossom)
    box(x * reach, top - 1, z * reach, 1, 1, 1, hi)
  }
  // Soften the notches between neighbouring branches.
  for (const x of [-1,1]) for (const z of [-1,1]) {
    const s = Math.max(2, r - 1 - rand(2))
    box(x < 0 ? -s : 0, 1, z < 0 ? -s : 0, s + 1, h - 3, s + 1, M.Fern)
  }
}

// Place the origin at the mounting point on the top edge of a wall.
// The descending stems touch on faces even where a tendril changes course.
export function ivy({ box }, seed = 1, length = 14) {
  const rand = dice(seed)
  box(-2, 0, 0, 5, 1, 1, M.Fir)
  for (const root of [-2, 0, 2]) {
    let x = root
    const n = length - (root ? rand(Math.ceil(length / 2)) : 0)
    for (let i = 1; i < n; i++) {
      const next = Math.max(-3, Math.min(3, x + rand(3) - 1))
      box(Math.min(x, next), -i, 0, 1 + Math.abs(next - x), 1, 1, M.Fir)
      if (i % 2) {
        box(next, -i, 1, 1, 1, 1, M.Fern)
        box(next + (rand(2) ? 1 : -1), -i, 1, 1, 1, 1, leaves[rand(leaves.length)])
      }
      x = next
    }
  }
}

// Sill trough with trailing stems in front, tallest flowers at the back.
// Width includes the end caps. Local +Z points away from the facade.
export function flowerBox(g, width = 15, seed = 1) {
  const {box}=g.of()
  const rand = dice(seed), color = blooms[rand(blooms.length)]
  const clay = [M.RedDark, M.TealDark, M.Timber][rand(3)]
  box(0, 0, 0, width, 3, 3, clay)
  box(0, 2, 0, width, 1, 4, M.Wood)
  box(1, 2, 1, width - 2, 1, 2, M.Timber)
  for (let i = 1; i < width - 1; i += 2) {
    const h = 5 + rand(3)
    box(i, 3, 1, 1, h - 2, 1, M.Fern)
    box(i - 1, 3, 2, 3, 1 + rand(2), 1, M.Fern)
    box(i, 3, 3, 2, 1, 1, leaves[rand(leaves.length)])
    if (rand(3)) {
      const drop = 1 + rand(3)
      box(i, 3 - drop, 4, 1, drop + 1, 1, M.Fern)
      box(i + 1, 3 - drop, 4, 1, 1, 1, rand(2) ? M.Sprout : M.Willow)
    }
    const flower = rand(4) ? color : M.Blossom
    box(i, h, 1, 2, 1, 2, flower)
    box(i, h + 1, 1, 1, 1, 1, flower === M.Blossom ? M.Maple : flower)
    if (rand(2)) box(i, 4, 3, 1, 1, 1, flower)
  }
}

// Broad, bent leaves spring from a shared crown. Rotate the phyllotaxis
// between pots to break up parallel rows in the conservatory.
function fan({ box, beam }, seed, reach, height, gray) {
  const rand = dice(seed)
  const green = gray ? M.Willow : M.Sprout, base = gray ? M.Fern : M.Fir
  box(0, 0, 0, 1, height, 1, base)
  for (let i = 0; i < 7; i++) {
    const t = seed * .77 + i * 2.4
    const r = reach - rand(2), start = Math.floor(height * i / 12)
    const x = Math.round(r * Math.cos(t)), z = Math.round(r * Math.sin(t))
    const a = Math.round(x * .6), b = Math.round(z * .6)
    const h = Math.min(height - 1, start + 2 + rand(3))
    beam(0, start, 0, a, h, b, base)
    beam(a, h, b, x, h - 2, z, i % 2 ? green : M.Fern)
    const wide = Math.abs(x) > Math.abs(z)
    box(a - Number(!wide), h, b - Number(wide), wide ? 1 : 3, 1, wide ? 3 : 1, green)
  }
}

export function pot(g, seed = 1, large = false) {
  const { box, sub } = g.of(masonry)
  const r = large ? 3 : 2, h = large ? 6 : 4
  const clay = [M.TealDark, M.Brick, M.White, M.RedDark][Math.abs(seed) % 4]
  box(1 - r, 0, 1 - r, r * 2 - 1, h - 1, r * 2 - 1, clay)
  box(-r, h - 2, 1 - r, 2 * r + 1, 2, 2 * r - 1, clay)
  box(1 - r, h - 2, -r, 2 * r - 1, 2, 2 * r + 1, clay)
  box(1 - r, h - 1, 1 - r, 2 * r - 1, 1, 2 * r - 1, M.Timber)
  if (large || seed % 2 === 0) fan(sub(0,h,0), seed, large ? 5 : 3, large ? 11 : 6, !!(seed % 2))
  else flowers(sub(0,h,0), seed)
}

// Raised conservatory beds. Each nave has its own collection, graded
// to leave headroom beneath the hanging baskets.
export function specimen(g, wing, seed) {
  const { box, sub, beam } = g
  const rand = dice(seed), h = 9 + rand(4)
  if (wing < 0) {
    // Prickly pear. Flattened pads, branching arms and bright fruits.
    const pad = (x, y, z, height, shade) => {
      box(x - 1, y, z - 1, 3, height, 2, shade)
      box(x - 1, y + 1, z + 1, 3, height - 2, 1, M.Fern)
      for (let j = 1; j < height - 1; j += 3)
        box(x + (j % 3 - 1), y + j, z + 1, 1, 1, 1, M.Willow)
      box(x, y + height, z, 1, 2, 1, rand(2) ? M.Petal : M.Maple)
    }
    pad(0, 0, 0, h, M.Spruce)
    for (const side of [-1, 1]) {
      const y = 2 + rand(4)
      box(side * 2, y, -1, 1, 2, 2, M.Spruce)
      pad(side * 3, y, 0, 4 + rand(3), M.Lime)
    }
    tuft(sub(-2, 0, 3), seed)
  } else if (wing === 0) {
    // Bird of paradise. Orange crests above horizontal violet bracts.
    fan(g, seed, 5, 9, false)
    for (const side of [-1, 1]) {
      const y = h + side
      beam(0, 0, 0, 2 * side, y, side, M.Fern)
      box(side > 0 ? 1 : -4, y, side, 4, 1, 1, M.Heather)
      box(2 * side, y + 1, side, 1, 3, 1, M.Maple)
      box(3 * side, y + 1, side, 1, 2, 1, M.Rust)
      box(4 * side, y + 2, side, 1, 1, 1, M.Maple)
    }
  } else {
    // A broad crown droops over a second layer of shade-loving fronds.
    box(0, 0, 0, 1, h - 4, 1, M.Bark)
    fan(sub(0, h - 4, 0), seed, 5, 7, true)
    fan(g, seed + 3, 4, 5, false)
    box(1, h - 4, 0, 2, 3, 1, M.Reed)
    box(1, h - 5, 0, 1, 1, 1, M.Maple)
  }
}

// Flush cast-iron tree pits leave the street open to foot traffic.
// The square breathing holes reveal the soil between the radial bars.
export function treePit({box},seed) {
  box(-6,0,-6,13,1,13,M.Stone)
  box(-5,0,-5,11,1,11,M.Timber)
  for(const s of [-1,1]) {
    for(let i=-5;i<=5;i+=2) {
      box(i,0,s*4,1,1,1,M.Iron)
      box(s*4,0,i,1,1,1,M.Iron)
    }
    box(-5,0,s*5,11,1,1,M.Iron)
    box(s*5,0,-5,1,1,11,M.Iron)
  }
  for(const s of [-1,1]) {
    box(2*s,1,2*s,2,1,2,M.Fern)
    box(2*s,2,2*s,1,1,1,M.Lime)
  }
  if(seed%3===0) box(-3,1,1,1,1,3,M.Reed)
}
