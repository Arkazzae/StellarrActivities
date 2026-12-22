import { quat } from 'zorzajs/core'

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
  // Forged cheeks, polished striking faces and a wedged ash haft.
  box(0,0,0,140,124,236,0x474951)
  for (const sign of [-1,1]) {
    box(0,0,sign*129,132,116,22,0x56595e)
    box(0,0,sign*150,141,123,20,0x62646a)
    box(0,0,sign*163,131,113,6,0x919495)
    box(sign*71,1,0,3,44,55,0x55595d)
  }
  box(0,-664,0,61,1328,64,0xd39855)
  box(0,-79,0,73,34,80,0x77412b)
  box(0,-103,0,65,14,69,0xb85a2c)
  box(0,65,0,54,6,60,0xbe8248)
  box(0,69,0,9,3,48,0x333333)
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
  // Enamel tank, a dark regulator with a separate moving thumb lever,
  // and a long copper elbow. The firing axis is the centre of the bore.
  box(0,-245,1,120,280,112,0xdc8b29)
  box(0,-238,1,110,270,122,0xe29d37)
  box(0,-103,1,110,15,104,0xffbc53)
  box(0,-87,1,86,17,78,0xc88327)
  box(0,-148,1,124,29,116,0xefe1b5)
  box(0,-67,1,52,29,52,iron)
  box(0,-10,0,85,87,122,0x2d555a)
  box(0,-9,67,62,60,16,coal)
  box(0,-10,82,42,42,17,rust)
  box(0,-8,92,7,23,4,cream)
  box(0,0,-68,38,38,19,iron)
  box(0,0,-97,25,25,41,0xc47a39)
  box(0,16,-115,25,57,25,0xdb9149)
  box(0,32,-153,25,25,55,0xe5a44c)
  box(0,32,-225,53,52,100,0x615b57)
  box(0,32,-189,61,60,20,0xb58446)
  box(0,32,-281,58,56,19,0x373c43)
  for (const z of [-224,-247]) box(-27,32,z,4,16,10,coal)
  box(0,32,-297,22,22,17,0x25408a)
  box(0,32,-311,12,12,16,0x59dfff)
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

// Flexible feeds drop from the working grip and bend back towards
// the operator. They keep the model anchored through a long reach.
function umbilical(box,z,collar,twin=false) {
  box(0,-217,z,82,42,82,iron)
  box(0,-202,z,84,12,84,collar)
  for (const x of twin?[-20,20]:[0]) {
    const w=twin?32:47
    box(x,-262,z,w,72,w,coal)
    box(x,-295,z+86,w,w,172+w,coal)
    box(x,-478,z+172,w,375,w,coal)
  }
}

// The upper arm pivots on the same pair of pins as the fixed anvil.
// At contact the teeth close into the gaps in the bottom row.
function crusher() {
  const {mesh,box} = bench()
  box(0,0,1,176,168,264,gold)
  box(0,0,141,164,154,32,iron)
  box(0,0,166,135,118,20,coal)
  box(0,-153,117,63,179,64,coal)
  umbilical(box,117,gold,true)
  box(0,4,179,82,42,11,iron)
  box(-18,4,187,26,18,6,gold)
  box(14,4,187,29,18,6,coal)
  box(0,86,52,103,12,116,coal)
  for (const z of [16,45,74]) box(0,94,z,76,5,14,edge)
  box(0,0,-169,147,180,89,iron)
  for (const s of [-1,1]) {
    box(95*s,14,-135,45,218,122,gold)
    box(120*s,75,-163,12,56,56,coal)
    box(129*s,75,-163,8,35,35,edge)
    box(95*s,5,18,17,68,124,coal)
    box(103*s,4,19,10,26,64,rust)
  }
  box(0,-83,-293,168,59,201,iron)
  box(0,-76,-399,148,45,53,edge)
  for (const x of [-58,0,58]) box(x,-42,-397,29,25,48,cream)
  return mesh
}

