import { CHUNK, HEIGHT, SCALE } from './world.js'
import { WEST, EAST, QUAY, WATERFRONT, COAST_ROAD, quayWidth, quayOffset, shore, roadDistance } from './geography.js'
import { SLIP, SPAN } from './sites.js'
import { M, colors } from './materials.js'
import { jackets } from './crew.js'

// One scale across the hills, city and yard, including the open water.
const PAGE = 900, INSET = 42, HEIGHT_PX = PAGE - INSET * 2
const ink = '#111a1e', amber = '#ffc02c', teal = '#4bd7d1'
const names = {
  piano:'PIANO', phone:'PHONE', organ:'ORGAN', score:'SCOREBOARD', crane:'CRANE',
  gallery:'HOTEL · E', tower:'TOWER · E', light:'LIGHTS', coffee:'COFFEE', vinyl:'VINYL',
  power:'POWER', projector:'PROJECTOR', bell:'BELL', hoist:'HOIST',
  hall:'HALL LIGHTS', horn:'HARBOR HORN', hook:'CRANE LOAD', gasholder:'GASHOLDER', deck:'DECK LIGHTS',
}

// Desaturate the material palette and bring dark roofs forward against the
// pavement. The chart uses height and a raking light for its relief.
const palette = colors.map((rgb, id) => {
  if (!id) return [64, 62, 58]
  if (id === M.Roof) return [101, 114, 118]
  if (id === M.Steel) return [119, 129, 128]
  if (id === M.Pine) return [60, 85, 68]
  if (id === M.Turf) return [84, 109, 66]
  if (id === M.Loam) return [108, 83, 60]
  const [r, g, b] = rgb.map(v => Math.pow(v, 1 / 2.2))
  const grey = 33 + 49 * (.25 * r + .62 * g + .13 * b)
  return [grey + 98 * r, grey + 98 * g, grey + 98 * b]
})

// Reuse the material lookup for the static ground layer. One byte per
// column lets edits reveal the original road or beach without resampling.
const paint = (r,g,b) => palette.push([r,g,b]) - 1
const city = WEST * SCALE, yard = WATERFRONT * SCALE, pier = QUAY * SCALE
const coping = paint(160,176,163), seawall = paint(15,35,40), contour = paint(60,106,115)
const water = [paint(39,81,92), paint(32,70,83), paint(25,58,72), paint(21,49,62)]
const ripple = paint(44,80,90)

function shallows(d) {
  if (d < 12) return water[0]
  if (d < 14 || (d >= 30 && d < 32) || (d >= 63 && d < 65)) return contour
  if (d < 30) return water[1]
  return d < 63 ? water[2] : water[3]
}

// Tight bands at the quay open into wider contours around the inside
// corner. A few staggered wavelets break up the open water at high zoom.
function sea(x, z) {
  const u = x - yard, v = z - pier
  const edge = Math.min(u, v)
  if (edge < 3) return coping
  if (edge < 6) return seawall
  if (edge < 112) return shallows(u + v - Math.sqrt(u*u + v*v))
  const row = v % 56
  if (row < 9) {
    const col = (u + Math.floor(v / 56) * 47) % 112
    if (col < 31 && Math.abs(row - Math.abs(col % 10 - 5)) < 2) return ripple
  }
  return water[3]
}

