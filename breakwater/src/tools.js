// Centred cuboids measured in millimetres. Flat colour blocks stay legible
// in motion. The camera looks along -Z, with +Y up.
const coal = 0x292d30, iron = 0x494f52, edge = 0x8c9495, rust = 0xb83c26
const gold = 0xe59a25, cream = 0xe4ddbc
function bench() {
  const mesh = []
  function box(x, y, z, w, h, d, colour) {
    mesh.push([x/1000, y/1000, z/1000, w/1000, h/1000, d/1000, colour])
  }
  return { mesh, box }
}

function mallet() {
  const {mesh,box} = bench()
  // The head is a dark forged block. The shoulders taper in one step.
  box(0, 0, 0, 133, 116, 302, 0x55585e)
  for (const sign of [-1,1]) {
    box(0, 0, sign*159, 128, 112, 16, 0x62656a)
    box(0, 0, sign*171, 120, 104, 8, 0x92979a)
    box(0, -59, sign*56, 23, 3, 10, 0x656970)
  }
  box(0, -670, 0, 56, 1344, 64, 0xc48b53)
  box(0, -69, 0, 65, 22, 73, 0x89502d)
  box(0, -83, 0, 60, 6, 68, 0xa26539)
  box(0, 61, 0, 52, 6, 58, 0x97683c)
  return mesh
}

function wheel() {
  const {mesh,box} = bench()
  for (let i=-5; i<=5; i++) {
    const r = Math.round(Math.sqrt(31-i*i))*26
    box(0, 0, i*26, 17, r*2, 26, edge)
    if (i > -5 && i < 5) box(0, 0, i*26, 21, r*2-48, 26, i%3 ? 0x595c5f : iron)
  }
  return mesh
}

function cutter() {
  const {mesh,box} = bench()
  for (let i=-4; i<=5; i++) {
    const r = Math.round(Math.sqrt(31-i*i))*26
    box(0, (r+8)/2, i*26-222, 58, r+24, 26, 0xc65621)
  }
  box(-28, 0, -222, 23, 58, 58, iron)
  box(28, -10, -129, 44, 44, 218, coal)
  box(0, -7, 37, 160, 162, 224, 0xe56c21)
  box(0, -8, 177, 152, 154, 56, iron)
  box(0, -12, 215, 120, 132, 20, coal)
  box(0, 79, 71, 74, 10, 78, gold)
  box(0, 85, 82, 48, 4, 31, 0xe9c076)
  for (const z of [8,36,64]) box(-81, -6, z, 4, 54, 14, 0x87331e)
  for (const side of [-1,1]) box(side*104, 35, -21, 33, 154, 36, coal)
  box(0, 111, -21, 241, 34, 36, coal)
  for (let i=-1; i<=1; i++) box(0, -20+i*27, 227, 88, 12, 5, iron)
  box(0, -190, 188, 58, 258, 58, coal)
  return mesh
}

function breaker() {
  const {mesh,box} = bench()
  box(0, 0, -232, 90, 92, 63, iron)
  box(0, 0, -163, 106, 104, 82, coal)
  for (const z of [-182,-147]) box(0, 0, z, 114, 110, 14, iron)
  box(0, 0, -100, 133, 130, 44, edge)
  box(0, 0, 31, 159, 154, 218, rust)
  box(0, 0, 160, 151, 146, 40, coal)
  box(0, 81, -12, 42, 8, 98, gold)
  box(0, 83, 86, 64, 12, 33, iron)
  box(0, 10, 142, 480, 36, 39, iron)
  for (const s of [-1,1]) {
    box(s*186, 10, 142, 127, 51, 52, coal)
    box(s*85, 0, 8, 14, 46, 155, iron)
    box(s*29, -23, 204, 42, 52, 52, edge)
    box(s*29, -316, 213, 37, 570, 34, coal)
  }
  return mesh
}

function torch() {
  const {mesh,box} = bench()
  box(0, -244, 4, 112, 288, 110, 0xd79c2b)
  box(0, -94, 4, 91, 14, 85, 0xe1aa41)
  box(0, -60, 4, 52, 58, 52, iron)
  box(0, -4, 0, 76, 80, 120, 0x336267)
  box(0, 0, 68, 50, 50, 20, coal)
  box(0, 0, 82, 36, 36, 10, rust)
  box(0, 6, 88, 6, 18, 3, cream)
  box(0, 0, -78, 24, 26, 38, gold)
  box(0, 16, -106, 24, 56, 24, gold)
  box(0, 32, -145, 24, 24, 60, gold)
  box(0, 32, -228, 55, 51, 108, 0x6a6661)
  box(0, 32, -195, 59, 55, 17, 0x947049)
  box(0, 32, -285, 58, 55, 12, 0x484145)
  for (const z of [-227,-251]) box(-28, 32, z, 4, 16, 10, coal)
  box(0, 32, -297, 18, 18, 22, 0x257beb)
  box(0, 32, -315, 10, 10, 16, 0x7bebff)
  return mesh
}

