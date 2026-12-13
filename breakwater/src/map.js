import { SIZE, HEIGHT, SCALE } from './world.js'
import { M, colors } from './materials.js'

// Keep marker sizes in artwork pixels, independent of display density.
const PAGE = 900, INSET = 42, WIDTH = PAGE - 2 * INSET
const metre = WIDTH * SCALE / SIZE
const at = value => INSET + value * metre
const ink = '#111a1e', amber = '#ffc02c', mint = '#76edbf', teal = '#4bd7d1'

// Desaturate the material palette and bring dark roofs forward against the
// pavement. The chart uses height and a raking light for its relief.
const palette = colors.map((rgb, id) => {
  if (!id) return [64, 62, 58]
  if (id === M.Roof) return [101, 114, 118]
  if (id === M.Steel) return [119, 129, 128]
  if (id === M.Pine) return [60, 85, 68]
  const [r, g, b] = rgb.map(v => Math.pow(v, 1 / 2.2))
  const grey = 33 + 49 * (.25 * r + .62 * g + .13 * b)
  return [grey + 98 * r, grey + 98 * g, grey + 98 * b]
})

function relief(world, height, id, pixels) {
  height.fill(0)
  id.fill(0)
  // Contiguous reads of whole layers are much cheaper than tracing one
  // vertical ray per column. Later hits replace the material below them.
  const layer = SIZE * SIZE
  for (let y = 0; y < HEIGHT; y++) {
    for (let i = 0, j = y * layer; i < layer; i++, j++) {
      const material = world.data[j]
      if (material) {
        height[i] = y + 1
        id[i] = material
      }
    }
  }

  // Propagate the sunward skyline down each diagonal. A shadow shortens
  // with height, so small debris casts a much shorter mark than a building.
  const horizon = new Uint8Array(SIZE)
  for (let z = 0; z < SIZE; z++) {
    let previous = 0
    for (let x = 0; x < SIZE; x++) {
      const i = x + z * SIZE
      const h = height[i], top = z ? height[i - SIZE] : 0, left = x ? height[i - 1] : 0
      const bottom = height[i + SIZE] || 0, right = x < SIZE - 1 ? height[i + 1] : 0
      const shadow = Math.max(0, previous - 4)
      previous = horizon[x]
      horizon[x] = Math.max(h, shadow)

      const rim = Math.min(42, Math.max(h - top, h - left, 0) * 7)
      const slope = Math.max(-13, Math.min(13, (right + bottom - top - left) * 4))
      const recess = Math.min(19, Math.max(0, right - h, bottom - h) * 4)
      const grain = (Math.imul(i ^ (z * 3547), 2654435761) >>> 29) - 4
      const light = rim + slope + grain + .22 * h - recess - Math.min(26, Math.max(0, shadow - h) * 3)
      const c = palette[id[i]]
      pixels[4 * i] = c[0] + light
      pixels[4 * i + 1] = c[1] + light
      pixels[4 * i + 2] = c[2] + light
      pixels[4 * i + 3] = 255
    }
  }
}

function grid(ctx) {
  ctx.save()
  ctx.translate(INSET, INSET)
  ctx.strokeStyle = '#d7e2db52'
  ctx.lineWidth = 2
  ctx.strokeRect(0, 0, WIDTH, WIDTH)
  ctx.strokeStyle = '#85999a47'
  ctx.lineWidth = 1
  ctx.strokeRect(-8, -8, WIDTH + 16, WIDTH + 16)
  const step = WIDTH / 8
  for (let k = 1; k < 8; k++) {
    const p = k * step + .5
    ctx.beginPath()
    ctx.moveTo(p, 0)
    ctx.lineTo(p, WIDTH)
    ctx.moveTo(0, p)
    ctx.lineTo(WIDTH, p)
    ctx.strokeStyle = '#f6f7e618'
    ctx.stroke()
    ctx.fillStyle = '#e0eadc6e'
    for (const edge of [-8, WIDTH]) {
      ctx.fillRect(p, edge, 1, 8)
      ctx.fillRect(edge, p, 8, 1)
    }
    for (let j = 1; j < 8; j++) {
      const q = j * step + .5
      ctx.fillRect(p - 3, q, 7, 1)
      ctx.fillRect(p, q - 3, 1, 7)
    }
  }
  ctx.restore()
}