// Road paint and tram tracks are drawn by the ground shader below row zero.
const paving = paint(78,74,67), asphalt = paint(42,47,49), line = paint(113,113,97), rail = paint(85,90,90)
const concrete = paint(82,82,78), joint = paint(67,69,68)
function streets(x, z) {
  const a = WEST+(x+.5)/SCALE, b = (z+.5)/SCALE
  const returning = b>COAST_ROAD.south && a>160
  if (returning || (a>188 && b>=QUAY) ||
      (a>COAST_ROAD.gate-COAST_ROAD.gateRadius && a<WATERFRONT && b>26 && b<QUAY)) {
    const d = quayOffset(a,b), w = quayWidth(b)
    const link = Math.min(Math.abs(b-60.25),Math.abs(b-77.75),Math.abs(b-112.25))
    if (d<0 && link<4.45) return asphalt
    if (Math.abs(d)>=w) return concrete
    if (Math.abs(Math.abs(d)-w+.27)<.084 || (Math.abs(d)<.077 && b>49 && (returning?x:z)%26<14)) return line
    return asphalt
  }
  if (x >= 138*SCALE && z < pier) {
    // The approach narrows as it curves south from the fish market.
    if (x < (COAST_ROAD.gate-COAST_ROAD.gateRadius-WEST)*SCALE) {
      const t = Math.min(1, (x/SCALE - 138)/8)
      const bend = t*t*(3 - 2*t)
      const distance = Math.abs(z - (25.5 + 4*bend)*SCALE)
      const half = 35 - 15*bend
      if (distance <= half) {
        if (Math.abs(distance - half + 2) < .75 || (distance < .6 && x%23 < 12)) return line
        return asphalt
      }
    }
    if (x >= EAST*SCALE-city) return x%32 && z%32 ? concrete : joint
    return paving
  }
  const railLine = z<576 ? Math.abs(x-159) : Infinity
  const vertical = Math.min(railLine,Math.abs(x-580),Math.abs(x-942),z>576?Math.abs(x-257):Infinity)
  const horizontal = Math.min(x>159?Math.abs(z-204):Infinity,x>=768?Math.abs(z-482):Infinity,
    Math.abs(z-622),Math.abs(z-898))
  const road = Math.min(vertical,horizontal)
  if (road > 35) return paving
  if (road === 33 || (!vertical && horizontal>35 && z%23<12 && railLine) ||
      (!horizontal && vertical>35 && x%23<12)) return line
  if (railLine === 6) return rail
  return asphalt
}

const surf = paint(142,184,169), beach = paint(154,141,104)
const trail = paint(173,146,101), rut = paint(142,116,76), verge = paint(112,108,71)
const meadow = paint(73,98,68), heath = paint(81,103,71)

function park(x, z, coast) {
  const inland = x + .5 - coast
  if (inland < 0) return inland > -2 ? surf : shallows(-inland)
  if (inland < 6) return beach
  const distance = roadDistance((x+.5)/SCALE, (z+.5)/SCALE)
  if (distance < 2.45) return Math.abs(distance - .85) < .16 ? rut : trail
  if (distance < 2.8) return verge
  return Math.sin(x*.074 + z*.02) + Math.cos(z*.096 - x*.03) > .3 ? heath : meadow
}

// The island: three streets with the viaduct between the lanes, a slip on
// the east side, and the yards behind them. Keep it in step with `grounds`.
const setts = paint(91,85,76), cinders = paint(58,56,55), sawdust = paint(128,106,76)
function island(x, z) {
  const a = (x+.5)/SCALE, b = (z+.5)/SCALE
  if (a>SLIP.x && b>SLIP.z && b<SLIP.end) {
    const d = Math.min(a-SLIP.x,b-SLIP.z,SLIP.end-b)
    return d<.4 ? seawall : water[Math.min(3,Math.floor(d*1.6))]
  }
  if (Math.min(a,b,SPAN-a,SPAN-b)<.62) return coping
  const lane = Math.min(Math.abs(b-32.5),Math.abs(b-44.4)), spine = Math.abs(a-37)
  const square = Math.hypot(a-37,b-65.2)
  const onLane = lane<2.9 && !(b>40 && a>62.6), onSpine = spine<3.65 && b<61
  if (onLane || onSpine || (square<5.4 && b>56)) {
    if (onLane && onSpine) return asphalt
    if (onSpine ? Math.abs(spine-3.36)<.09 || (spine<.09 && z%26<14) : onLane && (Math.abs(lane-2.62)<.09 || (lane<.09 && x%26<14))) return line
    return asphalt
  }
  if (a>42.6 && a<69.4 && b>2.2 && b<27.6) return x%24 && z%24 ? concrete : joint
  if (b>48 && a>42.4 && a<64) return sawdust
  if (b>48 && a<31.4) return cinders
  return setts
}

