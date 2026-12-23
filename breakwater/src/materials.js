// The zero entry is the empty cell. Palette indices are shared by the voxel
// field, the surface shader, debris and the contact sound bank.
const swatches = {
  Air: 0, Wood: 0xa97749, Plank: 0xc99a65, Timber: 0x614032,
  Red: 0xb74030, RedDark: 0x812823, RedLight: 0xd35438, White: 0xe7e4ce,
  Cream: 0xcebd92, Yellow: 0xffae19, Orange: 0xe65a19, Blue: 0x346687,
  Teal: 0x287577, TealDark: 0x1c4c54, TealLight: 0x469692, Roof: 0x34414b,
  Rubber: 0x212429, Steel: 0x64737a, Iron: 0x3c4347, Tin: 0xacb9bc,
  Concrete: 0x99978c, Brick: 0xa15638, Glass: 0x68939d, Glow: 0xffbe6e,
  Lamp: 0xffebad, Tail: 0xff391e, Bark: 0x563e31, Leaf: 0x708337, Pine: 0x28513e,
  Grass: 0x8e9845, Moss: 0x535e2c, Sand: 0xba9e72, Stone: 0x777878, Black: 0x202126,
  Birch: 0xd8cdb5,
  Fir: 0x225446, Spruce: 0x36715b, Needle: 0x60916b, Willow: 0x93af74,
  Fern: 0x568444, Sprout: 0xabc654, Lime: 0x84a344, Reed: 0xd1ae62,
  Heather: 0xa977b4, Rose: 0xad5163, Petal: 0xe58994, Blossom: 0xffc7ad, Rust: 0xad4f29, Maple: 0xe38a37,
  Turf: 0x88994b, Loam: 0x786040, Slate: 0x57595a,
  Gravel: 0x967f63, Shale: 0x535563, Bedrock: 0x343542,
  // Timber that is burning, and what is left of it.
  Ember: 0x2a1a14, Char: 0x1b1a1b,
}
// A coat of paint says nothing about what is under it. These eight colours cover
// boards and cloth as they are. The same colours also come on steel and on
// masonry, which look, sound and weigh differently and never burn.
const paints = ['Red','RedDark','RedLight','White','Cream','Teal','TealDark','TealLight'], walls = paints.slice(0,5)
for (const paint of paints) swatches[paint+'Metal'] = swatches[paint]
for (const paint of walls) swatches[paint+'Stone'] = swatches[paint]
export const M = Object.freeze(Object.fromEntries(Object.keys(swatches).map((key, id) => [key, id])))
// Finishes for a whole object, used as g.of(steel) by the builders. In a masonry
// building the reds and creams are brick, stone or tiles, the teals are copper.
const finish = pairs => {
  const ids = Uint8Array.from({length:256},(_,id)=>id)
  for (const [paint,kind] of pairs) ids[M[paint]] = M[paint+kind]
  return ids
}
export const steel = finish(paints.map(paint=>[paint,'Metal']))
export const masonry = finish(paints.map(paint=>[paint,walls.includes(paint) ? 'Stone' : 'Metal']))
export const paintedMetal = paints.map(paint=>M[paint+'Metal']), paintedStone = walls.map(paint=>M[paint+'Stone'])
// Separate live foliage from the original green paints on fixtures and props.
export const foliage = [M.Fir,M.Spruce,M.Needle,M.Willow,M.Fern,M.Sprout,M.Lime,M.Reed,
  M.Heather,M.Rose,M.Petal,M.Blossom,M.Rust,M.Maple]
export const linear = hex => [16,8,0].map(shift => (((hex >> shift) & 255) / 255) ** 2.2)
export const colors = Object.values(swatches).map(linear)

// Relative masses for the same occupied volume. Thin shells are lighter
// than solid masonry. These weights affect inertia, never acceleration.
export const density = new Float32Array(256).fill(1)
for (const id of [M.Wood,M.Plank,M.Timber,M.Bark,M.Birch,M.Glass,M.Glow,M.Roof,M.Tin,M.Ember,M.Char]) density[id] = .53
for (const id of [M.Leaf,M.Pine,M.Grass,M.Moss,...foliage]) density[id] = .15
for (const id of [M.Brick,M.Concrete,M.Stone,...paintedStone]) density[id] = 1.65
for (const id of [M.Iron,M.Steel]) density[id] = 2.4
for (const id of paintedMetal) density[id] = 1.8