function jaw() {
  const {mesh,box} = bench()
  box(0,0,-62,142,84,201,iron)
  box(0,31,-79,124,38,195,gold)
  box(0,0,-190,154,67,87,iron)
  box(0,-19,-228,142,56,54,edge)
  for (const x of [-29,29]) box(x,-69,-233,25,45,46,cream)
  return mesh
}

function borer() {
  const {mesh,box} = bench()
  const enamel=0x327478
  box(0,0,-19,205,160,287,enamel)
  box(0,0,-19,155,200,286,enamel)
  box(0,0,-184,161,154,47,iron)
  box(0,0,-240,106,108,66,edge)
  for (const z of [-260,-230]) box(0,0,z,123,128,14,coal)
  box(0,0,141,177,150,33,coal)
  box(0,-108,113,61,195,53,coal)
  umbilical(box,113,gold)
  box(0,0,160,119,82,9,iron)
  for (const y of [-20,0,20]) box(0,y,167,84,11,5,coal)
  box(0,96,-33,81,20,121,iron)
  for (const z of [-74,-45,-16,13]) box(0,109,z,66,7,13,edge)
  for (const s of [-1,1]) {
    box(122*s,1,29,64,49,43,iron)
    box(154*s,0,29,37,181,48,coal)
    box(154*s,93,29,39,12,49,gold)
    for (const z of [-117,-88,-59]) box(104*s,0,z,6,82,13,coal)
  }
  return mesh
}

function boringHead() {
  const {mesh,box} = bench()
  // Four stepped scraping ribs on a broad, faceted wheel.
  box(0,0,-35,298,180,78,iron)
  box(0,0,-35,180,298,78,iron)
  box(0,0,-35,246,246,79,iron)
  for (const s of [-1,1]) {
    box(140*s,26*s,-44,35,87,105,gold)
    box(-26*s,140*s,-44,87,35,105,gold)
    box(91*s,-91*s,-86,49,49,42,edge)
    box(53*s,0,-114,39,81,77,gold)
    box(0,53*s,-114,81,39,77,gold)
  }
  box(0,0,-129,78,78,109,edge)
  box(0,0,-187,44,44,16,coal)
  return mesh
}

const aqua=0x72ece1, marine=0x1e676e, ruby=0xf75239
function gravityGrip() {
  const {mesh,box} = bench()
  // Ceramic shoulders flank the floating alignment ring. Keep the
  // open centre visible so the tether can be followed to its anchor.
  box(0,-4,18,146,124,184,cream)
  box(0,-125,45,61,164,63,marine)
  umbilical(box,45,aqua)
  box(0,0,115,131,101,21,coal)
  box(0,0,128,83,56,7,marine)
  for (const x of [-18,0,18]) box(x,0,134,10,29,6,aqua)
  box(0,0,-100,112,112,66,marine)
  box(0,0,-228,47,47,194,coal)
  box(0,0,-321,33,33,28,aqua)
  for (const s of [-1,1]) {
    box(s*77,0,-42,56,94,117,iron)
    box(s*102,0,-148,53,71,179,cream)
    box(s*110,0,-249,45,64,48,marine)
    box(s*110,0,-283,42,54,21,aqua)
    box(s*101,37,-143,19,7,103,marine)
  }
  return mesh
}

function alignmentRing() {
  const {mesh,box} = bench()
  for (const s of [-1,1]) {
    box(s*64,0,0,21,144,26,marine)
    box(0,s*64,0,109,21,26,marine)
    box(s*64,20,16,17,55,7,aqua)
    box(0,-s*64,16,79,17,7,aqua)
  }
  return mesh
}