function groundLayer({width, depth, site}) {
  const base = new Uint8Array(width*depth)
  if (site?.id==='mole') {
    for (let z=0; z<depth; z++) for (let x=0; x<width; x++) base[z*width+x] = island(x,z)
    return base
  }
  for (let z=0; z<depth; z++) {
    const coast = shore((z+.5)/SCALE)*SCALE
    for (let x=0; x<width; x++) {
      base[z*width+x] = x < city ? park(x,z,coast)
        : x >= yard && z >= pier ? sea(x,z) : streets(x-city,z)
    }
  }
  return base
}

const shadowFall = 4, reach = Math.ceil(HEIGHT/shadowFall)

// Keep the previous set for one update so restoring a level also restores
// the original rooftops, even when those chunks disappeared from edits.
function scan(world, height, id, previous) {
  const { columns, layer, width, depth, plane, data, built, edits } = world
  const changed = new Set()
  for (const key of edits) changed.add(key % layer)
  const tiles = previous ?? new Set()
  if (!previous && built) for (const key of built) tiles.add(key % layer)
  for (const tile of changed) tiles.add(tile)

  // Resolve only the built and edited vertical sections of each tile.
  // Scratch holds the top height and material packed in a pair of bytes.
  const words = new Uint32Array(data.buffer, data.byteOffset, data.byteLength / 4)
  const scratch = new Uint16Array(CHUNK*CHUNK)
  let x0=width, z0=depth, x1=0, z1=0
  for (const tile of tiles) {
    const tx = tile % columns * CHUNK, tz = Math.floor(tile / columns) * CHUNK
    const start = tx + tz*width
    scratch.fill(0)
    for (let y0=0, key=tile; y0<HEIGHT; y0+=CHUNK, key+=layer) {
      if (!built?.has(key) && !edits.has(key)) continue
      for (let y=y0; y<y0+CHUNK; y++) {
        for (let row=0, i=start+y*plane; row<CHUNK; row++, i+=width) {
          for (let x=0; x<CHUNK; x+=4) {
            if (!words[(i+x) >>> 2]) continue
            for (let k=x; k<x+4; k++) {
              const material = data[i+k]
              if (material) scratch[row*CHUNK+k] = ((y+1)<<8) | material
            }
          }
        }
      }
    }
    for (let z=0; z<CHUNK; z++) for (let x=0; x<CHUNK; x++) {
      const i=start+z*width+x, packed=scratch[z*CHUNK+x]
      if (packed === ((height[i]<<8) | id[i])) continue
      id[i] = packed & 255
      height[i] = packed >> 8
      x0 = Math.min(x0,tx+x)
      z0 = Math.min(z0,tz+z)
      x1 = Math.max(x1,tx+x+1)
      z1 = Math.max(z1,tz+z+1)
    }
  }
  if (!previous) return {changed, rect:[0,0,width,depth]}
  if (x1 <= x0) return {changed}
  // A change can affect the rim one cell up-sun and cast a shadow
  // diagonally down-sun until the skyline has fallen back to zero.
  return {changed, rect:[Math.max(0,x0-1), Math.max(0,z0-1),
    Math.min(width,x1+reach), Math.min(depth,z1+reach)]}
}

