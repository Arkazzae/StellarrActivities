import { EAST, WEST, inCity } from './geography.js'
import { action } from './equipment.js'
import { sites } from './sites.js'

// The same integer ray is replayed by the sender, the host and late joiners.
// Its origin is accurate to 1/48 of a voxel. Directions are signed unit vectors.
const POS = 384, DIR = 32767, BYTES = 18
export const FORMAT = 7
const {mill} = sites
export const uint = (x, max = 0xffffffff) => Number.isSafeInteger(x) && x >= 0 && x <= max
const vector = v => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite)
const actor = id => typeof id === 'string' && id.length > 0 && id.length <= 128
const component = n => Number.isInteger(n) && Math.abs(n) <= DIR

export function encodeRay({tool, eye, dir} = {}, land = inCity) {
  if (!uint(tool,action.pulse) || tool===72 || !vector(eye) || !vector(dir)) return null
  // Check the source before rounding as well, even a point just beyond
  // the quay can round back onto the shore.
  if (!land(eye[0],eye[2]) || eye[1]<-8 || eye[1]>24) return null
  const length = Math.hypot(...dir)
  if (length < .99 || length > 1.01) return null
  const ray = [tool,...eye.map(v=>Math.round(v*POS)),...dir.map(v=>Math.round(v*DIR/length))]
  // Rounding Z up can cross into the next stepped row of the shoreline.
  // Keep the original row in that case. Its X edge is on the voxel grid.
  if (eye[0]<WEST && !land(ray[1]/POS,ray[3]/POS)) ray[3] = Math.floor(eye[2]*POS)
  return validRay(ray,false,land) ? ray : null
}

// Driver eviction has no physical ray. Use a valid location in the city
// so the same validation applies to every replayed event.
export function departure(tick,id) {
  return [tick,id,72,WEST*POS,0,0,0,0,-DIR]
}

// 7 interacts with a parked vehicle, 8..71 change buttons, 73 exits.
// Only an ordered host event, never an input, can carry 72 (seat vacated).
// Version 6 reserves 74..80 for tools without changing the record size.
export function validRay(ray, ordered = false, land = inCity) {
  return Array.isArray(ray) && ray.length === 7 && uint(ray[0],action.pulse) && (ordered || ray[0]!==72) &&
    uint(ray[1],0x1ffff) && Number.isSafeInteger(ray[2]) && ray[2]>=-8*POS && ray[2]<=24*POS && uint(ray[3],0xffff) &&
    land(ray[1]/POS,ray[3]/POS) &&
    component(ray[4]) && component(ray[5]) && component(ray[6]) &&
    Math.abs(Math.hypot(ray[4],ray[5],ray[6])-DIR) < 1
}

export function validEvent(event, min, max, land = inCity) {
  return Array.isArray(event) && event.length === 9 && uint(event[0],max) && event[0] >= min &&
    actor(event[1]) && validRay(event.slice(2),true,land)
}

export function decodeEvent([,id,tool,x,y,z,dx,dy,dz]) {
  const scale = 1/Math.hypot(dx,dy,dz)
  return {id,tool,eye:[x/POS,y/POS,z/POS],dir:[dx*scale,dy*scale,dz*scale]}
}

// Small room-state fallback for a host reload. Live sessions transfer the
// unabridged log in acknowledged pages, independent of the 256 KiB state cap.
// Each event stores tick:u32, actor:u8, tool:u8, position:48 bits, aim:i16x3.
// The eastern district extends X past 65535 units. Its 17th bit uses the spare
// high bit of the height word, keeping v2 city records byte-compatible.
export function checkpoint(round, tick, events, {id:map, contains:land} = mill) {
  if (!uint(round,Number.MAX_SAFE_INTEGER) || !round || !uint(tick) || events.length > 10500) return null
  const ids = [], bytes = new Uint8Array(events.length*BYTES), data = new DataView(bytes.buffer)
  for (let i=0; i<events.length; i++) {
    const event = events[i], offset = i*BYTES
    if (!validEvent(event,i ? events[i-1][0] : 1,tick,land)) return null
    let player = ids.indexOf(event[1])
    if (player < 0) player = ids.push(event[1])-1
    if (player > 255) return null
    data.setUint32(offset,event[0])
    data.setUint8(offset+4,player)
    data.setUint8(offset+5,event[2])
    const x = event[3], y = event[4]
    data.setUint16(offset+6,x & 0xffff)
    data.setUint16(offset+8,(y & 0x7fff) | ((x & 0x10000) >>> 1))
    data.setUint16(offset+10,event[5])
    for (let k=0;k<3;k++) data.setInt16(offset+12+2*k,event[6+k])
  }
  let raw = ''
  for (let i=0;i<bytes.length;i+=8192) raw += String.fromCharCode(...bytes.subarray(i,i+8192))
  const state = {format:FORMAT,map,round,tick,ids,log:btoa(raw)}
  return new TextEncoder().encode(JSON.stringify(state)).length < 260000 ? state : null
}

// Up to version 6 there was only one map. Its record is unchanged.
export function restore(state, {id:map, contains:land} = mill) {
  if (!state || ![2,3,4,5,6,FORMAT].includes(state.format) || (state.map ?? 'mill')!==map || !uint(state.round,Number.MAX_SAFE_INTEGER) || !state.round || !uint(state.tick) ||
      !Array.isArray(state.ids) || state.ids.length > 256 || !state.ids.every(actor) ||
      typeof state.log !== 'string' || state.log.length > 252000) return null
  let raw
  try { raw = atob(state.log) } catch { return null }
  if (raw.length % BYTES) return null
  const data = new DataView(Uint8Array.from(raw,c=>c.charCodeAt(0)).buffer), events = []
  // Both previous maps started at the old downtown origin. Only the
  // third version also had the projecting shipyard on its eastern edge.
  const shift = state.format < 4 ? WEST*POS : 0
  for (let i=0;i<raw.length;i+=BYTES) {
    const event = [data.getUint32(i),state.ids[data.getUint8(i+4)],data.getUint8(i+5)]
    if (state.format<6 && event[2]>73) return null
    const height = data.getUint16(i+8)
    const x = shift + (data.getUint16(i+6) | ((height & 0x8000) << 1))
    if (state.format===2 && x>EAST*POS) return null
    // The remaining 15 bits are signed starting in v5. Older maps used nonnegative Y.
    const y=state.format>=5 && (height&0x4000) ? (height&0x7fff)-0x8000 : height&0x7fff
    event.push(x,y,data.getUint16(i+10))
    for (let k=0;k<3;k++) event.push(data.getInt16(i+12+2*k))
    if (!validEvent(event,events.at(-1)?.[0] ?? 1,state.tick,land)) return null
    events.push(event)
  }
  return {round:state.round,tick:state.tick,events}
}
