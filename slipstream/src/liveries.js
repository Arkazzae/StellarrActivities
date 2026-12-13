import { MathUtils } from './math.js'
import { Color, texture } from './art.js'

// The bonnet, roof, flanks and wheel arches share a continuous coordinate
// system in the baked body frame. The cross-car coordinate folds down over
// each sill, so the marks follow the side panels as well as the top.
function wrap(geometry) {
  const { positions: p, uvs } = geometry
  for (let i = 0, j = 0; i < p.length; i += 3, j += 2) {
    const x = p[i],
      fold = x * Math.max(0, 1.06 - p[i + 1])
    uvs[j] = 0.5 + p[i + 2] / 4.1
    uvs[j + 1] = 0.5 + (x + fold) / 4.6
  }
}

function path(ctx, points, color, width = 0) {
  ctx.beginPath()
  for (const [x, y] of points) ctx.lineTo(x, y)
  if (width) {
    ctx.strokeStyle = color
    ctx.lineWidth = width
    ctx.stroke()
  } else {
    ctx.fillStyle = color
    ctx.fill()
  }
}

const white = '#edf9ff'
const ink = '#091027'
function draw(ctx, base, skin) {
  const color = new Color(base)
  const ice = color.clone().lerp(new Color(0xeaffff), 0.75).getStyle()
  const deep = color.clone().multiplyScalar(0.16).lerp(new Color(ink), 0.48).getStyle()
  const scale = ctx.canvas.width / 1024
  ctx.setTransform(scale, 0, 0, scale, 0, 0)
  ctx.fillStyle = color.getStyle()
  ctx.fillRect(0, 0, 1024, 1024)
  ctx.translate(512, 512)
  if (skin === 'rally') {
    // Offset endurance band, a narrow signal red line and a broken
    // chequered flag sweeping back from the leading edge of each door.
    ctx.fillStyle = ink
    ctx.fillRect(-512, -111, 1024, 113)
    ctx.fillStyle = white
    ctx.fillRect(-512, -102, 1024, 67)
    ctx.fillRect(-512, 11, 1024, 10)
    ctx.fillStyle = '#ff412b'
    ctx.fillRect(-512, -26, 1024, 16)
  }
  for (const side of [-1, 1]) {
    ctx.save()
    ctx.scale(1, side)
    if (skin === 'rally') {
      path(
        ctx,
        [
          [-380, 482],
          [124, 126],
          [512, 126],
          [512, 173],
          [160, 173],
          [-195, 484],
        ],
        ink,
      )
      path(
        ctx,
        [
          [-385, 468],
          [126, 112],
          [512, 112],
        ],
        white,
        8,
      )
      ctx.transform(1, -0.5, 0.28, 1, -140, 324)
      for (let j = 0; j < 5; j++)
        for (let i = 0; i < 13; i++) {
          const size = i < 7 ? 35 : 35 - (i - 7) * 4
          if ((i + j) % 2 === 0) {
            ctx.fillStyle = white
            ctx.fillRect(i * 35, j * 35, size, size)
          }
        }
    } else if (skin === 'circuit') {
      const neon = '#a4ff42'
      path(
        ctx,
        [
          [-520, 20],
          [-240, 20],
          [-88, 172],
          [260, 172],
          [380, 52],
          [520, 52],
          [520, 280],
          [-520, 280],
        ],
        deep,
      )
      for (let i = 0; i < 9; i++) {
        const y = i * 22 + 15
        const x = -228 - i * 15
        const wiring = [
          [-520, y],
          [x, y],
          [x + 126, y + 126],
          [173 + i * 8, y + 126],
          [290 + i * 8, y + 9],
          [524, y + 9],
        ]
        path(ctx, wiring, i % 4 === 0 ? neon : i % 3 === 0 ? ice : ink, i % 4 === 0 ? 10 : 4)
        const [cx, cy] = wiring[3]
        ctx.fillStyle = i % 2 === 0 ? neon : ice
        ctx.beginPath()
        ctx.arc(cx, cy, 7, 0, Math.PI * 2)
        ctx.fill()
      }
      for (let i = 0; i < 5; i++) {
        const x = -200 + i * 56
        path(
          ctx,
          [
            [x, 405],
            [x + 96, 309],
            [x + 126, 309],
            [x + 30, 405],
          ],
          i === 3 ? neon : ink,
        )
      }
    } else {
      const purple = ctx.createLinearGradient(-360, 0, 490, 0)
      for (const [at, tint] of [
        [0, '#ff3388'],
        [0.42, '#9d4cff'],
        [0.91, '#28e7ff'],
        [1, ice],
      ]) {
        purple.addColorStop(at, tint)
      }
      for (let n = 0; n < 3; n++) {
        ctx.save()
        ctx.translate(n * 120, n * 124)
        const bolt = [
          [-510, 210],
          [-106, 19],
          [-181, 115],
          [450, -10],
          [-274, 206],
          [-208, 112],
        ]
        path(ctx, bolt, deep, 24)
        path(ctx, bolt, purple)
        path(ctx, bolt.slice(0, 3), white, 5)
        ctx.restore()
      }
      for (const [x, y, r] of [
        [-322, 85, 49],
        [-234, 50, 15],
        [72, 254, 67],
        [249, 218, 27],
        [401, 96, 55],
      ]) {
        path(
          ctx,
          [
            [x - r, y],
            [x - 7, y - 7],
            [x, y - r],
            [x + 7, y - 7],
            [x + r, y],
            [x + 7, y + 7],
            [x, y + r],
            [x - 7, y + 7],
          ],
          white,
        )
      }
    }
    ctx.restore()
  }
}

export function paintwork(body, team, trim, rim, isBlue, map = texture(1024, 1024, () => {})) {
  for (const child of body.children) {
    if (child.material === team || child.material === trim) wrap(child.geometry)
  }
  team.map = trim.map = map
  const stripeMaterials = []
  for (const child of body.children) {
    if (child.material?.name === 'factory stripe') stripeMaterials.push(child.material)
  }
  function apply(skin, color) {
    // All three bodies of one driver share a single GPU texture.
    const factorySkin = skin === 'stock'
    if (map.skin !== skin || (!factorySkin && map.paint !== color)) {
      const ctx = map.image.getContext('2d')
      if (factorySkin) {
        ctx.setTransform(1, 0, 0, 1, 0, 0)
        ctx.fillStyle = '#fff'
        ctx.fillRect(0, 0, 1024, 1024)
      } else draw(ctx, color, skin)
      map.skin = skin
      map.paint = color
      map.needsUpdate = true
    }
    const factory = skin === 'stock'
    const original = color === (isBlue ? 0x0053ec : 0xff5312)
    team.emissive.setHex(color)
    if (factory) {
      team.color.setHex(color)
      trim.color.copy(team.color).multiplyScalar(0.32)
      if (original) trim.color.setHex(isBlue ? 0x062586 : 0xad2012)
    } else {
      team.color.setHex(0xffffff)
      trim.color.setScalar(0.32)
    }
    if (original) rim.color.setHex(isBlue ? 0x36dbff : 0xffd164)
    else {
      const hsl = team.emissive.getHSL({})
      rim.color.setHSL(hsl.h - 0.042, hsl.s, MathUtils.clamp(hsl.l + 0.22, 0.48, 0.86))
    }
    for (const stripe of stripeMaterials) {
      stripe.visible = factory
      if (stripe.unlit) stripe.color.copy(rim.color)
    }
  }
  return { apply }
}