function relief({width}, height, id, base, pixels, [x0,z0,x1,z1]) {
  // Start far enough up-sun to include shadows entering this dirty region.
  const first = Math.max(0,x0-reach)
  const horizon = new Uint8Array(width)
  for (let z = Math.max(0,z0-reach); z < z1; z++) {
    let previous = 0
    for (let x = first; x < x1; x++) {
      const i = x + z * width
      const h = height[i], shadow = Math.max(0, previous - shadowFall)
      previous = horizon[x]
      horizon[x] = Math.max(h, shadow)
      if (x < x0 || z < z0) continue
      const top = z ? height[i - width] : 0, left = x ? height[i - 1] : 0
      const bottom = height[i + width] || 0, right = x < width - 1 ? height[i + 1] : 0
      const rim = Math.min(42, Math.max(h - top, h - left, 0) * 7)
      const slope = Math.max(-13, Math.min(13, (right + bottom - top - left) * 4))
      const recess = Math.min(19, Math.max(0, right - h, bottom - h) * 4)
      const grain = (Math.imul(i ^ (z * 3547), 2654435761) >>> 29) - 4
      let light = rim + slope + grain + .22 * h - recess - Math.min(26, Math.max(0, shadow - h) * 3)
      // Trace metre contours only across gentle ground. Cuts and cliffs
      // already have strong relief, and the trees keep their own colours.
      if (x < city && (id[i] === M.Turf || id[i] === M.Loam)) {
        const step = h - Math.min(top,left,right,bottom)
        if (step < 4 && h % SCALE < step) light -= h % (2*SCALE) < step ? 27 : 17
      }
      const c = palette[id[i] || base[i]]
      pixels[4 * i] = c[0] + light
      pixels[4 * i + 1] = c[1] + light
      pixels[4 * i + 2] = c[2] + light
      pixels[4 * i + 3] = 255
    }
  }
}

// Survey points in metres. Entrance signs are on the pavement, so their
// sample points sit just inside the first tread below grade.
const stations = [
  // X, Z, name, preferred label offset, optional stair sample
  [26,48,'Mine Entrance',-60,-51,27.5,48],
  [76.5,37.5,'Sewer Steps',0,-44,76.5,37.5],
  [192.125,86.5,'East Drain',0,48,192.125,86.375],
  [39.5,48,'Ore Gallery',72,-51],
  [36,61.5,'Crystal Grotto',-118,6],
  [120.5,25.5,'North Pump',0,-46],
  [120.5,77.75,'Central Junction',115,49],
  [120.5,112.25,'South Pump',0,46],
]

const area = CHUNK*CHUNK, headroom = Math.ceil(1.8*SCALE)
// Find the tallest *continuous* void, so two short recesses separated
// by stone or pipes never read as standing room. Pack floor depth above
// clearance. Equal depth and clearance mean an opening through row -1.
function profile(tile, i, depth) {
  let best=0, gap=0, floor=0
  for(let y=0; y<depth; y++,i+=area) {
    if(tile[i]) gap=0
    else {
      if(!gap) floor=depth-y
      if(++gap>(best&255)) best=(floor<<8)|gap
    }
  }
  return best
}

// Keep the chart separate from the rooftop relief. Only allocated earth
// tiles are scanned, including a tile's deletion on undo. A changed edge
// can alter the highlight on its neighbour, but never its profile.
class TunnelChart {
  constructor(canvas, world) {
    this.canvas = canvas.ownerDocument.createElement('canvas')
    this.canvas.width = world.width
    this.canvas.height = world.depth
    this.ctx = this.canvas.getContext('2d')
    this.image = this.ctx.createImageData(CHUNK,CHUNK)
    this.field = new Uint16Array(world.plane)
    this.earth = world.earth
  }

  refresh() {
    const {earth,field} = this
    if(this.revision === earth.revision) return
    const {width,columns,tiles,changed,depth} = earth
    const redraw = new Set()
    const first = this.revision === undefined
    for (const [key,rev] of first ? tiles : changed) {
      if(!first && rev <= this.revision) continue
      const tile = tiles.get(key)
      const x0=key%columns*CHUNK, z0=Math.floor(key/columns)*CHUNK
      for(let z=0;z<CHUNK;z++) for(let x=0;x<CHUNK;x++) {
        const i=x0+x+(z0+z)*width, next=tile ? profile(tile,x+z*CHUNK,depth) : 0
        if(field[i]===next) continue
        field[i]=next
        redraw.add(key)
        if(first) continue
        if(!x && x0) redraw.add(key-1)
        if(x===CHUNK-1 && x0+CHUNK<width) redraw.add(key+1)
        if(!z) redraw.add(key-columns)
        if(z===CHUNK-1) redraw.add(key+columns)
      }
    }
    for(const key of redraw) if(tiles.has(key) || changed.has(key)) this.paint(key)
    this.revision = earth.revision
  }