function laser() {
  const {mesh,box} = bench()
  // A surveying head on a narrow rail with a sliding focus carriage.
  box(0,-19,1,111,113,218,rust)
  box(0,-126,53,61,174,56,coal)
  umbilical(box,53,rust)
  box(0,0,118,91,90,35,iron)
  box(0,0,137,68,51,7,coal)
  box(0,0,142,43,6,4,ruby)
  box(0,42,0,64,13,153,cream)
  box(0,50,6,13,6,135,ruby)
  box(0,0,-122,92,91,49,coal)
  box(0,0,-231,46,45,181,edge)
  for (const s of [-1,1]) {
    box(s*36,0,-222,16,37,174,iron)
    for (const z of [-62,-38,-14]) box(57*s,0,z,8,49,11,coal)
  }
  box(0,0,-331,81,75,60,rust)
  box(0,0,-363,58,56,16,coal)
  box(0,0,-371,32,32,12,ruby)
  return mesh
}

function focusCarriage() {
  const {mesh,box} = bench()
  box(0,0,0,97,76,61,coal)
  for (const z of [-23,23]) box(0,0,z,99,81,13,rust)
  box(0,40,0,63,8,26,ruby)
  return mesh
}

function pulseRemote() {
  const {mesh,box} = bench()
  // Wrist terminal with two canvas straps and a pixelated pulse trace.
  box(0,-69,123,124,93,396,0x334456)
  for (const z of [-36,104]) box(0,-58,z,141,118,38,coal)
  box(0,0,31,158,55,220,0xd78b28)
  box(0,27,31,141,15,199,coal)
  box(0,36,-8,118,7,94,0x293d45)
  for (const [x,z,w,d] of [[-37,0,28,8],[-22,-10,8,29],[-12,-22,19,8],[-2,0,8,53],[9,22,22,8],[21,10,8,29],[37,0,30,8]]) {
    box(x,41,z,w,5,d,aqua)
  }
  for (const x of [-44,-24,-4]) box(x,41,-43,12,4,6,cream)
  box(0,36,85,81,9,65,iron)
  for (const s of [-1,1]) box(s*67,27,85,15,37,90,gold)
  return mesh
}

export const tips = {
  3: [0, .032, -.319], 4: [-.087, .011, -.255],
  6: [0, 0, -.465], 7: [0, 0, -.335], 8: [0, 0, -.377],
}
export const tools = [mallet(), cutter(), breaker(), torch(), extinguisher(),
  crusher(), borer(), gravityGrip(), laser(), pulseRemote()]
export const durations = [0.6, 0.155, 0.93, .26, .32, .9, .32, .32, .26, .46]

// Independently animated components, in the tool's local grip frame.
export const fittings = {
  1: {parts:wheel(),pivot:[0,0,-.222],speed:35},
  2: {parts:[[0,0,-.363,.044,.044,.31,edge],[0,0,-.534,.052,.02,.032,edge]],pivot:[0,0,0],
    slideZ:t=>.043*Math.max(0,1-Math.abs(t-.45)*7)*Math.sin(31*t)},
  3: {parts:[[0,0,.026,.037,.021,.092,rust],[0,.008,.058,.042,.016,.03,0xe5612d]],pivot:[0,.042,-.031],
    pitch:t=>-.19+.48*t},
  4: {parts:[[0,0,-.06,.042,.016,.143,rust],[0,-.009,0,.046,.026,.032,iron]],pivot:[.067,.036,.089],
    pitch:t=>.16-.32*t},
  5: {parts:jaw(),pivot:[0,.075,-.163],pitch:t=>.22-.39*stroke(t,.20,.51,.86)},
  6: {parts:boringHead(),pivot:[0,0,-.27],speed:18},
  7: {parts:alignmentRing(),pivot:[0,0,-.315],speed:5.2},
  8: {parts:focusCarriage(),pivot:[0,0,-.188],slideZ:t=>-.067*Math.sin(t*Math.PI)},
  9: {parts:[[0,0,0,.061,.022,.051,ruby],[0,.012,0,.026,.005,.009,cream]],pivot:[0,.05,.085],
    slideY:t=>-.012*stroke(t,.24,.45,.67)},
}