function extinguisher() {
  const {mesh,box} = bench()
  // Stepped red bottle, high-contrast label and a loose squared-off hose.
  const red = 0xd63425
  box(67, -258, 78, 176, 340, 144, red)
  box(67, -258, 78, 144, 340, 176, red)
  box(67, -71, 78, 136, 34, 134, red)
  box(67, -40, 78, 92, 28, 92, red)
  box(67, -24, 78, 62, 12, 65, 0xaa7035)
  box(67, -5, 78, 55, 42, 55, iron)
  box(67, 8, 35, 38, 13, 144, coal)
  box(67, 0, 109, 55, 55, 29, iron)
  box(67, 0, 116, 45, 45, 24, cream)
  box(67, 4, 130, 6, 20, 5, coal)
  box(80, 13, 130, 9, 8, 5, rust)
  box(67, -217, 168, 91, 134, 5, cream)
  box(67, -184, 173, 64, 27, 6, rust)
  box(-19, -6, 77, 134, 26, 26, coal)
  box(-88, -92, 77, 28, 197, 26, coal)
  box(-88, -177, 12, 28, 28, 108, coal)
  box(-88, -89, -54, 28, 208, 28, coal)
  box(-87, 11, -96, 46, 46, 102, iron)
  box(-87, 11, -128, 53, 53, 19, edge)
  box(-87, 11, -167, 63, 63, 40, coal)
  box(-87, 11, -221, 91, 91, 68, coal)
  return mesh
}

export const tips = { 3: [0, .032, -.323], 4: [-.087, .011, -.255] }
export const tools = [mallet(), cutter(), breaker(), torch(), extinguisher()]
export const durations = [0.6, 0.155, 0.93, .26, .32]

// Independently animated components, in the tool's local grip frame.
export const fittings = {
  1: {parts:wheel(),pivot:[0,0,-.222]},
  2: {parts:[[0,0,-.363,.044,.044,.31,edge],[0,0,-.534,.052,.02,.032,edge]],pivot:[0,0,0]},
  4: {parts:[[0,0,-.06,.042,.016,.143,rust],[0,-.009,0,.046,.026,.032,iron]],pivot:[.067,.036,.089]},
}

// Keyframes are [cycle, x, y, z, pitch, yaw, roll]. Impacts meet the
// surface at .38. Hold the two continuous tools at .5 while spraying.
const arcs = [
  [
    [0, .366, -.213, -.632, -.925, -.433, -.263],
    [.145, .467, -.076, -.51, -.801, -.472, -.28],
    [.228, .36, .102, -.555, -.575, -.34, -.12],
    [.38, .044, .017, -.918, .084, .224, .46],
    [.425, .034, -.08, -.899, .11, .21, .5],
    [.53, .128, -.37, -.737, -.18, .18, .41],
    [.72, .319, -.321, -.531, -.68, -.3, -.22],
    [.91, .372, -.197, -.624, -.966, -.453, -.277],
  ],
  [
    [0, .242, -.236, -.584, .034, .28, .09],
    [.19, .239, -.226, -.596, .053, .28, .101],
    [.38, .229, -.215, -.612, .068, .29, .124],
    [.60, .233, -.222, -.603, .052, .29, .116],
  ],
  [
    [0, .248, -.213, -.565, .14, .28, -.08],
    [.26, .199, -.111, -.422, .20, .236, -.033],
    [.38, .127, -.073, -.702, .15, .249, .075],
    [.42, .138, -.096, -.637, .10, .208, .064],
    [.5, .127, -.073, -.687, .147, .245, .070],
    [.69, .193, -.147, -.494, .26, .246, -.01],
  ],
  [
    [0, .293, -.248, -.418, .052, .26, .09],
    [.31, .26, -.212, -.469, .128, .29, .115],
    [.50, .251, -.202, -.479, .151, .316, .102],
    [.69, .26, -.212, -.469, .128, .29, .115],
  ],
  [
    [0, .262, -.207, -.568, .047, .28, .04],
    [.31, .208, -.157, -.56, .125, .24, .068],
    [.50, .195, -.144, -.554, .13, .24, .07],
    [.69, .208, -.157, -.56, .125, .24, .068],
  ],
]

// Time-weighted cubic curves preserve velocity through the middle of
// the arc. Zero slope at the ends keeps the transition into idle smooth.
function sample(keys, t) {
  let i = 0
  while (keys[i + 1] && keys[i + 1][0] < t) i++
  const a = keys[i - 1], b = keys[i], c = keys[i + 1] ?? [1, ...keys[0].slice(1)]
  const d = keys[i + 2] ?? [1, ...keys[0].slice(1)]
  const span = c[0] - b[0], u = (t - b[0]) / span, mix = u * u * (3 - 2 * u)
  const frame = []
  for (let j = 1; j <= 6; j++) {
    const entry = a ? (c[j] - a[j]) / (c[0] - a[0]) : 0
    const exit = c[0] < 1 ? (d[j] - b[j]) / (d[0] - b[0]) : 0
    frame.push(b[j] + mix * (c[j] - b[j]) + span * u * (1 - u) * ((1 - u) * entry - u * exit))
  }
  return frame
}

export function pose(index, {
  time = 0, phase = 0, walk = 0, speed = 0, swap = 0, swayX = 0, swayY = 0,
} = {}) {
  const [x, y, z, pitch, yaw, roll] = sample(arcs[index], Math.min(1, Math.max(0, phase)))
  const stride = Math.min(1.3, speed / 4) * (phase ? .4 : 1)
  const side = Math.sin(walk) * stride, lift = Math.sin(2 * walk) * stride
  const vibration = index === 1 ? Math.sin(phase * 6 * Math.PI)*.42 :
    index > 2 ? Math.sin(phase * Math.PI) * Math.sin(time * 48) * .32 : 0
  return {
    position: [
      x + .016 * side + .003 * Math.sin(time * 1.48) - .245 * swayX + .14 * swap,
      y + .012 * lift + .004 * Math.sin(time * 2.03) + .002 * vibration - .19 * swayY - .68 * swap,
      z - .008 * lift + .066 * swap,
    ],
    rotation: [
      pitch + .017 * lift + .013 * vibration - .54 * swap - .36*swayY,
      yaw - .019 * side + .46 * swayX,
      roll + .023 * side + .51 * swayX - .007 * Math.sin(time * 2.03) - .34 * swap,
    ],
  }
}