  paint(key) {
    const {width,columns}=this.earth
    const x0=key%columns*CHUNK, z0=Math.floor(key/columns)*CHUNK
    const {field,image}=this, rgba=image.data
    rgba.fill(0)
    for(let z=0;z<CHUNK;z++) for(let x=0;x<CHUNK;x++) {
      const i=x0+x+(z0+z)*width, p=field[i]
      if(!p) continue
      const gap=p&255, depth=p>>8, open=depth===gap
      const rim=!field[i-width] || !field[i-1]
      const shade=!field[i+width] || !field[i+1]
      const step=depth<(field[i+1]>>8)-1 || depth<(field[i+width]>>8)-1
      const light=(rim?36:shade?-29:0)+(step?31:0)+Math.min(11,gap-21)*.8
      const j=4*(x+z*CHUNK), low=gap<headroom
      rgba[j]=(open?255:low?82:99)+light
      rgba[j+1]=(open?192:low?105:216)+light
      rgba[j+2]=(open?44:low?119:202)+light
      rgba[j+3]=255
    }
    this.ctx.putImageData(image,x0,z0)
  }

  labels(labels,visible,metre,ox,oz,site) {
    if(site && site.id!=='mill') return
    for(const [a,b,name,dx,dy,sx,sz] of stations) {
      const x=a*metre-ox, y=b*metre-oz
      const sample=Math.floor((sx??a)*SCALE)+Math.floor((sz??b)*SCALE)*this.earth.width
      if(!visible(x,y) || !this.field[sample]) continue
      labels.push({x,y,title:name.toUpperCase(),color:sx===undefined ? '#a4f5de' : amber,
        landmark:true,pin:[dx,dy]})
    }
  }
}

function grid(ctx, width, height) {
  ctx.save()
  ctx.strokeStyle = '#d7e2db52'
  ctx.lineWidth = 2
  ctx.strokeRect(0, 0, width, height)
  ctx.strokeStyle = '#85999a47'
  ctx.lineWidth = 1
  ctx.strokeRect(-8, -8, width + 16, height + 16)
  const step = height / 6
  ctx.beginPath()
  ctx.fillStyle = '#e0eadc6e'
  for (let x = step + .5; x < width; x += step) {
    ctx.moveTo(x, 0)
    ctx.lineTo(x, height)
    for (const edge of [-8, height]) ctx.fillRect(x, edge, 1, 8)
    for (let y = step + .5; y < height; y += step) {
      ctx.fillRect(x - 3, y, 7, 1)
      ctx.fillRect(x, y - 3, 1, 7)
    }
  }
  for (let y = step + .5; y < height; y += step) {
    ctx.moveTo(0, y)
    ctx.lineTo(width, y)
    for (const edge of [-8, width]) ctx.fillRect(edge, y, 8, 1)
  }
  ctx.strokeStyle = '#f6f7e618'
  ctx.stroke()
  ctx.restore()
}

function switchMarker(ctx, x, y) {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(.62, .62)
  ctx.rotate(Math.PI / 4)
  ctx.fillStyle = ink
  ctx.fillRect(-18, -18, 36, 36)
  ctx.fillStyle = amber
  ctx.fillRect(-14, -14, 28, 28)
  ctx.rotate(-Math.PI / 4)
  ctx.fillStyle = ink
  ctx.fillRect(-6, -9, 4, 18)
  for (const h of [-9, -2, 5]) ctx.fillRect(-2, h, h === -2 ? 6 : 8, 4)
  ctx.restore()
}