// Shared by the first-person model and crew. Write the local transform
// into the caller's scratch vectors. Each owner keeps its own rotor state.
export function animateFitting(i,t,dt,spin,arm,partRotation) {
  const fitting=fittings[i]
  arm.set(fitting.pivot)
  if (fitting.slideY) arm[1]+=fitting.slideY(t)
  if (fitting.slideZ) arm[2]+=fitting.slideZ(t)
  let pitch=fitting.pitch?.(t) ?? 0, roll=0
  if (fitting.speed) {
    spin.speed += ((t ? fitting.speed : 0)-spin.speed)*(1-Math.exp(-dt*(t ? 16 : 4)))
    spin.angle = (spin.angle+spin.speed*dt)%(2*Math.PI)
    if (i===1) pitch=spin.angle
    else roll=spin.angle
  }
  quat.fromEuler(partRotation,pitch,0,roll)
}

// Keyframes are [cycle, x, y, z, pitch, yaw, roll]. Impacts meet the
// surface at .38. Hold continuous tools at .5 while active.
export const contactPhase = .38
const rest = [0,.333,-.165,-.556,-1.29,-.58,-.267]
const strike = [contactPhase,.025,.024,-.841,-.02,.253,.73]
// The arm draws back slowly before the head whips over the shoulder.
// Path up to contact is independent of whether the ray will hit anything.
const swing = [
  rest,
  [.075,.375,-.179,-.505,-1.36,-.63,-.376],
  [.182,.459,.011,-.447,-1.02,-.7,-.42],
  [.255,.401,.224,-.51,-.66,-.53,-.154],
  [.313,.268,.209,-.666,-.34,-.143,.286],
  strike,
]
// Carry velocity through an empty swing. The return tracks use a clock
// normalised to the time remaining after contact.
const whip = swing.at(-2)
const impactVelocity = strike.map((v,i)=>1.28*(v-whip[i])/(contactPhase-whip[0]))
const follow = [
  [0,...strike.slice(1)],
  [.175,-.176,-.229,-.786,.265,.45,1.04],
  [.32,-.142,-.348,-.637,.165,.34,.961],
  [.58,.192,-.313,-.468,-.814,-.375,.021],
  [.81,.355,-.16,-.522,-1.34,-.612,-.361],
  [1,...rest.slice(1)],
]
const recoil = [
  [0,...strike.slice(1)],
  [.065,.023,.019,-.841,-.017,.257,.733],
  [.196,.116,.097,-.698,-.293,.15,.396],
  [.395,.201,-.047,-.599,-.679,-.099,.203],
  [.65,.355,-.232,-.52,-1.22,-.532,-.255],
  [.864,.324,-.149,-.563,-1.328,-.608,-.308],
  [1,...rest.slice(1)],
]

const arcs = [
  swing,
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
    [0,.298,-.209,-.435,.032,.277,.072],
    [.09,.31,-.193,-.415,.135,.235,.066],
    [.24,.223,-.135,-.478,.178,.334,.114],
    [.35,.242,-.154,-.491,.134,.3,.052],
    [.5,.237,-.148,-.49,.148,.312,.061],
  ],
  [
    [0, .262, -.207, -.568, .047, .28, .04],
    [.31, .208, -.157, -.56, .125, .24, .068],
    [.50, .195, -.144, -.554, .13, .24, .07],
    [.69, .208, -.157, -.56, .125, .24, .068],
  ],
  [
    [0,.317,-.218,-.551,.066,.327,-.119],
    [.145,.363,-.195,-.522,.154,.235,-.28],
    [.28,.251,-.121,-.608,.185,.338,-.113],
    [contactPhase,.155,-.074,-.715,.168,.342,.019],
    [.444,.193,-.111,-.672,.108,.325,.075],
    [.585,.202,-.113,-.641,.124,.331,.047],
    [.78,.295,-.259,-.603,.018,.231,-.028],
  ],
  [
    [0,.301,-.222,-.558,.068,.34,-.061],
    [.18,.302,-.213,-.537,.13,.282,-.035],
    [.37,.224,-.15,-.683,.153,.245,.031],
    [.5,.236,-.164,-.656,.142,.252,.016],
  ],
  [
    [0,.292,-.199,-.468,.06,.34,-.158],
    [.22,.187,-.129,-.574,.154,.32,.017],
    [.5,.224,-.151,-.503,.157,.308,-.032],
  ],
  [
    [0,.266,-.19,-.431,.048,.32,.108],
    [.24,.241,-.158,-.497,.104,.33,.041],
    [.5,.202,-.132,-.519,.148,.317,.011],
  ],
  [
    [0,.237,-.203,-.43,.731,.187,-.136],
    [.263,.172,-.147,-.474,.726,.098,-.082],
    [contactPhase,.163,-.142,-.482,.857,.08,-.027],
    [.47,.177,-.16,-.472,.745,.123,-.012],
    [.66,.184,-.165,-.455,.683,.112,-.084],
  ],
]

