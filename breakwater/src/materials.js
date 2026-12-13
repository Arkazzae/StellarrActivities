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
}
export const M = Object.freeze(Object.fromEntries(Object.keys(swatches).map((key, id) => [key, id])))
export const linear = hex => [16,8,0].map(shift => (((hex >> shift) & 255) / 255) ** 2.2)
export const colors = Object.values(swatches).map(linear)