function truck(ctx) {
  // Full footprint with two forward tines, paired wheels and a dark cab.
  ctx.fillStyle = ink
  ctx.fillRect(-18, -35, 36, 66)
  ctx.fillRect(-23, -38, 46, 11)
  for (const x of [-1, 1]) {
    ctx.fillRect(x * 18 - 6, -26, 12, 19)
    ctx.fillRect(x * 18 - 6, 9, 12, 16)
    ctx.fillRect(x * 12 - 5, -66, 10, 34)
  }
  ctx.fillStyle = teal
  ctx.fillRect(-15, -29, 30, 56)
  ctx.fillRect(-20, -35, 40, 5)
  for (const x of [-14, 10]) ctx.fillRect(x, -62, 4, 27)
  ctx.fillStyle = '#173c43'
  ctx.fillRect(-12, -24, 24, 8)
  ctx.fillRect(-12, -13, 24, 24)
  ctx.fillRect(-10, 14, 20, 4)
}

function car(ctx, type) {
  const length = type === 'hatch' ? 23 : 29
  ctx.fillStyle = ink
  ctx.fillRect(-15, -length, 30, length * 2)
  ctx.fillRect(-17, -length + 8, 34, 7)
  ctx.fillStyle = teal
  ctx.fillRect(-11, 3 - length, 22, length * 2 - 6)
  ctx.fillRect(-12, 6 - length, 24, length * 2 - 12)
  ctx.fillStyle = '#e4ffec'
  for (const x of [-10, 4]) ctx.fillRect(x, 2 - length, 6, 3)
  ctx.fillStyle = '#173c43'
  ctx.fillRect(-10, (type === 'van' ? 6 : 11) - length, 20, 7)
  if (type === 'pickup') {
    ctx.fillRect(-9, 3, 18, 20)
    ctx.fillStyle = '#237579'
    for (const x of [-6, -1, 4]) ctx.fillRect(x, 5, 2, 16)
  } else if (type === 'van') {
    ctx.fillStyle = '#279ca1'
    for (const y of [-7, 0, 7, 14]) ctx.fillRect(-9, y, 18, 3)
  } else ctx.fillRect(-9, 9, 18, 6)
}

function heading(ctx, x, y, yaw, driving, color) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(yaw)
  if (!color) {
    const cone = ctx.createRadialGradient(0, 0, 12, 0, 0, 82)
    cone.addColorStop(0, '#fffeeb60')
    cone.addColorStop(1, '#fffeeb00')
    ctx.fillStyle = cone
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.arc(0, 0, 82, -2.29, -.85)
    ctx.closePath()
    ctx.fill()
  }
  if (driving || color) ctx.scale(.77, .77)
  ctx.beginPath()
  ctx.moveTo(0, -22)
  ctx.lineTo(16, 14)
  ctx.lineTo(0, 8)
  ctx.lineTo(-16, 14)
  ctx.closePath()
  ctx.lineJoin = 'round'
  ctx.strokeStyle = ink
  ctx.lineWidth = 7
  ctx.stroke()
  ctx.fillStyle = color || '#fff'
  ctx.fill()
  ctx.restore()
}