function marker(ctx, point, text, exit, player) {
  const x = at(point.x), y = at(point.z)
  const color = exit ? mint : amber
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(Math.PI / 4)
  ctx.fillStyle = ink
  ctx.fillRect(-18, -18, 36, 36)
  ctx.fillStyle = color
  ctx.fillRect(-14, -14, 28, 28)
  ctx.rotate(-Math.PI / 4)
  ctx.fillStyle = ink
  if (exit) {
    ctx.beginPath()
    ctx.moveTo(-8, 0)
    ctx.lineTo(7, 0)
    ctx.moveTo(1, -6)
    ctx.lineTo(7, 0)
    ctx.lineTo(1, 6)
    ctx.strokeStyle = ink
    ctx.lineWidth = 3
    ctx.stroke()
  } else {
    ctx.fillRect(-8, -4, 16, 10)
    ctx.strokeStyle = ink
    ctx.lineWidth = 2
    ctx.strokeRect(-3, -7, 6, 3)
    ctx.fillStyle = color
    ctx.fillRect(-2, -2, 4, 3)
  }

  // Place the label on the far side if the player approaches from above.
  const dy = player.z < point.z && point.z - player.z < 5 ? 48 : -48
  ctx.font = '700 28px "Barlow Condensed", "Arial Narrow", sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const width = Math.ceil(ctx.measureText(text).width) + 24
  ctx.fillStyle = '#101719ed'
  ctx.fillRect(-width / 2, dy - 19, width, 38)
  ctx.fillStyle = color
  ctx.fillText(text, 0, dy + 1)
  ctx.restore()
}

function truck(ctx, lift) {
  ctx.save()
  ctx.translate(at(lift.x), at(lift.z))
  ctx.rotate(lift.yaw)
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
  ctx.restore()
}

function heading(ctx, player, driving) {
  ctx.save()
  ctx.translate(at(player.x), at(player.z))
  ctx.rotate(player.yaw)
  const cone = ctx.createRadialGradient(0, 0, 12, 0, 0, 82)
  cone.addColorStop(0, '#fffeeb60')
  cone.addColorStop(1, '#fffeeb00')
  ctx.fillStyle = cone
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.arc(0, 0, 82, -2.29, -.85)
  ctx.closePath()
  ctx.fill()
  if (driving) ctx.scale(.77, .77)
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
  ctx.fillStyle = '#fff'
  ctx.fill()
  ctx.restore()
}

export class YardMap {
  constructor(canvas, world) {
    this.world = world
    this.ctx = canvas.getContext('2d')
    this.ctx.setTransform(canvas.width / PAGE, 0, 0, canvas.height / PAGE, 0, 0)
    this.ctx.imageSmoothingEnabled = false
    this.terrain = document.createElement('canvas')
    this.terrain.width = this.terrain.height = SIZE
    this.chart = this.terrain.getContext('2d')
    this.image = this.chart.createImageData(SIZE, SIZE)
    this.height = new Uint8Array(SIZE * SIZE)
    this.id = new Uint8Array(SIZE * SIZE)
    this.revision = null
  }

  draw(player, level, lift, sandbox, revision) {
    if (revision !== this.revision) {
      relief(this.world, this.height, this.id, this.image.data)
      this.chart.putImageData(this.image, 0, 0)
      this.revision = revision
    }
    const ctx = this.ctx
    ctx.fillStyle = '#172328'
    ctx.fillRect(0, 0, PAGE, PAGE)
    ctx.drawImage(this.terrain, INSET, INSET, WIDTH, WIDTH)
    grid(ctx)
    truck(ctx, lift)
    if(level.district) {
      for (const [i,[x,,z]] of level.controls.entries()) {
        marker(ctx,{x:(x+.5)/SCALE,z:(z+.5)/SCALE},i?'WIEŻA · E':'HOTEL · E',false,player)
      }
      for (const [x,z,title] of [[70,165,'KAWA'],[74,57,'PŁYTY'],[254,109,'ŚWIATŁO']]) {
        marker(ctx,{x:x/SCALE,z:z/SCALE},title,false,player)
      }
    }
    if (!sandbox) {
      let remaining = 0
      for (const target of level.targets) {
        if (target.taken) continue
        remaining++
        marker(ctx, target, target.name.toUpperCase(), false, player)
      }
      if (!remaining) marker(ctx, level.spawn, 'WYJŚCIE', true, player)
    }
    heading(ctx, player, lift.driving)
  }
}