// Stroke length expressed as a fraction of travel. Both tools have a
// short dwell at full compression before the mechanism retracts.
function stroke(phase, start, release, end) {
  const u=Math.max(0,Math.min(1,(phase-start)/(contactPhase-start),(end-phase)/(end-release)))
  return u*u*(3-2*u)
}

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
    const entry = a ? (c[j] - a[j]) / (c[0] - a[0]) :
      keys===follow ? impactVelocity[j]*(1-contactPhase) : 0
    // Keep accelerating until contact. Only the return should ease to rest.
    const exit = c===strike ? impactVelocity[j] :
      c[0] < 1 ? (d[j] - b[j]) / (d[0] - b[0]) : 0
    frame.push(b[j] + mix * (c[j] - b[j]) + span * u * (1 - u) * ((1 - u) * entry - u * exit))
  }
  return frame
}

function hammer(phase,resistance) {
  if (phase<=contactPhase) return sample(swing,phase)
  const t=(phase-contactPhase)/(1-contactPhase)
  const free=sample(follow,t)
  if (!resistance) return free
  const stop=sample(recoil,t)
  return free.map((v,i)=>v+(stop[i]-v)*resistance)
}

export function pose(index, {
  resistance = 0, time = 0, phase = 0, walk = 0, speed = 0, swap = 0, swayX = 0, swayY = 0,
} = {}) {
  phase = Math.min(1, Math.max(0, phase))
  const [x, y, z, pitch, yaw, roll] = index===0 ? hammer(phase,resistance) : sample(arcs[index],phase)
  // Centre the striking face for contact, even during a sprint or fast turn.
  const drift = index===0 ? Math.min(1,Math.abs(phase-contactPhase)*8) : 1
  swayX*=drift
  swayY*=drift
  const stride = Math.min(1.3, speed / 4) * drift * (phase ? .4 : 1)
  const side = Math.sin(walk) * stride, lift = Math.sin(2 * walk) * stride
  const vibration = index === 1 ? Math.sin(phase * 6 * Math.PI)*.42 :
    index === 3 ? Math.sin(phase*Math.PI)*(.38*Math.sin(time*32)+.23*Math.sin(time*53)) :
    index === 4 ? Math.sin(phase * Math.PI) * Math.sin(time * 48) * .32 :
    index === 5 ? stroke(phase,.25,.43,.58)*Math.sin(phase*89)*.74 :
    index === 6 ? Math.sin(phase*Math.PI)*(.61*Math.sin(time*61)+.31*Math.sin(time*89)) :
    index === 7 ? Math.sin(phase*Math.PI)*Math.sin(time*6)*.43 : 0
  return {
    position: [
      x + .016 * side + .003 * drift * Math.sin(time * 1.48) - .245 * swayX + .14 * swap,
      y + .012 * lift + .004 * drift * Math.sin(time * 2.03) + .002 * vibration - .19 * swayY - .68 * swap,
      z - .008 * lift + .066 * swap + (index===6 ? .011*vibration : 0),
    ],
    rotation: [
      pitch + .017 * lift + .013 * vibration - .54 * swap - .36*swayY,
      yaw - .019 * side + .46 * swayX,
      roll + .023 * side + .51 * swayX - .007 * drift * Math.sin(time * 2.03) - .34 * swap,
    ],
  }
}