// Reserve symbols first so labels leave space around players and vehicles.
function captions(ctx, labels, occupied, width) {
  ctx.font = '700 20px "Barlow Condensed", "Arial Narrow", sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const h = 13, offset = 31
  for (const { x, y, title, color, landmark, pin } of labels) {
    const w = Math.ceil(ctx.measureText(title).width / 2) + 10
    // Keep the label for a switch outside the building it serves. In
    // particular, leave room above the horn for the harbour office.
    const above = !landmark && labels.some(p => p.landmark && Math.abs(p.x-x)<w &&
      p.y<y && y-p.y<offset+h)
    const steps = landmark ? [0,-offset,offset] : above ? [offset,-offset] : [-offset,offset]
    const positions = pin ? [[x+pin[0],y+pin[1]],[x-pin[0],y+pin[1]],[x+pin[0],y-pin[1]]] :
      steps.map(delta=>[x,y+delta])
    for(const dir of [-1,1]) {
      positions.push([x+dir*(w+19),y],[x,y+2*dir*offset])
    }
    // At the shipyard two controls and four buildings share a single
    // block. Try the corners before giving up a landmark at overview zoom.
    for (const dir of [-1,1]) {
      positions.push([x+dir*w,y-offset],[x+dir*w,y+offset])
    }
    const match = positions.map(([cx,cy])=>[Math.max(w-12,Math.min(width-w+12,cx)),cy])
      .find(([cx,cy])=>cy>=0 && cy<=HEIGHT_PX &&
        !occupied.some(p=>Math.abs(cx-p.x)<w+p.w && Math.abs(cy-p.y)<h+p.h))
    if(!match && landmark) continue
    const [left,cy] = match ?? [Math.max(w,Math.min(width-w,x)),y<offset?y+offset:y-offset]
    occupied.push({ x: left, y: cy, w, h })
    if(pin) {
      ctx.strokeStyle = color
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.moveTo(x,y)
      ctx.lineTo(left,cy)
      ctx.stroke()
      ctx.fillStyle = ink
      ctx.fillRect(x-5,y-5,10,10)
      ctx.fillStyle = color
      ctx.fillRect(x-3,y-3,6,6)
    }
    ctx.fillStyle = landmark ? '#101719b8' : '#101719ed'
    ctx.fillRect(left - w, cy - h, w * 2, h * 2)
    ctx.fillStyle = color
    ctx.fillText(title, left, cy + 1)
  }
}

export class YardMap {
  constructor(canvas, world) {
    this.world = world
    this.reset()
    const { width, depth } = world
    canvas.width = PAGE * width / depth
    canvas.height = PAGE
    this.ctx = canvas.getContext('2d')
    this.ctx.imageSmoothingEnabled = false
    this.terrain = canvas.ownerDocument.createElement('canvas')
    this.terrain.width = width
    this.terrain.height = depth
    this.chart = this.terrain.getContext('2d')
    this.image = this.chart.createImageData(width, depth)
    this.height = new Uint8Array(world.plane)
    this.id = new Uint8Array(world.plane)
  }

  reset() {
    this.underground = false
    this.zoom = 1
    this.x = this.z = 0
    this.panned = false
  }

  zoomBy(delta, player) {
    const next = Math.max(1,Math.min(4,this.zoom*2**Math.sign(delta)))
    if(next===this.zoom) return
    const {width,depth} = this.world
    if(next===1) return this.reset()
    const cx = !this.panned ? player.x*SCALE : this.x+width/(2*this.zoom)
    const cz = !this.panned ? player.z*SCALE : this.z+depth/(2*this.zoom)
    this.zoom = next
    this.x = cx-width/(2*next)
    this.z = cz-depth/(2*next)
    this.pan(0,0)
  }

  pan(dx,dz) {
    if(this.zoom>1 && (dx || dz)) this.panned = true
    const {width,depth} = this.world
    const move = (offset,delta,span)=>Math.max(0,Math.min(span-span/this.zoom,offset+delta*span/(16*this.zoom)))
    this.x = move(this.x,dx,width)
    this.z = move(this.z,dz,depth)
  }

  draw(player, level, revision, coop, fleet, fixtures) {
    const { world, ctx } = this
    const width = HEIGHT_PX * world.width/world.depth
    const pitch = HEIGHT_PX * this.zoom / world.depth, metre = pitch * SCALE
    const ox = this.x*pitch, oz = this.z*pitch
    const visible = (x,y)=>x>=0 && y>=0 && x<=width && y<=HEIGHT_PX
    const below = this.underground = !!world.earth && player.y < -1
    if (below) {
      if (this.tunnels?.earth !== world.earth) this.tunnels = new TunnelChart(ctx.canvas,world)
      this.tunnels.refresh()
    } else if (!this.changed || revision !== this.revision) {
      const {changed,rect} = scan(world, this.height, this.id, this.changed)
      this.changed = changed
      if (rect) {
        this.base ??= groundLayer(world)
        relief(world, this.height, this.id, this.base, this.image.data, rect)
        const [x0,z0,x1,z1] = rect
        this.chart.putImageData(this.image, 0, 0, x0, z0, x1-x0, z1-z0)
      }
      this.revision = revision
    }
    ctx.save()
    ctx.fillStyle = '#172328'
    ctx.fillRect(0, 0, ctx.canvas.width, PAGE)
    ctx.translate((ctx.canvas.width - width) / 2, INSET)
    if (below) {
      ctx.fillStyle = '#0e1a20'
      ctx.fillRect(0,0,width,HEIGHT_PX)
    }
    ctx.drawImage(below ? this.tunnels.canvas : this.terrain, this.x,this.z,world.width/this.zoom,world.depth/this.zoom,0,0,width,HEIGHT_PX)
    grid(ctx, width, HEIGHT_PX)
    const labels = [], occupied = []
    const reserve = (x, y, size) => occupied.push({ x, y, w: size, h: size })
    const occupants = new Map()
    for (const v of below ? [] : fleet?.vehicles ?? []) {
      if (v.voxels && !v.voxels.length) continue
      const x = v.x * metre-ox, y = v.z * metre-oz
      if (v.driver != null) occupants.set(v.driver, v)
      if (!visible(x,y)) continue
      reserve(x, y, 16)
      ctx.save()
      ctx.translate(x, y)
      if(v.power===0) ctx.globalAlpha=.44
      ctx.rotate(v.yaw)
      if (v.type === 'lift') {
        ctx.scale(.48, .48)
        truck(ctx)
      } else {
        ctx.scale(.68,.68)
        car(ctx,v.type)
      }
      ctx.restore()
    }
    for (const { key, cell: [a, h, b], done } of below ? [] : fixtures?.buttons ?? []) {
      const x = (a + .5)*pitch - ox, y = (b + .5)*pitch - oz
      if (done || !visible(x,y)) continue
      const id = world.get(a, h, b)
      if (id !== M.Leaf && id !== M.Tail) continue
      reserve(x, y, 16)
      switchMarker(ctx, x, y)
      if (names[key]) labels.push({ x, y, title: names[key], color: amber })
    }

    const peers = []
    if (coop) for (const [id, p] of coop.peers) {
      if (below && !(p.y < -1)) continue
      const vehicle = occupants.get(id)
      const pos = vehicle ?? p
      const x = pos.x * metre-ox, y = pos.z * metre-oz, color = jackets[p.slot]
      if (!visible(x,y)) continue
      reserve(x, y, 17)
      peers.push({ x, y, color, yaw: pos.yaw, driving: !!vehicle })
      labels.push({ x, y, color, title: p.name.slice(0, 14) })
    }
    if (below) this.tunnels.labels(labels,visible,metre,ox,oz,world.site)
    else for (const { x, z, title } of level.landmarks ?? []) {
      if(visible(x*pitch-ox,z*pitch-oz)) labels.push({ x: x * pitch-ox, y: z * pitch-oz, title: title.toUpperCase(), color: '#f0f0df', landmark: true })
    }
    const x = player.x * metre-ox, y = player.z * metre-oz
    reserve(x, y, 23)
    captions(ctx, labels, occupied, width)
    for (const p of peers) heading(ctx, p.x, p.y, p.yaw, p.driving, p.color)
    if(visible(x,y)) heading(ctx, x, y, player.yaw, occupants.has(coop?.id ?? 'solo'))
    ctx.restore()
  }
}
